import { randomBytes, randomUUID, createHash } from 'node:crypto';
import type { DB } from '../db/database.js';

export interface MintOptions {
  userLabel?: string | null;
  expiresAt?: number | null;
}

export interface MintedToken {
  id: string;
  token: string;
  hash: string;
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function mint(db: DB, opts: MintOptions = {}): MintedToken {
  const token = randomBytes(32).toString('base64url');
  const hash = hashToken(token);
  const id = randomUUID();
  const now = Date.now();
  db.prepare(
    `INSERT INTO auth_tokens (id, hash, user_label, created_at, expires_at, last_used_at, revoked_at)
     VALUES (?, ?, ?, ?, ?, NULL, NULL)`,
  ).run(id, hash, opts.userLabel ?? null, now, opts.expiresAt ?? null);
  return { id, token, hash };
}
