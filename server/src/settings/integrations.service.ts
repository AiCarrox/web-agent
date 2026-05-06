import { randomUUID } from 'node:crypto';
import type { DB } from '../db/database.js';
import type { SecretBox } from '../crypto/secret.js';

export type Transport = 'stdio' | 'sse' | 'http';

export interface McpServer {
  id: string;
  profileId: string | null;
  name: string;
  transport: Transport;
  config: Record<string, unknown>;
  hasSecrets: boolean;
  enabled: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface CreateMcpInput {
  profileId?: string | null;
  name: string;
  transport: Transport;
  config: Record<string, unknown>;
  secrets?: Record<string, unknown> | null;
  enabled?: boolean;
}

export interface UpdateMcpInput {
  profileId?: string | null;
  name?: string;
  transport?: Transport;
  config?: Record<string, unknown>;
  secrets?: Record<string, unknown> | null;
  enabled?: boolean;
}

interface McpRow {
  id: string;
  profile_id: string | null;
  name: string;
  transport: string;
  config: string;
  secrets: string | null;
  enabled: number;
  created_at: number;
  updated_at: number;
}

function parseConfig(raw: string): Record<string, unknown> {
  try {
    const v = JSON.parse(raw) as unknown;
    if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
  } catch {
    /* ignore */
  }
  return {};
}

export class McpServerService {
  constructor(
    private readonly db: DB,
    private readonly secret: SecretBox,
  ) {}

  list(): McpServer[] {
    const rows = this.db
      .prepare('SELECT * FROM mcp_servers ORDER BY created_at ASC')
      .all() as McpRow[];
    return rows.map((r) => this.rowToDto(r));
  }

  get(id: string): McpServer | undefined {
    const row = this.db.prepare('SELECT * FROM mcp_servers WHERE id = ?').get(id) as
      | McpRow
      | undefined;
    return row ? this.rowToDto(row) : undefined;
  }

