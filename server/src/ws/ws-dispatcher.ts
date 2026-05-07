import type { WebSocket } from 'ws';
import type { RuntimeAttachmentRef } from '@web-agent/shared';
import type { AttachmentRow, AttachmentService } from '../attachments/attachment.service.js';
import type { ProcessRegistry } from '../process/process-registry.js';
import type { SessionService, Runtime, PermissionMode } from '../session/session.service.js';
import type { IdempotencyService } from '../idempotency/idempotency.service.js';
import type { DB } from '../db/database.js';

interface InteractionRow {
  id: string;
  run_id: string;
  session_id: string;
  status: string;
  kind: string;
  options: string | null;
}

interface RunBriefRow {
  id: string;
  session_id: string;
  status: string;
}

export interface DispatcherDeps {
  db: DB;
  sessions: SessionService;
  attachments: AttachmentService;
  processRegistry: ProcessRegistry;
  idempotency: IdempotencyService;
  send: (ws: WebSocket, payload: unknown) => void;
  broadcastInteractionResolved: (payload: {
    sessionId: string;
    interactionId: string;
    resolution: unknown;
    resolver?: string;
  }) => void;
}

export interface SessionCreateInput {
  type: 'session.create';
  clientOpId: string;
  title?: string;
  runtime?: Runtime;
  cwd?: string;
  profileId?: string;
  model?: string;
  permissionMode?: PermissionMode;
  resumeTarget?: string;
}

export interface SessionRenameInput {
  type: 'session.rename';
  clientOpId: string;
  sessionId: string;
  title: string;
}

export interface SessionDeleteInput {
  type: 'session.delete';
  clientOpId: string;
  sessionId: string;
}

export interface RunCreateInput {
  type: 'run.create';
  clientOpId: string;
  sessionId: string;
  message: string;
  attachments: string[];
  permissionMode?: PermissionMode;
}

export interface RunAbortInput {
  type: 'run.abort';
  clientOpId: string;
  sessionId: string;
  runId: string;
  reason?: string;
}

export interface MessageSendInput {
  type: 'message.send';
  clientOpId: string;
  sessionId: string;
  text: string;
  attachments: string[];
}

export interface InteractionResolveInput {
  type: 'interaction.resolve';
  clientOpId: string;
  interactionId: string;
  resolution?: unknown;
}

function sendError(
  send: (ws: WebSocket, payload: unknown) => void,
  ws: WebSocket,
  clientOpId: string,
  code: string,
  message: string,
  retriable = false,
): void {
  send(ws, { type: 'error', code, message, clientOpId, retriable });
}

export class WsDispatcher {
  constructor(private readonly deps: DispatcherDeps) {}

  async handleSessionCreate(ws: WebSocket, msg: SessionCreateInput): Promise<void> {
    const { send } = this.deps;
    const r = await this.deps.idempotency.withKey(
      msg.clientOpId,
      'session.create',
      msg.clientOpId,
      () => {
        try {
          const s = this.deps.sessions.create({
            runtime: msg.runtime ?? 'claude',
            ...(msg.title !== undefined ? { title: msg.title } : {}),
            ...(msg.cwd !== undefined ? { cwd: msg.cwd } : {}),
            ...(msg.profileId !== undefined ? { profileId: msg.profileId } : {}),
            ...(msg.model !== undefined ? { model: msg.model } : {}),
            ...(msg.permissionMode !== undefined ? { permissionMode: msg.permissionMode } : {}),
          });
          if (msg.resumeTarget !== undefined) {
            this.deps.sessions.updateRuntimeSession(s.id, msg.resumeTarget);
          }
          return { status: 'ok' as const, pointer: { sessionId: s.id } };
        } catch (e) {
          return {
            status: 'error' as const,
            pointer: { code: e instanceof Error ? e.message : 'unknown' },
          };
        }
      },
    );
    if (r.status === 'error') {
      const code = (r.pointer as { code?: string } | null)?.code ?? 'unknown';
      sendError(send, ws, msg.clientOpId, code, code);
      return;
    }
    const sessionId = (r.pointer as { sessionId: string }).sessionId;
    const s = this.deps.sessions.get(sessionId);
    send(ws, {
      type: 'session.created',
      clientOpId: msg.clientOpId,
      session: s,
    });
  }

  async handleSessionRename(ws: WebSocket, msg: SessionRenameInput): Promise<void> {
    const { send } = this.deps;
    const r = await this.deps.idempotency.withKey(
      msg.clientOpId,
      'session.rename',
      msg.clientOpId,
      () => {
        try {
          this.deps.sessions.updateSettings(msg.sessionId, { title: msg.title });
          return { status: 'ok' as const, pointer: { sessionId: msg.sessionId } };
        } catch (e) {
          return {
            status: 'error' as const,
            pointer: { code: e instanceof Error ? e.message : 'unknown' },
          };
        }
      },
    );
    if (r.status === 'error') {
      const code = (r.pointer as { code?: string } | null)?.code ?? 'unknown';
      sendError(send, ws, msg.clientOpId, code, code);
      return;
    }
    send(ws, {
      type: 'session.renamed',
      clientOpId: msg.clientOpId,
      sessionId: msg.sessionId,
      title: msg.title,
    });
  }

