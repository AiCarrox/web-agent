import { Hono } from 'hono';
import type { DB } from '../../db/database.js';
import type { SessionService } from '../../session/session.service.js';

export interface CostRouterDeps {
  db: DB;
  sessions: SessionService;
}

interface CostRow {
  payload: string;
}

interface SessionExistsRow {
  id: string;
}

function err(code: string, message: string) {
  return { error: { code, message } } as const;
}

function readNumber(v: unknown): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  return 0;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function aggregate(rows: CostRow[]): {
  totalCostUsd: number;
  inputTokens: number;
  outputTokens: number;
  events: number;
} {
  let totalCostUsd = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  for (const r of rows) {
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(r.payload);
    } catch {
      continue;
    }
    if (!isRecord(parsed)) continue;
    totalCostUsd += readNumber(parsed['total_cost_usd']);
    const usage = parsed['usage'];
    if (isRecord(usage)) {
      inputTokens += readNumber(usage['input_tokens']);
      outputTokens += readNumber(usage['output_tokens']);
    } else {
      inputTokens += readNumber(parsed['input_tokens']);
      outputTokens += readNumber(parsed['output_tokens']);
    }
  }
  return { totalCostUsd, inputTokens, outputTokens, events: rows.length };
}

export function createCostRouter(deps: CostRouterDeps): Hono {
  const r = new Hono();

  r.get('/api/sessions/:id/cost-summary', (c) => {
    const id = c.req.param('id');
    const exists = deps.db
      .prepare('SELECT id FROM sessions WHERE id = ?')
      .get(id) as SessionExistsRow | undefined;
    if (!exists) {
      return c.json(err('session_not_found', 'session not found'), 404);
    }
    const rows = deps.db
      .prepare('SELECT payload FROM events WHERE session_id = ? AND type = ?')
      .all(id, 'cost') as CostRow[];
    const agg = aggregate(rows);
    return c.json({
      sessionId: id,
      totalCostUsd: agg.totalCostUsd,
      inputTokens: agg.inputTokens,
      outputTokens: agg.outputTokens,
      events: agg.events,
    });
  });

  return r;
}
