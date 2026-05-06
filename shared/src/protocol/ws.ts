import { z } from 'zod';
import { PermissionMode, Runtime } from '../domain/enums.js';

// ===== 3.1 Client → Server =====

export const WsClientAuth = z.object({
  type: z.literal('auth'),
  token: z.string().min(1),
});

export const WsClientPing = z.object({
  type: z.literal('ping'),
  ts: z.number().int(),
});

export const WsClientSubscribe = z.object({
  type: z.literal('subscribe'),
  sessionId: z.string().uuid(),
  fromSeq: z.number().int().nonnegative().optional(),
});

export const WsClientUnsubscribe = z.object({
  type: z.literal('unsubscribe'),
  sessionId: z.string().uuid(),
});

export const WsClientSessionCreate = z.object({
  type: z.literal('session.create'),
  clientOpId: z.string().uuid(),
  title: z.string().max(128).optional(),
  runtime: Runtime.optional(),
  cwd: z.string().optional(),
  profileId: z.string().uuid().optional(),
  model: z.string().optional(),
  permissionMode: PermissionMode.optional(),
  resumeTarget: z.string().optional(),
});

export const WsClientSessionRename = z.object({
  type: z.literal('session.rename'),
  clientOpId: z.string().uuid(),
  sessionId: z.string().uuid(),
  title: z.string().max(128),
});

export const WsClientSessionDelete = z.object({
  type: z.literal('session.delete'),
  clientOpId: z.string().uuid(),
  sessionId: z.string().uuid(),
});

export const WsClientRunCreate = z.object({
  type: z.literal('run.create'),
  clientOpId: z.string().uuid(),
  sessionId: z.string().uuid(),
  message: z.string(),
  attachments: z.array(z.string().uuid()).default([]),
  permissionMode: PermissionMode.optional(),
});

export const WsClientRunAbort = z.object({
  type: z.literal('run.abort'),
  clientOpId: z.string().uuid(),
  sessionId: z.string().uuid(),
  runId: z.string().uuid(),
  reason: z.string().max(256).optional(),
});

export const WsClientMessageSend = z.object({
  type: z.literal('message.send'),
  clientOpId: z.string().uuid(),
  sessionId: z.string().uuid(),
  text: z.string(),
  attachments: z.array(z.string().uuid()).default([]),
});

export const WsClientInteractionResolve = z.object({
  type: z.literal('interaction.resolve'),
  clientOpId: z.string().uuid(),
  interactionId: z.string().uuid(),
  resolution: z.unknown(),
});

export const WsClientSetupRecheck = z.object({
  type: z.literal('setup.recheck'),
  clientOpId: z.string().uuid(),
});

export const WsClientMessage = z.discriminatedUnion('type', [
  WsClientAuth,
  WsClientPing,
  WsClientSubscribe,
  WsClientUnsubscribe,
  WsClientSessionCreate,
  WsClientSessionRename,
  WsClientSessionDelete,
  WsClientRunCreate,
  WsClientRunAbort,
  WsClientMessageSend,
  WsClientInteractionResolve,
  WsClientSetupRecheck,
]);
export type WsClientMessage = z.infer<typeof WsClientMessage>;

// ===== 3.2 Server → Client =====

export const WsServerAuthOk = z.object({
  type: z.literal('auth.ok'),
  user: z.object({ id: z.string(), label: z.string().optional() }),
  serverTime: z.number().int(),
});

export const WsServerAuthFail = z.object({
  type: z.literal('auth.fail'),
  reason: z.enum(['invalid_token', 'expired', 'revoked', 'must_change_password']),
});

export const WsServerPong = z.object({
  type: z.literal('pong'),
  ts: z.number().int(),
});

export const WsServerEvent = z.object({
  type: z.literal('event'),
  sessionId: z.string().uuid(),
  runId: z.string().uuid(),
  seq: z.number().int().nonnegative(),
  eventType: z.string(),
  payload: z.unknown(),
  createdAt: z.number().int(),
});

export const WsServerRunStatus = z.object({
  type: z.literal('run.status'),
  sessionId: z.string().uuid(),
  runId: z.string().uuid(),
  status: z.enum(['starting', 'running', 'completed', 'failed', 'aborted']),
  exitCode: z.number().int().optional(),
  abortReason: z.string().optional(),
  ts: z.number().int(),
});

export const WsServerInteractionPending = z.object({
  type: z.literal('interaction.pending'),
  sessionId: z.string().uuid(),
  runId: z.string().uuid(),
  interactionId: z.string().uuid(),
  kind: z.string(),
  prompt: z.unknown(),
  options: z.array(z.unknown()).optional(),
  ts: z.number().int(),
});

export const WsServerInteractionResolved = z.object({
  type: z.literal('interaction.resolved'),
  sessionId: z.string().uuid(),
  interactionId: z.string().uuid(),
  resolution: z.unknown(),
  resolver: z.string().optional(),
  ts: z.number().int(),
});

export const WsServerEnvStatusChanged = z.object({
  type: z.literal('env.status.changed'),
  changed: z.array(
    z.object({
      component: z.enum([
        'claude',
        'codex',
        'python3',
        'git',
        'node',
        'master_key',
        'data_writable',
        'cwd_writable',
      ]),
      status: z.enum(['ok', 'missing', 'outdated', 'error']),
      version: z.string().optional(),
      path: z.string().optional(),
    }),
  ),
  ts: z.number().int(),
});

export const WsServerError = z.object({
  type: z.literal('error'),
  code: z.string(),
  message: z.string(),
  clientOpId: z.string().uuid().optional(),
  retriable: z.boolean().default(false),
});

export const WsServerMessage = z.discriminatedUnion('type', [
  WsServerAuthOk,
  WsServerAuthFail,
  WsServerPong,
  WsServerEvent,
  WsServerRunStatus,
  WsServerInteractionPending,
  WsServerInteractionResolved,
  WsServerEnvStatusChanged,
  WsServerError,
]);
export type WsServerMessage = z.infer<typeof WsServerMessage>;

// ===== 3.3 Event payload by type =====

export const EventPayloadByType = {
  text_delta: z.object({
    role: z.enum(['assistant', 'user']),
    text: z.string(),
  }),
  tool_call: z.object({
    id: z.string(),
    name: z.string(),
    args: z.unknown(),
  }),
  tool_result: z.object({
    id: z.string(),
    ok: z.boolean(),
    output: z.unknown(),
  }),
  cost: z.object({
    inputTokens: z.number(),
    outputTokens: z.number(),
    usd: z.number().optional(),
  }),
  done: z.object({
    ok: z.boolean(),
    exitCode: z.number().int().optional(),
  }),
  error: z.object({
    code: z.string(),
    message: z.string(),
  }),
  setup: z.object({
    stage: z.string(),
    info: z.unknown().optional(),
  }),
  notice: z.object({
    level: z.enum(['info', 'warn']),
    text: z.string(),
  }),
} as const;
