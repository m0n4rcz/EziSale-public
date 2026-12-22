import React, { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { globalToast } from '../context/ToastContext';
import { confirmAction } from '../context/ConfirmContext';
import {
  FiArrowLeft,
  FiCalendar,
  FiCheck,
  FiChevronRight,
  FiDollarSign,
  FiDownload,
  FiEdit2,
  FiEye,
  FiFileMinus,
  FiFilePlus,
  FiHelpCircle,
  FiList,
  FiMoreHorizontal,
  FiPlus,
  FiPrinter,
  FiRotateCcw,
  FiSearch,
  FiSettings,
  FiSliders,
  FiTrash2,
  FiUser,

  FiX
} from 'react-icons/fi';
import type { AdminNavigationHandlers } from '../types/navigation';
import { CustomerManagementModal } from '../components/modals/CustomerManagementModal';
import { CustomerImportModal } from '../components/modals/CustomerImportModal';
import { CustomerDetailsModal } from '../components/modals/CustomerDetailsModal';
import { CustomerHistoryPrintModal } from '../components/modals/CustomerHistoryPrintModal';
import { PosDocumentViewModal } from '../components/modals/PosDocumentViewModal';
import { CustomerDebtStatementModal } from '../components/modals/CustomerDebtStatementModal';
import { MobileCustomerSummaryModal } from '../components/mobile/MobileCustomerSummaryModal';
import { MobileBottomNav } from '../components/mobile/MobileBottomNav';
import { PosIosSidebar } from '../components/sales/PosIosSidebar';
import { useIsMobile } from '../hooks/useIsMobile';
import { useTableWindow } from '../hooks/useTableWindow';
import { formatCurrency, formatQuantity, parseDateTimestamp, formatDateTime, parseLocalDateBoundary } from '../lib/format';
import {
  getPosDocument,
  getTableExportUrl,
  printPosDocument
} from '../lib/api';
import { printCustomerHistoryDirectly } from '../lib/printEngine/customerHistoryPrinter';
import { calculateDocumentTotals, executeWithReturnReversalGuard } from '../lib/pos';
import { getCustomerFinancialDisplay } from '../lib/customerFinancialDisplay';
import { createWeakSearchIndex, normalizeSearchText } from '../lib/text';
import type { Customer, CustomerDebtEntry, CustomerLedger, CustomerLedgerEntry, CustomerPanelTab, InvoiceTab, PosDocumentState } from '../types/sales';

export type CustomersPageProps = AdminNavigationHandlers & {
  customers: Customer[];
  ledgerByCustomerId: Record<string, CustomerLedger | undefined>;
  netRevenueByCustomerId?: Record<string, number>;
  isSubmittingCustomer?: boolean;
  onCreateCustomer: (payload: { name: string; code?: string; phone?: string; email?: string; address?: string; note?: string; group?: string }) => void | Promise<any>;
  onImportCustomers?: (customers: Customer[]) => void | Promise<void>;
  onUpdateCustomer?: (id: string, data: Partial<Customer>) => void | Promise<void>;
  onDeleteCustomer?: (id: string) => void | Promise<void>;
  onDeactivateCustomer?: (id: string) => void | Promise<void>;
  onActivateCustomer?: (id: string) => void | Promise<void>;
  onLoadCustomerLedger: (customerId: string) => void | Promise<void>;
  onReceivePayment?: (customerId: string, amount: number, method: string, note: string, shouldPrint?: boolean, idempotencyKey?: string) => void | Promise<void>;
  onPrintPaymentReceipt?: (receiptId: string) => void | Promise<void>;
  onUpdatePaymentReceipt?: (customerId: string, paymentId: string, data: { amount: number; paymentMethod: string; note: string }) => void | Promise<void>;
  onDeletePaymentReceipt?: (customerId: string, paymentId: string) => void | Promise<void>;
  onPrintCustomerHistory?: (customerId: string, fromDate: string, toDate: string, filter?: 'all' | 'sales' | 'return') => void | Promise<void>;
  onSelectReturnInvoice?: (invoiceId: string) => void | Promise<void>;
  onOpenEditInvoice?: (invoice: any) => void | boolean | Promise<boolean | void>;
  onOpenEditReturn?: (returnDoc: any) => void | boolean | Promise<boolean | void>;
  onOpenInvoiceViewTab?: (invoice: PosDocumentState | CustomerLedgerEntry | { id: string; code?: string }) => void;
  onPrintInvoice?: (invoiceId: string) => void | Promise<void>;
  onShareZaloDocument?: (doc: PosDocumentState) => Promise<void> | void;
  onCopySelectedItems?: (doc: PosDocumentState, selectedItemCodes: string[]) => Promise<void> | void;
  onOpenPaymentReceipt?: (customer: Customer) => void;
  staffName?: string;
  storeCode?: string;
  tabs?: InvoiceTab[];
  activeTabId?: string;
  onSelectTab?: (id: string) => void;
  activeItemCount?: number;
  onOpenCustomerModal?: () => void;
  onOpenReturnInvoiceModal?: () => void;
  onOpenPaymentReceiptModal?: () => void;
};

const UNCATEGORIZED_GROUP = 'Chưa phân nhóm';

const getCachedCustomerSearch = createWeakSearchIndex<Customer>(
  (customer) => `${customer.code ?? ''} ${customer.name} ${customer.phone ?? ''}`
);

function formatMoneyInput(value: string | number): string {
  const digits = String(value).replace(/[^\d]/g, '');
  if (!digits) return '';
  return new Intl.NumberFormat('vi-VN').format(Number(digits));
}

export function DebtCollectionForm({ 
  customer, 
  currentDebt: propCurrentDebt, 
  onConfirm, 
  onCancel 
}: { 
  customer: Customer; 
  currentDebt?: number;
  onConfirm: (amount: number, method: string, note: string, shouldPrint: boolean) => Promise<void> | void; 
  onCancel: () => void;
}) {
  const currentDebt = propCurrentDebt ?? customer.debt;
  const [amount, setAmount] = useState(() => (currentDebt > 0 ? formatMoneyInput(currentDebt) : ''));
  const [method, setMethod] = useState('Tiền mặt');
  const [note, setNote] = useState('');
  const [shouldPrint, setShouldPrint] = useState(true);
  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleConfirm = async () => {
    const numericAmount = Number(String(amount).replace(/[^\d]/g, ''));
    if (!numericAmount || numericAmount <= 0) {
      setFormError('Số tiền thu phải lớn hơn 0.');
      return;
    }
    if (currentDebt <= 0 || numericAmount > currentDebt) {
      setFormError(`Số tiền thu không được vượt quá số nợ hiện tại (${formatCurrency(currentDebt)}).`);
      return;
    }

    setIsSubmitting(true);
    setFormError('');
    try {
      await onConfirm(numericAmount, method, note, shouldPrint);
    } catch (err: any) {
      setFormError(err.message || 'Lỗi khi ghi nhận thu nợ.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-4 space-y-4">
      <div className="flex items-center justify-between border-b border-teal-200 pb-2">
        <h4 className="font-bold text-teal-900 text-sm flex items-center gap-2">
          <span>Lập phiếu thu nợ: {customer.name} ({customer.code})</span>
        </h4>
        <span className="text-xs text-neutral-600 font-medium">
          Nợ hiện tại: <strong className="text-red-600 font-mono font-bold">{formatCurrency(currentDebt)}</strong>
        </span>
      </div>

      {formError && (
        <div className="rounded-lg bg-red-50 p-2.5 text-xs font-semibold text-red-600 border border-red-200">
          {formError}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-bold text-neutral-700 mb-1">Số tiền thu (₫) *</label>
          <input
            type="text"
            className="w-full h-9 rounded-lg border border-neutral-300 bg-white px-3 text-sm font-mono font-bold text-neutral-900 focus:border-teal-600 focus:outline-none"
            value={amount}
            onChange={(e) => setAmount(formatMoneyInput(e.target.value))}
            placeholder="0"
          />
        </div>
        <div>
          <label className="block text-xs font-bold text-neutral-700 mb-1">Phương thức *</label>
          <select
            className="w-full h-9 rounded-lg border border-neutral-300 bg-white px-3 text-sm font-semibold text-neutral-900 focus:border-teal-600 focus:outline-none"
            value={method}
            onChange={(e) => setMethod(e.target.value)}
          >
            <option value="Tiền mặt">Tiền mặt</option>
            <option value="Chuyển khoản">Chuyển khoản</option>
            <option value="Thẻ">Thẻ</option>
          </select>
        </div>
      </div>

      <div>
        <label className="block text-xs font-bold text-neutral-700 mb-1">Ghi chú</label>
        <input
          type="text"
          className="w-full h-9 rounded-lg border border-neutral-300 bg-white px-3 text-sm text-neutral-900 focus:border-teal-600 focus:outline-none"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Nhập ghi chú thu nợ (tùy chọn)..."
        />
      </div>

      <div className="flex items-center justify-between pt-2">
        <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-neutral-700">
          <input
            type="checkbox"
            checked={shouldPrint}
            onChange={(e) => setShouldPrint(e.target.checked)}
            className="h-4 w-4 rounded border-neutral-300 text-teal-600 focus:ring-teal-500"
          />
          <span>Tự động in phiếu thu sau khi lưu</span>
        </label>

        <div className="flex gap-2">
          <button
            type="button"
            className="h-8.5 px-3.5 rounded-lg border border-neutral-300 bg-white text-xs font-bold text-neutral-700 hover:bg-neutral-50"
            onClick={onCancel}
            disabled={isSubmitting}
          >
            Hủy
          </button>
          <button
            type="button"
            className="h-8.5 px-4 rounded-lg bg-teal-600 text-xs font-bold text-white hover:bg-teal-700 shadow-sm disabled:opacity-50"
            onClick={handleConfirm}
            disabled={isSubmitting}
          >
            {isSubmitting ? 'Đang lưu...' : 'Xác nhận thu nợ'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ==========================================
// MEMOIZED DESKTOP TABLE ROW
// ==========================================
interface CustomerDesktopRowProps {
  customer: Customer;
  financial: { receivableDebt: number; availableCredit: number; netBalance: number };
  netRevenue: number;
  isSelected: boolean;
  onSelect: (customer: Customer) => void;
}

function areCustomerRowPropsEqual(
  prev: CustomerDesktopRowProps,
  next: CustomerDesktopRowProps
): boolean {
  return (
    prev.isSelected === next.isSelected &&
    prev.customer.id === next.customer.id &&
    prev.customer.code === next.customer.code &&
    prev.customer.name === next.customer.name &&
    prev.customer.phone === next.customer.phone &&
    prev.customer.active === next.customer.active &&
    prev.customer.group === next.customer.group &&
    prev.netRevenue === next.netRevenue &&
    prev.financial.receivableDebt === next.financial.receivableDebt &&
    prev.financial.availableCredit === next.financial.availableCredit &&
    prev.financial.netBalance === next.financial.netBalance
  );
}

const CustomerDesktopRow = memo(function CustomerDesktopRow({
  customer,
  financial,
  netRevenue,
  isSelected,
  onSelect
}: CustomerDesktopRowProps) {
  return (
    <tr
      data-testid={`customer-row-${customer.id}`}
      className={`border-b border-black/[0.05] hover:bg-black/[0.02] transition-colors cursor-pointer min-h-[50px] ${
        isSelected ? 'bg-[#007AFF]/[0.06]' : ''
      }`}
      onClick={() => onSelect(customer)}
    >
      <td className="py-3 px-4 w-[140px]">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onSelect(customer);
          }}
          className="ios-press font-bold text-[#007AFF] hover:underline font-mono text-[13px] text-left cursor-pointer"
          title={customer.code}
        >
          {customer.code}
        </button>
      </td>
      <td className="py-3 px-3 min-w-[200px]">
        <div className="flex items-center gap-2">
          <span className="font-bold text-[#1C1C1E] text-[13.5px] uppercase truncate" title={customer.name}>
            {customer.name}
          </span>
          {customer.active === false && (
            <span className="shrink-0 rounded-[5px] bg-amber-500/10 px-2 py-0.5 text-[11px] font-bold text-[#B25000]">
              Ngừng HĐ
            </span>
          )}
        </div>
      </td>
      <td className="py-3 px-3 text-[#636366] font-mono text-[12.5px] font-semibold w-[150px] truncate" title={customer.phone || ''}>
        {customer.phone || ''}
      </td>
      <td className="py-3 px-3 text-right w-[170px]" data-testid={`customer-financial-${customer.id}`}>
        {financial.receivableDebt > 0 ? (
          <span className="inline-flex items-center px-2 py-0.5 rounded-[5px] bg-[#FF3B30]/[0.12] text-red-600 text-[#D70015] font-extrabold text-[13px] num-display tabular-nums">
            {formatCurrency(financial.receivableDebt)}
          </span>
        ) : financial.availableCredit > 0 ? (
          <span className="inline-flex items-center px-2 py-0.5 rounded-[5px] bg-[#34C759]/[0.12] text-emerald-600 text-[#248A3D] font-extrabold text-[13px] num-display tabular-nums">
            {formatCurrency(financial.availableCredit)}
          </span>
        ) : (
          <span className="num-display font-medium text-[#8E8E93]">0</span>
        )}
      </td>
      <td className="py-3 pr-4 pl-3 text-right num-display font-bold text-[#1C1C1E] text-[13.5px] tabular-nums w-[160px] whitespace-nowrap">
        {formatCurrency(netRevenue)}
      </td>
    </tr>
  );
}, areCustomerRowPropsEqual);

// ==========================================
// MEMOIZED MOBILE CARD
// ==========================================
interface CustomerMobileCardProps {
  customer: Customer;
  financial: { receivableDebt: number; availableCredit: number; netBalance: number };
  netRevenue: number;
  isSelected: boolean;
  onSelect: (customer: Customer) => void;
}

function areCustomerMobilePropsEqual(
  prev: CustomerMobileCardProps,
  next: CustomerMobileCardProps
): boolean {
  return (
    prev.isSelected === next.isSelected &&
    prev.customer.id === next.customer.id &&
    prev.customer.code === next.customer.code &&
    prev.customer.name === next.customer.name &&
    prev.customer.phone === next.customer.phone &&
    prev.customer.active === next.customer.active &&
    prev.customer.group === next.customer.group &&
    prev.netRevenue === next.netRevenue &&
    prev.financial.receivableDebt === next.financial.receivableDebt &&
    prev.financial.availableCredit === next.financial.availableCredit &&
    prev.financial.netBalance === next.financial.netBalance
  );
}

const CustomerMobileCard = memo(function CustomerMobileCard({
  customer,
  financial,
  netRevenue,
  isSelected,
  onSelect
}: CustomerMobileCardProps) {
  return (
    <div
      data-testid={`customer-row-${customer.id}`}
      className={`ios-mobile-card px-3.5 py-2.5 space-y-1.5 cursor-pointer transition active:bg-black/[0.03] select-none ${
        isSelected ? 'border-[#007AFF] bg-[#007AFF]/[0.04]' : ''
      }`}
      onClick={() => onSelect(customer)}
    >
      {/* Row 1: Name + Status */}
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold text-[14.5px] text-[#1C1C1E] leading-snug truncate">
          {customer.name}
        </span>
        {customer.active === false ? (
          <span className="rounded-full px-2 py-0.5 text-[11px] font-semibold bg-[#FF9500]/[0.14] text-[#B25000] shrink-0">
            Ngừng HĐ
          </span>
        ) : (
          <span className="rounded-full px-2 py-0.5 text-[11px] font-semibold bg-[#34C759]/[0.14] text-[#248A3D] shrink-0">
            Đang HĐ
          </span>
        )}
      </div>

      {/* Row 2: Code, Phone & Financials */}
      <div className="flex items-center justify-between gap-2 text-[12.5px]" data-testid={`customer-financial-${customer.id}`}>
        <div className="flex items-center gap-1.5 text-[12px] text-[#6E6E73] font-mono truncate">
          <span className="text-[#007AFF] font-semibold">{customer.code}</span>
          {customer.phone && (
            <>
              <span>•</span>
              <span className="text-[#3C3C43]">{customer.phone}</span>
            </>
          )}
        </div>

        <div className="shrink-0 text-right">
          {financial.receivableDebt > 0 ? (
            <div className="text-[12.5px] num-display">
              <span className="text-[#6E6E73] text-[11.5px]">Nợ: </span>
              <strong className="text-[#D70015] font-bold">
                {formatCurrency(financial.receivableDebt)} ₫
              </strong>
            </div>
          ) : (
            <div className="text-[12.5px] num-display">
              <span className="text-[#6E6E73] text-[11.5px]">Bán: </span>
              <span className="text-[#1C1C1E] font-semibold">
                {formatCurrency(netRevenue)} ₫
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}, areCustomerMobilePropsEqual);

// ==========================================
// MEMOIZED CUSTOMER FILTER POPOVER
// ==========================================
interface CustomerFilterPopoverProps {
  isOpen: boolean;
  onClose: () => void;
  popoverRef: React.RefObject<HTMLDivElement>;
  selectedGroupsCount: number;
  onOpenGroupModal: () => void;
  statusFilter: 'all' | 'active' | 'inactive';
  onStatusFilterChange: (status: 'all' | 'active' | 'inactive') => void;
  minDebt: string;
  onMinDebtChange: (val: string) => void;
  maxDebt: string;
  onMaxDebtChange: (val: string) => void;
  dateFilter: 'all' | 'custom';
  onDateFilterChange: (df: 'all' | 'custom') => void;
  startDate: string;
  onStartDateChange: (val: string) => void;
  endDate: string;
  onEndDateChange: (val: string) => void;
  onResetFilters: () => void;
}

const CustomerFilterPopover = memo(function CustomerFilterPopover({
  isOpen,
  onClose,
  popoverRef,
  selectedGroupsCount,
  onOpenGroupModal,
  statusFilter,
  onStatusFilterChange,
  minDebt,
  onMinDebtChange,
  maxDebt,
  onMaxDebtChange,
  dateFilter,
  onDateFilterChange,
  startDate,
  onStartDateChange,
  endDate,
  onEndDateChange,
  onResetFilters
}: CustomerFilterPopoverProps) {
  if (!isOpen) return null;

  return (
    <div
      ref={popoverRef}
      className="absolute top-[38px] left-0 z-50 w-[320px] max-w-[calc(100vw-32px)] rounded-[22px] p-3.5 space-y-3 bg-white/95 backdrop-blur-2xl border border-black/[0.08] shadow-2xl animate-in fade-in zoom-in-95 duration-150"
    >
      {/* Header Popover */}
      <div className="flex items-center justify-between pb-1.5 border-b border-black/[0.06]">
        <div className="flex items-center gap-1.5">
          <span className="w-6 h-6 rounded-[7px] bg-[#007AFF]/[0.12] text-[#007AFF] flex items-center justify-center">
            <FiSliders className="w-3.5 h-3.5 text-[#007AFF]" />
          </span>
          <span className="font-bold text-[13.5px] text-[#1C1C1E] tracking-tight">Bộ lọc khách hàng</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="ios-press w-6 h-6 rounded-full bg-[#767680]/[0.12] hover:bg-[#767680]/[0.2] text-[#636366] text-xs font-bold flex items-center justify-center cursor-pointer"
        >
          ✕
        </button>
      </div>

      {/* Khối 1: Nhóm khách */}
      <div className="space-y-1">
        <label className="text-[10px] font-bold uppercase tracking-wider text-[#8E8E93] pl-0.5">NHÓM KHÁCH</label>
        <button
          type="button"
          onClick={onOpenGroupModal}
          className="w-full h-[32px] px-3 rounded-[9px] bg-[#767680]/[0.08] hover:bg-[#767680]/[0.14] text-[#1C1C1E] font-semibold text-[12px] flex items-center justify-between cursor-pointer transition"
        >
          <span>{selectedGroupsCount > 0 ? `Đã chọn (${selectedGroupsCount}) nhóm` : 'Tất cả các nhóm'}</span>
          <span className="text-[#8E8E93] text-xs">►</span>
        </button>
      </div>

      {/* Khối 2: Trạng thái hoạt động */}
      <div className="space-y-1">
        <label className="text-[10px] font-bold uppercase tracking-wider text-[#8E8E93] pl-0.5">TRẠNG THÁI HOẠT ĐỘNG</label>
        <div className="grid grid-cols-3 gap-1 p-0.5 rounded-[9px] bg-[#767680]/[0.1] text-[11px] font-bold">
          <button
            type="button"
            aria-label="Tất cả"
            onClick={() => onStatusFilterChange('all')}
            className={`py-1.5 rounded-[7px] cursor-pointer transition ${
              statusFilter === 'all' ? 'bg-white text-[#007AFF] shadow-sm' : 'text-[#636366]'
            }`}
          >
            Tất cả
          </button>
          <button
            type="button"
            aria-label="Đang hoạt động"
            onClick={() => onStatusFilterChange('active')}
            className={`py-1.5 rounded-[7px] cursor-pointer transition ${
              statusFilter === 'active' ? 'bg-white text-[#007AFF] shadow-sm' : 'text-[#636366]'
            }`}
          >
            Đang HĐ
          </button>
          <button
            type="button"
            aria-label="Ngừng hoạt động"
            onClick={() => onStatusFilterChange('inactive')}
            className={`py-1.5 rounded-[7px] cursor-pointer transition ${
              statusFilter === 'inactive' ? 'bg-white text-[#007AFF] shadow-sm' : 'text-[#636366]'
            }`}
          >
            Ngừng HĐ
          </button>
        </div>
      </div>

      {/* Khối 3: Khoảng nợ phải thu */}
      <div className="space-y-1">
        <label className="text-[10px] font-bold uppercase tracking-wider text-[#8E8E93] pl-0.5">NỢ PHẢI THU (₫)</label>
        <div className="rounded-[12px] overflow-hidden divide-y divide-black/[0.05] bg-[#F2F2F7] border border-black/[0.06]">
          <div className="flex items-center justify-between px-3 py-1.5 bg-white/70">
            <span className="text-[11.5px] text-[#636366] font-medium">Từ nợ:</span>
            <input
              type="number"
              value={minDebt}
              onChange={(e) => onMinDebtChange(e.target.value)}
              placeholder="0"
              className="bg-transparent text-[12px] font-bold text-[#1C1C1E] tabular-nums text-right focus:outline-none cursor-pointer w-28"
            />
          </div>
          <div className="flex items-center justify-between px-3 py-1.5 bg-white/70">
            <span className="text-[11.5px] text-[#636366] font-medium">Đến nợ:</span>
            <input
              type="number"
              value={maxDebt}
              onChange={(e) => onMaxDebtChange(e.target.value)}
              placeholder="Tối đa"
              className="bg-transparent text-[12px] font-bold text-[#1C1C1E] tabular-nums text-right focus:outline-none cursor-pointer w-28"
            />
          </div>
        </div>
      </div>

      {/* Khối 4: Ngày tạo / Giao dịch */}
      <div className="space-y-1">
        <label className="text-[10px] font-bold uppercase tracking-wider text-[#8E8E93] pl-0.5">NGÀY TẠO / GIAO DỊCH</label>
        <div className="rounded-[12px] overflow-hidden bg-[#F2F2F7] border border-black/[0.06] p-2 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label className="flex items-center gap-1.5 text-[11.5px] font-medium text-[#1C1C1E] cursor-pointer">
              <input
                type="radio"
                name="customerDateFilterRadio"
                checked={dateFilter === 'all'}
                onChange={() => onDateFilterChange('all')}
                className="accent-[#007AFF]"
              />
              <span>Toàn thời gian</span>
            </label>
            <label className="flex items-center gap-1.5 text-[11.5px] font-medium text-[#1C1C1E] cursor-pointer">
              <input
                type="radio"
                name="customerDateFilterRadio"
                checked={dateFilter === 'custom'}
                onChange={() => onDateFilterChange('custom')}
                className="accent-[#007AFF]"
              />
              <span>Tùy chỉnh</span>
            </label>
          </div>
          {dateFilter === 'custom' && (
            <div className="pt-1 space-y-1 border-t border-black/[0.05]">
              <div className="flex items-center justify-between text-[11px] text-[#636366]">
                <span>Từ:</span>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => onStartDateChange(e.target.value)}
                  className="h-7 px-2 rounded-[6px] bg-white border border-black/[0.1] text-[11.5px] font-semibold text-[#1C1C1E] focus:outline-none focus:border-[#007AFF]"
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-[#636366]">
                <span>Đến:</span>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => onEndDateChange(e.target.value)}
                  className="h-7 px-2 rounded-[6px] bg-white border border-black/[0.1] text-[11.5px] font-semibold text-[#1C1C1E] focus:outline-none focus:border-[#007AFF]"
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Khối 5: Thao tác */}
      <div className="flex items-center justify-between pt-1 gap-2 border-t border-black/[0.05]">
        <button
          type="button"
          onClick={onResetFilters}
          className="ios-press px-2.5 py-1.5 rounded-[8px] text-[11.5px] font-semibold text-[#8E8E93] hover:text-[#1C1C1E] cursor-pointer"
        >
          Thiết lập lại
        </button>
        <button
          type="button"
          onClick={onClose}
          className="ios-press px-3.5 py-1.5 rounded-[8px] bg-[#007AFF] hover:bg-[#0056B3] text-white text-[12px] font-bold shadow-sm cursor-pointer"
        >
          Áp dụng
        </button>
      </div>
    </div>
  );
});

// ==========================================
// MEMOIZED CUSTOMER GROUP FILTER MODAL
// ==========================================
interface CustomerGroupFilterModalProps {
  isOpen: boolean;
  onClose: () => void;
  groupOptions: { name: string; count: number }[];
  selectedGroups: Set<string>;
  onToggleGroup: (groupName: string) => void;
  onSelectAllGroups: () => void;
  onCreateGroup: (name: string) => void;
  onDeleteSelectedGroups: () => void;
  canDeleteSelected: boolean;
  isDeletingGroups: boolean;
  totalCustomerCount: number;
}

const CustomerGroupFilterModal = memo(function CustomerGroupFilterModal({
  isOpen,
  onClose,
  groupOptions,
  selectedGroups,
  onToggleGroup,
  onSelectAllGroups,
  onCreateGroup,
  onDeleteSelectedGroups,
  canDeleteSelected,
  isDeletingGroups,
  totalCustomerCount
}: CustomerGroupFilterModalProps) {
  const [groupSearch, setGroupSearch] = useState('');
  const [isCreatingGroup, setCreatingGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');

  const handleClose = useCallback(() => {
    setGroupSearch('');
    setCreatingGroup(false);
    setNewGroupName('');
    onClose();
  }, [onClose]);

  const handleCreate = useCallback(() => {
    const trimmed = newGroupName.trim();
    if (!trimmed) return;
    onCreateGroup(trimmed);
    setNewGroupName('');
    setCreatingGroup(false);
    setGroupSearch('');
  }, [newGroupName, onCreateGroup]);

  const filteredGroupOptions = useMemo(() => {
    const q = normalizeSearchText(groupSearch);
    if (!q) return groupOptions;
    return groupOptions.filter((g) => normalizeSearchText(g.name).includes(q));
  }, [groupOptions, groupSearch]);

  const showAllOption = useMemo(() => {
    if (!groupSearch.trim()) return true;
    return normalizeSearchText('Tất cả').includes(normalizeSearchText(groupSearch));
  }, [groupSearch]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center p-3 bg-black/40 backdrop-blur-sm select-none"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Lọc theo nhóm khách"
        className="animate-spring ipados-filter-modal w-full max-w-[360px] rounded-[24px] overflow-hidden flex flex-col bg-white"
      >
        {/* 1. HEADER CHÍNH: TIÊU ĐỀ & NÚT ĐÓNG */}
        <header className="h-[52px] px-4 border-b border-black/[0.06] flex items-center justify-between shrink-0 bg-white">
          <h2 className="font-bold text-[15.5px] text-[#1C1C1E] tracking-tight">
            Lọc theo nhóm khách
          </h2>
          <button
            type="button"
            aria-label="×"
            onClick={handleClose}
            className="btn-press ios-press w-7 h-7 rounded-full bg-[#F2F2F7] hover:bg-[#E5E5EA] text-[#636366] flex items-center justify-center font-bold text-xs cursor-pointer"
          >
            ✕
          </button>
        </header>

        {/* 2. THANH TÌM KIẾM SPOTLIGHT CHUẨN APPLE */}
        <div className="p-3 border-b border-black/[0.05] bg-white">
          <div className="relative">
            <FiSearch className="w-4 h-4 text-[#8E8E93] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              id="searchCustomerGroupInput"
              value={groupSearch}
              onChange={(e) => setGroupSearch(e.target.value)}
              placeholder="Tìm nhóm khách..."
              className="w-full h-[34px] pl-9 pr-7 rounded-[10px] bg-[#F2F2F7] focus:bg-white border border-transparent focus:border-[#007AFF] text-[13px] text-[#1C1C1E] placeholder:text-[#8E8E93] focus:outline-none transition-all"
              autoFocus
            />
            {groupSearch && (
              <button
                type="button"
                aria-label="Xóa tìm nhóm khách"
                onClick={() => setGroupSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-[#8E8E93]/30 hover:bg-[#8E8E93]/50 text-[#1C1C1E] text-[10px] font-bold flex items-center justify-center cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>
        </div>

        {/* 3. DANH SÁCH NHÓM KHÁCH */}
        <div
          className="p-2 overflow-y-auto max-h-[320px] space-y-0.5 custom-scrollbar"
          id="customerGroupListContainer"
        >
          {showAllOption && (
            <label
              className={`btn-press ios-press px-3 py-2.5 rounded-[12px] flex items-center justify-between cursor-pointer transition-colors ${
                selectedGroups.size === 0
                  ? 'bg-[#007AFF]/[0.08]'
                  : 'hover:bg-black/[0.03]'
              }`}
            >
              <input
                type="checkbox"
                className="sr-only"
                checked={selectedGroups.size === 0}
                onChange={onSelectAllGroups}
                aria-label={`Tất cả (${totalCustomerCount})`}
              />
              <div className="flex items-center gap-2 min-w-0 pr-2">
                <span
                  className={`text-[13px] truncate ${
                    selectedGroups.size === 0
                      ? 'font-bold text-[#007AFF]'
                      : 'font-medium text-[#1C1C1E]'
                  }`}
                >
                  Tất cả
                </span>
                <span className="sr-only">Tất cả ({totalCustomerCount})</span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span
                  className={`px-2 py-0.5 rounded-full font-semibold text-[11px] tabular-nums ${
                    selectedGroups.size === 0
                      ? 'bg-[#007AFF]/15 text-[#007AFF]'
                      : 'bg-black/[0.05] text-[#636366]'
                  }`}
                >
                  {totalCustomerCount}
                </span>

                <div className="w-4 flex items-center justify-center">
                  {selectedGroups.size === 0 && (
                    <span className="text-[#007AFF] font-bold text-[14px]">✓</span>
                  )}
                </div>
              </div>
            </label>
          )}

          {filteredGroupOptions.map((group) => {
            const isSelected = selectedGroups.has(group.name);
            return (
              <label
                key={group.name}
                className={`btn-press ios-press px-3 py-2.5 rounded-[12px] flex items-center justify-between cursor-pointer transition-colors ${
                  isSelected
                    ? 'bg-[#007AFF]/[0.08]'
                    : 'hover:bg-black/[0.03]'
                }`}
              >
                <input
                  type="checkbox"
                  className="sr-only"
                  checked={isSelected}
                  onChange={() => onToggleGroup(group.name)}
                  aria-label={`${group.name} (${group.count})`}
                />
                <div className="flex items-center gap-2 min-w-0 pr-2">
                  <span
                    className={`text-[13px] truncate ${
                      isSelected
                        ? 'font-bold text-[#007AFF]'
                        : 'font-medium text-[#1C1C1E]'
                    }`}
                  >
                    {group.name}
                  </span>
                  <span className="sr-only">{group.name} ({group.count})</span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={`px-2 py-0.5 rounded-full font-semibold text-[11px] tabular-nums ${
                      isSelected
                        ? 'bg-[#007AFF]/15 text-[#007AFF]'
                        : 'bg-black/[0.05] text-[#636366]'
                    }`}
                  >
                    {group.count}
                  </span>

                  <div className="w-4 flex items-center justify-center">
                    {isSelected && (
                      <span className="text-[#007AFF] font-bold text-[14px]">✓</span>
                    )}
                  </div>
                </div>
              </label>
            );
          })}

          {!showAllOption && filteredGroupOptions.length === 0 && (
            <div className="py-8 text-center text-[#8E8E93] text-[12.5px]">
              Không tìm thấy nhóm khách phù hợp.
            </div>
          )}
        </div>

        {/* 4. FOOTER: NÚT THÊM NHÓM MỚI & NÚT XÓA TÁCH BẠCH */}
        {isCreatingGroup ? (
          <div className="p-3 bg-[#F9F9FB] border-t border-black/[0.06] flex flex-col gap-2 shrink-0">
            <input
              type="text"
              placeholder="Nhập tên nhóm..."
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleCreate();
                if (e.key === 'Escape') {
                  setCreatingGroup(false);
                  setNewGroupName('');
                }
              }}
              className="w-full h-[34px] px-3 rounded-[10px] bg-white border border-black/[0.12] focus:border-[#007AFF] text-[13px] text-[#1C1C1E] outline-none"
              autoFocus
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleCreate}
                className="ios-press btn-press flex-1 h-[34px] rounded-[10px] bg-[#007AFF] hover:bg-[#0056B3] text-white text-[12.5px] font-bold cursor-pointer"
              >
                Lưu
              </button>
              <button
                type="button"
                onClick={() => {
                  setCreatingGroup(false);
                  setNewGroupName('');
                }}
                className="ios-press btn-press flex-1 h-[34px] rounded-[10px] bg-white border border-black/[0.08] hover:bg-black/[0.03] text-[#1C1C1E] text-[12.5px] font-semibold cursor-pointer"
              >
                Hủy
              </button>
            </div>
          </div>
        ) : (
          <footer className="p-3 bg-[#F9F9FB] border-t border-black/[0.06] flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setCreatingGroup(true)}
              className="btn-press ios-press flex-1 h-[38px] rounded-[11px] bg-white hover:bg-black/[0.02] border border-[#007AFF]/40 text-[#007AFF] font-bold text-[13px] shadow-sm flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <span>+</span>
              <span>Thêm nhóm mới</span>
            </button>

            <button
              type="button"
              onClick={onDeleteSelectedGroups}
              id="btnDeleteCustomerGroup"
              title="Xóa nhóm khách đang chọn"
              aria-label="Xóa nhóm khách"
              disabled={isDeletingGroups || !canDeleteSelected}
              className={`btn-press ios-press w-[38px] h-[38px] rounded-[11px] bg-white border border-rose-200 text-[#FF3B30] hover:bg-rose-50 flex items-center justify-center shrink-0 shadow-sm cursor-pointer ${
                canDeleteSelected ? '' : 'opacity-40 pointer-events-none'
              }`}
            >
              <FiTrash2 className="w-4 h-4" />
            </button>
          </footer>
        )}
      </div>
    </div>
  );
});

// ==========================================
// MAIN CUSTOMERS PAGE COMPONENT
// ==========================================
export function CustomersPage(props: CustomersPageProps) {
  const {
    customers,
    ledgerByCustomerId,
    netRevenueByCustomerId,
    isSubmittingCustomer = false,
    onCreateCustomer,
    onUpdateCustomer,
    onLoadCustomerLedger,
    onReceivePayment,
    onPrintPaymentReceipt,
    onPrintCustomerHistory,
    onSelectReturnInvoice,
    onOpenEditInvoice,
    onOpenEditReturn,
    onOpenInvoiceViewTab,
    onPrintInvoice,
    onDeleteCustomer,
    onDeletePaymentReceipt,
    onDeactivateCustomer,
    onActivateCustomer
  } = props;

  const [isFilterPopoverOpen, setFilterPopoverOpen] = useState(false);
  const filterPopoverRef = useRef<HTMLDivElement>(null);
  const filterBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        isFilterPopoverOpen &&
        filterPopoverRef.current &&
        !filterPopoverRef.current.contains(event.target as Node) &&
        filterBtnRef.current &&
        !filterBtnRef.current.contains(event.target as Node)
      ) {
        setFilterPopoverOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [isFilterPopoverOpen]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setGroupModalOpen(false);
        setFilterPopoverOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const isMobile = useIsMobile();
  const [isCustomerModalOpen, setCustomerModalOpen] = useState(false);
  const [isImportModalOpen, setImportModalOpen] = useState(false);

  // Selected customer for modal sheet (replaces inline expanded dropdown)
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [selectedMobileCustomer, setSelectedMobileCustomer] = useState<Customer | null>(null);
  const [expandedCustomerId, setExpandedCustomerId] = useState<string | null>(null);

  // Quick debt filter chip: ALL | DEBT | CLEAR (from khachhang.html)
  const [debtFilterChip, setDebtFilterChip] = useState<'ALL' | 'DEBT' | 'CLEAR'>('ALL');

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('active');
  const [minDebt, setMinDebt] = useState('');
  const [maxDebt, setMaxDebt] = useState('');
  const [customerGroup, setCustomerGroup] = useState('all');
  const [dateFilter, setDateFilter] = useState<'all' | 'custom'>('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [toolbarMessage, setToolbarMessage] = useState('');

  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
  const [isPrintingHistory, setIsPrintingHistory] = useState(false);
  const [printError, setPrintError] = useState('');
  const [historyFilter, setHistoryFilter] = useState<'all' | 'sales' | 'return'>('all');

  const [selectedHistoryEntry, setSelectedHistoryEntry] = useState<CustomerLedgerEntry | null>(null);
  const [detailDoc, setDetailDoc] = useState<PosDocumentState | null>(null);
  const [isLoadingDoc, setIsLoadingDoc] = useState(false);
  const [docLoadError, setDocLoadError] = useState('');

  const [customerToDelete, setCustomerToDelete] = useState<Customer | null>(null);
  const [statementCustomer, setStatementCustomer] = useState<Customer | null>(null);
  const [deletingCustomerId, setDeletingCustomerId] = useState<string | null>(null);
  const [customerDeleteError, setCustomerDeleteError] = useState<string>('');
  const [deactivatingCustomer, setDeactivatingCustomer] = useState<Customer | null>(null);
  const [isTogglingStatus, setIsTogglingStatus] = useState(false);
  const [deactivateError, setDeactivateError] = useState('');

  // Handle opening customer modal sheet with deduplicated ledger fetch
  const handleOpenCustomerModal = useCallback((customer: Customer) => {
    setSelectedCustomer(customer);
    setExpandedCustomerId(customer.id);
    // Only fetch ledger if not already cached in memory
    if (!ledgerByCustomerId?.[customer.id]) {
      void onLoadCustomerLedger(customer.id);
    }
  }, [ledgerByCustomerId, onLoadCustomerLedger]);

  const handleCloseCustomerModal = useCallback(() => {
    setSelectedCustomer(null);
  }, []);

  const handleDeactivate = async (customer: Customer) => {
    setIsTogglingStatus(true);
    setDeactivateError('');
    try {
      if (onDeactivateCustomer) {
        await onDeactivateCustomer(customer.id);
      } else if (onUpdateCustomer) {
        await onUpdateCustomer(customer.id, { active: false });
      }
      setCustomerToDelete(null);
      setCustomerDeleteError('');
      setToolbarMessage(`Đã chuyển khách hàng ${customer.name} (${customer.code}) sang trạng thái Ngừng hoạt động.`);
    } catch (error: any) {
      setDeactivateError(error?.message || 'Không thể ngừng hoạt động khách hàng.');
    } finally {
      setIsTogglingStatus(false);
    }
  };

  const handleActivate = async (customer: Customer) => {
    setIsTogglingStatus(true);
    try {
      if (onActivateCustomer) {
        await onActivateCustomer(customer.id);
      } else if (onUpdateCustomer) {
        await onUpdateCustomer(customer.id, { active: true });
      }
      setToolbarMessage(`Đã kích hoạt lại khách hàng ${customer.name} (${customer.code}).`);
    } catch (error: any) {
      globalToast.error(error?.message || 'Không thể kích hoạt lại khách hàng.');
    } finally {
      setIsTogglingStatus(false);
    }
  };

  const handleConfirmDeleteCustomer = async () => {
    if (!customerToDelete || !onDeleteCustomer) return;
    setDeletingCustomerId(customerToDelete.id);
    setCustomerDeleteError('');
    try {
      await onDeleteCustomer(customerToDelete.id);
      if (selectedCustomer?.id === customerToDelete.id) {
        setSelectedCustomer(null);
      }
      if (expandedCustomerId === customerToDelete.id) {
        setExpandedCustomerId(null);
      }
      setToolbarMessage(`Đã xóa khách hàng ${customerToDelete.name} (${customerToDelete.code}).`);
      setCustomerToDelete(null);
    } catch (error: any) {
      const msg = error instanceof Error ? error.message : 'Không thể xóa khách hàng.';
      if (msg.includes('CUSTOMER_HAS_DEBT') || msg.toLowerCase().includes('công nợ')) {
        setCustomerDeleteError('Không thể xóa khách hàng còn công nợ.');
      } else if (msg.includes('CUSTOMER_HAS_DOCUMENTS') || msg.toLowerCase().includes('hóa đơn')) {
        setCustomerDeleteError('Không thể xóa khách hàng đã phát sinh hóa đơn, chứng từ.');
      } else if (msg.includes('CUSTOMER_DEFAULT_IMMUTABLE') || msg.toLowerCase().includes('mặc định')) {
        setCustomerDeleteError('Khách hàng mặc định không thể xóa.');
      } else {
        setCustomerDeleteError(msg);
      }
    } finally {
      setDeletingCustomerId(null);
    }
  };

  useEffect(() => {
    if (!selectedHistoryEntry) {
      setDetailDoc(null);
      setDocLoadError('');
      return;
    }
    let isCurrent = true;
    setIsLoadingDoc(true);
    setDocLoadError('');
    getPosDocument(selectedHistoryEntry.id)
      .then((doc) => {
        if (!isCurrent) return;
        setDetailDoc(doc);
      })
      .catch((err) => {
        if (!isCurrent) return;
        setDocLoadError(err instanceof Error ? err.message : 'Không thể tải chi tiết chứng từ');
      })
      .finally(() => {
        if (isCurrent) setIsLoadingDoc(false);
      });

    return () => {
      isCurrent = false;
    };
  }, [selectedHistoryEntry]);

  const [customGroupNames, setCustomGroupNames] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('customers_custom_groups');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('customers_custom_groups', JSON.stringify(customGroupNames));
    } catch {
      // ignore
    }
  }, [customGroupNames]);

  const groupOptions = useMemo(() => {
    const counts = new Map<string, number>();
    customers.forEach((customer) => {
      const groupName = customer.group?.trim() || UNCATEGORIZED_GROUP;
      counts.set(groupName, (counts.get(groupName) ?? 0) + 1);
    });

    customGroupNames.forEach((groupName) => {
      if (!counts.has(groupName)) {
        counts.set(groupName, 0);
      }
    });

    return Array.from(counts.entries())
      .filter(([name]) => name !== UNCATEGORIZED_GROUP)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  }, [customers, customGroupNames]);

  const [isGroupModalOpen, setGroupModalOpen] = useState(false);
  const [selectedGroups, setSelectedGroups] = useState<Set<string>>(() => new Set());
  const [isDeletingGroups, setIsDeletingGroups] = useState(false);

  const deletableSelectedGroups = useMemo(
    () => Array.from(selectedGroups).filter((c) => c !== UNCATEGORIZED_GROUP),
    [selectedGroups]
  );
  const canDeleteSelected = deletableSelectedGroups.length > 0;

  const handleToggleGroup = useCallback((groupName: string) => {
    setSelectedGroups((current) => {
      const next = new Set(current);
      if (next.has(groupName)) next.delete(groupName);
      else next.add(groupName);
      return next;
    });
  }, []);

  const handleSelectAllGroups = useCallback(() => {
    setSelectedGroups(new Set());
  }, []);

  const handleCreateGroup = useCallback((trimmed: string) => {
    const existing = groupOptions.find(
      (group) => normalizeSearchText(group.name) === normalizeSearchText(trimmed)
    );
    const groupName = existing?.name ?? trimmed;
    if (!existing) {
      setCustomGroupNames((current) =>
        current.some((name) => normalizeSearchText(name) === normalizeSearchText(trimmed))
          ? current
          : [...current, trimmed]
      );
    }

    setSelectedGroups((current) => new Set([...current, groupName]));
  }, [groupOptions]);

  const handleDeleteSelectedGroups = useCallback(async () => {
    if (!canDeleteSelected) return;
    const confirmMessage =
      deletableSelectedGroups.length === 1
        ? `Bạn có chắc chắn muốn xóa nhóm "${deletableSelectedGroups[0]}"?`
        : `Bạn có chắc chắn muốn xóa ${deletableSelectedGroups.length} nhóm khách đã chọn?`;

    const confirmed = await confirmAction({
      title: 'Xóa nhóm khách hàng',
      message: confirmMessage,
      confirmLabel: 'Xóa nhóm',
      cancelLabel: 'Hủy',
      tone: 'danger'
    });
    if (!confirmed) return;

    setIsDeletingGroups(true);
    try {
      const toDeleteSet = new Set(deletableSelectedGroups);
      setCustomGroupNames((current) => current.filter((name) => !toDeleteSet.has(name)));

      const affectedCustomers = customers.filter(
        (c) => c.group && toDeleteSet.has(c.group.trim())
      );
      if (affectedCustomers.length > 0 && onUpdateCustomer) {
        await Promise.all(
          affectedCustomers.map((c) =>
            onUpdateCustomer(c.id, { group: '' })
          )
        );
      }

      setSelectedGroups((current) => {
        const next = new Set(current);
        deletableSelectedGroups.forEach((name) => next.delete(name));
        return next;
      });

      globalToast.success(
        deletableSelectedGroups.length === 1
          ? `Đã xóa nhóm "${deletableSelectedGroups[0]}"`
          : `Đã xóa ${deletableSelectedGroups.length} nhóm khách`
      );
    } catch (error) {
      console.error('Failed to delete customer groups', error);
      globalToast.error('Lỗi khi xóa nhóm khách');
    } finally {
      setIsDeletingGroups(false);
    }
  }, [canDeleteSelected, deletableSelectedGroups, customers, onUpdateCustomer]);

  const fallbackFinancial = useMemo(
    () => ({ receivableDebt: 0, availableCredit: 0, netBalance: 0 }),
    []
  );

  const customerFinancialMap = useMemo(() => {
    const map = new Map<string, { receivableDebt: number; availableCredit: number; netBalance: number }>();
    for (const c of customers) {
      const ledger = ledgerByCustomerId?.[c.id];
      map.set(c.id, getCustomerFinancialDisplay(c, ledger));
    }
    return map;
  }, [customers, ledgerByCustomerId]);

  const deferredQuery = useDeferredValue(query);
  const [mobileVisibleCount, setMobileVisibleCount] = useState(40);

  // Filtered customers with fast memoization + WeakMap search cache
  const filteredCustomers = useMemo(() => {
    const normalizedQuery = normalizeSearchText(deferredQuery);
    const byQuery = !normalizedQuery
      ? customers
      : customers.filter((customer) => getCachedCustomerSearch(customer).includes(normalizedQuery));

    return byQuery.filter((customer) => {
      const financial = customerFinancialMap.get(customer.id) ?? fallbackFinancial;

      // 1. Quick Debt Filter chip (khachhang.html)
      if (debtFilterChip === 'DEBT' && financial.receivableDebt <= 0) {
        return false;
      }
      if (debtFilterChip === 'CLEAR' && financial.receivableDebt > 0) {
        return false;
      }

      // 2. Status filter
      if (statusFilter === 'active' && customer.active === false) {
        return false;
      }
      if (statusFilter === 'inactive' && customer.active !== false) {
        return false;
      }

      // 3. Min/Max Debt filter
      if (minDebt !== '') {
        const min = Number(minDebt);
        if (!Number.isNaN(min) && financial.receivableDebt < min) {
          return false;
        }
      }
      if (maxDebt !== '') {
        const max = Number(maxDebt);
        if (!Number.isNaN(max) && financial.receivableDebt > max) {
          return false;
        }
      }

      // 4. Customer group filter
      if (selectedGroups.size > 0) {
        const groupName = customer.group?.trim() || UNCATEGORIZED_GROUP;
        if (!selectedGroups.has(groupName)) {
          return false;
        }
      } else if (customerGroup !== 'all') {
        const groupName = customer.group?.trim() || UNCATEGORIZED_GROUP;
        if (groupName !== customerGroup) {
          return false;
        }
      }

      // 5. Date filter
      if (dateFilter === 'custom') {
        const createdTimestamp = parseDateTimestamp(customer.createdAt);
        if (startDate) {
          const startBound = parseLocalDateBoundary(startDate, false);
          if (startBound && createdTimestamp < startBound) {
            return false;
          }
        }
        if (endDate) {
          const endBound = parseLocalDateBoundary(endDate, true);
          if (endBound && createdTimestamp > endBound) {
            return false;
          }
        }
      }

      return true;
    });
  }, [
    customers,
    deferredQuery,
    customerFinancialMap,
    fallbackFinancial,
    debtFilterChip,
    statusFilter,
    minDebt,
    maxDebt,
    selectedGroups,
    customerGroup,
    dateFilter,
    startDate,
    endDate
  ]);

  // Statistics for Quick Debt Filter Chips & Summary Footer
  const { allDebtCount, hasDebtCount, clearDebtCount, sumDebt, sumSpent } = useMemo(() => {
    let debtCount = 0;
    let clearCount = 0;
    let totalDebt = 0;
    let totalSpent = 0;

    customers.forEach((c) => {
      const financial = customerFinancialMap.get(c.id) ?? fallbackFinancial;
      if (financial.receivableDebt > 0) {
        debtCount++;
      } else {
        clearCount++;
      }
    });

    filteredCustomers.forEach((c) => {
      const financial = customerFinancialMap.get(c.id) ?? fallbackFinancial;
      const ledger = ledgerByCustomerId?.[c.id];
      const rev = ledger?.summary.netRevenue ?? netRevenueByCustomerId?.[c.id] ?? 0;
      totalDebt += financial.receivableDebt;
      totalSpent += rev;
    });

    return {
      allDebtCount: customers.length,
      hasDebtCount: debtCount,
      clearDebtCount: clearCount,
      sumDebt: totalDebt,
      sumSpent: totalSpent
    };
  }, [customers, filteredCustomers, customerFinancialMap, fallbackFinancial, ledgerByCustomerId, netRevenueByCustomerId]);

  const {
    scrollContainerRef: desktopScrollRef,
    startIndex: customerStartIndex,
    endIndex: customerEndIndex,
    topSpacerPx: customerTopSpacerPx,
    bottomSpacerPx: customerBottomSpacerPx
  } = useTableWindow({
    totalCount: isMobile ? 0 : filteredCustomers.length,
    rowHeight: 56,
    overscan: 10,
    threshold: 40
  });

  const windowedDesktopCustomers = useMemo(
    () => (isMobile ? [] : filteredCustomers.slice(customerStartIndex, customerEndIndex)),
    [isMobile, filteredCustomers, customerStartIndex, customerEndIndex]
  );

  const visibleMobileCustomers = useMemo(
    () => (isMobile ? filteredCustomers.slice(0, mobileVisibleCount) : []),
    [isMobile, filteredCustomers, mobileVisibleCount]
  );

  const hasActiveFilters = Boolean(
    statusFilter !== 'active' ||
    customerGroup !== 'all' ||
    selectedGroups.size > 0 ||
    dateFilter !== 'all' ||
    minDebt !== '' ||
    maxDebt !== '' ||
    debtFilterChip !== 'ALL'
  );

  const resetAllFilters = useCallback(() => {
    setStatusFilter('all');
    setCustomerGroup('all');
    setSelectedGroups(new Set());
    setDateFilter('all');
    setStartDate('');
    setEndDate('');
    setMinDebt('');
    setMaxDebt('');
    setDebtFilterChip('ALL');
  }, []);

  if (isMobile) {
    return (
      <div className="flex flex-col h-screen w-screen overflow-hidden bg-[#F2F2F7] font-sans text-[13px] select-none text-[#1C1C1E] antialiased">
        {/* 1. Native iOS Navigation Bar */}
        <header className="sticky top-0 z-30 grid grid-cols-[1fr_auto_1fr] min-h-[50px] pt-[env(safe-area-inset-top,0px)] shrink-0 items-center border-b border-black/[0.08] bg-white/95 px-3.5">
          <div className="flex items-center justify-start">
            {props.onBackToPos && (
              <button
                type="button"
                onClick={props.onBackToPos}
                aria-label="Quay lại POS"
                className="ios-press flex items-center gap-1 h-9 px-3 rounded-full bg-black/[0.05] text-[#1C1C1E] active:bg-black/[0.1] font-semibold text-[13px] cursor-pointer min-h-[36px]"
              >
                <FiArrowLeft size={15} aria-hidden="true" />
                <span>POS</span>
              </button>
            )}
          </div>

          <div className="text-center min-w-0">
            <h1 className="font-semibold text-[#1C1C1E] text-[16.5px] leading-tight tracking-[-0.015em] truncate">
              Khách hàng
            </h1>
          </div>

          <div className="flex items-center justify-end">
            <button
              type="button"
              onClick={() => {
                setSelectedCustomer(null);
                setCustomerModalOpen(true);
              }}
              aria-label="Thêm khách hàng"
              className="ios-press h-8 px-3 rounded-full bg-[#007AFF] text-white text-[12.5px] font-semibold flex items-center gap-1 shadow-sm active:bg-[#0056B3] cursor-pointer"
            >
              <FiPlus size={14} className="stroke-[2.5]" aria-hidden="true" />
              <span>Thêm</span>
            </button>
          </div>
        </header>

        {/* 2. Native iOS Search & Segmented Filter */}
        <div className="shrink-0 bg-white/95 border-b border-black/[0.06] px-3.5 py-2.5 space-y-2.5">
          <div className="relative flex items-center">
            <FiSearch size={15} className="text-[#6E6E73] absolute left-3 pointer-events-none" aria-hidden="true" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm tên, SĐT, mã khách..."
              className="w-full h-10 pl-9 pr-8 text-base bg-[#767680]/[0.10] focus:bg-white border border-transparent focus:border-[#007AFF] rounded-[12px] text-[#1C1C1E] placeholder:text-[#6E6E73] focus:outline-none transition-all"
            />
            {query && (
              <button
                type="button"
                aria-label="Xóa tìm kiếm khách hàng"
                onClick={() => setQuery('')}
                className="ios-hit-target absolute right-2.5 w-5 h-5 rounded-full bg-black/[0.15] text-white flex items-center justify-center cursor-pointer"
              >
                <FiX size={11} aria-hidden="true" />
              </button>
            )}
          </div>

          {/* iOS Segmented Control: Tất cả | Có nợ | Hết nợ */}
          <div className="grid grid-cols-3 gap-0.5 p-0.5 rounded-[10px] bg-[#767680]/[0.12] text-[12px] font-semibold">
            <button
              type="button"
              id="filter-ALL-mob"
              onClick={() => setDebtFilterChip('ALL')}
              className={`py-1.5 px-2 rounded-[8px] cursor-pointer transition truncate min-h-[32px] ${
                debtFilterChip === 'ALL' ? 'bg-white text-[#007AFF] shadow-sm' : 'text-[#6E6E73]'
              }`}
            >
              Tất cả ({allDebtCount})
            </button>
            <button
              type="button"
              id="filter-DEBT-mob"
              onClick={() => setDebtFilterChip('DEBT')}
              className={`py-1.5 px-2 rounded-[8px] cursor-pointer transition truncate min-h-[32px] ${
                debtFilterChip === 'DEBT' ? 'bg-white text-[#D70015] shadow-sm' : 'text-[#6E6E73]'
              }`}
            >
              Có nợ ({hasDebtCount})
            </button>
            <button
              type="button"
              id="filter-CLEAR-mob"
              onClick={() => setDebtFilterChip('CLEAR')}
              className={`py-1.5 px-2 rounded-[8px] cursor-pointer transition truncate min-h-[32px] ${
                debtFilterChip === 'CLEAR' ? 'bg-white text-[#248A3D] shadow-sm' : 'text-[#6E6E73]'
              }`}
            >
              Hết nợ ({clearDebtCount})
            </button>
          </div>
        </div>

        {/* 3. Compact Summary Strip (Visible, never hidden behind bottom nav) */}
        <div className="shrink-0 px-3.5 pt-2.5 pb-1 flex items-center justify-between text-[12px] text-[#6E6E73]">
          <span>
            <strong className="font-semibold text-[#1C1C1E] num-display">{filteredCustomers.length}</strong> khách hàng
          </span>
          <span>
            Tổng nợ: <strong className="font-bold text-[#D70015] num-display">{formatCurrency(sumDebt)} ₫</strong>
          </span>
        </div>

        {/* 4. Full-Bleed Inset Grouped Customers List */}
        <main className="flex-1 min-h-0 overflow-y-auto px-3.5 py-2 space-y-2 pb-[88px] ios-mobile-scroll">
          {visibleMobileCustomers.length === 0 ? (
            <div className="py-16 text-center text-[#6E6E73] text-[14px]">
              Không tìm thấy khách hàng phù hợp.
            </div>
          ) : (
            <>
              {visibleMobileCustomers.map((customer) => {
                const financial = customerFinancialMap.get(customer.id) ?? fallbackFinancial;
                const ledger = ledgerByCustomerId?.[customer.id];
                const netRevenue = ledger?.summary.netRevenue ?? netRevenueByCustomerId?.[customer.id] ?? 0;
                return (
                  <CustomerMobileCard
                    key={customer.id}
                    customer={customer}
                    financial={financial}
                    netRevenue={netRevenue}
                    isSelected={selectedMobileCustomer?.id === customer.id || selectedCustomer?.id === customer.id}
                    onSelect={(cust) => {
                      if (props.onLoadCustomerLedger) {
                        void props.onLoadCustomerLedger(cust.id);
                      }
                      setSelectedMobileCustomer(cust);
                    }}
                  />
                );
              })}
              {filteredCustomers.length > mobileVisibleCount && (
                <div className="pt-2 text-center">
                  <button
                    type="button"
                    onClick={() => setMobileVisibleCount((c) => c + 40)}
                    className="ios-press h-10 px-5 rounded-full bg-[#007AFF]/10 text-[#007AFF] font-semibold text-[13px] cursor-pointer"
                  >
                    Xem thêm ({filteredCustomers.length - mobileVisibleCount} khách hàng)
                  </button>
                </div>
              )}
            </>
          )}
        </main>

        {/* Mobile Create Customer Modal */}
        {isCustomerModalOpen && (
          <CustomerManagementModal
            onClose={() => setCustomerModalOpen(false)}
            onSubmit={async (payload) => {
              await onCreateCustomer(payload);
              setCustomerModalOpen(false);
            }}
            isSubmitting={isSubmittingCustomer}
            existingGroups={groupOptions.map((g) => g.name)}
          />
        )}

        {/* Mobile Debt Statement Modal */}
        {statementCustomer && (
          <CustomerDebtStatementModal
            customerId={statementCustomer.id}
            customerName={statementCustomer.name}
            customers={customers}
            storeCode={props.storeCode}
            onClose={() => setStatementCustomer(null)}
            onCollectDebt={(cust) => {
              setStatementCustomer(null);
              const fullCustomer = customers.find((c) => c.id === cust.id) || cust;
              props.onOpenPaymentReceipt?.(fullCustomer as Customer);
            }}
          />
        )}

        {/* Mobile Customer Summary Sheet */}
        {selectedMobileCustomer ? (
          <MobileCustomerSummaryModal
            isOpen={Boolean(selectedMobileCustomer)}
            customer={selectedMobileCustomer}
            ledger={ledgerByCustomerId?.[selectedMobileCustomer.id]}
            onClose={() => setSelectedMobileCustomer(null)}
            onOpenReceipt={(c) => {
              setSelectedMobileCustomer(null);
              props.onOpenPaymentReceipt?.(c);
            }}
            onOpenDebtStatement={(c) => {
              setSelectedMobileCustomer(null);
              setStatementCustomer(c);
            }}
          />
        ) : null}

        {/* Mobile Fixed Bottom Navigation Bar */}
        <MobileBottomNav
          activeTab="customers"
          onOpenReceipt={() => props.onOpenPaymentReceiptModal?.()}
          onOpenReturn={() => props.onOpenReturnInvoiceModal?.()}
          onOpenInvoices={() => props.onOpenOrderInvoicesPage?.()}
          onOpenCustomers={() => {}}
          onOpenSummary={() => ((props as any).onOpenSummaryPage ? (props as any).onOpenSummaryPage() : props.onOpenReportsPage?.())}
        />
      </div>
    );
  }

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#F2F2F7] p-2.5 gap-2.5 font-sans text-[13px] select-none text-[#1C1C1E]">
      {/* =========================================================================
           VÙNG 1: SIDEBAR TỔNG BÊN TRÁI (PosIosSidebar - iPadOS Enterprise)
           ========================================================================= */}
      {!isMobile && (
        <PosIosSidebar
          activePage="customers"
          staffName={props.staffName || 'Quản trị viên'}
          tabs={props.tabs ?? []}
          activeTabId={props.activeTabId ?? ''}
          activeItemCount={props.activeItemCount ?? (props.tabs?.length || 0)}
          onBackToPos={props.onBackToPos}
          onOpenDashboard={props.onOpenDashboard}
          onOpenInventoryPage={props.onOpenInventoryPage || props.onOpenInventoryAuditPage}
          onOpenOrdersPage={props.onOpenOrdersPage}
          onOpenOrderInvoicesPage={props.onOpenOrderInvoicesPage}
          onOpenOrderReturnsPage={props.onOpenOrderReturnsPage}
          onOpenCustomersPage={props.onOpenCustomersPage}
          onOpenSuppliersPage={props.onOpenSuppliersPage}
          onOpenCashbookPage={props.onOpenCashbookPage}
          onOpenReportsPage={props.onOpenReportsPage}
          onOpenStaffPage={props.onOpenStaffPage}
          onOpenPrintTemplatesPage={props.onOpenPrintTemplatesPage}
          onOpenReturnInvoiceModal={props.onOpenReturnInvoiceModal}
          onOpenPaymentReceiptModal={props.onOpenPaymentReceiptModal}
        />
      )}

      {/* =========================================================================
           VÙNG 2: MÀN HÌNH CHÍNH QUẢN LÝ KHÁCH HÀNG (iPADOS 18 HIGH-END DESIGN)
           ========================================================================= */}
      <main className="flex-1 flex flex-col min-w-0 h-full overflow-hidden gap-2.5">
        
        {/* 1A. MOBILE HEADER (< md) */}
        <header className="flex md:hidden sticky top-0 z-30 h-12 px-3 bg-white/95 backdrop-blur-xl border-b border-black/[0.08] items-center justify-between shrink-0 shadow-sm">
          <div className="flex items-center gap-2 min-w-0">
            {isMobile && props.onBackToPos && (
              <button
                type="button"
                onClick={props.onBackToPos}
                aria-label="Quay lại POS"
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-black/[0.05] text-[#1C1C1E] active:bg-black/[0.1] font-bold text-xs cursor-pointer shrink-0"
                title="Quay lại POS"
              >
                <FiArrowLeft size={16} />
              </button>
            )}
            <div className="min-w-0">
              <h1 className="font-bold text-[#1C1C1E] text-base leading-tight truncate">
                Khách hàng
              </h1>
              <span className="text-[11px] font-medium text-[#8E8E93] leading-none">
                {filteredCustomers.length} khách hàng
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setSelectedCustomer(null);
                setCustomerModalOpen(true);
              }}
              aria-label="Thêm khách hàng"
              className="ios-press h-8 px-3 rounded-full bg-[#007AFF] text-white text-xs font-bold flex items-center gap-1 shadow-sm active:bg-[#0056B3] cursor-pointer"
            >
              <FiPlus size={14} />
              <span>Thêm</span>
            </button>
          </div>
        </header>

        {/* 1B. DESKTOP HEADER (>= md) */}
        <header className="hidden md:flex h-[52px] px-3.5 bg-white/80 backdrop-blur-xl border border-black/[0.06] rounded-[18px] flex items-center justify-between gap-3 shrink-0 shadow-sm">
          <div className="flex items-center gap-3 min-w-0">
            {isMobile && props.onBackToPos && (
              <button
                type="button"
                onClick={props.onBackToPos}
                aria-label="Quay lại POS"
                className="ios-press flex h-9 px-3 items-center gap-1 rounded-xl bg-black/[0.05] text-[#1C1C1E] active:bg-black/[0.1] font-bold text-xs cursor-pointer shrink-0 min-h-[44px]"
                title="Quay lại POS"
              >
                <FiArrowLeft size={16} />
                <span>POS</span>
              </button>
            )}

            <div className="flex items-center gap-2">
              <span className="w-8 h-8 rounded-[10px] bg-amber-500/10 text-[#FF9500] flex items-center justify-center font-bold">
                <FiUser size={16} />
              </span>
              <h1 className="font-bold text-[16px] text-[#1C1C1E] tracking-tight">
                Quản lý Khách hàng
              </h1>
              <h2 className="sr-only">Khách hàng</h2>
              <span className="px-2.5 py-0.5 rounded-full bg-black/[0.05] text-[#636366] text-[11.5px] font-bold num-display">
                {filteredCustomers.length} / {customers.length} khách
              </span>
            </div>

            {/* iPadOS Segmented Control: [Danh sách] */}
            <div className="hidden md:flex items-center p-0.5 rounded-[10px] bg-[#767680]/[0.1] text-[12px] font-medium">
              <button className="ios-press px-3 py-1 rounded-[8px] bg-white text-[#007AFF] font-bold shadow-sm">
                Danh sách
              </button>
            </div>
          </div>

          {/* Vùng nút hành động: + Khách hàng, Import file */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setSelectedCustomer(null);
                setCustomerModalOpen(true);
              }}
              className="ios-press h-[34px] px-3.5 rounded-[10px] bg-[#007AFF] hover:bg-[#0056B3] text-white font-bold text-[12.5px] flex items-center gap-1.5 shadow-sm shadow-blue-500/20 cursor-pointer"
            >
              <FiPlus size={15} />
              <span>Khách hàng</span>
            </button>

            <button
              type="button"
              onClick={() => setImportModalOpen(true)}
              className="ios-press h-[34px] px-3 rounded-[10px] bg-white hover:bg-black/[0.03] border border-black/[0.08] text-[#1C1C1E] font-semibold text-[12.5px] flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              <FiFilePlus size={14} className="text-[#636366]" />
              <span className="hidden sm:inline">Import file</span>
            </button>

            <a
              href={getTableExportUrl('customers')}
              onClick={(e) => { e.currentTarget.href = getTableExportUrl('customers'); }}
              download="customers.csv"
              className="ios-press h-[34px] px-3 rounded-[10px] bg-white hover:bg-black/[0.03] border border-black/[0.08] text-[#1C1C1E] font-semibold text-[12.5px] flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              <FiDownload size={14} className="text-[#636366]" />
              <span className="hidden sm:inline">Xuất file</span>
            </a>
          </div>
        </header>

        {/* 2A. MOBILE FILTER & SEARCH BAR (< md) */}
        <section className="flex md:hidden flex-col gap-2 p-2.5 bg-white/90 backdrop-blur-md border-b border-black/[0.06] shrink-0">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <FiSearch size={14} className="text-[#8E8E93] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tìm theo tên, SĐT, mã..."
                className="w-full h-8 pl-8 pr-7 text-xs bg-black/[0.05] focus:bg-white border border-transparent focus:border-[#007AFF] rounded-lg text-[#1C1C1E] placeholder:text-[#8E8E93] focus:outline-none transition-all"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-[#8E8E93]/30 hover:bg-[#8E8E93]/50 text-[#1C1C1E] text-[10px] font-bold flex items-center justify-center cursor-pointer"
                >
                  ✕
                </button>
              )}
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => setFilterPopoverOpen((prev) => !prev)}
                title="Lọc theo thuộc tính"
                className="h-8 px-2.5 rounded-lg bg-black/[0.05] hover:bg-black/[0.1] text-[#1C1C1E] font-semibold text-xs flex items-center gap-1.5 shrink-0 cursor-pointer active:scale-95"
              >
                <FiSliders className="w-3.5 h-3.5 text-[#007AFF]" />
                <span>Lọc</span>
                {hasActiveFilters && (
                  <span className="w-1.5 h-1.5 rounded-full bg-[#007AFF]" />
                )}
              </button>
            </div>
          </div>

          {/* Quick Filter Chips for Mobile (Scroll horizontally) */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
            <button
              type="button"
              id="filter-ALL-mob"
              onClick={() => setDebtFilterChip('ALL')}
              className={`h-7 px-2.5 rounded-full text-[11px] font-semibold shrink-0 cursor-pointer transition ${
                debtFilterChip === 'ALL'
                  ? 'bg-[#007AFF] text-white font-bold shadow-sm'
                  : 'bg-black/[0.05] text-[#636366] hover:text-[#1C1C1E]'
              }`}
            >
              Tất cả ({allDebtCount})
            </button>
            <button
              type="button"
              id="filter-DEBT-mob"
              onClick={() => setDebtFilterChip('DEBT')}
              className={`h-7 px-2.5 rounded-full text-[11px] font-semibold shrink-0 cursor-pointer transition ${
                debtFilterChip === 'DEBT'
                  ? 'bg-[#FF3B30] text-white font-bold shadow-sm'
                  : 'bg-rose-50 text-[#FF3B30] hover:bg-rose-100'
              }`}
            >
              Đang có nợ ({hasDebtCount})
            </button>
            <button
              type="button"
              id="filter-CLEAR-mob"
              onClick={() => setDebtFilterChip('CLEAR')}
              className={`h-7 px-2.5 rounded-full text-[11px] font-semibold shrink-0 cursor-pointer transition ${
                debtFilterChip === 'CLEAR'
                  ? 'bg-[#34C759] text-white font-bold shadow-sm'
                  : 'bg-black/[0.05] text-[#636366] hover:text-[#1C1C1E]'
              }`}
            >
              Hết nợ ({clearDebtCount})
            </button>
          </div>
        </section>

        {/* 2B. DESKTOP BỘ LỌC TÌM KIẾM SPOTLIGHT (>= md) */}
        <section className="hidden md:flex h-[46px] px-3.5 bg-white/80 backdrop-blur-xl border border-black/[0.06] rounded-[16px] flex items-center justify-between gap-3 shrink-0 shadow-sm relative z-20">
          <div className="flex items-center gap-2 flex-1 max-w-xl relative">
            {/* Nút Mở bộ lọc kèm Popover */}
            <div className="relative">
              <button
                ref={filterBtnRef}
                type="button"
                onClick={() => setFilterPopoverOpen((prev) => !prev)}
                title="Lọc theo thuộc tính"
                className="ios-press h-[32px] px-3 rounded-[9px] bg-[#767680]/[0.08] hover:bg-[#767680]/[0.14] text-[#1C1C1E] font-semibold text-[12px] flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <FiSliders className="w-3.5 h-3.5 text-[#007AFF]" />
                <span>Mở bộ lọc</span>
                {hasActiveFilters && (
                  <span className="w-2 h-2 rounded-full bg-[#007AFF]" />
                )}
              </button>

              {/* MODAL POPOVER NHỎ GỌN iPADOS */}
              <CustomerFilterPopover
                isOpen={isFilterPopoverOpen}
                onClose={() => setFilterPopoverOpen(false)}
                popoverRef={filterPopoverRef}
                selectedGroupsCount={selectedGroups.size}
                onOpenGroupModal={() => {
                  setFilterPopoverOpen(false);
                  setGroupModalOpen(true);
                }}
                statusFilter={statusFilter}
                onStatusFilterChange={setStatusFilter}
                minDebt={minDebt}
                onMinDebtChange={setMinDebt}
                maxDebt={maxDebt}
                onMaxDebtChange={setMaxDebt}
                dateFilter={dateFilter}
                onDateFilterChange={setDateFilter}
                startDate={startDate}
                onStartDateChange={setStartDate}
                endDate={endDate}
                onEndDateChange={setEndDate}
                onResetFilters={resetAllFilters}
              />
            </div>

            {/* Thanh tìm kiếm Spotlight */}
            <div className="relative flex-1">
              <FiSearch size={14} className="text-[#8E8E93] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Theo mã, tên, số điện thoại"
                className="w-full h-[32px] pl-9 pr-7 text-[12.5px] bg-[#767680]/[0.08] focus:bg-white border border-transparent focus:border-[#007AFF] rounded-[9px] text-[#1C1C1E] placeholder:text-[#8E8E93] focus:outline-none transition-all"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-[#8E8E93]/30 hover:bg-[#8E8E93]/50 text-[#1C1C1E] text-[10px] font-bold flex items-center justify-center cursor-pointer"
                >
                  ✕
                </button>
              )}
            </div>
          </div>

          {/* Phân loại nhanh công nợ (Chips Segmented Control) */}
          <div className="flex items-center gap-2">
            <div className="hidden sm:flex items-center p-0.5 rounded-[9px] bg-[#767680]/[0.1] text-[11.5px] font-semibold">
              <button
                type="button"
                id="filter-ALL"
                onClick={() => setDebtFilterChip('ALL')}
                className={`filter-chip ios-press px-3 py-1 rounded-[7px] cursor-pointer transition ${
                  debtFilterChip === 'ALL'
                    ? 'bg-white text-[#007AFF] shadow-sm font-bold'
                    : 'text-[#636366] hover:text-[#1C1C1E]'
                }`}
              >
                Tất cả ({allDebtCount})
              </button>
              <button
                type="button"
                id="filter-DEBT"
                onClick={() => setDebtFilterChip('DEBT')}
                className={`filter-chip ios-press px-3 py-1 rounded-[7px] cursor-pointer transition ${
                  debtFilterChip === 'DEBT'
                    ? 'bg-white text-[#FF3B30] shadow-sm font-bold'
                    : 'text-[#FF3B30] hover:text-[#D70015]'
                }`}
              >
                Đang có nợ ({hasDebtCount})
              </button>
              <button
                type="button"
                id="filter-CLEAR"
                onClick={() => setDebtFilterChip('CLEAR')}
                className={`filter-chip ios-press px-3 py-1 rounded-[7px] cursor-pointer transition ${
                  debtFilterChip === 'CLEAR'
                    ? 'bg-white text-[#1C1C1E] shadow-sm font-bold'
                    : 'text-[#636366] hover:text-[#1C1C1E]'
                }`}
              >
                Hết nợ ({clearDebtCount})
              </button>
            </div>

            <span className="text-[#C7C7CC] hidden sm:inline">•</span>

            <div className="text-[12px] text-[#636366] shrink-0">
              Hiển thị: <strong id="customerRowCount" className="text-[#1C1C1E] num-display font-bold">{filteredCustomers.length}</strong> khách
            </div>
          </div>
        </section>

        {toolbarMessage && (
          <div className="flex items-center justify-between px-4 py-2 bg-[#007AFF]/10 border border-[#007AFF]/20 rounded-[12px] text-xs font-semibold text-[#007AFF] shrink-0">
            <span>{toolbarMessage}</span>
            <button type="button" onClick={() => setToolbarMessage('')} className="text-[#007AFF] hover:text-[#0056B3]">
              <FiX size={13} />
            </button>
          </div>
        )}

        {/* 3. BẢNG DỮ LIỆU KHÁCH HÀNG CHUẨN SỐ HỌC TÀI CHÍNH (TABULAR-NUMS) */}
        <div className="flex flex-1 min-h-0 overflow-hidden">
          {/* Table Container */}
          <section className="flex-1 min-h-0 bg-white border border-black/[0.08] rounded-[20px] overflow-hidden flex flex-col shadow-sm">
            {isMobile ? (
              <div className="flex-1 overflow-y-auto p-3 space-y-2.5 pb-[76px] custom-scrollbar">
                {filteredCustomers.length === 0 ? (
                  <div className="py-12 text-center text-[#8E8E93] text-sm">
                    Không tìm thấy khách hàng phù hợp.
                  </div>
                ) : (
                  filteredCustomers.map((customer) => {
                    const financial = customerFinancialMap.get(customer.id) ?? fallbackFinancial;
                    const ledger = ledgerByCustomerId?.[customer.id];
                    const netRevenue = ledger?.summary.netRevenue ?? netRevenueByCustomerId?.[customer.id] ?? 0;
                    return (
                      <CustomerMobileCard
                        key={customer.id}
                        customer={customer}
                        financial={financial}
                        netRevenue={netRevenue}
                        isSelected={selectedMobileCustomer?.id === customer.id || selectedCustomer?.id === customer.id}
                        onSelect={(cust) => {
                          if (props.onLoadCustomerLedger) {
                            void props.onLoadCustomerLedger(cust.id);
                          }
                          setSelectedMobileCustomer(cust);
                        }}
                      />
                    );
                  })
                )}
              </div>
            ) : (
              <div ref={desktopScrollRef} className="flex-1 overflow-x-auto overflow-y-auto min-h-0 custom-scrollbar">
                <table className="w-full border-collapse text-left table-fixed min-w-[780px]">
                  <thead className="bg-[#F7F7FA]/95 backdrop-blur-md sticky top-0 z-10 w-full min-w-full border-b border-black/[0.08] text-[11px] font-bold uppercase tracking-wider text-[#636366]">
                    <tr>
                      <th className="py-3 px-3 w-[108px]">Mã KH</th>
                      <th className="py-3 px-3 min-w-[180px]">Tên khách hàng</th>
                      <th className="py-3 px-3 w-[114px]">Điện thoại</th>
                      <th className="py-3 px-3 w-[148px] text-right">Nợ / Dư có</th>
                      <th className="py-3 pr-3.5 pl-2.5 w-[145px] text-right">Tổng bán trừ trả hàng</th>
                    </tr>
                  </thead>
                  <tbody id="customerTableBody" className="divide-y divide-black/[0.05] text-[13px]">
                    {windowedDesktopCustomers.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-16 text-center text-[#8E8E93]">
                          Không tìm thấy khách hàng nào.
                        </td>
                      </tr>
                    ) : (
                      <>
                        {customerTopSpacerPx > 0 && (
                          <tr aria-hidden="true" data-virtual-spacer="top" style={{ height: `${customerTopSpacerPx}px` }}>
                            <td colSpan={5} className="p-0 border-0 leading-none" style={{ height: `${customerTopSpacerPx}px` }} />
                          </tr>
                        )}
                        {windowedDesktopCustomers.map((customer) => {
                          const financial = customerFinancialMap.get(customer.id) ?? fallbackFinancial;
                          const ledger = ledgerByCustomerId?.[customer.id];
                          const netRevenue = ledger?.summary.netRevenue ?? netRevenueByCustomerId?.[customer.id] ?? 0;
                          return (
                            <CustomerDesktopRow
                              key={customer.id}
                              customer={customer}
                              financial={financial}
                              netRevenue={netRevenue}
                              isSelected={selectedCustomer?.id === customer.id}
                              onSelect={handleOpenCustomerModal}
                            />
                          );
                        })}
                        {customerBottomSpacerPx > 0 && (
                          <tr aria-hidden="true" data-virtual-spacer="bottom" style={{ height: `${customerBottomSpacerPx}px` }}>
                            <td colSpan={5} className="p-0 border-0 leading-none" style={{ height: `${customerBottomSpacerPx}px` }} />
                          </tr>
                        )}
                      </>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* Footer tóm tắt số liệu */}
            <footer className="h-11 px-4 bg-[#F7F7FA] border-t border-black/[0.06] flex items-center justify-between text-[12px] text-[#636366] shrink-0">
              <div>
                Tổng cộng: <strong id="totalCustomerCount" className="text-[#1C1C1E] font-bold tabular-nums">{filteredCustomers.length}</strong> khách
              </div>
              <div className="flex items-center gap-4">
                <div>
                  Tổng nợ: <strong id="sumDebtAmount" className="text-[#D70015] font-extrabold num-display">{formatCurrency(sumDebt)}</strong>
                </div>
                <div>
                  Tổng bán: <strong id="sumSalesAmount" className="text-[#1C1C1E] font-bold num-display">{formatCurrency(sumSpent)}</strong>
                </div>
              </div>
            </footer>
          </section>
        </div>
      </main>

      {/* =========================================================================
           VÙNG 3: CÁC MODAL HỆ THỐNG LIÊN QUAN
           ========================================================================= */}

      {/* 1. Modal Chi tiết khách hàng (iPadOS 18 Form Sheet) */}
      {selectedCustomer && (
        <CustomerDetailsModal
          hidden={Boolean(selectedHistoryEntry)}
          customer={customers.find((c) => c.id === selectedCustomer.id) ?? selectedCustomer}
          ledger={ledgerByCustomerId?.[selectedCustomer.id]}
          onClose={handleCloseCustomerModal}
          onUpdateCustomer={async (id, data) => {
            if (onUpdateCustomer) {
              await onUpdateCustomer(id, data);
            }
          }}
          onDeactivateCustomer={(target: any) => {
            const cust = typeof target === 'string' ? customers.find((c) => c.id === target) ?? selectedCustomer : target;
            handleDeactivate(cust);
          }}
          onActivateCustomer={(target: any) => {
            const cust = typeof target === 'string' ? customers.find((c) => c.id === target) ?? selectedCustomer : target;
            handleActivate(cust);
          }}
          onDeleteCustomer={onDeleteCustomer ? async (id: string) => {
            await onDeleteCustomer(id);
            handleCloseCustomerModal();
          } : undefined}
          onPrintPaymentReceipt={onPrintPaymentReceipt}
          onUpdatePaymentReceipt={props.onUpdatePaymentReceipt ? (paymentId, data) => props.onUpdatePaymentReceipt!(selectedCustomer.id, paymentId, data) : undefined}
          onDeletePaymentReceipt={onDeletePaymentReceipt ? (paymentId) => onDeletePaymentReceipt(selectedCustomer.id, paymentId) : undefined}
          onOpenPaymentReceipt={props.onOpenPaymentReceipt ? (customer) => {
            handleCloseCustomerModal();
            props.onOpenPaymentReceipt?.(customer);
          } : undefined}
          onSelectReturnInvoice={props.onSelectReturnInvoice}
          onViewDocument={(entry) => setSelectedHistoryEntry(entry as CustomerLedgerEntry)}
          onOpenDebtStatement={(cust) => setStatementCustomer(cust)}
          onPrintCustomerHistory={(customerId) => {
            setExpandedCustomerId(customerId);
            setIsHistoryModalOpen(true);
          }}
          existingGroups={groupOptions.map((g) => g.name)}
        />
      )}

      {/* 2. Modal Tạo mới khách hàng */}
      {isCustomerModalOpen && (
        <CustomerManagementModal
          onClose={() => setCustomerModalOpen(false)}
          onSubmit={async (payload) => {
            await onCreateCustomer(payload);
            setCustomerModalOpen(false);
          }}
          isSubmitting={isSubmittingCustomer}
          existingGroups={groupOptions.map((g) => g.name)}
        />
      )}

      {/* 3. Modal Import khách hàng từ file */}
      {isImportModalOpen && (
        <CustomerImportModal
          onClose={() => setImportModalOpen(false)}
          onImported={async (items) => {
            await props.onImportCustomers?.(items);
            setToolbarMessage(`Đã nhập thành công ${items.length} khách hàng.`);
            setImportModalOpen(false);
          }}
        />
      )}

      {/* 4. Modal Bảng kê công nợ */}
      {statementCustomer && (
        <CustomerDebtStatementModal
          customerId={statementCustomer.id}
          customerName={statementCustomer.name}
          customers={customers}
          storeCode={props.storeCode}
          onClose={() => setStatementCustomer(null)}
          onCollectDebt={(cust) => {
            setStatementCustomer(null);
            const fullCustomer = customers.find((c) => c.id === cust.id) || cust;
            props.onOpenPaymentReceipt?.(fullCustomer as Customer);
          }}
        />
      )}

      {/* 5. Modal In lịch sử giao dịch */}
      {isHistoryModalOpen && expandedCustomerId && (
        <CustomerHistoryPrintModal
          isPrinting={isPrintingHistory}
          initialFilter={historyFilter || 'all'}
          customerName={customers.find((c) => c.id === expandedCustomerId)?.name}
          customerCode={customers.find((c) => c.id === expandedCustomerId)?.code}
          onClose={() => setIsHistoryModalOpen(false)}
          onPrint={async (fromDate, toDate, filterMode) => {
            const chosenFilter = filterMode || historyFilter || 'all';
            const printFn = onPrintCustomerHistory || printCustomerHistoryDirectly;
            setIsPrintingHistory(true);
            setPrintError('');
            try {
              if (chosenFilter && chosenFilter !== 'all') {
                await (printFn as any)(expandedCustomerId, fromDate, toDate, chosenFilter);
              } else {
                await (printFn as any)(expandedCustomerId, fromDate, toDate);
              }
            } catch (err) {
              const msg = err instanceof Error ? err.message : 'Không thể in lịch sử lúc này.';
              setPrintError(msg);
              throw err;
            } finally {
              setIsPrintingHistory(false);
            }
          }}
        />
      )}

      {/* 6. Modal Xem chi tiết chứng từ (PosDocumentViewModal) */}
      {selectedHistoryEntry && (
        <PosDocumentViewModal
          document={detailDoc}
          isLoading={isLoadingDoc}
          onClose={() => {
            setSelectedHistoryEntry(null);
            setDetailDoc(null);
          }}
          onPrint={props.onPrintInvoice}
          onShareZalo={props.onShareZaloDocument}
          onSelectReturnInvoice={props.onSelectReturnInvoice ? (id) => {
            setSelectedHistoryEntry(null);
            setDetailDoc(null);
            handleCloseCustomerModal();
            void props.onSelectReturnInvoice?.(id);
          } : undefined}
          onOpenEditInvoice={(doc) => {
            const allEntries = (ledgerByCustomerId?.[expandedCustomerId || '']?.history) || [];
            const res = executeWithReturnReversalGuard(
              doc,
              (confirmedDoc) => props.onOpenEditInvoice?.(confirmedDoc),
              allEntries
            );
            if (res && typeof (res as Promise<unknown>).then === 'function') {
              void (res as Promise<unknown>).then((ok) => {
                if (ok !== false) {
                  setSelectedHistoryEntry(null);
                  setDetailDoc(null);
                  handleCloseCustomerModal();
                }
              });
            } else if (res !== false) {
              setSelectedHistoryEntry(null);
              setDetailDoc(null);
              handleCloseCustomerModal();
            }
          }}
          onOpenEditReturn={async (doc) => {
            const opened = await props.onOpenEditReturn?.(doc);
            if (opened !== false) {
              setSelectedHistoryEntry(null);
              setDetailDoc(null);
              handleCloseCustomerModal();
            }
          }}
          onOpenInvoiceViewTab={(doc) => {
            setSelectedHistoryEntry(null);
            setDetailDoc(null);
            props.onOpenInvoiceViewTab?.(doc);
          }}
        />
      )}

      {/* 7. Modal Lọc theo nhóm khách (iPadOS Glass Modal) */}
      <CustomerGroupFilterModal
        isOpen={isGroupModalOpen}
        onClose={() => setGroupModalOpen(false)}
        groupOptions={groupOptions}
        selectedGroups={selectedGroups}
        onToggleGroup={handleToggleGroup}
        onSelectAllGroups={handleSelectAllGroups}
        onCreateGroup={handleCreateGroup}
        onDeleteSelectedGroups={handleDeleteSelectedGroups}
        canDeleteSelected={canDeleteSelected}
        isDeletingGroups={isDeletingGroups}
        totalCustomerCount={customers.length}
      />

      {/* 8. Modal Xác nhận xóa khách hàng */}
      {customerToDelete && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/40 backdrop-blur-[1px] p-4 animate-in fade-in duration-150">
          <div role="dialog" aria-modal="true" aria-label="Xác nhận xóa khách hàng" className="w-full max-w-md rounded-[20px] bg-white shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150">
            <div className="border-b border-black/[0.06] px-5 py-4 bg-[#F7F7FA] flex items-center justify-between">
              <h3 className="text-[15px] font-bold text-[#1C1C1E]">Xác nhận xóa khách hàng</h3>
              <button
                type="button"
                className="p-1 text-[#8E8E93] hover:text-[#1C1C1E] transition cursor-pointer"
                onClick={() => {
                  if (!deletingCustomerId) {
                    setCustomerToDelete(null);
                    setCustomerDeleteError('');
                  }
                }}
              >
                <FiX size={18} />
              </button>
            </div>
            <div className="p-5 space-y-3.5 text-xs text-[#1C1C1E]">
              <p className="leading-relaxed">
                Bạn có chắc chắn muốn xóa khách hàng <strong className="font-bold">{customerToDelete.name}</strong> (mã: <span className="font-mono text-[#007AFF] font-bold">{customerToDelete.code}</span>)?
              </p>
              <div className="rounded-[12px] border border-amber-200 bg-amber-50 p-3 text-[12px] text-amber-900 leading-relaxed">
                Hệ thống chỉ cho phép xóa khách hàng khi <strong>không còn công nợ</strong> và <strong>chưa phát sinh hóa đơn, chứng từ</strong> nào. Thao tác này không thể hoàn tác.
              </div>
              {customerDeleteError && (
                <div className="space-y-2.5">
                  <div className="rounded-[12px] border border-red-200 bg-red-50 p-3 text-[12px] font-medium text-red-700 leading-relaxed">
                    {customerDeleteError}
                  </div>
                  {customerToDelete.id !== 'guest-new' && (customerToDelete.code ?? '').toUpperCase() !== 'KH_MOI' && (
                    <button
                      type="button"
                      disabled={isTogglingStatus}
                      className="w-full h-9 rounded-[10px] border border-amber-300 bg-amber-100/80 px-4 text-xs font-bold text-amber-950 transition hover:bg-amber-200 disabled:opacity-50 cursor-pointer"
                      onClick={() => handleDeactivate(customerToDelete)}
                    >
                      {isTogglingStatus ? 'Đang xử lý...' : 'Chuyển khách này sang Ngừng hoạt động'}
                    </button>
                  )}
                </div>
              )}
            </div>
            <div className="border-t border-black/[0.06] px-5 py-3.5 bg-[#F7F7FA] flex justify-end gap-2.5">
              <button
                type="button"
                disabled={Boolean(deletingCustomerId)}
                className="h-9 rounded-[10px] border border-black/[0.08] bg-white px-4 text-xs font-semibold text-[#1C1C1E] transition hover:bg-black/[0.02] disabled:opacity-50 shadow-sm cursor-pointer"
                onClick={() => {
                  setCustomerToDelete(null);
                  setCustomerDeleteError('');
                }}
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={Boolean(deletingCustomerId)}
                className="h-9 rounded-[10px] bg-red-600 px-4 text-xs font-bold text-white transition hover:bg-red-700 disabled:opacity-50 shadow-sm cursor-pointer"
                onClick={handleConfirmDeleteCustomer}
              >
                {deletingCustomerId ? 'Đang xóa...' : 'Xóa khách'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 9. Modal Xác nhận ngừng hoạt động */}
      {deactivatingCustomer ? (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/40 backdrop-blur-[1px] p-4 animate-in fade-in duration-150">
          <div role="dialog" aria-modal="true" aria-label="Xác nhận ngừng hoạt động" className="w-full max-w-md rounded-2xl bg-white shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150">
            <div className="border-b border-black/[0.06] px-6 py-4 bg-[#F7F7FA] flex items-center justify-between">
              <h3 className="text-[15px] font-bold text-[#1C1C1E]">Xác nhận ngừng hoạt động</h3>
              <button
                type="button"
                className="p-1 text-[#8E8E93] hover:text-[#1C1C1E] transition cursor-pointer"
                onClick={() => {
                  if (!isTogglingStatus) {
                    setDeactivatingCustomer(null);
                    setDeactivateError('');
                  }
                }}
              >
                <FiX size={18} />
              </button>
            </div>
            <div className="p-6 space-y-4 text-sm">
              <p className="text-[#1C1C1E] leading-relaxed">
                Bạn có chắc muốn chuyển khách hàng <strong className="font-bold">{deactivatingCustomer.name}</strong> (mã: <span className="font-mono text-[#007AFF] font-bold">{deactivatingCustomer.code}</span>) sang trạng thái <strong>Ngừng hoạt động</strong>?
              </p>
              <div className="rounded-xl border border-teal-200 bg-[#f0fdfa] p-3.5 text-[13px] text-[#0f766e] leading-relaxed space-y-1.5">
                <p>• Khách hàng sẽ bị ẩn khỏi danh sách tìm kiếm bán hàng tại POS.</p>
                <p>• Toàn bộ lịch sử mua hàng, công nợ và chứng từ cũ được bảo lưu nguyên vẹn.</p>
                <p>• Nếu khách hàng còn công nợ, bạn vẫn có thể lập phiếu thu nợ.</p>
                <p>• Bạn có thể khôi phục hoạt động bất kỳ lúc nào.</p>
              </div>
              {deactivateError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-700">
                  {deactivateError}
                </div>
              )}
            </div>
            <div className="border-t border-black/[0.06] px-6 py-4 bg-[#F7F7FA] flex justify-end gap-3">
              <button
                type="button"
                disabled={isTogglingStatus}
                className="h-10 rounded-lg border border-black/[0.08] bg-white px-5 text-sm font-semibold text-[#1C1C1E] hover:bg-black/[0.02] shadow-sm cursor-pointer"
                onClick={() => {
                  setDeactivatingCustomer(null);
                  setDeactivateError('');
                }}
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={isTogglingStatus}
                className="h-10 rounded-lg bg-amber-600 px-5 text-sm font-bold text-white shadow-sm transition hover:bg-amber-700 disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
                onClick={() => handleDeactivate(deactivatingCustomer)}
              >
                {isTogglingStatus ? 'Đang xử lý...' : 'Xác nhận ngừng HĐ'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Mobile Customer Summary Modal */}
      {selectedMobileCustomer ? (
        <MobileCustomerSummaryModal
          isOpen={Boolean(selectedMobileCustomer)}
          customer={selectedMobileCustomer}
          ledger={ledgerByCustomerId?.[selectedMobileCustomer.id]}
          onClose={() => setSelectedMobileCustomer(null)}
          onOpenReceipt={(c) => {
            setSelectedMobileCustomer(null);
            props.onOpenPaymentReceipt?.(c);
          }}
          onOpenDebtStatement={(c) => {
            setSelectedMobileCustomer(null);
            setStatementCustomer(c);
          }}
        />
      ) : null}

      {/* Mobile Bottom Navigation Bar */}
      {isMobile && (
        <MobileBottomNav
          activeTab="customers"
          onOpenReceipt={() => props.onOpenPaymentReceiptModal?.()}
          onOpenReturn={() => props.onOpenReturnInvoiceModal?.()}
          onOpenInvoices={() => props.onOpenOrderInvoicesPage?.()}
          onOpenCustomers={() => {}}
          onOpenSummary={() => ((props as any).onOpenSummaryPage ? (props as any).onOpenSummaryPage() : props.onOpenReportsPage?.())}
        />
      )}
    </div>
  );
}
