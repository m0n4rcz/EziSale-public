import { describe, expect, it } from 'vitest';
import {
  buildPosDocumentPrintHtml,
  syncTemplatesFromServer,
  resetTemplate,
  clearTemplateCache
} from '../lib/printEngine/index';
// @ts-expect-error JS service module without types
import { createHtmlPdfBuffer } from '../server/services/htmlPdfService.js';
// @ts-expect-error JS module without types
import { createPosApiHandler } from '../server/routes/posApi.js';
// @ts-expect-error JS module without types
import { PosDocumentsStore } from '../server/store/posDocuments.js';

const sampleSalesInvoice = {
  id: 'HD-8899',
  code: 'HD-8899',
  kind: 'sales',
  status: 'completed',
  createdAt: '2026-10-11T08:30:00.000Z',
  customer: {
    id: 'cust-101',
    code: 'KH00101',
    name: 'Nguyễn Văn Long (Cửa hàng gạch Đại Phát)',
    phone: '0912345678',
    address: '123 Đường 3/2, Quận 10, TP. Hồ Chí Minh'
  },
  items: [
    {
      id: 'item-1',
      productId: 'sp-1',
      code: 'SP001',
      name: 'Gạch ốp tường vi tinh 30x60 Bạch Mã',
      unit: 'Thùng',
      quantity: 50,
      price: 185000,
      total: 9250000,
      discount: 0
    },
    {
      id: 'item-2',
      productId: 'sp-2',
      code: 'SP002',
      name: 'Keo dán gạch chống thấm cao cấp Weber',
      unit: 'Bao',
      quantity: 10,
      price: 160000,
      total: 1600000,
      discount: 0
    }
  ],
  totals: {
    subTotal: 10850000,
    discountAmount: 0,
    netTotal: 10850000,
    totalAmount: 10850000,
    paidAmount: 10850000,
    debtAmount: 0,
    changeAmount: 0
  },
  note: 'Giao hàng giờ hành chính, gọi trước 30 phút.'
};

const sampleReturnOrder = {
  id: 'TH-3322',
  code: 'TH-3322',
  kind: 'return',
  status: 'completed',
  createdAt: '2026-10-11T09:15:00.000Z',
  customer: {
    id: 'cust-202',
    code: 'KH00202',
    name: 'Công ty XD Hoàng Long',
    phone: '0987654321',
    address: '456 Lê Duẩn, Quận 1, TP. Hồ Chí Minh'
  },
  items: [
    {
      id: 'ret-1',
      productId: 'sp-3',
      code: 'SP003',
      name: 'Gạch lát nền Ceramic 60x60 Prime',
      unit: 'Hộp',
      quantity: 8,
      price: 210000,
      total: 1680000,
      businessKind: 'return'
    }
  ],
  totals: {
    totalAmount: 1680000,
    paidAmount: 1680000
  },
  note: 'Hàng thừa công trình hoàn lại.'
};

const discountInvoice = {
  ...sampleSalesInvoice,
  id: 'HD-9900',
  code: 'HD-9900',
  items: [
    {
      id: 'item-1',
      productId: 'sp-1',
      code: 'SP001',
      name: 'Gạch ốp tường vi tinh 30x60 Bạch Mã',
      unit: 'Thùng',
      quantity: 20,
      price: 185000,
      discountAmount: 50000,
      total: 3650000
    }
  ]
};

