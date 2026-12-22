import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  getTemplate,
  saveCustomTemplate,
  resetTemplate,
  getAllTemplates,
  DEFAULT_TEMPLATES,
  DOCUMENT_REGISTRY
} from '../lib/printEngine/templateStorage';
import {
  generateUniversalPrintDocument
} from '../lib/printEngine/renderers/universalRenderer';
import {
  renderSalesInvoiceHtml
} from '../lib/printEngine/renderers/salesInvoiceRenderer';
import {
  renderReturnHtml
} from '../lib/printEngine/renderers/returnRenderer';
import {
  renderPaymentReceiptHtml
} from '../lib/printEngine/renderers/paymentReceiptRenderer';
import {
  renderQuoteHtml
} from '../lib/printEngine/renderers/quoteRenderer';
import {
  renderDebtStatementHtml
} from '../lib/printEngine/renderers/debtStatementRenderer';
import {
  renderDebtSummaryHtml
} from '../lib/printEngine/renderers/debtSummaryRenderer';
import {
  amountToVietnameseWords,
  normalizeTableColumns
} from '../lib/printEngine/renderers/commonStyles';
import {
  buildSalesInvoicePayload,
  buildReturnInvoicePayload,
  buildPaymentReceiptPayload,
  buildQuotePayload,
  buildDebtStatementPayload,
  buildDebtSummaryPayload
} from '../lib/printEngine/payloadBuilders';
import { getMockPayloadForTemplate } from '../lib/printEngine/mockPrintData';

