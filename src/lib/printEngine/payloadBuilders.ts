import { PosDocumentState, Customer } from '../../types/sales';
import { CustomerDebtStatement, CustomerDebtSummaryReport } from '../api';
import { amountToVietnameseWords } from './renderers/commonStyles';
import { formatQty, roundPercent } from '../precision';

function getVnDateParts(dateObj: Date): { day: number; month: number; year: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: 'numeric',
    month: 'numeric',
    year: 'numeric'
  }).formatToParts(dateObj);
  const get = (type: string) => parseInt(parts.find((p) => p.type === type)?.value || '0', 10);
  return { day: get('day'), month: get('month'), year: get('year') };
}

export function formatDate(dateValue: any): string {
  if (!dateValue) {
    const p = getVnDateParts(new Date());
    return `${String(p.day).padStart(2, '0')}/${String(p.month).padStart(2, '0')}/${p.year}`;
  }
  const str = String(dateValue).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const [year, month, day] = str.split('-');
    return `${day}/${month}/${year}`;
  }
  const d = new Date(dateValue);
  if (isNaN(d.getTime())) {
    return str;
  }
  const p = getVnDateParts(d);
  return `${String(p.day).padStart(2, '0')}/${String(p.month).padStart(2, '0')}/${p.year}`;
}

export function formatVietnameseSignDate(dateValue: any): string {
  if (typeof dateValue === 'string') {
    const bare = dateValue.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (bare) {
      return `Ngày ${parseInt(bare[3], 10)} tháng ${parseInt(bare[2], 10)} năm ${parseInt(bare[1], 10)}`;
    }
  }
  let d = new Date(dateValue);
  if (isNaN(d.getTime())) {
    d = new Date();
  }
  const p = getVnDateParts(d);
  return `Ngày ${p.day} tháng ${p.month} năm ${p.year}`;
}

function clampNumber(value: any): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : 0;
}

function getDocumentPreviousBalance(document: PosDocumentState, partner: Customer): number {
  if (document.previousDebt !== undefined && document.previousDebt !== null && Number(document.previousDebt) > 0) {
    const prevDebt = clampNumber(document.previousDebt);
    const prevCredit = clampNumber(document.previousCredit);
    return prevDebt - prevCredit;
  }
  if (document.previousBalance !== undefined && document.previousBalance !== null && Number(document.previousBalance) !== 0) {
    const prevBal = clampNumber(document.previousBalance);
    const prevCredit = clampNumber(document.previousCredit);
    return prevBal - prevCredit;
  }
  if (document.previousNetBalance !== undefined && document.previousNetBalance !== null && Number(document.previousNetBalance) !== 0) {
    return clampNumber(document.previousNetBalance);
  }
  if (document.previousCredit !== undefined && Number(document.previousCredit) > 0) {
    const prevDebt = clampNumber(document.previousDebt ?? document.previousBalance ?? 0);
    return prevDebt - clampNumber(document.previousCredit);
  }
  if (document.previousBalance !== undefined && document.previousBalance !== null) {
    return clampNumber(document.previousBalance);
  }
  if (document.previousDebt !== undefined && document.previousDebt !== null) {
    return clampNumber(document.previousDebt);
  }

  // A live draft has not posted its own debt movement yet, so the customer's
  // current balance is still the balance immediately before that transaction.
  // Completed/historical documents must carry their persisted snapshot; using
  // today's customer debt there would make an old print change over time.
  if (document.status === 'draft') {
    if (partner.netBalance !== undefined && partner.netBalance !== null) {
      return clampNumber(partner.netBalance);
    }
    const debt = clampNumber(partner.debt);
    const credit = clampNumber((partner as any).credit ?? (partner as any).availableCredit);
    return debt - credit;
  }
  return 0;
}

