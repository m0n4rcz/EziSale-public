import { CustomerHistoryTemplateModel, DEFAULT_CUSTOMER_HISTORY_TEMPLATE } from "./customerHistoryTemplate";
import {
  getUnifiedPrintPortraitStyles,
  UNIFIED_PORTRAIT_TOKENS,
  sanitizePaperSize,
  sanitizeOrientation,
  sanitizeCssNumber,
  sanitizeCssFontFamily,
  sanitizeCssAlign,
  sanitizeCssKey,
  escapeRegExp
} from "./renderers/commonStyles";
import { formatMoney, formatQty } from "../precision";

export interface CustomerHistoryPrintLine {
  index?: number;
  productName?: string;
  note?: string;
  unit?: string;
  quantity?: number;
  unitPrice?: number;
  discountAmount?: number;
  lineTotal?: number;
  isReturn?: boolean;
}

export interface CustomerHistoryPrintPayload {
  kind?: string;
  businessKind?: string;
  templateName?: string;
  date?: string;
  header: {
    customerName: string;
    address?: string;
    phone?: string;
  };
  lines: CustomerHistoryPrintLine[];
  summary: {
    totalLabel: string;
    linesTotal: number;
    amountInWords?: string;
    amountText?: string;
  };
}

function escapeHtml(str: any): string {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}


function formatHistoryTitleHtml(text: string): string {
  const trimmed = (text || '').trim();
  if (trimmed.includes('\n')) {
    return escapeHtml(trimmed).replace(/\n/g, '<br>');
  }
  return escapeHtml(trimmed);
}

