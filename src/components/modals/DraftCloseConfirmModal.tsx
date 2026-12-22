import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';

export type DraftCloseConfirmModalProps = {
  invoiceCode?: string;
  customerName?: string;
  documentKind?: 'sales' | 'return' | 'order';
  onClose: () => void;
  onConfirmDiscard: () => void;
};

export function DraftCloseConfirmModal({
  invoiceCode,
  customerName,
  documentKind = 'sales',
  onClose,
  onConfirmDiscard
}: DraftCloseConfirmModalProps) {
  const isReturn = documentKind === 'return';

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const modalContent = (
    <div
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      className="fixed inset-0 z-[130] flex items-center justify-center bg-black/50 backdrop-blur-[4px] p-4 select-none animate-in fade-in duration-200"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="draft-close-alert-title"
        className="animate-ios-pop w-full max-w-[360px] rounded-[26px] p-5 flex flex-col items-center text-center space-y-4 bg-white border border-black/[0.08] shadow-[0_24px_60px_-12px_rgba(0,0,0,0.28)]"
      >
        {/* Biểu tượng cảnh báo Squircle đỏ mờ chuẩn Apple HIG */}
        <div className="w-[52px] h-[52px] rounded-[16px] bg-[#FF3B30]/[0.12] text-[#FF3B30] flex items-center justify-center text-2xl shadow-sm shrink-0">
          <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2.2"
              d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
            />
          </svg>
        </div>

        {/* Tiêu đề & Thông báo chính */}
        <div className="space-y-1">
          <span className="sr-only">
            {isReturn ? 'Xác nhận đóng phiếu trả hàng' : 'Xác nhận đóng phiếu bán'}
          </span>
          <h3 id="draft-close-alert-title" className="text-[17px] font-bold text-[#1C1C1E] tracking-tight">
            {isReturn ? 'Đóng phiếu trả hàng chưa hoàn tất?' : 'Đóng phiếu bán chưa hoàn tất?'}
          </h3>
          <p className="text-[13px] text-[#52525B] leading-relaxed">
            {isReturn
              ? 'Phiếu trả hàng này đang có dữ liệu chưa lưu. Bạn muốn hủy bỏ phiếu này hay giữ lại để tiếp tục xử lý?'
              : 'Phiếu bán này đang có dữ liệu chưa lưu. Bạn muốn hủy bỏ đơn này hay giữ lại để tiếp tục xử lý?'}
          </p>
        </div>

        {/* Thẻ tóm tắt thông tin phiếu (Apple Inset Capsule) */}
        <div className="w-full p-3 rounded-[16px] bg-[#F2F2F7] border border-black/[0.05] text-left space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#6E6E73]">
              {isReturn ? 'MÃ PHIẾU TRẢ HÀNG' : 'MÃ PHIẾU BÁN'}
            </span>
            <span className="px-2 py-0.5 rounded-[6px] bg-white text-[#007AFF] font-bold font-mono text-[12px] shadow-sm border border-black/[0.04] tabular-nums">
              {invoiceCode || (isReturn ? 'TH_TAM' : 'HD_TAM')}
            </span>
          </div>
          <div className="flex items-start justify-between gap-2 pt-1 border-t border-black/[0.06]">
            <span className="text-[11.5px] text-[#6E6E73] shrink-0 font-medium">Khách hàng:</span>
            <span className="text-[12.5px] font-bold text-[#1C1C1E] text-right truncate">
              {customerName || 'Khách lẻ'}
            </span>
          </div>
        </div>

        {/* Các nút bấm hành động chuẩn iPadOS (Nút an toàn trước, nút hủy sau) */}
        <div className="w-full space-y-2 pt-1">
          {/* Nút an toàn: Quay lại giữ phiếu */}
          <button
            type="button"
            onClick={onClose}
            className="ios-press w-full h-[44px] rounded-[14px] bg-[#007AFF] hover:bg-[#0062CC] active:bg-[#0051A8] text-white text-[14.5px] font-bold tracking-tight shadow-sm flex items-center justify-center cursor-pointer"
          >
            Quay lại làm tiếp
          </button>

          {/* Nút hủy bỏ phiếu (Apple Destructive Button) */}
          <button
            type="button"
            onClick={onConfirmDiscard}
            className="ios-press w-full h-[40px] rounded-[14px] bg-[#FF3B30]/10 hover:bg-[#FF3B30]/15 active:bg-[#FF3B30]/20 text-[#D70015] text-[13.5px] font-bold tracking-tight flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2.2"
                d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
              />
            </svg>
            <span>{isReturn ? 'Hủy phiếu trả hàng' : 'Hủy phiếu bán'}</span>
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}
