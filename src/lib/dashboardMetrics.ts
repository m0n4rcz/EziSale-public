import type { PosDocumentState, PaymentMethod } from '../types/sales';
import { calculateDocumentTotals } from './pos';

export type PaymentBreakdownItem = {
  method: PaymentMethod;
  label: string;
  total: number;
  count: number;
  percentage: number;
  color: string;
};

export type DailyComparisonData = {
  todayRevenue: number;
  yesterdayRevenue: number;
  revenueChangePercent: number;
  todayOrders: number;
  yesterdayOrders: number;
  ordersChangePercent: number;
  avgOrderValue: number;
  yesterdayAvgOrderValue: number;
};

export type DailyTrendPoint = {
  date: string;
  label: string;
  revenue: number;
  orderCount: number;
};

export type HourlyTrendPoint = {
  hour: string;
  revenue: number;
  orderCount: number;
};

export function formatLocalDate(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function toLocalDateString(raw?: string | null): string {
  if (!raw) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return raw;
  }
  try {
    const d = new Date(raw);
    if (!Number.isNaN(d.getTime())) {
      return formatLocalDate(d);
    }
  } catch {
    // fallback
  }
  return raw.slice(0, 10);
}

export function getDocDateString(doc: PosDocumentState): string {
  const raw = doc.invoiceDate ?? doc.completedAt ?? doc.createdAt ?? '';
  return toLocalDateString(raw);
}

function getDocHour(doc: PosDocumentState): number {
  const raw = doc.invoiceDate ?? doc.completedAt ?? doc.createdAt ?? '';
  if (!raw) return 12;
  try {
    const d = new Date(raw);
    if (!Number.isNaN(d.getTime())) {
      return d.getHours();
    }
  } catch {
    // fallback
  }
  return 12;
}

export function calculatePaymentBreakdown(
  salesDocs: PosDocumentState[],
  returnDocs: PosDocumentState[] = []
): PaymentBreakdownItem[] {
  const methodMap: Record<PaymentMethod, { total: number; count: number; label: string; color: string }> = {
    cash: { total: 0, count: 0, label: 'Tiền mặt', color: '#34C759' },
    bank: { total: 0, count: 0, label: 'Chuyển khoản', color: '#007AFF' },
    card: { total: 0, count: 0, label: 'Thẻ POS', color: '#5856D6' },
    debt: { total: 0, count: 0, label: 'Ghi nợ', color: '#FF9500' }
  };

  salesDocs.forEach((doc) => {
    const totals = calculateDocumentTotals(doc);
    const netTotal = totals.netTotal;
    if (netTotal <= 0) return;

    // Bóc tách thanh toán thực tế tại hóa đơn
    let paidCash = 0;
    let paidBank = 0;
    let paidCard = 0;

    const creditUsed = Math.max(0, Number(doc.creditUsed ?? totals.creditUsed ?? 0));
    const orderDepositAmount = Math.max(0, Number(doc.orderDepositAmount ?? 0));
    const amountDue = Math.max(0, netTotal - creditUsed - orderDepositAmount);

    const payments = (doc as any).payments;
    if (Array.isArray(payments) && payments.length > 0) {
      payments.forEach((p: { method?: PaymentMethod; amount?: number }) => {
        const amt = Math.max(0, p.amount ?? 0);
        if (p.method === 'bank') paidBank += amt;
        else if (p.method === 'card') paidCard += amt;
        else if (p.method === 'cash') paidCash += amt;
      });
    } else {
      const rawPaid = Math.min(amountDue, Math.max(0, doc.paidAmount ?? doc.receivedAmount ?? 0));
      if (doc.paymentMethod === 'debt') {
        // Ghi nợ toàn bộ
      } else if (doc.paymentMethod === 'bank') {
        paidBank = rawPaid;
      } else if (doc.paymentMethod === 'card') {
        paidCard = rawPaid;
      } else {
        paidCash = rawPaid;
      }
    }

    // Phần chưa thanh toán sau khi trừ dư có và tiền cọc là ghi nợ
    const totalPaid = paidCash + paidBank + paidCard;
    const debtAmount = Math.max(0, amountDue - totalPaid);

    if (paidCash > 0) {
      methodMap.cash.total += paidCash;
      methodMap.cash.count += 1;
    }
    if (paidBank > 0) {
      methodMap.bank.total += paidBank;
      methodMap.bank.count += 1;
    }
    if (paidCard > 0) {
      methodMap.card.total += paidCard;
      methodMap.card.count += 1;
    }
    if (debtAmount > 0) {
      methodMap.debt.total += debtAmount;
      methodMap.debt.count += 1;
    }
  });

  returnDocs.forEach((doc) => {
    const totals = calculateDocumentTotals(doc);
    const exchangeValue = totals.exchangeValue ?? 0;
    if (exchangeValue > 0) {
      const method: PaymentMethod = doc.paymentMethod && methodMap[doc.paymentMethod] ? doc.paymentMethod : 'cash';
      methodMap[method].total += exchangeValue;
      methodMap[method].count += 1;
    }
  });

  const grandTotal = Object.values(methodMap).reduce((sum, item) => sum + item.total, 0);

  return (Object.keys(methodMap) as PaymentMethod[])
    .map((method) => {
      const item = methodMap[method];
      const percentage = grandTotal > 0 ? Math.round((item.total / grandTotal) * 1000) / 10 : 0;
      return {
        method,
        label: item.label,
        total: item.total,
        count: item.count,
        percentage,
        color: item.color
      };
    })
    .sort((a, b) => b.total - a.total);
}

