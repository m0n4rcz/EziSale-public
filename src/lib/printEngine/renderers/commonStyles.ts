import { PrintPageConfig, DEFAULT_PRINT_FONT_FAMILY } from '../types';

export function escapeHtml(str: any): string {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export { formatMoney, formatQty, roundPercent } from '../../precision';

export function sanitizeCssNumber(
  value: unknown,
  fallback = 0,
  options?: { min?: number; max?: number }
): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  let clamped = n;
  if (typeof options?.min === 'number' && clamped < options.min) clamped = options.min;
  if (typeof options?.max === 'number' && clamped > options.max) clamped = options.max;
  return clamped;
}

export function sanitizeCssAlign(
  value: unknown,
  fallback: 'left' | 'center' | 'right' = 'left'
): 'left' | 'center' | 'right' {
  return value === 'left' || value === 'center' || value === 'right' ? value : fallback;
}

export function sanitizePaperSize(
  value: unknown,
  fallback: 'A4' | 'A5' = 'A5'
): 'A4' | 'A5' {
  return value === 'A4' || value === 'A5' ? value : fallback;
}

export function sanitizeOrientation(
  value: unknown,
  fallback: 'portrait' | 'landscape' = 'portrait'
): 'portrait' | 'landscape' {
  return value === 'portrait' || value === 'landscape' ? value : fallback;
}

