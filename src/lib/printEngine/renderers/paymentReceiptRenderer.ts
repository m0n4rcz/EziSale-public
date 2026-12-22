import { PrintTemplate, DEFAULT_PRINT_FONT_FAMILY } from '../types';
import {
  escapeHtml,
  formatMoney,
  getBasePrintStyles,
  getUnifiedPrintPortraitStyles,
  UNIFIED_PORTRAIT_TOKENS,
  sanitizeCssAlign
} from './commonStyles';

export function renderPaymentReceiptHtml(
  template: PrintTemplate,
  payload: any,
  options: { isPreview?: boolean } = {}
): string {
  const company = template.company || { name: 'EZISALE SHOWROOM THỦ ĐỨC', details: '', fontSizePt: 15, detailsFontSizePt: 9.5, align: 'left', bold: true };
  const rawCompanyName = String(company.name || '').trim();
  const normalizedCompanyName = rawCompanyName.replace(/[\s\u00A0]+/g, ' ');
  const title = template.title || { text: 'PHIẾU THU', fontSizePt: 18, bold: true, align: 'center' };
  const date = template.date || { prefix: 'Ngày:', fontSizePt: 10.5, align: 'center' };
  const customerInfo = template.customerInfo || { fontSizePt: 11, labels: { name: 'Khách hàng:', address: 'Địa chỉ:', phone: 'Số điện thoại:' } };
  const summary = template.summary || { amountInWordsPrefix: 'Bằng chữ:', fontSizePt: 11, bold: true };
  const signatures = template.signatures || { buyerTitle: 'Người nộp tiền', sellerTitle: 'Người nhận tiền', subtitle: '(Ký, ghi rõ họ tên)', fontSizePt: 11 };

  const amount = Math.max(0, Number(payload?.summary?.paymentAmount ?? payload?.paymentAmount ?? payload?.summary?.paidAmount ?? payload?.paidAmount ?? payload?.amount ?? 0));
  const rawPrevBalance = Number(
    payload?.summary?.previousNetBalance ??
    payload?.previousNetBalance ??
    (payload?.summary?.debtBefore !== undefined || payload?.summary?.creditBefore !== undefined
      ? Number(payload?.summary?.debtBefore ?? 0) - Number(payload?.summary?.creditBefore ?? 0)
      : payload?.debtBefore !== undefined || payload?.creditBefore !== undefined
        ? Number(payload?.debtBefore ?? 0) - Number(payload?.creditBefore ?? 0)
        : (payload?.summary?.previousBalance ?? payload?.previousBalance ?? payload?.previousDebt ?? payload?.customer?.debt ?? 0))
  );
  const prevCredit = Math.max(0, Number(
    payload?.summary?.creditBefore ??
    payload?.creditBefore ??
    (rawPrevBalance < 0 ? Math.abs(rawPrevBalance) : 0)
  ));
  const prevDebt = Math.max(0, Number(
    payload?.summary?.debtBefore ??
    payload?.debtBefore ??
    (rawPrevBalance > 0 ? rawPrevBalance : 0)
  ));
  const openingBalanceLabel = prevCredit > 0 && prevDebt === 0 ? 'Dư có cũ' : 'Nợ';
  const openingBalanceAmount = prevCredit > 0 && prevDebt === 0 ? prevCredit : prevDebt;
  const remainingDebt = Math.max(0, Number(payload?.summary?.debtAfter ?? payload?.debtAfter ?? payload?.summary?.remainingBalance ?? payload?.remainingDebt ?? payload?.netBalanceAfter ?? payload?.remainingBalance ?? (prevDebt - amount)));
  const remainingCredit = Math.max(0, Number(
    payload?.summary?.creditAfter ??
    payload?.creditAfter ??
    (Number(payload?.summary?.netBalanceAfter ?? payload?.netBalanceAfter) < 0
      ? Math.abs(Number(payload?.summary?.netBalanceAfter ?? payload?.netBalanceAfter))
      : 0)
  ));
  const endingBalanceLabel = remainingCredit > 0 ? 'Dư có' : 'Còn nợ';
  const endingBalance = remainingCredit > 0 ? remainingCredit : remainingDebt;
  const endingBalanceColor = remainingCredit > 0 ? '#166534' : '#b91c1c';
  const amountWords = payload?.summary?.amountInWords || payload?.amountInWords || '';
  const note = payload?.note || payload?.description || 'Thu tiền khách hàng';

  const customerName = payload?.customer?.name || payload?.header?.customerName || payload?.customerName || '';
  const customerAddress = payload?.customer?.address || payload?.header?.address || payload?.address || '';
  const customerPhone = payload?.customer?.phone || payload?.header?.phone || payload?.phone || '';

  return `
    <style>
${getUnifiedPrintPortraitStyles('payment-receipt-portrait')}
    </style>

    <div class="print-document payment-receipt-portrait">
      <div class="doc-header-grid" style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 3cqw; width: 100%;">
        <div class="company-block" style="width: 55cqw; max-width: 55cqw; flex-shrink: 0; text-align: ${sanitizeCssAlign(company.align, 'left')};">
          <div class="company-name" style="font-size: 3.0cqw; font-weight: bold; line-height: 1.25; margin-bottom: 0.4cqw; text-align: left; white-space: normal; word-break: normal; overflow-wrap: break-word;">${escapeHtml(normalizedCompanyName)}</div>
          <div class="company-details" style="font-size: 2.3cqw; font-weight: normal; line-height: 1.35; white-space: pre-line; word-break: break-word; overflow-wrap: anywhere;">${escapeHtml(company.details)}</div>
        </div>
        <div class="title-block" style="width: 43cqw; max-width: 43cqw; margin-left: 2cqw; flex-shrink: 0; display: flex; flex-direction: column; align-items: center; text-align: center;">
          <div class="doc-title" data-title="${escapeHtml(title.text)}" title="${escapeHtml(title.text)}" style="font-size: 4.3cqw; font-weight: bold; text-align: center; line-height: 1.2; margin-bottom: 0.6cqw;">${escapeHtml(title.text)}</div>
          <div class="doc-date-row" style="width: 100%; display: flex; font-size: 2.0cqw; line-height: 1.3;">
            <span style="width: 17cqw; flex-shrink: 0; text-align: left;">${escapeHtml(date.prefix || 'Ngày:')}</span>
            <span style="flex: 1; text-align: left;">${escapeHtml(payload?.date || payload?.createdAt || '')}</span>
          </div>
        </div>
      </div>

      <div class="customer-info-block" style="font-size: 2.3cqw; margin-bottom: 1.5cqw; width: 100%;">
        <div class="customer-info-row" style="min-height: 4.1cqw; display: flex; align-items: flex-start; margin-bottom: 0.2cqw;">
          <div class="customer-label" style="width: 24cqw; flex-shrink: 0; font-weight: bold; text-align: left; line-height: 1.35;">${escapeHtml(customerInfo.labels?.name || 'Khách hàng:')}</div>
          <div class="customer-value" style="width: 76cqw; flex: 1; text-align: left; font-weight: bold; white-space: normal; word-break: break-word; overflow-wrap: anywhere; line-height: 1.35;">${escapeHtml(customerName)}</div>
        </div>
        <div class="customer-info-row" style="min-height: 4.1cqw; display: flex; align-items: flex-start; margin-bottom: 0.2cqw;">
          <div class="customer-label" style="width: 24cqw; flex-shrink: 0; font-weight: bold; text-align: left; line-height: 1.35;">${escapeHtml(customerInfo.labels?.address || 'Địa chỉ:')}</div>
          <div class="customer-value" style="width: 76cqw; flex: 1; text-align: left; font-weight: normal; white-space: normal; word-break: break-word; overflow-wrap: anywhere; line-height: 1.35;">${escapeHtml(customerAddress)}</div>
        </div>
        <div class="customer-info-row" style="min-height: 4.1cqw; display: flex; align-items: flex-start;">
          <div class="customer-label" style="width: 24cqw; flex-shrink: 0; font-weight: bold; text-align: left; line-height: 1.35;">${escapeHtml(customerInfo.labels?.phone || 'Số điện thoại:')}</div>
          <div class="customer-value" style="width: 76cqw; flex: 1; text-align: left; font-weight: normal; white-space: normal; word-break: break-word; overflow-wrap: anywhere; line-height: 1.35;">${escapeHtml(customerPhone)}</div>
        </div>
      </div>

      <!-- Receipt Content Box matching phieuthu.xlsx Rows 8-13 -->
      <div class="invoice-summary-block" style="page-break-inside: avoid !important; break-inside: avoid !important; width: 100%;">
        <table class="data-table" style="margin-top: 10px; margin-bottom: 12px; width: 100%; page-break-inside: avoid !important; break-inside: avoid !important;">
          <tbody>
            <tr style="min-height: 5.4cqw; height: auto; font-size: 2.3cqw;">
              <td style="width: 25%; font-weight: bold; padding: 0.8cqw 1.2cqw;">${openingBalanceLabel}</td>
              <td style="width: 75%; text-align: right; padding: 0.8cqw 1.2cqw; font-weight: bold;" class="nowrap">
                ${formatMoney(openingBalanceAmount)}
              </td>
            </tr>
            <tr style="min-height: 5.4cqw; height: auto; font-size: 2.3cqw;">
              <td style="width: 25%; font-weight: bold; padding: 0.8cqw 1.2cqw;">Diễn giải</td>
              <td style="width: 75%; padding: 0.8cqw 1.2cqw; word-break: normal; overflow-wrap: break-word; line-height: 1.35;">
                ${escapeHtml(note)}
              </td>
            </tr>
            <tr style="min-height: 5.4cqw; height: auto; font-size: 2.3cqw; background-color: #f8fafc;">
              <td style="width: 25%; font-weight: bold; padding: 0.8cqw 1.2cqw;">Thu</td>
              <td style="width: 75%; text-align: right; padding: 0.8cqw 1.2cqw; font-weight: bold; color: #166534;" class="nowrap">
                ${formatMoney(amount)}
              </td>
            </tr>
            <tr style="min-height: 5.4cqw; height: auto; font-size: 2.3cqw;">
              <td style="width: 25%; font-weight: bold; padding: 0.8cqw 1.2cqw;">${escapeHtml(summary.amountInWordsPrefix)}</td>
              <td style="width: 75%; padding: 0.8cqw 1.2cqw; font-style: italic; word-break: normal; overflow-wrap: break-word; line-height: 1.35;">
                ${escapeHtml(amountWords)}
              </td>
            </tr>
            <tr style="min-height: 5.4cqw; height: auto; font-size: 2.3cqw;">
              <td style="width: 25%; font-weight: bold; padding: 0.8cqw 1.2cqw; color: ${endingBalanceColor};">${endingBalanceLabel}</td>
              <td style="width: 75%; text-align: right; padding: 0.8cqw 1.2cqw; font-weight: bold; color: ${endingBalanceColor};" class="nowrap">
                ${formatMoney(endingBalance)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="invoice-signature-block doc-footer-group" style="page-break-inside: avoid !important; break-inside: avoid !important; margin-top: 1.5cqw; width: 100%;">
        <div class="signatures-block" style="display: flex; width: 100%; padding-left: 8cqw; padding-right: 16cqw; margin-top: 1.8cqw; box-sizing: border-box; page-break-inside: avoid !important; break-inside: avoid !important;">
          <div class="signature-col" style="width: 30cqw; text-align: center; margin-right: 16cqw; box-sizing: border-box; page-break-inside: avoid !important; break-inside: avoid !important;">
            <div class="signature-title" style="font-size: 2.3cqw; font-weight: bold; line-height: 1.3; margin-bottom: 0.4cqw;">${escapeHtml(signatures.buyerTitle)}</div>
            <div class="signature-subtitle" style="font-size: 2.3cqw; font-weight: normal; font-style: normal; line-height: 1.3;">${escapeHtml(signatures.subtitle)}</div>
          </div>
          <div class="signature-col" style="width: 30cqw; text-align: center; box-sizing: border-box; page-break-inside: avoid !important; break-inside: avoid !important;">
            <div class="signature-title" style="font-size: 2.3cqw; font-weight: bold; line-height: 1.3; margin-bottom: 0.4cqw;">${escapeHtml(signatures.sellerTitle)}</div>
            <div class="signature-subtitle" style="font-size: 2.3cqw; font-weight: normal; font-style: normal; line-height: 1.3;">${escapeHtml(signatures.subtitle)}</div>
          </div>
        </div>
      </div>
    </div>
  `;
}

export function generatePaymentReceiptPrintDocument(
  template: PrintTemplate,
  payload: any,
  options: { isPreview?: boolean } = {}
): string {
  const styles = getBasePrintStyles(template.page, template.fontFamily || DEFAULT_PRINT_FONT_FAMILY);
  const bodyContent = renderPaymentReceiptHtml(template, payload, options);
  const modeClass = options.isPreview ? 'print-preview-mode' : '';

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(template.title?.text || 'Phiếu thu')} - ${escapeHtml(payload?.customer?.name || payload?.customerName || '')}</title>
  <style>${styles}</style>
</head>
<body class="${modeClass}">
  ${bodyContent}
</body>
</html>`;
}
