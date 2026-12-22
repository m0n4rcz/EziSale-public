import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  FiX,
  FiSend,
  FiAlertTriangle,
  FiAlertCircle,
  FiInfo,
  FiCheck,
  FiTrash2,
  FiUsers,
  FiClock
} from 'react-icons/fi';
import { listTenants, type TenantInfo } from '../../lib/api';
import type {
  AppNotification,
  BroadcastNotificationPayload,
  NotificationPriority,
  NotificationTarget
} from '../../types/notification';

interface BroadcastNotificationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onBroadcast: (payload: BroadcastNotificationPayload) => Promise<void>;
  notifications?: AppNotification[];
  onDeleteNotification?: (id: string) => Promise<void>;
  currentStoreCode?: string;
  senderName?: string;
}

export function BroadcastNotificationModal({
  isOpen,
  onClose,
  onBroadcast,
  notifications = [],
  onDeleteNotification,
  currentStoreCode = 'CS01',
  senderName = 'Ban Quản Trị Hệ Thống'
}: BroadcastNotificationModalProps) {
  const [targetStore, setTargetStore] = useState<NotificationTarget>('all');
  const [priority, setPriority] = useState<NotificationPriority>('normal');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [expiryDays, setExpiryDays] = useState<number>(3); // default 3 days
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [stores, setStores] = useState<TenantInfo[]>([
    { code: 'CS01', name: 'Chi nhánh Trung tâm' },
    { code: 'CS02', name: 'Chi nhánh Thủ Đức' }
  ]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    void listTenants()
      .then((list) => {
        if (cancelled || !Array.isArray(list) || list.length === 0) return;
        const branchStores = list.filter((t) => t.code && t.code.toUpperCase() !== 'ADMIN');
        if (branchStores.length > 0) {
          setStores(branchStores);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  const effectiveSenderName =
    !senderName || senderName.includes('(Chi nhánh Trung tâm)') || senderName.includes('(Chi nhánh Thủ Đức)')
      ? 'Ban Quản Trị Hệ Thống'
      : senderName;

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) {
      setErrorMsg('Vui lòng nhập đầy đủ tiêu đề và nội dung thông báo.');
      return;
    }
    setErrorMsg('');
    setIsSubmitting(true);

    try {
      let expires_at: string | null = null;
      if (expiryDays > 0) {
        const expDate = new Date();
        expDate.setDate(expDate.getDate() + expiryDays);
        expires_at = expDate.toISOString();
      }

      await onBroadcast({
        title: title.trim(),
        content: content.trim(),
        priority,
        target_store: targetStore,
        sender_name: effectiveSenderName,
        expires_at
      });

      // Reset form and close
      setTitle('');
      setContent('');
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Có lỗi xảy ra khi phát thông báo.';
      setErrorMsg(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      data-testid="broadcast-notification-modal"
      className="fixed inset-0 z-[150] flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-xl bg-white rounded-[24px] shadow-2xl border border-black/[0.1] overflow-hidden ios-sheet-animate flex flex-col max-h-[82vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Modal */}
        <div className="px-6 py-4 border-b border-black/[0.08] flex items-center justify-between bg-[#F9F9FB]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#007AFF] text-white flex items-center justify-center shadow-sm">
              <FiSend className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-[16px] sm:text-[17px] font-bold text-[#1C1C1E]">
                Phát Thông Báo Cho Các Cơ Sở
              </h2>
              <p className="text-[12px] text-neutral-500">
                Gửi tin nhắn tức thì từ máy tính cá nhân đến quầy thu ngân các cơ sở
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="ios-press p-2 rounded-xl text-neutral-400 hover:text-neutral-700 hover:bg-black/[0.05] transition cursor-pointer"
            title="Đóng"
          >
            <FiX className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-[13px] font-medium flex items-center gap-2">
              <FiAlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form id="broadcast-form" onSubmit={handleSubmit} className="space-y-4">
            {/* Người phát thông báo */}
            <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200/80 flex items-center justify-between text-[12.5px]">
              <span className="text-neutral-600 font-medium flex items-center gap-1.5">
                <FiUsers className="w-3.5 h-3.5 text-[#007AFF]" />
                Người phát tin:
              </span>
              <span className="font-bold text-[#007AFF] bg-white px-2.5 py-1 rounded-lg border border-blue-200 shadow-sm">
                {effectiveSenderName}
              </span>
            </div>

            {/* 1. Chọn cơ sở nhận */}
            <div className="space-y-1.5">
              <label className="block text-[13px] font-bold text-[#1C1C1E]">
                1. Nơi nhận thông báo
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setTargetStore('all')}
                  className={`ios-press py-2 px-3 rounded-xl border text-[12.5px] font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                    targetStore === 'all'
                      ? 'bg-[#007AFF] text-white border-[#007AFF] shadow-sm shadow-blue-500/20'
                      : 'bg-neutral-50 hover:bg-neutral-100 text-neutral-700 border-neutral-200'
                  }`}
                >
                  <FiUsers className="w-3.5 h-3.5" />
                  <span>Tất cả cơ sở</span>
                </button>

                {stores.map((store) => {
                  const shortLabel = store.name
                    ? store.name.replace(/^Cơ sở\s+/i, 'CS ')
                    : store.code;
                  return (
                    <button
                      key={store.code}
                      type="button"
                      onClick={() => setTargetStore(store.code)}
                      className={`ios-press py-2 px-3 rounded-xl border text-[12.5px] font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                        targetStore === store.code
                          ? 'bg-[#007AFF] text-white border-[#007AFF] shadow-sm shadow-blue-500/20'
                          : 'bg-neutral-50 hover:bg-neutral-100 text-neutral-700 border-neutral-200'
                      }`}
                    >
                      <span className="truncate">{shortLabel}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. Chọn mức độ ưu tiên */}
            <div className="space-y-1.5">
              <label className="block text-[13px] font-bold text-[#1C1C1E]">
                2. Mức độ ưu tiên
              </label>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setPriority('normal')}
                  className={`ios-press py-2 px-3 rounded-xl border text-[12.5px] font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                    priority === 'normal'
                      ? 'bg-neutral-900 text-white border-neutral-900 shadow-sm'
                      : 'bg-neutral-50 hover:bg-neutral-100 text-neutral-700 border-neutral-200'
                  }`}
                >
                  <FiInfo className="w-3.5 h-3.5" />
                  <span>Thông thường</span>
                </button>

                <button
                  type="button"
                  onClick={() => setPriority('important')}
                  className={`ios-press py-2 px-3 rounded-xl border text-[12.5px] font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                    priority === 'important'
                      ? 'bg-amber-500 text-white border-amber-500 shadow-sm shadow-amber-500/20'
                      : 'bg-amber-50/50 hover:bg-amber-100/50 text-amber-800 border-amber-200'
                  }`}
                >
                  <FiAlertTriangle className="w-3.5 h-3.5" />
                  <span>Quan trọng</span>
                </button>

                <button
                  type="button"
                  onClick={() => setPriority('urgent')}
                  className={`ios-press py-2 px-3 rounded-xl border text-[12.5px] font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                    priority === 'urgent'
                      ? 'bg-rose-600 text-white border-rose-600 shadow-sm shadow-rose-600/30'
                      : 'bg-rose-50/50 hover:bg-rose-100/50 text-rose-800 border-rose-200'
                  }`}
                >
                  <FiAlertCircle className="w-3.5 h-3.5" />
                  <span>Khẩn cấp</span>
                </button>
              </div>
              <p className="text-[11px] text-neutral-500 mt-1">
                {priority === 'normal' && '• Phát chuông nhẹ, lưu vào danh sách chuông của quầy thu ngân.'}
                {priority === 'important' && '• Phát chuông rõ hơn, ghim dải banner màu vàng ở đỉnh màn hình POS cho đến khi tắt.'}
                {priority === 'urgent' && '• Chuông cảnh báo lặp, hiển thị hộp thoại chiếm màn hình yêu cầu thu ngân bấm "ĐÃ NHẬN THÔNG TIN".'}
              </p>
            </div>

            {/* 3. Tiêu đề */}
            <div className="space-y-1.5">
              <label htmlFor="notif-title" className="block text-[13px] font-bold text-[#1C1C1E]">
                3. Tiêu đề thông báo <span className="text-rose-500">*</span>
              </label>
              <input
                id="notif-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="VD: Cập nhật giá gạch lát nền từ 14h hôm nay"
                className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-300 text-[13.5px] focus:outline-none focus:ring-2 focus:ring-[#007AFF] focus:border-transparent transition"
              />
            </div>

            {/* 4. Nội dung */}
            <div className="space-y-1.5">
              <label htmlFor="notif-content" className="block text-[13px] font-bold text-[#1C1C1E]">
                4. Nội dung chi tiết <span className="text-rose-500">*</span>
              </label>
              <textarea
                id="notif-content"
                rows={4}
                required
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Nhập nội dung thông báo gửi đến các thu ngân..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-300 text-[13.5px] focus:outline-none focus:ring-2 focus:ring-[#007AFF] focus:border-transparent transition resize-none"
              />
            </div>

            {/* 5. Tự động ẩn sau */}
            <div className="flex items-center justify-between gap-4 pt-1">
              <span className="text-[12.5px] font-medium text-neutral-600 flex items-center gap-1.5">
                <FiClock className="w-3.5 h-3.5 text-neutral-400" />
                Thời hạn hiển thị:
              </span>
              <select
                value={expiryDays}
                onChange={(e) => setExpiryDays(Number(e.target.value))}
                className="px-3 py-1.5 rounded-lg border border-neutral-300 text-[12.5px] font-medium focus:outline-none focus:ring-1 focus:ring-[#007AFF] bg-white cursor-pointer"
              >
                <option value={1}>Tự ẩn sau 1 ngày</option>
                <option value={3}>Tự ẩn sau 3 ngày</option>
                <option value={7}>Tự ẩn sau 7 ngày</option>
                <option value={0}>Không hết hạn</option>
              </select>
            </div>
          </form>

          {/* Lịch sử các thông báo đã gửi */}
          {notifications.length > 0 && (
            <div className="pt-4 border-t border-black/[0.08] space-y-2.5">
              <div className="text-[13px] font-bold text-[#1C1C1E] flex items-center justify-between">
                <span>Lịch sử tin đã phát ({notifications.length})</span>
              </div>
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {notifications.slice(0, 10).map((n) => (
                  <div
                    key={n.id}
                    className="p-2.5 rounded-xl bg-neutral-50 border border-neutral-200/70 text-[12px] flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`text-[9.5px] font-extrabold px-1.5 py-0.5 rounded uppercase ${
                            n.priority === 'urgent'
                              ? 'bg-rose-600 text-white'
                              : n.priority === 'important'
                              ? 'bg-amber-500 text-white'
                              : 'bg-neutral-200 text-neutral-700'
                          }`}
                        >
                          {n.priority}
                        </span>
                        <span className="font-bold text-[#1C1C1E] truncate">{n.title}</span>
                      </div>
                      <p className="text-neutral-500 truncate mt-0.5">{n.content}</p>
                      <div className="flex items-center gap-2 mt-1 text-[10.5px] text-neutral-400">
                        <span>Đến: {n.target_store}</span>
                        <span>•</span>
                        <span>{new Date(n.created_at).toLocaleDateString('vi-VN')}</span>
                        {n.acknowledged_stores && n.acknowledged_stores.length > 0 && (
                          <>
                            <span>•</span>
                            <span className="text-emerald-600 font-semibold flex items-center gap-0.5">
                              <FiCheck className="w-3 h-3" />
                              Đã nhận: {n.acknowledged_stores.join(', ')}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    {onDeleteNotification && (
                      <button
                        type="button"
                        onClick={() => onDeleteNotification(n.id)}
                        className="p-1 text-neutral-400 hover:text-rose-600 rounded transition cursor-pointer shrink-0"
                        title="Thu hồi thông báo này"
                      >
                        <FiTrash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-3.5 border-t border-black/[0.08] flex items-center justify-end gap-2.5 bg-[#F9F9FB]">
          <button
            type="button"
            onClick={onClose}
            className="ios-press px-4 py-2.5 rounded-xl border border-neutral-300 text-neutral-700 font-semibold text-[13px] hover:bg-neutral-100 transition cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="submit"
            form="broadcast-form"
            disabled={isSubmitting || !title.trim() || !content.trim()}
            className="ios-press px-5 py-2.5 rounded-xl bg-[#007AFF] hover:bg-[#0062CC] active:bg-[#0051A8] text-white font-bold text-[13.5px] flex items-center gap-2 shadow-sm shadow-blue-500/20 transition cursor-pointer disabled:opacity-50"
          >
            <FiSend className="w-4 h-4" />
            <span>{isSubmitting ? 'Đang phát...' : 'Phát thông báo ngay'}</span>
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}
