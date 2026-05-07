import { useEffect, useMemo, useState } from 'react';
import {
  listProfiles,
  createSession,
  type Profile,
  type CreateSessionInput,
  type ApiError,
} from '../lib/api';
import {
  primaryBtnStyle,
  primaryBtnDisabledStyle,
  cancelBtnStyle,
  footerStyle,
  inputStyle,
} from '../pickers/common';

interface Props {
  open: boolean;
  onClose: () => void;
  onCreated: (session: { id: string }) => void;
}

export function CreateSessionModal({ open, onClose, onCreated }: Props) {
  const [runtime, setRuntime] = useState<'claude' | 'codex'>('claude');
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [profileId, setProfileId] = useState<string>('');
  const [model, setModel] = useState('');
  const [cwd, setCwd] = useState('/root/work');
  const [title, setTitle] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [profilesLoaded, setProfilesLoaded] = useState(false);

  // Load profiles on open
  useEffect(() => {
    if (!open) return;
    setProfilesLoaded(false);
    listProfiles()
      .then((r) => {
        setProfiles(r.items);
        setProfilesLoaded(true);
      })
      .catch(() => {
        setProfilesLoaded(true);
      });
  }, [open]);

  // Reset form on open
  useEffect(() => {
    if (open) {
      setRuntime('claude');
      setProfileId('');
      setModel('');
      setCwd('/root/work');
      setTitle('');
      setError(null);
      setLoading(false);
    }
  }, [open]);

  // Filter profiles by current runtime
  const filteredProfiles = useMemo(
    () => profiles.filter((p) => p.runtime === runtime),
    [profiles, runtime],
  );

  // Auto-select active profile when runtime changes or profiles load
  useEffect(() => {
    if (!profilesLoaded) return;
    const active = filteredProfiles.find((p) => p.isActive);
    if (active) {
      setProfileId(active.id);
    } else if (filteredProfiles.length > 0) {
      setProfileId(filteredProfiles[0]!.id);
    } else {
      setProfileId('');
    }
    setModel('');
  }, [runtime, profilesLoaded, filteredProfiles]);

  // Selected profile's default model
  const selectedProfile = useMemo(
    () => filteredProfiles.find((p) => p.id === profileId) ?? null,
    [filteredProfiles, profileId],
  );

  async function handleConfirm() {
    if (!profileId) {
      setError('请先在设置中心创建并激活一个 Profile');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const input: CreateSessionInput = { runtime, profileId };
      if (title.trim()) input.title = title.trim();
      if (model.trim()) input.model = model.trim();
      if (cwd.trim() && cwd.trim() !== '/root/work') input.cwd = cwd.trim();
      const s = await createSession(input);
      onCreated(s);
    } catch (e) {
      const err = e as ApiError;
      setError(err.message ?? '创建会话失败');
    } finally {
      setLoading(false);
    }
  }

  if (!open) return null;

  return (
    <div style={scrimStyle} onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        style={dialogStyle}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={headerStyle}>
          <span style={titleTextStyle}>新建会话</span>
          <button type="button" onClick={onClose} style={closeBtnStyle}>
            &times;
          </button>
        </div>

        <div style={bodyStyle}>
          {/* Runtime switcher */}
          <div style={fieldGroupStyle}>
            <label style={labelStyle}>Runtime</label>
            <div style={runtimeTabBarStyle}>
              <button
                type="button"
                onClick={() => setRuntime('claude')}
                style={runtime === 'claude' ? runtimeTabActiveStyle : runtimeTabStyle}
              >
                Claude Code
              </button>
              <button
                type="button"
                onClick={() => setRuntime('codex')}
                style={runtime === 'codex' ? runtimeTabActiveStyle : runtimeTabStyle}
              >
                Codex
              </button>
            </div>
          </div>

          {/* Profile select */}
          <div style={fieldGroupStyle}>
            <label style={labelStyle}>Profile</label>
            {filteredProfiles.length === 0 ? (
              <div style={hintStyle}>
                无可用 {runtime === 'claude' ? 'Claude' : 'Codex'} Profile，
                请先到设置中心创建。
              </div>
            ) : (
              <select
                value={profileId}
                onChange={(e) => setProfileId(e.target.value)}
                style={selectStyle}
              >
                {filteredProfiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.isActive ? ' (active)' : ''}
                    {p.model ? ` — ${p.model}` : ''}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Model (optional override) */}
          <div style={fieldGroupStyle}>
            <label style={labelStyle}>
              Model{' '}
              <span style={optionalTagStyle}>可选</span>
            </label>
            <input
              type="text"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder={selectedProfile?.model || '使用 Profile 默认模型'}
              style={inputStyle}
            />
          </div>

          {/* CWD */}
          <div style={fieldGroupStyle}>
            <label style={labelStyle}>
              工作目录{' '}
              <span style={optionalTagStyle}>可选</span>
            </label>
            <input
              type="text"
              value={cwd}
              onChange={(e) => setCwd(e.target.value)}
              placeholder="/root/work"
              style={inputStyle}
            />
          </div>

          {/* Title */}
          <div style={fieldGroupStyle}>
            <label style={labelStyle}>
              标题{' '}
              <span style={optionalTagStyle}>可选</span>
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={`${runtime} session`}
              style={inputStyle}
            />
          </div>

          {error && <div style={errorStyle}>{error}</div>}
        </div>

        <div style={{ ...footerStyle, padding: '12px 18px', borderTop: '1px solid #eef0f4' }}>
          <button type="button" onClick={onClose} style={cancelBtnStyle}>
            取消
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={loading || !profileId}
            style={loading || !profileId ? primaryBtnDisabledStyle : primaryBtnStyle}
          >
            {loading ? '创建中…' : '创建'}
          </button>
        </div>
      </div>
    </div>
  );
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
  width: 'min(440px, calc(100vw - 32px))',
  boxShadow: '0 12px 32px rgba(0,0,0,0.18)',
  display: 'flex',
  flexDirection: 'column',
  overflow: 'hidden',
};
const headerStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  padding: '14px 18px',
  borderBottom: '1px solid #eef0f4',
};
const titleTextStyle: React.CSSProperties = {
  fontSize: 15,
  fontWeight: 600,
  color: '#1f2937',
};
const closeBtnStyle: React.CSSProperties = {
  background: 'transparent',
  border: 'none',
  fontSize: 20,
  cursor: 'pointer',
  color: '#6b7280',
  padding: '0 4px',
  lineHeight: 1,
};
const bodyStyle: React.CSSProperties = {
  padding: '16px 18px',
  display: 'flex',
  flexDirection: 'column',
  gap: 14,
};
const fieldGroupStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
};
const labelStyle: React.CSSProperties = {
  fontSize: 12,
  fontWeight: 500,
  color: '#374151',
};
const optionalTagStyle: React.CSSProperties = {
  fontSize: 11,
  color: '#9ca3af',
  fontWeight: 400,
};
const hintStyle: React.CSSProperties = {
  fontSize: 12,
  color: '#b45309',
  background: '#fffbeb',
  padding: '6px 10px',
  borderRadius: 4,
  border: '1px solid #fde68a',
};
const selectStyle: React.CSSProperties = {
  ...inputStyle,
  cursor: 'pointer',
};
const errorStyle: React.CSSProperties = {
  fontSize: 12,
  color: '#c00',
  background: '#fff5f5',
  padding: '6px 10px',
  borderRadius: 4,
  border: '1px solid #fcc',
};
const runtimeTabBarStyle: React.CSSProperties = {
  display: 'flex',
  gap: 0,
  border: '1px solid #d6dae2',
  borderRadius: 6,
  overflow: 'hidden',
};
const runtimeTabStyle: React.CSSProperties = {
  flex: 1,
  padding: '7px 0',
  fontSize: 13,
  border: 'none',
  background: '#fff',
  cursor: 'pointer',
  color: '#374151',
  fontWeight: 400,
};
const runtimeTabActiveStyle: React.CSSProperties = {
  ...runtimeTabStyle,
  background: '#0b5fff',
  color: '#fff',
  fontWeight: 500,
};