  create(input: CreateMcpInput): McpServer {
    if (input.transport !== 'stdio' && input.transport !== 'sse' && input.transport !== 'http') {
      throw new Error('transport_invalid');
    }
    const name = input.name?.trim();
    if (!name) throw new Error('name_required');
    const id = randomUUID();
    const now = Date.now();
    const enabled = input.enabled === false ? 0 : 1;
    const secretsCt =
      input.secrets && Object.keys(input.secrets).length > 0
        ? this.secret.encrypt(JSON.stringify(input.secrets))
        : null;
    try {
      this.db
        .prepare(
          `INSERT INTO mcp_servers
             (id, profile_id, name, transport, config, secrets, enabled, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          id,
          input.profileId ?? null,
          name,
          input.transport,
          JSON.stringify(input.config ?? {}),
          secretsCt,
          enabled,
          now,
          now,
        );
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (/UNIQUE constraint failed.*mcp_servers/i.test(msg)) {
        throw new Error('mcp_name_conflict');
      }
      if (/FOREIGN KEY constraint failed/i.test(msg)) {
        throw new Error('profile_not_found');
      }
      throw e;
    }
    return this.get(id)!;
  }

  update(id: string, patch: UpdateMcpInput): McpServer {
    const existing = this.db.prepare('SELECT * FROM mcp_servers WHERE id = ?').get(id) as
      | McpRow
      | undefined;
    if (!existing) throw new Error('mcp_not_found');

    const sets: string[] = [];
    const params: Array<string | number | null> = [];
    if (patch.name !== undefined) {
      const n = patch.name.trim();
      if (!n) throw new Error('name_required');
      sets.push('name = ?');
      params.push(n);
    }
    if (patch.profileId !== undefined) {
      sets.push('profile_id = ?');
      params.push(patch.profileId);
    }
    if (patch.transport !== undefined) {
      if (
        patch.transport !== 'stdio' &&
        patch.transport !== 'sse' &&
        patch.transport !== 'http'
      ) {
        throw new Error('transport_invalid');
      }
      sets.push('transport = ?');
      params.push(patch.transport);
    }
    if (patch.config !== undefined) {
      sets.push('config = ?');
      params.push(JSON.stringify(patch.config));
    }
    if (patch.secrets !== undefined) {
      const ct =
        patch.secrets && Object.keys(patch.secrets).length > 0
          ? this.secret.encrypt(JSON.stringify(patch.secrets))
          : null;
      sets.push('secrets = ?');
      params.push(ct);
    }
    if (patch.enabled !== undefined) {
      sets.push('enabled = ?');
      params.push(patch.enabled ? 1 : 0);
    }
    if (sets.length === 0) return this.rowToDto(existing);
    sets.push('updated_at = ?');
    params.push(Date.now());
    params.push(id);
    try {
      this.db.prepare(`UPDATE mcp_servers SET ${sets.join(', ')} WHERE id = ?`).run(...params);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (/UNIQUE constraint failed.*mcp_servers/i.test(msg)) {
        throw new Error('mcp_name_conflict');
      }
      if (/FOREIGN KEY constraint failed/i.test(msg)) {
        throw new Error('profile_not_found');
      }
      throw e;
    }
    return this.get(id)!;
  }

  delete(id: string): boolean {
    const r = this.db.prepare('DELETE FROM mcp_servers WHERE id = ?').run(id);
    return r.changes > 0;
  }

  private rowToDto(r: McpRow): McpServer {
    return {
      id: r.id,
      profileId: r.profile_id,
      name: r.name,
      transport: r.transport as Transport,
      config: parseConfig(r.config),
      hasSecrets: r.secrets !== null,
      enabled: r.enabled === 1,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }
}

export interface Skill {
  id: string;
  profileId: string | null;
  name: string;
  description: string | null;
  body: string;
  enabled: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface CreateSkillInput {
  profileId?: string | null;
  name: string;
  description?: string | null;
  body: string;
  enabled?: boolean;
}

export interface UpdateSkillInput {
  profileId?: string | null;
  name?: string;
  description?: string | null;
  body?: string;
  enabled?: boolean;
}

interface SkillRow {
  id: string;
  profile_id: string | null;
  name: string;
  description: string | null;
  body: string;
  enabled: number;
  created_at: number;
  updated_at: number;
}

export class SkillService {
  constructor(private readonly db: DB) {}

  list(): Skill[] {
    const rows = this.db
      .prepare('SELECT * FROM skills ORDER BY created_at ASC')
      .all() as SkillRow[];
    return rows.map((r) => this.rowToDto(r));
  }

  get(id: string): Skill | undefined {
    const row = this.db.prepare('SELECT * FROM skills WHERE id = ?').get(id) as
      | SkillRow
      | undefined;
    return row ? this.rowToDto(row) : undefined;
  }

  create(input: CreateSkillInput): Skill {
    const name = input.name?.trim();
    if (!name) throw new Error('name_required');
    if (typeof input.body !== 'string') throw new Error('body_required');
    const id = randomUUID();
    const now = Date.now();
    const enabled = input.enabled === false ? 0 : 1;
    try {
      this.db
        .prepare(
          `INSERT INTO skills
             (id, profile_id, name, description, body, enabled, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          id,
          input.profileId ?? null,
          name,
          input.description ?? null,
          input.body,
          enabled,
          now,
          now,
        );
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (/UNIQUE constraint failed.*skills/i.test(msg)) {
        throw new Error('skill_name_conflict');
      }
      if (/FOREIGN KEY constraint failed/i.test(msg)) {
        throw new Error('profile_not_found');
      }
      throw e;
    }
    return this.get(id)!;
  }

  update(id: string, patch: UpdateSkillInput): Skill {
    const existing = this.db.prepare('SELECT * FROM skills WHERE id = ?').get(id) as
      | SkillRow
      | undefined;
    if (!existing) throw new Error('skill_not_found');

    const sets: string[] = [];
    const params: Array<string | number | null> = [];
    if (patch.name !== undefined) {
      const n = patch.name.trim();
      if (!n) throw new Error('name_required');
      sets.push('name = ?');
      params.push(n);
    }
    if (patch.profileId !== undefined) {
      sets.push('profile_id = ?');
      params.push(patch.profileId);
    }
    if (patch.description !== undefined) {
      sets.push('description = ?');
      params.push(patch.description);
    }
    if (patch.body !== undefined) {
      if (typeof patch.body !== 'string') throw new Error('body_required');
      sets.push('body = ?');
      params.push(patch.body);
    }
    if (patch.enabled !== undefined) {
      sets.push('enabled = ?');
      params.push(patch.enabled ? 1 : 0);
    }
    if (sets.length === 0) return this.rowToDto(existing);
    sets.push('updated_at = ?');
    params.push(Date.now());
    params.push(id);
    try {
      this.db.prepare(`UPDATE skills SET ${sets.join(', ')} WHERE id = ?`).run(...params);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (/UNIQUE constraint failed.*skills/i.test(msg)) {
        throw new Error('skill_name_conflict');
      }
      if (/FOREIGN KEY constraint failed/i.test(msg)) {
        throw new Error('profile_not_found');
      }
      throw e;
    }
    return this.get(id)!;
  }

  delete(id: string): boolean {
    const r = this.db.prepare('DELETE FROM skills WHERE id = ?').run(id);
    return r.changes > 0;
  }

  private rowToDto(r: SkillRow): Skill {
    return {
      id: r.id,
      profileId: r.profile_id,
      name: r.name,
      description: r.description,
      body: r.body,
      enabled: r.enabled === 1,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }
}
