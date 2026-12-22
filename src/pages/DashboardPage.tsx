import { useState, useMemo } from 'react';
import {
  FiArrowDown,
  FiArrowLeft,
  FiArrowUp,
  FiDollarSign,
  FiUsers,
  FiCalendar,
  FiRefreshCw,
  FiAlertCircle,
  FiAward,
  FiPieChart,
  FiTrendingUp,
  FiRepeat,
  FiCheckCircle,
  FiGrid,
  FiRotateCcw,
  FiPackage,
  FiPlus,
  FiExternalLink,
  FiBarChart2
} from 'react-icons/fi';
import type React from 'react';
import type { AdminNavigationHandlers } from '../types/navigation';
import { PosIosSidebar } from '../components/sales/PosIosSidebar';
import { EziSaleLogo } from '../components/common/EziSaleLogo';
import { useIsMobile } from '../hooks/useIsMobile';
import { formatCurrency } from '../lib/format';
import type { InvoiceTab, Product, Customer, PosDocumentState, PaymentMethod } from '../types/sales';
import type { CashbookEntry } from './CashbookPage';
import {
  filterDocsByPeriod,
  computeSummaryFromDocuments,
  calculateDailyTrend,
  calculateMonthlyTrend,
  calculateHourlyTrend,
  calculatePaymentBreakdown,
  calculateDailyComparison,
  calculatePeriodComparison,
  calculateNiceYAxis,
  formatLocalDate,
  toLocalDateString,
  getDocDateString,
  type PaymentBreakdownItem,
  type DailyComparisonData,
  type DailyTrendPoint,
  type HourlyTrendPoint,
  type PeriodComparisonData
} from '../lib/dashboardMetrics';
import { calculateDocumentTotals } from '../lib/pos';

export type DashboardSummary = {
  revenue: number;
  invoiceCount: number;
  newCustomerCount: number;
  returnTotal: number;
  recentRevenue: Array<{ label: string; value: number }>;
  topProducts: Array<{ code: string; name: string; quantity: number }>;
  paymentBreakdown?: PaymentBreakdownItem[];
  dailyComparison?: DailyComparisonData;
  dailyTrend?: DailyTrendPoint[];
  hourlyTrend?: HourlyTrendPoint[];
  oldDebtCollected?: number;
};

export type DashboardPageProps = AdminNavigationHandlers & {
  summary: DashboardSummary;
  salesDocuments?: PosDocumentState[];
  returnDocuments?: PosDocumentState[];
  products?: Product[];
  customers?: Customer[];
  cashbookEntries?: CashbookEntry[];
  onPeriodChange?: (period: 'today' | '7days' | 'month') => void;
  staffName?: string;
  tabs?: InvoiceTab[];
  activeTabId?: string;
  onSelectTab?: (id: string) => void;
  activeItemCount?: number;
  isLoading?: boolean;
  error?: string | null;
  onRefresh?: () => void | Promise<void>;
  onOpenCustomerModal?: () => void;
  onOpenReturnInvoiceModal?: () => void;
  onOpenPaymentReceiptModal?: () => void;
  onOpenPurchaseEntryPage?: () => void;
};

export function formatChartLabel(label: string, maxLength: number = 14): string {
  if (!label || label.length <= maxLength) {
    return label ?? '';
  }
  const prefix = label.slice(0, Math.max(0, maxLength - 3)).replace(/[-_.\s]+$/, '');
  return `${prefix}...`;
}

export function formatCompactCurrency(val: number): { compact: string; full: string } {
  const full = formatCurrency(val) + ' ₫';
  const abs = Math.abs(val);
  if (abs >= 1_000_000_000) {
    const b = (val / 1_000_000_000).toLocaleString('vi-VN', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 2
    });
    return { compact: `${b} tỷ ₫`, full };
  }
  if (abs >= 100_000_000) {
    const m = (val / 1_000_000).toLocaleString('vi-VN', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 1
    });
    return { compact: `${m} tr ₫`, full };
  }
  return { compact: full, full };
}

export function formatCompactNumber(val: number): string {
  const abs = Math.abs(val);
  if (abs >= 1_000_000_000) {
    return `${(val / 1_000_000_000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} tỷ ₫`;
  }
  if (abs >= 1_000_000) {
    return `${(val / 1_000_000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} tr ₫`;
  }
  return `${formatCurrency(val)} ₫`;
}

export function formatYAxisNumber(val: number): string {
  if (val <= 0) return '0';
  const abs = Math.abs(val);
  if (abs >= 1_000_000_000) {
    return `${(val / 1_000_000_000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} tỷ`;
  }
  if (abs >= 1_000_000) {
    return `${(val / 1_000_000).toLocaleString('vi-VN', { maximumFractionDigits: 0 })} tr`;
  }
  if (abs >= 1_000) {
    return `${(val / 1_000).toLocaleString('vi-VN', { maximumFractionDigits: 0 })} k`;
  }
  return String(Math.round(val));
}

function renderComparisonChip({
  changePercent,
  periodFilter,
  invertTrend = false,
  customLabel,
  customPositiveText
}: {
  changePercent: number | null | undefined;
  periodFilter: 'today' | '7days' | 'month';
  invertTrend?: boolean;
  customLabel?: string;
  customPositiveText?: string;
  showComparisonText?: boolean;
}) {
  // Nếu chưa tính được hoặc bằng null/undefined hoặc = 0, BỎ CHIP HẲN thay vì để ô trống / dấu gạch
  if (changePercent === null || changePercent === undefined || Number.isNaN(changePercent) || changePercent === 0) {
    return null;
  }

  const comparisonLabel =
    periodFilter === 'today'
      ? 'so với hôm qua'
      : periodFilter === '7days'
      ? 'so với 7 ngày trước'
      : 'so với tháng trước';

  const isPositive = changePercent > 0;
  const isGood = invertTrend ? !isPositive : isPositive;
  const colorClass = isGood
    ? 'bg-emerald-500/10 text-[#248A3D]'
    : 'bg-rose-500/10 text-[#FF3B30]';

  const formattedVal = Math.abs(changePercent).toLocaleString('vi-VN', { maximumFractionDigits: 1 });
  const baseText = `${isPositive ? '▲' : '▼'} ${formattedVal}%`;
  // Đồng bộ giữa các thẻ: chỉ cần số và ký hiệu, không kèm chữ "so với tháng trước"
  const displayText = customPositiveText && isPositive
    ? customPositiveText
    : baseText;

  return (
    <span
      title={customLabel || `${isPositive ? 'Tăng' : 'Giảm'} ${formattedVal}% ${comparisonLabel}`}
      className={`px-2 py-0.5 rounded-full font-bold text-[10.5px] inline-flex items-center gap-1 select-none shrink-0 ${colorClass}`}
    >
      {displayText}
    </span>
  );
}

