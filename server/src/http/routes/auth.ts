import { Hono } from 'hono';
import type { AuthService } from '../../auth/auth.service.js';
import type { AuthContextValue } from '../../auth/auth.middleware.js';
import { extractBearerToken } from '../../auth/auth.middleware.js';

type AuthEnv = { Variables: { auth: AuthContextValue } };

export interface AuthRouterDeps {
  auth: AuthService;
}

function err(code: string, message: string) {
  return { error: { code, message } } as const;
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function getClientIp(headers: Headers, fallback: string): string {
  const xff = headers.get('x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first;
  }
  const xri = headers.get('x-real-ip');
  if (xri) return xri.trim();
  return fallback;
}

export function createAuthPublicRouter(deps: AuthRouterDeps): Hono {
  const r = new Hono();

  r.post('/api/auth/login', async (c) => {
    const json = await c.req.json().catch(() => null);
    if (!isObject(json)) {
      return c.json(err('body_must_be_object', 'body must be JSON object'), 400);
    }
    const password = json['password'];
    if (typeof password !== 'string') {
      return c.json(err('password_required', 'password must be a string'), 400);
    }
    const ip = getClientIp(c.req.raw.headers, '0.0.0.0');
    try {
      const result = await deps.auth.login(password, ip);
      return c.json(result);
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      if (m === 'invalid_credentials') {
        return c.json(err('invalid_credentials', 'invalid credentials'), 401);
      }
      if (m === 'ip_banned') {
        return c.json(
          err('ip_banned', 'too many failed attempts, ip temporarily banned'),
          429,
        );
      }
      if (m === 'auth_not_initialized') {
        return c.json(err('auth_not_initialized', 'auth has not been initialized yet'), 503);
      }
      return c.json(err('login_failed', m), 500);
    }
  });

  return r;
}

export function createAuthPrivateRouter(deps: AuthRouterDeps): Hono<AuthEnv> {
  const r = new Hono<AuthEnv>();

  r.get('/api/auth/me', (c) => {
    const ctx = c.get('auth') as AuthContextValue | undefined;
    if (!ctx) return c.json(err('unauthorized', 'unauthorized'), 401);
    return c.json({
      ok: true,
      tokenId: ctx.tokenId,
      mustChangePassword: deps.auth.mustChangePassword(),
    });
  });

  r.post('/api/auth/change-password', async (c) => {
    const json = await c.req.json().catch(() => null);
    if (!isObject(json)) {
      return c.json(err('body_must_be_object', 'body must be JSON object'), 400);
    }
    const oldPwd = json['oldPassword'];
    const newPwd = json['newPassword'];
    if (typeof oldPwd !== 'string') {
      return c.json(err('old_password_required', 'oldPassword must be a string'), 400);
    }
    if (typeof newPwd !== 'string') {
      return c.json(err('new_password_required', 'newPassword must be a string'), 400);
    }
    try {
      await deps.auth.changePassword(oldPwd, newPwd);
      return c.body(null, 204);
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      if (m === 'invalid_credentials') {
        return c.json(err('invalid_credentials', 'invalid old password'), 401);
      }
      if (m === 'password_too_short') {
        return c.json(
          err('password_too_short', 'new password must be at least 8 characters'),
          400,
        );
      }
      if (m === 'auth_not_initialized') {
        return c.json(err('auth_not_initialized', 'auth has not been initialized yet'), 503);
      }
      return c.json(err('change_password_failed', m), 500);
    }
  });

  r.post('/api/auth/logout', (c) => {
    const token = extractBearerToken(c);
    if (!token) return c.json(err('unauthorized', 'unauthorized'), 401);
    deps.auth.logout(token);
    return c.body(null, 204);
  });

  return r;
}
