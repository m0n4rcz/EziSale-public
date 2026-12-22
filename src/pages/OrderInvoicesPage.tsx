import React, { useMemo, useState, useEffect, useRef, useCallback, memo, useDeferredValue } from 'react';
import type { CSSProperties } from 'react';
import { useToast } from '../context/ToastContext';
import { confirmActionWithCallback } from '../context/ConfirmContext';
import {
  FiCalendar,
  FiCopy,
  FiDownload,
  FiEdit2,
  FiEye,
  FiFilePlus,
  FiMaximize2,
  FiPrinter,
  FiSave,
  FiSearch,
  FiSliders,
  FiTrash2,
  FiPlus,
  FiShoppingCart,
  FiX,
  FiArrowLeft,
  FiSend,
  FiShare2,
  FiCheck,
  FiChevronRight
} from 'react-icons/fi';
import type { AdminNavigationHandlers } from '../types/navigation';
import { PosIosSidebar } from '../components/sales/PosIosSidebar';
import { useIsMobile } from '../hooks/useIsMobile';
import { useTableWindow } from '../hooks/useTableWindow';
import { MobileShareInvoiceModal } from '../components/mobile/MobileShareInvoiceModal';
import { MobileInvoiceSummaryModal } from '../components/mobile/MobileInvoiceSummaryModal';
import { MobileBottomNav } from '../components/mobile/MobileBottomNav';
import { InvoiceDetailSheetModal } from '../components/modals/InvoiceDetailSheetModal';
import { deletePosDraftDocument, generateClientToken, getPosDocumentExportUrl, getTableExportUrl, shareZaloPosDocument, openZaloConversation } from '../lib/api';
import { formatCurrency, formatDateTime, formatQty, formatQuantity, formatSplitDateTimeParts, multiplyQtyPrice, parseDateTimestamp, parseLocalDateBoundary, sumQty } from '../lib/format';
import { executeWithReturnReversalGuard } from '../lib/pos';
import { createWeakSearchIndex, normalizeSearchText } from '../lib/text';
import type { DocumentStatus, InvoiceTab, PaymentMethod, PosDocumentState, PosLineItem } from '../types/sales';

export type OrderInvoiceRow = {
  id: string;
  version?: number;
  code: string;
  originalCreatedAt?: string;
  completedAt?: string;
  createdAt?: string;
  invoiceDate?: string;
  customerCode: string;
  customerName: string;
  customerPhone?: string;
  staff: string;
  total: number;
  amountDue: number;
  paidAmount: number;
  receivedAmount?: number;
  changeAmount?: number;
  creditUsed?: number;
  amountDueAfterCredit?: number;
  items?: PosLineItem[];
  discount?: number;
  fee?: number;
  paymentMethod?: PaymentMethod;
  status: string;
  rawStatus?: DocumentStatus;
  isHistorical?: boolean;
  note?: string;
  revisionOfId?: string;
  adjustedById?: string;
  adjustmentSummary?: PosDocumentState['adjustmentSummary'];
  hasCompletedReturn?: boolean;
};

export type OrderInvoicesPageProps = AdminNavigationHandlers & {
  invoices: OrderInvoiceRow[];
  onCreateSalesTab: (clientToken?: string) => void | Promise<void>;
  onDuplicateInvoice?: (invoice: OrderInvoiceRow, clientToken?: string, selectedItemCodes?: string[]) => void | Promise<void>;
  onSelectReturnInvoice?: (invoice: OrderInvoiceRow, clientToken?: string) => void | Promise<void>;
  onOpenReturnInvoiceModal?: () => void;
  onOpenEditInvoiceModal?: (invoice: OrderInvoiceRow) => void | boolean | Promise<boolean | void>;
  onOpenInvoiceViewTab?: (invoice: OrderInvoiceRow) => void;
  onSaveInvoiceNote?: (invoice: OrderInvoiceRow, note: string) => void | Promise<void>;
  onPrintInvoice?: (invoice: OrderInvoiceRow) => void | Promise<void>;
  onShareZaloInvoice?: (invoice: OrderInvoiceRow) => void | Promise<void>;
  onCancelInvoice?: (invoice: OrderInvoiceRow) => void | boolean | Promise<boolean | void>;
  onDeleteDraftInvoice?: (invoice: OrderInvoiceRow) => void | boolean | Promise<boolean | void>;
  staffName?: string;
  tabs?: InvoiceTab[];
  activeTabId?: string;
  onSelectTab?: (id: string) => void;
  activeItemCount?: number;
  onOpenCustomerModal?: () => void;
  onOpenPaymentReceiptModal?: () => void;
  onLogout?: () => void;
};

const orderInvoiceGridStyle: CSSProperties = {
  gridTemplateColumns: '40px minmax(130px, 1.2fr) minmax(110px, 1fr) minmax(180px, 1.8fr) minmax(120px, 1.1fr) minmax(120px, 1.1fr) minmax(120px, 1.1fr) minmax(110px, 1fr)'
};
const orderInvoiceTableMinWidth = 'w-full min-w-full';
const orderInvoiceStatusCellStyle: CSSProperties = {
  justifySelf: 'center',
  whiteSpace: 'nowrap'
};
const orderInvoiceStatusBadgeStyle: CSSProperties = {
  minWidth: 76,
  flexShrink: 0,
  whiteSpace: 'nowrap'
};

export type DatePreset = 'TODAY' | 'YESTERDAY' | 'LAST_7_DAYS' | 'THIS_MONTH' | 'LAST_MONTH' | 'ALL' | 'CUSTOM';

function getDateRangeForPreset(preset: DatePreset): { startDate: string; endDate: string } {
  const today = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const formatYMD = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  switch (preset) {
    case 'TODAY': {
      const s = formatYMD(today);
      return { startDate: s, endDate: s };
    }
    case 'YESTERDAY': {
      const y = new Date(today);
      y.setDate(today.getDate() - 1);
      const s = formatYMD(y);
      return { startDate: s, endDate: s };
    }
    case 'LAST_7_DAYS': {
      const d7 = new Date(today);
      d7.setDate(today.getDate() - 6);
      return { startDate: formatYMD(d7), endDate: formatYMD(today) };
    }
    case 'THIS_MONTH': {
      const first = new Date(today.getFullYear(), today.getMonth(), 1);
      return { startDate: formatYMD(first), endDate: formatYMD(today) };
    }
    case 'LAST_MONTH': {
      const first = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      const last = new Date(today.getFullYear(), today.getMonth(), 0);
      return { startDate: formatYMD(first), endDate: formatYMD(last) };
    }
    case 'ALL':
    default:
      return { startDate: '', endDate: '' };
  }
}

function formatSplitDateTime(value?: string | number | Date | null) {
  return formatSplitDateTimeParts(value, '--', '');
}

const getCachedInvoiceSearch = createWeakSearchIndex<OrderInvoiceRow>((invoice) =>
  `${invoice.code} ${(invoice as any).originalCode ?? ''} ${invoice.customerCode} ${invoice.customerName} ${invoice.customerPhone ?? ''}`
);

function renderNoBreakText(value: string) {
  return value.replace(/\s+/g, '\u00a0');
}

export function isInvoiceAdjusted(invoice: OrderInvoiceRow): boolean {
  const id = invoice.adjustedById ?? (invoice as { adjusted_by_id?: string }).adjusted_by_id;
  return typeof id === 'string' && id.trim().length > 0;
}

export function getInvoiceRawStatus(invoice: OrderInvoiceRow): DocumentStatus {
  if (invoice.rawStatus) {
    return invoice.rawStatus;
  }

  if (invoice.status === 'Đã hủy' || invoice.status === 'cancelled') {
    return 'cancelled';
  }

  if (invoice.status === 'Hoàn thành' || invoice.status === 'completed' || invoice.status === 'Đã bán') {
    return 'completed';
  }

  return 'draft';
}

interface InvoiceDesktopRowProps {
  invoice: OrderInvoiceRow;
  isSelected: boolean;
  isChecked: boolean;
  onSelect: (invoice: OrderInvoiceRow) => void;
  onToggleCheck: (id: string, checked: boolean) => void;
}

