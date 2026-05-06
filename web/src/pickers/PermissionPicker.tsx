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

const MODES: { value: 'standard' | 'yolo'; label: string; hint: string }[] = [
  { value: 'standard', label: '标准', hint: '常规权限模式（敏感工具会请求确认）' },
  {
    value: 'yolo',
    label: 'Yolo',
    hint: '跳过所有权限检查，全自动执行（高风险，需二次确认）',
  },
];

export function PermissionPicker({ pending }: PickerProps) {
  const [value, setValue] = useState<'standard' | 'yolo' | null>(null);
  const [pendingYolo, setPendingYolo] = useState(false);
  const text = readPromptText(pending) || '请选择权限模式';

  if (pendingYolo) {
    return (
      <div data-picker="permission-yolo-confirm" data-testid="picker-permission-yolo-confirm">
        <div style={confirmTextStyle}>
          确定切换到 <strong>Yolo</strong> 模式吗？
          <br />
          所有工具调用都将跳过权限检查，可能造成不可逆的副作用。
        </div>
        <div style={footerStyle}>
          <button
            type="button"
            data-testid="picker-permission-yolo-back"
            style={cancelBtnStyle}
            onClick={() => setPendingYolo(false)}
          >
            返回
          </button>
          <button
            type="button"
            data-testid="picker-permission-yolo-go"
            style={dangerBtnStyle}
            onClick={() => interactionStore.resolve({ permissionMode: 'yolo' })}
          >
            确认 Yolo
          </button>
        </div>
      </div>
    );
  }

  return (
    <div data-picker="permission" data-testid="picker-permission" style={pickerSurfaceStyle}>
      <div style={promptStyle}>{text}</div>
      <div style={pickerListStyle}>
        {MODES.map((m) => (
          <label
            key={m.value}
            data-testid={`picker-permission-opt-${m.value}`}
            style={value === m.value ? pickerOptionActiveStyle : pickerOptionStyle}
          >
            <input
              type="radio"
              name="permission"
              checked={value === m.value}
              onChange={() => setValue(m.value)}
            />
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <span style={{ fontWeight: 500 }}>{m.label}</span>
              <span style={{ color: '#6b7280', fontSize: 11 }}>{m.hint}</span>
            </div>
          </label>
        ))}
      </div>
      <div style={footerStyle}>
        <button
          type="button"
          data-testid="picker-permission-cancel"
          style={cancelBtnStyle}
          onClick={() => interactionStore.cancel()}
        >
          取消
        </button>
        <button
          type="button"
          data-testid="picker-permission-ok"
          style={value ? primaryBtnStyle : primaryBtnDisabledStyle}
          disabled={!value}
          onClick={() => {
            if (value === 'yolo') {
              setPendingYolo(true);
              return;
            }
            if (value) interactionStore.resolve({ permissionMode: value });
          }}
        >
          确认
        </button>
      </div>
    </div>
  );
}

const confirmTextStyle: React.CSSProperties = {
  fontSize: 13,
  color: '#7a1f1f',
  background: '#fff7f7',
  border: '1px solid #f4b3b3',
  borderRadius: 6,
  padding: '12px 14px',
  lineHeight: 1.55,
};
const dangerBtnStyle: React.CSSProperties = {
  padding: '7px 18px',
  background: '#a02020',
  color: '#fff',
  border: 'none',
  borderRadius: 6,
  fontSize: 13,
  fontWeight: 500,
  cursor: 'pointer',
};
