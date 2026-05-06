import { useEffect, useState } from 'react';
import { interactionStore, type InteractionStoreState } from '../state/interaction.store';
import { PickerForKind } from '../pickers';

export function InteractionDialog() {
  const [state, setState] = useState<InteractionStoreState>(() => interactionStore.getState());

  useEffect(() => interactionStore.subscribe(setState), []);

  const pending = state.current;
  if (!pending) return null;

  return (
    <div className="interaction-scrim" style={scrimStyle} data-testid="interaction-scrim">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="interaction-title"
        className="interaction-dialog"
        style={dialogStyle}
        data-testid="interaction-dialog"
        data-kind={pending.kind}
      >
        <div style={headerStyle}>
          <span id="interaction-title" style={titleStyle}>
            {kindLabel(pending.kind)}
          </span>
          <span style={kindBadgeStyle}>kind: {pending.kind}</span>
        </div>
        <div style={bodyStyle}>
          <PickerForKind pending={pending} />
        </div>
      </div>
    </div>
  );
}

function kindLabel(kind: string): string {
  switch (kind) {
    case 'confirm':
      return '确认';
    case 'runtime':
      return '选择 Runtime';
    case 'resume':
      return '选择会话恢复目标';
    case 'profile':
      return '选择 Profile';
    case 'model':
      return '选择模型';
    case 'permission':
      return '选择权限模式';
    case 'attachment':
      return '附件';
    case 'mcp_skill':
      return 'MCP / Skill';
    default:
      return '需要您的输入';
  }
}

const scrimStyle: React.CSSProperties = {
  position: 'fixed',
  inset: 0,
  background: 'rgba(15, 23, 42, 0.45)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  zIndex: 50,
};
const dialogStyle: React.CSSProperties = {
  background: '#ffffff',
  borderRadius: 8,
  width: 'min(460px, calc(100vw - 32px))',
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
  fontSize: 15,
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
  padding: '16px 18px',
  fontSize: 13,
  color: '#1f2937',
  minHeight: 64,
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
};
