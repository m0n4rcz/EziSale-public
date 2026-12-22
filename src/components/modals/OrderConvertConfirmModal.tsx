import React, { useEffect } from 'react';
import { FiShoppingCart, FiArrowRight, FiCheck } from 'react-icons/fi';
import { formatCurrency } from '../../lib/format';
import type { Customer } from '../../types/sales';

export type OrderConvertConfirmModalProps = {
  isOpen: boolean;
  orderCode: string;
  customer?: Customer;
  itemCount: number;
  totalAmount: number;
  paidAmount: number;
  onClose: () => void;
  onConfirmConvert: () => void | Promise<void>;
  isProcessing?: boolean;
};

export function OrderConvertConfirmModal({
  isOpen,
  orderCode,
  customer,
  itemCount,
  totalAmount,
  paidAmount,
  onClose,
  onConfirmConvert,
  isProcessing = false
}: OrderConvertConfirmModalProps) {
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
        aria-labelledby="order-convert-alert-title"
        className="w-full max-w-[420px] rounded-[24px] p-5 flex flex-col space-y-4 bg-white/95 backdrop-blur-[35px] border border-white/85 shadow-2xl animate-in zoom-in-95 duration-150"
      >
        {/* Header Icon & Title */}
        <div className="flex items-center gap-3">
          <div className="w-[46px] h-[46px] rounded-[15px] bg-[#007AFF]/[0.12] text-[#007AFF] flex items-center justify-center shrink-0">
            <FiShoppingCart size={24} />
          </div>
          <div>
            <h3 id="order-convert-alert-title" className="text-[17px] font-bold text-[#1C1C1E] tracking-tight">
              Xác nhận xuất bán sang POS
            </h3>
            <p className="text-[12.5px] text-[#8E8E93]">
              Chuyển đơn đặt sang hóa đơn bán hàng để thanh toán.
            </p>
          </div>
        </div>

        {/* Thông tin đơn hàng tóm tắt */}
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
            <span className="text-[#8E8E93]">Số mặt hàng:</span>
            <span className="font-bold text-[#1C1C1E]">{itemCount} sản phẩm</span>
          </div>

          <div className="flex items-center justify-between pt-1 border-t border-black/[0.05]">
            <span className="text-[#8E8E93]">Tổng tiền đơn:</span>
            <span className="font-bold tabular-nums text-[#1C1C1E]">
              {formatCurrency(totalAmount)}
            </span>
          </div>

          <div className="flex items-center justify-between pt-1 border-t border-black/[0.05]">
            <span className="text-[#8E8E93]">Khấu trừ cọc:</span>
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

        {/* Hướng dẫn quy trình */}
        <div className="p-3 rounded-[13px] bg-blue-50/70 border border-blue-100 text-blue-900 text-xs space-y-1">
          <div className="font-semibold text-blue-950 flex items-center gap-1">
            <FiCheck size={14} className="text-[#007AFF]" />
            <span>Quy trình chuyển tiếp:</span>
          </div>
          <p className="text-[11.5px] text-blue-900/90 leading-relaxed">
            Hệ thống sẽ mở tab bán lẻ tại POS, tự động áp dụng số tiền cọc <strong className="font-mono">{formatCurrency(paidAmount)}</strong>. Bạn có thể kiểm tra hàng hóa, thu nốt tiền và bấm <strong>Thanh toán</strong>.
          </p>
        </div>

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
            onClick={() => void onConfirmConvert()}
            disabled={isProcessing}
            className="ios-press flex-1 h-[40px] rounded-[12px] bg-[#007AFF] hover:bg-[#0056B3] active:bg-[#004085] text-white text-[13px] font-bold shadow-md shadow-blue-500/20 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <FiArrowRight size={15} />
            <span>{isProcessing ? 'Đang chuyển...' : 'Mở tại POS'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
