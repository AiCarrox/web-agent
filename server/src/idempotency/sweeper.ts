import type { IdempotencyService } from './idempotency.service.js';

export const DEFAULT_SWEEP_INTERVAL_MS = 5 * 60 * 1000;

export interface IdempotencySweeperOptions {
  intervalMs?: number;
  onSweep?: (deleted: number) => void;
  onError?: (err: unknown) => void;
}

export class IdempotencySweeper {
  private timer: NodeJS.Timeout | null = null;
  private readonly intervalMs: number;
  private readonly onSweep: ((deleted: number) => void) | undefined;
  private readonly onError: ((err: unknown) => void) | undefined;

  constructor(
    private readonly svc: IdempotencyService,
    opts: IdempotencySweeperOptions = {},
  ) {
    this.intervalMs = opts.intervalMs ?? DEFAULT_SWEEP_INTERVAL_MS;
    this.onSweep = opts.onSweep;
    this.onError = opts.onError;
  }

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => this.tick(), this.intervalMs);
    if (typeof this.timer.unref === 'function') this.timer.unref();
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  isRunning(): boolean {
    return this.timer !== null;
  }

  tick(): number {
    try {
      const n = this.svc.sweepExpired();
      this.onSweep?.(n);
      return n;
    } catch (err) {
      this.onError?.(err);
      return 0;
    }
  }
}
