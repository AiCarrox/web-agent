import { WebSocketServer, type WebSocket } from 'ws';
import { WsClientMessage } from '@web-agent/shared';
import type { AttachmentService } from '../attachments/attachment.service.js';
import type { AuthService } from '../auth/auth.service.js';
import type { DB } from '../db/database.js';
import type { ProcessRegistry } from '../process/process-registry.js';
import type { SessionService } from '../session/session.service.js';
import type { IdempotencyService } from '../idempotency/idempotency.service.js';
import { attachWsAuthGate } from './auth-gate.js';
import { SubscriptionRegistry } from './subscription-registry.js';
import { replayEvents } from './replay.js';
import { WsDispatcher } from './ws-dispatcher.js';

export const PING_IDLE_TIMEOUT_MS_DEFAULT = 60_000;
export const PING_IDLE_CLOSE_CODE = 4408;

export interface WsServerOptions {
  authService: AuthService;
  db?: DB;
  sessions?: SessionService;
  attachments?: AttachmentService;
  processRegistry?: ProcessRegistry;
  idempotency?: IdempotencyService;
  subscriptions?: SubscriptionRegistry;
  pingIdleMs?: number;
  authTimeoutMs?: number;
  noServer?: boolean;
  port?: number;
  host?: string;
}

export interface RunStatusBroadcast {
  sessionId: string;
  runId: string;
  status: 'starting' | 'running' | 'completed' | 'failed' | 'aborted';
  exitCode?: number;
  abortReason?: string;
  ts?: number;
}

export interface InteractionPendingBroadcast {
  sessionId: string;
  runId: string;
  interactionId: string;
  kind: string;
  prompt: unknown;
  options?: unknown[];
  ts?: number;
}

export interface InteractionResolvedBroadcast {
  sessionId: string;
  interactionId: string;
  resolution: unknown;
  resolver?: string;
  ts?: number;
}

export interface EventBroadcast {
  sessionId: string;
  runId: string;
  seq: number;
  eventType: string;
  payload: unknown;
  createdAt: number;
}

export interface InteractionResolveReceived {
  ws: WebSocket;
  clientOpId: string;
  interactionId: string;
  resolution: unknown;
}

export type InteractionResolveListener = (msg: InteractionResolveReceived) => void;

export interface WsServerHandle {
  wss: WebSocketServer;
  subscriptions: SubscriptionRegistry;
  broadcastEvent(payload: EventBroadcast): number;
  broadcastRunStatus(payload: RunStatusBroadcast): number;
  broadcastInteractionPending(payload: InteractionPendingBroadcast): number;
  broadcastInteractionResolved(payload: InteractionResolvedBroadcast): number;
  onInteractionResolve(fn: InteractionResolveListener): () => void;
  close(): Promise<void>;
}

function send(ws: WebSocket, payload: unknown): void {
  if (ws.readyState !== ws.OPEN) return;
  try {
    ws.send(JSON.stringify(payload));
  } catch {
    /* ignore */
  }
}

