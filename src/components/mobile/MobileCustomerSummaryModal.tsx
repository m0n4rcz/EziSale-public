import React from 'react';
import {
  FiX,
  FiUser,
  FiPhone,
  FiMapPin,
  FiDollarSign,
  FiFileText,
  FiClock,
  FiChevronRight
} from 'react-icons/fi';
import type { Customer, CustomerLedger } from '../../types/sales';
import { formatCurrency, formatDateTime } from '../../lib/format';

export interface MobileCustomerSummaryModalProps {
  isOpen: boolean;
  customer: Customer | null;
  ledger?: CustomerLedger;
  onClose: () => void;
  onOpenReceipt: (customer: Customer) => void;
  onOpenDebtStatement?: (customer: Customer) => void;
}

export const MobileCustomerSummaryModal = React.memo(function MobileCustomerSummaryModal({
  isOpen,
  customer,
  ledger,
  onClose,
  onOpenReceipt,
  onOpenDebtStatement
}: MobileCustomerSummaryModalProps) {
  if (!isOpen || !customer) return null;

  const debt = customer.debt ?? (customer as any).currentDebt ?? 0;
  const isCredit = debt < 0;
  const rawList: any[] = (
    ledger?.history ||
    (ledger as any)?.entries ||
    (ledger as any)?.transactions ||
    (customer as any)?.ledger?.history ||
    (customer as any)?.ledger?.entries ||
    (customer as any)?.ledger?.transactions ||
    []
  );
  const recentEntries = rawList.slice(0, 4);

  return (
    <div
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[130] flex items-center justify-center px-3.5 py-5 bg-black/45 backdrop-blur-[2px] overscroll-contain select-none text-[13px] animate-fade-in"
      data-testid="mobile-customer-summary-modal"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Khách hàng ${customer.name}`}
        className="ios-mobile-sheet w-full max-w-[420px] max-h-[82dvh] flex flex-col overflow-hidden animate-spring-in"
      >
        {/* 1. Header */}
        <header className="px-3.5 py-2.5 flex items-center justify-between border-b border-black/[0.06] bg-white/95 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-semibold text-[15px] text-[#1C1C1E] truncate">
              {customer.name}
            </span>
            <span className="font-mono text-[11.5px] font-semibold text-[#007AFF] bg-[#007AFF]/10 px-2 py-0.5 rounded-md shrink-0">
              {customer.code}
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="ios-press ios-hit-target w-7 h-7 rounded-full bg-black/[0.07] text-[#6E6E73] flex items-center justify-center cursor-pointer shrink-0"
          >
            <FiX size={15} aria-hidden="true" />
          </button>
        </header>

        {/* 2. Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-3 py-2.5 space-y-2.5 ios-mobile-scroll">
          {/* Dư nợ cơ bản */}
          <div
            className={`p-3 rounded-[14px] border ${
              debt > 0
                ? 'bg-[#FF3B30]/[0.06] border-[#FF3B30]/20'
                : isCredit
                ? 'bg-[#34C759]/[0.07] border-[#34C759]/[0.22]'
                : 'bg-white border-black/[0.06]'
            } flex items-center justify-between gap-2`}
          >
            <div className="min-w-0">
              <span className="ios-mobile-section-label block">
                {debt > 0 ? 'Dư nợ cần thu' : isCredit ? 'Số dư tín dụng (Có)' : 'Công nợ hiện tại'}
              </span>
              <span
                className={`num-display text-[18px] font-bold mt-0.5 block tracking-tight ${
                  debt > 0 ? 'text-[#D70015]' : isCredit ? 'text-[#248A3D]' : 'text-[#1C1C1E]'
                }`}
              >
                {debt > 0
                  ? `${formatCurrency(debt)} ₫`
                  : isCredit
                  ? `${formatCurrency(Math.abs(debt))} ₫`
                  : '0 ₫ (Không nợ)'}
              </span>
            </div>

            {debt > 0 && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenReceipt(customer);
                }}
                className="ios-press px-3.5 py-2 rounded-[12px] bg-[#1E8E3E] text-white font-semibold text-[13px] shadow-sm active:bg-[#166D30] flex items-center gap-1 min-h-[40px] shrink-0 cursor-pointer"
              >
                <FiDollarSign size={14} className="stroke-[2.4]" aria-hidden="true" />
                <span>Thu nợ ngay</span>
              </button>
            )}
          </div>

          {/* Thông tin cơ bản */}
          <div className="ios-mobile-card p-3.5 space-y-2">
            <div className="ios-mobile-section-label border-b border-black/[0.06] pb-2">
              Thông tin liên hệ
            </div>

            <div className="space-y-1.5 text-[13px]">
              {customer.phone ? (
                <div className="flex items-center justify-between py-1">
                  <span className="text-[#6E6E73] flex items-center gap-1.5">
                    <FiPhone size={13} className="text-[#6E6E73]" aria-hidden="true" />
                    <span>Điện thoại</span>
                  </span>
                  <a
                    href={`tel:${customer.phone}`}
                    className="ios-press num-display font-semibold text-[#007AFF] bg-[#007AFF]/10 px-2.5 py-1 rounded-[8px] flex items-center gap-1 min-h-[34px]"
                  >
                    <span>{customer.phone}</span>
                  </a>
                </div>
              ) : null}

              {customer.address ? (
                <div className="flex items-start justify-between py-1 gap-3">
                  <span className="text-[#6E6E73] flex items-center gap-1.5 shrink-0">
                    <FiMapPin size={13} className="text-[#6E6E73]" aria-hidden="true" />
                    <span>Địa chỉ</span>
                  </span>
                  <span className="text-[#1C1C1E] font-medium text-right line-clamp-2">
                    {customer.address}
                  </span>
                </div>
              ) : null}

              {customer.group ? (
                <div className="flex items-center justify-between py-1">
                  <span className="text-[#6E6E73]">Nhóm khách hàng</span>
                  <span className="font-semibold text-[#1C1C1E] bg-[#F2F2F7] px-2.5 py-0.5 rounded-md text-[12.5px]">
                    {customer.group}
                  </span>
                </div>
              ) : null}
            </div>
          </div>

          {/* Lịch sử giao dịch gần nhất */}
          <div className="ios-mobile-card p-3.5 space-y-2">
            <div className="flex items-center justify-between border-b border-black/[0.06] pb-2">
              <span className="ios-mobile-section-label flex items-center gap-1.5">
                <FiClock size={12} aria-hidden="true" />
                <span>Giao dịch gần nhất</span>
              </span>
              {onOpenDebtStatement && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenDebtStatement(customer);
                  }}
                  className="text-[#007AFF] font-semibold text-[12.5px] cursor-pointer"
                >
                  Xem bảng kê
                </button>
              )}
            </div>

            {recentEntries.length === 0 ? (
              <div className="py-3 text-center text-[13px] text-[#6E6E73]">
                Chưa có lịch sử giao dịch gần đây
              </div>
            ) : (
              <div className="divide-y divide-black/[0.06]">
                {recentEntries.map((entry: any, idx: number) => {
                  const isPayment = entry.documentType === 'payment' || (entry as any).type === 'payment' || entry.documentCode?.startsWith('PT');
                  const isReturn = entry.documentType === 'return' || (entry as any).type === 'return' || entry.documentCode?.startsWith('TH');
                  const docCode = entry.documentCode || (entry as any).description || 'GD';
                  const docDate = entry.date || (entry as any).createdAt || '';
                  const entryAmt = entry.displayAmount ?? entry.paidAmount ?? (entry as any).amount ?? 0;
                  return (
                    <div key={idx} className="py-2 flex items-center justify-between gap-2 text-[13px]">
                      <div className="min-w-0 flex-1 pr-2">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-semibold text-[#007AFF] truncate">
                            {docCode}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded-md text-[11px] font-semibold shrink-0 ${
                              isPayment
                                ? 'bg-[#34C759]/[0.14] text-[#248A3D]'
                                : isReturn
                                ? 'bg-[#FF3B30]/[0.12] text-[#D70015]'
                                : 'bg-[#007AFF]/[0.12] text-[#007AFF]'
                            }`}
                          >
                            {isPayment ? 'Thu tiền' : isReturn ? 'Trả hàng' : 'Hóa đơn'}
                          </span>
                        </div>
                        <div className="text-[11.5px] text-[#6E6E73] num-display mt-0.5">
                          {formatDateTime(docDate)}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div
                          className={`num-display font-bold ${
                            isPayment ? 'text-[#248A3D]' : 'text-[#1C1C1E]'
                          }`}
                        >
                          {isPayment ? '-' : '+'}
                          {formatCurrency(entryAmt)} ₫
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* 3. Footer Cụm nút thao tác */}
        <footer className="p-3 bg-white border-t border-neutral-200 shrink-0">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              data-testid="mobile-customer-modal-receipt-btn"
              onClick={() => {
                onClose();
                onOpenReceipt(customer);
              }}
              className="flex items-center justify-center gap-1.5 h-11 min-h-[44px] rounded-xl bg-[#007AFF] text-white font-bold text-xs active:bg-[#0056B3] cursor-pointer transition shadow-sm shadow-blue-500/20"
            >
              <FiDollarSign size={15} />
              <span>Lập phiếu thu</span>
            </button>

            {onOpenDebtStatement ? (
              <button
                type="button"
                data-testid="mobile-customer-modal-statement-btn"
                onClick={() => {
                  onClose();
                  onOpenDebtStatement(customer);
                }}
                className="flex items-center justify-center gap-1.5 h-11 min-h-[44px] rounded-xl bg-neutral-100 border border-neutral-300 text-neutral-700 font-bold text-xs active:bg-neutral-200 cursor-pointer transition shadow-sm"
              >
                <FiFileText size={15} />
                <span>Bảng kê công nợ</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="flex items-center justify-center gap-1.5 h-11 min-h-[44px] rounded-xl bg-neutral-100 border border-neutral-300 text-neutral-700 font-bold text-xs active:bg-neutral-200 cursor-pointer transition shadow-sm"
              >
                <span>Đóng</span>
              </button>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
});
