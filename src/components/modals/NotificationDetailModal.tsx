import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useIsMobile } from '../../hooks/useIsMobile';
import {
  FiX,
  FiBell,
  FiAlertTriangle,
  FiAlertCircle,
  FiClock,
  FiUser,
  FiCheckCircle
} from 'react-icons/fi';
import type { AppNotification } from '../../types/notification';

interface NotificationDetailModalProps {
  notification: AppNotification | null;
  isOpen: boolean;
  onClose: () => void;
  onAcknowledge?: (id: string) => void;
  isAcknowledged?: boolean;
}

export function NotificationDetailModal({
  notification,
  isOpen,
  onClose,
  onAcknowledge,
  isAcknowledged = false
}: NotificationDetailModalProps) {
  const isMobile = useIsMobile();

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !notification) return null;

  const isUrgent = notification.priority === 'urgent';
  const isImportant = notification.priority === 'important';

  const modalContent = (
    <div
      role="presentation"
      data-testid="notification-detail-modal"
      className={
        isMobile
          ? 'fixed inset-0 z-[120] flex items-center justify-center px-4 py-6 bg-black/50 backdrop-blur-[2px] animate-in fade-in duration-150'
          : 'fixed inset-0 z-[120] flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200'
      }
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          e.stopPropagation();
        }
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={notification.title || 'Chi tiết thông báo'}
        className={
          isMobile
            ? 'w-full max-w-[356px] bg-white rounded-[22px] shadow-[0_20px_50px_rgba(0,0,0,0.24)] border border-black/[0.08] overflow-hidden animate-spring-in flex flex-col max-h-[76dvh]'
            : 'w-full max-w-lg bg-white rounded-[24px] shadow-2xl border border-black/[0.1] overflow-hidden ios-sheet-animate flex flex-col max-h-[82vh]'
        }
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Modal */}
        <div
          className={`${isMobile ? 'px-4 py-3' : 'px-6 py-4'} flex items-center justify-between text-white shrink-0 ${
            isUrgent
              ? 'bg-rose-600'
              : isImportant
              ? 'bg-gradient-to-r from-amber-500 to-amber-600'
              : 'bg-[#007AFF]'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <div className={`${isMobile ? 'w-8 h-8 rounded-[10px]' : 'w-9 h-9 rounded-xl'} bg-white/20 flex items-center justify-center shrink-0`}>
              {isUrgent ? (
                <FiAlertCircle className="w-5 h-5 text-white" />
              ) : isImportant ? (
                <FiAlertTriangle className="w-5 h-5 text-white" />
              ) : (
                <FiBell className="w-5 h-5 text-white" />
              )}
            </div>
            <div>
              <div className="text-[11px] font-extrabold uppercase tracking-wider opacity-90">
                {isUrgent ? 'THÔNG BÁO KHẨN CẤP' : isImportant ? 'THÔNG BÁO QUAN TRỌNG' : 'THÔNG BÁO CỬA HÀNG'}
              </div>
              <h2 className={isMobile ? 'text-[15px] font-semibold leading-tight' : 'text-[16px] sm:text-[17px] font-bold leading-tight'}>
                Chi Tiết Thông Báo
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className={isMobile ? 'ios-press ios-hit-target p-1.5 rounded-full bg-white/15 text-white cursor-pointer' : 'ios-press p-2 rounded-xl text-white/80 hover:text-white hover:bg-white/10 transition cursor-pointer'}
            title="Đóng"
          >
            <FiX className={isMobile ? 'w-4 h-4' : 'w-5 h-5'} />
          </button>
        </div>

        {/* Nội dung chi tiết */}
        <div className={isMobile ? 'p-4 overflow-y-auto space-y-3 flex-1 ios-mobile-scroll' : 'p-6 overflow-y-auto space-y-4 flex-1'}>
          {/* Tiêu đề & Metadata */}
          <div className="space-y-2 border-b border-black/[0.06] pb-3">
            <h3 className="text-[17px] sm:text-[18px] font-bold text-[#1C1C1E] leading-snug">
              {notification.title}
            </h3>

            <div className="flex flex-wrap items-center gap-3 text-[12px] text-neutral-500">
              <span className="flex items-center gap-1.5 font-medium text-neutral-700 bg-neutral-100 px-2 py-0.5 rounded-md">
                <FiUser className="w-3.5 h-3.5 text-[#007AFF]" />
                Từ: <strong className="text-neutral-900">{notification.sender_name || 'Ban Quản Trị Hệ Thống'}</strong>
              </span>

              <span className="flex items-center gap-1 text-neutral-400">
                <FiClock className="w-3.5 h-3.5" />
                {new Date(notification.created_at).toLocaleString('vi-VN', {
                  day: '2-digit',
                  month: '2-digit',
                  year: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit'
                })}
              </span>
            </div>
          </div>

          {/* Nội dung thông báo */}
          <div className="p-4 rounded-2xl bg-neutral-50 border border-neutral-200/70 text-[#1C1C1E] text-[13.5px] sm:text-[14px] leading-relaxed whitespace-pre-wrap font-normal">
            {notification.content}
          </div>
        </div>

        {/* Footer Modal Actions */}
        <div className="px-6 py-3.5 border-t border-black/[0.08] flex items-center justify-end gap-2.5 bg-[#F9F9FB] shrink-0">
          {isUrgent && !isAcknowledged && onAcknowledge && (
            <button
              type="button"
              onClick={() => {
                onAcknowledge(notification.id);
                onClose();
              }}
              className="ios-press px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-[13px] flex items-center gap-1.5 transition cursor-pointer shadow-sm"
            >
              <FiCheckCircle className="w-4 h-4" />
              <span>ĐÃ NHẬN THÔNG TIN</span>
            </button>
          )}


        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}