const InvoiceDesktopRow = memo(
  function InvoiceDesktopRow({
    invoice,
    isSelected,
    isChecked,
    onSelect,
    onToggleCheck
  }: InvoiceDesktopRowProps) {
    const splitDate = formatSplitDateTime(invoice.invoiceDate ?? invoice.originalCreatedAt ?? invoice.createdAt);
    const rawStatus = getInvoiceRawStatus(invoice);
    const amountDue = invoice.amountDueAfterCredit ?? invoice.amountDue;

    return (
      <tr
        className={`border-b border-black/[0.05] transition-colors min-h-[52px] cursor-pointer ${
          isChecked
            ? 'bg-[#007AFF]/[0.05] hover:bg-[#007AFF]/[0.08]'
            : isSelected
            ? 'bg-[#007AFF]/[0.06]'
            : 'hover:bg-black/[0.02]'
        }`}
        onClick={() => onSelect(invoice)}
      >
        <td className="py-3 pl-4 pr-3 w-[130px] min-w-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelect(invoice);
            }}
            className="font-bold text-[#007AFF] hover:underline tracking-tight text-[13px] font-mono truncate block text-left cursor-pointer"
            title={invoice.code}
          >
            {invoice.code}
          </button>
        </td>

        <td className="py-3 px-3 w-[110px] min-w-0">
          <div className="flex flex-col justify-center leading-tight">
            <span className="tabular-nums font-semibold text-[#1C1C1E] text-[12.5px] whitespace-nowrap">
              {splitDate.time}
            </span>
            <span className="tabular-nums text-[11px] text-[#8E8E93] whitespace-nowrap mt-0.5">
              {splitDate.date}
            </span>
          </div>
        </td>

        <td className="py-3 px-3 min-w-[180px]">
          <div className="flex flex-col justify-center leading-tight">
            <span className="font-bold text-[#1C1C1E] text-[12.5px] uppercase tracking-tight truncate block" title={invoice.customerName}>
              {invoice.customerName}
            </span>
            {invoice.customerCode ? (
              <span className="tabular-nums font-mono text-[11px] text-[#8E8E93] font-medium mt-0.5 truncate block" title={invoice.customerCode}>
                {invoice.customerCode}
              </span>
            ) : null}
          </div>
        </td>

        <td className="py-3 px-3 text-right font-mono font-bold tabular-nums text-[#1C1C1E] text-[13.5px] whitespace-nowrap w-[120px] min-w-0">
          {formatCurrency(invoice.total)}
        </td>

        <td className="py-3 px-3 text-right font-mono font-bold tabular-nums text-[#007AFF] text-[13.5px] whitespace-nowrap w-[120px] min-w-0">
          {formatCurrency(amountDue)}
        </td>

        <td className="py-3 px-3 text-right whitespace-nowrap w-[120px] min-w-0">
          {invoice.paidAmount > 0 ? (
            <span className="tabular-nums font-extrabold text-[#34C759] text-[13.5px]">
              {formatCurrency(invoice.paidAmount)}
            </span>
          ) : (
            <span className="tabular-nums font-medium text-[#8E8E93] text-[13.5px]">0</span>
          )}
        </td>

        <td className="py-3 pr-4 pl-3 text-center whitespace-nowrap w-[110px] min-w-0" style={orderInvoiceStatusCellStyle}>
          <span
            className={`inline-flex min-w-[76px] justify-center whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-bold leading-normal ${
              rawStatus === 'completed'
                ? 'bg-[#34C759]/[0.12] text-[#248A3D]'
                : rawStatus === 'cancelled'
                ? 'bg-neutral-200 text-neutral-600'
                : 'bg-[#FF9500]/[0.12] text-[#B25000]'
            }`}
            style={orderInvoiceStatusBadgeStyle}
          >
            {renderNoBreakText(invoice.status)}
          </span>
        </td>
      </tr>
    );
  },
  (prev, next) => {
    return (
      prev.isSelected === next.isSelected &&
      prev.isChecked === next.isChecked &&
      prev.invoice === next.invoice
    );
  }
);

interface InvoiceMobileCardProps {
  invoice: OrderInvoiceRow;
  isExpanded?: boolean;
  onToggleExpand?: (id: string) => void;
  onSelectSummary?: (invoice: OrderInvoiceRow) => void;
  onOpenEdit?: (invoice: OrderInvoiceRow) => void;
  onDuplicate?: (invoice: OrderInvoiceRow) => void;
  onShareModal?: (invoice: OrderInvoiceRow) => void;
}