describe('Desktop and Mobile PDF Invoice Parity Verification', () => {
  it('1. Generates identical table columns, headers, totals, and signatures for zero-discount sales invoice', () => {
    // Desktop standard flow (isPreview: false)
    const desktopHtml = buildPosDocumentPrintHtml(sampleSalesInvoice, sampleSalesInvoice.customer, 'CS01', { isPreview: false });

    // Mobile preview flow (isPreview: true)
    const mobileHtml = buildPosDocumentPrintHtml(sampleSalesInvoice, sampleSalesInvoice.customer, 'CS01', { isPreview: true });

    // Both must display the exact same table headers (including CK)
    const expectedHeaders = ['STT', 'Tên hàng', 'Ghi chú', 'ĐVT', 'SL', 'Đơn giá', 'CK', 'T.Tiền'];
    for (const header of expectedHeaders) {
      expect(desktopHtml).toContain(header);
      expect(mobileHtml).toContain(header);
    }

    // Both must display identical customer info
    expect(desktopHtml).toContain('Nguyễn Văn Long');
    expect(mobileHtml).toContain('Nguyễn Văn Long');
    expect(desktopHtml).toContain('0912345678');
    expect(mobileHtml).toContain('0912345678');
    expect(desktopHtml).toContain('123 Đường 3/2, Quận 10');
    expect(mobileHtml).toContain('123 Đường 3/2, Quận 10');

    // Both must display identical line items
    expect(desktopHtml).toContain('Gạch ốp tường vi tinh 30x60 Bạch Mã');
    expect(mobileHtml).toContain('Gạch ốp tường vi tinh 30x60 Bạch Mã');
    expect(desktopHtml).toContain('Keo dán gạch chống thấm cao cấp Weber');
    expect(mobileHtml).toContain('Keo dán gạch chống thấm cao cấp Weber');

    // Both must display identical financial totals and notes
    expect(desktopHtml).toContain('10.850.000');
    expect(mobileHtml).toContain('10.850.000');
    expect(desktopHtml).toContain('Lưu ý: Vui lòng kiểm tra hàng trước khi nhận hàng');
    expect(mobileHtml).toContain('Lưu ý: Vui lòng kiểm tra hàng trước khi nhận hàng');

    // Both must display identical signature titles
    expect(desktopHtml).toContain('Người nhận hàng');
    expect(mobileHtml).toContain('Người nhận hàng');
    expect(desktopHtml).toContain('Người giao hàng');
    expect(mobileHtml).toContain('Người giao hàng');
    expect(desktopHtml).toContain('(Ký, ghi rõ họ tên)');
    expect(mobileHtml).toContain('(Ký, ghi rõ họ tên)');
  });

  it('2. Correctly renders the CK column on BOTH desktop and mobile when discounts exist', () => {
    const desktopHtml = buildPosDocumentPrintHtml(discountInvoice, discountInvoice.customer, 'CS01', { isPreview: false });
    const mobileHtml = buildPosDocumentPrintHtml(discountInvoice, discountInvoice.customer, 'CS01', { isPreview: true });

    // When an invoice has discounts, BOTH must display the CK column
    expect(desktopHtml).toMatch(/<th[^>]*>\s*CK\s*<\/th>/);
    expect(mobileHtml).toMatch(/<th[^>]*>\s*CK\s*<\/th>/);
  });

  it('3. Generates identical table columns, headers, totals, and signatures for return order', () => {
    const desktopReturnHtml = buildPosDocumentPrintHtml(sampleReturnOrder, sampleReturnOrder.customer, 'CS01', { isPreview: false });
    const mobileReturnHtml = buildPosDocumentPrintHtml(sampleReturnOrder, sampleReturnOrder.customer, 'CS01', { isPreview: true });

    const expectedHeaders = ['STT', 'Tên hàng', 'Ghi chú', 'ĐVT', 'SL', 'Đơn giá', 'CK', 'T.Tiền'];
    for (const header of expectedHeaders) {
      expect(desktopReturnHtml).toContain(header);
      expect(mobileReturnHtml).toContain(header);
    }
    expect(desktopReturnHtml).toContain('PHIẾU TRẢ / ĐỔI HÀNG');
    expect(mobileReturnHtml).toContain('PHIẾU TRẢ / ĐỔI HÀNG');
    expect(desktopReturnHtml).toContain('Gạch lát nền Ceramic 60x60 Prime');
    expect(mobileReturnHtml).toContain('Gạch lát nền Ceramic 60x60 Prime');
    expect(desktopReturnHtml).toContain('1.680.000');
    expect(mobileReturnHtml).toContain('1.680.000');
    expect(desktopReturnHtml).toContain('Lưu ý: Vui lòng kiểm tra hàng trước khi nhận hàng');
    expect(mobileReturnHtml).toContain('Lưu ý: Vui lòng kiểm tra hàng trước khi nhận hàng');
    expect(desktopReturnHtml).toContain('Người mua hàng');
    expect(mobileReturnHtml).toContain('Người mua hàng');
    expect(desktopReturnHtml).toContain('Người bán hàng');
    expect(mobileReturnHtml).toContain('Người bán hàng');
  });

  it('4. Chromium generates matching, valid vector PDF buffers from desktop and mobile print HTML', async () => {
    const desktopHtml = buildPosDocumentPrintHtml(sampleSalesInvoice, sampleSalesInvoice.customer, 'CS01', { isPreview: false });
    const mobileHtml = buildPosDocumentPrintHtml(sampleSalesInvoice, sampleSalesInvoice.customer, 'CS01', { isPreview: true });

    const desktopPdfBuffer = await createHtmlPdfBuffer(desktopHtml);
    const mobilePdfBuffer = await createHtmlPdfBuffer(mobileHtml);

    // Both must be valid PDF documents
    expect(Buffer.isBuffer(desktopPdfBuffer)).toBe(true);
    expect(Buffer.isBuffer(mobilePdfBuffer)).toBe(true);
    expect(desktopPdfBuffer.subarray(0, 5).toString()).toBe('%PDF-');
    expect(mobilePdfBuffer.subarray(0, 5).toString()).toBe('%PDF-');

    // Both must have valid vector PDF content (> 1KB)
    expect(desktopPdfBuffer.length).toBeGreaterThan(1000);
    expect(mobilePdfBuffer.length).toBeGreaterThan(1000);

    // The PDF size difference should be negligible (< 1% due to timestamp/metadata)
    const sizeDiff = Math.abs(desktopPdfBuffer.length - mobilePdfBuffer.length);
    const pctDiff = (sizeDiff / desktopPdfBuffer.length) * 100;
    expect(pctDiff).toBeLessThan(1.0);

    // Both must contain the standard MediaBox for A5 paper (148mm x 210mm = ~419.5 x 595.3 pt)
    const desktopPdfStr = desktopPdfBuffer.toString('binary');
    const mobilePdfStr = mobilePdfBuffer.toString('binary');

    expect(desktopPdfStr).toContain('/MediaBox');
    expect(mobilePdfStr).toContain('/MediaBox');

    // Both MediaBox dimensions match standard A5
    const mediaBoxRegex = /\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/;
    const desktopMatch = mediaBoxRegex.exec(desktopPdfStr);
    const mobileMatch = mediaBoxRegex.exec(mobilePdfStr);

    expect(desktopMatch).not.toBeNull();
    expect(mobileMatch).not.toBeNull();
    if (desktopMatch && mobileMatch) {
      expect(Math.round(parseFloat(desktopMatch[1]))).toBe(Math.round(parseFloat(mobileMatch[1])));
      expect(Math.round(parseFloat(desktopMatch[2]))).toBe(Math.round(parseFloat(mobileMatch[2])));
    }
  }, 35000);

  it('5. Dynamic store name sync: "VLXD TRUNG TÂM" is strictly synchronized to both desktop and mobile', async () => {
    // Simulate server providing customized store profile "VLXD TRUNG TÂM"
    const serverTemplates = {
      sales: {
        company: {
          name: 'VLXD TRUNG TÂM',
          details: 'HOTLINE: 0902000201 - 0902000202\nĐC: 450 Võ Văn Ngân, TP. Thủ Đức, TP.HCM'
        }
      }
    };

    // Client syncs server templates
    syncTemplatesFromServer(serverTemplates, 'CS01');

    // Both desktop and mobile read the synced store configuration
    const desktopHtml = buildPosDocumentPrintHtml(sampleSalesInvoice, sampleSalesInvoice.customer, 'CS01', { isPreview: false });
    const mobileHtml = buildPosDocumentPrintHtml(sampleSalesInvoice, sampleSalesInvoice.customer, 'CS01', { isPreview: true });

    // Both MUST output the configured store name "VLXD TRUNG TÂM"
    expect(desktopHtml).toContain('VLXD TRUNG TÂM');
    expect(mobileHtml).toContain('VLXD TRUNG TÂM');

    // Neither should have the stale default "CHI NHÁNH TRUNG TÂM"
    expect(desktopHtml).not.toContain('CHI NHÁNH TRUNG TÂM');
    expect(mobileHtml).not.toContain('CHI NHÁNH TRUNG TÂM');

    // Both generate matching vector PDF buffers with custom store name
    const desktopPdf = await createHtmlPdfBuffer(desktopHtml);
    const mobilePdf = await createHtmlPdfBuffer(mobileHtml);

    expect(Buffer.isBuffer(desktopPdf)).toBe(true);
    expect(Buffer.isBuffer(mobilePdf)).toBe(true);
    expect(desktopPdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(mobilePdf.subarray(0, 5).toString()).toBe('%PDF-');

    // Clean up
    resetTemplate('sales', 'CS01');
    clearTemplateCache();
  }, 35000);

  it('6. Backend PDF route automatically reconciles stale/default client HTML with server store settings', async () => {
    const store = new PosDocumentsStore();
    store.tenantCode = 'CS01';
    store.settings = {
      allowNegativeStock: true,
      requirePinForPos: true,
      printTemplates: {
        sales: {
          company: {
            name: 'VLXD TRUNG TÂM',
            details: 'HOTLINE CHÍNH HÃNG: demo_cs02_pass'
          }
        }
      }
    };

    const mockDoc = {
      id: 'HD-9999',
      code: 'HD-9999',
      kind: 'sales',
      items: [],
      totals: { totalAmount: 1000000 }
    };
    store.documents.set('HD-9999', mockDoc);

    const staleClientHtml = `<!DOCTYPE html><html><body>
      <div class="company-block">
        <div class="company-name">CHI NHÁNH TRUNG TÂM</div>
        <div class="company-details">ĐC cũ</div>
      </div>
      <div>Nội dung hóa đơn</div>
    </body></html>`;

    let capturedHtml = '';
    const mockWorkbookServices = {
      createHtmlPdfBuffer: async (html: string) => {
        capturedHtml = html;
        return Buffer.from('%PDF-1.4 mock vector pdf buffer');
      }
    };

    const handler = createPosApiHandler(store, mockWorkbookServices, { authEnforced: false });

    let endBuffer: any = null;
    let statusCode = 0;
    const headers: Record<string, string> = {};

    const req = {
      method: 'POST',
      url: '/api/share-zalo/pos-documents/HD-9999?format=pdf',
      headers: { 'x-store-code': 'CS01' },
      [Symbol.asyncIterator]: async function* () {
        yield Buffer.from(JSON.stringify({
          document: mockDoc,
          printHtml: staleClientHtml
        }));
      }
    };

    const res = {
      statusCode: 200,
      setHeader: (k: string, v: string) => { headers[k.toLowerCase()] = v; },
      end: (data: any) => { endBuffer = data; }
    };

    await handler(req as any, res as any);

    // The backend route MUST have reconciled the HTML before creating the PDF buffer
    expect(capturedHtml).toContain('VLXD TRUNG TÂM');
    expect(capturedHtml).toContain('HOTLINE CHÍNH HÃNG: demo_cs02_pass');
    expect(capturedHtml).not.toContain('CHI NHÁNH TRUNG TÂM');

    // And returned a valid PDF
    expect(headers['content-type']).toBe('application/pdf');
    expect(headers['content-disposition']).toContain('hoa-don-ban-hang-HD-9999.pdf');
    expect(endBuffer).not.toBeNull();
  });
});
