import { useIsMobile } from '../../hooks/useIsMobile';
import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  fetchCustomerDebtStatement,
  type CustomerDebtStatement,
  type CustomerDebtStatementRow
} from '../../lib/api';
import { printDebtStatementDirectly } from '../../lib/printEngine';
import { formatCurrency } from '../../lib/format';
import { simplifyDebtDescription } from '../../lib/customerFinancialDisplay';
import { FiDollarSign } from 'react-icons/fi';
import { CustomerSearchSelector } from '../common/CustomerSearchSelector';
import type { Customer } from '../../types/sales';

interface CustomerDebtStatementModalProps {
  customerId: string;
  customerName?: string;
  customers?: Customer[];
  storeCode?: string;
  onClose: () => void;
  onCollectDebt?: (customer: Customer | { id: string; name: string }) => void;
  onOpenPaymentReceipt?: (customer: Customer | { id: string; name: string }) => void;
}

type PeriodPreset = 'today' | 'this_week' | 'this_month' | 'all' | 'custom';

function getPresetDates(preset: PeriodPreset): { fromDate: string; toDate: string } {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const todayStr = `${y}-${m}-${d}`;

  if (preset === 'today') {
    return { fromDate: todayStr, toDate: todayStr };
  }
  if (preset === 'this_week') {
    const dayOfWeek = now.getDay() || 7;
    const monday = new Date(now);
    monday.setDate(now.getDate() - dayOfWeek + 1);
    const my = monday.getFullYear();
    const mm = String(monday.getMonth() + 1).padStart(2, '0');
    const md = String(monday.getDate()).padStart(2, '0');
    return { fromDate: `${my}-${mm}-${md}`, toDate: todayStr };
  }
  if (preset === 'this_month') {
    return { fromDate: `${y}-${m}-01`, toDate: todayStr };
  }
  if (preset === 'all') {
    return { fromDate: '2020-01-01', toDate: todayStr };
  }
  return { fromDate: `${y}-${m}-01`, toDate: todayStr };
}

function formatDateDisplay(d?: string) {
  if (!d) return '';
  const parts = d.split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return d;
}

function formatRowDateTime(dateStr?: string) {
  if (!dateStr) return { datePart: '—', timePart: '' };
  const parts = dateStr.trim().split(/\s+/);
  if (parts.length >= 2) {
    return { datePart: parts[0], timePart: parts[1] };
  }
  return { datePart: parts[0], timePart: '' };
}