describe('Print Template Engine Migration & Editor Regression Tests', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  describe('1. Template Storage & Schema Registry', () => {
    it('registers all 7 document types with correct default page configurations', () => {
      const all = getAllTemplates();
      expect(all.length).toBe(7);

      const kinds = all.map((t) => t.documentKind);
      expect(kinds).toContain('sales');
      expect(kinds).toContain('return');
      expect(kinds).toContain('receipt');
      expect(kinds).toContain('quote');
      expect(kinds).toContain('debtStatement');
      expect(kinds).toContain('debtSummary');
      expect(kinds).toContain('history');

      // Vouchers must be A5 Portrait
      const salesTpl = getTemplate('sales');
      expect(salesTpl.page.paperSize).toBe('A5');
      expect(salesTpl.page.orientation).toBe('portrait');

      const returnTpl = getTemplate('return');
      expect(returnTpl.page.paperSize).toBe('A5');
      expect(returnTpl.page.orientation).toBe('portrait');

      const receiptTpl = getTemplate('receipt');
      expect(receiptTpl.page.paperSize).toBe('A5');
      expect(receiptTpl.page.orientation).toBe('portrait');

      const quoteTpl = getTemplate('quote');
      expect(quoteTpl.page.paperSize).toBe('A5');
      expect(quoteTpl.page.orientation).toBe('portrait');

      // Reports must be A4 Landscape
      const debtStatementTpl = getTemplate('debtStatement');
      expect(debtStatementTpl.page.paperSize).toBe('A4');
      expect(debtStatementTpl.page.orientation).toBe('landscape');

      const debtSummaryTpl = getTemplate('debtSummary');
      expect(debtSummaryTpl.page.paperSize).toBe('A4');
      expect(debtSummaryTpl.page.orientation).toBe('landscape');

      // Customer history must be A5 Portrait (synchronized with sales invoice standard)
      const historyTpl = getTemplate('history');
      expect(historyTpl.page.paperSize).toBe('A5');
      expect(historyTpl.page.orientation).toBe('portrait');
    });

    it('persists and retrieves custom edits in localStorage and resets to default correctly', () => {
      const original = getTemplate('sales');
      expect(original.company?.name).toContain('EZISALE SHOWROOM THỦ ĐỨC');

      const modified = {
        ...original,
        company: {
          ...original.company,
          name: 'CÔNG TY TNHH VẬT LIỆU MỚI'
        }
      };

      saveCustomTemplate('sales', modified);

      const retrieved = getTemplate('sales');
      expect(retrieved.company?.name).toBe('CÔNG TY TNHH VẬT LIỆU MỚI');

      resetTemplate('sales');
      const reset = getTemplate('sales');
      expect(reset.company?.name).toContain('EZISALE SHOWROOM THỦ ĐỨC');
    });
  });

  describe('2. Sales Invoice Renderer & Visual Layout', () => {
    it('renders sales invoice matching phieugiaohang.xlsx layout and formats', () => {
      const template = getTemplate('sales');
      const mockPayload = getMockPayloadForTemplate('sales');
      const html = renderSalesInvoiceHtml(template, mockPayload);

      expect(html).toContain('PHIẾU GIAO HÀNG');
      expect(html).toContain('EZISALE SHOWROOM THỦ ĐỨC');
      expect(html).toContain('KEO DÁN GẠCH');
      expect(html).toContain('BAO');
      expect(html).toContain('12323');
      expect(html).toContain('Nợ cũ:');
      expect(html).toContain('3.500.000');
      expect(html).toContain('Viết bằng chữ:');
      expect(html).toContain('Người giao hàng');
      expect(html).toContain('Người nhận hàng');
    });

    it('buildSalesInvoicePayload calculates correct financial lines and balances', () => {
      const mockDoc = {
        id: 'inv-001',
        code: 'HD-2026-001',
        kind: 'sales',
        status: 'completed',
        invoiceDate: '2026-09-11',
        previousBalance: 500000,
        customer: {
          id: 'cust-1',
          name: 'Nguyễn Văn A',
          debt: 999999999,
          phone: '0901234567',
          address: 'Hồ Chí Minh'
        },
        items: [
          { name: 'Gạch 60x60', quantity: 10, price: 150000, total: 1500000, unit: 'Thùng' },
          { name: 'Keo dán gạch', quantity: 2, price: 200000, total: 400000, unit: 'Bao' }
        ],
        discount: 100000,
        paidAmount: 1000000
      };

      const payload = buildSalesInvoicePayload(mockDoc);
      expect(payload.documentCode).toBe('HD-2026-001');
      expect(payload.summary.linesTotal).toBe(1900000);
      expect(payload.summary.discountAmount).toBe(100000);
      expect(payload.summary.grandTotal).toBe(1800000);
      expect(payload.summary.previousBalance).toBe(500000);
      expect(payload.summary.paidAmount).toBe(1000000);
      // 500000 (previous) + 1800000 (current) - 1000000 (paid) = 1300000
      expect(payload.summary.remainingBalance).toBe(1300000);
      expect(payload.summary.amountInWords).toBe('Một triệu tám trăm nghìn đồng');
    });

    it('uses the persisted historical debt snapshot and never leaks current customer debt into a completed invoice', () => {
      const completedDocument = {
        id: 'sales-609',
        code: 'HD_TAM_609',
        kind: 'sales',
        status: 'completed',
        invoiceDate: '2026-09-11',
        previousBalance: 3500000,
        customer: { id: 'kh-000135', name: 'A TUẤN 47 MẪU', debt: 99000000 },
        items: [{ name: 'KEO DÁN GẠCH', unit: 'BAO', quantity: 12323, price: 0, total: 0 }],
        discount: 0,
        paidAmount: 0
      };

      const payload = buildSalesInvoicePayload(completedDocument);
      expect(payload.summary.previousBalance).toBe(3500000);
      expect(payload.summary.remainingBalance).toBe(3500000);

      const html = renderSalesInvoiceHtml(getTemplate('sales'), payload);
      expect(html).toMatch(/Nợ cũ:<\/span>\s*<span class="financial-value">3\.500\.000<\/span>/);
      expect(html).toMatch(/Trừ chiết khấu:<\/span>\s*<span class="financial-value">0<\/span>/);
      expect(html).toMatch(/class="data-cell-unit">BAO<\/td>/);
      expect(html).toMatch(/class="data-cell-number[^"]*">12323<\/td>/);
    });

    it('does not substitute mutable customer debt when an old completed record lacks a snapshot', () => {
      const payload = buildSalesInvoicePayload({
        id: 'legacy-completed',
        code: 'HD-LEGACY',
        kind: 'sales',
        status: 'completed',
        customer: { id: 'cust-legacy', name: 'Khách cũ', debt: 88000000 },
        items: []
      });

      expect(payload.summary.previousBalance).toBe(0);
      expect(payload.summary.remainingBalance).toBe(0);
    });
  });

  describe('3. Return / Exchange Invoice Renderer (Strict Quantity Rules)', () => {
    it('strictly outputs actual return line quantity, never original invoice quantity', () => {
      const mockReturnDoc = {
        id: 'ret-001',
        code: 'TH-001',
        kind: 'return',
        invoiceDate: '2026-09-11',
        customer: { id: 'cust-2', name: 'Trần Thị B', debt: 300000 },
        items: [
          {
            name: 'Gạch trả lại',
            quantity: 3, // Actual return quantity!
            originQuantity: 100, // Original invoice quantity must be IGNORED!
            price: 200000,
            total: 600000,
            unit: 'Thùng',
            lineKind: 'return'
          },
          {
            name: 'Gạch đổi lấy',
            quantity: 2,
            price: 250000,
            total: 500000,
            unit: 'Thùng',
            lineKind: 'exchange'
          }
        ],
        discount: 0,
        paidAmount: 0
      };

      const payload = buildReturnInvoicePayload(mockReturnDoc);
      expect(payload.sections[0].lines[0].quantity).toBe(3);
      expect(payload.sections[0].lines[0].quantity).not.toBe(100);
      expect(payload.summary.returnValue).toBe(600000);
      expect(payload.summary.exchangeValue).toBe(500000);
      expect(payload.summary.difference).toBe(100000);

      const template = getTemplate('return');
      const html = renderReturnHtml(template, payload);

      expect(html).toContain('PHIẾU TRẢ / ĐỔI HÀNG');
      expect(html).toContain('TRẢ HÀNG');
      expect(html).toContain('MUA HÀNG');
      expect(html).toContain('Gạch trả lại');
      expect(html).toContain('Gạch đổi lấy');
      // Verify quantity 3 appears, not 100
      expect(html).toContain('3');
      expect(html).not.toContain('>100<');
    });
  });

  describe('4. Payment Receipt Renderer', () => {
    it('renders payment receipt matching phieuthu.xlsx layout', () => {
      const template = getTemplate('receipt');
      const mockPayload = getMockPayloadForTemplate('receipt');
      const html = renderPaymentReceiptHtml(template, mockPayload);

      expect(html).toContain('PHIẾU THU');
      expect(html).toContain('EZISALE SHOWROOM THỦ ĐỨC');
      expect(html).toContain('Thu tiền');
      expect(html).toContain('>Nợ</td>');
      expect(html).toContain('>Thu</td>');
      expect(html).toContain('Còn nợ');
      expect(html).toContain('Người nộp tiền');
      expect(html).toContain('Người nhận tiền');
    });

    it('buildPaymentReceiptPayload formats balances and Vietnamese words properly', () => {
      const receiptData = {
        code: 'PT-999',
        createdAt: '2026-09-11T10:00:00.000Z',
        customer: { name: 'Lê Văn C', debt: 2500000 },
        amount: 1500000,
        previousBalance: 2500000,
        remainingAmount: 1000000
      };

      const payload = buildPaymentReceiptPayload(receiptData);
      expect(payload.receiptCode).toBe('PT-999');
      expect(payload.summary.paidAmount).toBe(1500000);
      expect(payload.summary.previousBalance).toBe(2500000);
      expect(payload.summary.remainingBalance).toBe(1000000);
      expect(payload.summary.amountInWords).toBe('Một triệu năm trăm nghìn đồng');
    });
  });

  describe('5. Quotation Renderer', () => {
    it('renders quotation matching phieubaogia.xlsx layout', () => {
      const template = getTemplate('quote');
      const mockPayload = getMockPayloadForTemplate('quote');
      const html = renderQuoteHtml(template, mockPayload);

      expect(html).toContain('PHIẾU BÁO GIÁ');
      expect(html).toContain('EZISALE SHOWROOM THỦ ĐỨC');
      expect(html).toContain('Người lập báo giá');
      expect(html).toContain('Khách hàng');
    });
  });

  describe('6. Customer Debt Statement Renderer (A4 Landscape)', () => {
    it('renders debt statement matching bangkecongnonew.xlsx layout', () => {
      const template = getTemplate('debtStatement');
      const mockPayload = getMockPayloadForTemplate('debtStatement');
      const html = renderDebtStatementHtml(template, mockPayload);

      expect(html).toContain('CÔNG NỢ CHI TIẾT KHÁCH HÀNG');
      expect(html).toContain('Khách hàng');
      expect(html).toContain('Nợ đầu kỳ:');
      expect(html).toContain('Nợ cuối kỳ:');
      expect(html).toContain('TỔNG CỘNG PHÁT SINH');
      expect(html).toContain('Người lập biểu');
    });

    it('buildDebtStatementPayload preserves productCode on item rows without losing canonical mapping', () => {
      const statement = {
        customer: { id: 'cust-1', name: 'Nguyễn Văn A' },
        fromDate: '2026-04-01',
        toDate: '2026-04-30',
        openingBalance: 1000000,
        closingBalance: 3000000,
        rows: [
          {
            rowKind: 'transaction',
            date: '28/04/2026 09:30',
            documentCode: 'HD009101',
            description: 'Bán hàng',
            debtIncrease: 2000000
          },
          {
            rowKind: 'item',
            date: '',
            documentCode: '',
            productCode: 'SP000014',
            productName: 'KEO DÁN GẠCH',
            quantity: 10,
            unitPrice: 200000,
            lineTotal: 2000000
          }
        ]
      };

      const payload = buildDebtStatementPayload(statement);
      expect(payload.rows[0].documentCode).toBe('HD009101');
      expect(payload.rows[0].productCode).toBe('');
      expect(payload.rows[1].documentCode).toBe('');
      expect(payload.rows[1].productCode).toBe('SP000014');
    });

    it('renders productCode in column "Mã" for item rows and documentCode for transaction rows (Issue 4 semantics)', () => {
      const template = getTemplate('debtStatement');
      const testPayload = {
        customer: { id: 'cust-1', name: 'Công ty ABC' },
        openingBalance: 0,
        closingBalance: 5000000,
        rows: [
          {
            rowKind: 'opening',
            date: '',
            documentCode: '',
            productCode: '',
            description: 'Số dư đầu kỳ'
          },
          {
            rowKind: 'transaction',
            date: '28/04/2026 09:30',
            documentCode: 'HD009101',
            productCode: '',
            description: 'Giao hàng đợt 1',
            debtIncrease: 5000000
          },
          {
            rowKind: 'item',
            date: '',
            documentCode: '',
            productCode: 'KDG-001',
            productName: 'KEO DÁN GẠCH CAO CẤP',
            unit: 'Bao',
            quantity: 25,
            unitPrice: 200000,
            lineTotal: 5000000
          }
        ]
      };

      const html = renderDebtStatementHtml(template, testPayload);

      // Verify transaction row renders documentCode HD009101 and date 28/04/2026 09:30
      expect(html).toContain('HD009101');
      expect(html).toContain('28/04/2026 09:30');

      // Verify item row renders productCode KDG-001 in data-cell-code
      expect(html).toContain('KDG-001');

      // Verify table layout and scoped styles enforce dynamic height, no overlap, and token breathing room
      expect(html).toContain('debt-statement-table');
      expect(html).toContain('word-break: keep-all');
      expect(html).toContain('white-space: pre-line');
    });

    it('allocates sufficient column width for Thời gian (11.5%) and Mã (10.5%) with 100% total (Issue 1 & 3)', () => {
      const template = getTemplate('debtStatement');
      const columns = template.table?.columns || [];

      const dateCol = columns.find((c) => c.key === 'date');
      const codeCol = columns.find((c) => c.key === 'documentCode');
      const descCol = columns.find((c) => c.key === 'description');

      expect(dateCol?.widthPercent).toBeGreaterThanOrEqual(11.0);
      expect(codeCol?.widthPercent).toBeGreaterThanOrEqual(10.0);
      expect(descCol?.widthPercent).toBeGreaterThanOrEqual(15.0);

      const totalWidth = columns.reduce((sum, c) => sum + (c.widthPercent || 0), 0);
      expect(Math.round(totalWidth * 100) / 100).toBe(100);
    });

    it('splits transaction documentCode into 2 lines (prefix like INV-/PT- on line 1, number sequence on line 2) to prevent text collision with Diễn giải', () => {
      const template = getTemplate('debtStatement');
      const testPayload = {
        customer: { name: 'Ô TÔ VIFAST HÙNG SƠN', code: 'KH000003' },
        rows: [
          {
            rowKind: 'transaction',
            documentType: 'sales',
            documentCode: 'INV-20260428154414',
            date: '28/04/2026 15:44',
            description: 'Bán hàng',
            debtIncrease: 71540000
          },
          {
            rowKind: 'item',
            documentType: 'sales',
            productCode: 'SP000004',
            productName: 'KEO DÁN GẠCH 302',
            unit: 'BAO',
            quantity: 50,
            unitPrice: 250000,
            lineTotal: 12500000
          },
          {
            rowKind: 'transaction',
            documentType: 'payment',
            documentCode: 'PT-20260512103640',
            date: '12/05/2026 10:36',
            description: 'Thanh toán (LỆCH HD)',
            debtDecrease: 2760
          }
        ]
      };

      const html = renderDebtStatementHtml(template, testPayload);

      // Verify INV- row splits into 2 lines
      expect(html).toContain('<div class="code-prefix">INV-</div><div class="code-number">20260428154414</div>');

      // Verify PT- row splits into 2 lines
      expect(html).toContain('<div class="code-prefix">PT-</div><div class="code-number">20260512103640</div>');

      // Verify item row retains single line without code-prefix
      expect(html).toContain('SP000004');
      expect(html).not.toContain('<div class="code-prefix">SP');

      // Verify CSS styles support 2-line code display cleanly
      expect(html).toContain('.code-prefix');
      expect(html).toContain('.code-number');
    });
  });

  describe('7. Customer Debt Summary Report Renderer (A4 Landscape)', () => {
    it('renders debt summary report matching baocaocongno.xlsx layout', () => {
      const template = getTemplate('debtSummary');
      const mockPayload = getMockPayloadForTemplate('debtSummary');
      const html = renderDebtSummaryHtml(template, mockPayload);

      expect(html).toContain('BÁO CÁO CÔNG NỢ');
      expect(html).toContain('CỘNG TỔNG CỘNG');
      expect(html).toContain('Số tiền viết bằng chữ:');
      expect(html).toContain('Người lập biểu');
      expect(html).toContain('Chủ cửa hàng / Quản lý');
    });
  });

  describe('8. Vietnamese Currency Number to Words Engine', () => {
    it('correctly translates various currency amounts to fluent Vietnamese words', () => {
      expect(amountToVietnameseWords(0)).toBe('Không đồng');
      expect(amountToVietnameseWords(5000)).toBe('Năm nghìn đồng');
      expect(amountToVietnameseWords(15000)).toBe('Mười lăm nghìn đồng');
      expect(amountToVietnameseWords(21000)).toBe('Hai mươi mốt nghìn đồng');
      expect(amountToVietnameseWords(1000000)).toBe('Một triệu đồng');
      expect(amountToVietnameseWords(1250000)).toBe('Một triệu hai trăm năm mươi nghìn đồng');
      expect(amountToVietnameseWords(1500000000)).toBe('Một tỷ năm trăm triệu đồng');
    });
  });

  describe('9. Universal Renderer Dispatcher', () => {
    it('generates HTML document with DOCTYPE, CSS styles and proper page orientation', () => {
      const salesTpl = getTemplate('sales');
      const salesMock = getMockPayloadForTemplate('sales');
      const salesDoc = generateUniversalPrintDocument(salesTpl, salesMock);

      expect(salesDoc).toContain('<!DOCTYPE html>');
      expect(salesDoc).toContain('@page');
      expect(salesDoc).toContain('size: A5 portrait');

      const debtTpl = getTemplate('debtStatement');
      const debtMock = getMockPayloadForTemplate('debtStatement');
      const debtDoc = generateUniversalPrintDocument(debtTpl, debtMock);

      expect(debtDoc).toContain('<!DOCTYPE html>');
      expect(debtDoc).toContain('size: A4 landscape');
    });
  });

  describe('10. Template Switching Isolation & LocalStorage Quarantine Defense', () => {
    it('prevents cross-contamination when switching between templates', () => {
      const salesTpl = getTemplate('sales');
      const debtTpl = getTemplate('debtSummary');

      salesTpl.company = { ...salesTpl.company, name: 'SALES_MODIFIED_STORE' };
      saveCustomTemplate('sales', salesTpl);

      const reloadedSales = getTemplate('sales');
      const reloadedDebt = getTemplate('debtSummary');

      expect(reloadedSales.company?.name).toBe('SALES_MODIFIED_STORE');
      expect(reloadedDebt.company?.name).not.toBe('SALES_MODIFIED_STORE');
      expect(reloadedDebt.page.paperSize).toBe('A4');
      expect(reloadedDebt.page.orientation).toBe('landscape');
    });

    it('quarantines corrupted localStorage entry where documentKind does not match the key', () => {
      // Simulate corruption where sales template was erroneously saved under debtSummary key
      localStorage.setItem('ezisale_print_template_debtSummary', JSON.stringify({
        documentKind: 'sales',
        id: 'sales-default',
        page: { paperSize: 'A5', orientation: 'portrait' },
        company: { name: 'CORRUPTED SALES' }
      }));

      const safeDebtSummary = getTemplate('debtSummary');
      expect(safeDebtSummary.documentKind).toBe('debtSummary');
      expect(safeDebtSummary.page.paperSize).toBe('A4');
      expect(safeDebtSummary.page.orientation).toBe('landscape');
      expect(safeDebtSummary.company?.name).toBe('EZISALE SHOWROOM THỦ ĐỨC');

      // Verify corrupted entry was moved to quarantine
      const quarantineKeys = Object.keys(localStorage).filter(k => k.startsWith('ezisale_print_template_quarantine_debtSummary'));
      expect(quarantineKeys.length).toBeGreaterThan(0);
    });

    it('consistently produces correct document and orientation across alternating switches', () => {
      // Switch 1: sales (A5 portrait)
      const tpl1 = getTemplate('sales');
      const doc1 = generateUniversalPrintDocument(tpl1, getMockPayloadForTemplate('sales'));
      expect(doc1).toContain('PHIẾU GIAO HÀNG');
      expect(doc1).toContain('size: A5 portrait');

      // Switch 2: debtSummary (A4 landscape)
      const tpl2 = getTemplate('debtSummary');
      const doc2 = generateUniversalPrintDocument(tpl2, getMockPayloadForTemplate('debtSummary'));
      expect(doc2).toContain('BÁO CÁO CÔNG NỢ');
      expect(doc2).toContain('size: A4 landscape');

      // Switch 3: return (A5 portrait)
      const tpl3 = getTemplate('return');
      const doc3 = generateUniversalPrintDocument(tpl3, getMockPayloadForTemplate('return'));
      expect(doc3).toContain('PHIẾU TRẢ / ĐỔI HÀNG');
      expect(doc3).toContain('size: A5 portrait');

      // Switch 4: debtStatement (A4 landscape)
      const tpl4 = getTemplate('debtStatement');
      const doc4 = generateUniversalPrintDocument(tpl4, getMockPayloadForTemplate('debtStatement'));
      expect(doc4).toContain('CÔNG NỢ CHI TIẾT KHÁCH HÀNG');
      expect(doc4).toContain('size: A4 landscape');
    });

    it('strictly executes switching sequence 1: Sales -> Debt Summary -> Sales', () => {
      const steps = ['sales', 'debtSummary', 'sales'];
      for (const kind of steps) {
        const def = DOCUMENT_REGISTRY[kind];
        const template = getTemplate(kind);
        const spec = def.pageSpec;

        expect(template.documentKind).toBe(kind);
        expect(spec.widthMm).toBe(kind === 'sales' ? 148 : 297);
        expect(spec.heightMm).toBe(kind === 'sales' ? 210 : 210);
        expect(spec.orientation).toBe(kind === 'sales' ? 'portrait' : 'landscape');
        expect(spec.paperSize).toBe(kind === 'sales' ? 'A5' : 'A4');

        const html = generateUniversalPrintDocument(template, getMockPayloadForTemplate(kind));
        if (kind === 'sales') {
          expect(html).toContain('PHIẾU GIAO HÀNG');
          expect(html).toContain('size: A5 portrait');
          expect(html).not.toContain('BÁO CÁO CÔNG NỢ');
        } else {
          expect(html).toContain('BÁO CÁO CÔNG NỢ');
          expect(html).toContain('size: A4 landscape');
          expect(html).not.toContain('PHIẾU GIAO HÀNG');
        }
      }
    });

    it('strictly executes switching sequence 2: Return -> History -> Return', () => {
      const steps = ['return', 'history', 'return'];
      for (const kind of steps) {
        const def = DOCUMENT_REGISTRY[kind];
        const template = getTemplate(kind);
        const spec = def.pageSpec;

        expect(template.documentKind).toBe(kind);
        expect(spec.widthMm).toBe(148);
        expect(spec.heightMm).toBe(210);
        expect(spec.orientation).toBe('portrait');
        expect(spec.paperSize).toBe('A5');

        const html = generateUniversalPrintDocument(template, getMockPayloadForTemplate(kind));
        if (kind === 'return') {
          expect(html).toContain('PHIẾU TRẢ / ĐỔI HÀNG');
          expect(html).toContain('size: A5 portrait');
          expect(html).not.toContain('LỊCH SỬ MUA HÀNG');
        } else {
          expect(html).toContain('LỊCH SỬ MUA HÀNG');
          expect(html).toContain('size: A5 portrait');
          expect(html).not.toContain('PHIẾU TRẢ / ĐỔI HÀNG');
        }
      }
    });

    it('strictly executes switching sequence 3: Debt Statement -> Debt Summary -> History -> Debt Statement', () => {
      const sequence = [
        { kind: 'debtStatement', expectedTitle: 'CÔNG NỢ CHI TIẾT KHÁCH HÀNG', sizeStr: 'size: A4 landscape', width: 297, height: 210, orient: 'landscape', paper: 'A4' },
        { kind: 'debtSummary', expectedTitle: 'BÁO CÁO CÔNG NỢ', sizeStr: 'size: A4 landscape', width: 297, height: 210, orient: 'landscape', paper: 'A4' },
        { kind: 'history', expectedTitle: 'LỊCH SỬ MUA HÀNG', sizeStr: 'size: A5 portrait', width: 148, height: 210, orient: 'portrait', paper: 'A5' },
        { kind: 'debtStatement', expectedTitle: 'CÔNG NỢ CHI TIẾT KHÁCH HÀNG', sizeStr: 'size: A4 landscape', width: 297, height: 210, orient: 'landscape', paper: 'A4' }
      ];

      for (const item of sequence) {
        const def = DOCUMENT_REGISTRY[item.kind];
        const template = getTemplate(item.kind);
        const spec = def.pageSpec;

        expect(template.documentKind).toBe(item.kind);
        expect(spec.widthMm).toBe(item.width);
        expect(spec.heightMm).toBe(item.height);
        expect(spec.orientation).toBe(item.orient);
        expect(spec.paperSize).toBe(item.paper);

        const html = generateUniversalPrintDocument(template, getMockPayloadForTemplate(item.kind));
        expect(html).toContain(item.expectedTitle);
        expect(html).toContain(item.sizeStr);
      }
    });

    it('handles long multi-line notes gracefully in Sales and Return without layout overflow', () => {
      const longNote = 'Ghi chú giao hàng đợt 2 công trình Villa Quận 7: bàn giao tại tầng 3, kiểm tra kỹ vỡ nứt từng thùng, có biên bản xác nhận';
      
      // Test Sales
      const salesTemplate = getTemplate('sales');
      const salesPayload = getMockPayloadForTemplate('sales');
      salesPayload.lines[0].note = longNote;
      const salesHtml = generateUniversalPrintDocument(salesTemplate, salesPayload);
      
      expect(salesHtml).toContain(longNote);
      expect(salesHtml).toMatch(/<td[^>]*class="[^"]*data-cell-note[^"]*"[^>]*>.*?Ghi chú giao hàng.*?<\/td>/s);
      expect(salesHtml).toContain('white-space: pre-wrap');
      expect(salesHtml).toContain('overflow-wrap: anywhere');
      expect(salesHtml).not.toMatch(/<tr[^>]*min-height:/);

      // Test Return
      const returnTemplate = getTemplate('return');
      const returnPayload = getMockPayloadForTemplate('return');
      returnPayload.returnLines[0].note = longNote;
      const returnHtml = generateUniversalPrintDocument(returnTemplate, returnPayload);

      expect(returnHtml).toContain(longNote);
      expect(returnHtml).toMatch(/<td[^>]*class="[^"]*data-cell-note[^"]*"[^>]*>.*?Ghi chú giao hàng.*?<\/td>/s);
      expect(returnHtml).toContain('line-height: 1.45');
      expect(returnHtml).not.toMatch(/<tr[^>]*min-height:/);
    });

    it('keeps visible table columns at exactly 100% and emits a stable colgroup', () => {
      for (const kind of ['sales', 'return', 'debtStatement']) {
        const template = getTemplate(kind);
        const visibleColumns = template.table.columns.filter((column) => column.visible !== false);
        const normalized = normalizeTableColumns(visibleColumns);
        const total = normalized.reduce((sum, column) => sum + column.widthPercent, 0);

        expect(total).toBeCloseTo(100, 8);

        const html = generateUniversalPrintDocument(template, getMockPayloadForTemplate(kind));
        expect(html).toContain('<colgroup>');
        expect(html).toContain('class="data-row"');
      }
    });

    it('protects structured Sales/Return columns when a saved template contains unsafe widths', () => {
      const unsafe = [
        { key: 'index', widthPercent: 2 },
        { key: 'productName', widthPercent: 44 },
        { key: 'note', widthPercent: 35 },
        { key: 'unit', widthPercent: 2 },
        { key: 'quantity', widthPercent: 2 },
        { key: 'unitPrice', widthPercent: 5 },
        { key: 'discount', widthPercent: 5 },
        { key: 'lineTotal', widthPercent: 5 }
      ];
      const minimums = {
        index: 6.5,
        unit: 8,
        quantity: 9,
        unitPrice: 14.5,
        discount: 13,
        lineTotal: 15.5
      };
      const normalized = normalizeTableColumns(unsafe, minimums);

      expect(normalized.reduce((sum, column) => sum + column.widthPercent, 0)).toBeCloseTo(100, 8);
      for (const [key, minimum] of Object.entries(minimums)) {
        expect(normalized.find((column) => column.key === key).widthPercent).toBeGreaterThanOrEqual(minimum);
      }
    });

    it('only allows prose cells to wrap while keeping units and numeric values atomic', () => {
      const html = generateUniversalPrintDocument(getTemplate('sales'), getMockPayloadForTemplate('sales'));

      expect(html).toMatch(/\.data-cell-text\s*\{[\s\S]*?overflow-wrap:\s*anywhere;[\s\S]*?word-break:\s*normal;/);
      expect(html).toMatch(/\.data-cell-note\s*\{[\s\S]*?overflow-wrap:\s*anywhere;[\s\S]*?word-break:\s*normal;/);
      expect(html).toMatch(/\.data-cell-date,[\s\S]*?\.data-cell-unit\s*\{[\s\S]*?white-space:\s*nowrap;[\s\S]*?overflow-wrap:\s*normal;/);
      expect(html).toMatch(/\.data-cell-number\s*\{[\s\S]*?white-space:\s*nowrap;[\s\S]*?font-variant-numeric:\s*tabular-nums;/);
    });

    it('allows debt headers, dates and descriptions to wrap without crossing cells', () => {
      const template = getTemplate('debtStatement');
      const payload = getMockPayloadForTemplate('debtStatement');
      payload.rows[2].description = 'Thanh toán tiền mặt qua ngân hàng\nTheo biên nhận đối chiếu công nợ tại công trình';

      const html = generateUniversalPrintDocument(template, payload);
      expect(html).toContain('class="data-cell-date"');
      expect(html).toContain('class="data-cell-code"');
      expect(html).toMatch(/class="data-cell-note"[^>]*>Thanh toán tiền mặt qua ngân hàng/);
      expect(html).toMatch(/\.data-table th\s*\{[\s\S]*?white-space:\s*normal;/);
      expect(template.table.columns.find((column) => column.key === 'discount').widthPercent).toBe(6.5);
      expect(template.table.columns.find((column) => column.key === 'vat').widthPercent).toBe(4.5);
    });
  });
});
