import React, { useState, useEffect } from 'react';
import { FiX, FiCheck, FiPrinter, FiEye } from 'react-icons/fi';
import type { Customer, PaymentMethod, PosDocumentTotals, StaffMember } from '../../types/sales';
import { formatCurrency, formatDateInputValueVN } from '../../lib/format';
import { isGuestCustomer } from '../../lib/pos';
import { normalizeSearchText } from '../../lib/text';

type MobileCheckoutSheetProps = {
  isOpen: boolean;
  onClose: () => void;
  customer: Customer;
  customers?: Customer[];
  totals: PosDocumentTotals;
  paymentMethod: PaymentMethod;
  onPaymentMethodChange: (method: PaymentMethod) => void;
  onAssignCustomer?: (customerId: string) => void;
  onOpenCustomerModal?: () => void;
  onOpenCustomerDetails?: () => void;
  onDiscountChange?: (discount: number) => void;
  onPaidAmountChange?: (amount: number) => void;
  onChangeAmountChange?: (amount: number) => void;
  useCredit?: boolean;
  creditUsed?: number;
  onUseCreditChange?: (value: boolean) => void;
  onCreditUsedChange?: (amount: number) => void;
  onComplete: () => void | boolean | Promise<void | boolean>;
  onPrint?: () => void | Promise<void>;
  onShareZalo?: () => void | Promise<void>;
  onShareInvoice?: () => void | Promise<void>;
  isReadOnly?: boolean;
  staffList?: StaffMember[];
  activeStaffId?: string;
  documentStaff?: string;
  onSelectStaff?: (staffId: string) => void;
  invoiceDate?: string;
  onInvoiceDateChange?: (date: string) => void;
  initialOpenCustomerPicker?: boolean;
  documentNote?: string;
  onDocumentNoteChange?: (note: string) => void;
};

