import { useState } from 'react';
import { interactionStore } from '../state/interaction.store';
import {
  cancelBtnStyle,
  footerStyle,
  pickerListStyle,
  pickerOptionActiveStyle,
  pickerOptionStyle,
  pickerSurfaceStyle,
  primaryBtnDisabledStyle,
  primaryBtnStyle,
  promptStyle,
  readPromptText,
  type PickerProps,
} from './common';

const RUNTIMES: { value: 'claude' | 'codex'; label: string; hint: string }[] = [
  { value: 'claude', label: 'Claude', hint: 'claude-code 路线，支持 marketplace MCP/Skill' },
  { value: 'codex', label: 'Codex', hint: 'OpenAI Codex 路线，依赖 @openai/codex' },
];

export function RuntimePicker({ pending }: PickerProps) {
  const [value, setValue] = useState<'claude' | 'codex' | null>(null);
  const text = readPromptText(pending) || '请选择 runtime';
  return (
    <div data-picker="runtime" data-testid="picker-runtime" style={pickerSurfaceStyle}>
      <div style={promptStyle}>{text}</div>
      <div style={pickerListStyle}>
        {RUNTIMES.map((r) => (
          <label
            key={r.value}
            data-testid={`picker-runtime-opt-${r.value}`}
            style={value === r.value ? pickerOptionActiveStyle : pickerOptionStyle}
          >
            <input
              type="radio"
              name="runtime"
              value={r.value}
              checked={value === r.value}
              onChange={() => setValue(r.value)}
            />
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <span style={{ fontWeight: 500 }}>{r.label}</span>
              <span style={{ color: '#6b7280', fontSize: 11 }}>{r.hint}</span>
            </div>
          </label>
        ))}
      </div>
      <div style={footerStyle}>
        <button
          type="button"
          data-testid="picker-runtime-cancel"
          style={cancelBtnStyle}
          onClick={() => interactionStore.cancel()}
        >
          取消
        </button>
        <button
          type="button"
          data-testid="picker-runtime-ok"
          style={value ? primaryBtnStyle : primaryBtnDisabledStyle}
          disabled={!value}
          onClick={() => value && interactionStore.resolve({ runtime: value })}
        >
          确认
        </button>
      </div>
    </div>
  );
}
