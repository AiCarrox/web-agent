import type { WebSocket } from 'ws';

export class SubscriptionRegistry {
  private readonly bySession = new Map<string, Set<WebSocket>>();
  private readonly byWs = new Map<WebSocket, Set<string>>();

  add(ws: WebSocket, sessionId: string): void {
    let s = this.bySession.get(sessionId);
    if (!s) {
      s = new Set();
      this.bySession.set(sessionId, s);
    }
    s.add(ws);
    let w = this.byWs.get(ws);
    if (!w) {
      w = new Set();
      this.byWs.set(ws, w);
    }
    w.add(sessionId);
  }

  remove(ws: WebSocket, sessionId: string): void {
    const s = this.bySession.get(sessionId);
    if (s) {
      s.delete(ws);
      if (s.size === 0) this.bySession.delete(sessionId);
    }
    const w = this.byWs.get(ws);
    if (w) {
      w.delete(sessionId);
      if (w.size === 0) this.byWs.delete(ws);
    }
  }

  removeAll(ws: WebSocket): void {
    const w = this.byWs.get(ws);
    if (!w) return;
    for (const sid of w) {
      const s = this.bySession.get(sid);
      if (s) {
        s.delete(ws);
        if (s.size === 0) this.bySession.delete(sid);
      }
    }
    this.byWs.delete(ws);
  }

  hasSubscriber(ws: WebSocket, sessionId: string): boolean {
    return this.byWs.get(ws)?.has(sessionId) ?? false;
  }

  subscribersOf(sessionId: string): ReadonlySet<WebSocket> {
    return this.bySession.get(sessionId) ?? new Set<WebSocket>();
  }

  broadcast(sessionId: string, payload: unknown): number {
    const s = this.bySession.get(sessionId);
    if (!s || s.size === 0) return 0;
    const data = JSON.stringify(payload);
    let n = 0;
    for (const ws of s) {
      if (ws.readyState === ws.OPEN) {
        try {
          ws.send(data);
          n += 1;
        } catch {
          /* ignore */
        }
      }
    }
    return n;
  }

  sessionCount(): number {
    return this.bySession.size;
  }

  connectionCount(): number {
    return this.byWs.size;
  }
}
