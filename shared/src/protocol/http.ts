import { z } from 'zod';
import {
  Runtime,
  PermissionMode,
  EnvComponent,
  EnvStatus,
  McpTransport,
  RunStatus,
  SessionStatus,
} from '../domain/enums.js';

// ===== 4.1 Auth =====

export const LoginReq = z.object({ password: z.string().min(1) });
export type LoginReq = z.infer<typeof LoginReq>;

export const LoginResp = z.object({
  token: z.string(),
  mustChangePassword: z.boolean(),
});
export type LoginResp = z.infer<typeof LoginResp>;

export const ChangePasswordReq = z.object({
  oldPassword: z.string().min(1),
  newPassword: z.string().min(8),
});
export type ChangePasswordReq = z.infer<typeof ChangePasswordReq>;

export const MeResp = z.object({
  user: z.object({ id: z.string(), label: z.string().optional() }),
  mustChangePassword: z.boolean(),
});
export type MeResp = z.infer<typeof MeResp>;

// ===== 4.2 Attachments =====

export const AttachmentUploadResp = z.object({
  id: z.string().uuid(),
  userLabel: z.string(),
  storedName: z.string(),
  absPath: z.string(),
  insertText: z.string(),
  mime: z.string(),
  sizeBytes: z.number().int(),
  sha256: z.string(),
  createdAt: z.number().int(),
});
export type AttachmentUploadResp = z.infer<typeof AttachmentUploadResp>;

// ===== 4.3 Settings =====

export const EnvComponentStatus = z.object({
  component: EnvComponent,
  status: EnvStatus,
  version: z.string().optional(),
  path: z.string().optional(),
});
export type EnvComponentStatus = z.infer<typeof EnvComponentStatus>;

export const EnvironmentStatusResp = z.object({
  components: z.array(EnvComponentStatus),
  ts: z.number().int(),
});
export type EnvironmentStatusResp = z.infer<typeof EnvironmentStatusResp>;

export const EnvInstallReq = z.object({
  component: z.string(),
  confirm: z.literal(true),
});

export const ProfileItem = z.object({
  id: z.string().uuid(),
  name: z.string(),
  runtime: Runtime,
  model: z.string().nullable().optional(),
  permissionMode: PermissionMode,
  config: z.unknown(),
  isActive: z.boolean(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
});
export type ProfileItem = z.infer<typeof ProfileItem>;

export const ProfileCreateReq = z.object({
  name: z.string().min(1),
  runtime: Runtime,
  model: z.string().optional(),
  permissionMode: PermissionMode.default('standard'),
  config: z.unknown(),
  secrets: z.unknown().optional(),
});
export type ProfileCreateReq = z.infer<typeof ProfileCreateReq>;

export const ProfileUpdateReq = ProfileCreateReq.partial();
export type ProfileUpdateReq = z.infer<typeof ProfileUpdateReq>;

export const McpServerItem = z.object({
  id: z.string().uuid(),
  profileId: z.string().uuid().nullable(),
  name: z.string(),
  transport: McpTransport,
  config: z.unknown(),
  enabled: z.boolean(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
});
export type McpServerItem = z.infer<typeof McpServerItem>;

export const McpServerCreateReq = z.object({
  profileId: z.string().uuid().optional(),
  name: z.string().min(1),
  transport: McpTransport,
  config: z.unknown(),
  secrets: z.unknown().optional(),
  enabled: z.boolean().default(true),
});
export const McpServerUpdateReq = McpServerCreateReq.partial();

export const SkillItem = z.object({
  id: z.string().uuid(),
  profileId: z.string().uuid().nullable(),
  name: z.string(),
  description: z.string().nullable().optional(),
  body: z.string(),
  enabled: z.boolean(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
});
export type SkillItem = z.infer<typeof SkillItem>;

export const SkillCreateReq = z.object({
  profileId: z.string().uuid().optional(),
  name: z.string().min(1),
  description: z.string().optional(),
  body: z.string(),
  enabled: z.boolean().default(true),
});
export const SkillUpdateReq = SkillCreateReq.partial();

export const RotateKeyReq = z.object({ confirm: z.literal(true) });

// ===== 4.4 Sessions / Runs / Events =====

export const SessionItem = z.object({
  id: z.string().uuid(),
  title: z.string(),
  runtime: Runtime,
  cwd: z.string(),
  profileId: z.string().uuid().nullable(),
  model: z.string().nullable(),
  permissionMode: PermissionMode,
  resumeTarget: z.string().nullable(),
  status: SessionStatus,
  lastSeq: z.number().int(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
  archivedAt: z.number().int().nullable(),
});
export type SessionItem = z.infer<typeof SessionItem>;

export const SessionListResp = z.object({
  items: z.array(SessionItem),
  cursor: z.string().nullable(),
});
export type SessionListResp = z.infer<typeof SessionListResp>;

export const RunItem = z.object({
  id: z.string().uuid(),
  sessionId: z.string().uuid(),
  runtime: Runtime,
  permissionMode: PermissionMode,
  cwd: z.string(),
  pid: z.number().int().nullable(),
  status: RunStatus,
  exitCode: z.number().int().nullable(),
  abortReason: z.string().nullable(),
  startedAt: z.number().int(),
  endedAt: z.number().int().nullable(),
});
export type RunItem = z.infer<typeof RunItem>;

export const EventItem = z.object({
  sessionId: z.string().uuid(),
  seq: z.number().int(),
  runId: z.string().uuid(),
  type: z.string(),
  payload: z.unknown(),
  rawRef: z
    .object({
      fileType: z.enum(['stdout', 'stderr']),
      byteOffset: z.number().int(),
      byteLen: z.number().int(),
    })
    .nullable(),
  createdAt: z.number().int(),
});
export type EventItem = z.infer<typeof EventItem>;

export const EventsPageResp = z.object({
  items: z.array(EventItem),
  nextFromSeq: z.number().int().nullable(),
});
export type EventsPageResp = z.infer<typeof EventsPageResp>;

// ===== 4.5 Health =====

export const HealthzResp = z.object({
  ok: z.literal(true),
  version: z.string(),
  ts: z.number().int(),
});

// ===== Error envelope =====

export const ApiErrorBody = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    requestId: z.string().optional(),
    details: z.array(z.unknown()).optional(),
  }),
});
export type ApiErrorBody = z.infer<typeof ApiErrorBody>;