export function CustomerDebtStatementModal({
  customerId: initialCustomerId,
  customerName: initialCustomerName,
  customers,
  storeCode,
  onClose,
  onCollectDebt,
  onOpenPaymentReceipt
}: CustomerDebtStatementModalProps) {
  const isMobile = useIsMobile();
  const [activeCustomerId, setActiveCustomerId] = useState(initialCustomerId);
  const [activeCustomerName, setActiveCustomerName] = useState(initialCustomerName || '');
  const [preset, setPreset] = useState<PeriodPreset>('this_month');
  const [fromDate, setFromDate] = useState(() => getPresetDates('this_month').fromDate);
  const [toDate, setToDate] = useState(() => getPresetDates('this_month').toDate);
  const [data, setData] = useState<CustomerDebtStatement | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPrintingNative, setIsPrintingNative] = useState(false);
  const [showDatePickerPopover, setShowDatePickerPopover] = useState(false);
  const [showCustomerSearch, setShowCustomerSearch] = useState(false);

  const popoverRef = useRef<HTMLDivElement>(null);

  const openingCredit = Math.max(0, data?.openingCredit ?? -(data?.openingBalance ?? 0));
  const openingDebt = Math.max(0, data?.openingDebt ?? (data?.openingBalance ?? 0));
  const closingCredit = Math.max(0, data?.closingCredit ?? -(data?.closingBalance ?? 0));
  const closingDebt = Math.max(0, data?.closingDebt ?? (data?.closingBalance ?? 0));

  // Escape key listener & body scroll lock
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);

    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = originalOverflow;
    };
  }, [onClose]);

  // Collect debt action handler
  const handleCollectDebt = () => {
    const targetCustomer = customers?.find((c) => c.id === activeCustomerId) || {
      id: activeCustomerId,
      name: activeCustomerName || data?.customer?.name || ''
    };
    if (onCollectDebt) {
      onCollectDebt(targetCustomer);
    } else if (onOpenPaymentReceipt) {
      onOpenPaymentReceipt(targetCustomer);
    }
    onClose();
  };

  // Click outside to close date picker popover
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setShowDatePickerPopover(false);
      }
    };
    if (showDatePickerPopover) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [showDatePickerPopover]);

  const loadStatement = useCallback(async () => {
    if (!activeCustomerId) return;
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetchCustomerDebtStatement({
        customerId: activeCustomerId,
        fromDate,
        toDate
      });
      setData(res);
      if (res?.customer?.name) {
        setActiveCustomerName(res.customer.name);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải bảng kê công nợ.');
    } finally {
      setIsLoading(false);
    }
  }, [activeCustomerId, fromDate, toDate]);

  useEffect(() => {
    loadStatement();
  }, [loadStatement]);

  const handlePresetChange = (newPreset: PeriodPreset) => {
    setPreset(newPreset);
    if (newPreset !== 'custom') {
      const { fromDate: f, toDate: t } = getPresetDates(newPreset);
      setFromDate(f);
      setToDate(t);
    }
  };

  const handleNativePrint = async () => {
    if (!activeCustomerId) return;
    setIsPrintingNative(true);
    setError(null);
    try {
      let statementData = data;
      if (!statementData) {
        statementData = await fetchCustomerDebtStatement({
          customerId: activeCustomerId,
          fromDate,
          toDate
        });
        setData(statementData);
      }
      if (statementData) {
        if (storeCode) {
          await printDebtStatementDirectly(statementData, storeCode);
        } else {
          await printDebtStatementDirectly(statementData);
        }
        return;
      }
      throw new Error('Không có dữ liệu bảng kê công nợ để in.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể in bảng kê công nợ.');
    } finally {
      setIsPrintingNative(false);
    }
  };

  // Date range label
  const dateRangeDisplay = useMemo(() => {
    if (preset === 'today') {
      return `${formatDateDisplay(fromDate)} (Hôm nay)`;
    }
    if (preset === 'all') {
      return `Toàn bộ thời gian (${formatDateDisplay(fromDate)} → ${formatDateDisplay(toDate)})`;
    }
    return `${formatDateDisplay(fromDate)} → ${formatDateDisplay(toDate)}`;
  }, [preset, fromDate, toDate]);

  // Total transactions count
  const transactionCount = useMemo(() => {
    if (!data?.rows) return 0;
    return data.rows.filter(
      (r) => r.documentType !== 'opening' && r.rowKind !== 'opening' && r.rowKind !== 'item' && r.rowKind !== 'note'
    ).length;
  }, [data]);

  return (
    <div
      className={
        isMobile
          ? 'fixed inset-0 z-[140] flex items-center justify-center bg-black/45 backdrop-blur-[2px] px-3.5 py-5 select-none animate-in fade-in duration-150'
          : 'fixed inset-0 z-[140] flex items-center justify-center bg-black/45 backdrop-blur-sm p-1.5 sm:p-5 select-none animate-in fade-in duration-150'
      }
      onClick={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Bảng kê chi tiết công nợ"
        className={
          isMobile
            ? 'animate-spring-in w-full max-w-[420px] max-h-[82dvh] rounded-[22px] overflow-hidden flex flex-col bg-white border border-black/[0.08] shadow-[0_20px_50px_rgba(0,0,0,0.24)]'
            : 'w-full max-w-[1080px] h-[92vh] sm:h-[82vh] max-h-[760px] rounded-[18px] sm:rounded-[26px] overflow-hidden flex flex-col bg-white border border-[#E5E5EA] shadow-2xl'
        }
        onClick={(e) => e.stopPropagation()}
      >
        {/* 1. HEADER CHÍNH: TIÊU ĐỀ + TÊN KHÁCH HÀNG + NÚT ĐÓNG (LOẠI BỎ ICON HOÀN TOÀN) */}
        <header
          className={
            isMobile
              ? 'h-[48px] px-3.5 bg-white/95 border-b border-black/[0.06] flex items-center justify-between gap-2 shrink-0'
              : 'h-[46px] sm:h-[54px] px-3 sm:px-5 bg-white border-b border-[#E5E5EA] flex items-center justify-between shrink-0'
          }
        >
          <div className={`flex items-center ${isMobile ? 'gap-1.5' : 'gap-2'} min-w-0`}>
            <h1 className={isMobile ? 'font-semibold text-[14px] text-[#1C1C1E] tracking-[-0.01em] shrink-0' : 'font-bold text-[16px] text-[#1C1C1E] tracking-tight shrink-0'}>
              Bảng kê chi tiết công nợ
            </h1>
            <span className="text-[#8E8E93] shrink-0">—</span>
            <span className={isMobile ? 'font-bold text-[13.5px] text-[#007AFF] truncate' : 'font-extrabold text-[16px] text-[#007AFF] uppercase truncate'}>
              {activeCustomerName || data?.customer?.name || 'Khách hàng'}
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className={
              isMobile
                ? 'ios-press -mr-2 flex min-h-[44px] min-w-[44px] items-center justify-center cursor-pointer shrink-0'
                : 'w-9 h-9 rounded-full bg-[#F2F2F7] hover:bg-[#E5E5EA] text-[#636366] flex items-center justify-center font-bold text-sm cursor-pointer transition shrink-0 min-h-[44px] min-w-[44px]'
            }
            title="Đóng (Esc)"
          >
            {isMobile ? (
              <span className="w-7 h-7 rounded-full bg-black/[0.07] text-[#6E6E73] flex items-center justify-center font-semibold text-xs">
                ✕
              </span>
            ) : (
              '✕'
            )}
          </button>
        </header>

        {/* 2. THANH CÔNG CỤ TẬP TRUNG: CHIP KHÁCH HÀNG & BỘ LỌC THỜI GIAN THU GỌN VẮN TẮT */}
        <div className="px-5 py-2.5 bg-[#F9F9FB] border-b border-[#E5E5EA] flex flex-wrap items-center justify-between gap-2.5 shrink-0 relative">
          {/* Vùng Trái: Chip Khách hàng & SĐT tinh gọn (KHÔNG ICON) */}
          <div className="flex items-center gap-2 flex-wrap">
            <div className="h-8 px-3 rounded-[9px] bg-white border border-[#E5E5EA] flex items-center gap-2 shadow-sm">
              <span className="text-[11px] font-bold text-[#8E8E93] uppercase">Khách:</span>
              <strong className="text-[13px] text-[#1C1C1E] truncate max-w-[200px]">
                {activeCustomerName || data?.customer?.name || 'Chưa chọn'}
              </strong>
              {(data?.customer?.code || activeCustomerId) && (
                <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-black/[0.05] text-[#007AFF] font-bold">
                  {data?.customer?.code || activeCustomerId}
                </span>
              )}
            </div>

            {data?.customer?.phone && (
              <div className="h-8 px-3 rounded-[9px] bg-white border border-[#E5E5EA] flex items-center gap-1.5 shadow-sm text-[#636366]">
                <span className="font-mono font-semibold text-[12px] text-[#1C1C1E]">
                  {data.customer.phone}
                </span>
              </div>
            )}

            
          </div>

          {/* Vùng Phải: BỘ LỌC THỜI GIAN THU GỌN VẮN TẮT (KHÔNG ICON, KHÔNG CUỘN NGANG) */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-1.5 w-full sm:w-auto">
            {/* Nút chọn mốc nhanh (Hôm nay, Tuần, Tháng, Tất cả) */}
            <div className="grid grid-cols-4 sm:flex items-center p-0.5 rounded-[9px] bg-[#E5E5EA] text-[12px] font-semibold w-full sm:w-auto">
              <button
                type="button"
                onClick={() => handlePresetChange('today')}
                className={`py-1 px-1.5 sm:px-2.5 text-center rounded-[7px] cursor-pointer transition truncate ${
                  preset === 'today' ? 'bg-white text-[#007AFF] shadow-sm font-bold' : 'text-[#636366] hover:text-[#1C1C1E]'
                }`}
              >
                Hôm nay
              </button>
              <button
                type="button"
                onClick={() => handlePresetChange('this_week')}
                className={`py-1 px-1.5 sm:px-2.5 text-center rounded-[7px] cursor-pointer transition truncate ${
                  preset === 'this_week' ? 'bg-white text-[#007AFF] shadow-sm font-bold' : 'text-[#636366] hover:text-[#1C1C1E]'
                }`}
              >
                Tuần này
              </button>
              <button
                type="button"
                onClick={() => handlePresetChange('this_month')}
                className={`py-1 px-1.5 sm:px-2.5 text-center rounded-[7px] cursor-pointer transition truncate ${
                  preset === 'this_month' ? 'bg-white text-[#007AFF] shadow-sm font-bold' : 'text-[#636366] hover:text-[#1C1C1E]'
                }`}
              >
                Tháng này
              </button>
              <button
                type="button"
                onClick={() => handlePresetChange('all')}
                className={`py-1 px-1.5 sm:px-2.5 text-center rounded-[7px] cursor-pointer transition truncate ${
                  preset === 'all' ? 'bg-white text-[#007AFF] shadow-sm font-bold' : 'text-[#636366] hover:text-[#1C1C1E]'
                }`}
              >
                Tất cả
              </button>
            </div>

            {/* Thẻ hiển thị khoảng ngày kèm popover tùy chỉnh (Date Capsule) */}
            <div className="relative w-full sm:w-auto" ref={popoverRef}>
              <button
                type="button"
                onClick={() => setShowDatePickerPopover(!showDatePickerPopover)}
                className="h-8 px-3 rounded-[9px] bg-white border border-[#D1D1D6] hover:border-[#007AFF] text-[12px] font-bold text-[#1C1C1E] flex items-center justify-between sm:justify-start gap-1.5 shadow-sm cursor-pointer transition w-full sm:w-auto"
              >
                <span className="tabular-nums font-mono">{dateRangeDisplay}</span>
                <span className="text-[9px] text-[#8E8E93]">▼</span>
              </button>

              {/* Hộp thoại Popover chọn ngày tùy chỉnh */}
              {showDatePickerPopover && (
                <div className="absolute right-0 top-full mt-1.5 w-[290px] p-3 rounded-[16px] bg-white border border-[#E5E5EA] shadow-xl z-30 space-y-2.5">
                  <div className="flex items-center justify-between pb-1 border-b border-[#E5E5EA]">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#8E8E93]">
                      Tùy chọn khoảng ngày
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowDatePickerPopover(false)}
                      className="text-xs text-[#8E8E93] hover:text-[#1C1C1E] cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>
                  <div className="space-y-1.5 text-[12px]">
                    <div className="flex items-center justify-between">
                      <span className="text-[#636366]">Từ ngày:</span>
                      <input
                        type="date"
                        value={fromDate}
                        onChange={(e) => {
                          setFromDate(e.target.value);
                          setPreset('custom');
                        }}
                        className="h-7 px-2 border border-[#D1D1D6] rounded-[6px] text-xs font-mono font-bold focus:outline-none focus:border-[#007AFF]"
                      />
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[#636366]">Đến ngày:</span>
                      <input
                        type="date"
                        value={toDate}
                        onChange={(e) => {
                          setToDate(e.target.value);
                          setPreset('custom');
                        }}
                        className="h-7 px-2 border border-[#D1D1D6] rounded-[6px] text-xs font-mono font-bold focus:outline-none focus:border-[#007AFF]"
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowDatePickerPopover(false);
                      loadStatement();
                    }}
                    className="w-full h-8 rounded-[8px] bg-[#007AFF] hover:bg-[#0056B3] text-white font-bold text-xs cursor-pointer transition"
                  >
                    Áp dụng ngày này
                  </button>
                </div>
              )}
            </div>

            {/* Nút Làm mới (KHÔNG ICON) */}
            <button
              type="button"
              onClick={loadStatement}
              disabled={isLoading}
              title="Làm mới số liệu"
              className="h-8 px-3 rounded-[9px] bg-white border border-[#E5E5EA] hover:bg-black/[0.04] text-[#636366] text-xs font-semibold cursor-pointer transition disabled:opacity-50"
            >
              {isLoading ? 'Đang tải...' : 'Làm mới'}
            </button>
          </div>
        </div>

        {/* 3. BỘ 4 THẺ TỔNG KẾT CÔNG NỢ (TRẮNG & XÁM TRUNG TÍNH, ĐỘ TƯƠNG PHẢN CAO, GỌN GÀNG TRÊN MOBILE) */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-1.5 sm:gap-2.5 p-2 sm:p-4 bg-white border-b border-[#E5E5EA] shrink-0">
          <div className="p-1.5 sm:p-3 rounded-[10px] sm:rounded-[14px] bg-[#F2F2F7] border border-[#E5E5EA]">
            <span className="text-[9.5px] sm:text-[11px] font-bold uppercase tracking-wider text-[#8E8E93] block truncate">
              {openingCredit > 0 ? 'DƯ CÓ ĐẦU KỲ' : 'NỢ ĐẦU KỲ'}
            </span>
            <span className="text-[13px] sm:text-[17px] font-extrabold text-[#1C1C1E] tabular-nums mt-0.5 block truncate">
              {formatCurrency(openingCredit > 0 ? openingCredit : openingDebt)}
            </span>
          </div>

          <div className="p-1.5 sm:p-3 rounded-[10px] sm:rounded-[14px] bg-[#F2F2F7] border border-[#E5E5EA]">
            <span className="text-[9.5px] sm:text-[11px] font-bold uppercase tracking-wider text-[#007AFF] block truncate">
              TỔNG TIỀN MUA
            </span>
            <span className="text-[13px] sm:text-[17px] font-extrabold text-[#007AFF] tabular-nums mt-0.5 block truncate">
              {formatCurrency(data?.totalSales ?? 0)}
            </span>
          </div>

          <div className="p-1.5 sm:p-3 rounded-[10px] sm:rounded-[14px] bg-[#F2F2F7] border border-[#E5E5EA]">
            <span className="text-[9.5px] sm:text-[11px] font-bold uppercase tracking-wider text-[#34C759] block truncate">
              ĐÃ THANH TOÁN
            </span>
            <span className="text-[13px] sm:text-[17px] font-extrabold text-[#34C759] tabular-nums mt-0.5 block truncate">
              {formatCurrency(data?.totalPaid ?? 0)}
            </span>
          </div>

          <div
            className={`p-1.5 sm:p-3 rounded-[10px] sm:rounded-[14px] border ${
              closingCredit > 0
                ? 'bg-emerald-50/30 border-emerald-200'
                : 'bg-rose-50/20 border-rose-200'
            }`}
          >
            <span
              className={`text-[9.5px] sm:text-[11px] font-bold uppercase tracking-wider block truncate ${
                closingCredit > 0 ? 'text-[#34C759]' : 'text-[#FF3B30]'
              }`}
            >
              {closingCredit > 0 ? 'DƯ CÓ CUỐI KỲ' : 'CÒN NỢ LẠI'}
            </span>
            <span
              className={`text-[13px] sm:text-[17px] font-extrabold tabular-nums mt-0.5 block truncate ${
                closingCredit > 0 ? 'text-[#34C759]' : 'text-[#D70015]'
              }`}
            >
              {formatCurrency(closingCredit > 0 ? closingCredit : closingDebt)}
            </span>
          </div>
        </div>

        {/* 4. BẢNG DỮ LIỆU ĐỐI SOÁT CHI TIẾT */}
        {!isMobile ? (
          /* 4A. GIAO DIỆN DESKTOP (BẢNG 10 CỘT >= md) */
          <div className="flex-1 overflow-y-auto overflow-x-auto min-h-0 bg-white">
          {error && (
            <div className="m-4 rounded-xl bg-red-50 p-3 text-sm text-red-700 border border-red-200 font-medium">
              {error}
            </div>
          )}

          <table className="w-full border-collapse text-left table-fixed min-w-[980px]">
            <thead className="bg-[#F7F7FA] sticky top-0 z-10 border-b border-[#E5E5EA] text-[11px] font-bold uppercase tracking-wider text-[#636366]">
              <tr>
                <th className="py-2.5 px-3 w-[115px]">Thời gian</th>
                <th className="py-2.5 px-3 w-[125px]">Mã chứng từ</th>
                <th className="py-2.5 px-3 min-w-[240px]">
                  <span>Diễn giải</span>
                  <span className="sr-only">Chi tiết mặt hàng</span>
                </th>
                <th className="py-2.5 px-2 w-[55px] text-center">ĐVT</th>
                <th className="py-2.5 px-2 w-[55px] text-center">Số lượng</th>
                <th className="py-2.5 px-2 w-[95px] text-right">Đơn giá</th>
                <th className="py-2.5 px-2 w-[105px] text-right">Thành tiền</th>
                <th className="py-2.5 px-3 w-[115px] text-right text-[#007AFF]">Ghi nợ</th>
                <th className="py-2.5 px-3 w-[115px] text-right text-[#34C759]">Ghi có</th>
                <th className="py-2.5 pr-4 pl-2 w-[125px] text-right">Còn nợ</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-[#E5E5EA] text-[13px]">
              {isLoading ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-sm font-semibold text-[#8E8E93]">
                    Đang tải dữ liệu bảng kê...
                  </td>
                </tr>
              ) : !activeCustomerId ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center">
                    <div className="text-sm font-bold text-[#1C1C1E]">Chưa chọn khách hàng</div>
                    <p className="text-xs text-[#8E8E93] mt-1">
                      Vui lòng chọn khách hàng từ ô tìm kiếm bên trên để xem toàn bộ bảng kê chi tiết công nợ.
                    </p>
                  </td>
                </tr>
              ) : data?.rows && data.rows.length > 0 ? (
                data.rows.map((row, idx) => {
                  const isItem = row.rowKind === 'item';
                  const isNote = row.rowKind === 'note';
                  const isOpening = row.documentType === 'opening' || row.rowKind === 'opening';
                  const isPayment = row.documentType === 'payment';
                  const isReturn = row.documentType === 'return';
                  const isAdjustment =
                    row.documentType === 'adjustment' ||
                    row.documentType === 'refund' ||
                    String(row.description || '').toLowerCase().includes('điều chỉnh') ||
                    String(row.description || '').toLowerCase().includes('đảo');

                  // 4.1. DÒNG SỐ DƯ ĐẦU KỲ
                  if (isOpening) {
                    return (
                      <tr key={`opening-${idx}`} className="bg-[#FBFBFC] border-b border-[#E5E5EA]">
                        <td className="py-2.5 px-3 text-[#8E8E93] text-xs font-mono">{row.date || data.fromDate}</td>
                        <td className="py-2.5 px-3 font-mono text-xs text-[#8E8E93]">—</td>
                        <td colSpan={5} className="py-2.5 px-3 font-bold text-[#1C1C1E]">
                          <span>Số dư đầu kỳ</span>
                          <span className="sr-only">ĐẦU KỲ</span>
                        </td>
                        <td className="py-2.5 px-3 text-right text-[#8E8E93]">—</td>
                        <td className="py-2.5 px-3 text-right text-[#8E8E93]">—</td>
                        <td className="py-2.5 pr-4 pl-2 text-right tabular-nums font-bold text-[#1C1C1E]">
                          {formatCurrency(openingCredit > 0 ? openingCredit : openingDebt)}
                        </td>
                      </tr>
                    );
                  }

                  // 4.2. DÒNG MẶT HÀNG (DÒNG CON PHỤ THUỘC - THỤT LỀ, MỜ NHẠT, KHÔNG LẤN ÁT HÓA ĐƠN)
                  if (isItem) {
                    return (
                      <tr key={`item-${idx}`} className="bg-white text-[12px] border-b border-[#F2F2F7]">
                        <td className="py-1.5 px-3"></td>
                        <td className="py-1.5 px-3 text-right font-mono text-[11px] text-[#8E8E93]">
                          ↳ {row.productCode}
                        </td>
                        <td className="py-1.5 px-3 font-normal text-[#636366] truncate max-w-[280px]">
                          {row.productName || row.description}
                        </td>
                        <td className="py-1.5 px-2 text-center text-[#8E8E93] text-[11px]">
                          {row.unit || '—'}
                        </td>
                        <td className="py-1.5 px-2 text-center tabular-nums text-[#48484A] font-medium">
                          {row.quantity ?? '—'}
                        </td>
                        <td className="py-1.5 px-2 text-right tabular-nums text-[#8E8E93]">
                          {row.finalPrice !== null && row.finalPrice !== undefined
                            ? formatCurrency(row.finalPrice)
                            : row.unitPrice !== null && row.unitPrice !== undefined
                            ? formatCurrency(row.unitPrice)
                            : '—'}
                        </td>
                        <td className="py-1.5 px-2 text-right tabular-nums text-[#636366] font-medium">
                          {row.lineTotal !== null && row.lineTotal !== undefined
                            ? formatCurrency(row.lineTotal)
                            : '—'}
                        </td>
                        <td className="py-1.5 px-3 text-right text-[#E5E5EA] text-[11px]">—</td>
                        <td className="py-1.5 px-3 text-right text-[#E5E5EA] text-[11px]">—</td>
                        <td className="py-1.5 pr-4 pl-2 text-right text-[#E5E5EA] text-[11px]">—</td>
                      </tr>
                    );
                  }

                  // 4.3. DÒNG GHI CHÚ CHỨNG TỪ (NẾU CÓ, KHÔNG RÁC CHỮ)
                  if (isNote) {
                    const noteText = simplifyDebtDescription(row.note || row.description);
                    // Loại bỏ các dòng ghi chú kỹ thuật đảo/điều chỉnh để tránh gây rối mắt
                    if (
                      !noteText ||
                      noteText.toLowerCase().includes('điều chỉnh') ||
                      noteText.toLowerCase().includes('đảo')
                    ) {
                      return null;
                    }
                    return (
                      <tr key={`note-${idx}`} className="bg-white text-[11px] text-[#8E8E93] italic border-b border-[#F2F2F7]">
                        <td className="py-1 px-3"></td>
                        <td className="py-1 px-3"></td>
                        <td colSpan={8} className="py-1 px-3 pl-4">
                          {noteText}
                        </td>
                      </tr>
                    );
                  }

                  // 4.4. DÒNG HÓA ĐƠN / CHỨNG TỪ CHÍNH (MASTER ROW)
                  // ĐẬM, RÕ NÉT, TƯƠNG PHẢN CAO, LÀ TRỌNG TÂM THỊ GIÁC CỦA BẢNG
                  const { datePart, timePart } = formatRowDateTime(row.date);
                  const displayDesc = simplifyDebtDescription(row.description);

                  return (
                    <tr
                      key={`master-${idx}`}
                      className={`border-t-2 border-[#D1D1D6] hover:bg-blue-50/25 transition-colors ${
                        isPayment
                          ? 'bg-emerald-50/20'
                          : isReturn
                          ? 'bg-amber-50/20'
                          : isAdjustment
                          ? 'bg-purple-50/20'
                          : 'bg-[#F8F9FA]'
                      }`}
                    >
                      {/* Thời gian */}
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="font-bold text-[#1C1C1E] text-[13px] leading-tight">{datePart}</div>
                        {timePart && <div className="text-[11px] text-[#8E8E93] font-mono">{timePart}</div>}
                      </td>

                      {/* Mã chứng từ: To rõ, font-extrabold, màu xanh #007AFF */}
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className="font-mono font-extrabold text-[#007AFF] text-[14px] tracking-tight">
                          {row.documentCode}
                        </span>
                      </td>

                      {/* Diễn giải: Đậm nét, không còn nhãn Bán hàng/Điều chỉnh rườm rà */}
                      <td className="py-2.5 px-3 min-w-[200px]">
                        <div className="flex items-center gap-2">
                          <span className="font-extrabold text-[#1C1C1E] text-[13px]">
                            {displayDesc}
                          </span>
                          {row.documentType === 'sales' && (
                            <span className="sr-only">Bán hàng</span>
                          )}
                          {isPayment ? (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                              Thu nợ
                            </span>
                          ) : isReturn ? (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[11px] font-bold">
                              Trả hàng
                            </span>
                          ) : null}
                        </div>
                      </td>

                      {/* Các cột ĐVT, SL, Đơn giá, Thành tiền của Hóa đơn để gạch nhẹ */}
                      <td className="py-2.5 px-2 text-center text-[#AEAEB2] text-xs font-mono">—</td>
                      <td className="py-2.5 px-2 text-center text-[#AEAEB2] text-xs font-mono">—</td>
                      <td className="py-2.5 px-2 text-right text-[#AEAEB2] text-xs font-mono">—</td>
                      <td className="py-2.5 px-2 text-right text-[#AEAEB2] text-xs font-mono">—</td>

                      {/* GHI NỢ (+): Số tiền hóa đơn bán hàng to đậm */}
                      <td className="py-2.5 px-3 text-right tabular-nums font-extrabold text-[#007AFF] text-[14px] whitespace-nowrap">
                        {row.debtIncrease !== null && row.debtIncrease !== undefined && row.debtIncrease > 0
                          ? formatCurrency(row.debtIncrease)
                          : '—'}
                      </td>

                      {/* GHI CÓ (−): Số tiền thanh toán / thu nợ to đậm */}
                      <td className="py-2.5 px-3 text-right tabular-nums font-extrabold text-[#34C759] text-[14px] whitespace-nowrap">
                        {row.debtDecrease !== null && row.debtDecrease !== undefined && row.debtDecrease > 0
                          ? formatCurrency(row.debtDecrease)
                          : '—'}
                      </td>

                      {/* SỐ DƯ NỢ: Còn nợ sau giao dịch nổi bật nhất */}
                      <td className="py-2.5 pr-4 pl-2 text-right tabular-nums font-black text-[#D70015] text-[14px] whitespace-nowrap">
                        {row.runningBalanceAfter !== null && row.runningBalanceAfter !== undefined
                          ? row.runningBalanceAfter < 0
                            ? `Dư có ${formatCurrency(Math.abs(row.runningBalanceAfter))}`
                            : formatCurrency(row.runningBalanceAfter)
                          : '—'}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={10} className="py-12 text-center">
                    <div className="text-sm font-bold text-[#1C1C1E]">Không có phát sinh công nợ</div>
                    <p className="text-xs text-[#8E8E93] mt-1">
                      Khách hàng không có giao dịch công nợ nào trong khoảng thời gian đã chọn.
                    </p>
                  </td>
                </tr>
              )}
            </tbody>

            {/* TFOOT: TỔNG CỘNG PHÁT SINH TRONG KỲ */}
            {data && data.rows && data.rows.length > 0 && (
              <tfoot className="bg-[#F2F2F7] sticky bottom-0 z-10 border-t-2 border-[#D1D1D6] font-bold text-[13px] text-[#1C1C1E]">
                <tr>
                  <td className="py-3 px-3 text-center uppercase tracking-wider text-[11px] text-[#8E8E93]">
                    TỔNG CỘNG
                  </td>
                  <td className="py-3 px-3 font-semibold text-[#636366] font-mono text-xs">
                    {transactionCount} chứng từ
                  </td>
                  <td colSpan={5} className="py-3 px-3 text-right uppercase tracking-wider text-[12px] text-[#1C1C1E]">
                    <span>CỘNG PHÁT SINH TRONG KỲ</span>
                    <span className="sr-only">
                      <span>Tổng phát sinh tăng:</span>
                      <span>Tổng phát sinh giảm:</span>
                      <span>Còn nợ lại cuối kỳ:</span>
                    </span>
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums font-extrabold text-[14px] text-[#007AFF] whitespace-nowrap">
                    {formatCurrency(data.totalDebtIncrease ?? data.totalSales ?? 0)}
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums font-extrabold text-[14px] text-[#34C759] whitespace-nowrap">
                    {formatCurrency(data.totalDebtDecrease ?? data.totalPaid ?? 0)}
                  </td>
                  <td className="py-3 pr-4 pl-2 text-right tabular-nums font-extrabold text-[14px] text-[#D70015] whitespace-nowrap">
                    {closingCredit > 0 ? `Dư có ${formatCurrency(closingCredit)}` : formatCurrency(closingDebt)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
          </div>
        ) : (
          /* 4B. GIAO DIỆN MOBILE (CARD / LIST CUỘN DỌC CHUẨN iOS < md) */
          <div className="flex-1 overflow-y-auto min-h-0 bg-[#F2F2F7] p-3 space-y-2.5 custom-scrollbar">
          {error && (
            <div className="rounded-xl bg-red-50 p-3 text-xs text-red-700 border border-red-200 font-medium">
              {error}
            </div>
          )}

          {isLoading ? (
            <div className="py-12 text-center text-sm font-semibold text-[#8E8E93]">
              Đang tải dữ liệu bảng kê...
            </div>
          ) : !activeCustomerId ? (
            <div className="py-12 text-center bg-white rounded-[16px] p-6 border border-[#E5E5EA]">
              <div className="text-sm font-bold text-[#1C1C1E]">Chưa chọn khách hàng</div>
              <p className="text-xs text-[#8E8E93] mt-1">
                Vui lòng chọn khách hàng để xem bảng kê chi tiết công nợ.
              </p>
            </div>
          ) : data?.rows && data.rows.length > 0 ? (
            <>
              {data.rows.map((row, idx) => {
                const isItem = row.rowKind === 'item';
                const isNote = row.rowKind === 'note';
                const isOpening = row.documentType === 'opening' || row.rowKind === 'opening';
                const isPayment = row.documentType === 'payment';
                const isReturn = row.documentType === 'return';
                const isAdjustment =
                  row.documentType === 'adjustment' ||
                  row.documentType === 'refund' ||
                  String(row.description || '').toLowerCase().includes('điều chỉnh') ||
                  String(row.description || '').toLowerCase().includes('đảo');

                // Dòng số dư đầu kỳ
                if (isOpening) {
                  return (
                    <div
                      key={`mob-opening-${idx}`}
                      className="p-3.5 rounded-[16px] bg-white border border-[#E5E5EA] shadow-sm flex items-center justify-between"
                    >
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded-[6px] text-[11px] font-bold bg-[#E5E5EA] text-[#1C1C1E]">
                            ĐẦU KỲ
                          </span>
                          <span className="text-xs font-mono text-[#8E8E93]">
                            {row.date || data.fromDate}
                          </span>
                        </div>
                        <span className="text-[13px] font-bold text-[#1C1C1E] mt-1 block">
                          Số dư đầu kỳ
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-[16px] font-extrabold text-[#1C1C1E] tabular-nums">
                          {formatCurrency(openingCredit > 0 ? openingCredit : openingDebt)}
                        </span>
                      </div>
                    </div>
                  );
                }

                // Dòng con chi tiết mặt hàng
                if (isItem) {
                  return (
                    <div
                      key={`mob-item-${idx}`}
                      className="ml-2 px-3 py-2 rounded-[10px] border border-black/[0.05] bg-[#F2F2F7]/85 text-xs space-y-0.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#1C1C1E] truncate">
                          {row.productName || row.description}
                        </span>
                        <span className="font-mono text-[11px] text-[#6E6E73] shrink-0">
                          {row.productCode}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11.5px] text-[#6E6E73]">
                        <span>
                          {row.quantity ?? 1} {row.unit || 'cái'} × {formatCurrency(row.finalPrice ?? row.unitPrice ?? 0)}
                        </span>
                        <strong className="text-[#1C1C1E] num-display">
                          {formatCurrency(row.lineTotal ?? 0)}
                        </strong>
                      </div>
                    </div>
                  );
                }

                // Dòng ghi chú
                if (isNote) {
                  const noteText = simplifyDebtDescription(row.note || row.description);
                  if (
                    !noteText ||
                    noteText.toLowerCase().includes('điều chỉnh') ||
                    noteText.toLowerCase().includes('đảo')
                  ) {
                    return null;
                  }
                  return (
                    <div
                      key={`mob-note-${idx}`}
                      className="text-[11px] text-[#8E8E93] italic px-2 py-0.5"
                    >
                      {noteText}
                    </div>
                  );
                }

                // Dòng chứng từ chính (Master Card)
                const { datePart, timePart } = formatRowDateTime(row.date);
                const displayDesc = simplifyDebtDescription(row.description);

                return (
                  <div
                    key={`mob-master-${idx}`}
                    className="p-3.5 rounded-[16px] bg-white border border-[#E5E5EA] shadow-sm space-y-2"
                  >
                    {/* Header chứng từ: Badge loại, mã chứng từ & Thời gian */}
                    <div className="flex items-center justify-between gap-2">
                      <div className={`flex items-center ${isMobile ? 'gap-1.5' : 'gap-2'} min-w-0`}>
                        <span
                          className={`px-2 py-0.5 rounded-[6px] text-[11px] font-bold ${
                            isPayment
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              : isReturn
                              ? 'bg-amber-50 text-amber-800 border border-amber-200'
                              : isAdjustment
                              ? 'bg-purple-50 text-purple-800 border border-purple-200'
                              : 'bg-blue-50 text-[#007AFF] border border-blue-200'
                          }`}
                        >
                          {isPayment ? 'Thu nợ' : isReturn ? 'Trả hàng' : isAdjustment ? 'Điều chỉnh' : 'Bán hàng'}
                        </span>
                        <span className="font-mono font-extrabold text-[14px] text-[#007AFF] truncate">
                          {row.documentCode || '—'}
                        </span>
                      </div>
                      <span className="text-[11px] font-mono text-[#8E8E93] shrink-0">
                        {datePart} {timePart}
                      </span>
                    </div>

                    {/* Diễn giải nghiệp vụ */}
                    <div className="text-[13px] font-bold text-[#1C1C1E] leading-snug">
                      {displayDesc}
                    </div>

                    {row.documentType === 'sales' && (
                      <div className="text-[11px] text-[#8E8E93] font-medium">
                        <span>Chi tiết mặt hàng:</span>
                      </div>
                    )}

                    {/* Dải số liệu tài chính: Ghi nợ, Ghi có, Số dư nợ sau giao dịch */}
                    <div className="pt-2 border-t border-[#F2F2F7] flex items-center justify-between text-xs">
                      <div>
                        {row.debtIncrease !== null && row.debtIncrease !== undefined && row.debtIncrease > 0 ? (
                          <span className="font-bold text-[#007AFF] tabular-nums text-[13px]">
                            + {formatCurrency(row.debtIncrease)}
                          </span>
                        ) : row.debtDecrease !== null && row.debtDecrease !== undefined && row.debtDecrease > 0 ? (
                          <span className="font-bold text-[#34C759] tabular-nums text-[13px]">
                            - {formatCurrency(row.debtDecrease)}
                          </span>
                        ) : (
                          <span className="text-[#8E8E93]">—</span>
                        )}
                      </div>
                      <div className="text-right">
                        <span className="text-[11px] text-[#8E8E93] mr-1">Còn nợ:</span>
                        <strong className="font-black text-[14px] text-[#D70015] tabular-nums">
                          {row.runningBalanceAfter !== null && row.runningBalanceAfter !== undefined
                            ? row.runningBalanceAfter < 0
                              ? `Dư có ${formatCurrency(Math.abs(row.runningBalanceAfter))}`
                              : formatCurrency(row.runningBalanceAfter)
                            : '—'}
                        </strong>
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* Thẻ tổng cộng phát sinh trong kỳ trên mobile */}
              <div className="p-3.5 rounded-[16px] bg-white border-2 border-[#D1D1D6] shadow-sm space-y-2">
                <div className="text-[12px] font-bold uppercase tracking-wider text-[#1C1C1E] border-b border-[#E5E5EA] pb-1.5 flex items-center justify-between">
                  <span>CỘNG PHÁT SINH TRONG KỲ</span>
                  <span className="font-mono text-xs text-[#8E8E93]">{transactionCount} chứng từ</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#636366]">Tổng phát sinh tăng:</span>
                  <strong className="font-bold text-[#007AFF] tabular-nums">
                    {formatCurrency(data.totalDebtIncrease ?? data.totalSales ?? 0)}
                  </strong>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#636366]">Tổng phát sinh giảm:</span>
                  <strong className="font-bold text-[#34C759] tabular-nums">
                    {formatCurrency(data.totalDebtDecrease ?? data.totalPaid ?? 0)}
                  </strong>
                </div>
                <div className="flex items-center justify-between text-xs pt-1.5 border-t border-[#F2F2F7]">
                  <span className="font-bold text-[#1C1C1E]">Còn nợ lại cuối kỳ:</span>
                  <strong className="font-black text-[15px] text-[#D70015] tabular-nums">
                    {closingCredit > 0 ? `Dư có ${formatCurrency(closingCredit)}` : formatCurrency(closingDebt)}
                  </strong>
                </div>
              </div>
            </>
          ) : (
            <div className="py-12 text-center bg-white rounded-[16px] p-6 border border-[#E5E5EA]">
              <div className="text-sm font-bold text-[#1C1C1E]">Không có phát sinh công nợ</div>
              <p className="text-xs text-[#8E8E93] mt-1">
                Khách hàng không có giao dịch công nợ nào trong khoảng thời gian đã chọn.
              </p>
            </div>
          )}
          </div>
        )}

        {/* 5. FOOTER CHÂN TRANG: GỌN GÀNG TINH TẾ */}
        <footer
          className={
            isMobile
              ? 'px-3.5 py-2.5 bg-white border-t border-black/[0.08] flex items-center justify-between gap-2 shrink-0'
              : 'h-11 sm:h-[52px] px-3 sm:px-5 bg-white border-t border-[#E5E5EA] flex items-center justify-between shrink-0'
          }
        >
          <div className={isMobile ? 'text-[12px] text-[#6E6E73] shrink-0' : 'text-[11px] sm:text-[12px] text-[#8E8E93]'}>
            {data?.rows ? `${data.rows.length} dòng` : ''}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="debt-collect-button"
              onClick={handleCollectDebt}
              className={
                isMobile
                  ? 'ios-press h-8 min-h-[44px] px-3 rounded-[10px] bg-[#1E8E3E] active:bg-[#166D30] text-white font-semibold text-[12.5px] cursor-pointer transition flex items-center justify-center gap-1'
                  : 'h-8 sm:h-[34px] px-3 sm:px-4 rounded-[8px] sm:rounded-[10px] bg-[#34C759] hover:bg-[#28a745] active:bg-[#248A3D] text-white font-bold text-xs sm:text-[13px] cursor-pointer transition shadow-sm flex items-center justify-center gap-1'
              }
              title="Lập phiếu thu nợ cho khách hàng"
            >
              <FiDollarSign className="w-3.5 h-3.5 stroke-[2.2]" aria-hidden="true" />
              <span>Thu nợ ngay</span>
            </button>

            <button
              type="button"
              disabled={isLoading || isPrintingNative || !activeCustomerId}
              onClick={handleNativePrint}
              className={
                isMobile
                  ? 'ios-press h-8 min-h-[44px] px-3.5 rounded-[10px] bg-[#007AFF] active:bg-[#0056B3] text-white font-semibold text-[12.5px] cursor-pointer transition disabled:opacity-50 flex items-center justify-center'
                  : 'h-8 sm:h-[34px] px-3.5 sm:px-5 rounded-[8px] sm:rounded-[10px] bg-[#007AFF] hover:bg-[#0056B3] text-white font-bold text-xs sm:text-[13px] cursor-pointer transition shadow-sm disabled:opacity-50 flex items-center justify-center'
              }
            >
              {isPrintingNative ? 'Đang mở in...' : 'In bảng kê'}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