export function MobileCheckoutSheet({
  isOpen,
  onClose,
  customer,
  customers = [],
  totals,
  paymentMethod,
  onPaymentMethodChange,
  onAssignCustomer,
  onOpenCustomerModal,
  onOpenCustomerDetails,
  onDiscountChange,
  onPaidAmountChange,
  onChangeAmountChange,
  useCredit,
  creditUsed,
  onUseCreditChange,
  onCreditUsedChange,
  onComplete,
  onPrint,
  onShareZalo: _onShareZalo,
  onShareInvoice,
  isReadOnly = false,
  staffList = [],
  activeStaffId,
  documentStaff,
  onSelectStaff,
  invoiceDate,
  onInvoiceDateChange,
  initialOpenCustomerPicker = false,
  documentNote,
  onDocumentNoteChange
}: MobileCheckoutSheetProps) {
  const [isCustomerPickerOpen, setIsCustomerPickerOpen] = useState(false);
  const [customerSearch, setCustomerSearch] = useState('');
  const [isConfirming, setIsConfirming] = useState(false);

  const grossTotal = totals.grossTotal ?? totals.netTotal ?? 0;
  const discountTotal = totals.discountTotal ?? 0;
  const netTotal = totals.netTotal ?? 0;

  const isGuest = isGuestCustomer(customer);
  const availableCredit = isGuest ? 0 : Math.max(0, customer?.credit ?? 0);
  const remainingOrderDue = Math.max(0, netTotal - Math.max(0, totals.orderDepositAmount ?? 0));
  const maxApplicableCredit = Math.min(availableCredit, remainingOrderDue);
  const effectiveUseCredit = !isGuest && useCredit !== false;
  const effectiveCreditUsed = effectiveUseCredit
    ? Math.min(Math.max(0, creditUsed ?? totals.creditUsed ?? availableCredit), maxApplicableCredit)
    : 0;
  const amountDueAfterCredit = totals.amountDueAfterCredit ?? Math.max(0, netTotal - effectiveCreditUsed);

  const receivedAmount = totals.receivedAmount ?? totals.paidAmount ?? amountDueAfterCredit;
  const grossExcess = Math.max(0, receivedAmount - amountDueAfterCredit);
  const maximumChangeAmount = Math.max(0, grossExcess);
  const currentChangeAmount = isGuest
    ? grossExcess
    : Math.max(0, Math.min(maximumChangeAmount, totals.changeAmount ?? 0));
  const retainedExcess = isGuest ? 0 : Math.max(0, grossExcess - currentChangeAmount);
  const excessDebtReduction = Math.min(retainedExcess, Math.max(0, customer?.debt ?? 0));
  const excessCreditDeposit = Math.max(0, retainedExcess - excessDebtReduction);

  const [discountDraft, setDiscountDraft] = useState(
    discountTotal > 0 ? discountTotal.toLocaleString('vi-VN') : ''
  );

  const [changeDraft, setChangeDraft] = useState(
    currentChangeAmount > 0 ? currentChangeAmount.toLocaleString('vi-VN') : '0'
  );

  useEffect(() => {
    setDiscountDraft(discountTotal > 0 ? discountTotal.toLocaleString('vi-VN') : '');
  }, [discountTotal]);

  useEffect(() => {
    setChangeDraft(currentChangeAmount > 0 ? currentChangeAmount.toLocaleString('vi-VN') : '0');
  }, [currentChangeAmount]);

  useEffect(() => {
    if (!isOpen) {
      setIsCustomerPickerOpen(false);
      return;
    }
    if (initialOpenCustomerPicker) {
      setIsCustomerPickerOpen(true);
    }
    const originalOverflow = document.body.style.overflow;
    const originalOverscroll = document.body.style.overscrollBehaviorY;
    document.body.style.overflow = 'hidden';
    document.body.style.overscrollBehaviorY = 'contain';
    return () => {
      document.body.style.overflow = originalOverflow;
      document.body.style.overscrollBehaviorY = originalOverscroll;
    };
  }, [isOpen, initialOpenCustomerPicker]);

  if (!isOpen) return null;

  const handleDismiss = () => {
    onClose();
  };

  const handleQuickCash = (amount: number) => {
    onPaidAmountChange?.(amount);
    const excess = Math.max(0, amount - amountDueAfterCredit);
    if (isGuest) {
      onChangeAmountChange?.(excess);
    } else {
      onChangeAmountChange?.(Math.min(currentChangeAmount, excess));
    }
  };

  const handleCompleteOrder = async () => {
    if (isConfirming || isReadOnly) return;
    setIsConfirming(true);
    try {
      const completed = await onComplete();
      if (completed !== false) {
        onClose();
      }
    } catch {
      // Error handled by parent toast/alert
    } finally {
      setIsConfirming(false);
    }
  };

  const paymentMethods: { id: PaymentMethod; label: string }[] = [
    { id: 'cash', label: 'Tiền mặt' },
    { id: 'bank', label: 'Chuyển khoản' }
  ];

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
        onClick={handleDismiss}
      />

      {/* Centered iOS Modal Content */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Thanh toán đơn hàng"
        data-testid="mobile-checkout-sheet"
        className="ios-mobile-sheet relative z-10 w-full max-w-[370px] max-h-[78dvh] flex flex-col overflow-hidden overscroll-contain animate-spring-in"
      >
        {/* Header Modal */}
        <div className="px-4 py-3 border-b border-black/[0.06] bg-white/95 flex items-center justify-between gap-2 shrink-0">
          <h2 className="font-semibold text-[15px] text-[#1C1C1E] tracking-[-0.01em] truncate">
            Thanh toán đơn hàng
          </h2>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Đóng bảng thanh toán"
            className="ios-press ios-hit-target w-7 h-7 rounded-full bg-black/[0.07] text-[#6E6E73] flex items-center justify-center cursor-pointer shrink-0"
          >
            <FiX size={15} aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Body */}
        <>
            {/* Scrollable Form Body (Apple Inset Grouped) */}
            <div className="flex-1 overflow-y-auto px-3 py-2.5 space-y-2.5 min-h-0 text-[13px] ios-mobile-scroll">

              {/* KHỐI 0: THÔNG TIN NHÂN VIÊN & NGÀY HÓA ĐƠN (THOÁNG CHO INPUT 16px) */}
              <div className="ios-mobile-card px-3 py-2 divide-y divide-black/[0.06]">
                <div className="flex items-center justify-between gap-2 py-1.5">
                  <span className="text-[12.5px] text-[#6E6E73] shrink-0">Người bán</span>
                  {staffList && staffList.length > 0 && onSelectStaff && !isReadOnly ? (
                    <select
                      data-testid="mobile-staff-select"
                      aria-label="Chọn nhân viên bán hàng"
                      value={activeStaffId || ''}
                      onChange={(e) => onSelectStaff(e.target.value)}
                      className="bg-[#F2F2F7] rounded-[8px] px-2.5 h-9 font-semibold text-[#1C1C1E] focus:outline-none focus:bg-white border border-transparent focus:border-[#007AFF] cursor-pointer max-w-[200px] truncate"
                    >
                      {staffList.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span data-testid="mobile-staff-display" className="font-semibold text-[13px] text-[#1C1C1E] truncate">
                      {staffList?.find((s) => s.id === activeStaffId)?.name || documentStaff || 'Thu ngân'}
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 py-1.5">
                  <span className="text-[12.5px] text-[#6E6E73] shrink-0">Ngày hóa đơn</span>
                  {onInvoiceDateChange ? (
                      <input
                      type="date"
                      data-testid="mobile-invoice-date-input"
                      aria-label="Ngày hóa đơn"
                      disabled={isReadOnly}
                      value={formatDateInputValueVN(invoiceDate)}
                      onChange={(e) => onInvoiceDateChange(e.target.value)}
                      className="num-display text-[#1C1C1E] font-medium bg-[#F2F2F7] rounded-[8px] px-2.5 h-9 border border-transparent focus:border-[#007AFF] focus:bg-white focus:outline-none cursor-pointer disabled:opacity-60"
                    />
                  ) : (
                    <span className="text-[13px] num-display text-[#1C1C1E] font-medium">
                      {new Date().toLocaleDateString('vi-VN')}
                    </span>
                  )}
                </div>
              </div>
              
              {/* KHỐI 1: KHÁCH HÀNG & CÔNG NỢ CŨ */}
              <div className="ios-mobile-card p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="ios-mobile-section-label">Khách hàng</span>
                  {onOpenCustomerModal && (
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

                {!isGuest && !initialOpenCustomerPicker ? (
                  <div className="min-h-[42px] px-3 py-2 rounded-[11px] bg-[#F2F2F7] flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-2 h-2 rounded-full bg-[#007AFF] shrink-0"></span>
                      <span className="font-semibold text-[14.5px] text-[#1C1C1E] truncate" id="drawerCustomerName">
                        {customer?.name}
                      </span>
                      {customer?.phone && (
                        <span className="text-[12px] num-display text-[#6E6E73] truncate shrink-0">({customer.phone})</span>
                      )}
                    </div>
                    {!isReadOnly && (
                      <button
                        type="button"
                        aria-label="Xóa khách hàng"
                        onClick={() => {
                          onAssignCustomer?.('Khách lẻ');
                          setCustomerSearch('');
                        }}
                        className="ios-hit-target w-6 h-6 rounded-full bg-black/[0.08] active:bg-[#FF3B30]/15 text-[#6E6E73] active:text-[#D70015] flex items-center justify-center cursor-pointer transition shrink-0"
                        title="Bỏ chọn khách (chuyển về ô tìm kiếm)"
                      >
                        <FiX size={13} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="relative">
                    <div className="relative flex items-center">
                      <input
                        type="text"
                        placeholder="Tìm tên hoặc SĐT khách..."
                        value={customerSearch}
                        disabled={isReadOnly}
                        onChange={(e) => setCustomerSearch(e.target.value)}
                        className="w-full h-10 px-3 pr-8 rounded-[11px] border border-black/[0.08] bg-[#F2F2F7] text-base text-[#1C1C1E] placeholder:text-[#6E6E73] outline-none focus:border-[#007AFF] focus:bg-white"
                      />
                      {customerSearch && (
                        <button
                          type="button"
                          onClick={() => setCustomerSearch('')}
                          aria-label="Xóa tìm kiếm khách"
                          className="ios-hit-target absolute right-2.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-black/[0.15] text-white flex items-center justify-center"
                        >
                          <FiX size={11} aria-hidden="true" />
                        </button>
                      )}
                    </div>

                    {/* Gợi ý danh sách khách hàng */}
                    {customers.length > 0 && (customerSearch || initialOpenCustomerPicker) && (
                      <div className="mt-1.5 p-1 max-h-44 overflow-y-auto divide-y divide-black/[0.05] bg-white rounded-[12px] border border-black/[0.08] shadow-md ios-mobile-scroll">
                        {customers
                          .filter((c) => {
                            if (!customerSearch) return true;
                            const q = normalizeSearchText(customerSearch);
                            return (
                              normalizeSearchText(c.name || '').includes(q) ||
                              normalizeSearchText(c.code || '').includes(q) ||
                              Boolean(c.phone && c.phone.includes(customerSearch.trim()))
                            );
                          })
                          .slice(0, 8)
                          .map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => {
                                onAssignCustomer?.(c.id);
                                setCustomerSearch('');
                              }}
                              className={`w-full flex items-center justify-between px-2.5 py-2 rounded-[9px] text-[13.5px] text-left transition cursor-pointer ${
                                c.id === customer?.id ? 'bg-[#007AFF]/10 font-semibold text-[#007AFF]' : 'active:bg-black/[0.04] text-[#1C1C1E]'
                              }`}
                            >
                              <div className="min-w-0 flex-1 pr-2">
                                <div className="truncate font-semibold text-[#1C1C1E]">{c.name}</div>
                                <div className="flex items-center gap-2 text-[12px] text-[#6E6E73] num-display">
                                  {c.phone && <span>{c.phone}</span>}
                                  {c.debt !== undefined && c.debt > 0 && <span className="text-[#D70015] font-semibold">Nợ: {formatCurrency(c.debt)} ₫</span>}
                                  {c.credit !== undefined && c.credit > 0 ? <span className="text-[#248A3D] font-semibold">Dư: {formatCurrency(c.credit)} ₫</span> : null}
                                </div>
                              </div>
                            </button>
                          ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Dải Nợ/Dư & nút Thu nợ */}
                {(() => {
                  const custDebt = Math.max(0, customer.debt || 0);
                  const custCredit = Math.max(0, customer.credit || 0);
                  const isCreditOnly = custDebt === 0 && custCredit > 0;
                  const isDebt = custDebt > 0;
                  return (
                    <>
                      <div className="pt-1 flex items-center justify-between text-[13px]">
                        <div className="flex items-center gap-2">
                          <span className="text-[#6E6E73]">Nợ/Dư:</span>
                          <span
                            data-testid="mobile-customer-debt"
                            className={`px-2 py-0.5 rounded-[6px] font-semibold num-display ${
                              isDebt
                                ? 'bg-[#FF3B30]/10 text-[#D70015]'
                                : isCreditOnly
                                  ? 'bg-[#34C759]/15 text-[#248A3D]'
                                  : 'bg-black/[0.05] text-[#636366]'
                            }`}
                            id="drawerOldDebt"
                          >
                            {isCreditOnly ? `Dư ${formatCurrency(custCredit)} ₫` : `${formatCurrency(custDebt)} ₫`}
                          </span>
                        </div>
                        {onOpenCustomerDetails ? (
                          <button
                            type="button"
                            onClick={onOpenCustomerDetails}
                            className="ios-press px-2.5 py-1 rounded-full bg-[#007AFF]/10 text-[#007AFF] font-semibold text-[12.5px] cursor-pointer"
                          >
                            + Thu nợ
                          </button>
                        ) : null}
                      </div>

                      {isDebt && custCredit > 0 && (
                        <div data-testid="mobile-customer-credit" className="pt-1 flex items-center justify-between text-[13px]">
                          <span className="text-[#6E6E73]">Dư có:</span>
                          <span className="px-2 py-0.5 rounded-[6px] bg-[#34C759]/15 text-[#248A3D] font-semibold num-display">
                            {formatCurrency(custCredit)} ₫
                          </span>
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>

              {/* KHỐI 2: TÍNH TIỀN, GIẢM GIÁ & KHÁCH CẦN TRẢ */}
              <div className="ios-mobile-card p-3.5 space-y-2.5">
                <div className="flex justify-between items-center text-[14px]">
                  <span className="text-[#6E6E73]">Tiền hàng</span>
                  <span data-testid="mobile-gross-total" className="font-bold text-[#1C1C1E] num-display" id="drawerSubTotal">
                    {formatCurrency(grossTotal)} ₫
                  </span>
                </div>

                <div className="flex justify-between items-center gap-2 text-[14px]">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-[#6E6E73]">Giảm giá</span>
                    {discountTotal > 0 && !isReadOnly && (
                      <button
                        type="button"
                        data-testid="mobile-clear-discount-btn"
                        onClick={() => {
                          setDiscountDraft('');
                          onDiscountChange?.(0);
                        }}
                        className="px-2 py-0.5 rounded-md bg-[#FF3B30]/10 text-[#D70015] text-[11.5px] font-semibold cursor-pointer"
                      >
                        Xóa
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <input
                      type="text"
                      id="drawerDiscountInput"
                      data-testid="mobile-order-discount-input"
                      inputMode="numeric"
                      disabled={isReadOnly}
                      value={discountDraft}
                      placeholder="0"
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => {
                        const raw = e.target.value.replace(/[^\d]/g, '');
                        const val = Number(raw) || 0;
                        setDiscountDraft(raw ? val.toLocaleString('vi-VN') : '');
                        onDiscountChange?.(val);
                      }}
                      onBlur={() => {
                        setDiscountDraft(discountTotal > 0 ? discountTotal.toLocaleString('vi-VN') : '');
                      }}
                      className="w-28 h-10 px-2.5 text-right font-semibold text-base bg-[#F2F2F7] focus:bg-white border border-transparent focus:border-[#007AFF] rounded-[10px] text-[#1C1C1E] focus:outline-none num-display"
                    />
                    <span className="text-[#6E6E73] text-[13px]">₫</span>
                  </div>
                </div>

                {/* TRỪ VÀO DƯ CÓ (chỉ hiện khi khách có tên đang có Dư có > 0) */}
                {!isGuest && availableCredit > 0 && (
                  <div
                    data-testid="mobile-credit-offset-card"
                    className="p-3 rounded-[12px] bg-emerald-50 border border-emerald-200/80 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex items-center gap-2 text-[13.5px] font-bold text-emerald-800 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          data-testid="mobile-use-credit-checkbox"
                          disabled={isReadOnly}
                          checked={effectiveUseCredit}
                          onChange={(e) => onUseCreditChange?.(e.target.checked)}
                          className="h-4 w-4 rounded accent-emerald-600 cursor-pointer disabled:opacity-60"
                        />
                        <span>Trừ vào Dư có</span>
                      </label>
                      <span className="text-[12.5px] font-bold text-emerald-700 num-display">
                        Có: {formatCurrency(availableCredit)} ₫
                      </span>
                    </div>
                    {effectiveUseCredit && (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[13px] text-emerald-700 font-medium">Số tiền trừ:</span>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              inputMode="numeric"
                              aria-label="Số tiền trừ vào Dư có"
                              data-testid="mobile-credit-used-input"
                              disabled={isReadOnly}
                              value={effectiveCreditUsed > 0 ? effectiveCreditUsed.toLocaleString('vi-VN') : '0'}
                              onFocus={(e) => e.target.select()}
                              onChange={(e) => {
                                const raw = e.target.value.replace(/[^\d]/g, '');
                                const val = Number(raw) || 0;
                                onCreditUsedChange?.(Math.min(val, maxApplicableCredit));
                              }}
                              className="w-28 h-9 px-2.5 text-right font-bold text-base bg-white border border-emerald-300 focus:border-emerald-600 rounded-[9px] text-emerald-900 focus:outline-none num-display disabled:opacity-60"
                            />
                            <span className="text-[12.5px] font-semibold text-emerald-700">₫</span>
                          </div>
                        </div>
                        <div className="flex items-center justify-between text-[12px] text-emerald-700/90">
                          <span>Dư có còn lại:</span>
                          <span className="font-bold num-display">
                            {formatCurrency(Math.max(0, availableCredit - effectiveCreditUsed))} ₫
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Highlight: KHÁCH CẦN TRẢ */}
                <div className="px-3.5 py-2.5 rounded-[12px] bg-[#007AFF]/[0.08] border border-[#007AFF]/20 flex items-center justify-between mt-1">
                  <div className="flex flex-col">
                    <span className="text-[12px] font-semibold uppercase tracking-[0.03em] text-[#007AFF]">Khách cần trả</span>
                    <span className="text-[11.5px] text-[#6E6E73]">
                      {effectiveCreditUsed > 0
                        ? `Đã trừ Dư có -${formatCurrency(effectiveCreditUsed)} ₫`
                        : 'Tổng phải thu'}
                    </span>
                  </div>
                  <div className="text-right">
                    <span data-testid="mobile-net-total" className="text-[18px] font-bold text-[#007AFF] num-display tracking-tight" id="drawerGrandTotal">
                      {formatCurrency(amountDueAfterCredit)} ₫
                    </span>
                  </div>
                </div>
              </div>

              {/* KHỐI 3: PHƯƠNG THỨC THANH TOÁN & TIỀN KHÁCH ĐÃ TRẢ */}
              <div className="ios-mobile-card p-3.5 space-y-3">
                <span className="ios-mobile-section-label block">Phương thức thanh toán</span>
                
                {/* iOS Segmented Control */}
                <div className="grid grid-cols-2 gap-1 p-1 rounded-[11px] bg-[#767680]/[0.12] text-[13.5px] font-semibold">
                  {paymentMethods.map((m) => {
                    const isActive = paymentMethod === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onPaymentMethodChange(m.id)}
                        className={`ios-press h-9 rounded-[8px] transition cursor-pointer flex items-center justify-center gap-1.5 font-semibold ${
                          isActive
                            ? 'bg-white text-[#007AFF] shadow-sm'
                            : 'text-[#6E6E73]'
                        }`}
                      >
                        {isActive && <FiCheck size={14} className="stroke-[2.5]" aria-hidden="true" />}
                        <span>{m.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Khách đã trả & Chip điền nhanh */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[14px] font-semibold text-[#1C1C1E]">Khách trả</span>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        id="drawerPaidInput"
                        inputMode="numeric"
                        disabled={isReadOnly}
                        value={receivedAmount > 0 ? receivedAmount.toLocaleString('vi-VN') : ''}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) => {
                          const val = Number(e.target.value.replace(/[^\d]/g, '')) || 0;
                          onPaidAmountChange?.(val);
                          const excess = Math.max(0, val - amountDueAfterCredit);
                          if (isGuest) {
                            onChangeAmountChange?.(excess);
                          } else if (currentChangeAmount > excess) {
                            onChangeAmountChange?.(excess);
                          }
                        }}
                        placeholder={amountDueAfterCredit.toLocaleString('vi-VN')}
                        className="ios-hero-amount-input w-40 h-11 px-3 text-right font-bold text-base bg-[#F2F2F7] focus:bg-white border border-black/[0.1] focus:border-[#007AFF] rounded-[11px] text-[#1C1C1E] focus:outline-none num-display disabled:opacity-60"
                      />
                      <span className="text-[#6E6E73] text-[13px]">₫</span>
                    </div>
                  </div>

                  {/* Chip điền nhanh 0 ₫ & Đủ tiền */}
                  {!isReadOnly && (
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onPaidAmountChange?.(0);
                          onChangeAmountChange?.(0);
                        }}
                        className="ios-press h-8 px-3 rounded-[9px] bg-[#F2F2F7] text-[#6E6E73] font-semibold text-[12.5px] cursor-pointer"
                      >
                        0 ₫
                      </button>
                      <button
                        type="button"
                        onClick={() => handleQuickCash(amountDueAfterCredit)}
                        className="ios-press h-8 px-3.5 rounded-[9px] bg-[#007AFF]/[0.12] text-[#007AFF] font-semibold text-[12.5px] cursor-pointer"
                      >
                        Đủ tiền
                      </button>
                    </div>
                  )}
                </div>

                {/* Kết quả còn nợ đơn (nếu khách trả chưa đủ) */}
                {receivedAmount < amountDueAfterCredit && (
                  <div className="pt-2.5 border-t border-black/[0.06] flex items-center justify-between text-[13.5px]">
                    <span className="text-[#6E6E73]" id="drawerOutcomeLabel">Còn nợ đơn:</span>
                    <span className="font-bold num-display text-[15px] text-[#D70015]" id="drawerOutcomeValue">
                      {formatCurrency(amountDueAfterCredit - receivedAmount)} ₫
                    </span>
                  </div>
                )}

                {/* Kết quả Tiền thối lại / Giữ làm Dư có (khi khách trả dư) */}
                {grossExcess > 0 && (
                  isGuest ? (
                    <div className="pt-2.5 border-t border-black/[0.06] flex items-center justify-between text-[13.5px]">
                      <span className="text-[#6E6E73]" id="drawerOutcomeLabel">Tiền thối lại:</span>
                      <span className="font-bold num-display text-[15px] text-[#248A3D]" id="drawerOutcomeValue">
                        {formatCurrency(grossExcess)} ₫
                      </span>
                    </div>
                  ) : (
                    <div
                      data-testid="mobile-excess-settlement-card"
                      className="pt-2.5 border-t border-black/[0.06] space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13.5px] font-semibold text-[#1C1C1E]">Tiền thối lại</span>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            inputMode="numeric"
                            aria-label="Tiền thối lại"
                            data-testid="mobile-change-amount-input"
                            disabled={isReadOnly}
                            value={changeDraft}
                            onFocus={(e) => e.target.select()}
                            onChange={(e) => {
                              const raw = e.target.value.replace(/[^\d]/g, '');
                              const val = Math.min(Number(raw) || 0, grossExcess);
                              setChangeDraft(raw ? val.toLocaleString('vi-VN') : '0');
                              onChangeAmountChange?.(val);
                            }}
                            className="w-32 h-9 px-2.5 text-right font-bold text-base bg-[#F2F2F7] focus:bg-white border border-black/[0.1] focus:border-[#248A3D] rounded-[9px] text-[#248A3D] focus:outline-none num-display disabled:opacity-60"
                          />
                          <span className="text-[#6E6E73] text-[13px]">₫</span>
                        </div>
                      </div>

                      {!isReadOnly && (
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            data-testid="mobile-keep-as-credit-btn"
                            onClick={() => onChangeAmountChange?.(0)}
                            className={`ios-press h-8 px-3 rounded-[9px] font-semibold text-[12.5px] cursor-pointer border transition ${
                              currentChangeAmount === 0
                                ? 'bg-[#248A3D] text-white border-[#248A3D]'
                                : 'bg-white text-[#248A3D] border-emerald-300'
                            }`}
                          >
                            Giữ làm Dư có
                          </button>
                          <button
                            type="button"
                            data-testid="mobile-return-all-change-btn"
                            onClick={() => onChangeAmountChange?.(grossExcess)}
                            className={`ios-press h-8 px-3 rounded-[9px] font-semibold text-[12.5px] cursor-pointer border transition ${
                              currentChangeAmount === grossExcess
                                ? 'bg-[#248A3D] text-white border-[#248A3D]'
                                : 'bg-white text-[#248A3D] border-emerald-300'
                            }`}
                          >
                            Thối hết
                          </button>
                        </div>
                      )}

                      {retainedExcess > 0 && (
                        <div className="p-2.5 rounded-[10px] bg-emerald-50 border border-emerald-200/80 space-y-1 text-[13px]">
                          {excessDebtReduction > 0 && (
                            <div className="flex items-center justify-between text-emerald-800">
                              <span>Trừ nợ cũ:</span>
                              <span data-testid="mobile-excess-debt-reduction" className="font-bold num-display">
                                -{formatCurrency(excessDebtReduction)} ₫
                              </span>
                            </div>
                          )}
                          {excessCreditDeposit > 0 && (
                            <div className="flex items-center justify-between text-emerald-800">
                              <span>Cộng vào Dư có:</span>
                              <span data-testid="mobile-excess-credit-deposit" className="font-bold num-display">
                                +{formatCurrency(excessCreditDeposit)} ₫
                              </span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )
                )}
              </div>

              {/* KHỐI 4: GHI CHÚ ĐƠN */}
              <div className="ios-mobile-card p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="ios-mobile-section-label">Ghi chú đơn hàng</span>
                  {documentNote && !isReadOnly && (
                    <button
                      type="button"
                      onClick={() => onDocumentNoteChange?.('')}
                      className="text-[12px] font-semibold text-[#D70015] cursor-pointer"
                    >
                      Xóa ghi chú
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  disabled={isReadOnly}
                  value={documentNote || ''}
                  onChange={(e) => onDocumentNoteChange?.(e.target.value)}
                  placeholder="Nhập ghi chú đơn hàng (nếu có)..."
                  data-testid="mobile-document-note-input"
                  className="h-10 w-full rounded-[10px] border border-black/[0.08] bg-[#F2F2F7] px-3 text-base text-[#1C1C1E] placeholder:text-[#6E6E73] outline-none focus:border-[#007AFF] focus:bg-white disabled:opacity-60"
                />
              </div>

            </div>

            {/* Footer Drawer: Nút Hoàn tất thanh toán */}
            <div className="p-3 bg-white/95 border-t border-black/[0.08] shrink-0">
              {isReadOnly ? (
                <div className="flex items-center gap-2.5">
                  {onPrint && (
                    <button
                      type="button"
                      data-testid="mobile-readonly-print-btn"
                      onClick={() => void onPrint()}
                      className="ios-press flex-1 flex h-[48px] items-center justify-center gap-2 rounded-[14px] bg-[#007AFF] text-white font-semibold text-[15px] shadow-sm active:bg-[#0056B3] cursor-pointer"
                    >
                      <FiPrinter size={17} aria-hidden="true" />
                      <span>In hóa đơn</span>
                    </button>
                  )}
                  {onShareInvoice && (
                    <button
                      type="button"
                      data-testid="mobile-readonly-preview-btn"
                      onClick={() => {
                        onClose();
                        void onShareInvoice();
                      }}
                      className="ios-press flex-1 flex h-[48px] items-center justify-center gap-2 rounded-[14px] bg-[#007AFF]/[0.12] text-[#007AFF] font-semibold text-[15px] active:bg-[#007AFF]/20 cursor-pointer"
                    >
                      <FiEye size={16} aria-hidden="true" />
                      <span>Xem trước hóa đơn</span>
                    </button>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  disabled={isConfirming}
                  onClick={handleCompleteOrder}
                  aria-label={`HOÀN TẤT BÁN HÀNG • ${netTotal.toLocaleString('vi-VN')} ₫`}
                  className="ios-press w-full h-[48px] rounded-[14px] bg-[#1E8E3E] active:bg-[#166D30] text-white font-semibold text-[15px] flex items-center justify-center gap-2 shadow-sm tracking-[-0.01em] disabled:opacity-50 cursor-pointer"
                >
                  {isConfirming ? (
                    <span className="flex items-center gap-2">
                      <span className="h-4 w-4 rounded-full border-2 border-white/30 border-t-white animate-spin"></span>
                      <span>Đang lưu đơn hàng...</span>
                    </span>
                  ) : (
                    <>
                      <FiCheck size={18} className="stroke-[2.6]" aria-hidden="true" />
                      <span>Hoàn tất đơn hàng</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </>
      </div>
    </div>
  );
}
