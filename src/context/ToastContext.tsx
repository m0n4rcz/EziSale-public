import React, { createContext, useContext, useState, useCallback, useRef, useEffect } from 'react';
import type { ToastItem, ToastType, ToastOptions } from '../types/toast';
import { ToastContainer } from '../components/common/ToastContainer';
import { ConfirmDialogHost } from './ConfirmContext';

interface ToastContextValue {
  toasts: ToastItem[];
  showToast: (type: ToastType, message: string, options?: ToastOptions) => string;
  dismissToast: (id: string) => void;
  success: (message: string, options?: ToastOptions) => string;
  error: (message: string, options?: ToastOptions) => string;
  warning: (message: string, options?: ToastOptions) => string;
  info: (message: string, options?: ToastOptions) => string;
}

const DEFAULT_DURATIONS: Record<ToastType, number> = {
  success: 6000,
  info: 6000,
  warning: 7000,
  error: 7500
};

const MAX_VISIBLE_TOASTS = 4;

const ToastContext = createContext<ToastContextValue | null>(null);

// Global standalone dispatcher to trigger toasts from non-component modules or callbacks
type ToastListener = (type: ToastType, message: string, options?: ToastOptions) => string | void;
type DismissListener = (id: string) => void;

let globalShowListener: ToastListener | null = null;
let globalDismissListener: DismissListener | null = null;

export const globalToast = {
  show: (type: ToastType, message: string, options?: ToastOptions): string => {
    if (globalShowListener) {
      const res = globalShowListener(type, message, options);
      if (typeof res === 'string') return res;
    }
    return '';
  },
  success: (message: string, options?: ToastOptions): string => {
    return globalToast.show('success', message, options);
  },
  error: (message: string, options?: ToastOptions): string => {
    return globalToast.show('error', message, options);
  },
  warning: (message: string, options?: ToastOptions): string => {
    return globalToast.show('warning', message, options);
  },
  info: (message: string, options?: ToastOptions): string => {
    return globalToast.show('info', message, options);
  },
  dismiss: (id: string): void => {
    if (globalDismissListener) {
      globalDismissListener(id);
    }
  }
};

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const idCounterRef = useRef(1);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const showToast = useCallback(
    (type: ToastType, message: string, options?: ToastOptions): string => {
      const id = `toast-${Date.now()}-${idCounterRef.current++}`;
      const duration = options?.duration ?? DEFAULT_DURATIONS[type];

      const newItem: ToastItem = {
        id,
        type,
        title: options?.title,
        message,
        duration,
        createdAt: Date.now()
      };

      setToasts((prev) => {
        const last = prev[prev.length - 1];
        if (last && last.message === message && last.type === type) return prev;
        // Enforce max visible toasts: keep up to (MAX_VISIBLE_TOASTS - 1) and append newest
        const trimmed = prev.length >= MAX_VISIBLE_TOASTS ? prev.slice(prev.length - (MAX_VISIBLE_TOASTS - 1)) : prev;
        return [...trimmed, newItem];
      });

      return id;
    },
    []
  );

  const success = useCallback(
    (message: string, options?: ToastOptions) => showToast('success', message, options),
    [showToast]
  );
  const error = useCallback(
    (message: string, options?: ToastOptions) => showToast('error', message, options),
    [showToast]
  );
  const warning = useCallback(
    (message: string, options?: ToastOptions) => showToast('warning', message, options),
    [showToast]
  );
  const info = useCallback(
    (message: string, options?: ToastOptions) => showToast('info', message, options),
    [showToast]
  );

  // Link global standalone dispatcher to this provider
  useEffect(() => {
    globalShowListener = (type, message, options) => showToast(type, message, options);
    globalDismissListener = (id) => dismissToast(id);
    return () => {
      globalShowListener = null;
      globalDismissListener = null;
    };
  }, [showToast, dismissToast]);

  const value: ToastContextValue = {
    toasts,
    showToast,
    dismissToast,
    success,
    error,
    warning,
    info
  };

  return (
    <ToastContext.Provider value={value}>
      {children}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      <ConfirmDialogHost />
    </ToastContext.Provider>
  );
};

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) {
    // Graceful fallback if used outside provider, delegates to globalToast
    return {
      toasts: [],
      showToast: (t, m, o) => globalToast.show(t, m, o),
      dismissToast: (id) => globalToast.dismiss(id),
      success: (m, o) => globalToast.success(m, o),
      error: (m, o) => globalToast.error(m, o),
      warning: (m, o) => globalToast.warning(m, o),
      info: (m, o) => globalToast.info(m, o)
    };
  }
  return context;
}
