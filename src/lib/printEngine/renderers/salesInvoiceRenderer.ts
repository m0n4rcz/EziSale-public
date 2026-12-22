import { PrintTemplate, DEFAULT_PRINT_FONT_FAMILY } from '../types';
import {
  escapeHtml,
  formatMoney,
  formatQty,
  roundPercent,
  getBasePrintStyles,
  normalizeTableColumns,
  getUnifiedPrintPortraitStyles,
  UNIFIED_PORTRAIT_TOKENS,
  sanitizeCssNumber,
  sanitizeCssAlign,
  sanitizeCssKey
} from './commonStyles';

export function formatLineDiscount(line: any): string {
  if (line.discountType === 'percent' && Number(line.discountValue) > 0) {
    const val = roundPercent(Number(line.discountValue));
    const formattedVal = Number.isInteger(val) ? String(val) : String(val).replace(/\.00$/, '');
    return `${formattedVal}%`;
  }
  if (line.discountText && String(line.discountText).includes('%')) {
    return String(line.discountText);
  }
  if (line.discountType === 'amount' && Number(line.discountValue) > 0) {
    return formatMoney(Number(line.discountValue));
  }
  if (line.discountText) {
    return String(line.discountText);
  }
  const amt = Number(line.discountAmount ?? line.discount);
  if (amt && amt > 0) {
    return formatMoney(amt);
  }
  return '';
}

function formatTitleHtml(text: string): string {
  const trimmed = (text || '').trim();
  if (trimmed === 'PHIẾU GIAO HÀNG') {
    return 'PHIẾU GIAO<br>HÀNG';
  }
  if (trimmed.includes('\n')) {
    return escapeHtml(trimmed).replace(/\n/g, '<br>');
  }
  return escapeHtml(trimmed);
}

export function balanceSalesColumnsForLines(
  columns: any[],
  lines: any[]
): any[] {
  let maxDiscLen = 0;
  for (const line of lines) {
    const dStr = formatLineDiscount(line);
    if (dStr.length > maxDiscLen) {
      maxDiscLen = dStr.length;
    }
  }

  // If discount text is 8 characters or more (e.g. 1.000.000 = 9 chars, 10.000.000 = 10 chars, -1.000.000 = 10 chars)
  // we dynamically flex column widths to allocate sufficient space for CK without clipping.
  if (maxDiscLen < 8) {
    return columns;
  }

  const targetCkWidth = maxDiscLen >= 10 ? 11.0 : 10.0;
  const ckCol = columns.find((c) => c.key === 'discount');
  if (!ckCol || (ckCol.widthPercent ?? 0) >= targetCkWidth) {
    return columns;
  }

  const currentCkWidth = ckCol.widthPercent ?? 6.0;
  const extraNeeded = Math.round((targetCkWidth - currentCkWidth) * 10) / 10;
  if (extraNeeded <= 0) {
    return columns;
  }

  const noteCol = columns.find((c) => c.key === 'note');
  const currentNoteWidth = noteCol?.widthPercent ?? 30.0;
  const canTakeFromNote = currentNoteWidth - 15.0 >= extraNeeded;
  const noteDeduction = canTakeFromNote ? extraNeeded : Math.max(0, currentNoteWidth - 15.0);
  const remainingNeeded = Math.round((extraNeeded - noteDeduction) * 10) / 10;

  return columns.map((col) => {
    if (col.key === 'discount') {
      return { ...col, widthPercent: Math.round((currentCkWidth + extraNeeded) * 10) / 10 };
    }
    if (col.key === 'note') {
      return { ...col, widthPercent: Math.round((currentNoteWidth - noteDeduction) * 10) / 10 };
    }
    if (col.key === 'productName' && remainingNeeded > 0) {
      const currentNameWidth = col.widthPercent ?? 15.5;
      return { ...col, widthPercent: Math.round((currentNameWidth - remainingNeeded) * 10) / 10 };
    }
    return { ...col };
  });
}

