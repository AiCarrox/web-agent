import { z } from 'zod';

export const Runtime = z.enum(['claude', 'codex']);
export type Runtime = z.infer<typeof Runtime>;

export const PermissionMode = z.enum(['standard', 'yolo']);
export type PermissionMode = z.infer<typeof PermissionMode>;

export const SessionStatus = z.enum(['idle', 'running', 'aborted', 'error', 'closed']);
export type SessionStatus = z.infer<typeof SessionStatus>;

export const RunStatus = z.enum(['starting', 'running', 'completed', 'failed', 'aborted']);
export type RunStatus = z.infer<typeof RunStatus>;

export const EventType = z.enum([
  'text_delta',
  'tool_call',
  'tool_result',
  'cost',
  'done',
  'error',
  'setup',
  'notice',
]);
export type EventType = z.infer<typeof EventType>;

export const InteractionKind = z.enum([
  'runtime',
  'resume',
  'profile',
  'model',
  'permission',
  'attachment',
  'mcp_skill',
  'confirm',
  'single_choice',
  'multi_choice',
]);
export type InteractionKind = z.infer<typeof InteractionKind>;

export const InteractionStatus = z.enum(['pending', 'resolved', 'timeout', 'aborted']);
export type InteractionStatus = z.infer<typeof InteractionStatus>;

export const EnvComponent = z.enum([
  'claude',
  'codex',
  'python3',
  'git',
  'node',
  'master_key',
  'data_writable',
  'cwd_writable',
]);
export type EnvComponent = z.infer<typeof EnvComponent>;

export const EnvStatus = z.enum(['ok', 'missing', 'outdated', 'error']);
export type EnvStatus = z.infer<typeof EnvStatus>;

export const McpTransport = z.enum(['stdio', 'sse', 'http']);
export type McpTransport = z.infer<typeof McpTransport>;
