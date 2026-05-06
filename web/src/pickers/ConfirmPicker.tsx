import { interactionStore } from '../state/interaction.store';
import {
  cancelBtnStyle,
  footerStyle,
  primaryBtnStyle,
  promptStyle,
  readPromptText,
  type PickerProps,
} from './common';

export function ConfirmPicker({ pending }: PickerProps) {
  const text = readPromptText(pending) || '是否继续？';
  return (
    <div data-picker="confirm" data-testid="picker-confirm">
      <div style={promptStyle}>{text}</div>
      <div style={footerStyle}>
        <button
          type="button"
          data-testid="picker-confirm-cancel"
          style={cancelBtnStyle}
          onClick={() => interactionStore.resolve({ value: false })}
        >
          取消
        </button>
        <button
          type="button"
          data-testid="picker-confirm-ok"
          style={primaryBtnStyle}
          onClick={() => interactionStore.resolve({ value: true })}
        >
          确认
        </button>
      </div>
    </div>
  );
}
