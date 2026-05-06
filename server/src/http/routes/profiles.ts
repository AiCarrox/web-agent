import { Hono } from 'hono';
import type { Profile, ProfileService } from '../../settings/profile.service.js';

export interface ProfilesRouterDeps {
  profiles: ProfileService;
}

function err(code: string, message: string) {
  return { error: { code, message } } as const;
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isOptionalString(v: unknown): v is string | undefined {
  return v === undefined || typeof v === 'string';
}

function isOptionalNullableString(v: unknown): v is string | null | undefined {
  return v === undefined || v === null || typeof v === 'string';
}

function isOptionalNullableObject(v: unknown): v is Record<string, unknown> | null | undefined {
  return v === undefined || v === null || isObject(v);
}

interface CreateBody {
  name: string;
  runtime: 'claude' | 'codex';
  baseUrl?: string | null;
  apiKey?: string | null;
  model?: string | null;
  reasoningEffort?: string | null;
  permissionMode?: 'standard' | 'yolo';
  extra?: Record<string, unknown> | null;
}

interface PatchBody {
  name?: string;
  baseUrl?: string | null;
  apiKey?: string | null;
  model?: string | null;
  reasoningEffort?: string | null;
  permissionMode?: 'standard' | 'yolo';
  extra?: Record<string, unknown> | null;
}

function parseCreateBody(v: unknown): CreateBody | string {
  if (!isObject(v)) return 'body_must_be_object';
  if (typeof v['name'] !== 'string') return 'name_invalid';
  if (v['runtime'] !== 'claude' && v['runtime'] !== 'codex') return 'runtime_invalid';
  if (!isOptionalNullableString(v['baseUrl'])) return 'baseUrl_invalid';
  if (!isOptionalNullableString(v['apiKey'])) return 'apiKey_invalid';
  if (!isOptionalNullableString(v['model'])) return 'model_invalid';
  if (!isOptionalNullableString(v['reasoningEffort'])) return 'reasoningEffort_invalid';
  if (!isOptionalNullableObject(v['extra'])) return 'extra_invalid';
  if (
    v['permissionMode'] !== undefined &&
    v['permissionMode'] !== 'standard' &&
    v['permissionMode'] !== 'yolo'
  ) {
    return 'permission_mode_invalid';
  }
  const out: CreateBody = { name: v['name'], runtime: v['runtime'] as 'claude' | 'codex' };
  if (v['baseUrl'] !== undefined) out.baseUrl = v['baseUrl'] as string | null;
  if (v['apiKey'] !== undefined) out.apiKey = v['apiKey'] as string | null;
  if (v['model'] !== undefined) out.model = v['model'] as string | null;
  if (v['reasoningEffort'] !== undefined)
    out.reasoningEffort = v['reasoningEffort'] as string | null;
  if (v['extra'] !== undefined) out.extra = v['extra'] as Record<string, unknown> | null;
  if (v['permissionMode'] !== undefined)
    out.permissionMode = v['permissionMode'] as 'standard' | 'yolo';
  return out;
}

function parsePatchBody(v: unknown): PatchBody | string {
  if (!isObject(v)) return 'body_must_be_object';
  if (!isOptionalString(v['name'])) return 'name_invalid';
  if (!isOptionalNullableString(v['baseUrl'])) return 'baseUrl_invalid';
  if (!isOptionalNullableString(v['apiKey'])) return 'apiKey_invalid';
  if (!isOptionalNullableString(v['model'])) return 'model_invalid';
  if (!isOptionalNullableString(v['reasoningEffort'])) return 'reasoningEffort_invalid';
  if (!isOptionalNullableObject(v['extra'])) return 'extra_invalid';
  if (
    v['permissionMode'] !== undefined &&
    v['permissionMode'] !== 'standard' &&
    v['permissionMode'] !== 'yolo'
  ) {
    return 'permission_mode_invalid';
  }
  const out: PatchBody = {};
  if (typeof v['name'] === 'string') out.name = v['name'];
  if (v['baseUrl'] !== undefined) out.baseUrl = v['baseUrl'] as string | null;
  if (v['apiKey'] !== undefined) out.apiKey = v['apiKey'] as string | null;
  if (v['model'] !== undefined) out.model = v['model'] as string | null;
  if (v['reasoningEffort'] !== undefined)
    out.reasoningEffort = v['reasoningEffort'] as string | null;
  if (v['extra'] !== undefined) out.extra = v['extra'] as Record<string, unknown> | null;
  if (v['permissionMode'] !== undefined)
    out.permissionMode = v['permissionMode'] as 'standard' | 'yolo';
  return out;
}

function toDto(p: Profile) {
  return {
    id: p.id,
    name: p.name,
    runtime: p.runtime,
    baseUrl: p.baseUrl,
    apiKey: p.apiKeyMask,
    model: p.model,
    reasoningEffort: p.reasoningEffort,
    permissionMode: p.permissionMode,
    extra: p.extra,
    isActive: p.isActive,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}

function mapServiceError(
  e: unknown,
): { status: 400 | 404 | 409; body: ReturnType<typeof err> } {
  const m = e instanceof Error ? e.message : String(e);
  switch (m) {
    case 'runtime_invalid':
      return { status: 400, body: err('runtime_invalid', 'runtime must be claude or codex') };
    case 'permission_mode_invalid':
      return {
        status: 400,
        body: err('permission_mode_invalid', 'permissionMode must be standard or yolo'),
      };
    case 'name_required':
      return { status: 400, body: err('name_required', 'name is required') };
    case 'profile_not_found':
      return { status: 404, body: err('profile_not_found', 'profile not found') };
    case 'profile_name_conflict':
      return {
        status: 409,
        body: err('profile_name_conflict', 'profile name already exists'),
      };
    default:
      return { status: 400, body: err('bad_request', m) };
  }
}

export function createProfilesRouter(deps: ProfilesRouterDeps): Hono {
  const r = new Hono();

  r.get('/api/settings/profiles', (c) => {
    const items = deps.profiles.list().map(toDto);
    return c.json({ items });
  });

  r.post('/api/settings/profiles', async (c) => {
    const json = await c.req.json().catch(() => null);
    const parsed = parseCreateBody(json);
    if (typeof parsed === 'string') {
      return c.json(err(parsed, parsed), 400);
    }
    try {
      const p = deps.profiles.create(parsed);
      return c.json(toDto(p), 201);
    } catch (e) {
      const { status, body } = mapServiceError(e);
      return c.json(body, status);
    }
  });

  r.patch('/api/settings/profiles/:id', async (c) => {
    const id = c.req.param('id');
    const json = await c.req.json().catch(() => null);
    const parsed = parsePatchBody(json);
    if (typeof parsed === 'string') {
      return c.json(err(parsed, parsed), 400);
    }
    try {
      const p = deps.profiles.update(id, parsed);
      return c.json(toDto(p));
    } catch (e) {
      const { status, body } = mapServiceError(e);
      return c.json(body, status);
    }
  });

  r.delete('/api/settings/profiles/:id', (c) => {
    const id = c.req.param('id');
    const ok = deps.profiles.delete(id);
    if (!ok) return c.json(err('profile_not_found', 'profile not found'), 404);
    return c.body(null, 204);
  });

  r.post('/api/settings/profiles/:id/activate', (c) => {
    const id = c.req.param('id');
    try {
      const p = deps.profiles.activate(id);
      return c.json(toDto(p));
    } catch (e) {
      const { status, body } = mapServiceError(e);
      return c.json(body, status);
    }
  });

  return r;
}
