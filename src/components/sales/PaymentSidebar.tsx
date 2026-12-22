import { useEffect, useMemo, useRef, useState } from 'react';
import type { Ref } from 'react';
import { FiSearch, FiPlus, FiPrinter, FiSend, FiFileText, FiShare2 } from 'react-icons/fi';
import { useIsMobile } from '../../hooks/useIsMobile';
import { formatCurrency, formatDateInputValueVN, formatQty, formatQuantity } from '../../lib/format';
import { normalizeSearchText } from '../../lib/text';
import type { Customer, DocumentStatus, PaymentMethod, PosDocumentTotals, ReturnAllocationMode, ScreenMode, StaffMember } from '../../types/sales';

function formatStaffDisplayName(name?: string): string {
  if (!name) return 'Thu ngân';
  if (/quản\s*trị\s*viên/i.test(name)) {
    return 'Quản trị viên';
  }
  return name;
}

type PaymentSidebarProps = {
  mode: ScreenMode;
  customer: Customer;
  totals: PosDocumentTotals;
  customers?: Customer[];
  status?: DocumentStatus;
  paymentMethod?: PaymentMethod;
  invoiceDate?: string;
  staffList?: StaffMember[];
  activeStaffId?: string;
  documentStaff?: string;
  useCredit?: boolean;
  creditUsed?: number;
  allocationMode?: ReturnAllocationMode;
  debtOffsetAmount?: number;
  refundAmount?: number;
  onUseCreditChange?: (useCredit: boolean) => void;
  onCreditUsedChange?: (creditUsed: number) => void;
  onReturnAllocationModeChange?: (mode: ReturnAllocationMode) => void;
  onReturnDebtOffsetAmountChange?: (value: number) => void;
  onSelectStaff?: (staffId: string) => void;
  onInvoiceDateChange?: (date: string) => void;
  onOpenCustomerModal?: () => void;
  onOpenCustomerDetails?: () => void;
  onOpenPaymentReceiptModal?: () => void;
  onAssignCustomer?: (query: string) => void;
  onDiscountChange?: (value: number) => void;
  onFeeChange?: (value: number) => void;
  onPaidAmountChange?: (value: number) => void;
  onChangeAmountChange?: (value: number) => void;
  onResetPayment?: () => void;
  onPaymentMethodChange?: (value: PaymentMethod) => void;
  onComplete?: () => void | Promise<void>;
  onPrint?: () => void | Promise<void>;
  onPrintQuote?: () => void | Promise<void>;
  onShareZalo?: () => void | Promise<void>;
  onShareInvoice?: () => void | Promise<void>;
  canCompleteCompleted?: boolean;
  isReadOnly?: boolean;
  documentNote?: string;
};

export type SettlementPreviewRow = {
  label: string;
  value: number;
  emphasis?: 'normal' | 'positive' | 'negative';
};

export function getSettlementPreviewRows(mode: ScreenMode, totals: PosDocumentTotals): SettlementPreviewRow[] {
  if (mode === 'sales') {
    const rows: SettlementPreviewRow[] = [
      { label: 'Tiền hàng', value: totals.netTotal },
      ...(totals.creditUsed ? [{ label: 'Credit sử dụng', value: totals.creditUsed, emphasis: 'positive' as const }] : []),
      ...(totals.creditUsed ? [{ label: 'Phải thu sau credit', value: totals.amountDueAfterCredit ?? totals.netTotal }] : []),
      { label: 'Khách đưa', value: totals.receivedAmount ?? totals.paidAmount },
      { label: 'Tiền thối', value: totals.changeAmount ?? 0, emphasis: 'positive' }
    ];

    if (totals.remainingAmount > 0) {
      rows.push({ label: 'Còn nợ', value: totals.remainingAmount, emphasis: 'negative' });
    }
    if ((totals.debtReduction ?? 0) > 0) {
      rows.push({ label: 'Giảm nợ cũ', value: totals.debtReduction ?? 0, emphasis: 'positive' });
    }
    if ((totals.creditDeposit ?? 0) > 0) {
      rows.push({ label: 'Nạp credit', value: totals.creditDeposit ?? 0, emphasis: 'positive' });
    }
    return rows;
  }

  const returnValue = totals.returnValue ?? 0;
  const exchangeValue = totals.exchangeValue ?? 0;
  const returnBalance = totals.returnBalance ?? 0;
  const isExchange = exchangeValue > 0;
  const rows: SettlementPreviewRow[] = [
    { label: 'Giá trị trả hàng', value: returnValue },
    ...(isExchange ? [{ label: 'Giá trị hàng đổi', value: exchangeValue }] : []),
    ...(isExchange ? [{ label: 'Chênh lệch', value: returnBalance }] : [])
  ];

  if (returnBalance >= 0) {
    if ((totals.debtOffsetAmount ?? 0) > 0) {
      rows.push({ label: 'Cấn công nợ', value: totals.debtOffsetAmount ?? 0, emphasis: 'positive' });
    }
    rows.push({ label: 'Hoàn tiền', value: totals.refundAmount ?? 0, emphasis: 'positive' });
    rows.push({ label: 'Tổng phải xử lý', value: returnBalance });
  } else {
    rows.push({ label: 'Khách thanh toán', value: totals.extraPaidAmount ?? 0 });
    if ((totals.changeAmount ?? 0) > 0 || (totals.grossExcess ?? 0) > 0) {
      rows.push({ label: 'Tiền thối', value: totals.changeAmount ?? 0, emphasis: 'positive' });
    }
    if ((totals.extraDebtAmount ?? 0) > 0) {
      rows.push({ label: 'Ghi nợ thêm', value: totals.extraDebtAmount ?? 0, emphasis: 'negative' });
    }
    if ((totals.debtReduction ?? 0) > 0) {
      rows.push({ label: 'Giảm nợ cũ', value: totals.debtReduction ?? 0, emphasis: 'positive' });
    }
    if ((totals.creditDeposit ?? 0) > 0) {
      rows.push({ label: 'Nạp credit', value: totals.creditDeposit ?? 0, emphasis: 'positive' });
    }
    rows.push({ label: 'Tổng phải xử lý', value: Math.abs(returnBalance) });
  }

  return rows;
}

