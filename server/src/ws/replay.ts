import type { DB } from '../db/database.js';

export interface ReplayEventRow {
  sessionId: string;
  seq: number;
  runId: string;
  eventType: string;
  payload: unknown;
  createdAt: number;
}

interface RawRow {
  session_id: string;
  seq: number;
  run_id: string;
  type: string;
  payload: string;
  created_at: number;
}

export function replayEvents(db: DB, sessionId: string, fromSeq: number): ReplayEventRow[] {
  const rows = db
    .prepare(
      'SELECT session_id, seq, run_id, type, payload, created_at FROM events WHERE session_id = ? AND seq > ? ORDER BY seq ASC',
    )
    .all(sessionId, fromSeq) as RawRow[];
  const out: ReplayEventRow[] = [];
  for (const r of rows) {
    let payload: unknown;
    try {
      payload = JSON.parse(r.payload);
    } catch {
      payload = r.payload;
    }
    out.push({
      sessionId: r.session_id,
      seq: r.seq,
      runId: r.run_id,
      eventType: r.type,
      payload,
      createdAt: r.created_at,
    });
  }
  return out;
}
