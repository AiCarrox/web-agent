export interface ComposerAttachment {
  id: string;
  name?: string;
  size?: number;
  contentType?: string;
}

export interface ComposerStoreState {
  attachments: ComposerAttachment[];
}

type Listener = (state: ComposerStoreState) => void;

export interface ComposerStore {
  getState(): ComposerStoreState;
  subscribe(fn: Listener): () => void;
  setAttachments(items: ComposerAttachment[]): void;
  addAttachments(items: ComposerAttachment[]): void;
  removeAttachment(id: string): void;
  clear(): void;
}

export function createComposerStore(): ComposerStore {
  let attachments: ComposerAttachment[] = [];
  const listeners = new Set<Listener>();

  function snapshot(): ComposerStoreState {
    return { attachments: [...attachments] };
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

  return {
    getState: snapshot,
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
    setAttachments(items: ComposerAttachment[]): void {
      attachments = items.slice();
      emit();
    },
    addAttachments(items: ComposerAttachment[]): void {
      const seen = new Set(attachments.map((a) => a.id));
      const merged = [...attachments];
      for (const it of items) {
        if (!seen.has(it.id)) {
          seen.add(it.id);
          merged.push(it);
        }
      }
      attachments = merged;
      emit();
    },
    removeAttachment(id: string): void {
      const before = attachments.length;
      attachments = attachments.filter((a) => a.id !== id);
      if (attachments.length !== before) emit();
    },
    clear(): void {
      if (attachments.length === 0) return;
      attachments = [];
      emit();
    },
  };
}

export const composerStore: ComposerStore = createComposerStore();
