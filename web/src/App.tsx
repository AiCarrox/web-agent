import { useEffect, useState, type ReactNode } from 'react';
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  Link,
  useLocation,
  useNavigate,
} from 'react-router-dom';
import { Login } from './routes/Login';
import { ChangePassword } from './routes/ChangePassword';
import { Home } from './routes/Home';
import { EnvironmentTab } from './routes/settings/EnvironmentTab';
import { ProfilesTab } from './routes/settings/ProfilesTab';
import { IntegrationsTab } from './routes/settings/IntegrationsTab';
import { SecurityTab } from './routes/settings/SecurityTab';
import { getMe, clearToken, getToken, logout, type ApiError } from './lib/api';

type AuthState =
  | { phase: 'loading' }
  | { phase: 'anon' }
  | { phase: 'must_change'; tokenId: string }
  | { phase: 'ok'; tokenId: string };

function useAuth(): AuthState {
  const [state, setState] = useState<AuthState>({ phase: 'loading' });
  const location = useLocation();
  useEffect(() => {
    if (!getToken()) {
      setState({ phase: 'anon' });
      return;
    }
    let cancelled = false;
    getMe()
      .then((me) => {
        if (cancelled) return;
        if (me.mustChangePassword) {
          setState({ phase: 'must_change', tokenId: me.tokenId });
        } else {
          setState({ phase: 'ok', tokenId: me.tokenId });
        }
      })
      .catch((e: ApiError) => {
        if (cancelled) return;
        if (e.status === 401) {
          clearToken();
          setState({ phase: 'anon' });
        } else {
          setState({ phase: 'ok', tokenId: 'unknown' });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [location.pathname]);
  return state;
}

function AuthGate({ children }: { children: ReactNode }) {
  const state = useAuth();
  const location = useLocation();
  if (state.phase === 'loading') {
    return <div style={{ padding: 24, fontFamily: 'system-ui' }}>加载中…</div>;
  }
  if (state.phase === 'anon') {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  if (state.phase === 'must_change' && location.pathname !== '/change-password') {
    return <Navigate to="/change-password" replace />;
  }
  return <>{children}</>;
}

function Shell({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  async function onLogout() {
    await logout();
    navigate('/login', { replace: true });
  }
  return (
    <div style={shellStyle}>
      <nav style={navStyle}>
        <Link to="/" style={linkStyle}>
          首页
        </Link>
        <Link to="/settings/environment" style={linkStyle}>
          环境
        </Link>
        <Link to="/settings/profiles" style={linkStyle}>
          Profiles
        </Link>
        <Link to="/settings/integrations" style={linkStyle}>
          集成
        </Link>
        <Link to="/settings/security" style={linkStyle}>
          安全
        </Link>
        <span style={{ flex: 1 }} />
        <button type="button" onClick={onLogout} style={logoutStyle}>
          退出登录
        </button>
      </nav>
      <main style={mainStyle}>{children}</main>
    </div>
  );
}

function HomePlaceholder() {
  return <Home />;
}

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route
          path="/change-password"
          element={
            <AuthGate>
              <ChangePassword />
            </AuthGate>
          }
        />
        <Route
          path="/"
          element={
            <AuthGate>
              <Shell>
                <HomePlaceholder />
              </Shell>
            </AuthGate>
          }
        />
        <Route
          path="/settings/environment"
          element={
            <AuthGate>
              <Shell>
                <EnvironmentTab />
              </Shell>
            </AuthGate>
          }
        />
        <Route
          path="/settings/profiles"
          element={
            <AuthGate>
              <Shell>
                <ProfilesTab />
              </Shell>
            </AuthGate>
          }
        />
        <Route
          path="/settings/integrations"
          element={
            <AuthGate>
              <Shell>
                <IntegrationsTab />
              </Shell>
            </AuthGate>
          }
        />
        <Route
          path="/settings/security"
          element={
            <AuthGate>
              <Shell>
                <SecurityTab />
              </Shell>
            </AuthGate>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

const shellStyle: React.CSSProperties = {
  minHeight: '100vh',
  fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
};
const navStyle: React.CSSProperties = {
  display: 'flex',
  gap: 16,
  padding: '12px 20px',
  borderBottom: '1px solid #e0e0e0',
  alignItems: 'center',
};
const linkStyle: React.CSSProperties = {
  color: '#0b5fff',
  textDecoration: 'none',
  fontSize: 14,
};
const logoutStyle: React.CSSProperties = {
  background: 'transparent',
  border: '1px solid #ccc',
  padding: '6px 10px',
  borderRadius: 6,
  cursor: 'pointer',
  fontSize: 13,
};
const mainStyle: React.CSSProperties = { padding: 24 };
