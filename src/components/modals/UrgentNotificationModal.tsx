import React from 'react';
import { createPortal } from 'react-dom';
import { FiAlertOctagon, FiCheckCircle, FiClock, FiUser } from 'react-icons/fi';
import type { AppNotification } from '../../types/notification';

interface UrgentNotificationModalProps {
  notification: AppNotification;
  onAcknowledge: (id: string) => void;
  isLoading?: boolean;
}

export function UrgentNotificationModal({
  notification,
  onAcknowledge,
  isLoading = false
}: UrgentNotificationModalProps) {
  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      data-testid="urgent-notification-modal"
      className="fixed inset-0 z-[10020] flex items-center justify-center px-4 py-6 sm:p-4 bg-black/75 backdrop-blur-sm"
    >
      <div className="w-full max-w-[356px] sm:max-w-lg max-h-[78dvh] sm:max-h-[86vh] overflow-y-auto bg-white rounded-[22px] sm:rounded-[24px] shadow-2xl border-2 border-rose-500 ios-sheet-animate">
        {/* Banner Khẩn Cấp Đỏ */}
        <div className="bg-rose-600 px-4 py-3.5 sm:px-6 sm:py-5 text-white flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-white/20 flex items-center justify-center shrink-0 shadow-inner backdrop-blur-sm transition-transform duration-300 motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-90 motion-reduce:animate-none">
            <FiAlertOctagon className="w-7 h-7 text-white stroke-[2.2]" />
          </div>
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-rose-200">
              Yêu cầu xác nhận nhận tin
            </div>
            <h2 className="text-[18px] sm:text-[20px] font-black leading-tight">
              THÔNG BÁO KHẨN CẤP
            </h2>
          </div>
        </div>

        {/* Nội dung thông báo */}
        <div className="p-6 space-y-4">
          <div className="space-y-1">
            <h3 className="text-[16px] sm:text-[18px] font-bold text-neutral-900 leading-snug">
              {notification.title}
            </h3>
            <div className="flex items-center gap-4 text-[12px] text-neutral-500 pt-1">
              <span className="flex items-center gap-1 font-medium">
                <FiUser className="w-3.5 h-3.5 text-neutral-400" />
                {notification.sender_name}
              </span>
              <span className="flex items-center gap-1">
                <FiClock className="w-3.5 h-3.5 text-neutral-400" />
                {new Date(notification.created_at).toLocaleString('vi-VN')}
              </span>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-rose-50/60 border border-rose-100 text-neutral-800 text-[14px] leading-relaxed whitespace-pre-wrap font-medium">
            {notification.content}
          </div>

          <div className="text-[12px] text-neutral-500 italic text-center">
            * Vui lòng đọc kỹ thông tin trên và bấm nút xác nhận bên dưới để tiếp tục làm việc.
          </div>

          {/* Nút Xác Nhận To Rõ */}
          <button
            type="button"
            disabled={isLoading}
            onClick={() => onAcknowledge(notification.id)}
            className="ios-press w-full h-[52px] rounded-[16px] bg-rose-600 hover:bg-rose-700 active:bg-rose-800 text-white font-extrabold text-[15px] sm:text-[16px] tracking-wide flex items-center justify-center gap-2 shadow-lg shadow-rose-600/30 transition cursor-pointer disabled:opacity-50"
          >
            <FiCheckCircle className="w-5 h-5 stroke-[2.5]" />
            <span>ĐÃ NHẬN THÔNG TIN (XÁC NHẬN)</span>
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}
