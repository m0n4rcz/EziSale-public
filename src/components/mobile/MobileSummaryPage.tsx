import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  FiArrowLeft,
  FiSearch,
  FiDollarSign,
  FiFileText,
  FiCalendar,
  FiPrinter,
  FiShare2,
  FiRefreshCw,
  FiUser,
  FiCreditCard,
  FiCheckCircle,
  FiClock,
  FiX
} from 'react-icons/fi';
import type { Customer } from '../../types/sales';
import type { CashbookEntry } from '../../pages/CashbookPage';
import { formatCurrency, formatDateTime } from '../../lib/format';
import { normalizeSearchText } from '../../lib/text';
import {
  fetchCustomerDebtStatement,
  type CustomerDebtStatement,
  type CustomerDebtStatementRow
} from '../../lib/api';
import { printDebtStatementDirectly } from '../../lib/printEngine';
import { CustomerSearchSelector } from '../common/CustomerSearchSelector';
import { MobileBottomNav } from './MobileBottomNav';

export interface MobileSummaryPageProps {
  onBackToPos: () => void;
  customers: Customer[];
  cashbookEntries: CashbookEntry[];
  storeCode?: string;
  onPrintReceipt?: (receiptId: string) => Promise<void>;
  onOpenReceiptModal: () => void;
  onOpenReturnModal: () => void;
  onOpenInvoicesPage: () => void;
  onOpenCustomersPage: () => void;
}

type SummaryTab = 'receipts' | 'debt_statement';
type PeriodPreset = 'today' | 'yesterday' | 'this_week' | '7days' | 'this_month' | 'this_year' | 'all' | 'custom';

function getLocalDateString(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getPeriodDates(preset: PeriodPreset): { fromDate: string; toDate: string } {
  const now = new Date();
  const todayStr = getLocalDateString(now);

  if (preset === 'today') {
    return { fromDate: todayStr, toDate: todayStr };
  }
  if (preset === 'yesterday') {
    const yest = new Date(now.getTime() - 86400000);
    const yestStr = getLocalDateString(yest);
    return { fromDate: yestStr, toDate: yestStr };
  }
  if (preset === 'this_week') {
    const dayOfWeek = now.getDay();
    const diffToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - diffToMonday);
    return { fromDate: getLocalDateString(monday), toDate: todayStr };
  }
  if (preset === '7days') {
    const d7 = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
    return { fromDate: getLocalDateString(d7), toDate: todayStr };
  }
  if (preset === 'this_month') {
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    return { fromDate: `${y}-${m}-01`, toDate: todayStr };
  }
  if (preset === 'this_year') {
    const y = now.getFullYear();
    return { fromDate: `${y}-01-01`, toDate: todayStr };
  }
  if (preset === 'all') {
    return { fromDate: '2020-01-01', toDate: todayStr };
  }
  return { fromDate: todayStr, toDate: todayStr };
}

