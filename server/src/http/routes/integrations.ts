import { Hono } from 'hono';
import type {
  McpServer,
  McpServerService,
  CreateMcpInput,
  UpdateMcpInput,
  Transport,
  Skill,
  SkillService,
  CreateSkillInput,
  UpdateSkillInput,
} from '../../settings/integrations.service.js';
import type { SecurityService } from '../../settings/security.service.js';

export interface IntegrationsRouterDeps {
  mcp: McpServerService;
  skills: SkillService;
  security: SecurityService;
}

function err(code: string, message: string) {
  return { error: { code, message } } as const;
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isOptionalNullableString(v: unknown): v is string | null | undefined {
  return v === undefined || v === null || typeof v === 'string';
}

function parseTransport(v: unknown): Transport | null {
  if (v === 'stdio' || v === 'sse' || v === 'http') return v;
  return null;
}

function mapServiceError(e: unknown): { status: 400 | 404 | 409; body: ReturnType<typeof err> } {
  const m = e instanceof Error ? e.message : String(e);
  switch (m) {
    case 'transport_invalid':
      return {
        status: 400,
        body: err('transport_invalid', 'transport must be stdio, sse or http'),
      };
    case 'name_required':
      return { status: 400, body: err('name_required', 'name is required') };
    case 'body_required':
      return { status: 400, body: err('body_required', 'body is required') };
    case 'mcp_not_found':
      return { status: 404, body: err('mcp_not_found', 'mcp server not found') };
    case 'skill_not_found':
      return { status: 404, body: err('skill_not_found', 'skill not found') };
    case 'profile_not_found':
      return { status: 404, body: err('profile_not_found', 'profile not found') };
    case 'mcp_name_conflict':
      return { status: 409, body: err('mcp_name_conflict', 'mcp name already exists') };
    case 'skill_name_conflict':
      return { status: 409, body: err('skill_name_conflict', 'skill name already exists') };
    default:
      return { status: 400, body: err('bad_request', m) };
  }
}

function toMcpDto(m: McpServer) {
  return {
    id: m.id,
    profileId: m.profileId,
    name: m.name,
    transport: m.transport,
    config: m.config,
    hasSecrets: m.hasSecrets,
    enabled: m.enabled,
    createdAt: m.createdAt,
    updatedAt: m.updatedAt,
  };
}

function toSkillDto(s: Skill) {
  return {
    id: s.id,
    profileId: s.profileId,
    name: s.name,
    description: s.description,
    body: s.body,
    enabled: s.enabled,
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
  };
}

function parseCreateMcp(v: unknown): CreateMcpInput | string {
  if (!isObject(v)) return 'body_must_be_object';
  if (typeof v['name'] !== 'string') return 'name_invalid';
  const tr = parseTransport(v['transport']);
  if (tr === null) return 'transport_invalid';
  if (!isOptionalNullableString(v['profileId'])) return 'profileId_invalid';
  const cfg = v['config'];
  if (cfg !== undefined && !isObject(cfg)) return 'config_invalid';
  const sec = v['secrets'];
  if (sec !== undefined && sec !== null && !isObject(sec)) return 'secrets_invalid';
  if (v['enabled'] !== undefined && typeof v['enabled'] !== 'boolean') return 'enabled_invalid';
  const out: CreateMcpInput = {
    name: v['name'],
    transport: tr,
    config: isObject(cfg) ? cfg : {},
  };
  if (v['profileId'] !== undefined) out.profileId = v['profileId'] as string | null;
  if (sec !== undefined) out.secrets = sec as Record<string, unknown> | null;
  if (v['enabled'] !== undefined) out.enabled = v['enabled'] as boolean;
  return out;
}

function parseUpdateMcp(v: unknown): UpdateMcpInput | string {
  if (!isObject(v)) return 'body_must_be_object';
  const out: UpdateMcpInput = {};
  if (v['name'] !== undefined) {
    if (typeof v['name'] !== 'string') return 'name_invalid';
    out.name = v['name'];
  }
  if (v['transport'] !== undefined) {
    const tr = parseTransport(v['transport']);
    if (tr === null) return 'transport_invalid';
    out.transport = tr;
  }
  if (v['profileId'] !== undefined) {
    if (!isOptionalNullableString(v['profileId'])) return 'profileId_invalid';
    out.profileId = v['profileId'] as string | null;
  }
  if (v['config'] !== undefined) {
    if (!isObject(v['config'])) return 'config_invalid';
    out.config = v['config'];
  }
  if (v['secrets'] !== undefined) {
    if (v['secrets'] !== null && !isObject(v['secrets'])) return 'secrets_invalid';
    out.secrets = v['secrets'] as Record<string, unknown> | null;
  }
  if (v['enabled'] !== undefined) {
    if (typeof v['enabled'] !== 'boolean') return 'enabled_invalid';
    out.enabled = v['enabled'];
  }
  return out;
}

function parseCreateSkill(v: unknown): CreateSkillInput | string {
  if (!isObject(v)) return 'body_must_be_object';
  if (typeof v['name'] !== 'string') return 'name_invalid';
  if (typeof v['body'] !== 'string') return 'body_required';
  if (!isOptionalNullableString(v['profileId'])) return 'profileId_invalid';
  if (!isOptionalNullableString(v['description'])) return 'description_invalid';
  if (v['enabled'] !== undefined && typeof v['enabled'] !== 'boolean') return 'enabled_invalid';
  const out: CreateSkillInput = { name: v['name'], body: v['body'] };
  if (v['profileId'] !== undefined) out.profileId = v['profileId'] as string | null;
  if (v['description'] !== undefined) out.description = v['description'] as string | null;
  if (v['enabled'] !== undefined) out.enabled = v['enabled'] as boolean;
  return out;
}

function parseUpdateSkill(v: unknown): UpdateSkillInput | string {
  if (!isObject(v)) return 'body_must_be_object';
  const out: UpdateSkillInput = {};
  if (v['name'] !== undefined) {
    if (typeof v['name'] !== 'string') return 'name_invalid';
    out.name = v['name'];
  }
  if (v['body'] !== undefined) {
    if (typeof v['body'] !== 'string') return 'body_required';
    out.body = v['body'];
  }
  if (v['profileId'] !== undefined) {
    if (!isOptionalNullableString(v['profileId'])) return 'profileId_invalid';
    out.profileId = v['profileId'] as string | null;
  }
  if (v['description'] !== undefined) {
    if (!isOptionalNullableString(v['description'])) return 'description_invalid';
    out.description = v['description'] as string | null;
  }
  if (v['enabled'] !== undefined) {
    if (typeof v['enabled'] !== 'boolean') return 'enabled_invalid';
    out.enabled = v['enabled'];
  }
  return out;
}

export function createIntegrationsRouter(deps: IntegrationsRouterDeps): Hono {
  const r = new Hono();

  r.get('/api/settings/integrations/mcp', (c) => {
    return c.json({ items: deps.mcp.list().map(toMcpDto) });
  });

  r.post('/api/settings/integrations/mcp', async (c) => {
    const json = await c.req.json().catch(() => null);
    const parsed = parseCreateMcp(json);
    if (typeof parsed === 'string') return c.json(err(parsed, parsed), 400);
    try {
      return c.json(toMcpDto(deps.mcp.create(parsed)), 201);
    } catch (e) {
      const { status, body } = mapServiceError(e);
      return c.json(body, status);
    }
  });

  r.patch('/api/settings/integrations/mcp/:id', async (c) => {
    const id = c.req.param('id');
    const json = await c.req.json().catch(() => null);
    const parsed = parseUpdateMcp(json);
    if (typeof parsed === 'string') return c.json(err(parsed, parsed), 400);
    try {
      return c.json(toMcpDto(deps.mcp.update(id, parsed)));
    } catch (e) {
      const { status, body } = mapServiceError(e);
      return c.json(body, status);
    }
  });

  r.delete('/api/settings/integrations/mcp/:id', (c) => {
    const id = c.req.param('id');
    const ok = deps.mcp.delete(id);
    if (!ok) return c.json(err('mcp_not_found', 'mcp server not found'), 404);
    return c.body(null, 204);
  });

  r.get('/api/settings/integrations/skills', (c) => {
    return c.json({ items: deps.skills.list().map(toSkillDto) });
  });

  r.post('/api/settings/integrations/skills', async (c) => {
    const json = await c.req.json().catch(() => null);
    const parsed = parseCreateSkill(json);
    if (typeof parsed === 'string') return c.json(err(parsed, parsed), 400);
    try {
      return c.json(toSkillDto(deps.skills.create(parsed)), 201);
    } catch (e) {
      const { status, body } = mapServiceError(e);
      return c.json(body, status);
    }
  });

  r.patch('/api/settings/integrations/skills/:id', async (c) => {
    const id = c.req.param('id');
    const json = await c.req.json().catch(() => null);
    const parsed = parseUpdateSkill(json);
    if (typeof parsed === 'string') return c.json(err(parsed, parsed), 400);
    try {
      return c.json(toSkillDto(deps.skills.update(id, parsed)));
    } catch (e) {
      const { status, body } = mapServiceError(e);
      return c.json(body, status);
    }
  });

  r.delete('/api/settings/integrations/skills/:id', (c) => {
    const id = c.req.param('id');
    const ok = deps.skills.delete(id);
    if (!ok) return c.json(err('skill_not_found', 'skill not found'), 404);
    return c.body(null, 204);
  });

  r.post('/api/settings/security/rotate-key', async (c) => {
    const json = (await c.req.json().catch(() => null)) as unknown;
    const confirm = isObject(json) && json['confirm'] === true;
    if (!confirm) {
      return c.json(
        err('confirm_required', 'rotate-key requires { confirm: true } body'),
        400,
      );
    }
    try {
      const result = deps.security.rotateKey();
      return c.json({
        rotatedRows: result.rotatedRows,
        rotatedAt: result.rotatedAt,
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      return c.json(err('rotate_failed', msg), 500);
    }
  });

  return r;
}
