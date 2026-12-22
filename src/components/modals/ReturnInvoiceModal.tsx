import React, { useMemo, useState, useRef, useEffect, useCallback } from 'react';
import {
  FiSearch,
  FiX,
  FiRotateCcw,
  FiChevronDown,
  FiChevronUp
} from 'react-icons/fi';
import { formatCurrency } from '../../lib/format';
import { normalizeSearchText } from '../../lib/text';
import { generateClientToken } from '../../lib/api';
import type { ReturnInvoice } from '../../types/sales';
import { useIsMobile } from '../../hooks/useIsMobile';

export type ReturnInvoiceModalProps = {
  invoices: ReturnInvoice[];
  onClose: () => void;
  onQuickReturn: (clientToken?: string) => void;
  onSelectInvoice: (invoice: ReturnInvoice, clientToken?: string) => void;
  isLoading?: boolean;
};

const pageSize = 7;

type InvoiceSearchCache = {
  haystack: string;
  code: string;
  customer: string;
  product: string;
};

const invoiceSearchCache = new WeakMap<ReturnInvoice, InvoiceSearchCache>();

function getInvoiceSearchData(invoice: ReturnInvoice): InvoiceSearchCache {
  let cached = invoiceSearchCache.get(invoice);
  if (!cached) {
    const code = normalizeSearchText(invoice.code || '');
    const customer = normalizeSearchText(invoice.customer || '');
    const staff = normalizeSearchText(invoice.staff || '');
    const itemText = invoice.items && invoice.items.length > 0
      ? invoice.items.map((i) => `${i.code ?? ''} ${i.name ?? ''} ${i.barcode ?? ''}`).join(' ')
      : '';
    const product = normalizeSearchText(itemText);
    const haystack = `${code} ${customer} ${staff} ${product}`;
    cached = { haystack, code, customer, product };
    invoiceSearchCache.set(invoice, cached);
  }
  return cached;
}

function parseInvoiceTime(rawTime: string): { time: string; date: string; full: string } {
  if (!rawTime) return { time: '', date: '', full: '' };
  try {
    const d = new Date(rawTime);
    if (isNaN(d.getTime())) {
      const parts = rawTime.split(' ');
      return { time: parts[1] || rawTime, date: parts[0] || '', full: rawTime };
    }
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year = d.getFullYear();
    const hours = String(d.getHours()).padStart(2, '0');
    const minutes = String(d.getMinutes()).padStart(2, '0');
    return {
      time: `${hours}:${minutes}`,
      date: `${day}/${month}/${year}`,
      full: `${day}/${month}/${year} ${hours}:${minutes}`
    };
  } catch {
    return { time: rawTime, date: '', full: rawTime };
  }
}

