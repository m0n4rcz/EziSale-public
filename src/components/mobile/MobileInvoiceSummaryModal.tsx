import React from 'react';
import {
  FiX,
  FiShare2,
  FiEdit2,
  FiEye,
  FiRotateCcw,
  FiUser,
  FiPhone,
  FiCalendar,
  FiClock
} from 'react-icons/fi';
import type { OrderInvoiceRow } from '../../pages/OrderInvoicesPage';
import { formatCurrency, formatQty, formatDateTime } from '../../lib/format';

export interface MobileInvoiceSummaryModalProps {
  isOpen: boolean;
  invoice: OrderInvoiceRow | null;
  onClose: () => void;
  onSharePdf: (invoice: OrderInvoiceRow) => void;
  onEdit?: (invoice: OrderInvoiceRow) => void;
  onView: (invoice: OrderInvoiceRow) => void;
  onReturn: (invoice: OrderInvoiceRow) => void;
}

export const MobileInvoiceSummaryModal = React.memo(function MobileInvoiceSummaryModal({
  isOpen,
  invoice,
  onClose,
  onSharePdf,
  onEdit,
  onView,
  onReturn
}: MobileInvoiceSummaryModalProps) {
  if (!isOpen || !invoice) return null;

  const rawStatus = invoice.rawStatus || (invoice.status?.toLowerCase().includes('hủy') ? 'cancelled' : invoice.status?.toLowerCase().includes('tạm') ? 'draft' : 'completed');
  const items = invoice.items || [];
  const previewItems = items.slice(0, 4);
  const remainingItemsCount = Math.max(0, items.length - 4);
  const dateStr = formatDateTime(invoice.invoiceDate ?? invoice.originalCreatedAt ?? invoice.createdAt);

  const totalAmount = invoice.total ?? (invoice as any).totals?.netTotal ?? (invoice as any).totals?.totalAmount ?? 0;
  const paidAmount = invoice.paidAmount ?? (invoice as any).totals?.paidAmount ?? 0;
  const amountDue = invoice.amountDue ?? Math.max(0, totalAmount - paidAmount);

  return (
    <div
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[130] flex items-center justify-center px-3.5 py-5 bg-black/45 backdrop-blur-[2px] overscroll-contain select-none text-[13px] animate-fade-in"
      data-testid="mobile-invoice-summary-modal"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Chi tiết hóa đơn ${invoice.code}`}
        className="ios-mobile-sheet w-full max-w-[420px] max-h-[82dvh] flex flex-col overflow-hidden animate-spring-in"
      >
        {/* 1. Header */}
        <header className="px-3.5 py-2.5 flex items-center justify-between border-b border-black/[0.06] bg-white/95 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-mono font-bold text-[14.5px] text-[#007AFF] tracking-tight">
              {invoice.code}
            </span>
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                rawStatus === 'completed'
                  ? 'bg-[#34C759]/[0.14] text-[#248A3D]'
                  : rawStatus === 'cancelled'
                  ? 'bg-black/[0.06] text-[#6E6E73]'
                  : 'bg-[#FF9500]/[0.14] text-[#B25000]'
              }`}
            >
              {invoice.status}
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="ios-press ios-hit-target w-7 h-7 rounded-full bg-black/[0.07] text-[#6E6E73] flex items-center justify-center cursor-pointer"
          >
            <FiX size={15} aria-hidden="true" />
          </button>
        </header>

        {/* 2. Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-3 py-2.5 space-y-2.5 ios-mobile-scroll">
          {/* Customer & Timestamp Card */}
          <div className="ios-mobile-card p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-[10px] bg-[#007AFF]/10 text-[#007AFF] flex items-center justify-center shrink-0">
                  <FiUser size={15} aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="font-semibold text-[14.5px] text-[#1C1C1E] truncate">
                    {invoice.customerName || 'Khách lẻ'}
                  </div>
                  {invoice.customerCode && (
                    <div className="text-[12px] text-[#6E6E73] font-mono">
                      {invoice.customerCode}
                    </div>
                  )}
                </div>
              </div>

              {invoice.customerPhone && (
                <a
                  href={`tel:${invoice.customerPhone}`}
                  className="ios-press flex items-center gap-1 px-2.5 py-1.5 rounded-[10px] bg-[#34C759]/[0.12] text-[#248A3D] text-[12px] font-semibold min-h-[34px] shrink-0"
                >
                  <FiPhone size={12} aria-hidden="true" />
                  <span>{invoice.customerPhone}</span>
                </a>
              )}
            </div>

            <div className="flex items-center justify-between text-[12.5px] text-[#6E6E73] pt-2 border-t border-black/[0.06]">
              <span className="flex items-center gap-1.5 num-display">
                <FiCalendar size={12} aria-hidden="true" />
                {dateStr}
              </span>
              <span>Thu ngân: <strong className="font-semibold text-[#1C1C1E]">{invoice.staff || 'Thu ngân'}</strong></span>
            </div>
          </div>

          {/* Shortened Item List */}
          <div className="ios-mobile-card p-3.5 space-y-2">
            <div className="flex items-center justify-between ios-mobile-section-label border-b border-black/[0.06] pb-2">
              <span>Mặt hàng ({items.length})</span>
              <span>Thành tiền</span>
            </div>

            {items.length === 0 ? (
              <div className="py-3 text-center text-[13px] text-[#6E6E73]">
                Không có dữ liệu mặt hàng
              </div>
            ) : (
              <div className="divide-y divide-black/[0.06]">
                {previewItems.map((item, idx) => {
                  const name = (item as any).productName || item.name || item.code;
                  const price = item.price ?? (item as any).unitPrice ?? 0;
                  const lineTotal = item.total ?? ((item as any).lineTotal ?? (price * item.quantity));
                  return (
                    <div key={idx} className="py-2 flex items-center justify-between gap-2.5">
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-[#1C1C1E] text-[13.5px] leading-snug line-clamp-2">
                          {name}
                        </div>
                        <div className="text-[12px] text-[#6E6E73] num-display mt-0.5">
                          {formatQty(item.quantity)} {item.unit || ''} × {formatCurrency(price)}
                        </div>
                      </div>
                      <div className="num-display font-bold text-[#1C1C1E] text-[13.5px] shrink-0">
                        {formatCurrency(lineTotal)} ₫
                      </div>
                    </div>
                  );
                })}

                {remainingItemsCount > 0 && (
                  <div className="pt-2.5 text-center text-[12.5px] font-semibold text-[#007AFF]">
                    + {remainingItemsCount} mặt hàng khác trong đơn
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Financial Summary */}
          <div className="ios-mobile-card p-3.5 space-y-2">
            <div className="flex items-center justify-between text-[13.5px] text-[#6E6E73]">
              <span>Tổng tiền hàng</span>
              <span className="num-display font-bold text-[15px] text-[#1C1C1E]">
                {formatCurrency(totalAmount)} ₫
              </span>
            </div>

            <div className="flex items-center justify-between text-[13.5px] text-[#6E6E73]">
              <span>Đã thanh toán</span>
              <span className="num-display font-bold text-[14.5px] text-[#248A3D]">
                {formatCurrency(paidAmount)} ₫
              </span>
            </div>

            {amountDue > 0 ? (
              <div className="flex items-center justify-between text-[13.5px] text-[#D70015] pt-2 border-t border-black/[0.06]">
                <span className="font-semibold">Còn nợ</span>
                <span className="num-display font-bold text-[16px] text-[#D70015]">
                  {formatCurrency(amountDue)} ₫
                </span>
              </div>
            ) : (
              <div className="flex items-center justify-between text-[13px] text-[#248A3D] pt-2 border-t border-black/[0.06]">
                <span className="font-semibold">Trạng thái thanh toán</span>
                <span className="font-semibold text-[12px] bg-[#34C759]/[0.14] text-[#248A3D] px-2.5 py-0.5 rounded-full">
                  Đã thu đủ
                </span>
              </div>
            )}
          </div>
        </div>

        {/* 3. Cụm nút thao tác nhanh (4 nút: Chia sẻ PDF, Chỉnh sửa, Xem, Trả hàng) */}
        <footer className="p-3 bg-white border-t border-neutral-200 shrink-0">
          <div className="grid grid-cols-2 gap-2">
            {/* Nút 1: Chia sẻ hóa đơn */}
            <button
              type="button"
              data-testid="mobile-invoice-share-pdf-btn"
              onClick={() => {
                onClose();
                onSharePdf(invoice);
              }}
              className="flex items-center justify-center gap-1.5 h-11 min-h-[44px] rounded-xl bg-blue-50 border border-[#007AFF]/40 text-[#007AFF] font-bold text-xs active:bg-blue-100 cursor-pointer transition shadow-sm"
            >
              <FiShare2 size={15} />
              <span>Chia sẻ hóa đơn</span>
            </button>

            {/* Nút 2: Chỉnh sửa */}
            {onEdit && (
              <button
                type="button"
                data-testid="mobile-invoice-edit-btn"
                onClick={() => {
                  onClose();
                  onEdit(invoice);
                }}
                className="flex items-center justify-center gap-1.5 h-11 min-h-[44px] rounded-xl bg-neutral-50 border border-neutral-300 text-neutral-800 font-bold text-xs active:bg-neutral-100 cursor-pointer transition shadow-sm"
              >
                <FiEdit2 size={15} />
                <span>Chỉnh sửa</span>
              </button>
            )}

            {/* Nút 3: Xem */}
            <button
              type="button"
              data-testid="mobile-invoice-view-btn"
              onClick={() => {
                onClose();
                onView(invoice);
              }}
              className="flex items-center justify-center gap-1.5 h-11 min-h-[44px] rounded-xl bg-neutral-50 border border-neutral-300 text-neutral-800 font-bold text-xs active:bg-neutral-100 cursor-pointer transition shadow-sm"
            >
              <FiEye size={15} />
              <span>Xem POS</span>
            </button>

            {/* Nút 4: Trả hàng */}
            <button
              type="button"
              data-testid="mobile-invoice-return-btn"
              onClick={() => {
                onClose();
                onReturn(invoice);
              }}
              className="flex items-center justify-center gap-1.5 h-11 min-h-[44px] rounded-xl bg-rose-50 border border-rose-300 text-rose-700 font-bold text-xs active:bg-rose-100 cursor-pointer transition shadow-sm"
            >
              <FiRotateCcw size={15} />
              <span>Trả hàng</span>
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
});
