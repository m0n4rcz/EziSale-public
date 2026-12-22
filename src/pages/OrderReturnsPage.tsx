import React, { useMemo, useState, useRef, useCallback, useDeferredValue } from 'react';
import {
  FiRotateCcw,
  FiCheck,
  FiDownload,
  FiPlus,
  FiPrinter,
  FiSearch,
  FiSliders,
  FiX,
  FiArrowLeft,
  FiEye,
  FiEdit2,
  FiTrash2,
  FiUser
} from 'react-icons/fi';
import type { AdminNavigationHandlers } from '../types/navigation';
import { PosIosSidebar } from '../components/sales/PosIosSidebar';
import { useIsMobile } from '../hooks/useIsMobile';
import { useTableWindow } from '../hooks/useTableWindow';
import { getTableExportUrl } from '../lib/api';
import { formatCurrency, formatDateTime, formatSplitDateTimeParts, parseDateTimestamp, parseLocalDateBoundary } from '../lib/format';
import { normalizeSearchText } from '../lib/text';
import type { DocumentStatus, InvoiceTab, PaymentMethod, PosDocumentState, PosLineItem } from '../types/sales';
import { IosDateFilterPopover, type DatePreset } from '../components/common/IosDateFilterPopover';
import { ReturnDetailSheetModal } from '../components/modals/ReturnDetailSheetModal';
import { ModalShell } from '../components/modals/ModalShell';

export type OrderReturnRow = {
  id: string;
  version?: number;
  code: string;
  createdAt?: string;
  originalCreatedAt?: string;
  invoiceDate?: string;
  completedAt?: string;
  customerId?: string;
  customerCode?: string;
  customerName: string;
  customerPhone?: string;
  staff: string;
  total: number;
  amountDue?: number;
  paidAmount: number;
  refundAmount?: number;
  debtOffsetAmount?: number;
  paymentMethod?: PaymentMethod;
  status: string;
  rawStatus?: DocumentStatus;
  note?: string;
  referenceDocumentId?: string;
  revisionOfId?: string;
  adjustedById?: string;
  isHistorical?: boolean;
  fee?: number;
  items?: PosLineItem[];
  returnValue?: number;
  exchangeValue?: number;
  extraPaidAmount?: number;
  extraDebtAmount?: number;
  returnBalance?: number;
};

export function getReturnRawStatus(item: OrderReturnRow): DocumentStatus {
  if (item.rawStatus) return item.rawStatus;
  const s = item.status?.toLowerCase().trim() || '';
  if (s.includes('đã trả') || s.includes('hoàn thành') || s === 'completed') return 'completed';
  if (s.includes('hủy') || s.includes('huỷ') || s === 'cancelled') return 'cancelled';
  return 'draft';
}

function formatSplitDateTime(value?: string | number | Date | null) {
  return formatSplitDateTimeParts(value, '--', '');
}

function getStatusBadge(status: DocumentStatus) {
  switch (status) {
    case 'completed':
      return {
        label: 'Đã trả hàng',
        className: 'bg-emerald-500/10 text-[#248A3D] border-emerald-500/20'
      };
    case 'cancelled':
      return {
        label: 'Đã hủy',
        className: 'bg-rose-500/10 text-[#D70015] border-rose-500/20'
      };
    default:
      return {
        label: 'Phiếu tạm',
        className: 'bg-black/[0.05] text-[#636366] border-black/[0.08]'
      };
  }
}

// Search cache using WeakMap for instantaneous lookups without string allocation
const returnSearchCache = new WeakMap<OrderReturnRow, string>();
function getCachedReturnSearch(item: OrderReturnRow): string {
  let cached = returnSearchCache.get(item);
  if (!cached) {
    cached = normalizeSearchText(
      `${item.code} ${(item as any).originalCode || ''} ${item.customerName || ''} ${item.customerCode || ''} ${item.customerPhone || ''} ${item.staff || ''} ${item.referenceDocumentId || ''} ${item.note || ''}`
    );
    returnSearchCache.set(item, cached);
  }
  return cached;
}

// ---------------------------------------------------------------------------
// High-Performance Memoized Desktop Table Row (Đã bỏ cột Người bán theo yêu cầu)
// ---------------------------------------------------------------------------
interface ReturnDesktopRowProps {
  item: OrderReturnRow;
  isSelected: boolean;
  onSelect: (item: OrderReturnRow) => void;
}

