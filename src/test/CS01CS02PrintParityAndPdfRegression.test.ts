import { describe, it, expect, beforeEach } from 'vitest';
import {
  getTemplate,
  getDefaultTemplate,
  resetTemplate,
  syncTemplatesFromServer,
  clearTemplateCache,
  migrateTableColumns
} from '../lib/printEngine/templateStorage';
import { renderSalesInvoiceHtml, generateSalesInvoicePrintDocument } from '../lib/printEngine/renderers/salesInvoiceRenderer';
import { renderReturnHtml, generateReturnPrintDocument } from '../lib/printEngine/renderers/returnRenderer';
import { renderQuoteHtml, generateQuotePrintDocument } from '../lib/printEngine/renderers/quoteRenderer';
import { renderCustomerHistoryHtml, generateCustomerHistoryPrintDocument } from '../lib/printEngine/customerHistoryRenderer';
import { renderDebtStatementHtml } from '../lib/printEngine/renderers/debtStatementRenderer';
import { renderDebtSummaryHtml } from '../lib/printEngine/renderers/debtSummaryRenderer';
import { getMockPayloadForTemplate } from '../lib/printEngine/mockPrintData';
// @ts-expect-error - JS server module without d.ts
import { createHtmlPdfBuffer } from '../server/services/htmlPdfService';
// @ts-expect-error - JS server module without d.ts
import { createPosApiHandler } from '../server/routes/posApi';
// @ts-expect-error - JS server module without d.ts
import { PosDocumentsStore } from '../server/store/posDocuments';
// @ts-expect-error - JS server module without d.ts
import { generateAuthToken } from '../server/services/authService';