export function MobileSummaryPage({
  onBackToPos,
  customers = [],
  cashbookEntries = [],
  storeCode,
  onPrintReceipt,
  onOpenReceiptModal,
  onOpenReturnModal,
  onOpenInvoicesPage,
  onOpenCustomersPage
}: MobileSummaryPageProps) {
  // Top 2-tab segmented control: Tab 1 = 'receipts', Tab 2 = 'debt_statement'
  const [activeTab, setActiveTab] = useState<SummaryTab>('receipts');

  // ==========================================
  // TAB 1: TỔNG KẾT PHIẾU THU STATE
  // ==========================================
  const [receiptPreset, setReceiptPreset] = useState<PeriodPreset>('today');
  const [receiptFromDate, setReceiptFromDate] = useState(() => getPeriodDates('today').fromDate);
  const [receiptToDate, setReceiptToDate] = useState(() => getPeriodDates('today').toDate);
  const [receiptSearch, setReceiptSearch] = useState('');

  const handleReceiptPresetChange = (preset: PeriodPreset) => {
    setReceiptPreset(preset);
    if (preset !== 'custom') {
      const dates = getPeriodDates(preset);
      setReceiptFromDate(dates.fromDate);
      setReceiptToDate(dates.toDate);
    }
  };

  const filteredReceipts = useMemo(() => {
    const query = normalizeSearchText(receiptSearch.trim());
    return cashbookEntries
      .filter((e) => e.type === 'receipt')
      .filter((e) => {
        if (!e.createdAt) return true;
        const parsed = new Date(e.createdAt);
        const entryDate = Number.isNaN(parsed.getTime()) ? String(e.createdAt).slice(0, 10) : getLocalDateString(parsed);
        return entryDate >= receiptFromDate && entryDate <= receiptToDate;
      })
      .filter((e) => {
        if (!query) return true;
        const haystack = normalizeSearchText(
          `${e.code || ''} ${e.partnerName || ''} ${e.category || ''} ${e.note || ''}`
        );
        return haystack.includes(query);
      })
      .sort((a, b) => {
        const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return timeB - timeA;
      });
  }, [cashbookEntries, receiptFromDate, receiptToDate, receiptSearch]);

  const receiptTotals = useMemo(() => {
    let total = 0;
    let cash = 0;
    let bank = 0;
    let card = 0;

    for (const r of filteredReceipts) {
      const amt = Number(r.amount) || 0;
      total += amt;
      const method = (r.paymentMethod || '').toLowerCase();
      if (method.includes('chuyển khoản') || method.includes('bank')) {
        bank += amt;
      } else if (method.includes('thẻ') || method.includes('card')) {
        card += amt;
      } else {
        cash += amt;
      }
    }

    return { total, count: filteredReceipts.length, cash, bank, card };
  }, [filteredReceipts]);

  // ==========================================
  // TAB 2: BẢNG KÊ CÔNG NỢ STATE
  // ==========================================
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [debtPreset, setDebtPreset] = useState<PeriodPreset>('this_month');
  const [debtFromDate, setDebtFromDate] = useState(() => getPeriodDates('this_month').fromDate);
  const [debtToDate, setDebtToDate] = useState(() => getPeriodDates('this_month').toDate);
  const [statement, setStatement] = useState<CustomerDebtStatement | null>(null);
  const [isLoadingStatement, setIsLoadingStatement] = useState(false);
  const [statementError, setStatementError] = useState<string | null>(null);
  const [isSharingPdf, setIsSharingPdf] = useState(false);

  const activeCustomer = useMemo(() => {
    return customers.find((c) => c.id === selectedCustomerId);
  }, [customers, selectedCustomerId]);

  const loadStatement = useCallback(async () => {
    if (!selectedCustomerId) {
      setStatement(null);
      return;
    }
    setIsLoadingStatement(true);
    setStatementError(null);
    try {
      const data = await fetchCustomerDebtStatement({
        customerId: selectedCustomerId,
        fromDate: debtFromDate,
        toDate: debtToDate
      });
      setStatement(data);
    } catch (err) {
      setStatementError(err instanceof Error ? err.message : 'Không thể tải bảng kê công nợ.');
    } finally {
      setIsLoadingStatement(false);
    }
  }, [selectedCustomerId, debtFromDate, debtToDate]);

  useEffect(() => {
    if (activeTab === 'debt_statement') {
      void loadStatement();
    }
  }, [activeTab, loadStatement]);

  const handleDebtPresetChange = (preset: PeriodPreset) => {
    setDebtPreset(preset);
    if (preset !== 'custom') {
      const dates = getPeriodDates(preset);
      setDebtFromDate(dates.fromDate);
      setDebtToDate(dates.toDate);
    }
  };

  const handleShareDebtPdf = async () => {
    if (!statement || !selectedCustomerId) return;
    setIsSharingPdf(true);
    try {
      await printDebtStatementDirectly(statement, storeCode);
    } catch (err) {
      setStatementError(err instanceof Error ? err.message : 'Không thể chia sẻ PDF bảng kê.');
    } finally {
      setIsSharingPdf(false);
    }
  };

  const openingCredit = Math.max(0, statement?.openingCredit ?? -(statement?.openingBalance ?? 0));
  const openingDebt = Math.max(0, statement?.openingDebt ?? (statement?.openingBalance ?? 0));
  const closingCredit = Math.max(0, statement?.closingCredit ?? -(statement?.closingBalance ?? 0));
  const closingDebt = Math.max(0, statement?.closingDebt ?? (statement?.closingBalance ?? 0));

  const groupedTransactions = useMemo(() => {
    if (!statement?.rows) return [];
    const groups: Array<{
      header: CustomerDebtStatementRow;
      items: CustomerDebtStatementRow[];
      notes: CustomerDebtStatementRow[];
    }> = [];

    let currentGroup: {
      header: CustomerDebtStatementRow;
      items: CustomerDebtStatementRow[];
      notes: CustomerDebtStatementRow[];
    } | null = null;

    for (const row of statement.rows) {
      if (row.documentType === 'opening' || row.rowKind === 'opening') {
        continue;
      }
      if (row.rowKind === 'item') {
        if (currentGroup) {
          currentGroup.items.push(row);
        }
      } else if (row.rowKind === 'note') {
        if (currentGroup) {
          currentGroup.notes.push(row);
        }
      } else {
        currentGroup = {
          header: row,
          items: [],
          notes: []
        };
        groups.push(currentGroup);
      }
    }

    return groups;
  }, [statement]);

  return (
    <div
      data-testid="mobile-summary-page"
      className="flex flex-col h-screen w-screen bg-[#F2F2F7] overflow-hidden select-none text-[13px] font-sans antialiased"
    >
      {/* 1. iOS Top Navigation Header */}
      <header className="sticky top-0 z-30 grid grid-cols-[1fr_auto_1fr] min-h-[50px] pt-[env(safe-area-inset-top,0px)] shrink-0 items-center border-b border-black/[0.08] bg-white/95 px-3.5">
        <div className="flex items-center justify-start">
          <button
            type="button"
            data-testid="mobile-summary-back-to-pos-btn"
            onClick={onBackToPos}
            aria-label="Quay lại POS"
            className="ios-press flex items-center gap-1 h-9 px-3 rounded-full bg-black/[0.05] text-[#1C1C1E] active:bg-black/[0.1] font-semibold text-[13px] cursor-pointer min-h-[36px]"
          >
            <FiArrowLeft size={15} aria-hidden="true" />
            <span>POS</span>
          </button>
        </div>

        <h1 className="font-semibold text-[#1C1C1E] text-[16.5px] tracking-[-0.015em] text-center">
          Tổng kết
        </h1>

        <div className="flex justify-end">
          <span className="text-[11.5px] font-semibold text-[#007AFF] bg-[#007AFF]/10 px-2.5 py-1 rounded-full">
            {storeCode || 'POS'}
          </span>
        </div>
      </header>

      {/* 2. Top Segmented Control */}
      <div className="shrink-0 px-3.5 py-2.5 bg-white/95 border-b border-black/[0.06]">
        <div className="grid grid-cols-2 p-0.5 bg-[#767680]/[0.12] rounded-[11px] text-[13px] font-semibold">
          <button
            type="button"
            data-testid="mobile-summary-tab-receipts"
            aria-label="Tổng kết phiếu thu"
            onClick={() => setActiveTab('receipts')}
            className={`ios-press flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-[9px] transition min-h-[38px] cursor-pointer ${
              activeTab === 'receipts'
                ? 'bg-white text-[#007AFF] shadow-sm font-semibold'
                : 'text-[#6E6E73]'
            }`}
          >
            <FiDollarSign size={15} className="stroke-[2.2]" aria-hidden="true" />
            <span className="truncate">Tổng kết phiếu thu</span>
          </button>

          <button
            type="button"
            data-testid="mobile-summary-tab-debt"
            aria-label="Bảng kê công nợ"
            onClick={() => setActiveTab('debt_statement')}
            className={`ios-press flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-[9px] transition min-h-[38px] cursor-pointer ${
              activeTab === 'debt_statement'
                ? 'bg-white text-[#007AFF] shadow-sm font-semibold'
                : 'text-[#6E6E73]'
            }`}
          >
            <FiFileText size={15} className="stroke-[2.1]" aria-hidden="true" />
            <span className="truncate">Bảng kê công nợ</span>
          </button>
        </div>
      </div>

      {/* 3. Main Content Area */}
      <div className="flex-1 min-h-0 overflow-y-auto pb-[92px] px-3.5 py-3 space-y-3 ios-mobile-scroll">
        {/* =========================================================================
            TAB 1: TỔNG KẾT PHIẾU THU
            ========================================================================= */}
        {activeTab === 'receipts' && (
          <div className="space-y-3">
            {/* Period Selector Segmented Bar */}
            <div className="grid grid-cols-5 gap-0.5 p-0.5 bg-[#767680]/[0.12] rounded-[11px] text-[11.5px] font-semibold">
              {[
                { key: 'today', label: 'Hôm nay' },
                { key: 'yesterday', label: 'Hôm qua' },
                { key: '7days', label: '7 ngày' },
                { key: 'this_month', label: 'Tháng này' },
                { key: 'custom', label: 'Tùy chọn' }
              ].map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => handleReceiptPresetChange(p.key as PeriodPreset)}
                  className={`py-2 px-1 text-center rounded-[8px] font-semibold truncate transition min-h-[34px] cursor-pointer ${
                    receiptPreset === p.key
                      ? 'bg-white text-[#007AFF] shadow-sm'
                      : 'text-[#6E6E73]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {/* Custom Date Inputs if active (Stacked cleanly for 16px iOS date inputs) */}
            {receiptPreset === 'custom' && (
              <div className="ios-mobile-card p-3 space-y-2">
                <div className="flex items-center justify-between gap-2.5">
                  <span className="text-[12px] font-medium text-[#6E6E73] shrink-0">Từ ngày</span>
                  <input
                    type="date"
                    value={receiptFromDate}
                    onChange={(e) => setReceiptFromDate(e.target.value)}
                    className="flex-1 max-w-[200px] h-10 rounded-[10px] border border-black/[0.08] bg-[#F2F2F7] px-2.5 text-base text-[#1C1C1E] outline-none focus:bg-white focus:border-[#007AFF]"
                  />
                </div>
                <div className="flex items-center justify-between gap-2.5">
                  <span className="text-[12px] font-medium text-[#6E6E73] shrink-0">Đến ngày</span>
                  <input
                    type="date"
                    value={receiptToDate}
                    onChange={(e) => setReceiptToDate(e.target.value)}
                    className="flex-1 max-w-[200px] h-10 rounded-[10px] border border-black/[0.08] bg-[#F2F2F7] px-2.5 text-base text-[#1C1C1E] outline-none focus:bg-white focus:border-[#007AFF]"
                  />
                </div>
              </div>
            )}

            {/* Financial Summary KPI Cards */}
            <div className="ios-mobile-card p-3.5 space-y-3">
              <div>
                <span className="ios-mobile-section-label block">
                  TỔNG TIỀN THU ĐƯỢC
                </span>
                <span className="num-display text-[22px] font-bold text-[#248A3D] mt-0.5 block tracking-tight">
                  {formatCurrency(receiptTotals.total)} ₫
                </span>
                <div className="text-[12.5px] text-[#6E6E73] mt-0.5">
                  Đã lập <strong className="font-semibold text-[#1C1C1E]">{receiptTotals.count}</strong> phiếu thu trong kỳ
                </div>
              </div>

              {/* Payment Method Breakdown Chips */}
              <div className="grid grid-cols-3 gap-2 pt-2.5 border-t border-black/[0.06]">
                <div className="p-2.5 rounded-[11px] bg-[#F2F2F7]">
                  <div className="text-[11px] font-semibold text-[#6E6E73]">Tiền mặt</div>
                  <div className="num-display font-bold text-[#1C1C1E] mt-0.5 text-[13px] truncate">
                    {formatCurrency(receiptTotals.cash)} ₫
                  </div>
                </div>

                <div className="p-2.5 rounded-[11px] bg-[#F2F2F7]">
                  <div className="text-[11px] font-semibold text-[#6E6E73]">Chuyển khoản</div>
                  <div className="num-display font-bold text-[#007AFF] mt-0.5 text-[13px] truncate">
                    {formatCurrency(receiptTotals.bank)} ₫
                  </div>
                </div>

                <div className="p-2.5 rounded-[11px] bg-[#F2F2F7]">
                  <div className="text-[11px] font-semibold text-[#6E6E73]">Quẹt thẻ</div>
                  <div className="num-display font-bold text-[#5856D6] mt-0.5 text-[13px] truncate">
                    {formatCurrency(receiptTotals.card)} ₫
                  </div>
                </div>
              </div>
            </div>

            {/* Search Input for Receipts */}
            <div className="relative">
              <FiSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400" size={16} />
              <input
                type="text"
                placeholder="Tìm mã phiếu, khách hàng, nội dung..."
                value={receiptSearch}
                onChange={(e) => setReceiptSearch(e.target.value)}
                className="w-full h-11 pl-10 pr-9 rounded-xl bg-white border border-neutral-200 text-xs text-neutral-800 outline-none focus:border-[#007AFF] shadow-sm"
              />
              {receiptSearch && (
                <button
                  type="button"
                  onClick={() => setReceiptSearch('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 p-1"
                >
                  <FiX size={15} />
                </button>
              )}
            </div>

            {/* List of Receipts */}
            <div className="space-y-2">
              {filteredReceipts.length === 0 ? (
                <div className="py-12 text-center text-neutral-400 text-xs bg-white rounded-2xl border border-neutral-200">
                  Không có phiếu thu nào trong khoảng thời gian này
                </div>
              ) : (
                filteredReceipts.map((r) => (
                  <div
                    key={r.id}
                    className="p-3.5 bg-white rounded-2xl border border-neutral-200 shadow-sm space-y-1.5"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-bold text-[#007AFF] text-xs">
                          {r.code}
                        </span>
                        <span className="px-1.5 py-0.5 rounded text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                          {r.paymentMethod || 'Tiền mặt'}
                        </span>
                      </div>

                      <div className="num-display font-bold text-[15px] text-[#248A3D]">
                        +{formatCurrency(r.amount)} ₫
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#1C1C1E] truncate">
                        {r.partnerName || 'Khách thanh toán'}
                      </span>
                      <span className="text-[11.5px] text-[#6E6E73] num-display">
                        {r.createdAt ? formatDateTime(r.createdAt) : ''}
                      </span>
                    </div>

                    {r.note && (
                      <div className="text-[12px] text-[#6E6E73] italic pt-1 border-t border-black/[0.06]">
                        {r.note}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* =========================================================================
            TAB 2: BẢNG KÊ CÔNG NỢ
            ========================================================================= */}
        {activeTab === 'debt_statement' && (
          <div className="space-y-3">
            {/* Customer Picker */}
            <div className="ios-mobile-card p-3 space-y-1.5">
              <label className="ios-mobile-section-label block">
                Chọn khách hàng
              </label>
              <CustomerSearchSelector
                customers={customers}
                selectedCustomerId={selectedCustomerId}
                onSelectCustomer={(c) => setSelectedCustomerId(c.id)}
                onClear={() => {
                  setSelectedCustomerId('');
                  setStatement(null);
                }}
                openOnFocus={true}
                placeholder="Tìm khách hàng xem bảng kê..."
                className="w-full"
              />
            </div>

            {/* Period Selector Grid */}
            <div className="grid grid-cols-3 gap-1 p-1 bg-[#767680]/[0.12] rounded-[11px] text-[11.5px] font-semibold">
              {[
                { key: 'today', label: 'Hôm nay' },
                { key: 'this_week', label: 'Tuần này' },
                { key: 'this_month', label: 'Tháng này' },
                { key: 'this_year', label: 'Năm nay' },
                { key: 'all', label: 'Tất cả' },
                { key: 'custom', label: 'Tùy chọn' }
              ].map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => handleDebtPresetChange(p.key as PeriodPreset)}
                  className={`py-2 px-1 text-center rounded-[8px] font-semibold truncate transition min-h-[34px] cursor-pointer ${
                    debtPreset === p.key
                      ? 'bg-white text-[#007AFF] shadow-sm'
                      : 'text-[#6E6E73]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {/* Custom Date Inputs if active (Stacked cleanly for 16px iOS date inputs) */}
            {debtPreset === 'custom' && (
              <div className="ios-mobile-card p-3 space-y-2">
                <div className="flex items-center justify-between gap-2.5">
                  <span className="text-[12px] font-medium text-[#6E6E73] shrink-0">Từ ngày</span>
                  <input
                    type="date"
                    value={debtFromDate}
                    onChange={(e) => setDebtFromDate(e.target.value)}
                    className="flex-1 max-w-[200px] h-10 rounded-[10px] border border-black/[0.08] bg-[#F2F2F7] px-2.5 text-base text-[#1C1C1E] outline-none focus:bg-white focus:border-[#007AFF]"
                  />
                </div>
                <div className="flex items-center justify-between gap-2.5">
                  <span className="text-[12px] font-medium text-[#6E6E73] shrink-0">Đến ngày</span>
                  <input
                    type="date"
                    value={debtToDate}
                    onChange={(e) => setDebtToDate(e.target.value)}
                    className="flex-1 max-w-[200px] h-10 rounded-[10px] border border-black/[0.08] bg-[#F2F2F7] px-2.5 text-base text-[#1C1C1E] outline-none focus:bg-white focus:border-[#007AFF]"
                  />
                </div>
                <div className="flex justify-end pt-0.5">
                  <button
                    type="button"
                    onClick={loadStatement}
                    className="ios-press h-9 px-3 rounded-[9px] bg-[#007AFF]/10 text-[#007AFF] text-[12.5px] font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <FiRefreshCw size={13} className={isLoadingStatement ? 'animate-spin' : ''} aria-hidden="true" />
                    <span>Cập nhật</span>
                  </button>
                </div>
              </div>
            )}

            {statementError ? (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
                {statementError}
              </div>
            ) : null}

            {/* Financial Summary & Nút Chia sẻ PDF cho khách */}
            {statement && (
              <div className="rounded-2xl border border-neutral-200 bg-white p-3.5 shadow-sm space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-bold text-sm text-neutral-900">
                      {statement.customer?.name || activeCustomer?.name || 'Khách hàng'}
                    </div>
                    {(statement.customer?.phone || activeCustomer?.phone) && (
                      <div className="text-xs text-neutral-500 font-mono">
                        ĐT: {statement.customer?.phone || activeCustomer?.phone}
                      </div>
                    )}
                  </div>

                  {/* NÚT CHIA SẺ FILE PDF CÔNG NỢ CHO KHÁCH (Yêu cầu cốt lõi) */}
                  <button
                    type="button"
                    data-testid="mobile-debt-share-pdf-btn"
                    disabled={isSharingPdf || isLoadingStatement}
                    onClick={handleShareDebtPdf}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#007AFF] text-white text-xs font-bold shadow-sm shadow-blue-500/20 active:bg-[#0056B3] transition min-h-[44px] cursor-pointer"
                  >
                    <FiShare2 size={14} />
                    <span>{isSharingPdf ? 'Đang xuất...' : 'Chia sẻ PDF'}</span>
                  </button>
                </div>

                {/* 2x2 Financial Metric Grid */}
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-neutral-100 text-xs">
                  <div className="p-2.5 rounded-xl bg-neutral-50 border border-neutral-200/80">
                    <div className="text-[11px] font-bold uppercase text-neutral-500">
                      {openingCredit > 0 ? 'Dư có đầu kỳ' : 'Nợ đầu kỳ'}
                    </div>
                    <div className="font-mono text-sm font-bold text-neutral-800 tabular-nums mt-0.5">
                      {formatCurrency(openingCredit > 0 ? openingCredit : openingDebt)} ₫
                    </div>
                  </div>

                  <div className="p-2.5 rounded-xl bg-neutral-50 border border-neutral-200/80">
                    <div className="text-[11px] font-bold uppercase text-emerald-700">
                      Tổng mua trong kỳ
                    </div>
                    <div className="font-mono text-sm font-bold text-emerald-700 tabular-nums mt-0.5">
                      +{formatCurrency(statement.totalSales)} ₫
                    </div>
                  </div>

                  <div className="p-2.5 rounded-xl bg-neutral-50 border border-neutral-200/80">
                    <div className="text-[11px] font-bold uppercase text-[#007AFF]">
                      Đã thanh toán
                    </div>
                    <div className="font-mono text-sm font-bold text-[#007AFF] tabular-nums mt-0.5">
                      -{formatCurrency(statement.totalPaid)} ₫
                    </div>
                  </div>

                  <div className="p-2.5 rounded-xl bg-rose-50/70 border border-rose-200">
                    <div className="text-[11px] font-bold uppercase text-rose-700">
                      {closingCredit > 0 ? 'Dư có cuối kỳ' : 'Còn nợ lại'}
                    </div>
                    <div className="font-mono text-[15px] font-black text-[#FF3B30] tabular-nums mt-0.5">
                      {formatCurrency(closingCredit > 0 ? closingCredit : closingDebt)} ₫
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Timeline of Transactions */}
            <div className="space-y-2">
              {isLoadingStatement ? (
                <div className="py-10 text-center text-xs text-neutral-400 bg-white rounded-2xl border border-neutral-200">
                  <FiRefreshCw className="animate-spin inline-block mr-1 text-[#007AFF]" />
                  Đang tải bảng kê công nợ...
                </div>
              ) : !selectedCustomerId ? (
                <div className="py-12 text-center text-xs text-neutral-400 bg-white rounded-2xl border border-neutral-200">
                  Vui lòng chọn khách hàng để xem bảng kê công nợ
                </div>
              ) : groupedTransactions.length === 0 ? (
                <div className="py-12 text-center text-xs text-neutral-400 bg-white rounded-2xl border border-neutral-200">
                  Không có phát sinh công nợ trong khoảng thời gian đã chọn
                </div>
              ) : (
                groupedTransactions.map((group, idx) => {
                  const h = group.header;
                  const isPayment = h.documentType === 'payment';
                  const isReturn = h.documentType === 'return';

                  return (
                    <div
                      key={idx}
                      className="p-3 bg-white rounded-2xl border border-neutral-200 shadow-sm space-y-1.5"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-bold text-[#007AFF] text-xs">
                            {h.documentCode}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[11px] font-bold ${
                              isPayment
                                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                : isReturn
                                ? 'bg-rose-50 text-rose-800 border border-rose-200'
                                : 'bg-blue-50 text-blue-800 border border-blue-200'
                            }`}
                          >
                            {isPayment ? 'Thu nợ' : isReturn ? 'Trả hàng' : 'Bán hàng'}
                          </span>
                        </div>

                        <div
                          className={`font-mono font-bold text-sm tabular-nums ${
                            isPayment ? 'text-[#34C759]' : isReturn ? 'text-[#D70015]' : 'text-neutral-900'
                          }`}
                        >
                          {isPayment || isReturn ? '-' : '+'}
                          {formatCurrency(Math.abs(h.displayAmount || h.paidAmount || 0))} ₫
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-xs text-neutral-500">
                        <span>{h.description || 'Giao dịch'}</span>
                        <span className="tabular-nums">{h.date}</span>
                      </div>

                      {/* Items breakdown inside document */}
                      {group.items.length > 0 && (
                        <div className="pt-1.5 border-t border-neutral-100 space-y-1">
                          {group.items.map((it, itemIdx) => (
                            <div
                              key={itemIdx}
                              className="flex items-center justify-between text-[11px] text-neutral-600"
                            >
                              <span className="truncate pr-2">
                                {it.productName || it.description}
                              </span>
                              <span className="tabular-nums font-medium shrink-0">
                                {it.quantity} {it.unit || ''} × {formatCurrency(it.unitPrice || 0)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Running debt balance after transaction */}
                      {h.runningBalanceAfter !== undefined && (
                        <div className="pt-1 border-t border-neutral-100 flex items-center justify-between text-[11px] text-neutral-400">
                          <span>Nợ sau giao dịch:</span>
                          <span className="font-mono font-bold text-neutral-700 tabular-nums">
                            {formatCurrency(h.runningBalanceAfter)} ₫
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>

      {/* 4. Fixed iOS Bottom Navigation Bar */}
      <MobileBottomNav
        activeTab="summary"
        onOpenReceipt={onOpenReceiptModal}
        onOpenReturn={onOpenReturnModal}
        onOpenInvoices={onOpenInvoicesPage}
        onOpenCustomers={onOpenCustomersPage}
        onOpenSummary={() => setActiveTab('receipts')}
      />
    </div>
  );
}
