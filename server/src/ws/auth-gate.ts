import type { WebSocket } from 'ws';
import type { AuthService } from '../auth/auth.service.js';

export const WS_AUTH_TIMEOUT_MS_DEFAULT = 1000;
export const WS_AUTH_CLOSE_CODE = 4401;

export interface AuthGateOptions {
  timeoutMs?: number;
  onAuthorized?: (info: { tokenId: string }) => void;
  onRejected?: (reason: 'timeout' | 'bad_message' | 'invalid_token') => void;
}

export interface AuthMessage {
  type: 'auth';
  token: string;
}

function isAuthMessage(v: unknown): v is AuthMessage {
  if (!v || typeof v !== 'object') return false;
  const o = v as Record<string, unknown>;
  return o.type === 'auth' && typeof o.token === 'string' && o.token.length > 0;
}

export function attachWsAuthGate(
  ws: WebSocket,
  svc: AuthService,
  opts: AuthGateOptions = {},
): void {
  const timeoutMs = opts.timeoutMs ?? WS_AUTH_TIMEOUT_MS_DEFAULT;
  let resolved = false;

  const reject = (reason: 'timeout' | 'bad_message' | 'invalid_token'): void => {
    if (resolved) return;
    resolved = true;
    clearTimeout(timer);
    ws.off('message', onMessage);
    try {
      ws.close(WS_AUTH_CLOSE_CODE, reason);
    } catch {
      /* ignore */
    }
    opts.onRejected?.(reason);
  };

  const accept = (tokenId: string): void => {
    if (resolved) return;
    resolved = true;
    clearTimeout(timer);
    ws.off('message', onMessage);
    opts.onAuthorized?.({ tokenId });
  };

  const onMessage = (raw: Buffer | ArrayBuffer | string): void => {
    let parsed: unknown;
    try {
      const text = typeof raw === 'string' ? raw : Buffer.from(raw as ArrayBuffer).toString('utf8');
      parsed = JSON.parse(text);
    } catch {
      reject('bad_message');
      return;
    }
    if (!isAuthMessage(parsed)) {
      reject('bad_message');
      return;
    }
    const r = svc.verifyToken(parsed.token);
    if (!r.ok) {
      reject('invalid_token');
      return;
    }
    accept(r.tokenId);
  };

  const timer = setTimeout(() => reject('timeout'), timeoutMs);
  if (typeof timer.unref === 'function') timer.unref();
  ws.on('message', onMessage);
}
