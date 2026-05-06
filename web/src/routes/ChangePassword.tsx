import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { changePassword, type ApiError } from '../lib/api';

export function ChangePassword() {
  const navigate = useNavigate();
  const [oldPwd, setOldPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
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
      navigate('/', { replace: true });
    } catch (e) {
      const err = e as ApiError;
      if (err.code === 'invalid_credentials') {
        setError('原密码错误');
      } else if (err.code === 'password_too_short') {
        setError('新密码过短（至少 8 位）');
      } else {
        setError(err.message ?? '改密失败');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div style={containerStyle}>
      <h1 style={titleStyle}>修改密码</h1>
      <div style={subtitleStyle}>首次登录或安全要求时需要修改密码，新密码至少 8 位。</div>
      <form onSubmit={onSubmit}>
        <Field
          id="cp-old"
          label="原密码"
          value={oldPwd}
          onChange={setOldPwd}
          autoFocus
        />
        <Field id="cp-new" label="新密码" value={newPwd} onChange={setNewPwd} />
        <Field
          id="cp-confirm"
          label="确认新密码"
          value={confirmPwd}
          onChange={setConfirmPwd}
        />
        {error && <div style={errorStyle}>{error}</div>}
        <button
          type="submit"
          disabled={submitting || !oldPwd || !newPwd || !confirmPwd}
          style={{
            ...buttonStyle,
            opacity: submitting || !oldPwd || !newPwd || !confirmPwd ? 0.6 : 1,
            cursor: submitting ? 'not-allowed' : 'pointer',
          }}
        >
          {submitting ? '提交中…' : '提交'}
        </button>
      </form>
    </div>
  );
}

interface FieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  autoFocus?: boolean;
}
function Field(props: FieldProps) {
  return (
    <div style={{ marginBottom: 12 }}>
      <label htmlFor={props.id} style={labelStyle}>
        {props.label}
      </label>
      <input
        id={props.id}
        type="password"
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
        autoFocus={props.autoFocus}
        autoComplete="new-password"
        style={inputStyle}
      />
    </div>
  );
}

const containerStyle: React.CSSProperties = {
  maxWidth: 380,
  margin: '100px auto',
  padding: 24,
  fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
};
const titleStyle: React.CSSProperties = { fontSize: 20, marginBottom: 6 };
const subtitleStyle: React.CSSProperties = { fontSize: 12, color: '#666', marginBottom: 24 };
const labelStyle: React.CSSProperties = { display: 'block', fontSize: 13, marginBottom: 6 };
const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '8px 12px',
  border: '1px solid #ccc',
  borderRadius: 6,
  fontSize: 14,
  boxSizing: 'border-box',
};
const errorStyle: React.CSSProperties = { marginTop: 12, color: '#c00', fontSize: 13 };
const buttonStyle: React.CSSProperties = {
  marginTop: 16,
  width: '100%',
  padding: '10px 12px',
  background: '#0b5fff',
  color: '#fff',
  border: 'none',
  borderRadius: 6,
  fontSize: 14,
};
