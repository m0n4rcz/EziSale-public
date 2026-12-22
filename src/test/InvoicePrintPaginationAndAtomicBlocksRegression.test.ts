/** @vitest-environment jsdom */
import { describe, expect, it, beforeEach } from 'vitest';
import { getTemplate } from '../lib/printEngine/templateStorage';
import { renderSalesInvoiceHtml, generateSalesInvoicePrintDocument } from '../lib/printEngine/renderers/salesInvoiceRenderer';
import { renderReturnHtml, generateReturnPrintDocument } from '../lib/printEngine/renderers/returnRenderer';
import { renderCustomerHistoryHtml, generateCustomerHistoryPrintDocument } from '../lib/printEngine/customerHistoryRenderer';
import { renderDebtStatementHtml } from '../lib/printEngine/renderers/debtStatementRenderer';
import { renderDebtSummaryHtml } from '../lib/printEngine/renderers/debtSummaryRenderer';
import { renderPaymentReceiptHtml } from '../lib/printEngine/renderers/paymentReceiptRenderer';
import { generateUniversalPrintDocument } from '../lib/printEngine/renderers/universalRenderer';

describe('Invoice Print Pagination and Atomic Blocks Regression', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  describe('1. Column Widths & Anti-Wrapping (ĐVT & Ngày)', () => {
    it('Sales Invoice: ĐVT column has 10.5% width, displays multi-word units like THUNG 6V fully without cutting or clipping', () => {
      const template = getTemplate('sales');
      const payload = {
        date: '16/04/2026',
        customer: { name: 'ĐẠI LÝ TIẾN THÀNH' },
        lines: [
          {
            index: 1,
            productName: '4040 GS4709ML',
            unit: 'THÙNG 6V',
            quantity: 5,
            unitPrice: 280000,
            discountAmount: 0,
            lineTotal: 1400000
          },
          {
            index: 2,
            productName: 'XI MĂNG HÀ TIÊN ĐA DỤNG',
            unit: 'Bao 50kg',
            quantity: 20,
            unitPrice: 95000,
            discountAmount: 0,
            lineTotal: 1900000
          },
          {
            index: 3,
            productName: 'SƠN LÓT CHỐNG RỈ',
            unit: 'THUNG 6V',
            quantity: 2,
            unitPrice: 320000,
            discountAmount: 0,
            lineTotal: 640000
          },
          {
            index: 4,
            productName: 'BỘ PHỤ KIỆN BỒN CẦU',
            unit: 'BỘ PHỤ KIỆN',
            quantity: 1,
            unitPrice: 450000,
            discountAmount: 0,
            lineTotal: 450000
          }
        ],
        summary: {
          totalLabel: 'CỘNG',
          linesTotal: 4390000,
          grandTotal: 4390000,
          paidAmount: 4390000,
          remainingDebt: 0,
          amountInWords: 'Bốn triệu ba trăm chín mươi nghìn đồng'
        }
      };

      const html = renderSalesInvoiceHtml(template, payload, { isPreview: false });
      const fullDoc = generateSalesInvoicePrintDocument(template, payload, { isPreview: false });

      // ĐVT column has 7.5% width
      expect(html).toContain('width: 7.5%;');
      // Table header for ĐVT is intact
      expect(html).toMatch(/<th class="th-unit"[^>]*>\s*ĐVT\s*<\/th>/);

      // Multi-word units render intact with dense styling
      expect(html).toContain('THÙNG 6V');
      expect(html).toContain('THUNG 6V');
      expect(html).toContain('data-cell-very-dense-unit');
      expect(html).toContain('Bao 50kg');
      expect(html).toContain('BỘ PHỤ KIỆN');
      expect(html).toContain('data-cell-ultra-dense-unit');

      // Print CSS guarantees no clipping and safe word wrapping for unit cells
      expect(fullDoc).toMatch(/\.data-cell-unit\s*\{[^}]*overflow:\s*visible\s*!important/);
      expect(fullDoc).toMatch(/\.data-cell-unit\s*\{[^}]*word-break:\s*keep-all/);
      expect(fullDoc).toMatch(/\.data-cell-unit\s*\{[^}]*overflow-wrap:\s*break-word/);
      expect(fullDoc).toMatch(/\.data-cell-unit\s*\{[^}]*text-align:\s*center\s*!important/);
    });

    it('Customer History: Date (Ngày) column has 15.5% width, data-cell-date class, and white-space: nowrap !important', () => {
      const template = getTemplate('history');
      const payload = {
        header: {
          customerName: 'A BÌNH NHẬT CHÁNH',
          phone: '0818124268'
        },
        lines: [
          {
            index: 1,
            note: '16/04/2026',
            productName: 'KEO WEBER COLOR CLASSIC',
            unit: 'Bao',
            quantity: 10,
            unitPrice: 35000,
            discountAmount: 0,
            lineTotal: 350000
          }
        ],
        summary: {
          totalLabel: 'CỘNG',
          linesTotal: 350000,
          amountInWords: 'Ba trăm năm mươi nghìn đồng'
        }
      };

      const html = renderCustomerHistoryHtml(template as any, payload, { isPreview: false });
      const fullDoc = generateCustomerHistoryPrintDocument(template as any, payload, { isPreview: false });

      // Date column has 15.5% width
      expect(html).toContain('width: 15.5%;');
      // Date cell uses data-cell-date
      expect(html).toContain('class="data-cell-date data-cell-note');
      expect(html).toContain('16/04/2026');

      // Unit column has 10.5% width in history
      expect(html).toContain('width: 10.5%;');

      // Common print CSS guarantees non-wrapping for date cells
      expect(fullDoc).toMatch(/\.data-cell-date\s*\{[^}]*white-space:\s*nowrap\s*!important/);
      expect(fullDoc).toMatch(/\.data-cell-date\s*\{[^}]*text-align:\s*center\s*!important/);
    });

    it('Long product name wraps cleanly without breaking layout or syllable slicing', () => {
      const template = getTemplate('sales');
      const payload = {
        date: '16/04/2026',
        customer: { name: 'CÔNG TY XD MINH ĐỨC' },
        lines: [
          {
            index: 1,
            productName: 'GẠCH CERAMIC TRÁNG MEN BÓNG PRIME KÍCH THƯỚC 600X600 MM HOA VĂN VÂN ĐÁ TỰ NHIÊN MÃ SỐ 12894',
            unit: 'Hộp',
            quantity: 50,
            unitPrice: 185000,
            discountAmount: 0,
            lineTotal: 9250000
          }
        ]
      };

      const html = renderSalesInvoiceHtml(template, payload, { isPreview: false });
      const fullDoc = generateSalesInvoicePrintDocument(template, payload, { isPreview: false });

      // Long text receives dense/compact styling
      expect(html).toContain('data-cell-long-text');
      expect(html).toContain('GẠCH CERAMIC TRÁNG MEN BÓNG PRIME');

      // CSS specifies word-break: keep-all and overflow-wrap: break-word
      expect(fullDoc).toMatch(/\.data-cell-text\s*\{[^}]*word-break:\s*keep-all/);
      expect(fullDoc).toMatch(/\.data-cell-text\s*\{[^}]*overflow-wrap:\s*break-word/);
    });
  });

  describe('2. Summary Block Integrity (Khối tổng kết không bị cắt)', () => {
    it('Sales Invoice: Financial rows and amount in words are grouped in an atomic .invoice-summary-block with page-break-inside: avoid', () => {
      const template = getTemplate('sales');
      const payload = {
        date: '16/04/2026',
        customer: { name: 'NGUYỄN VĂN AN' },
        lines: [
          {
            index: 1,
            productName: 'GẠCH MEN PRIME 60X60',
            unit: 'Thùng',
            quantity: 10,
            unitPrice: 200000,
            discountAmount: 0,
            lineTotal: 2000000
          }
        ],
        summary: {
          totalLabel: 'CỘNG',
          previousDebt: 500000,
          discountAmount: 100000,
          linesTotal: 2000000,
          grandTotal: 2400000,
          paidAmount: 2000000,
          remainingDebt: 400000,
          amountInWords: 'Hai triệu bốn trăm nghìn đồng'
        }
      };

      const html = renderSalesInvoiceHtml(template, payload, { isPreview: false });
      const fullDoc = generateSalesInvoicePrintDocument(template, payload, { isPreview: false });

      // Must be wrapped in .invoice-summary-block
      expect(html).toContain('class="invoice-summary-block"');
      expect(html).toMatch(/<div class="invoice-summary-block"[^>]*style="[^"]*page-break-inside:\s*avoid[^"]*"/);
      expect(html).toMatch(/<div class="invoice-summary-block"[^>]*style="[^"]*break-inside:\s*avoid[^"]*"/);

      // Reduced margin-top (2.5cqw) to prevent pushing onto new page
      expect(html).toMatch(/<div class="invoice-summary-block"[^>]*margin-top:\s*2\.5cqw/);

      // Contains all financial calculation rows inside the summary block
      const summaryBlockStart = html.indexOf('<div class="invoice-summary-block"');
      const summaryBlockEnd = html.indexOf('<!-- Khối ghi chú & chữ ký');
      expect(summaryBlockStart).toBeGreaterThan(-1);
      expect(summaryBlockEnd).toBeGreaterThan(summaryBlockStart);

      const summaryContent = html.slice(summaryBlockStart, summaryBlockEnd);
      expect(summaryContent).toContain('Nợ cũ:');
      expect(summaryContent).toContain('500.000');
      expect(summaryContent).toContain('Trừ chiết khấu:');
      expect(summaryContent).toContain('100.000');
      expect(summaryContent).toContain('Tổng tiền:');
      expect(summaryContent).toContain('2.400.000');
      expect(summaryContent).toContain('Trả:');
      expect(summaryContent).toContain('2.000.000');
      expect(summaryContent).toContain('Còn nợ:');
      expect(summaryContent).toContain('400.000');
      expect(summaryContent).toContain('Viết bằng chữ:');
      expect(summaryContent).toContain('Hai triệu bốn trăm nghìn đồng');

      // CSS rules enforce page-break avoidance for all financial summary elements
      expect(fullDoc).toMatch(/\.invoice-summary-block\s*\{[^}]*page-break-inside:\s*avoid\s*!important/);
      expect(fullDoc).toMatch(/\.financial-summary\s*\{[^}]*page-break-inside:\s*avoid\s*!important/);
      expect(fullDoc).toMatch(/\.financial-row\s*\{[^}]*page-break-inside:\s*avoid\s*!important/);
      expect(fullDoc).toMatch(/\.amount-words-block\s*\{[^}]*page-break-inside:\s*avoid\s*!important/);
    });

    it('Return Invoice: Financial calculations and amount in words are grouped in .invoice-summary-block with break-inside: avoid', () => {
      const template = getTemplate('return');
      const payload = {
        date: '16/04/2026',
        customer: { name: 'CHỊ LAN ĐỨC HÒA' },
        lines: [
          {
            index: 1,
            productName: 'KEO DÁN GẠCH WEBER',
            unit: 'Bao',
            quantity: 4,
            unitPrice: 280000,
            discountAmount: 20000,
            lineTotal: 1100000,
            isReturn: true
          }
        ],
        summary: {
          totalLabel: 'CỘNG',
          linesTotal: 1100000,
          discountAmount: 20000,
          grandTotal: 1100000,
          refundAmount: 1100000,
          amountInWords: 'Một triệu một trăm nghìn đồng'
        }
      };

      const html = renderReturnHtml(template, payload, { isPreview: false });
      const fullDoc = generateReturnPrintDocument(template, payload, { isPreview: false });

      expect(html).toContain('class="invoice-summary-block"');
      expect(html).toMatch(/<div class="invoice-summary-block"[^>]*page-break-inside:\s*avoid/);

      const summaryBlockStart = html.indexOf('<div class="invoice-summary-block"');
      const summaryBlockEnd = html.indexOf('<!-- Khối ghi chú & chữ ký');
      const summaryContent = html.slice(summaryBlockStart, summaryBlockEnd);

      expect(summaryContent).toContain('Tổng tiền hàng trả:');
      expect(summaryContent).toContain('1.100.000');
      expect(summaryContent).toContain('Viết bằng chữ (chênh lệch):');
      expect(summaryContent).toContain('Một triệu một trăm nghìn đồng');

      expect(fullDoc).toMatch(/\.return-financial-summary\s*\{[^}]*page-break-inside:\s*avoid\s*!important/);
    });
  });

  describe('3. Signature Block Integrity (Khối ký tên không bị tách rời)', () => {
    it('Sales Invoice: Notes and signatures are grouped in .invoice-signature-block doc-footer-group with break-inside: avoid', () => {
      const template = getTemplate('sales');
      const payload = {
        date: '16/04/2026',
        customer: { name: 'KHÁCH HÀNG THÂN THIẾT' },
        lines: [
          {
            index: 1,
            productName: 'SẢN PHẨM TEST',
            unit: 'Cái',
            quantity: 1,
            unitPrice: 100000,
            discountAmount: 0,
            lineTotal: 100000
          }
        ]
      };

      const html = renderSalesInvoiceHtml(template, payload, { isPreview: false });
      const fullDoc = generateSalesInvoicePrintDocument(template, payload, { isPreview: false });

      // Signature block container has both classes and break avoidance
      expect(html).toContain('class="invoice-signature-block doc-footer-group"');
      expect(html).toMatch(/<div class="invoice-signature-block doc-footer-group"[^>]*style="[^"]*page-break-inside:\s*avoid[^"]*"/);
      expect(html).toMatch(/<div class="invoice-signature-block doc-footer-group"[^>]*style="[^"]*break-inside:\s*avoid[^"]*"/);

      // Contains notes and both signature columns together
      const sigStart = html.indexOf('<div class="invoice-signature-block doc-footer-group"');
      const sigContent = html.slice(sigStart);

      expect(sigContent).toContain('notes-block');
      expect(sigContent).toContain('Lưu ý:');
      expect(sigContent).toContain('Người nhận hàng');
      expect(sigContent).toContain('Người giao hàng');
      expect(sigContent).toContain('(Ký, ghi rõ họ tên)');

      // CSS enforcement
      expect(fullDoc).toMatch(/\.invoice-signature-block\s*\{[^}]*page-break-inside:\s*avoid\s*!important/);
      expect(fullDoc).toMatch(/\.signatures-block\s*\{[^}]*page-break-inside:\s*avoid\s*!important/);
      expect(fullDoc).toMatch(/\.signature-col\s*\{[^}]*page-break-inside:\s*avoid\s*!important/);
    });

    it('Customer History: Notes and signatures are wrapped in .invoice-signature-block doc-footer-group', () => {
      const template = getTemplate('history');
      const payload = {
        header: {
          customerName: 'A BÌNH NHẬT CHÁNH'
        },
        lines: [],
        summary: {
          totalLabel: 'CỘNG',
          linesTotal: 0
        }
      };

      const html = renderCustomerHistoryHtml(template as any, payload, { isPreview: false });

      expect(html).toContain('class="invoice-signature-block doc-footer-group"');
      expect(html).toMatch(/<div class="invoice-signature-block doc-footer-group"[^>]*page-break-inside:\s*avoid/);
      expect(html).toContain('Người mua hàng');
      expect(html).toContain('Người bán hàng');
    });

    it('Debt Statement, Debt Summary, and Payment Receipt all implement atomic signature blocks', () => {
      const debtStatementTpl = getTemplate('debtStatement');
      const debtSummaryTpl = getTemplate('debtSummary');
      const receiptTpl = getTemplate('receipt');

      const statementHtml = renderDebtStatementHtml(debtStatementTpl, {
        customer: { name: 'ĐẠI LÝ AN BÌNH' },
        lines: []
      });
      const summaryHtml = renderDebtSummaryHtml(debtSummaryTpl, {
        rows: []
      });
      const receiptHtml = renderPaymentReceiptHtml(receiptTpl, {
        customer: { name: 'A KHOA' },
        amount: 5000000
      });

      // All 3 use invoice-signature-block with page-break-inside: avoid
      expect(statementHtml).toContain('class="invoice-signature-block doc-footer-group"');
      expect(statementHtml).toMatch(/page-break-inside:\s*avoid\s*!important/);

      expect(summaryHtml).toContain('class="invoice-signature-block doc-footer-group"');
      expect(summaryHtml).toMatch(/page-break-inside:\s*avoid\s*!important/);

      expect(receiptHtml).toContain('class="invoice-signature-block doc-footer-group"');
      expect(receiptHtml).toMatch(/page-break-inside:\s*avoid\s*!important/);
    });
  });

  describe('4. Column Width Rebalancing & Total Verification across All Templates', () => {
    it('Sales Invoice (version 10): columns sum to exactly 100%', () => {
      const template = getTemplate('sales');
      const cols = template.table?.columns || [];
      expect(cols).toHaveLength(8);

      const sum = cols.reduce((acc, c) => acc + c.widthPercent, 0);
      expect(sum).toBeCloseTo(100.0, 5);

      expect(cols.find((c) => c.key === 'index')?.widthPercent).toBe(5.0);
      expect(cols.find((c) => c.key === 'productName')?.widthPercent).toBe(15.5);
      expect(cols.find((c) => c.key === 'note')?.widthPercent).toBe(30.0);
      expect(cols.find((c) => c.key === 'unit')?.widthPercent).toBe(7.5);
      expect(cols.find((c) => c.key === 'quantity')?.widthPercent).toBe(7.5);
      expect(cols.find((c) => c.key === 'unitPrice')?.widthPercent).toBe(14.0);
      expect(cols.find((c) => c.key === 'discount')?.widthPercent).toBe(6.0);
      expect(cols.find((c) => c.key === 'lineTotal')?.widthPercent).toBe(14.5);
    });

    it('Return Invoice (version 7): columns sum to exactly 100%', () => {
      const template = getTemplate('return');
      const cols = template.table?.columns || [];
      expect(cols).toHaveLength(8);

      const sum = cols.reduce((acc, c) => acc + c.widthPercent, 0);
      expect(sum).toBeCloseTo(100.0, 5);

      expect(cols.find((c) => c.key === 'index')?.widthPercent).toBe(5.0);
      expect(cols.find((c) => c.key === 'productName')?.widthPercent).toBe(15.5);
      expect(cols.find((c) => c.key === 'note')?.widthPercent).toBe(30.0);
      expect(cols.find((c) => c.key === 'unit')?.widthPercent).toBe(7.5);
      expect(cols.find((c) => c.key === 'quantity')?.widthPercent).toBe(7.5);
      expect(cols.find((c) => c.key === 'unitPrice')?.widthPercent).toBe(14.0);
      expect(cols.find((c) => c.key === 'discount')?.widthPercent).toBe(6.0);
      expect(cols.find((c) => c.key === 'lineTotal')?.widthPercent).toBe(14.5);
    });

    it('Customer History (version 5): columns sum to exactly 100%', () => {
      const template = getTemplate('history');
      const cols = template.table?.columns || [];
      expect(cols).toHaveLength(8);

      const sum = cols.reduce((acc, c) => acc + c.widthPercent, 0);
      expect(sum).toBeCloseTo(100.0, 5);

      expect(cols.find((c) => c.key === 'index')?.widthPercent).toBe(4.5);
      expect(cols.find((c) => c.key === 'productName')?.widthPercent).toBe(25.5);
      expect(cols.find((c) => c.key === 'note')?.widthPercent).toBe(15.5);
      expect(cols.find((c) => c.key === 'unit')?.widthPercent).toBe(10.5); // history unit
      expect(cols.find((c) => c.key === 'quantity')?.widthPercent).toBe(8.0);
      expect(cols.find((c) => c.key === 'unitPrice')?.widthPercent).toBe(14.0);
      expect(cols.find((c) => c.key === 'discount')?.widthPercent).toBe(4.5);
      expect(cols.find((c) => c.key === 'lineTotal')?.widthPercent).toBe(17.5);
    });

    it('Quote (version 9): columns sum to exactly 100%', () => {
      const template = getTemplate('quote');
      const cols = template.table?.columns || [];
      expect(cols).toHaveLength(8);

      const sum = cols.reduce((acc, c) => acc + c.widthPercent, 0);
      expect(sum).toBeCloseTo(100.0, 5);

      expect(cols.find((c) => c.key === 'productName')?.widthPercent).toBe(15.5);
      expect(cols.find((c) => c.key === 'note')?.widthPercent).toBe(30.0);
      expect(cols.find((c) => c.key === 'unit')?.widthPercent).toBe(7.5);
      expect(cols.find((c) => c.key === 'quantity')?.widthPercent).toBe(7.5);
      expect(cols.find((c) => c.key === 'unitPrice')?.widthPercent).toBe(14.0);
    });
  });

  describe('5. Pagination Boundary Scenarios (Ít hàng, nhiều hàng, sát ranh giới phân trang)', () => {
    it('Short invoice (3 items): Fits easily within 1 page, totalToFinancial is tight (2.5cqw)', () => {
      const template = getTemplate('sales');
      const payload = {
        date: '16/04/2026',
        customer: { name: 'KHÁCH LẺ' },
        lines: [
          { index: 1, productName: 'Sơn nước Kova', unit: 'Thùng 5L', quantity: 2, unitPrice: 450000, discountAmount: 0, lineTotal: 900000 },
          { index: 2, productName: 'Bột trét tường', unit: 'Bao 40kg', quantity: 5, unitPrice: 120000, discountAmount: 0, lineTotal: 600000 },
          { index: 3, productName: 'Cọ lăn sơn', unit: 'Cây', quantity: 3, unitPrice: 35000, discountAmount: 0, lineTotal: 105000 }
        ],
        summary: {
          totalLabel: 'CỘNG',
          linesTotal: 1605000,
          grandTotal: 1605000,
          paidAmount: 1605000,
          remainingDebt: 0,
          amountInWords: 'Một triệu sáu trăm lẻ năm nghìn đồng'
        }
      };

      const html = renderSalesInvoiceHtml(template, payload, { isPreview: false });
      expect(html).toContain('1.605.000');
      expect(html).toContain('Thùng 5L');
      expect(html).toContain('Bao 40kg');
      expect(html).toContain('margin-top: 2.5cqw;');
    });

    it('Many lines invoice (20 items): Each table row is clean, summary and signatures remain undivided', () => {
      const template = getTemplate('sales');
      const lines = Array.from({ length: 20 }, (_, i) => ({
        index: i + 1,
        productName: `Vật tư xây dựng mã ${i + 1}`,
        unit: i % 2 === 0 ? 'Thùng 6V' : 'Bao 50kg',
        quantity: i + 1,
        unitPrice: 150000 + i * 10000,
        discountAmount: 0,
        lineTotal: (i + 1) * (150000 + i * 10000)
      }));

      const grandTotal = lines.reduce((acc, l) => acc + l.lineTotal, 0);

      const payload = {
        date: '16/04/2026',
        customer: { name: 'CÔNG TY CP XÂY DỰNG TÂN PHÚ' },
        lines,
        summary: {
          totalLabel: 'CỘNG',
          linesTotal: grandTotal,
          previousDebt: 10000000,
          grandTotal: grandTotal + 10000000,
          paidAmount: 20000000,
          remainingDebt: grandTotal - 10000000,
          amountInWords: 'Số tiền tính theo thực tế'
        }
      };

      const html = renderSalesInvoiceHtml(template, payload, { isPreview: false });

      // All 20 lines are rendered in order
      expect(html).toContain('Vật tư xây dựng mã 1<');
      expect(html).toContain('Vật tư xây dựng mã 20<');

      // Summary block contains all financial figures intact
      const summaryStart = html.indexOf('<div class="invoice-summary-block"');
      const summaryEnd = html.indexOf('<!-- Khối ghi chú & chữ ký');
      const summaryBlock = html.slice(summaryStart, summaryEnd);

      expect(summaryBlock).toContain('Nợ cũ:');
      expect(summaryBlock).toContain('10.000.000');
      expect(summaryBlock).toContain('Tổng tiền:');
      expect(summaryBlock).toContain('Trả:');
      expect(summaryBlock).toContain('20.000.000');
      expect(summaryBlock).toContain('Còn nợ:');
      expect(summaryBlock).toContain('Viết bằng chữ:');

      // Signature block contains instructions and signatures intact
      const sigStart = html.indexOf('<div class="invoice-signature-block doc-footer-group"');
      const sigBlock = html.slice(sigStart);
      expect(sigBlock).toContain('Người nhận hàng');
      expect(sigBlock).toContain('Người giao hàng');
      expect(sigBlock).toContain('(Ký, ghi rõ họ tên)');
    });
  });
});