export function getCustomerHistoryStyles(template: CustomerHistoryTemplateModel = DEFAULT_CUSTOMER_HISTORY_TEMPLATE): string {
  const { page, fontFamily } = template;
  const safePaperSize = sanitizePaperSize(page?.paperSize, 'A5');
  const safeOrientation = sanitizeOrientation(page?.orientation, 'portrait');
  const marginTop = sanitizeCssNumber(page?.marginTopMm, 4, { min: 0, max: 100 });
  const marginRight = sanitizeCssNumber(page?.marginRightMm, 6, { min: 0, max: 100 });
  const marginBottom = sanitizeCssNumber(page?.marginBottomMm, 4, { min: 0, max: 100 });
  const marginLeft = sanitizeCssNumber(page?.marginLeftMm, 6, { min: 0, max: 100 });
  const safeFontFamily = sanitizeCssFontFamily(fontFamily);

  return `
    @page {
      size: ${safePaperSize} ${safeOrientation};
      margin: ${marginTop}mm ${marginRight}mm ${marginBottom}mm ${marginLeft}mm;
    }

    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    body, html {
      margin: 0;
      padding: 0;
      font-family: ${safeFontFamily};
      color: #000000;
      background: #ffffff;
    }

    .print-document {
      width: 100%;
      max-width: 100%;
      margin: 0 auto;
      padding: 0;
      font-family: ${safeFontFamily};
    }

    @media screen {
      .print-preview-mode {
        background-color: #ffffff;
        padding: 0;
        min-height: 100%;
        display: block;
      }
      .print-preview-mode .print-document {
        background: #ffffff;
        box-shadow: none;
        padding: ${marginTop}mm ${marginRight}mm ${marginBottom}mm ${marginLeft}mm;
        width: 100%;
        max-width: 100%;
      }
    }

    @media print {
      body {
        margin: 0;
        padding: 0;
        background: none;
      }
      .print-preview-mode {
        background: none;
        padding: 0;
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

export function renderCustomerHistoryHtml(
  template: CustomerHistoryTemplateModel = DEFAULT_CUSTOMER_HISTORY_TEMPLATE,
  payload: CustomerHistoryPrintPayload,
  options: { isPreview?: boolean } = {}
): string {
  const { company, title, date, customerInfo, table, summary, notes, signatures } = template;
  const rawCompanyName = String(company.name || '').trim();
  const normalizedCompanyName = rawCompanyName.replace(/[\s\u00A0]+/g, ' ');
  const columns = table.columns;
  const hasDiscountCol = columns.some((col) => col.key === "discount");

  const theadHtml = `
    <colgroup>
      ${columns.map((col) => `<col style="width: ${sanitizeCssNumber(col.widthPercent, 10, { min: 0, max: 100 })}%;">`).join('')}
    </colgroup>
    <thead>
      <tr style="height: 5.4cqw; line-height: 5.4cqw;">
        ${columns.map((col) => {
          const isIndex = col.key === 'index';
          const fontSize = isIndex ? '1.85cqw' : '2.3cqw';
          const padding = isIndex ? '0 0.2cqw !important' : '0 1.2cqw';
          const letterSpacing = isIndex ? 'letter-spacing: -0.04em;' : '';
          return `
          <th class="th-${sanitizeCssKey(col.key, 'col')}" style="text-align: ${sanitizeCssAlign(col.headerAlign, 'center')}; height: 5.4cqw; line-height: 5.4cqw; font-size: ${fontSize}; font-weight: bold; ${letterSpacing} white-space: nowrap !important; overflow: hidden !important; text-overflow: clip; border: 1px solid #000; padding: ${padding};">
            ${escapeHtml(col.label)}
          </th>
        `;}).join('')}
      </tr>
    </thead>
  `;

  const rows = payload?.lines || [];

  const tbodyHtml = `
    <tbody>
      ${rows.map((line, idx) => {
        const itemIndex = line.index ?? (idx + 1);
        const productName = line.productName || "";
        const note = line.note || (line as any).date || "";
        const unit = line.unit || "";
        const quantityStr = formatQty(line.quantity);
        const lineAny = line as any;
        const rawUnitPrice = lineAny.basePrice && Number(lineAny.basePrice) > 0
          ? Number(lineAny.basePrice)
          : (line.unitPrice ?? lineAny.price);
        const unitPriceStr = formatMoney(rawUnitPrice);
        const discountStr = (line.discountAmount && line.discountAmount > 0) ? formatMoney(line.discountAmount) : "";
        const lineTotalStr = formatMoney(line.lineTotal);

        const isPriceVeryDense = unitPriceStr.length >= 11;
        const isPriceDense = unitPriceStr.length >= 8;
        const isTotalVeryDense = lineTotalStr.length >= 11;
        const isTotalDense = lineTotalStr.length >= 9;
        const isDiscUltraDense = discountStr.length >= 9;
        const isDiscVeryDense = discountStr.length >= 7;
        const isDiscDense = discountStr.length >= 6;
        const discClass = isDiscUltraDense
          ? ' data-cell-dense-number data-cell-ultra-dense-discount data-cell-ultra-dense-number data-cell-very-dense-number'
          : (isDiscVeryDense
              ? ' data-cell-dense-number data-cell-very-dense-number'
              : (isDiscDense ? ' data-cell-dense-number' : ''));
        const isQtyVeryDense = quantityStr.length > 6;
        const isQtyDense = quantityStr.length > 4 || quantityStr.includes('.') || quantityStr.includes(',');

        const unitClean = (unit || '').trim();
        const isUnitUltraDense = unitClean.length >= 11;
        const isUnitVeryDense = unitClean.length >= 8 || unitClean.includes(' ');
        const isUnitDense = unitClean.length >= 6;
        const unitClass = isUnitUltraDense
          ? ' data-cell-dense-unit data-cell-very-dense-unit data-cell-ultra-dense-unit'
          : (isUnitVeryDense ? ' data-cell-dense-unit data-cell-very-dense-unit' : (isUnitDense ? ' data-cell-dense-unit' : ''));

        const hasLongTokenInNote = note.split(/\s+/).some((token: string) => token.length >= 8);
        const isNoteVeryDense = note.length > 35 || note.split(/\s+/).some((token: string) => token.length >= 14);
        const isNoteDense = note.length > 18 || hasLongTokenInNote;

        return `
          <tr class="data-row">
            <td class="data-cell-number data-cell-index">${escapeHtml(itemIndex)}</td>
            <td class="data-cell-text${productName.length > 35 ? ' data-cell-long-text' : ''}">${escapeHtml(productName)}</td>
            <td class="data-cell-date data-cell-note${isNoteVeryDense ? ' data-cell-very-dense-note' : (isNoteDense ? ' data-cell-dense-note' : '')}">${escapeHtml(note)}</td>
            <td class="data-cell-unit${unitClass}">${escapeHtml(unit)}</td>
            <td class="data-cell-number data-cell-qty${isQtyVeryDense ? ' data-cell-dense-number data-cell-very-dense-number data-cell-dense-qty data-cell-very-dense-qty' : (isQtyDense ? ' data-cell-dense-number data-cell-dense-qty' : '')}">${quantityStr}</td>
            <td class="data-cell-number data-cell-price${isPriceVeryDense ? ' data-cell-dense-number data-cell-very-dense-number' : (isPriceDense ? ' data-cell-dense-number' : '')}">${unitPriceStr}</td>
            <td class="data-cell-number data-cell-discount${discClass}">${discountStr}</td>
            <td class="data-cell-number data-cell-total${isTotalVeryDense ? ' data-cell-dense-number data-cell-very-dense-number' : (isTotalDense ? ' data-cell-dense-number' : '')}">${lineTotalStr}</td>
          </tr>
        `;
      }).join("")}
      <tr class="total-row">
        <td class="total-empty" style="text-align: center; border: 1px solid #000; min-height: 6.2cqw; padding: 0.8cqw 1.2cqw;"></td>
        <td colspan="3" class="total-label" style="text-align: center; border: 1px solid #000; min-height: 6.2cqw; font-size: 3.2cqw; font-weight: 700; white-space: nowrap; overflow: hidden; padding: 0.8cqw 1.2cqw;">
          ${escapeHtml(payload?.summary?.totalLabel || "CỘNG")}
        </td>
        <td class="total-empty" style="text-align: center; border: 1px solid #000; min-height: 6.2cqw; padding: 0.8cqw 1.2cqw;"></td>
        <td class="total-empty" style="text-align: center; border: 1px solid #000; min-height: 6.2cqw; padding: 0.8cqw 1.2cqw;"></td>
        <td ${hasDiscountCol ? 'colspan="2" ' : ''}class="data-cell-number total-value data-cell-total${(formatMoney(payload?.summary?.linesTotal ?? 0).length >= 12 ? ' total-value-very-dense' : (formatMoney(payload?.summary?.linesTotal ?? 0).length >= 10 ? ' total-value-dense' : ''))}" style="text-align: right; border: 1px solid #000; min-height: 6.2cqw; font-size: 3.0cqw; font-weight: 700; white-space: nowrap; overflow: hidden; padding: 0.8cqw 1.0cqw;">
          ${formatMoney(payload?.summary?.linesTotal ?? 0)}
        </td>
      </tr>
    </tbody>
  `;

  const rawWords = payload?.summary?.amountInWords || '';
  const safePrefixPattern = escapeRegExp(summary.amountInWordsPrefix || '');
  const amountWordsText = rawWords ? rawWords : (payload?.summary?.amountText ? payload.summary.amountText.replace(new RegExp(`^${safePrefixPattern}\\s*`, 'i'), '') : '');

  return `
    <style>
${getUnifiedPrintPortraitStyles('customer-history-portrait')}
    </style>

    <div class="print-document customer-history-portrait">
      <div class="doc-header-grid" style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 3cqw; width: 100%;">
        <div class="company-block" style="width: 55cqw; max-width: 55cqw; flex-shrink: 0; text-align: left;">
          <div class="company-name" style="font-size: 3.0cqw; font-weight: bold; line-height: 1.25; margin-bottom: 0.4cqw; text-align: left; white-space: normal; word-break: normal; overflow-wrap: break-word;">${escapeHtml(normalizedCompanyName)}</div>
          <div class="company-details" style="font-size: 2.3cqw; font-weight: normal; line-height: 1.35; white-space: pre-line; word-break: break-word; overflow-wrap: anywhere;">${escapeHtml(company.details)}</div>
        </div>
        <div class="title-block" style="width: 43cqw; max-width: 43cqw; margin-left: 2cqw; flex-shrink: 0; display: flex; flex-direction: column; align-items: center; text-align: center;">
          <div class="doc-title" data-title="${escapeHtml(title.text)}" title="${escapeHtml(title.text)}" style="font-size: 4.3cqw; font-weight: bold; text-align: center; line-height: 1.2; margin-bottom: 0.6cqw;">
            ${formatHistoryTitleHtml(title.text)}
          </div>
          <div class="doc-date-row" style="width: 100%; display: flex; font-size: 2.0cqw; line-height: 1.3;">
            <span style="width: 17cqw; flex-shrink: 0; text-align: left;">${escapeHtml(date.prefix || 'Ngày:')}</span>
            <span style="flex: 1; text-align: left;">${escapeHtml(payload?.date || '')}</span>
          </div>
        </div>
      </div>

      <div class="customer-info-block" style="font-size: 2.3cqw; margin-bottom: 1.5cqw; width: 100%;">
        <div class="customer-info-row" style="min-height: 4.1cqw; display: flex; align-items: flex-start; margin-bottom: 0.2cqw;">
          <div class="customer-label" style="width: 24cqw; flex-shrink: 0; font-weight: bold; text-align: left; line-height: 1.35;">${escapeHtml(customerInfo.labels?.name || 'Khách hàng:')}</div>
          <div class="customer-value" style="width: 76cqw; flex: 1; text-align: left; font-weight: bold; white-space: normal; word-break: break-word; overflow-wrap: anywhere; line-height: 1.35;">${escapeHtml(payload?.header?.customerName || '')}</div>
        </div>
        <div class="customer-info-row" style="min-height: 4.1cqw; display: flex; align-items: flex-start; margin-bottom: 0.2cqw;">
          <div class="customer-label" style="width: 24cqw; flex-shrink: 0; font-weight: bold; text-align: left; line-height: 1.35;">${escapeHtml(customerInfo.labels?.address || 'Địa chỉ:')}</div>
          <div class="customer-value" style="width: 76cqw; flex: 1; text-align: left; font-weight: normal; white-space: normal; word-break: break-word; overflow-wrap: anywhere; line-height: 1.35;">${escapeHtml(payload?.header?.address || '')}</div>
        </div>
        <div class="customer-info-row" style="min-height: 4.1cqw; display: flex; align-items: flex-start;">
          <div class="customer-label" style="width: 24cqw; flex-shrink: 0; font-weight: bold; text-align: left; line-height: 1.35;">${escapeHtml(customerInfo.labels?.phone || 'Số điện thoại:')}</div>
          <div class="customer-value" style="width: 76cqw; flex: 1; text-align: left; font-weight: normal; white-space: normal; word-break: break-word; overflow-wrap: anywhere; line-height: 1.35;">${escapeHtml(payload?.header?.phone || '')}</div>
        </div>
      </div>

      <table class="data-table">
        ${theadHtml}
        ${tbodyHtml}
      </table>

      ${amountWordsText ? `
      <!-- Khối tổng kết (Customer History summary: amount in words) -->
      <div class="invoice-summary-block" style="page-break-inside: avoid; break-inside: avoid; margin-top: 2.5cqw; width: 100%;">
        <div class="amount-words-block" style="font-size: 2.3cqw; line-height: 1.4; margin-bottom: 0.8cqw; width: 100%; white-space: normal; word-break: break-word; overflow-wrap: anywhere; page-break-inside: avoid; break-inside: avoid;">
          <span style="font-weight: bold;">${escapeHtml(summary.amountInWordsPrefix || 'Viết bằng chữ:')}</span>
          <span style="font-weight: normal;"> ${escapeHtml(amountWordsText)}</span>
        </div>
      </div>
      ` : ''}

      <!-- Khối ghi chú & chữ ký (Signature block kept intact) -->
      <div class="invoice-signature-block doc-footer-group" style="page-break-inside: avoid; break-inside: avoid; margin-top: 1.5cqw; width: 100%;">
        ${notes.text ? `<div class="notes-block" style="font-size: 2.3cqw; font-weight: normal; font-style: normal; line-height: 1.35; margin-bottom: 1.2cqw; width: 100%; white-space: pre-wrap; word-break: break-word; overflow-wrap: anywhere; page-break-inside: avoid; break-inside: avoid;">${escapeHtml(notes.text.trim())}</div>` : ''}

        <div class="signatures-block" style="display: flex; width: 100%; padding-left: 8cqw; padding-right: 16cqw; margin-top: 1.8cqw; box-sizing: border-box; page-break-inside: avoid; break-inside: avoid;">
          <div class="signature-col" style="width: 30cqw; text-align: center; margin-right: 16cqw; box-sizing: border-box; page-break-inside: avoid; break-inside: avoid;">
            <div class="signature-title" style="font-size: 2.3cqw; font-weight: bold; line-height: 1.3; margin-bottom: 0.4cqw;">${escapeHtml(signatures.buyerTitle || 'Người mua hàng')}</div>
            <div class="signature-subtitle" style="font-size: 2.3cqw; font-weight: normal; font-style: normal; line-height: 1.3;">${escapeHtml(signatures.subtitle || '(Ký, ghi rõ họ tên)')}</div>
          </div>
          <div class="signature-col" style="width: 30cqw; text-align: center; box-sizing: border-box; page-break-inside: avoid; break-inside: avoid;">
            <div class="signature-title" style="font-size: 2.3cqw; font-weight: bold; line-height: 1.3; margin-bottom: 0.4cqw;">${escapeHtml(signatures.sellerTitle || 'Người bán hàng')}</div>
            <div class="signature-subtitle" style="font-size: 2.3cqw; font-weight: normal; font-style: normal; line-height: 1.3;">${escapeHtml(signatures.subtitle || '(Ký, ghi rõ họ tên)')}</div>
          </div>
        </div>
      </div>
    </div>
  `;
}

export function generateCustomerHistoryPrintDocument(
  template: CustomerHistoryTemplateModel = DEFAULT_CUSTOMER_HISTORY_TEMPLATE,
  payload: CustomerHistoryPrintPayload,
  options: { isPreview?: boolean } = {}
): string {
  const styles = getCustomerHistoryStyles(template);
  const bodyContent = renderCustomerHistoryHtml(template, payload, options);
  const modeClass = options.isPreview ? "print-preview-mode" : "";

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(template?.title?.text || "Lịch sử mua hàng")} - ${escapeHtml(payload?.header?.customerName || "")}</title>
  <style>${styles}</style>
</head>
<body class="${modeClass}">
  ${bodyContent}
</body>
</html>`;
}