  async handleSessionDelete(ws: WebSocket, msg: SessionDeleteInput): Promise<void> {
    const { send } = this.deps;
    const r = await this.deps.idempotency.withKey(
      msg.clientOpId,
      'session.delete',
      msg.clientOpId,
      () => {
        try {
          this.deps.sessions.delete(msg.sessionId);
          return { status: 'ok' as const, pointer: { sessionId: msg.sessionId } };
        } catch (e) {
          return {
            status: 'error' as const,
            pointer: { code: e instanceof Error ? e.message : 'unknown' },
          };
        }
      },
    );
    if (r.status === 'error') {
      const code = (r.pointer as { code?: string } | null)?.code ?? 'unknown';
      sendError(send, ws, msg.clientOpId, code, code);
      return;
    }
    send(ws, {
      type: 'session.deleted',
      clientOpId: msg.clientOpId,
      sessionId: msg.sessionId,
    });
  }

  async handleRunCreate(ws: WebSocket, msg: RunCreateInput): Promise<void> {
    const { send } = this.deps;
    const r = await this.deps.idempotency.withKey(
      msg.clientOpId,
      'run.create',
      msg.clientOpId,
      async () => {
        try {
          if (msg.permissionMode !== undefined) {
            this.deps.sessions.updateSettings(msg.sessionId, {
              permissionMode: msg.permissionMode,
            });
          }
          const attachmentIds = uniqueIds(msg.attachments ?? []);
          const attachments = this.resolveAttachments(msg.sessionId, attachmentIds);
          const start = await this.deps.processRegistry.start({
            sessionId: msg.sessionId,
            message: msg.message,
            attachments,
            ...(msg.permissionMode !== undefined
              ? { permissionModeOverride: msg.permissionMode }
              : {}),
          });
          this.deps.attachments.markConsumed(attachmentIds, start.runId);
          return {
            status: 'ok' as const,
            pointer: { runId: start.runId, status: start.status },
          };
        } catch (e) {
          return {
            status: 'error' as const,
            pointer: { code: e instanceof Error ? e.message : 'unknown' },
          };
        }
      },
    );
    if (r.status === 'error') {
      const code = (r.pointer as { code?: string } | null)?.code ?? 'unknown';
      sendError(send, ws, msg.clientOpId, code, code);
      return;
    }
    const p = r.pointer as { runId: string; status: string };
    send(ws, {
      type: 'run.created',
      clientOpId: msg.clientOpId,
      sessionId: msg.sessionId,
      runId: p.runId,
      status: p.status,
    });
  }

  async handleRunAbort(ws: WebSocket, msg: RunAbortInput): Promise<void> {
    const { send } = this.deps;
    const r = await this.deps.idempotency.withKey(
      msg.clientOpId,
      'run.abort',
      msg.clientOpId,
      () => {
        const out = this.deps.processRegistry.abort(msg.runId, msg.reason);
        if (!out.ok) {
          return {
            status: 'error' as const,
            pointer: { code: out.reason ?? 'abort_failed' },
          };
        }
        return { status: 'ok' as const, pointer: { runId: msg.runId } };
      },
    );
    if (r.status === 'error') {
      const code = (r.pointer as { code?: string } | null)?.code ?? 'unknown';
      sendError(send, ws, msg.clientOpId, code, code);
      return;
    }
    send(ws, {
      type: 'run.abort.ack',
      clientOpId: msg.clientOpId,
      sessionId: msg.sessionId,
      runId: msg.runId,
    });
  }

  async handleMessageSend(ws: WebSocket, msg: MessageSendInput): Promise<void> {
    const { send } = this.deps;
    const r = await this.deps.idempotency.withKey(
      msg.clientOpId,
      'message.send',
      msg.clientOpId,
      async () => {
        try {
          const attachmentIds = uniqueIds(msg.attachments ?? []);
          const attachments = this.resolveAttachments(msg.sessionId, attachmentIds);
          const start = await this.deps.processRegistry.start({
            sessionId: msg.sessionId,
            message: msg.text,
            attachments,
          });
          this.deps.attachments.markConsumed(attachmentIds, start.runId);
          return {
            status: 'ok' as const,
            pointer: { runId: start.runId, status: start.status },
          };
        } catch (e) {
          return {
            status: 'error' as const,
            pointer: { code: e instanceof Error ? e.message : 'unknown' },
          };
        }
      },
    );
    if (r.status === 'error') {
      const code = (r.pointer as { code?: string } | null)?.code ?? 'unknown';
      sendError(send, ws, msg.clientOpId, code, code);
      return;
    }
    const p = r.pointer as { runId: string; status: string };
    send(ws, {
      type: 'message.ack',
      clientOpId: msg.clientOpId,
      sessionId: msg.sessionId,
      runId: p.runId,
      status: p.status,
    });
  }

