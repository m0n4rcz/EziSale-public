import { PrintTemplate } from '../types';
import {
  escapeHtml,
  formatMoney,
  formatQty,
  roundPercent,
  getBasePrintStyles,
  normalizeTableColumns,
  sanitizeCssNumber,
  sanitizeCssAlign,
  sanitizeCssKey
} from './commonStyles';

export function renderDebtStatementHtml(
  template: PrintTemplate,
  payload: any,
  options: { isPreview?: boolean } = {}
): string {
  const company = template.company || { name: 'EZISALE SHOWROOM THỦ ĐỨC', details: '', fontSizePt: 15, detailsFontSizePt: 10, align: 'left', bold: true };
  const title = template.title || { text: 'CÔNG NỢ CHI TIẾT KHÁCH HÀNG', fontSizePt: 18, bold: true, align: 'center' };
  const table = template.table || {
    headerFontSizePt: 11,
    rowFontSizePt: 10.5,
    rowMinHeightPt: 22,
    totalLabelFontSizePt: 11,
    totalValueFontSizePt: 11.5,
    columns: []
  };
  const signatures = template.signatures || { buyerTitle: 'Khách hàng', sellerTitle: 'Người lập biểu', subtitle: '(Ký, họ tên)', fontSizePt: 11 };

  const customer = payload?.customer || {};
  const fromDate = payload?.fromDate || '';
  const toDate = payload?.toDate || '';
  const dateRangeStr = (fromDate && toDate) ? `Từ ngày ${fromDate} Đến ngày ${toDate}` : '';

  const openingBal = Number(payload?.openingBalance ?? 0);
  const closingBal = Number(payload?.closingBalance ?? 0);
  const openingDebt = Math.max(0, Number(payload?.openingDebt ?? openingBal));
  const openingCredit = Math.max(0, Number(payload?.openingCredit ?? -openingBal));
  const closingDebt = Math.max(0, Number(payload?.closingDebt ?? closingBal));
  const closingCredit = Math.max(0, Number(payload?.closingCredit ?? -closingBal));
  const openingLabel = openingCredit > 0 ? 'Dư có đầu kỳ' : 'Nợ đầu kỳ';
  const openingAmount = openingCredit > 0 ? openingCredit : openingDebt;
  const closingLabel = closingCredit > 0 ? 'Dư có cuối kỳ' : 'Nợ cuối kỳ';
  const closingAmount = closingCredit > 0 ? closingCredit : closingDebt;
  const totalDebtInc = Number(payload?.totalDebtIncrease ?? payload?.totalSales ?? 0);
  const totalDebtDec = Number(payload?.totalDebtDecrease ?? payload?.totalPaid ?? 0);

  function getDebtNumberDenseClass(str: string): string {
    if (str.length >= 13) return ' data-cell-ultra-dense-number';
    if (str.length >= 10) return ' data-cell-very-dense-number';
    if (str.length >= 8) return ' data-cell-dense-number';
    return '';
  }

  const DEBT_STATEMENT_DEFAULT_COLUMNS = [
    { key: 'date', label: 'Thời gian', widthPercent: 10.5, align: 'center', headerAlign: 'center' },
    { key: 'documentCode', label: 'Mã', widthPercent: 10.5, align: 'center', headerAlign: 'center' },
    { key: 'description', label: 'Diễn giải', widthPercent: 18.0, align: 'left', headerAlign: 'center' },
    { key: 'unit', label: 'ĐVT', widthPercent: 3.5, align: 'center', headerAlign: 'center' },
    { key: 'quantity', label: 'Số lượng', widthPercent: 5.0, align: 'right', headerAlign: 'center' },
    { key: 'unitPrice', label: 'Đơn giá', widthPercent: 8.0, align: 'right', headerAlign: 'center' },
    { key: 'discount', label: 'Giảm giá', widthPercent: 5.5, align: 'right', headerAlign: 'center' },
    { key: 'vat', label: 'VAT', widthPercent: 3.5, align: 'right', headerAlign: 'center' },
    { key: 'finalPrice', label: 'Giá bán/trả', widthPercent: 8.0, align: 'right', headerAlign: 'center' },
    { key: 'lineTotal', label: 'Thành tiền', widthPercent: 8.5, align: 'right', headerAlign: 'center' },
    { key: 'debtIncrease', label: 'Ghi nợ', widthPercent: 9.5, align: 'right', headerAlign: 'center' },
    { key: 'debtDecrease', label: 'Ghi có', widthPercent: 9.5, align: 'right', headerAlign: 'center' }
  ];

  const DEBT_STATEMENT_MIN_COL_WIDTHS: Record<string, number> = {
    date: 10.0,
    documentCode: 10.0,
    description: 17.0,
    unit: 3.0,
    quantity: 4.5,
    unitPrice: 7.5,
    discount: 5.0,
    vat: 3.0,
    finalPrice: 7.5,
    lineTotal: 8.0,
    debtIncrease: 8.5,
    debtDecrease: 8.5
  };

  const rawColumns = (table.columns && table.columns.length > 0)
    ? table.columns.filter((c) => c.visible !== false)
    : DEBT_STATEMENT_DEFAULT_COLUMNS;
  const columns = normalizeTableColumns(rawColumns, DEBT_STATEMENT_MIN_COL_WIDTHS);

  const theadHtml = `
    <colgroup>
      ${columns.map((col) => `<col style="width: ${sanitizeCssNumber(col.widthPercent, 8, { min: 0, max: 100 })}%;">`).join('')}
    </colgroup>
    <thead>
      <tr>
        ${columns.map((col) => {
          const isIndex = col.key === 'index';
          const fontSize = isIndex ? '8.5pt' : `${sanitizeCssNumber(table.headerFontSizePt, 11, { min: 6, max: 36 })}pt`;
          const padding = isIndex ? 'padding: 6px 1px;' : '';
          const letterSpacing = isIndex ? 'letter-spacing: -0.3px;' : '';
          return `
          <th class="th-${sanitizeCssKey(col.key, 'col')}" style="text-align: ${sanitizeCssAlign(col.headerAlign, 'center')}; font-size: ${fontSize}; ${letterSpacing} ${padding}">
            ${escapeHtml(col.label)}
          </th>
        `;}).join('')}
      </tr>
    </thead>
  `;

  const rows = payload?.rows || [];
  const tbodyHtml = `
    <tbody>
      ${rows.map((row: any) => {
        const isOpening = row.rowKind === 'opening' || row.documentType === 'opening';
        const isItem = row.rowKind === 'item';
        const isTx = row.rowKind === 'transaction' || (!isOpening && !isItem && (row.debtIncrease || row.debtDecrease || row.documentCode));

        // Column "Thời gian": only transaction rows display date/time
        const dateStr = isTx ? (row.date || '') : '';

        // Column "Mã": strictly documentCode for transaction row, strictly productCode for item row, empty for opening
        let code = '';
        if (isItem) {
          code = row.productCode || '';
        } else if (isTx) {
          code = row.documentCode || '';
        }

        let codeHtml = '';
        if (code) {
          if (isTx) {
            const hyphenIdx = code.indexOf('-');
            if (hyphenIdx !== -1) {
              const prefix = code.slice(0, hyphenIdx + 1);
              const numPart = code.slice(hyphenIdx + 1);
              codeHtml = `<div class="code-prefix">${escapeHtml(prefix)}</div><div class="code-number">${escapeHtml(numPart)}</div>`;
            } else {
              codeHtml = `<div class="code-number">${escapeHtml(code)}</div>`;
            }
          } else {
            codeHtml = escapeHtml(code);
          }
        }

        const desc = row.description || row.productName || '';
        const unit = row.unit || '';
        const qty = row.quantity !== undefined && row.quantity !== null ? formatQty(row.quantity) : '';
        const price = row.unitPrice !== undefined && row.unitPrice !== null ? formatMoney(row.unitPrice) : '';
        const disc = (row.discountType === 'percent' && Number(row.discountValue) > 0)
          ? `${formatQty(roundPercent(row.discountValue), { useDot: true })}%`
          : (row.discountText || (row.discount ? formatMoney(row.discount) : ''));
        const vat = row.vat ? `${row.vat}%` : '';
        const finalP = row.finalPrice !== undefined && row.finalPrice !== null ? formatMoney(row.finalPrice) : '';
        const lineTot = row.lineTotal !== undefined && row.lineTotal !== null ? formatMoney(row.lineTotal) : '';
        const inc = row.debtIncrease ? formatMoney(row.debtIncrease) : '';
        const dec = row.debtDecrease ? formatMoney(row.debtDecrease) : '';

        const safeRowFontSize = sanitizeCssNumber(table.rowFontSizePt, 10.5, { min: 6, max: 36 });
        const trStyle = isTx
          ? `font-weight: bold; background-color: #f8fafc; font-size: ${safeRowFontSize}pt;`
          : `font-size: ${safeRowFontSize}pt;`;

        return `
          <tr class="data-row" style="${trStyle}">
            <td class="data-cell-date">${escapeHtml(dateStr)}</td>
            <td class="data-cell-code">${codeHtml}</td>
            <td class="data-cell-note">${escapeHtml(desc)}</td>
            <td class="data-cell-unit">${escapeHtml(unit)}</td>
            <td class="data-cell-number${getDebtNumberDenseClass(qty)}">${qty}</td>
            <td class="data-cell-number${getDebtNumberDenseClass(price)}">${price}</td>
            <td class="data-cell-number${getDebtNumberDenseClass(disc)}">${escapeHtml(disc)}</td>
            <td class="data-cell-number${getDebtNumberDenseClass(vat)}">${escapeHtml(vat)}</td>
            <td class="data-cell-number${getDebtNumberDenseClass(finalP)}">${finalP}</td>
            <td class="data-cell-number${getDebtNumberDenseClass(lineTot)}">${lineTot}</td>
            <td class="data-cell-number${getDebtNumberDenseClass(inc)}">${inc}</td>
            <td class="data-cell-number${getDebtNumberDenseClass(dec)}">${dec}</td>
          </tr>
        `;
      }).join('')}
      <tr class="total-row" style="font-weight: bold; font-size: ${Math.min(10.5, sanitizeCssNumber(table.totalValueFontSizePt, 10.5, { min: 6, max: 36 }))}pt;">
        <td colspan="10" style="text-align: center;">TỔNG CỘNG PHÁT SINH</td>
        <td style="text-align: right;" class="data-cell-number${getDebtNumberDenseClass(formatMoney(totalDebtInc))}">${formatMoney(totalDebtInc)}</td>
        <td style="text-align: right;" class="data-cell-number${getDebtNumberDenseClass(formatMoney(totalDebtDec))}">${formatMoney(totalDebtDec)}</td>
      </tr>
    </tbody>
  `;

  return `
    <div class="print-document">
      <!-- Header grid -->
      <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 12px;">
        <div style="font-size: ${sanitizeCssNumber(company.detailsFontSizePt, 10, { min: 6, max: 36 })}pt; line-height: 1.4;">
          <div style="font-weight: bold; font-size: ${sanitizeCssNumber(company.fontSizePt, 15, { min: 6, max: 48 })}pt; text-transform: uppercase;">${escapeHtml(company.name)}</div>
          <div style="white-space: pre-line;">${escapeHtml(company.details)}</div>
        </div>
        <div style="text-align: center; flex: 1; padding: 0 20px;">
          <div style="font-size: ${sanitizeCssNumber(title.fontSizePt, 18, { min: 6, max: 48 })}pt; font-weight: bold; text-transform: uppercase; margin-bottom: 4px;">${escapeHtml(title.text)}</div>
          ${dateRangeStr ? `<div style="font-size: 11pt; font-style: italic;">${escapeHtml(dateRangeStr)}</div>` : ''}
        </div>
      </div>

      <!-- Customer Summary Box matching bangkecongnonew.xlsx Rows 6-8 -->
      <div style="display: grid; grid-template-columns: 1.5fr 1fr; gap: 15px; border: 1px solid #000; padding: 8px 12px; margin-bottom: 12px; font-size: 11pt; line-height: 1.5;">
        <div>
          <div><span style="font-weight: bold;">Khách hàng:</span> ${escapeHtml(customer.name || '')}</div>
          <div><span style="font-weight: bold;">Mã KH:</span> ${escapeHtml(customer.code || customer.id || '')}</div>
          <div><span style="font-weight: bold;">Điện thoại:</span> ${escapeHtml(customer.phone || '')}</div>
          <div><span style="font-weight: bold;">Địa chỉ:</span> ${escapeHtml(customer.address || '')}</div>
        </div>
        <div style="border-left: 1px solid #ccc; padding-left: 15px;">
          <div style="display: flex; justify-content: space-between;">
            <span style="font-weight: bold;">${openingLabel}:</span>
            <span class="nowrap font-bold">${formatMoney(openingAmount)}</span>
          </div>
          <div style="display: flex; justify-content: space-between;">
            <span>Phát sinh trong kỳ:</span>
            <span class="nowrap">${formatMoney(totalDebtInc - totalDebtDec)}</span>
          </div>
          <div style="display: flex; justify-content: space-between; font-weight: bold; color: #b91c1c; border-top: 1px solid #ddd; padding-top: 2px;">
            <span>${closingLabel}:</span>
            <span class="nowrap">${formatMoney(closingAmount)}</span>
          </div>
        </div>
      </div>

      <style>
        .debt-statement-table {
          width: 100%;
          table-layout: fixed;
          border-collapse: collapse;
          border: 1px solid #000;
        }
        .debt-statement-table tr.data-row {
          height: auto;
        }
        .debt-statement-table td {
          border: 1px solid #000;
          height: auto;
          vertical-align: middle;
          padding: 5px 3.5px;
          line-height: 1.35;
          box-sizing: border-box;
          overflow: hidden;
          text-overflow: clip;
        }
        .debt-statement-table .data-cell-date {
          white-space: pre-line;
          word-break: keep-all;
          overflow-wrap: normal;
          font-variant-numeric: tabular-nums;
          padding: 5px 3px;
          text-align: center;
          line-height: 1.25;
          font-size: 9pt;
        }
        .debt-statement-table .data-cell-code {
          word-break: break-all;
          overflow-wrap: break-word;
          font-variant-numeric: tabular-nums;
          letter-spacing: -0.15px;
          padding: 5px 2px;
          text-align: center;
          line-height: 1.25;
          font-size: 9pt;
        }
        .debt-statement-table .data-cell-code .code-prefix,
        .debt-statement-table .data-cell-code .code-number {
          display: block;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: clip;
        }
        .debt-statement-table .data-cell-note {
          white-space: normal;
          word-break: normal;
          overflow-wrap: break-word;
          line-height: 1.35;
          padding: 5px 4px;
          text-align: left;
        }
        .debt-statement-table .data-cell-unit {
          white-space: nowrap;
          padding: 5px 2px;
          text-align: center;
        }
        .debt-statement-table .data-cell-number {
          white-space: nowrap;
          overflow-wrap: normal;
          word-break: normal;
          font-variant-numeric: tabular-nums;
          padding: 5px 3.5px;
          text-align: right;
          overflow: hidden;
          text-overflow: clip;
        }
        .debt-statement-table .data-cell-dense-number {
          font-size: 8.8pt !important;
          letter-spacing: -0.2px;
        }
        .debt-statement-table .data-cell-very-dense-number {
          font-size: 7.8pt !important;
          letter-spacing: -0.3px;
        }
        .debt-statement-table .data-cell-ultra-dense-number {
          font-size: 7.0pt !important;
          letter-spacing: -0.35px;
        }
        .debt-statement-table .total-row td {
          border: 1px solid #000;
          padding: 6px 3.5px;
          line-height: 1.35;
          vertical-align: middle;
          overflow: hidden;
          text-overflow: clip;
        }
      </style>
      <table class="data-table debt-statement-table">
        ${theadHtml}
        ${tbodyHtml}
      </table>

      <div class="invoice-signature-block doc-footer-group" style="page-break-inside: avoid !important; break-inside: avoid !important;">
        <div style="text-align: right; margin-top: 10px; font-style: italic; font-size: 10.5pt;">
          ${payload?.printDate ? `Ngày ${escapeHtml(payload.printDate)}` : ''}
        </div>
        <div class="signatures-block" style="margin-top: 15px; page-break-inside: avoid !important; break-inside: avoid !important;">
          <div class="signature-col">
            <div class="signature-title" style="font-size: ${sanitizeCssNumber(signatures.fontSizePt, 11, { min: 6, max: 36 })}pt;">${escapeHtml(signatures.buyerTitle)}</div>
            <div class="signature-subtitle" style="font-size: ${sanitizeCssNumber(signatures.fontSizePt, 11, { min: 6, max: 36 })}pt;">${escapeHtml(signatures.subtitle)}</div>
          </div>
          <div class="signature-col">
            <div class="signature-title" style="font-size: ${sanitizeCssNumber(signatures.fontSizePt, 11, { min: 6, max: 36 })}pt;">${escapeHtml(signatures.sellerTitle)}</div>
            <div class="signature-subtitle" style="font-size: ${sanitizeCssNumber(signatures.fontSizePt, 11, { min: 6, max: 36 })}pt;">${escapeHtml(signatures.subtitle)}</div>
          </div>
          <div class="signature-col">
            <div class="signature-title" style="font-size: ${sanitizeCssNumber(signatures.fontSizePt, 11, { min: 6, max: 36 })}pt;">TM Công ty</div>
            <div class="signature-subtitle" style="font-size: ${sanitizeCssNumber(signatures.fontSizePt, 11, { min: 6, max: 36 })}pt;">${escapeHtml(signatures.subtitle)}</div>
          </div>
        </div>
      </div>
    </div>
  `;
}

export function generateDebtStatementPrintDocument(
  template: PrintTemplate,
  payload: any,
  options: { isPreview?: boolean } = {}
): string {
  const styles = getBasePrintStyles(template.page, template.fontFamily);
  const bodyContent = renderDebtStatementHtml(template, payload, options);
  const modeClass = options.isPreview ? 'print-preview-mode' : '';

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(template.title?.text || 'Bảng kê công nợ')} - ${escapeHtml(payload?.customer?.name || '')}</title>
  <style>${styles}</style>
</head>
<body class="${modeClass}">
  ${bodyContent}
</body>
</html>`;
}
