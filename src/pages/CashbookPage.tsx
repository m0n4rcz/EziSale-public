import React, { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { globalToast } from '../context/ToastContext';
import {
  FiDownload,
  FiPlus,
  FiSearch,
  FiSliders,
  FiPrinter,
  FiEdit2,
  FiTrash2,
  FiDollarSign,
  FiArrowLeft,
  FiX
} from 'react-icons/fi';
import type { AdminNavigationHandlers } from '../types/navigation';
import { PosIosSidebar } from '../components/sales/PosIosSidebar';
import { useIsMobile } from '../hooks/useIsMobile';
import { useTableWindow } from '../hooks/useTableWindow';
import { getTableExportUrl } from '../lib/api';
import { formatCurrency, parseDateTimestamp, formatDateTime, formatSplitDateTimeParts, parseLocalDateBoundary } from '../lib/format';
import { createWeakSearchIndex, normalizeSearchText } from '../lib/text';
import type { Customer, CustomerDebtEntry, InvoiceTab } from '../types/sales';
import { EditPaymentReceiptModal } from '../components/modals/EditPaymentReceiptModal';
import { EditManualCashbookModal } from '../components/modals/EditManualCashbookModal';
import { ModalShell } from '../components/modals/ModalShell';
import { CustomerSearchSelector } from '../components/common/CustomerSearchSelector';

function formatMoneyInput(value: string | number): string {
  const digits = String(value).replace(/[^\d]/g, '');
  if (!digits) return '';
  return new Intl.NumberFormat('vi-VN').format(Number(digits));
}

function getLocalDateString(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function splitDateTime(val?: string | number | Date | null) {
  return formatSplitDateTimeParts(val, '--:--', '--/--/----');
}

const getCachedCashbookSearch = createWeakSearchIndex<CashbookEntry>((entry) =>
  `${entry.code} ${entry.partnerName} ${entry.category ?? ''} ${entry.paymentMethod ?? ''} ${entry.note ?? ''}`
);

export { parseLocalDateBoundary };

export type CashbookEntry = {
  id: string;
  code: string;
  createdAt?: string;
  partnerId?: string;
  partnerName: string;
  type: 'receipt' | 'payment';
  amount: number;
  balance: number;
  category?: string;
  paymentMethod?: string;
  sourceType?: string;
  sourceId?: string;
  note?: string;
};

type CashbookPageProps = AdminNavigationHandlers & {
  entries: CashbookEntry[];
  customers: Customer[];
  onReceivePayment: (customerId: string, amount: number, method: string, note: string) => void | Promise<void>;
  onCreateManualEntry: (payload: {
    type: 'receipt' | 'payment';
    amount: number;
    category?: string;
    partnerId?: string;
    partnerName?: string;
    paymentMethod?: string;
    note?: string;
  }) => void | Promise<void>;
  onPrintPaymentReceipt?: (receiptId: string) => Promise<void>;
  onPrintPosDocument?: (documentId: string) => Promise<void>;
  onUpdatePaymentReceipt?: (customerId: string, paymentId: string, data: { amount: number; paymentMethod: string; note: string }) => void | Promise<void>;
  onDeletePaymentReceipt?: (customerId: string, paymentId: string) => Promise<void>;
  onUpdateManualEntry?: (
    entryId: string,
    data: {
      amount?: number;
      category?: string;
      partnerName?: string;
      paymentMethod?: string;
      note?: string;
    }
  ) => Promise<void>;
  onDeleteManualEntry?: (entryId: string) => Promise<void>;
  staffName?: string;
  tabs?: InvoiceTab[];
  activeTabId?: string;
  onSelectTab?: (id: string) => void;
  activeItemCount?: number;
  onOpenCustomerModal?: () => void;
  onOpenReturnInvoiceModal?: () => void;
  onOpenPaymentReceiptModal?: () => void;
  expectedCashBalance?: number;
  cashDiscrepancy?: number;
};

export type CashbookPrintTarget =
  | { kind: 'payment-receipt'; id: string }
  | { kind: 'pos-document'; id: string };

export function resolveCashbookPrintTarget(entry: CashbookEntry): CashbookPrintTarget | null {
  if (entry.type !== 'receipt') return null;

  const sourceId = entry.sourceId?.trim();
  if (!sourceId) return null;

  if (entry.sourceType === 'customer-payment') {
    return { kind: 'payment-receipt', id: sourceId };
  }

  if (entry.sourceType === 'sales' || entry.sourceType === 'return-extra-payment') {
    return { kind: 'pos-document', id: sourceId };
  }

  return null;
}

const receiptCategories = ['Thu khác', 'Thu tiền mặt đầu kỳ', 'Thu hoàn ứng', 'Thu bán tài sản'];
const paymentCategories = ['Chi trả khách hàng', 'Chi khác', 'Mặt bằng', 'Lương nhân viên', 'Điện nước Internet', 'Văn phòng phẩm', 'Thuế phí'];
const paymentMethods = ['Tiền mặt', 'Chuyển khoản', 'Thẻ'];

function formatPaymentMethodLabel(method?: string): string {
  const raw = (method || '').trim();
  if (!raw) return 'Tiền mặt';
  const normalized = raw.toLowerCase();
  if (normalized === 'cash' || normalized === 'tiền mặt') return 'Tiền mặt';
  if (normalized === 'bank' || normalized === 'transfer' || normalized === 'chuyển khoản') return 'Chuyển khoản';
  if (normalized === 'card' || normalized === 'thẻ') return 'Thẻ';
  if (normalized === 'debt' || normalized === 'công nợ' || normalized === 'ghi nợ') return 'Công nợ';
  return raw;
}

type DatePresetKey = 'TODAY' | 'YESTERDAY' | 'LAST_7_DAYS' | 'THIS_MONTH' | 'LAST_MONTH' | 'ALL' | 'CUSTOM';

interface CashbookDesktopRowProps {
  entry: CashbookEntry;
  hasPrintHandlerForPayment: boolean;
  hasPrintHandlerForPos: boolean;
  canUpdatePaymentReceipt: boolean;
  canDeletePaymentReceipt: boolean;
  canUpdateManualEntry: boolean;
  canDeleteManualEntry: boolean;
  isPrinting: boolean;
  onPrintEntry: (entry: CashbookEntry, printTarget: CashbookPrintTarget) => void;
  onEditPaymentReceipt: (entry: CashbookEntry) => void;
  onDeletePaymentReceipt: (entry: CashbookEntry) => void;
  onEditManualEntry: (entry: CashbookEntry) => void;
  onDeleteManualEntry: (entry: CashbookEntry) => void;
}

const CashbookDesktopRow = memo(
  function CashbookDesktopRow({
    entry,
    hasPrintHandlerForPayment,
    hasPrintHandlerForPos,
    canUpdatePaymentReceipt,
    canDeletePaymentReceipt,
    canUpdateManualEntry,
    canDeleteManualEntry,
    isPrinting,
    onPrintEntry,
    onEditPaymentReceipt,
    onDeletePaymentReceipt,
    onEditManualEntry,
    onDeleteManualEntry
  }: CashbookDesktopRowProps) {
    const printTarget = resolveCashbookPrintTarget(entry);
    const canPrint = printTarget?.kind === 'payment-receipt'
      ? hasPrintHandlerForPayment
      : printTarget?.kind === 'pos-document'
        ? hasPrintHandlerForPos
        : false;
    const isManual = entry.sourceType === 'manual' || entry.sourceType === 'manual-cashbook';
    const isCustomerPaymentReceipt = entry.type === 'receipt' && entry.sourceType === 'customer-payment';
    const { time: timeStr, date: dateStr } = splitDateTime(entry.createdAt);

    return (
      <tr className="hover:bg-black/[0.02] transition-colors cursor-pointer min-h-[52px]">
        <td className="py-3 px-3.5">
          <button
            type="button"
            className="ios-press font-bold text-[#007AFF] hover:underline font-mono text-[13px] text-left truncate block max-w-full cursor-pointer"
            title={entry.code}
          >
            {entry.code}
          </button>
        </td>
        <td className="py-3 px-3">
          <div className="num-display font-semibold text-[#1C1C1E] text-[12.5px]">{timeStr}</div>
          <div className="num-display text-[11px] text-[#8E8E93] mt-0.5">{dateStr}</div>
        </td>
        <td className="py-3 px-3 min-w-0">
          <div className="font-bold text-[#1C1C1E] text-[13.5px] truncate max-w-[320px]" title={entry.partnerName}>
            {entry.partnerName}
          </div>
          <div
            className="text-[11.5px] text-[#8E8E93] truncate max-w-[320px] mt-0.5"
            title={`${entry.category ?? entry.note ?? ''}${entry.paymentMethod ? ` - ${formatPaymentMethodLabel(entry.paymentMethod)}` : ''}`}
          >
            {entry.category ?? entry.note ?? ''}
            {entry.paymentMethod ? ` - ${formatPaymentMethodLabel(entry.paymentMethod)}` : ''}
          </div>
        </td>
        <td className="py-3 px-3 text-right">
          {entry.type === 'receipt' ? (
            <span className="num-display font-extrabold text-[#34C759] text-[13.5px]">
              +{formatCurrency(entry.amount)}
            </span>
          ) : (
            <span className="text-[#C7C7CC]">-</span>
          )}
        </td>
        <td className="py-3 px-3 text-right">
          {entry.type === 'payment' ? (
            <span className="num-display font-extrabold text-[#FF3B30] text-[13.5px]">
              −{formatCurrency(entry.amount)}
            </span>
          ) : (
            <span className="text-[#C7C7CC]">-</span>
          )}
        </td>
        <td className="py-3 px-3 text-right num-display font-extrabold text-[#1C1C1E] text-[13.5px]">
          {formatCurrency(entry.balance)}
        </td>
        <td className="py-3 pr-4 pl-3 text-center">
          <div className="flex items-center justify-center gap-1">
            {printTarget && canPrint && (
              <button
                type="button"
                title={printTarget.kind === 'payment-receipt' ? 'In phiếu thu' : 'In chứng từ'}
                disabled={isPrinting}
                onClick={() => onPrintEntry(entry, printTarget)}
                className="ios-press w-7 h-7 rounded-full hover:bg-black/[0.06] text-[#636366] hover:text-[#007AFF] flex items-center justify-center cursor-pointer disabled:opacity-50"
              >
                <FiPrinter className="w-3.5 h-3.5" />
              </button>
            )}
            {isCustomerPaymentReceipt && canUpdatePaymentReceipt && (
              <button
                type="button"
                title="Chỉnh sửa phiếu thu"
                onClick={() => onEditPaymentReceipt(entry)}
                className="ios-press w-7 h-7 rounded-full hover:bg-black/[0.06] text-[#636366] hover:text-[#34C759] flex items-center justify-center cursor-pointer"
              >
                <FiEdit2 className="w-3.5 h-3.5" />
              </button>
            )}
            {isCustomerPaymentReceipt && canDeletePaymentReceipt && (
              <button
                type="button"
                title="Xóa phiếu thu"
                onClick={() => onDeletePaymentReceipt(entry)}
                className="ios-press w-7 h-7 rounded-full hover:bg-rose-50 text-[#636366] hover:text-[#FF3B30] flex items-center justify-center cursor-pointer"
              >
                <FiTrash2 className="w-3.5 h-3.5" />
              </button>
            )}
            {isManual && canUpdateManualEntry && (
              <button
                type="button"
                title={entry.type === 'receipt' ? 'Chỉnh sửa phiếu thu' : 'Chỉnh sửa phiếu chi'}
                onClick={() => onEditManualEntry(entry)}
                className="ios-press w-7 h-7 rounded-full hover:bg-black/[0.06] text-[#636366] hover:text-[#34C759] flex items-center justify-center cursor-pointer"
              >
                <FiEdit2 className="w-3.5 h-3.5" />
              </button>
            )}
            {isManual && canDeleteManualEntry && (
              <button
                type="button"
                title={entry.type === 'receipt' ? 'Xóa phiếu thu' : 'Xóa phiếu chi'}
                onClick={() => onDeleteManualEntry(entry)}
                className="ios-press w-7 h-7 rounded-full hover:bg-rose-50 text-[#636366] hover:text-[#FF3B30] flex items-center justify-center cursor-pointer"
              >
                <FiTrash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </td>
      </tr>
    );
  },
  (prev, next) =>
    prev.entry === next.entry &&
    prev.isPrinting === next.isPrinting &&
    prev.hasPrintHandlerForPayment === next.hasPrintHandlerForPayment &&
    prev.hasPrintHandlerForPos === next.hasPrintHandlerForPos &&
    prev.canUpdatePaymentReceipt === next.canUpdatePaymentReceipt &&
    prev.canDeletePaymentReceipt === next.canDeletePaymentReceipt &&
    prev.canUpdateManualEntry === next.canUpdateManualEntry &&
    prev.canDeleteManualEntry === next.canDeleteManualEntry
);

export function CashbookPage(props: CashbookPageProps) {
  const isMobile = useIsMobile();
  const [mobileVisibleCount, setMobileVisibleCount] = useState(40);
  const [query, setQuery] = useState('');
  const [isFormOpen, setFormOpen] = useState(false);
  const [mode, setMode] = useState<'customer-debt' | 'manual' | 'customer-payment'>('customer-debt');
  const [isCustomerPaymentDropdownOpen, setIsCustomerPaymentDropdownOpen] = useState(false);
  const customerPaymentDropdownRef = useRef<HTMLDivElement>(null);
  const [deletingReceipt, setDeletingReceipt] = useState<{
    id: string;
    code: string;
    customerId: string;
    customerName: string;
    amount: number;
    createdAt?: string;
    paymentMethod?: string;
  } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [voucherType, setVoucherType] = useState<'receipt' | 'payment'>('receipt');
  const [customerId, setCustomerId] = useState('');
  const [partnerName, setPartnerName] = useState('');
  const [printingReceiptId, setPrintingReceiptId] = useState<string | null>(null);
  const [printError, setPrintError] = useState('');
  const [editingReceipt, setEditingReceipt] = useState<{ debtEntry: CustomerDebtEntry; maxAmount: number; customer: Customer } | null>(null);
  const [editingManualEntry, setEditingManualEntry] = useState<CashbookEntry | null>(null);
  const [deletingManualEntry, setDeletingManualEntry] = useState<CashbookEntry | null>(null);
  const [isDeletingManual, setIsDeletingManual] = useState(false);
  const [category, setCategory] = useState(receiptCategories[0]);
  const [paymentMethod, setPaymentMethod] = useState(paymentMethods[0]);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [formError, setFormError] = useState('');
  const [isSubmitting, setSubmitting] = useState(false);
  const [typeFilters, setTypeFilters] = useState<Set<CashbookEntry['type']>>(() => new Set(['receipt', 'payment']));
  const [dateFilter, setDateFilter] = useState<'all' | 'custom'>('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [activePreset, setActivePreset] = useState<DatePresetKey>('ALL');
  const [isTimeFilterPopoverOpen, setTimeFilterPopoverOpen] = useState(false);

  const popoverRef = useRef<HTMLDivElement>(null);
  const btnOpenFilterRef = useRef<HTMLButtonElement>(null);

  // Close time filter popover on click outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        popoverRef.current &&
        !popoverRef.current.contains(event.target as Node) &&
        btnOpenFilterRef.current &&
        !btnOpenFilterRef.current.contains(event.target as Node)
      ) {
        setTimeFilterPopoverOpen(false);
      }
      if (
        customerPaymentDropdownRef.current &&
        !customerPaymentDropdownRef.current.contains(event.target as Node)
      ) {
        setIsCustomerPaymentDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  useEffect(() => {
    if (props.customers.length === 0) {
      if (customerId !== '') {
        setCustomerId('');
      }
      return;
    }

    if (customerId !== '') {
      const currentExists = props.customers.some(
        (customer) => customer.id === customerId
      );
      if (!currentExists) {
        setCustomerId('');
      }
    }
  }, [props.customers, customerId]);

  const selectedCustomer = useMemo(() => {
    if (!customerId) return null;
    return props.customers.find((c) => c.id === customerId) ?? null;
  }, [props.customers, customerId]);

  const filteredPaymentCustomers = useMemo(() => {
    const q = normalizeSearchText(partnerName);
    const qDigits = partnerName.replace(/\D/g, '');
    if (!q) {
      return props.customers.slice(0, 20);
    }
    return props.customers
      .filter((c) => {
        const nameNorm = normalizeSearchText(c.name || '');
        const codeNorm = normalizeSearchText(c.code || '');
        const phoneNorm = (c.phone || '').trim().toLowerCase();
        const phoneDigits = (c.phone || '').replace(/\D/g, '');
        return (
          nameNorm.includes(q) ||
          codeNorm.includes(q) ||
          phoneNorm.includes(q) ||
          (qDigits.length >= 3 && phoneDigits.includes(qDigits))
        );
      })
      .slice(0, 20);
  }, [props.customers, partnerName]);

  const deferredQuery = useDeferredValue(query);

  const customerByIdMap = useMemo(() => {
    const map = new Map<string, Customer>();
    for (let i = 0; i < props.customers.length; i++) {
      map.set(props.customers[i].id, props.customers[i]);
    }
    return map;
  }, [props.customers]);

  const filteredEntries = useMemo(() => {
    const normalized = normalizeSearchText(deferredQuery);
    const hasCustomDate = dateFilter === 'custom';
    const startTimestamp = hasCustomDate ? parseLocalDateBoundary(startDate, false) : null;
    const endTimestamp = hasCustomDate ? parseLocalDateBoundary(endDate, true) : null;
    const checkDate = hasCustomDate && (startTimestamp !== null || endTimestamp !== null);

    return props.entries.filter((entry) => {
      if (!typeFilters.has(entry.type)) {
        return false;
      }

      if (checkDate) {
        const entryTime = parseDateTimestamp(entry.createdAt);
        if (Number.isNaN(entryTime)) {
          return false;
        }
        if (startTimestamp !== null && entryTime < startTimestamp) {
          return false;
        }
        if (endTimestamp !== null && entryTime > endTimestamp) {
          return false;
        }
      }

      if (normalized && !getCachedCashbookSearch(entry).includes(normalized)) {
        return false;
      }

      return true;
    });
  }, [props.entries, deferredQuery, typeFilters, dateFilter, startDate, endDate]);

  const { totalReceipts, totalPayments } = useMemo(() => {
    let receipts = 0;
    let payments = 0;
    for (let i = 0; i < filteredEntries.length; i++) {
      const e = filteredEntries[i];
      if (e.type === 'receipt') receipts += e.amount;
      else payments += e.amount;
    }
    return { totalReceipts: receipts, totalPayments: payments };
  }, [filteredEntries]);

  const currentBalance = useMemo(() => {
    return filteredEntries.length > 0 ? filteredEntries[0].balance : 0;
  }, [filteredEntries]);

  const { receiptCount, paymentCount, allReceipts, allPayments } = useMemo(() => {
    let rCount = 0;
    let pCount = 0;
    let rSum = 0;
    let pSum = 0;
    for (let i = 0; i < props.entries.length; i++) {
      const e = props.entries[i];
      if (e.type === 'receipt') {
        rCount++;
        rSum += e.amount;
      } else {
        pCount++;
        pSum += e.amount;
      }
    }
    return { receiptCount: rCount, paymentCount: pCount, allReceipts: rSum, allPayments: pSum };
  }, [props.entries]);

  // Kiểm tra độ khớp của quỹ két tiền mặt
  const discrepancy = useMemo(() => {
    if (props.cashDiscrepancy != null) return props.cashDiscrepancy;
    if (props.expectedCashBalance != null) return currentBalance - props.expectedCashBalance;
    if (!props.entries || props.entries.length === 0) return 0;
    const expected = allReceipts - allPayments;
    const recorded = props.entries[0]?.balance ?? 0;
    return recorded - expected;
  }, [props.cashDiscrepancy, props.expectedCashBalance, currentBalance, props.entries, allReceipts, allPayments]);

  const handlePrintEntry = useCallback(async (entry: CashbookEntry, printTarget: CashbookPrintTarget) => {
    setPrintingReceiptId(entry.id);
    setPrintError('');
    try {
      if (printTarget.kind === 'payment-receipt') {
        await props.onPrintPaymentReceipt?.(printTarget.id);
      } else {
        await props.onPrintPosDocument?.(printTarget.id);
      }
    } catch (err: any) {
      setPrintError(err.message || 'Lỗi in phiếu');
    } finally {
      setPrintingReceiptId(null);
    }
  }, [props.onPrintPaymentReceipt, props.onPrintPosDocument]);

  const handleEditPaymentReceiptRow = useCallback((entry: CashbookEntry) => {
    const customer = (entry.partnerId ? customerByIdMap.get(entry.partnerId) : undefined) || {
      id: entry.partnerId || '',
      code: '',
      name: entry.partnerName,
      debt: 0,
      creator: '',
      createdAt: ''
    };
    const debtEntry: CustomerDebtEntry = {
      id: entry.sourceId || entry.id,
      customerId: customer.id,
      entryType: 'debt_payment',
      amount: entry.amount,
      direction: 'decrease',
      documentId: entry.sourceId || entry.id,
      documentCode: entry.code,
      paymentMethod: entry.paymentMethod,
      note: entry.note,
      createdAt: entry.createdAt
    };
    const maxAmount = Math.max(0, customer.debt ?? 0) + entry.amount;
    setEditingReceipt({ debtEntry, maxAmount, customer });
  }, [customerByIdMap]);

  const handleDeletePaymentReceiptRow = useCallback((entry: CashbookEntry) => {
    setDeletingReceipt({
      id: entry.sourceId || entry.id,
      code: entry.code,
      customerId: entry.partnerId || '',
      customerName: entry.partnerName,
      amount: entry.amount,
      createdAt: entry.createdAt,
      paymentMethod: entry.paymentMethod
    });
  }, []);

  const handleEditManualEntryRow = useCallback((entry: CashbookEntry) => {
    setEditingManualEntry(entry);
  }, []);

  const handleDeleteManualEntryRow = useCallback((entry: CashbookEntry) => {
    setDeletingManualEntry(entry);
  }, []);

  const {
    scrollContainerRef: desktopScrollRef,
    startIndex: entryStartIndex,
    endIndex: entryEndIndex,
    topSpacerPx: entryTopSpacerPx,
    bottomSpacerPx: entryBottomSpacerPx
  } = useTableWindow({
    totalCount: isMobile ? 0 : filteredEntries.length,
    rowHeight: 62,
    overscan: 10,
    threshold: 40
  });

  const windowedDesktopEntries = useMemo(
    () => (isMobile ? [] : filteredEntries.slice(entryStartIndex, entryEndIndex)),
    [isMobile, filteredEntries, entryStartIndex, entryEndIndex]
  );

  const categories = voucherType === 'receipt' ? receiptCategories : paymentCategories;

  const resetForm = () => {
    setCustomerId('');
    setAmount('');
    setNote('');
    setPartnerName('');
    setIsCustomerPaymentDropdownOpen(false);
  };

  const submitVoucher = async () => {
    const numericAmount = Number(amount);
    setFormError('');
    setStatusMessage('');

    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setFormError('Số tiền phải lớn hơn 0.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'customer-debt') {
        if (!customerId) {
          setFormError('Chọn khách hàng cần thu nợ.');
          return;
        }

        const customer = props.customers.find((c) => c.id === customerId);
        const maxDebt = customer?.debt ?? 0;
        if (maxDebt <= 0) {
          setFormError('Khách hàng hiện không còn công nợ để thu.');
          return;
        }
        if (numericAmount > maxDebt) {
          setFormError(`Số tiền thu không được vượt quá số nợ hiện tại (${formatCurrency(maxDebt)}).`);
          return;
        }

        await props.onReceivePayment(customerId, numericAmount, paymentMethod, note);
        setStatusMessage(`Đã tạo phiếu thu nợ cho khách hàng ${customer?.name || ''}.`);
        resetForm();
        setFormOpen(false);
        return;
      }

      if (mode === 'customer-payment') {
        if (!partnerName.trim()) {
          setFormError('Vui lòng nhập hoặc chọn khách hàng nhận tiền.');
          return;
        }

        await props.onCreateManualEntry({
          type: 'payment',
          amount: numericAmount,
          category: category || 'Chi trả khách hàng',
          partnerId: customerId || undefined,
          partnerName: partnerName.trim(),
          paymentMethod,
          note: note.trim() || undefined
        });

        setStatusMessage(`Đã tạo phiếu chi cho khách hàng ${partnerName.trim()}.`);
        resetForm();
        setFormOpen(false);
        return;
      }

      await props.onCreateManualEntry({
        type: voucherType,
        amount: numericAmount,
        category,
        partnerId: customerId || undefined,
        partnerName: partnerName.trim() || undefined,
        paymentMethod,
        note: note.trim() || undefined
      });

      setStatusMessage(`Đã tạo ${voucherType === 'receipt' ? 'phiếu thu' : 'phiếu chi'} thành công.`);
      resetForm();
      setFormOpen(false);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Không thể lưu phiếu thu/chi.');
    } finally {
      setSubmitting(false);
    }
  };

  const setNextVoucherType = (nextType: 'receipt' | 'payment') => {
    setVoucherType(nextType);
    if (nextType === 'payment') {
      setCategory('Chi trả khách hàng');
      if (mode === 'customer-debt') {
        setMode('customer-payment');
      }
    } else {
      setCategory(receiptCategories[0]);
      if (mode === 'customer-payment') {
        setMode('customer-debt');
      }
    }
  };

  const selectPreset = (presetKey: DatePresetKey) => {
    setActivePreset(presetKey);
    const now = new Date();

    if (presetKey === 'TODAY') {
      const ds = getLocalDateString(now);
      setStartDate(ds);
      setEndDate(ds);
      setDateFilter('custom');
    } else if (presetKey === 'YESTERDAY') {
      const yesterday = new Date(now);
      yesterday.setDate(now.getDate() - 1);
      const ds = getLocalDateString(yesterday);
      setStartDate(ds);
      setEndDate(ds);
      setDateFilter('custom');
    } else if (presetKey === 'LAST_7_DAYS') {
      const endDs = getLocalDateString(now);
      const start = new Date(now);
      start.setDate(now.getDate() - 6);
      const startDs = getLocalDateString(start);
      setStartDate(startDs);
      setEndDate(endDs);
      setDateFilter('custom');
    } else if (presetKey === 'THIS_MONTH') {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      const end = now;
      setStartDate(getLocalDateString(start));
      setEndDate(getLocalDateString(end));
      setDateFilter('custom');
    } else if (presetKey === 'LAST_MONTH') {
      const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const end = new Date(now.getFullYear(), now.getMonth(), 0);
      setStartDate(getLocalDateString(start));
      setEndDate(getLocalDateString(end));
      setDateFilter('custom');
    } else if (presetKey === 'ALL') {
      setStartDate('');
      setEndDate('');
      setDateFilter('all');
    }
  };

  const resetTimeFilter = () => {
    selectPreset('ALL');
  };

  const hasActiveFilters = Boolean(query || typeFilters.size < 2 || dateFilter !== 'all');

  return (
    <div
      className={
        isMobile
          ? 'flex flex-col h-screen w-screen overflow-hidden bg-[#F2F2F7] font-sans select-none text-[13px] text-[#1C1C1E] antialiased'
          : 'flex h-screen w-screen overflow-hidden bg-[#F2F2F7] p-2.5 gap-2.5 font-sans select-none text-[13px] text-[#1C1C1E]'
      }
    >
      {isMobile ? (
        <div data-testid="mobile-cashbook-page" className="flex flex-col flex-1 min-h-0 overflow-hidden">
          {/* 1. Native Mobile Sticky Header */}
          <header className="sticky top-0 z-30 grid grid-cols-[auto_1fr_auto] items-center gap-2 min-h-[54px] pt-[env(safe-area-inset-top,0px)] px-3.5 bg-white/95 border-b border-black/[0.08] shrink-0">
            {props.onBackToPos ? (
              <button
                type="button"
                data-testid="mobile-cashbook-back-btn"
                onClick={props.onBackToPos}
                aria-label="Quay lại POS"
                className="ios-press inline-flex items-center gap-1.5 h-9 min-h-[40px] px-3 rounded-full bg-black/[0.05] active:bg-black/[0.1] text-[#1C1C1E] font-semibold text-[13.5px] cursor-pointer"
              >
                <FiArrowLeft size={16} aria-hidden="true" />
                <span>POS</span>
              </button>
            ) : (
              <span className="w-12" />
            )}

            <div className="text-center min-w-0">
              <h1 className="text-[16px] font-bold text-[#1C1C1E] tracking-[-0.015em] truncate">
                Sổ quỹ
              </h1>
              <p className="text-[11px] font-medium text-[#6E6E73] tabular-nums truncate">
                {filteredEntries.length} phiếu thu/chi
              </p>
            </div>

            <button
              type="button"
              aria-label="Lập phiếu thu chi"
              onClick={() => {
                setFormError('');
                setStatusMessage('');
                resetForm();
                setFormOpen(true);
              }}
              className="ios-press inline-flex items-center gap-1 h-9 min-h-[40px] px-3 rounded-full bg-[#34C759] active:bg-emerald-600 text-white font-semibold text-[13px] shadow-sm cursor-pointer"
            >
              <FiPlus size={15} aria-hidden="true" />
              <span>Thu/Chi</span>
            </button>
          </header>

          {/* 2. Sticky Search & Type + Date Filter Bar */}
          <div className="shrink-0 bg-white border-b border-black/[0.06] px-4 py-2.5 space-y-2.5">
            <div className="relative">
              <FiSearch className="w-4 h-4 text-[#8E8E93] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
              <input
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setMobileVisibleCount(40);
                }}
                placeholder="Tìm khách hàng, nội dung..."
                aria-label="Tìm phiếu thu chi"
                className="w-full h-10 pl-10 pr-9 text-base bg-[#F2F2F7] focus:bg-white border border-transparent focus:border-[#007AFF] rounded-[12px] text-[#1C1C1E] placeholder:text-[#8E8E93] focus:outline-none transition-colors"
              />
              {query && (
                <button
                  type="button"
                  aria-label="Xóa tìm kiếm"
                  onClick={() => {
                    setQuery('');
                    setMobileVisibleCount(40);
                  }}
                  className="ios-hit-target absolute right-2.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-black/[0.15] text-white flex items-center justify-center cursor-pointer"
                >
                  <FiX size={12} aria-hidden="true" />
                </button>
              )}
            </div>

            {/* Type Filter Segmented Pill */}
            <div className="grid grid-cols-3 p-0.5 rounded-[10px] bg-[#767680]/[0.12] text-[12.5px] font-semibold">
              <button
                type="button"
                onClick={() => {
                  setTypeFilters(new Set(['receipt', 'payment']));
                  setMobileVisibleCount(40);
                }}
                className={`ios-press h-8 rounded-[8px] transition cursor-pointer ${
                  typeFilters.size === 2 ? 'bg-white text-[#007AFF] shadow-sm font-bold' : 'text-[#6E6E73]'
                }`}
              >
                Tất cả
              </button>
              <button
                type="button"
                onClick={() => {
                  setTypeFilters(new Set(['receipt']));
                  setMobileVisibleCount(40);
                }}
                className={`ios-press h-8 rounded-[8px] transition cursor-pointer ${
                  typeFilters.size === 1 && typeFilters.has('receipt')
                    ? 'bg-white text-[#248A3D] shadow-sm font-bold'
                    : 'text-[#6E6E73]'
                }`}
              >
                Phiếu thu ({receiptCount})
              </button>
              <button
                type="button"
                onClick={() => {
                  setTypeFilters(new Set(['payment']));
                  setMobileVisibleCount(40);
                }}
                className={`ios-press h-8 rounded-[8px] transition cursor-pointer ${
                  typeFilters.size === 1 && typeFilters.has('payment')
                    ? 'bg-white text-[#D70015] shadow-sm font-bold'
                    : 'text-[#6E6E73]'
                }`}
              >
                Phiếu chi ({paymentCount})
              </button>
            </div>

            {/* Compact Date Presets */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {[
                { key: 'ALL' as const, label: 'Tất cả' },
                { key: 'TODAY' as const, label: 'Hôm nay' },
                { key: 'LAST_7_DAYS' as const, label: '7 ngày' },
                { key: 'THIS_MONTH' as const, label: 'Tháng này' }
              ].map((preset) => {
                const isSelected = activePreset === preset.key;
                return (
                  <button
                    key={preset.key}
                    type="button"
                    onClick={() => {
                      selectPreset(preset.key);
                      setMobileVisibleCount(40);
                    }}
                    className={`ios-press shrink-0 h-7 px-3 rounded-full text-[12px] font-semibold transition cursor-pointer ${
                      isSelected
                        ? 'bg-[#007AFF] text-white'
                        : 'bg-[#F2F2F7] text-[#6E6E73]'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Scrollable Native Treasury Content */}
          <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3.5 space-y-3.5 pb-[max(1.75rem,env(safe-area-inset-bottom))] ios-mobile-scroll">
            {/* Compact Treasury Balance Hero */}
            <section className="ios-mobile-card p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12.5px] font-semibold text-[#6E6E73]">Tồn quỹ hiện tại</span>
                {discrepancy !== 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-[#B25000] text-[11px] font-bold tabular-nums">
                    Lệch {discrepancy > 0 ? `+${formatCurrency(discrepancy)}` : formatCurrency(discrepancy)}
                  </span>
                )}
              </div>
              <div className="text-[24px] font-extrabold text-[#1C1C1E] num-display tabular-nums tracking-tight leading-none">
                {formatCurrency(currentBalance)}
                <span className="text-[14px] font-bold text-[#6E6E73] ml-1">₫</span>
              </div>
              <div className="grid grid-cols-2 gap-3 pt-3 border-t border-black/[0.06]">
                <div>
                  <div className="text-[11.5px] text-[#6E6E73]">Tổng thu</div>
                  <div className="mt-0.5 text-[15px] font-bold text-[#248A3D] tabular-nums">
                    +{formatCurrency(totalReceipts)} ₫
                  </div>
                </div>
                <div className="border-l border-black/[0.06] pl-3">
                  <div className="text-[11.5px] text-[#6E6E73]">Tổng chi</div>
                  <div className="mt-0.5 text-[15px] font-bold text-[#D70015] tabular-nums">
                    −{formatCurrency(totalPayments)} ₫
                  </div>
                </div>
              </div>
            </section>

            {/* Single-Column Essential Transaction Cards */}
            {filteredEntries.length === 0 ? (
              <div className="ios-mobile-card py-12 px-5 text-center space-y-2">
                <div className="w-12 h-12 mx-auto rounded-full bg-black/[0.05] text-[#8E8E93] flex items-center justify-center">
                  <FiDollarSign size={22} aria-hidden="true" />
                </div>
                <div className="text-[15px] font-bold text-[#1C1C1E]">Chưa có phiếu thu/chi</div>
                <p className="text-[13px] text-[#6E6E73]">
                  Không có giao dịch nào phù hợp với bộ lọc hiện tại.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredEntries.slice(0, mobileVisibleCount).map((entry) => {
                  const isReceipt = entry.type === 'receipt';
                  const dt = splitDateTime(entry.createdAt);
                  const titleText = entry.partnerName || entry.category || (isReceipt ? 'Thu tiền' : 'Chi tiền');
                  const subLabel = entry.category && entry.partnerName ? entry.category : formatPaymentMethodLabel(entry.paymentMethod);
                  const isManual = entry.sourceType === 'manual' || entry.sourceType === 'manual-cashbook';
                  const isCustPayment = isReceipt && entry.sourceType === 'customer-payment';
                  const printTarget = resolveCashbookPrintTarget(entry);

                  return (
                    <div key={entry.id} className="ios-mobile-card p-3.5 space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="text-[15px] font-semibold text-[#1C1C1E] leading-snug line-clamp-2">
                            {titleText}
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5 text-[12px] text-[#6E6E73] truncate">
                            <span className="truncate">{subLabel}</span>
                            <span aria-hidden="true">•</span>
                            <span className="shrink-0 tabular-nums">{dt.time} {dt.date}</span>
                          </div>
                        </div>

                        <div
                          className={`shrink-0 text-right text-[15.5px] font-extrabold num-display tabular-nums ${
                            isReceipt ? 'text-[#248A3D]' : 'text-[#D70015]'
                          }`}
                        >
                          {isReceipt ? '+' : '−'}
                          {formatCurrency(entry.amount)} ₫
                        </div>
                      </div>

                      {entry.note && (
                        <p className="text-[12.5px] text-[#636366] line-clamp-1 pt-0.5">
                          {entry.note}
                        </p>
                      )}

                      {(printTarget || (isCustPayment && (props.onUpdatePaymentReceipt || props.onDeletePaymentReceipt)) || (isManual && (props.onUpdateManualEntry || props.onDeleteManualEntry))) && (
                        <div className="flex items-center justify-end gap-2 pt-2 border-t border-black/[0.05]">
                          {printTarget && ((printTarget.kind === 'payment-receipt' && props.onPrintPaymentReceipt) || (printTarget.kind === 'pos-document' && props.onPrintPosDocument)) && (
                            <button
                              type="button"
                              disabled={printingReceiptId === entry.id}
                              onClick={async () => {
                                setPrintingReceiptId(entry.id);
                                try {
                                  if (printTarget.kind === 'payment-receipt') {
                                    await props.onPrintPaymentReceipt?.(printTarget.id);
                                  } else {
                                    await props.onPrintPosDocument?.(printTarget.id);
                                  }
                                } finally {
                                  setPrintingReceiptId(null);
                                }
                              }}
                              className="ios-press inline-flex items-center gap-1 h-8 px-2.5 rounded-[8px] bg-[#007AFF]/10 text-[#007AFF] text-[12px] font-semibold cursor-pointer disabled:opacity-50"
                            >
                              <FiPrinter size={13} aria-hidden="true" />
                              <span>In</span>
                            </button>
                          )}

                          {isCustPayment && props.onUpdatePaymentReceipt && (
                            <button
                              type="button"
                              onClick={() => {
                                const customer = props.customers.find((c) => c.id === entry.partnerId) || {
                                  id: entry.partnerId || '',
                                  code: '',
                                  name: entry.partnerName,
                                  debt: 0,
                                  creator: '',
                                  createdAt: ''
                                };
                                const debtEntry: CustomerDebtEntry = {
                                  id: entry.sourceId || entry.id,
                                  customerId: customer.id,
                                  entryType: 'debt_payment',
                                  amount: entry.amount,
                                  direction: 'decrease',
                                  documentId: entry.sourceId || entry.id,
                                  documentCode: entry.code,
                                  paymentMethod: entry.paymentMethod,
                                  note: entry.note,
                                  createdAt: entry.createdAt
                                };
                                const maxAmount = Math.max(0, customer.debt ?? 0) + entry.amount;
                                setEditingReceipt({ debtEntry, maxAmount, customer });
                              }}
                              className="ios-press inline-flex items-center gap-1 h-8 px-2.5 rounded-[8px] bg-black/[0.05] text-[#1C1C1E] text-[12px] font-semibold cursor-pointer"
                            >
                              <FiEdit2 size={13} aria-hidden="true" />
                              <span>Sửa</span>
                            </button>
                          )}

                          {isManual && props.onUpdateManualEntry && (
                            <button
                              type="button"
                              onClick={() => setEditingManualEntry(entry)}
                              className="ios-press inline-flex items-center gap-1 h-8 px-2.5 rounded-[8px] bg-black/[0.05] text-[#1C1C1E] text-[12px] font-semibold cursor-pointer"
                            >
                              <FiEdit2 size={13} aria-hidden="true" />
                              <span>Sửa</span>
                            </button>
                          )}

                          {isCustPayment && props.onDeletePaymentReceipt && (
                            <button
                              type="button"
                              onClick={() =>
                                setDeletingReceipt({
                                  id: entry.sourceId || entry.id,
                                  code: entry.code,
                                  customerId: entry.partnerId || '',
                                  customerName: entry.partnerName,
                                  amount: entry.amount,
                                  createdAt: entry.createdAt,
                                  paymentMethod: entry.paymentMethod
                                })
                              }
                              className="ios-press inline-flex items-center gap-1 h-8 px-2.5 rounded-[8px] bg-[#FF3B30]/10 text-[#D70015] text-[12px] font-semibold cursor-pointer"
                            >
                              <FiTrash2 size={13} aria-hidden="true" />
                              <span>Xóa</span>
                            </button>
                          )}

                          {isManual && props.onDeleteManualEntry && (
                            <button
                              type="button"
                              onClick={() => setDeletingManualEntry(entry)}
                              className="ios-press inline-flex items-center gap-1 h-8 px-2.5 rounded-[8px] bg-[#FF3B30]/10 text-[#D70015] text-[12px] font-semibold cursor-pointer"
                            >
                              <FiTrash2 size={13} aria-hidden="true" />
                              <span>Xóa</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}

                {filteredEntries.length > mobileVisibleCount && (
                  <div className="pt-2 text-center">
                    <button
                      type="button"
                      onClick={() => setMobileVisibleCount((c) => c + 40)}
                      className="ios-press h-10 px-5 rounded-full bg-[#007AFF]/10 text-[#007AFF] font-semibold text-[13px] cursor-pointer"
                    >
                      Xem thêm ({filteredEntries.length - mobileVisibleCount} phiếu)
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      ) : (
        <>
      {/* VÙNG 1: SIDEBAR TỔNG BÊN TRÁI (PosIosSidebar iPadOS Enterprise) */}
      {!isMobile && (
        <PosIosSidebar
          activePage="cashbook"
          staffName={props.staffName || 'Thu ngân'}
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

      {/* VÙNG 2: MÀN HÌNH SỔ QUỸ & THU CHI (iPADOS 18 TREASURY DASHBOARD) */}
      <main className="flex-1 flex flex-col min-w-0 h-full overflow-hidden gap-2.5 relative">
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
                <FiArrowLeft className="w-4 h-4" />
              </button>
            )}
            <div className="min-w-0">
              <h1 className="font-bold text-[#1C1C1E] text-base leading-tight truncate">
                Sổ quỹ
              </h1>
              <span className="text-[11px] font-medium text-[#8E8E93] leading-none">
                {filteredEntries.length} phiếu thu/chi
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setFormError('');
                setStatusMessage('');
                resetForm();
                setFormOpen(true);
              }}
              aria-label="Thu/Chi"
              className="ios-press h-8 px-3 rounded-full bg-[#34C759] text-white text-xs font-bold flex items-center gap-1 shadow-sm active:bg-emerald-600 cursor-pointer"
            >
              <FiPlus className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>Thu/Chi</span>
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
                className="ios-press w-8 h-8 rounded-full bg-black/[0.05] hover:bg-black/[0.1] text-[#1C1C1E] flex items-center justify-center shrink-0"
                title="Quay lại POS"
              >
                <FiArrowLeft className="w-4 h-4" />
              </button>
            )}

            <div className="flex items-center gap-2 min-w-0">
              <span className="w-8 h-8 rounded-[10px] bg-teal-500/10 text-[#30B0C7] flex items-center justify-center font-bold shrink-0">
                <FiDollarSign className="w-4 h-4" />
              </span>
              <h1 className="font-bold text-[16px] text-[#1C1C1E] tracking-tight truncate">
                Sổ quỹ & Thu chi
              </h1>
              <span className="hidden sm:inline-flex px-2.5 py-0.5 rounded-full bg-black/[0.05] text-[#636366] text-[11.5px] font-bold num-display shrink-0">
                {filteredEntries.length} / {props.entries.length} phiếu
              </span>
            </div>
          </div>

          {/* Nút hành động: + Lập phiếu thu/chi & Xuất file */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setFormError('');
                setStatusMessage('');
                resetForm();
                setFormOpen(true);
              }}
              className="ios-press h-[34px] px-3.5 rounded-[10px] bg-[#34C759] hover:bg-emerald-600 text-white font-bold text-[12.5px] flex items-center gap-1.5 shadow-sm shadow-emerald-500/20 cursor-pointer"
            >
              <FiPlus className="w-4 h-4" />
              <span>Lập phiếu thu/chi</span>
            </button>

            <a
              href={getTableExportUrl('cashbook')}
                onClick={(e) => { e.currentTarget.href = getTableExportUrl('cashbook'); }}
                download="cashbook.csv"
              className="ios-press h-[34px] px-3 rounded-[10px] bg-white hover:bg-black/[0.03] border border-black/[0.08] text-[#1C1C1E] font-semibold text-[12.5px] flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              <FiDownload className="w-3.5 h-3.5 text-[#636366]" />
              <span className="hidden sm:inline">Xuất file</span>
            </a>
          </div>
        </header>

        {/* 2. DẢI TÓM TẮT THU CHI TINH GỌN (CAO 40px) */}
        <div
          data-testid="cashbook-summary-strip"
          className="h-[40px] px-4 bg-white border border-black/[0.06] rounded-[14px] flex items-center gap-3.5 sm:gap-4 shrink-0 shadow-sm overflow-x-auto custom-scrollbar select-none text-[13px]"
        >
          {/* TỔNG THU (CHỮ VỪA, SỐ XANH LÁ) */}
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-[#636366] font-medium text-[12px] sm:text-[12.5px]">Tổng thu</span>
            <span className="font-bold text-[13px] sm:text-[13.5px] text-[#34C759] num-display tabular-nums">
              +{formatCurrency(totalReceipts)}
            </span>
          </div>

          {/* VẠCH DỌC MẢNH */}
          <div className="w-[1px] h-3.5 bg-black/[0.12] shrink-0" aria-hidden="true" />

          {/* TỔNG CHI (CHỮ VỪA, SỐ ĐỎ) */}
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-[#636366] font-medium text-[12px] sm:text-[12.5px]">Tổng chi</span>
            <span className="font-bold text-[13px] sm:text-[13.5px] text-[#FF3B30] num-display tabular-nums">
              −{formatCurrency(totalPayments)}
            </span>
          </div>

          {/* VẠCH DỌC MẢNH */}
          <div className="w-[1px] h-3.5 bg-black/[0.12] shrink-0" aria-hidden="true" />

          {/* TỒN QUỸ HIỆN TẠI (NHẤN MẠNH: CHỮ LỚN VÀ ĐẬM HƠN, SỐ MÀU ĐEN) */}
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-[#636366] font-medium text-[12px] sm:text-[12.5px]">Tồn quỹ hiện tại</span>
            <span className="font-extrabold text-[15px] sm:text-[16px] text-[#1C1C1E] num-display tabular-nums">
              {formatCurrency(currentBalance)}
            </span>

            {/* DẤU ✓ NHỎ CÓ TOOLTIP HOẶC CẢNH BÁO CAM KHI LỆCH */}
            {discrepancy === 0 ? (
              <span
                title="Khớp 100% két thu ngân"
                aria-label="Khớp 100% két thu ngân"
                className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-[#34C759]/15 text-[#248A3D] font-bold text-[10.5px] shrink-0 cursor-help"
              >
                ✓
              </span>
            ) : (
              <span
                title={`Lệch quỹ ${formatCurrency(Math.abs(discrepancy))} ₫`}
                aria-label={`Lệch quỹ ${formatCurrency(Math.abs(discrepancy))} ₫`}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-[#B25000] font-bold text-[11px] shrink-0 cursor-help"
              >
                <span>⚠️ Lệch</span>
                <span className="font-mono tabular-nums">
                  {discrepancy > 0 ? `+${formatCurrency(discrepancy)}` : formatCurrency(discrepancy)}
                </span>
              </span>
            )}
          </div>
        </div>

        {/* 3. BỘ LỌC TÌM KIẾM SPOTLIGHT + NÚT MỞ BỘ LỌC THỜI GIAN */}
        <section className="h-[46px] px-3.5 bg-white/80 backdrop-blur-xl border border-black/[0.06] rounded-[16px] flex items-center justify-between gap-3 shrink-0 shadow-sm relative z-20">
          <div className="flex items-center gap-2 flex-1 max-w-xl">
            {/* NÚT MỞ BỘ LỌC (KÍCH HOẠT POPOVER iPADOS) */}
            <button
              id="btnOpenFilter"
              ref={btnOpenFilterRef}
              type="button"
              onClick={() => setTimeFilterPopoverOpen((prev) => !prev)}
              className="ios-press h-[32px] px-3 rounded-[9px] bg-white border border-black/[0.08] hover:bg-black/[0.03] text-[#1C1C1E] font-semibold text-[12px] flex items-center gap-1.5 shrink-0 shadow-sm cursor-pointer"
            >
              <FiSliders className="w-3.5 h-3.5 text-[#007AFF]" />
              <span>Mở bộ lọc</span>
              {hasActiveFilters && (
                <span id="activeFilterDot" className="w-2 h-2 rounded-full bg-[#007AFF]"></span>
              )}
            </button>

            {/* Thanh tìm kiếm Spotlight */}
            <div className="relative flex-1">
              <FiSearch className="w-4 h-4 text-[#8E8E93] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                id="cashSearchInput"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Theo mã chứng từ, người nộp/nhận, loại thu chi..."
                className="w-full h-[32px] pl-9 pr-7 text-[12.5px] bg-[#767680]/[0.08] focus:bg-white border border-transparent focus:border-[#007AFF] rounded-[9px] text-[#1C1C1E] placeholder:text-[#8E8E93] focus:outline-none transition-all"
              />
              {query && (
                <button
                  id="clearSearchBtn"
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-[#8E8E93]/30 hover:bg-[#8E8E93]/50 text-[#1C1C1E] text-[10px] font-bold flex items-center justify-center cursor-pointer"
                >
                  ✕
                </button>
              )}
            </div>
          </div>

          {/* Phân loại nhanh: Tất cả | Thu (+) | Chi (-) */}
          <div className="flex items-center gap-2">
            <div className="hidden sm:flex items-center p-0.5 rounded-[9px] bg-[#767680]/[0.1] text-[11.5px] font-semibold">
              <button
                type="button"
                id="filter-ALL"
                onClick={() => setTypeFilters(new Set(['receipt', 'payment']))}
                className={`type-filter-chip ios-press px-3 py-1 rounded-[7px] cursor-pointer transition ${
                  typeFilters.size === 2
                    ? 'bg-white text-[#007AFF] font-bold shadow-sm'
                    : 'text-[#636366] hover:text-[#1C1C1E]'
                }`}
              >
                Tất cả ({props.entries.length})
              </button>
              <button
                type="button"
                id="filter-IN"
                onClick={() => setTypeFilters(new Set(['receipt']))}
                className={`type-filter-chip ios-press px-3 py-1 rounded-[7px] cursor-pointer transition ${
                  typeFilters.size === 1 && typeFilters.has('receipt')
                    ? 'bg-white text-[#34C759] font-bold shadow-sm'
                    : 'text-[#34C759] hover:text-[#248A3D]'
                }`}
              >
                + Thu ({receiptCount})
              </button>
              <button
                type="button"
                id="filter-OUT"
                onClick={() => setTypeFilters(new Set(['payment']))}
                className={`type-filter-chip ios-press px-3 py-1 rounded-[7px] cursor-pointer transition ${
                  typeFilters.size === 1 && typeFilters.has('payment')
                    ? 'bg-white text-[#FF3B30] font-bold shadow-sm'
                    : 'text-[#FF3B30] hover:text-[#D70015]'
                }`}
              >
                − Chi ({paymentCount})
              </button>
            </div>

            <span className="text-[#C7C7CC] hidden sm:inline">•</span>

            <div className="text-[12px] text-[#636366] shrink-0">
              Hiển thị: <strong id="cashRowCount" className="text-[#1C1C1E] num-display font-bold">{filteredEntries.length}</strong> phiếu
            </div>
          </div>

          {/* ==================== POPOVER LỌC THỜI GIAN iPADOS ==================== */}
          <div
            id="timeFilterPopover"
            ref={popoverRef}
            className={`animate-popover absolute left-3 top-full mt-2 w-[340px] rounded-[24px] p-4 bg-white/95 backdrop-blur-3xl border border-white/80 shadow-2xl z-50 space-y-3.5 ${
              isTimeFilterPopoverOpen ? 'block' : 'hidden'
            }`}
          >
            {/* Header Popover */}
            <div className="flex items-center justify-between pb-1 border-b border-black/[0.05]">
              <div className="flex items-center gap-1.5">
                <span className="w-6 h-6 rounded-[7px] bg-[#007AFF]/[0.12] text-[#007AFF] flex items-center justify-center font-bold">
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
                </span>
                <span className="font-bold text-[14px] text-[#1C1C1E]">Bộ lọc thời gian</span>
              </div>
              <button
                type="button"
                onClick={() => setTimeFilterPopoverOpen(false)}
                className="ios-press w-6 h-6 rounded-full bg-[#767680]/[0.1] text-[#636366] text-xs font-bold flex items-center justify-center cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Các mốc chọn nhanh 1-chạm */}
            <div className="space-y-1">
              <label className="text-[10.5px] font-bold uppercase tracking-wider text-[#8E8E93] pl-1">
                MỐC NHANH
              </label>
              <div className="grid grid-cols-3 gap-1.5" id="presetsGrid">
                {[
                  { key: 'TODAY' as const, label: 'Hôm nay' },
                  { key: 'YESTERDAY' as const, label: 'Hôm qua' },
                  { key: 'LAST_7_DAYS' as const, label: '7 ngày qua' },
                  { key: 'THIS_MONTH' as const, label: 'Tháng này' },
                  { key: 'LAST_MONTH' as const, label: 'Tháng trước' },
                  { key: 'ALL' as const, label: 'Tất cả' }
                ].map((p) => {
                  const isActive = activePreset === p.key;
                  return (
                    <button
                      key={p.key}
                      type="button"
                      data-preset={p.key}
                      onClick={() => selectPreset(p.key)}
                      className={`preset-btn ios-press h-[30px] rounded-[9px] text-[12px] font-semibold flex items-center justify-center transition cursor-pointer ${
                        isActive
                          ? 'bg-[#007AFF] text-white font-bold shadow-sm'
                          : 'bg-[#767680]/[0.08] text-[#1C1C1E] hover:bg-black/[0.05]'
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Khoảng ngày tùy chọn (Apple Inset Form) */}
            <div className="space-y-1">
              <div className="flex items-center justify-between pl-1">
                <label
                  className="text-[10.5px] font-bold uppercase tracking-wider text-[#8E8E93] cursor-pointer"
                  onClick={() => {
                    setDateFilter('custom');
                    setActivePreset('CUSTOM');
                  }}
                >
                  KHOẢNG NGÀY CỤ THỂ
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setDateFilter('custom');
                    setActivePreset('CUSTOM');
                  }}
                  className={`text-[11px] font-bold px-2 py-0.5 rounded-[6px] transition cursor-pointer ${
                    activePreset === 'CUSTOM'
                      ? 'bg-[#007AFF] text-white'
                      : 'text-[#007AFF] hover:bg-blue-50'
                  }`}
                >
                  Tùy chỉnh
                </button>
              </div>

              <div className="ipados-inset-group rounded-[14px] overflow-hidden divide-y divide-black/[0.05] border border-black/[0.08]">
                <div className="flex items-center justify-between px-3 py-2 bg-white/70">
                  <span className="text-[12px] text-[#636366] font-medium">Từ ngày:</span>
                  <input
                    type="date"
                    id="popoverStartDate"
                    value={startDate}
                    onChange={(e) => {
                      setStartDate(e.target.value);
                      setDateFilter('custom');
                      setActivePreset('CUSTOM');
                    }}
                    className="bg-transparent text-[13px] font-bold text-[#1C1C1E] tabular-nums focus:outline-none cursor-pointer"
                  />
                </div>
                <div className="flex items-center justify-between px-3 py-2 bg-white/70">
                  <span className="text-[12px] text-[#636366] font-medium">Đến ngày:</span>
                  <input
                    type="date"
                    id="popoverEndDate"
                    value={endDate}
                    onChange={(e) => {
                      setEndDate(e.target.value);
                      setDateFilter('custom');
                      setActivePreset('CUSTOM');
                    }}
                    className="bg-transparent text-[13px] font-bold text-[#1C1C1E] tabular-nums focus:outline-none cursor-pointer"
                  />
                </div>
              </div>
            </div>

            {/* Footer Popover: Đặt lại & Áp dụng */}
            <div className="pt-2 border-t border-black/[0.05] flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={resetTimeFilter}
                className="ios-press px-3 py-2 rounded-[11px] text-[#8E8E93] hover:text-[#1C1C1E] text-[12.5px] font-semibold cursor-pointer"
              >
                Đặt lại
              </button>
              <button
                type="button"
                onClick={() => setTimeFilterPopoverOpen(false)}
                className="ios-press flex-1 h-[36px] rounded-[11px] bg-[#007AFF] hover:bg-[#0056B3] text-white text-[13px] font-bold shadow-sm shadow-blue-500/25 flex items-center justify-center cursor-pointer"
              >
                Áp dụng lọc
              </button>
            </div>
          </div>
        </section>

        {printError && (
          <div className="rounded-[12px] border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 shrink-0">
            {printError}
          </div>
        )}

        {/* 4. BẢNG DỮ LIỆU SỔ QUỸ CHUẨN SỐ HỌC TÀI CHÍNH (TABULAR-NUMS - WINDOWED 60 FPS) */}
        <section className="flex-1 min-h-0 bg-white rounded-[20px] border border-black/[0.08] shadow-sm overflow-hidden flex flex-col">
          <div ref={desktopScrollRef} className="flex-1 overflow-x-auto overflow-y-auto min-h-0 custom-scrollbar will-change-scroll">
            <table className="w-full border-collapse text-left table-fixed min-w-[1000px]">
              <thead className="bg-[#F7F7FA] sticky top-0 z-10 w-full min-w-full border-b border-black/[0.08] text-[11px] font-bold uppercase tracking-wider text-[#636366] select-none">
                <tr>
                  <th className="py-3 px-3.5 w-[140px]">MÃ CHỨNG TỪ</th>
                  <th className="py-3 px-3 w-[150px]">THỜI GIAN</th>
                  <th className="py-3 px-3 min-w-[280px]">NGƯỜI NỘP / NHẬN & NỘI DUNG</th>
                  <th className="py-3 px-3 w-[140px] text-right">THU</th>
                  <th className="py-3 px-3 w-[140px] text-right">CHI</th>
                  <th className="py-3 px-3 w-[160px] text-right">TỒN QUỸ</th>
                  <th className="py-3 pr-4 pl-3 w-[110px] text-center">THAO TÁC</th>
                </tr>
              </thead>
              <tbody id="cashTableBody" className="divide-y divide-black/[0.05] text-[13px]">
                {windowedDesktopEntries.length > 0 ? (
                  <>
                    {entryTopSpacerPx > 0 && (
                      <tr aria-hidden="true" data-virtual-spacer="top" style={{ height: `${entryTopSpacerPx}px` }}>
                        <td colSpan={7} className="p-0 border-0 leading-none" style={{ height: `${entryTopSpacerPx}px` }} />
                      </tr>
                    )}
                    {windowedDesktopEntries.map((entry) => (
                      <CashbookDesktopRow
                        key={entry.id}
                        entry={entry}
                        hasPrintHandlerForPayment={Boolean(props.onPrintPaymentReceipt)}
                        hasPrintHandlerForPos={Boolean(props.onPrintPosDocument)}
                        canUpdatePaymentReceipt={Boolean(props.onUpdatePaymentReceipt)}
                        canDeletePaymentReceipt={Boolean(props.onDeletePaymentReceipt)}
                        canUpdateManualEntry={Boolean(props.onUpdateManualEntry)}
                        canDeleteManualEntry={Boolean(props.onDeleteManualEntry)}
                        isPrinting={printingReceiptId === entry.id}
                        onPrintEntry={handlePrintEntry}
                        onEditPaymentReceipt={handleEditPaymentReceiptRow}
                        onDeletePaymentReceipt={handleDeletePaymentReceiptRow}
                        onEditManualEntry={handleEditManualEntryRow}
                        onDeleteManualEntry={handleDeleteManualEntryRow}
                      />
                    ))}
                    {entryBottomSpacerPx > 0 && (
                      <tr aria-hidden="true" data-virtual-spacer="bottom" style={{ height: `${entryBottomSpacerPx}px` }}>
                        <td colSpan={7} className="p-0 border-0 leading-none" style={{ height: `${entryBottomSpacerPx}px` }} />
                      </tr>
                    )}
                  </>
                ) : (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-xs text-[#8E8E93]">
                      Chưa có phiếu thu/chi phù hợp bộ lọc
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Sibling sticky/shrink footer ngoài thùng cuộn */}
          <footer className="bg-[#F9F9FB] border-t border-black/[0.08] font-bold text-[12.5px] text-[#1C1C1E] py-2.5 px-4 flex items-center justify-between shrink-0 select-none">
            <div className="flex items-center gap-2">
              <span className="uppercase tracking-wider text-[11px] text-[#8E8E93]">TỔNG CỘNG</span>
              <span id="totalCashRecords" className="text-[#8E8E93] text-[11.5px]">• {filteredEntries.length} chứng từ</span>
            </div>
            <div className="flex items-center gap-4 text-[13px]">
              <div>
                <span className="text-[#8E8E93] text-[11.5px] font-medium mr-1.5">Thu:</span>
                <span id="sumInAmount" className="num-display font-extrabold text-[#34C759]">+{formatCurrency(totalReceipts)}</span>
              </div>
              <div>
                <span className="text-[#8E8E93] text-[11.5px] font-medium mr-1.5">Chi:</span>
                <span id="sumOutAmount" className="num-display font-extrabold text-[#FF3B30]">−{formatCurrency(totalPayments)}</span>
              </div>
              <div>
                <span className="text-[#8E8E93] text-[11.5px] font-medium mr-1.5">Tồn:</span>
                <span className="num-display font-extrabold text-[#007AFF]">{formatCurrency(currentBalance)}</span>
              </div>
            </div>
          </footer>
        </section>
      </main>
        </>
      )}

      {/* FORM LẬP PHIẾU THU / CHI TIỀN (iPADOS FORM SHEET MODAL) */}
      {isFormOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className={
            isMobile
              ? 'fixed inset-0 z-[120] flex items-center justify-center px-4 py-6 bg-black/45 select-none backdrop-blur-[2px] animate-in fade-in duration-150'
              : 'fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/40 select-none backdrop-blur-sm animate-in fade-in duration-150'
          }
        >
          <div
            className={
              isMobile
                ? 'ipados-sheet w-full max-w-[380px] max-h-[80dvh] bg-white rounded-[22px] shadow-2xl border border-black/10 overflow-hidden flex flex-col animate-spring-in'
                : 'ipados-sheet w-full max-w-xl bg-white rounded-[24px] shadow-2xl border border-black/10 overflow-hidden flex flex-col animate-sheet-in'
            }
          >
            <header className="h-[56px] px-5 bg-white border-b border-black/[0.06] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-[10px] bg-teal-500/10 text-[#30B0C7] flex items-center justify-center font-bold">
                  <FiDollarSign className="w-4 h-4" />
                </span>
                <h2 className="font-bold text-[16px] text-[#1C1C1E] tracking-tight">
                  Lập phiếu thu / chi tiền
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="ios-press w-7 h-7 rounded-full bg-[#767680]/[0.1] text-[#636366] hover:text-[#1C1C1E] flex items-center justify-center cursor-pointer"
              >
                <FiX className="w-4 h-4" />
              </button>
            </header>

            <div className="p-5 overflow-y-auto space-y-4 text-[13px] custom-scrollbar">
              {formError && (
                <div className="rounded-[12px] border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-700">
                  {formError}
                </div>
              )}
              {statusMessage && (
                <div className="rounded-[12px] border border-teal-200 bg-[#f0fdfa] p-3 text-xs font-semibold text-[#0f766e]">
                  {statusMessage}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {/* Loại phiếu */}
                <div>
                  <label className="block text-[11px] font-bold text-[#8E8E93] uppercase tracking-wider mb-1.5">
                    Loại phiếu
                  </label>
                  <select
                    className="h-10 w-full rounded-[10px] border border-black/[0.1] bg-white px-3 text-[13px] font-semibold text-[#1C1C1E] outline-none focus:border-[#007AFF] transition cursor-pointer"
                    value={voucherType}
                    onChange={(e) => setNextVoucherType(e.target.value as 'receipt' | 'payment')}
                  >
                    <option value="receipt">Phiếu thu</option>
                    <option value="payment">Phiếu chi</option>
                  </select>
                </div>

                {/* Mục đích */}
                <div>
                  <label className="block text-[11px] font-bold text-[#8E8E93] uppercase tracking-wider mb-1.5">
                    Mục đích
                  </label>
                  <select
                    className="h-10 w-full rounded-[10px] border border-black/[0.1] bg-white px-3 text-[13px] font-semibold text-[#1C1C1E] outline-none focus:border-[#007AFF] transition cursor-pointer"
                    value={mode}
                    onChange={(e) => {
                      const newMode = e.target.value as 'customer-debt' | 'manual' | 'customer-payment';
                      setMode(newMode);
                      if (newMode === 'customer-payment') {
                        setCategory('Chi trả khách hàng');
                      } else if (newMode === 'manual') {
                        setCategory(voucherType === 'payment' ? 'Chi khác' : receiptCategories[0]);
                      }
                    }}
                  >
                    {voucherType === 'receipt' ? (
                      <>
                        <option value="customer-debt">Thu nợ khách</option>
                        <option value="manual">Thu chi thủ công</option>
                      </>
                    ) : (
                      <>
                        <option value="customer-payment">Chi khách hàng</option>
                        <option value="manual">Thu chi thủ công</option>
                      </>
                    )}
                  </select>
                </div>

                {/* Khách hàng / Người nộp nhận */}
                <div className="sm:col-span-2 relative">
                  <label className="block text-[11px] font-bold text-[#8E8E93] uppercase tracking-wider mb-1.5">
                    {mode === 'customer-debt'
                      ? 'Khách hàng nợ'
                      : mode === 'customer-payment'
                        ? 'Người nộp / nhận (Khách hàng nhận tiền)'
                        : 'Người nộp / nhận'}
                  </label>
                  {mode === 'customer-debt' ? (
                    <div>
                      {/* Hidden select for accessibility & backwards compatibility */}
                      <select
                        aria-label="Khách hàng nợ"
                        className="sr-only"
                        tabIndex={-1}
                        value={customerId}
                        onChange={(e) => setCustomerId(e.target.value)}
                      >
                        {!customerId && <option value="">-- Chọn khách hàng --</option>}
                        {props.customers.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.code} - {c.name} (Nợ: {formatCurrency(c.debt ?? 0)})
                          </option>
                        ))}
                      </select>

                      <CustomerSearchSelector
                        customers={props.customers}
                        selectedCustomerId={customerId}
                        onSelectCustomer={(c) => {
                          setCustomerId(c.id);
                        }}
                        onClear={() => setCustomerId('')}
                        placeholder="Nhập tên, SĐT hoặc mã khách hàng..."
                        size="md"
                        openOnFocus={true}
                      />

                      {selectedCustomer && (
                        <div className="mt-2 p-2.5 rounded-[12px] bg-[#F2F2F7] flex items-center justify-between text-[12px] animate-in fade-in duration-150">
                          <div className="min-w-0 pr-2">
                            <span className="text-[#8E8E93] text-[10px] block font-bold uppercase tracking-wider">
                              Khách hàng đang chọn
                            </span>
                            <div className="font-bold text-[#1C1C1E] truncate mt-0.5">
                              {selectedCustomer.name}{' '}
                              <span className="font-mono text-[#007AFF] text-[11px]">
                                ({selectedCustomer.code})
                              </span>
                            </div>
                            {selectedCustomer.phone && (
                              <div className="text-[11px] text-[#636366]">
                                SĐT: {selectedCustomer.phone}
                              </div>
                            )}
                          </div>
                          <div className="text-right shrink-0 pl-2">
                            <span className="text-[#8E8E93] text-[10px] block font-bold uppercase tracking-wider">
                              Nợ hiện tại
                            </span>
                            <div
                              className={`font-extrabold text-[13px] tabular-nums mt-0.5 ${
                                (selectedCustomer.debt ?? 0) > 0 ? 'text-[#FF3B30]' : 'text-[#34C759]'
                              }`}
                            >
                              {formatCurrency(selectedCustomer.debt ?? 0)} ₫
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  ) : mode === 'customer-payment' ? (
                    <div className="relative" ref={customerPaymentDropdownRef}>
                      <div className="relative flex items-center">
                        <input
                          type="text"
                          className="h-10 w-full rounded-[10px] border border-black/[0.1] bg-white pl-3 pr-8 text-[13px] text-[#1C1C1E] outline-none focus:border-[#007AFF] transition"
                          placeholder="Nhập tên, SĐT hoặc mã khách hàng..."
                          value={partnerName}
                          onChange={(e) => {
                            setPartnerName(e.target.value);
                            setIsCustomerPaymentDropdownOpen(true);
                            if (customerId) {
                              const curr = props.customers.find((c) => c.id === customerId);
                              if (curr && curr.name !== e.target.value) {
                                setCustomerId('');
                              }
                            }
                          }}
                          onFocus={() => setIsCustomerPaymentDropdownOpen(true)}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') {
                              setIsCustomerPaymentDropdownOpen(false);
                            } else if (e.key === 'Enter') {
                              if (filteredPaymentCustomers.length > 0) {
                                const matched = filteredPaymentCustomers[0];
                                setPartnerName(matched.name);
                                setCustomerId(matched.id);
                                setIsCustomerPaymentDropdownOpen(false);
                              }
                            }
                          }}
                        />
                        {partnerName && (
                          <button
                            type="button"
                            aria-label="Xóa tên khách"
                            onClick={() => {
                              setPartnerName('');
                              setCustomerId('');
                              setIsCustomerPaymentDropdownOpen(false);
                            }}
                            className="absolute right-2.5 w-5 h-5 rounded-full bg-black/[0.06] hover:bg-black/[0.12] text-[#8E8E93] hover:text-[#1C1C1E] flex items-center justify-center text-[11px] transition cursor-pointer"
                          >
                            <FiX className="w-3 h-3" />
                          </button>
                        )}
                      </div>

                      {/* Dropdown gợi ý real-time */}
                      {isCustomerPaymentDropdownOpen && (
                        <div className="absolute left-0 right-0 top-full mt-1.5 max-h-56 overflow-y-auto rounded-[14px] bg-white shadow-xl border border-black/[0.1] z-50 py-1 divide-y divide-black/[0.04]">
                          {filteredPaymentCustomers.length > 0 ? (
                            filteredPaymentCustomers.map((cust) => (
                              <button
                                key={cust.id}
                                type="button"
                                className="w-full text-left px-3.5 py-2.5 hover:bg-[#F2F2F7] flex items-center justify-between transition cursor-pointer"
                                onClick={() => {
                                  setPartnerName(cust.name);
                                  setCustomerId(cust.id);
                                  setIsCustomerPaymentDropdownOpen(false);
                                }}
                              >
                                <div className="min-w-0 pr-2">
                                  <div className="font-semibold text-[13px] text-[#1C1C1E] truncate">
                                    {cust.name}
                                  </div>
                                  <div className="text-[11px] text-[#8E8E93] flex items-center gap-2 mt-0.5">
                                    <span className="font-mono text-[#007AFF]">{cust.code}</span>
                                    {cust.phone && <span>• {cust.phone}</span>}
                                  </div>
                                </div>
                                <div className="text-right shrink-0">
                                  <span className="text-[10px] text-[#8E8E93] block">Công nợ</span>
                                  <span
                                    className={`text-[12px] font-bold tabular-nums ${
                                      (cust.debt ?? 0) > 0 ? 'text-[#FF3B30]' : 'text-[#34C759]'
                                    }`}
                                  >
                                    {formatCurrency(cust.debt ?? 0)} ₫
                                  </span>
                                </div>
                              </button>
                            ))
                          ) : (
                            <div className="p-3 text-center text-[12px] text-[#8E8E93]">
                              Không tìm thấy khách hàng nào khớp với "{partnerName}"
                            </div>
                          )}
                        </div>
                      )}

                      {/* Preview selected customer badge */}
                      {selectedCustomer && (
                        <div className="mt-2 p-2.5 rounded-[12px] bg-[#F2F2F7] flex items-center justify-between text-[12px] animate-in fade-in duration-150">
                          <div className="min-w-0 pr-2">
                            <span className="text-[#8E8E93] text-[10px] block font-bold uppercase tracking-wider">
                              Khách hàng nhận tiền
                            </span>
                            <div className="font-bold text-[#1C1C1E] truncate mt-0.5">
                              {selectedCustomer.name}{' '}
                              <span className="font-mono text-[#007AFF] text-[11px]">
                                ({selectedCustomer.code})
                              </span>
                            </div>
                            {selectedCustomer.phone && (
                              <div className="text-[11px] text-[#636366]">
                                SĐT: {selectedCustomer.phone}
                              </div>
                            )}
                          </div>
                          <div className="text-right shrink-0 pl-2">
                            <span className="text-[#8E8E93] text-[10px] block font-bold uppercase tracking-wider">
                              Nợ hiện tại
                            </span>
                            <div
                              className={`font-extrabold text-[13px] tabular-nums mt-0.5 ${
                                (selectedCustomer.debt ?? 0) > 0 ? 'text-[#FF3B30]' : 'text-[#34C759]'
                              }`}
                            >
                              {formatCurrency(selectedCustomer.debt ?? 0)} ₫
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <input
                      className="h-10 w-full rounded-[10px] border border-black/[0.1] bg-white px-3 text-[13px] text-[#1C1C1E] outline-none focus:border-[#007AFF] transition"
                      placeholder="Người nộp/nhận"
                      value={partnerName}
                      onChange={(e) => setPartnerName(e.target.value)}
                    />
                  )}
                </div>

                {/* Hạng mục */}
                <div>
                  <label className="block text-[11px] font-bold text-[#8E8E93] uppercase tracking-wider mb-1.5">
                    Hạng mục
                  </label>
                  <select
                    className="h-10 w-full rounded-[10px] border border-black/[0.1] bg-white px-3 text-[13px] font-semibold text-[#1C1C1E] outline-none focus:border-[#007AFF] disabled:bg-neutral-100 disabled:text-neutral-400 transition cursor-pointer"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    disabled={mode === 'customer-debt'}
                  >
                    {categories.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>

                {/* Phương thức */}
                <div>
                  <label className="block text-[11px] font-bold text-[#8E8E93] uppercase tracking-wider mb-1.5">
                    Phương thức
                  </label>
                  <select
                    className="h-10 w-full rounded-[10px] border border-black/[0.1] bg-white px-3 text-[13px] font-semibold text-[#1C1C1E] outline-none focus:border-[#007AFF] transition cursor-pointer"
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                  >
                    {paymentMethods.map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                </div>

                {/* Số tiền */}
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-[#8E8E93] uppercase tracking-wider mb-1.5">
                    Số tiền (VNĐ)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="Số tiền"
                    className="h-11 w-full rounded-[10px] border border-black/[0.1] bg-white px-3.5 text-[17px] font-extrabold num-display text-[#1C1C1E] outline-none focus:border-[#007AFF] transition"
                    value={formatMoneyInput(amount)}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/[^\d]/g, '');
                      setAmount(digits);
                    }}
                  />
                </div>

                {/* Ghi chú */}
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-[#8E8E93] uppercase tracking-wider mb-1.5">
                    Ghi chú
                  </label>
                  <input
                    className="h-10 w-full rounded-[10px] border border-black/[0.1] bg-white px-3 text-[13px] text-[#1C1C1E] outline-none focus:border-[#007AFF] transition"
                    placeholder="Ghi chú nội dung thu/chi"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                  />
                </div>
              </div>
            </div>

            <footer className="h-[60px] px-5 bg-[#F9F9FB] border-t border-black/[0.06] flex items-center justify-end gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="ios-press h-[36px] px-4 rounded-[10px] border border-black/[0.1] bg-white hover:bg-black/[0.03] text-[#1C1C1E] font-semibold text-[13px] cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={submitVoucher}
                disabled={isSubmitting}
                className="ios-press h-[36px] px-5 rounded-[10px] bg-[#34C759] hover:bg-emerald-600 text-white font-bold text-[13px] shadow-sm shadow-emerald-500/20 disabled:opacity-50 cursor-pointer"
              >
                {isSubmitting ? 'Đang lưu...' : 'Lưu phiếu'}
              </button>
            </footer>
          </div>
        </div>
      )}

      {/* MODAL SỬA PHIẾU THU */}
      {editingReceipt && (
        <EditPaymentReceiptModal
          receipt={editingReceipt.debtEntry}
          customer={editingReceipt.customer}
          maxAmount={editingReceipt.maxAmount}
          onClose={() => setEditingReceipt(null)}
          onSubmit={async (amt, method, nt) => {
            if (props.onUpdatePaymentReceipt) {
              await props.onUpdatePaymentReceipt(
                editingReceipt.customer.id,
                editingReceipt.debtEntry.id,
                { amount: amt, paymentMethod: method, note: nt }
              );
            }
          }}
        />
      )}

      {/* MODAL SỬA PHIẾU THU/CHI THỦ CÔNG */}
      {editingManualEntry && (
        <EditManualCashbookModal
          entry={editingManualEntry}
          onClose={() => setEditingManualEntry(null)}
          onSubmit={async (data) => {
            if (props.onUpdateManualEntry) {
              await props.onUpdateManualEntry(editingManualEntry.sourceId || editingManualEntry.id, data);
            }
          }}
        />
      )}

      {/* MODAL XÁC NHẬN XÓA PHIẾU THU/CHI THỦ CÔNG */}
      {deletingManualEntry && (
        <ModalShell
          title={`Xác nhận xóa phiếu ${deletingManualEntry.type === 'receipt' ? 'thu' : 'chi'}`}
          onClose={() => {
            if (!isDeletingManual) setDeletingManualEntry(null);
          }}
          maxWidthClassName="max-w-md"
          footer={
            <div className="flex justify-end gap-3">
              <button
                type="button"
                className="ios-press h-10 rounded-[10px] border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition shadow-sm cursor-pointer"
                disabled={isDeletingManual}
                onClick={() => setDeletingManualEntry(null)}
              >
                Hủy
              </button>
              <button
                type="button"
                className="ios-press h-10 rounded-[10px] bg-[#FF3B30] hover:bg-rose-700 px-5 text-sm font-bold text-white shadow-sm disabled:opacity-50 transition cursor-pointer"
                disabled={isDeletingManual}
                onClick={async () => {
                  if (isDeletingManual) return;
                  setIsDeletingManual(true);
                  try {
                    if (props.onDeleteManualEntry) {
                      await props.onDeleteManualEntry(deletingManualEntry.sourceId || deletingManualEntry.id);
                    }
                    globalToast.success(
                      `Đã xóa phiếu ${deletingManualEntry.type === 'receipt' ? 'thu' : 'chi'} ${deletingManualEntry.code} thành công.`
                    );
                    setDeletingManualEntry(null);
                  } catch (err: any) {
                    globalToast.error(err.message || 'Lỗi khi xóa phiếu thu/chi');
                  } finally {
                    setIsDeletingManual(false);
                  }
                }}
              >
                {isDeletingManual ? 'Đang xóa...' : `Xóa phiếu ${deletingManualEntry.type === 'receipt' ? 'thu' : 'chi'}`}
              </button>
            </div>
          }
        >
          <div className="space-y-4 p-5 text-sm">
            <p className="text-[15px] font-semibold text-slate-900 leading-snug">
              Bạn có chắc chắn muốn xóa phiếu {deletingManualEntry.type === 'receipt' ? 'thu' : 'chi'}{' '}
              <span className="text-rose-600 font-mono font-bold">{deletingManualEntry.code}</span>?
            </p>

            <div className="space-y-2.5 rounded-xl bg-slate-50 p-4 text-[13.5px] text-slate-700 border border-slate-200">
              <div className="flex justify-between">
                <span className="text-slate-500">Mã phiếu:</span>
                <span className="font-bold font-mono text-slate-800">{deletingManualEntry.code}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Hạng mục:</span>
                <span className="font-semibold text-slate-900">{deletingManualEntry.category || '--'}</span>
              </div>
              {deletingManualEntry.partnerName && (
                <div className="flex justify-between">
                  <span className="text-slate-500">
                    {deletingManualEntry.type === 'receipt' ? 'Người nộp:' : 'Người nhận:'}
                  </span>
                  <span className="font-semibold text-slate-900">{deletingManualEntry.partnerName}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-slate-500">Số tiền:</span>
                <span
                  className={`font-bold text-[15px] tabular-nums ${
                    deletingManualEntry.type === 'receipt' ? 'text-emerald-700' : 'text-rose-600'
                  }`}
                >
                  {deletingManualEntry.type === 'receipt' ? '+' : '−'}{formatCurrency(deletingManualEntry.amount)} ₫
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Ngày tạo:</span>
                <span className="font-medium text-slate-700">
                  {deletingManualEntry.createdAt ? formatDateTime(deletingManualEntry.createdAt) : '--'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Phương thức:</span>
                <span className="font-medium text-slate-700">{formatPaymentMethodLabel(deletingManualEntry.paymentMethod)}</span>
              </div>
              {deletingManualEntry.note && (
                <div className="flex justify-between">
                  <span className="text-slate-500">Ghi chú:</span>
                  <span className="font-medium text-slate-700 italic">{deletingManualEntry.note}</span>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-[13px] text-amber-900 leading-relaxed">
              ⚠️ <strong>Cảnh báo:</strong> Phiếu {deletingManualEntry.type === 'receipt' ? 'thu' : 'chi'} này sẽ bị xóa khỏi Sổ Quỹ và số dư tiền quỹ sẽ được tự động tính toán lại.
            </div>
          </div>
        </ModalShell>
      )}

      {/* MODAL XÁC NHẬN XÓA PHIẾU THU */}
      {deletingReceipt && (
        <ModalShell
          title="Xác nhận xóa phiếu thu"
          onClose={() => {
            if (!isDeleting) setDeletingReceipt(null);
          }}
          maxWidthClassName="max-w-md"
          footer={
            <div className="flex justify-end gap-3">
              <button
                type="button"
                className="ios-press h-10 rounded-[10px] border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition shadow-sm cursor-pointer"
                disabled={isDeleting}
                onClick={() => setDeletingReceipt(null)}
              >
                Hủy
              </button>
              <button
                type="button"
                className="ios-press h-10 rounded-[10px] bg-[#FF3B30] hover:bg-rose-700 px-5 text-sm font-bold text-white shadow-sm disabled:opacity-50 transition cursor-pointer"
                disabled={isDeleting}
                onClick={async () => {
                  if (isDeleting) return;
                  setIsDeleting(true);
                  try {
                    if (props.onDeletePaymentReceipt) {
                      await props.onDeletePaymentReceipt(deletingReceipt.customerId, deletingReceipt.id);
                    }
                    setDeletingReceipt(null);
                  } catch (err: any) {
                    globalToast.error(err.message || 'Lỗi khi xóa phiếu thu');
                  } finally {
                    setIsDeleting(false);
                  }
                }}
              >
                {isDeleting ? 'Đang xóa...' : 'Xóa phiếu thu'}
              </button>
            </div>
          }
        >
          <div className="space-y-4 p-5 text-sm">
            <p className="text-[15px] font-semibold text-slate-900 leading-snug">
              Bạn có chắc chắn muốn xóa phiếu thu <span className="text-rose-600 font-mono font-bold">{deletingReceipt.code}</span>?
            </p>

            <div className="space-y-2.5 rounded-xl bg-slate-50 p-4 text-[13.5px] text-slate-700 border border-slate-200">
              <div className="flex justify-between">
                <span className="text-slate-500">Số phiếu:</span>
                <span className="font-bold font-mono text-slate-800">{deletingReceipt.code}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Khách hàng:</span>
                <span className="font-semibold text-slate-900">{deletingReceipt.customerName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Số tiền:</span>
                <span className="font-bold text-emerald-700 text-[15px] tabular-nums">{formatCurrency(deletingReceipt.amount)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Ngày:</span>
                <span className="font-medium text-slate-700">{deletingReceipt.createdAt ? formatDateTime(deletingReceipt.createdAt) : '--'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Phương thức:</span>
                <span className="font-medium text-slate-700">{deletingReceipt.paymentMethod || 'Tiền mặt'}</span>
              </div>
            </div>

            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-[13px] text-amber-900 leading-relaxed">
              ⚠️ <strong>Cảnh báo:</strong> Xóa phiếu thu sẽ làm tăng lại công nợ của khách hàng và loại bỏ khoản thu này khỏi Sổ Quỹ.
            </div>
          </div>
        </ModalShell>
      )}
    </div>
  );
}
