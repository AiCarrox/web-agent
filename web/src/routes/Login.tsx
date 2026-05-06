import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { login, getHealthz, setToken, getToken, type ApiError } from '../lib/api';

export function Login() {
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState<string>('0.1.0');
  const [bootstrapHint, setBootstrapHint] = useState<boolean>(false);

  useEffect(() => {
    if (getToken()) {
      navigate('/', { replace: true });
    }
  }, [navigate]);

  useEffect(() => {
    let cancelled = false;
    getHealthz()
      .then((h) => {
        if (!cancelled) setVersion(h.version);
      })
      .catch(() => {
        /* keep default */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBootstrapHint(false);
    setSubmitting(true);
    try {
      const r = await login(password);
      setToken(r.token);
      if (r.mustChangePassword) {
        navigate('/change-password', { replace: true });
      } else {
        navigate('/', { replace: true });
      }
    } catch (e) {
      const err = e as ApiError;
      if (err.code === 'auth_not_initialized') {
        setError('系统首次启动尚未完成初始化，请稍后重试。');
        setBootstrapHint(true);
      } else if (err.code === 'ip_banned') {
        setError('登录失败次数过多，IP 已临时封禁，请稍后再试。');
      } else if (err.code === 'invalid_credentials') {
        setError('密码错误');
      } else if (err.code === 'password_required') {
        setError('请输入密码');
      } else {
        setError(err.message ?? '登录失败');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div style={containerStyle}>
      <h1 style={titleStyle}>web-agent · 登录</h1>
      <div style={subtitleStyle}>服务版本 {version}</div>
      <form onSubmit={onSubmit}>
        <label htmlFor="login-password" style={labelStyle}>
          密码
        </label>
        <input
          id="login-password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
          autoFocus
          style={inputStyle}
        />
        {error && <div style={errorStyle}>{error}</div>}
        {bootstrapHint && (
          <div style={hintStyle}>
            首次启动请使用 <code>/app/data/initial_password.txt</code> 中的随机密码。
          </div>
        )}
        <button
          type="submit"
          disabled={submitting || !password}
          style={{
            ...buttonStyle,
            opacity: submitting || !password ? 0.6 : 1,
            cursor: submitting ? 'not-allowed' : 'pointer',
          }}
        >
          {submitting ? '登录中…' : '登录'}
        </button>
      </form>
      <div style={footerStyle}>
        首次登录需要使用初始密码（容器 <code>/app/data/initial_password.txt</code>），登录后将强制改密。
      </div>
    </div>
  );
}

const containerStyle: React.CSSProperties = {
  maxWidth: 360,
  margin: '120px auto',
  padding: 24,
  fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
};
const titleStyle: React.CSSProperties = { fontSize: 22, marginBottom: 8 };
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
const hintStyle: React.CSSProperties = { marginTop: 8, color: '#444', fontSize: 12 };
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
const footerStyle: React.CSSProperties = { marginTop: 24, fontSize: 12, color: '#888' };
