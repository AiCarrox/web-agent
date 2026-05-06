export interface InteractionPending {
  sessionId: string;
  runId: string;
  interactionId: string;
  kind: string;
  prompt: unknown;
  options?: unknown[];
  ts: number;
}

export interface InteractionResolved {
  sessionId: string;
  interactionId: string;
  resolution: unknown;
  resolver?: string;
  ts: number;
}

export type InteractionSender = (msg: Record<string, unknown>) => void;

export interface InteractionStoreState {
  queue: InteractionPending[];
  current: InteractionPending | null;
  lastResolution: InteractionResolved | null;
}

type Listener = (state: InteractionStoreState) => void;

export interface InteractionStore {
  getState(): InteractionStoreState;
  subscribe(fn: Listener): () => void;
  setSender(send: InteractionSender | null): void;
  onPending(p: InteractionPending): void;
  onResolved(r: InteractionResolved): void;
  resolve(resolution: unknown): boolean;
  cancel(): boolean;
  clear(): void;
}

function genClientOpId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'op-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export function createInteractionStore(): InteractionStore {
  let queue: InteractionPending[] = [];
  let current: InteractionPending | null = null;
  let lastResolution: InteractionResolved | null = null;
  let sender: InteractionSender | null = null;
  const listeners = new Set<Listener>();

  function snapshot(): InteractionStoreState {
    return {
      queue: [...queue],
      current,
      lastResolution,
    };
  }

  function emit(): void {
    const s = snapshot();
    for (const l of listeners) {
      try {
        l(s);
      } catch {
        /* ignore */
      }
    }
  }

  function pumpHead(): void {
    if (current) return;
    const next = queue.shift();
    current = next ?? null;
  }

  return {
    getState(): InteractionStoreState {
      return snapshot();
    },
    subscribe(fn: Listener): () => void {
      listeners.add(fn);
      try {
        fn(snapshot());
      } catch {
        /* ignore */
      }
      return () => {
        listeners.delete(fn);
      };
    },
    setSender(send: InteractionSender | null): void {
      sender = send;
    },
    onPending(p: InteractionPending): void {
      if (
        (current && current.interactionId === p.interactionId) ||
        queue.some((q) => q.interactionId === p.interactionId)
      ) {
        return;
      }
      queue.push(p);
      pumpHead();
      emit();
    },
    onResolved(r: InteractionResolved): void {
      lastResolution = r;
      let touched = false;
      if (current && current.interactionId === r.interactionId) {
        current = null;
        touched = true;
      }
      const before = queue.length;
      queue = queue.filter((q) => q.interactionId !== r.interactionId);
      if (queue.length !== before) touched = true;
      pumpHead();
      if (current !== null && !touched) touched = true;
      if (touched || lastResolution) emit();
    },
    resolve(resolution: unknown): boolean {
      if (!current) return false;
      const id = current.interactionId;
      if (sender) {
        try {
          sender({
            type: 'interaction.resolve',
            clientOpId: genClientOpId(),
            interactionId: id,
            resolution,
          });
        } catch {
          /* ignore */
        }
      }
      return true;
    },
    cancel(): boolean {
      if (!current) return false;
      const id = current.interactionId;
      if (sender) {
        try {
          sender({
            type: 'interaction.resolve',
            clientOpId: genClientOpId(),
            interactionId: id,
            resolution: { cancelled: true },
          });
        } catch {
          /* ignore */
        }
      }
      return true;
    },
    clear(): void {
      queue = [];
      current = null;
      lastResolution = null;
      emit();
    },
  };
}

export const interactionStore: InteractionStore = createInteractionStore();
