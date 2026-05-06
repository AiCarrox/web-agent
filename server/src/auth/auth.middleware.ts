import type { Context, MiddlewareHandler } from 'hono';
import type { AuthService } from './auth.service.js';

export interface AuthContextValue {
  tokenId: string;
}

const MUST_CHANGE_ALLOWLIST: ReadonlySet<string> = new Set([
  '/api/auth/change-password',
  '/api/auth/logout',
  '/api/auth/me',
]);

function err(code: string, message: string) {
  return { error: { code, message } } as const;
}

function extractBearerToken(c: Context): string | null {
  const h = c.req.header('authorization') ?? c.req.header('Authorization');
  if (!h) return null;
  const m = /^Bearer\s+(.+)$/i.exec(h.trim());
  return m && m[1] ? m[1].trim() : null;
}

export function createAuthMiddleware(svc: AuthService): MiddlewareHandler {
  return async (c, next) => {
    const token = extractBearerToken(c);
    if (!token) {
      return c.json(err('unauthorized', 'unauthorized'), 401);
    }
    const r = svc.verifyToken(token);
    if (!r.ok) {
      return c.json(err('unauthorized', `unauthorized (${r.reason})`), 401);
    }
    c.set('auth', { tokenId: r.tokenId } satisfies AuthContextValue);
    await next();
  };
}

export function createMustChangePasswordGate(svc: AuthService): MiddlewareHandler {
  return async (c, next) => {
    if (!svc.mustChangePassword()) {
      await next();
      return;
    }
    const path = c.req.path;
    if (MUST_CHANGE_ALLOWLIST.has(path)) {
      await next();
      return;
    }
    return c.json(err('must_change_password', 'password change required'), 403);
  };
}

export { extractBearerToken, MUST_CHANGE_ALLOWLIST };