export function calculateDailyComparison(
  salesDocs: PosDocumentState[],
  referenceDate: Date = new Date()
): DailyComparisonData {
  const y = referenceDate.getFullYear();
  const m = String(referenceDate.getMonth() + 1).padStart(2, '0');
  const d = String(referenceDate.getDate()).padStart(2, '0');
  const todayStr = `${y}-${m}-${d}`;

  const prevDate = new Date(referenceDate);
  prevDate.setDate(referenceDate.getDate() - 1);
  const py = prevDate.getFullYear();
  const pm = String(prevDate.getMonth() + 1).padStart(2, '0');
  const pd = String(prevDate.getDate()).padStart(2, '0');
  const yesterdayStr = `${py}-${pm}-${pd}`;

  const todayDocs = salesDocs.filter((doc) => getDocDateString(doc) === todayStr);
  const yesterdayDocs = salesDocs.filter((doc) => getDocDateString(doc) === yesterdayStr);

  const todayRevenue = todayDocs.reduce((sum, doc) => sum + calculateDocumentTotals(doc).netTotal, 0);
  const todayOrders = todayDocs.length;
  const yesterdayRevenue = yesterdayDocs.reduce((sum, doc) => sum + calculateDocumentTotals(doc).netTotal, 0);
  const yesterdayOrders = yesterdayDocs.length;

  const avgOrderValue = todayOrders > 0 ? Math.round(todayRevenue / todayOrders) : 0;
  const yesterdayAvgOrderValue = yesterdayOrders > 0 ? Math.round(yesterdayRevenue / yesterdayOrders) : 0;

  const revenueChangePercent =
    yesterdayRevenue > 0
      ? Math.round(((todayRevenue - yesterdayRevenue) / yesterdayRevenue) * 1000) / 10
      : todayRevenue > 0
      ? 100
      : 0;

  const ordersChangePercent =
    yesterdayOrders > 0
      ? Math.round(((todayOrders - yesterdayOrders) / yesterdayOrders) * 1000) / 10
      : todayOrders > 0
      ? 100
      : 0;

  return {
    todayRevenue,
    yesterdayRevenue,
    revenueChangePercent,
    todayOrders,
    yesterdayOrders,
    ordersChangePercent,
    avgOrderValue,
    yesterdayAvgOrderValue
  };
}

