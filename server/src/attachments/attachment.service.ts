import { randomUUID, createHash } from 'node:crypto';
import { mkdirSync, writeFileSync, statSync, rmSync } from 'node:fs';
import { join, basename } from 'node:path';
import type { DB } from '../db/database.js';
import { isMimeAllowed } from './mime-whitelist.js';

export const ATTACHMENT_MAX_BYTES = 25 * 1024 * 1024;

export interface UploadInput {
  bytes: Buffer;
  filename: string;
  mime: string;
  sessionId?: string | null;
  runId?: string | null;
}

export interface AttachmentRow {
  id: string;
  sessionId: string | null;
  runId: string | null;
  userLabel: string;
  storedName: string;
  absPath: string;
  mime: string;
  sizeBytes: number;
  sha256: string;
  createdAt: number;
  consumedAt: number | null;
}

interface RawRow {
  id: string;
  session_id: string | null;
  run_id: string | null;
  user_label: string;
  stored_name: string;
  abs_path: string;
  mime: string;
  size_bytes: number;
  sha256: string;
  created_at: number;
  consumed_at: number | null;
}

function rowToAttachment(r: RawRow): AttachmentRow {
  return {
    id: r.id,
    sessionId: r.session_id,
    runId: r.run_id,
    userLabel: r.user_label,
    storedName: r.stored_name,
    absPath: r.abs_path,
    mime: r.mime,
    sizeBytes: r.size_bytes,
    sha256: r.sha256,
    createdAt: r.created_at,
    consumedAt: r.consumed_at,
  };
}

function safeStoredName(filename: string): string {
  const base = basename(filename || 'file');
  const cleaned = base.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 200);
  return cleaned || 'file';
}

export class AttachmentService {
  constructor(
    private readonly db: DB,
    private readonly rootDir: string = '/app/data/attachments',
  ) {}

  upload(input: UploadInput): AttachmentRow {
    if (!isMimeAllowed(input.mime)) {
      throw new Error('attachment_mime_disallowed');
    }
    if (input.bytes.length > ATTACHMENT_MAX_BYTES) {
      throw new Error('attachment_too_large');
    }
    const id = randomUUID();
    const now = Date.now();
    const d = new Date(now);
    const yyyy = String(d.getUTCFullYear());
    const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
    const dir = join(this.rootDir, yyyy, mm, id);
    mkdirSync(dir, { recursive: true });
    const storedName = safeStoredName(input.filename);
    const absPath = join(dir, storedName);
    writeFileSync(absPath, input.bytes);
    const sha256 = createHash('sha256').update(input.bytes).digest('hex');
    this.db
      .prepare(
        `INSERT INTO attachments (
           id, session_id, run_id, user_label, stored_name, abs_path,
           mime, size_bytes, sha256, created_at, consumed_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
      )
      .run(
        id,
        input.sessionId ?? null,
        input.runId ?? null,
        input.filename,
        storedName,
        absPath,
        input.mime,
        input.bytes.length,
        sha256,
        now,
      );
    return {
      id,
      sessionId: input.sessionId ?? null,
      runId: input.runId ?? null,
      userLabel: input.filename,
      storedName,
      absPath,
      mime: input.mime,
      sizeBytes: input.bytes.length,
      sha256,
      createdAt: now,
      consumedAt: null,
    };
  }

  listByIds(ids: readonly string[]): AttachmentRow[] {
    if (ids.length === 0) return [];
    const placeholders = ids.map(() => '?').join(',');
    const rows = this.db
      .prepare(`SELECT * FROM attachments WHERE id IN (${placeholders})`)
      .all(...ids) as RawRow[];
    return rows.map(rowToAttachment);
  }

  markConsumed(ids: readonly string[], runId: string): number {
    if (ids.length === 0) return 0;
    const placeholders = ids.map(() => '?').join(',');
    const r = this.db
      .prepare(
        `UPDATE attachments SET run_id = ?, consumed_at = ? WHERE id IN (${placeholders})`,
      )
      .run(runId, Date.now(), ...ids);
    return r.changes;
  }

  delete(id: string): boolean {
    const row = this.db.prepare('SELECT abs_path FROM attachments WHERE id = ?').get(id) as
      | { abs_path: string }
      | undefined;
    if (!row) return false;
    const r = this.db.prepare('DELETE FROM attachments WHERE id = ?').run(id);
    if (r.changes === 0) return false;
    try {
      rmSync(row.abs_path, { force: true });
      const dir = row.abs_path.substring(0, row.abs_path.lastIndexOf('/'));
      const st = statSync(dir);
      if (st.isDirectory()) {
        rmSync(dir, { recursive: true, force: true });
      }
    } catch {
      /* ignore */
    }
    return true;
  }
}
