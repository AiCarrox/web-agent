export interface BatchedDelta {
  sessionId: string;
  runId: string;
  text: string;
  firstAt: number;
}

export type FlushFn = (b: BatchedDelta) => void;

export interface BatcherOptions {
  maxBytes?: number;
  maxMs?: number;
}

export class TextDeltaBatcher {
  private readonly buffers = new Map<string, BatchedDelta>();
  private readonly timers = new Map<string, NodeJS.Timeout>();
  private readonly maxBytes: number;
  private readonly maxMs: number;

  constructor(
    private readonly flushFn: FlushFn,
    opts: BatcherOptions = {},
  ) {
    this.maxBytes = opts.maxBytes ?? 256;
    this.maxMs = opts.maxMs ?? 250;
  }

  feed(sessionId: string, runId: string, text: string): void {
    const cur = this.buffers.get(sessionId);
    if (cur && cur.runId !== runId) {
      this.flushNow(sessionId);
    }
    const existing = this.buffers.get(sessionId);
    if (!existing) {
      this.buffers.set(sessionId, { sessionId, runId, text, firstAt: Date.now() });
      this.armTimer(sessionId);
    } else {
      existing.text += text;
    }
    const buf = this.buffers.get(sessionId);
    if (buf && Buffer.byteLength(buf.text, 'utf8') >= this.maxBytes) {
      this.flushNow(sessionId);
    }
  }

  flushNow(sessionId: string): void {
    const t = this.timers.get(sessionId);
    if (t) {
      clearTimeout(t);
      this.timers.delete(sessionId);
    }
    const b = this.buffers.get(sessionId);
    if (!b) return;
    this.buffers.delete(sessionId);
    this.flushFn(b);
  }

  flushAll(): void {
    for (const id of [...this.buffers.keys()]) this.flushNow(id);
  }

  hasPending(sessionId: string): boolean {
    return this.buffers.has(sessionId);
  }

  private armTimer(sessionId: string): void {
    if (this.timers.has(sessionId)) return;
    const t = setTimeout(() => {
      this.timers.delete(sessionId);
      this.flushNow(sessionId);
    }, this.maxMs);
    if (typeof t.unref === 'function') t.unref();
    this.timers.set(sessionId, t);
  }
}
