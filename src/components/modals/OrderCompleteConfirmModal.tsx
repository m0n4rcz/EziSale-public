import React, { useEffect } from 'react';
import { FiCheckCircle, FiAlertTriangle, FiArrowRight, FiX } from 'react-icons/fi';
import { formatCurrency } from '../../lib/format';
import type { Customer } from '../../types/sales';

export type OrderCompleteConfirmModalProps = {
  isOpen: boolean;
  orderCode: string;
  customer?: Customer;
  totalAmount: number;
  paidAmount: number;
  onClose: () => void;
  onConfirmComplete: () => void | Promise<void>;
  onSwitchToConvert?: () => void;
  isProcessing?: boolean;
};

export function OrderCompleteConfirmModal({
  isOpen,
  orderCode,
  customer,
  totalAmount,
  paidAmount,
  onClose,
  onConfirmComplete,
  onSwitchToConvert,
  isProcessing = false
}: OrderCompleteConfirmModalProps) {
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

  const balanceDue = Math.max(0, totalAmount - paidAmount);
  const customerId = customer?.id;
  const customerCode = customer?.code?.trim().toUpperCase();
  const isGuest =
    !customerId ||
    customerId === 'guest-new' ||
    customerId === 'KH_MOI' ||
    customerId === 'cust-guest' ||
    customerCode === 'KH_MOI' ||
    customer?.name === 'Khách lẻ';

  const isGuestPaymentBlocked = isGuest && balanceDue > 0;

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
        aria-labelledby="order-complete-alert-title"
        className="w-full max-w-[420px] rounded-[24px] p-5 flex flex-col space-y-4 bg-white/95 backdrop-blur-[35px] border border-white/85 shadow-2xl animate-in zoom-in-95 duration-150"
      >
        {/* Header Icon & Title */}
        <div className="flex items-center gap-3">
          <div className="w-[46px] h-[46px] rounded-[15px] bg-emerald-500/[0.12] text-emerald-600 flex items-center justify-center shrink-0">
            <FiCheckCircle size={24} />
          </div>
          <div>
            <h3 id="order-complete-alert-title" className="text-[17px] font-bold text-[#1C1C1E] tracking-tight">
              Xác nhận hoàn thành đơn
            </h3>
            <p className="text-[12.5px] text-[#8E8E93]">
              Xuất hóa đơn bán lẻ và trừ tồn kho tự động.
            </p>
          </div>
        </div>

        {/* Thông tin đơn hàng & Tài chính */}
        <div className="w-full p-3.5 rounded-[16px] bg-[#F2F2F7] border border-black/[0.04] space-y-2 text-[12.5px]">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#8E8E93]">MÃ ĐƠN HÀNG</span>
            <span className="px-2 py-0.5 rounded-[6px] bg-white text-[#007AFF] font-bold font-mono text-[12px] shadow-sm border border-black/[0.04]">
              {orderCode}
            </span>
          </div>

          <div className="flex items-center justify-between pt-1 border-t border-black/[0.05]">
            <span className="text-[#8E8E93]">Khách hàng:</span>
            <span className="font-bold text-[#1C1C1E] truncate max-w-[200px]">
              {customer?.name || 'Khách lẻ'}
            </span>
          </div>

          <div className="flex items-center justify-between pt-1 border-t border-black/[0.05]">
            <span className="text-[#8E8E93]">Tổng tiền đơn:</span>
            <span className="font-bold tabular-nums text-[#1C1C1E]">
              {formatCurrency(totalAmount)}
            </span>
          </div>

          <div className="flex items-center justify-between pt-1 border-t border-black/[0.05]">
            <span className="text-[#8E8E93]">Tiền cọc đã thu:</span>
            <span className="font-bold tabular-nums text-[#34C759]">
              {formatCurrency(paidAmount)}
            </span>
          </div>

          <div className="flex items-center justify-between pt-1 border-t border-black/[0.05]">
            <span className="font-bold text-[#1C1C1E]">Còn phải thu:</span>
            <span className="font-extrabold tabular-nums text-[#007AFF] text-[13.5px]">
              {formatCurrency(balanceDue)}
            </span>
          </div>
        </div>

        {/* Cảnh báo hoặc Hướng dẫn nghiệp vụ */}
        {isGuestPaymentBlocked ? (
          <div className="p-3 rounded-[13px] bg-amber-50 border border-amber-200 text-amber-900 text-xs space-y-1.5">
            <div className="font-bold flex items-center gap-1.5 text-amber-800">
              <FiAlertTriangle size={14} className="shrink-0" />
              <span>Khách lẻ chưa thanh toán đủ tiền</span>
            </div>
            <p className="leading-relaxed text-[11.5px] text-amber-800/90">
              Khách lẻ còn thiếu <strong className="font-bold font-mono">{formatCurrency(balanceDue)}</strong>. Theo quy định kế toán, khách lẻ không được nợ nên không thể bấm Hoàn thành trực tiếp.
            </p>
            {onSwitchToConvert && (
              <button
                type="button"
                onClick={onSwitchToConvert}
                className="mt-1 w-full py-1.5 px-2.5 rounded-[9px] bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
              >
                <span>Chuyển sang "Xuất bán" để thu tiền tại POS</span>
                <FiArrowRight size={13} />
              </button>
            )}
          </div>
        ) : balanceDue > 0 ? (
          <div className="p-2.5 rounded-[12px] bg-blue-50 border border-blue-200 text-blue-900 text-[11.5px] leading-relaxed">
            Số tiền còn lại <strong className="font-bold font-mono">{formatCurrency(balanceDue)}</strong> sẽ được tự động ghi nhận vào <strong>công nợ</strong> của khách hàng {customer?.name}.
          </div>
        ) : (
          <div className="p-2.5 rounded-[12px] bg-emerald-50 border border-emerald-200 text-emerald-900 text-[11.5px]">
            Đơn hàng đã được thanh toán đủ 100%. Hóa đơn sẽ được hoàn tất ngay.
          </div>
        )}

        {/* Nút bấm hành động */}
        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            disabled={isProcessing}
            className="ios-press flex-1 h-[40px] rounded-[12px] bg-black/[0.06] hover:bg-black/[0.1] text-[#1C1C1E] text-[13px] font-semibold cursor-pointer disabled:opacity-50"
          >
            Quay lại
          </button>
          <button
            type="button"
            onClick={() => void onConfirmComplete()}
            disabled={isProcessing || isGuestPaymentBlocked}
            className="ios-press flex-1 h-[40px] rounded-[12px] bg-emerald-600 hover:bg-emerald-700 text-white text-[13px] font-bold shadow-md shadow-emerald-600/20 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <FiCheckCircle size={15} />
            <span>{isProcessing ? 'Đang hoàn thành...' : 'Xác nhận hoàn thành'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
