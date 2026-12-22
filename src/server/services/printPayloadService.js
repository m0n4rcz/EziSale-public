import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { roundQty, roundMoney, formatQty, formatMoney, multiplyQtyPrice, sumQty, roundPercent } from '../store/precision.js';
import { simplifyDebtDescription } from '../store/posDocuments.js';

export const EXCEL_PRINT_WORK_DIR = path.join(tmpdir(), 'banhang-excel-print');
export const EXCEL_PRINT_TEMP_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours TTL for generated PDF/temp files

const TEMPLATE_ROOT = path.resolve(process.cwd(), 'Template');
const TABLE_COLUMNS = Object.freeze([
  'STT',
  'T\u00ean H\u00e0ng',
  'Ghi ch\u00fa',
  '\u0110VT',
  'SL',
  '\u0110\u01a1n gi\u00e1',
  'CK',
  'T.Ti\u1ec1n'
]);
const RETURN_SECTION_TITLE = 'H\u00c0NG TR\u1ea2';
const RETURN_SECTION_TOTAL = 'C\u1ed8NG H\u00c0NG TR\u1ea2';
const EXCHANGE_SECTION_TITLE = 'H\u00c0NG \u0110\u1ed4I';
const EXCHANGE_SECTION_TOTAL = 'C\u1ed8NG H\u00c0NG \u0110\u1ed4I';

export const POS_PRINT_TEMPLATES = Object.freeze({
  sales: 'phieugiaohang.xlsx',
  return: 'Phieu_Tra_Hang.xlsx',
  receipt: 'phieuthu.xlsx',
  quote: 'phieubaogia.xlsx',
  history: 'lichsu.xlsx',
  debtStatement: 'bangkecongnonew.xlsx',
  debtSummary: 'baocaocongno.xlsx'
});

function createPrintError(code, message, cause) {
  const error = new Error(message);
  error.code = code;
  if (cause) {
    error.cause = cause;
  }
  return error;
}

function clampNumber(value) {
  return Math.max(0, Number(value) || 0);
}

function normalizeSignedNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function roundQuantity(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  const rounded = Math.round((num + Number.EPSILON) * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function getVnDateParts(dateObj) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: 'numeric',
    month: 'numeric',
    year: 'numeric'
  }).formatToParts(dateObj);
  const get = (type) => parseInt(parts.find((p) => p.type === type)?.value || '0', 10);
  return { day: get('day'), month: get('month'), year: get('year') };
}

function formatDate(value) {
  if (!value) {
    return new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();
    const bareIso = trimmed.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);
    if (bareIso) {
      return `${String(bareIso[3]).padStart(2, '0')}/${String(bareIso[2]).padStart(2, '0')}/${bareIso[1]}`;
    }
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return String(value);
  }

  return new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }).format(date);
}

export function parseDateComponents(value) {
  if (!value) {
    return getVnDateParts(new Date());
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();
    // Bare date format without timestamp: YYYY-MM-DD or YYYY/MM/DD
    const bareIsoMatch = trimmed.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);
    if (bareIsoMatch) {
      return {
        year: parseInt(bareIsoMatch[1], 10),
        month: parseInt(bareIsoMatch[2], 10),
        day: parseInt(bareIsoMatch[3], 10)
      };
    }
    // Vietnamese format: DD/MM/YYYY or DD-MM-YYYY
    const viMatch = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
    if (viMatch) {
      return {
        day: parseInt(viMatch[1], 10),
        month: parseInt(viMatch[2], 10),
        year: parseInt(viMatch[3], 10)
      };
    }
  }

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return getVnDateParts(value);
  }

  const d = new Date(value);
  if (!Number.isNaN(d.getTime())) {
    return getVnDateParts(d);
  }

  return getVnDateParts(new Date());
}

export function formatVietnameseSignDate(value) {
  const { day, month, year } = parseDateComponents(value);
  return `Ngày ${day} tháng ${month} năm ${year}`;
}

export function decodeUnicodeEscapes(value) {
  if (typeof value === 'string') {
    if (/\\u[0-9a-fA-F]{4}/.test(value)) {
      try {
        return value.replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) =>
          String.fromCharCode(parseInt(hex, 16))
        );
      } catch {
        return value;
      }
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(decodeUnicodeEscapes);
  }
  if (value !== null && typeof value === 'object') {
    const res = {};
    for (const [k, v] of Object.entries(value)) {
      res[k] = decodeUnicodeEscapes(v);
    }
    return res;
  }
  return value;
}

function totalFromLines(lines) {
  return lines.reduce(
    (sum, item) =>
      sum +
      clampNumber(
        item.lineTotal ??
          item.total ??
          multiplyQtyPrice(item.quantity, item.unitPrice ?? item.price)
      ),
    0
  );
}

function lineDiscountAmount(item) {
  const quantity = clampNumber(item.quantity);
  const basePrice = clampNumber(item.basePrice ?? item.price);
  const price = clampNumber(item.price);
  return Math.max(0, multiplyQtyPrice(quantity, basePrice - price));
}

