import React, { useMemo, useRef, useState, useEffect, useCallback } from 'react';
import { FiSearch, FiX } from 'react-icons/fi';
import { useIsMobile } from '../../hooks/useIsMobile';
import { normalizeSearchText } from '../../lib/text';
import type { Customer } from '../../types/sales';

export interface PaymentReceiptModalProps {
  customers: Customer[];
  initialCustomer?: Customer;
  isCustomerFixed?: boolean;
  onClose: () => void;
  onSubmit: (
    customerId: string,
    amount: number,
    method: string,
    note: string,
    shouldPrint: boolean,
    idempotencyKey: string
  ) => Promise<void>;
}

const paymentMethods = ['Tiền mặt', 'Chuyển khoản', 'Thẻ'];

export function isGuestCustomer(customer?: Customer) {
  return (
    !customer ||
    customer.id === 'guest-new' ||
    customer.id === 'cust-guest' ||
    customer.id === 'KH_MOI' ||
    customer.id === 'KH_LE' ||
    customer.code === 'KH_MOI' ||
    customer.code === 'KH_LE' ||
    customer.name === 'Khách lẻ' ||
    customer.name === 'Khách mới'
  );
}

function formatMoneyInput(value: string | number): string {
  const digits = String(value).replace(/[^\d]/g, '');
  if (!digits) return '';
  return new Intl.NumberFormat('vi-VN').format(Number(digits));
}

function formatMoney(value: number): string {
  return new Intl.NumberFormat('vi-VN').format(Math.round(value));
}