export function calculateDailyTrend(
  salesDocs: PosDocumentState[],
  days: number = 7,
  referenceDate: Date = new Date(),
  returnDocs: PosDocumentState[] = []
): DailyTrendPoint[] {
  const points: DailyTrendPoint[] = [];

  for (let i = days - 1; i >= 0; i--) {
    const cur = new Date(referenceDate);
    cur.setDate(referenceDate.getDate() - i);

    const y = cur.getFullYear();
    const m = String(cur.getMonth() + 1).padStart(2, '0');
    const d = String(cur.getDate()).padStart(2, '0');
    const dateStr = `${y}-${m}-${d}`;

    let label = `${d}/${m}`;
    if (i === 0) {
      label = 'Hôm nay';
    } else if (i === 1) {
      label = 'Hôm qua';
    } else {
      const dayOfWeek = cur.getDay();
      const viDays = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
      label = `${viDays[dayOfWeek]} ${d}/${m}`;
    }

    const matchingDocs = salesDocs.filter((doc) => getDocDateString(doc) === dateStr);
    const matchingReturns = returnDocs.filter((doc) => getDocDateString(doc) === dateStr);
    const salesRev = matchingDocs.reduce((sum, doc) => sum + calculateDocumentTotals(doc).netTotal, 0);
    const exchangeRev = matchingReturns.reduce((sum, doc) => sum + (calculateDocumentTotals(doc).exchangeValue ?? 0), 0);
    const revenue = salesRev + exchangeRev;
    const orderCount = matchingDocs.length;

    points.push({
      date: dateStr,
      label,
      revenue,
      orderCount
    });
  }

  return points;
}

export function calculateMonthlyTrend(
  salesDocs: PosDocumentState[],
  referenceDate: Date = new Date(),
  returnDocs: PosDocumentState[] = []
): DailyTrendPoint[] {
  const points: DailyTrendPoint[] = [];
  const y = referenceDate.getFullYear();
  const m = String(referenceDate.getMonth() + 1).padStart(2, '0');
  const todayDate = referenceDate.getDate();

  for (let day = 1; day <= todayDate; day++) {
    const d = String(day).padStart(2, '0');
    const dateStr = `${y}-${m}-${d}`;
    const label = `${d}/${m}`;

    const matchingDocs = salesDocs.filter((doc) => getDocDateString(doc) === dateStr);
    const matchingReturns = returnDocs.filter((doc) => getDocDateString(doc) === dateStr);
    const salesRev = matchingDocs.reduce((sum, doc) => sum + calculateDocumentTotals(doc).netTotal, 0);
    const exchangeRev = matchingReturns.reduce((sum, doc) => sum + (calculateDocumentTotals(doc).exchangeValue ?? 0), 0);
    const revenue = salesRev + exchangeRev;
    const orderCount = matchingDocs.length;

    points.push({
      date: dateStr,
      label,
      revenue,
      orderCount
    });
  }

  return points;
}

export function calculateHourlyTrend(
  salesDocs: PosDocumentState[],
  targetDateStr?: string,
  returnDocs: PosDocumentState[] = []
): HourlyTrendPoint[] {
  const filterDate = targetDateStr || formatLocalDate(new Date());
  const dayDocs = salesDocs.filter((doc) => getDocDateString(doc) === filterDate);
  const dayReturns = returnDocs.filter((doc) => getDocDateString(doc) === filterDate);

  const buckets: Array<{ hour: string; start: number; end: number }> = [
    { hour: '00h - 08h', start: 0, end: 8 },
    { hour: '08h - 10h', start: 8, end: 10 },
    { hour: '10h - 12h', start: 10, end: 12 },
    { hour: '12h - 14h', start: 12, end: 14 },
    { hour: '14h - 16h', start: 14, end: 16 },
    { hour: '16h - 18h', start: 16, end: 18 },
    { hour: '18h - 20h', start: 18, end: 20 },
    { hour: '20h - 24h', start: 20, end: 24 }
  ];

  return buckets.map((bucket) => {
    const docs = dayDocs.filter((doc) => {
      const h = getDocHour(doc);
      return h >= bucket.start && h < bucket.end;
    });

    const returns = dayReturns.filter((doc) => {
      const h = getDocHour(doc);
      return h >= bucket.start && h < bucket.end;
    });

    const salesRev = docs.reduce((sum, doc) => sum + calculateDocumentTotals(doc).netTotal, 0);
    const exchangeRev = returns.reduce((sum, doc) => sum + (calculateDocumentTotals(doc).exchangeValue ?? 0), 0);
    const revenue = salesRev + exchangeRev;
    const orderCount = docs.length;

    return {
      hour: bucket.hour,
      revenue,
      orderCount
    };
  });
}