function readThreeDigits(value) {
  const digits = [
    'kh\u00f4ng',
    'm\u1ed9t',
    'hai',
    'ba',
    'b\u1ed1n',
    'n\u0103m',
    's\u00e1u',
    'b\u1ea3y',
    't\u00e1m',
    'ch\u00edn'
  ];
  const hundreds = Math.floor(value / 100);
  const tens = Math.floor((value % 100) / 10);
  const units = value % 10;
  const parts = [];

  if (hundreds > 0) {
    parts.push(digits[hundreds], 'tr\u0103m');
  }

  if (tens > 1) {
    parts.push(digits[tens], 'm\u01b0\u01a1i');
    if (units === 1) {
      parts.push('m\u1ed1t');
    } else if (units === 5) {
      parts.push('l\u0103m');
    } else if (units > 0) {
      parts.push(digits[units]);
    }
  } else if (tens === 1) {
    parts.push('m\u01b0\u1eddi');
    if (units === 5) {
      parts.push('l\u0103m');
    } else if (units > 0) {
      parts.push(digits[units]);
    }
  } else if (units > 0) {
    if (hundreds > 0) {
      parts.push('l\u1ebb');
    }
    parts.push(units === 5 && hundreds > 0 ? 'n\u0103m' : digits[units]);
  }

  return parts.join(' ').trim();
}

export function amountToVietnameseWords(amount) {
  const normalized = Math.round(clampNumber(amount));
  if (normalized === 0) {
    return 'Kh\u00f4ng \u0111\u1ed3ng';
  }

  const groups = ['', ' ngh\u00ecn', ' tri\u1ec7u', ' t\u1ef7', ' ngh\u00ecn t\u1ef7', ' tri\u1ec7u t\u1ef7'];
  const parts = [];
  let remaining = normalized;
  let groupIndex = 0;

  while (remaining > 0) {
    const groupValue = remaining % 1000;
    if (groupValue > 0) {
      parts.unshift(`${readThreeDigits(groupValue)}${groups[groupIndex] ?? ''}`);
    }
    remaining = Math.floor(remaining / 1000);
    groupIndex += 1;
  }

  const text = parts.join(' ').trim();
  return `${text.charAt(0).toUpperCase()}${text.slice(1)} \u0111\u1ed3ng`;
}

export function getPosPrintTemplateName(document) {
  if (document?.kind === 'return') {
    return POS_PRINT_TEMPLATES.return;
  }

  if (document?.kind === 'quote' || document?.status === 'draft' || document?.businessKind === 'quote') {
    return POS_PRINT_TEMPLATES.quote;
  }

  return POS_PRINT_TEMPLATES.sales;
}

function buildTemplatePath(templateName) {
  return path.join(TEMPLATE_ROOT, templateName);
}

function getPrintLinePricing(item) {
  const quantity = clampNumber(item.quantity);
  const basePrice = clampNumber(item.basePrice && item.basePrice > 0 ? item.basePrice : item.price);
  const salePrice = clampNumber(item.price ?? basePrice);
  const discountType = item.discountType ?? 'amount';
  const discountValue = clampNumber(item.discountValue);

  let discountText = '';
  let discountRate = 0;
  let resolvedDiscountType = 'none';

  if (discountType === 'percent' && discountValue > 0) {
    resolvedDiscountType = 'percent';
    const cleanDiscountValue = roundPercent(discountValue);
    discountRate = cleanDiscountValue;
    const formatted = Number.isInteger(cleanDiscountValue)
      ? String(cleanDiscountValue)
      : formatQty(cleanDiscountValue, { useDot: true });
    discountText = `${formatted}%`;
  } else if (discountType === 'amount' && discountValue > 0) {
    resolvedDiscountType = 'amount';
    const cleanDiscountValue = roundPercent(discountValue);
    discountRate = cleanDiscountValue;
    discountText = `${discountValue.toLocaleString('vi-VN')}`;
  } else if (item.discountAmount && clampNumber(item.discountAmount) > 0) {
    resolvedDiscountType = 'amount';
    discountRate = clampNumber(item.discountAmount);
    discountText = `${discountRate.toLocaleString('vi-VN')}`;
  } else if (basePrice > salePrice) {
    resolvedDiscountType = 'amount';
    discountRate = basePrice - salePrice;
    discountText = `${discountRate.toLocaleString('vi-VN')}`;
  }

  const discountAmount = Math.max(0, multiplyQtyPrice(quantity, basePrice - salePrice));
  const lineTotal = item.total !== undefined ? roundMoney(item.total) : multiplyQtyPrice(quantity, salePrice);

  return {
    unitPrice: basePrice,
    discountType: resolvedDiscountType,
    discountRate,
    discountText,
    discountAmount,
    lineTotal
  };
}

function buildPrintLines(document) {
  return (document.items ?? [])
    .filter((item) => clampNumber(item.quantity) > 0)
    .map((item, index) => {
      const quantity = roundQty(clampNumber(item.quantity));
      const pricing = getPrintLinePricing(item);
      return {
        index: index + 1,
        productName: item.name ?? item.code ?? '',
        note: item.note ?? '',
        unit: item.unit ?? '',
        quantity,
        unitPrice: pricing.unitPrice,
        discountType: pricing.discountType,
        discountRate: pricing.discountRate,
        discountText: pricing.discountText,
        discountAmount: pricing.discountAmount,
        lineTotal: pricing.lineTotal,
        lineKind: item.lineKind
      };
    });
}

function buildReturnPrintSections(lines) {
  const returnLines = lines.filter((line) => line.lineKind !== 'exchange');
  const exchangeLines = lines.filter((line) => line.lineKind === 'exchange');

  return [
    {
      title: RETURN_SECTION_TITLE,
      totalLabel: RETURN_SECTION_TOTAL,
      visible: returnLines.length > 0,
      lines: returnLines,
      linesTotal: totalFromLines(returnLines)
    },
    {
      title: EXCHANGE_SECTION_TITLE,
      totalLabel: EXCHANGE_SECTION_TOTAL,
      visible: exchangeLines.length > 0,
      lines: exchangeLines,
      linesTotal: totalFromLines(exchangeLines)
    }
  ];
}

