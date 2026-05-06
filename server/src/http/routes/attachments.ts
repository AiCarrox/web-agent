import { Hono } from 'hono';
import { stream } from 'hono/streaming';
import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';
import type { AttachmentService, AttachmentRow } from '../../attachments/attachment.service.js';

export interface AttachmentsRouterDeps {
  attachments: AttachmentService;
}

function err(code: string, message: string) {
  return { error: { code, message } } as const;
}

function toDto(a: AttachmentRow) {
  return {
    id: a.id,
    sessionId: a.sessionId,
    runId: a.runId,
    userLabel: a.userLabel,
    storedName: a.storedName,
    absPath: a.absPath,
    insertText: `[引用：${a.absPath}]`,
    mime: a.mime,
    sizeBytes: a.sizeBytes,
    sha256: a.sha256,
    createdAt: a.createdAt,
    consumedAt: a.consumedAt,
  };
}

function mapServiceError(e: unknown): { status: number; body: ReturnType<typeof err> } {
  const m = e instanceof Error ? e.message : String(e);
  switch (m) {
    case 'attachment_mime_disallowed':
      return { status: 415, body: err('attachment_mime_disallowed', 'mime not allowed') };
    case 'attachment_too_large':
      return { status: 413, body: err('attachment_too_large', 'attachment too large') };
    default:
      return { status: 400, body: err('bad_request', m) };
  }
}

export function createAttachmentsRouter(deps: AttachmentsRouterDeps): Hono {
  const r = new Hono();

  r.post('/api/attachments', async (c) => {
    let form: FormData;
    try {
      form = await c.req.formData();
    } catch {
      return c.json(err('multipart_parse_failed', 'multipart parse failed'), 400);
    }
    const file = form.get('file');
    if (!(file instanceof File)) {
      return c.json(err('file_field_required', 'file field required'), 400);
    }
    const sessionIdRaw = form.get('sessionId');
    const runIdRaw = form.get('runId');
    const sessionId =
      typeof sessionIdRaw === 'string' && sessionIdRaw.length > 0 ? sessionIdRaw : null;
    const runId = typeof runIdRaw === 'string' && runIdRaw.length > 0 ? runIdRaw : null;

    const arrayBuf = await file.arrayBuffer();
    const bytes = Buffer.from(arrayBuf);
    const filename = file.name || 'file';
    const mime = file.type || 'application/octet-stream';

    try {
      const rowOut = deps.attachments.upload({ bytes, filename, mime, sessionId, runId });
      return c.json(toDto(rowOut), 201);
    } catch (e) {
      const { status, body } = mapServiceError(e);
      return c.json(body, status as 400 | 413 | 415);
    }
  });

  r.get('/api/attachments/:id', (c) => {
    const id = c.req.param('id');
    const rows = deps.attachments.listByIds([id]);
    if (rows.length === 0 || !rows[0]) {
      return c.json(err('attachment_not_found', 'attachment not found'), 404);
    }
    return c.json(toDto(rows[0]));
  });

  r.get('/api/attachments/:id/raw', (c) => {
    const id = c.req.param('id');
    const rows = deps.attachments.listByIds([id]);
    if (rows.length === 0 || !rows[0]) {
      return c.json(err('attachment_not_found', 'attachment not found'), 404);
    }
    const row = rows[0];
    c.header('Content-Type', row.mime);
    c.header('Content-Length', String(row.sizeBytes));
    c.header(
      'Content-Disposition',
      `inline; filename="${row.storedName.replace(/"/g, '_')}"`,
    );
    return stream(c, async (s) => {
      const node = createReadStream(row.absPath);
      const web = Readable.toWeb(node) as unknown as ReadableStream<Uint8Array>;
      await s.pipe(web);
    });
  });

  r.delete('/api/attachments/:id', (c) => {
    const id = c.req.param('id');
    const ok = deps.attachments.delete(id);
    if (!ok) return c.json(err('attachment_not_found', 'attachment not found'), 404);
    return c.body(null, 204);
  });

  return r;
}
