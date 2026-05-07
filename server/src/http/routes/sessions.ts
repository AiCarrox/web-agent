import { Hono } from 'hono';
import type { DB } from '../../db/database.js';
import type { SessionService, Session } from '../../session/session.service.js';
import { backfillSessionTitles, type SessionRow } from '../../session/session.service.js';

export interface SessionsRouterDeps {
  db: DB;
  sessions: SessionService;
}

interface RunRow {
  id: string;
  session_id: string;
  runtime: string;
  permission_mode: string;
  cwd: string;
  pid: number | null;
  status: string;
  exit_code: number | null;
  abort_reason: string | null;
  started_at: number;
  ended_at: number | null;
}

interface EventRow {
  session_id: string;
  seq: number;
  run_id: string;
  type: string;
  payload: string;
  raw_ref: string | null;
  created_at: number;
}

const EVENTS_DEFAULT_LIMIT = 200;
const EVENTS_MAX_LIMIT = 500;
const SESSIONS_DEFAULT_LIMIT = 50;
const SESSIONS_MAX_LIMIT = 200;

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isOptionalString(v: unknown): v is string | undefined {
  return v === undefined || typeof v === 'string';
}

function isOptionalNullableString(v: unknown): v is string | null | undefined {
  return v === undefined || v === null || typeof v === 'string';
}

interface CreateBody {
  runtime: 'claude' | 'codex';
  title?: string;
  cwd?: string;
  profileId?: string | null;
  model?: string | null;
  permissionMode?: 'standard' | 'yolo';
}

interface PatchBody {
  title?: string;
  cwd?: string;
  profileId?: string | null;
  model?: string | null;
  permissionMode?: 'standard' | 'yolo';
}

function parseCreateBody(v: unknown): CreateBody | string {
  if (!isObject(v)) return 'body_must_be_object';
  if (v['runtime'] !== 'claude' && v['runtime'] !== 'codex') return 'runtime_invalid';
  if (!isOptionalString(v['title'])) return 'title_invalid';
  if (!isOptionalString(v['cwd'])) return 'cwd_invalid';
  if (!isOptionalNullableString(v['profileId'])) return 'profileId_invalid';
  if (!isOptionalNullableString(v['model'])) return 'model_invalid';
  if (
    v['permissionMode'] !== undefined &&
    v['permissionMode'] !== 'standard' &&
    v['permissionMode'] !== 'yolo'
  ) {
    return 'permission_mode_invalid';
  }
  const out: CreateBody = { runtime: v['runtime'] };
  if (typeof v['title'] === 'string') out.title = v['title'];
  if (typeof v['cwd'] === 'string') out.cwd = v['cwd'];
  if (v['profileId'] !== undefined) out.profileId = v['profileId'] as string | null;
  if (v['model'] !== undefined) out.model = v['model'] as string | null;
  if (v['permissionMode'] !== undefined) out.permissionMode = v['permissionMode'];
  return out;
}

function parsePatchBody(v: unknown): PatchBody | string {
  if (!isObject(v)) return 'body_must_be_object';
  if (!isOptionalString(v['title'])) return 'title_invalid';
  if (!isOptionalString(v['cwd'])) return 'cwd_invalid';
  if (!isOptionalNullableString(v['profileId'])) return 'profileId_invalid';
  if (!isOptionalNullableString(v['model'])) return 'model_invalid';
  if (
    v['permissionMode'] !== undefined &&
    v['permissionMode'] !== 'standard' &&
    v['permissionMode'] !== 'yolo'
  ) {
    return 'permission_mode_invalid';
  }
  const out: PatchBody = {};
  if (typeof v['title'] === 'string') out.title = v['title'];
  if (typeof v['cwd'] === 'string') out.cwd = v['cwd'];
  if (v['profileId'] !== undefined) out.profileId = v['profileId'] as string | null;
  if (v['model'] !== undefined) out.model = v['model'] as string | null;
  if (v['permissionMode'] !== undefined) out.permissionMode = v['permissionMode'];
  return out;
}

