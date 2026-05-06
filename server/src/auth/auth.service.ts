import { readFileSync, writeFileSync, existsSync, mkdirSync, chmodSync, renameSync, unlinkSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomBytes } from 'node:crypto';
import argon2 from 'argon2';
import type { DB } from '../db/database.js';
import { mint, hashToken } from './token.js';

export interface AuthFile {
  version: 1;
  algo: 'argon2id';
  hash: string;
  mustChange: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface LoginResult {
  token: string;
  mustChangePassword: boolean;
  expiresAt: number | null;
}

export interface BootstrapResult {
  generated: boolean;
  initialPasswordPath: string | null;
}

export interface AuthServiceOptions {
  authFilePath?: string;
  initialPasswordPath?: string;
  banThreshold?: number;
  banWindowMs?: number;
  banDurationMs?: number;
  tokenTtlMs?: number | null;
  now?: () => number;
}

interface IpRecord {
  fails: number;
  firstFailAt: number;
  bannedUntil: number;
}

export class AuthService {
  private readonly authFilePath: string;
  private readonly initialPasswordPath: string;
  private readonly banThreshold: number;
  private readonly banWindowMs: number;
  private readonly banDurationMs: number;
  private readonly tokenTtlMs: number | null;
  private readonly now: () => number;
  private readonly ipRecords = new Map<string, IpRecord>();

  constructor(
    private readonly db: DB,
    opts: AuthServiceOptions = {},
  ) {
    this.authFilePath = opts.authFilePath ?? '/app/config/auth.json';
    this.initialPasswordPath = opts.initialPasswordPath ?? '/app/data/initial_password.txt';
    this.banThreshold = opts.banThreshold ?? 5;
    this.banWindowMs = opts.banWindowMs ?? 15 * 60 * 1000;
    this.banDurationMs = opts.banDurationMs ?? 15 * 60 * 1000;
    this.tokenTtlMs = opts.tokenTtlMs ?? null;
    this.now = opts.now ?? Date.now;
  }

  isAuthFilePresent(): boolean {
    return existsSync(this.authFilePath);
  }

  readAuthFile(): AuthFile | null {
    if (!existsSync(this.authFilePath)) return null;
    const raw = readFileSync(this.authFilePath, 'utf8');
    return JSON.parse(raw) as AuthFile;
  }

  writeAuthFile(file: AuthFile): void {
    const dir = dirname(this.authFilePath);
    mkdirSync(dir, { recursive: true });
    const tmp = `${this.authFilePath}.tmp`;
    writeFileSync(tmp, JSON.stringify(file, null, 2));
    chmodSync(tmp, 0o600);
    renameSync(tmp, this.authFilePath);
  }

  async hashPassword(password: string): Promise<string> {
    return argon2.hash(password, { type: argon2.argon2id });
  }

  async bootstrap(): Promise<BootstrapResult> {
    if (existsSync(this.authFilePath)) {
      return { generated: false, initialPasswordPath: null };
    }
    const password = randomBytes(18).toString('base64url');
    const hash = await this.hashPassword(password);
    const t = this.now();
    this.writeAuthFile({
      version: 1,
      algo: 'argon2id',
      hash,
      mustChange: true,
      createdAt: t,
      updatedAt: t,
    });
    const dir = dirname(this.initialPasswordPath);
    mkdirSync(dir, { recursive: true });
    const tmp = `${this.initialPasswordPath}.tmp`;
    writeFileSync(tmp, password + '\n');
    chmodSync(tmp, 0o600);
    renameSync(tmp, this.initialPasswordPath);
    return { generated: true, initialPasswordPath: this.initialPasswordPath };
  }

  async changePassword(oldPassword: string, newPassword: string): Promise<void> {
    const file = this.readAuthFile();
    if (!file) throw new Error('auth_not_initialized');
    let ok = false;
    try {
      ok = await argon2.verify(file.hash, oldPassword);
    } catch {
      ok = false;
    }
    if (!ok) throw new Error('invalid_credentials');
    if (typeof newPassword !== 'string' || newPassword.length < 8) {
      throw new Error('password_too_short');
    }
    const hash = await this.hashPassword(newPassword);
    const t = this.now();
    this.writeAuthFile({
      version: 1,
      algo: 'argon2id',
      hash,
      mustChange: false,
      createdAt: file.createdAt,
      updatedAt: t,
    });
    if (existsSync(this.initialPasswordPath)) {
      try {
        unlinkSync(this.initialPasswordPath);
      } catch {
        /* ignore */
      }
    }
  }

  mustChangePassword(): boolean {
    const file = this.readAuthFile();
    return file?.mustChange === true;
  }

  async login(password: string, ip: string): Promise<LoginResult> {
    const t = this.now();
    const rec = this.ipRecords.get(ip);
    if (rec && rec.bannedUntil > t) {
      throw new Error('ip_banned');
    }
    const file = this.readAuthFile();
    if (!file) {
      this.recordFailure(ip, t);
      throw new Error('auth_not_initialized');
    }
    let ok = false;
    try {
      ok = await argon2.verify(file.hash, password);
    } catch {
      ok = false;
    }
    if (!ok) {
      this.recordFailure(ip, t);
      throw new Error('invalid_credentials');
    }
    this.ipRecords.delete(ip);
    const expiresAt = this.tokenTtlMs == null ? null : t + this.tokenTtlMs;
    const minted = mint(this.db, { expiresAt });
    return {
      token: minted.token,
      mustChangePassword: file.mustChange === true,
      expiresAt,
    };
  }

  verifyToken(token: string):
    | { ok: true; tokenId: string; expiresAt: number | null }
    | { ok: false; reason: 'unknown' | 'expired' | 'revoked' } {
    if (!token) return { ok: false, reason: 'unknown' };
    const hash = hashToken(token);
    const row = this.db
      .prepare(
        'SELECT id, expires_at, revoked_at FROM auth_tokens WHERE hash = ?',
      )
      .get(hash) as { id: string; expires_at: number | null; revoked_at: number | null } | undefined;
    if (!row) return { ok: false, reason: 'unknown' };
    if (row.revoked_at != null) return { ok: false, reason: 'revoked' };
    const t = this.now();
    if (row.expires_at != null && row.expires_at <= t) {
      return { ok: false, reason: 'expired' };
    }
    this.db.prepare('UPDATE auth_tokens SET last_used_at = ? WHERE id = ?').run(t, row.id);
    return { ok: true, tokenId: row.id, expiresAt: row.expires_at };
  }

  logout(token: string): boolean {
    if (!token) return false;
    const hash = hashToken(token);
    const r = this.db
      .prepare('UPDATE auth_tokens SET revoked_at = ? WHERE hash = ? AND revoked_at IS NULL')
      .run(this.now(), hash);
    return r.changes > 0;
  }

  ipBanInfo(ip: string): { banned: boolean; bannedUntil: number; fails: number } {
    const t = this.now();
    const rec = this.ipRecords.get(ip);
    if (!rec) return { banned: false, bannedUntil: 0, fails: 0 };
    return {
      banned: rec.bannedUntil > t,
      bannedUntil: rec.bannedUntil,
      fails: rec.fails,
    };
  }

  private recordFailure(ip: string, t: number): void {
    const rec = this.ipRecords.get(ip);
    if (!rec || t - rec.firstFailAt > this.banWindowMs) {
      this.ipRecords.set(ip, { fails: 1, firstFailAt: t, bannedUntil: 0 });
      return;
    }
    rec.fails += 1;
    if (rec.fails >= this.banThreshold) {
      rec.bannedUntil = t + this.banDurationMs;
    }
  }
}
