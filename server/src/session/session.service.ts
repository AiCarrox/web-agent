import { randomUUID } from 'node:crypto';
import { rmSync, statSync } from 'node:fs';
import { isAbsolute, resolve as pathResolve } from 'node:path';
import type { DB } from '../db/database.js';
import { readNativeTitle } from '../runtime/title-reader.js';

export type Runtime = 'claude' | 'codex';
export type PermissionMode = 'standard' | 'yolo';
export type SessionStatus = 'idle' | 'running' | 'aborted' | 'error' | 'closed';

export interface Session {
  id: string;
  title: string;
  runtime: Runtime;
  cwd: string;
  profileId: string | null;
  model: string | null;
  permissionMode: PermissionMode;
  resumeTarget: string | null;
  status: SessionStatus;
  lastSeq: number;
  createdAt: number;
  updatedAt: number;
  archivedAt: number | null;
}

export interface CreateSessionInput {
  runtime: Runtime;
  title?: string;
  cwd?: string;
  profileId?: string | null;
  model?: string | null;
  permissionMode?: PermissionMode;
}

export interface UpdateSettingsInput {
  title?: string;
  cwd?: string;
  profileId?: string | null;
  model?: string | null;
  permissionMode?: PermissionMode;
}

export interface ListOptions {
  includeArchived?: boolean;
}

const DEFAULT_CWD = '/root/work';

export interface SessionRow {
  id: string;
  title: string;
  runtime: string;
  cwd: string;
  profile_id: string | null;
  model: string | null;
  permission_mode: string;
  resume_target: string | null;
  status: string;
  last_seq: number;
  created_at: number;
  updated_at: number;
  archived_at: number | null;
}

interface RunHomeRow {
  home_dir: string;
}

function rowToSession(row: SessionRow): Session {
  return {
    id: row.id,
    title: row.title,
    runtime: row.runtime as Runtime,
    cwd: row.cwd,
    profileId: row.profile_id,
    model: row.model,
    permissionMode: row.permission_mode as PermissionMode,
    resumeTarget: row.resume_target,
    status: row.status as SessionStatus,
    lastSeq: row.last_seq,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    archivedAt: row.archived_at,
  };
}

function validateCwd(input: string): string {
  if (!isAbsolute(input)) {
    throw new Error('cwd_must_be_absolute');
  }
  const resolved = pathResolve(input);
  try {
    const st = statSync(resolved);
    if (!st.isDirectory()) {
      throw new Error('cwd_not_a_directory');
    }
  } catch (err) {
    if (err instanceof Error && err.message === 'cwd_not_a_directory') throw err;
    const code = (err as NodeJS.ErrnoException | undefined)?.code;
    if (code !== 'ENOENT' && code !== 'ENOTDIR') {
      throw err;
    }
  }
  return resolved;
}

export function backfillSessionTitles(db: DB, rows: SessionRow[]): void {
  for (const row of rows) {
    const defaultTitle = `${row.runtime} session`;
    if (row.title === defaultTitle && row.resume_target) {
      const lastRun = db
        .prepare(
          "SELECT home_dir FROM runs WHERE session_id = ? AND status IN ('completed','failed','aborted') ORDER BY started_at DESC LIMIT 1",
        )
        .get(row.id) as { home_dir: string } | undefined;
      if (lastRun) {
        const nativeTitle = readNativeTitle(lastRun.home_dir, row.runtime as Runtime, row.resume_target);
        if (nativeTitle) {
          row.title = nativeTitle;
          db.prepare('UPDATE sessions SET title = ? WHERE id = ?').run(nativeTitle, row.id);
        }
      }
    }
  }
}

export class SessionService {
  constructor(private readonly db: DB) {}

  list(opts: ListOptions = {}): Session[] {
    const sql = opts.includeArchived
      ? 'SELECT * FROM sessions ORDER BY updated_at DESC'
      : 'SELECT * FROM sessions WHERE archived_at IS NULL ORDER BY updated_at DESC';
    const rows = this.db.prepare(sql).all() as SessionRow[];
    backfillSessionTitles(this.db, rows);
    return rows.map(rowToSession);
  }

