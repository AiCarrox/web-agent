import { Hono } from 'hono';
import { stream } from 'hono/streaming';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import type { DB } from '../../db/database.js';

export interface RunsRawRouterDeps {
  db: DB;
}

const DEFAULT_LEN = 64 * 1024;
const MAX_LEN = 1024 * 1024;

function err(code: string, message: string) {
  return { error: { code, message } } as const;
}

function parseNonNegativeInt(s: string | undefined, fallback: number): number | null {
  if (s === undefined) return fallback;
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}

export function createRunsRawRouter(deps: RunsRawRouterDeps): Hono {
  const r = new Hono();

  r.get('/api/runs/:id/raw/stdout', (c) => {
    const id = c.req.param('id');
    const row = deps.db.prepare('SELECT raw_dir FROM runs WHERE id = ?').get(id) as
      | { raw_dir: string }
      | undefined;
    if (!row) return c.json(err('run_not_found', 'run not found'), 404);

    const offsetRaw = c.req.query('byteOffset');
    const lenRaw = c.req.query('byteLen');
    const offset = parseNonNegativeInt(offsetRaw, 0);
    const lenInput = parseNonNegativeInt(lenRaw, DEFAULT_LEN);
    if (offset === null) return c.json(err('byte_offset_invalid', 'byteOffset must be >= 0 integer'), 400);
    if (lenInput === null) return c.json(err('byte_len_invalid', 'byteLen must be >= 0 integer'), 400);
    const len = Math.min(lenInput, MAX_LEN);

    const filePath = join(row.raw_dir, 'stdout.jsonl');
    if (!existsSync(filePath)) {
      return c.json(err('raw_file_not_found', 'stdout.jsonl not found for run'), 404);
    }
    const st = statSync(filePath);
    const size = st.size;
    if (offset > size) {
      c.header('Content-Range', `bytes */${size}`);
      return c.json(err('range_not_satisfiable', 'byteOffset exceeds file size'), 416);
    }
    if (offset === size || len === 0) {
      c.header('Content-Type', 'application/octet-stream');
      c.header('Content-Length', '0');
      c.header('X-File-Size', String(size));
      c.header('X-Byte-Offset', String(offset));
      c.header('X-Byte-Len', '0');
      return c.body(null, 200);
    }
    const end = Math.min(offset + len, size);
    const actualLen = end - offset;

    c.header('Content-Type', 'application/octet-stream');
    c.header('Content-Length', String(actualLen));
    c.header('X-File-Size', String(size));
    c.header('X-Byte-Offset', String(offset));
    c.header('X-Byte-Len', String(actualLen));
    c.header('Accept-Ranges', 'bytes');

    return stream(c, async (s) => {
      const node = createReadStream(filePath, { start: offset, end: end - 1 });
      const web = Readable.toWeb(node) as unknown as ReadableStream<Uint8Array>;
      await s.pipe(web);
    });
  });

  return r;
}