export function DashboardPage(props: DashboardPageProps) {
  const isMobile = useIsMobile();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [periodFilter, setPeriodFilter] = useState<'today' | '7days' | 'month'>('today');
  const [hoveredPointIndex, setHoveredPointIndex] = useState<number | null>(null);

  const handlePeriodChange = (period: 'today' | '7days' | 'month') => {
    setPeriodFilter(period);
    props.onPeriodChange?.(period);
  };

  const periodLabel = periodFilter === 'today' ? 'Hôm nay' : periodFilter === '7days' ? '7 ngày qua' : 'Tháng này';

  // Lọc danh sách hóa đơn bán và trả theo đúng kỳ lọc
  const filteredSales = useMemo(() => {
    if (!props.salesDocuments) return [];
    return filterDocsByPeriod(props.salesDocuments, periodFilter);
  }, [props.salesDocuments, periodFilter]);

  const filteredReturns = useMemo(() => {
    if (!props.returnDocuments) return [];
    return filterDocsByPeriod(props.returnDocuments, periodFilter);
  }, [props.returnDocuments, periodFilter]);

  // Khách hàng mới thực tế theo ngày tạo (tránh số liệu import 188 ảo - Item 4)
  const realNewCustomerCount = useMemo(() => {
    if (!props.customers || props.customers.length === 0) {
      return props.summary.newCustomerCount;
    }
    const todayStr = formatLocalDate(new Date());
    if (periodFilter === 'today') {
      return props.customers.filter((c) => toLocalDateString(c.createdAt) === todayStr).length;
    }
    if (periodFilter === '7days') {
      const sevenAgo = new Date();
      sevenAgo.setDate(sevenAgo.getDate() - 6);
      const sevenStr = formatLocalDate(sevenAgo);
      return props.customers.filter((c) => {
        const d = toLocalDateString(c.createdAt);
        return d >= sevenStr && d <= todayStr;
      }).length;
    }
    const monthPrefix = todayStr.slice(0, 7);
    return props.customers.filter((c) => toLocalDateString(c.createdAt).startsWith(monthPrefix)).length;
  }, [props.customers, periodFilter, props.summary.newCustomerCount]);

  // Re-calculate summary reactively when salesDocuments are passed
  const currentSummary = useMemo<DashboardSummary>(() => {
    if (!props.salesDocuments) {
      return props.summary;
    }
    const computed = computeSummaryFromDocuments(
      filteredSales,
      filteredReturns,
      realNewCustomerCount
    );

    return {
      ...computed,
      dailyTrend: props.summary.dailyTrend ?? calculateDailyTrend(props.salesDocuments),
      hourlyTrend: calculateHourlyTrend(filteredSales)
    };
  }, [props.salesDocuments, props.summary, filteredSales, filteredReturns, realNewCustomerCount]);

  const handleRefreshClick = async () => {
    if (!props.onRefresh || isRefreshing) return;
    setIsRefreshing(true);
    try {
      await props.onRefresh();
    } finally {
      setIsRefreshing(false);
    }
  };

  // Ngày hiện tại định dạng tiếng Việt chuẩn: Thứ ..., ngày dd/mm/yyyy
  const currentDateString = useMemo(() => {
    const now = new Date();
    const days = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
    const dayName = days[now.getDay()];
    const d = String(now.getDate()).padStart(2, '0');
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const y = now.getFullYear();
    return `${dayName}, ${d}/${m}/${y}`;
  }, []);

  // 1. Dữ liệu phân bổ thanh toán (Cơ cấu thanh toán / Tổng bán) từ hóa đơn thực tế theo kỳ lọc (Item 3)
  const paymentBreakdown = useMemo<PaymentBreakdownItem[]>(() => {
    let rawBreakdown: PaymentBreakdownItem[] = [];
    if (props.salesDocuments) {
      rawBreakdown = calculatePaymentBreakdown(filteredSales, filteredReturns);
    } else if (currentSummary.paymentBreakdown && currentSummary.paymentBreakdown.length > 0) {
      rawBreakdown = currentSummary.paymentBreakdown;
    } else if (currentSummary.revenue > 0) {
      rawBreakdown = [
        {
          method: 'cash',
          label: 'Tiền mặt',
          total: currentSummary.revenue,
          count: currentSummary.invoiceCount,
          percentage: 100,
          color: '#34C759'
        }
      ];
    }

    // Xóa phương thức 'thẻ POS' (card) khỏi biểu đồ tròn
    // Nếu có phát sinh từ thẻ POS, gộp vào chuyển khoản để bảo toàn tổng doanh thu
    const isCard = (item: PaymentBreakdownItem) =>
      item.method === 'card' ||
      item.label.toLowerCase().includes('thẻ') ||
      item.label.toLowerCase().includes('pos');

    const cardItem = rawBreakdown.find(isCard);
    const filtered = rawBreakdown.filter((item) => !isCard(item));

    if (cardItem && cardItem.total > 0) {
      const bankItem = filtered.find((item) => item.method === 'bank');
      if (bankItem) {
        bankItem.total += cardItem.total;
        bankItem.count += cardItem.count;
      }
    }

    const grandTotal = filtered.reduce((sum, item) => sum + item.total, 0);
    return filtered
      .map((item) => ({
        ...item,
        percentage: grandTotal > 0 ? Math.round((item.total / grandTotal) * 1000) / 10 : 0
      }))
      .sort((a, b) => b.total - a.total);
  }, [props.salesDocuments, filteredSales, filteredReturns, currentSummary.paymentBreakdown, currentSummary.revenue, currentSummary.invoiceCount]);

  const periodTotalSales = useMemo(() => {
    return paymentBreakdown.reduce((sum, item) => sum + item.total, 0);
  }, [paymentBreakdown]);

  // 2. Dữ liệu biểu đồ cột (Bar / Column Chart) doanh thu theo giờ hoặc ngày (Item 7)
  const chartBars = useMemo(() => {
    let points: Array<{ label: string; revenue: number; orderCount?: number }> = [];

    if (props.salesDocuments && props.salesDocuments.length > 0) {
      if (periodFilter === 'today') {
        const hourly = calculateHourlyTrend(filteredSales, undefined, filteredReturns);
        points = hourly.map((h) => ({ label: h.hour, revenue: h.revenue, orderCount: h.orderCount }));
      } else if (periodFilter === '7days') {
        const daily = calculateDailyTrend(filteredSales, 7, new Date(), filteredReturns);
        points = daily.map((d) => ({ label: d.label, revenue: d.revenue, orderCount: d.orderCount }));
      } else {
        const monthly = calculateMonthlyTrend(filteredSales, new Date(), filteredReturns);
        points = monthly.map((d) => ({
          label: d.label,
          revenue: d.revenue,
          orderCount: d.orderCount
        }));
      }
    } else if (currentSummary.recentRevenue && currentSummary.recentRevenue.length > 0) {
      points = currentSummary.recentRevenue.map((item, idx) => ({
        label: `Kỳ ${idx + 1}`,
        revenue: item.value,
        orderCount: 1
      }));
    } else {
      points = [
        { label: '08:00', revenue: 0, orderCount: 0 },
        { label: '10:00', revenue: 0, orderCount: 0 },
        { label: '12:00', revenue: 0, orderCount: 0 },
        { label: '14:00', revenue: 0, orderCount: 0 },
        { label: '16:00', revenue: 0, orderCount: 0 },
        { label: '18:00', revenue: 0, orderCount: 0 },
        { label: '20:00', revenue: 0, orderCount: 0 }
      ];
    }

    const maxChartVal = Math.max(...points.map((p) => p.revenue), 0);
    const yAxisScale = calculateNiceYAxis(maxChartVal);
    let peakBarIndex = -1;
    if (maxChartVal > 0) {
      points.forEach((p, idx) => {
        if (p.revenue === maxChartVal) {
          peakBarIndex = idx;
        }
      });
    }

    return {
      bars: points,
      maxChartVal,
      yAxisScale,
      peakBarIndex,
      hasChartData: maxChartVal > 0
    };
  }, [props.salesDocuments, filteredSales, periodFilter, currentSummary.recentRevenue]);

  const peakBar = useMemo(() => {
    if (!chartBars.hasChartData || chartBars.maxChartVal <= 0) return null;
    const bar = chartBars.bars[chartBars.peakBarIndex];
    if (!bar || bar.revenue <= 0) return null;
    return bar;
  }, [chartBars]);

  const peakBarInfo = useMemo(() => {
    if (!peakBar) return null;
    const compactVal = formatCompactNumber(peakBar.revenue);
    const prefix = periodFilter === 'today' ? 'Giờ cao nhất:' : 'Ngày cao nhất:';
    return `${prefix} ${peakBar.label} (${compactVal}${peakBar.orderCount ? ` • ${peakBar.orderCount} đơn` : ''})`;
  }, [peakBar, periodFilter]);

  // 3. Phân tích công nợ khách hàng (Receivables Analytics - Item 5, 7)
  const { totalReceivables, debtorCount, topDebtors } = useMemo(() => {
    if (!props.customers || props.customers.length === 0) {
      return { totalReceivables: 0, debtorCount: 0, topDebtors: [] };
    }
    const debtors = props.customers.filter((c) => (c.debt ?? 0) > 0);
    const sum = debtors.reduce((acc, c) => acc + (c.debt ?? 0), 0);
    const sorted = [...debtors].sort((a, b) => (b.debt ?? 0) - (a.debt ?? 0)).slice(0, 5);
    return { totalReceivables: sum, debtorCount: debtors.length, topDebtors: sorted };
  }, [props.customers]);

  // 3b. Công nợ phát sinh và đã thu trong kỳ (Item 7)
  const { periodDebtGenerated, periodDebtCollected } = useMemo(() => {
    let generated = 0;
    let collected = 0;
    filteredSales.forEach((doc) => {
      const totals = calculateDocumentTotals(doc);
      const creditUsed = Math.max(0, Number(doc.creditUsed ?? totals.creditUsed ?? 0));
      const orderDepositAmount = Math.max(0, Number(doc.orderDepositAmount ?? 0));
      const amountDue = Math.max(0, totals.netTotal - creditUsed - orderDepositAmount);
      const rawPayments = (doc as any).payments;
      const paid = Array.isArray(rawPayments) && rawPayments.length > 0
        ? rawPayments.reduce((sum: number, p: any) => sum + (p.amount ?? 0), 0)
        : (doc.paidAmount ?? 0);
      const debt = Math.max(0, amountDue - paid);
      generated += debt;
      collected += paid;
    });
    return { periodDebtGenerated: generated, periodDebtCollected: collected };
  }, [filteredSales]);

  // Tỷ lệ trả hàng trong kỳ (Định dạng dấu phẩy chuẩn Việt Nam - Item 6)
  const returnRatePercent = useMemo(() => {
    if (currentSummary.revenue <= 0) return '0,0%';
    const pct = (currentSummary.returnTotal / currentSummary.revenue) * 100;
    return `${pct.toLocaleString('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
  }, [currentSummary.revenue, currentSummary.returnTotal]);

  // 4. Mặt hàng tồn âm hoặc sắp hết cần xử lý ngay (Critical Inventory Alert - Item 6)
  const criticalInventory = useMemo(() => {
    if (!props.products || props.products.length === 0) return [];
    return props.products
      .filter((p) => (p.stockOnHand ?? 0) <= (p.minStock ?? 5))
      .sort((a, b) => (a.stockOnHand ?? 0) - (b.stockOnHand ?? 0))
      .slice(0, 5);
  }, [props.products]);

  // 6. Dữ liệu phân đoạn tình trạng tồn kho (Multi-segment Inventory Health)
  const inventoryHealth = useMemo(() => {
    const list = props.products ?? [];
    if (list.length === 0) {
      return { safeCount: 0, lowCount: 0, outCount: 0, safePct: 70, lowPct: 20, outPct: 10, total: 0 };
    }
    let safe = 0;
    let low = 0;
    let out = 0;

    list.forEach((p) => {
      const stock = p.stockOnHand ?? 0;
      const min = p.minStock ?? 5;
      if (stock <= 0) {
        out++;
      } else if (stock <= min) {
        low++;
      } else {
        safe++;
      }
    });

    const total = list.length;
    const safePct = Math.round((safe / total) * 100);
    const lowPct = Math.round((low / total) * 100);
    const outPct = Math.max(0, 100 - safePct - lowPct);

    return {
      safeCount: safe,
      lowCount: low,
      outCount: out,
      safePct,
      lowPct,
      outPct,
      total
    };
  }, [props.products]);

  // Feed đơn hàng vừa phát sinh thực tế
  const recentOrdersFeed = useMemo(() => {
    if (!props.salesDocuments || props.salesDocuments.length === 0) {
      return [];
    }
    return [...props.salesDocuments]
      .sort((a, b) => {
        const tA = new Date(a.completedAt || a.createdAt || a.invoiceDate || 0).getTime();
        const tB = new Date(b.completedAt || b.createdAt || b.invoiceDate || 0).getTime();
        return tB - tA;
      })
      .slice(0, 5);
  }, [props.salesDocuments]);

  // So sánh theo đúng kỳ lọc (hôm nay vs hôm qua, 7 ngày vs 7 ngày trước, tháng này vs tháng trước)
  const periodComparison = useMemo<PeriodComparisonData>(() => {
    if (props.salesDocuments && props.salesDocuments.length > 0) {
      return calculatePeriodComparison(
        props.salesDocuments,
        props.returnDocuments ?? [],
        periodFilter,
        new Date()
      );
    }
    if (currentSummary.dailyComparison) {
      const dComp = currentSummary.dailyComparison;
      return {
        currentRevenue: dComp.todayRevenue,
        previousRevenue: dComp.yesterdayRevenue,
        revenueChangePercent: dComp.revenueChangePercent !== 0 ? dComp.revenueChangePercent : null,
        currentOrders: dComp.todayOrders,
        previousOrders: dComp.yesterdayOrders,
        ordersChangePercent: dComp.ordersChangePercent !== 0 ? dComp.ordersChangePercent : null,
        comparisonLabel:
          periodFilter === 'today'
            ? 'so với hôm qua'
            : periodFilter === '7days'
            ? 'so với 7 ngày trước'
            : 'so với tháng trước'
      };
    }
    return {
      currentRevenue: currentSummary.revenue,
      previousRevenue: 0,
      revenueChangePercent: null,
      currentOrders: currentSummary.invoiceCount,
      previousOrders: 0,
      ordersChangePercent: null,
      comparisonLabel:
        periodFilter === 'today'
          ? 'so với hôm qua'
          : periodFilter === '7days'
          ? 'so với 7 ngày trước'
          : 'so với tháng trước'
    };
  }, [props.salesDocuments, props.returnDocuments, periodFilter, currentSummary.dailyComparison, currentSummary.revenue, currentSummary.invoiceCount]);

  // Thu nợ cũ trong kỳ: đối chiếu và tính từ phiếu thu công nợ thực tế trong sổ quỹ theo kỳ lọc
  const periodOldDebtCollected = useMemo(() => {
    if (props.cashbookEntries && props.cashbookEntries.length > 0) {
      const todayStr = formatLocalDate(new Date());
      const sevenAgo = new Date();
      sevenAgo.setDate(sevenAgo.getDate() - 6);
      const sevenStr = formatLocalDate(sevenAgo);
      const monthPrefix = todayStr.slice(0, 7);

      return props.cashbookEntries.filter((entry) => {
        if (entry.type !== 'receipt') return false;
        const isDebtReceipt =
          entry.sourceType === 'customer-payment' ||
          entry.sourceType === 'customer-debt' ||
          entry.category === 'Thu nợ khách hàng' ||
          entry.category === 'Thu nợ' ||
          (entry.note && /thu nợ/i.test(entry.note));
        if (!isDebtReceipt) return false;

        const dateStr = toLocalDateString(entry.createdAt);
        if (!dateStr) return false;

        if (periodFilter === 'today') {
          return dateStr === todayStr;
        }
        if (periodFilter === '7days') {
          return dateStr >= sevenStr && dateStr <= todayStr;
        }
        return dateStr.startsWith(monthPrefix);
      }).reduce((sum, e) => sum + (e.amount || 0), 0);
    }
    return (props.summary as any)?.oldDebtCollected ?? 0;
  }, [props.cashbookEntries, props.summary, periodFilter]);

  if (isMobile) {
    const mobileTopProducts = (currentSummary.topProducts || []).slice(0, 5);
    return (
      <div
        data-testid="mobile-dashboard-page"
        className="flex flex-col h-screen w-screen bg-[#F2F2F7] overflow-hidden select-none font-sans text-[#1C1C1E] antialiased"
      >
        {/* 1. Native Mobile Sticky Header with Back-to-POS */}
        <header className="sticky top-0 z-30 grid grid-cols-[auto_1fr_auto] items-center gap-2 min-h-[54px] pt-[env(safe-area-inset-top,0px)] px-3.5 bg-white/95 border-b border-black/[0.08] shrink-0">
          <button
            type="button"
            data-testid="mobile-dashboard-back-btn"
            onClick={props.onBackToPos}
            aria-label="Quay lại POS"
            className="ios-press inline-flex items-center gap-1.5 h-9 min-h-[40px] px-3 rounded-full bg-black/[0.05] active:bg-black/[0.1] text-[#1C1C1E] font-semibold text-[13.5px] cursor-pointer"
          >
            <FiArrowLeft size={16} aria-hidden="true" />
            <span>POS</span>
          </button>

          <div className="text-center min-w-0">
            <h1 className="text-[16px] font-bold text-[#1C1C1E] tracking-[-0.015em] truncate">
              Báo cáo cuối ngày
            </h1>
            <p className="text-[11px] font-medium text-[#6E6E73] truncate">{currentDateString}</p>
          </div>

          <button
            type="button"
            onClick={handleRefreshClick}
            disabled={isRefreshing}
            aria-label="Làm mới số liệu"
            className="ios-press flex items-center justify-center w-9 h-9 min-h-[40px] min-w-[40px] rounded-full bg-black/[0.05] active:bg-black/[0.1] text-[#1C1C1E] cursor-pointer disabled:opacity-50"
          >
            <FiRefreshCw size={16} className={isRefreshing ? 'animate-spin' : ''} aria-hidden="true" />
          </button>
        </header>

        {/* 2. Period Segmented Control */}
        <div className="shrink-0 px-4 py-2.5 bg-white border-b border-black/[0.06]">
          <div className="grid grid-cols-3 p-0.5 rounded-[11px] bg-[#767680]/[0.12] text-[13px] font-semibold">
            {[
              { id: 'today' as const, label: 'Hôm nay' },
              { id: '7days' as const, label: '7 ngày' },
              { id: 'month' as const, label: 'Tháng này' }
            ].map((p) => {
              const active = periodFilter === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handlePeriodChange(p.id)}
                  className={`ios-press h-9 rounded-[9px] transition cursor-pointer ${
                    active ? 'bg-white text-[#007AFF] shadow-sm font-bold' : 'text-[#6E6E73]'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* 3. Mobile-First Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 space-y-4 pb-[max(1.75rem,env(safe-area-inset-bottom))] ios-mobile-scroll">
          {props.error && (
            <div className="rounded-[14px] bg-rose-50 border border-rose-200 px-3.5 py-3 flex items-center justify-between gap-3 text-[#D70015]">
              <div className="flex items-center gap-2 text-[13px] font-semibold min-w-0">
                <FiAlertCircle size={16} className="shrink-0" aria-hidden="true" />
                <span className="truncate">{props.error}</span>
              </div>
              {props.onRefresh && (
                <button
                  type="button"
                  onClick={props.onRefresh}
                  className="shrink-0 px-3 py-1.5 rounded-[9px] bg-[#D70015] text-white text-[12px] font-bold cursor-pointer"
                >
                  Thử lại
                </button>
              )}
            </div>
          )}

          {props.isLoading ? (
            <div className="py-16 text-center space-y-3 text-[#6E6E73]">
              <div className="inline-block w-7 h-7 border-2 border-[#007AFF] border-t-transparent rounded-full animate-spin" />
              <div className="text-[13.5px] font-medium">Đang tải số liệu...</div>
            </div>
          ) : (
            <>
              {/* Hero Revenue Card */}
              <section className="ios-mobile-card p-4 space-y-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[12px] font-semibold text-[#6E6E73]">
                      Doanh thu thuần • {periodLabel}
                    </div>
                    <div className="mt-1 text-[26px] font-extrabold text-[#1C1C1E] num-display tabular-nums tracking-tight leading-none">
                      {formatCurrency(currentSummary.revenue)}
                      <span className="text-[15px] font-bold text-[#6E6E73] ml-1">₫</span>
                    </div>
                  </div>
                  {renderComparisonChip({
                    changePercent: periodComparison.revenueChangePercent,
                    periodFilter
                  })}
                </div>

                <div className="grid grid-cols-3 gap-2 pt-3 border-t border-black/[0.06] text-center">
                  <div>
                    <div className="text-[11.5px] text-[#6E6E73]">Đơn bán</div>
                    <div className="mt-0.5 text-[15px] font-bold text-[#1C1C1E] tabular-nums">
                      {currentSummary.invoiceCount}
                    </div>
                  </div>
                  <div className="border-x border-black/[0.06]">
                    <div className="text-[11.5px] text-[#6E6E73]">Thực thu bán</div>
                    <div className="mt-0.5 text-[14px] font-bold text-[#248A3D] tabular-nums truncate px-1">
                      {formatCompactCurrency(periodDebtCollected).compact}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11.5px] text-[#6E6E73]">Trả hàng</div>
                    <div className="mt-0.5 text-[14px] font-bold text-[#D70015] tabular-nums truncate px-1">
                      {formatCompactCurrency(currentSummary.returnTotal).compact}
                    </div>
                  </div>
                </div>
              </section>

              {/* 2-Column Key Money Summary */}
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={props.onOpenCashbookPage}
                  className="ios-mobile-card p-3.5 text-left space-y-1 active:bg-black/[0.02] cursor-pointer"
                >
                  <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#248A3D]">
                    <FiDollarSign size={14} aria-hidden="true" />
                    <span>Thu nợ cũ</span>
                  </div>
                  <div className="text-[18px] font-extrabold text-[#1C1C1E] tabular-nums leading-tight">
                    {formatCompactCurrency(periodOldDebtCollected).compact}
                  </div>
                  <div className="text-[11.5px] text-[#6E6E73]">{periodLabel}</div>
                </button>

                <button
                  type="button"
                  onClick={props.onOpenCustomersPage}
                  className="ios-mobile-card p-3.5 text-left space-y-1 active:bg-black/[0.02] cursor-pointer"
                >
                  <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#D70015]">
                    <FiUsers size={14} aria-hidden="true" />
                    <span>Tổng công nợ</span>
                  </div>
                  <div className="text-[18px] font-extrabold text-[#D70015] tabular-nums leading-tight">
                    {formatCompactCurrency(totalReceivables).compact}
                  </div>
                  <div className="text-[11.5px] text-[#6E6E73]">{debtorCount} khách đang nợ</div>
                </button>
              </div>

              {/* Essential Period Breakdown */}
              <section className="space-y-1.5">
                <h2 className="px-1 text-[12px] font-semibold uppercase tracking-[0.03em] text-[#6E6E73]">
                  Chi tiết trong kỳ
                </h2>
                <div className="ios-mobile-card divide-y divide-black/[0.06] text-[14px]">
                  <div className="px-4 py-3 flex items-center justify-between gap-2">
                    <span className="text-[#3C3C43]">Nợ mới phát sinh</span>
                    <span className="font-bold text-[#D70015] tabular-nums">
                      {formatCurrency(periodDebtGenerated)} ₫
                    </span>
                  </div>
                  <div className="px-4 py-3 flex items-center justify-between gap-2">
                    <span className="text-[#3C3C43]">Tỷ lệ trả hàng</span>
                    <span className="font-semibold text-[#1C1C1E] tabular-nums">{returnRatePercent}</span>
                  </div>
                  <div className="px-4 py-3 flex items-center justify-between gap-2">
                    <span className="text-[#3C3C43]">Khách hàng mới</span>
                    <span className="font-semibold text-[#007AFF] tabular-nums">
                      +{currentSummary.newCustomerCount}
                    </span>
                  </div>
                </div>
              </section>

              {/* Top Selling Products (Essential info only — no SKU clutter) */}
              {mobileTopProducts.length > 0 && (
                <section className="space-y-1.5">
                  <h2 className="px-1 text-[12px] font-semibold uppercase tracking-[0.03em] text-[#6E6E73]">
                    Mặt hàng bán chạy
                  </h2>
                  <div className="ios-mobile-card divide-y divide-black/[0.06]">
                    {mobileTopProducts.map((item, idx) => (
                      <div key={item.code || idx} className="px-4 py-3 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-6 h-6 rounded-full bg-[#007AFF]/10 text-[#007AFF] text-[12px] font-bold flex items-center justify-center shrink-0 tabular-nums">
                            {idx + 1}
                          </span>
                          <span className="text-[14px] font-medium text-[#1C1C1E] line-clamp-2 leading-snug">
                            {item.name}
                          </span>
                        </div>
                        <span className="shrink-0 px-2.5 py-1 rounded-full bg-black/[0.05] text-[#1C1C1E] text-[12.5px] font-bold tabular-nums">
                          SL: {item.quantity}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Critical Low/Negative Stock Alert (Only when relevant) */}
              {criticalInventory.length > 0 && (
                <section className="space-y-1.5">
                  <div className="px-1 flex items-center justify-between">
                    <h2 className="text-[12px] font-semibold uppercase tracking-[0.03em] text-[#D70015]">
                      Cần nhập thêm ({inventoryHealth.outCount + inventoryHealth.lowCount})
                    </h2>
                    {props.onOpenInventoryPage && (
                      <button
                        type="button"
                        onClick={props.onOpenInventoryPage}
                        className="text-[12.5px] font-semibold text-[#007AFF] cursor-pointer"
                      >
                        Xem kho
                      </button>
                    )}
                  </div>
                  <div className="ios-mobile-card divide-y divide-black/[0.06]">
                    {criticalInventory.map((prod) => {
                      const stock = prod.stockOnHand ?? 0;
                      const isCritical = stock <= 0;
                      return (
                        <div key={prod.id} className="px-4 py-3 flex items-center justify-between gap-3">
                          <span className="text-[14px] font-medium text-[#1C1C1E] line-clamp-2 leading-snug min-w-0">
                            {prod.name}
                          </span>
                          <span
                            className={`shrink-0 px-2.5 py-1 rounded-full text-[12px] font-bold tabular-nums ${
                              isCritical
                                ? 'bg-[#FF3B30]/[0.12] text-[#D70015]'
                                : 'bg-[#FF9500]/[0.14] text-[#B25000]'
                            }`}
                          >
                            Tồn: {stock}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="sales-shell flex h-screen w-screen overflow-hidden bg-[#F2F2F7] font-sans text-[13px] select-none text-[#1C1C1E] antialiased p-2.5 gap-2.5">
      {/* VÙNG 1: LEFT SIDEBAR iPADOS 18 CHUẨN */}
      {!isMobile && (
        <PosIosSidebar
          activePage="dashboard"
          staffName={props.staffName || 'Quản trị viên'}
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

      {/* VÙNG 2: NỘI DUNG TỔNG QUAN CHÍNH (ENTERPRISE MANAGEMENT DASHBOARD) */}
      <main className="flex-1 flex flex-col min-w-0 h-full overflow-hidden gap-2.5">
        {/* HEADER ĐỈNH CAO: THÔNG TIN CƠ SỞ, THỜI GIAN VÀ BỘ LỌC NGÀY CHUẨN iPAD */}
        <header className="h-[52px] px-4 bg-white border border-black/[0.06] rounded-[20px] flex items-center justify-between shrink-0 shadow-sm">
          <div className="flex items-center gap-3 min-w-0">
            <EziSaleLogo size={36} className="rounded-[10px]" />
            <div className="min-w-0 leading-tight">
              <div className="flex items-center gap-2">
                <span className="font-extrabold text-[15px] text-[#1C1C1E] tracking-tight truncate">
                  Tổng quan Kinh doanh
                </span>
                <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full bg-blue-500/10 text-[#007AFF] font-bold text-[11px]">
                  Cơ sở chính
                </span>
              </div>
              <div className="text-[11.5px] text-[#8E8E93] font-medium flex items-center gap-2 mt-0.5">
                <span>{currentDateString}</span>
                <span className="hidden md:inline">• Trạng thái: Đồng bộ</span>
              </div>
            </div>
          </div>

          {/* BỘ LỌC THỜI GIAN ĐỒNG BỘ TRÊN HEADER & CÔNG CỤ (ITEMS 3, 5, 8) */}
          <div className="flex items-center gap-2.5 shrink-0">
            {/* Bộ chuyển kỳ kinh doanh chuẩn iPadOS */}
            <div className="flex items-center p-0.5 rounded-[12px] bg-black/[0.06] text-[12px] font-semibold">
              <button
                type="button"
                onClick={() => handlePeriodChange('today')}
                aria-label="Trong ngày"
                title="Hôm nay"
                className={`ios-press px-3 py-1.5 rounded-[10px] cursor-pointer transition-all ${
                  periodFilter === 'today'
                    ? 'bg-white text-[#007AFF] shadow-sm font-bold'
                    : 'text-[#636366] hover:text-[#1C1C1E]'
                }`}
              >
                Hôm nay
              </button>
              <button
                type="button"
                onClick={() => handlePeriodChange('7days')}
                aria-label="7 ngày qua"
                className={`ios-press px-3 py-1.5 rounded-[10px] cursor-pointer transition-all ${
                  periodFilter === '7days'
                    ? 'bg-white text-[#007AFF] shadow-sm font-bold'
                    : 'text-[#636366] hover:text-[#1C1C1E]'
                }`}
              >
                7 ngày qua
              </button>
              <button
                type="button"
                onClick={() => handlePeriodChange('month')}
                aria-label="Tháng này"
                className={`ios-press px-3 py-1.5 rounded-[10px] cursor-pointer transition-all ${
                  periodFilter === 'month'
                    ? 'bg-white text-[#007AFF] shadow-sm font-bold'
                    : 'text-[#636366] hover:text-[#1C1C1E]'
                }`}
              >
                Tháng này
              </button>
            </div>

            {/* Nút Làm mới Dữ liệu */}
            <button
              type="button"
              onClick={handleRefreshClick}
              disabled={isRefreshing}
              title="Làm mới dữ liệu số liệu"
              aria-label="Làm mới dữ liệu"
              className="ios-press w-[34px] h-[34px] rounded-[11px] bg-black/[0.05] hover:bg-black/[0.09] active:bg-black/[0.13] text-[#1C1C1E] flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50"
            >
              <FiRefreshCw className={`w-4 h-4 text-[#636366] ${isRefreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </header>

        {/* NỘI DUNG CUỘN TRANG DASHBOARD */}
        <div className="flex-1 overflow-y-auto min-h-0 space-y-3 custom-scrollbar pr-0.5 pb-3">
          {/* TIÊU ĐỀ KỲ KINH DOANH TINH GỌN (ITEM 5) */}
          <div className="flex items-center justify-between px-1 text-[13px] font-bold text-[#1C1C1E]">
            <span className="flex items-center gap-1.5">
              <span>📊</span>
              <span>Kết quả kinh doanh {periodLabel.toLowerCase()}</span>
            </span>
          </div>

          {/* BANNER BÁO LỖI (NẾU CÓ) */}
          {props.error && (
            <div className="p-3.5 rounded-[16px] bg-red-500/10 border border-red-500/20 flex items-center justify-between gap-3 text-[#D70015]">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <span>⚠️</span>
                <span>{props.error}</span>
              </div>
              {props.onRefresh && (
                <button
                  type="button"
                  onClick={props.onRefresh}
                  className="px-3 py-1.5 rounded-[10px] bg-[#D70015] text-white text-xs font-bold hover:bg-red-700 transition cursor-pointer"
                >
                  Thử lại
                </button>
              )}
            </div>
          )}

          {props.isLoading ? (
            <div className="space-y-6 animate-pulse py-16 text-center text-[#8E8E93]">
              <div className="inline-block w-8 h-8 border-2 border-[#007AFF] border-t-transparent rounded-full animate-spin" />
              <div className="text-sm font-medium">Đang đồng bộ số liệu kinh doanh...</div>
            </div>
          ) : (
            <>
              {/* HÀNG 1: 5 THẺ CHỈ SỐ KINH DOANH CHỦ LỰC (APPLE STAT WIDGETS - NHÓM 1) */}
              {(() => {
                const avgOrderValue = currentSummary.invoiceCount > 0
                  ? Math.round(currentSummary.revenue / currentSummary.invoiceCount)
                  : 0;

                return (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
                    {/* 1. DOANH THU THUẦN */}
                    <div className="ios-material-card p-3.5 rounded-[20px] flex flex-col justify-between shadow-sm">
                      <div className="flex items-start justify-between gap-1">
                        <div className="min-w-0 flex-1">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-[#8E8E93]">Doanh thu</span>
                          <div
                            className="text-[18px] sm:text-[19px] xl:text-[20px] font-extrabold text-[#1C1C1E] num-display tracking-tight mt-0.5 whitespace-nowrap overflow-hidden text-ellipsis cursor-default"
                            title={formatCurrency(currentSummary.revenue) + ' ₫'}
                          >
                            {formatCurrency(currentSummary.revenue)} <span className="text-[13px] text-[#8E8E93]">₫</span>
                          </div>
                        </div>
                        <span className="w-8 h-8 rounded-[10px] bg-emerald-500/10 text-[#34C759] flex items-center justify-center font-bold text-sm shrink-0">
                          $
                        </span>
                      </div>
                      <div className="pt-2 border-t border-black/[0.04] flex items-center justify-between text-[11.5px] gap-1">
                        <span className="text-[#8E8E93] text-[11px] shrink-0">{periodLabel}</span>
                        {renderComparisonChip({
                          changePercent: periodComparison.revenueChangePercent,
                          periodFilter
                        })}
                      </div>
                    </div>

                    {/* 2. TỔNG NỢ HIỆN TẠI (ITEM 2, 5, 7 - THẺ KPI CHỦ LỰC) */}
                    {(() => {
                      const rawReceivable = totalReceivables;
                      const compactReceivable = formatCompactCurrency(rawReceivable);
                      return (
                        <div className="ios-material-card p-3.5 rounded-[20px] flex flex-col justify-between shadow-sm border border-[#D70015]/20">
                          <div className="flex items-start justify-between gap-1">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-[11px] font-bold uppercase tracking-wider text-[#D70015]">Tổng nợ hiện tại</span>
                                <span className="px-1.5 py-0.5 rounded-md bg-red-500/10 text-[#D70015] text-[9.5px] font-extrabold uppercase shrink-0">Tích lũy</span>
                              </div>
                              <div
                                className="text-[18px] sm:text-[19px] xl:text-[20px] font-extrabold text-[#D70015] num-display tracking-tight mt-0.5 whitespace-nowrap overflow-hidden text-ellipsis cursor-default"
                                title={compactReceivable.full}
                              >
                                {compactReceivable.compact}
                              </div>
                            </div>
                            <span className="w-8 h-8 rounded-[10px] bg-rose-500/10 text-[#D70015] flex items-center justify-center font-bold text-sm shrink-0">
                              💳
                            </span>
                          </div>
                          <div className="pt-2 border-t border-black/[0.04] flex items-center justify-between text-[11.5px] gap-1">
                            <span className="text-[#636366] truncate text-[11px]" title={`Khách nợ: ${debtorCount} • Nợ mới trong kỳ: +${formatCompactNumber(periodDebtGenerated)} • Đã thu: ${formatCompactNumber(periodDebtCollected)}`}>
                              <strong className="num-display font-bold text-[#D70015]">{debtorCount}</strong> khách nợ • Nợ mới: <span className="font-semibold text-[#D70015]">+{formatCompactNumber(periodDebtGenerated)}</span>
                            </span>
                            {props.onOpenCustomersPage && (
                              <button
                                type="button"
                                onClick={props.onOpenCustomersPage}
                                className="text-[#007AFF] hover:underline font-bold text-[11px] shrink-0 cursor-pointer"
                              >
                                Sổ nợ →
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })()}

                    {/* 3. SỐ HÓA ĐƠN HOÀN THÀNH (NHÓM 1 - GIÁ TRỊ TB = DOANH THU ÷ SỐ ĐƠN) */}
                    <div className="ios-material-card p-3.5 rounded-[20px] flex flex-col justify-between shadow-sm">
                      <div className="flex items-start justify-between gap-1">
                        <div className="min-w-0 flex-1">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-[#8E8E93]">Hóa đơn</span>
                          <div className="text-[18px] sm:text-[19px] xl:text-[20px] font-extrabold text-[#1C1C1E] num-display tracking-tight mt-0.5 whitespace-nowrap">
                            {currentSummary.invoiceCount} <span className="text-[13px] text-[#8E8E93] font-sans font-normal">đơn</span>
                          </div>
                        </div>
                        <span className="w-8 h-8 rounded-[10px] bg-blue-500/10 text-[#007AFF] flex items-center justify-center font-bold text-sm shrink-0">
                          🧾
                        </span>
                      </div>
                      <div className="pt-2 border-t border-black/[0.04] flex items-center justify-between text-[11.5px] gap-1">
                        <span className="text-[#636366] truncate text-[11px]">
                          Giá trị TB:{' '}
                          <strong className="num-display font-bold text-[#1C1C1E]">
                            {currentSummary.invoiceCount > 0 ? `${formatCurrency(avgOrderValue)} ₫` : '—'}
                          </strong>
                        </span>
                        {renderComparisonChip({
                          changePercent: periodComparison.ordersChangePercent,
                          periodFilter
                        })}
                      </div>
                    </div>

                    {/* 4. KHÁCH HÀNG MỚI (ITEM 4, 9 - TÍNH THEO NGÀY TẠO THỰC TẾ) */}
                    <div className="ios-material-card p-3.5 rounded-[20px] flex flex-col justify-between shadow-sm">
                      <div className="flex items-start justify-between gap-1">
                        <div className="min-w-0 flex-1">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-[#8E8E93]">Khách hàng mới</span>
                          <div className="text-[18px] sm:text-[19px] xl:text-[20px] font-extrabold text-[#1C1C1E] num-display tracking-tight mt-0.5 whitespace-nowrap">
                            {realNewCustomerCount} <span className="text-[13px] text-[#8E8E93] font-sans font-normal">khách</span>
                          </div>
                        </div>
                        <span className="w-8 h-8 rounded-[10px] bg-amber-500/10 text-[#FF9500] flex items-center justify-center font-bold text-sm shrink-0">
                          👥
                        </span>
                      </div>
                      <div className="pt-2 border-t border-black/[0.04] flex items-center justify-between text-[11.5px] gap-1">
                        <span className="text-[#8E8E93] text-[11px] truncate">
                          Thực tế trong kỳ
                        </span>
                        {renderComparisonChip({
                          changePercent: realNewCustomerCount > 0 ? realNewCustomerCount : null,
                          periodFilter,
                          customPositiveText: `+${realNewCustomerCount}`,
                          customLabel:
                            realNewCustomerCount > 0
                              ? `+${realNewCustomerCount} khách mới ${periodFilter === 'today' ? 'hôm nay' : periodFilter === '7days' ? 'trong 7 ngày qua' : 'trong tháng này'}`
                              : 'Không có khách mới trong kỳ'
                        })}
                      </div>
                    </div>

                    {/* 5. TRẢ HÀNG (ITEM 9) */}
                    <div className="ios-material-card p-3.5 rounded-[20px] flex flex-col justify-between shadow-sm">
                      <div className="flex items-start justify-between gap-1">
                        <div className="min-w-0 flex-1">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-[#8E8E93]">Trả hàng</span>
                          <div
                            className="text-[18px] sm:text-[19px] xl:text-[20px] font-extrabold text-[#1C1C1E] num-display tracking-tight mt-0.5 whitespace-nowrap overflow-hidden text-ellipsis cursor-default"
                            title={formatCurrency(currentSummary.returnTotal) + ' ₫'}
                          >
                            {formatCurrency(currentSummary.returnTotal)} <span className="text-[13px] text-[#8E8E93]">₫</span>
                          </div>
                        </div>
                        <span className="w-8 h-8 rounded-[10px] bg-rose-500/10 text-[#FF3B30] flex items-center justify-center font-bold text-sm shrink-0">
                          ↺
                        </span>
                      </div>
                      <div className="pt-2 border-t border-black/[0.04] flex items-center justify-between text-[11.5px] gap-1">
                        <span className="text-[#8E8E93] text-[11px] truncate">
                          Tỷ lệ trả: <strong className="num-display font-bold text-[#1C1C1E]">{returnRatePercent}</strong>
                        </span>
                        {renderComparisonChip({
                          changePercent: currentSummary.returnTotal > 0 ? 1 : null,
                          periodFilter,
                          invertTrend: true,
                          customPositiveText: '▲ Phát sinh',
                          customLabel:
                            currentSummary.returnTotal > 0
                              ? `Có hàng trả phát sinh trong kỳ (${formatCurrency(currentSummary.returnTotal)} ₫)`
                              : 'Không có trả hàng trong kỳ'
                        })}
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* HÀNG 2: BIỂU ĐỒ CỘT DOANH THU & BIỂU ĐỒ CƠ CẤU THANH TOÁN (ITEM 3, 6, 7) */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5">
                {/* CỘT TRÁI (8 CỘT): BIỂU ĐỒ DOANH THU DẠNG CỘT (COLUMN / BAR CHART - ITEM 6, 7) */}
                <div className="lg:col-span-8 ios-material-card p-4 rounded-[22px] flex flex-col justify-between shadow-sm relative">
                  <div className="flex items-center justify-between pb-2 border-b border-black/[0.05]">
                    <div className="min-w-0">
                      <h3 className="font-bold text-[15px] text-[#1C1C1E]">Biểu đồ Doanh thu bán hàng</h3>
                      <p className="text-[11.5px] text-[#8E8E93] mt-0.5 flex items-center gap-1.5 flex-wrap">
                        <span>
                          {periodFilter === 'today'
                            ? 'Phân bổ theo khung giờ'
                            : periodFilter === '7days'
                            ? 'Doanh thu 7 ngày qua'
                            : 'Doanh thu từng ngày trong tháng'}
                        </span>
                        {peakBarInfo && (
                          <span className="font-semibold text-[#007AFF]">
                            • {peakBarInfo}
                          </span>
                        )}
                      </p>
                    </div>
                  </div>

                  {/* KHU VỰC VẼ BIỂU ĐỒ CỘT DOANH THU CÓ TRỤC TUNG (Y-AXIS) VÀ ĐƯỜNG LƯỚI (ITEM 1, 2, 3) */}
                  <div className="relative w-full h-[220px] mt-3 flex">
                    {/* Trục tung (Y-axis) bên trái: Mốc tròn đẹp, tăng kích thước và độ tương phản */}
                    <div className="w-14 h-full relative text-[11px] font-semibold text-[#48484A] font-mono pr-2.5 pb-7 select-none shrink-0 text-right">
                      {chartBars.yAxisScale.ticks.map((tickVal, i) => {
                        const bottomPct = chartBars.yAxisScale.ceiling > 0
                          ? (tickVal / chartBars.yAxisScale.ceiling) * 100
                          : 0;
                        return (
                          <span
                            key={i}
                            style={{ bottom: `calc(28px + ${bottomPct}% * (1 - 28px / 220px))` }}
                            className="absolute right-2 -translate-y-1/2 leading-none"
                          >
                            {formatYAxisNumber(tickVal)}
                          </span>
                        );
                      })}
                    </div>

                    {/* Khu vực vẽ biểu đồ chính */}
                    <div className="relative flex-1 h-full flex items-end min-w-0">
                      {/* Đường lưới ngang trục Y theo các mốc tròn */}
                      {chartBars.yAxisScale.ticks.map((tickVal, i) => {
                        if (tickVal === 0) return null;
                        const bottomPct = chartBars.yAxisScale.ceiling > 0
                          ? (tickVal / chartBars.yAxisScale.ceiling) * 100
                          : 0;
                        return (
                          <div
                            key={i}
                            style={{ bottom: `calc(28px + ${bottomPct}% * (1 - 28px / 220px))` }}
                            className="absolute inset-x-0 border-b border-black/[0.06] border-dashed pointer-events-none"
                          />
                        );
                      })}
                      <div className="absolute inset-x-0 bottom-7 border-b border-black/[0.12] pointer-events-none" />

                      {/* TRẠNG THÁI RỖNG (EMPTY STATE): THÔNG ĐIỆP KHI CHƯA CÓ GIAO DỊCH */}
                      {!chartBars.hasChartData && (
                        <div className="absolute inset-0 flex flex-col items-center justify-center z-10 pointer-events-none">
                          <div className="w-11 h-11 rounded-full bg-black/[0.04] text-[#8E8E93] flex items-center justify-center mb-1.5 shadow-sm">
                            <FiBarChart2 size={22} />
                          </div>
                          <div className="font-bold text-[14px] text-[#1C1C1E]">
                            {periodFilter === 'today' ? 'Chưa có giao dịch hôm nay' : 'Chưa có giao dịch trong kỳ này'}
                          </div>
                          <div className="text-[12px] text-[#8E8E93] mt-0.5 text-center max-w-sm">
                            Doanh thu và hóa đơn bán hàng sẽ tự động cập nhật theo biểu đồ cột thời gian thực khi phát sinh đơn.
                          </div>
                        </div>
                      )}

                      {/* DÃY CỘT BIỂU ĐỒ */}
                      <div className="w-full h-full flex items-end justify-between gap-1 sm:gap-1.5 px-0.5 pb-7 z-0">
                        {chartBars.bars.map((pt, idx) => {
                          const isHovered = hoveredPointIndex === idx;
                          const isPeak = chartBars.hasChartData && idx === chartBars.peakBarIndex && pt.revenue > 0;
                          const hasRevenue = pt.revenue > 0;
                          const heightPercent = chartBars.hasChartData && chartBars.yAxisScale.ceiling > 0 && hasRevenue
                            ? Math.max(5, (pt.revenue / chartBars.yAxisScale.ceiling) * 100)
                            : 0;

                          // Item 1 & 3: Nhãn trục X - chỉ hiển thị số ngày, ẩn mốc 15 nếu đứng cạnh mốc 14 (peak)
                          let showXLabel = true;
                          let displayLabel = pt.label;

                          if (periodFilter === 'month') {
                            const dayNum = parseInt(pt.label.slice(0, 2), 10);
                            const peakDayNum = peakBar ? parseInt(peakBar.label.slice(0, 2), 10) : -1;
                            const isAdjacentToPeak = peakDayNum > 0 && Math.abs(dayNum - peakDayNum) === 1;
                            const isSampleDay = dayNum === 1 || dayNum % 5 === 0 || idx === chartBars.bars.length - 1;
                            // Nếu ngày mẫu liền kề ngày cao nhất (ví dụ ngày 15 kề ngày 14), ẩn mốc ngày mẫu để tránh đứng sát nhau
                            const allowedSampleDay = isSampleDay && !isAdjacentToPeak;
                            showXLabel = allowedSampleDay || isHovered || isPeak;
                            displayLabel = String(dayNum).padStart(2, '0');
                          } else if (periodFilter === '7days') {
                            displayLabel = pt.label.replace(/\/\d+$/, '');
                          } else {
                            displayLabel = pt.label.replace('h - ', '-').replace('h', '');
                          }

                          return (
                            <div
                              key={idx}
                              onMouseEnter={() => setHoveredPointIndex(idx)}
                              onMouseLeave={() => setHoveredPointIndex(null)}
                              className="flex-1 h-full flex flex-col justify-end items-center relative group cursor-pointer"
                            >
                              {/* Tooltip CHỈ khi hover (tránh trùng với dòng Ngày cao nhất phía trên - Item 6) */}
                              {isHovered && (
                                <div className="absolute -top-11 z-30 pointer-events-none animate-in fade-in zoom-in-95 duration-150">
                                  <div className="bg-[#1C1C1E] text-white px-2.5 py-1 rounded-[8px] text-center shadow-lg whitespace-nowrap">
                                    <div className="text-[10px] text-[#8E8E93] font-medium">{pt.label}</div>
                                    <div className="font-extrabold text-[12px] num-display text-white">
                                      {formatCurrency(pt.revenue)} ₫
                                    </div>
                                    {pt.orderCount !== undefined && (
                                      <div className={`text-[9.5px] font-bold ${pt.orderCount > 0 ? 'text-[#34C759]' : 'text-[#8E8E93]'}`}>
                                        {pt.orderCount > 0 ? `${pt.orderCount} đơn` : '0 đơn'}
                                      </div>
                                    )}
                                  </div>
                                  <div className="w-2 h-2 bg-[#1C1C1E] rotate-45 mx-auto -mt-1" />
                                </div>
                              )}

                              {/* Cột dữ liệu hoặc vạch 0đ (Item 2: Ngày 0đ không vẽ cột nổi) */}
                              {hasRevenue ? (
                                <div
                                  style={{ height: `${heightPercent}%` }}
                                  className={`w-full max-w-[24px] rounded-t-[5px] transition-all duration-300 ${
                                    isHovered || isPeak
                                      ? 'bg-gradient-to-t from-[#0056B3] to-[#007AFF] shadow-md shadow-blue-500/30'
                                      : 'bg-gradient-to-t from-[#007AFF] to-[#5856D6]/80 hover:brightness-110'
                                  }`}
                                />
                              ) : (
                                <div
                                  className={`w-full max-w-[24px] h-[2px] rounded-full transition-colors ${
                                    isHovered ? 'bg-[#007AFF]' : 'bg-black/[0.08]'
                                  }`}
                                />
                              )}

                              {/* Nhãn mốc giờ/ngày */}
                              <span
                                className={`absolute -bottom-6 text-[10px] truncate max-w-full font-mono transition-opacity ${
                                  showXLabel ? 'opacity-100' : 'opacity-0'
                                } ${
                                  isHovered || isPeak ? 'text-[#007AFF] font-bold' : 'text-[#8E8E93]'
                                }`}
                              >
                                {showXLabel ? displayLabel : ''}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>

                {/* CỘT PHẢI (4 CỘT): BIỂU ĐỒ VÀNH KHĂN (DONUT CHART) CƠ CẤU THANH TOÁN (ITEM 3, 7, 8) */}
                <div className="lg:col-span-4 ios-material-card p-4 rounded-[22px] flex flex-col justify-between shadow-sm">
                  <div className="flex items-center justify-between pb-2 border-b border-black/[0.05]">
                    <div>
                      <h3 className="font-bold text-[15px] text-[#1C1C1E]">Cơ cấu thanh toán</h3>
                      <p className="text-[11.5px] text-[#8E8E93] mt-0.5">Phân bổ theo hình thức thanh toán</p>
                    </div>
                  </div>

                  {/* Vòng Donut SVG tương tác chuẩn iPadOS */}
                  <div className="py-3 flex items-center justify-center relative">
                    <svg className="w-36 h-36 transform -rotate-90" viewBox="0 0 100 100">
                      {/* Nền tròn mờ */}
                      <circle cx="50" cy="50" r="38" stroke="#F2F2F7" strokeWidth="14" fill="none" />

                      {paymentBreakdown.length > 0 && periodTotalSales > 0 ? (
                        (() => {
                          const circumference = 238.76;
                          let accumulatedPercent = 0;
                          return paymentBreakdown.map((item) => {
                            const strokeDashoffset = circumference * (1 - item.percentage / 100);
                            const rotation = (accumulatedPercent / 100) * 360;
                            accumulatedPercent += item.percentage;
                            return (
                              <circle
                                key={item.method}
                                cx="50"
                                cy="50"
                                r="38"
                                stroke={item.color || '#007AFF'}
                                strokeWidth="14"
                                fill="none"
                                strokeDasharray={`${(item.percentage / 100) * circumference} ${circumference}`}
                                transform={`rotate(${rotation} 50 50)`}
                                className="transition-all duration-300"
                              />
                            );
                          });
                        })()
                      ) : (
                        <circle cx="50" cy="50" r="38" stroke="#E5E5EA" strokeWidth="14" fill="none" />
                      )}
                    </svg>

                    {/* Chỉ số trung tâm vòng tròn: ĐỒNG NHẤT THÀNH DOANH THU (ITEM 4) */}
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-1">
                      <span className="text-[9.5px] font-bold uppercase tracking-wider text-[#8E8E93]">DOANH THU</span>
                      <span
                        className="text-[13.5px] font-extrabold text-[#1C1C1E] num-display mt-0.5 whitespace-nowrap"
                        title={formatCurrency(periodTotalSales) + ' ₫'}
                      >
                        {periodTotalSales > 0 ? formatCompactNumber(periodTotalSales) : '0 ₫'}
                      </span>
                    </div>
                  </div>

                  {/* Danh sách phân bổ chi tiết phương thức thanh toán */}
                  <div className="space-y-1.5 pt-1 border-t border-black/[0.04] text-[12px]">
                    {paymentBreakdown.length > 0 && periodTotalSales > 0 ? (
                      paymentBreakdown.map((item) => (
                        <div key={item.method} className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: item.color }}
                            />
                            <span className="text-[#1C1C1E] font-medium">{item.label}</span>
                          </div>
                          <div className="text-right">
                            <strong className="num-display font-bold text-[#1C1C1E]">
                              {formatCurrency(item.total)} ₫
                            </strong>
                            <span className="text-[#8E8E93] text-[11px] ml-1">({item.percentage}%)</span>
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="py-2 text-center text-sm text-[#8E8E93]">
                        {periodFilter === 'today' ? 'Chưa có giao dịch hôm nay' : 'Chưa có giao dịch trong kỳ này'}
                      </div>
                    )}
                  </div>

                  {/* THU NỢ CŨ TRONG KỲ: ĐỔI SANG MÀU TRUNG TÍNH VÀ ĐỐI CHIẾU PHIẾU THU THỰC TẾ (ITEM 5) */}
                  <div className="pt-2 mt-2 border-t border-black/[0.06] flex items-center justify-between text-[11.5px] bg-black/[0.04] px-2.5 py-2 rounded-[12px] border border-black/[0.05]">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="w-2 h-2 rounded-full bg-[#8E8E93] shrink-0" />
                      <span className="font-semibold text-[#636366] truncate">Thu nợ cũ trong kỳ</span>
                    </div>
                    <div className="text-right shrink-0">
                      <strong className="num-display font-extrabold text-[#1C1C1E]">
                        {formatCurrency(periodOldDebtCollected)} ₫
                      </strong>
                    </div>
                  </div>
                </div>
              </div>

              {/* HÀNG 3: 3 PHÂN KHU VẬN HÀNH THỰC TẾ (TỒN KHO CÓ XỬ LÝ - TOP KHÁCH NỢ - ĐƠN HÀNG MỚI - ITEM 5 & 6) */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5">
                {/* 1. TÌNH TRẠNG TỒN KHO CÓ DANH SÁCH MẶT HÀNG TỒN ÂM / SẮP HẾT & NÚT XỬ LÝ (ITEM 6) (4 CỘT) */}
                <div className="lg:col-span-4 ios-material-card p-4 rounded-[22px] space-y-3 shadow-sm flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between pb-1 border-b border-black/[0.05]">
                      <div>
                        <h3 className="font-bold text-[15px] text-[#1C1C1E]">Tình trạng tồn kho</h3>
                        <p className="text-[11.5px] text-[#8E8E93] mt-0.5">
                          Tổng số {inventoryHealth.total} mặt hàng
                        </p>
                      </div>
                      {props.onOpenInventoryPage && (
                        <button
                          type="button"
                          onClick={props.onOpenInventoryPage}
                          className="text-[#007AFF] text-[12px] font-bold hover:underline cursor-pointer flex items-center gap-1"
                        >
                          <span>Xem tất cả →</span>
                        </button>
                      )}
                    </div>

                    {/* Thanh phân đoạn màu (Multi-segment Progress Bar) */}
                    <div className="w-full h-3 rounded-full bg-black/[0.05] overflow-hidden flex p-0.5 gap-0.5 mt-2.5">
                      <div
                        style={{ width: `${Math.max(inventoryHealth.safePct, 2)}%` }}
                        className="h-full rounded-full bg-[#34C759] transition-all"
                        title={`Tồn an toàn (${inventoryHealth.safePct}%)`}
                      />
                      <div
                        style={{ width: `${Math.max(inventoryHealth.lowPct, 2)}%` }}
                        className="h-full rounded-full bg-[#FF9500] transition-all"
                        title={`Cảnh báo sắp hết (${inventoryHealth.lowPct}%)`}
                      />
                      <div
                        style={{ width: `${Math.max(inventoryHealth.outPct, 2)}%` }}
                        className="h-full rounded-full bg-[#FF3B30] transition-all"
                        title={`Tồn âm / Hết hàng (${inventoryHealth.outPct}%)`}
                      />
                    </div>

                    {/* Chú thích 3 chỉ số tồn kho */}
                    <div className="grid grid-cols-3 gap-1.5 pt-2 text-[11px]">
                      <div className="p-2 rounded-[10px] ipados-inset-group text-center">
                        <div className="text-[10px] font-bold text-[#248A3D]">An toàn</div>
                        <div className="text-[14px] font-extrabold text-[#1C1C1E] num-display mt-0.5">
                          {inventoryHealth.safeCount}
                        </div>
                      </div>
                      <div className="p-2 rounded-[10px] ipados-inset-group text-center">
                        <div className="text-[10px] font-bold text-[#B25000]">Sắp hết</div>
                        <div className="text-[14px] font-extrabold text-[#1C1C1E] num-display mt-0.5">
                          {inventoryHealth.lowCount}
                        </div>
                      </div>
                      <div className="p-2 rounded-[10px] ipados-inset-group border-rose-200 bg-rose-50/30 text-center">
                        <div className="text-[10px] font-bold text-[#D70015]">Tồn âm</div>
                        <div className="text-[14px] font-extrabold text-[#D70015] num-display mt-0.5">
                          {inventoryHealth.outCount}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* DANH SÁCH MẶT HÀNG TỒN ÂM HOẶC SẮP HẾT CẦN XỬ LÝ (ITEM 6) */}
                  <div className="space-y-1.5 pt-1 border-t border-black/[0.04]">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[#8E8E93] mb-1 flex items-center justify-between">
                      <span>Mặt hàng cần xử lý</span>
                      <span className="px-1.5 py-0.5 rounded bg-black/[0.05] text-[#1C1C1E] font-bold font-mono text-[10px]">
                        {criticalInventory.length} SP
                      </span>
                    </div>
                    {criticalInventory.length > 0 ? (
                      criticalInventory.map((p) => {
                        const isNegative = (p.stockOnHand ?? 0) < 0;
                        const isZero = (p.stockOnHand ?? 0) === 0;
                        return (
                          <div
                            key={p.id}
                            className="p-2 rounded-[10px] ipados-inset-group flex items-center justify-between text-[11.5px] gap-2"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="font-semibold text-[#1C1C1E] truncate">{p.name}</div>
                              <div className="text-[10px] text-[#8E8E93] font-mono">{p.code}</div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span
                                className={`px-1.5 py-0.5 rounded font-bold num-display text-[11px] ${
                                  isNegative
                                    ? 'bg-rose-100 text-[#D70015]'
                                    : isZero
                                    ? 'bg-red-50 text-red-700'
                                    : 'bg-amber-50 text-[#B25000]'
                                }`}
                              >
                                {isNegative ? `Tồn ${p.stockOnHand}` : isZero ? 'Hết hàng' : `Còn ${p.stockOnHand}`} {p.unit || ''}
                              </span>
                              {(typeof props.onOpenPurchaseEntryPage === 'function' || typeof props.onOpenInventoryPage === 'function') && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (props.onOpenPurchaseEntryPage) props.onOpenPurchaseEntryPage();
                                    else props.onOpenInventoryPage?.();
                                  }}
                                  className="ios-press px-2 py-0.5 rounded-full bg-[#007AFF]/10 text-[#007AFF] hover:bg-[#007AFF]/20 font-bold text-[10.5px] cursor-pointer"
                                  title="Tạo phiếu nhập kho"
                                >
                                  Nhập hàng
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })
                    ) : (
                      <div className="py-3 text-center text-xs text-[#248A3D] font-medium">
                        ✓ Kho hàng an toàn, không có mặt hàng tồn âm
                      </div>
                    )}
                  </div>
                </div>

                {/* 2. TOP KHÁCH NỢ NHIỀU CẦN THU (ITEM 5) (4 CỘT) */}
                <div className="lg:col-span-4 ios-material-card p-4 rounded-[22px] space-y-3 shadow-sm flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between pb-1 border-b border-black/[0.05]">
                      <div>
                        <h3 className="font-bold text-[15px] text-[#1C1C1E]">Top khách nợ nhiều</h3>
                        <p className="text-[11.5px] text-[#8E8E93] mt-0.5">
                          {debtorCount} khách hàng đang có nợ
                        </p>
                      </div>
                      {props.onOpenCustomersPage && (
                        <button
                          type="button"
                          onClick={props.onOpenCustomersPage}
                          className="text-[#007AFF] text-[12px] font-bold hover:underline cursor-pointer"
                        >
                          Sổ nợ chi tiết →
                        </button>
                      )}
                    </div>

                    <div className="space-y-1.5 mt-2.5">
                      {topDebtors.length > 0 ? (
                        topDebtors.map((c) => (
                          <div
                            key={c.id}
                            className="p-2 rounded-[10px] ipados-inset-group flex items-center justify-between text-[11.5px] gap-2"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="font-semibold text-[#1C1C1E] truncate">{c.name}</div>
                              <div className="text-[10px] text-[#8E8E93] font-mono">{c.phone || c.code}</div>
                            </div>
                            <div className="text-right shrink-0 flex items-center gap-2">
                              <div className="font-extrabold text-[12px] text-[#D70015] num-display">
                                {formatCurrency(c.debt ?? 0)} ₫
                              </div>
                              {props.onOpenPaymentReceiptModal && (
                                <button
                                  type="button"
                                  onClick={props.onOpenPaymentReceiptModal}
                                  className="ios-press px-2 py-0.5 rounded-full bg-emerald-500/10 text-[#248A3D] hover:bg-emerald-500/20 font-bold text-[10.5px] cursor-pointer"
                                  title="Tạo phiếu thu nợ"
                                >
                                  Thu nợ
                                </button>
                              )}
                            </div>
                          </div>
                        ))
                      ) : (
                        <div className="py-6 text-center text-xs text-[#248A3D] font-medium">
                          ✓ Không có khách hàng nào đang có công nợ tồn đọng
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-black/[0.04] flex items-center justify-between text-[11.5px]">
                    <span className="text-[#8E8E93]">Tổng nợ cần thu:</span>
                    <strong className="num-display font-extrabold text-[#D70015] text-[13px]">
                      {formatCurrency(totalReceivables)} ₫
                    </strong>
                  </div>
                </div>

                {/* 3. ĐƠN HÀNG VỪA PHÁT SINH (LIVE ORDERS FEED) (4 CỘT - ITEM 4: CĂN TRÊN CÙNG) */}
                <div className="lg:col-span-4 ios-material-card p-4 rounded-[22px] shadow-sm flex flex-col">
                  <div className="flex items-center justify-between pb-2 mb-2 border-b border-black/[0.05]">
                    <div className="flex items-center gap-2">
                      <h3 className="font-bold text-[15px] text-[#1C1C1E]">Đơn hàng vừa phát sinh</h3>
                    </div>
                    {(props.onOpenOrderInvoicesPage || props.onOpenOrdersPage) && (
                      <button
                        type="button"
                        onClick={props.onOpenOrderInvoicesPage || props.onOpenOrdersPage}
                        className="text-[#007AFF] text-[12px] font-bold hover:underline cursor-pointer"
                      >
                        Toàn bộ đơn →
                      </button>
                    )}
                  </div>

                  {/* Danh sách các hóa đơn vừa phát sinh thực tế */}
                  <div className="space-y-1.5 flex-1 overflow-y-auto custom-scrollbar">
                    {recentOrdersFeed.length > 0 ? (
                      recentOrdersFeed.map((doc) => {
                        const totals = calculateDocumentTotals(doc);
                        const isCompleted = doc.status === 'completed';
                        const docCode = doc.code || doc.id;
                        const customerName = doc.customer?.name || 'Khách lẻ';
                        const timeStr = doc.completedAt || doc.createdAt || doc.invoiceDate || '';
                        let formattedTime = '';
                        try {
                          const d = new Date(timeStr);
                          if (!Number.isNaN(d.getTime())) {
                            formattedTime = `${String(d.getHours()).padStart(2, '0')}:${String(
                              d.getMinutes()
                            ).padStart(2, '0')} • ${d.getDate()}/${d.getMonth() + 1}`;
                          }
                        } catch {}

                        return (
                          <div
                            key={doc.id}
                            className="p-2.5 rounded-[14px] ipados-inset-group flex items-center justify-between hover:bg-black/[0.04] transition-colors cursor-pointer"
                            onClick={() => {
                              if (props.onOpenOrderInvoicesPage) {
                                props.onOpenOrderInvoicesPage();
                              }
                            }}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span
                                className={`w-8 h-8 rounded-[9px] font-bold text-xs flex items-center justify-center shrink-0 ${
                                  isCompleted
                                    ? 'bg-emerald-500/15 text-[#34C759]'
                                    : 'bg-blue-500/15 text-[#007AFF]'
                                }`}
                              >
                                HD
                              </span>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="font-mono font-bold text-[#007AFF] text-[12px]">
                                    {docCode}
                                  </span>
                                  <span
                                    className={`px-1.5 py-0.5 rounded-full font-bold text-[10px] ${
                                      isCompleted
                                        ? 'bg-[#34C759]/[0.12] text-[#248A3D]'
                                        : 'bg-[#FF9500]/[0.12] text-[#B25000]'
                                    }`}
                                  >
                                    {isCompleted ? 'Đã thu' : 'Phiếu tạm'}
                                  </span>
                                </div>
                                <div className="text-[12px] font-semibold text-[#1C1C1E] truncate">
                                  {customerName}
                                </div>
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <div
                                className={`font-extrabold num-display text-[13.5px] ${
                                  isCompleted ? 'text-[#34C759]' : 'text-[#1C1C1E]'
                                }`}
                              >
                                {formatCurrency(totals.netTotal)} ₫
                              </div>
                              <div className="text-[11px] text-[#8E8E93]">{formattedTime}</div>
                            </div>
                          </div>
                        );
                      })
                    ) : (
                      <div className="py-8 text-center text-sm text-[#8E8E93]">Chưa có đơn hàng phát sinh</div>
                    )}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
