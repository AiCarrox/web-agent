import { randomUUID } from 'node:crypto';
import type { DB } from '../db/database.js';
import type { SecretBox } from '../crypto/secret.js';

export type Runtime = 'claude' | 'codex';
export type PermissionMode = 'standard' | 'yolo';

export interface Profile {
  id: string;
  name: string;
  runtime: Runtime;
  baseUrl: string | null;
  apiKeyMask: string | null;
  model: string | null;
  reasoningEffort: string | null;
  permissionMode: PermissionMode;
  extra: Record<string, unknown> | null;
  isActive: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface CreateProfileInput {
  name: string;
  runtime: Runtime;
  baseUrl?: string | null;
  apiKey?: string | null;
  model?: string | null;
  reasoningEffort?: string | null;
  permissionMode?: PermissionMode;
  extra?: Record<string, unknown> | null;
}

export interface UpdateProfileInput {
  name?: string;
  baseUrl?: string | null;
  apiKey?: string | null;
  model?: string | null;
  reasoningEffort?: string | null;
  permissionMode?: PermissionMode;
  extra?: Record<string, unknown> | null;
}

interface ProfileRow {
  id: string;
  name: string;
  runtime: string;
  model: string | null;
  permission_mode: string;
  config: string;
  secrets: string | null;
  is_active: number;
  created_at: number;
  updated_at: number;
}

interface ConfigJson {
  baseUrl?: string | null;
  reasoningEffort?: string | null;
  extra?: Record<string, unknown> | null;
}

interface SecretsJson {
  apiKey?: string;
}

function maskApiKey(plain: string | null | undefined): string | null {
  if (!plain || plain.length === 0) return null;
  const last4 = plain.length >= 4 ? plain.slice(-4) : plain;
  return `sk-***${last4}`;
}

function parseConfig(raw: string): ConfigJson {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as ConfigJson;
    }
  } catch {
    /* ignore */
  }
  return {};
}

function parseSecrets(raw: string | null, box: SecretBox): SecretsJson {
  if (!raw) return {};
  try {
    const dec = box.decrypt(raw);
    const parsed = JSON.parse(dec) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as SecretsJson;
    }
  } catch {
    /* ignore */
  }
  return {};
}

export class ProfileService {
  constructor(
    private readonly db: DB,
    private readonly secret: SecretBox,
  ) {}

  list(): Profile[] {
    const rows = this.db
      .prepare('SELECT * FROM profiles ORDER BY runtime ASC, created_at ASC')
      .all() as ProfileRow[];
    return rows.map((r) => this.rowToProfile(r));
  }

  get(id: string): Profile | undefined {
    const row = this.db.prepare('SELECT * FROM profiles WHERE id = ?').get(id) as
      | ProfileRow
      | undefined;
    return row ? this.rowToProfile(row) : undefined;
  }

