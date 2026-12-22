import React, { useEffect, useRef, useState } from 'react';
import { FiCheckCircle, FiAlertCircle, FiAlertTriangle, FiInfo, FiX } from 'react-icons/fi';
import type { ToastItem, ToastType } from '../../types/toast';

interface ToastProps {
  toast: ToastItem;
  onDismiss: (id: string) => void;
}

const TOAST_ICONS: Record<ToastType, React.ReactElement> = {
  success: <FiCheckCircle className="shrink-0 text-emerald-500" size={20} aria-hidden="true" />,
  error: <FiAlertCircle className="shrink-0 text-rose-500" size={20} aria-hidden="true" />,
  warning: <FiAlertTriangle className="shrink-0 text-amber-500" size={20} aria-hidden="true" />,
  info: <FiInfo className="shrink-0 text-sky-500" size={20} aria-hidden="true" />
};

const TOAST_ICON_WRAPPERS: Record<ToastType, string> = {
  success: 'bg-emerald-500/10 text-emerald-600',
  error: 'bg-rose-500/10 text-rose-600',
  warning: 'bg-amber-500/15 text-amber-700',
  info: 'bg-[#007AFF]/10 text-[#007AFF]'
};

const TOAST_PROGRESS_COLORS: Record<ToastType, string> = {
  success: 'bg-emerald-500',
  error: 'bg-rose-500',
  warning: 'bg-amber-500',
  info: 'bg-sky-500'
};

export const ToastItemComponent: React.FC<ToastProps> = ({ toast, onDismiss }) => {
  const [isPaused, setIsPaused] = useState(false);
  const remainingTimeRef = useRef<number>(toast.duration ?? 6500);
  const startTimeRef = useRef<number>(Date.now());
  const timerIdRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const startTimer = () => {
    if (timerIdRef.current) clearTimeout(timerIdRef.current);
    startTimeRef.current = Date.now();
    timerIdRef.current = setTimeout(() => {
      onDismiss(toast.id);
    }, remainingTimeRef.current);
  };

  const pauseTimer = () => {
    if (timerIdRef.current) {
      clearTimeout(timerIdRef.current);
      timerIdRef.current = null;
    }
    const elapsed = Date.now() - startTimeRef.current;
    remainingTimeRef.current = Math.max(0, remainingTimeRef.current - elapsed);
    setIsPaused(true);
  };

  const resumeTimer = () => {
    if (remainingTimeRef.current > 0) {
      setIsPaused(false);
      startTimer();
    } else {
      onDismiss(toast.id);
    }
  };

  useEffect(() => {
    startTimer();
    return () => {
      if (timerIdRef.current) clearTimeout(timerIdRef.current);
    };
  }, [toast.id]);

  const totalDuration = toast.duration ?? 6500;
  const isSingleLine = !toast.title;

  return (
    <div
      role="alert"
      aria-live="polite"
      data-toast-id={toast.id}
      data-toast-type={toast.type}
      onMouseEnter={pauseTimer}
      onMouseLeave={resumeTimer}
      className="pointer-events-auto relative flex w-full flex-col overflow-hidden rounded-2xl border border-black/[0.08] bg-white shadow-[0_12px_32px_rgba(0,0,0,0.14)] transition-all duration-200 animate-in fade-in"
    >
      <div className={`flex ${isSingleLine ? 'items-center' : 'items-start'} gap-2.5 px-3.5 py-2.5 pr-2`}>
        <div className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${TOAST_ICON_WRAPPERS[toast.type]} ${isSingleLine ? '' : 'mt-0.5'}`}>
          {TOAST_ICONS[toast.type]}
        </div>
        <div className="flex-1 min-w-0 pr-1">
          {toast.title && (
            <h4 className="text-[11.5px] font-bold uppercase tracking-wider text-slate-600 mb-0.5 truncate">
              {toast.title}
            </h4>
          )}
          <p className="text-[13px] sm:text-[13.5px] font-semibold text-[#1C1C1E] leading-snug break-words line-clamp-3">
            {toast.message}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onDismiss(toast.id)}
          aria-label="Đóng thông báo"
          title="Đóng thông báo"
          className="flex h-7 w-7 items-center justify-center rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer shrink-0"
        >
          <FiX size={15} aria-hidden="true" />
        </button>
      </div>

      {/* Progress Bar indicating auto-dismiss */}
      <div className="h-[2.5px] w-full bg-slate-100 overflow-hidden">
        <div
          className={`h-full ${TOAST_PROGRESS_COLORS[toast.type]} transition-none`}
          style={{
            width: '100%',
            animation: `shrinkWidth ${totalDuration}ms linear forwards`,
            animationPlayState: isPaused ? 'paused' : 'running'
          }}
        />
      </div>

      <style>{`
        @keyframes shrinkWidth {
          from { width: 100%; }
          to { width: 0%; }
        }
      `}</style>
    </div>
  );
};

interface ToastContainerProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export const ToastContainer: React.FC<ToastContainerProps> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-label="Thông báo"
      className="fixed top-[max(0.75rem,env(safe-area-inset-top))] inset-x-4 sm:inset-x-auto sm:top-4 sm:right-4 z-[10050] mx-auto sm:mx-0 flex flex-col gap-2.5 max-w-[340px] sm:max-w-[380px] pointer-events-none select-none"
    >
      {toasts.map((toast) => (
        <ToastItemComponent key={toast.id} toast={toast} onDismiss={onDismiss} />
      ))}
    </div>
  );
};
