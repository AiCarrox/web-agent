import type { DB } from '../db/database.js';

export const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;
export const RESPONSE_POINTER_MAX_BYTES = 200;

export interface IdempotencyServiceOptions {
  ttlMs?: number;
  now?: () => number;
}

export type ResponseStatus = 'ok' | 'error';

export interface ExecResult {
  status: ResponseStatus;
  pointer: unknown;
}

export interface IdempotencyResult extends ExecResult {
  cached: boolean;
}

interface RawRow {
  scope: string;
  request_hash: string;
  response_status: ResponseStatus;
  response_pointer: string | null;
  expires_at: number;
}

export class IdempotencyService {
  private readonly ttlMs: number;
  private readonly now: () => number;
  private readonly inflight = new Map<string, Promise<IdempotencyResult>>();

  constructor(
    private readonly db: DB,
    opts: IdempotencyServiceOptions = {},
  ) {
    this.ttlMs = opts.ttlMs ?? DEFAULT_TTL_MS;
    this.now = opts.now ?? Date.now;
  }

  async withKey(
    clientOpId: string,
    scope: string,
    requestHash: string,
    exec: () => Promise<ExecResult> | ExecResult,
  ): Promise<IdempotencyResult> {
    const hit = this.lookupFresh(clientOpId);
    if (hit) return { ...hit, cached: true };

    const existing = this.inflight.get(clientOpId);
    if (existing) return existing;

    const p = (async (): Promise<IdempotencyResult> => {
      const fresh = await exec();
      const pointerJson = JSON.stringify(fresh.pointer ?? null);
      if (Buffer.byteLength(pointerJson, 'utf8') > RESPONSE_POINTER_MAX_BYTES) {
        throw new Error('response_pointer_too_large');
      }
      const t = this.now();
      const r = this.db
        .prepare(
          'INSERT OR IGNORE INTO idempotency_keys (client_op_id, scope, request_hash, response_status, response_pointer, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        )
        .run(clientOpId, scope, requestHash, fresh.status, pointerJson, t, t + this.ttlMs);
      if (r.changes === 0) {
        const reread = this.lookupFresh(clientOpId);
        if (reread) return { ...reread, cached: true };
      }
      return { ...fresh, cached: false };
    })();

    this.inflight.set(clientOpId, p);
    try {
      return await p;
    } finally {
      this.inflight.delete(clientOpId);
    }
  }

  lookup(clientOpId: string): IdempotencyResult | null {
    const hit = this.lookupFresh(clientOpId);
    if (!hit) return null;
    return { ...hit, cached: true };
  }

  sweepExpired(): number {
    const r = this.db
      .prepare('DELETE FROM idempotency_keys WHERE expires_at < ?')
      .run(this.now());
    return r.changes;
  }

  private lookupFresh(clientOpId: string): ExecResult | null {
    const row = this.db
      .prepare(
        'SELECT scope, request_hash, response_status, response_pointer, expires_at FROM idempotency_keys WHERE client_op_id = ?',
      )
      .get(clientOpId) as RawRow | undefined;
    if (!row) return null;
    if (row.expires_at <= this.now()) {
      this.db
        .prepare('DELETE FROM idempotency_keys WHERE client_op_id = ?')
        .run(clientOpId);
      return null;
    }
    let pointer: unknown = null;
    if (row.response_pointer != null) {
      try {
        pointer = JSON.parse(row.response_pointer);
      } catch {
        pointer = row.response_pointer;
      }
    }
    return { status: row.response_status, pointer };
  }
}