export function buildPosPrintPayload(document) {
  const templateName = getPosPrintTemplateName(document);
  const templatePath = buildTemplatePath(templateName);
  const lines = buildPrintLines(document);

  if (lines.length === 0) {
    throw createPrintError('DOCUMENT_ITEMS_REQUIRED', 'Document must have at least one positive-quantity line before printing.');
  }

  const partner = document.customer ?? {};
  const sections = document.kind === 'return' ? buildReturnPrintSections(lines) : [];
  const returnValue =
    document.kind === 'return'
      ? (sections[0]?.linesTotal ?? 0)
      : totalFromLines(lines);
  const exchangeValue =
    document.kind === 'return'
      ? (sections[1]?.linesTotal ?? 0)
      : 0;
  const linesTotal =
    document.kind === 'return'
      ? returnValue - exchangeValue
      : totalFromLines(lines);
  const documentDiscount = clampNumber(document.discount) + (document.kind === 'return' ? clampNumber(document.fee) : 0);
  const returnBalance = linesTotal - documentDiscount;
  const difference = document.kind === 'return' ? returnBalance : linesTotal - documentDiscount;
  const customerPayable =
    document.kind === 'return'
      ? (returnBalance < 0 ? Math.abs(returnBalance) : 0)
      : Math.max(0, linesTotal - documentDiscount);
  const grandTotal =
    document.kind === 'return'
      ? Math.abs(returnBalance)
      : Math.max(0, linesTotal - documentDiscount);
  
  const paidAmount =
    document.kind === 'return'
      ? (returnBalance > 0
          ? clampNumber(document.refundAmount !== undefined ? document.refundAmount : document.paidAmount)
          : clampNumber(
              document.extraPaidAmount !== undefined
                ? document.extraPaidAmount
                : document.receivedAmount !== undefined
                  ? Math.max(0, clampNumber(document.receivedAmount) - clampNumber(document.changeAmount))
                  : document.paidAmount
            ))
      : (document.receivedAmount !== undefined && document.receivedAmount !== null
          ? Math.max(0, clampNumber(document.receivedAmount) - clampNumber(document.changeAmount))
          : clampNumber(document.paidAmount));
  const orderDepositAmount = clampNumber(document.orderDepositAmount);
  const previousBalance = normalizeSignedNumber(
    document.previousNetBalance ??
    (document.previousCredit ? (document.previousDebt ?? document.previousBalance ?? 0) - document.previousCredit : undefined) ??
    document.previousDebt ??
    document.previousBalance ??
    (document.status === 'draft'
      ? (partner?.netBalance !== undefined ? partner.netBalance : ((partner?.debt || 0) - (partner?.credit || partner?.availableCredit || 0)))
      : 0)
  );

  let remainingBalance = 0;
  let amountInWordsValue = 0;
  
  if (document.kind === 'return') {
    if (document.debtAfter !== undefined && document.debtAfter !== null) {
      remainingBalance = clampNumber(document.debtAfter) - clampNumber(document.creditAfter);
    } else if (document.netBalanceAfter !== undefined && document.netBalanceAfter !== null) {
      remainingBalance = normalizeSignedNumber(document.netBalanceAfter);
    } else if (returnBalance > 0) {
      remainingBalance = (previousBalance - returnBalance) + paidAmount;
    } else {
      const extraDue = Math.abs(returnBalance);
      const extraDebt = extraDue - paidAmount;
      remainingBalance = previousBalance + extraDebt;
    }
    amountInWordsValue = Math.abs(returnBalance);
  } else {
    if (document.netBalanceAfter !== undefined && document.netBalanceAfter !== null) {
      remainingBalance = normalizeSignedNumber(document.netBalanceAfter);
    } else if (document.debtAfter !== undefined && document.debtAfter !== null) {
      remainingBalance = clampNumber(document.debtAfter) - clampNumber(document.creditAfter);
    } else {
      remainingBalance = previousBalance + grandTotal - (paidAmount + orderDepositAmount);
    }
    amountInWordsValue = grandTotal;
  }

  const amountTextLabel = document.kind === 'return' ? 'Vi\u1ebft b\u1eb1ng ch\u1eef (ch\u00eanh l\u1ec7ch):' : 'Vi\u1ebft b\u1eb1ng ch\u1eef:';

  return {
    kind: 'standard',
    businessKind: document.kind,
    templateName,
    templatePath,
    documentCode: document.code ?? document.id,
    date: formatDate(document.invoiceDate ?? document.completedAt ?? document.createdAt),
    tableColumns: TABLE_COLUMNS,
    header: {
      customerName: partner.name ?? '',
      address: partner.address ?? '',
      phone: partner.phone ?? '',
      documentNote: document.note ?? '',
      note: document.note ?? ''
    },
    documentNote: document.note ?? '',
    note: document.note ?? '',
    lines,
    sections,
    totalQuantity: sumQty(lines),
    summary: {
      totalLabel: 'C\u1ed8NG',
      totalQuantity: sumQty(lines),
      linesTotal,
      returnValue,
      exchangeValue,
      difference,
      customerPayable,
      previousBalance,
      discountAmount: documentDiscount,
      grandTotal,
      orderDepositAmount,
      paidAmount,
      remainingBalance,
      netBalanceAfter: remainingBalance,
      amountInWords: amountToVietnameseWords(amountInWordsValue),
      amountText: `${amountTextLabel} ${amountToVietnameseWords(amountInWordsValue)}`
    }
  };
}

export const buildPosDocumentPrintPayload = buildPosPrintPayload;