function getSalesEndingBalance(
  document: PosDocumentState,
  previousBalance: number,
  grandTotal: number,
  paidAmount: number
): number {
  const orderDepositAmount = clampNumber(document.orderDepositAmount);
  const totalPaid = paidAmount + orderDepositAmount;
  if (document.status === 'cancelled') {
    return previousBalance + grandTotal - totalPaid;
  }
  if (document.netBalanceAfter !== undefined && document.netBalanceAfter !== null) {
    const candidate = clampNumber(document.netBalanceAfter);
    if (Math.abs(candidate - (previousBalance + grandTotal - totalPaid)) <= 1) {
      return candidate;
    }
  }
  if (document.debtAfter !== undefined && document.debtAfter !== null) {
    const debtAfter = clampNumber(document.debtAfter);
    const creditAfter = clampNumber(document.creditAfter);
    const candidate = debtAfter - creditAfter;
    if (Math.abs(candidate - (previousBalance + grandTotal - totalPaid)) <= 1) {
      return candidate;
    }
  }
  return previousBalance + grandTotal - totalPaid;
}

/**
 * Build print payload for Sales Invoice (phieugiaohang.xlsx)
 */
export function buildSalesInvoicePayload(document: PosDocumentState, customerOverride?: Customer): any {
  const partner = customerOverride || document.customer || ({
    name: (document as any).customerName || (document as any).name || '',
    phone: (document as any).customerPhone || (document as any).phone || '',
    address: (document as any).customerAddress || (document as any).address || '',
    code: (document as any).customerCode || (document as any).code || ''
  } as Customer);
  const items = (document.items || []).filter((item) => Number(item.quantity) > 0);

  const lines = items.map((item, index) => {
    const qty = Number(item.quantity) || 0;
    const price = Number(item.price) || 0;
    const total =
      item.total !== undefined && item.total !== null && Number.isFinite(Number(item.total))
        ? Number(item.total)
        : qty * price;
    const basePrice = Number(item.basePrice) > 0 ? Number(item.basePrice) : price;
    const itemAny = item as any;
    const discountAmount = Number(itemAny.discountAmount || itemAny.discount) || Math.max(0, (basePrice - price) * qty);
    let discountText = '';
    if (item.discountType === 'percent' && item.discountValue) {
      discountText = `${formatQty(roundPercent(item.discountValue), { useDot: true })}%`;
    } else if (item.discountType === 'amount' && item.discountValue) {
      discountText = `${Number(item.discountValue).toLocaleString('vi-VN')}`;
    } else if (discountAmount > 0) {
      discountText = `${discountAmount.toLocaleString('vi-VN')}`;
    }

    return {
      index: index + 1,
      productName: item.name || item.code || '',
      note: item.note || '',
      unit: item.unit || '',
      quantity: qty,
      unitPrice: basePrice,
      basePrice,
      price,
      salePrice: price,
      discountType: item.discountType,
      discountValue: item.discountValue,
      discountAmount,
      discountText,
      lineTotal: total
    };
  });

  const linesTotal = lines.reduce((sum, line) => sum + line.lineTotal, 0);
  const discountAmount = clampNumber(document.discount);
  const grandTotal = Math.max(0, linesTotal - discountAmount);
  const orderDepositAmount = clampNumber(document.orderDepositAmount);
  const rawReceived =
    document.receivedAmount !== undefined && document.receivedAmount !== null
      ? Math.max(0, clampNumber(document.receivedAmount))
      : Math.max(0, clampNumber(document.paidAmount));
  const changeAmount = Math.max(0, clampNumber(document.changeAmount));
  const paidAmount =
    document.receivedAmount !== undefined && document.receivedAmount !== null
      ? Math.max(0, rawReceived - changeAmount)
      : Math.max(0, clampNumber(document.paidAmount));
  const previousBalance = getDocumentPreviousBalance(document, partner);
  const remainingBalance = getSalesEndingBalance(document, previousBalance, grandTotal, paidAmount);

  return {
    documentCode: document.code || document.id,
    date: formatDate(document.invoiceDate || document.originalCreatedAt || document.completedAt || document.createdAt),
    header: {
      customerName: partner.name || '',
      address: partner.address || '',
      phone: partner.phone || '',
      documentNote: document.note || (document as any).documentNote || (document as any).orderNote || '',
      note: document.note || (document as any).documentNote || (document as any).orderNote || ''
    },
    documentNote: document.note || (document as any).documentNote || (document as any).orderNote || '',
    note: document.note || (document as any).documentNote || (document as any).orderNote || '',
    status: document.status,
    lines,
    summary: {
      linesTotal,
      discountAmount,
      grandTotal,
      orderDepositAmount,
      previousBalance,
      paidAmount,
      remainingBalance,
      netBalanceAfter: remainingBalance,
      amountInWords: amountToVietnameseWords(grandTotal),
      amountText: `Viết bằng chữ: ${amountToVietnameseWords(grandTotal)}`
    }
  };
}

