import React from 'react';
import ReactDOM from 'react-dom/client';
import { AppEntry } from './AppEntry';
import { AppErrorBoundary } from './components/common/AppErrorBoundary';
import { startServerHeartbeat } from './lib/serverHeartbeat';
import './index.css';

// Start SSE heartbeat after initial page load so it does not block window.onload or Tier-1 sockets
if (typeof window !== 'undefined') {
  if (document.readyState === 'complete') {
    setTimeout(() => {
      startServerHeartbeat();
    }, 50);
  } else {
    window.addEventListener(
      'load',
      () => {
        setTimeout(() => {
          startServerHeartbeat();
        }, 50);
      },
      { once: true }
    );
  }
} else {
  startServerHeartbeat();
}

// Prevent iOS WebKit visual viewport shift sticking after virtual keyboard dismisses on mobile
if (typeof window !== 'undefined') {
  window.addEventListener('focusout', (event) => {
    const target = event.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT') &&
      window.innerWidth < 768
    ) {
      window.scrollTo({ top: window.scrollY, behavior: 'instant' as ScrollBehavior });
    }
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppErrorBoundary scopeLabel="ứng dụng">
      <AppEntry />
    </AppErrorBoundary>
  </React.StrictMode>
);
