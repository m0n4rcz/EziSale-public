import { PrintTemplate } from '../types';
import {
  escapeHtml,
  formatMoney,
  getBasePrintStyles,
  sanitizeCssNumber,
  sanitizeCssAlign,
  sanitizeCssKey
} from './commonStyles';

export function renderDebtSummaryHtml(
  template: PrintTemplate,
  payload: any,
  options: { isPreview?: boolean } = {}
): string {
  const company = template.company || { name: 'EZISALE SHOWROOM THỦ ĐỨC', details: '', fontSizePt: 15, detailsFontSizePt: 10, align: 'left', bold: true };
  const title = template.title || { text: 'BÁO CÁO CÔNG NỢ', fontSizePt: 19, bold: true, align: 'center' };
  const table = template.table || {
    headerFontSizePt: 11.5,
    rowFontSizePt: 11,
    rowMinHeightPt: 24,
    totalLabelFontSizePt: 11.5,
    totalValueFontSizePt: 12,
    columns: []
  };
  const summary = template.summary || { amountInWordsPrefix: 'Số tiền viết bằng chữ:', fontSizePt: 11.5, bold: true };
  const signatures = template.signatures || { buyerTitle: 'Người lập biểu', sellerTitle: 'Chủ cửa hàng / Quản lý', subtitle: '(Ký, họ tên)', fontSizePt: 11 };

  const fromDate = payload?.fromDate || '';
  const toDate = payload?.toDate || '';
  const dateRangeStr = (fromDate && toDate) ? `Từ ngày ${fromDate} Đến ngày ${toDate}` : '';

  function getSummaryNumberDenseClass(str: string): string {
    if (str.length >= 13) return ' data-cell-very-dense-number';
    if (str.length >= 10) return ' data-cell-dense-number';
    return '';
  }

  const columns = (table.columns && table.columns.length > 0)
    ? table.columns.filter((c) => c.visible !== false)
    : [
        { key: 'index', label: 'STT', widthPercent: 5.0, align: 'center', headerAlign: 'center' },
        { key: 'code', label: 'Mã KH', widthPercent: 10.0, align: 'center', headerAlign: 'center' },
        { key: 'name', label: 'Tên khách hàng', widthPercent: 26.0, align: 'left', headerAlign: 'center' },
        { key: 'phone', label: 'Điện thoại', widthPercent: 10.0, align: 'center', headerAlign: 'center' },
        { key: 'openingDebt', label: 'Nợ đầu kỳ', widthPercent: 12.5, align: 'right', headerAlign: 'center' },
        { key: 'salesIncrease', label: 'Phát sinh tăng', widthPercent: 12.0, align: 'right', headerAlign: 'center' },
        { key: 'debtDecrease', label: 'Phát sinh giảm', widthPercent: 12.0, align: 'right', headerAlign: 'center' },
        { key: 'closingDebt', label: 'Nợ cuối kỳ', widthPercent: 12.5, align: 'right', headerAlign: 'center' }
      ];

  const theadHtml = `
    <colgroup>
      ${columns.map((col) => `<col style="width: ${sanitizeCssNumber(col.widthPercent, 10, { min: 0, max: 100 })}%;">`).join('')}
    </colgroup>
    <thead>
      <tr>
        ${columns.map((col) => {
          const isIndex = col.key === 'index';
          const fontSize = isIndex ? '8.5pt' : `${sanitizeCssNumber(table.headerFontSizePt, 11.5, { min: 6, max: 36 })}pt`;
          const padding = isIndex ? 'padding: 6px 1px;' : '';
          const letterSpacing = isIndex ? 'letter-spacing: -0.3px;' : '';
          return `
          <th class="th-${sanitizeCssKey(col.key, 'col')}" style="width: ${sanitizeCssNumber(col.widthPercent, 10, { min: 0, max: 100 })}%; text-align: ${sanitizeCssAlign(col.headerAlign, 'center')}; font-size: ${fontSize}; ${letterSpacing} ${padding}">
            ${escapeHtml(col.label)}
          </th>
        `;}).join('')}
      </tr>
    </thead>
  `;

  const customers = payload?.customers || [];
  let totOpening = 0;
  let totIncrease = 0;
  let totDecrease = 0;
  let totClosing = 0;

  const tbodyHtml = `
    <tbody>
      ${customers.map((c: any, idx: number) => {
        const itemIdx = c.index ?? (idx + 1);
        const code = c.code || '';
        const name = c.name || '';
        const phone = c.phone || '';
        const opening = Number(c.openingDebt ?? c.openingBalance ?? 0);
        const increase = Number(c.debtIncrease ?? c.salesIncrease ?? c.periodSales ?? 0);
        const decrease = Number(c.debtDecrease ?? (Number(c.periodPaid || 0) + Number(c.periodReduction || 0)));
        const closing = Number(c.closingDebt ?? c.closingBalance ?? 0);

        totOpening += opening;
        totIncrease += increase;
        totDecrease += decrease;
        totClosing += closing;

        return `
          <tr style="min-height: ${sanitizeCssNumber(table.rowMinHeightPt, 24, { min: 0, max: 200 })}pt; font-size: ${sanitizeCssNumber(table.rowFontSizePt, 11, { min: 6, max: 36 })}pt;">
            <td style="text-align: center;" class="nowrap">${escapeHtml(itemIdx)}</td>
            <td style="text-align: center;" class="nowrap">${escapeHtml(code)}</td>
            <td style="text-align: left; word-break: normal; overflow-wrap: break-word;">${escapeHtml(name)}</td>
            <td style="text-align: center;" class="nowrap">${escapeHtml(phone)}</td>
            <td style="text-align: right;" class="nowrap data-cell-number${getSummaryNumberDenseClass(formatMoney(opening))}">${formatMoney(opening)}</td>
            <td style="text-align: right;" class="nowrap data-cell-number${getSummaryNumberDenseClass(formatMoney(increase))}">${formatMoney(increase)}</td>
            <td style="text-align: right;" class="nowrap data-cell-number${getSummaryNumberDenseClass(formatMoney(decrease))}">${formatMoney(decrease)}</td>
            <td style="text-align: right;" class="nowrap font-bold data-cell-number${getSummaryNumberDenseClass(formatMoney(closing))}">${formatMoney(closing)}</td>
          </tr>
        `;
      }).join('')}
      <tr class="total-row" style="font-weight: bold; font-size: ${Math.min(11.5, sanitizeCssNumber(table.totalValueFontSizePt, 11.5, { min: 6, max: 36 }))}pt;">
        <td colspan="4" style="text-align: center;">CỘNG TỔNG CỘNG</td>
        <td style="text-align: right;" class="nowrap data-cell-number${getSummaryNumberDenseClass(formatMoney(payload?.summary?.totalOpening ?? totOpening))}">${formatMoney(payload?.summary?.totalOpening ?? totOpening)}</td>
        <td style="text-align: right;" class="nowrap data-cell-number${getSummaryNumberDenseClass(formatMoney(payload?.summary?.totalIncrease ?? totIncrease))}">${formatMoney(payload?.summary?.totalIncrease ?? totIncrease)}</td>
        <td style="text-align: right;" class="nowrap data-cell-number${getSummaryNumberDenseClass(formatMoney(payload?.summary?.totalDecrease ?? totDecrease))}">${formatMoney(payload?.summary?.totalDecrease ?? totDecrease)}</td>
        <td style="text-align: right;" class="nowrap font-bold data-cell-number${getSummaryNumberDenseClass(formatMoney(payload?.summary?.totalClosing ?? totClosing))}">${formatMoney(payload?.summary?.totalClosing ?? totClosing)}</td>
      </tr>
    </tbody>
  `;

  const amountWords = payload?.amountInWords || payload?.summary?.amountInWords || '';

  return `
    <div class="print-document">
      <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 15px;">
        <div style="font-size: ${sanitizeCssNumber(company.detailsFontSizePt, 10, { min: 6, max: 36 })}pt; line-height: 1.4;">
          <div style="font-weight: bold; font-size: ${sanitizeCssNumber(company.fontSizePt, 15, { min: 6, max: 48 })}pt; text-transform: uppercase;">${escapeHtml(company.name)}</div>
          <div style="white-space: pre-line;">${escapeHtml(company.details)}</div>
        </div>
        <div style="text-align: center; flex: 1; padding: 0 20px;">
          <div style="font-size: ${sanitizeCssNumber(title.fontSizePt, 19, { min: 6, max: 48 })}pt; font-weight: bold; text-transform: uppercase; margin-bottom: 4px;">${escapeHtml(title.text)}</div>
          ${dateRangeStr ? `<div style="font-size: 11pt; font-style: italic;">${escapeHtml(dateRangeStr)}</div>` : ''}
        </div>
      </div>

      <style>
        .debt-summary-table td {
          overflow: hidden;
          text-overflow: clip;
          padding: 5px 4px;
        }
        .debt-summary-table .data-cell-dense-number {
          font-size: 9.5pt !important;
          letter-spacing: -0.15px;
        }
        .debt-summary-table .data-cell-very-dense-number {
          font-size: 8.5pt !important;
          letter-spacing: -0.25px;
        }
      </style>
      <table class="data-table debt-summary-table">
        ${theadHtml}
        ${tbodyHtml}
      </table>

      ${amountWords ? `
        <div class="invoice-summary-block" style="page-break-inside: avoid !important; break-inside: avoid !important; width: 100%;">
          <div class="amount-words-block" style="font-size: ${sanitizeCssNumber(summary.fontSizePt, 11, { min: 6, max: 36 })}pt; font-weight: ${summary.bold ? 'bold' : 'normal'}; page-break-inside: avoid !important; break-inside: avoid !important;">
            ${escapeHtml(summary.amountInWordsPrefix)} ${escapeHtml(amountWords)}
          </div>
        </div>
      ` : ''}

      <div class="invoice-signature-block doc-footer-group" style="page-break-inside: avoid !important; break-inside: avoid !important; width: 100%;">
        <div class="signatures-block" style="margin-top: 25px; page-break-inside: avoid !important; break-inside: avoid !important;">
          <div class="signature-col">
            <div class="signature-title" style="font-size: ${sanitizeCssNumber(signatures.fontSizePt, 11, { min: 6, max: 36 })}pt;">${escapeHtml(signatures.buyerTitle)}</div>
            <div class="signature-subtitle" style="font-size: ${sanitizeCssNumber(signatures.fontSizePt, 11, { min: 6, max: 36 })}pt;">${escapeHtml(signatures.subtitle)}</div>
          </div>
          <div class="signature-col">
            <div class="signature-title" style="font-size: ${sanitizeCssNumber(signatures.fontSizePt, 11, { min: 6, max: 36 })}pt;">${escapeHtml(signatures.sellerTitle)}</div>
            <div class="signature-subtitle" style="font-size: ${sanitizeCssNumber(signatures.fontSizePt, 11, { min: 6, max: 36 })}pt;">${escapeHtml(signatures.subtitle)}</div>
          </div>
        </div>
      </div>
    </div>
  `;
}

export function generateDebtSummaryPrintDocument(
  template: PrintTemplate,
  payload: any,
  options: { isPreview?: boolean } = {}
): string {
  const styles = getBasePrintStyles(template.page, template.fontFamily);
  const bodyContent = renderDebtSummaryHtml(template, payload, options);
  const modeClass = options.isPreview ? 'print-preview-mode' : '';

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(template.title?.text || 'Báo cáo công nợ')}</title>
  <style>${styles}</style>
</head>
<body class="${modeClass}">
  ${bodyContent}
</body>
</html>`;
}
