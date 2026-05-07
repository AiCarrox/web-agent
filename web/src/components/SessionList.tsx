import type { Session } from '../lib/api';

interface Props {
  sessions: Session[];
  activeId: string | null;
  loading?: boolean;
  onSelect: (id: string) => void;
  onCreate: () => void;
  onDelete: (session: Session) => void;
  deletingId?: string | null;
  creating?: boolean;
  error?: string | null;
}

export function SessionList(props: Props) {
  return (
    <aside className="session-list" style={asideStyle}>
      <div style={headerStyle}>
        <strong style={{ fontSize: 13 }}>会话</strong>
        <button
          type="button"
          onClick={props.onCreate}
          disabled={props.creating}
          style={createBtnStyle}
        >
          {props.creating ? '创建中…' : '+ 新建'}
        </button>
      </div>
      {props.error && <div style={errStyle}>{props.error}</div>}
      <div style={{ flex: 1, overflowY: 'auto' }}>
        {props.loading ? (
          <div style={emptyStyle}>加载中…</div>
        ) : props.sessions.length === 0 ? (
          <div style={emptyStyle}>暂无会话，点击「新建」开始</div>
        ) : (
          props.sessions.map((s) => (
            <div
              key={s.id}
              className="session-item-wrap"
              style={{
                ...itemWrapStyle,
                background: s.id === props.activeId ? '#eaf1ff' : 'transparent',
              }}
            >
              <button
                type="button"
                className="session-item"
                onClick={() => props.onSelect(s.id)}
                style={itemStyle}
              >
                <div style={titleStyle}>{s.title || '(未命名)'}</div>
                <div style={metaStyle}>
                  {s.runtime}
                  {s.resumeTarget && s.status === 'idle' && (
                    <span style={resumeBadgeStyle}>可恢复</span>
                  )}
                  {s.status === 'running' && (
                    <span style={runningBadgeStyle}>运行中</span>
                  )}
                </div>
              </button>
              <button
                type="button"
                aria-label={`删除会话 ${s.title || s.id}`}
                title="删除会话"
                disabled={props.deletingId === s.id || s.status === 'running'}
                onClick={(e) => {
                  e.stopPropagation();
                  props.onDelete(s);
                }}
                style={deleteBtnStyle}
              >
                {props.deletingId === s.id ? '…' : '🗑'}
              </button>
            </div>
          ))
        )}
      </div>
    </aside>
  );
}

const asideStyle: React.CSSProperties = {
  width: 240,
  borderRight: '1px solid #e0e0e0',
  display: 'flex',
  flexDirection: 'column',
  background: '#fafafa',
};
const headerStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  padding: '12px 16px',
  borderBottom: '1px solid #e0e0e0',
};
const createBtnStyle: React.CSSProperties = {
  padding: '4px 10px',
  fontSize: 12,
  background: '#0b5fff',
  color: '#fff',
  border: 'none',
  borderRadius: 4,
  cursor: 'pointer',
};
const itemWrapStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'stretch',
  borderBottom: '1px solid #eee',
};
const itemStyle: React.CSSProperties = {
  flex: 1,
  minWidth: 0,
  textAlign: 'left',
  padding: '10px 16px',
  border: 'none',
  cursor: 'pointer',
  font: 'inherit',
  background: 'transparent',
};
const deleteBtnStyle: React.CSSProperties = {
  width: 36,
  border: 'none',
  background: 'transparent',
  color: '#777',
  cursor: 'pointer',
  fontSize: 14,
  opacity: 0.75,
};
const titleStyle: React.CSSProperties = {
  fontSize: 13,
  fontWeight: 500,
  color: '#222',
  whiteSpace: 'nowrap',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
};
const metaStyle: React.CSSProperties = { fontSize: 11, color: '#888', marginTop: 2, display: 'flex', alignItems: 'center', gap: 6 };
const resumeBadgeStyle: React.CSSProperties = {
  fontSize: 10,
  color: '#0a7d33',
  background: '#e7f5ec',
  padding: '1px 5px',
  borderRadius: 8,
  lineHeight: '14px',
};
const runningBadgeStyle: React.CSSProperties = {
  fontSize: 10,
  color: '#a06a00',
  background: '#fff5e0',
  padding: '1px 5px',
  borderRadius: 8,
  lineHeight: '14px',
};
const emptyStyle: React.CSSProperties = {
  padding: '24px 16px',
  fontSize: 12,
  color: '#888',
  textAlign: 'center',
};
const errStyle: React.CSSProperties = {
  padding: '8px 16px',
  fontSize: 12,
  color: '#c00',
  background: '#fff5f5',
  borderBottom: '1px solid #fcc',
};
