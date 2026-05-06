import type { Session } from '../lib/api';

interface Props {
  sessions: Session[];
  activeId: string | null;
  loading?: boolean;
  onSelect: (id: string) => void;
  onCreate: () => void;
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
            <button
              key={s.id}
              type="button"
              className="session-item"
              onClick={() => props.onSelect(s.id)}
              style={{
                ...itemStyle,
                background: s.id === props.activeId ? '#eaf1ff' : 'transparent',
              }}
            >
              <div style={titleStyle}>{s.title || '(未命名)'}</div>
              <div style={metaStyle}>
                {s.runtime} · {s.status}
              </div>
            </button>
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
const itemStyle: React.CSSProperties = {
  width: '100%',
  textAlign: 'left',
  padding: '10px 16px',
  border: 'none',
  borderBottom: '1px solid #eee',
  cursor: 'pointer',
  font: 'inherit',
};
const titleStyle: React.CSSProperties = {
  fontSize: 13,
  fontWeight: 500,
  color: '#222',
  whiteSpace: 'nowrap',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
};
const metaStyle: React.CSSProperties = { fontSize: 11, color: '#888', marginTop: 2 };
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