  get(id: string): Session | undefined {
    const row = this.db.prepare('SELECT * FROM sessions WHERE id = ?').get(id) as
      | SessionRow
      | undefined;
    return row ? rowToSession(row) : undefined;
  }

  create(input: CreateSessionInput): Session {
    if (input.runtime !== 'claude' && input.runtime !== 'codex') {
      throw new Error('runtime_invalid');
    }
    const permissionMode: PermissionMode = input.permissionMode ?? 'standard';
    if (permissionMode !== 'standard' && permissionMode !== 'yolo') {
      throw new Error('permission_mode_invalid');
    }
    const cwd = input.cwd === undefined ? DEFAULT_CWD : validateCwd(input.cwd);
    const title = input.title?.trim() || `${input.runtime} session`;
    const id = randomUUID();
    const now = Date.now();
    this.db
      .prepare(
        `INSERT INTO sessions (
           id, title, runtime, cwd, profile_id, model, permission_mode,
           resume_target, status, last_seq, created_at, updated_at, archived_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, 'idle', 0, ?, ?, NULL)`,
      )
      .run(
        id,
        title,
        input.runtime,
        cwd,
        input.profileId ?? null,
        input.model ?? null,
        permissionMode,
        now,
        now,
      );
    const row = this.db.prepare('SELECT * FROM sessions WHERE id = ?').get(id) as SessionRow;
    return rowToSession(row);
  }

  updateSettings(id: string, patch: UpdateSettingsInput): Session {
    const existing = this.get(id);
    if (!existing) throw new Error('session_not_found');
    const sets: string[] = [];
    const params: Array<string | number | null> = [];
    if (patch.title !== undefined) {
      const t = patch.title.trim();
      if (!t) throw new Error('title_empty');
      sets.push('title = ?');
      params.push(t);
    }
    if (patch.cwd !== undefined) {
      sets.push('cwd = ?');
      params.push(validateCwd(patch.cwd));
    }
    if (patch.profileId !== undefined) {
      sets.push('profile_id = ?');
      params.push(patch.profileId);
    }
    if (patch.model !== undefined) {
      sets.push('model = ?');
      params.push(patch.model);
    }
    if (patch.permissionMode !== undefined) {
      if (patch.permissionMode !== 'standard' && patch.permissionMode !== 'yolo') {
        throw new Error('permission_mode_invalid');
      }
      sets.push('permission_mode = ?');
      params.push(patch.permissionMode);
    }
    if (sets.length === 0) return existing;
    sets.push('updated_at = ?');
    params.push(Date.now());
    params.push(id);
    this.db.prepare(`UPDATE sessions SET ${sets.join(', ')} WHERE id = ?`).run(...params);
    return this.get(id)!;
  }

  updateRuntimeSession(id: string, resumeTarget: string | null): void {
    const r = this.db
      .prepare('UPDATE sessions SET resume_target = ?, updated_at = ? WHERE id = ?')
      .run(resumeTarget, Date.now(), id);
    if (r.changes === 0) throw new Error('session_not_found');
  }

  archive(id: string): Session {
    const existing = this.get(id);
    if (!existing) throw new Error('session_not_found');
    if (existing.archivedAt !== null) return existing;
    const now = Date.now();
    this.db
      .prepare('UPDATE sessions SET archived_at = ?, updated_at = ? WHERE id = ?')
      .run(now, now, id);
    return this.get(id)!;
  }

  delete(id: string): void {
    const existing = this.get(id);
    if (!existing) throw new Error('session_not_found');
    if (existing.status === 'running') throw new Error('session_running');
    const rows = this.db
      .prepare('SELECT home_dir FROM runs WHERE session_id = ?')
      .all(id) as RunHomeRow[];
    for (const row of rows) {
      try {
        rmSync(row.home_dir, { recursive: true, force: true });
      } catch {
        /* ignore filesystem cleanup errors */
      }
    }
    this.db.prepare('DELETE FROM sessions WHERE id = ?').run(id);
  }
}
