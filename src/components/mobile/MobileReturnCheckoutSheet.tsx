import { useState, useEffect } from 'react';
import { FiX, FiUser, FiCheck, FiPrinter, FiShare2, FiSearch, FiRotateCcw } from 'react-icons/fi';
import type { Customer, DocumentStatus, PaymentMethod, PosDocumentTotals, ReturnAllocationMode, StaffMember } from '../../types/sales';
import { formatCurrency, formatDateInputValueVN } from '../../lib/format';
import { isGuestCustomer } from '../../lib/pos';
import { normalizeSearchText } from '../../lib/text';

type MobileReturnCheckoutSheetProps = {
  isOpen: boolean;
  onClose: () => void;
  customer: Customer;
  customers?: Customer[];
  totals: PosDocumentTotals;
  paymentMethod: PaymentMethod;
  onPaymentMethodChange: (method: PaymentMethod) => void;
  allocationMode?: ReturnAllocationMode;
  debtOffsetAmount?: number;
  refundAmount?: number;
  onReturnAllocationModeChange?: (mode: ReturnAllocationMode) => void;
  onReturnDebtOffsetAmountChange?: (value: number) => void;
  onReturnRefundAmountChange?: (value: number) => void;
  onAssignCustomer?: (customerId: string) => void;
  onOpenCustomerModal?: () => void;
  onOpenCustomerDetails?: () => void;
  onOpenPaymentReceiptModal?: () => void;
  onDiscountChange?: (discount: number) => void;
  onFeeChange?: (fee: number) => void;
  onPaidAmountChange?: (amount: number) => void;
  onComplete: () => void | boolean | Promise<void | boolean>;
  onPrint?: () => void | Promise<void>;
  onShareZalo?: () => void | Promise<void>;
  onShareInvoice?: () => void | Promise<void>;
  invoiceDate?: string;
  onInvoiceDateChange?: (date: string) => void;
  staffList?: StaffMember[];
  activeStaffId?: string;
  documentStaff?: string;
  onSelectStaff?: (staffId: string) => void;
  documentNote?: string;
  onDocumentNoteChange?: (note: string) => void;
  status?: DocumentStatus;
  canCompleteCompleted?: boolean;
};

