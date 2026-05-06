import type { TimelineEvent } from '../components/EventTimeline';

export interface PickerOption {
  label: string;
  value: string;
}

export interface CostSummary {
  sessionId: string;
  totalCostUsd: number;
  inputTokens: number;
  outputTokens: number;
  events: number;
}

export interface SlashContext {
  sessionId: string | null;
  send(msg: Record<string, unknown>): void;
  appendLocal(ev: TimelineEvent): void;
  patchSession(patch: Record<string, unknown>): Promise<void>;
  getCostSummary(): Promise<CostSummary>;
  listProfiles(): Promise<{ id: string; name: string; runtime: string }[]>;
  listSessionsForResume(): Promise<{ id: string; title: string }[]>;
  openLocalPicker(args: {
    kind: string;
    prompt: string;
    options: PickerOption[];
    onResolve: (resolution: unknown) => void;
    onCancel?: () => void;
  }): void;
}

export interface SlashSpec {
  name: string;
  hint: string;
  params?: string;
  exec(ctx: SlashContext, args: string[], rawArgs: string): Promise<void> | void;
}

let counter = 0;
export function localSeq(): number {
  counter = (counter + 1) % 1_000_000;
  return Date.now() * 1_000_000 + counter;
}