  create(input: CreateProfileInput): Profile {
    if (input.runtime !== 'claude' && input.runtime !== 'codex') {
      throw new Error('runtime_invalid');
    }
    const name = input.name?.trim();
    if (!name) throw new Error('name_required');
    const permissionMode: PermissionMode = input.permissionMode ?? 'standard';
    if (permissionMode !== 'standard' && permissionMode !== 'yolo') {
      throw new Error('permission_mode_invalid');
    }
    const config: ConfigJson = {
      baseUrl: input.baseUrl ?? null,
      reasoningEffort: input.reasoningEffort ?? null,
      extra: input.extra ?? null,
    };
    const secretsJson: SecretsJson = {};
    if (typeof input.apiKey === 'string' && input.apiKey.length > 0) {
      secretsJson.apiKey = input.apiKey;
    }
    const secretsCt =
      Object.keys(secretsJson).length > 0
        ? this.secret.encrypt(JSON.stringify(secretsJson))
        : null;
    const id = randomUUID();
    const now = Date.now();
    try {
      this.db
        .prepare(
          `INSERT INTO profiles
             (id, name, runtime, model, permission_mode, config, secrets, is_active, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
        )
        .run(
          id,
          name,
          input.runtime,
          input.model ?? null,
          permissionMode,
          JSON.stringify(config),
          secretsCt,
          now,
          now,
        );
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (/UNIQUE constraint failed.*profiles\.name/i.test(msg)) {
        throw new Error('profile_name_conflict');
      }
      throw e;
    }
    return this.get(id)!;
  }

  update(id: string, patch: UpdateProfileInput): Profile {
    const existing = this.db.prepare('SELECT * FROM profiles WHERE id = ?').get(id) as
      | ProfileRow
      | undefined;
    if (!existing) throw new Error('profile_not_found');

    let name = existing.name;
    if (patch.name !== undefined) {
      const n = patch.name.trim();
      if (!n) throw new Error('name_required');
      name = n;
    }

    let permissionMode: PermissionMode = existing.permission_mode as PermissionMode;
    if (patch.permissionMode !== undefined) {
      if (patch.permissionMode !== 'standard' && patch.permissionMode !== 'yolo') {
        throw new Error('permission_mode_invalid');
      }
      permissionMode = patch.permissionMode;
    }

    let model: string | null = existing.model;
    if (patch.model !== undefined) model = patch.model;

    const cfg = parseConfig(existing.config);
    if (patch.baseUrl !== undefined) cfg.baseUrl = patch.baseUrl;
    if (patch.reasoningEffort !== undefined) cfg.reasoningEffort = patch.reasoningEffort;
    if (patch.extra !== undefined) cfg.extra = patch.extra;

    let secretsCt: string | null = existing.secrets;
    if (patch.apiKey !== undefined) {
      const cur = parseSecrets(existing.secrets, this.secret);
      if (patch.apiKey === null || patch.apiKey === '') {
        delete cur.apiKey;
      } else {
        cur.apiKey = patch.apiKey;
      }
      secretsCt =
        Object.keys(cur).length > 0 ? this.secret.encrypt(JSON.stringify(cur)) : null;
    }

    const now = Date.now();
    try {
      this.db
        .prepare(
          `UPDATE profiles
             SET name = ?, model = ?, permission_mode = ?, config = ?, secrets = ?, updated_at = ?
           WHERE id = ?`,
        )
        .run(name, model, permissionMode, JSON.stringify(cfg), secretsCt, now, id);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (/UNIQUE constraint failed.*profiles\.name/i.test(msg)) {
        throw new Error('profile_name_conflict');
      }
      throw e;
    }
    return this.get(id)!;
  }

  delete(id: string): boolean {
    const r = this.db.prepare('DELETE FROM profiles WHERE id = ?').run(id);
    return r.changes > 0;
  }

  activate(id: string): Profile {
    const existing = this.db
      .prepare('SELECT id, runtime FROM profiles WHERE id = ?')
      .get(id) as { id: string; runtime: string } | undefined;
    if (!existing) throw new Error('profile_not_found');
    const tx = this.db.transaction((rt: string, pid: string) => {
      const now = Date.now();
      this.db
        .prepare(
          'UPDATE profiles SET is_active = 0, updated_at = ? WHERE runtime = ? AND is_active = 1 AND id <> ?',
        )
        .run(now, rt, pid);
      this.db
        .prepare('UPDATE profiles SET is_active = 1, updated_at = ? WHERE id = ?')
        .run(now, pid);
    });
    tx(existing.runtime, id);
    return this.get(id)!;
  }

  private rowToProfile(row: ProfileRow): Profile {
    const cfg = parseConfig(row.config);
    const sec = parseSecrets(row.secrets, this.secret);
    return {
      id: row.id,
      name: row.name,
      runtime: row.runtime as Runtime,
      baseUrl: cfg.baseUrl ?? null,
      apiKeyMask: maskApiKey(sec.apiKey ?? null),
      model: row.model,
      reasoningEffort: cfg.reasoningEffort ?? null,
      permissionMode: row.permission_mode as PermissionMode,
      extra: cfg.extra ?? null,
      isActive: row.is_active === 1,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }
}
