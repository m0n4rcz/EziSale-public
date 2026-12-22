import React from 'react';
import {
  FiDollarSign,
  FiRotateCcw,
  FiFileText,
  FiUser,
  FiBarChart2
} from 'react-icons/fi';

export type MobileBottomNavTab = 'receipt' | 'return' | 'invoices' | 'customers' | 'summary' | 'pos' | 'none';

export interface MobileBottomNavProps {
  activeTab?: MobileBottomNavTab;
  onOpenReceipt: () => void;
  onOpenReturn: () => void;
  onOpenInvoices: () => void;
  onOpenCustomers: () => void;
  onOpenSummary: () => void;
  className?: string;
  isStatic?: boolean;
}

export const MobileBottomNav = React.memo(function MobileBottomNav({
  activeTab = 'none',
  onOpenReceipt,
  onOpenReturn,
  onOpenInvoices,
  onOpenCustomers,
  onOpenSummary,
  className = '',
  isStatic = false
}: MobileBottomNavProps) {
  return (
    <nav
      data-testid="mobile-bottom-nav"
      aria-label="Thanh tác vụ nhanh POS Mobile"
      className={`${
        isStatic ? 'w-full' : 'fixed bottom-0 left-0 right-0 z-40 pb-[max(0.5rem,env(safe-area-inset-bottom))]'
      } bg-white/95 backdrop-blur-xl border-t border-black/[0.08] shadow-[0_-1px_8px_rgba(0,0,0,0.04)] transition-transform duration-200 ${className}`}
    >
      <div className="grid grid-cols-5 h-[54px] items-center px-1.5">
        {/* Nút 1: Phiếu thu ($) */}
        <button
          type="button"
          aria-label="Phiếu thu"
          title="Phiếu thu"
          data-testid="mobile-nav-receipt"
          onClick={onOpenReceipt}
          className={`ios-press flex flex-col items-center justify-center h-full min-h-[44px] py-1 cursor-pointer select-none transition-colors ${
            activeTab === 'receipt' ? 'text-[#007AFF]' : 'text-[#6E6E73]'
          }`}
        >
          <div
            className={`w-8 h-6 flex items-center justify-center rounded-full transition-colors ${
              activeTab === 'receipt' ? 'bg-[#007AFF]/[0.12] text-[#007AFF]' : 'text-[#6E6E73]'
            }`}
          >
            <FiDollarSign size={18} className="stroke-[2.1]" aria-hidden="true" />
          </div>
          <span
            className={`text-[10.5px] leading-tight mt-0.5 tracking-[-0.01em] ${
              activeTab === 'receipt' ? 'font-semibold text-[#007AFF]' : 'font-medium text-[#6E6E73]'
            }`}
          >
            Phiếu thu
          </span>
        </button>

        {/* Nút 2: Trả hàng (↩) */}
        <button
          type="button"
          aria-label="Trả hàng"
          title="Trả hàng"
          data-testid="mobile-nav-return"
          onClick={onOpenReturn}
          className={`ios-press flex flex-col items-center justify-center h-full min-h-[44px] py-1 cursor-pointer select-none transition-colors ${
            activeTab === 'return' ? 'text-[#D70015]' : 'text-[#6E6E73]'
          }`}
        >
          <div
            className={`w-8 h-6 flex items-center justify-center rounded-full transition-colors ${
              activeTab === 'return' ? 'bg-[#FF3B30]/[0.12] text-[#D70015]' : 'text-[#6E6E73]'
            }`}
          >
            <FiRotateCcw size={17} className="stroke-[2.1]" aria-hidden="true" />
          </div>
          <span
            className={`text-[10.5px] leading-tight mt-0.5 tracking-[-0.01em] ${
              activeTab === 'return' ? 'font-semibold text-[#D70015]' : 'font-medium text-[#6E6E73]'
            }`}
          >
            Trả hàng
          </span>
        </button>

        {/* Nút 3: Hóa đơn (📋) */}
        <button
          type="button"
          aria-label="Hóa đơn"
          title="Hóa đơn"
          data-testid="mobile-nav-invoices"
          onClick={onOpenInvoices}
          className={`ios-press flex flex-col items-center justify-center h-full min-h-[44px] py-1 cursor-pointer select-none transition-colors ${
            activeTab === 'invoices' ? 'text-[#007AFF]' : 'text-[#6E6E73]'
          }`}
        >
          <div
            className={`w-8 h-6 flex items-center justify-center rounded-full transition-colors ${
              activeTab === 'invoices' ? 'bg-[#007AFF]/[0.12] text-[#007AFF]' : 'text-[#6E6E73]'
            }`}
          >
            <FiFileText size={17} className="stroke-[2.1]" aria-hidden="true" />
          </div>
          <span
            className={`text-[10.5px] leading-tight mt-0.5 tracking-[-0.01em] ${
              activeTab === 'invoices' ? 'font-semibold text-[#007AFF]' : 'font-medium text-[#6E6E73]'
            }`}
          >
            Hóa đơn
          </span>
        </button>

        {/* Nút 4: Khách hàng (👤) */}
        <button
          type="button"
          aria-label="Khách hàng"
          title="Khách hàng"
          data-testid="mobile-nav-customers"
          onClick={onOpenCustomers}
          className={`ios-press flex flex-col items-center justify-center h-full min-h-[44px] py-1 cursor-pointer select-none transition-colors ${
            activeTab === 'customers' ? 'text-[#007AFF]' : 'text-[#6E6E73]'
          }`}
        >
          <div
            className={`w-8 h-6 flex items-center justify-center rounded-full transition-colors ${
              activeTab === 'customers' ? 'bg-[#007AFF]/[0.12] text-[#007AFF]' : 'text-[#6E6E73]'
            }`}
          >
            <FiUser size={17} className="stroke-[2.1]" aria-hidden="true" />
          </div>
          <span
            className={`text-[10.5px] leading-tight mt-0.5 tracking-[-0.01em] ${
              activeTab === 'customers' ? 'font-semibold text-[#007AFF]' : 'font-medium text-[#6E6E73]'
            }`}
          >
            Khách hàng
          </span>
        </button>

        {/* Nút 5: Tổng kết (📊) */}
        <button
          type="button"
          aria-label="Tổng kết"
          title="Tổng kết"
          data-testid="mobile-nav-summary"
          onClick={onOpenSummary}
          className={`ios-press flex flex-col items-center justify-center h-full min-h-[44px] py-1 cursor-pointer select-none transition-colors ${
            activeTab === 'summary' ? 'text-[#007AFF]' : 'text-[#6E6E73]'
          }`}
        >
          <div
            className={`w-8 h-6 flex items-center justify-center rounded-full transition-colors ${
              activeTab === 'summary' ? 'bg-[#007AFF]/[0.12] text-[#007AFF]' : 'text-[#6E6E73]'
            }`}
          >
            <FiBarChart2 size={17} className="stroke-[2.1]" aria-hidden="true" />
          </div>
          <span
            className={`text-[10.5px] leading-tight mt-0.5 tracking-[-0.01em] ${
              activeTab === 'summary' ? 'font-semibold text-[#007AFF]' : 'font-medium text-[#6E6E73]'
            }`}
          >
            Tổng kết
          </span>
        </button>
      </div>
    </nav>
  );
});
