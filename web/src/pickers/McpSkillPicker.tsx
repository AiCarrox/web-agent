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
  readOptions,
  readPromptText,
  type PickerProps,
} from './common';

export function McpSkillPicker({ pending }: PickerProps) {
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

  const text = readPromptText(pending) || '请选择要启用的 MCP / Skill';
  return (
    <div data-picker="mcp_skill" data-testid="picker-mcp_skill" style={pickerSurfaceStyle}>
      <div style={promptStyle}>{text}</div>
      <div style={pickerListStyle} data-testid="picker-mcp_skill-list">
        {opts.length === 0 && (
          <div data-testid="picker-mcp_skill-empty" style={emptyStyle}>
            尚未注册 MCP/Skill，可在「设置 · 集成」中添加。
          </div>
        )}
        {opts.map((o) => (
          <label
            key={o.value}
            data-testid={`picker-mcp_skill-opt-${o.value}`}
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
          data-testid="picker-mcp_skill-cancel"
          style={cancelBtnStyle}
          onClick={() => interactionStore.cancel()}
        >
          取消
        </button>
        <button
          type="button"
          data-testid="picker-mcp_skill-ok"
          style={selected.size > 0 ? primaryBtnStyle : primaryBtnDisabledStyle}
          disabled={selected.size === 0}
          onClick={() => interactionStore.resolve({ ids: Array.from(selected) })}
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