describe('REGRESSION SUITE: CS01 vs CS02 Print Parity, On-Screen & PDF Verification', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    clearTemplateCache();
  });

  describe('1. Store Profile & Branding Isolation', () => {
    it('CS01 default template strictly renders Chi nhánh Trung tâm profile and hotline', () => {
      const cs01Sales = getTemplate('sales', 'CS01');
      expect(cs01Sales.company!.name).toBe('EZISALE SHOWROOM TRUNG TÂM');
      expect(cs01Sales.company!.details).toContain('0901000101');
      expect(cs01Sales.company!.details).toContain('Quận 1');
      expect(cs01Sales.company!.name).not.toContain('THỦ ĐỨC');
    });

    it('CS02 default template strictly renders Chi nhánh Thủ Đức profile and hotline', () => {
      const cs02Sales = getTemplate('sales', 'CS02');
      expect(cs02Sales.company!.name).toBe('EZISALE SHOWROOM THỦ ĐỨC');
      expect(cs02Sales.company!.details).toContain('0902000201');
      expect(cs02Sales.company!.details).toContain('Thủ Đức');
      expect(cs02Sales.company!.name).not.toContain('TRUNG TÂM');
    });

    it('Resetting template for CS01 restores Chi nhánh Trung tâm profile, never Chi nhánh Thủ Đức', () => {
      const resetCS01 = resetTemplate('sales', 'CS01');
      expect(resetCS01.company!.name).toBe('EZISALE SHOWROOM TRUNG TÂM');
      expect(resetCS01.company!.details).toContain('Quận 1');
    });

    it('Resetting template for CS02 restores Chi nhánh Thủ Đức profile, never Chi nhánh Trung tâm', () => {
      const resetCS02 = resetTemplate('sales', 'CS02');
      expect(resetCS02.company!.name).toBe('EZISALE SHOWROOM THỦ ĐỨC');
      expect(resetCS02.company!.details).toContain('Thủ Đức');
    });
  });

  describe('2. Column Specification Parity across CS01 & CS02', () => {
    it('Sales template: Both CS01 and CS02 have Note=30%, Qty=7.5%, Unit=7.5%, LineTotal=14.5%', () => {
      const tplCS01 = getTemplate('sales', 'CS01');
      const tplCS02 = getTemplate('sales', 'CS02');

      for (const [code, tpl] of [['CS01', tplCS01], ['CS02', tplCS02]] as const) {
        const noteCol = tpl.table!.columns.find(c => c.key === 'note');
        const qtyCol = tpl.table!.columns.find(c => c.key === 'quantity');
        const unitCol = tpl.table!.columns.find(c => c.key === 'unit');
        const priceCol = tpl.table!.columns.find(c => c.key === 'unitPrice');
        const discCol = tpl.table!.columns.find(c => c.key === 'discount');
        const totalCol = tpl.table!.columns.find(c => c.key === 'lineTotal');
        const nameCol = tpl.table!.columns.find(c => c.key === 'productName');

        expect(noteCol?.widthPercent, `${code} note width`).toBe(30.0);
        expect(qtyCol?.widthPercent, `${code} qty width`).toBe(7.5);
        expect(unitCol?.widthPercent, `${code} unit width`).toBe(7.5);
        expect(priceCol?.widthPercent, `${code} price width`).toBe(14.0);
        expect(discCol?.widthPercent, `${code} disc width`).toBe(6.0);
        expect(totalCol?.widthPercent, `${code} total width`).toBe(14.5);
        expect(nameCol?.widthPercent, `${code} name width`).toBe(15.5);
      }
    });

    it('Return template: Both CS01 and CS02 have Note=30%, Unit=7.5%, Qty=7.5%, LineTotal=14.5% matching sales invoice', () => {
      const tplCS01 = getTemplate('return', 'CS01');
      const tplCS02 = getTemplate('return', 'CS02');

      for (const [code, tpl] of [['CS01', tplCS01], ['CS02', tplCS02]] as const) {
        const unitCol = tpl.table!.columns.find(c => c.key === 'unit');
        const noteCol = tpl.table!.columns.find(c => c.key === 'note');
        const qtyCol = tpl.table!.columns.find(c => c.key === 'quantity');
        const totalCol = tpl.table!.columns.find(c => c.key === 'lineTotal');
        const nameCol = tpl.table!.columns.find(c => c.key === 'productName');

        expect(unitCol?.widthPercent, `${code} return unit width`).toBe(7.5);
        expect(noteCol?.widthPercent, `${code} return note width`).toBe(30.0);
        expect(qtyCol?.widthPercent, `${code} return qty width`).toBe(7.5);
        expect(totalCol?.widthPercent, `${code} return total width`).toBe(14.5);
        expect(nameCol?.widthPercent, `${code} return name width`).toBe(15.5);
      }
    });

    it('Quote template: Both CS01 and CS02 have Note=30%, Qty=7.5%, Unit=7.5%', () => {
      const tplCS01 = getTemplate('quote', 'CS01');
      const tplCS02 = getTemplate('quote', 'CS02');

      for (const [code, tpl] of [['CS01', tplCS01], ['CS02', tplCS02]] as const) {
        const noteCol = tpl.table!.columns.find(c => c.key === 'note');
        const qtyCol = tpl.table!.columns.find(c => c.key === 'quantity');
        const unitCol = tpl.table!.columns.find(c => c.key === 'unit');

        expect(noteCol?.widthPercent, `${code} quote note width`).toBe(30.0);
        expect(qtyCol?.widthPercent, `${code} quote qty width`).toBe(7.5);
        expect(unitCol?.widthPercent, `${code} quote unit width`).toBe(7.5);
      }
    });

    it('History template: Both CS01 and CS02 have Unit=10.5%, Note=15.5%, Qty=8.0%', () => {
      const tplCS01 = getTemplate('history', 'CS01');
      const tplCS02 = getTemplate('history', 'CS02');

      for (const [code, tpl] of [['CS01', tplCS01], ['CS02', tplCS02]] as const) {
        const unitCol = tpl.table!.columns.find(c => c.key === 'unit');
        const noteCol = tpl.table!.columns.find(c => c.key === 'note');
        const qtyCol = tpl.table!.columns.find(c => c.key === 'quantity');

        expect(unitCol?.widthPercent, `${code} history unit width`).toBe(10.5);
        expect(noteCol?.widthPercent, `${code} history note width`).toBe(15.5);
        expect(qtyCol?.widthPercent, `${code} history qty width`).toBe(8.0);
      }
    });
  });

  describe('3. On-Screen HTML Rendering Parity & Atomic Blocks', () => {
    it('Sales on-screen HTML contains atomic summary and signature blocks for both stores', () => {
      const payload = getMockPayloadForTemplate('sales');
      const htmlCS01 = renderSalesInvoiceHtml(getTemplate('sales', 'CS01'), payload);
      const htmlCS02 = renderSalesInvoiceHtml(getTemplate('sales', 'CS02'), payload);

      // CS01 assertions
      expect(htmlCS01).toContain('EZISALE SHOWROOM TRUNG TÂM');
      expect(htmlCS01).toContain('0901000101');
      expect(htmlCS01).toContain('class="invoice-summary-block"');
      expect(htmlCS01).toContain('class="invoice-signature-block doc-footer-group"');
      expect(htmlCS01).toContain('page-break-inside: avoid');

      // CS02 assertions
      expect(htmlCS02).toContain('EZISALE SHOWROOM THỦ ĐỨC');
      expect(htmlCS02).toContain('0902000201');
      expect(htmlCS02).toContain('class="invoice-summary-block"');
      expect(htmlCS02).toContain('class="invoice-signature-block doc-footer-group"');
      expect(htmlCS02).toContain('page-break-inside: avoid');
    });

    it('On-screen HTML applies adaptive font scaling for decimal quantities and multi-word units in both stores', () => {
      const payload = {
        ...getMockPayloadForTemplate('sales'),
        lines: [
          {
            index: 1,
            productName: 'Gạch lát nền bóng kiếng 60x60',
            note: 'Phòng khách tầng 1',
            unit: 'THÙNG 6V',
            quantity: 125.75,
            unitPrice: 150000,
            discount: 0,
            lineTotal: 18862500
          }
        ]
      };

      const htmlCS01 = renderSalesInvoiceHtml(getTemplate('sales', 'CS01'), payload);
      const htmlCS02 = renderSalesInvoiceHtml(getTemplate('sales', 'CS02'), payload);

      for (const html of [htmlCS01, htmlCS02]) {
        // Multi-word unit adaptive font scaling
        expect(html).toContain('data-cell-dense-unit');
        // Decimal quantity adaptive font scaling
        expect(html).toContain('data-cell-dense-qty');
      }
    });
  });

  describe('4. PDF Generation & Playwright Headless PDF Output', () => {
    it('Generates valid vector PDF for CS01 with Chi nhánh Trung tâm branding', async () => {
      const template = getTemplate('sales', 'CS01');
      const payload = getMockPayloadForTemplate('sales');
      const fullDocHtml = generateSalesInvoicePrintDocument(template, payload, { isPreview: false });

      expect(fullDocHtml).toContain('EZISALE SHOWROOM TRUNG TÂM');

      const pdfBuffer = await createHtmlPdfBuffer(fullDocHtml);
      expect(Buffer.isBuffer(pdfBuffer)).toBe(true);
      expect(pdfBuffer.length).toBeGreaterThan(1000);
      expect(pdfBuffer.slice(0, 5).toString()).toBe('%PDF-');
    });

    it('Generates valid vector PDF for CS02 with Chi nhánh Thủ Đức branding', async () => {
      const template = getTemplate('sales', 'CS02');
      const payload = getMockPayloadForTemplate('sales');
      const fullDocHtml = generateSalesInvoicePrintDocument(template, payload, { isPreview: false });

      expect(fullDocHtml).toContain('EZISALE SHOWROOM THỦ ĐỨC');

      const pdfBuffer = await createHtmlPdfBuffer(fullDocHtml);
      expect(Buffer.isBuffer(pdfBuffer)).toBe(true);
      expect(pdfBuffer.length).toBeGreaterThan(1000);
      expect(pdfBuffer.slice(0, 5).toString()).toBe('%PDF-');
    });

    it('Server endpoint /api/share-zalo/pos-documents/:id?format=pdf produces valid PDF with tenant branding', async () => {
      const storeCS01 = new PosDocumentsStore();
      storeCS01.tenantCode = 'CS01';
      storeCS01.settings = {
        printTemplates: {
          sales: {
            company: {
              name: 'EZISALE SHOWROOM TRUNG TÂM',
              details: 'HOTLINE BÁN HÀNG: demo_cs01_pass'
            }
          }
        }
      };

      const sampleDoc = {
        id: 'doc-test-cs01',
        code: 'HD-CS01-001',
        kind: 'sales',
        total: 1000000,
        paid: 1000000
      };
      storeCS01.documents = [sampleDoc];

      const htmlCS01 = generateSalesInvoicePrintDocument(getTemplate('sales', 'CS01'), getMockPayloadForTemplate('sales'));
      const handlerCS01 = createPosApiHandler(storeCS01, { createHtmlPdfBuffer }, { authEnforced: false });

      let receivedPdfBuffer: Buffer | null = null;
      let contentType = '';
      const req = {
        url: '/api/share-zalo/pos-documents/doc-test-cs01?format=pdf',
        method: 'POST',
        headers: { 'x-store-code': 'CS01' },
        [Symbol.asyncIterator]: async function* () {
          yield Buffer.from(JSON.stringify({
            document: sampleDoc,
            printHtml: htmlCS01
          }));
        }
      };
      const res = {
        statusCode: 200,
        setHeader: (key: string, val: string) => {
          if (key.toLowerCase() === 'content-type') contentType = val;
        },
        end: (data: Buffer) => {
          receivedPdfBuffer = data;
        }
      };

      await handlerCS01(req, res);
      expect(res.statusCode).toBe(200);
      expect(contentType).toBe('application/pdf');
      expect(receivedPdfBuffer).not.toBeNull();
      expect(receivedPdfBuffer!.slice(0, 5).toString()).toBe('%PDF-');
    });
  });

  describe('5. Auto-Migration & Server Sync Resilience', () => {
    it('syncTemplatesFromServer auto-migrates outdated column widths from old server snapshot while preserving store branding', () => {
      const outdatedServerPayload = {
        sales: {
          id: 'sales-default',
          version: 6,
          company: {
            name: 'EZISALE SHOWROOM TRUNG TÂM',
            details: 'HOTLINE BÁN HÀNG: demo_cs01_pass'
          },
          table: {
            columns: [
              { key: 'index', label: 'STT', widthPercent: 5.5, visible: true },
              { key: 'productName', label: 'Tên hàng', widthPercent: 17.2, visible: true },
              { key: 'note', label: 'Ghi chú cũ', widthPercent: 17.7, visible: true }, // Outdated 17.7%
              { key: 'unit', label: 'ĐVT', widthPercent: 7.3, visible: true },
              { key: 'quantity', label: 'SL', widthPercent: 9.3, visible: true }, // Outdated 9.3%
              { key: 'unitPrice', label: 'Đơn giá', widthPercent: 17.2, visible: true },
              { key: 'discount', label: 'CK', widthPercent: 6.8, visible: true },
              { key: 'lineTotal', label: 'T.Tiền', widthPercent: 19.2, visible: true }
            ]
          }
        }
      };

      // Sync into CS01
      syncTemplatesFromServer(outdatedServerPayload, 'CS01');

      // Retrieve template
      const synced = getTemplate('sales', 'CS01');

      // Assert that columns were upgraded to canonical specs
      const noteCol = synced.table!.columns.find(c => c.key === 'note');
      const qtyCol = synced.table!.columns.find(c => c.key === 'quantity');
      expect(noteCol?.widthPercent).toBe(30.0);
      expect(noteCol?.label).toBe('Ghi chú cũ'); // Custom label preserved!
      expect(qtyCol?.widthPercent).toBe(7.5);

      // Assert that store branding was preserved
      expect(synced.company!.name).toBe('EZISALE SHOWROOM TRUNG TÂM');
      expect(synced.company!.details).toContain('demo_cs01_pass');
    });
  });
});
