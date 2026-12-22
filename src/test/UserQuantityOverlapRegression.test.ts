import { describe, expect, it } from 'vitest';
import { renderSalesInvoiceHtml, generateSalesInvoicePrintDocument } from '../lib/printEngine/renderers/salesInvoiceRenderer';
import { DEFAULT_SALES_INVOICE_TEMPLATE } from '../lib/printEngine/templates/salesInvoiceTemplate';
// @ts-expect-error JS module without types
import { createHtmlPdfBuffer } from '../server/services/htmlPdfService.js';

describe('User Reported Quantity Overlap Regression (180,48 on A5)', () => {
  const userPayload = {
    date: '16/10/2026',
    invoiceDate: '16/10/2026',
    company: {
      name: 'EZISALE SHOWROOM THỦ ĐỨC',
      details: 'HOTLINE BÁN HÀNG: 0902000201\n0902000202 (CSKH) - 0902000203 (KHO)\nĐC: 450 Võ Văn Ngân, TP. Thủ Đức, TP.HCM'
    },
    customer: {
      name: 'C HỒNG APT',
      address: '',
      phone: '0903155498'
    },
    lines: [
      { index: 1, productName: '4080', note: 'A48009', unit: 'M', quantity: 180.48, unitPrice: 145000, discountAmount: 0, lineTotal: 26169600 },
      { index: 2, productName: '3060', note: '3804 ĐẬM ROMA', unit: 'MÉT', quantity: 20.16, unitPrice: 155000, discountAmount: 0, lineTotal: 3124800 },
      { index: 3, productName: 'KEO DÁN GẠCH', note: 'GRTON', unit: 'BAO', quantity: 5, unitPrice: 215000, discountAmount: 0, lineTotal: 1075000 },
      { index: 4, productName: 'KEO CHÀ RON', note: 'WEBER', unit: 'KG', quantity: 20, unitPrice: 35000, discountAmount: 0, lineTotal: 700000 }
    ],
    summary: {
      totalLabel: 'CỘNG',
      linesTotal: 31069400,
      previousDebt: 0,
      discountAmount: 0,
      grandTotal: 31069400,
      paidAmount: 0,
      remainingDebt: 31069400,
      amountInWords: 'Ba mươi mốt triệu sáu mươi chín nghìn bốn trăm đồng'
    }
  };

  it('renders 180,48 quantity with compact padding and dense typography classes', () => {
    const html = renderSalesInvoiceHtml(DEFAULT_SALES_INVOICE_TEMPLATE, userPayload);

    // Verify 180,48 gets data-cell-very-dense-qty
    expect(html).toContain('data-cell-qty');
    expect(html).toContain('data-cell-very-dense-qty');
    expect(html).toContain('180,48');

    // Verify 20,16 also gets dense qty class
    expect(html).toContain('20,16');

    // Verify CSS contains compact padding for data-cell-qty
    expect(html).toContain('padding-left: 0.25cqw !important');
    expect(html).toContain('padding-right: 0.25cqw !important');
  });

  it('generates valid vector PDF without errors for decimal quantity invoice', async () => {
    const fullDoc = generateSalesInvoicePrintDocument(DEFAULT_SALES_INVOICE_TEMPLATE, userPayload);
    const pdfBuf = await createHtmlPdfBuffer(fullDoc);
    expect(Buffer.isBuffer(pdfBuf)).toBe(true);
    expect(pdfBuf.subarray(0, 5).toString()).toBe('%PDF-');
  });
});
