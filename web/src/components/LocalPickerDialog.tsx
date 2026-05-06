import { useEffect, useState } from 'react';
import {
  cancelBtnStyle,
  footerStyle,
  inputStyle,
  pickerListStyle,
  pickerOptionActiveStyle,
  pickerOptionStyle,
  pickerSurfaceStyle,
  primaryBtnDisabledStyle,
  primaryBtnStyle,
  promptStyle,
} from '../pickers/common';

export interface LocalPickerOption {
  label: string;
  value: string;
}

export interface LocalPickerRequest {
  kind: string;
  prompt: string;
  options: LocalPickerOption[];
  onResolve(resolution: unknown): void;
  onCancel?(): void;
}

interface Listener {
  (req: LocalPickerRequest | null): void;
}

let current: LocalPickerRequest | null = null;
const listeners = new Set<Listener>();

function emit(): void {
  for (const l of listeners) {
    try {
      l(current);
    } catch {
      /* ignore */
    }
  }
}

export function openLocalPicker(req: LocalPickerRequest): void {
  current = req;
  emit();
}

export function closeLocalPicker(): void {
  current = null;
  emit();
}

export function LocalPickerDialog() {
  const [req, setReq] = useState<LocalPickerRequest | null>(current);

  useEffect(() => {
    listeners.add(setReq);
    return () => {
      listeners.delete(setReq);
    };
  }, []);

  if (!req) return null;

  return (
    <div className="local-picker-scrim" style={scrimStyle} data-testid="local-picker-scrim">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`local-picker-${req.kind}`}
        className="local-picker-dialog"
        style={dialogStyle}
        data-testid={`local-picker-${req.kind}`}
        data-kind={req.kind}
      >
        <div style={headerStyle}>
          <span style={titleStyle}>{req.prompt}</span>
          <span style={kindBadgeStyle}>kind: {req.kind}</span>
        </div>
        <div style={bodyStyle}>
          <PickerInner req={req} />
        </div>
      </div>
    </div>
  );
}

function PickerInner({ req }: { req: LocalPickerRequest }) {
  if (req.options.length === 0) {
    return <FreeFormInput req={req} />;
  }
  return <OptionList req={req} />;
}

function OptionList({ req }: { req: LocalPickerRequest }) {
  const [selected, setSelected] = useState<string | null>(null);
  return (
    <div style={pickerSurfaceStyle}>
      <div style={pickerListStyle} data-testid={`local-picker-${req.kind}-list`}>
        {req.options.map((o) => (
          <label
            key={o.value}
            data-testid={`local-picker-${req.kind}-opt-${o.value}`}
            style={selected === o.value ? pickerOptionActiveStyle : pickerOptionStyle}
          >
            <input
              type="radio"
              name={`local-picker-${req.kind}`}
              checked={selected === o.value}
              onChange={() => setSelected(o.value)}
            />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
      <div style={footerStyle}>
        <button
          type="button"
          data-testid={`local-picker-${req.kind}-cancel`}
          style={cancelBtnStyle}
          onClick={() => {
            const r = req.onCancel;
            closeLocalPicker();
            if (r) r();
          }}
        >
          取消
        </button>
        <button
          type="button"
          data-testid={`local-picker-${req.kind}-ok`}
          style={selected ? primaryBtnStyle : primaryBtnDisabledStyle}
          disabled={!selected}
          onClick={() => {
            if (!selected) return;
            const cb = req.onResolve;
            const value = selected;
            closeLocalPicker();
            cb({ value });
          }}
        >
          确认
        </button>
      </div>
    </div>
  );
}

function FreeFormInput({ req }: { req: LocalPickerRequest }) {
  const [text, setText] = useState('');
  const trimmed = text.trim();
  return (
    <div style={pickerSurfaceStyle}>
      <input
        data-testid={`local-picker-${req.kind}-input`}
        style={inputStyle}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="输入并按确认"
      />
      <div style={footerStyle}>
        <button
          type="button"
          data-testid={`local-picker-${req.kind}-cancel`}
          style={cancelBtnStyle}
          onClick={() => {
            const r = req.onCancel;
            closeLocalPicker();
            if (r) r();
          }}
        >
          取消
        </button>
        <button
          type="button"
          data-testid={`local-picker-${req.kind}-ok`}
          style={trimmed ? primaryBtnStyle : primaryBtnDisabledStyle}
          disabled={!trimmed}
          onClick={() => {
            if (!trimmed) return;
            const cb = req.onResolve;
            closeLocalPicker();
            cb({ value: trimmed });
          }}
        >
          确认
        </button>
      </div>
    </div>
  );
}

const scrimStyle: React.CSSProperties = {
  position: 'fixed',
  inset: 0,
  background: 'rgba(15, 23, 42, 0.45)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  zIndex: 60,
};
const dialogStyle: React.CSSProperties = {
  background: '#ffffff',
  borderRadius: 8,
  width: 'min(420px, calc(100vw - 32px))',
  boxShadow: '0 12px 32px rgba(0,0,0,0.18)',
  display: 'flex',
  flexDirection: 'column',
  overflow: 'hidden',
};
const headerStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'baseline',
  justifyContent: 'space-between',
  padding: '14px 18px',
  borderBottom: '1px solid #eef0f4',
};
const titleStyle: React.CSSProperties = {
  fontSize: 14,
  fontWeight: 600,
  color: '#1f2937',
};
const kindBadgeStyle: React.CSSProperties = {
  fontSize: 11,
  color: '#5b6573',
  background: '#f1f3f7',
  padding: '2px 8px',
  borderRadius: 10,
};
const bodyStyle: React.CSSProperties = {
  padding: '14px 18px',
  fontSize: 13,
  color: '#1f2937',
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
};