/**
 * Build print payload for Return / Exchange Invoice (Phieu_Tra_Hang.xlsx)
 * CRITICAL RULE: Line quantity strictly uses return/exchange quantity (never original invoice quantity).
 */
export function buildReturnInvoicePayload(document: PosDocumentState, customerOverride?: Customer): any {
  const partner = customerOverride || document.customer || ({
    name: (document as any).customerName || (document as any).name || '',
    phone: (document as any).customerPhone || (document as any).phone || '',
    address: (document as any).customerAddress || (document as any).address || '',
    code: (document as any).customerCode || (document as any).code || ''
  } as Customer);
  const items = document.items || [];

  const returnItems = items.filter((item) => item.lineKind !== 'exchange' && Number(item.quantity) > 0);
  const exchangeItems = items.filter((item) => item.lineKind === 'exchange' && Number(item.quantity) > 0);

  const mapReturnLine = (item: any, index: number) => {
    const qty = Number(item.quantity) || 0;
    const price = Number(item.price) || 0;
    const basePrice = Number(item.basePrice) > 0 ? Number(item.basePrice) : price;
    const discountAmount = Number(item.discountAmount || item.discount) || Math.max(0, (basePrice - price) * qty);
    let discountText = '';
    if (item.discountType === 'percent' && item.discountValue) {
      discountText = `${formatQty(roundPercent(item.discountValue), { useDot: true })}%`;
    } else if (item.discountType === 'amount' && item.discountValue) {
      discountText = `${Number(item.discountValue).toLocaleString('vi-VN')}`;
    } else if (discountAmount > 0) {
      discountText = `${discountAmount.toLocaleString('vi-VN')}`;
    }
    return {
      index: index + 1,
      productName: item.name || item.code || '',
      note: item.note || '',
      unit: item.unit || '',
      quantity: qty,
      unitPrice: basePrice,
      basePrice,
      price,
      salePrice: price,
      discountType: item.discountType,
      discountValue: item.discountValue,
      discountAmount,
      discountText,
      lineTotal:
        item.total !== undefined && item.total !== null && Number.isFinite(Number(item.total))
          ? Number(item.total)
          : qty * price
    };
  };

  const returnLines = returnItems.map(mapReturnLine);
  const exchangeLines = exchangeItems.map(mapReturnLine);

  const returnValue = returnLines.reduce((sum, line) => sum + line.lineTotal, 0);
  const exchangeValue = exchangeLines.reduce((sum, line) => sum + line.lineTotal, 0);
  const linesTotal = returnValue - exchangeValue;
  const documentDiscount = clampNumber(document.discount) + clampNumber(document.fee);
  const returnBalance = linesTotal - documentDiscount;
  const difference = returnBalance;
  const customerPayable = returnBalance < 0 ? Math.abs(returnBalance) : 0;
  const grandTotal = Math.abs(returnBalance);
  const paidAmount =
    returnBalance > 0
      ? Math.max(0, clampNumber(document.refundAmount !== undefined ? document.refundAmount : document.paidAmount))
      : Math.max(
          0,
          clampNumber(
            document.extraPaidAmount !== undefined
              ? document.extraPaidAmount
              : document.receivedAmount !== undefined
                ? Math.max(0, clampNumber(document.receivedAmount) - Math.max(0, clampNumber(document.changeAmount)))
                : document.paidAmount
          )
        );
  const previousBalance = getDocumentPreviousBalance(document, partner);

  let remainingBalance = 0;
  if (document.debtAfter !== undefined && document.debtAfter !== null) {
    remainingBalance = clampNumber(document.debtAfter) - clampNumber(document.creditAfter);
  } else if (document.netBalanceAfter !== undefined && document.netBalanceAfter !== null) {
    remainingBalance = clampNumber(document.netBalanceAfter);
  } else if (returnBalance > 0) {
    // Return exceeds exchange: customer receives credit or debt reduction.
    // If paidAmount was refunded in cash, it reduces the credit/debt reduction.
    remainingBalance = (previousBalance - returnBalance) + paidAmount;
  } else {
    const extraDue = Math.abs(returnBalance);
    const extraDebt = extraDue - paidAmount;
    remainingBalance = previousBalance + extraDebt;
  }

  const sections = [
    {
      title: 'I. HÀNG TRẢ LẠI',
      totalLabel: 'Cộng tiền hàng trả lại:',
      visible: returnLines.length > 0,
      lines: returnLines,
      linesTotal: returnValue
    },
    {
      title: 'II. HÀNG ĐỔI / MUA THÊM',
      totalLabel: 'Cộng tiền hàng đổi / mua thêm:',
      visible: exchangeLines.length > 0,
      lines: exchangeLines,
      linesTotal: exchangeValue
    }
  ];

  return {
    documentCode: document.code || document.id,
    date: formatDate(document.invoiceDate || document.originalCreatedAt || document.completedAt || document.createdAt),
    header: {
      customerName: partner.name || '',
      address: partner.address || '',
      phone: partner.phone || '',
      documentNote: document.note || (document as any).documentNote || (document as any).orderNote || '',
      note: document.note || (document as any).documentNote || (document as any).orderNote || ''
    },
    documentNote: document.note || (document as any).documentNote || (document as any).orderNote || '',
    note: document.note || (document as any).documentNote || (document as any).orderNote || '',
    sections,
    summary: {
      returnValue,
      exchangeValue,
      difference,
      customerPayable,
      previousBalance,
      previousDebt: previousBalance,
      discountAmount: documentDiscount,
      grandTotal,
      paidAmount,
      remainingBalance,
      remainingDebt: remainingBalance,
      debtAfter: Math.max(0, remainingBalance),
      netBalanceAfter: remainingBalance,
      amountInWords: amountToVietnameseWords(grandTotal),
      amountText: `Viết bằng chữ (chênh lệch): ${amountToVietnameseWords(grandTotal)}`
    }
  };
}