export function MobileReturnCheckoutSheet({
  isOpen,
  onClose,
  customer,
  customers = [],
  totals,
  paymentMethod,
  onPaymentMethodChange,
  allocationMode = 'refund',
  debtOffsetAmount = 0,
  refundAmount,
  onReturnAllocationModeChange,
  onReturnDebtOffsetAmountChange,
  onReturnRefundAmountChange,
  onAssignCustomer,
  onOpenCustomerModal,
  onOpenCustomerDetails,
  onOpenPaymentReceiptModal,
  onPaidAmountChange,
  onComplete,
  onPrint,
  onShareZalo,
  onShareInvoice,
  invoiceDate,
  onInvoiceDateChange,
  staffList = [],
  activeStaffId,
  documentStaff,
  onSelectStaff,
  documentNote = '',
  onDocumentNoteChange,
  status = 'draft',
  canCompleteCompleted = false
}: MobileReturnCheckoutSheetProps) {
  const [isCustomerPickerOpen, setIsCustomerPickerOpen] = useState(false);
  const [customerSearch, setCustomerSearch] = useState('');
  const [isConfirming, setIsConfirming] = useState(false);

  const isCompleted = status === 'completed';
  const isReadOnly = Boolean(isCompleted && !canCompleteCompleted);
  const isAdjusting = Boolean(isCompleted && canCompleteCompleted);
  const returnBalance = totals.returnBalance ?? 0;
  const isRefund = returnBalance >= 0;
  const netDue = Math.abs(returnBalance);
  const isGuest = isGuestCustomer(customer);
  const effectiveRefundAmount = isRefund
    ? (totals.refundAmount !== undefined
        ? Math.min(netDue, Math.max(0, totals.refundAmount))
        : refundAmount !== undefined
          ? Math.min(netDue, Math.max(0, refundAmount))
          : netDue)
    : 0;
  const effectiveCustomerPaid = !isRefund
    ? (totals.receivedAmount !== undefined ? totals.receivedAmount : (totals.paidAmount ?? netDue))
    : 0;
  const [amountDraft, setAmountDraft] = useState<string>(() => {
    const val = isRefund ? effectiveRefundAmount : effectiveCustomerPaid;
    return val > 0 ? val.toLocaleString('vi-VN') : '0';
  });

  useEffect(() => {
    const val = isRefund ? effectiveRefundAmount : effectiveCustomerPaid;
    setAmountDraft(val > 0 ? val.toLocaleString('vi-VN') : '0');
  }, [isRefund, effectiveRefundAmount, effectiveCustomerPaid]);

  useEffect(() => {
    if (!isOpen) return;
    const originalOverflow = document.body.style.overflow;
    const originalOverscroll = document.body.style.overscrollBehaviorY;
    document.body.style.overflow = 'hidden';
    document.body.style.overscrollBehaviorY = 'contain';
    return () => {
      document.body.style.overflow = originalOverflow;
      document.body.style.overscrollBehaviorY = originalOverscroll;
    };
  }, [isOpen]);



  if (!isOpen) return null;

  const handleCompleteOrder = async () => {
    if (isConfirming || (isCompleted && !canCompleteCompleted)) return;
    setIsConfirming(true);
    try {
      const completed = await onComplete();
      if (completed !== false) {
        onClose();
      }
    } finally {
      setIsConfirming(false);
    }
  };

  const paymentMethods: { id: PaymentMethod; label: string }[] = [
    { id: 'cash', label: 'Tiền mặt' },
    { id: 'bank', label: 'Chuyển khoản' }
  ];

  const filteredCustomers = customers
    .filter((c) => {
      const q = normalizeSearchText(customerSearch);
      if (!q) return true;
      const combined = normalizeSearchText(`${c.name} ${c.phone ?? ''} ${c.code ?? ''}`);
      return combined.includes(q);
    })
    .slice(0, 8);

  const effectiveStaff =
    staffList.find((s) => s.id === activeStaffId) ||
    staffList.find((s) => s.name === documentStaff) ||
    staffList[0];

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center px-3.5 py-5 md:hidden overscroll-contain transition-[visibility] duration-200 ${
        isOpen ? 'pointer-events-auto visible' : 'pointer-events-none invisible delay-200'
      }`}
      aria-hidden={!isOpen}
    >
      {/* Tap backdrop to close */}
      <div
        className={`fixed inset-0 bg-black/45 backdrop-blur-[2px] overscroll-contain transition-opacity duration-200 ease-out ${
          isOpen ? 'opacity-100' : 'opacity-0'
        }`}
        onClick={onClose}
      />

      {/* Centered iOS Return Checkout Modal */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Đối soát và hoàn tất trả hàng"
        className="ios-mobile-sheet relative z-10 max-h-[78dvh] w-full max-w-[370px] flex flex-col overflow-hidden overscroll-contain animate-spring-in"
      >
        {/* Sheet Header */}
        <div className="flex items-center justify-between border-b border-black/[0.06] bg-white/95 px-3.5 py-3 shrink-0">
          <div className="flex items-center gap-1.5 min-w-0 pr-1.5">
            <h3 className="text-[14.5px] font-semibold text-[#1C1C1E] tracking-[-0.01em] truncate">
              Đối soát &amp; Hoàn tất trả hàng
            </h3>
            <span
              className={`text-[11px] font-semibold px-2 py-0.5 rounded-full shrink-0 whitespace-nowrap ${
                isCompleted ? 'bg-[#34C759]/[0.14] text-[#248A3D]' : 'bg-[#007AFF]/[0.12] text-[#007AFF]'
              }`}
            >
              {isCompleted ? 'Đã hoàn tất' : 'Đang xử lý'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="ios-press ios-hit-target flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-black/[0.07] text-[#6E6E73] cursor-pointer"
            aria-label="Đóng đối soát"
          >
            <FiX size={15} aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-3.5 py-3 space-y-3 ios-mobile-scroll">
          {/* Customer Selection Card */}
          <div className="ios-mobile-card p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="ios-mobile-section-label">
                Khách hàng
              </span>
              {onOpenCustomerModal && !isCompleted && (
                <button
                  type="button"
                  onClick={onOpenCustomerModal}
                  className="text-[13px] font-semibold text-[#007AFF] cursor-pointer"
                  title="Thêm khách hàng mới"
                  aria-label="Thêm khách hàng mới"
                >
                  + Mới
                </button>
              )}
            </div>

            {customer?.id && customer.id !== 'guest-new' && customer.id !== 'KH_MOI' && customer.name !== 'Khách lẻ' && customer.id !== 'Khách lẻ' ? (
              <div className="flex items-center justify-between p-2.5 rounded-[11px] bg-[#F2F2F7]">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] bg-[#007AFF] text-white">
                    <FiUser size={15} aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[14px] font-semibold text-[#1C1C1E] truncate">
                      {customer.name}
                    </div>
                    <div className="text-[12px] text-[#6E6E73] num-display">
                      {customer.phone || customer.code || 'Khách không lưu số'}
                    </div>
                  </div>
                </div>

                {!isCompleted && onAssignCustomer && (
                  <button
                    type="button"
                    aria-label="Xóa khách hàng"
                    onClick={() => {
                      onAssignCustomer('Khách lẻ');
                      setCustomerSearch('');
                    }}
                    className="ios-hit-target w-6 h-6 rounded-full bg-black/[0.08] active:bg-[#FF3B30]/15 text-[#6E6E73] active:text-[#D70015] flex items-center justify-center cursor-pointer transition shrink-0 ml-2"
                    title="Bỏ chọn khách"
                  >
                    <FiX size={13} aria-hidden="true" />
                  </button>
                )}
              </div>
            ) : (
              /* Chưa chọn khách: hiển thị trực tiếp ô tìm kiếm khách */
              <div className="space-y-2">
                <div className="relative">
                  <FiSearch className="absolute left-3 top-2.5 text-neutral-400" size={15} />
                  <input
                    type="text"
                    value={customerSearch}
                    disabled={isReadOnly}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                    placeholder="Tìm tên hoặc số điện thoại khách..."
                    className="h-10 w-full rounded-xl border border-neutral-300 bg-white pl-9 pr-3 text-xs text-neutral-800 outline-none focus:border-[#007AFF] focus:ring-1 focus:ring-[#007AFF]/20"
                  />
                  {customerSearch && (
                    <button
                      type="button"
                      onClick={() => setCustomerSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-neutral-200 text-xs text-neutral-600 flex items-center justify-center"
                    >
                      ✕
                    </button>
                  )}
                </div>

                {customers.length > 0 && customerSearch && (
                  <div className="max-h-40 overflow-y-auto divide-y divide-neutral-100 rounded-xl bg-white border border-neutral-200 shadow-sm">
                    {filteredCustomers.map((c) => {
                      const cDebt = Math.max(0, c.debt || 0);
                      const cCredit = Math.max(0, c.credit || 0);
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            onAssignCustomer?.(c.id);
                            setCustomerSearch('');
                          }}
                          className="flex w-full items-center justify-between gap-2 p-2.5 text-left text-xs active:bg-[#007AFF]/10 cursor-pointer"
                        >
                          <div className="min-w-0 flex-1">
                            <span className="block font-semibold text-neutral-800 truncate">{c.name}</span>
                            <span className="font-mono text-neutral-500 text-[11px] truncate block">{c.phone || c.code}</span>
                          </div>
                          <div className="shrink-0 text-right flex flex-col items-end">
                            {cDebt > 0 && <span className="text-[#D70015] font-semibold">Nợ: {formatCurrency(cDebt)} ₫</span>}
                            {cCredit > 0 && <span className="text-[#248A3D] font-semibold">Dư: {formatCurrency(cCredit)} ₫</span>}
                          </div>
                        </button>
                      );
                    })}
                    {filteredCustomers.length === 0 && (
                      <div className="p-3 text-center text-xs text-neutral-400">Không tìm thấy khách hàng</div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Customer Nợ/Dư & Debt Collection Pill */}
            {(() => {
              const custDebt = Math.max(0, customer.debt || 0);
              const custCredit = Math.max(0, customer.credit || 0);
              const isCreditOnly = custDebt === 0 && custCredit > 0;
              const isDebt = custDebt > 0;
              return (
                <div className="space-y-1.5 pt-1 border-t border-neutral-200/80">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className="text-[#6E6E73]">Nợ/Dư:</span>
                      <span
                        data-testid="mobile-return-customer-balance"
                        className={`px-2 py-0.5 rounded-[6px] font-semibold num-display ${
                          isDebt
                            ? 'bg-[#FF3B30]/10 text-[#D70015]'
                            : isCreditOnly
                              ? 'bg-[#34C759]/15 text-[#248A3D]'
                              : 'bg-black/[0.05] text-[#636366]'
                        }`}
                      >
                        {isCreditOnly ? `Dư ${formatCurrency(custCredit)} ₫` : `${formatCurrency(custDebt)} ₫`}
                      </span>
                    </div>
                    {!isGuest && isDebt && onOpenPaymentReceiptModal && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenPaymentReceiptModal();
                        }}
                        className="ios-press rounded-full bg-[#007AFF]/10 text-[#007AFF] px-2.5 py-0.5 text-[11.5px] font-semibold active:bg-[#007AFF]/20 cursor-pointer"
                      >
                        + Thu nợ
                      </button>
                    )}
                  </div>
                  {isDebt && custCredit > 0 && (
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#6E6E73]">Dư có:</span>
                      <span className="px-2 py-0.5 rounded-[6px] bg-[#34C759]/15 text-[#248A3D] font-semibold num-display">
                        {formatCurrency(custCredit)} ₫
                      </span>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>

          {/* Settlement Breakdown Card */}
          <div className="rounded-2xl border border-neutral-200 bg-white p-3.5 space-y-3">
            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-neutral-500">
              <span>Giá trị đơn trả & đổi</span>
              <FiRotateCcw size={14} className="text-[#007AFF]" />
            </div>

            <div className="space-y-1.5 text-xs text-neutral-600">
              <div className="flex justify-between">
                <span>Giá trị hàng trả:</span>
                <span className="font-mono font-bold text-neutral-800">{formatCurrency(totals.returnValue ?? 0)}</span>
              </div>
              {(totals.exchangeValue ?? 0) > 0 && (
                <div className="flex justify-between">
                  <span>Giá trị hàng đổi mới:</span>
                  <span className="font-mono font-bold text-[#007AFF]">+{formatCurrency(totals.exchangeValue ?? 0)}</span>
                </div>
              )}
            </div>

            {/* Net Settlement Banner */}
            <div
              className={`rounded-xl p-3 flex items-center justify-between gap-2.5 ${
                isRefund ? 'bg-[#007AFF]/10 border border-[#007AFF]/20 text-[#1C1C1E]' : 'bg-amber-50 border border-amber-200 text-amber-950'
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="text-xs font-extrabold uppercase tracking-wide truncate">
                  {isRefund ? 'Tiền hoàn trả khách' : 'Khách cần thanh toán bù'}
                </div>
                <div className="text-xs opacity-75 truncate">
                  {isRefund ? 'Cửa hàng chi trả lại khách' : 'Khách trả thêm tiền hàng đổi'}
                </div>
              </div>
              <div
                className={`font-mono text-xl font-black shrink-0 tabular-nums ${
                  isRefund ? 'text-[#007AFF]' : 'text-rose-600'
                }`}
              >
                {formatCurrency(netDue)}
              </div>
            </div>
          </div>

          {/* Allocation & Thực hoàn / Khách thực trả (Phương án 2) */}
          {isRefund && netDue > 0 && (
            <div className="rounded-2xl border border-neutral-200 bg-white p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-neutral-500">
                  Thực hoàn khách
                </span>
                {!isGuest && !isReadOnly && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        if (onReturnRefundAmountChange) onReturnRefundAmountChange(0);
                        else onReturnAllocationModeChange?.('debt_offset');
                      }}
                      className={`px-2 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                        effectiveRefundAmount === 0
                          ? 'border-[#007AFF] bg-[#007AFF]/10 text-[#007AFF]'
                          : 'border-neutral-200 bg-neutral-50 text-neutral-600'
                      }`}
                    >
                      Cấn trừ / Giữ dư có
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (onReturnRefundAmountChange) onReturnRefundAmountChange(netDue);
                        else onReturnAllocationModeChange?.('refund');
                      }}
                      className={`px-2 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                        effectiveRefundAmount === netDue
                          ? 'border-[#007AFF] bg-[#007AFF]/10 text-[#007AFF]'
                          : 'border-neutral-200 bg-neutral-50 text-neutral-600'
                      }`}
                    >
                      Hoàn đủ
                    </button>
                  </div>
                )}
              </div>

              {!isGuest ? (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-neutral-700">Tiền mặt/CK thực hoàn:</span>
                    <div className="flex items-center gap-1">
                      <input
                        type="text"
                        inputMode="numeric"
                        aria-label="Thực hoàn khách"
                        disabled={isReadOnly}
                        value={amountDraft}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) => {
                          const raw = e.target.value.replace(/[^\d]/g, '');
                          const num = Math.min(netDue, Number(raw) || 0);
                          setAmountDraft(raw ? num.toLocaleString('vi-VN') : '');
                          if (onReturnRefundAmountChange) {
                            onReturnRefundAmountChange(num);
                          } else {
                            onPaidAmountChange?.(num);
                          }
                        }}
                        className="ios-hero-amount-input w-36 h-11 px-3 text-right font-mono font-extrabold text-sm bg-neutral-50 border border-neutral-300 rounded-xl focus:outline-none focus:border-[#007AFF] focus:bg-white"
                      />
                      <span className="text-xs text-neutral-500">₫</span>
                    </div>
                  </div>
                  {(() => {
                    const availableDebt =
                      Math.max(0, customer.debt || 0) +
                      (isAdjusting ? Math.max(0, totals.restorableDebtOffsetAmount ?? totals.debtOffsetAmount ?? debtOffsetAmount ?? 0) : 0);
                    const retained = Math.max(0, netDue - effectiveRefundAmount);
                    const autoDebtOffset = Math.min(availableDebt, retained);
                    const autoCreditDeposit = Math.max(0, retained - autoDebtOffset);
                    if (autoDebtOffset === 0 && autoCreditDeposit === 0) return null;
                    return (
                      <div className="pt-2 border-t border-neutral-100 space-y-1 text-xs" data-testid="mobile-return-auto-allocation-summary">
                        {autoDebtOffset > 0 && (
                          <div className="flex items-center justify-between text-emerald-700 font-semibold">
                            <span className="text-neutral-600 font-normal">• Tự động trừ nợ cũ:</span>
                            <span className="font-mono font-bold">-{formatCurrency(autoDebtOffset)} ₫</span>
                          </div>
                        )}
                        {autoCreditDeposit > 0 && (
                          <div className="flex items-center justify-between text-blue-700 font-semibold">
                            <span className="text-neutral-600 font-normal">• Tự động nạp vào dư có:</span>
                            <span className="font-mono font-bold">+{formatCurrency(autoCreditDeposit)} ₫</span>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </>
              ) : (
                <div className="text-xs text-neutral-600">
                  Khách lẻ hoàn trực tiếp đủ <strong className="text-[#007AFF] font-mono">{formatCurrency(netDue)} ₫</strong>.
                </div>
              )}
            </div>
          )}

          {!isRefund && netDue > 0 && (
            <div className="rounded-2xl border border-neutral-200 bg-white p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-neutral-500">
                  Khách thanh toán bù
                </span>
                {!isReadOnly && (
                  <button
                    type="button"
                    onClick={() => {
                      setAmountDraft(netDue.toLocaleString('vi-VN'));
                      onPaidAmountChange?.(netDue);
                    }}
                    className="px-2 py-1 rounded-lg text-[11px] font-bold border border-neutral-200 bg-neutral-50 text-[#007AFF] cursor-pointer"
                  >
                    Trả đủ
                  </button>
                )}
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-neutral-700">Khách thực trả:</span>
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    inputMode="numeric"
                    aria-label="Khách thực trả"
                    disabled={isReadOnly}
                    value={amountDraft}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => {
                      const raw = e.target.value.replace(/[^\d]/g, '');
                      const num = Number(raw) || 0;
                      setAmountDraft(raw ? num.toLocaleString('vi-VN') : '');
                      onPaidAmountChange?.(num);
                    }}
                    className="w-32 h-9 px-2.5 text-right font-mono font-extrabold text-sm bg-neutral-50 border border-neutral-300 rounded-xl focus:outline-none focus:border-[#007AFF] focus:bg-white"
                  />
                  <span className="text-xs text-neutral-500">₫</span>
                </div>
              </div>
              {!isGuest && effectiveCustomerPaid < netDue && (
                <div className="flex items-center justify-between text-xs text-rose-700 font-semibold pt-1 border-t border-neutral-100">
                  <span className="text-neutral-600 font-normal">• Ghi nợ thêm:</span>
                  <span className="font-mono font-bold">+{formatCurrency(netDue - effectiveCustomerPaid)} ₫</span>
                </div>
              )}
              {!isGuest && effectiveCustomerPaid > netDue && (() => {
                const availableDebt = Math.max(0, customer.debt || 0);
                const excess = effectiveCustomerPaid - netDue;
                const debtReduction = Math.min(availableDebt, excess);
                const creditDeposit = Math.max(0, excess - debtReduction);
                return (
                  <div className="pt-1 border-t border-neutral-100 space-y-1 text-xs">
                    {debtReduction > 0 && (
                      <div className="flex items-center justify-between text-emerald-700 font-semibold">
                        <span className="text-neutral-600 font-normal">• Tiền thừa trừ nợ cũ:</span>
                        <span className="font-mono font-bold">-{formatCurrency(debtReduction)} ₫</span>
                      </div>
                    )}
                    {creditDeposit > 0 && (
                      <div className="flex items-center justify-between text-blue-700 font-semibold">
                        <span className="text-neutral-600 font-normal">• Tiền thừa nạp dư có:</span>
                        <span className="font-mono font-bold">+{formatCurrency(creditDeposit)} ₫</span>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          )}

          {/* Payment Method Selector */}
          <div className="rounded-2xl border border-neutral-200 bg-white p-3.5 space-y-2.5">
            <div className="text-xs font-bold uppercase tracking-wider text-neutral-500">
              Phương thức thanh toán
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {paymentMethods.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onPaymentMethodChange(m.id)}
                  className={`flex h-11 items-center justify-center rounded-xl text-sm font-bold border transition min-h-[44px] cursor-pointer ${
                    paymentMethod === m.id
                      ? 'border-[#007AFF] bg-[#007AFF]/10 text-[#007AFF] font-bold shadow-sm'
                      : 'border-neutral-200 bg-neutral-50 text-neutral-600 active:bg-neutral-100'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>



          {/* Staff, Backdate and Note */}
          <div className="rounded-2xl border border-neutral-200 bg-white p-3.5 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-neutral-500">Thu ngân phụ trách:</span>
              {staffList.length > 0 && onSelectStaff ? (
                <select
                  value={activeStaffId || ''}
                  onChange={(e) => onSelectStaff(e.target.value)}
                  className="rounded-lg border border-neutral-200 bg-neutral-50 px-2 py-1 text-xs font-bold text-neutral-800"
                >
                  {staffList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="font-bold text-neutral-800">{effectiveStaff?.name || documentStaff || 'Thu ngân'}</span>
              )}
            </div>

            {onInvoiceDateChange && (
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-neutral-500">Ngày lập phiếu:</span>
                <input
                  type="date"
                  className="rounded-lg border border-neutral-200 bg-neutral-50 px-2 py-1 text-xs font-mono font-bold text-neutral-800"
                  value={formatDateInputValueVN(invoiceDate)}
                  onChange={(e) => onInvoiceDateChange(e.target.value)}
                />
              </div>
            )}

            {onDocumentNoteChange && (
              <div className="space-y-1">
                <label className="text-xs font-semibold text-neutral-500">Ghi chú phiếu trả:</label>
                <input
                  type="text"
                  value={documentNote}
                  onChange={(e) => onDocumentNoteChange(e.target.value)}
                  placeholder="Lý do trả hàng hoặc ghi chú..."
                  className="h-10 w-full rounded-xl border border-neutral-200 bg-neutral-50 px-3 text-xs text-neutral-800 outline-none focus:border-[#007AFF] focus:bg-white focus:ring-1 focus:ring-[#007AFF]/20"
                />
              </div>
            )}
          </div>
        </div>

        {/* Sticky Sheet Actions Footer */}
        <div className="shrink-0 border-t border-black/[0.08] bg-white/95 p-3 space-y-2">
          {/* Main Action Submit Button */}
          <button
            type="button"
            disabled={isConfirming || isReadOnly}
            onClick={handleCompleteOrder}
            className="ios-press flex h-[48px] w-full items-center justify-center gap-2 rounded-[14px] bg-[#007AFF] px-4 text-[15px] font-semibold text-white shadow-sm active:bg-[#0056B3] transition disabled:opacity-50 min-h-[48px] cursor-pointer"
          >
            <FiCheck size={17} className="stroke-[2.5]" aria-hidden="true" />
            <span className="truncate">{isConfirming ? 'Đang hoàn tất...' : isCompleted ? (canCompleteCompleted ? 'LƯU ĐIỀU CHỈNH' : 'ĐÃ HOÀN TẤT') : 'HOÀN TẤT TRẢ HÀNG'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
