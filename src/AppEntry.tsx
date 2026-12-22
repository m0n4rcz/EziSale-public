import { Suspense, lazy, useEffect, useState } from 'react';
import { LoginPage } from './pages/LoginPage';
import { PageLoadingFallback } from './components/common/PageLoadingFallback';
import { getValidAuthToken, isTokenExpired } from './lib/api';

const AuthenticatedApp = lazy(() => import('./App'));

/**
 * Lightweight authentication entrypoint that prevents downloading the heavy POS
 * workspace bundle before the user signs in.
 */
export function AppEntry() {
  const [authState, setAuthState] = useState<{ isAuthenticated: boolean; isSessionExpired: boolean }>(() => {
    if (typeof window === 'undefined') {
      return { isAuthenticated: false, isSessionExpired: false };
    }
    const rawToken = localStorage.getItem('pos_auth_token');
    const hasToken = Boolean(rawToken && rawToken !== 'false' && rawToken !== 'null' && rawToken !== 'undefined');
    const isExpired = hasToken && isTokenExpired(rawToken!);
    return {
      isAuthenticated: Boolean(getValidAuthToken()),
      isSessionExpired: isExpired
    };
  });

  useEffect(() => {
    const handleAuthChange = (event?: Event) => {
      const customEvent = event as CustomEvent<{ reason?: string }> | undefined;
      const reason = customEvent?.detail?.reason;
      const isAuth = Boolean(getValidAuthToken());
      setAuthState((prev) => ({
        isAuthenticated: isAuth,
        isSessionExpired: !isAuth && reason === 'session_expired' ? true : prev.isSessionExpired && !isAuth
      }));
    };
    window.addEventListener('auth_change', handleAuthChange);
    return () => window.removeEventListener('auth_change', handleAuthChange);
  }, []);

  if (!authState.isAuthenticated) {
    return <LoginPage sessionExpired={authState.isSessionExpired} />;
  }

  return (
    <Suspense fallback={<PageLoadingFallback message="Đang khởi động không gian bán hàng..." />}>
      <AuthenticatedApp />
    </Suspense>
  );
}
