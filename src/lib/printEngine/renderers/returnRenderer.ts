import { PrintTemplate } from '../types';
import {
  escapeHtml,
  formatMoney,
  formatQty,
  getBasePrintStyles,
  normalizeTableColumns,
  getUnifiedPrintPortraitStyles,
  UNIFIED_PORTRAIT_TOKENS,
  sanitizeCssNumber,
  sanitizeCssAlign,
  sanitizeCssKey
} from './commonStyles';
import { formatLineDiscount, balanceSalesColumnsForLines } from './salesInvoiceRenderer';

function formatReturnTitleHtml(text: string): string {
  const trimmed = (text || '').trim();
  if (trimmed.includes('\n')) {
    return escapeHtml(trimmed).replace(/\n/g, '<br>');
  }
  return escapeHtml(trimmed);
}

export function renderReturnHtml(
  template: PrintTemplate,
  payload: any,
  options: { isPreview?: boolean; isTemplateEditor?: boolean } = {}
): string {
  const company = template.company || { name: 'EZISALE SHOWROOM THỦ ĐỨC', details: '', fontSizePt: 15, detailsFontSizePt: 9.5, align: 'left', bold: true };
  const rawCompanyName = String(company.name || '').trim();
  const normalizedCompanyName = rawCompanyName.replace(/[\s\u00A0]+/g, ' ');
  const title = template.title || { text: 'PHIẾU TRẢ / ĐỔI HÀNG', fontSizePt: 16, bold: true, align: 'center' };
  const date = template.date || { prefix: 'Ngày:', fontSizePt: 10.5, align: 'center' };
  const customerInfo = template.customerInfo || { fontSizePt: 11.5, labels: { name: 'Khách hàng:', address: 'Địa chỉ:', phone: 'Số điện thoại:', note: 'Ghi chú:' } };
  const table = template.table || {
    headerFontSizePt: 11.5,
    rowFontSizePt: 11,
    noteFontSizePt: 11,
    rowMinHeightPt: 20,
    totalLabelFontSizePt: 11.5,
    totalValueFontSizePt: 11.5,
    columns: []
  };
  const summary = template.summary || { amountInWordsPrefix: 'Viết bằng chữ (chênh lệch):', fontSizePt: 11.5, bold: true };
  const notes = template.notes || { text: '', fontSizePt: 11 };
  const signatures = template.signatures || { buyerTitle: 'Người mua hàng', sellerTitle: 'Người bán hàng', subtitle: '(Ký, ghi rõ họ tên)', fontSizePt: 11 };
  const orderNote = (payload?.documentNote ?? payload?.header?.documentNote ?? payload?.header?.note ?? payload?.note ?? '').toString().trim();

  // Separate return lines and exchange/purchase lines
  const allLines = payload?.lines || [];
  const returnLines = payload?.returnLines || payload?.sections?.[0]?.lines || allLines.filter((l: any) => l.isReturn || l.type === 'return' || (l.quantity > 0 && l.businessKind === 'return') || (l.lineTotal < 0 && !payload.exchangeLines));
  const exchangeLines = payload?.exchangeLines || payload?.sections?.[1]?.lines || allLines.filter((l: any) => !l.isReturn && l.type !== 'return' && l.businessKind !== 'return' && (l.lineTotal >= 0 || payload.returnLines));

  // If no separate arrays and all are in returnLines:
  const activeReturnLines = returnLines.length > 0 ? returnLines : allLines;
  const activeExchangeLines = exchangeLines.length > 0 ? exchangeLines : [];

  const defaultReturnColumns = [
    { key: 'index', label: 'STT', widthPercent: 5.0, align: 'center', headerAlign: 'center' },
    { key: 'productName', label: 'Tên hàng', widthPercent: 15.5, align: 'left', headerAlign: 'center' },
    { key: 'note', label: 'Ghi chú', widthPercent: 30.0, align: 'left', headerAlign: 'center' },
    { key: 'unit', label: 'ĐVT', widthPercent: 7.5, align: 'center', headerAlign: 'center' },
    { key: 'quantity', label: 'SL', widthPercent: 7.5, align: 'center', headerAlign: 'center' },
    { key: 'unitPrice', label: 'Đơn giá', widthPercent: 14.0, align: 'right', headerAlign: 'center' },
    { key: 'discount', label: 'CK', widthPercent: 6.0, align: 'right', headerAlign: 'center' },
    { key: 'lineTotal', label: 'T.Tiền', widthPercent: 14.5, align: 'right', headerAlign: 'center' }
  ];

  const rawColumns = (table.columns && table.columns.length === 8 && table.columns.some((c) => c.key === 'discount'))
    ? table.columns.map((c) => {
        const def = defaultReturnColumns.find((d) => d.key === c.key);
        let w = c.widthPercent ?? def?.widthPercent ?? 10;
        if (c.key === 'note' && w < 25.0) {
          w = 30.0;
        }
        if (c.key === 'productName' && w > 20.0) {
          w = 15.5;
        }
        if (c.key === 'unit' && w > 9.0) {
          w = 7.5;
        }
        if (c.key === 'quantity' && (w < 7.0 || w > 8.0)) {
          w = 7.5;
        }
        if (c.key === 'unitPrice' && (w < 13.0 || w > 15.0)) {
          w = 14.0;
        }
        if (c.key === 'discount' && (w < 5.0 || w > 7.0)) {
          w = 6.0;
        }
        if (c.key === 'lineTotal' && w > 18.0) {
          w = 14.5;
        }
        return {
          ...c,
          widthPercent: w,
          align: def?.align || c.align || 'center',
          headerAlign: c.headerAlign || 'center'
        };
      })
    : defaultReturnColumns;

  const allReturnLines = [...activeReturnLines, ...activeExchangeLines];
  const columns = balanceSalesColumnsForLines(rawColumns, allReturnLines);
  const hasDiscountCol = columns.some((c: any) => c.key === 'discount');

  const theadHtml = `
    <colgroup>
      ${columns.map((col) => `<col style="width: ${sanitizeCssNumber(col.widthPercent, 10, { min: 0, max: 100 })}%;">`).join('')}
    </colgroup>
    <thead>
      <tr style="height: 5.4cqw; line-height: 5.4cqw;">
        ${columns.map((col) => {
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

  const renderSectionRows = (lines: any[]) => {
    let subtotal = 0;
    const rowsHtml = lines.map((line: any, idx: number) => {
      const itemIdx = line.index ?? (idx + 1);
      const name = line.productName || line.name || '';
      const note = line.note || '';
      const unit = line.unit || '';
      const rawQty = line.quantity !== undefined ? line.quantity : (line.returnQuantity ?? 0);
      const absQty = Math.abs(Number(rawQty) || 0);
      const rawUnitPrice = line.basePrice && Number(line.basePrice) > 0
        ? Number(line.basePrice)
        : (line.unitPrice ?? line.price);
      const price = Math.abs(Number(rawUnitPrice) || 0);
      const disc = Math.abs(Number(line.discountAmount) || 0);
      const lineTotal = Math.abs(Number(line.lineTotal !== undefined ? line.lineTotal : (absQty * (line.salePrice ?? line.price ?? price) - disc)) || 0);
      subtotal += lineTotal;

      const priceStr = formatMoney(price);
      const totalStr = formatMoney(lineTotal);
      const qtyStr = formatQty(absQty);
      const discStr = formatLineDiscount(line);
      const isPriceVeryDense = priceStr.length >= 11;
      const isPriceDense = priceStr.length >= 8;
      const isTotalVeryDense = totalStr.length >= 11;
      const isTotalDense = totalStr.length >= 9;
      const isQtyVeryDense = qtyStr.length > 6;
      const isQtyDense = qtyStr.length > 4 || qtyStr.includes('.') || qtyStr.includes(',');
      const unitClean = (unit || '').trim();
      const isUnitUltraDense = unitClean.length >= 11;
      const isUnitVeryDense = unitClean.length >= 8 || unitClean.includes(' ');
      const isUnitDense = unitClean.length >= 6;
      const unitClass = isUnitUltraDense
        ? ' data-cell-dense-unit data-cell-very-dense-unit data-cell-ultra-dense-unit'
        : (isUnitVeryDense ? ' data-cell-dense-unit data-cell-very-dense-unit' : (isUnitDense ? ' data-cell-dense-unit' : ''));
      const isDiscUltraDense = discStr.length >= 9;
      const isDiscVeryDense = discStr.length >= 7;
      const isDiscDense = discStr.length >= 6;
      const discClass = isDiscUltraDense
        ? ' data-cell-dense-number data-cell-ultra-dense-discount data-cell-ultra-dense-number data-cell-very-dense-number'
        : (isDiscVeryDense
            ? ' data-cell-dense-number data-cell-very-dense-number'
            : (isDiscDense ? ' data-cell-dense-number' : ''));

      const hasLongTokenInNote = note.split(/\s+/).some((token: string) => token.length >= 8);
      const isNoteVeryDense = note.length > 35 || note.split(/\s+/).some((token: string) => token.length >= 14);
      const isNoteDense = note.length > 18 || hasLongTokenInNote;

      return `
        <tr class="data-row">
          <td class="data-cell-number data-cell-index">${escapeHtml(itemIdx)}</td>
          <td class="data-cell-text${name.length > 35 ? ' data-cell-long-text' : ''}">${escapeHtml(name)}</td>
          <td class="data-cell-note${isNoteVeryDense ? ' data-cell-very-dense-note' : (isNoteDense ? ' data-cell-dense-note' : '')}">${escapeHtml(note)}</td>
          <td class="data-cell-unit${unitClass}">${escapeHtml(unit)}</td>
          <td class="data-cell-number data-cell-qty${isQtyVeryDense ? ' data-cell-dense-number data-cell-very-dense-number data-cell-dense-qty data-cell-very-dense-qty' : (isQtyDense ? ' data-cell-dense-number data-cell-dense-qty' : '')}">${qtyStr}</td>
          <td class="data-cell-number data-cell-price${isPriceVeryDense ? ' data-cell-dense-number data-cell-very-dense-number' : (isPriceDense ? ' data-cell-dense-number' : '')}">${priceStr}</td>
          ${hasDiscountCol ? `<td class="data-cell-number data-cell-discount${discClass}">${escapeHtml(discStr)}</td>` : ''}
          <td class="data-cell-number data-cell-total${isTotalVeryDense ? ' data-cell-dense-number data-cell-very-dense-number' : (isTotalDense ? ' data-cell-dense-number' : '')}">${totalStr}</td>
        </tr>
      `;
    }).join('');

    return { rowsHtml, subtotal };
  };

  const { rowsHtml: returnRowsHtml, subtotal: returnSubtotal } = renderSectionRows(activeReturnLines);
  const { rowsHtml: exchangeRowsHtml, subtotal: exchangeSubtotal } = renderSectionRows(activeExchangeLines);

  const prevDebt = Number(payload?.summary?.previousBalance ?? payload?.summary?.previousDebt ?? payload?.previousDebt ?? 0);
  const returnVal = payload?.summary?.returnValue !== undefined ? Math.abs(Number(payload.summary.returnValue)) : (payload?.summary?.returnTotal !== undefined ? Math.abs(Number(payload.summary.returnTotal)) : returnSubtotal);
  const exchangeVal = payload?.summary?.exchangeValue !== undefined ? Math.abs(Number(payload.summary.exchangeValue)) : (payload?.summary?.exchangeTotal !== undefined ? Math.abs(Number(payload.summary.exchangeTotal)) : exchangeSubtotal);
  const discountVal = Math.max(0, Number(payload?.summary?.discountAmount ?? 0));
  const diffVal = payload?.summary?.difference !== undefined ? Number(payload.summary.difference) : returnVal - exchangeVal - discountVal;
  const paid = Number(payload?.summary?.paidAmount ?? payload?.paidAmount ?? 0);
  const remainingDebt = payload?.summary?.netBalanceAfter !== undefined
    ? Number(payload.summary.netBalanceAfter)
    : (payload?.summary?.remainingBalance !== undefined
        ? Number(payload.summary.remainingBalance)
        : Number(payload?.summary?.remainingDebt ?? (prevDebt - returnVal + exchangeVal - paid)));
  const amountWords = payload?.summary?.amountInWords || payload?.amountInWords || '';

  const returnValStr = formatMoney(returnVal);
  const isReturnValDense = returnValStr.length >= 10;
  const isReturnValVeryDense = returnValStr.length >= 12;
  const returnValDenseClass = isReturnValVeryDense ? ' total-value-very-dense' : (isReturnValDense ? ' total-value-dense' : '');

  const exchangeValStr = formatMoney(exchangeVal);
  const isExchangeValDense = exchangeValStr.length >= 10;
  const isExchangeValVeryDense = exchangeValStr.length >= 12;
  const exchangeValDenseClass = isExchangeValVeryDense ? ' total-value-very-dense' : (isExchangeValDense ? ' total-value-dense' : '');

  const diffValStr = formatMoney(Math.abs(diffVal));
  const isDiffValDense = diffValStr.length >= 10;
  const isDiffValVeryDense = diffValStr.length >= 12;
  const diffValDenseClass = isDiffValVeryDense ? ' total-value-very-dense' : (isDiffValDense ? ' total-value-dense' : '');

  const hasExchange = activeExchangeLines.length > 0;

  return `
    <style>
${getUnifiedPrintPortraitStyles('return-invoice-portrait')}
    </style>

    <div class="print-document return-invoice-portrait">
      <!-- Phần Đầu Trang: Thông tin công ty và Tiêu đề phiếu (Header Block) -->
      <div class="doc-header-grid" style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 3cqw; width: 100%;">
        <div class="company-block" style="width: 55cqw; max-width: 55cqw; flex-shrink: 0; text-align: left;">
          <div class="company-name" style="font-size: 3.0cqw; font-weight: bold; line-height: 1.25; margin-bottom: 0.4cqw; text-align: left; white-space: normal; word-break: normal; overflow-wrap: break-word;">${escapeHtml(normalizedCompanyName)}</div>
          <div class="company-details" style="font-size: 2.3cqw; font-weight: normal; line-height: 1.35; white-space: pre-line; word-break: break-word; overflow-wrap: anywhere;">${escapeHtml(company.details)}</div>
        </div>
        <div class="title-block" style="width: 43cqw; max-width: 43cqw; margin-left: 2cqw; flex-shrink: 0; display: flex; flex-direction: column; align-items: center; text-align: center;">
          <div class="doc-title" data-title="${escapeHtml(title.text)}" title="${escapeHtml(title.text)}" style="font-size: 4.0cqw; font-weight: bold; text-align: center; line-height: 1.2; margin-bottom: 0.6cqw;">
            ${formatReturnTitleHtml(title.text)}
          </div>
          <div class="doc-date-row" style="width: 100%; display: flex; font-size: 2.0cqw; line-height: 1.3;">
            <span style="width: 17cqw; flex-shrink: 0; text-align: left;">${escapeHtml(date.prefix || 'Ngày:')}</span>
            <span style="flex: 1; text-align: left;">${escapeHtml(payload?.date || payload?.invoiceDate || '')}</span>
          </div>
        </div>
      </div>

      <!-- Khối Thông Tin Khách Hàng (Customer info block) -->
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

      <!-- Bảng Mặt Hàng Trả (TRẢ HÀNG Table) -->
      ${hasExchange ? `<div style="font-weight: bold; font-size: 2.4cqw; margin: 1.2cqw 0 0.4cqw 0; text-transform: uppercase;">1. Hàng trả lại:</div>` : ''}
      <table class="data-table">
        ${theadHtml}
        <tbody>
          ${returnRowsHtml}
          <!-- Dòng tổng tiền hàng trả -->
          <tr class="total-row" style="height: 6.2cqw; line-height: 6.2cqw;">
            <td class="total-empty" style="text-align: center; border: 1px solid #000; min-height: 6.2cqw; padding: 0.8cqw 1.2cqw;"></td>
            <td class="total-label" colspan="3" style="text-align: center; border: 1px solid #000; min-height: 6.2cqw; font-size: 3.2cqw; font-weight: 700; white-space: nowrap; overflow: hidden; padding: 0.8cqw 1.2cqw;">CỘNG</td>
            <td class="total-empty" style="text-align: center; border: 1px solid #000; min-height: 6.2cqw; padding: 0.8cqw 1.2cqw;"></td>
            <td class="total-empty" style="text-align: center; border: 1px solid #000; min-height: 6.2cqw; padding: 0.8cqw 1.2cqw;"></td>
            <td ${hasDiscountCol ? 'colspan="2" ' : ''}class="data-cell-number total-value data-cell-total${returnValDenseClass}" style="text-align: right; border: 1px solid #000; min-height: 6.2cqw; font-size: 3.0cqw; font-weight: 700; white-space: nowrap; overflow: hidden; padding: 0.8cqw 1.0cqw;">
              ${returnValStr}
            </td>
          </tr>
        </tbody>
      </table>

      <!-- Bảng Mặt Hàng Đổi (MUA HÀNG Table) -->
      ${hasExchange ? `
        <div style="font-weight: bold; font-size: 2.4cqw; margin: 1.5cqw 0 0.4cqw 0; text-transform: uppercase;">2. Hàng đổi / lấy thêm:</div>
        <table class="data-table">
          ${theadHtml}
          <tbody>
            ${exchangeRowsHtml}
            <!-- Dòng tổng tiền hàng đổi -->
            <tr class="total-row" style="height: 6.2cqw; line-height: 6.2cqw;">
              <td class="total-empty" style="text-align: center; border: 1px solid #000; min-height: 6.2cqw; padding: 0.8cqw 1.2cqw;"></td>
              <td class="total-label" colspan="3" style="text-align: center; border: 1px solid #000; min-height: 6.2cqw; font-size: 3.2cqw; font-weight: 700; white-space: nowrap; overflow: hidden; padding: 0.8cqw 1.2cqw;">CỘNG</td>
              <td class="total-empty" style="text-align: center; border: 1px solid #000; min-height: 6.2cqw; padding: 0.8cqw 1.2cqw;"></td>
              <td class="total-empty" style="text-align: center; border: 1px solid #000; min-height: 6.2cqw; padding: 0.8cqw 1.2cqw;"></td>
              <td ${hasDiscountCol ? 'colspan="2" ' : ''}class="data-cell-number total-value data-cell-total${exchangeValDenseClass}" style="text-align: right; border: 1px solid #000; min-height: 6.2cqw; font-size: 3.0cqw; font-weight: 700; white-space: nowrap; overflow: hidden; padding: 0.8cqw 1.0cqw;">
                ${exchangeValStr}
              </td>
            </tr>
          </tbody>
        </table>
      ` : ''}

      <!-- Khối tổng kết công nợ & chênh lệch (Summary calculations block) -->
      <div class="invoice-summary-block" style="page-break-inside: avoid; break-inside: avoid; width: 100%; margin-top: 2.5cqw;">
        <div class="financial-summary-wrapper" style="margin-top: 0; display: flex; justify-content: flex-end; width: 100%; page-break-inside: avoid; break-inside: avoid;">
          <div class="financial-summary" style="width: 100%; font-size: 2.3cqw; page-break-inside: avoid; break-inside: avoid;">
            <div class="financial-row">
              <span class="financial-label">${prevDebt < 0 ? 'Dư có:' : 'Nợ cũ:'}</span>
              <span class="financial-value">${formatMoney(Math.abs(prevDebt))}</span>
            </div>

            ${hasExchange ? `
              <div class="financial-row">
                <span class="financial-label">Tổng tiền hàng trả:</span>
                <span class="financial-value">${returnValStr}</span>
              </div>
              <div class="financial-row">
                <span class="financial-label">Tổng tiền hàng đổi:</span>
                <span class="financial-value">${exchangeValStr}</span>
              </div>
              ${discountVal > 0 ? `
              <div class="financial-row">
                <span class="financial-label">Phí / Giảm trừ:</span>
                <span class="financial-value">-${formatMoney(discountVal)}</span>
              </div>
              ` : ''}
              <div class="financial-row financial-row-bold">
                <span class="financial-label">${diffVal >= 0 ? 'Chênh lệch (trả lại khách):' : 'Chênh lệch (thu thêm khách):'}</span>
                <span class="financial-value">${diffValStr}</span>
              </div>
            ` : `
              <div class="financial-row">
                <span class="financial-label">Tổng tiền hàng trả:</span>
                <span class="financial-value">${returnValStr}</span>
              </div>
              ${discountVal > 0 ? `
              <div class="financial-row">
                <span class="financial-label">Phí / Giảm trừ:</span>
                <span class="financial-value">-${formatMoney(discountVal)}</span>
              </div>
              <div class="financial-row financial-row-bold">
                <span class="financial-label">Tổng tiền hoàn trả:</span>
                <span class="financial-value">${diffValStr}</span>
              </div>
              ` : ''}
            `}

            <div class="financial-row">
              <span class="financial-label">Đã thanh toán:</span>
              <span class="financial-value">${formatMoney(paid)}</span>
            </div>
            <div class="financial-row financial-row-bold">
              <span class="financial-label financial-label-italic">${remainingDebt < 0 ? 'Dư có:' : 'Còn nợ:'}</span>
              <span class="financial-value">${formatMoney(Math.abs(remainingDebt))}</span>
            </div>
          </div>
        </div>

        ${amountWords ? `
          <div class="amount-words-block" style="font-size: 2.3cqw; line-height: 1.4; margin-top: 0.8cqw; margin-bottom: 0.8cqw; width: 100%; white-space: normal; word-break: break-word; overflow-wrap: anywhere; page-break-inside: avoid; break-inside: avoid;">
            <span style="font-weight: bold;">${escapeHtml(summary.amountInWordsPrefix || 'Viết bằng chữ (chênh lệch):')}</span>
            <span style="font-weight: normal;"> ${escapeHtml(amountWords)}</span>
          </div>
        ` : ''}
      </div>

      <!-- Khối ghi chú & chữ ký (Signature block - atomic, never split across pages) -->
      <div class="invoice-signature-block doc-footer-group" style="page-break-inside: avoid; break-inside: avoid; margin-top: 1.5cqw; width: 100%;">
        ${notes.text ? `<div class="notes-block" style="font-size: 2.3cqw; font-weight: normal; font-style: normal; line-height: 1.35; margin-bottom: 1.2cqw; width: 100%; white-space: pre-wrap; word-break: break-word; overflow-wrap: anywhere; page-break-inside: avoid; break-inside: avoid;">${escapeHtml(notes.text.trim())}</div>` : ''}

        <div class="signatures-block" style="display: flex; width: 100%; padding-left: 8cqw; padding-right: 16cqw; margin-top: 1.8cqw; box-sizing: border-box; page-break-inside: avoid; break-inside: avoid;">
          <div class="signature-col" style="width: 30cqw; text-align: center; margin-right: 16cqw; box-sizing: border-box; page-break-inside: avoid; break-inside: avoid;">
            <div class="signature-title" style="font-size: 2.8cqw; font-weight: bold; margin-bottom: 0.3cqw; text-align: center; white-space: nowrap; overflow: hidden; text-overflow: clip;">${escapeHtml(signatures.buyerTitle)}</div>
            <div class="signature-subtitle" style="font-size: 2.1cqw; font-style: italic; color: #333; text-align: center; white-space: nowrap; overflow: hidden; text-overflow: clip;">${escapeHtml(signatures.subtitle)}</div>
          </div>
          <div class="signature-col" style="width: 30cqw; text-align: center; box-sizing: border-box; page-break-inside: avoid; break-inside: avoid;">
            <div class="signature-title" style="font-size: 2.8cqw; font-weight: bold; margin-bottom: 0.3cqw; text-align: center; white-space: nowrap; overflow: hidden; text-overflow: clip;">${escapeHtml(signatures.sellerTitle)}</div>
            <div class="signature-subtitle" style="font-size: 2.1cqw; font-style: italic; color: #333; text-align: center; white-space: nowrap; overflow: hidden; text-overflow: clip;">${escapeHtml(signatures.subtitle)}</div>
          </div>
        </div>
      </div>
    </div>
  `;
}

export function generateReturnPrintDocument(
  template: PrintTemplate,
  payload: any,
  options: { isPreview?: boolean; isTemplateEditor?: boolean } = {}
): string {
  const styles = getBasePrintStyles(template.page, template.fontFamily);
  const bodyContent = renderReturnHtml(template, payload, options);

  return `
    <!DOCTYPE html>
    <html lang="vi">
    <head>
      <meta charset="UTF-8">
      <title>${escapeHtml(template.title?.text || 'Phiếu trả / đổi hàng')}</title>
      <style>
        ${styles}
      </style>
    </head>
    <body class="${options.isPreview ? 'print-preview-mode' : ''}">
      ${bodyContent}
    </body>
    </html>
  `;
}