  private resolveAttachments(
    sessionId: string,
    attachmentIds: readonly string[],
  ): RuntimeAttachmentRef[] {
    if (attachmentIds.length === 0) return [];
    const rows = this.deps.attachments.listByIds(attachmentIds);
    const byId = new Map(rows.map((row) => [row.id, row]));
    const out: RuntimeAttachmentRef[] = [];
    for (const id of attachmentIds) {
      const row = byId.get(id);
      if (!row) throw new Error('attachment_not_found');
      if (row.sessionId !== null && row.sessionId !== sessionId) {
        throw new Error('attachment_session_mismatch');
      }
      out.push(attachmentRowToRuntimeRef(row));
    }
    return out;
  }

  async handleInteractionResolve(
    ws: WebSocket,
    msg: InteractionResolveInput,
  ): Promise<void> {
    const { send } = this.deps;
    const r = await this.deps.idempotency.withKey(
      msg.clientOpId,
      'interaction.resolve',
      msg.clientOpId,
      () => {
        const row = this.deps.db
          .prepare(
            'SELECT id, run_id, session_id, status, kind, options FROM interactions WHERE id = ?',
          )
          .get(msg.interactionId) as InteractionRow | undefined;
        if (!row) {
          return { status: 'error' as const, pointer: { code: 'interaction_not_found' } };
        }
        if (row.status !== 'pending') {
          return { status: 'error' as const, pointer: { code: 'interaction_not_pending' } };
        }
        const now = Date.now();
        const updated = this.deps.db
          .prepare(
            `UPDATE interactions
             SET status = 'resolved', resolution = ?, resolved_at = ?
             WHERE id = ? AND status = 'pending'`,
          )
          .run(JSON.stringify(msg.resolution ?? null), now, msg.interactionId);
        if (updated.changes === 0) {
          return { status: 'error' as const, pointer: { code: 'interaction_not_pending' } };
        }
        return {
          status: 'ok' as const,
          pointer: {
            interactionId: msg.interactionId,
            sessionId: row.session_id,
            runId: row.run_id,
          },
        };
      },
    );
    if (r.status === 'error') {
      const code = (r.pointer as { code?: string } | null)?.code ?? 'unknown';
      sendError(send, ws, msg.clientOpId, code, code);
      return;
    }
    const p = r.pointer as {
      interactionId: string;
      sessionId: string;
      runId: string;
    };
    this.deps.broadcastInteractionResolved({
      sessionId: p.sessionId,
      interactionId: p.interactionId,
      resolution: msg.resolution,
    });
    send(ws, {
      type: 'interaction.ack',
      clientOpId: msg.clientOpId,
      interactionId: p.interactionId,
    });

    const interactionRow = this.deps.db
      .prepare('SELECT kind, options FROM interactions WHERE id = ?')
      .get(p.interactionId) as { kind: string; options: string | null } | undefined;
    if (interactionRow && interactionRow.kind === 'confirm') {
      const parsedOpts = parseJsonObject(interactionRow.options);
      if (parsedOpts.action === 'create_directory') {
        const accept = extractAccept(msg.resolution);
        void this.deps.processRegistry
          .resolveCwdConfirm(p.runId, accept)
          .catch(() => {
            /* swallow; event log + emitRunStatus already record failure */
          });
      }
    }
  }
}

function uniqueIds(ids: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

function attachmentRowToRuntimeRef(row: AttachmentRow): RuntimeAttachmentRef {
  return {
    id: row.id,
    absolutePath: row.absPath,
    mime: row.mime,
    kind: inferRuntimeAttachmentKind(row.mime),
    userLabel: row.userLabel,
  };
}

function inferRuntimeAttachmentKind(mime: string): RuntimeAttachmentRef['kind'] {
  const m = mime.toLowerCase().trim();
  if (m.startsWith('image/')) return 'image';
  if (m.startsWith('text/') || m === 'application/json') return 'text';
  return 'file';
}

function parseJsonObject(s: string | null): Record<string, unknown> {
  if (!s) return {};
  try {
    const v = JSON.parse(s);
    if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
  } catch {
    /* ignore */
  }
  return {};
}

function extractAccept(resolution: unknown): boolean {
  if (resolution && typeof resolution === 'object' && !Array.isArray(resolution)) {
    const r = resolution as Record<string, unknown>;
    if (typeof r.accept === 'boolean') return r.accept;
    if (typeof r.value === 'boolean') return r.value;
  }
  return false;
}

export function getRunBrief(db: DB, runId: string): RunBriefRow | undefined {
  return db
    .prepare('SELECT id, session_id, status FROM runs WHERE id = ?')
    .get(runId) as RunBriefRow | undefined;
}
