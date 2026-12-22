import React, { useEffect } from 'react';
import { FiAlertTriangle, FiInfo, FiX } from 'react-icons/fi';
import type { AppNotification } from '../../types/notification';

interface NotificationBannerProps {
  notification: AppNotification;
  onDismiss: (id: string) => void;
  onOpenDetails?: (notification: AppNotification) => void;
  autoDismissMs?: number;
}

export function NotificationBanner({
  notification,
  onDismiss,
  onOpenDetails,
  autoDismissMs = 6000
}: NotificationBannerProps) {
  // 1. Tự động tắt banner sau vài giây (mặc định 6s) với tin quan trọng hoặc thông thường
  useEffect(() => {
    if (autoDismissMs <= 0) return;
    const timer = setTimeout(() => {
      onDismiss(notification.id);
    }, autoDismissMs);
    return () => clearTimeout(timer);
  }, [notification.id, onDismiss, autoDismissMs]);

  const isImportant = notification.priority === 'important';

  return (
    <div
      data-testid="important-notification-banner"
      className={`mx-3.5 mt-2 rounded-[14px] md:mx-0 md:mt-0 md:rounded-none md:w-full text-white px-3.5 py-2.5 md:py-2 flex items-center justify-between gap-2.5 shadow-md md:shadow-sm shrink-0 select-none animate-in fade-in duration-200 ${
        isImportant
          ? 'bg-gradient-to-r from-amber-500 to-amber-600'
          : 'bg-gradient-to-r from-[#007AFF] to-blue-600'
      }`}
    >
      <div
        className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer"
        onClick={() => {
          onDismiss(notification.id);
          onOpenDetails?.(notification);
        }}
      >
        <span className="p-1.5 rounded-lg bg-white/20 text-white shrink-0">
          {isImportant ? <FiAlertTriangle className="w-4 h-4" aria-hidden="true" /> : <FiInfo className="w-4 h-4" aria-hidden="true" />}
        </span>
        <div className="min-w-0 flex-1 text-[12.5px] sm:text-[13px] leading-snug">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="font-extrabold tracking-wide uppercase text-white/95 text-[10px] px-1.5 py-0.5 rounded bg-black/15 shrink-0">
              {isImportant ? 'QUAN TRỌNG' : 'THÔNG BÁO'}
            </span>
            <span className="font-bold truncate">{notification.title}</span>
          </div>
          {notification.content && (
            <div className="truncate opacity-95 text-[12px] mt-0.5 md:hidden">{notification.content}</div>
          )}
        </div>
        <span className="hidden md:inline truncate opacity-95 text-[13px] max-w-[45%]">{notification.content}</span>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          aria-label="Đóng"
          title="Đóng thông báo"
          onClick={(e) => {
            e.stopPropagation();
            onDismiss(notification.id);
          }}
          className="ios-press flex items-center justify-center w-7 h-7 rounded-lg bg-white/20 hover:bg-white/30 active:bg-white/40 text-white transition cursor-pointer"
        >
          <FiX className="w-4 h-4 stroke-[2.5]" />
        </button>
      </div>
    </div>
  );
}