/**
 * Build print payload for Payment Receipt (phieuthu.xlsx)
 */
export function buildPaymentReceiptPayload(receipt: any, customerOverride?: Customer): any {
  const partner = customerOverride || receipt.customer || ({} as Customer);
  const paymentAmount = clampNumber(receipt.paymentAmount ?? receipt.paidAmount ?? receipt.amount);
  const debtBefore = Math.max(0, clampNumber(
    receipt.debtBefore ?? receipt.previousBalance ?? (partner as any).receivableDebt ?? partner.debt ?? 0
  ));
  const debtAfter = Math.max(0, clampNumber(
    receipt.debtAfter ?? receipt.remainingAmount ?? receipt.netBalanceAfter ?? (debtBefore - paymentAmount)
  ));
  const creditBefore = Math.max(0, clampNumber(
    receipt.creditBefore ?? receipt.previousCredit ?? (partner as any).availableCredit ?? (partner as any).credit ?? 0
  ));
  const creditDeposited = Math.max(0, clampNumber(
    receipt.creditDeposited ?? (paymentAmount - debtBefore)
  ));
  const creditAfter = Math.max(0, clampNumber(
    receipt.creditAfter ?? (creditBefore + creditDeposited)
  ));
  const netBalanceAfter = clampNumber(receipt.netBalanceAfter ?? (debtAfter - creditAfter));

  return {
    receiptCode: receipt.code || receipt.documentCode || receipt.id,
    date: formatDate(receipt.createdAt || receipt.date),
    header: {
      customerName: partner.name || '',
      address: partner.address || '',
      phone: partner.phone || ''
    },
    summary: {
      debtBefore,
      creditBefore,
      paymentAmount,
      debtAfter,
      creditDeposited,
      creditAfter,
      previousBalance: debtBefore,
      transactionLabel: 'Thu tiền',
      paidAmount: paymentAmount,
      amountInWords: amountToVietnameseWords(paymentAmount),
      remainingBalance: debtAfter,
      netBalanceAfter
    },
    debtBefore,
    creditBefore,
    paymentAmount,
    debtAfter,
    creditDeposited,
    creditAfter,
    netBalanceAfter,
    previousDebt: debtBefore,
    remainingDebt: debtAfter
  };
}