function toSessionItem(s: Session) {
  return {
    id: s.id,
    title: s.title,
    runtime: s.runtime,
    cwd: s.cwd,
    profileId: s.profileId,
    model: s.model,
    permissionMode: s.permissionMode,
    resumeTarget: s.resumeTarget,
    status: s.status,
    lastSeq: s.lastSeq,
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
    archivedAt: s.archivedAt,
  };
}

function toRunItem(r: RunRow) {
  return {
    id: r.id,
    sessionId: r.session_id,
    runtime: r.runtime,
    permissionMode: r.permission_mode,
    cwd: r.cwd,
    pid: r.pid,
    status: r.status,
    exitCode: r.exit_code,
    abortReason: r.abort_reason,
    startedAt: r.started_at,
    endedAt: r.ended_at,
  };
}

function toEventItem(e: EventRow) {
  let payload: unknown = null;
  try {
    payload = JSON.parse(e.payload);
  } catch {
    payload = e.payload;
  }
  let rawRef: unknown = null;
  if (e.raw_ref) {
    try {
      rawRef = JSON.parse(e.raw_ref);
    } catch {
      rawRef = null;
    }
  }
  return {
    sessionId: e.session_id,
    seq: e.seq,
    runId: e.run_id,
    type: e.type,
    payload,
    rawRef,
    createdAt: e.created_at,
  };
}

function rowToSessionItem(row: SessionRow) {
  return {
    id: row.id,
    title: row.title,
    runtime: row.runtime,
    cwd: row.cwd,
    profileId: row.profile_id,
    model: row.model,
    permissionMode: row.permission_mode,
    resumeTarget: row.resume_target,
    status: row.status,
    lastSeq: row.last_seq,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    archivedAt: row.archived_at,
  };
}

function encodeCursor(updatedAt: number, id: string): string {
  return Buffer.from(`${updatedAt}|${id}`, 'utf8').toString('base64url');
}

function decodeCursor(s: string): { updatedAt: number; id: string } | null {
  try {
    const raw = Buffer.from(s, 'base64url').toString('utf8');
    const idx = raw.indexOf('|');
    if (idx <= 0) return null;
    const t = Number(raw.slice(0, idx));
    const id = raw.slice(idx + 1);
    if (!Number.isFinite(t) || !id) return null;
    return { updatedAt: t, id };
  } catch {
    return null;
  }
}

function err(code: string, message: string) {
  return { error: { code, message } } as const;
}

function mapServiceError(e: unknown): { status: 400 | 404; body: ReturnType<typeof err> } {
  const m = e instanceof Error ? e.message : String(e);
  switch (m) {
    case 'cwd_must_be_absolute':
      return { status: 400, body: err('cwd_must_be_absolute', 'cwd must be absolute') };
    case 'cwd_not_a_directory':
      return { status: 400, body: err('cwd_not_a_directory', 'cwd is not a directory') };
    case 'runtime_invalid':
      return { status: 400, body: err('runtime_invalid', 'runtime must be claude or codex') };
    case 'permission_mode_invalid':
      return {
        status: 400,
        body: err('permission_mode_invalid', 'permissionMode must be standard or yolo'),
      };
    case 'title_empty':
      return { status: 400, body: err('title_empty', 'title cannot be empty') };
    case 'session_not_found':
      return { status: 404, body: err('session_not_found', 'session not found') };
    default:
      return { status: 400, body: err('bad_request', m) };
  }
}

