import { z } from 'zod';
import { PermissionMode, Runtime } from '../domain/enums.js';

// 单次 run 提交给 AgentRuntime.buildSpawnSpec() 的输入。
// 字段对应 SCHEMA §1.5 runs 表（profileSnapshot/cwd/permissionMode/runtime/model）
// + DESIGN §5.6（per-run HOME / resumeTarget）+ FEATURES Claude/Codex Runner（attachments / message）。
export const RuntimeAttachmentRef = z.object({
  id: z.string().uuid(),
  absolutePath: z.string(),
  mime: z.string(),
  kind: z.enum(['image', 'text', 'file']),
  userLabel: z.string(),
});
export type RuntimeAttachmentRef = z.infer<typeof RuntimeAttachmentRef>;

export const RuntimeInput = z.object({
  runId: z.string().uuid(),
  sessionId: z.string().uuid(),
  runtime: Runtime,
  cwd: z.string(),
  permissionMode: PermissionMode,
  model: z.string().nullable().optional(),
  profileSnapshot: z.unknown(),
  message: z.string(),
  attachments: z.array(RuntimeAttachmentRef).default([]),
  resumeTarget: z.string().nullable().optional(),
  homeDir: z.string(),
  rawDir: z.string(),
});
export type RuntimeInput = z.infer<typeof RuntimeInput>;

export interface SpawnSpec {
  command: string;
  args: string[];
  cwd: string;
  env: Record<string, string>;
  stdin?: string;
}

export interface ParsedEvent {
  type: string;
  payload: unknown;
}

export interface RuntimeError {
  code: string;
  message: string;
  cause?: unknown;
}

// ===== §5.4 RuntimeConfig =====

export const RuntimeConfig = z.object({
  schemaVersion: z.literal(1),
  port: z.number().int().default(3000),
  bind: z.string().default('0.0.0.0'),
  maxConcurrentRuns: z.number().int().min(1).default(5),
  attachmentMaxBytes: z.number().int().default(25 * 1024 * 1024),
  attachmentAllowMime: z
    .array(z.string())
    .default([
      'image/png',
      'image/jpeg',
      'image/webp',
      'text/plain',
      'text/markdown',
      'application/pdf',
      'application/json',
    ]),
  defaultCwd: z.string().default('/root/work'),
  retainEvents: z
    .object({
      days: z.number().int().default(0),
      rawDays: z.number().int().default(0),
    })
    .default({}),
});
export type RuntimeConfig = z.infer<typeof RuntimeConfig>;

// ===== §5.5 AuthFile =====

export const AuthFile = z.object({
  schemaVersion: z.literal(1),
  passwordHash: z.string(),
  mustChange: z.boolean(),
  createdAt: z.number().int(),
});
export type AuthFile = z.infer<typeof AuthFile>;

// ===== §5.3 RuntimeInstalledFile =====

export const RuntimeInstalledFile = z.object({
  schemaVersion: z.literal(1),
  installed: z.array(
    z.object({
      component: z.enum(['claude', 'codex', 'python3', 'git']),
      version: z.string(),
      installedAt: z.number().int(),
      via: z.enum(['ui', 'manual', 'entrypoint-restore']),
    }),
  ),
});
export type RuntimeInstalledFile = z.infer<typeof RuntimeInstalledFile>;