function SettlementPreview({ mode, totals }: { mode: ScreenMode; totals: PosDocumentTotals }) {
  const [isOpen, setIsOpen] = useState(false);
  const rows = getSettlementPreviewRows(mode, totals);
  return (
    <section
      aria-label="Xem trước kết quả thanh toán"
      data-testid="settlement-preview"
      className="mb-2 rounded-lg border border-teal-200/80 bg-teal-50/50 px-3 py-2 text-slate-700 transition"
    >
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="flex w-full items-center justify-between text-left text-[12px] font-bold uppercase tracking-wider text-teal-850 hover:text-teal-950 cursor-pointer"
        title="Bấm để xem/ẩn chi tiết hạch toán"
      >
        <span>Chi tiết đối soát</span>
        <span className="text-[11px] font-medium text-teal-700 hover:underline">
          {isOpen ? 'Thu gọn ▲' : 'Xem chi tiết ▼'}
        </span>
      </button>
      <div className={isOpen ? 'mt-2 pt-2 border-t border-teal-200/60 space-y-1.5 text-[13px]' : 'sr-only'}>
        {rows.map((row) => (
          <div key={row.label} className="flex items-center justify-between gap-3">
            <span className="text-slate-600 font-medium">{row.label}</span>
            <span
              data-testid={`settlement-preview-${row.label}`}
              className={`font-bold font-mono tabular-nums ${
                row.emphasis === 'positive'
                  ? 'text-emerald-700'
                  : row.emphasis === 'negative'
                    ? 'text-rose-700'
                    : 'text-slate-900'
              }`}
            >
              {formatCurrency(row.value)}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

function formatMoneyInput(value: string | number): string {
  const digits = String(value).replace(/[^\d]/g, '');
  if (!digits) return '';
  return new Intl.NumberFormat('vi-VN').format(Number(digits));
}

function parseMoneyInput(value: string): number {
  const digits = value.replace(/[^\d]/g, '');
  if (!digits) {
    return 0;
  }

  return Number.parseInt(digits, 10) || 0;
}

type MoneyFieldProps = {
  id: string;
  label: string;
  value: number;
  onChange?: (value: number) => void;
  disabled?: boolean;
  inputRef?: Ref<HTMLInputElement>;
};

function MoneyField({ id, label, value, onChange, disabled, inputRef }: MoneyFieldProps) {
  const [draftValue, setDraftValue] = useState(formatMoneyInput(value));

  useEffect(() => {
    setDraftValue(formatMoneyInput(value));
  }, [value]);

  return (
    <div className="flex items-center justify-between gap-4">
      <label htmlFor={id} className="text-[15px] text-neutral-600">
        {label}
      </label>
      <div className="flex items-center gap-2">
        <input
          ref={inputRef}
          id={id}
          type="text"
          inputMode="numeric"
          disabled={disabled}
          className="h-9 w-32 sm:w-36 rounded border border-neutral-300 bg-white px-2.5 text-right font-mono text-[15px] font-semibold text-neutral-900 outline-none transition focus:border-neutral-500 disabled:opacity-60 disabled:bg-neutral-50"
          value={draftValue}
          onFocus={(e) => e.target.select()}
          onChange={(event) => {
            const rawValue = event.target.value;
            setDraftValue(formatMoneyInput(rawValue));
            onChange?.(parseMoneyInput(rawValue));
          }}
        />
        <span className="text-[14px] text-neutral-400">₫</span>
      </div>
    </div>
  );
}

export function PaymentSidebar({
  mode,
  customer,
  totals,
  customers = [],
  status = 'draft',
  paymentMethod = 'cash',
  invoiceDate,
  staffList = [],
  activeStaffId,
  documentStaff,
  useCredit: propUseCredit,
  creditUsed: propCreditUsed,
  allocationMode: propAllocationMode,
  debtOffsetAmount: propDebtOffsetAmount,
  refundAmount: propRefundAmount,
  onUseCreditChange,
  onCreditUsedChange,
  onReturnAllocationModeChange,
  onReturnDebtOffsetAmountChange,
  onSelectStaff,
  onInvoiceDateChange,
  onOpenCustomerModal,
  onOpenCustomerDetails,
  onOpenPaymentReceiptModal,
  onAssignCustomer,
  onDiscountChange,
  onFeeChange,
  onPaidAmountChange,
  onChangeAmountChange,
  onResetPayment,
  onPaymentMethodChange,
  onComplete,
  onPrint,
  onPrintQuote,
  onShareZalo,
  onShareInvoice,
  canCompleteCompleted = false,
  isReadOnly = false,
  documentNote = ''
}: PaymentSidebarProps) {
  const isMobile = useIsMobile();
  const [customerQuery, setCustomerQuery] = useState('');
  const [isSuggestionOpen, setSuggestionOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [isPrinting, setPrinting] = useState(false);
  const [printStatusMessage, setPrintStatusMessage] = useState('');
  const [printErrorMessage, setPrintErrorMessage] = useState('');
  const [isConfirming, setIsConfirming] = useState(false);
  const confirmInFlightRef = useRef(false);
  const paymentInputRef = useRef<HTMLInputElement>(null);
  const paymentInputWasAvailableRef = useRef(false);
  const lastAutoFocusedModeRef = useRef<ScreenMode | null>(null);

  const activeStaffList = useMemo(() => {
    return (staffList ?? []).filter(
      (s) => s.status === 'active' || s.active === true || (!s.status && s.active !== false)
    );
  }, [staffList]);

  const isLocked = isReadOnly || (status === 'completed' && !canCompleteCompleted);
  const isPaymentInputAvailable = !isLocked;

  useEffect(() => {
    if (!isPaymentInputAvailable) {
      paymentInputWasAvailableRef.current = false;
      return;
    }

    const shouldFocus =
      !paymentInputWasAvailableRef.current || lastAutoFocusedModeRef.current !== mode;

    paymentInputWasAvailableRef.current = true;
    if (!shouldFocus) return;

    lastAutoFocusedModeRef.current = mode;
    paymentInputRef.current?.focus();
  }, [isPaymentInputAvailable, mode]);

  const canAssignCustomer = !isLocked && Boolean(onAssignCustomer);
  const returnBalance = totals.returnBalance ?? 0;
  const customerDebt = Math.max(0, customer.debt);

  const isGuest = !customer?.id || customer.id === 'guest-new' || customer.id === 'KH_MOI' || customer.code === 'KH_MOI';
  const availableCredit = !isGuest ? Math.max(0, customer.credit ?? 0) : 0;
  const hasCredit = availableCredit > 0;
  const grossExcess = mode === 'sales'
    ? (totals.grossExcess ?? Math.max(0, (totals.receivedAmount ?? totals.paidAmount) - (totals.amountDueAfterCredit ?? totals.netTotal)))
    : 0;
  const maximumChangeAmount = Math.max(0, grossExcess);
  const currentChangeAmount = Math.max(0, Math.min(maximumChangeAmount, totals.changeAmount ?? 0));

  const [localUseCredit, setLocalUseCredit] = useState<boolean>(propUseCredit ?? true);
  const [localCreditUsed, setLocalCreditUsed] = useState<number | undefined>(propCreditUsed);

  useEffect(() => {
    if (propUseCredit !== undefined) {
      setLocalUseCredit(propUseCredit);
    }
  }, [propUseCredit]);

  useEffect(() => {
    if (propCreditUsed !== undefined) {
      setLocalCreditUsed(propCreditUsed);
    }
  }, [propCreditUsed]);

  const effectiveUseCredit = hasCredit && (propUseCredit !== undefined ? propUseCredit : localUseCredit);
  const remainingOrderDue = Math.max(0, totals.netTotal - Math.max(0, totals.orderDepositAmount ?? 0));
  const maxApplicableCredit = Math.min(availableCredit, remainingOrderDue);

  const effectiveCreditUsed = useMemo(() => {
    if (!effectiveUseCredit) return 0;
    if (propCreditUsed !== undefined) {
      return Math.min(propCreditUsed, maxApplicableCredit);
    }
    if (totals.creditUsed !== undefined) {
      return Math.min(totals.creditUsed, maxApplicableCredit);
    }
    if (localCreditUsed !== undefined) {
      return Math.min(localCreditUsed, maxApplicableCredit);
    }
    return maxApplicableCredit;
  }, [effectiveUseCredit, propCreditUsed, totals.creditUsed, localCreditUsed, maxApplicableCredit]);

  const remainingCreditAfterDoc = Math.max(0, availableCredit - effectiveCreditUsed);

  const [creditDraftValue, setCreditDraftValue] = useState(formatMoneyInput(effectiveCreditUsed));

  useEffect(() => {
    setCreditDraftValue(formatMoneyInput(effectiveCreditUsed));
  }, [effectiveCreditUsed]);

  const handleToggleUseCredit = (checked: boolean) => {
    setLocalUseCredit(checked);
    setLocalCreditUsed(checked ? maxApplicableCredit : 0);
    if (onUseCreditChange) {
      onUseCreditChange(checked);
    } else if (onCreditUsedChange) {
      onCreditUsedChange(checked ? maxApplicableCredit : 0);
    }
  };

  const handleCreditUsedInputChange = (rawValue: string) => {
    const parsed = parseMoneyInput(rawValue);
    const clamped = Math.max(0, Math.min(parsed, maxApplicableCredit));
    setCreditDraftValue(rawValue === '' ? '' : formatMoneyInput(clamped));
    setLocalCreditUsed(clamped);
    onCreditUsedChange?.(clamped);
  };

  const handleCreditUsedBlur = () => {
    setCreditDraftValue(formatMoneyInput(effectiveCreditUsed));
  };

  const guestSalesOutstandingAmount = isGuest && mode === 'sales'
    ? Math.max(0, totals.netTotal - effectiveCreditUsed - (totals.paidAmount ?? 0))
    : 0;
  const guestReturnOutstandingAmount = isGuest && mode === 'return'
    ? Math.max(0, totals.extraDebtAmount ?? 0)
    : 0;
  const guestOutstandingAmount = mode === 'sales' ? guestSalesOutstandingAmount : guestReturnOutstandingAmount;
  const guestPaymentRequired = guestOutstandingAmount > 0;

  const [isSharing, setIsSharing] = useState(false);
  const handleShareZalo = async () => {
    if (!onShareZalo || isSharing) return;
    setIsSharing(true);
    try {
      await onShareZalo();
    } finally {
      setIsSharing(false);
    }
  };

  const handleConfirm = async () => {
    if (!onComplete || confirmInFlightRef.current) return;
    confirmInFlightRef.current = true;
    setIsConfirming(true);
    try {
      await onComplete();
    } finally {
      confirmInFlightRef.current = false;
      setIsConfirming(false);
    }
  };

  const restorableCompletedOffset = status === 'completed'
    ? Math.max(0, propDebtOffsetAmount ?? totals.debtOffsetAmount ?? 0)
    : 0;
  const maximumReturnDebtOffset = Math.min(customerDebt + restorableCompletedOffset, Math.max(0, returnBalance));
  const effectiveReturnAllocationMode: ReturnAllocationMode = propAllocationMode ?? 'refund';
  const legacyCompletedAllocation = status === 'completed' && propAllocationMode === undefined;
  const returnDebtOffsetAmount = returnBalance > 0
    ? legacyCompletedAllocation
      ? Math.min(maximumReturnDebtOffset, totals.debtOffsetAmount ?? 0)
      : effectiveReturnAllocationMode === 'refund'
        ? 0
        : Math.min(maximumReturnDebtOffset, propDebtOffsetAmount ?? totals.debtOffsetAmount ?? maximumReturnDebtOffset)
    : 0;
  const returnRefundAmount = returnBalance > 0
    ? legacyCompletedAllocation
      ? propRefundAmount ?? totals.refundAmount ?? Math.max(0, returnBalance - returnDebtOffsetAmount)
      : Math.max(0, returnBalance - returnDebtOffsetAmount)
    : 0;
  const returnRemainingAmount = returnBalance >= 0 ? returnRefundAmount : totals.extraDebtAmount ?? 0;
  const displayRemainingAmount = mode === 'sales'
    ? Math.max(0, totals.netTotal - effectiveCreditUsed - (totals.paidAmount ?? 0))
    : returnRemainingAmount;

  useEffect(() => {
    setCustomerQuery(customer.name);
    setSuggestionOpen(false);
    setHighlightedIndex(0);
  }, [customer.id, customer.name]);

  const normalizedCustomerQuery = normalizeSearchText(customerQuery);
  const customerSuggestions = useMemo(() => {
    if (!normalizedCustomerQuery) {
      return [];
    }

    return customers
      .filter((item) => item.active !== false)
      .filter((item) => {
        const code = normalizeSearchText(item.code);
        const name = normalizeSearchText(item.name);
        const phone = normalizeSearchText(item.phone ?? '');
        return code.includes(normalizedCustomerQuery) || name.includes(normalizedCustomerQuery) || phone.includes(normalizedCustomerQuery);
      })
      .slice(0, 8);
  }, [customers, normalizedCustomerQuery]);

  useEffect(() => {
    setHighlightedIndex(0);
  }, [normalizedCustomerQuery]);

  const selectCustomer = (nextCustomer: Customer) => {
    setCustomerQuery(nextCustomer.name);
    setSuggestionOpen(false);
    setHighlightedIndex(0);
    onAssignCustomer?.(nextCustomer.id);
  };

  const shouldShowSuggestions = canAssignCustomer && isSuggestionOpen && customerSuggestions.length > 0;

  const handlePrint = async () => {
    if (!onPrint || isPrinting) {
      return;
    }

    setPrinting(true);
    setPrintStatusMessage('');
    setPrintErrorMessage('');

    try {
      await onPrint();
      setPrintStatusMessage('Đã tải file in.');
    } catch (error) {
      setPrintErrorMessage(error instanceof Error ? error.message : 'Không thể in chứng từ.');
    } finally {
      setPrinting(false);
    }
  };

  const [paidDraftValue, setPaidDraftValue] = useState(
    formatMoneyInput(totals.receivedAmount ?? totals.paidAmount)
  );

  useEffect(() => {
    setPaidDraftValue(formatMoneyInput(totals.receivedAmount ?? totals.paidAmount));
  }, [totals.receivedAmount, totals.paidAmount]);

  const paymentMethods: { id: PaymentMethod; label: string }[] = [
    { id: 'cash', label: 'Tiền mặt' },
    { id: 'bank', label: 'Chuyển khoản' },
    { id: 'card', label: 'Thẻ POS' },
    { id: 'debt', label: 'Ghi nợ' }
  ];

  return (
    <aside className="flex w-full shrink-0 flex-col overflow-hidden rounded border border-neutral-300 bg-white lg:w-[385px] xl:w-[400px]">
      {/* Spacious, Step-by-Step Checkout Workflow Body */}
      <div className="flex flex-1 flex-col overflow-y-auto overflow-x-hidden px-5 pt-3.5 pb-3 custom-scrollbar space-y-3">
        {/* Top Utility: Staff & Document Date */}
        <div className="flex items-center justify-between border-b border-neutral-200 pb-2.5 text-[13px]">
          <div className="flex items-center gap-1.5 font-semibold text-neutral-700">
            <span className="text-neutral-400 text-xs">NV:</span>
            {status === 'completed' || isReadOnly ? (
              <span className="max-w-[140px] truncate" title={formatStaffDisplayName(documentStaff)}>
                {documentStaff || 'Thu ngân'}
              </span>
            ) : (
              <select
                aria-label="Người bán"
                value={activeStaffId || ''}
                onChange={(e) => onSelectStaff?.(e.target.value)}
                className="bg-transparent font-bold text-neutral-800 outline-none cursor-pointer hover:text-teal-800 max-w-[140px] truncate"
                title="Chọn người bán"
              >
                {activeStaffList.length > 0 ? (
                  activeStaffList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {formatStaffDisplayName(s.name)}
                    </option>
                  ))
                ) : (
                  <option value="">Thu ngân</option>
                )}
              </select>
            )}
          </div>
          <div className="flex items-center gap-1.5 text-neutral-500 font-mono">
            <input
              type="date"
              className="bg-transparent text-right outline-none cursor-pointer hover:text-teal-800 disabled:opacity-50 text-[13px]"
              value={formatDateInputValueVN(invoiceDate)}
              max={formatDateInputValueVN()}
              disabled={isLocked}
              onChange={(e) => onInvoiceDateChange?.(e.target.value)}
              title="Ngày lập phiếu (Backdate)"
            />
          </div>
        </div>

        {/* Step 1: Customer Info */}
        <div className="border-b border-neutral-200 pb-3">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[14px] font-semibold text-neutral-500 uppercase tracking-wider">
              Khách hàng
            </span>
            {canAssignCustomer && (
              <span className="text-[12px] text-neutral-400 font-mono">(F4)</span>
            )}
          </div>

          <div className="min-w-0">
            {isLocked ? (
              <div className="text-[16px] font-bold text-neutral-900 leading-snug break-words">
                {customer.name || 'Khách vãng lai'}
              </div>
            ) : (
              <button
                type="button"
                className="text-left text-[16px] font-bold text-teal-800 hover:underline leading-snug break-words"
                onClick={onOpenCustomerDetails}
              >
                {customer.name || 'Khách vãng lai'}
              </button>
            )}
            <div className="mt-0.5 text-[13px] text-neutral-500 font-mono">
              {customer.phone || customer.code || 'Khách lẻ'}
            </div>
          </div>

          {(customer.debt > 0 || hasCredit) && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {customer.debt > 0 && (
                <div className="inline-flex items-center gap-1.5">
                  <div className="inline-flex items-center rounded-md border border-red-100 bg-red-50 px-2.5 py-1 text-[13px] font-bold text-red-500 shadow-sm">
                    {mode === 'return' ? `Nợ: ${formatCurrency(customer.debt)}` : `Công nợ: ${formatCurrency(customer.debt)}`}
                  </div>
                  {onOpenPaymentReceiptModal && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenPaymentReceiptModal();
                      }}
                      className="rounded border border-teal-600 bg-teal-50 px-2 py-0.5 text-xs font-bold text-teal-800 hover:bg-teal-100 hover:border-teal-700 transition shadow-sm"
                      title="Lập phiếu thu nợ cho khách hàng này"
                    >
                      + Thu nợ
                    </button>
                  )}
                </div>
              )}
              {hasCredit && (
                <div data-testid="customer-credit-badge" className="inline-flex items-center rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[13px] font-bold text-emerald-800 shadow-sm">
                  Dư có / Credit: {formatCurrency(availableCredit)}
                </div>
              )}
            </div>
          )}

          {/* Quick Customer Search with Autocomplete */}
          {canAssignCustomer && (
            <div className="relative mt-3">
              <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-neutral-400">
                <FiSearch size={14} />
              </span>
              <input
                type="text"
                className="h-9 w-full rounded border border-neutral-300 bg-white pl-9 pr-8 text-[14px] text-neutral-900 outline-none transition focus:border-neutral-500"
                placeholder="Tìm khách hàng (F4)"
                value={customerQuery}
                onChange={(event) => {
                  setCustomerQuery(event.target.value);
                  setSuggestionOpen(Boolean(normalizeSearchText(event.target.value)));
                }}
                onFocus={(event) => {
                  event.target.select();
                  if (normalizeSearchText(customerQuery)) {
                    setSuggestionOpen(true);
                  }
                }}
                onClick={(event) => {
                  (event.target as HTMLInputElement).select();
                }}
                onBlur={() => {
                  window.setTimeout(() => setSuggestionOpen(false), 150);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'ArrowDown') {
                    event.preventDefault();
                    if (!isSuggestionOpen && customerSuggestions.length > 0) {
                      setSuggestionOpen(true);
                      setHighlightedIndex(0);
                      return;
                    }

                    setHighlightedIndex((current) => (customerSuggestions.length ? (current + 1) % customerSuggestions.length : 0));
                    return;
                  }

                  if (event.key === 'ArrowUp') {
                    event.preventDefault();
                    if (!isSuggestionOpen && customerSuggestions.length > 0) {
                      setSuggestionOpen(true);
                      setHighlightedIndex(Math.max(0, customerSuggestions.length - 1));
                      return;
                    }

                    setHighlightedIndex((current) =>
                      customerSuggestions.length ? (current - 1 + customerSuggestions.length) % customerSuggestions.length : 0
                    );
                    return;
                  }

                  if (event.key === 'Escape') {
                    setSuggestionOpen(false);
                    return;
                  }

                  if (event.key === 'Enter' && customerQuery.trim()) {
                    event.preventDefault();

                    if (shouldShowSuggestions && customerSuggestions[highlightedIndex]) {
                      selectCustomer(customerSuggestions[highlightedIndex]);
                      return;
                    }

                    onAssignCustomer?.(customerQuery.trim());
                  }
                }}
              />
              {onOpenCustomerModal ? (
                <button
                  type="button"
                  className="absolute inset-y-0 right-0 flex items-center pr-3 text-neutral-400 hover:text-neutral-700 transition"
                  aria-label="Tạo khách hàng"
                  title="Thêm khách hàng mới"
                  onClick={onOpenCustomerModal}
                >
                  <FiPlus size={15} />
                </button>
              ) : null}

              {shouldShowSuggestions ? (
                <div className="absolute left-0 right-0 top-full z-30 mt-1 max-h-56 overflow-y-auto rounded border border-neutral-300 bg-white p-1 shadow-lg">
                  {customerSuggestions.map((item, index) => (
                    <button
                      key={item.id}
                      type="button"
                      className={`flex w-full items-start justify-between gap-3 rounded px-3 py-2 text-left transition ${
                        index === highlightedIndex ? 'bg-neutral-100' : 'hover:bg-neutral-50'
                      }`}
                      onMouseEnter={() => setHighlightedIndex(index)}
                      onMouseDown={(event) => {
                        event.preventDefault();
                        selectCustomer(item);
                      }}
                    >
                      <div className="min-w-0">
                        <div className="truncate text-[14px] font-semibold text-neutral-900">{item.name}</div>
                        <div className="mt-0.5 text-[12px] text-neutral-500 font-mono">
                          {item.code}
                          {item.phone ? ` • ${item.phone}` : ''}
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        {item.debt > 0 ? (
                          <div className="text-[12px] font-semibold text-rose-700 font-mono">
                            {formatCurrency(item.debt)}
                          </div>
                        ) : null}
                        {(item.credit ?? 0) > 0 ? (
                          <div className="text-[11px] font-semibold text-emerald-700 font-mono">
                            Credit: {formatCurrency(item.credit!)}
                          </div>
                        ) : null}
                      </div>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          )}
        </div>

        {/* Step 2: Order Totals & Khách cần trả */}
        <div className="space-y-3 border-b border-neutral-200 pb-4">
          <div className="flex items-center justify-between gap-2 text-[15px] text-neutral-600">
            <span className="truncate">
              {mode === 'sales' ? 'Tiền hàng' : 'Tổng tiền hàng trả'}
              <span className="ml-1 text-[13.5px] font-normal text-neutral-500">
                ({formatQty(totals.totalQuantity)} món)
              </span>
            </span>
            <span className="shrink-0 whitespace-nowrap font-mono text-[16px] font-semibold text-neutral-900">
              {formatCurrency(totals.grossTotal)}
            </span>
          </div>

          {mode === 'return' ? (
            <div className="flex items-center justify-between text-[14px] text-neutral-600">
              <span>Tổng giá gốc hàng mua</span>
              <span className="font-semibold font-mono">{formatCurrency(totals.grossTotal)}</span>
            </div>
          ) : null}

          <MoneyField
            id={`${mode}-discount`}
            label="Giảm giá"
            value={totals.discountTotal}
            onChange={onDiscountChange}
            disabled={isLocked}
          />

          {mode === 'return' ? (
            <MoneyField
              id="return-fee"
              label="Phí trả hàng"
              value={totals.feeTotal}
              onChange={onFeeChange}
              disabled={isLocked}
            />
          ) : null}

          {/* Customer Credit Deduction (when mode === 'sales' && hasCredit) */}
          {mode === 'sales' && hasCredit ? (
            <div data-testid="customer-credit-panel" className="rounded border border-emerald-200 bg-emerald-50/70 p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <label htmlFor="use-credit-checkbox" className="flex items-center gap-2 cursor-pointer select-none text-[14px] font-semibold text-emerald-950">
                  <input
                    id="use-credit-checkbox"
                    data-testid="use-credit-checkbox"
                    type="checkbox"
                    checked={effectiveUseCredit}
                    disabled={isLocked}
                    onChange={(e) => handleToggleUseCredit(e.target.checked)}
                    className="h-4 w-4 rounded border-neutral-300 text-teal-800 focus:ring-teal-700"
                  />
                  <span>Trừ vào số dư có</span>
                </label>
                <span className="text-[13px] font-bold text-emerald-800 font-mono">
                  Khả dụng: {formatCurrency(availableCredit)}
                </span>
              </div>

              {effectiveUseCredit ? (
                <>
                  <div className="flex items-center justify-between gap-4">
                    <label htmlFor="sales-credit-used" className="text-[14px] font-medium text-emerald-950">
                      Credit sử dụng
                    </label>
                    <input
                      id="sales-credit-used"
                      data-testid="credit-used-input"
                      type="text"
                      inputMode="numeric"
                      disabled={isLocked}
                      className="h-9 w-28 rounded border border-emerald-300 bg-white px-2.5 text-right font-mono text-[15px] font-semibold text-neutral-900 outline-none transition focus:border-emerald-600 disabled:opacity-60 disabled:bg-neutral-50"
                      value={creditDraftValue}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => handleCreditUsedInputChange(e.target.value)}
                      onBlur={handleCreditUsedBlur}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[13px] text-emerald-900">
                    <span>Credit còn lại sau đơn:</span>
                    <span data-testid="remaining-credit-text" className="font-bold font-mono">
                      {formatCurrency(remainingCreditAfterDoc)}
                    </span>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex items-center justify-between text-[13px] text-neutral-500">
                    <span>Credit sử dụng:</span>
                    <span className="font-semibold font-mono">{formatCurrency(0)}</span>
                  </div>
                  <div className="flex items-center justify-between text-[13px] text-neutral-600">
                    <span>Credit còn lại sau đơn:</span>
                    <span data-testid="remaining-credit-text" className="font-bold font-mono">
                      {formatCurrency(availableCredit)}
                    </span>
                  </div>
                </>
              )}
            </div>
          ) : null}

          {/* Khách cần trả: Prominent, Solid, Natural POS Total */}
          <div className="mt-2.5 flex items-baseline justify-between gap-3 rounded-lg bg-slate-100/90 border border-slate-300 px-4 py-3 shadow-sm">
            <span className="text-[14px] sm:text-[15px] font-bold uppercase tracking-wider text-slate-700 shrink-0 whitespace-nowrap">
              {mode === 'sales' ? 'Khách cần trả' : 'Cần trả khách'}
            </span>
            <span
              data-testid="invoice-net-total"
              className={`${
                totals.netTotal >= 1_000_000_000 ? 'text-[20px] sm:text-[22px]' : 'text-[23px] sm:text-[24px]'
              } font-extrabold tracking-tight text-slate-950 font-mono tabular-nums text-right`}
            >
              {formatCurrency(totals.netTotal)}
            </span>
          </div>

          {mode === 'sales' && effectiveUseCredit && effectiveCreditUsed > 0 ? (
            <div className="flex items-center justify-between text-emerald-700 font-medium text-[14px]">
              <span>Trừ credit</span>
              <span data-testid="credit-offset-amount" className="font-bold font-mono">-{formatCurrency(effectiveCreditUsed)}</span>
            </div>
          ) : null}
        </div>

        {/* Step 3: Payment Method */}
        <div className="border-b border-neutral-200 pb-3">
          <div className="flex items-center justify-between mb-2">
            <label htmlFor={`${mode}-payment-method`} className="text-[14px] font-semibold text-neutral-500 uppercase tracking-wider block">
              Phương thức thanh toán
            </label>
            <select
              id={`${mode}-payment-method`}
              aria-label="Phương thức thanh toán"
              disabled={isLocked}
              value={paymentMethod}
              onChange={(event) => onPaymentMethodChange?.(event.target.value as PaymentMethod)}
              className="sr-only"
            >
              <option value="cash">Tiền mặt</option>
              <option value="bank">Chuyển khoản</option>
              <option value="card">Thẻ POS</option>
              <option value="debt">Ghi nợ</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {paymentMethods.map((m) => {
              const isSelected = paymentMethod === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  disabled={isLocked}
                  onClick={() => onPaymentMethodChange?.(m.id)}
                  className={`h-9.5 rounded-lg border px-3 text-[14px] transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
                    isSelected
                      ? 'border-teal-700 bg-teal-50 text-teal-900 font-bold shadow-sm'
                      : 'border-neutral-300 bg-white text-neutral-700 hover:border-neutral-400 hover:bg-neutral-50 font-medium'
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Step 4: Cash Received & Denomination Pad */}
        <div className="space-y-3 border-b border-neutral-200 pb-3.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor={`${mode}-paid-amount`} className="text-[15px] sm:text-[16px] font-bold text-neutral-800 shrink-0 whitespace-nowrap">
              {mode === 'sales' ? 'Khách đưa' : 'Khách trả thêm'}
            </label>
            <div className="flex items-center gap-2">
              <input
                ref={paymentInputRef}
                id={`${mode}-paid-amount`}
                type="text"
                inputMode="numeric"
                disabled={isLocked}
                value={paidDraftValue}
                onFocus={(e) => e.target.select()}
                onChange={(event) => {
                  const rawValue = event.target.value;
                  setPaidDraftValue(formatMoneyInput(rawValue));
                  onPaidAmountChange?.(parseMoneyInput(rawValue));
                }}
                placeholder="0"
                className={`h-11 w-44 sm:w-48 rounded-lg border-2 border-neutral-300 bg-white px-2.5 sm:px-3 text-right font-mono ${
                  paidDraftValue.length > 11 ? 'text-[17px] sm:text-[18px]' : 'text-[19px] sm:text-[20px]'
                } font-extrabold text-neutral-950 outline-none transition focus:border-teal-600 focus:ring-1 focus:ring-teal-600/30 disabled:opacity-60 disabled:bg-neutral-50`}
              />
              <span className="text-[15px] font-semibold text-neutral-500">₫</span>
            </div>
          </div>

          {/* Dòng Tiền thối trong tab Bán hàng */}
          {mode === 'sales' && (grossExcess > 0 || (totals.changeAmount ?? 0) > 0) ? (
            <div className="space-y-2 rounded-lg border border-neutral-200 bg-neutral-50/80 p-2.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="sales-change-amount" className="text-[15px] font-bold text-neutral-800 shrink-0 whitespace-nowrap">
                  Tiền thối
                </label>
                <div className="flex items-center gap-2">
                  {maximumChangeAmount > 0 ? (
                    <button
                      type="button"
                      data-testid="change-all-button"
                      aria-label="Thối hết"
                      disabled={isLocked || maximumChangeAmount <= 0 || currentChangeAmount >= maximumChangeAmount}
                      className="rounded border border-teal-300 bg-teal-50 px-2.5 py-1 text-xs font-bold text-teal-800 transition hover:bg-teal-100 disabled:cursor-not-allowed disabled:opacity-50 shadow-sm whitespace-nowrap cursor-pointer"
                      onClick={() => onChangeAmountChange?.(maximumChangeAmount)}
                      title="Thối hết toàn bộ tiền dư cho khách"
                    >
                      Thối hết
                    </button>
                  ) : null}
                  <input
                    id="sales-change-amount"
                    data-testid="change-amount-input"
                    type="text"
                    inputMode="numeric"
                    disabled={isLocked}
                    className="w-32 rounded border border-neutral-300 bg-white px-2.5 py-1 text-right font-mono text-[16px] font-bold text-neutral-900 outline-none transition focus:border-teal-600 disabled:opacity-60 disabled:bg-neutral-50"
                    value={formatMoneyInput(currentChangeAmount)}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => {
                      const raw = parseMoneyInput(e.target.value);
                      const clamped = Math.max(0, Math.min(maximumChangeAmount, raw));
                      onChangeAmountChange?.(clamped);
                    }}
                  />
                  <span className="text-[14px] font-semibold text-neutral-400">₫</span>
                </div>
              </div>

              {/* Nếu khách đưa dư nhưng không thối hết, phần tiền dư sẽ được tính là Dư có */}
              {grossExcess > currentChangeAmount ? (
                <div className="pt-2 border-t border-neutral-200/80 flex items-center justify-between text-[13.5px] text-emerald-800">
                  <span className="font-semibold">Dư có:</span>
                  <span className="font-bold font-mono text-[14px] text-emerald-700">
                    +{formatCurrency(grossExcess - currentChangeAmount)}
                  </span>
                </div>
              ) : null}
            </div>
          ) : mode === 'sales' && grossExcess === 0 && (totals.receivedAmount ?? totals.paidAmount) > 0 ? (
            <div className="flex items-center justify-between px-1 text-[14px] text-neutral-600">
              <span className="font-medium">Tiền thối:</span>
              <span className="font-mono font-semibold text-neutral-800">0 ₫</span>
            </div>
          ) : null}

          {/* Return Mode Allocation Options */}
          {mode === 'return' ? (
            <div className="space-y-2 rounded border border-neutral-200 bg-neutral-50 p-3 text-[13px] text-neutral-700">
              <div className="flex items-center justify-between">
                <span>Giá trị hàng trả</span>
                <span className="font-semibold font-mono">{formatCurrency(totals.returnValue ?? 0)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span>Giá trị hàng đổi</span>
                <span className="font-semibold font-mono">{formatCurrency(totals.exchangeValue ?? 0)}</span>
              </div>
              {returnBalance >= 0 ? (
                <>
                  {returnBalance > 0 && !isGuest && customerDebt > 0 && !legacyCompletedAllocation ? (
                    <fieldset className="space-y-2 border-b border-neutral-200 pb-3" data-testid="return-allocation-options">
                      <legend className="mb-2 font-semibold text-neutral-800">Cách xử lý tiền trả khách</legend>
                      {([
                        ['refund', 'Hoàn tiền toàn bộ'],
                        ['debt_offset', 'Cấn công nợ'],
                        ['split', 'Chia hoàn tiền và cấn nợ']
                      ] as const).map(([value, label]) => (
                        <label key={value} className="flex cursor-pointer items-center gap-2">
                          <input
                            type="radio"
                            name="return-allocation-mode"
                            value={value}
                            checked={effectiveReturnAllocationMode === value}
                            disabled={isLocked}
                            onChange={() => onReturnAllocationModeChange?.(value)}
                            className="text-teal-700 focus:ring-teal-500"
                          />
                          <span>{label}</span>
                        </label>
                      ))}
                      {effectiveReturnAllocationMode === 'split' ? (
                        <MoneyField
                          id="return-debt-offset-amount"
                          label="Số tiền cấn nợ"
                          value={returnDebtOffsetAmount}
                          disabled={isLocked}
                          onChange={(value) => onReturnDebtOffsetAmountChange?.(
                            Math.min(Math.max(0, Math.round(value)), maximumReturnDebtOffset)
                          )}
                        />
                      ) : null}
                    </fieldset>
                  ) : null}
                  <div className="flex items-center justify-between font-semibold text-neutral-900">
                    <span>Tổng phải trả khách</span>
                    <span data-testid="return-balance-amount" className="font-mono">{formatCurrency(returnBalance)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Bù trừ công nợ</span>
                    <span data-testid="return-debt-offset-amount-display" className="font-semibold font-mono">{formatCurrency(returnDebtOffsetAmount)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Hoàn khách</span>
                    <span data-testid="return-refund-amount" className="font-semibold font-mono">{formatCurrency(returnRefundAmount)}</span>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex items-center justify-between">
                    <span>Khách cần trả thêm</span>
                    <span className="font-semibold font-mono">{formatCurrency(Math.abs(returnBalance))}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Còn ghi nợ thêm</span>
                    <span className="font-semibold font-mono">{formatCurrency(totals.extraDebtAmount ?? 0)}</span>
                  </div>
                </>
              )}
            </div>
          ) : null}

          {/* Outstanding / Remaining Amount - Prominent Financial Ledger Card */}
          <div
            className={
              mode === 'sales'
                ? 'sr-only'
                : `mt-2.5 rounded-lg border p-3.5 transition-all ${
                    displayRemainingAmount > 0
                      ? 'border-rose-300 bg-rose-50/90 shadow-sm'
                      : 'border-emerald-200 bg-emerald-50/70 shadow-sm'
                  }`
            }
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className={`text-[13px] sm:text-[13.5px] font-bold uppercase tracking-wide shrink-0 whitespace-nowrap ${
                  displayRemainingAmount > 0 ? 'text-rose-900' : 'text-emerald-900'
                }`}
              >
                {mode === 'sales'
                  ? (displayRemainingAmount > 0 ? 'Còn phải thu (Ghi nợ)' : 'Đã thanh toán đủ')
                  : (displayRemainingAmount > 0 ? 'Còn phải trả khách' : 'Đã tất toán')}
              </span>
              <span
                data-testid="remaining-amount"
                className={`${
                  displayRemainingAmount >= 1_000_000_000 ? 'text-[17px] sm:text-[18px]' : 'text-[19px] sm:text-[20px]'
                } font-extrabold font-mono tabular-nums text-right ${
                  displayRemainingAmount > 0 ? 'text-rose-700' : 'text-emerald-700'
                }`}
              >
                {formatCurrency(displayRemainingAmount)}
              </span>
            </div>

            {/* In Sales Mode: If customer has existing debt or this invoice leaves debt, show clear ledger balance */}
            {mode === 'sales' && !isGuest && (customer.debt > 0 || displayRemainingAmount > 0) ? (
              <div className="mt-2.5 pt-2 border-t border-rose-200/80 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 text-[13px]">
                <span data-testid="old-debt-summary" className="font-medium text-slate-700 whitespace-nowrap">
                  Nợ cũ: <strong className="font-mono text-slate-900">{formatCurrency(customer.debt || 0)}</strong>
                </span>
                <span data-testid="new-debt-summary" className="font-medium text-slate-900 whitespace-nowrap">
                  Tổng nợ sau đơn:{' '}
                  <strong className="font-mono font-bold text-rose-800 text-[13.5px] sm:text-[14px]">
                    {formatCurrency(Math.max(0, (customer.debt || 0) + displayRemainingAmount - (totals.debtReduction ?? 0)))}
                  </strong>
                </span>
              </div>
            ) : null}
          </div>

          {/* Order / Delivery Note Alert */}
          {documentNote ? (
            <div
              data-testid="pos-document-note-summary"
              className="mt-2.5 rounded-lg border border-amber-300 bg-amber-50/90 p-3 text-[13.5px] text-amber-950 shadow-sm"
            >
              <div className="flex items-start gap-2">
                <span className="font-bold shrink-0 text-amber-800">🚚 Giao hàng / Ghi chú:</span>
                <span className="font-semibold break-words flex-1">{documentNote}</span>
              </div>
            </div>
          ) : null}
        </div>

        {/* Dynamic Context Warnings and Settlement Preview */}
        {!isLocked ? (
          <div className={mode === 'sales' ? 'sr-only' : ''}>
            <SettlementPreview mode={mode} totals={totals} />
          </div>
        ) : null}

        {printErrorMessage ? <div className="rounded border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">{printErrorMessage}</div> : null}
        {printStatusMessage ? <div className="rounded border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">{printStatusMessage}</div> : null}
        {guestPaymentRequired ? (
          <div className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
            Khách lẻ cần thanh toán đủ. Còn thiếu {formatCurrency(guestOutstandingAmount)}.
          </div>
        ) : null}
      </div>

      {/* Docked Action Bar: Practical POS Buttons */}
      <div className="flex shrink-0 items-center gap-1.5 border-t border-neutral-200 bg-neutral-50 px-2.5 sm:px-3 py-2.5">
        {mode === 'sales' && onPrintQuote ? (
          <button
            type="button"
            aria-label="Báo giá (F7)"
            onClick={() => void onPrintQuote()}
            disabled={isPrinting}
            className="flex h-10 shrink-0 items-center justify-center gap-1 rounded-lg border border-neutral-300 bg-white px-2.5 text-[13px] font-medium text-neutral-700 hover:border-neutral-400 hover:bg-neutral-50 transition whitespace-nowrap disabled:opacity-50 cursor-pointer shadow-sm"
            title="In phiếu báo giá (F7)"
          >
            
            <span>Báo giá</span>
          </button>
        ) : null}

        {isMobile ? (
          <button
            type="button"
            aria-label="Chia sẻ"
            onClick={() => void (onShareInvoice ? onShareInvoice() : handlePrint())}
            className="flex h-10 shrink-0 items-center justify-center gap-1 rounded-lg border border-teal-600 bg-teal-50 px-2.5 text-[13px] font-bold text-teal-800 hover:bg-teal-100 transition whitespace-nowrap cursor-pointer shadow-sm"
            title="Chia sẻ hóa đơn"
          >
            
            <span>Chia sẻ</span>
          </button>
        ) : (
          <button
            type="button"
            aria-label={isPrinting ? 'DANG IN' : 'IN'}
            onClick={() => void handlePrint()}
            disabled={!onPrint || isPrinting}
            className="flex h-10 shrink-0 items-center justify-center gap-1 rounded-lg border border-neutral-300 bg-white px-2.5 text-[13px] font-medium text-neutral-700 hover:border-neutral-400 hover:bg-neutral-50 transition whitespace-nowrap disabled:opacity-50 cursor-pointer shadow-sm"
            title="In hóa đơn (F8)"
          >
            
            <span>{isPrinting ? 'Đang in' : 'In'}</span>
          </button>
        )}

        {!isMobile && (
          <button
            type="button"
            aria-label={isSharing ? 'ĐANG TẠO' : 'ZALO'}
            onClick={() => void handleShareZalo()}
            disabled={!onShareZalo || isSharing}
            className="flex h-10 shrink-0 items-center justify-center gap-1 rounded-lg border border-neutral-300 bg-white px-2.5 text-[13px] font-medium text-neutral-700 hover:border-neutral-400 hover:bg-neutral-50 transition whitespace-nowrap disabled:opacity-50 cursor-pointer shadow-sm"
            title="Gửi hóa đơn Zalo"
          >
            
            <span>{isSharing ? 'Đang tạo' : 'Zalo'}</span>
          </button>
        )}

        {/* Primary Action Button: Practical POS CTA */}
        <button
          type="button"
          aria-label={
            isConfirming
              ? 'ĐANG XỬ LÝ'
              : status === 'completed' && canCompleteCompleted
              ? 'LƯU ĐIỀU CHỈNH'
              : mode === 'sales'
                ? isReadOnly
                  ? 'ĐÃ HOÀN THÀNH'
                  : status === 'completed'
                    ? 'ĐÃ THANH TOÁN'
                    : 'THANH TOÁN'
                : status === 'completed'
                  ? 'ĐÃ TRẢ HÀNG'
                  : 'TRẢ HÀNG'
          }
          onClick={() => void handleConfirm()}
          disabled={isReadOnly || isConfirming || (status === 'completed' && !canCompleteCompleted)}
          className="flex h-10 flex-1 min-w-0 items-center justify-center rounded-lg bg-teal-800 hover:bg-teal-900 active:bg-teal-950 px-2 sm:px-2.5 text-[13.5px] sm:text-[14px] font-bold text-white transition active:scale-[0.99] whitespace-nowrap disabled:cursor-not-allowed disabled:bg-neutral-300 shadow-sm cursor-pointer"
        >
          {isConfirming
            ? 'ĐANG XỬ LÝ'
            : status === 'completed' && canCompleteCompleted
            ? 'LƯU ĐIỀU CHỈNH'
            : mode === 'sales'
              ? isReadOnly
                ? 'ĐÃ HOÀN THÀNH'
                : status === 'completed'
                  ? 'ĐÃ THANH TOÁN'
                  : 'THANH TOÁN (F9)'
              : status === 'completed'
                ? 'ĐÃ TRẢ HÀNG'
                : 'TRẢ HÀNG'}
        </button>
      </div>
    </aside>
  );
}