export function sanitizeCssFontFamily(
  value: unknown,
  fallback = DEFAULT_PRINT_FONT_FAMILY
): string {
  const normalized = String(value ?? '').replace(/[\r\n]+/g, ' ').trim();
  const singleQuotes = (normalized.match(/'/g) || []).length;
  const doubleQuotes = (normalized.match(/"/g) || []).length;
  if (
    !normalized ||
    singleQuotes % 2 !== 0 ||
    doubleQuotes % 2 !== 0 ||
    /[<>:;{}()\\/*!@#$%^&=`~?[\]]/.test(normalized) ||
    /expression|@import|url\s*\(|javascript:/i.test(normalized)
  ) {
    return fallback;
  }
  return normalized;
}

export function sanitizeCssKey(value: unknown, fallback = 'col'): string {
  const cleaned = String(value ?? '').replace(/[^a-zA-Z0-9_-]/g, '');
  return cleaned || fallback;
}

export function escapeRegExp(str: string): string {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function cleanFloat(n: number): number {
  return Math.round((n + Number.EPSILON) * 10000) / 10000;
}

/**
 * Keep the visible table grid inside the printable width even when a saved
 * template contains rounded percentages or hides one of its columns.
 */
export function normalizeTableColumns<T extends { widthPercent: number; key?: string }>(
  columns: T[],
  minimumWidthByKey: Record<string, number> = {}
): T[] {
  if (columns.length === 0) return columns;

  const widths = columns.map((column) => {
    const width = Number(column.widthPercent);
    return Number.isFinite(width) && width > 0 ? width : 0;
  });
  const total = widths.reduce((sum, width) => sum + width, 0);

  if (total <= 0) {
    const equalWidth = cleanFloat(100 / columns.length);
    return columns.map((column) => ({ ...column, widthPercent: equalWidth }));
  }

  let allocated = 0;
  const normalized = columns.map((column, index) => {
    const rawWidth = index === columns.length - 1
      ? 100 - allocated
      : (widths[index] / total) * 100;
    const widthPercent = cleanFloat(rawWidth);
    allocated += widthPercent;
    return { ...column, widthPercent };
  });

  const minimums = normalized.map((column) => Math.max(0, Number(minimumWidthByKey[column.key || '']) || 0));
  const minimumTotal = minimums.reduce((sum, width) => sum + width, 0);
  if (minimumTotal <= 0) return normalized;

  if (minimumTotal >= 100) {
    return normalizeTableColumns(normalized.map((column, index) => ({
      ...column,
      widthPercent: cleanFloat(minimums[index])
    })));
  }

  const protectedWidths = normalized.map((column, index) => Math.max(column.widthPercent, minimums[index]));
  const protectedTotal = protectedWidths.reduce((sum, width) => sum + width, 0);
  const excess = protectedTotal - 100;
  if (excess <= 0.000001) return protectedWidths.map((widthPercent, index) => ({ ...normalized[index], widthPercent: cleanFloat(widthPercent) }));

  const reducible = protectedWidths.map((width, index) => Math.max(0, width - minimums[index]));
  const reducibleTotal = reducible.reduce((sum, width) => sum + width, 0);
  let fittedAllocated = 0;
  return normalized.map((column, index) => {
    const rawFitted = index === normalized.length - 1
      ? 100 - fittedAllocated
      : protectedWidths[index] - (reducibleTotal > 0 ? excess * (reducible[index] / reducibleTotal) : 0);
    const fittedWidth = cleanFloat(rawFitted);
    fittedAllocated += fittedWidth;
    return { ...column, widthPercent: fittedWidth };
  });
}

function readThreeDigits(value: number): string {
  const digits = [
    'không',
    'một',
    'hai',
    'ba',
    'bốn',
    'năm',
    'sáu',
    'bảy',
    'tám',
    'chín'
  ];
  const hundreds = Math.floor(value / 100);
  const tens = Math.floor((value % 100) / 10);
  const units = value % 10;
  const parts: string[] = [];

  if (hundreds > 0) {
    parts.push(digits[hundreds], 'trăm');
  }

  if (tens > 1) {
    parts.push(digits[tens], 'mươi');
    if (units === 1) {
      parts.push('mốt');
    } else if (units === 5) {
      parts.push('lăm');
    } else if (units > 0) {
      parts.push(digits[units]);
    }
  } else if (tens === 1) {
    parts.push('mười');
    if (units === 5) {
      parts.push('lăm');
    } else if (units > 0) {
      parts.push(digits[units]);
    }
  } else if (units > 0) {
    if (hundreds > 0) {
      parts.push('lẻ');
    }
    parts.push(units === 5 && hundreds > 0 ? 'năm' : digits[units]);
  }

  return parts.join(' ').trim();
}

export function amountToVietnameseWords(amount: any): string {
  const num = Number(amount);
  const normalized = Math.round(Number.isFinite(num) ? num : 0);
  if (normalized === 0) {
    return 'Không đồng';
  }

  const groups = ['', ' nghìn', ' triệu', ' tỷ', ' nghìn tỷ', ' triệu tỷ'];
  const parts: string[] = [];
  let remaining = Math.abs(normalized);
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
  const prefix = normalized < 0 ? 'Âm ' : '';
  return `${prefix}${text.charAt(0).toUpperCase()}${text.slice(1)} đồng`;
}

export function getBasePrintStyles(page?: Partial<PrintPageConfig> | null, fontFamily = DEFAULT_PRINT_FONT_FAMILY): string {
  const safePage: PrintPageConfig = {
    paperSize: sanitizePaperSize(page?.paperSize, 'A5'),
    orientation: sanitizeOrientation(page?.orientation, 'portrait'),
    marginTopMm: sanitizeCssNumber(page?.marginTopMm, 4, { min: 0, max: 100 }),
    marginBottomMm: sanitizeCssNumber(page?.marginBottomMm, 4, { min: 0, max: 100 }),
    marginLeftMm: sanitizeCssNumber(page?.marginLeftMm, 6, { min: 0, max: 100 }),
    marginRightMm: sanitizeCssNumber(page?.marginRightMm, 6, { min: 0, max: 100 })
  };
  const safeFontFamily = sanitizeCssFontFamily(fontFamily, DEFAULT_PRINT_FONT_FAMILY);
  const paperWidth = safePage.paperSize === 'A4'
    ? (safePage.orientation === 'portrait' ? '210mm' : '297mm')
    : (safePage.orientation === 'portrait' ? '148mm' : '210mm');
  const paperHeight = safePage.paperSize === 'A4'
    ? (safePage.orientation === 'portrait' ? '297mm' : '210mm')
    : (safePage.orientation === 'portrait' ? '210mm' : '148mm');

  return `
    @import url('https://fonts.googleapis.com/css2?family=Lexend:wght@400;500;600;700&display=swap');

    @page {
      size: ${safePage.paperSize} ${safePage.orientation};
      margin: ${safePage.marginTopMm}mm ${safePage.marginRightMm}mm ${safePage.marginBottomMm}mm ${safePage.marginLeftMm}mm;
    }

    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    body {
      margin: 0;
      padding: 0;
      font-family: ${safeFontFamily};
      color: #000;
      background: #fff;
      -webkit-font-smoothing: antialiased;
      line-height: 1.42;
    }

    .print-document {
      width: 100%;
      max-width: 100%;
      margin: 0 auto;
      background: #fff;
    }

    /* Header & Company */
    .doc-header-grid {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      margin-bottom: 8px;
    }

    .company-block {
      flex: 1 1 54%;
      max-width: 56%;
    }

    .company-name {
      font-weight: bold;
      text-transform: uppercase;
      margin: 0 0 3px 0;
      line-height: 1.25;
      letter-spacing: 0.2px;
    }

    .company-details {
      white-space: pre-line;
      line-height: 1.42;
      color: #111;
      overflow-wrap: break-word;
      word-break: normal;
    }

    .title-block {
      flex: 0 0 42%;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
    }

    .doc-title {
      font-weight: bold;
      line-height: 1.25;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      text-align: center;
      margin: 0 auto 4px auto;
    }

    .doc-date {
      text-align: center;
      margin: 0;
      line-height: 1.35;
      white-space: nowrap;
      color: #111;
    }

    /* Customer Info Block */
    .customer-info-block {
      margin-top: 4px;
      margin-bottom: 8px;
      line-height: 1.45;
    }

    .customer-info-row {
      display: flex;
      align-items: baseline;
      min-height: 20px;
      margin-bottom: 3px;
    }

    .customer-label {
      font-weight: bold;
      min-width: 95px;
      max-width: 120px;
      flex-shrink: 0;
      color: #111;
      line-height: 1.4;
      margin-right: 6px;
    }

    .customer-value {
      flex: 1;
      color: #000;
      line-height: 1.4;
    }

    .customer-value-text {
      overflow-wrap: break-word;
      word-break: normal;
      hyphens: none;
      -webkit-hyphens: none;
    }

    .customer-value-structured {
      white-space: nowrap;
      overflow-wrap: normal;
      word-break: normal;
      font-variant-numeric: tabular-nums;
    }

    /* Tables */
    .data-table {
      width: 100%;
      max-width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
      border: 1px solid #000;
    }

    .data-table col {
      min-width: 0;
    }

    .data-table thead {
      display: table-header-group;
    }

    .data-table th {
      border: 1px solid #000;
      padding: 6px 2px;
      font-weight: bold;
      background-color: #ffffff;
      vertical-align: middle;
      text-align: center;
      line-height: 1.32;
      white-space: normal;
      overflow-wrap: break-word;
      word-break: keep-all;
    }

    .data-table th:first-child,
    .data-table th.th-index {
      white-space: nowrap;
      padding: 6px 1px !important;
      font-size: 8.5pt !important;
      letter-spacing: -0.3px !important;
      overflow: hidden;
      text-overflow: clip;
      text-align: center !important;
    }

    .data-table td:first-child,
    .data-table td.data-cell-index {
      padding: 5px 1px !important;
      text-align: center !important;
      overflow: hidden;
      text-overflow: clip;
    }

    .data-table td {
      border: 1px solid #000;
      padding: 5px 4px;
      vertical-align: middle;
      line-height: 1.35;
      height: auto;
      overflow: hidden;
      text-overflow: clip;
      box-sizing: border-box;
    }

    .data-table tr {
      page-break-inside: avoid;
    }

    .total-row td {
      border: 1px solid #000;
      vertical-align: middle;
      padding: 6px 4px;
      line-height: 1.38;
      overflow: hidden;
      text-overflow: clip;
      box-sizing: border-box;
    }

    .data-cell-text {
      white-space: normal;
      overflow-wrap: break-word;
      word-break: keep-all;
      hyphens: none;
      -webkit-hyphens: none;
      line-height: 1.32;
    }

    .data-cell-long-text {
      font-size: 0.95em;
      line-height: 1.25;
    }

    .data-cell-note {
      white-space: pre-wrap;
      overflow-wrap: break-word;
      word-break: keep-all;
      hyphens: none;
      -webkit-hyphens: none;
      line-height: 1.32;
      padding-left: 2px;
      padding-right: 2px;
    }

    .data-cell-dense-note {
      font-size: 9.5pt !important;
      letter-spacing: -0.2px;
      line-height: 1.25;
    }

    .data-cell-very-dense-note {
      font-size: 8.8pt !important;
      letter-spacing: -0.25px;
      line-height: 1.18;
    }

    .data-cell-number {
      white-space: nowrap;
      overflow-wrap: normal;
      word-break: normal;
      font-variant-numeric: tabular-nums;
      letter-spacing: -0.1px;
      font-weight: 600;
      overflow: hidden;
      text-overflow: clip;
    }

    .data-cell-dense-number {
      font-size: 0.94em !important;
      letter-spacing: -0.2px;
    }

    .data-cell-very-dense-number {
      font-size: 0.89em !important;
      letter-spacing: -0.3px;
    }

    .data-cell-dense-unit {
      font-size: 0.88em !important;
      letter-spacing: -0.15px;
      line-height: 1.15;
    }

    .data-cell-very-dense-unit {
      font-size: 0.78em !important;
      letter-spacing: -0.25px;
      line-height: 1.12;
    }

    .data-cell-ultra-dense-unit {
      font-size: 0.70em !important;
      letter-spacing: -0.3px;
      line-height: 1.10;
    }

    .data-cell-date,
    .data-cell-code {
      white-space: nowrap !important;
      overflow-wrap: normal;
      word-break: normal;
      overflow: hidden !important;
      text-overflow: clip;
      text-align: center !important;
    }

    .data-cell-unit {
      white-space: normal !important;
      overflow-wrap: break-word;
      word-break: keep-all;
      hyphens: none;
      -webkit-hyphens: none;
      line-height: 1.15;
      text-align: center !important;
      padding-left: 1.5px !important;
      padding-right: 1.5px !important;
      overflow: visible !important;
    }

    .data-table .data-row td:nth-child(5),
    .data-cell-qty {
      padding-left: 1.5px !important;
      padding-right: 3px !important;
      letter-spacing: -0.15px;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }

    .data-cell-dense-qty {
      font-size: 0.92em !important;
      letter-spacing: -0.22px;
      padding-right: 3px !important;
    }

    .data-cell-very-dense-qty {
      font-size: 0.85em !important;
      letter-spacing: -0.3px;
      padding-right: 2.5px !important;
    }

    .data-table .data-row td:nth-child(6),
    .data-table .data-row td:nth-child(7),
    .data-table .data-row td:last-child,
    .data-cell-price,
    .data-cell-total,
    .data-cell-discount {
      padding-left: 2px !important;
      padding-right: 4px !important;
      letter-spacing: -0.15px;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: clip;
    }

    .data-cell-discount.data-cell-dense-number {
      font-size: 0.92em !important;
      letter-spacing: -0.2px;
      padding-right: 2.5px !important;
      padding-left: 1.5px !important;
    }

    .data-cell-discount.data-cell-very-dense-number {
      font-size: 0.84em !important;
      letter-spacing: -0.25px;
      padding-right: 2px !important;
      padding-left: 1px !important;
    }

    .data-cell-discount.data-cell-ultra-dense-discount,
    .data-cell-discount.data-cell-ultra-dense-number {
      font-size: 0.76em !important;
      letter-spacing: -0.35px;
      padding-right: 1.5px !important;
      padding-left: 0.5px !important;
    }

    .invoice-summary-block {
      width: 100%;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }

    .financial-summary-wrapper {
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }

    .financial-summary {
      width: min(100%, 340px);
      line-height: 1.5;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }

    .financial-row {
      display: grid;
      grid-template-columns: minmax(0, 1fr) max-content;
      align-items: baseline;
      column-gap: 20px;
      padding: 2.5px 0;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }

    .financial-row--rule {
      border-top: 1px solid #000;
      margin-top: 3px;
      padding-top: 6px;
    }

    .financial-value {
      white-space: nowrap;
      overflow-wrap: normal;
      word-break: normal;
      font-variant-numeric: tabular-nums;
      font-weight: 600;
    }

    .return-financial-summary {
      width: min(100%, 340px);
      line-height: 1.5;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }

    .return-financial-row {
      display: grid;
      grid-template-columns: minmax(0, 1fr) max-content;
      align-items: baseline;
      column-gap: 20px;
      padding: 2.5px 0;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }

    .return-financial-row--rule {
      border-top: 1px solid #000;
      margin-top: 3px;
      padding-top: 6px;
    }

    .nowrap {
      white-space: nowrap;
    }

    /* Summary & Footers */
    .invoice-signature-block {
      width: 100%;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }

    .doc-footer-group {
      page-break-inside: avoid !important;
      break-inside: avoid !important;
      margin-top: 5px;
    }

    .amount-words-block {
      margin-top: 6px;
      margin-bottom: 3px;
      line-height: 1.4;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }

    .notes-block {
      white-space: pre-line;
      line-height: 1.38;
      margin-top: 4px;
      margin-bottom: 4px;
      color: #222;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }

    .signatures-block {
      display: flex;
      justify-content: space-around;
      margin-top: 8px;
      margin-bottom: 4px;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }

    .signature-col {
      text-align: center;
      flex: 1;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }

    .signature-title {
      font-weight: bold;
      margin-bottom: 2px;
      line-height: 1.3;
    }

    .signature-subtitle {
      font-style: italic;
      color: #333;
      line-height: 1.3;
    }

    /* Preview mode container styling (inside editor iframe) */
    .print-preview-mode {
      background-color: #ffffff;
      padding: 0;
      margin: 0;
      display: block;
    }

    .print-preview-mode .print-document {
      width: 100%;
      min-height: 100%;
      box-shadow: none;
      padding: ${safePage.marginTopMm}mm ${safePage.marginRightMm}mm ${safePage.marginBottomMm}mm ${safePage.marginLeftMm}mm;
      background: #fff;
    }

    @media print {
      @import url('https://fonts.googleapis.com/css2?family=Lexend:wght@400;500;600;700&display=swap');

    @page {
        size: ${safePage.paperSize} ${safePage.orientation};
        margin: ${safePage.marginTopMm}mm ${safePage.marginRightMm}mm ${safePage.marginBottomMm}mm ${safePage.marginLeftMm}mm;
      }
      body {
        margin: 0;
        padding: 0;
        background: none;
      }
      .print-preview-mode {
        background: none;
        padding: 0;
        display: block;
      }
      .print-document,
      .print-preview-mode .print-document {
        box-shadow: none;
        padding: 0 !important;
        margin: 0 !important;
        min-height: auto;
        width: 100% !important;
      }
      .no-print {
        display: none !important;
      }
    }
  `;
}

/**
 * Unified Design Tokens for Portrait Print Documents (A5 Portrait standard)
 * Shared across:
 * - Phiếu Giao Hàng (Sales Invoice - Golden Standard)
 * - Phiếu Trả / Đổi Hàng (Return Invoice)
 * - Phiếu Lịch Sử Mua Hàng (Customer History)
 *
 * All sizing is proportional to W (width of main table grid) using CSS Container Query units (cqw).
 */
export const UNIFIED_PORTRAIT_TOKENS = {
  page: {
    paperSize: 'A5' as const,
    orientation: 'portrait' as const,
    marginTopMm: 4,
    marginBottomMm: 4,
    marginLeftMm: 6,
    marginRightMm: 6
  },
  fontFamily: DEFAULT_PRINT_FONT_FAMILY,
  fontSize: {
    body: '2.3cqw',
    companyName: '3.0cqw',
    title: '4.3cqw',
    date: '2.0cqw',
    totalLabel: '3.2cqw',
    totalValue: '3.0cqw',
    totalValueDense: '2.6cqw',
    totalValueVeryDense: '2.3cqw',
    tableNumberDense: '2.0cqw',
    tableNumberVeryDense: '1.84cqw'
  },
  rowHeight: {
    tableHeader: '5.4cqw',
    tableRowMin: '5.4cqw',
    totalRowMin: '6.2cqw',
    customerRowMin: '4.1cqw',
    financialRow: '5.4cqw'
  },
  padding: {
    cellVertical: '0.8cqw',
    cellHorizontal: '1.2cqw'
  },
  gap: {
    headerToCustomer: '3cqw',
    totalToFinancial: '2.5cqw'
  },
  layout: {
    companyWidth: '55cqw',
    titleWidth: '43cqw',
    titleOffset: '2cqw',
    dateLabelWidth: '17cqw',
    customerLabelWidth: '24cqw',
    customerValueWidth: '76cqw',
    financialLabelWidth: '74cqw',
    financialValueWidth: '26cqw',
    signatureLeftCenter: '23cqw',
    signatureRightCenter: '69cqw'
  }
} as const;

/**
 * Generates unified CSS stylesheet for portrait print documents using container query units (cqw).
 * Guarantees identical typography, cell padding, column wrapping/truncation rules, CỘNG row sizing,
 * and financial/footer alignments across all 3 documents.
 */
export function getUnifiedPrintPortraitStyles(containerClass: string): string {
  const t = UNIFIED_PORTRAIT_TOKENS;
  const safeClass = sanitizeCssKey(containerClass, 'print-portrait');
  const safeFontFamily = sanitizeCssFontFamily(t.fontFamily, DEFAULT_PRINT_FONT_FAMILY);
  return `
    .${safeClass} {
      container-type: inline-size;
      width: 100%;
      max-width: 100%;
      margin: 0 auto;
      font-family: ${safeFontFamily};
      color: #000;
      box-sizing: border-box;
    }
    .${safeClass} * {
      box-sizing: border-box;
    }
    .${safeClass} .data-table {
      width: 100%;
      max-width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
      border: 1px solid #000;
      page-break-inside: auto;
    }
    .${safeClass} .data-table tr {
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .${safeClass} .data-table th,
    .${safeClass} .data-table td {
      border: 1px solid #000;
      box-sizing: border-box;
    }
    .${safeClass} .data-table th {
      height: ${t.rowHeight.tableHeader};
      line-height: ${t.rowHeight.tableHeader};
      font-size: ${t.fontSize.body};
      font-weight: bold;
      padding: 0 ${t.padding.cellHorizontal};
      background-color: #fff;
      text-align: center;
      vertical-align: middle;
      white-space: nowrap !important;
      overflow: hidden !important;
      text-overflow: clip;
    }
    .${safeClass} .data-table tbody tr.data-row td {
      height: auto;
      min-height: ${t.rowHeight.tableRowMin};
      font-size: ${t.fontSize.body};
      font-weight: normal;
      vertical-align: middle;
      line-height: 1.3;
      padding: ${t.padding.cellVertical} ${t.padding.cellHorizontal};
      overflow: hidden;
      text-overflow: clip;
    }
    .${safeClass} .data-table th.th-index,
    .${safeClass} .data-table th:first-child {
      font-size: 1.85cqw !important;
      padding: 0 0.2cqw !important;
      letter-spacing: -0.04em !important;
      text-align: center !important;
      white-space: nowrap !important;
      overflow: hidden !important;
      text-overflow: clip;
    }
    .${safeClass} .data-table td.data-cell-index,
    .${safeClass} .data-table td:first-child {
      text-align: center !important;
      white-space: nowrap !important;
      padding: 0 0.2cqw !important;
      font-size: 2.1cqw;
      overflow: hidden !important;
      text-overflow: clip;
    }
    .${safeClass} .data-table td.data-cell-text {
      text-align: left;
      white-space: normal;
      word-break: normal;
      overflow-wrap: break-word;
      line-height: 1.32;
    }
    .${safeClass} .data-table td.data-cell-note {
      text-align: left;
      white-space: normal;
      word-break: keep-all;
      overflow-wrap: break-word;
      line-height: 1.32;
    }
    .${safeClass} .data-table td.data-cell-unit {
      text-align: center !important;
      vertical-align: middle;
      white-space: normal !important;
      word-break: keep-all;
      overflow-wrap: break-word;
      hyphens: none;
      -webkit-hyphens: none;
      line-height: 1.15;
      padding-left: 0.15cqw !important;
      padding-right: 0.15cqw !important;
      overflow: visible !important;
    }
    .${safeClass} .data-table td.data-cell-dense-unit {
      font-size: 1.95cqw !important;
      letter-spacing: -0.02em;
    }
    .${safeClass} .data-table td.data-cell-very-dense-unit {
      font-size: 1.75cqw !important;
      letter-spacing: -0.035em;
    }
    .${safeClass} .data-table td.data-cell-ultra-dense-unit {
      font-size: 1.55cqw !important;
      letter-spacing: -0.04em;
    }
    .${safeClass} .data-table td.data-cell-date {
      text-align: center !important;
      white-space: nowrap !important;
      overflow: hidden !important;
      text-overflow: clip;
      line-height: 1.25;
    }
    .${safeClass} .data-table td.data-cell-qty {
      text-align: center;
      white-space: nowrap !important;
      padding-left: 0.25cqw !important;
      padding-right: 0.25cqw !important;
      overflow: hidden !important;
      text-overflow: clip;
    }
    .${safeClass} .data-table td.data-cell-dense-qty {
      font-size: 1.95cqw !important;
      letter-spacing: -0.02em;
    }
    .${safeClass} .data-table td.data-cell-very-dense-qty {
      font-size: 1.75cqw !important;
      letter-spacing: -0.035em;
    }
    .${safeClass} .data-table td.data-cell-price {
      text-align: right;
      white-space: nowrap !important;
      padding-right: 1.5cqw !important;
      padding-left: 0.8cqw !important;
      overflow: hidden !important;
      text-overflow: clip;
    }
    .${safeClass} .data-table td.data-cell-discount {
      text-align: right;
      white-space: nowrap !important;
      padding-right: 0.6cqw !important;
      padding-left: 0.3cqw !important;
      overflow: hidden !important;
      text-overflow: clip;
    }
    .${safeClass} .data-table td.data-cell-discount.data-cell-dense-number {
      font-size: 1.9cqw !important;
      letter-spacing: -0.02em;
    }
    .${safeClass} .data-table td.data-cell-discount.data-cell-very-dense-number {
      font-size: 1.68cqw !important;
      letter-spacing: -0.035em;
      padding-right: 0.3cqw !important;
      padding-left: 0.15cqw !important;
    }
    .${safeClass} .data-table td.data-cell-discount.data-cell-ultra-dense-discount,
    .${safeClass} .data-table td.data-cell-discount.data-cell-ultra-dense-number {
      font-size: 1.52cqw !important;
      letter-spacing: -0.04em !important;
      padding-right: 0.2cqw !important;
      padding-left: 0.1cqw !important;
    }
    .${safeClass} .data-table td.data-cell-total {
      text-align: right;
      white-space: nowrap !important;
      padding-right: 1.0cqw !important;
      padding-left: 0.5cqw !important;
      overflow: hidden !important;
      text-overflow: clip;
    }
    .${safeClass} .data-table tr.total-row {
      min-height: ${t.rowHeight.totalRowMin};
      line-height: 1.3;
    }
    .${safeClass} .data-table tr.total-row td {
      min-height: ${t.rowHeight.totalRowMin};
      vertical-align: middle;
      padding: ${t.padding.cellVertical} ${t.padding.cellHorizontal};
      overflow: hidden;
      text-overflow: clip;
    }
    .${safeClass} .data-table tr.total-row td.total-label {
      font-size: ${t.fontSize.totalLabel} !important;
      font-weight: 700 !important;
      text-align: center !important;
      white-space: nowrap;
      overflow: hidden;
    }
    .${safeClass} .data-table tr.total-row td.total-value {
      font-size: ${t.fontSize.totalValue} !important;
      font-weight: 700 !important;
      text-align: right !important;
      white-space: nowrap !important;
      font-variant-numeric: tabular-nums;
      padding-right: 1.0cqw !important;
      padding-left: 0.5cqw !important;
      overflow: hidden !important;
      text-overflow: clip;
    }
    .${safeClass} .data-table tr.total-row td.total-value.total-value-dense {
      font-size: ${t.fontSize.totalValueDense} !important;
      padding-right: 0.8cqw !important;
      padding-left: 0.4cqw !important;
      letter-spacing: -0.02em;
    }
    .${safeClass} .data-table tr.total-row td.total-value.total-value-very-dense {
      font-size: ${t.fontSize.totalValueVeryDense} !important;
      padding-right: 0.6cqw !important;
      padding-left: 0.3cqw !important;
      letter-spacing: -0.03em;
    }
    .${safeClass} .data-cell-number {
      font-weight: normal;
      font-variant-numeric: tabular-nums;
      overflow: hidden;
      text-overflow: clip;
      white-space: nowrap !important;
    }
    .${safeClass} .data-cell-dense-number {
      font-size: ${t.fontSize.tableNumberDense} !important;
    }
    .${safeClass} .data-cell-very-dense-number {
      font-size: ${t.fontSize.tableNumberVeryDense} !important;
    }
    .${safeClass} .invoice-summary-block {
      width: 100%;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }
    .${safeClass} .financial-summary-wrapper {
      width: 100%;
      margin-top: ${t.gap.totalToFinancial};
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }
    .${safeClass} .financial-summary,
    .${safeClass} .return-financial-summary {
      width: 100% !important;
      max-width: 100% !important;
      line-height: 1.35;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }
    .${safeClass} .financial-row,
    .${safeClass} .return-financial-row {
      display: flex !important;
      grid-template-columns: none !important;
      column-gap: 0 !important;
      height: ${t.rowHeight.financialRow};
      padding: 0;
      border: none !important;
      margin: 0;
      align-items: center;
      justify-content: flex-end;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }
    .${safeClass} .financial-label {
      width: ${t.layout.financialLabelWidth};
      text-align: right;
      font-weight: bold;
      padding-right: ${t.padding.cellHorizontal};
      box-sizing: border-box;
    }
    .${safeClass} .financial-label-italic {
      font-style: italic;
    }
    .${safeClass} .financial-value,
    .${safeClass} .return-financial-row span.nowrap {
      width: ${t.layout.financialValueWidth};
      text-align: right;
      font-weight: normal;
      padding-right: ${t.padding.cellHorizontal};
      box-sizing: border-box;
      white-space: nowrap;
    }
    .${safeClass} .financial-row-bold .financial-value,
    .${safeClass} .financial-row-bold span.nowrap {
      font-weight: bold !important;
    }
    .${safeClass} .amount-words-block {
      width: 100%;
      font-size: ${t.fontSize.body};
      line-height: 1.4;
      white-space: normal;
      word-break: break-word;
      overflow-wrap: anywhere;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }
    .${safeClass} .invoice-signature-block {
      width: 100%;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }
    .${safeClass} .doc-footer-group {
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }
    .${safeClass} .signatures-block {
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }
    .${safeClass} .signature-col {
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }
    .${safeClass} .notes-block {
      width: 100%;
      font-size: ${t.fontSize.body};
      font-weight: normal;
      font-style: normal !important;
      line-height: 1.35;
      white-space: pre-wrap;
      word-break: break-word;
      overflow-wrap: anywhere;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }
    .${safeClass} .signature-subtitle {
      font-style: normal !important;
    }
  `;
}