const InvoiceMobileCard = memo(
  function InvoiceMobileCard({
    invoice,
    onSelectSummary
  }: InvoiceMobileCardProps) {
    const rawStatus = getInvoiceRawStatus(invoice);

    return (
      <div
        className="ios-mobile-card overflow-hidden transition cursor-pointer active:bg-black/[0.03]"
        onClick={() => {
          onSelectSummary?.(invoice);
        }}
      >
        <div className="px-3.5 py-2.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono font-semibold text-[#007AFF] text-[13.5px]">
              {invoice.code}
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  rawStatus === 'completed'
                    ? 'bg-[#34C759]/[0.14] text-[#248A3D]'
                    : rawStatus === 'cancelled'
                    ? 'bg-black/[0.06] text-[#6E6E73]'
                    : 'bg-[#FF9500]/[0.14] text-[#B25000]'
                }`}
              >
                {invoice.status}
              </span>
              <FiChevronRight className="text-[#AEAEB2]" size={15} aria-hidden="true" />
            </div>
          </div>

          <div className="flex items-baseline justify-between gap-2.5">
            <span className="font-semibold text-[#1C1C1E] text-[14.5px] leading-snug truncate">
              {invoice.customerName}
            </span>
            <span className="num-display text-[15px] font-bold text-[#1C1C1E] shrink-0">
              {formatCurrency(invoice.total)} ₫
            </span>
          </div>

          <div className="flex items-center justify-between text-[12px] text-[#6E6E73]">
            <span className="num-display">{formatDateTime(invoice.invoiceDate ?? invoice.originalCreatedAt ?? invoice.createdAt)}</span>
            {invoice.amountDue > 0 ? (
              <span className="text-[#D70015] font-semibold num-display">
                Còn nợ: {formatCurrency(invoice.amountDue)} ₫
              </span>
            ) : (
              <span className="text-[#248A3D] font-semibold">
                Đã thu đủ
              </span>
            )}
          </div>
        </div>
      </div>
    );
  },
  (prev, next) => {
    return (
      prev.invoice === next.invoice
    );
  }
);

export function OrderInvoicesPage(props: OrderInvoicesPageProps) {
  const {
    invoices,
    onCreateSalesTab,
    onDuplicateInvoice,
    onSelectReturnInvoice,
    onOpenReturnInvoiceModal,
    onOpenEditInvoiceModal,
    onOpenInvoiceViewTab,
    onSaveInvoiceNote,
    onPrintInvoice,
    onShareZaloInvoice,
    onCancelInvoice,
    onDeleteDraftInvoice,
    staffName,
    tabs,
    activeTabId,
    onSelectTab,
    activeItemCount,
    onOpenCustomerModal,
    onOpenPaymentReceiptModal
  } = props;

  const [sheetDetailInvoice, setSheetDetailInvoice] = useState<OrderInvoiceRow | null>(null);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [sharingZaloInvoiceId, setSharingZaloInvoiceId] = useState<string | null>(null);
  const [savingInvoiceId, setSavingInvoiceId] = useState<string | null>(null);
  const [printingInvoiceId, setPrintingInvoiceId] = useState<string | null>(null);
  const [cancellingInvoiceId, setCancellingInvoiceId] = useState<string | null>(null);
  const [deletingDraftId, setDeletingDraftId] = useState<string | null>(null);
  const [duplicatingInvoiceId, setDuplicatingInvoiceId] = useState<string | null>(null);
  const [isCreatingSalesTab, setIsCreatingSalesTab] = useState(false);
  const [creatingReturnInvoiceId, setCreatingReturnInvoiceId] = useState<string | null>(null);
  const [printError, setPrintError] = useState('');
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);

  // Date Filter Popover State (bo loc.html)
  const [isDateFilterOpen, setIsDateFilterOpen] = useState(false);
  const [dateFilter, setDateFilter] = useState<'all' | 'custom'>('all');
  const [datePreset, setDatePreset] = useState<DatePreset>('ALL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [tempPreset, setTempPreset] = useState<DatePreset>('ALL');
  const [tempStartDate, setTempStartDate] = useState('');
  const [tempEndDate, setTempEndDate] = useState('');

  const popoverRef = useRef<HTMLDivElement>(null);
  const filterBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        isDateFilterOpen &&
        popoverRef.current &&
        !popoverRef.current.contains(event.target as Node) &&
        filterBtnRef.current &&
        !filterBtnRef.current.contains(event.target as Node)
      ) {
        setIsDateFilterOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isDateFilterOpen]);

  const [qrInvoice, setQrInvoice] = useState<OrderInvoiceRow | null>(null);
  const [shareModalInvoice, setShareModalInvoice] = useState<OrderInvoiceRow | null>(null);
  const [selectedSummaryInvoice, setSelectedSummaryInvoice] = useState<OrderInvoiceRow | null>(null);
  const toast = useToast();
  const setMessage = (msg: string) => {
    if (!msg) return;
    if (msg.startsWith('Đã lưu') || msg.includes('thành công')) {
      toast.success(msg);
    } else if (msg.includes('được chỉnh bằng chứng từ điều chỉnh') || msg.includes('chỉ hỗ trợ') || msg.includes('không thể')) {
      toast.info(msg);
    } else {
      toast.error(msg);
    }
  };

  // Status Filter State (Top-right pill bar from hoa don.html)
  const [statusFilters, setStatusFilters] = useState<Set<DocumentStatus>>(() => new Set(['draft', 'completed']));
  const [selectedInvoiceIds, setSelectedInvoiceIds] = useState<Set<string>>(() => new Set());
  const [mobileVisibleCount, setMobileVisibleCount] = useState(40);

  const countAll = invoices.length;
  const { countDraft, countCompleted, countCancelled } = useMemo(() => {
    let draft = 0;
    let completed = 0;
    let cancelled = 0;
    for (let i = 0; i < invoices.length; i++) {
      const status = getInvoiceRawStatus(invoices[i]);
      if (status === 'draft') draft++;
      else if (status === 'completed') completed++;
      else cancelled++;
    }
    return { countDraft: draft, countCompleted: completed, countCancelled: cancelled };
  }, [invoices]);

  const isAllActive =
    statusFilters.has('draft') &&
    statusFilters.has('completed') &&
    (countCancelled === 0 || statusFilters.has('cancelled'));
  const isDraftActive = statusFilters.has('draft');
  const isCompletedActive = statusFilters.has('completed');
  const isCancelledActive = statusFilters.has('cancelled');

  const toggleDraft = () => {
    setStatusFilters((prev) => {
      const next = new Set(prev);
      if (next.has('draft')) {
        next.delete('draft');
      } else {
        next.add('draft');
      }
      return next;
    });
  };

  const toggleCompleted = () => {
    setStatusFilters((prev) => {
      const next = new Set(prev);
      if (next.has('completed')) {
        next.delete('completed');
      } else {
        next.add('completed');
      }
      return next;
    });
  };

  const toggleCancelled = () => {
    setStatusFilters((prev) => {
      const next = new Set(prev);
      if (next.has('cancelled')) {
        next.delete('cancelled');
      } else {
        next.add('cancelled');
      }
      return next;
    });
  };

  const selectAllStatuses = () => {
    setStatusFilters(new Set(['draft', 'completed', ...(countCancelled > 0 ? ['cancelled' as DocumentStatus] : [])]));
  };

  const handlePresetClick = (preset: DatePreset) => {
    setTempPreset(preset);
    const { startDate: s, endDate: e } = getDateRangeForPreset(preset);
    setTempStartDate(s);
    setTempEndDate(e);
  };

  const applyDateFilter = () => {
    setDatePreset(tempPreset);
    setStartDate(tempStartDate);
    setEndDate(tempEndDate);
    setDateFilter(tempStartDate || tempEndDate ? 'custom' : 'all');
    setIsDateFilterOpen(false);
  };

  const resetDateFilter = () => {
    setTempPreset('ALL');
    setTempStartDate('');
    setTempEndDate('');
    setDatePreset('ALL');
    setStartDate('');
    setEndDate('');
    setDateFilter('all');
    setIsDateFilterOpen(false);
    setMessage('Đã đặt lại bộ lọc thời gian.');
  };

  const handleCancelInvoiceClick = (invoice: OrderInvoiceRow) => {
    if (invoice.isHistorical) {
      setMessage(`Hóa đơn ${invoice.code} là dữ liệu lịch sử, chưa thể hủy trực tiếp vì không có movement runtime để đảo tồn kho an toàn.`);
      return false;
    }

    if (!onCancelInvoice) {
      setMessage('Không thể hủy hóa đơn trong màn hình này vì thiếu luồng đảo chứng từ an toàn.');
      return false;
    }

    const rawStatus = getInvoiceRawStatus(invoice);
    if (rawStatus === 'cancelled') {
      setMessage(`Hóa đơn ${invoice.code} đã bị hủy trước đó.`);
      return false;
    }

    if (rawStatus !== 'completed') {
      setMessage(`Chỉ hủy hóa đơn đã hoàn thành. Hóa đơn ${invoice.code} đang ở trạng thái ${invoice.status}.`);
      return false;
    }

    const confirmOptions = invoice.hasCompletedReturn
      ? {
          title: 'Xác nhận hủy hóa đơn có trả hàng',
          message:
            'Hóa đơn đã có phiếu trả hàng. Để thực hiện thao tác này, hệ thống sẽ hoàn tác các phiếu trả hàng liên quan. Lịch sử phiếu trả hàng vẫn được lưu.\n\nBạn có chắc chắn muốn tiếp tục?',
          confirmLabel: 'Tiếp tục hủy',
          cancelLabel: 'Quay lại',
          tone: 'danger' as const
        }
      : {
          title: 'Xác nhận hủy hóa đơn',
          message: `Hủy hóa đơn ${invoice.code}? Hệ thống sẽ tạo dòng đảo tồn kho, công nợ và sổ quỹ.`,
          confirmLabel: 'Hủy hóa đơn',
          cancelLabel: 'Quay lại',
          tone: 'danger' as const
        };

    return confirmActionWithCallback(confirmOptions, async () => {
      setCancellingInvoiceId(invoice.id);
      try {
        await onCancelInvoice(invoice);
        setMessage(`Đã hủy hóa đơn ${invoice.code}.`);
      } catch (error) {
        setMessage(error instanceof Error ? error.message : 'Không thể hủy hóa đơn.');
      } finally {
        setCancellingInvoiceId(null);
      }
    });
  };

  const handleDeleteDraftInvoiceClick = (invoice: OrderInvoiceRow) => {
    return confirmActionWithCallback(
      {
        title: 'Xác nhận xóa phiếu tạm',
        message: `Xóa phiếu tạm ${invoice.code}? Thao tác này không thể hoàn tác.`,
        confirmLabel: 'Xóa phiếu',
        cancelLabel: 'Hủy',
        tone: 'danger'
      },
      async () => {
        setDeletingDraftId(invoice.id);
        try {
          if (onDeleteDraftInvoice) {
            await onDeleteDraftInvoice(invoice);
          } else {
            await deletePosDraftDocument(invoice.id);
          }
          setMessage(`Đã xóa phiếu tạm ${invoice.code}.`);
        } catch (error) {
          setMessage(error instanceof Error ? error.message : 'Không thể xóa phiếu tạm.');
        } finally {
          setDeletingDraftId(null);
        }
      }
    );
  };

  const handleDuplicateInvoiceClick = async (invoice: OrderInvoiceRow) => {
    setDuplicatingInvoiceId(invoice.id);
    try {
      const token = generateClientToken(`order_copy_${invoice.id}`);
      if (onDuplicateInvoice) {
        await onDuplicateInvoice(invoice, token);
      } else {
        await onCreateSalesTab(token);
      }
      setMessage(`Đã tạo bản sao của hóa đơn ${invoice.code} trong POS.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không thể sao chép hóa đơn.');
    } finally {
      setDuplicatingInvoiceId(null);
    }
  };

  const handleEditInvoiceClick = (invoice: OrderInvoiceRow) => {
    if (invoice.hasCompletedReturn) {
      return executeWithReturnReversalGuard(
        invoice,
        (confirmedInvoice) => onOpenEditInvoiceModal?.(confirmedInvoice)
      );
    }

    return onOpenEditInvoiceModal?.(invoice);
  };

  const handleSelectReturnInvoiceClick = async (invoice: OrderInvoiceRow) => {
    if (isInvoiceAdjusted(invoice)) {
      setMessage(`Hóa đơn ${invoice.code} đã được điều chỉnh, không thể trả hàng từ bản ghi gốc.`);
      return;
    }

    if (getInvoiceRawStatus(invoice) !== 'completed') {
      setMessage(`Chỉ có thể trả hàng cho hóa đơn đã hoàn thành. Hóa đơn ${invoice.code} đang ở trạng thái ${invoice.status}.`);
      return;
    }

    setCreatingReturnInvoiceId(invoice.id);
    try {
      if (onSelectReturnInvoice) {
        const token = generateClientToken(`order_return_${invoice.id}`);
        await onSelectReturnInvoice(invoice, token);
      } else {
        onOpenReturnInvoiceModal?.();
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không thể tạo phiếu trả hàng.');
    } finally {
      setCreatingReturnInvoiceId(null);
    }
  };

  const handleCreateSalesTabClick = async () => {
    setIsCreatingSalesTab(true);
    try {
      const token = generateClientToken('order_new_sales_tab');
      await onCreateSalesTab(token);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không thể mở tab bán hàng mới.');
    } finally {
      setIsCreatingSalesTab(false);
    }
  };

  const handleSaveInvoiceNoteClick = async (invoice: OrderInvoiceRow, note: string) => {
    setSavingInvoiceId(invoice.id);
    try {
      if (onSaveInvoiceNote) {
        await onSaveInvoiceNote(invoice, note);
      }
      setMessage(`Đã lưu ghi chú cho hóa đơn ${invoice.code}.`);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Không thể lưu ghi chú.';
      setMessage(msg);
      throw error;
    } finally {
      setSavingInvoiceId(null);
    }
  };

  const visibleInvoices = useMemo(() => {
    const normalizedQuery = normalizeSearchText(deferredQuery);
    const startTimestamp = dateFilter === 'custom' ? parseLocalDateBoundary(startDate, false) : null;
    const endTimestamp = dateFilter === 'custom' ? parseLocalDateBoundary(endDate, true) : null;

    return invoices.filter((invoice) => {
      const rawStatus = getInvoiceRawStatus(invoice);
      if (!statusFilters.has(rawStatus)) {
        return false;
      }

      if (dateFilter === 'custom' && (startTimestamp !== null || endTimestamp !== null)) {
        const dateToCompare = invoice.invoiceDate ?? invoice.originalCreatedAt ?? invoice.createdAt;
        const entryTime = parseDateTimestamp(dateToCompare);
        if (Number.isNaN(entryTime)) return false;
        if (startTimestamp !== null && entryTime < startTimestamp) return false;
        if (endTimestamp !== null && entryTime > endTimestamp) return false;
      }

      if (!normalizedQuery) {
        return true;
      }

      return getCachedInvoiceSearch(invoice).includes(normalizedQuery);
    });
  }, [dateFilter, endDate, invoices, deferredQuery, startDate, statusFilters]);

  const selectedVisibleInvoices = useMemo(
    () => visibleInvoices.filter((invoice) => selectedInvoiceIds.has(invoice.id)),
    [selectedInvoiceIds, visibleInvoices]
  );
  const isAllVisibleSelected = visibleInvoices.length > 0 && selectedVisibleInvoices.length === visibleInvoices.length;

  const toggleVisibleSelection = (checked: boolean) => {
    setSelectedInvoiceIds((current) => {
      const next = new Set(current);
      visibleInvoices.forEach((invoice) => {
        if (checked) {
          next.add(invoice.id);
        } else {
          next.delete(invoice.id);
        }
      });
      return next;
    });
  };

  // Summary sums for footer (single pass over visibleInvoices)
  const { sumGross, sumPayable, sumPaid } = useMemo(() => {
    let gross = 0;
    let payable = 0;
    let paid = 0;
    for (let i = 0; i < visibleInvoices.length; i++) {
      const inv = visibleInvoices[i];
      gross += inv.total || 0;
      payable += inv.amountDueAfterCredit ?? inv.amountDue ?? 0;
      paid += inv.paidAmount || 0;
    }
    return { sumGross: gross, sumPayable: payable, sumPaid: paid };
  }, [visibleInvoices]);

  const handleOpenSheetDetail = useCallback((invoice: OrderInvoiceRow) => {
    setSheetDetailInvoice(invoice);
  }, []);

  const handleCloseSheetDetail = useCallback(() => {
    setSheetDetailInvoice(null);
  }, []);

  const handleToggleInvoiceCheck = useCallback((id: string, checked: boolean) => {
    setSelectedInvoiceIds((current) => {
      const next = new Set(current);
      if (checked) {
        next.add(id);
      } else {
        next.delete(id);
      }
      return next;
    });
  }, []);

  const handleOpenShareModal = useCallback((invoice: OrderInvoiceRow) => {
    setShareModalInvoice(invoice);
  }, []);

  const isMobile = useIsMobile();

  const {
    scrollContainerRef: desktopScrollRef,
    startIndex: invoiceStartIndex,
    endIndex: invoiceEndIndex,
    topSpacerPx: invoiceTopSpacerPx,
    bottomSpacerPx: invoiceBottomSpacerPx
  } = useTableWindow({
    totalCount: isMobile ? 0 : visibleInvoices.length,
    rowHeight: 61,
    overscan: 10,
    threshold: 40
  });

  const windowedDesktopInvoices = useMemo(
    () => (isMobile ? [] : visibleInvoices.slice(invoiceStartIndex, invoiceEndIndex)),
    [isMobile, visibleInvoices, invoiceStartIndex, invoiceEndIndex]
  );

  const visibleMobileInvoices = useMemo(
    () => (isMobile ? visibleInvoices.slice(0, mobileVisibleCount) : []),
    [isMobile, visibleInvoices, mobileVisibleCount]
  );

  if (isMobile) {
    return (
      <div className="flex flex-col h-screen w-screen overflow-hidden bg-[#F2F2F7] select-none text-[13px] font-sans antialiased">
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
              Hóa đơn
            </h1>
          </div>

          <div className="flex items-center justify-end">
            <button
              type="button"
              className="ios-press flex h-8 items-center gap-1 rounded-full bg-[#007AFF] px-3 text-[12.5px] font-semibold text-white shadow-sm active:bg-[#0056B3] transition cursor-pointer disabled:opacity-50 shrink-0"
              disabled={isCreatingSalesTab}
              onClick={() => void handleCreateSalesTabClick()}
            >
              <FiPlus size={14} className="stroke-[2.5]" aria-hidden="true" />
              <span>{isCreatingSalesTab ? 'Tạo...' : 'Tạo đơn'}</span>
            </button>
          </div>
        </header>

        {/* 2. Native iOS Search & Filter Bar */}
        <div className="shrink-0 bg-white/95 border-b border-black/[0.06] px-3.5 py-2.5 space-y-2.5">
          <div className="flex items-center gap-2">
            <div className="relative flex-1 flex items-center">
              <FiSearch className="w-4 h-4 text-[#6E6E73] absolute left-3 pointer-events-none" aria-hidden="true" />
              <input
                type="text"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Tìm mã HĐ, tên khách, SĐT..."
                className="w-full h-10 pl-9 pr-8 text-base bg-[#767680]/[0.10] focus:bg-white border border-transparent focus:border-[#007AFF] rounded-[12px] text-[#1C1C1E] placeholder:text-[#6E6E73] focus:outline-none transition-all"
              />
              {query && (
                <button
                  type="button"
                  aria-label="Xóa tìm kiếm"
                  onClick={() => setQuery('')}
                  className="ios-hit-target absolute right-2.5 w-5 h-5 rounded-full bg-black/[0.15] text-white flex items-center justify-center cursor-pointer"
                >
                  <FiX size={11} aria-hidden="true" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                if (!isDateFilterOpen) {
                  setTempPreset(datePreset);
                  setTempStartDate(startDate);
                  setTempEndDate(endDate);
                }
                setIsDateFilterOpen(true);
              }}
              aria-label="Lọc theo thời gian"
              className={`ios-press relative h-10 px-3 rounded-[12px] font-semibold text-[13px] flex items-center gap-1.5 shrink-0 cursor-pointer transition ${
                datePreset !== 'ALL' || startDate || endDate
                  ? 'bg-[#007AFF]/[0.12] text-[#007AFF]'
                  : 'bg-[#767680]/[0.10] text-[#1C1C1E]'
              }`}
            >
              <FiCalendar size={15} aria-hidden="true" />
              <span>Ngày</span>
              {(datePreset !== 'ALL' || startDate || endDate) && (
                <span className="w-1.5 h-1.5 rounded-full bg-[#007AFF]" />
              )}
            </button>
          </div>

          {/* iOS Segmented Control for Status */}
          <div className="grid grid-cols-3 gap-0.5 p-0.5 rounded-[10px] bg-[#767680]/[0.12] text-[12px] font-semibold">
            <button
              type="button"
              onClick={selectAllStatuses}
              className={`py-1.5 px-2 rounded-[8px] transition cursor-pointer truncate min-h-[32px] ${
                isAllActive ? 'bg-white text-[#007AFF] shadow-sm' : 'text-[#6E6E73]'
              }`}
            >
              Tất cả ({invoices.length})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilters(new Set(['completed']))}
              className={`py-1.5 px-2 rounded-[8px] transition cursor-pointer truncate min-h-[32px] ${
                statusFilters.size === 1 && statusFilters.has('completed')
                  ? 'bg-white text-[#248A3D] shadow-sm'
                  : 'text-[#6E6E73]'
              }`}
            >
              Hoàn thành
            </button>
            <button
              type="button"
              onClick={() => setStatusFilters(new Set(['draft']))}
              className={`py-1.5 px-2 rounded-[8px] transition cursor-pointer truncate min-h-[32px] ${
                statusFilters.size === 1 && statusFilters.has('draft')
                  ? 'bg-white text-[#B25000] shadow-sm'
                  : 'text-[#6E6E73]'
              }`}
            >
              Phiếu tạm
            </button>
          </div>
        </div>

        {/* 3. Full-Bleed Inset Grouped Invoices List */}
        <main className="flex-1 min-h-0 overflow-y-auto px-3.5 py-3 space-y-2 pb-[88px] ios-mobile-scroll">
          {visibleMobileInvoices.length > 0 ? (
            <>
              {visibleMobileInvoices.map((invoice) => (
                <InvoiceMobileCard
                  key={invoice.id}
                  invoice={invoice}
                  onSelectSummary={(inv) => setSelectedSummaryInvoice(inv)}
                />
              ))}
              {visibleInvoices.length > mobileVisibleCount && (
                <div className="pt-2 text-center">
                  <button
                    type="button"
                    onClick={() => setMobileVisibleCount((c) => c + 40)}
                    className="ios-press h-10 px-5 rounded-full bg-[#007AFF]/10 text-[#007AFF] font-semibold text-[13px] cursor-pointer"
                  >
                    Xem thêm ({visibleInvoices.length - mobileVisibleCount} hóa đơn)
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="py-16 text-center text-[#6E6E73] text-[14px]">
              Không tìm thấy hóa đơn nào
            </div>
          )}
        </main>

        {/* Mobile Date Filter Centered Modal */}
        {isDateFilterOpen && (
          <div
            role="presentation"
            onClick={(e) => {
              if (e.target === e.currentTarget) setIsDateFilterOpen(false);
            }}
            className="fixed inset-0 z-[120] flex items-center justify-center px-3.5 py-6 bg-black/45 backdrop-blur-[2px] overscroll-contain"
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Lọc hóa đơn theo thời gian"
              className="ios-mobile-sheet w-full max-w-[400px] max-h-[76dvh] flex flex-col overflow-hidden animate-spring-in"
            >
              <div className="px-3.5 py-2.5 border-b border-black/[0.06] bg-white/95 flex items-center justify-between shrink-0">
                <span className="font-semibold text-[15px] text-[#1C1C1E]">Lọc theo thời gian</span>
                <button
                  type="button"
                  onClick={() => setIsDateFilterOpen(false)}
                  aria-label="Đóng bộ lọc ngày"
                  className="ios-press ios-hit-target w-7 h-7 rounded-full bg-black/[0.07] text-[#6E6E73] flex items-center justify-center cursor-pointer"
                >
                  <FiX size={15} aria-hidden="true" />
                </button>
              </div>

              <div className="p-3.5 space-y-3 overflow-y-auto ios-mobile-scroll">
                <div className="ios-mobile-card p-3.5 space-y-2">
                  <div className="ios-mobile-section-label">Mốc nhanh</div>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: 'TODAY' as const, label: 'Hôm nay' },
                      { id: 'YESTERDAY' as const, label: 'Hôm qua' },
                      { id: 'LAST_7_DAYS' as const, label: '7 ngày qua' },
                      { id: 'THIS_MONTH' as const, label: 'Tháng này' },
                      { id: 'LAST_MONTH' as const, label: 'Tháng trước' },
                      { id: 'ALL' as const, label: 'Tất cả' }
                    ].map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handlePresetClick(preset.id)}
                        className={`ios-press h-9 rounded-[10px] text-[12.5px] font-semibold flex items-center justify-center cursor-pointer transition ${
                          tempPreset === preset.id
                            ? 'bg-[#007AFF] text-white shadow-sm'
                            : 'bg-[#F2F2F7] text-[#1C1C1E]'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="ios-mobile-card p-3.5 space-y-2.5">
                  <div className="ios-mobile-section-label">Khoảng ngày cụ thể</div>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      <label className="text-[12.5px] text-[#6E6E73] shrink-0">Từ ngày</label>
                      <input
                        type="date"
                        value={tempStartDate}
                        onChange={(e) => {
                          setTempStartDate(e.target.value);
                          setTempPreset('CUSTOM');
                        }}
                        className="flex-1 max-w-[200px] h-10 rounded-[10px] bg-[#F2F2F7] px-2.5 text-base text-[#1C1C1E] outline-none focus:bg-white border border-transparent focus:border-[#007AFF]"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <label className="text-[12.5px] text-[#6E6E73] shrink-0">Đến ngày</label>
                      <input
                        type="date"
                        value={tempEndDate}
                        onChange={(e) => {
                          setTempEndDate(e.target.value);
                          setTempPreset('CUSTOM');
                        }}
                        className="flex-1 max-w-[200px] h-10 rounded-[10px] bg-[#F2F2F7] px-2.5 text-base text-[#1C1C1E] outline-none focus:bg-white border border-transparent focus:border-[#007AFF]"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={resetDateFilter}
                    className="ios-press h-11 rounded-[12px] bg-white border border-black/[0.08] text-[14px] font-semibold text-[#6E6E73] cursor-pointer"
                  >
                    Thiết lập lại
                  </button>
                  <button
                    type="button"
                    onClick={applyDateFilter}
                    className="ios-press h-11 rounded-[12px] bg-[#007AFF] text-white text-[14px] font-semibold shadow-sm cursor-pointer"
                  >
                    Áp dụng
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Mobile Share Invoice Modal */}
        {shareModalInvoice ? (
          <MobileShareInvoiceModal
            isOpen={Boolean(shareModalInvoice)}
            onClose={() => setShareModalInvoice(null)}
            document={{
              ...shareModalInvoice,
              kind: 'sales',
              customer: (shareModalInvoice as any).customer || {
                code: shareModalInvoice.customerCode,
                name: shareModalInvoice.customerName,
                phone: shareModalInvoice.customerPhone
              }
            }}
            customer={(shareModalInvoice as any).customer || {
              code: shareModalInvoice.customerCode,
              name: shareModalInvoice.customerName,
              phone: shareModalInvoice.customerPhone
            }}
          />
        ) : null}

        {/* Mobile Invoice Summary Bottom Sheet */}
        {selectedSummaryInvoice ? (
          <MobileInvoiceSummaryModal
            isOpen={Boolean(selectedSummaryInvoice)}
            invoice={selectedSummaryInvoice}
            onClose={() => setSelectedSummaryInvoice(null)}
            onSharePdf={(inv) => handleOpenShareModal(inv)}
            onEdit={onOpenEditInvoiceModal ? (inv) => {
              setSelectedSummaryInvoice(null);
              void handleEditInvoiceClick(inv);
            } : undefined}
            onView={(inv) => {
              setSelectedSummaryInvoice(null);
              props.onOpenInvoiceViewTab?.(inv);
            }}
            onReturn={(inv) => {
              setSelectedSummaryInvoice(null);
              if (props.onSelectReturnInvoice) {
                void props.onSelectReturnInvoice(inv);
              }
            }}
          />
        ) : null}

        {/* Mobile Fixed Bottom Navigation Bar */}
        <MobileBottomNav
          activeTab="invoices"
          onOpenReceipt={() => props.onOpenPaymentReceiptModal?.()}
          onOpenReturn={() => props.onOpenReturnInvoiceModal?.()}
          onOpenInvoices={() => {}}
          onOpenCustomers={() => props.onOpenCustomersPage?.()}
          onOpenSummary={() => ((props as any).onOpenSummaryPage ? (props as any).onOpenSummaryPage() : props.onOpenReportsPage?.())}
        />
      </div>
    );
  }

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#F2F2F7] p-2.5 gap-2.5 select-none text-[13px] font-sans antialiased">
      {/* POS iPadOS Left Sidebar (Desktop Only) */}
      {!isMobile && (
        <PosIosSidebar
          activePage="order-invoices"
          staffName={staffName}
          tabs={tabs}
          activeTabId={activeTabId}
          totalOrdersCount={visibleInvoices.length}
          activeItemCount={selectedInvoiceIds.size > 0 ? selectedInvoiceIds.size : 1}
          onBackToPos={props.onBackToPos}
          onOpenDashboard={props.onOpenDashboard}
          onOpenInventoryPage={props.onOpenInventoryPage}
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
          onLogout={props.onLogout}
        />
      )}

      {/* Main Workspace Area (iOS High-End Design from hoa don.html) */}
      <main className="flex min-w-0 flex-1 flex-col overflow-hidden gap-2.5">
        {/* Mobile Header (< md) */}
        {isMobile ? (
          <header className="sticky top-0 z-40 flex h-14 shrink-0 items-center justify-between border border-black/[0.06] rounded-[18px] bg-white/90 backdrop-blur-xl px-3 shadow-sm">
            <div className="flex items-center gap-2 min-w-0">
              {props.onBackToPos && (
                <button
                  type="button"
                  onClick={props.onBackToPos}
                  aria-label="Quay lại POS"
                  className="flex h-9 px-3 items-center gap-1.5 rounded-xl bg-black/[0.05] text-[#1C1C1E] active:bg-black/[0.1] font-bold text-xs cursor-pointer shrink-0 min-h-[44px]"
                  title="Quay lại POS"
                >
                  <FiArrowLeft size={16} />
                  <span>POS</span>
                </button>
              )}
              <div className="min-w-0">
                <h1 className="font-bold text-[#1C1C1E] text-base leading-tight truncate">
                  Hóa đơn
                </h1>
                <div className="text-[11px] text-[#8E8E93] font-medium tabular-nums">
                  {visibleInvoices.length} hóa đơn
                </div>
              </div>
            </div>

            <button
              type="button"
              className="flex h-8 items-center gap-1 rounded-full bg-[#007AFF] px-3 text-xs font-bold text-white shadow-sm active:bg-[#0056B3] transition cursor-pointer disabled:opacity-50 shrink-0"
              disabled={isCreatingSalesTab}
              onClick={() => void handleCreateSalesTabClick()}
            >
              <FiPlus size={14} className="stroke-[2.5]" />
              <span>{isCreatingSalesTab ? 'Tạo...' : 'Tạo đơn'}</span>
            </button>
          </header>
        ) : (
          /* 1. HEADER CHÍNH (TIÊU ĐỀ + SEGMENTED CONTROLS + NÚT HÀNH ĐỘNG TỪ hoa don.html) */
          <header className="h-[52px] px-3.5 bg-white/85 backdrop-blur-xl border border-black/[0.06] rounded-[18px] flex items-center justify-between gap-3 shrink-0 shadow-sm">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-[10px] bg-[#007AFF]/10 text-[#007AFF] flex items-center justify-center font-bold shrink-0">
                  <FiShoppingCart size={17} />
                </span>
                <h1 className="font-bold text-[16px] text-[#1C1C1E] tracking-tight truncate">
                  Quản lý Hóa đơn
                </h1>
                <span className="px-2.5 py-0.5 rounded-full bg-black/[0.05] text-[#636366] text-[11.5px] font-bold tabular-nums shrink-0">
                  {visibleInvoices.length} / {invoices.length} hóa đơn
                </span>
              </div>

              {/* iPadOS Segmented Control: [Đặt hàng] [Hóa đơn (Active)] [Trả hàng] */}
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
                  className="ios-press px-3 py-1 rounded-[8px] bg-white text-[#007AFF] font-bold shadow-sm cursor-default"
                >
                  Hóa đơn
                </button>
                <button
                  type="button"
                  onClick={props.onOpenOrderReturnsPage}
                  className="ios-press px-3 py-1 rounded-[8px] text-[#636366] hover:text-[#1C1C1E] transition cursor-pointer"
                >
                  Trả hàng
                </button>
              </div>
            </div>

            {/* Quick Header Actions */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                aria-label="Hóa đơn"
                className="ios-press h-[34px] px-3.5 rounded-[10px] bg-[#007AFF] hover:bg-[#0056B3] text-white font-bold text-[12.5px] flex items-center gap-1.5 shadow-sm shadow-blue-500/20 cursor-pointer disabled:opacity-50"
                disabled={isCreatingSalesTab}
                onClick={() => void handleCreateSalesTabClick()}
              >
                <FiPlus size={15} />
                <span>{isCreatingSalesTab ? 'Đang tạo...' : 'Hóa đơn'}</span>
              </button>

              <a
                href={getTableExportUrl('invoices')}
                onClick={(e) => { e.currentTarget.href = getTableExportUrl('invoices'); }}
                download="invoices.csv"
                className="ios-press h-[34px] px-3 rounded-[10px] bg-white hover:bg-black/[0.03] border border-black/[0.08] text-[#1C1C1E] font-semibold text-[12.5px] flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                <FiDownload size={14} className="text-[#636366]" />
                <span>Xuất file</span>
              </a>
            </div>
          </header>
        )}

        {/* 2. THANH TÌM KIẾM SPOTLIGHT + BỘ LỌC THỜI GIAN (bo loc.html) + BỘ LỌC TRẠNG THÁI (hoa don.html) */}
        <section className="h-[46px] px-3.5 bg-white/85 backdrop-blur-xl border border-black/[0.06] rounded-[16px] flex items-center justify-between gap-3 shrink-0 shadow-sm relative z-20">
          <div className="flex items-center gap-2 flex-1 max-w-xl relative">
            {/* Nút Mở bộ lọc kèm Popover thời gian từ bo loc.html */}
            <div className="relative">
              <button
                ref={filterBtnRef}
                type="button"
                onClick={() => {
                  if (!isDateFilterOpen) {
                    setTempPreset(datePreset);
                    setTempStartDate(startDate);
                    setTempEndDate(endDate);
                  }
                  setIsDateFilterOpen((prev) => !prev);
                }}
                className="ios-press h-[32px] px-2.5 sm:px-3 rounded-[9px] bg-[#767680]/[0.08] hover:bg-[#767680]/[0.14] text-[#1C1C1E] font-semibold text-[12px] flex items-center gap-1.5 shrink-0 cursor-pointer"
                title="Lọc theo thời gian"
                aria-label="Lọc theo thời gian"
              >
                <FiSliders className="w-3.5 h-3.5 text-[#007AFF]" />
                <span className="hidden sm:inline">Mở bộ lọc</span>
                {(datePreset !== 'ALL' || startDate || endDate) && (
                  <span className="w-2 h-2 rounded-full bg-[#007AFF]" />
                )}
              </button>

              {/* MODAL POPOVER NHỎ GỌN iPADOS (TỪ bo loc.html) */}
              {isDateFilterOpen && (
                <div
                  ref={popoverRef}
                  className="absolute top-[38px] left-0 z-50 w-[320px] rounded-[22px] p-3.5 space-y-3 bg-white/95 backdrop-blur-2xl border border-black/[0.08] shadow-2xl animate-in fade-in zoom-in-95 duration-150"
                >
                  {/* Header Popover */}
                  <div className="flex items-center justify-between pb-1.5 border-b border-black/[0.06]">
                    <div className="flex items-center gap-1.5">
                      <span className="w-6 h-6 rounded-[7px] bg-[#007AFF]/[0.12] text-[#007AFF] flex items-center justify-center">
                        <FiCalendar className="w-3.5 h-3.5" />
                      </span>
                      <span className="font-bold text-[13.5px] text-[#1C1C1E] tracking-tight">Lọc theo thời gian</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsDateFilterOpen(false)}
                      className="ios-press w-6 h-6 rounded-full bg-[#767680]/[0.12] hover:bg-[#767680]/[0.2] text-[#636366] text-xs font-bold flex items-center justify-center cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>

                  {/* Khối 1: Mốc nhanh */}
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-[#8E8E93] pl-0.5">MỐC NHANH</label>
                    <div className="grid grid-cols-3 gap-1">
                      <button
                        type="button"
                        onClick={() => handlePresetClick('TODAY')}
                        className={`ios-press h-[28px] rounded-[8px] text-[11.5px] font-semibold flex items-center justify-center cursor-pointer transition ${
                          tempPreset === 'TODAY'
                            ? 'bg-[#007AFF] text-white font-bold shadow-sm'
                            : 'bg-[#767680]/[0.08] text-[#1C1C1E] hover:bg-[#767680]/[0.14]'
                        }`}
                      >
                        Hôm nay
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePresetClick('YESTERDAY')}
                        className={`ios-press h-[28px] rounded-[8px] text-[11.5px] font-semibold flex items-center justify-center cursor-pointer transition ${
                          tempPreset === 'YESTERDAY'
                            ? 'bg-[#007AFF] text-white font-bold shadow-sm'
                            : 'bg-[#767680]/[0.08] text-[#1C1C1E] hover:bg-[#767680]/[0.14]'
                        }`}
                      >
                        Hôm qua
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePresetClick('LAST_7_DAYS')}
                        className={`ios-press h-[28px] rounded-[8px] text-[11.5px] font-semibold flex items-center justify-center cursor-pointer transition ${
                          tempPreset === 'LAST_7_DAYS'
                            ? 'bg-[#007AFF] text-white font-bold shadow-sm'
                            : 'bg-[#767680]/[0.08] text-[#1C1C1E] hover:bg-[#767680]/[0.14]'
                        }`}
                      >
                        7 ngày qua
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePresetClick('THIS_MONTH')}
                        className={`ios-press h-[28px] rounded-[8px] text-[11.5px] font-semibold flex items-center justify-center cursor-pointer transition ${
                          tempPreset === 'THIS_MONTH'
                            ? 'bg-[#007AFF] text-white font-bold shadow-sm'
                            : 'bg-[#767680]/[0.08] text-[#1C1C1E] hover:bg-[#767680]/[0.14]'
                        }`}
                      >
                        Tháng này
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePresetClick('LAST_MONTH')}
                        className={`ios-press h-[28px] rounded-[8px] text-[11.5px] font-semibold flex items-center justify-center cursor-pointer transition ${
                          tempPreset === 'LAST_MONTH'
                            ? 'bg-[#007AFF] text-white font-bold shadow-sm'
                            : 'bg-[#767680]/[0.08] text-[#1C1C1E] hover:bg-[#767680]/[0.14]'
                        }`}
                      >
                        Tháng trước
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePresetClick('ALL')}
                        className={`ios-press h-[28px] rounded-[8px] text-[11.5px] font-semibold flex items-center justify-center cursor-pointer transition ${
                          tempPreset === 'ALL'
                            ? 'bg-[#007AFF] text-white font-bold shadow-sm'
                            : 'bg-[#767680]/[0.08] text-[#1C1C1E] hover:bg-[#767680]/[0.14]'
                        }`}
                      >
                        Tất cả
                      </button>
                    </div>
                  </div>

                  {/* Khối 2: Khoảng ngày cụ thể */}
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-[#8E8E93] pl-0.5">KHOẢNG NGÀY CỤ THỂ</label>
                    <div className="rounded-[12px] overflow-hidden divide-y divide-black/[0.05] bg-[#F2F2F7] border border-black/[0.06]">
                      <div className="flex items-center justify-between px-3 py-1.5 bg-white/70">
                        <span className="text-[11.5px] text-[#636366] font-medium">Từ ngày:</span>
                        <input
                          type="date"
                          value={tempStartDate}
                          onChange={(e) => {
                            setTempStartDate(e.target.value);
                            setTempPreset('CUSTOM');
                          }}
                          className="bg-transparent text-[12px] font-bold text-[#1C1C1E] tabular-nums focus:outline-none cursor-pointer"
                        />
                      </div>
                      <div className="flex items-center justify-between px-3 py-1.5 bg-white/70">
                        <span className="text-[11.5px] text-[#636366] font-medium">Đến ngày:</span>
                        <input
                          type="date"
                          value={tempEndDate}
                          onChange={(e) => {
                            setTempEndDate(e.target.value);
                            setTempPreset('CUSTOM');
                          }}
                          className="bg-transparent text-[12px] font-bold text-[#1C1C1E] tabular-nums focus:outline-none cursor-pointer"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Khối 3: Thao tác */}
                  <div className="flex items-center justify-between pt-1 gap-2 border-t border-black/[0.05]">
                    <button
                      type="button"
                      onClick={resetDateFilter}
                      className="ios-press px-2.5 py-1.5 rounded-[8px] text-[11.5px] font-semibold text-[#8E8E93] hover:text-[#1C1C1E] cursor-pointer"
                    >
                      Thiết lập lại
                    </button>
                    <button
                      type="button"
                      onClick={applyDateFilter}
                      className="ios-press px-3.5 py-1.5 rounded-[8px] bg-[#007AFF] hover:bg-[#0056B3] text-white text-[12px] font-bold shadow-sm cursor-pointer"
                    >
                      Áp dụng
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Spotlight Search Box */}
            <div className="relative flex-1">
              <FiSearch className="w-4 h-4 text-[#8E8E93] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Tìm theo mã HĐ, tên khách, SĐT..."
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

          {/* 3. BỘ LỌC PHÂN LOẠI TRẠNG THÁI PHÍA TRÊN BÊN PHẢI (hoa don.html) */}
          <div className="flex items-center gap-2">
            <div className="hidden sm:flex items-center p-0.5 rounded-[9px] bg-[#767680]/[0.1] text-[11.5px] font-semibold">
              <button
                type="button"
                onClick={selectAllStatuses}
                className={`ios-press px-2.5 py-1 rounded-[7px] transition cursor-pointer ${
                  isAllActive ? 'bg-white text-[#007AFF] font-bold shadow-sm' : 'text-[#636366] hover:text-[#1C1C1E]'
                }`}
              >
                Tất cả ({countAll})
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
                <span>Phiếu tạm ({countDraft})</span>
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
                  aria-label="Hoàn thành"
                  checked={isCompletedActive}
                  onChange={toggleCompleted}
                  className="sr-only"
                />
                <span>Hoàn thành ({countCompleted})</span>
              </label>

              {countCancelled > 0 && (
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
                  <span>Đã hủy ({countCancelled})</span>
                </label>
              )}
            </div>
          </div>
        </section>

        {/* 3. BẢNG DỮ LIỆU HÓA ĐƠN CHUẨN SỐ HỌC TÀI CHÍNH TABULAR-NUMS (hoa don.html) */}
        <section className="flex-1 min-h-0 bg-white rounded-[20px] border border-black/[0.08] shadow-sm overflow-hidden flex flex-col">
          {isMobile ? (
            /* Mobile Touch-Friendly Card View */
            <div className="flex-1 overflow-y-auto p-3 space-y-2.5 pb-[76px]">
              {/* Mobile Quick Status Filter Chips */}
              <div className="flex items-center gap-1.5 pb-1 overflow-x-auto no-scrollbar">
                <button
                  type="button"
                  onClick={selectAllStatuses}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 transition ${
                    isAllActive
                      ? 'bg-[#007AFF] text-white shadow-sm'
                      : 'bg-neutral-100 text-neutral-600'
                  }`}
                >
                  Tất cả ({invoices.length})
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilters(new Set(['completed']))}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 transition ${
                    statusFilters.size === 1 && statusFilters.has('completed')
                      ? 'bg-[#34C759] text-white shadow-sm'
                      : 'bg-neutral-100 text-neutral-600'
                  }`}
                >
                  Hoàn thành
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilters(new Set(['draft']))}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 transition ${
                    statusFilters.size === 1 && statusFilters.has('draft')
                      ? 'bg-[#FF9500] text-white shadow-sm'
                      : 'bg-neutral-100 text-neutral-600'
                  }`}
                >
                  Phiếu tạm
                </button>
              </div>

              {/* Mobile Cards List */}
              {visibleInvoices.length > 0 ? (
                visibleInvoices.map((invoice) => (
                  <InvoiceMobileCard
                    key={invoice.id}
                    invoice={invoice}
                    onSelectSummary={(inv) => setSelectedSummaryInvoice(inv)}
                  />
                ))
              ) : (
                <div className="py-12 text-center text-neutral-400 text-sm">
                  Không tìm thấy hóa đơn nào
                </div>
              )}
            </div>
          ) : (
            /* Desktop High-Density Financial Data Table (hoa don.html) */
            <div ref={desktopScrollRef} className="flex-1 overflow-y-auto overflow-x-hidden min-h-0 custom-scrollbar will-change-scroll">
              <table className="w-full border-collapse text-left table-fixed min-w-full">
                {/* THEAD CỐ ĐỊNH, SỐ HỌC TÀI CHÍNH TABULAR-NUMS */}
                <thead className="sticky top-0 z-10 w-full min-w-full border-b border-black/[0.08] bg-[#F7F7FA] text-[11px] font-bold uppercase tracking-wider text-[#636366] select-none">
                  <tr>
                    <th className="py-3 pl-4 pr-3 w-[130px] min-w-0 truncate" title="Mã hóa đơn">MÃ HÓA ĐƠN</th>
                    <th className="py-3 px-3 w-[110px] min-w-0 whitespace-nowrap" title="Thời gian">THỜI GIAN</th>
                    <th className="py-3 px-3 min-w-[180px] truncate" title="Khách hàng">KHÁCH HÀNG</th>
                    <th className="py-3 px-3 w-[120px] text-right min-w-0 truncate" title="Tổng tiền hàng">TỔNG TIỀN HÀNG</th>
                    <th className="py-3 px-3 w-[120px] text-right min-w-0 truncate" title="Khách cần trả">KHÁCH CẦN TRẢ</th>
                    <th className="py-3 px-3 w-[120px] text-right min-w-0 truncate" title="Đã thanh toán">ĐÃ THANH TOÁN</th>
                    <th className="py-3 pr-4 pl-3 w-[110px] text-center min-w-0 whitespace-nowrap" style={orderInvoiceStatusCellStyle} title="Trạng thái">TRẠNG THÁI</th>
                  </tr>
                </thead>

                {/* TBODY DATA ROWS (WINDOWED VIRTUALIZED SCROLLING) */}
                <tbody className="divide-y divide-black/[0.05] text-[13px]">
                  {windowedDesktopInvoices.length > 0 ? (
                    <>
                      {invoiceTopSpacerPx > 0 && (
                        <tr aria-hidden="true" data-virtual-spacer="top" style={{ height: `${invoiceTopSpacerPx}px` }}>
                          <td colSpan={7} className="p-0 border-0 leading-none" style={{ height: `${invoiceTopSpacerPx}px` }} />
                        </tr>
                      )}
                      {windowedDesktopInvoices.map((invoice) => (
                        <InvoiceDesktopRow
                          key={invoice.id}
                          invoice={invoice}
                          isSelected={sheetDetailInvoice?.id === invoice.id}
                          isChecked={selectedInvoiceIds.has(invoice.id)}
                          onSelect={handleOpenSheetDetail}
                          onToggleCheck={handleToggleInvoiceCheck}
                        />
                      ))}
                      {invoiceBottomSpacerPx > 0 && (
                        <tr aria-hidden="true" data-virtual-spacer="bottom" style={{ height: `${invoiceBottomSpacerPx}px` }}>
                          <td colSpan={7} className="p-0 border-0 leading-none" style={{ height: `${invoiceBottomSpacerPx}px` }} />
                        </tr>
                      )}
                    </>
                  ) : (
                    <tr>
                      <td colSpan={7} className="py-16 text-center text-[#8E8E93] text-sm">
                        Không tìm thấy hóa đơn nào phù hợp.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* TFOOT TỔNG KẾT DOANH THU & TIỀN ĐÃ THU (TỪ hoa don.html) - DECOUPLED FROM SCROLL */}
          <footer className="bg-[#F9F9FB] border-t border-black/[0.08] font-bold text-[12.5px] text-[#1C1C1E] py-2.5 px-4 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-3">
              <span className="uppercase tracking-wider text-[11px] text-[#8E8E93]">TỔNG CỘNG</span>
              <span className="text-[#8E8E93] text-[11.5px] tabular-nums">{visibleInvoices.length} hóa đơn</span>
            </div>
            <div className="flex items-center gap-6">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-[#8E8E93] font-medium">Tổng tiền hàng:</span>
                <span className="tabular-nums font-extrabold text-[13.5px] text-[#1C1C1E]">{formatCurrency(sumGross)}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-[#8E8E93] font-medium">Khách cần trả:</span>
                <span className="tabular-nums font-extrabold text-[13.5px] text-[#007AFF]">{formatCurrency(sumPayable)}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-[#8E8E93] font-medium">Đã thanh toán:</span>
                <span className="tabular-nums font-extrabold text-[13.5px] text-[#34C759]">{formatCurrency(sumPaid)}</span>
              </div>
            </div>
          </footer>
        </section>
      </main>

      {/* iPadOS Invoice Detail Sheet Modal (modalhoadon.html) */}
      <InvoiceDetailSheetModal
        invoice={sheetDetailInvoice}
        onClose={handleCloseSheetDetail}
        onPrint={onPrintInvoice}
        onEdit={onOpenEditInvoiceModal ? handleEditInvoiceClick : undefined}
        onSaveNote={handleSaveInvoiceNoteClick}
        onDuplicate={handleDuplicateInvoiceClick}
        onShareZalo={async (invoice) => {
          setSharingZaloInvoiceId(invoice.id);
          try {
            if (onShareZaloInvoice) {
              await onShareZaloInvoice(invoice);
            } else {
              const res = await shareZaloPosDocument(invoice.id, invoice);
              const rawPhone = res.phone || invoice.customerPhone || '';
              openZaloConversation(rawPhone);
            }
          } catch (e) {
            setMessage(e instanceof Error ? e.message : 'Không thể chia sẻ Zalo.');
          } finally {
            setSharingZaloInvoiceId(null);
          }
        }}
        onDeleteDraft={handleDeleteDraftInvoiceClick}
        onCancelInvoice={handleCancelInvoiceClick}
        onSelectReturn={handleSelectReturnInvoiceClick}
        onOpenQr={(invoice) => setQrInvoice(invoice)}
        onOpenPos={(invoice) => {
          if (onOpenInvoiceViewTab) {
            onOpenInvoiceViewTab(invoice);
          } else {
            void handleCreateSalesTabClick();
          }
        }}
        isPrinting={printingInvoiceId === sheetDetailInvoice?.id}
        isSharingZalo={sharingZaloInvoiceId === sheetDetailInvoice?.id}
        isSavingNote={savingInvoiceId === sheetDetailInvoice?.id}
        isCreatingReturn={creatingReturnInvoiceId === sheetDetailInvoice?.id}
      />

      {/* QR Modal */}
      {qrInvoice ? (
        <div className="fixed inset-0 z-[180] flex items-center justify-center bg-neutral-900/50 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-sm rounded-[20px] bg-white p-5 shadow-2xl border border-black/[0.08]">
            <div className="mb-3 text-sm font-bold text-[#1C1C1E]">QR hóa đơn</div>
            <div className="rounded-[14px] border border-black/[0.06] bg-[#F9F9FB] p-4 text-center">
              <div className="mx-auto grid h-40 w-40 grid-cols-6 gap-1 bg-white p-3 border border-black/[0.08] rounded-[10px]">
                {Array.from({ length: 36 }).map((_, index) => (
                  <span key={index} className={(index + qrInvoice.id.length) % 3 === 0 ? 'bg-neutral-900' : 'bg-white'} />
                ))}
              </div>
              <div className="mt-3 text-xs font-mono font-bold text-[#1C1C1E]">{qrInvoice.code}</div>
              <div className="text-xs text-[#636366] font-semibold tabular-nums">{formatCurrency(qrInvoice.amountDue)}</div>
            </div>
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                className="ios-press h-10 rounded-[12px] bg-[#007AFF] px-6 text-sm font-bold text-white shadow-sm hover:bg-[#0056B3] transition cursor-pointer"
                onClick={() => setQrInvoice(null)}
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Mobile Share Invoice Modal */}
      {shareModalInvoice ? (
        <MobileShareInvoiceModal
          isOpen={Boolean(shareModalInvoice)}
          onClose={() => setShareModalInvoice(null)}
          document={{
            ...shareModalInvoice,
            kind: 'sales',
            customer: (shareModalInvoice as any).customer || {
              code: shareModalInvoice.customerCode,
              name: shareModalInvoice.customerName,
              phone: shareModalInvoice.customerPhone
            }
          }}
          customer={(shareModalInvoice as any).customer || {
            code: shareModalInvoice.customerCode,
            name: shareModalInvoice.customerName,
            phone: shareModalInvoice.customerPhone
          }}
        />
      ) : null}

      {/* Mobile Invoice Summary Bottom Sheet */}
      {selectedSummaryInvoice ? (
        <MobileInvoiceSummaryModal
          isOpen={Boolean(selectedSummaryInvoice)}
          invoice={selectedSummaryInvoice}
          onClose={() => setSelectedSummaryInvoice(null)}
          onSharePdf={(inv) => handleOpenShareModal(inv)}
          onEdit={(inv) => {
            setSelectedSummaryInvoice(null);
            if (onOpenEditInvoiceModal) {
              void handleEditInvoiceClick(inv);
            }
          }}
          onView={(inv) => {
            setSelectedSummaryInvoice(null);
            props.onOpenInvoiceViewTab?.(inv);
          }}
          onReturn={(inv) => {
            setSelectedSummaryInvoice(null);
            if (props.onSelectReturnInvoice) {
              void props.onSelectReturnInvoice(inv);
            }
          }}
        />
      ) : null}

      {/* Mobile Fixed Bottom Navigation Bar */}
      {isMobile && (
        <MobileBottomNav
          activeTab="invoices"
          onOpenReceipt={() => props.onOpenPaymentReceiptModal?.()}
          onOpenReturn={() => props.onOpenReturnInvoiceModal?.()}
          onOpenInvoices={() => {}}
          onOpenCustomers={() => props.onOpenCustomersPage?.()}
          onOpenSummary={() => ((props as any).onOpenSummaryPage ? (props as any).onOpenSummaryPage() : props.onOpenReportsPage?.())}
        />
      )}
    </div>
  );
}