export function renderSalesInvoiceHtml(
  template: PrintTemplate,
  payload: any,
  options: { isPreview?: boolean; isTemplateEditor?: boolean } = {}
): string {
  const company = template.company || { name: 'EZISALE SHOWROOM THỦ ĐỨC', details: '', fontSizePt: 15, detailsFontSizePt: 9.5, align: 'left', bold: true };
  const rawCompanyName = String(company.name || '').trim();
  const normalizedCompanyName = rawCompanyName.replace(/[\s\u00A0]+/g, ' ');
  const title = template.title || { text: 'PHIẾU GIAO HÀNG', fontSizePt: 17, bold: true, align: 'center' };
  const date = template.date || { prefix: 'Ngày:', fontSizePt: 10.5, align: 'center' };
  const customerInfo = template.customerInfo || { fontSizePt: 11.5, labels: { name: 'Khách hàng:', address: 'Địa chỉ:', phone: 'Số điện thoại:', note: 'Ghi chú:' } };
  const table = template.table || {
    headerFontSizePt: 11.5,
    rowFontSizePt: 11,
    noteFontSizePt: 11,
    rowMinHeightPt: 22,
    totalLabelFontSizePt: 11.5,
    totalValueFontSizePt: 11.5,
    columns: []
  };
  const summary = template.summary || { amountInWordsPrefix: 'Viết bằng chữ:', fontSizePt: 11.5, bold: true };
  const notes = template.notes || { text: '', fontSizePt: 11 };
  const signatures = template.signatures || { buyerTitle: 'Người nhận hàng', sellerTitle: 'Người giao hàng', subtitle: '(Ký, ghi rõ họ tên)', fontSizePt: 11 };
  const orderNote = (payload?.documentNote ?? payload?.header?.documentNote ?? payload?.header?.note ?? payload?.note ?? '').toString().trim();

  const lines = payload?.lines || [];
  const linesTotal = lines.reduce((sum: number, l: any) => sum + (Number(l.lineTotal ?? (l.quantity * l.unitPrice - (l.discountAmount || 0))) || 0), 0);

  const hasItemDiscount = lines.some((l: any) => {
    return Boolean(
      (l.discount && Number(l.discount) > 0) ||
      (l.discountAmount && Number(l.discountAmount) > 0) ||
      l.discountText ||
      (l.discountType && Number(l.discountValue) > 0)
    );
  });
  const defaultSalesColumns = [
    { key: 'index', label: 'STT', widthPercent: 5.0, align: 'center', headerAlign: 'center' },
    { key: 'productName', label: 'Tên hàng', widthPercent: 15.5, align: 'left', headerAlign: 'center' },
    { key: 'note', label: 'Ghi chú', widthPercent: 30.0, align: 'left', headerAlign: 'center' },
    { key: 'unit', label: 'ĐVT', widthPercent: 7.5, align: 'center', headerAlign: 'center' },
    { key: 'quantity', label: 'SL', widthPercent: 7.5, align: 'center', headerAlign: 'center' },
    { key: 'unitPrice', label: 'Đơn giá', widthPercent: 14.0, align: 'right', headerAlign: 'center' },
    { key: 'discount', label: 'CK', widthPercent: 6.0, align: 'right', headerAlign: 'center' },
    { key: 'lineTotal', label: 'T.Tiền', widthPercent: 14.5, align: 'right', headerAlign: 'center' }
  ];

  const rawColumns = (table.columns && table.columns.length === 8 && table.columns.some((c: any) => c.key === 'discount'))
    ? table.columns.map((c: any) => {
        const def = defaultSalesColumns.find((d) => d.key === c.key);
        return {
          ...c,
          widthPercent: c.widthPercent ?? def?.widthPercent ?? 10,
          align: c.align || def?.align || 'center',
          headerAlign: c.headerAlign || 'center'
        };
      })
    : defaultSalesColumns;

  const columns = balanceSalesColumnsForLines(rawColumns, lines);

  const theadHtml = `
    <colgroup>
      ${columns.map((col: any) => `<col style="width: ${sanitizeCssNumber(col.widthPercent, 10, { min: 0, max: 100 })}%;">`).join('')}
    </colgroup>
    <thead>
      <tr style="height: 5.4cqw; line-height: 5.4cqw;">
        ${columns.map((col: any) => {
          const isIndex = col.key === 'index';
          const isDiscount = col.key === 'discount';
          const fontSize = isIndex ? '1.85cqw' : (isDiscount ? '2.1cqw' : '2.3cqw');
          const padding = isIndex ? '0 0.2cqw !important' : (isDiscount ? '0 0.4cqw' : '0 1.2cqw');
          const letterSpacing = isIndex ? 'letter-spacing: -0.04em;' : '';
          return `
          <th class="th-${sanitizeCssKey(col.key, 'col')}" style="text-align: ${sanitizeCssAlign(col.headerAlign, 'center')}; height: 5.4cqw; line-height: 5.4cqw; font-size: ${fontSize}; font-weight: bold; ${letterSpacing} white-space: nowrap !important; overflow: hidden !important; text-overflow: clip; border: 1px solid #000; padding: ${padding};">
            ${escapeHtml(col.label)}
          </th>
        `;}).join('')}
      </tr>
    </thead>
  `;

  const dataRowsHtml: string[] = [];

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];
    const itemIdx = line.index ?? (idx + 1);
    const name = line.productName || line.name || '';
    const note = line.note || '';
    const unit = line.unit || '';
    const qty = formatQty(line.quantity);
    const rawUnitPrice = line.basePrice && Number(line.basePrice) > 0
      ? Number(line.basePrice)
      : (line.unitPrice ?? line.price);
    const price = formatMoney(rawUnitPrice);
    const disc = formatLineDiscount(line);
    const total = formatMoney(line.lineTotal ?? (line.quantity * (line.salePrice ?? line.price ?? rawUnitPrice) - (line.discountAmount || 0)));

    const isPriceVeryDense = price.length >= 11;
    const isPriceDense = price.length >= 8;
    const isTotalVeryDense = total.length >= 11;
    const isTotalDense = total.length >= 9;
    const isDiscUltraDense = disc.length >= 9;
    const isDiscVeryDense = disc.length >= 7;
    const isDiscDense = disc.length >= 6;
    const isQtyVeryDense = qty.length >= 6 || (qty.length >= 5 && (qty.includes('.') || qty.includes(',')));
    const isQtyDense = qty.length >= 4 || qty.includes('.') || qty.includes(',');

    const discClass = isDiscUltraDense
      ? ' data-cell-dense-number data-cell-ultra-dense-discount data-cell-ultra-dense-number data-cell-very-dense-number'
      : (isDiscVeryDense
          ? ' data-cell-dense-number data-cell-very-dense-number'
          : (isDiscDense ? ' data-cell-dense-number' : ''));

    const unitClean = (unit || '').trim();
    const isUnitUltraDense = unitClean.length >= 11;
    const isUnitVeryDense = unitClean.length >= 8 || unitClean.includes(' ');
    const isUnitDense = unitClean.length >= 6;
    const unitClass = isUnitUltraDense
      ? ' data-cell-dense-unit data-cell-very-dense-unit data-cell-ultra-dense-unit'
      : (isUnitVeryDense ? ' data-cell-dense-unit data-cell-very-dense-unit' : (isUnitDense ? ' data-cell-dense-unit' : ''));

    const hasLongTokenInNote = note.split(/\s+/).some((token: string) => token.length >= 6);
    const isNoteVeryDense = note.length > 20 || note.split(/\s+/).some((token: string) => token.length >= 10);
    const isNoteDense = note.length > 8 || hasLongTokenInNote;

    dataRowsHtml.push(`
      <tr class="data-row">
        <td class="data-cell-number data-cell-index">${escapeHtml(itemIdx)}</td>
        <td class="data-cell-text${name.length > 35 ? ' data-cell-long-text' : ''}">${escapeHtml(name)}</td>
        <td class="data-cell-note${isNoteVeryDense ? ' data-cell-very-dense-note' : (isNoteDense ? ' data-cell-dense-note' : '')}">${escapeHtml(note)}</td>
        <td class="data-cell-unit${unitClass}">${escapeHtml(unit)}</td>
        <td class="data-cell-number data-cell-qty${isQtyVeryDense ? ' data-cell-dense-number data-cell-very-dense-number data-cell-dense-qty data-cell-very-dense-qty' : (isQtyDense ? ' data-cell-dense-number data-cell-dense-qty' : '')}">${qty}</td>
        <td class="data-cell-number data-cell-price${isPriceVeryDense ? ' data-cell-dense-number data-cell-very-dense-number' : (isPriceDense ? ' data-cell-dense-number' : '')}">${price}</td>
        <td class="data-cell-number data-cell-discount${discClass}">${escapeHtml(disc)}</td>
        <td class="data-cell-number data-cell-total${isTotalVeryDense ? ' data-cell-dense-number data-cell-very-dense-number' : (isTotalDense ? ' data-cell-dense-number' : '')}">${total}</td>
      </tr>
    `);
  }

  const linesTotalFormatted = formatMoney(payload?.summary?.linesTotal ?? linesTotal);
  const isLinesTotalDense = linesTotalFormatted.length >= 10;
  const isLinesTotalVeryDense = linesTotalFormatted.length >= 12;
  const linesTotalDenseClass = isLinesTotalVeryDense ? ' total-value-very-dense' : (isLinesTotalDense ? ' total-value-dense' : '');
  const hasDiscountCol = columns.some((c: any) => c.key === 'discount');

  const tbodyHtml = `
    <tbody>
      ${dataRowsHtml.join('')}
      <tr class="total-row">
        <td class="total-empty" style="text-align: center; border: 1px solid #000; min-height: 6.2cqw; padding: 0.8cqw 1.2cqw;"></td>
        <td colspan="3" class="total-label" style="text-align: center; border: 1px solid #000; min-height: 6.2cqw; font-size: 3.2cqw; font-weight: 700; white-space: nowrap; overflow: hidden; padding: 0.8cqw 1.2cqw;">
          ${escapeHtml(payload?.summary?.totalLabel || 'CỘNG')}
        </td>
        <td class="total-empty" style="text-align: center; border: 1px solid #000; min-height: 6.2cqw; padding: 0.8cqw 1.2cqw;"></td>
        <td class="total-empty" style="text-align: center; border: 1px solid #000; min-height: 6.2cqw; padding: 0.8cqw 1.2cqw;"></td>
        <td ${hasDiscountCol ? 'colspan="2" ' : ''}class="data-cell-number total-value data-cell-total${linesTotalDenseClass}" style="text-align: right; border: 1px solid #000; min-height: 6.2cqw; font-size: 3.0cqw; font-weight: 700; white-space: nowrap; overflow: hidden; padding: 0.8cqw 1.0cqw;">
          ${linesTotalFormatted}
        </td>
      </tr>
    </tbody>
  `;

  // Financial summary block
  const prevDebt = Number(payload?.summary?.previousBalance ?? payload?.summary?.previousDebt ?? payload?.previousBalance ?? payload?.previousDebt ?? 0);
  const discountAmount = Number(payload?.summary?.discountAmount ?? payload?.discountAmount ?? 0);
  const transactionTotal = Number(payload?.summary?.grandTotal ?? (linesTotal - discountAmount));
  const totalAmount = transactionTotal;
  const orderDepositAmount = Number(payload?.summary?.orderDepositAmount ?? payload?.orderDepositAmount ?? 0);
  const paidAmount = Number(payload?.summary?.paidAmount ?? payload?.paidAmount ?? 0);
  const remainingDebt = Number(
    payload?.summary?.netBalanceAfter ??
    payload?.summary?.remainingBalance ??
    payload?.summary?.remainingDebt ??
    (prevDebt + transactionTotal - orderDepositAmount - paidAmount)
  );
  const amountWords = payload?.summary?.amountInWords || payload?.amountInWords || '';
  const isQuote = template.documentKind === 'quote';
  const isDraftPrint = !isQuote && !options.isTemplateEditor && payload?.status === 'draft';

  return `
    <style>
${getUnifiedPrintPortraitStyles('sales-invoice-portrait')}
    </style>

    <div class="print-document sales-invoice-portrait">
      <div class="doc-header-grid" style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 3cqw; width: 100%;">
        <div class="company-block" style="width: 55cqw; max-width: 55cqw; flex-shrink: 0; text-align: left;">
          <div class="company-name" style="font-size: 3.0cqw; font-weight: bold; line-height: 1.25; margin-bottom: 0.4cqw; text-align: left; white-space: normal; word-break: normal; overflow-wrap: break-word;">${escapeHtml(normalizedCompanyName)}</div>
          <div class="company-details" style="font-size: 2.3cqw; font-weight: normal; line-height: 1.35; white-space: pre-line; word-break: break-word; overflow-wrap: anywhere;">${escapeHtml(company.details)}</div>
        </div>
        <div class="title-block" style="width: 43cqw; max-width: 43cqw; margin-left: 2cqw; flex-shrink: 0; display: flex; flex-direction: column; align-items: center; text-align: center;">
          <div class="doc-title" data-title="${escapeHtml(title.text)}" title="${escapeHtml(title.text)}" style="font-size: 4.3cqw; font-weight: bold; text-align: center; line-height: 1.2; margin-bottom: 0.6cqw;">
            ${formatTitleHtml(title.text)}
          </div>
          ${isDraftPrint ? `<div class="doc-draft-badge" style="font-size: 2.1cqw; font-weight: 700; letter-spacing: 0.04em; border: 1px dashed #000; padding: 0.3cqw 1.4cqw; margin-bottom: 0.6cqw;">PHIẾU TẠM (CHƯA HOÀN TẤT)</div>` : ''}
          <div class="doc-date-row" style="width: 100%; display: flex; font-size: 2.0cqw; line-height: 1.3;">
            <span style="width: 17cqw; flex-shrink: 0; text-align: left;">${escapeHtml(date.prefix || 'Ngày:')}</span>
            <span style="flex: 1; text-align: left;">${escapeHtml(payload?.date || payload?.invoiceDate || '')}</span>
          </div>
        </div>
      </div>

      <div class="customer-info-block" style="font-size: 2.3cqw; margin-bottom: 1.5cqw; width: 100%;">
        <div class="customer-info-row" style="min-height: 4.1cqw; display: flex; align-items: flex-start; margin-bottom: 0.2cqw;">
          <div class="customer-label" style="width: 24cqw; flex-shrink: 0; font-weight: bold; text-align: left; line-height: 1.35;">${escapeHtml(customerInfo.labels?.name || 'Khách hàng:')}</div>
          <div class="customer-value" style="width: 76cqw; flex: 1; text-align: left; font-weight: bold; white-space: normal; word-break: break-word; overflow-wrap: anywhere; line-height: 1.35;">${escapeHtml(payload?.customer?.name || payload?.header?.customerName || '')}</div>
        </div>
        <div class="customer-info-row" style="min-height: 4.1cqw; display: flex; align-items: flex-start; margin-bottom: 0.2cqw;">
          <div class="customer-label" style="width: 24cqw; flex-shrink: 0; font-weight: bold; text-align: left; line-height: 1.35;">${escapeHtml(customerInfo.labels?.address || 'Địa chỉ:')}</div>
          <div class="customer-value" style="width: 76cqw; flex: 1; text-align: left; font-weight: normal; white-space: normal; word-break: break-word; overflow-wrap: anywhere; line-height: 1.35;">${escapeHtml(payload?.customer?.address || payload?.header?.address || '')}</div>
        </div>
        <div class="customer-info-row" style="min-height: 4.1cqw; display: flex; align-items: flex-start; margin-bottom: 0.2cqw;">
          <div class="customer-label" style="width: 24cqw; flex-shrink: 0; font-weight: bold; text-align: left; line-height: 1.35;">${escapeHtml(customerInfo.labels?.phone || 'Số điện thoại:')}</div>
          <div class="customer-value" style="width: 76cqw; flex: 1; text-align: left; font-weight: normal; white-space: normal; word-break: break-word; overflow-wrap: anywhere; line-height: 1.35;">${escapeHtml(payload?.customer?.phone || payload?.header?.phone || '')}</div>
        </div>
        <div class="customer-info-row" style="min-height: 4.1cqw; display: flex; align-items: flex-start;">
          <div class="customer-label" style="width: 24cqw; flex-shrink: 0; font-weight: bold; text-align: left; line-height: 1.35;">${escapeHtml(customerInfo.labels?.note || 'Ghi chú:')}</div>
          <div class="customer-value" style="width: 76cqw; flex: 1; text-align: left; font-weight: normal; white-space: normal; word-break: break-word; overflow-wrap: anywhere; line-height: 1.35;">${escapeHtml(orderNote)}</div>
        </div>
      </div>

      <table class="data-table">
        ${theadHtml}
        ${tbodyHtml}
      </table>

      <!-- Khối tổng tiền (Summary calculations block - atomic, never split across pages) -->
      <div class="invoice-summary-block" style="page-break-inside: avoid; break-inside: avoid; width: 100%; margin-top: 2.5cqw;">
        <div class="financial-summary-wrapper" style="margin-top: 0; display: flex; justify-content: flex-end; width: 100%; page-break-inside: avoid; break-inside: avoid;">
          <div class="financial-summary" style="width: 100%; font-size: 2.3cqw; page-break-inside: avoid; break-inside: avoid;">
            ${!isQuote ? `
            <div class="financial-row">
              <span class="financial-label">${prevDebt < 0 ? 'Dư có:' : 'Nợ cũ:'}</span>
              <span class="financial-value">${formatMoney(Math.abs(prevDebt))}</span>
            </div>
            ` : ''}
            <div class="financial-row">
              <span class="financial-label">Trừ chiết khấu:</span>
              <span class="financial-value">${formatMoney(discountAmount)}</span>
            </div>
            <div class="financial-row financial-row-bold">
              <span class="financial-label">${isQuote ? 'Tổng cộng tiền hàng:' : 'Tổng tiền:'}</span>
              <span class="financial-value">${formatMoney(totalAmount)}</span>
            </div>
            ${!isQuote && orderDepositAmount > 0 ? `
            <div class="financial-row">
              <span class="financial-label">Trừ tiền cọc:</span>
              <span class="financial-value">${formatMoney(orderDepositAmount)}</span>
            </div>
            ` : ''}
            ${!isQuote ? `
            <div class="financial-row">
              <span class="financial-label">Trả:</span>
              <span class="financial-value">${formatMoney(paidAmount)}</span>
            </div>
            <div class="financial-row financial-row-bold">
              <span class="financial-label financial-label-italic">${remainingDebt < 0 ? 'Dư có:' : 'Còn nợ:'}</span>
              <span class="financial-value">${formatMoney(Math.abs(remainingDebt))}</span>
            </div>
            ` : ''}
          </div>
        </div>

        ${amountWords ? `
          <div class="amount-words-block" style="font-size: 2.3cqw; line-height: 1.4; margin-top: 0.8cqw; margin-bottom: 0.8cqw; width: 100%; white-space: normal; word-break: break-word; overflow-wrap: anywhere; page-break-inside: avoid; break-inside: avoid;">
            <span style="font-weight: bold;">${escapeHtml(summary.amountInWordsPrefix || 'Viết bằng chữ:')}</span>
            <span style="font-weight: normal;"> ${escapeHtml(amountWords)}</span>
          </div>
        ` : ''}
      </div>

      <!-- Khối ghi chú & chữ ký (Signature block - atomic, never split across pages) -->
      <div class="invoice-signature-block doc-footer-group" style="page-break-inside: avoid; break-inside: avoid; margin-top: 1.5cqw; width: 100%;">
        ${notes.text ? `<div class="notes-block" style="font-size: 2.3cqw; font-weight: normal; font-style: normal; line-height: 1.35; margin-bottom: 1.2cqw; width: 100%; white-space: pre-wrap; word-break: break-word; overflow-wrap: anywhere; page-break-inside: avoid; break-inside: avoid;">${escapeHtml(notes.text.trim())}</div>` : ''}

        <div class="signatures-block" style="display: flex; width: 100%; padding-left: 8cqw; padding-right: 16cqw; margin-top: 1.8cqw; box-sizing: border-box; page-break-inside: avoid; break-inside: avoid;">
          <div class="signature-col" style="width: 30cqw; text-align: center; margin-right: 16cqw; box-sizing: border-box; page-break-inside: avoid; break-inside: avoid;">
            <div class="signature-title" style="font-size: 2.3cqw; font-weight: bold; line-height: 1.3; margin-bottom: 0.4cqw;">${escapeHtml(signatures.buyerTitle || 'Người nhận hàng')}</div>
            <div class="signature-subtitle" style="font-size: 2.3cqw; font-weight: normal; font-style: normal; line-height: 1.3;">${escapeHtml(signatures.subtitle || '(Ký, ghi rõ họ tên)')}</div>
          </div>
          <div class="signature-col" style="width: 30cqw; text-align: center; box-sizing: border-box; page-break-inside: avoid; break-inside: avoid;">
            <div class="signature-title" style="font-size: 2.3cqw; font-weight: bold; line-height: 1.3; margin-bottom: 0.4cqw;">${escapeHtml(signatures.sellerTitle || 'Người giao hàng')}</div>
            <div class="signature-subtitle" style="font-size: 2.3cqw; font-weight: normal; font-style: normal; line-height: 1.3;">${escapeHtml(signatures.subtitle || '(Ký, ghi rõ họ tên)')}</div>
          </div>
        </div>
      </div>
    </div>
  `;
}

export function generateSalesInvoicePrintDocument(
  template: PrintTemplate,
  payload: any,
  options: { isPreview?: boolean; isTemplateEditor?: boolean } = {}
): string {
  const styles = getBasePrintStyles(template.page, template.fontFamily || DEFAULT_PRINT_FONT_FAMILY);
  const bodyContent = renderSalesInvoiceHtml(template, payload, options);
  const modeClass = options.isPreview ? 'print-preview-mode' : '';

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(template.title?.text || 'Phiếu giao hàng')} - ${escapeHtml(payload?.customer?.name || '')}</title>
  <style>${styles}</style>
</head>
<body class="${modeClass}">
  ${bodyContent}
</body>
</html>`;
}
