import type { InteractionPending } from '../state/interaction.store';

export interface PickerProps {
  pending: InteractionPending;
}

export function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function pickStringOption(opt: unknown): { label: string; value: string } | null {
  if (typeof opt === 'string') return { label: opt, value: opt };
  if (isRecord(opt)) {
    const value =
      typeof opt.value === 'string'
        ? opt.value
        : typeof opt.id === 'string'
          ? opt.id
          : null;
    if (!value) return null;
    const label =
      typeof opt.label === 'string'
        ? opt.label
        : typeof opt.name === 'string'
          ? opt.name
          : value;
    return { label, value };
  }
  return null;
}

export function readOptions(pending: InteractionPending): { label: string; value: string }[] {
  const raw = pending.options;
  if (!Array.isArray(raw)) return [];
  const out: { label: string; value: string }[] = [];
  for (const o of raw) {
    const it = pickStringOption(o);
    if (it) out.push(it);
  }
  return out;
}

export function readPromptText(pending: InteractionPending): string {
  if (typeof pending.prompt === 'string') return pending.prompt;
  if (isRecord(pending.prompt)) {
    if (typeof pending.prompt.text === 'string') return pending.prompt.text;
    if (typeof pending.prompt.message === 'string') return pending.prompt.message;
  }
  return '';
}

export const pickerSurfaceStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 10,
};
export const pickerListStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
  maxHeight: 220,
  overflowY: 'auto',
};
export const pickerOptionStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  padding: '8px 10px',
  border: '1px solid #d6dae2',
  borderRadius: 6,
  cursor: 'pointer',
  background: '#fff',
  fontSize: 13,
};
export const pickerOptionActiveStyle: React.CSSProperties = {
  ...pickerOptionStyle,
  borderColor: '#0b5fff',
  background: '#eaf1ff',
};
export const primaryBtnStyle: React.CSSProperties = {
  padding: '7px 18px',
  background: '#0b5fff',
  color: '#fff',
  border: 'none',
  borderRadius: 6,
  fontSize: 13,
  fontWeight: 500,
  cursor: 'pointer',
};
export const primaryBtnDisabledStyle: React.CSSProperties = {
  ...primaryBtnStyle,
  opacity: 0.55,
  cursor: 'not-allowed',
};
export const cancelBtnStyle: React.CSSProperties = {
  padding: '7px 16px',
  background: '#fff',
  color: '#374151',
  border: '1px solid #d6dae2',
  borderRadius: 6,
  fontSize: 13,
  cursor: 'pointer',
};
export const promptStyle: React.CSSProperties = {
  whiteSpace: 'pre-wrap',
  wordBreak: 'break-word',
  lineHeight: 1.5,
  fontSize: 13,
  color: '#1f2937',
};
export const footerStyle: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'flex-end',
  alignItems: 'center',
  gap: 10,
  marginTop: 6,
};
export const inputStyle: React.CSSProperties = {
  padding: '7px 10px',
  border: '1px solid #d6dae2',
  borderRadius: 6,
  fontSize: 13,
  font: 'inherit',
};