export function filterDocsByPeriod(
  docs: PosDocumentState[],
  period: 'today' | '7days' | 'month' | 'yesterday' | 'custom',
  customRange?: { fromDate: string; toDate: string },
  referenceDate: Date = new Date()
): PosDocumentState[] {
  const y = referenceDate.getFullYear();
  const m = String(referenceDate.getMonth() + 1).padStart(2, '0');
  const d = String(referenceDate.getDate()).padStart(2, '0');
  const todayStr = `${y}-${m}-${d}`;

  if (period === 'today') {
    return docs.filter((doc) => getDocDateString(doc) === todayStr);
  }

  if (period === 'yesterday') {
    const prev = new Date(referenceDate);
    prev.setDate(referenceDate.getDate() - 1);
    const py = prev.getFullYear();
    const pm = String(prev.getMonth() + 1).padStart(2, '0');
    const pd = String(prev.getDate()).padStart(2, '0');
    const yesterdayStr = `${py}-${pm}-${pd}`;
    return docs.filter((doc) => getDocDateString(doc) === yesterdayStr);
  }

  if (period === '7days') {
    const sevenAgo = new Date(referenceDate);
    sevenAgo.setDate(referenceDate.getDate() - 6);
    const sy = sevenAgo.getFullYear();
    const sm = String(sevenAgo.getMonth() + 1).padStart(2, '0');
    const sd = String(sevenAgo.getDate()).padStart(2, '0');
    const sevenStr = `${sy}-${sm}-${sd}`;
    return docs.filter((doc) => {
      const dateStr = getDocDateString(doc);
      return dateStr >= sevenStr && dateStr <= todayStr;
    });
  }

  if (period === 'month') {
    const monthPrefix = `${y}-${m}`;
    return docs.filter((doc) => getDocDateString(doc).startsWith(monthPrefix));
  }

  if (period === 'custom' && customRange) {
    return docs.filter((doc) => {
      const dateStr = getDocDateString(doc);
      return (!customRange.fromDate || dateStr >= customRange.fromDate) &&
             (!customRange.toDate || dateStr <= customRange.toDate);
    });
  }

  return docs;
}

export function computeSummaryFromDocuments(
  salesDocs: PosDocumentState[],
  returnDocs: PosDocumentState[] = [],
  customerCount: number = 0
): {
  revenue: number;
  invoiceCount: number;
  newCustomerCount: number;
  returnTotal: number;
  recentRevenue: Array<{ label: string; value: number }>;
  topProducts: Array<{ code: string; name: string; quantity: number }>;
  paymentBreakdown: PaymentBreakdownItem[];
  dailyComparison: DailyComparisonData;
} {
  const salesRevenue = salesDocs.reduce((sum, doc) => sum + calculateDocumentTotals(doc).netTotal, 0);
  const exchangeRevenue = returnDocs.reduce((sum, doc) => sum + (calculateDocumentTotals(doc).exchangeValue ?? 0), 0);
  const revenue = salesRevenue + exchangeRevenue;
  const returnTotal = returnDocs.reduce(
    (sum, doc) => sum + (doc.returnValue ?? calculateDocumentTotals(doc).returnValue ?? 0),
    0
  );

  const productMap = new Map<string, { code: string; name: string; quantity: number; total: number }>();
  salesDocs.forEach((doc) => {
    (doc.items ?? []).forEach((item) => {
      const current = productMap.get(item.code) ?? { code: item.code, name: item.name, quantity: 0, total: 0 };
      current.quantity += item.quantity;
      current.total += item.total;
      productMap.set(item.code, current);
    });
  });

  returnDocs.forEach((doc) => {
    (doc.items ?? []).filter((item) => item.lineKind === 'exchange').forEach((item) => {
      const current = productMap.get(item.code) ?? { code: item.code, name: item.name, quantity: 0, total: 0 };
      current.quantity += item.quantity;
      current.total += item.total;
      productMap.set(item.code, current);
    });
  });

  const salesRecent = salesDocs.map((doc) => ({
    label: doc.code ?? doc.id,
    createdAt: doc.invoiceDate ?? doc.completedAt ?? doc.createdAt ?? '',
    value: calculateDocumentTotals(doc).netTotal
  }));
  const exchangeRecent = returnDocs.map((doc) => {
    const totals = calculateDocumentTotals(doc);
    return {
      label: doc.code ?? doc.id,
      createdAt: doc.invoiceDate ?? doc.completedAt ?? doc.createdAt ?? '',
      value: totals.exchangeValue ?? 0
    };
  }).filter((entry) => entry.value > 0);

  const recentRevenue = [...salesRecent, ...exchangeRecent]
    .sort((left, right) => (right.createdAt || '').localeCompare(left.createdAt || ''))
    .slice(0, 7)
    .reverse()
    .map(({ label, value }) => ({ label, value }));

  const topProducts = Array.from(productMap.values())
    .sort((left, right) => right.quantity - left.quantity)
    .slice(0, 5)
    .map(({ code, name, quantity }) => ({ code, name, quantity }));

  const paymentBreakdown = calculatePaymentBreakdown(salesDocs, returnDocs);
  const dailyComparison = calculateDailyComparison(salesDocs);

  return {
    revenue,
    invoiceCount: salesDocs.length,
    newCustomerCount: customerCount,
    returnTotal,
    recentRevenue,
    topProducts,
    paymentBreakdown,
    dailyComparison
  };
}

