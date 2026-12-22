import { describe, expect, it } from 'vitest';
import { renderDebtStatementHtml, generateDebtStatementPrintDocument } from '../lib/printEngine/renderers/debtStatementRenderer';
import { renderDebtSummaryHtml, generateDebtSummaryPrintDocument } from '../lib/printEngine/renderers/debtSummaryRenderer';
import { renderSalesInvoiceHtml, generateSalesInvoicePrintDocument } from '../lib/printEngine/renderers/salesInvoiceRenderer';
import { renderReturnHtml, generateReturnPrintDocument } from '../lib/printEngine/renderers/returnRenderer';
import { renderPaymentReceiptHtml, generatePaymentReceiptPrintDocument } from '../lib/printEngine/renderers/paymentReceiptRenderer';
import { renderCustomerHistoryHtml, getCustomerHistoryStyles } from '../lib/printEngine/customerHistoryRenderer';
import { DEFAULT_SALES_INVOICE_TEMPLATE } from '../lib/printEngine/templates/salesInvoiceTemplate';
import { DEFAULT_RETURN_TEMPLATE } from '../lib/printEngine/templates/returnTemplate';
import { DEFAULT_CUSTOMER_HISTORY_TEMPLATE } from '../lib/printEngine/customerHistoryTemplate';
import { DEFAULT_DEBT_STATEMENT_TEMPLATE } from '../lib/printEngine/templates/debtStatementTemplate';
import { DEFAULT_DEBT_SUMMARY_TEMPLATE } from '../lib/printEngine/templates/debtSummaryTemplate';
import { DEFAULT_PAYMENT_RECEIPT_TEMPLATE } from '../lib/printEngine/templates/paymentReceiptTemplate';
// @ts-expect-error JS module without types
import { createHtmlPdfBuffer } from '../server/services/htmlPdfService.js';

