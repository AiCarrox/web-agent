import { useState } from 'react';
import { interactionStore } from '../state/interaction.store';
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
  readOptions,
  readPromptText,
  type PickerProps,
} from './common';

export function ResumePicker({ pending }: PickerProps) {
  const opts = readOptions(pending);
  const [value, setValue] = useState<string>('');
  const [custom, setCustom] = useState<string>('');
  const submitValue = value || custom.trim();
  const text = readPromptText(pending) || '请选择要恢复的会话';
  return (
    <div data-picker="resume" data-testid="picker-resume" style={pickerSurfaceStyle}>
      <div style={promptStyle}>{text}</div>
      {opts.length > 0 && (
        <div style={pickerListStyle}>
          {opts.map((o) => (
            <label
              key={o.value}
              data-testid={`picker-resume-opt-${o.value}`}
              style={value === o.value ? pickerOptionActiveStyle : pickerOptionStyle}
            >
              <input
                type="radio"
                name="resume"
                checked={value === o.value}
                onChange={() => {
                  setValue(o.value);
                  setCustom('');
                }}
              />
              <span>{o.label}</span>
            </label>
          ))}
        </div>
      )}
      <input
        type="text"
        data-testid="picker-resume-custom"
        placeholder="或输入 resume target ID"
        value={custom}
        onChange={(e) => {
          setCustom(e.target.value);
          if (e.target.value) setValue('');
        }}
        style={inputStyle}
      />
      <div style={footerStyle}>
        <button
          type="button"
          data-testid="picker-resume-cancel"
          style={cancelBtnStyle}
          onClick={() => interactionStore.cancel()}
        >
          取消
        </button>
        <button
          type="button"
          data-testid="picker-resume-ok"
          style={submitValue ? primaryBtnStyle : primaryBtnDisabledStyle}
          disabled={!submitValue}
          onClick={() => submitValue && interactionStore.resolve({ target: submitValue })}
        >
          确认
        </button>
      </div>
    </div>
  );
}