export const ReturnInvoiceModal = React.memo(function ReturnInvoiceModal({
  invoices = [],
  onClose,
  onQuickReturn,
  onSelectInvoice,
  isLoading = false
}: ReturnInvoiceModalProps) {
  const isMobile = useIsMobile(1024);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [filters, setFilters] = useState({
    code: '',
    customer: '',
    product: '',
    quickSearch: '',
    status: 'all' as 'all' | 'available' | 'returned'
  });
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [page, setPage] = useState(1);
  const searchContainerRef = useRef<HTMLDivElement>(null);

  // Body scroll locking and Escape key handling
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, []);

  // Close suggestions when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (searchContainerRef.current && !searchContainerRef.current.contains(event.target as Node)) {
        setShowSuggestions(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const filteredInvoices = useMemo(() => {
    const rawCode = filters.code.trim();
    const rawCustomer = filters.customer.trim();
    const rawProduct = filters.product.trim();
    const rawQuick = filters.quickSearch.trim();
    const status = filters.status;

    const hasNoSearchQuery = !rawCode && !rawCustomer && !rawProduct && !rawQuick;

    if (hasNoSearchQuery) {
      if (status === 'all') return invoices;
      if (status === 'available') return invoices.filter((inv) => !inv.isFullyReturned);
      if (status === 'returned') return invoices.filter((inv) => inv.isFullyReturned);
    }

    const code = rawCode ? normalizeSearchText(rawCode) : '';
    const customer = rawCustomer ? normalizeSearchText(rawCustomer) : '';
    const product = rawProduct ? normalizeSearchText(rawProduct) : '';
    const quick = rawQuick ? normalizeSearchText(rawQuick) : '';

    return invoices.filter((invoice) => {
      if (status === 'available' && invoice.isFullyReturned) return false;
      if (status === 'returned' && !invoice.isFullyReturned) return false;

      const data = getInvoiceSearchData(invoice);

      if (code && !data.haystack.includes(code)) return false;
      if (customer && !data.haystack.includes(customer)) return false;
      if (product && !data.product.includes(product)) return false;
      if (quick && !data.haystack.includes(quick)) return false;

      return true;
    });
  }, [filters, invoices]);

  // Suggestions for rapid auto-completion when typing in quick search
  const suggestions = useMemo(() => {
    const rawQ = filters.quickSearch.trim();
    if (!rawQ) return [];
    const q = normalizeSearchText(rawQ);
    const results: ReturnInvoice[] = [];
    for (const inv of invoices) {
      const data = getInvoiceSearchData(inv);
      if (data.haystack.includes(q)) {
        results.push(inv);
        if (results.length >= 5) break;
      }
    }
    return results;
  }, [filters.quickSearch, invoices]);

  const totalPages = Math.max(1, Math.ceil(filteredInvoices.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedInvoices = filteredInvoices.slice((safePage - 1) * pageSize, safePage * pageSize);
  const start = filteredInvoices.length === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const end = Math.min(safePage * pageSize, filteredInvoices.length);

  const updateFilter = useCallback((key: keyof typeof filters, value: string) => {
    setFilters((current) => ({ ...current, [key]: value }));
    setPage(1);
  }, []);

  const [mobileVisibleCount, setMobileVisibleCount] = useState(50);

  const resetAllFilters = useCallback(() => {
    setFilters({
      code: '',
      customer: '',
      product: '',
      quickSearch: '',
      status: 'all'
    });
    setPage(1);
    setMobileVisibleCount(50);
  }, []);

  const handleQuickReturnClick = useCallback(() => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    const token = generateClientToken('quick_return');
    const result = onQuickReturn.length > 0
      ? onQuickReturn(token)
      : (onQuickReturn as () => void | Promise<void>)();
    Promise.resolve(result)
      .catch(() => {
        // Parent handles user-facing error notification
      })
      .finally(() => {
        setIsSubmitting(false);
      });
  }, [isSubmitting, onQuickReturn]);

  const handleSelectInvoiceClick = useCallback((invoice: ReturnInvoice) => {
    if (isSubmitting || invoice.isFullyReturned) return;
    setIsSubmitting(true);
    const token = generateClientToken(`return_${invoice.id}`);
    const result = onSelectInvoice.length > 1
      ? onSelectInvoice(invoice, token)
      : (onSelectInvoice as (inv: ReturnInvoice) => void | Promise<void>)(invoice);
    Promise.resolve(result)
      .catch(() => {
        // Parent handles user-facing error notification
      })
      .finally(() => {
        setIsSubmitting(false);
      });
  }, [isSubmitting, onSelectInvoice]);

  const activeAdvancedFilterCount = [filters.code, filters.customer, filters.product].filter(Boolean).length;

  return (
    <div
      className={
        isMobile
          ? 'fixed inset-0 z-[120] flex items-center justify-center bg-black/45 backdrop-blur-[2px] px-4 py-6 overscroll-contain select-none text-[13px]'
          : 'fixed inset-0 z-[120] flex items-center justify-center bg-black/50 p-2 sm:p-4 overscroll-contain select-none text-[13px]'
      }
      onClick={onClose}
      role="presentation"
    >
      <div
        className={
          isMobile
            ? 'animate-spring-in ios-mobile-dialog w-full max-w-[370px] max-h-[78dvh] overflow-hidden flex flex-col'
            : 'animate-modal-smooth-in ipados-sheet w-full max-w-5xl h-[82vh] max-h-[760px] rounded-[28px] overflow-hidden flex flex-col shadow-2xl bg-white border border-black/[0.08]'
        }
        style={{ contain: 'paint', willChange: 'opacity, transform' }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Chọn hóa đơn trả hàng"
      >
        {/* =========================================================================
             1. NAVIGATION BAR TRÊN CÙNG (iPADOS 18 FORM SHEET HEADER)
             ========================================================================= */}
        <header
          className={
            isMobile
              ? 'h-[48px] px-3.5 bg-white/95 border-b border-black/[0.06] flex items-center justify-between shrink-0'
              : 'h-[58px] px-5 bg-white/90 border-b border-black/[0.06] flex items-center justify-between shrink-0'
          }
        >
          <div className={`flex items-center ${isMobile ? 'gap-2' : 'gap-2.5'} min-w-0`}>
            <span
              className={
                isMobile
                  ? 'w-7 h-7 rounded-[8px] bg-[#FF3B30]/10 text-[#D70015] flex items-center justify-center shrink-0'
                  : 'w-8 h-8 rounded-[10px] bg-rose-500/10 text-[#FF3B30] flex items-center justify-center font-bold text-sm shrink-0'
              }
            >
              <FiRotateCcw size={isMobile ? 14 : 16} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2
                className={
                  isMobile
                    ? 'font-semibold text-[15px] text-[#1C1C1E] tracking-[-0.01em] leading-snug truncate'
                    : 'font-bold text-[16px] text-[#1C1C1E] tracking-tight leading-snug truncate'
                }
              >
                Chọn hóa đơn trả hàng
              </h2>
            </div>
          </div>

          {/* Nút Đóng */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng"
              title="Đóng (Esc)"
              className={
                isMobile
                  ? 'ios-press -mr-2 flex min-h-[44px] min-w-[44px] items-center justify-center cursor-pointer'
                  : 'ios-press w-9 h-9 rounded-full bg-[#767680]/[0.1] hover:bg-[#767680]/[0.18] text-[#1C1C1E] flex items-center justify-center font-bold text-sm ml-1 cursor-pointer min-h-[44px] min-w-[44px]'
              }
            >
              {isMobile ? (
                <span className="w-7 h-7 rounded-full bg-black/[0.07] text-[#6E6E73] flex items-center justify-center">
                  <FiX size={15} aria-hidden="true" />
                </span>
              ) : (
                <FiX size={16} aria-hidden="true" />
              )}
            </button>
          </div>
        </header>

        {/* =========================================================================
             2. NỘI DUNG CHÍNH (CHIA 2 CỘT TRÊN DESKTOP, CARDS TRÊN MOBILE)
             ========================================================================= */}
        {isMobile ? (
          /* ==================== MOBILE CARD VIEW ==================== */
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden gap-2 p-2.5 bg-[#F2F2F7]">
            {/* Top Search & Filter Bar */}
            <div className="ios-mobile-card shrink-0 space-y-2 p-2.5">
              <div ref={searchContainerRef} className="relative">
                <div className="relative flex items-center">
                  <FiSearch className="absolute left-3 text-[#6E6E73] pointer-events-none" size={15} aria-hidden="true" />
                  <input
                    type="text"
                    value={filters.quickSearch}
                    onChange={(e) => {
                      updateFilter('quickSearch', e.target.value);
                      setShowSuggestions(true);
                    }}
                    onFocus={() => setShowSuggestions(true)}
                    placeholder="Tìm mã HĐ, khách hàng, sản phẩm..."
                    className="h-10 w-full rounded-[10px] border border-transparent bg-[#F2F2F7] pl-9 pr-8 text-base text-[#1C1C1E] placeholder:text-[#6E6E73] outline-none transition focus:border-[#007AFF] focus:bg-white"
                  />
                  {filters.quickSearch ? (
                    <button
                      type="button"
                      onClick={() => {
                        updateFilter('quickSearch', '');
                        setShowSuggestions(false);
                      }}
                      className="absolute right-2.5 p-1 text-slate-400 hover:text-slate-600 rounded-full active:bg-slate-200"
                      aria-label="Xóa tìm kiếm"
                    >
                      <FiX size={16} />
                    </button>
                  ) : null}
                </div>

                {/* Suggestions Popup Panel */}
                {showSuggestions && suggestions.length > 0 && (
                  <div className="absolute left-0 right-0 top-full mt-1.5 z-50 max-h-72 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-2 shadow-xl overscroll-contain">
                    <div className="flex items-center justify-between px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100">
                      <span>Gợi ý hóa đơn phù hợp ({suggestions.length})</span>
                      <button
                        type="button"
                        onClick={() => setShowSuggestions(false)}
                        className="text-slate-400 hover:text-slate-600 text-xs"
                      >
                        Đóng
                      </button>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {suggestions.map((inv) => (
                        <div
                          key={inv.id}
                          className="flex items-center justify-between gap-2.5 p-2.5 transition active:bg-slate-50 rounded-xl cursor-pointer"
                          onClick={() => {
                            setShowSuggestions(false);
                            if (!inv.isFullyReturned) {
                              handleSelectInvoiceClick(inv);
                            } else {
                              updateFilter('quickSearch', inv.code);
                            }
                          }}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono font-bold text-[#007AFF] text-[14px]">{inv.code}</span>
                              {inv.isFullyReturned ? (
                                <span className="rounded-md bg-black/[0.06] text-[#6E6E73] text-[11px] font-semibold px-1.5 py-0.5">
                                  Đã trả hết
                                </span>
                              ) : (
                                <span className="rounded-md bg-[#34C759]/[0.14] text-[#248A3D] text-[11px] font-semibold px-1.5 py-0.5">
                                  Có thể trả
                                </span>
                              )}
                            </div>
                            <div className="text-[13px] font-semibold text-slate-800 truncate mt-0.5">
                              {inv.customer}
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono">
                              {parseInvoiceTime(inv.time).full} • NV: {inv.staff}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="font-mono font-bold text-slate-900 text-[14px]">
                              {formatCurrency(inv.total)}
                            </div>
                            {!inv.isFullyReturned ? (
                              <span className="inline-block mt-1 text-[11px] font-bold text-[#007AFF] bg-blue-50 px-2 py-0.5 rounded">
                                Chạm để chọn
                              </span>
                            ) : null}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Status Filter Pills & Advanced Toggle — Zero Horizontal Scroll */}
              <div className="flex items-center justify-between gap-1.5 pt-0.5 flex-wrap">
                <div className="flex items-center gap-1 flex-1 min-w-0">
                  {[
                    { key: 'all' as const, label: 'Tất cả' },
                    { key: 'available' as const, label: 'Có thể trả' },
                    { key: 'returned' as const, label: 'Đã trả hết' }
                  ].map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      aria-label={`Lọc ${item.label.toLowerCase()}`}
                      onClick={() => updateFilter('status', item.key)}
                      className={`flex-1 rounded-[9px] px-2 py-1.5 text-[11.5px] font-semibold transition text-center truncate min-h-[34px] cursor-pointer ${
                        filters.status === item.key
                          ? 'bg-[#007AFF] text-white shadow-sm'
                          : 'bg-[#F2F2F7] text-[#6E6E73] active:bg-black/[0.1]'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setShowAdvancedFilters((prev) => !prev)}
                  className={`flex items-center gap-1 rounded-[9px] px-2.5 py-1.5 text-[11.5px] font-semibold transition min-h-[34px] shrink-0 border cursor-pointer ${
                    showAdvancedFilters || activeAdvancedFilterCount > 0
                      ? 'border-[#007AFF] bg-[#007AFF]/10 text-[#007AFF]'
                      : 'border-black/[0.08] bg-white text-[#6E6E73]'
                  }`}
                >
                  <span>Lọc sâu</span>
                  {activeAdvancedFilterCount > 0 && (
                    <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#007AFF] text-[10px] font-bold text-white">
                      {activeAdvancedFilterCount}
                    </span>
                  )}
                  {showAdvancedFilters ? <FiChevronUp size={12} /> : <FiChevronDown size={12} />}
                </button>
              </div>

              {/* Expandable Advanced 3-Field Filter Form */}
              <div className={showAdvancedFilters ? 'pt-2 border-t border-slate-100 space-y-2.5' : 'hidden'}>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-600">Theo mã hóa đơn</label>
                  <input
                    type="text"
                    className="h-10 w-full rounded-lg border border-slate-300 px-3 text-base md:text-sm text-slate-800 outline-none transition focus:border-[#007AFF] bg-white"
                    placeholder="Theo mã hóa đơn"
                    value={filters.code}
                    onChange={(e) => updateFilter('code', e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-600">Theo khách hàng hoặc ĐT</label>
                  <input
                    type="text"
                    className="h-10 w-full rounded-lg border border-slate-300 px-3 text-base md:text-sm text-slate-800 outline-none transition focus:border-[#007AFF] bg-white"
                    placeholder="Theo khách hàng hoặc ĐT"
                    value={filters.customer}
                    onChange={(e) => updateFilter('customer', e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-600">Theo mã/tên hàng</label>
                  <input
                    type="text"
                    className="h-10 w-full rounded-lg border border-slate-300 px-3 text-base md:text-sm text-slate-800 outline-none transition focus:border-[#007AFF] bg-white"
                    placeholder="Theo mã/tên hàng"
                    value={filters.product}
                    onChange={(e) => updateFilter('product', e.target.value)}
                  />
                </div>
                {activeAdvancedFilterCount > 0 && (
                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setFilters((prev) => ({ ...prev, code: '', customer: '', product: '' }));
                        setPage(1);
                      }}
                      className="text-xs font-bold text-rose-600 hover:text-rose-700"
                    >
                      Xóa lọc chi tiết
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Cards List / Loading / Empty State */}
            <div className="custom-scrollbar flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-2.5 pr-0.5 [-webkit-overflow-scrolling:touch] touch-pan-y">
              {isLoading && (
                <div className="space-y-2.5">
                  {[1, 2, 3].map((n) => (
                    <div key={n} className="animate-pulse rounded-2xl border border-slate-200 bg-white p-3.5 space-y-3">
                      <div className="flex justify-between items-center">
                        <div className="h-5 w-24 bg-slate-200 rounded" />
                        <div className="h-4 w-28 bg-slate-200 rounded" />
                      </div>
                      <div className="h-4 w-40 bg-slate-200 rounded" />
                      <div className="flex justify-between items-center pt-2">
                        <div className="h-6 w-28 bg-slate-200 rounded" />
                        <div className="h-10 w-20 bg-slate-200 rounded-xl" />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {!isLoading && filteredInvoices.length > 0 && (
                filteredInvoices.slice(0, mobileVisibleCount).map((invoice) => (
                  <div
                    key={invoice.id}
                    className={`rounded-2xl border p-3.5 transition shadow-sm space-y-3 ${
                      invoice.isFullyReturned
                        ? 'border-slate-200 bg-slate-50/70 opacity-80'
                        : 'border-slate-200 bg-white hover:border-blue-300 active:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-[#007AFF] text-[15px]">
                          {invoice.code}
                        </span>
                        {invoice.isFullyReturned ? (
                          <span className="rounded-md bg-slate-200 px-2 py-0.5 text-xs font-semibold text-slate-600">
                            Đã trả hết
                          </span>
                        ) : (
                          <span className="rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200/70 px-2 py-0.5 text-xs font-semibold">
                            Có thể trả
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-xs text-slate-500 shrink-0">
                        {parseInvoiceTime(invoice.time).full}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center gap-1.5 text-slate-900 font-semibold text-[15px]">
                        
                        <span className="truncate">{invoice.customer}</span>
                      </div>
                      <div className="text-[12px] text-[#6E6E73] font-medium">
                        Thu ngân: <span className="text-[#1C1C1E] font-semibold">{invoice.staff}</span>
                      </div>
                    </div>

                    {invoice.items && invoice.items.length > 0 ? (
                      <div className="rounded-lg bg-slate-50 border border-slate-100 p-2 text-xs text-slate-600 space-y-0.5">
                        <div className="font-medium text-slate-700">
                          {invoice.items.length} mặt hàng trong hóa đơn:
                        </div>
                        <div className="text-slate-500 truncate">
                          {invoice.items.slice(0, 3).map((it) => it.name || it.code).filter(Boolean).join(', ')}
                          {invoice.items.length > 3 ? ` (+${invoice.items.length - 3} món khác)` : ''}
                        </div>
                      </div>
                    ) : null}

                    <div className="flex items-center justify-between gap-3 pt-1 border-t border-slate-100">
                      <div>
                        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          Tổng cộng
                        </div>
                        <div className="font-mono font-extrabold text-slate-900 text-lg tabular-nums">
                          {formatCurrency(invoice.total)}
                        </div>
                      </div>
                      <div className="shrink-0">
                        <button
                          type="button"
                          disabled={invoice.isFullyReturned || isSubmitting}
                          className="h-11 min-w-[100px] px-5 rounded-xl border border-slate-300 bg-white text-sm font-bold text-slate-700 shadow-sm transition hover:bg-slate-50 active:bg-slate-100 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400 disabled:border-slate-200 cursor-pointer flex items-center justify-center gap-1.5 min-h-[44px]"
                          onClick={() => handleSelectInvoiceClick(invoice)}
                        >
                          {invoice.isFullyReturned ? 'Đã trả hết' : isSubmitting ? 'Đang chọn...' : 'Chọn'}
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}

              {!isLoading && filteredInvoices.length > mobileVisibleCount && (
                <div className="py-2 text-center">
                  <button
                    type="button"
                    onClick={() => setMobileVisibleCount((c) => c + 50)}
                    className="ios-press px-4 py-2 rounded-xl bg-[#007AFF]/10 text-[#007AFF] font-semibold text-xs cursor-pointer"
                  >
                    Xem thêm ({filteredInvoices.length - mobileVisibleCount} hóa đơn còn lại)
                  </button>
                </div>
              )}

              {!isLoading && filteredInvoices.length > 0 && filteredInvoices.length <= mobileVisibleCount && (
                <div className="py-2.5 text-center text-xs font-semibold text-slate-400">
                  Đã hiển thị toàn bộ {filteredInvoices.length} hóa đơn phù hợp
                </div>
              )}

              {!isLoading && filteredInvoices.length === 0 && (
                <div className="flex flex-col items-center justify-center p-8 text-center bg-white rounded-2xl border border-slate-200 my-2">
                  <div className="flex h-14 w-14 items-center justify-center rounded-full bg-slate-100 text-slate-400 mb-3">
                    <FiSearch size={24} />
                  </div>
                  <h4 className="text-base font-bold text-slate-800">Không tìm thấy hóa đơn</h4>
                  <p className="mt-1 text-xs text-slate-500 max-w-xs leading-relaxed">
                    Không có hóa đơn nào phù hợp với bộ lọc hiện tại. Thử xóa bộ lọc hoặc tìm với từ khóa khác.
                  </p>
                  <button
                    type="button"
                    onClick={resetAllFilters}
                    className="mt-4 h-10 rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-700 shadow-sm hover:bg-slate-50 active:bg-slate-100 cursor-pointer min-h-[40px]"
                  >
                    Xóa bộ lọc
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : (
          /* ==================== DESKTOP 2-COLUMN VIEW (TRANHANH.HTML) ==================== */
          <div className="flex-1 flex flex-row min-h-0 overflow-hidden">
            {/* CỘT TRÁI (270px): KHỐI TÌM KIẾM APPLE INSET (KHÔNG HƯỚNG DẪN / GHI CHÚ) */}
            <aside className="w-[270px] p-4 bg-[#F9F9FB] border-r border-black/[0.06] flex flex-col justify-between shrink-0 overflow-y-auto custom-scrollbar">
              <div className="space-y-3.5">
                <div className="flex items-center justify-between pb-1 border-b border-black/[0.05]">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#8E8E93]">
                    BỘ LỌC TÌM KIẾM
                  </span>
                  <button
                    type="button"
                    onClick={resetAllFilters}
                    className="text-[12px] font-semibold text-[#007AFF] hover:underline cursor-pointer"
                  >
                    Đặt lại
                  </button>
                </div>

                {/* 1. Theo mã hóa đơn */}
                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-[#636366] pl-0.5">
                    Theo mã hóa đơn
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      id="searchInvoiceCode"
                      value={filters.code}
                      onChange={(e) => updateFilter('code', e.target.value)}
                      placeholder="Theo mã hóa đơn"
                      className="w-full h-9 pl-8 pr-3 text-base md:text-sm bg-white border border-black/[0.08] focus:border-[#007AFF] rounded-[10px] text-[#1C1C1E] placeholder:text-[#8E8E93] focus:outline-none transition-all shadow-sm"
                    />
                    
                  </div>
                </div>

                {/* 2. Theo khách hàng hoặc SĐT */}
                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-[#636366] pl-0.5">
                    Theo khách hàng hoặc ĐT
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      id="searchCustomer"
                      value={filters.customer}
                      onChange={(e) => updateFilter('customer', e.target.value)}
                      placeholder="Theo khách hàng hoặc ĐT"
                      className="w-full h-9 pl-8 pr-3 text-base md:text-sm bg-white border border-black/[0.08] focus:border-[#007AFF] rounded-[10px] text-[#1C1C1E] placeholder:text-[#8E8E93] focus:outline-none transition-all shadow-sm"
                    />
                    
                  </div>
                </div>

                {/* 3. Theo mã/tên hàng */}
                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-[#636366] pl-0.5">
                    Theo mã / tên mặt hàng
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      id="searchProduct"
                      value={filters.product}
                      onChange={(e) => updateFilter('product', e.target.value)}
                      placeholder="Theo mã/tên hàng"
                      className="w-full h-9 pl-8 pr-3 text-base md:text-sm bg-white border border-black/[0.08] focus:border-[#007AFF] rounded-[10px] text-[#1C1C1E] placeholder:text-[#8E8E93] focus:outline-none transition-all shadow-sm"
                    />
                    
                  </div>
                </div>

                {/* 4. Trạng thái hóa đơn */}
                <div className="space-y-1 pt-1">
                  <label className="block text-[11px] font-semibold text-[#636366] pl-0.5">
                    Trạng thái
                  </label>
                  <div className="grid grid-cols-3 gap-1">
                    {[
                      { key: 'all' as const, label: 'Tất cả' },
                      { key: 'available' as const, label: 'Có thể trả' },
                      { key: 'returned' as const, label: 'Đã trả hết' }
                    ].map((item) => (
                      <button
                        key={item.key}
                        type="button"
                        aria-label={`Lọc ${item.label.toLowerCase()}`}
                        onClick={() => updateFilter('status', item.key)}
                        className={`py-1.5 px-1 rounded-[8px] text-[11px] font-bold text-center transition cursor-pointer ${
                          filters.status === item.key
                            ? 'bg-[#007AFF] text-white shadow-sm'
                            : 'bg-black/[0.04] text-[#636366] hover:bg-black/[0.08]'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </aside>

            {/* CỘT PHẢI: BẢNG HÓA ĐƠN BÁN HÀNG (KHÔNG THANH CUỘN NGANG) */}
            <section className="flex-1 flex flex-col min-h-0 bg-white overflow-hidden">
              <div className="flex-1 overflow-y-auto overflow-x-hidden custom-scrollbar">
                <table className="w-full border-collapse text-left table-fixed">
                  <thead className="bg-[#F7F7FA]/95 sticky top-0 z-10 border-b border-black/[0.06] text-[11px] font-bold uppercase tracking-wider text-[#636366]">
                    <tr>
                      <th className="py-3 px-4 w-[20%]">MÃ HÓA ĐƠN</th>
                      <th className="py-3 px-3 w-[16%]">THỜI GIAN</th>
                      <th className="py-3 px-3 w-[32%]">KHÁCH HÀNG</th>
                      <th className="py-3 px-3 w-[20%] text-right whitespace-nowrap">TỔNG CỘNG</th>
                      <th className="py-3 pr-4 pl-2 w-[88px] text-center whitespace-nowrap">THAO TÁC</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.05] text-[13px]">
                    {pagedInvoices.map((invoice) => {
                      const t = parseInvoiceTime(invoice.time);
                      return (
                        <tr
                          key={invoice.id}
                          onClick={() => handleSelectInvoiceClick(invoice)}
                          className="hover:bg-blue-50/40 transition-colors cursor-pointer group"
                        >
                          <td className="py-3 px-4 font-mono font-bold text-[#007AFF] truncate">
                            {invoice.code}
                          </td>

                          <td className="py-3 px-3">
                            <div className="num-display font-semibold text-[#1C1C1E] text-[13px] truncate">
                              {t.time || t.full}
                            </div>
                            {t.date && (
                              <div className="num-display text-[11px] text-[#8E8E93] mt-0.5 truncate">
                                {t.date}
                              </div>
                            )}
                          </td>

                          <td className="py-3 px-3 font-bold text-[#1C1C1E] text-[13px] truncate">
                            <div className="flex items-center gap-1.5 truncate">
                              <span className="truncate">{invoice.customer}</span>
                              {invoice.isFullyReturned ? (
                                <span className="rounded bg-slate-100 text-slate-500 text-[10px] font-bold px-1.5 py-0.5 shrink-0">
                                  Đã trả hết
                                </span>
                              ) : null}
                            </div>
                          </td>

                          <td className="py-3 px-3 text-right num-display font-extrabold text-[14px] text-[#1C1C1E] whitespace-nowrap">
                            {formatCurrency(invoice.total)} ₫
                          </td>

                          <td className="py-3 pr-4 pl-2 text-center">
                            {invoice.isFullyReturned ? (
                              <button
                                type="button"
                                disabled
                                className="h-[28px] px-2.5 rounded-[8px] bg-slate-100 text-slate-400 font-bold text-[12px] cursor-not-allowed"
                              >
                                Đã trả hết
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={isSubmitting}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleSelectInvoiceClick(invoice);
                                }}
                                className="ios-press h-[28px] min-h-[44px] px-3 rounded-[8px] bg-[#007AFF]/10 hover:bg-[#007AFF] hover:text-white text-[#007AFF] font-bold text-[12px] shadow-sm transition-all cursor-pointer"
                              >
                                {isSubmitting ? '...' : 'Chọn'}
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}

                    {pagedInvoices.length === 0 && (
                      <tr>
                        <td colSpan={5} className="py-12 text-center text-[#8E8E93] text-[13px]">
                          Không tìm thấy hóa đơn phù hợp với tiêu chí lọc.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* Phân trang iPadOS ở đáy bảng */}
              <div className="h-12 px-5 bg-[#F9F9FB] border-t border-black/[0.06] flex items-center justify-between text-[12px] text-[#636366] shrink-0">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={safePage === 1}
                    onClick={() => setPage(1)}
                    className="ios-press w-7 h-7 rounded-[7px] bg-white border border-black/[0.08] text-[#1C1C1E] flex items-center justify-center font-bold text-xs disabled:opacity-40 cursor-pointer"
                  >
                    «
                  </button>
                  <button
                    type="button"
                    disabled={safePage === 1}
                    onClick={() => setPage((current) => Math.max(1, current - 1))}
                    className="ios-press w-7 h-7 rounded-[7px] bg-white border border-black/[0.08] text-[#1C1C1E] flex items-center justify-center font-bold text-xs disabled:opacity-40 cursor-pointer"
                  >
                    ‹
                  </button>
                  <button
                    type="button"
                    className="w-7 h-7 rounded-[7px] bg-[#007AFF] text-white flex items-center justify-center font-bold text-xs shadow-sm"
                  >
                    {safePage}
                  </button>
                  <button
                    type="button"
                    disabled={safePage === totalPages}
                    onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
                    className="ios-press w-7 h-7 rounded-[7px] bg-white border border-black/[0.08] text-[#1C1C1E] flex items-center justify-center font-bold text-xs disabled:opacity-40 cursor-pointer"
                  >
                    ›
                  </button>
                  <button
                    type="button"
                    disabled={safePage === totalPages}
                    onClick={() => setPage(totalPages)}
                    className="ios-press w-7 h-7 rounded-[7px] bg-white border border-black/[0.08] text-[#1C1C1E] flex items-center justify-center font-bold text-xs disabled:opacity-40 cursor-pointer"
                  >
                    »
                  </button>
                </div>

                <div>
                  Hiển thị{' '}
                  <strong className="num-display text-[#1C1C1E]">
                    {start} – {end}
                  </strong>{' '}
                  trên tổng số{' '}
                  <strong className="num-display text-[#1C1C1E]">
                    {filteredInvoices.length}
                  </strong>{' '}
                  hóa đơn
                </div>
              </div>
            </section>
          </div>
        )}

        {/* =========================================================================
             3. FOOTER SHEET (ĐÃ BỎ CÁC DÒNG GHI CHÚ / HƯỚNG DẪN DƯ THỪA)
             ========================================================================= */}
        <footer className="h-[56px] px-5 bg-white border-t border-black/[0.06] flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={handleQuickReturnClick}
            className="ios-press h-[36px] px-5 rounded-[10px] bg-[#34C759] hover:bg-emerald-600 active:bg-emerald-700 text-white font-bold text-[13px] flex items-center gap-1.5 shadow-sm shadow-emerald-500/20 min-h-[44px] cursor-pointer disabled:opacity-50"
          >
            <span>{isSubmitting ? 'Đang tạo...' : 'Trả nhanh'}</span>
          </button>
        </footer>
      </div>
    </div>
  );
});