const ReturnDesktopRow = React.memo(
  function ReturnDesktopRow({ item, isSelected, onSelect }: ReturnDesktopRowProps) {
    const raw = getReturnRawStatus(item);
    const dt = formatSplitDateTime(item.invoiceDate ?? item.originalCreatedAt ?? item.createdAt);

    return (
      <tr
        onClick={() => onSelect(item)}
        className={`hover:bg-black/[0.02] transition cursor-pointer select-none ${
          isSelected ? 'bg-blue-50/40' : 'bg-white'
        }`}
      >
        <td className="py-3 pl-4 pr-3 w-[140px] min-w-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelect(item);
            }}
            className="font-bold text-[#007AFF] hover:underline tracking-tight text-[13px] font-mono truncate block text-left cursor-pointer"
            title={item.code}
          >
            {item.code}
          </button>
        </td>
        <td className="py-3 px-3 w-[120px] min-w-0">
          <div className="flex flex-col justify-center leading-tight">
            <span className="tabular-nums font-semibold text-[#1C1C1E] text-[12.5px] whitespace-nowrap">
              {dt.time}
            </span>
            <span className="tabular-nums text-[11px] text-[#8E8E93] whitespace-nowrap mt-0.5">
              {dt.date}
            </span>
          </div>
        </td>
        <td className="py-3 px-3 min-w-[200px]">
          <div className="flex flex-col justify-center leading-tight">
            <span className="font-bold text-[#1C1C1E] text-[12.5px] uppercase tracking-tight truncate block" title={item.customerName}>
              {item.customerName || 'Khách lẻ'}
            </span>
            {item.customerCode ? (
              <span className="tabular-nums font-mono text-[11px] text-[#8E8E93] font-medium mt-0.5 truncate block" title={item.customerCode}>
                {item.customerCode}
              </span>
            ) : null}
          </div>
        </td>
        <td className="py-3 px-3 text-right font-mono font-bold tabular-nums text-[#1C1C1E] text-[13.5px] whitespace-nowrap w-[130px] min-w-0">
          {formatCurrency(item.total)}
        </td>
        <td className="py-3 px-3 text-right font-mono font-bold tabular-nums text-[#007AFF] text-[13.5px] whitespace-nowrap w-[130px] min-w-0">
          {formatCurrency(item.amountDue ?? item.total)}
        </td>
        <td className="py-3 px-3 text-right whitespace-nowrap w-[130px] min-w-0">
          {item.paidAmount > 0 ? (
            <span className="tabular-nums font-extrabold text-[#34C759] text-[13.5px]">
              {formatCurrency(item.paidAmount)}
            </span>
          ) : (
            <span className="tabular-nums font-medium text-[#8E8E93] text-[13.5px]">0</span>
          )}
        </td>
        <td className="py-3 pr-4 pl-3 text-center whitespace-nowrap w-[120px] min-w-0">
          <span
            className={`inline-flex min-w-[76px] justify-center whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-bold leading-normal ${
              raw === 'completed'
                ? 'bg-[#34C759]/[0.12] text-[#248A3D]'
                : raw === 'cancelled'
                ? 'bg-neutral-200 text-neutral-600'
                : 'bg-[#FF9500]/[0.12] text-[#B25000]'
            }`}
          >
            {item.status || (raw === 'completed' ? 'Đã trả' : raw === 'cancelled' ? 'Đã hủy' : 'Phiếu tạm')}
          </span>
        </td>
      </tr>
    );
  },
  (prev, next) => prev.isSelected === next.isSelected && prev.item === next.item
);

// ---------------------------------------------------------------------------
// High-Performance Memoized Mobile Card
// ---------------------------------------------------------------------------
interface ReturnMobileCardProps {
  item: OrderReturnRow;
  onSelect: (item: OrderReturnRow) => void;
}