/**
 * Build print payload for Quote (phieubaogia.xlsx)
 */
export function buildQuotePayload(document: PosDocumentState, customerOverride?: Customer): any {
  const partner = customerOverride || document.customer || ({} as Customer);
  const items = (document.items || []).filter((item) => Number(item.quantity) > 0);

  const lines = items.map((item, index) => {
    const qty = Number(item.quantity) || 0;
    const price = Number(item.price) || 0;
    const total =
      item.total !== undefined && item.total !== null && Number.isFinite(Number(item.total))
        ? Number(item.total)
        : qty * price;
    const basePrice = Number(item.basePrice) > 0 ? Number(item.basePrice) : price;
    const itemAny = item as any;
    const discountAmount = Number(itemAny.discountAmount || itemAny.discount) || Math.max(0, (basePrice - price) * qty);
    let discountText = '';
    if (item.discountType === 'percent' && item.discountValue) {
      discountText = `${formatQty(roundPercent(item.discountValue), { useDot: true })}%`;
    } else if (item.discountType === 'amount' && item.discountValue) {
      discountText = `${Number(item.discountValue).toLocaleString('vi-VN')}`;
    } else if (discountAmount > 0) {
      discountText = `${discountAmount.toLocaleString('vi-VN')}`;
    }
    return {
      index: index + 1,
      productName: item.name || item.code || '',
      note: item.note || '',
      unit: item.unit || '',
      quantity: qty,
      unitPrice: basePrice,
      basePrice,
      price,
      salePrice: price,
      discountType: item.discountType,
      discountValue: item.discountValue,
      discountAmount,
      discountText,
      lineTotal: total
    };
  });

  const linesTotal = lines.reduce((sum, line) => sum + line.lineTotal, 0);
  const discountAmount = clampNumber(document.discount);
  const grandTotal = Math.max(0, linesTotal - discountAmount);

  return {
    documentCode: document.code || document.id,
    date: formatDate(document.invoiceDate || document.originalCreatedAt || document.completedAt || document.createdAt),
    header: {
      customerName: partner.name || '',
      address: partner.address || '',
      phone: partner.phone || '',
      documentNote: document.note || (document as any).documentNote || (document as any).orderNote || '',
      note: document.note || (document as any).documentNote || (document as any).orderNote || ''
    },
    documentNote: document.note || (document as any).documentNote || (document as any).orderNote || '',
    note: document.note || (document as any).documentNote || (document as any).orderNote || '',
    status: document.status,
    lines,
    summary: {
      linesTotal,
      discountAmount,
      grandTotal,
      amountInWords: amountToVietnameseWords(grandTotal),
      amountText: `Viết bằng chữ: ${amountToVietnameseWords(grandTotal)}`
    }
  };
}

/**
 * Build print payload for Customer Debt Statement (bangkecongnonew.xlsx)
 */
