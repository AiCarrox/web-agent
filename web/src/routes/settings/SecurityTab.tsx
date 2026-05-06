import { useState, type FormEvent } from 'react';
import { changePassword, rotateMasterKey, type ApiError } from '../../lib/api';

export function SecurityTab() {
  return (
    <div data-testid="security-tab" style={containerStyle}>
      <header style={headerStyle}>
        <h2 style={titleStyle}>安全与密钥</h2>
        <p style={subtitleStyle}>
          修改登录口令；轮换主密钥（master_key）将原子重新加密 profiles / mcp_servers 中的所有 secret 列。
        </p>
      </header>

      <section style={sectionStyle}>
        <h3 style={sectionTitleStyle}>修改密码</h3>
        <ChangePasswordForm />
      </section>

      <section style={sectionStyle}>
        <h3 style={sectionTitleStyle}>轮换主密钥</h3>
        <RotateKeyPanel />
      </section>
    </div>
  );
}

function ChangePasswordForm() {
  const [oldPwd, setOldPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(false);
    if (newPwd.length < 8) {
      setError('新密码至少 8 位');
      return;
    }
    if (newPwd !== confirmPwd) {
      setError('两次输入的新密码不一致');
      return;
    }
    setSubmitting(true);
    try {
      await changePassword(oldPwd, newPwd);
      setSuccess(true);
      setOldPwd('');
      setNewPwd('');
      setConfirmPwd('');
    } catch (e) {
      const err = e as ApiError;
      if (err.code === 'invalid_credentials') setError('原密码错误');
      else if (err.code === 'password_too_short') setError('新密码过短（至少 8 位）');
      else setError(err.message ?? '改密失败');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form data-testid="change-password-form" onSubmit={onSubmit} style={formStyle}>
      <PwField
        id="sec-old"
        label="原密码"
        testId="change-password-old"
        value={oldPwd}
        onChange={setOldPwd}
      />
      <PwField
        id="sec-new"
        label="新密码（至少 8 位）"
        testId="change-password-new"
        value={newPwd}
        onChange={setNewPwd}
      />
      <PwField
        id="sec-confirm"
        label="确认新密码"
        testId="change-password-confirm"
        value={confirmPwd}
        onChange={setConfirmPwd}
      />
      {error && (
        <div data-testid="change-password-error" style={errorBoxStyle}>{error}</div>
      )}
      {success && (
        <div data-testid="change-password-success" style={successBoxStyle}>密码已更新。</div>
      )}
      <div>
        <button
          type="submit"
          data-testid="change-password-submit"
          disabled={submitting || !oldPwd || !newPwd || !confirmPwd}
          style={
            submitting || !oldPwd || !newPwd || !confirmPwd
              ? primaryBtnDisabledStyle
              : primaryBtnStyle
          }
        >
          {submitting ? '提交中…' : '修改密码'}
        </button>
      </div>
    </form>
  );
}

interface PwFieldProps {
  id: string;
  label: string;
  testId: string;
  value: string;
  onChange: (v: string) => void;
}
function PwField({ id, label, testId, value, onChange }: PwFieldProps) {
  return (
    <div style={fieldStyle}>
      <label htmlFor={id} style={labelStyle}>{label}</label>
      <input
        id={id}
        data-testid={testId}
        type="password"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete="new-password"
        style={inputStyle}
      />
    </div>
  );
}

type RotateState =
  | { phase: 'idle' }
  | { phase: 'confirming' }
  | { phase: 'rotating' }
  | { phase: 'success'; rotatedRows: number; rotatedAt: number }
  | { phase: 'failed'; message: string };

function RotateKeyPanel() {
  const [state, setState] = useState<RotateState>({ phase: 'idle' });

  function openConfirm() {
    setState({ phase: 'confirming' });
  }

  function cancelConfirm() {
    setState({ phase: 'idle' });
  }

  async function doRotate() {
    setState({ phase: 'rotating' });
    try {
      const r = await rotateMasterKey();
      setState({ phase: 'success', rotatedRows: r.rotatedRows, rotatedAt: r.rotatedAt });
    } catch (e) {
      const err = e as ApiError;
      let message: string;
      if (err.status === 503) {
        message = '服务正在重启或暂不可用（503）。轮换可能仍在进行，稍后刷新页面查看结果。';
      } else if (err.message) {
        message = err.message;
      } else {
        message = '轮换失败';
      }
      setState({ phase: 'failed', message });
    }
  }

  return (
    <div data-testid="rotate-key-panel" data-phase={state.phase} style={rotatePanelStyle}>
      <p style={rotateHintStyle}>
        点击下方按钮将立即重新加密 DB 中所有 secret（profiles.apiKey、mcp_servers.secrets 等）。
        过程中可能短暂返回 503，完成后请刷新页面验证。
      </p>
      <button
        type="button"
        data-testid="rotate-key-btn"
        onClick={openConfirm}
        disabled={state.phase === 'rotating'}
        style={state.phase === 'rotating' ? dangerBtnDisabledStyle : dangerBtnStyle}
      >
        {state.phase === 'rotating' ? '轮换中…' : '轮换主密钥'}
      </button>

      {state.phase === 'success' && (
        <div data-testid="rotate-key-success" style={successBoxStyle}>
          已完成。共重加密 <strong>{state.rotatedRows}</strong> 行密钥；时间戳 {state.rotatedAt}。
        </div>
      )}
      {state.phase === 'failed' && (
        <div data-testid="rotate-key-error" style={errorBoxStyle}>
          {state.message}
        </div>
      )}

      {(state.phase === 'confirming' || state.phase === 'rotating') && (
        <div
          data-testid="rotate-key-modal"
          data-phase={state.phase}
          style={modalOverlayStyle}
          onClick={state.phase === 'confirming' ? cancelConfirm : undefined}
          role="dialog"
          aria-modal="true"
        >
          <div style={modalCardStyle} onClick={(e) => e.stopPropagation()}>
            <header style={modalHeaderStyle}>
              <h3 style={modalTitleStyle}>⚠️ 确认轮换主密钥</h3>
            </header>
            <div style={modalBodyStyle}>
              <p style={{ margin: 0 }}>
                此操作会原子重新加密 DB 中所有 secret 列。期间 server 可能短暂返回 503。
              </p>
              <ul style={{ marginTop: 8, paddingLeft: 18 }}>
                <li>旧 master_key 备份至 <code>secret.key.bak.&lt;ts&gt;</code></li>
                <li>失败将原子回滚（DB 与 master_key 同时不变）</li>
                <li>无法撤销，请确认 DB 已有备份</li>
              </ul>
              {state.phase === 'rotating' && (
                <div data-testid="rotate-key-progress" style={progressStyle}>
                  正在轮换主密钥，请稍候…
                </div>
              )}
            </div>
            <div style={footerStyle}>
              <button
                type="button"
                data-testid="rotate-key-modal-cancel"
                onClick={cancelConfirm}
                disabled={state.phase === 'rotating'}
                style={state.phase === 'rotating' ? secondaryBtnDisabledStyle : secondaryBtnStyle}
              >
                取消
              </button>
              <button
                type="button"
                data-testid="rotate-key-modal-confirm"
                onClick={doRotate}
                disabled={state.phase === 'rotating'}
                style={state.phase === 'rotating' ? dangerBtnDisabledStyle : dangerBtnStyle}
              >
                {state.phase === 'rotating' ? '轮换中…' : '我已了解风险,继续'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const containerStyle: React.CSSProperties = { maxWidth: 720 };
const headerStyle: React.CSSProperties = { marginBottom: 16 };
const titleStyle: React.CSSProperties = { margin: 0, fontSize: 20 };
const subtitleStyle: React.CSSProperties = { margin: '4px 0 0', color: '#666', fontSize: 13 };
const sectionStyle: React.CSSProperties = {
  marginTop: 24,
  background: '#fff',
  border: '1px solid #e0e0e0',
  borderRadius: 8,
  padding: '16px 18px',
};
const sectionTitleStyle: React.CSSProperties = { margin: '0 0 12px', fontSize: 15, fontWeight: 600 };
const formStyle: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 12 };
const fieldStyle: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 4 };
const labelStyle: React.CSSProperties = { fontSize: 12, fontWeight: 500, color: '#444' };
const inputStyle: React.CSSProperties = {
  padding: '6px 10px',
  border: '1px solid #ccc',
  borderRadius: 4,
  fontSize: 13,
  background: '#fff',
};
const errorBoxStyle: React.CSSProperties = {
  background: '#fff0f0',
  border: '1px solid #f4b3b3',
  color: '#8a1f1f',
  padding: '6px 10px',
  borderRadius: 4,
  fontSize: 12,
};
const successBoxStyle: React.CSSProperties = {
  background: '#e7f5ec',
  border: '1px solid #0a7d3344',
  color: '#0a5a25',
  padding: '6px 10px',
  borderRadius: 4,
  fontSize: 12,
};
const rotatePanelStyle: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 10 };
const rotateHintStyle: React.CSSProperties = { margin: 0, color: '#555', fontSize: 13 };
const primaryBtnStyle: React.CSSProperties = {
  padding: '8px 16px',
  background: '#0b5fff',
  color: '#fff',
  border: 'none',
  borderRadius: 6,
  fontSize: 13,
  cursor: 'pointer',
};
const primaryBtnDisabledStyle: React.CSSProperties = {
  ...primaryBtnStyle,
  background: '#7ea8ff',
  cursor: 'not-allowed',
};
const dangerBtnStyle: React.CSSProperties = {
  padding: '8px 16px',
  background: '#a02020',
  color: '#fff',
  border: 'none',
  borderRadius: 6,
  fontSize: 13,
  cursor: 'pointer',
  alignSelf: 'flex-start',
};
const dangerBtnDisabledStyle: React.CSSProperties = {
  ...dangerBtnStyle,
  background: '#c97676',
  cursor: 'not-allowed',
};
const secondaryBtnStyle: React.CSSProperties = {
  padding: '8px 16px',
  background: '#fff',
  color: '#333',
  border: '1px solid #ccc',
  borderRadius: 6,
  fontSize: 13,
  cursor: 'pointer',
};
const secondaryBtnDisabledStyle: React.CSSProperties = {
  ...secondaryBtnStyle,
  opacity: 0.55,
  cursor: 'not-allowed',
};
const modalOverlayStyle: React.CSSProperties = {
  position: 'fixed',
  inset: 0,
  background: 'rgba(0,0,0,0.4)',
  display: 'flex',
  alignItems: 'flex-start',
  justifyContent: 'center',
  padding: '80px 20px 20px',
  zIndex: 1000,
};
const modalCardStyle: React.CSSProperties = {
  background: '#fff',
  borderRadius: 8,
  padding: '14px 18px 18px',
  width: 'min(520px, 100%)',
  boxShadow: '0 16px 40px rgba(0,0,0,0.22)',
};
const modalHeaderStyle: React.CSSProperties = {
  marginBottom: 12,
  borderBottom: '1px solid #f0f0f0',
  paddingBottom: 8,
};
const modalTitleStyle: React.CSSProperties = { margin: 0, fontSize: 16, fontWeight: 500, color: '#a02020' };
const modalBodyStyle: React.CSSProperties = { fontSize: 13, color: '#333', lineHeight: 1.5 };
const progressStyle: React.CSSProperties = {
  marginTop: 10,
  padding: '6px 10px',
  background: '#fff5e0',
  border: '1px solid #a06a0033',
  borderRadius: 4,
  color: '#a06a00',
  fontSize: 12,
};
const footerStyle: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'flex-end',
  gap: 8,
  marginTop: 14,
};