export function createSessionsRouter(deps: SessionsRouterDeps): Hono {
  const r = new Hono();

  r.post('/api/sessions', async (c) => {
    const json = await c.req.json().catch(() => null);
    const parsed = parseCreateBody(json);
    if (typeof parsed === 'string') {
      return c.json(err(parsed, parsed), 400);
    }
    try {
      const s = deps.sessions.create(parsed);
      return c.json(toSessionItem(s), 201);
    } catch (e) {
      const { status, body } = mapServiceError(e);
      return c.json(body, status);
    }
  });

  r.get('/api/sessions', (c) => {
    const limitRaw = Number(c.req.query('limit') ?? SESSIONS_DEFAULT_LIMIT);
    const limit = Number.isFinite(limitRaw)
      ? Math.max(1, Math.min(SESSIONS_MAX_LIMIT, Math.floor(limitRaw)))
      : SESSIONS_DEFAULT_LIMIT;
    const cursor = c.req.query('cursor');
    const includeArchived = c.req.query('includeArchived') === '1';

    const where: string[] = [];
    const params: Array<string | number> = [];
    if (!includeArchived) where.push('archived_at IS NULL');
    if (cursor) {
      const dec = decodeCursor(cursor);
      if (!dec) return c.json(err('cursor_invalid', 'cursor invalid'), 400);
      where.push('(updated_at < ? OR (updated_at = ? AND id < ?))');
      params.push(dec.updatedAt, dec.updatedAt, dec.id);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const sql = `SELECT * FROM sessions ${whereSql} ORDER BY updated_at DESC, id DESC LIMIT ?`;
    params.push(limit + 1);

    const rows = deps.db.prepare(sql).all(...params) as SessionRow[];
    backfillSessionTitles(deps.db, rows);
    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const items = page.map(rowToSessionItem);
    const last = page[page.length - 1];
    const nextCursor = hasMore && last ? encodeCursor(last.updated_at, last.id) : null;
    return c.json({ items, cursor: nextCursor });
  });

  r.get('/api/sessions/:id', (c) => {
    const id = c.req.param('id');
    const s = deps.sessions.get(id);
    if (!s) return c.json(err('session_not_found', 'session not found'), 404);
    return c.json(toSessionItem(s));
  });

  r.patch('/api/sessions/:id', async (c) => {
    const id = c.req.param('id');
    const json = await c.req.json().catch(() => null);
    const parsed = parsePatchBody(json);
    if (typeof parsed === 'string') {
      return c.json(err(parsed, parsed), 400);
    }
    try {
      const s = deps.sessions.updateSettings(id, parsed);
      return c.json(toSessionItem(s));
    } catch (e) {
      const { status, body } = mapServiceError(e);
      return c.json(body, status);
    }
  });

  r.delete('/api/sessions/:id', (c) => {
    const id = c.req.param('id');
    try {
      deps.sessions.delete(id);
      return c.body(null, 204);
    } catch (e) {
      const { status, body } = mapServiceError(e);
      return c.json(body, status);
    }
  });

  r.get('/api/sessions/:id/events', (c) => {
    const id = c.req.param('id');
    const exists = deps.db.prepare('SELECT 1 AS x FROM sessions WHERE id = ?').get(id) as
      | { x: number }
      | undefined;
    if (!exists) return c.json(err('session_not_found', 'session not found'), 404);

    const fromSeqRaw = Number(c.req.query('fromSeq') ?? 0);
    const fromSeq = Number.isFinite(fromSeqRaw) ? Math.max(0, Math.floor(fromSeqRaw)) : 0;
    const limitRaw = Number(c.req.query('limit') ?? EVENTS_DEFAULT_LIMIT);
    const limit = Number.isFinite(limitRaw)
      ? Math.max(1, Math.min(EVENTS_MAX_LIMIT, Math.floor(limitRaw)))
      : EVENTS_DEFAULT_LIMIT;

    const rows = deps.db
      .prepare(
        `SELECT session_id, seq, run_id, type, payload, raw_ref, created_at
         FROM events WHERE session_id = ? AND seq > ? ORDER BY seq ASC LIMIT ?`,
      )
      .all(id, fromSeq, limit + 1) as EventRow[];
    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const items = page.map(toEventItem);
    const lastEvent = page[page.length - 1];
    const nextFromSeq = hasMore && lastEvent ? lastEvent.seq : null;
    return c.json({ items, nextFromSeq });
  });

  r.get('/api/sessions/:id/runs', (c) => {
    const id = c.req.param('id');
    const exists = deps.db.prepare('SELECT 1 AS x FROM sessions WHERE id = ?').get(id) as
      | { x: number }
      | undefined;
    if (!exists) return c.json(err('session_not_found', 'session not found'), 404);
    const rows = deps.db
      .prepare(
        `SELECT id, session_id, runtime, permission_mode, cwd, pid, status, exit_code,
                abort_reason, started_at, ended_at
         FROM runs WHERE session_id = ? ORDER BY started_at DESC`,
      )
      .all(id) as RunRow[];
    return c.json(rows.map(toRunItem));
  });

  return r;
}