export function createWsServer(opts: WsServerOptions): WsServerHandle {
  const wss = opts.noServer
    ? new WebSocketServer({ noServer: true })
    : new WebSocketServer({ host: opts.host, port: opts.port ?? 0 });
  const subs = opts.subscriptions ?? new SubscriptionRegistry();
  const idleMs = opts.pingIdleMs ?? PING_IDLE_TIMEOUT_MS_DEFAULT;
  const interactionListeners = new Set<InteractionResolveListener>();

  const broadcastInteractionResolved = (
    payload: InteractionResolvedBroadcast,
  ): number => {
    return subs.broadcast(payload.sessionId, {
      type: 'interaction.resolved',
      sessionId: payload.sessionId,
      interactionId: payload.interactionId,
      resolution: payload.resolution,
      ...(payload.resolver !== undefined ? { resolver: payload.resolver } : {}),
      ts: payload.ts ?? Date.now(),
    });
  };

  let dispatcher: WsDispatcher | null = null;
  if (opts.db && opts.sessions && opts.attachments && opts.processRegistry && opts.idempotency) {
    dispatcher = new WsDispatcher({
      db: opts.db,
      sessions: opts.sessions,
      attachments: opts.attachments,
      processRegistry: opts.processRegistry,
      idempotency: opts.idempotency,
      send,
      broadcastInteractionResolved: (p) =>
        void broadcastInteractionResolved({ ...p, ts: Date.now() }),
    });
  }

  const dispatchUnavailable = (ws: WebSocket, clientOpId: string): void => {
    send(ws, {
      type: 'error',
      code: 'not_implemented',
      message: 'dispatcher_unconfigured',
      clientOpId,
      retriable: false,
    });
  };

  wss.on('connection', (ws) => {
    let idleTimer: NodeJS.Timeout | null = null;

    const armIdle = (): void => {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        try {
          ws.close(PING_IDLE_CLOSE_CODE, 'idle');
        } catch {
          /* ignore */
        }
      }, idleMs);
      if (typeof idleTimer.unref === 'function') idleTimer.unref();
    };

    const cleanup = (): void => {
      if (idleTimer) {
        clearTimeout(idleTimer);
        idleTimer = null;
      }
      subs.removeAll(ws);
    };

    ws.on('close', cleanup);
    ws.on('error', cleanup);

    attachWsAuthGate(ws, opts.authService, {
      timeoutMs: opts.authTimeoutMs,
      onAuthorized: ({ tokenId }) => {
        send(ws, { type: 'auth.ok', user: { id: tokenId }, serverTime: Date.now() });
        armIdle();
        ws.on('message', (raw: Buffer | ArrayBuffer | string) => {
          let parsed: unknown;
          try {
            const text =
              typeof raw === 'string'
                ? raw
                : Buffer.from(raw as ArrayBuffer).toString('utf8');
            parsed = JSON.parse(text);
          } catch {
            send(ws, {
              type: 'error',
              code: 'protocol',
              message: 'invalid_json',
              retriable: false,
            });
            return;
          }
          const r = WsClientMessage.safeParse(parsed);
          if (!r.success) {
            send(ws, {
              type: 'error',
              code: 'protocol',
              message: r.error.issues[0]?.message ?? 'invalid_message',
              retriable: false,
            });
            return;
          }
          const msg = r.data;
          armIdle();
          switch (msg.type) {
            case 'auth':
              send(ws, {
                type: 'error',
                code: 'already_authed',
                message: 'already authenticated',
                retriable: false,
              });
              return;
            case 'ping':
              send(ws, { type: 'pong', ts: msg.ts });
              return;
            case 'subscribe':
              subs.add(ws, msg.sessionId);
              if (msg.fromSeq !== undefined && opts.db) {
                const events = replayEvents(opts.db, msg.sessionId, msg.fromSeq);
                for (const e of events) {
                  send(ws, {
                    type: 'event',
                    sessionId: e.sessionId,
                    runId: e.runId,
                    seq: e.seq,
                    eventType: e.eventType,
                    payload: e.payload,
                    createdAt: e.createdAt,
                  });
                }
              }
              return;
            case 'unsubscribe':
              subs.remove(ws, msg.sessionId);
              return;
            case 'session.create':
              if (!dispatcher) return dispatchUnavailable(ws, msg.clientOpId);
              void dispatcher.handleSessionCreate(ws, msg);
              return;
            case 'session.rename':
              if (!dispatcher) return dispatchUnavailable(ws, msg.clientOpId);
              void dispatcher.handleSessionRename(ws, msg);
              return;
            case 'session.delete':
              if (!dispatcher) return dispatchUnavailable(ws, msg.clientOpId);
              void dispatcher.handleSessionDelete(ws, msg);
              return;
            case 'run.create':
              if (!dispatcher) return dispatchUnavailable(ws, msg.clientOpId);
              void dispatcher.handleRunCreate(ws, msg);
              return;
            case 'run.abort':
              if (!dispatcher) return dispatchUnavailable(ws, msg.clientOpId);
              void dispatcher.handleRunAbort(ws, msg);
              return;
            case 'message.send':
              if (!dispatcher) return dispatchUnavailable(ws, msg.clientOpId);
              void dispatcher.handleMessageSend(ws, msg);
              return;
            case 'interaction.resolve': {
              const payload: InteractionResolveReceived = {
                ws,
                clientOpId: msg.clientOpId,
                interactionId: msg.interactionId,
                resolution: msg.resolution,
              };
              for (const fn of interactionListeners) {
                try {
                  fn(payload);
                } catch {
                  /* ignore */
                }
              }
              if (dispatcher) {
                void dispatcher.handleInteractionResolve(ws, msg);
              }
              return;
            }
            case 'setup.recheck':
              send(ws, {
                type: 'setup.recheck.ack',
                clientOpId: msg.clientOpId,
              });
              return;
            default:
              send(ws, {
                type: 'error',
                code: 'not_implemented',
                message: (msg as { type: string }).type,
                retriable: false,
              });
              return;
          }
        });
      },
    });
  });

  return {
    wss,
    subscriptions: subs,
    broadcastEvent(payload: EventBroadcast): number {
      return subs.broadcast(payload.sessionId, {
        type: 'event',
        sessionId: payload.sessionId,
        runId: payload.runId,
        seq: payload.seq,
        eventType: payload.eventType,
        payload: payload.payload,
        createdAt: payload.createdAt,
      });
    },
    broadcastRunStatus(payload: RunStatusBroadcast): number {
      return subs.broadcast(payload.sessionId, {
        type: 'run.status',
        sessionId: payload.sessionId,
        runId: payload.runId,
        status: payload.status,
        ...(payload.exitCode !== undefined ? { exitCode: payload.exitCode } : {}),
        ...(payload.abortReason !== undefined ? { abortReason: payload.abortReason } : {}),
        ts: payload.ts ?? Date.now(),
      });
    },
    broadcastInteractionPending(payload: InteractionPendingBroadcast): number {
      return subs.broadcast(payload.sessionId, {
        type: 'interaction.pending',
        sessionId: payload.sessionId,
        runId: payload.runId,
        interactionId: payload.interactionId,
        kind: payload.kind,
        prompt: payload.prompt,
        ...(payload.options !== undefined ? { options: payload.options } : {}),
        ts: payload.ts ?? Date.now(),
      });
    },
    broadcastInteractionResolved,
    onInteractionResolve(fn: InteractionResolveListener): () => void {
      interactionListeners.add(fn);
      return () => {
        interactionListeners.delete(fn);
      };
    },
    close(): Promise<void> {
      return new Promise((resolve) => wss.close(() => resolve()));
    },
  };
}