export type PeriodComparisonData = {
  currentRevenue: number;
  previousRevenue: number;
  revenueChangePercent: number | null;
  currentOrders: number;
  previousOrders: number;
  ordersChangePercent: number | null;
  comparisonLabel: string;
};

export function calculatePeriodComparison(
  salesDocs: PosDocumentState[],
  returnDocs: PosDocumentState[] = [],
  period: 'today' | '7days' | 'month' = 'today',
  referenceDate: Date = new Date()
): PeriodComparisonData {
  let currentSalesDocs: PosDocumentState[] = [];
  let currentReturnDocs: PosDocumentState[] = [];
  let prevSalesDocs: PosDocumentState[] = [];
  let prevReturnDocs: PosDocumentState[] = [];
  let comparisonLabel = 'so với tháng trước';

  const y = referenceDate.getFullYear();
  const m = referenceDate.getMonth(); // 0-indexed
  const d = referenceDate.getDate();
  const todayStr = formatLocalDate(referenceDate);

  if (period === 'today') {
    comparisonLabel = 'so với hôm qua';
    const yesterday = new Date(referenceDate);
    yesterday.setDate(d - 1);
    const yesterdayStr = formatLocalDate(yesterday);

    currentSalesDocs = salesDocs.filter((doc) => getDocDateString(doc) === todayStr);
    currentReturnDocs = returnDocs.filter((doc) => getDocDateString(doc) === todayStr);
    prevSalesDocs = salesDocs.filter((doc) => getDocDateString(doc) === yesterdayStr);
    prevReturnDocs = returnDocs.filter((doc) => getDocDateString(doc) === yesterdayStr);
  } else if (period === '7days') {
    comparisonLabel = 'so với 7 ngày trước';
    const sevenAgo = new Date(referenceDate);
    sevenAgo.setDate(d - 6);
    const sevenStr = formatLocalDate(sevenAgo);

    const fourteenAgo = new Date(referenceDate);
    fourteenAgo.setDate(d - 13);
    const fourteenStr = formatLocalDate(fourteenAgo);

    const prevEnd = new Date(referenceDate);
    prevEnd.setDate(d - 7);
    const prevEndStr = formatLocalDate(prevEnd);

    currentSalesDocs = salesDocs.filter((doc) => {
      const dt = getDocDateString(doc);
      return dt >= sevenStr && dt <= todayStr;
    });
    currentReturnDocs = returnDocs.filter((doc) => {
      const dt = getDocDateString(doc);
      return dt >= sevenStr && dt <= todayStr;
    });
    prevSalesDocs = salesDocs.filter((doc) => {
      const dt = getDocDateString(doc);
      return dt >= fourteenStr && dt <= prevEndStr;
    });
    prevReturnDocs = returnDocs.filter((doc) => {
      const dt = getDocDateString(doc);
      return dt >= fourteenStr && dt <= prevEndStr;
    });
  } else {
    // period === 'month'
    comparisonLabel = 'so với tháng trước';
    const currentPrefix = `${y}-${String(m + 1).padStart(2, '0')}`;
    const prevYear = m === 0 ? y - 1 : y;
    const prevMonth = m === 0 ? 12 : m;
    const prevPrefix = `${prevYear}-${String(prevMonth).padStart(2, '0')}`;

    currentSalesDocs = salesDocs.filter((doc) => getDocDateString(doc).startsWith(currentPrefix));
    currentReturnDocs = returnDocs.filter((doc) => getDocDateString(doc).startsWith(currentPrefix));
    prevSalesDocs = salesDocs.filter((doc) => getDocDateString(doc).startsWith(prevPrefix));
    prevReturnDocs = returnDocs.filter((doc) => getDocDateString(doc).startsWith(prevPrefix));
  }

  const currentSalesRev = currentSalesDocs.reduce((sum, doc) => sum + calculateDocumentTotals(doc).netTotal, 0);
  const currentExchangeRev = currentReturnDocs.reduce((sum, doc) => sum + (calculateDocumentTotals(doc).exchangeValue ?? 0), 0);
  const currentRevenue = currentSalesRev + currentExchangeRev;
  const currentOrders = currentSalesDocs.length;

  const prevSalesRev = prevSalesDocs.reduce((sum, doc) => sum + calculateDocumentTotals(doc).netTotal, 0);
  const prevExchangeRev = prevReturnDocs.reduce((sum, doc) => sum + (calculateDocumentTotals(doc).exchangeValue ?? 0), 0);
  const previousRevenue = prevSalesRev + prevExchangeRev;
  const previousOrders = prevSalesDocs.length;

  let revenueChangePercent: number | null = null;
  if (previousRevenue > 0) {
    revenueChangePercent = Math.round(((currentRevenue - previousRevenue) / previousRevenue) * 1000) / 10;
  } else if (currentRevenue > 0) {
    revenueChangePercent = 100;
  }

  let ordersChangePercent: number | null = null;
  if (previousOrders > 0) {
    ordersChangePercent = Math.round(((currentOrders - previousOrders) / previousOrders) * 1000) / 10;
  } else if (currentOrders > 0) {
    ordersChangePercent = 100;
  }

  return {
    currentRevenue,
    previousRevenue,
    revenueChangePercent,
    currentOrders,
    previousOrders,
    ordersChangePercent,
    comparisonLabel
  };
}