export function PaymentReceiptModal({
  customers,
  initialCustomer,
  isCustomerFixed = false,
  onClose,
  onSubmit
}: PaymentReceiptModalProps) {
  const isMobile = useIsMobile();
  const defaultCustomer = isGuestCustomer(initialCustomer) ? undefined : initialCustomer;
  const [selectedCustomerId, setSelectedCustomerId] = useState(defaultCustomer?.id ?? '');
  const [isChangingCustomer, setIsChangingCustomer] = useState(false);
  const [customerQuery, setCustomerQuery] = useState(
    defaultCustomer ? `${defaultCustomer.code} - ${defaultCustomer.name}` : ''
  );
  const [amount, setAmount] = useState(defaultCustomer?.debt ? String(defaultCustomer.debt) : '');
  const [paymentMethod, setPaymentMethod] = useState(paymentMethods[0]);
  const [note, setNote] = useState('');
  const [isCustomerFocused, setCustomerFocused] = useState(false);
  const [isSaving, setSaving] = useState(false);
  const isSavingRef = useRef(false);
  const idempotencyKeyRef = useRef<string | null>(null);
  const lastSubmittedPayloadRef = useRef<string | null>(null);
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const customerInputRef = useRef<HTMLInputElement>(null);
  const amountInputRef = useRef<HTMLInputElement>(null);
  const blurTimerRef = useRef<number | null>(null);

  // Auto-focus numeric keypad on amount input when customer is selected
  useEffect(() => {
    if (selectedCustomerId && !isChangingCustomer) {
      const timer = setTimeout(() => {
        amountInputRef.current?.focus();
        amountInputRef.current?.select();
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [selectedCustomerId, isChangingCustomer]);

  useEffect(() => {
    return () => {
      if (blurTimerRef.current) {
        clearTimeout(blurTimerRef.current);
      }
    };
  }, []);
  const [errorMessage, setErrorMessage] = useState('');
  const [shouldPrint, setShouldPrint] = useState(true);

  // Esc key & body scroll locking
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (isChangingCustomer || isCustomerFocused) {
          event.preventDefault();
          event.stopPropagation();
          handleCancelCustomerSearch();
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isChangingCustomer, isCustomerFocused, onClose]);

  useEffect(() => {
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, []);

  // Current logged in branch/user display name
  const branchSubtitle = useMemo(() => {
    try {
      const userStr = localStorage.getItem('pos_auth_user');
      const u = userStr ? JSON.parse(userStr) : null;
      if (u?.role === 'owner' || u?.code === 'owner' || u?.username === 'owner') return 'ADMIN';
      const raw = localStorage.getItem('pos_current_user');
      const user = raw ? JSON.parse(raw) : null;
      if (user?.displayName) return `Cơ sở ${user.displayName}`;
      const storeStr = localStorage.getItem('pos_store_info');
      const store = storeStr ? JSON.parse(storeStr) : null;
      if (store?.name) return store.name;
      const code = (localStorage.getItem('pos_store_code') || 'CS01').toUpperCase();
      if (code === 'ADMIN') return 'ADMIN';
      if (code === 'CS01') return 'Chi nhánh Trung tâm';
      if (code === 'CS02') return 'Chi nhánh Thủ Đức';
      return `Cơ sở ${code}`;
    } catch {
      const code = (typeof window !== 'undefined' ? localStorage.getItem('pos_store_code') : null) || 'CS01';
      return code === 'CS01' ? 'Chi nhánh Trung tâm' : `Cơ sở ${code}`;
    }
  }, []);

  const selectedCustomer = useMemo(() => {
    if (!selectedCustomerId) return undefined;
    return (
      customers.find((customer) => customer.id === selectedCustomerId) ||
      (defaultCustomer && selectedCustomerId === defaultCustomer.id ? defaultCustomer : undefined)
    );
  }, [customers, selectedCustomerId, defaultCustomer]);

  const normalizedQuery = normalizeSearchText(customerQuery);
  const customerSuggestions = useMemo(() => {
    if (!normalizedQuery) {
      return customers
        .filter((customer) => !isGuestCustomer(customer))
        .filter((customer) => customer.active !== false || customer.debt > 0)
        .slice(0, 8);
    }

    return customers
      .filter((customer) => !isGuestCustomer(customer))
      .filter((customer) => customer.active !== false || customer.debt > 0)
      .filter((customer) =>
        normalizeSearchText(`${customer.code} ${customer.name} ${customer.phone ?? ''}`).includes(normalizedQuery)
      )
      .slice(0, 8);
  }, [customers, normalizedQuery]);

  const selectCustomer = (customer: Customer) => {
    if (blurTimerRef.current) {
      clearTimeout(blurTimerRef.current);
    }
    setSelectedCustomerId(customer.id);
    setCustomerQuery(`${customer.code} - ${customer.name}`);
    setAmount(customer.debt > 0 ? String(customer.debt) : '');
    setIsChangingCustomer(false);
    setCustomerFocused(false);
    setErrorMessage('');
  };

  const startChangingCustomer = () => {
    if (isCustomerFixed) return;
    setIsChangingCustomer(true);
    setCustomerQuery('');
    setCustomerFocused(true);
    setTimeout(() => {
      customerInputRef.current?.focus();
    }, 0);
  };

  const handleCancelCustomerSearch = useCallback(() => {
    if (selectedCustomer) {
      // Trường hợp 1 (Đang có khách cũ và bấm "Đổi khách"):
      // Đóng dropdown gợi ý và khôi phục (revert) lại đúng khách hàng đang chọn trước đó.
      setIsChangingCustomer(false);
      setCustomerFocused(false);
      setCustomerQuery(`${selectedCustomer.code} - ${selectedCustomer.name}`);
    } else {
      // Trường hợp 2 (Phiếu thu ban đầu chưa chọn khách nào):
      // Đóng dropdown gợi ý và xóa từ khóa đang gõ dở, trả ô về trạng thái trống ban đầu.
      setIsChangingCustomer(false);
      setCustomerFocused(false);
      setCustomerQuery('');
      setSelectedCustomerId('');
    }
  }, [selectedCustomer]);

  // Click outside to cancel customer search/change
  useEffect(() => {
    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      if (
        searchContainerRef.current &&
        searchContainerRef.current.contains(event.target as Node)
      ) {
        return;
      }

      if (isChangingCustomer || isCustomerFocused || (!selectedCustomerId && customerQuery)) {
        handleCancelCustomerSearch();
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
    };
  }, [isChangingCustomer, isCustomerFocused, selectedCustomerId, customerQuery, handleCancelCustomerSearch]);

  const currentNumericAmount = Number(amount) || 0;
  const currentDebt = selectedCustomer?.debt || 0;

  // Debt ratio helper text (e.g. Thu hết 100% nợ)
  const ratioStatusText = useMemo(() => {
    if (!selectedCustomer || isChangingCustomer || currentDebt <= 0) return '';
    if (currentNumericAmount === currentDebt) return 'Thu hết 100% nợ';
    if (currentNumericAmount === Math.round(currentDebt * 0.5)) return 'Thu 50%';
    if (currentNumericAmount > currentDebt) return 'Thu vượt mức nợ';
    const pct = Math.round((currentNumericAmount / currentDebt) * 100);
    return `Thu ${pct}% nợ`;
  }, [selectedCustomer, isChangingCustomer, currentDebt, currentNumericAmount]);

  // Remaining debt & excess credit after collection
  const currentCredit = selectedCustomer?.credit || 0;
  const remainingDebt = Math.max(0, currentDebt - currentNumericAmount);
  const excessToCredit = Math.max(0, currentNumericAmount - currentDebt);
  const newCreditTotal = currentCredit + excessToCredit;

  const handleSubmit = async () => {
    if (isSavingRef.current) return;
    const numericAmount = Number(amount);
    if (!selectedCustomer || isChangingCustomer) {
      setErrorMessage('Chọn khách hàng cần lập phiếu thu.');
      return;
    }

    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setErrorMessage('Số tiền thu phải lớn hơn 0.');
      return;
    }

    if (isGuestCustomer(selectedCustomer)) {
      setErrorMessage('Khách hàng mới không thể lập phiếu thu công nợ.');
      return;
    }

    isSavingRef.current = true;
    setSaving(true);
    setErrorMessage('');
    const requestFingerprint = JSON.stringify([
      selectedCustomer.id,
      numericAmount,
      paymentMethod.trim(),
      note.trim()
    ]);
    if (!idempotencyKeyRef.current || lastSubmittedPayloadRef.current !== requestFingerprint) {
      idempotencyKeyRef.current = `pay_${selectedCustomer.id}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    }
    lastSubmittedPayloadRef.current = requestFingerprint;
    const idempotencyKey = idempotencyKeyRef.current;
    try {
      await onSubmit(selectedCustomer.id, numericAmount, paymentMethod, note, shouldPrint, idempotencyKey);
      idempotencyKeyRef.current = null;
      lastSubmittedPayloadRef.current = null;
      onClose();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Không thể lập phiếu thu.');
    } finally {
      isSavingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <div
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className={
        isMobile
          ? 'fixed inset-0 z-[120] flex items-center justify-center px-4 py-6 bg-black/45 backdrop-blur-[2px] overscroll-contain select-none text-[13px]'
          : 'fixed inset-0 z-[120] flex items-end sm:items-center justify-center bg-black/45 p-0 sm:p-3 backdrop-blur-sm overscroll-contain select-none text-[13px]'
      }
    >
      {/* =========================================================================
           MODAL LẬP PHIẾU THU TỐI GIẢN (IPADOS CLEAN — PHIEUTHU.HTML)
           ========================================================================= */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Lập phiếu thu"
        className={
          isMobile
            ? 'ios-mobile-sheet animate-spring-in w-full max-w-[360px] max-h-[78dvh] overflow-hidden flex flex-col'
            : 'ipados-flat-modal animate-spring-in w-full sm:max-w-[440px] rounded-t-[26px] sm:rounded-[22px] overflow-hidden flex flex-col shadow-2xl bg-white border-t sm:border border-[#E5E5EA] max-h-[88vh] sm:max-h-none'
        }
      >
        {/* 1. Header tinh gọn, tương phản cao */}
        <header className={isMobile ? 'px-4 py-3 bg-white/95 border-b border-black/[0.06] flex items-center justify-between shrink-0' : 'h-[52px] px-4 bg-white border-b border-[#E5E5EA] flex items-center justify-between shrink-0'}>
          <div>
            <h2 className={isMobile ? 'font-semibold text-[15px] text-[#1C1C1E] tracking-[-0.01em]' : 'font-bold text-[15px] text-[#1C1C1E] tracking-tight'}>Phiếu thu</h2>
            <div className={isMobile ? 'text-[11.5px] text-[#6E6E73]' : 'text-[11px] text-[#8E8E93]'}>{branchSubtitle}</div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            title="Đóng (Esc)"
            className={
              isMobile
                ? 'ios-press ios-hit-target w-7 h-7 rounded-full bg-black/[0.07] text-[#6E6E73] flex items-center justify-center cursor-pointer'
                : 'btn-press w-8 h-8 rounded-full bg-[#F2F2F7] hover:bg-[#E5E5EA] text-[#636366] flex items-center justify-center font-bold text-xs cursor-pointer min-h-[44px] min-w-[44px]'
            }
          >
            <FiX size={isMobile ? 15 : 16} aria-hidden="true" />
          </button>
        </header>

        {/* 2. Nội dung các trường dữ liệu */}
        <form
          id="payment-receipt-form"
          onSubmit={async (e) => {
            e.preventDefault();
            await handleSubmit();
          }}
          className="p-4 space-y-3.5 bg-white overflow-y-auto custom-scrollbar max-h-[calc(90vh-120px)]"
        >
          {errorMessage ? (
            <div className="p-2.5 rounded-[12px] bg-rose-50 border border-rose-200 text-[12px] font-semibold text-[#FF3B30]">
              {errorMessage}
            </div>
          ) : null}

          {/* THẺ KHÁCH HÀNG & CÔNG NỢ (TRẮNG & XÁM TRUNG TÍNH - PHIEUTHU.HTML) */}
          <div ref={searchContainerRef} className="space-y-1">
            {selectedCustomer && !isChangingCustomer ? (
              <div className="p-3 rounded-[14px] flat-inset flex items-center justify-between animate-spring-in">
                <div className="min-w-0 pr-2">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#8E8E93] block">
                      KHÁCH HÀNG
                    </span>
                    {selectedCustomer.active === false && (
                      <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                        Ngừng HĐ
                      </span>
                    )}
                  </div>
                  <div className="font-bold text-[14px] text-[#1C1C1E] truncate mt-0.5">
                    {selectedCustomer.name}
                  </div>
                  <div className="font-mono text-[11px] text-[#636366] flex items-center gap-2 mt-0.5">
                    <span>Mã: {selectedCustomer.code}</span>
                    {selectedCustomer.phone && <span>• {selectedCustomer.phone}</span>}
                    {!isCustomerFixed && (
                      <button
                        type="button"
                        onClick={startChangingCustomer}
                        className="text-[11px] font-semibold text-[#007AFF] hover:underline cursor-pointer ml-1"
                      >
                        (Đổi khách)
                      </button>
                    )}
                  </div>
                </div>

                <div className="text-right shrink-0 pl-3 border-l border-[#E5E5EA]">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#8E8E93] block">
                    NỢ HIỆN TẠI
                  </span>
                  <span className="font-extrabold text-[14px] text-[#FF3B30] tabular-nums mt-0.5 block">
                    {selectedCustomer.debt.toLocaleString('vi-VN')} ₫
                  </span>
                </div>
              </div>
            ) : null}

            {/* Ô TÌM KIẾM KHÁCH HÀNG (Hiển thị khi chưa chọn hoặc khi đổi khách) */}
            <div className={selectedCustomer && !isChangingCustomer ? 'sr-only' : 'relative'}>
              <FiSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8E8E93] pointer-events-none" size={15} />
              <input
                ref={customerInputRef}
                type="text"
                className="w-full h-[42px] rounded-[12px] bg-white border border-[#D1D1D6] focus:border-[#007AFF] focus:ring-1 focus:ring-[#007AFF] pl-9 pr-3 text-[13px] text-[#1C1C1E] outline-none transition-all"
                value={customerQuery}
                placeholder="Tìm theo tên, mã khách hoặc số điện thoại"
                onChange={(event) => {
                  setCustomerQuery(event.target.value);
                  setCustomerFocused(true);
                }}
                onFocus={() => {
                  if (blurTimerRef.current) {
                    clearTimeout(blurTimerRef.current);
                  }
                  setCustomerFocused(true);
                }}
                onBlur={(e) => {
                  if (searchContainerRef.current?.contains(e.relatedTarget as Node)) {
                    return;
                  }
                  blurTimerRef.current = window.setTimeout(() => {
                    if (isChangingCustomer || isCustomerFocused || (!selectedCustomerId && customerQuery)) {
                      handleCancelCustomerSearch();
                    }
                  }, 150);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    event.preventDefault();
                    event.stopPropagation();
                    handleCancelCustomerSearch();
                  } else if (event.key === 'Enter') {
                    if (customerSuggestions.length > 0) {
                      event.preventDefault();
                      selectCustomer(customerSuggestions[0]);
                    }
                  }
                }}
              />

              {isCustomerFocused ? (
                customerSuggestions.length > 0 ? (
                  <div className="absolute left-0 right-0 top-[calc(100%+4px)] z-[130] max-h-60 overflow-y-auto rounded-[14px] border border-[#E5E5EA] bg-white shadow-xl custom-scrollbar">
                    {customerSuggestions.map((customer) => (
                      <button
                        key={customer.id}
                        type="button"
                        className="flex w-full items-center justify-between gap-3 border-b border-[#E5E5EA] px-3.5 py-2.5 text-left last:border-b-0 hover:bg-[#F2F2F7] transition-colors cursor-pointer"
                        onClick={() => selectCustomer(customer)}
                        onMouseDown={(event) => {
                          event.preventDefault();
                          selectCustomer(customer);
                        }}
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-[13px] font-bold text-[#1C1C1E]">
                            {customer.name}
                            {customer.active === false && (
                              <span className="ml-2 rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                                Ngừng HĐ
                              </span>
                            )}
                          </span>
                          <span className="block text-[11px] text-[#8E8E93] font-mono">
                            {customer.code}
                            {customer.phone ? ` • ${customer.phone}` : ''}
                          </span>
                        </span>
                        <span className="shrink-0 text-[13px] font-bold text-[#FF3B30] tabular-nums">
                          {customer.debt.toLocaleString('vi-VN')} ₫
                        </span>
                      </button>
                    ))}
                  </div>
                ) : customerQuery.trim() ? (
                  <div className="absolute left-0 right-0 top-[calc(100%+4px)] z-[130] p-3 rounded-[14px] border border-[#E5E5EA] bg-white shadow-xl text-center text-[12px] text-[#8E8E93]">
                    Không tìm thấy khách hàng phù hợp
                  </div>
                ) : null
              ) : null}
            </div>
          </div>

          {/* Ô NHẬP SỐ TIỀN THU (CHỮ SỐ TO RÕ, ĐƠN SẮC) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between pl-0.5">
              <label htmlFor="collectAmountInput" className="text-[11px] font-bold uppercase tracking-wider text-[#8E8E93]">
                SỐ TIỀN THU (₫) <span className="text-[#FF3B30]">*</span>
              </label>
              {ratioStatusText && (
                <span className="text-[11px] text-[#636366] font-medium" id="ratioStatusText">
                  {ratioStatusText}
                </span>
              )}
            </div>

            {/* Input viền sắc nét, không đổ bóng mờ sặc sỡ */}
            <div className="h-[46px] px-3.5 rounded-[12px] bg-white border border-[#D1D1D6] focus-within:border-[#007AFF] focus-within:ring-1 focus-within:ring-[#007AFF] transition-all flex items-center justify-between">
              <input
                ref={amountInputRef}
                type="text"
                id="collectAmountInput"
                inputMode="numeric"
                value={formatMoneyInput(amount)}
                onFocus={(e) => e.target.select()}
                onChange={(event) => {
                  const digits = event.target.value.replace(/[^\d]/g, '');
                  setAmount(digits);
                }}
                className={`w-full bg-transparent font-bold text-[22px] sm:text-[20px] text-[#007AFF] sm:text-[#1C1C1E] tabular-nums focus:outline-none ${isMobile ? 'ios-hero-amount-input' : ''}`}
              />
              <span className="text-[13px] font-bold text-[#8E8E93] ml-2 shrink-0">₫</span>
            </div>
          </div>

          {/* PHƯƠNG THỨC THANH TOÁN (SEGMENTED CONTROL PHẲNG) */}
          <div className="space-y-1.5">
            <label className={`text-[11px] font-bold uppercase tracking-wider ${isMobile ? 'text-[#6E6E73]' : 'text-[#8E8E93]'} pl-0.5 block`}>
              PHƯƠNG THỨC THANH TOÁN
            </label>

            <div className="grid grid-cols-3 gap-1 p-1 rounded-[11px] bg-[#E5E5EA] text-[12px] font-semibold">
              {[
                { key: 'Tiền mặt', label: 'Tiền mặt' },
                { key: 'Chuyển khoản', label: 'Chuyển khoản' },
                { key: 'Thẻ', label: 'Quẹt thẻ' }
              ].map((m) => {
                const isSelected = paymentMethod === m.key;
                return (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => setPaymentMethod(m.key)}
                    className={`btn-press ${isMobile ? 'h-9' : 'h-[30px]'} rounded-[8px] transition flex items-center justify-center cursor-pointer ${
                      isSelected
                        ? 'bg-white text-[#1C1C1E] shadow-sm font-bold'
                        : 'text-[#636366] hover:text-[#1C1C1E]'
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* GHI CHÚ PHIẾU THU */}
          <div className="space-y-1">
            <label htmlFor="receiptNote" className={`text-[11px] font-bold uppercase tracking-wider ${isMobile ? 'text-[#6E6E73]' : 'text-[#8E8E93]'} pl-0.5 block`}>
              GHI CHÚ THU NỢ
            </label>
            <textarea
              id="receiptNote"
              rows={2}
              placeholder="Nhập ghi chú thu tiền, mã giao dịch..."
              value={note}
              onChange={(event) => setNote(event.target.value)}
              className="w-full p-2.5 rounded-[12px] bg-white border border-[#D1D1D6] text-[13px] text-[#1C1C1E] focus:outline-none focus:border-[#007AFF] resize-none leading-relaxed"
            />
          </div>

          {/* DÒNG ĐỐI SOÁT CÔNG NỢ TỔNG KẾT */}
          <div className="p-2.5 rounded-[12px] flat-inset space-y-1 text-[12px]">
            <div className="flex items-center justify-between">
              <span className="text-[#636366]">
                {excessToCredit > 0 ? 'Dư có mới sau thu:' : 'Dư nợ còn lại sau thu:'}
              </span>
              {selectedCustomer && !isChangingCustomer ? (
                excessToCredit > 0 ? (
                  <span
                    data-testid="payment-receipt-new-credit"
                    className={`font-bold tabular-nums text-[14px] ${isMobile ? 'text-[#248A3D]' : 'text-[#34C759]'}`}
                  >
                    +{excessToCredit.toLocaleString('vi-VN')} ₫ (Dư có: {newCreditTotal.toLocaleString('vi-VN')} ₫)
                  </span>
                ) : remainingDebt === 0 ? (
                  <span className={`font-bold tabular-nums text-[14px] ${isMobile ? 'text-[#248A3D]' : 'text-[#34C759]'}`}>
                    0 ₫ (Hết nợ)
                  </span>
                ) : (
                  <span className={`font-bold tabular-nums text-[14px] ${isMobile ? 'text-[#D70015]' : 'text-[#FF3B30]'}`}>
                    {remainingDebt.toLocaleString('vi-VN')} ₫
                  </span>
                )
              ) : (
                <span className="font-bold tabular-nums text-[14px] text-[#8E8E93]">--</span>
              )}
            </div>
          </div>
        </form>

        {/* 3. Chân trang (Footer) */}
        <footer className="p-3.5 bg-[#F9F9FB] border-t border-[#E5E5EA] flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {/* Tùy chọn In phiếu thu */}
          <label htmlFor="autoPrintCheckbox" className="flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              id="autoPrintCheckbox"
              checked={shouldPrint}
              onChange={(e) => setShouldPrint(e.target.checked)}
              className="ios-checkbox"
            />
            <span className="text-[12px] text-[#1C1C1E] font-medium">In phiếu thu sau khi lưu</span>
          </label>

          {/* Cặp nút Hủy & Lưu đơn sắc */}
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={onClose}
              className="btn-press flex-1 sm:flex-none h-11 sm:h-[34px] min-h-[44px] px-3.5 rounded-xl sm:rounded-[10px] bg-white border border-[#D1D1D6] hover:bg-[#F2F2F7] active:bg-[#E5E5EA] text-[#1C1C1E] font-medium text-[13px] sm:text-[13px] cursor-pointer flex items-center justify-center"
            >
              Hủy
            </button>
            <button
              type="submit"
              form="payment-receipt-form"
              disabled={isSaving}
              className="btn-press flex-1 sm:flex-none h-11 sm:h-[34px] min-h-[44px] px-5 rounded-xl sm:rounded-[10px] bg-[#007AFF] hover:bg-[#0056B3] active:bg-blue-700 text-white font-bold text-[14px] sm:text-[13px] cursor-pointer disabled:opacity-50 shadow-sm shadow-blue-500/20 flex items-center justify-center"
            >
              {isSaving ? 'Đang lưu...' : 'Lưu phiếu thu'}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
