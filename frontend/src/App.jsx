import { useEffect, useState } from 'react';
import { authApi, clearAuthStorage, getAuthStorage, setAuthStorage } from './services/api';
import LoginPage from './pages/LoginPage';
import CustomerChatPage from './pages/CustomerChatPage';
import AgentDashboardPage from './pages/AgentDashboardPage';

export default function App() {
  const [auth, setAuth] = useState(() => getAuthStorage());
  const [verifying, setVerifying] = useState(Boolean(auth.token));

  useEffect(() => {
    if (!auth.token) {
      setVerifying(false);
      return;
    }

    authApi
      .me()
      .then((user) => {
        setAuthStorage(auth.token, user);
        setAuth({ token: auth.token, user });
      })
      .catch(() => {
        clearAuthStorage();
        setAuth({ token: null, user: null });
      })
      .finally(() => setVerifying(false));
  }, []);

  const handleLoginSuccess = (token, user) => {
    setAuthStorage(token, user);
    setAuth({ token, user });
  };

  const handleLogout = async () => {
    // Goi API logout de giai phong ngay ket noi WebSocket tren Server cho thiet bi khac dang nhap
    try {
      await authApi.logout();
    } catch {
      // Bo qua neu mat mang tam thoi
    }
    clearAuthStorage();
    setAuth({ token: null, user: null });
  };

  const handleUserUpdated = (updatedUser, newToken) => {
    setAuth((prev) => {
      const nextToken = newToken || prev.token;
      const nextUser = { ...prev.user, ...updatedUser };
      setAuthStorage(nextToken, nextUser);
      return { token: nextToken, user: nextUser };
    });
  };

  if (verifying) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">
        Đang khôi phục phiên đăng nhập...
      </div>
    );
  }

  if (!auth.token || !auth.user) {
    return <LoginPage onLoginSuccess={handleLoginSuccess} />;
  }

  if (auth.user.role === 'AGENT') {
    return (
      <AgentDashboardPage
        user={auth.user}
        token={auth.token}
        onUserUpdated={handleUserUpdated}
        onLogout={handleLogout}
      />
    );
  }

  return (
    <CustomerChatPage
      user={auth.user}
      token={auth.token}
      onUserUpdated={handleUserUpdated}
      onLogout={handleLogout}
    />
  );
}