export function calculateNiceYAxis(maxVal: number): {
  ceiling: number;
  ticks: number[];
} {
  if (maxVal <= 0) {
    return {
      ceiling: 1_000_000,
      ticks: [0]
    };
  }

  const exponent = Math.floor(Math.log10(maxVal));
  const magnitude = Math.pow(10, exponent);

  const candidateMultipliers = [0.1, 0.2, 0.25, 0.5, 1, 2, 2.5, 5, 10];
  let bestStep = magnitude;
  let bestDiff = Infinity;
  const targetSteps = 4;

  for (const mult of candidateMultipliers) {
    const step = mult * magnitude;
    if (step <= 0) continue;
    const numSteps = Math.ceil(maxVal / step);
    if (numSteps >= 3 && numSteps <= 6) {
      const diff = Math.abs(numSteps - targetSteps);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestStep = step;
      }
    }
  }

  if (bestDiff === Infinity) {
    bestStep = Math.ceil(maxVal / 4);
  }

  const ceiling = Math.ceil(maxVal / bestStep) * bestStep;
  const ticks: number[] = [];
  for (let v = ceiling; v >= 0; v -= bestStep) {
    ticks.push(Math.round(v));
    if (ticks.length > 10) break;
  }
  if (ticks[ticks.length - 1] !== 0) {
    ticks.push(0);
  }

  return { ceiling, ticks };
}

