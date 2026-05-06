import { useCallback, useEffect, useState } from 'react';
import {
  activateProfile,
  deleteProfile,
  listProfiles,
  type Profile,
} from '../../lib/api';
import { ProfileForm } from '../../components/ProfileForm';

type ModalState =
  | { mode: 'create' }
  | { mode: 'edit'; profile: Profile }
  | null;

export function ProfilesTab() {
  const [items, setItems] = useState<Profile[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalState>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setError(null);
    try {
      const r = await listProfiles();
      setItems(r.items);
    } catch (e) {
      const m = (e as { body?: { error?: { message?: string } }; message?: string });
      setError(m.body?.error?.message ?? m.message ?? '加载失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function onActivate(p: Profile) {
    if (p.isActive) return;
    setBusyId(p.id);
    setError(null);
    try {
      await activateProfile(p.id);
      await refresh();
    } catch (e) {
      const m = (e as { body?: { error?: { message?: string } }; message?: string });
      setError(m.body?.error?.message ?? m.message ?? '激活失败');
    } finally {
      setBusyId(null);
    }
  }

  async function onDelete(p: Profile) {
    if (!window.confirm(`确认删除 profile "${p.name}"？此操作不可撤销。`)) return;
    setBusyId(p.id);
    setError(null);
    try {
      await deleteProfile(p.id);
      await refresh();
    } catch (e) {
      const m = (e as { body?: { error?: { message?: string } }; message?: string });
      setError(m.body?.error?.message ?? m.message ?? '删除失败');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div data-testid="profiles-tab" style={containerStyle}>
      <header style={headerStyle}>
        <div>
          <h2 style={titleStyle}>Profiles 配置</h2>
          <p style={subtitleStyle}>
            管理 runtime（claude / codex）的 baseUrl / apiKey / model / 推理强度等。每个 runtime 同一时刻仅能有一个激活态。
          </p>
        </div>
        <button
          type="button"
          data-testid="profiles-create-btn"
          onClick={() => setModal({ mode: 'create' })}
          style={primaryBtnStyle}
        >
          + 新建 profile
        </button>
      </header>

      {error && (
        <div data-testid="profiles-error" style={errorBoxStyle}>
          {error}
        </div>
      )}

      <div style={tableWrapStyle}>
        <table data-testid="profiles-table" style={tableStyle}>
          <thead>
            <tr>
              <th style={thStyle}>名称</th>
              <th style={thStyle}>runtime</th>
              <th style={thStyle}>model</th>
              <th style={thStyle}>apiKey</th>
              <th style={thStyle}>激活</th>
              <th style={{ ...thStyle, textAlign: 'right' }}>操作</th>
            </tr>
          </thead>
          <tbody>
            {loading && !items && (
              <tr>
                <td colSpan={6} style={emptyCellStyle} data-testid="profiles-loading">
                  加载中…
                </td>
              </tr>
            )}
            {items && items.length === 0 && (
              <tr>
                <td colSpan={6} style={emptyCellStyle} data-testid="profiles-empty">
                  暂无 profile，点右上角“+ 新建 profile”创建。
                </td>
              </tr>
            )}
            {items?.map((p) => (
              <tr key={p.id} data-testid={`profile-row-${p.id}`} style={rowStyle}>
                <td style={tdStyle}>
                  <div data-testid={`profile-name-${p.id}`} style={nameStyle}>
                    {p.name}
                  </div>
                  <div style={muteStyle}>{p.id}</div>
                </td>
                <td style={tdStyle}>
                  <span data-testid={`profile-runtime-${p.id}`} style={runtimeBadgeStyle(p.runtime)}>
                    {p.runtime}
                  </span>
                </td>
                <td style={tdStyle}>
                  <code data-testid={`profile-model-${p.id}`} style={codeStyle}>
                    {p.model ?? '-'}
                  </code>
                </td>
                <td style={tdStyle}>
                  <code data-testid={`profile-apikey-${p.id}`} style={codeStyle}>
                    {p.apiKey ?? '-'}
                  </code>
                </td>
                <td style={tdStyle}>
                  <span
                    data-testid={`profile-active-${p.id}`}
                    data-active={p.isActive ? 'true' : 'false'}
                    style={p.isActive ? activeBadgeStyle : inactiveBadgeStyle}
                  >
                    {p.isActive ? '已激活' : '未激活'}
                  </span>
                </td>
                <td style={{ ...tdStyle, textAlign: 'right' }}>
                  <div style={actionsStyle}>
                    <button
                      type="button"
                      data-testid={`profile-activate-${p.id}`}
                      onClick={() => onActivate(p)}
                      disabled={p.isActive || busyId === p.id}
                      style={p.isActive || busyId === p.id ? secondaryBtnDisabledStyle : secondaryBtnStyle}
                    >
                      {p.isActive ? '已激活' : busyId === p.id ? '处理中…' : '激活'}
                    </button>
                    <button
                      type="button"
                      data-testid={`profile-edit-${p.id}`}
                      onClick={() => setModal({ mode: 'edit', profile: p })}
                      disabled={busyId === p.id}
                      style={busyId === p.id ? secondaryBtnDisabledStyle : secondaryBtnStyle}
                    >
                      编辑
                    </button>
                    <button
                      type="button"
                      data-testid={`profile-delete-${p.id}`}
                      onClick={() => onDelete(p)}
                      disabled={busyId === p.id}
                      style={busyId === p.id ? dangerBtnDisabledStyle : dangerBtnStyle}
                    >
                      删除
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modal && (
        <div
          data-testid="profiles-form-modal"
          data-mode={modal.mode}
          style={modalOverlayStyle}
          onClick={() => setModal(null)}
          role="dialog"
          aria-modal="true"
        >
          <div style={modalCardStyle} onClick={(e) => e.stopPropagation()}>
            <header style={modalHeaderStyle}>
              <h3 style={modalTitleStyle}>
                {modal.mode === 'create' ? '新建 profile' : `编辑 profile · ${modal.profile.name}`}
              </h3>
              <button
                type="button"
                data-testid="profiles-form-modal-close"
                onClick={() => setModal(null)}
                style={modalCloseBtnStyle}
                aria-label="关闭"
              >
                ×
              </button>
            </header>
            <ProfileForm
              mode={modal.mode}
              initial={modal.mode === 'edit' ? modal.profile : null}
              onCancel={() => setModal(null)}
              onSaved={() => {
                setModal(null);
                void refresh();
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}

function runtimeBadgeStyle(runtime: 'claude' | 'codex'): React.CSSProperties {
  const palette: Record<'claude' | 'codex', { color: string; bg: string }> = {
    claude: { color: '#1c4480', bg: '#e6efff' },
    codex: { color: '#0a7d33', bg: '#e7f5ec' },
  };
  const p = palette[runtime];
  return {
    color: p.color,
    background: p.bg,
    border: `1px solid ${p.color}33`,
    borderRadius: 10,
    padding: '2px 10px',
    fontSize: 11,
    fontWeight: 500,
    whiteSpace: 'nowrap',
  };
}

const activeBadgeStyle: React.CSSProperties = {
  color: '#0a7d33',
  background: '#e7f5ec',
  border: '1px solid #0a7d3333',
  borderRadius: 10,
  padding: '2px 10px',
  fontSize: 11,
  fontWeight: 500,
  whiteSpace: 'nowrap',
};
const inactiveBadgeStyle: React.CSSProperties = {
  color: '#5b6573',
  background: '#f0f2f5',
  border: '1px solid #5b657333',
  borderRadius: 10,
  padding: '2px 10px',
  fontSize: 11,
  fontWeight: 500,
  whiteSpace: 'nowrap',
};

const containerStyle: React.CSSProperties = {
  maxWidth: 1080,
};
const headerStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'flex-start',
  justifyContent: 'space-between',
  marginBottom: 16,
};
const titleStyle: React.CSSProperties = { margin: 0, fontSize: 20 };
const subtitleStyle: React.CSSProperties = { margin: '4px 0 0', color: '#666', fontSize: 13, maxWidth: 720 };
const errorBoxStyle: React.CSSProperties = {
  background: '#fff0f0',
  border: '1px solid #f4b3b3',
  color: '#8a1f1f',
  padding: '8px 12px',
  borderRadius: 6,
  marginBottom: 12,
  fontSize: 13,
};
const tableWrapStyle: React.CSSProperties = {
  background: '#fff',
  border: '1px solid #e0e0e0',
  borderRadius: 8,
  overflow: 'hidden',
};
const tableStyle: React.CSSProperties = {
  width: '100%',
  borderCollapse: 'collapse',
};
const thStyle: React.CSSProperties = {
  textAlign: 'left',
  padding: '10px 12px',
  background: '#fafbfc',
  fontSize: 12,
  fontWeight: 500,
  color: '#444',
  borderBottom: '1px solid #e0e0e0',
};
const tdStyle: React.CSSProperties = {
  padding: '10px 12px',
  borderTop: '1px solid #f0f0f0',
  fontSize: 13,
  verticalAlign: 'top',
};
const rowStyle: React.CSSProperties = {
  background: '#fff',
};
const emptyCellStyle: React.CSSProperties = {
  padding: '24px 12px',
  textAlign: 'center',
  color: '#888',
  fontSize: 13,
};
const nameStyle: React.CSSProperties = { fontWeight: 500 };
const muteStyle: React.CSSProperties = { color: '#999', fontSize: 11, marginTop: 2, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace' };
const codeStyle: React.CSSProperties = {
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  fontSize: 12,
  color: '#1c4480',
  wordBreak: 'break-all',
};
const actionsStyle: React.CSSProperties = {
  display: 'flex',
  gap: 6,
  flexWrap: 'wrap',
  justifyContent: 'flex-end',
};
const primaryBtnStyle: React.CSSProperties = {
  padding: '6px 14px',
  background: '#0b5fff',
  color: '#fff',
  border: 'none',
  borderRadius: 6,
  fontSize: 13,
  cursor: 'pointer',
};
const secondaryBtnStyle: React.CSSProperties = {
  padding: '4px 10px',
  background: '#fff',
  color: '#333',
  border: '1px solid #ccc',
  borderRadius: 4,
  fontSize: 12,
  cursor: 'pointer',
};
const secondaryBtnDisabledStyle: React.CSSProperties = {
  ...secondaryBtnStyle,
  opacity: 0.55,
  cursor: 'not-allowed',
};
const dangerBtnStyle: React.CSSProperties = {
  padding: '4px 10px',
  background: '#fff',
  color: '#a02020',
  border: '1px solid #f4b3b3',
  borderRadius: 4,
  fontSize: 12,
  cursor: 'pointer',
};
const dangerBtnDisabledStyle: React.CSSProperties = {
  ...dangerBtnStyle,
  opacity: 0.55,
  cursor: 'not-allowed',
};
const modalOverlayStyle: React.CSSProperties = {
  position: 'fixed',
  inset: 0,
  background: 'rgba(0,0,0,0.35)',
  display: 'flex',
  alignItems: 'flex-start',
  justifyContent: 'center',
  padding: '60px 20px 20px',
  zIndex: 1000,
};
const modalCardStyle: React.CSSProperties = {
  background: '#fff',
  borderRadius: 8,
  padding: '14px 18px 18px',
  width: 'min(620px, 100%)',
  maxHeight: 'calc(100vh - 80px)',
  overflowY: 'auto',
  boxShadow: '0 16px 40px rgba(0,0,0,0.22)',
};
const modalHeaderStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  marginBottom: 12,
  borderBottom: '1px solid #f0f0f0',
  paddingBottom: 8,
};
const modalTitleStyle: React.CSSProperties = {
  margin: 0,
  fontSize: 16,
  fontWeight: 500,
};
const modalCloseBtnStyle: React.CSSProperties = {
  background: 'transparent',
  border: 'none',
  fontSize: 22,
  lineHeight: 1,
  color: '#888',
  cursor: 'pointer',
  padding: '0 4px',
};
