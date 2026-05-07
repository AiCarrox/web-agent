import { getLastSeq, recordSeq } from './replay';

export type WsConnState = 'idle' | 'connecting' | 'authing' | 'open' | 'closed';

export interface WsClientOptions {
  url: string;
  token: string;
  reconnectDelayMs?: number;
  maxReconnectDelayMs?: number;
  pingIntervalMs?: number;
}

interface ServerEvent {
  type: 'event';
  sessionId: string;
  runId: string;
  seq: number;
  eventType: string;
  payload: unknown;
  createdAt: number;
}

interface ServerRunStatus {
  type: 'run.status';
  sessionId: string;
  runId: string;
  status: 'starting' | 'running' | 'completed' | 'failed' | 'aborted';
  exitCode?: number;
  abortReason?: string;
  ts: number;
}

interface ServerInteractionPending {
  type: 'interaction.pending';
  sessionId: string;
  runId: string;
  interactionId: string;
  kind: string;
  prompt: unknown;
  options?: unknown[];
  ts: number;
}

interface ServerError {
  type: 'error';
  code: string;
  message: string;
  retriable?: boolean;
}

interface ServerAuthOk {
  type: 'auth.ok';
  user: { id: string; label?: string };
  serverTime: number;
}

interface ServerAuthFail {
  type: 'auth.fail';
  reason: 'invalid_token' | 'expired' | 'revoked' | 'must_change_password';
}

interface ServerPong {
  type: 'pong';
  ts: number;
}

export type WsServerMsg =
  | ServerAuthOk
  | ServerAuthFail
  | ServerPong
  | ServerEvent
  | ServerRunStatus
  | ServerInteractionPending
  | ServerError
  | { type: string; [k: string]: unknown };

type Listener = (msg: WsServerMsg) => void;
type StateListener = (state: WsConnState) => void;

export interface WsClient {
  start(): void;
  stop(): void;
  state(): WsConnState;
  subscribe(sessionId: string): void;
  unsubscribe(sessionId: string): void;
  send(msg: Record<string, unknown>): void;
  onMessage(fn: Listener): () => void;
  onState(fn: StateListener): () => void;
}

const DEFAULT_RECONNECT_MS = 1000;
const DEFAULT_MAX_RECONNECT_MS = 30_000;
const DEFAULT_PING_INTERVAL_MS = 25_000;

export function createWsClient(opts: WsClientOptions): WsClient {
  const reconnectBase = opts.reconnectDelayMs ?? DEFAULT_RECONNECT_MS;
  const reconnectMax = opts.maxReconnectDelayMs ?? DEFAULT_MAX_RECONNECT_MS;
  const pingMs = opts.pingIntervalMs ?? DEFAULT_PING_INTERVAL_MS;

  let ws: WebSocket | null = null;
  let state: WsConnState = 'idle';
  let stopped = false;
  let pingTimer: number | null = null;
  let reconnectTimer: number | null = null;
  let attempt = 0;

  const wantedSessions = new Set<string>();
  const loadedSessions = new Set<string>();
  const msgListeners = new Set<Listener>();
  const stateListeners = new Set<StateListener>();

  function setState(next: WsConnState): void {
    if (state === next) return;
    state = next;
    for (const l of stateListeners) {
      try {
        l(next);
      } catch {
        /* ignore */
      }
    }
  }

  function clearTimers(): void {
    if (pingTimer !== null) {
      window.clearInterval(pingTimer);
      pingTimer = null;
    }
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  }

  function scheduleReconnect(): void {
    if (stopped) return;
    if (reconnectTimer !== null) return;
    const delay = Math.min(reconnectMax, reconnectBase * Math.pow(2, Math.max(0, attempt - 1)));
    reconnectTimer = window.setTimeout(() => {
      reconnectTimer = null;
      connect();
    }, delay);
  }

  function safeSend(payload: Record<string, unknown>): void {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      /* ignore */
    }
  }

  function sendSubscribe(sessionId: string): void {
    const isFirstLoad = !loadedSessions.has(sessionId);
    const fromSeq = isFirstLoad ? 0 : getLastSeq(sessionId);
    loadedSessions.add(sessionId);
    safeSend({ type: 'subscribe', sessionId, fromSeq });
  }

  function connect(): void {
    if (stopped) return;
    clearTimers();
    attempt += 1;
    setState('connecting');
    let socket: WebSocket;
    try {
      socket = new WebSocket(opts.url);
    } catch {
      setState('closed');
      scheduleReconnect();
      return;
    }
    ws = socket;

    socket.addEventListener('open', () => {
      setState('authing');
      try {
        socket.send(JSON.stringify({ type: 'auth', token: opts.token }));
      } catch {
        /* ignore */
      }
    });

    socket.addEventListener('message', (ev) => {
      let msg: WsServerMsg | null = null;
      try {
        msg = JSON.parse(typeof ev.data === 'string' ? ev.data : String(ev.data));
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;

      if (msg.type === 'auth.ok') {
        attempt = 0;
        setState('open');
        for (const sid of wantedSessions) sendSubscribe(sid);
        if (pingTimer !== null) window.clearInterval(pingTimer);
        pingTimer = window.setInterval(() => {
          safeSend({ type: 'ping', ts: Date.now() });
        }, pingMs);
      } else if (msg.type === 'auth.fail') {
        stopped = true;
      } else if (msg.type === 'event') {
        const ev = msg as ServerEvent;
        if (typeof ev.sessionId === 'string' && typeof ev.seq === 'number') {
          recordSeq(ev.sessionId, ev.seq);
        }
      }
      for (const l of msgListeners) {
        try {
          l(msg);
        } catch {
          /* ignore */
        }
      }
    });

    socket.addEventListener('close', () => {
      ws = null;
      setState('closed');
      if (pingTimer !== null) {
        window.clearInterval(pingTimer);
        pingTimer = null;
      }
      if (!stopped) scheduleReconnect();
    });

    socket.addEventListener('error', () => {
      try {
        socket.close();
      } catch {
        /* ignore */
      }
    });
  }

  return {
    start(): void {
      if (state !== 'idle' && state !== 'closed') return;
      stopped = false;
      attempt = 0;
      connect();
    },
    stop(): void {
      stopped = true;
      clearTimers();
      if (ws) {
        try {
          ws.close();
        } catch {
          /* ignore */
        }
        ws = null;
      }
      setState('closed');
    },
    state(): WsConnState {
      return state;
    },
    subscribe(sessionId: string): void {
      wantedSessions.add(sessionId);
      if (state === 'open') sendSubscribe(sessionId);
    },
    unsubscribe(sessionId: string): void {
      wantedSessions.delete(sessionId);
      if (state === 'open') safeSend({ type: 'unsubscribe', sessionId });
    },
    send(msg: Record<string, unknown>): void {
      safeSend(msg);
    },
    onMessage(fn: Listener): () => void {
      msgListeners.add(fn);
      return () => msgListeners.delete(fn);
    },
    onState(fn: StateListener): () => void {
      stateListeners.add(fn);
      return () => stateListeners.delete(fn);
    },
  };
}

export function defaultWsUrl(): string {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws`;
}
