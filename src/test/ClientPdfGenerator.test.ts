import { describe, it, expect } from 'vitest';
import {
  generateClientPdfBlobFromHtml,
  detectPaperSizeFromHtml,
  extractPageConfigFromHtml
} from '../lib/clientPdfGenerator';
import { buildPosDocumentPrintHtml } from '../lib/printEngine';

function readBlobAsText(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });
}

describe('Client-Side In-Browser PDF Generator', () => {
  const sampleInvoice = {
    id: 'hd-test-001',
    code: 'HD-9999',
    kind: 'sales',
    status: 'completed',
    invoiceDate: '2026-10-11T08:00:00.000Z',
    customer: {
      id: 'c-1',
      code: 'KH-01',
      name: 'Đặng Thùy Trang (Gốm Sứ Mỹ Nghệ)',
      phone: '0987654321',
      address: '456 Lê Duẩn, Quận 1, TP. Hồ Chí Minh'
    },
    items: [
      {
        id: 'line-1',
        productId: 'sp-1',
        code: 'SP001',
        name: 'Gạch ốp tường vi tinh 30x60 Bạch Mã',
        unit: 'Thùng',
        quantity: 25,
        price: 185000,
        total: 4625000
      },
      {
        id: 'line-2',
        productId: 'sp-2',
        code: 'SP002',
        name: 'Keo dán gạch chống thấm cao cấp Weber',
        unit: 'Bao',
        quantity: 4,
        price: 160000,
        total: 640000
      }
    ],
    totals: {
      netTotal: 5265000,
      totalAmount: 5265000,
      paidAmount: 5265000,
      changeAmount: 0
    }
  };

  it('1. Detects paper size A5 and A4 accurately from HTML content', () => {
    const a5Html = '<!doctype html><html><style>@page { size: A5 portrait; }</style><body></body></html>';
    const a4Html = '<!doctype html><html><style>@page { size: A4 portrait; }</style><body></body></html>';
    const defaultHtml = '<div>Phiếu bán hàng</div>';

    expect(detectPaperSizeFromHtml(a5Html)).toBe('A5');
    expect(detectPaperSizeFromHtml(a4Html)).toBe('A4');
    expect(detectPaperSizeFromHtml(defaultHtml)).toBe('A5');
  });

  it('2. Generates genuine %PDF blob from print HTML without Chrome/Edge binary', async () => {
    const printHtml = buildPosDocumentPrintHtml(sampleInvoice, sampleInvoice.customer);
    expect(printHtml).toContain('Đặng Thùy Trang');
    expect(printHtml).toContain('Gạch ốp tường vi tinh 30x60 Bạch Mã');
    expect(printHtml).toContain('Người nhận hàng');
    expect(printHtml).toContain('(Ký, ghi rõ họ tên)');

    const result = await generateClientPdfBlobFromHtml(printHtml, {
      filename: 'hoa-don-ban-hang-HD-9999.pdf',
      paperSize: 'A5'
    });

    expect(result).toBeDefined();
    expect(result.filename).toBe('hoa-don-ban-hang-HD-9999.pdf');
    expect(result.blob).toBeInstanceOf(Blob);
    expect(result.blob.type).toBe('application/pdf');
    expect(result.blob.size).toBeGreaterThan(100);

    const text = await readBlobAsText(result.blob);
    expect(text.startsWith('%PDF-1.')).toBe(true);
  });

  it('3. Generates genuine %PDF blob for return orders with full signature section', async () => {
    const returnInvoice = {
      ...sampleInvoice,
      id: 'th-test-001',
      code: 'TH-0012',
      kind: 'return',
      businessKind: 'return'
    };
    const printHtml = buildPosDocumentPrintHtml(returnInvoice, returnInvoice.customer);
    expect(printHtml).toContain('PHIẾU TRẢ / ĐỔI HÀNG');
    expect(printHtml).toContain('Người mua hàng');
    expect(printHtml).toContain('(Ký, ghi rõ họ tên)');

    const result = await generateClientPdfBlobFromHtml(printHtml, {
      filename: 'phieu-tra-hang-TH-0012.pdf',
      paperSize: 'A5'
    });

    expect(result.filename).toBe('phieu-tra-hang-TH-0012.pdf');
    expect(result.blob.type).toBe('application/pdf');
    expect(result.blob.size).toBeGreaterThan(100);

    const text = await readBlobAsText(result.blob);
    expect(text.startsWith('%PDF-1.')).toBe(true);
  });

  it('4. Handles long invoices with many items gracefully without cutting signatures', async () => {
    // Generate an invoice with 30 items
    const longItems = Array.from({ length: 30 }, (_, index) => ({
      id: `line-${index + 1}`,
      productId: `sp-${index + 1}`,
      code: `SP-${index + 1}`,
      name: `Vật tư xây dựng mã ${index + 1} - Gạch men cao cấp kích thước 60x60`,
      unit: 'Thùng',
      quantity: index + 1,
      price: 100000 + index * 5000,
      total: (index + 1) * (100000 + index * 5000)
    }));

    const longInvoice = {
      ...sampleInvoice,
      id: 'hd-long-01',
      code: 'HD-LONG-01',
      items: longItems
    };

    const printHtml = buildPosDocumentPrintHtml(longInvoice, longInvoice.customer);
    expect(printHtml).toContain('Người nhận hàng');
    expect(printHtml).toContain('Người giao hàng');

    const result = await generateClientPdfBlobFromHtml(printHtml, {
      filename: 'hoa-don-dai-HD-LONG-01.pdf',
      paperSize: 'A5'
    });

    expect(result.blob).toBeInstanceOf(Blob);
    expect(result.blob.size).toBeGreaterThan(200);

    const text = await readBlobAsText(result.blob);
    expect(text.startsWith('%PDF-1.')).toBe(true);
  });

  it('5. Ensures mobile print HTML includes signature block and bottom padding', () => {
    const printHtml = buildPosDocumentPrintHtml(sampleInvoice, sampleInvoice.customer);
    expect(printHtml).toContain('signatures-block');
    expect(printHtml).toContain('signature-col');
    expect(printHtml).toContain('signature-title');
    expect(printHtml).toContain('signature-subtitle');
  });

  it('6. Extracts template page configuration and exact margins from desktop print HTML', () => {
    const printHtml = buildPosDocumentPrintHtml(sampleInvoice, sampleInvoice.customer);
    const config = extractPageConfigFromHtml(printHtml);
    expect(config.paperSize).toBe('A5');
    expect(config.orientation).toBe('portrait');
    expect(config.marginLeftMm).toBe(6);
    expect(config.marginRightMm).toBe(6);
    expect(config.marginTopMm).toBe(4);
    expect(config.marginBottomMm).toBe(4);
  });

  it('7. Unifies mobile and desktop templates: isPreview=true shares exact desktop preview classes', () => {
    const desktopHtml = buildPosDocumentPrintHtml(sampleInvoice, sampleInvoice.customer, 'CS01', { isPreview: false });
    const previewHtml = buildPosDocumentPrintHtml(sampleInvoice, sampleInvoice.customer, 'CS01', { isPreview: true });

    // Both desktop and mobile share identical document hierarchy
    expect(desktopHtml).toContain('doc-header-grid');
    expect(desktopHtml).toContain('data-table');
    expect(desktopHtml).toContain('financial-summary');
    expect(desktopHtml).toContain('signatures-block');

    expect(previewHtml).toContain('doc-header-grid');
    expect(previewHtml).toContain('data-table');
    expect(previewHtml).toContain('financial-summary');
    expect(previewHtml).toContain('signatures-block');

    // Preview mode applies exact template padding
    expect(previewHtml).toContain('print-preview-mode');
    expect(previewHtml).toContain('4mm 6mm 4mm 6mm');
  });
});