export function buildPaymentReceiptPayload(receipt) {
  const templateName = POS_PRINT_TEMPLATES.receipt;
  const paymentAmount = clampNumber(receipt.paymentAmount ?? receipt.paidAmount ?? receipt.amount);
  const partner = receipt.customer ?? {};
  const debtBefore = Math.max(0, clampNumber(
    receipt.debtBefore ?? receipt.previousBalance ?? partner.receivableDebt ?? partner.debt ?? 0
  ));
  const debtAfter = Math.max(0, clampNumber(
    receipt.debtAfter ?? receipt.remainingAmount ?? receipt.netBalanceAfter ?? (debtBefore - paymentAmount)
  ));
  const creditBefore = Math.max(0, clampNumber(
    receipt.creditBefore ?? receipt.previousCredit ?? partner.availableCredit ?? partner.credit ?? 0
  ));
  const creditDeposited = Math.max(0, clampNumber(
    receipt.creditDeposited ?? (paymentAmount - debtBefore)
  ));
  const creditAfter = Math.max(0, clampNumber(
    receipt.creditAfter ?? (creditBefore + creditDeposited)
  ));
  const netBalanceAfter = normalizeSignedNumber(receipt.netBalanceAfter ?? (debtAfter - creditAfter));

  if (paymentAmount <= 0) {
    throw createPrintError('RECEIPT_AMOUNT_REQUIRED', 'Payment receipt amount must be greater than zero before printing.');
  }

  return {
    kind: 'receipt',
    templateName,
    templatePath: buildTemplatePath(templateName),
    receiptCode: receipt.code ?? receipt.documentCode ?? receipt.id,
    date: formatDate(receipt.createdAt),
    header: {
      customerName: partner.name ?? '',
      address: partner.address ?? '',
      phone: partner.phone ?? ''
    },
    summary: {
      debtBefore,
      creditBefore,
      paymentAmount,
      debtAfter,
      creditDeposited,
      creditAfter,
      previousBalance: debtBefore,
      transactionLabel: 'Thu ti\u1ec1n',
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
    netBalanceAfter
  };
}

export async function cleanupExpiredPrintTempFiles(
  workDir = EXCEL_PRINT_WORK_DIR,
  ttlMs = EXCEL_PRINT_TEMP_TTL_MS
) {
  let cleanedCount = 0;
  try {
    const targetDir = path.resolve(workDir);
    const systemTemp = path.resolve(tmpdir());

    // Safety constraint: Target directory must be strictly inside system temp directory
    // and cannot be the root system temp directory itself
    if (
      !targetDir.startsWith(systemTemp + path.sep) ||
      targetDir === systemTemp
    ) {
      return { cleanedCount: 0 };
    }

    // Safety constraint: Target directory name must relate to banhang or print
    const dirBase = path.basename(targetDir).toLowerCase();
    if (!dirBase.includes('banhang') && !dirBase.includes('print')) {
      return { cleanedCount: 0 };
    }

    if (!existsSync(targetDir)) {
      return { cleanedCount: 0 };
    }

    const entries = await readdir(targetDir, { withFileTypes: true });
    const now = Date.now();
    const allowedExtensions = new Set(['.pdf', '.json', '.pid', '.xlsx']);

    for (const entry of entries) {
      // Safety: Only delete files, never directories or symlinks
      if (!entry.isFile()) {
        continue;
      }

      const ext = path.extname(entry.name).toLowerCase();
      if (!allowedExtensions.has(ext)) {
        continue;
      }

      const filePath = path.join(targetDir, entry.name);
      try {
        const fileStat = await stat(filePath);
        const fileAge = now - fileStat.mtimeMs;
        if (fileAge > ttlMs) {
          await rm(filePath, { force: true });
          cleanedCount += 1;
        }
      } catch {
        // Silently ignore individual file errors (e.g. file is locked or already deleted)
      }
    }
  } catch {
    // Safety: Cleanup failure must NEVER fail print or share operation
  }
  return { cleanedCount };
}

async function runExcelPayload(payload) {
  void payload;
  const error = createPrintError(
    'LEGACY_PRINT_REMOVED',
    'Luồng in Excel COM đã được gỡ bỏ. Vui lòng dùng luồng in HTML của ứng dụng.'
  );
  error.statusCode = 410;
  throw error;
}

export async function printPosDocument(document) {
  return runExcelPayload(buildPosPrintPayload(document));
}

export async function printPaymentReceipt(receipt) {
  return runExcelPayload(buildPaymentReceiptPayload(receipt));
}

async function createExcelWorkbookBuffer(payload) {
  const workDir = EXCEL_PRINT_WORK_DIR;
  await mkdir(workDir, { recursive: true });
  const outputPath = path.join(workDir, `${randomUUID()}-${payload.templateName}`);

  try {
    await runExcelPayload({
      ...payload,
      outputPath
    });
    return await readFile(outputPath);
  } finally {
    await rm(outputPath, { force: true }).catch(() => {});
  }
}

export async function createPosDocumentWorkbookBuffer(document) {
  return createExcelWorkbookBuffer(buildPosPrintPayload(document));
}

export async function createPaymentReceiptWorkbookBuffer(receipt) {
  return createExcelWorkbookBuffer(buildPaymentReceiptPayload(receipt));
}

async function createPdfBuffer(payload) {
  const workDir = EXCEL_PRINT_WORK_DIR;
  await mkdir(workDir, { recursive: true });
  const pdfOutputPath = path.join(workDir, `${randomUUID()}-${payload.templateName.replace('.xlsx', '.pdf')}`);

  try {
    await runExcelPayload({
      ...payload,
      pdfOutputPath
    });
    return await readFile(pdfOutputPath);
  } finally {
    await rm(pdfOutputPath, { force: true }).catch(() => {});
  }
}

export async function createPosDocumentPdfBuffer(document) {
  return createPdfBuffer(buildPosPrintPayload(document));
}

export async function createPaymentReceiptPdfBuffer(receipt) {
  return createPdfBuffer(buildPaymentReceiptPayload(receipt));
}

export function buildCustomerHistoryPrintPayload(customer, lines, options = {}) {
  const templateName = POS_PRINT_TEMPLATES.history;
  
  if (!lines || lines.length === 0) {
    throw createPrintError('DOCUMENT_ITEMS_REQUIRED', 'Customer has no purchase history to print.');
  }

  const printLines = lines.map((line) => {
    const rawQuantity = line.quantity !== undefined && line.quantity !== null && line.quantity !== ''
      ? Number(line.quantity)
      : 0;
    const quantity = Number.isFinite(rawQuantity) ? roundQty(Math.abs(rawQuantity)) : 0;
    const unitPrice = clampNumber(line.unitPrice ?? line.price);
    const discountAmount = clampNumber(line.discountAmount);
    const rawLineTotal = line.lineTotal !== undefined && line.lineTotal !== null && line.lineTotal !== ''
      ? Number(line.lineTotal)
      : multiplyQtyPrice(quantity, unitPrice) - discountAmount;
    const isReturn = Boolean(
      line.isReturn ||
      line.lineKind === 'return' ||
      (typeof line.productName === 'string' && line.productName.startsWith('[Trả hàng]')) ||
      (typeof line.name === 'string' && line.name.startsWith('[Trả hàng]'))
    );
    const absLineTotal = Number.isFinite(rawLineTotal) ? clampNumber(Math.abs(rawLineTotal)) : 0;

    return {
      productName: line.productName ?? line.name ?? '',
      note: formatDate(line.invoiceDate) ?? '', 
      unit: line.unit ?? '',
      quantity,
      unitPrice,
      discountAmount,
      absLineTotal,
      isReturn
    };
  });

  const salesLines = printLines.filter((l) => !l.isReturn);
  const returnLines = printLines.filter((l) => l.isReturn);
  const salesTotal = salesLines.reduce((sum, l) => sum + l.absLineTotal, 0);
  const returnTotal = returnLines.reduce((sum, l) => sum + l.absLineTotal, 0);

  const filter = options.filter || (returnLines.length === 0 ? 'sales' : (salesLines.length === 0 ? 'return' : 'all'));

  let totalLabel = 'MUA RÒNG';
  let linesTotal = salesTotal - returnTotal;
  let candidateLines = printLines;

  if (filter === 'sales') {
    totalLabel = 'CỘNG';
    linesTotal = salesTotal;
    candidateLines = salesLines;
  } else if (filter === 'return') {
    totalLabel = 'TỔNG HÀNG TRẢ';
    linesTotal = returnTotal;
    candidateLines = returnLines;
  } else {
    totalLabel = 'MUA RÒNG';
    linesTotal = salesTotal - returnTotal;
    candidateLines = printLines;
  }

  const finalLines = candidateLines.map((line, index) => {
    const lineTotal = (filter === 'all' && line.isReturn) ? -line.absLineTotal : line.absLineTotal;
    return {
      index: index + 1,
      productName: line.productName,
      note: line.note,
      unit: line.unit,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      discountAmount: line.discountAmount,
      lineTotal,
      isReturn: line.isReturn
    };
  });

  const isNegative = linesTotal < 0;
  const absTotal = Math.abs(linesTotal);
  const words = amountToVietnameseWords(absTotal);
  const amountInWords = isNegative ? `Âm ${words.toLowerCase()}` : words;

  return {
    kind: 'history',
    businessKind: 'history',
    templateName,
    templatePath: buildTemplatePath(templateName),
    date: formatDate(new Date()),
    tableColumns: TABLE_COLUMNS,
    header: {
      customerName: customer.name ?? '',
      address: customer.address ?? '',
      phone: customer.phone ?? ''
    },
    lines: finalLines,
    summary: {
      totalLabel,
      linesTotal,
      amountInWords,
      amountText: `Viết bằng chữ: ${amountInWords}`
    }
  };
}

export async function createCustomerHistoryWorkbookBuffer(customer, lines, options = {}) {
  return createExcelWorkbookBuffer(buildCustomerHistoryPrintPayload(customer, lines, options));
}

export async function createCustomerHistoryPdfBuffer(customer, lines, options = {}) {
  const payload = buildCustomerHistoryPrintPayload(customer, lines, options);
  return createPdfBuffer(payload);
}

export async function printCustomerHistory(customer, lines, options = {}) {
  return runExcelPayload(buildCustomerHistoryPrintPayload(customer, lines, options));
}

async function generateAndCopyPdf(payload) {
  const workDir = EXCEL_PRINT_WORK_DIR;
  await mkdir(workDir, { recursive: true });
  cleanupExpiredPrintTempFiles(workDir, EXCEL_PRINT_TEMP_TTL_MS).catch(() => {});
  const pdfOutputPath = path.join(workDir, `${randomUUID()}-${payload.templateName.replace('.xlsx', '.pdf')}`);

  await runExcelPayload({
    ...payload,
    pdfOutputPath
  });

  return { ok: true, phone: payload.header?.phone ?? '' };
}

export async function shareZaloPosDocument(document) {
  return generateAndCopyPdf(buildPosPrintPayload(document));
}

export async function shareZaloPaymentReceipt(receipt) {
  return generateAndCopyPdf(buildPaymentReceiptPayload(receipt));
}

export async function shareZaloCustomerHistory(customer, lines, options = {}) {
  return generateAndCopyPdf(buildCustomerHistoryPrintPayload(customer, lines, options));
}

export const EXCEL_PREVIEW_WORK_DIR = path.resolve(process.cwd(), '.runtime-data', 'tmp', 'print-preview');
export const EXCEL_PREVIEW_TEMP_TTL_MS = 30 * 60 * 1000; // 30 minutes TTL for preview files

const activePreviewSessions = new Map();

export async function cleanupExpiredPreviewFiles(ttlMs = EXCEL_PREVIEW_TEMP_TTL_MS) {
  try {
    if (!existsSync(EXCEL_PREVIEW_WORK_DIR)) {
      return { cleanedCount: 0 };
    }
    const now = Date.now();
    let cleanedCount = 0;
    const entries = await readdir(EXCEL_PREVIEW_WORK_DIR, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const filePath = path.join(EXCEL_PREVIEW_WORK_DIR, entry.name);
      try {
        const fileStat = await stat(filePath);
        if (now - fileStat.mtimeMs >= ttlMs) {
          await rm(filePath, { force: true });
          cleanedCount++;
        }
      } catch {}
    }
    for (const [id, session] of activePreviewSessions.entries()) {
      if (now - session.createdAt >= ttlMs) {
        activePreviewSessions.delete(id);
      }
    }
    return { cleanedCount };
  } catch {
    return { cleanedCount: 0 };
  }
}

export async function createPosDocumentPreview(document) {
  await mkdir(EXCEL_PREVIEW_WORK_DIR, { recursive: true });
  cleanupExpiredPreviewFiles().catch(() => {});

  const previewId = randomUUID();
  const pdfOutputPath = path.join(EXCEL_PREVIEW_WORK_DIR, `${previewId}.pdf`);
  const saveWorkbookPath = path.join(EXCEL_PREVIEW_WORK_DIR, `${previewId}.xlsx`);

  const payload = buildPosPrintPayload(document);

  await runExcelPayload({
    ...payload,
    pdfOutputPath,
    saveWorkbookPath
  });

  const pdfBuffer = await readFile(pdfOutputPath);
  const title = document.kind === 'return' 
    ? `Phiếu trả hàng ${document.code ?? ''}`.trim()
    : `Hóa đơn bán hàng ${document.code ?? ''}`.trim();

  activePreviewSessions.set(previewId, {
    previewId,
    documentType: document.kind === 'return' ? 'return' : 'sales',
    templateName: payload.templateName,
    title,
    pdfPath: pdfOutputPath,
    workbookPath: saveWorkbookPath,
    createdAt: Date.now()
  });

  return {
    ok: true,
    previewId,
    pdfPath: pdfOutputPath,
    workbookPath: saveWorkbookPath,
    pdfBuffer,
    title
  };
}

export async function createPaymentReceiptPreview(receipt) {
  await mkdir(EXCEL_PREVIEW_WORK_DIR, { recursive: true });
  cleanupExpiredPreviewFiles().catch(() => {});

  const previewId = randomUUID();
  const pdfOutputPath = path.join(EXCEL_PREVIEW_WORK_DIR, `${previewId}.pdf`);
  const saveWorkbookPath = path.join(EXCEL_PREVIEW_WORK_DIR, `${previewId}.xlsx`);

  const payload = buildPaymentReceiptPayload(receipt);

  await runExcelPayload({
    ...payload,
    pdfOutputPath,
    saveWorkbookPath
  });

  const pdfBuffer = await readFile(pdfOutputPath);
  const title = `Phiếu thu ${receipt.code ?? ''}`.trim();

  activePreviewSessions.set(previewId, {
    previewId,
    documentType: 'receipt',
    templateName: payload.templateName,
    title,
    pdfPath: pdfOutputPath,
    workbookPath: saveWorkbookPath,
    createdAt: Date.now()
  });

  return {
    ok: true,
    previewId,
    pdfPath: pdfOutputPath,
    workbookPath: saveWorkbookPath,
    pdfBuffer,
    title
  };
}

export async function createCustomerHistoryPreview(customer, lines, options = {}) {
  await mkdir(EXCEL_PREVIEW_WORK_DIR, { recursive: true });
  cleanupExpiredPreviewFiles().catch(() => {});

  const previewId = randomUUID();
  const pdfOutputPath = path.join(EXCEL_PREVIEW_WORK_DIR, `${previewId}.pdf`);
  const saveWorkbookPath = path.join(EXCEL_PREVIEW_WORK_DIR, `${previewId}.xlsx`);

  const payload = buildCustomerHistoryPrintPayload(customer, lines, options);

  const execResult = await runExcelPayload({
    ...payload,
    pdfOutputPath,
    saveWorkbookPath
  });

  const pdfBuffer = await readFile(pdfOutputPath);
  const title = `Lịch sử khách hàng - ${customer.name ?? ''}`.trim();

  activePreviewSessions.set(previewId, {
    previewId,
    customer,
    lines,
    options,
    documentType: 'history',
    templateName: payload.templateName,
    title,
    pdfPath: pdfOutputPath,
    workbookPath: saveWorkbookPath,
    createdAt: Date.now()
  });

  return {
    ok: true,
    previewId,
    pdfPath: pdfOutputPath,
    workbookPath: saveWorkbookPath,
    pdfBuffer,
    title,
    excelPid: execResult?.excelPid ?? null
  };
}

const PREVIEW_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function resolveSafePreviewFilePath(previewId, extension) {
  const id = String(previewId ?? '').trim();
  if (!PREVIEW_ID_PATTERN.test(id)) {
    const err = createPrintError('INVALID_PREVIEW_ID', 'Mã bản xem trước không hợp lệ.');
    err.statusCode = 400;
    throw err;
  }
  const baseDir = path.resolve(EXCEL_PREVIEW_WORK_DIR);
  const resolved = path.resolve(baseDir, `${id}.${extension}`);
  if (!resolved.startsWith(baseDir + path.sep)) {
    const err = createPrintError('INVALID_PREVIEW_ID', 'Đường dẫn bản xem trước không hợp lệ.');
    err.statusCode = 400;
    throw err;
  }
  return resolved;
}

export async function getPreviewPdf(previewId) {
  const safePdfPath = resolveSafePreviewFilePath(previewId, 'pdf');
  const session = activePreviewSessions.get(previewId);
  const pdfPath = session?.pdfPath && path.resolve(session.pdfPath).startsWith(path.resolve(EXCEL_PREVIEW_WORK_DIR) + path.sep)
    ? session.pdfPath
    : safePdfPath;
  if (!existsSync(pdfPath)) {
    throw createPrintError('PREVIEW_NOT_FOUND', 'Preview file not found or expired.');
  }
  return await readFile(pdfPath);
}

export async function printPreview(previewId) {
  const safeWorkbookPath = resolveSafePreviewFilePath(previewId, 'xlsx');
  const safePdfPath = resolveSafePreviewFilePath(previewId, 'pdf');
  const session = activePreviewSessions.get(previewId);
  const baseDir = path.resolve(EXCEL_PREVIEW_WORK_DIR) + path.sep;
  const workbookPath = session?.workbookPath && path.resolve(session.workbookPath).startsWith(baseDir)
    ? session.workbookPath
    : safeWorkbookPath;
  const pdfPath = session?.pdfPath && path.resolve(session.pdfPath).startsWith(baseDir)
    ? session.pdfPath
    : safePdfPath;

  try {
    if (existsSync(workbookPath)) {
      await runExcelPayload({
        printExistingWorkbookPath: workbookPath,
        templateName: session?.templateName,
        documentType: session?.documentType,
        kind: session?.documentType
      });
    } else if (session?.customer && session?.lines) {
      await printCustomerHistory(session.customer, session.lines, session.options);
    } else {
      throw createPrintError('PREVIEW_EXPIRED', 'Bản xem trước đã hết hạn hoặc không tìm thấy.');
    }

    return { ok: true, printed: true };
  } finally {
    activePreviewSessions.delete(previewId);
    await rm(workbookPath, { force: true }).catch(() => {});
    await rm(pdfPath, { force: true }).catch(() => {});
  }
}

export async function cancelPreview(previewId) {
  const safeWorkbookPath = resolveSafePreviewFilePath(previewId, 'xlsx');
  const safePdfPath = resolveSafePreviewFilePath(previewId, 'pdf');
  const session = activePreviewSessions.get(previewId);
  const baseDir = path.resolve(EXCEL_PREVIEW_WORK_DIR) + path.sep;
  const workbookPath = session?.workbookPath && path.resolve(session.workbookPath).startsWith(baseDir)
    ? session.workbookPath
    : safeWorkbookPath;
  const pdfPath = session?.pdfPath && path.resolve(session.pdfPath).startsWith(baseDir)
    ? session.pdfPath
    : safePdfPath;

  activePreviewSessions.delete(previewId);
  await rm(workbookPath, { force: true }).catch(() => {});
  await rm(pdfPath, { force: true }).catch(() => {});

  return { ok: true, cancelled: true };
}

export const getCustomerHistoryPreviewPdf = getPreviewPdf;
export const printCustomerHistoryPreview = printPreview;
export const cancelCustomerHistoryPreview = cancelPreview;

export function buildCustomerDebtStatementPayload(statement) {
  const templateName = POS_PRINT_TEMPLATES.debtStatement;
  const customer = statement.customer || {};
  const closingBalance = normalizeSignedNumber(statement.closingBalance);
  const openingBalance = normalizeSignedNumber(statement.openingBalance);
  const openingDebt = clampNumber(statement.openingDebt ?? openingBalance);
  const openingCredit = clampNumber(statement.openingCredit ?? -openingBalance);
  const closingDebt = clampNumber(statement.closingDebt ?? closingBalance);
  const closingCredit = clampNumber(statement.closingCredit ?? -closingBalance);
  const totalDebtIncrease = clampNumber(statement.totalDebtIncrease ?? statement.totalSales);
  const totalDebtDecrease = clampNumber(statement.totalDebtDecrease ?? statement.totalPaid);
  const fromDateStr = formatDate(statement.fromDate);
  const toDateStr = formatDate(statement.toDate);
  const signDateParts = parseDateComponents(statement.toDate);
  const signDateText = formatVietnameseSignDate(statement.toDate);

  return {
    kind: 'debtStatement',
    businessKind: 'debtStatement',
    templateName,
    templatePath: buildTemplatePath(templateName),
    fromDate: fromDateStr,
    toDate: toDateStr,
    toDateRaw: statement.toDate ?? '',
    signDateText,
    signDate: signDateParts,
    dateRangeText: `Từ ngày: ${fromDateStr}    Đến ngày: ${toDateStr}`,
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
    transactions: statement.transactions || [],
    rows: (statement.rows || []).map((row) => ({
      rowKind: row.rowKind || 'transaction',
      date: row.date || '',
      rawDate: row.rawDate || null,
      documentCode: row.documentCode || '',
      documentType: row.documentType || '',
      description: simplifyDebtDescription(row.description || ''),
      productCode: row.productCode || '',
      productName: row.productName || '',
      unit: row.unit || '',
      quantity: row.quantity !== undefined && row.quantity !== null ? Number(row.quantity) : null,
      unitPrice: row.unitPrice !== undefined && row.unitPrice !== null ? Number(row.unitPrice) : null,
      discount: row.discount !== undefined && row.discount !== null ? Number(row.discount) : null,
      vat: row.vat !== undefined && row.vat !== null ? Number(row.vat) : null,
      finalPrice: row.finalPrice !== undefined && row.finalPrice !== null ? Number(row.finalPrice) : null,
      lineTotal: row.lineTotal !== undefined && row.lineTotal !== null ? Number(row.lineTotal) : null,
      debtIncrease: row.debtIncrease !== undefined && row.debtIncrease !== null ? Number(row.debtIncrease) : null,
      debtDecrease: row.debtDecrease !== undefined && row.debtDecrease !== null ? Number(row.debtDecrease) : null,
      displayAmount: row.displayAmount !== undefined && row.displayAmount !== null ? Number(row.displayAmount) : null,
      paidAmount: row.paidAmount !== undefined && row.paidAmount !== null ? Number(row.paidAmount) : null,
      financialEffect: Number(row.financialEffect || 0),
      runningBalanceAfter: row.runningBalanceAfter !== undefined && row.runningBalanceAfter !== null ? Number(row.runningBalanceAfter) : null,
      note: simplifyDebtDescription(row.note || '')
    }))
  };
}

export function buildCustomerDebtSummaryPayload(summaryReport) {
  const templateName = POS_PRINT_TEMPLATES.debtSummary;
  const summary = summaryReport.summary || {
    totalOpening: 0,
    totalIncrease: 0,
    totalDecrease: 0,
    totalClosing: 0
  };
  const fromDateStr = formatDate(summaryReport.fromDate);
  const toDateStr = formatDate(summaryReport.toDate);

  return {
    kind: 'debtSummary',
    businessKind: 'debtSummary',
    templateName,
    templatePath: buildTemplatePath(templateName),
    fromDate: fromDateStr,
    toDate: toDateStr,
    dateRangeText: `Từ ngày: ${fromDateStr}    Đến ngày: ${toDateStr}`,
    customers: summaryReport.customers || [],
    amountText: `Số tiền viết bằng chữ: ${amountToVietnameseWords(summary.totalClosing || 0)}`,
    summary
  };
}

export async function createCustomerDebtStatementPreview(statement) {
  await mkdir(EXCEL_PREVIEW_WORK_DIR, { recursive: true });
  cleanupExpiredPreviewFiles().catch(() => {});

  const previewId = randomUUID();
  const pdfOutputPath = path.join(EXCEL_PREVIEW_WORK_DIR, `${previewId}.pdf`);
  const saveWorkbookPath = path.join(EXCEL_PREVIEW_WORK_DIR, `${previewId}.xlsx`);

  const payload = buildCustomerDebtStatementPayload(statement);

  await runExcelPayload({
    ...payload,
    pdfOutputPath,
    saveWorkbookPath
  });

  const pdfBuffer = await readFile(pdfOutputPath);
  const title = `Bảng kê công nợ - ${statement.customer?.name ?? ''}`.trim();

  activePreviewSessions.set(previewId, {
    previewId,
    documentType: 'debtStatement',
    templateName: payload.templateName,
    title,
    pdfPath: pdfOutputPath,
    workbookPath: saveWorkbookPath,
    createdAt: Date.now()
  });

  return {
    ok: true,
    previewId,
    pdfPath: pdfOutputPath,
    workbookPath: saveWorkbookPath,
    pdfBuffer,
    title
  };
}

export async function createCustomerDebtSummaryPreview(summaryReport) {
  await mkdir(EXCEL_PREVIEW_WORK_DIR, { recursive: true });
  cleanupExpiredPreviewFiles().catch(() => {});

  const previewId = randomUUID();
  const pdfOutputPath = path.join(EXCEL_PREVIEW_WORK_DIR, `${previewId}.pdf`);
  const saveWorkbookPath = path.join(EXCEL_PREVIEW_WORK_DIR, `${previewId}.xlsx`);

  const payload = buildCustomerDebtSummaryPayload(summaryReport);

  await runExcelPayload({
    ...payload,
    pdfOutputPath,
    saveWorkbookPath
  });

  const pdfBuffer = await readFile(pdfOutputPath);
  const title = 'Báo cáo tổng hợp công nợ';

  activePreviewSessions.set(previewId, {
    previewId,
    documentType: 'debtSummary',
    templateName: payload.templateName,
    title,
    pdfPath: pdfOutputPath,
    workbookPath: saveWorkbookPath,
    createdAt: Date.now()
  });

  return {
    ok: true,
    previewId,
    pdfPath: pdfOutputPath,
    workbookPath: saveWorkbookPath,
    pdfBuffer,
    title
  };
}

export async function printCustomerDebtStatement(statement) {
  return runExcelPayload(buildCustomerDebtStatementPayload(statement));
}

export async function printCustomerDebtSummary(summaryReport) {
  return runExcelPayload(buildCustomerDebtSummaryPayload(summaryReport));
}

export async function createCustomerDebtStatementPdfBuffer(statement) {
  return createPdfBuffer(buildCustomerDebtStatementPayload(statement));
}

export async function createCustomerDebtSummaryPdfBuffer(summaryReport) {
  return createPdfBuffer(buildCustomerDebtSummaryPayload(summaryReport));
}


