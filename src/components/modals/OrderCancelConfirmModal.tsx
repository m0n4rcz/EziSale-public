import React, { useState, useEffect } from 'react';
import { FiAlertTriangle, FiDollarSign, FiX, FiCheckCircle } from 'react-icons/fi';
import { formatCurrency } from '../../lib/format';

export type OrderCancelConfirmModalProps = {
  isOpen: boolean;
  orderCode: string;
  customerName?: string;
  depositAmount?: number;
  onClose: () => void;
  onConfirmCancel: (options: { depositHandling: 'refund' | 'retain'; note?: string }) => void | Promise<void>;
  isProcessing?: boolean;
};

export function OrderCancelConfirmModal({
  isOpen,
  orderCode,
  customerName,
  depositAmount = 0,
  onClose,
  onConfirmCancel,
  isProcessing = false
}: OrderCancelConfirmModalProps) {
  const [depositHandling, setDepositHandling] = useState<'refund' | 'retain'>('refund');
  const [cancelNote, setCancelNote] = useState('');

  useEffect(() => {
    if (isOpen) {
      setDepositHandling('refund');
      setCancelNote('');
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isProcessing) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isProcessing, onClose]);

  if (!isOpen) return null;

  const hasDeposit = depositAmount > 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isProcessing) return;
    void onConfirmCancel({
      depositHandling: hasDeposit ? depositHandling : 'retain',
      note: cancelNote.trim() || undefined
    });
  };

  return (
    <div
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isProcessing) {
          onClose();
        }
      }}
      className="fixed inset-0 z-[200] flex items-center justify-center bg-black/45 backdrop-blur-[4px] p-3 sm:p-4 select-none animate-in fade-in duration-150"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="order-cancel-alert-title"
        className="w-full max-w-[420px] rounded-[24px] p-5 flex flex-col space-y-4 bg-white/95 backdrop-blur-[35px] border border-white/85 shadow-2xl animate-in zoom-in-95 duration-150"
      >
        {/* Biểu tượng cảnh báo Squircle đỏ mờ chuẩn Apple HIG */}
        <div className="flex items-center gap-3">
          <div className="w-[46px] h-[46px] rounded-[15px] bg-[#FF3B30]/[0.12] text-[#FF3B30] flex items-center justify-center shrink-0">
            <FiAlertTriangle size={24} />
          </div>
          <div>
            <h3 id="order-cancel-alert-title" className="text-[17px] font-bold text-[#1C1C1E] tracking-tight">
              Xác nhận hủy đơn đặt hàng
            </h3>
            <p className="text-[12.5px] text-[#8E8E93]">
              Thao tác này sẽ hủy đơn và không thể hoàn tác.
            </p>
          </div>
        </div>

        {/* Thẻ tóm tắt thông tin đơn hàng */}
        <div className="w-full p-3 rounded-[16px] bg-[#F2F2F7] border border-black/[0.04] space-y-1.5 text-[12.5px]">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#8E8E93]">MÃ ĐƠN HÀNG</span>
            <span className="px-2 py-0.5 rounded-[6px] bg-white text-[#007AFF] font-bold font-mono text-[12px] shadow-sm border border-black/[0.04]">
              {orderCode}
            </span>
          </div>
          <div className="flex items-center justify-between pt-1 border-t border-black/[0.05]">
            <span className="text-[#8E8E93]">Khách hàng:</span>
            <span className="font-bold text-[#1C1C1E] truncate max-w-[200px]">
              {customerName || 'Khách lẻ'}
            </span>
          </div>
          <div className="flex items-center justify-between pt-1 border-t border-black/[0.05]">
            <span className="text-[#8E8E93]">Tiền cọc đã thu:</span>
            <span className="font-bold tabular-nums text-[#34C759]">
              {formatCurrency(depositAmount)}
            </span>
          </div>
        </div>

        {/* Lựa chọn xử lý tiền cọc (nếu đơn có tiền cọc) */}
        {hasDeposit && (
          <div className="space-y-2">
            <label className="text-[11px] font-bold uppercase tracking-wider text-[#636366] flex items-center gap-1">
              <FiDollarSign className="text-[#007AFF]" />
              <span>Chính sách xử lý tiền cọc</span>
            </label>
            <div className="grid grid-cols-1 gap-2">
              <label
                className={`ios-press p-2.5 rounded-[13px] border cursor-pointer flex items-start gap-2.5 transition ${
                  depositHandling === 'refund'
                    ? 'bg-[#007AFF]/5 border-[#007AFF] text-[#007AFF]'
                    : 'bg-[#F9F9FB] border-black/[0.06] text-[#1C1C1E] hover:bg-black/[0.02]'
                }`}
              >
                <input
                  type="radio"
                  name="depositHandling"
                  value="refund"
                  checked={depositHandling === 'refund'}
                  onChange={() => setDepositHandling('refund')}
                  className="mt-0.5 text-[#007AFF] focus:ring-0 cursor-pointer"
                />
                <div className="text-left text-xs">
                  <div className="font-bold text-[#1C1C1E]">
                    Hoàn trả tiền cọc cho khách ({formatCurrency(depositAmount)})
                  </div>
                  <div className="text-[11px] text-[#8E8E93] mt-0.5">
                    Tự động tạo Phiếu chi (PC) trong Sổ quỹ và hoàn trả công nợ cọc.
                  </div>
                </div>
              </label>

              <label
                className={`ios-press p-2.5 rounded-[13px] border cursor-pointer flex items-start gap-2.5 transition ${
                  depositHandling === 'retain'
                    ? 'bg-[#FF9500]/5 border-[#FF9500] text-[#FF9500]'
                    : 'bg-[#F9F9FB] border-black/[0.06] text-[#1C1C1E] hover:bg-black/[0.02]'
                }`}
              >
                <input
                  type="radio"
                  name="depositHandling"
                  value="retain"
                  checked={depositHandling === 'retain'}
                  onChange={() => setDepositHandling('retain')}
                  className="mt-0.5 text-[#FF9500] focus:ring-0 cursor-pointer"
                />
                <div className="text-left text-xs">
                  <div className="font-bold text-[#1C1C1E]">
                    Giữ lại tiền cọc (Không hoàn trả)
                  </div>
                  <div className="text-[11px] text-[#8E8E93] mt-0.5">
                    Cửa hàng giữ lại số tiền cọc, không lập phiếu chi hoàn tiền.
                  </div>
                </div>
              </label>
            </div>
          </div>
        )}

        {/* Ô nhập ghi chú / lý do hủy */}
        <div className="space-y-1.5 text-left">
          <label className="text-[11px] font-bold uppercase tracking-wider text-[#8E8E93]">
            Lý do hủy đơn (tùy chọn)
          </label>
          <input
            type="text"
            value={cancelNote}
            onChange={(e) => setCancelNote(e.target.value)}
            placeholder="Nhập lý do khách hủy hoặc ghi chú..."
            className="w-full h-[36px] px-3 rounded-[10px] bg-[#F2F2F7] border border-black/[0.06] text-[13px] text-[#1C1C1E] placeholder-[#8E8E93] focus:outline-none focus:border-[#007AFF] focus:bg-white transition"
          />
        </div>

        {/* Các nút bấm hành động */}
        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            disabled={isProcessing}
            className="ios-press flex-1 h-[40px] rounded-[12px] bg-black/[0.06] hover:bg-black/[0.1] active:bg-black/[0.14] text-[#1C1C1E] text-[13px] font-semibold cursor-pointer disabled:opacity-50"
          >
            Quay lại
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={isProcessing}
            className="ios-press flex-1 h-[40px] rounded-[12px] bg-[#FF3B30] hover:bg-[#E02D23] active:bg-[#C9251C] text-white text-[13px] font-bold shadow-md shadow-red-500/20 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <FiX size={15} />
            <span>{isProcessing ? 'Đang hủy...' : 'Xác nhận hủy'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
