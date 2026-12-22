export { DEFAULT_CUSTOMER_HISTORY_TEMPLATE } from "./customerHistoryTemplate.js";
import { DEFAULT_CUSTOMER_HISTORY_TEMPLATE } from "./customerHistoryTemplate.js";
import { formatMoney, formatQty } from "../../store/precision.js";

function escapeHtml(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}


function sanitizeCssFontFamily(value, fallback = "'Times New Roman', Times, serif") {
  const normalized = String(value ?? '').replace(/[\r\n]+/g, ' ').trim();
  const singleQuotes = (normalized.match(/'/g) || []).length;
  const doubleQuotes = (normalized.match(/"/g) || []).length;
  if (
    !normalized ||
    singleQuotes % 2 !== 0 ||
    doubleQuotes % 2 !== 0 ||
    /[<>:;{}()\\/*!@#$%^&=`~?\[\]]/.test(normalized) ||
    /expression|@import|url\s*\(|javascript:/i.test(normalized)
  ) {
    return fallback;
  }
  return normalized;
}

function sanitizeCssAlign(value, fallback = 'left') {
  return value === 'left' || value === 'center' || value === 'right' ? value : fallback;
}

function sanitizeCssKey(value, fallback = 'col') {
  const cleaned = String(value ?? '').replace(/[^a-zA-Z0-9_-]/g, '');
  return cleaned || fallback;
}

function sanitizeNumber(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function sanitizeStyleSection(section, fallback) {
  const src = section && typeof section === 'object' ? section : {};
  const fb = fallback && typeof fallback === 'object' ? fallback : {};
  return {
    ...fb,
    ...src,
    fontSizePt: sanitizeNumber(src.fontSizePt ?? fb.fontSizePt, 11),
    align: sanitizeCssAlign(src.align ?? fb.align, 'left')
  };
}

function sanitizeTemplateConfig(rawTemplate = DEFAULT_CUSTOMER_HISTORY_TEMPLATE) {
  const fb = DEFAULT_CUSTOMER_HISTORY_TEMPLATE;
  const page = {
    marginTopMm: sanitizeNumber(rawTemplate?.page?.marginTopMm, fb.page.marginTopMm),
    marginRightMm: sanitizeNumber(rawTemplate?.page?.marginRightMm, fb.page.marginRightMm),
    marginBottomMm: sanitizeNumber(rawTemplate?.page?.marginBottomMm, fb.page.marginBottomMm),
    marginLeftMm: sanitizeNumber(rawTemplate?.page?.marginLeftMm, fb.page.marginLeftMm)
  };
  const companyBase = sanitizeStyleSection(rawTemplate?.company, fb.company);
  const company = {
    ...companyBase,
    detailsFontSizePt: sanitizeNumber(rawTemplate?.company?.detailsFontSizePt, fb.company.detailsFontSizePt)
  };
  const title = sanitizeStyleSection(rawTemplate?.title, fb.title);
  const date = sanitizeStyleSection(rawTemplate?.date, fb.date);
  const customerInfo = sanitizeStyleSection(rawTemplate?.customerInfo, fb.customerInfo);
  const table = {
    ...fb.table,
    ...(rawTemplate?.table || {}),
    headerFontSizePt: sanitizeNumber(rawTemplate?.table?.headerFontSizePt, fb.table.headerFontSizePt),
    rowFontSizePt: sanitizeNumber(rawTemplate?.table?.rowFontSizePt, fb.table.rowFontSizePt),
    bodyFontSizePt: sanitizeNumber(rawTemplate?.table?.bodyFontSizePt, fb.table.bodyFontSizePt ?? fb.table.rowFontSizePt),
    rowMinHeightPt: sanitizeNumber(rawTemplate?.table?.rowMinHeightPt, fb.table.rowMinHeightPt),
    totalLabelFontSizePt: sanitizeNumber(rawTemplate?.table?.totalLabelFontSizePt, fb.table.totalLabelFontSizePt),
    totalValueFontSizePt: sanitizeNumber(rawTemplate?.table?.totalValueFontSizePt, fb.table.totalValueFontSizePt),
    columns: Array.isArray(rawTemplate?.table?.columns)
      ? rawTemplate.table.columns.map((c) => ({
          ...c,
          key: sanitizeCssKey(c?.key, 'col'),
          widthPercent: sanitizeNumber(c?.widthPercent, 10),
          align: sanitizeCssAlign(c?.align, 'left'),
          headerAlign: sanitizeCssAlign(c?.headerAlign, 'center')
        }))
      : fb.table.columns
  };
  const summary = sanitizeStyleSection(rawTemplate?.summary, fb.summary);
  const notes = sanitizeStyleSection(rawTemplate?.notes, fb.notes);
  const signatures = sanitizeStyleSection(rawTemplate?.signatures, fb.signatures);
  const fontFamily = sanitizeCssFontFamily(rawTemplate?.fontFamily, fb.fontFamily);
  return { page, company, title, date, customerInfo, table, summary, notes, signatures, fontFamily };
}

/**
 * Generates the CSS stylesheet matching Template/lichsu.xlsx inspection
 */
export function getCustomerHistoryStyles(rawTemplate = DEFAULT_CUSTOMER_HISTORY_TEMPLATE) {
  const { page, company, title, date, customerInfo, table, summary, notes, signatures, fontFamily } = sanitizeTemplateConfig(rawTemplate);

  return `
    @page {
      size: A4 portrait;
      margin: ${page.marginTopMm}mm ${page.marginRightMm}mm ${page.marginBottomMm}mm ${page.marginLeftMm}mm;
    }

    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    body, html {
      margin: 0;
      padding: 0;
      font-family: ${fontFamily};
      color: #000000;
      background: #ffffff;
    }

    .print-document {
      width: 100%;
      max-width: 210mm;
      margin: 0 auto;
      padding: 0;
      font-family: ${fontFamily};
    }

    /* Screen Preview Paper Simulation */
    @media screen {
      .print-preview-mode {
        background-color: #525659;
        padding: 24px 12px;
        min-height: 100%;
        display: flex;
        justify-content: center;
      }
      .print-preview-mode .print-document {
        background: #ffffff;
        box-shadow: 0 4px 16px rgba(0, 0, 0, 0.25);
        padding: ${page.marginTopMm}mm ${page.marginRightMm}mm ${page.marginBottomMm}mm ${page.marginLeftMm}mm;
        min-height: 297mm;
      }
    }

    /* Document Header Grid */
    .doc-header-grid {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 20px;
      margin-bottom: 16px;
    }

    .company-block {
      flex: 1 1 54%;
      max-width: 56%;
      text-align: ${company.align};
    }

    .company-name {
      font-size: ${company.fontSizePt}pt;
      font-weight: ${company.bold ? "bold" : "normal"};
      text-transform: uppercase;
      margin: 0 0 6px 0;
      line-height: 1.25;
      letter-spacing: 0.2px;
    }

    .company-details {
      font-size: ${company.detailsFontSizePt}pt;
      white-space: pre-line;
      line-height: 1.55;
      color: #222;
    }

    /* Title & Date Block: Centered together */
    .title-block {
      flex: 0 0 44%;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      padding-top: 4px;
    }

    .doc-title {
      font-size: ${title.fontSizePt}pt;
      font-weight: ${title.bold ? "bold" : "normal"};
      line-height: 1.25;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      text-align: center;
      max-width: 190px;
      margin: 0 auto 6px auto;
    }

    .doc-date {
      font-size: ${date.fontSizePt}pt;
      text-align: center;
      margin: 0;
      line-height: 1.3;
      white-space: nowrap;
      color: #111;
    }

    /* Customer Info Block */
    .customer-info-block {
      font-size: ${customerInfo.fontSizePt}pt;
      margin-top: 6px;
      margin-bottom: 16px;
      line-height: 1.55;
    }

    .customer-info-row {
      display: flex;
      align-items: baseline;
      min-height: 26px;
      margin-bottom: 3px;
    }

    .customer-label {
      font-weight: bold;
      width: 145px;
      flex-shrink: 0;
      color: #111;
    }

    .customer-value {
      flex: 1;
      color: #000;
    }

    /* Table container with dynamic minimum height for lower 1/3 footer positioning */
    .table-section {
      min-height: 120mm;
    }

    .history-table {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
      font-size: ${table.rowFontSizePt}pt;
      border: 1px solid #000;
    }

    .history-table thead {
      display: table-header-group;
    }

    .history-table th {
      border: 1px solid #000;
      padding: 8px 3px;
      font-size: ${table.headerFontSizePt}pt;
      font-weight: bold;
      background-color: #ffffff;
      height: 32pt;
      vertical-align: middle;
      text-align: center;
      line-height: 1.25;
      white-space: nowrap;
    }

    .history-table th:first-child,
    .history-table th.col-stt {
      padding: 6px 1px !important;
      font-size: 8.5pt !important;
      letter-spacing: -0.3px !important;
      white-space: nowrap !important;
    }

    .history-table td {
      border: 1px solid #000;
      padding: 7px 6px;
      min-height: ${table.rowMinHeightPt}pt;
      vertical-align: middle;
      line-height: 1.4;
    }

    .history-table td.col-stt {
      padding: 7px 2px;
      white-space: nowrap;
    }

    .history-table td.col-name {
      padding: 7px 8px;
      word-break: normal;
      overflow-wrap: break-word;
    }

    .history-table td.col-date,
    .history-table td.col-qty,
    .history-table td.col-price,
    .history-table td.col-discount,
    .history-table td.col-total {
      white-space: nowrap;
      padding: 7px 5px;
    }

    .history-table td.col-unit {
      white-space: normal;
      word-break: keep-all;
      overflow-wrap: break-word;
      hyphens: none;
      -webkit-hyphens: none;
      line-height: 1.15;
      padding: 6px 2px;
      text-align: center;
      overflow: visible;
    }

    .history-table td.col-unit.dense-unit {
      font-size: 8.8pt;
      letter-spacing: -0.2px;
    }

    .history-table td.col-unit.very-dense-unit {
      font-size: 7.8pt;
      letter-spacing: -0.3px;
    }

    .history-table td.col-unit.ultra-dense-unit {
      font-size: 7.0pt;
      letter-spacing: -0.35px;
    }

    .history-table tr {
      page-break-inside: avoid;
    }

    .total-row td {
      border: 1px solid #000;
      height: 30pt;
      vertical-align: middle;
      padding: 7px 8px;
    }

    .total-label-cell {
      font-size: ${table.totalLabelFontSizePt}pt;
      font-weight: bold;
      text-align: center;
      letter-spacing: 0.5px;
    }

    .total-value-cell {
      font-size: ${table.totalValueFontSizePt}pt;
      font-weight: bold;
      text-align: right;
      white-space: nowrap;
    }

    /* Dynamic Footer Section */
    .invoice-summary-block {
      page-break-inside: avoid !important;
      break-inside: avoid !important;
      width: 100%;
    }

    .invoice-signature-block,
    .doc-footer-group {
      page-break-inside: avoid !important;
      break-inside: avoid !important;
      margin-top: 14px;
    }

    .amount-words-block {
      font-size: ${summary.fontSizePt}pt;
      font-weight: ${summary.bold ? "bold" : "normal"};
      margin-bottom: 12px;
      line-height: 1.5;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }

    .notes-block {
      font-size: ${notes.fontSizePt}pt;
      white-space: pre-line;
      line-height: 1.5;
      margin-bottom: 24px;
      color: #222;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }

    .signatures-block {
      display: grid;
      grid-template-columns: 1fr 1fr;
      margin-top: 20px;
      margin-bottom: 60px;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }

    .signature-col {
      text-align: center;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }

    .signature-title {
      font-size: ${signatures.fontSizePt}pt;
      font-weight: bold;
      margin-bottom: 6px;
    }

    .signature-subtitle {
      font-size: ${signatures.fontSizePt}pt;
      font-style: italic;
      color: #333;
    }

    /* Print media overrides */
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
      .print-preview-mode .print-document {
        box-shadow: none;
        padding: 0;
        min-height: auto;
      }
      .no-print {
        display: none !important;
      }
    }
  `;
}

/**
 * Pure template render function
 * Compiles template + payload into HTML string
 */
export function renderCustomerHistoryHtml(
  template = DEFAULT_CUSTOMER_HISTORY_TEMPLATE,
  payload,
  options = {}
) {
  const { company, title, date, customerInfo, table, summary, notes, signatures } = sanitizeTemplateConfig(template);

  // Column definitions
  const columns = table.columns;

  // Render Table Header
  const theadHtml = `
    <thead>
      <tr>
        ${columns.map((col) => `
          <th style="width: ${col.widthPercent}%; text-align: ${col.headerAlign};">${escapeHtml(col.label)}</th>
        `).join("")}
      </tr>
    </thead>
  `;

  // Render Table Body
  const rows = payload?.lines || [];

  const tbodyHtml = `
    <tbody>
      ${rows.map((line, idx) => {
        const itemIndex = line.index ?? (idx + 1);
        const productName = line.productName || "";
        const note = line.note || line.date || "";
        const unit = line.unit || "";
        const unitClean = String(unit || "").trim();
        const isUnitUltraDense = unitClean.length >= 11;
        const isUnitVeryDense = unitClean.length >= 8 || unitClean.includes(" ");
        const isUnitDense = unitClean.length >= 6;
        const unitClass = isUnitUltraDense
          ? " dense-unit very-dense-unit ultra-dense-unit"
          : (isUnitVeryDense ? " dense-unit very-dense-unit" : (isUnitDense ? " dense-unit" : ""));
        const quantityStr = formatQty(line.quantity);
        const unitPriceStr = formatMoney(line.unitPrice);
        const discountStr = (line.discountAmount && line.discountAmount > 0) ? formatMoney(line.discountAmount) : "";
        const lineTotalStr = formatMoney(line.lineTotal);

        return `
          <tr>
            <td class="col-stt" style="text-align: center;">${escapeHtml(itemIndex)}</td>
            <td class="col-name cell-text" style="text-align: left;">${escapeHtml(productName)}</td>
            <td class="col-date" style="text-align: center;">${escapeHtml(note)}</td>
            <td class="col-unit${unitClass}" style="text-align: center;">${escapeHtml(unit)}</td>
            <td class="col-qty cell-num" style="text-align: right;">${quantityStr}</td>
            <td class="col-price cell-num" style="text-align: right;">${unitPriceStr}</td>
            <td class="col-discount cell-num" style="text-align: right;">${discountStr}</td>
            <td class="col-total cell-num" style="text-align: right;">${lineTotalStr}</td>
          </tr>
        `;
      }).join("")}
      <!-- Total Row matching Excel lichsu.xlsx Row 21 -->
      <tr class="total-row">
        <td style="text-align: center;"></td>
        <td colspan="3" class="total-label-cell">${escapeHtml(payload?.summary?.totalLabel || "CỘNG")}</td>
        <td style="text-align: center;"></td>
        <td style="text-align: center;"></td>
        <td colspan="2" class="total-value-cell">${formatMoney(payload?.summary?.linesTotal ?? 0)}</td>
      </tr>
    </tbody>
  `;

  const amountText = payload?.summary?.amountText || `${summary.amountInWordsPrefix} ${payload?.summary?.amountInWords || ""}`;

  return `
    <div class="print-document">
      <!-- Header block -->
      <div class="doc-header-grid">
        <div class="company-block">
          <div class="company-name">${escapeHtml(company.name)}</div>
          <div class="company-details">${escapeHtml(company.details)}</div>
        </div>
        <div class="title-block">
          <div class="doc-title">${escapeHtml(title.text)}</div>
          <div class="doc-date">${escapeHtml(date.prefix)} ${escapeHtml(payload?.date || "")}</div>
        </div>
      </div>

      <!-- Customer info block -->
      <div class="customer-info-block">
        <div class="customer-info-row">
          <div class="customer-label">${escapeHtml(customerInfo.labels.name)}</div>
          <div class="customer-value" style="font-weight: bold;">${escapeHtml(payload?.header?.customerName || "")}</div>
        </div>
        <div class="customer-info-row">
          <div class="customer-label">${escapeHtml(customerInfo.labels.address)}</div>
          <div class="customer-value">${escapeHtml(payload?.header?.address || "")}</div>
        </div>
        <div class="customer-info-row">
          <div class="customer-label">${escapeHtml(customerInfo.labels.phone)}</div>
          <div class="customer-value">${escapeHtml(payload?.header?.phone || "")}</div>
        </div>
      </div>

      <!-- Table Section -->
      <div class="table-section">
        <table class="history-table">
          ${theadHtml}
          ${tbodyHtml}
        </table>
      </div>

      <!-- Dynamic Footer Group -->
      <div class="invoice-summary-block">
        <!-- Summary / Amount in words -->
        <div class="amount-words-block">${escapeHtml(amountText)}</div>
      </div>

      <div class="invoice-signature-block doc-footer-group">
        <!-- Notes block -->
        <div class="notes-block">${escapeHtml(notes.text)}</div>

        <!-- Signatures block -->
        <div class="signatures-block">
          <div class="signature-col">
            <div class="signature-title">${escapeHtml(signatures.buyerTitle)}</div>
            <div class="signature-subtitle">${escapeHtml(signatures.subtitle)}</div>
          </div>
          <div class="signature-col">
            <div class="signature-title">${escapeHtml(signatures.sellerTitle)}</div>
            <div class="signature-subtitle">${escapeHtml(signatures.subtitle)}</div>
          </div>
        </div>
      </div>
    </div>
  `;
}

/**
 * Generates full standalone HTML document (for iframe preview or direct window.print)
 */
export function generateCustomerHistoryPrintDocument(
  template = DEFAULT_CUSTOMER_HISTORY_TEMPLATE,
  payload,
  options = {}
) {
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
