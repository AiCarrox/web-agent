import type { DB } from '../db/database.js';
import { TextDeltaBatcher, type BatcherOptions } from './text-delta-batcher.js';

export interface RawRef {
  fileType: 'stdout' | 'stderr';
  byteOffset: number;
  byteLen: number;
}

export interface EventLogOptions {
  batcher?: BatcherOptions;
}

export interface AppendedEvent {
  sessionId: string;
  runId: string;
  seq: number;
  type: string;
  payload: unknown;
  createdAt: number;
}

export type AppendedListener = (e: AppendedEvent) => void;

export class EventLogService {
  private readonly batcher: TextDeltaBatcher;
  private readonly listeners = new Set<AppendedListener>();

  constructor(
    private readonly db: DB,
    opts: EventLogOptions = {},
  ) {
    this.batcher = new TextDeltaBatcher(
      (b) =>
        this.insertRaw(b.sessionId, b.runId, 'text_delta', { text: b.text }, null),
      opts.batcher,
    );
  }

  append(
    sessionId: string,
    runId: string,
    type: string,
    payload: unknown,
    rawRef: RawRef | null = null,
  ): void {
    if (type === 'text_delta') {
      const text =
        payload && typeof payload === 'object' && 'text' in (payload as Record<string, unknown>)
          ? String((payload as { text: unknown }).text)
          : String(payload);
      this.batcher.feed(sessionId, runId, text);
      return;
    }
    this.batcher.flushNow(sessionId);
    this.insertRaw(sessionId, runId, type, payload, rawRef);
  }

  appendNow(sessionId: string): void {
    this.batcher.flushNow(sessionId);
  }

  shutdown(): void {
    this.batcher.flushAll();
  }

  onAppended(fn: AppendedListener): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private insertRaw(
    sessionId: string,
    runId: string,
    type: string,
    payload: unknown,
    rawRef: RawRef | null,
  ): void {
    let inserted: AppendedEvent | null = null;
    const tx = this.db.transaction(() => {
      const row = this.db
        .prepare(
          'UPDATE sessions SET last_seq = last_seq + 1, updated_at = ? WHERE id = ? RETURNING last_seq',
        )
        .get(Date.now(), sessionId) as { last_seq: number } | undefined;
      if (!row) throw new Error('session_not_found');
      const createdAt = Date.now();
      this.db
        .prepare(
          'INSERT INTO events (session_id, seq, run_id, type, payload, raw_ref, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        )
        .run(
          sessionId,
          row.last_seq,
          runId,
          type,
          JSON.stringify(payload),
          rawRef ? JSON.stringify(rawRef) : null,
          createdAt,
        );
      inserted = {
        sessionId,
        runId,
        seq: row.last_seq,
        type,
        payload,
        createdAt,
      };
    });
    tx();
    if (inserted) {
      for (const fn of this.listeners) {
        try {
          fn(inserted);
        } catch {
          /* ignore listener errors */
        }
      }
    }
  }
}