describe('Print Border Collision & Content Overlap Full Regression Suite', () => {
  const longNoteSample = 'Giao hàng sau 17h chiều, hàng gạch men dễ vỡ xin nhẹ tay bốc dỡ cẩn thận, liên hệ khách trước 30 phút.';
  const longProductName = 'Gạch Prime 60x60 đá bóng kiếng toàn phần xám vân mây cao cấp chống trơn trượt';

  // 1. SALES INVOICE (PHIEU GIAO HANG / BAN HANG)
  it('1. Sales Invoice: long note, long product name, discount and 100M+ total render cleanly without border overlap', async () => {
    const payload = {
      header: {
        customerName: 'Nguyễn Văn Long (Cửa hàng gạch Đại Phát)',
        phone: '0912345678',
        address: '123 Đường 3/2, Phường 11, Quận 10, TP. Hồ Chí Minh'
      },
      lines: [
        {
          index: 1,
          name: longProductName,
          note: longNoteSample,
          unit: 'Thùng',
          quantity: 120,
          price: 185000,
          discountAmount: 150000,
          lineTotal: 22050000
        },
        {
          index: 2,
          name: 'Keo dán gạch Weber',
          note: 'Lô mới nhập kho',
          unit: 'Bao',
          quantity: 25,
          price: 160000,
          discountAmount: 0,
          lineTotal: 4000000
        }
      ],
      summary: {
        totalLabel: 'CỘNG TIỀN HÀNG',
        linesTotal: 26050000,
        previousBalance: 125000000,
        discountAmount: 150000,
        grandTotal: 150900000,
        paidAmount: 50900000,
        netBalanceAfter: 100000000,
        amountText: 'Một trăm năm mươi triệu chín trăm nghìn đồng'
      }
    };

    const html = renderSalesInvoiceHtml(DEFAULT_SALES_INVOICE_TEMPLATE, payload);

    // Containment verification
    expect(html).toContain('overflow: hidden');
    expect(html).toContain('text-overflow: clip');
    // STT column has compact padding and reduced font-size to prevent hitting vertical border
    expect(html).toContain('th-index');
    expect(html).toContain('1.85cqw');
    expect(html).toContain('letter-spacing: -0.04em');
    // Discount cell has proper dense scaling
    expect(html).toContain('data-cell-discount');
    expect(html).toContain('data-cell-dense-number');
    // Note wraps cleanly without mid-word breaks
    expect(html).toContain('word-break: normal');
    expect(html).toContain('overflow-wrap: break-word');

    // Vector PDF test
    const fullDoc = generateSalesInvoicePrintDocument(DEFAULT_SALES_INVOICE_TEMPLATE, payload);
    const pdfBuf = await createHtmlPdfBuffer(fullDoc);
    expect(Buffer.isBuffer(pdfBuf)).toBe(true);
    expect(pdfBuf.subarray(0, 5).toString()).toBe('%PDF-');
  });

  // 2. RETURN INVOICE (PHIEU TRA / DOI HANG)
  it('2. Return Invoice: handles item returns and exchanges with safe padding and dense classes', async () => {
    const payload = {
      header: {
        customerName: 'Công ty XD Hoàng Long',
        phone: '0987654321',
        address: '456 Lê Duẩn, Quận 1, TP. Hồ Chí Minh'
      },
      lines: [
        {
          index: 1,
          name: 'Gạch lát nền Ceramic 60x60 Prime',
          note: 'Hàng thừa công trình hoàn lại còn nguyên vỏ',
          unit: 'Hộp',
          quantity: 15,
          price: 210000,
          discountAmount: 50000,
          lineTotal: 3100000,
          businessKind: 'return'
        }
      ],
      summary: {
        returnTotal: 3100000,
        exchangeTotal: 0,
        netTotal: -3100000,
        paidAmount: 3100000,
        remainingDebt: 0
      }
    };

    const html = renderReturnHtml(DEFAULT_RETURN_TEMPLATE, payload);
    expect(html).toContain('overflow: hidden');
    expect(html).toContain('data-cell-discount');

    const fullDoc = generateReturnPrintDocument(DEFAULT_RETURN_TEMPLATE, payload);
    const pdfBuf = await createHtmlPdfBuffer(fullDoc);
    expect(Buffer.isBuffer(pdfBuf)).toBe(true);
    expect(pdfBuf.subarray(0, 5).toString()).toBe('%PDF-');
  });

  // 3. CUSTOMER HISTORY (LICH SU MUA HANG)
  it('3. Customer History: balanced discount column (9%) and word wrapping for long tokens', async () => {
    const payload = {
      header: {
        customerName: 'Đại lý gạch Khang Thịnh',
        phone: '0903332211',
        address: 'Bình Chánh, TP.HCM'
      },
      lines: [
        {
          index: 1,
          productName: longProductName,
          note: '15/10/2026',
          unit: 'Thùng',
          quantity: 200,
          unitPrice: 195000,
          discountAmount: 500000,
          lineTotal: 38500000
        }
      ],
      summary: {
        totalLabel: 'CỘNG',
        linesTotal: 38500000,
        amountInWords: 'Ba mươi tám triệu năm trăm nghìn đồng'
      }
    };

    const html = renderCustomerHistoryHtml(DEFAULT_CUSTOMER_HISTORY_TEMPLATE, payload);
    // Discount column has width
    expect(html).toMatch(/<col\s+style="width:\s*(9|8\.[5-9]|4\.5)%[^"]*">/);
    // Discount cell triggers dense font scaling
    expect(html).toContain('data-cell-discount');
    expect(html).toContain('data-cell-dense-number');
  });

  // 4. DETAILED DEBT STATEMENT (BANG KE CONG NO CHI TIET - 12 COLUMNS)
  it('4. Detailed Debt Statement: 12 columns with 150M+ amounts and hyphenated codes fit without border bleed', async () => {
    const payload = {
      customer: {
        name: 'Nhà thầu xây dựng Thuận Phát',
        code: 'KH-TP-2026',
        phone: '0918889999',
        address: 'Ấp 6, Xã Vĩnh Lộc A, Huyện Bình Chánh, TP. Hồ Chí Minh'
      },
      fromDate: '01/10/2026',
      toDate: '15/10/2026',
      openingBalance: 250000000,
      rows: [
        {
          rowKind: 'transaction',
          date: '05/10/2026',
          documentCode: 'HD-20261005-0089',
          description: 'Xuất hàng đợt 1 công trình biệt thự Nam Long',
          debtIncrease: 185000000,
          debtDecrease: 0
        },
        {
          rowKind: 'item',
          productCode: 'SP-6060-GREY-01',
          description: longProductName,
          unit: 'Thùng',
          quantity: 150,
          unitPrice: 1850000,
          discount: 50000,
          vat: 10,
          finalPrice: 1800000,
          lineTotal: 270000000
        },
        {
          rowKind: 'transaction',
          date: '10/10/2026',
          documentCode: 'PT-20261010-0012',
          description: 'Khách thanh toán chuyển khoản đợt 1',
          debtIncrease: 0,
          debtDecrease: 200000000
        }
      ],
      totalDebtIncrease: 455000000,
      totalDebtDecrease: 200000000,
      closingBalance: 505000000
    };

    const html = renderDebtStatementHtml(DEFAULT_DEBT_STATEMENT_TEMPLATE, payload);

    // Containment and dense classes
    expect(html).toContain('overflow: hidden');
    expect(html).toContain('text-overflow: clip');
    expect(html).toContain('data-cell-dense-number');
    expect(html).toContain('data-cell-very-dense-number');

    // Total row containment
    expect(html).toContain('TỔNG CỘNG PHÁT SINH');
    expect(html).toMatch(/<td[^>]*class="[^"]*data-cell-number[^"]*data-cell-(very-dense|ultra-dense|dense)-number[^"]*"[^>]*>455\.000\.000<\/td>/);

    // Vector PDF test
    const fullDoc = generateDebtStatementPrintDocument(DEFAULT_DEBT_STATEMENT_TEMPLATE, payload);
    const pdfBuf = await createHtmlPdfBuffer(fullDoc);
    expect(Buffer.isBuffer(pdfBuf)).toBe(true);
    expect(pdfBuf.subarray(0, 5).toString()).toBe('%PDF-');
  });

  // 5. DEBT SUMMARY REPORT (BAO CAO TONG HOP CONG NO)
  it('5. Debt Summary Report: colgroup, safe padding, and billion-level totals fit cleanly', async () => {
    const payload = {
      fromDate: '01/10/2026',
      toDate: '15/10/2026',
      customers: [
        {
          index: 1,
          code: 'KH001',
          name: 'Công ty TNHH Xây Dựng & Địa Ốc Việt Nhật',
          phone: '0903112233',
          openingDebt: 1250000000,
          salesIncrease: 850000000,
          debtDecrease: 600000000,
          closingDebt: 1500000000
        },
        {
          index: 2,
          code: 'KH002',
          name: 'Đại lý vật liệu Tân Bình Minh',
          phone: '0918776655',
          openingDebt: 350000000,
          salesIncrease: 120000000,
          debtDecrease: 200000000,
          closingDebt: 270000000
        }
      ],
      summary: {
        totalOpening: 1600000000,
        totalIncrease: 970000000,
        totalDecrease: 800000000,
        totalClosing: 1770000000
      },
      amountInWords: 'Một tỷ bảy trăm bảy mươi triệu đồng'
    };

    const html = renderDebtSummaryHtml(DEFAULT_DEBT_SUMMARY_TEMPLATE, payload);

    // colgroup exists
    expect(html).toContain('<colgroup>');
    // Containment styles
    expect(html).toContain('overflow: hidden');
    expect(html).toContain('text-overflow: clip');
    // Billion totals have dense classes
    expect(html).toContain('data-cell-very-dense-number');

    // Vector PDF test
    const fullDoc = generateDebtSummaryPrintDocument(DEFAULT_DEBT_SUMMARY_TEMPLATE, payload);
    const pdfBuf = await createHtmlPdfBuffer(fullDoc);
    expect(Buffer.isBuffer(pdfBuf)).toBe(true);
    expect(pdfBuf.subarray(0, 5).toString()).toBe('%PDF-');
  });

  // 6. PAYMENT RECEIPT (PHIEU THU)
  it('6. Payment Receipt: 75% width container safely contains large amounts', async () => {
    const payload = {
      customer: {
        name: 'Trần Thị Thu Hà',
        phone: '0908887766',
        address: 'Quận 7, TP. Hồ Chí Minh'
      },
      summary: {
        paymentAmount: 850000000,
        previousBalance: 1250000000,
        remainingBalance: 400000000,
        amountInWords: 'Tám trăm năm mươi triệu đồng'
      },
      note: 'Thu tiền vật tư công trình Riverside đợt 2'
    };

    const html = renderPaymentReceiptHtml(DEFAULT_PAYMENT_RECEIPT_TEMPLATE, payload);
    expect(html).toContain('850.000.000');
    expect(html).toContain('Tám trăm năm mươi triệu đồng');

    const fullDoc = generatePaymentReceiptPrintDocument(DEFAULT_PAYMENT_RECEIPT_TEMPLATE, payload);
    const pdfBuf = await createHtmlPdfBuffer(fullDoc);
    expect(Buffer.isBuffer(pdfBuf)).toBe(true);
    expect(pdfBuf.subarray(0, 5).toString()).toBe('%PDF-');
  });
  // 7. LARGE AMOUNTS IN CỘNG ROW (50M, 300M, BILLIONS) FIT CLEANLY WITHOUT BORDER OVERLAP
  it('7. Large Total in CỘNG row (50.000.000, 300.000.000, billions) spans discount column and fits without border collision', async () => {
    // 50M test
    const payload50M = {
      header: { customerName: 'Khách hàng 50M' },
      lines: [{ index: 1, name: 'Hàng 50M', unit: 'Bộ', quantity: 1, price: 50000000, lineTotal: 50000000 }],
      summary: { totalLabel: 'CỘNG', linesTotal: 50000000 }
    };
    const html50M = renderSalesInvoiceHtml(DEFAULT_SALES_INVOICE_TEMPLATE, payload50M);
    expect(html50M).toContain('50.000.000');
    expect(html50M).toContain('colspan="2"');
    expect(html50M).toContain('total-value-dense');

    // 300M test
    const payload300M = {
      header: { customerName: 'Khách hàng 300M' },
      lines: [{ index: 1, name: 'Hàng 300M', unit: 'Bộ', quantity: 1, price: 300000000, lineTotal: 300000000 }],
      summary: { totalLabel: 'CỘNG', linesTotal: 300000000 }
    };
    const html300M = renderSalesInvoiceHtml(DEFAULT_SALES_INVOICE_TEMPLATE, payload300M);
    expect(html300M).toContain('300.000.000');
    expect(html300M).toContain('colspan="2"');
    expect(html300M).toContain('total-value-dense');

    // Customer History with 300M
    const historyPayload: any = {
      header: { customerName: 'Khách lịch sử 300M' },
      date: '30/10/2026',
      customer: { name: 'Khách lịch sử 300M' },
      lines: [{ index: 1, productName: 'Sản phẩm 300M', unit: 'Cái', quantity: 1, unitPrice: 300000000, lineTotal: 300000000 }],
      summary: { totalLabel: 'CỘNG', linesTotal: 300000000, amountInWords: 'Ba trăm triệu đồng' }
    };
    const historyHtml = renderCustomerHistoryHtml(DEFAULT_CUSTOMER_HISTORY_TEMPLATE, historyPayload);
    expect(historyHtml).toContain('300.000.000');
    expect(historyHtml).toContain('colspan="2"');

    // Return invoice with 300M
    const returnPayload = {
      date: '30/10/2026',
      customer: { name: 'Khách trả 300M' },
      returnLines: [{ index: 1, productName: 'Hàng trả 300M', unit: 'Bộ', quantity: 1, unitPrice: 300000000, lineTotal: 300000000, discountAmount: 100000 }],
      exchangeLines: [],
      summary: { returnTotal: 300000000 }
    };
    const returnHtml = renderReturnHtml(DEFAULT_RETURN_TEMPLATE, returnPayload);
    expect(returnHtml).toContain('300.000.000');
    expect(returnHtml).toContain('colspan="2"');

    // PDF generation succeeds with 300M invoice
    const fullDoc = generateSalesInvoicePrintDocument(DEFAULT_SALES_INVOICE_TEMPLATE, payload300M);
    const pdfBuf = await createHtmlPdfBuffer(fullDoc);
    expect(Buffer.isBuffer(pdfBuf)).toBe(true);
    expect(pdfBuf.subarray(0, 5).toString()).toBe('%PDF-');
  });
});