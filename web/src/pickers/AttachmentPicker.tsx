import { useState } from 'react';
import { interactionStore } from '../state/interaction.store';
import { composerStore } from '../state/composer.store';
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
  readOptions,
  readPromptText,
  type PickerProps,
} from './common';

export function AttachmentPicker({ pending }: PickerProps) {
  const opts = readOptions(pending);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  function toggle(id: string): void {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function submit(): void {
    const ids = Array.from(selected);
    const items = opts
      .filter((o) => selected.has(o.value))
      .map((o) => ({ id: o.value, name: o.label }));
    composerStore.addAttachments(items);
    interactionStore.resolve({ attachmentIds: ids });
  }

  const text = readPromptText(pending) || '请选择附件（多选）';
  return (
    <div data-picker="attachment" data-testid="picker-attachment" style={pickerSurfaceStyle}>
      <div style={promptStyle}>{text}</div>
      <div style={pickerListStyle} data-testid="picker-attachment-list">
        {opts.length === 0 && (
          <div data-testid="picker-attachment-empty" style={emptyStyle}>
            暂无候选附件，可在附件托盘上传后再次触发（S37 落地）。
          </div>
        )}
        {opts.map((o) => (
          <label
            key={o.value}
            data-testid={`picker-attachment-opt-${o.value}`}
            style={selected.has(o.value) ? pickerOptionActiveStyle : pickerOptionStyle}
          >
            <input
              type="checkbox"
              checked={selected.has(o.value)}
              onChange={() => toggle(o.value)}
            />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
      <div style={footerStyle}>
        <button
          type="button"
          data-testid="picker-attachment-cancel"
          style={cancelBtnStyle}
          onClick={() => interactionStore.cancel()}
        >
          取消
        </button>
        <button
          type="button"
          data-testid="picker-attachment-ok"
          style={selected.size > 0 ? primaryBtnStyle : primaryBtnDisabledStyle}
          disabled={selected.size === 0}
          onClick={submit}
        >
          确认（{selected.size}）
        </button>
      </div>
    </div>
  );
}

const emptyStyle: React.CSSProperties = {
  fontSize: 12,
  color: '#94a3b8',
  padding: '12px 0',
  textAlign: 'center',
};