export function buildDebtStatementPayload(statement: CustomerDebtStatement): any {
  const customer = statement.customer || ({} as any);
  const fromDateStr = formatDate(statement.fromDate);
  const toDateStr = formatDate(statement.toDate);
  const closingBalance = clampNumber(statement.closingBalance);
  const openingBalance = clampNumber(statement.openingBalance);
  const openingDebt = Math.max(0, clampNumber(statement.openingDebt ?? openingBalance));
  const openingCredit = Math.max(0, clampNumber(statement.openingCredit ?? -openingBalance));
  const closingDebt = Math.max(0, clampNumber(statement.closingDebt ?? closingBalance));
  const closingCredit = Math.max(0, clampNumber(statement.closingCredit ?? -closingBalance));
  const totalDebtIncrease = clampNumber(statement.totalDebtIncrease ?? statement.totalSales);
  const totalDebtDecrease = clampNumber(statement.totalDebtDecrease ?? statement.totalPaid);

  return {
    fromDate: fromDateStr,
    toDate: toDateStr,
    dateRangeText: `Từ ngày: ${fromDateStr}    Đến ngày: ${toDateStr}`,
    signDateText: formatVietnameseSignDate(statement.toDate),
    customer: {
      id: customer.id || '',
      code: customer.code || customer.id || '',
      name: customer.name || '',
      phone: customer.phone || '',
      address: customer.address || ''
    },
    openingBalance,
    openingDebt,
    openingCredit,
    closingBalance,
    closingDebt,
    closingCredit,
    totalSales: clampNumber(statement.totalSales),
    totalPaid: clampNumber(statement.totalPaid),
    totalDebtIncrease,
    totalDebtDecrease,
    totalRefundIncrease: clampNumber(statement.totalRefundIncrease),
    amountText: `${closingCredit > 0 ? 'Số dư có' : 'Số dư nợ'} viết bằng chữ: ${amountToVietnameseWords(closingCredit > 0 ? closingCredit : closingDebt)}`,
    rows: (statement.rows || []).map((row) => ({
      rowKind: row.rowKind || 'transaction',
      date: row.date || '',
      documentCode: row.documentCode || '',
      documentType: row.documentType || '',
      description: row.description || '',
      productCode: row.productCode || '',
      productName: row.productName || '',
      unit: row.unit || '',
      quantity: row.quantity !== undefined && row.quantity !== null ? Number(row.quantity) : null,
      unitPrice: row.unitPrice !== undefined && row.unitPrice !== null ? Number(row.unitPrice) : null,
      discount: row.discount !== undefined && row.discount !== null ? Number(row.discount) : null,
      vat: row.vat !== undefined && row.vat !== null ? Number(row.vat) : null,
      lineTotal: row.lineTotal !== undefined && row.lineTotal !== null ? Number(row.lineTotal) : null,
      debtIncrease: row.debtIncrease !== undefined && row.debtIncrease !== null ? Number(row.debtIncrease) : null,
      debtDecrease: row.debtDecrease !== undefined && row.debtDecrease !== null ? Number(row.debtDecrease) : null,
      displayAmount: row.displayAmount !== undefined && row.displayAmount !== null ? Number(row.displayAmount) : null,
      paidAmount: row.paidAmount !== undefined && row.paidAmount !== null ? Number(row.paidAmount) : null,
      runningBalanceAfter: row.runningBalanceAfter !== undefined && row.runningBalanceAfter !== null ? Number(row.runningBalanceAfter) : null,
      note: row.note || ''
    }))
  };
}

/**
 * Build print payload for Customer Debt Summary (baocaocongno.xlsx)
 */
export function buildDebtSummaryPayload(report: CustomerDebtSummaryReport): any {
  const fromDateStr = formatDate(report.fromDate);
  const toDateStr = formatDate(report.toDate);
  const summary = report.summary || {
    totalOpening: 0,
    totalIncrease: 0,
    totalPaid: 0,
    totalReduction: 0,
    totalDecrease: 0,
    totalClosing: 0
  };

  return {
    fromDate: fromDateStr,
    toDate: toDateStr,
    dateRangeText: `Từ ngày: ${fromDateStr}    Đến ngày: ${toDateStr}`,
    customers: (report.customers || []).map((c) => ({
      id: c.id,
      code: c.code,
      name: c.name,
      phone: c.phone,
      address: c.address,
      openingBalance: clampNumber(c.openingBalance ?? c.openingDebt),
      salesIncrease: clampNumber(c.salesIncrease ?? c.periodSales),
      debtDecrease: clampNumber(c.debtDecrease ?? c.periodPaid),
      closingBalance: clampNumber(c.closingBalance ?? c.closingDebt)
    })),
    summary: {
      totalOpening: clampNumber(summary.totalOpening),
      totalIncrease: clampNumber(summary.totalIncrease),
      totalDecrease: clampNumber(summary.totalDecrease),
      totalClosing: clampNumber(summary.totalClosing)
    },
    amountText: `Số tiền viết bằng chữ: ${amountToVietnameseWords(summary.totalClosing || 0)}`
  };
}