const ReturnMobileCard = React.memo(
  function ReturnMobileCard({ item, onSelect }: ReturnMobileCardProps) {
    const raw = getReturnRawStatus(item);
    const statusInfo = getStatusBadge(raw);

    return (
      <div
        onClick={() => onSelect(item)}
        className="p-3.5 bg-white rounded-[16px] border border-black/[0.06] shadow-sm active:bg-black/[0.02] cursor-pointer space-y-2"
      >
        <div className="flex items-center justify-between">
          <span className="font-mono font-bold text-rose-600 text-sm">
            {item.code}
          </span>
          <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold border ${statusInfo.className}`}>
            {statusInfo.label}
          </span>
        </div>
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-[#1C1C1E]">{item.customerName || 'Khách lẻ'}</span>
          <span className="font-bold tabular-nums text-sm text-rose-600">{formatCurrency(item.total)}</span>
        </div>
        <div className="text-[11px] text-[#8E8E93] flex items-center justify-between">
          <span>{formatDateTime(item.invoiceDate ?? item.originalCreatedAt ?? item.createdAt)}</span>
          <span>Đã trả: {formatCurrency(item.paidAmount)}</span>
        </div>
      </div>
    );
  },
  (prev, next) => prev.item === next.item
);

export type OrderReturnsPageProps = AdminNavigationHandlers & {
  returns: OrderReturnRow[];
  onCreateReturnTab?: () => void | Promise<void>;
  onOpenReturnInvoiceModal: () => void;
  onOpenEditReturnModal?: (invoice: OrderReturnRow) => void | boolean | Promise<boolean | void>;
  onOpenReturnViewTab?: (invoice: OrderReturnRow) => void;
  onPrintReturn?: (returnId: string) => Promise<void> | void;
  onDeleteReturn?: (invoice: OrderReturnRow) => Promise<void> | void;
  staffName?: string;
  tabs?: InvoiceTab[];
  activeTabId?: string;
  onSelectTab?: (id: string) => void;
  activeItemCount?: number;
  onOpenCustomerModal?: () => void;
  onOpenPaymentReceiptModal?: () => void;
  onLogout?: () => void;
};

export function OrderReturnsPage(props: OrderReturnsPageProps) {
  const {
    returns = [],
    onCreateReturnTab,
    onOpenReturnInvoiceModal,
    onOpenEditReturnModal,
    onOpenReturnViewTab,
    onPrintReturn,
    onDeleteReturn,
    staffName,
    tabs,
    activeTabId,
    onSelectTab,
    activeItemCount,
    onOpenCustomerModal,
    onOpenPaymentReceiptModal,
    onBackToPos
  } = props;

  const isMobile = useIsMobile();
  const filterBtnRef = useRef<HTMLButtonElement>(null);

  // Filters State
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [isDateFilterOpen, setIsDateFilterOpen] = useState(false);
  const [datePreset, setDatePreset] = useState<DatePreset>('ALL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // Status Filter State (Top-right pill bar matching OrderInvoicesPage / hoa don.html)
  const [statusFilters, setStatusFilters] = useState<Set<string>>(() => new Set(['draft', 'completed']));

  const countAll = returns.length;
  const countDraft = useMemo(() => returns.filter((r) => getReturnRawStatus(r) === 'draft').length, [returns]);
  const countCompleted = useMemo(() => returns.filter((r) => getReturnRawStatus(r) === 'completed').length, [returns]);
  const countCancelled = useMemo(() => returns.filter((r) => getReturnRawStatus(r) === 'cancelled').length, [returns]);

  const isAllActive =
    statusFilters.has('draft') &&
    statusFilters.has('completed') &&
    (countCancelled === 0 || statusFilters.has('cancelled'));
  const isDraftActive = statusFilters.has('draft');
  const isCompletedActive = statusFilters.has('completed');
  const isCancelledActive = statusFilters.has('cancelled');

  const toggleDraft = useCallback(() => {
    setStatusFilters((prev) => {
      const next = new Set(prev);
      if (next.has('draft')) {
        next.delete('draft');
      } else {
        next.add('draft');
      }
      return next;
    });
  }, []);

  const toggleCompleted = useCallback(() => {
    setStatusFilters((prev) => {
      const next = new Set(prev);
      if (next.has('completed')) {
        next.delete('completed');
      } else {
        next.add('completed');
      }
      return next;
    });
  }, []);

  const toggleCancelled = useCallback(() => {
    setStatusFilters((prev) => {
      const next = new Set(prev);
      if (next.has('cancelled')) {
        next.delete('cancelled');
      } else {
        next.add('cancelled');
      }
      return next;
    });
  }, []);

  const selectAllStatuses = useCallback(() => {
    setStatusFilters(new Set(['draft', 'completed', ...(countCancelled > 0 ? ['cancelled'] : [])]));
  }, [countCancelled]);

  // Selected Return Sheet
  const [sheetDetailReturn, setSheetDetailReturn] = useState<OrderReturnRow | null>(null);
  const [deletingReturn, setDeletingReturn] = useState<OrderReturnRow | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  // Stable handlers for sheet modal to preserve React.memo
  const handleOpenSheetDetail = useCallback((item: OrderReturnRow) => {
    setSheetDetailReturn(item);
  }, []);

  const handleCloseSheetDetail = useCallback(() => {
    if (deletingReturn) return;
    setSheetDetailReturn(null);
  }, [deletingReturn]);

  const handleOpenEditDetail = useCallback(
    async (doc: OrderReturnRow) => {
      const opened = await onOpenEditReturnModal?.(doc);
      if (opened !== false) {
        setSheetDetailReturn(null);
      }
      return opened;
    },
    [onOpenEditReturnModal]
  );

  const handleDeleteDetail = useCallback((doc: OrderReturnRow) => {
    setDeletingReturn(doc);
    setDeleteError('');
  }, []);

  // Handle + Trả hàng click -> opens return tab/slip out in POS!
  const handleCreateReturnClick = useCallback(() => {
    if (onOpenReturnInvoiceModal) {
      onOpenReturnInvoiceModal();
    } else if (onCreateReturnTab) {
      void onCreateReturnTab();
    } else if (onBackToPos) {
      onBackToPos();
    }
  }, [onOpenReturnInvoiceModal, onCreateReturnTab, onBackToPos]);

  // Filter returns with cached search and precomputed timestamp boundaries
  const visibleReturns = useMemo(() => {
    const normalized = normalizeSearchText(deferredQuery);
    const startTimestamp = startDate ? parseLocalDateBoundary(startDate, false) : null;
    const endTimestamp = endDate ? parseLocalDateBoundary(endDate, true) : null;

    return returns.filter((item) => {
      const raw = getReturnRawStatus(item);

      // 1. Status Filter
      if (!statusFilters.has(raw)) {
        return false;
      }

      // 2. Date Filter
      if (startTimestamp !== null || endTimestamp !== null) {
        const dateToCompare = item.invoiceDate ?? item.originalCreatedAt ?? item.createdAt;
        const entryTime = parseDateTimestamp(dateToCompare);
        if (Number.isNaN(entryTime)) return false;
        if (startTimestamp !== null && entryTime < startTimestamp) return false;
        if (endTimestamp !== null && entryTime > endTimestamp) return false;
      }

      // 3. Query Search
      if (normalized) {
        const haystack = getCachedReturnSearch(item);
        if (!haystack.includes(normalized)) {
          return false;
        }
      }

      return true;
    });
  }, [returns, deferredQuery, statusFilters, startDate, endDate]);

  // Financial Summaries
  const { sumTotal, sumPaid } = useMemo(() => {
    return visibleReturns.reduce(
      (acc, item) => {
        acc.sumTotal += item.total ?? 0;
        acc.sumPaid += item.paidAmount ?? 0;
        return acc;
      },
      { sumTotal: 0, sumPaid: 0 }
    );
  }, [visibleReturns]);

  const {
    scrollContainerRef: desktopScrollRef,
    startIndex: returnStartIndex,
    endIndex: returnEndIndex,
    topSpacerPx: returnTopSpacerPx,
    bottomSpacerPx: returnBottomSpacerPx
  } = useTableWindow({
    totalCount: isMobile ? 0 : visibleReturns.length,
    rowHeight: 59,
    overscan: 10,
    threshold: 40
  });

  const windowedDesktopReturns = useMemo(
    () => (isMobile ? [] : visibleReturns.slice(returnStartIndex, returnEndIndex)),
    [isMobile, visibleReturns, returnStartIndex, returnEndIndex]
  );

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#F2F2F7] p-2 md:p-3 font-sans text-neutral-900 antialiased">
      {/* Sidebar Desktop */}
      {!isMobile && (
        <PosIosSidebar
          staffName={staffName}
          activePage="order-returns"
          activeTabId={activeTabId}
          tabs={tabs}
          onSelectTab={onSelectTab}
          activeItemCount={activeItemCount}
          onBackToPos={props.onBackToPos}
          onOpenDashboard={props.onOpenDashboard}
          onOpenInventoryPage={props.onOpenInventoryPage}
          onOpenInventoryAuditPage={props.onOpenInventoryAuditPage}
          onOpenOrdersPage={props.onOpenOrdersPage}
          onOpenOrderInvoicesPage={props.onOpenOrderInvoicesPage}
          onOpenOrderReturnsPage={props.onOpenOrderReturnsPage}
          onOpenCustomersPage={props.onOpenCustomersPage}
          onOpenSuppliersPage={props.onOpenSuppliersPage}
          onOpenPurchaseOrdersPage={props.onOpenPurchaseOrdersPage}
          onOpenPurchaseReturnsPage={props.onOpenPurchaseReturnsPage}
          onOpenCashbookPage={props.onOpenCashbookPage}
          onOpenReportsPage={props.onOpenReportsPage}
          onOpenStaffPage={props.onOpenStaffPage}
          onOpenPrintTemplatesPage={props.onOpenPrintTemplatesPage}
          onOpenReturnInvoiceModal={onOpenReturnInvoiceModal}
          onOpenPaymentReceiptModal={onOpenPaymentReceiptModal}
          onLogout={props.onLogout}
        />
      )}

      {/* Main Workspace Area (iOS High-End Design, Hardware-Accelerated Solid Surface) */}
      <main className="flex min-w-0 flex-1 flex-col overflow-hidden gap-2.5">
        {/* Mobile Header (< md) */}
        {isMobile ? (
          <header className="sticky top-0 z-40 flex h-14 shrink-0 items-center justify-between border border-black/[0.08] rounded-[18px] bg-white px-3 shadow-sm">
            <div className="flex items-center gap-2 min-w-0">
              {onBackToPos && (
                <button
                  type="button"
                  onClick={onBackToPos}
                  className="flex h-9 w-9 items-center justify-center rounded-xl bg-black/[0.05] text-[#1C1C1E] active:bg-black/[0.1] cursor-pointer shrink-0"
                  title="Quay lại POS"
                >
                  <FiArrowLeft size={18} />
                </button>
              )}
              <div className="min-w-0">
                <h1 className="font-bold text-[#1C1C1E] text-sm truncate">
                  Trả hàng
                </h1>
                <div className="text-[11px] text-[#636366] font-semibold tabular-nums">
                  {visibleReturns.length} phiếu hiển thị
                </div>
              </div>
            </div>

            <button
              type="button"
              className="flex h-9 items-center gap-1.5 rounded-[10px] bg-[#007AFF] px-3.5 text-xs font-bold text-white shadow-sm shadow-blue-500/20 active:bg-[#0056B3] transition cursor-pointer"
              onClick={handleCreateReturnClick}
            >
              <FiPlus size={15} />
              <span>Trả hàng</span>
            </button>
          </header>
        ) : (
          /* 1. HEADER CHÍNH (TIÊU ĐỀ + SEGMENTED CONTROLS + NÚT HÀNH ĐỘNG TỪ hoa don.html) */
          <header className="h-[52px] px-3.5 bg-white border border-black/[0.08] rounded-[18px] flex items-center justify-between gap-3 shrink-0 shadow-sm">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-[10px] bg-rose-500/10 text-[#D70015] flex items-center justify-center font-bold shrink-0">
                  <FiRotateCcw size={17} />
                </span>
                <h1 className="font-bold text-[16px] text-[#1C1C1E] tracking-tight truncate">
                  Trả hàng
                </h1>
                <span className="px-2.5 py-0.5 rounded-full bg-black/[0.05] text-[#636366] text-[11.5px] font-bold tabular-nums shrink-0">
                  {visibleReturns.length} / {returns.length} phiếu trả
                </span>
              </div>

              {/* iPadOS Segmented Control: [Đặt hàng] [Hóa đơn] [Trả hàng (Active)] */}
              <div className="hidden md:flex items-center p-0.5 rounded-[10px] bg-[#767680]/[0.1] text-[12px] font-medium ml-1">
                <button
                  type="button"
                  onClick={props.onOpenOrdersPage}
                  className="ios-press px-3 py-1 rounded-[8px] text-[#636366] hover:text-[#1C1C1E] transition cursor-pointer"
                >
                  Đặt hàng
                </button>
                <button
                  type="button"
                  onClick={props.onOpenOrderInvoicesPage}
                  className="ios-press px-3 py-1 rounded-[8px] text-[#636366] hover:text-[#1C1C1E] transition cursor-pointer"
                >
                  Hóa đơn
                </button>
                <button
                  type="button"
                  className="ios-press px-3 py-1 rounded-[8px] bg-white text-[#007AFF] font-bold shadow-sm cursor-default"
                >
                  Trả hàng
                </button>
              </div>
            </div>

            {/* Quick Header Actions: + Trả hàng & Xuất file */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                aria-label="Trả hàng"
                className="ios-press h-[34px] px-3.5 rounded-[10px] bg-[#007AFF] hover:bg-[#0056B3] text-white font-bold text-[12.5px] flex items-center gap-1.5 shadow-sm shadow-blue-500/20 cursor-pointer"
                onClick={handleCreateReturnClick}
              >
                <FiPlus size={15} />
                <span>Trả hàng</span>
              </button>

              <a
                href={getTableExportUrl('returns')}
                onClick={(e) => { e.currentTarget.href = getTableExportUrl('returns'); }}
                download="returns.csv"
                className="ios-press h-[34px] px-3 rounded-[10px] bg-white hover:bg-black/[0.03] border border-black/[0.08] text-[#1C1C1E] font-semibold text-[12.5px] flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                <FiDownload size={14} className="text-[#636366]" />
                <span>Xuất file</span>
              </a>
            </div>
          </header>
        )}

        {/* 2. THANH TÌM KIẾM SPOTLIGHT + BỘ LỌC THỜI GIAN + BỘ LỌC TRẠNG THÁI (LÀM GIỐNG TAB HÓA ĐƠN) */}
        <section className="h-[46px] px-3.5 bg-white border border-black/[0.08] rounded-[16px] flex items-center justify-between gap-3 shrink-0 shadow-sm relative z-20">
          <div className="flex items-center gap-2 flex-1 max-w-xl relative">
            {/* Nút Mở bộ lọc thời gian */}
            <div className="relative">
              <button
                ref={filterBtnRef}
                type="button"
                title="Mở bộ lọc thời gian"
                onClick={() => setIsDateFilterOpen((prev) => !prev)}
                className="ios-press h-[32px] px-3 rounded-[9px] bg-[#767680]/[0.08] hover:bg-[#767680]/[0.14] text-[#1C1C1E] font-semibold text-[12px] flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <FiSliders className="w-3.5 h-3.5 text-[#007AFF]" />
                <span>Mở bộ lọc</span>
                {(startDate || endDate) && <span className="w-2 h-2 rounded-full bg-[#007AFF]" />}
              </button>

              <IosDateFilterPopover
                isOpen={isDateFilterOpen}
                onClose={() => setIsDateFilterOpen(false)}
                preset={datePreset}
                startDate={startDate}
                endDate={endDate}
                onApply={(p, s, e) => {
                  setDatePreset(p);
                  setStartDate(s);
                  setEndDate(e);
                  setIsDateFilterOpen(false);
                }}
                onReset={() => {
                  setDatePreset('ALL');
                  setStartDate('');
                  setEndDate('');
                  setIsDateFilterOpen(false);
                }}
                triggerRef={filterBtnRef}
              />
            </div>

            {/* Input Spotlight Search */}
            <div className="relative flex-1">
              <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8E8E93] w-3.5 h-3.5" />
              <input
                type="text"
                placeholder="Theo mã phiếu trả, mã HĐ gốc, khách hàng, số điện thoại..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="w-full h-[32px] pl-8 pr-7 rounded-[9px] bg-[#767680]/[0.08] text-[12.5px] text-[#1C1C1E] placeholder:text-[#8E8E93] border-none focus:outline-none focus:ring-1 focus:ring-[#007AFF]/40"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[#8E8E93] hover:text-[#1C1C1E]"
                >
                  <FiX size={13} />
                </button>
              )}
            </div>
          </div>

          {/* 3. BỘ LỌC PHÂN LOẠI TRẠNG THÁI PHÍA TRÊN BÊN PHẢI (CHUẨN CAPSULE TAB HÓA ĐƠN) */}
          <div className="flex items-center gap-2">
            <div className="hidden sm:flex items-center p-0.5 rounded-[9px] bg-[#767680]/[0.1] text-[11.5px] font-semibold">
              <button
                type="button"
                onClick={selectAllStatuses}
                className={`ios-press px-2.5 py-1 rounded-[7px] transition cursor-pointer ${
                  isAllActive ? 'bg-white text-[#007AFF] font-bold shadow-sm' : 'text-[#636366] hover:text-[#1C1C1E]'
                }`}
              >
                <span>Tất cả</span> <span className="tabular-nums font-normal ml-0.5">({countAll})</span>
              </button>

              <label
                className={`ios-press px-2.5 py-1 rounded-[7px] transition cursor-pointer select-none flex items-center ${
                  isDraftActive && !isAllActive
                    ? 'bg-white text-[#FF9500] font-bold shadow-sm'
                    : isDraftActive
                    ? 'text-[#FF9500]'
                    : 'text-[#8E8E93] hover:text-[#1C1C1E]'
                }`}
              >
                <input
                  type="checkbox"
                  aria-label="Phiếu tạm"
                  checked={isDraftActive}
                  onChange={toggleDraft}
                  className="sr-only"
                />
                <span>Phiếu tạm</span> <span className="tabular-nums font-normal ml-0.5">({countDraft})</span>
              </label>

              <label
                className={`ios-press px-2.5 py-1 rounded-[7px] transition cursor-pointer select-none flex items-center ${
                  isCompletedActive && !isAllActive
                    ? 'bg-white text-[#248A3D] font-bold shadow-sm'
                    : isCompletedActive
                    ? 'text-[#248A3D]'
                    : 'text-[#8E8E93] hover:text-[#1C1C1E]'
                }`}
              >
                <input
                  type="checkbox"
                  aria-label="Đã trả"
                  checked={isCompletedActive}
                  onChange={toggleCompleted}
                  className="sr-only"
                />
                <span>Đã trả</span> <span className="tabular-nums font-normal ml-0.5">({countCompleted})</span>
              </label>

              <label
                className={`ios-press px-2.5 py-1 rounded-[7px] transition cursor-pointer select-none flex items-center ${
                  isCancelledActive && !isAllActive
                    ? 'bg-white text-[#FF3B30] font-bold shadow-sm'
                    : isCancelledActive
                    ? 'text-[#FF3B30]'
                    : 'text-[#8E8E93] hover:text-[#1C1C1E]'
                }`}
              >
                <input
                  type="checkbox"
                  aria-label="Đã hủy"
                  checked={isCancelledActive}
                  onChange={toggleCancelled}
                  className="sr-only"
                />
                <span>Đã hủy</span> <span className="tabular-nums font-normal ml-0.5">({countCancelled})</span>
              </label>
            </div>
          </div>
        </section>

        {/* 3. BẢNG DỮ LIỆU TRẢ HÀNG CHUẨN SỐ HỌC TÀI CHÍNH (Đã xóa cột Người bán) */}
        <section className="flex-1 min-h-0 bg-white rounded-[20px] border border-black/[0.08] shadow-sm overflow-hidden flex flex-col">
          {isMobile ? (
            /* Mobile Cards */
            <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
              {/* Mobile Quick Status Filter Chips (Giống Tab Hóa đơn) */}
              <div className="flex items-center gap-1.5 pb-1 overflow-x-auto no-scrollbar">
                <button
                  type="button"
                  onClick={selectAllStatuses}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 transition ${
                    isAllActive
                      ? 'bg-[#007AFF] text-white shadow-sm'
                      : 'bg-black/[0.04] text-[#636366] active:bg-black/[0.08]'
                  }`}
                >
                  Tất cả ({countAll})
                </button>
                <button
                  type="button"
                  onClick={toggleDraft}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 transition ${
                    isDraftActive && !isAllActive
                      ? 'bg-[#FF9500] text-white shadow-sm'
                      : 'bg-black/[0.04] text-[#636366] active:bg-black/[0.08]'
                  }`}
                >
                  Phiếu tạm ({countDraft})
                </button>
                <button
                  type="button"
                  onClick={toggleCompleted}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 transition ${
                    isCompletedActive && !isAllActive
                      ? 'bg-[#248A3D] text-white shadow-sm'
                      : 'bg-black/[0.04] text-[#636366] active:bg-black/[0.08]'
                  }`}
                >
                  Đã trả ({countCompleted})
                </button>
                <button
                  type="button"
                  onClick={toggleCancelled}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 transition ${
                    isCancelledActive && !isAllActive
                      ? 'bg-[#FF3B30] text-white shadow-sm'
                      : 'bg-black/[0.04] text-[#636366] active:bg-black/[0.08]'
                  }`}
                >
                  Đã hủy ({countCancelled})
                </button>
              </div>

              {visibleReturns.length > 0 ? (
                visibleReturns.map((item) => (
                  <ReturnMobileCard
                    key={item.id}
                    item={item}
                    onSelect={handleOpenSheetDetail}
                  />
                ))
              ) : (
                <div className="py-12 text-center text-neutral-400 text-sm">
                  Không tìm thấy phiếu trả hàng nào
                </div>
              )}
            </div>
          ) : (
            /* Desktop High-Density Table */
            <div ref={desktopScrollRef} className="flex-1 overflow-y-auto overflow-x-hidden min-h-0 custom-scrollbar will-change-scroll">
              <table className="w-full border-collapse text-left table-fixed min-w-full">
                {/* THEAD CỐ ĐỊNH (Đã xóa cột Người bán, phân bổ lại độ rộng) */}
                <thead className="sticky top-0 z-10 w-full min-w-full border-b border-black/[0.08] bg-[#F7F7FA] text-[11px] font-bold uppercase tracking-wider text-[#636366] select-none">
                  <tr>
                    <th className="py-3 pl-4 pr-3 w-[140px] min-w-0 truncate" title="Mã trả hàng">Mã trả hàng</th>
                    <th className="py-3 px-3 w-[120px] min-w-0 whitespace-nowrap" title="Thời gian">Thời gian</th>
                    <th className="py-3 px-3 min-w-[200px] truncate" title="Khách hàng">Khách hàng</th>
                    <th className="py-3 px-3 w-[130px] text-right min-w-0 truncate" title="Tổng tiền hàng">Tổng tiền hàng</th>
                    <th className="py-3 px-3 w-[130px] text-right min-w-0 truncate" title="Cần trả khách">Cần trả khách</th>
                    <th className="py-3 px-3 w-[130px] text-right min-w-0 truncate" title="Đã trả">Đã trả</th>
                    <th className="py-3 pr-4 pl-3 w-[120px] text-center min-w-0 whitespace-nowrap" title="Trạng thái">Trạng thái</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05] text-[13px]">
                  {windowedDesktopReturns.length > 0 ? (
                    <>
                      {returnTopSpacerPx > 0 && (
                        <tr aria-hidden="true" data-virtual-spacer="top" style={{ height: `${returnTopSpacerPx}px` }}>
                          <td colSpan={7} className="p-0 border-0 leading-none" style={{ height: `${returnTopSpacerPx}px` }} />
                        </tr>
                      )}
                      {windowedDesktopReturns.map((item) => (
                        <ReturnDesktopRow
                          key={item.id}
                          item={item}
                          isSelected={sheetDetailReturn?.id === item.id}
                          onSelect={handleOpenSheetDetail}
                        />
                      ))}
                      {returnBottomSpacerPx > 0 && (
                        <tr aria-hidden="true" data-virtual-spacer="bottom" style={{ height: `${returnBottomSpacerPx}px` }}>
                          <td colSpan={7} className="p-0 border-0 leading-none" style={{ height: `${returnBottomSpacerPx}px` }} />
                        </tr>
                      )}
                    </>
                  ) : (
                    <tr>
                      <td colSpan={7} className="py-16 text-center text-[#8E8E93] text-sm">
                        Không tìm thấy phiếu trả hàng nào phù hợp.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* TFOOT TỔNG KẾT TIỀN TRẢ & ĐÃ HOÀN */}
          <footer className="bg-[#F9F9FB] border-t border-black/[0.08] font-bold text-[12.5px] text-[#1C1C1E] py-2.5 px-4 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-3">
              <span className="uppercase tracking-wider text-[11px] text-[#8E8E93]">TỔNG CỘNG</span>
              <span className="text-[#8E8E93] text-[11.5px] tabular-nums">{visibleReturns.length} phiếu trả hàng</span>
            </div>
            <div className="flex items-center gap-6">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-[#8E8E93] font-medium">Tổng tiền hàng trả:</span>
                <span className="tabular-nums font-extrabold text-[13.5px] text-rose-600">{formatCurrency(sumTotal)}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-[#8E8E93] font-medium">Đã trả khách:</span>
                <span className="tabular-nums font-extrabold text-[13.5px] text-[#34C759]">{formatCurrency(sumPaid)}</span>
              </div>
            </div>
          </footer>
        </section>
      </main>

      {/* MODAL CHI TIẾT PHIẾU TRẢ HÀNG (ReturnDetailSheetModal) - Guaranteed Stable Callback References */}
      <ReturnDetailSheetModal
        returnDoc={sheetDetailReturn}
        onClose={handleCloseSheetDetail}
        onPrint={onPrintReturn}
        onOpenEdit={onOpenEditReturnModal ? handleOpenEditDetail : undefined}
        onDelete={onDeleteReturn ? handleDeleteDetail : undefined}
        onOpenViewTab={onOpenReturnViewTab}
      />

      {/* MODAL XÁC NHẬN XÓA PHIẾU TRẢ HÀNG */}
      {deletingReturn ? (
        <ModalShell
          onClose={() => {
            if (!isDeleting) {
              setDeletingReturn(null);
              setDeleteError('');
            }
          }}
          title="Xác nhận xóa phiếu trả hàng"
          maxWidthClassName="max-w-lg"
          zIndexClassName="z-[200]"
          footer={
            <div className="flex justify-end gap-3">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => {
                  setDeletingReturn(null);
                  setDeleteError('');
                }}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={isDeleting}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 transition disabled:opacity-50"
                onClick={async () => {
                  if (!onDeleteReturn) return;
                  setIsDeleting(true);
                  setDeleteError('');
                  try {
                    await onDeleteReturn(deletingReturn);
                    setDeletingReturn(null);
                    setSheetDetailReturn(null);
                  } catch (err: any) {
                    setDeleteError(err?.message || 'Không thể xóa phiếu trả hàng');
                  } finally {
                    setIsDeleting(false);
                  }
                }}
              >
                {isDeleting ? 'Đang xóa...' : 'Xóa phiếu trả hàng'}
              </button>
            </div>
          }
        >
          <div className="space-y-4 p-4 text-sm">
            <p className="text-base font-semibold text-slate-800">
              Bạn có chắc chắn muốn xóa phiếu trả hàng <span className="text-red-600 font-bold">{deletingReturn.code}</span>?
            </p>

            {deleteError ? (
              <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700 font-medium">
                ⚠️ {deleteError}
              </div>
            ) : null}

            <div className="space-y-2 rounded-lg bg-slate-50 p-3 text-slate-700">
              <div className="flex justify-between">
                <span className="text-slate-500">Mã phiếu:</span>
                <span className="font-semibold">{deletingReturn.code}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Khách hàng:</span>
                <span className="font-medium">{deletingReturn.customerName} ({deletingReturn.customerCode})</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Hóa đơn gốc:</span>
                <span className="font-medium">{(deletingReturn as any).referenceDocumentCode ?? deletingReturn.referenceDocumentId ?? '--'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Ngày:</span>
                <span>{formatDateTime(deletingReturn.invoiceDate ?? deletingReturn.createdAt)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Tổng tiền hàng trả:</span>
                <span className="font-bold text-slate-800">{formatCurrency(deletingReturn.returnValue ?? deletingReturn.total)}</span>
              </div>
              {Number(deletingReturn.exchangeValue || 0) > 0 ? (
                <div className="flex justify-between">
                  <span className="text-slate-500">Tổng tiền hàng đổi:</span>
                  <span className="font-bold text-blue-700">{formatCurrency(deletingReturn.exchangeValue ?? 0)}</span>
                </div>
              ) : null}
              <div className="flex justify-between border-t pt-1 font-medium">
                <span className="text-slate-600">Chênh lệch:</span>
                <span className="font-bold">{formatCurrency(deletingReturn.returnBalance ?? (deletingReturn.refundAmount ? deletingReturn.refundAmount : 0))}</span>
              </div>
            </div>

            {getReturnRawStatus(deletingReturn) === 'completed' ? (
              <div className="space-y-1.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                <div className="font-bold">⚠️ Cảnh báo nghiệp vụ:</div>
                <ul className="list-disc pl-4 space-y-1">
                  <li>Hoàn tác tồn kho: Trừ lại số lượng hàng trả trong kho{Number(deletingReturn.exchangeValue || 0) > 0 ? ' (và cộng lại tồn kho hàng đổi)' : ''}.</li>
                  {Number(deletingReturn.debtOffsetAmount || 0) > 0 ? (
                    <li>Phục hồi công nợ khách hàng: +{formatCurrency(deletingReturn.debtOffsetAmount ?? 0)}.</li>
                  ) : null}
                  {Number(deletingReturn.extraDebtAmount || 0) > 0 ? (
                    <li>Giảm trừ công nợ phát sinh từ đổi hàng: -{formatCurrency(deletingReturn.extraDebtAmount ?? 0)}.</li>
                  ) : null}
                  {Number(deletingReturn.refundAmount || 0) > 0 ? (
                    <li>Thu hồi khoản tiền shop đã hoàn lại trong Sổ Quỹ: -{formatCurrency(deletingReturn.refundAmount ?? 0)}.</li>
                  ) : null}
                  {Number(deletingReturn.extraPaidAmount || 0) > 0 ? (
                    <li>Thu hồi khoản tiền khách đã nộp thêm trong Sổ Quỹ: -{formatCurrency(deletingReturn.extraPaidAmount ?? 0)}.</li>
                  ) : null}
                  <li>Phục hồi số lượng có thể trả của hóa đơn gốc.</li>
                </ul>
              </div>
            ) : (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
                Phiếu tạm sẽ bị xóa hoàn toàn khỏi hệ thống mà không ảnh hưởng tồn kho hay công nợ.
              </div>
            )}
          </div>
        </ModalShell>
      ) : null}
    </div>
  );
}
