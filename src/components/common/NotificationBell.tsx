import React, { useState, useRef, useEffect } from 'react';
import {
  FiBell,
  FiVolume2,
  FiVolumeX,
  FiCheck,
  FiCheckCircle,
  FiAlertTriangle,
  FiAlertCircle,
  FiInfo,
  FiTrash2,
  FiPlus,
  FiX
} from 'react-icons/fi';
import type { AppNotification } from '../../types/notification';
import { NotificationDetailModal } from '../modals/NotificationDetailModal';

interface NotificationBellProps {
  notifications: AppNotification[];
  unreadCount: number;
  onMarkAllRead: () => void;
  onMarkRead: (id: string) => void;
  onAcknowledge: (id: string) => void;
  onOpenBroadcastModal?: () => void;
  onDelete?: (id: string) => void;
  isAdmin?: boolean;
  canBroadcast?: boolean;
  storeCode?: string;
  isSoundEnabled?: boolean;
  onToggleSound?: () => void;
  align?: 'left' | 'right';
}

export function NotificationBell({
  notifications,
  unreadCount,
  onMarkAllRead,
  onMarkRead,
  onAcknowledge,
  onOpenBroadcastModal,
  onDelete,
  isAdmin = false,
  canBroadcast = false,
  storeCode = 'CS01',
  isSoundEnabled = true,
  onToggleSound,
  align = 'right'
}: NotificationBellProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [selectedNotification, setSelectedNotification] = useState<AppNotification | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdown on click outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      // Nếu đang mở modal chi tiết thông báo hoặc click trúng modal thì không đóng popover list
      if (selectedNotification) return;
      const target = event.target as Element | null;
      if (target?.closest?.('[data-testid="notification-detail-modal"]')) return;

      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen, selectedNotification]);

  const displayedNotifications = notifications.filter((n) => {
    if (filter === 'unread') {
      return !n.read_by?.includes(storeCode);
    }
    return true;
  });

  const hasUrgent = notifications.some(
    (n) => n.priority === 'urgent' && !n.acknowledged_stores?.includes(storeCode)
  );

  return (
    <div className="relative shrink-0" ref={dropdownRef}>
      {/* Nút Chuông Thông Báo */}
      <button
        type="button"
        aria-label="Thông báo"
        title="Thông báo cửa hàng"
        onClick={() => setIsOpen((prev) => !prev)}
        className={`ios-press relative flex items-center justify-center w-[34px] h-[34px] rounded-[10px] transition cursor-pointer select-none ${
          hasUrgent
            ? 'bg-rose-500 text-white animate-pulse shadow-sm shadow-rose-500/30'
            : unreadCount > 0
            ? 'bg-[#007AFF]/10 hover:bg-[#007AFF]/[0.18] active:bg-[#007AFF]/25 border border-[#007AFF]/30 text-[#007AFF]'
            : 'bg-black/[0.05] hover:bg-black/[0.09] active:bg-black/[0.14] border border-black/[0.08] text-[#1C1C1E]'
        }`}
      >
        <FiBell className="w-[17px] h-[17px] stroke-[2.2]" />

        {/* Badge số thông báo chưa đọc */}
        {unreadCount > 0 && (
          <span
            data-testid="notification-badge"
            className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 bg-[#FF3B30] text-white text-[10px] font-extrabold rounded-full flex items-center justify-center shadow-sm leading-none"
          >
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {/* Popover / Dropdown Menu */}
      {isOpen && (
        <div className={`absolute ${align === 'left' ? 'left-0' : 'right-0'} top-full mt-2 w-[340px] sm:w-[380px] max-w-[calc(100vw-20px)] bg-white rounded-[18px] border border-black/[0.1] shadow-2xl z-50 overflow-hidden ios-sheet-animate flex flex-col max-h-[520px]`}>
          {/* Header Popover */}
          <div className="px-3.5 py-3 border-b border-black/[0.06] flex items-center justify-between gap-2 bg-[#F9F9FB]">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-[#007AFF]/10 flex items-center justify-center text-[#007AFF]">
                <FiBell className="w-4 h-4 stroke-[2.5]" />
              </div>
              <span className="font-bold text-[14px] text-[#1C1C1E]">Thông báo cửa hàng</span>
            </div>

            <div className="flex items-center gap-1">
              {/* Nút Bật / Tắt âm thanh chuông */}
              {onToggleSound && (
                <button
                  type="button"
                  onClick={onToggleSound}
                  aria-label={isSoundEnabled ? 'Tắt âm báo' : 'Bật âm báo'}
                  title={isSoundEnabled ? 'Đang bật âm chuông (bấm để tắt)' : 'Đang tắt âm chuông (bấm để bật)'}
                  className={`ios-press p-1.5 rounded-lg text-xs transition cursor-pointer ${
                    isSoundEnabled
                      ? 'text-[#007AFF] hover:bg-[#007AFF]/10'
                      : 'text-neutral-400 hover:bg-neutral-100'
                  }`}
                >
                  {isSoundEnabled ? <FiVolume2 className="w-4 h-4" /> : <FiVolumeX className="w-4 h-4" />}
                </button>
              )}

              {/* Nút Đóng */}
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="ios-press p-1 text-neutral-400 hover:text-neutral-600 rounded-lg hover:bg-black/[0.04] transition cursor-pointer"
                title="Đóng"
              >
                <FiX className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Subheader: Lọc & Đánh dấu đã đọc */}
          <div className="px-3.5 py-1.5 border-b border-black/[0.05] flex items-center justify-between text-[12px] bg-white">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setFilter('all')}
                className={`px-2.5 py-1 rounded-md font-medium transition cursor-pointer ${
                  filter === 'all'
                    ? 'bg-black/[0.08] text-[#1C1C1E] font-semibold'
                    : 'text-neutral-500 hover:text-neutral-900'
                }`}
              >
                Tất cả ({notifications.length})
              </button>
              <button
                type="button"
                onClick={() => setFilter('unread')}
                className={`px-2.5 py-1 rounded-md font-medium transition cursor-pointer ${
                  filter === 'unread'
                    ? 'bg-black/[0.08] text-[#1C1C1E] font-semibold'
                    : 'text-neutral-500 hover:text-neutral-900'
                }`}
              >
                Chưa đọc ({unreadCount})
              </button>
            </div>

            {unreadCount > 0 && (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="text-[#007AFF] hover:underline font-semibold text-[11.5px] cursor-pointer"
              >
                Đọc tất cả
              </button>
            )}
          </div>

          {/* Body: Danh sách thông báo */}
          <div className="flex-1 overflow-y-auto divide-y divide-black/[0.05] p-2 space-y-1.5">
            {displayedNotifications.length === 0 ? (
              <div className="py-10 text-center text-neutral-400">
                <FiBell className="w-8 h-8 mx-auto mb-2 stroke-[1.5] opacity-40" />
                <p className="text-[13px] font-medium">Không có thông báo nào</p>
                <p className="text-[11.5px] text-neutral-400 mt-0.5">
                  {filter === 'unread' ? 'Bạn đã đọc hết mọi thông báo' : 'Các thông báo mới từ chủ quán sẽ xuất hiện ở đây'}
                </p>
              </div>
            ) : (
              displayedNotifications.map((notif) => {
                const isRead = notif.read_by?.includes(storeCode);
                const isAcknowledged = notif.acknowledged_stores?.includes(storeCode);
                const isUrgent = notif.priority === 'urgent';
                const isImportant = notif.priority === 'important';

                return (
                  <div
                    key={notif.id}
                    onClick={() => {
                      if (!isRead) onMarkRead(notif.id);
                      setSelectedNotification(notif);
                    }}
                    className={`p-2.5 rounded-[12px] transition cursor-pointer border ${
                      !isRead
                        ? 'bg-blue-50/60 border-blue-200/80 shadow-sm'
                        : 'bg-white border-black/[0.06] hover:bg-neutral-50/80 opacity-80 hover:opacity-100'
                    }`}
                  >
                    {/* Header thông báo */}
                    <div className="flex items-center justify-between gap-1.5 mb-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {isUrgent ? (
                          <span className="inline-flex items-center gap-1 text-[10.5px] font-bold px-1.5 py-0.5 rounded bg-rose-600 text-white shrink-0">
                            <FiAlertCircle className="w-3 h-3" />
                            KHẨN CẤP
                          </span>
                        ) : isImportant ? (
                          <span className="inline-flex items-center gap-1 text-[10.5px] font-bold px-1.5 py-0.5 rounded bg-amber-500 text-white shrink-0">
                            <FiAlertTriangle className="w-3 h-3" />
                            QUAN TRỌNG
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[10.5px] font-medium px-1.5 py-0.5 rounded bg-black/[0.06] text-neutral-600 shrink-0">
                            <FiInfo className="w-3 h-3" />
                            Thông thường
                          </span>
                        )}
                      </div>

                      {/* Thời gian */}
                      <span className="text-[10.5px] text-neutral-400 shrink-0">
                        {formatTimeAgo(notif.created_at)}
                      </span>
                    </div>

                    {/* Tiêu đề & Nội dung */}
                    <div className="flex items-start justify-between gap-2">
                      <div className={`text-[13px] leading-snug ${!isRead ? 'font-bold text-[#1C1C1E]' : 'font-semibold text-neutral-700'}`}>
                        {notif.title}
                      </div>
                      {!isRead && (
                        <span className="w-2 h-2 rounded-full bg-[#007AFF] shrink-0 mt-1" title="Chưa đọc" />
                      )}
                    </div>
                    <div className={`text-[12px] mt-1 whitespace-pre-wrap leading-relaxed ${!isRead ? 'text-neutral-700 font-normal' : 'text-neutral-500'}`}>
                      {notif.content}
                    </div>

                    {/* Footer thông báo */}
                    <div className="mt-2.5 pt-1.5 border-t border-black/[0.04] flex items-center justify-between gap-2">
                      <div className="text-[11px] text-neutral-400">
                        Từ: <span className="font-semibold text-neutral-600">{notif.sender_name}</span>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {/* Nút xác nhận nhận tin (với tin Khẩn cấp) */}
                        {isUrgent && !isAcknowledged && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onAcknowledge(notif.id);
                            }}
                            className="ios-press flex items-center gap-1 px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold rounded-lg shadow-sm transition cursor-pointer"
                          >
                            <FiCheck className="w-3 h-3 stroke-[3]" />
                            <span>ĐÃ NHẬN</span>
                          </button>
                        )}

                        {isUrgent && isAcknowledged && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600">
                            <FiCheckCircle className="w-3 h-3" />
                            Đã xác nhận
                          </span>
                        )}

                        {/* Nút đánh dấu đã đọc */}
                        {!isRead && !isUrgent && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onMarkRead(notif.id);
                            }}
                            className="text-[11px] font-medium text-[#007AFF] hover:underline cursor-pointer"
                          >
                            Đã đọc
                          </button>
                        )}

                        {/* Nút xóa/thu hồi (Chỉ Ban Quản Trị Hệ Thống) */}
                        {canBroadcast && onDelete && (
                          <button
                            type="button"
                            title="Xóa/Thu hồi thông báo"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDelete(notif.id);
                            }}
                            className="p-1 text-neutral-400 hover:text-rose-600 rounded transition cursor-pointer"
                          >
                            <FiTrash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Modal chi tiết thông báo hiển thị khi bấm vào mỗi thông báo */}
      {selectedNotification && (
        <NotificationDetailModal
          notification={selectedNotification}
          isOpen={Boolean(selectedNotification)}
          onClose={() => setSelectedNotification(null)}
          onAcknowledge={onAcknowledge}
          isAcknowledged={selectedNotification.acknowledged_stores?.includes(storeCode)}
        />
      )}
    </div>
  );
}

function formatTimeAgo(isoString: string): string {
  try {
    const date = new Date(isoString);
    const now = new Date();
    const diffSec = Math.floor((now.getTime() - date.getTime()) / 1000);

    if (diffSec < 60) return 'Vừa xong';
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)} phút trước`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} giờ trước`;
    return date.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });
  } catch {
    return '';
  }
}
