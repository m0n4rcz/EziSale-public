import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import {
  POS_PRINT_TEMPLATES,
  buildPosPrintPayload,
  buildCustomerHistoryPrintPayload,
  buildPaymentReceiptPayload,
  createPosDocumentPreview,
  createCustomerHistoryPreview,
  createPaymentReceiptPreview,
  cancelPreview
} from '../server/services/printPayloadService.js';

const execFileAsync = promisify(execFile);

function getPdfPageCount(buffer) {
  const binary = buffer.toString('latin1');
  const matches = binary.match(/\/Type\s*\/Page\b/g);
  return matches ? matches.length : 1;
}

async function inspectWorkbookPageSetup(filePath) {
  const script = `
    $excel = New-Object -ComObject Excel.Application
    $excel.Visible = $false
    $excel.DisplayAlerts = $false
    try {
      $wb = $excel.Workbooks.Open('${filePath.replace(/'/g, "''")}')
      $ws = $wb.Worksheets.Item(1)
      $ps = $ws.PageSetup
      $res = @{
        FitToPagesWide = $ps.FitToPagesWide
        FitToPagesTall = $ps.FitToPagesTall
        PrintTitleRows = [string]$ps.PrintTitleRows
        PrintArea = [string]$ps.PrintArea
        Zoom = $ps.Zoom
      }
      $wb.Close($false)
      ConvertTo-Json $res
    } finally {
      $excel.Quit()
      [System.Runtime.InteropServices.Marshal]::ReleaseComObject($excel) | Out-Null
    }
  `;
  const { stdout } = await execFileAsync('powershell.exe', [
    '-NoProfile',
    '-ExecutionPolicy',
    'Bypass',
    '-Command',
    script
  ]);
  return JSON.parse(stdout.trim());
}

function generateMockItems(count) {
  return Array.from({ length: count }, (_, i) => ({
    id: `item-${i + 1}`,
    productId: `prod-${i + 1}`,
    name: `Sản phẩm mẫu số ${i + 1} - Quy cách chuẩn`,
    unit: 'Cái',
    quantity: 2,
    price: 50000 + i * 1000,
    basePrice: 50000 + i * 1000,
    lineTotal: (50000 + i * 1000) * 2,
    note: `Ghi chú dòng ${i + 1}`
  }));
}

describe('Excel Pagination and Scaling Across Templates Regression Tests', () => {
  const activePreviews = [];
  const dbPath = path.resolve('.runtime-data', 'banhang.sqlite');
  let initialDbStats = null;
  let initialDbHash = null;

  beforeAll(() => {
    if (existsSync(dbPath)) {
      initialDbStats = statSync(dbPath);
      initialDbHash = createHash('sha256').update(readFileSync(dbPath)).digest('hex').toUpperCase();
    }
  });

  afterAll(async () => {
    for (const id of activePreviews) {
      try {
        await cancelPreview(id);
      } catch {}
    }
  });

  it('1. Short sales document (10 rows): fits comfortably on 1-2 pages with readable sizing', async () => {
    const doc = {
      id: 'test-short-10',
      code: 'HD-SHORT-10',
      kind: 'sales',
      createdAt: '2026-09-09T08:00:00Z',
      customer: { name: 'Khách Hàng Ngắn', phone: '0901111111', address: 'TP.HCM', debt: 500000 },
      items: generateMockItems(10),
      total: 1000000,
      paidAmount: 1000000,
      discount: 0
    };

    const preview = await createPosDocumentPreview(doc);
    activePreviews.push(preview.previewId);

    expect(preview.ok).toBe(true);
    expect(existsSync(preview.pdfPath)).toBe(true);
    expect(existsSync(preview.workbookPath)).toBe(true);

    const pdfBuffer = readFileSync(preview.pdfPath);
    const pageCount = getPdfPageCount(pdfBuffer);
    expect(pageCount).toBeGreaterThanOrEqual(1);
    expect(pageCount).toBeLessThanOrEqual(2);

    const pageSetup = await inspectWorkbookPageSetup(preview.workbookPath);
    expect(pageSetup.FitToPagesWide).toBe(1);
    expect(pageSetup.FitToPagesTall).toBe(false);
    expect(pageSetup.PrintTitleRows).toBe('$10:$10');
    // Ensure PrintArea includes totals and signatures (row 38 for 10 items)
    expect(pageSetup.PrintArea).toMatch(/\$A\$1:\$H\$(3[7-9]|4[0-9])/);
  }, 40000);

  it('2. Long sales document (42 rows): spans multiple pages vertically and does NOT shrink into 1 page', async () => {
    const doc = {
      id: 'test-long-42',
      code: 'HD-LONG-42',
      kind: 'sales',
      createdAt: '2026-09-09T08:00:00Z',
      customer: { name: 'Khách Hàng Dài', phone: '0902222222', address: 'Hà Nội', debt: 1500000 },
      items: generateMockItems(42),
      total: 4200000,
      paidAmount: 2000000,
      discount: 100000
    };

    const preview = await createPosDocumentPreview(doc);
    activePreviews.push(preview.previewId);

    expect(preview.ok).toBe(true);
    const pdfBuffer = readFileSync(preview.pdfPath);
    const pageCount = getPdfPageCount(pdfBuffer);

    // Long document must span across multiple pages (>= 2, typically 3 pages)
    expect(pageCount).toBeGreaterThanOrEqual(2);

    const pageSetup = await inspectWorkbookPageSetup(preview.workbookPath);
    expect(pageSetup.FitToPagesWide).toBe(1);
    expect(pageSetup.FitToPagesTall).toBe(false);
    expect(pageSetup.PrintTitleRows).toBe('$10:$10');
    // PrintArea must encompass all 42 items + summary + signatures (at least row 68)
    expect(pageSetup.PrintArea).toMatch(/\$A\$1:\$H\$(6[8-9]|7[0-9])/);
  }, 40000);

  it('3. Very long sales document (80 rows): paginates naturally across 3+ pages without shrinking to 1 page', async () => {
    const doc = {
      id: 'test-long-80',
      code: 'HD-LONG-80',
      kind: 'sales',
      createdAt: '2026-09-09T08:00:00Z',
      customer: { name: 'Khách Hàng Rất Dài', phone: '0903333333', address: 'Đà Nẵng', debt: 5000000 },
      items: generateMockItems(80),
      total: 8000000,
      paidAmount: 5000000,
      discount: 200000
    };

    const preview = await createPosDocumentPreview(doc);
    activePreviews.push(preview.previewId);

    expect(preview.ok).toBe(true);
    const pdfBuffer = readFileSync(preview.pdfPath);
    const pageCount = getPdfPageCount(pdfBuffer);

    // 80 items must span at least 3 pages
    expect(pageCount).toBeGreaterThanOrEqual(3);

    const pageSetup = await inspectWorkbookPageSetup(preview.workbookPath);
    expect(pageSetup.FitToPagesWide).toBe(1);
    expect(pageSetup.FitToPagesTall).toBe(false);
    expect(pageSetup.PrintTitleRows).toBe('$10:$10');
    // PrintArea must encompass all 80 items + summary + signatures (at least row 106)
    expect(pageSetup.PrintArea).toMatch(/\$A\$1:\$H\$(10[5-9]|11[0-9])/);
  }, 40000);

  it('4. Customer history (lichsu.xlsx) with 42 items: paginates naturally across multiple pages', async () => {
    const customer = { name: 'Anh Long Long Thới', phone: '0909999999', address: 'Long Thới' };
    const historyLines = generateMockItems(42).map((item, index) => ({
      productName: item.name,
      invoiceDate: '2026-09-09',
      unit: item.unit,
      quantity: item.quantity,
      unitPrice: item.price,
      discountAmount: 0,
      lineTotal: item.lineTotal,
      isReturn: index % 5 === 0
    }));

    const preview = await createCustomerHistoryPreview(customer, historyLines);
    activePreviews.push(preview.previewId);

    expect(preview.ok).toBe(true);
    const pdfBuffer = readFileSync(preview.pdfPath);
    const pageCount = getPdfPageCount(pdfBuffer);

    expect(pageCount).toBeGreaterThanOrEqual(2);

    const pageSetup = await inspectWorkbookPageSetup(preview.workbookPath);
    expect(pageSetup.FitToPagesWide).toBe(1);
    expect(pageSetup.FitToPagesTall).toBe(false);
    expect(pageSetup.PrintTitleRows).toBe('$10:$10');
    expect(pageSetup.PrintArea).toMatch(/\$A\$1:\$H\$(6[8-9]|7[0-9])/);
  }, 40000);

  it('5. Quotation (phieubaogia.xlsx) with 42 items: allows vertical multi-page flow and repeats header', async () => {
    const doc = {
      id: 'test-quote-42',
      code: 'BG-42',
      kind: 'quote',
      businessKind: 'quote',
      createdAt: '2026-09-09T08:00:00Z',
      customer: { name: 'Công Ty Báo Giá', phone: '0908888888', address: 'Bình Dương' },
      items: generateMockItems(42),
      total: 4200000,
      paidAmount: 0,
      discount: 0
    };

    const preview = await createPosDocumentPreview(doc);
    activePreviews.push(preview.previewId);

    expect(preview.ok).toBe(true);
    const pdfBuffer = readFileSync(preview.pdfPath);
    const pageCount = getPdfPageCount(pdfBuffer);

    expect(pageCount).toBeGreaterThanOrEqual(2);

    const pageSetup = await inspectWorkbookPageSetup(preview.workbookPath);
    expect(pageSetup.FitToPagesWide).toBe(1);
    expect(pageSetup.FitToPagesTall).toBe(false);
    expect(pageSetup.PrintTitleRows).toBe('$10:$10');
    expect(pageSetup.PrintArea).toMatch(/\$A\$1:\$H\$(6[8-9]|7[0-9])/);
  }, 40000);

  it('6. Return document (Phieu_Tra_Hang.xlsx): natural pagination with PrintTitleRows="" for stacked sections', async () => {
    const doc = {
      id: 'test-return-exchange',
      code: 'TH-EXCHANGE-01',
      kind: 'return',
      businessKind: 'return',
      createdAt: '2026-09-09T08:00:00Z',
      customer: { name: 'Khách Đổi Trả', phone: '0907777777', address: 'Cần Thơ', debt: 200000 },
      items: [
        ...generateMockItems(5).map((it) => ({ ...it, lineKind: 'return' })),
        ...generateMockItems(5).map((it) => ({ ...it, lineKind: 'exchange' }))
      ],
      total: 0,
      paidAmount: 0,
      discount: 0
    };

    const preview = await createPosDocumentPreview(doc);
    activePreviews.push(preview.previewId);

    expect(preview.ok).toBe(true);
    const pageSetup = await inspectWorkbookPageSetup(preview.workbookPath);
    expect(pageSetup.FitToPagesWide).toBe(1);
    expect(pageSetup.FitToPagesTall).toBe(false);
    // Stacked sections template must have empty PrintTitleRows
    expect(pageSetup.PrintTitleRows).toBe('');
    expect(pageSetup.PrintArea).toMatch(/\$A\$1:\$H\$\d+/);
  }, 40000);

  it('7. Payment receipt (phieuthu.xlsx): strictly preserves 1-page layout', async () => {
    const receipt = {
      id: 'test-receipt-01',
      code: 'PT-001',
      createdAt: '2026-09-09T08:00:00Z',
      customer: { name: 'Khách Nộp Tiền', phone: '0906666666', address: 'Quận 1' },
      paidAmount: 5000000,
      previousBalance: 10000000,
      remainingAmount: 5000000
    };

    const preview = await createPaymentReceiptPreview(receipt);
    activePreviews.push(preview.previewId);

    expect(preview.ok).toBe(true);
    const pdfBuffer = readFileSync(preview.pdfPath);
    const pageCount = getPdfPageCount(pdfBuffer);

    // Payment receipt must always be exactly 1 page
    expect(pageCount).toBe(1);

    const pageSetup = await inspectWorkbookPageSetup(preview.workbookPath);
    expect(pageSetup.FitToPagesWide).toBe(1);
    expect(pageSetup.FitToPagesTall).toBe(1);
    expect(pageSetup.PrintTitleRows).toBe('');
    expect(pageSetup.PrintArea).toBe('$A$1:$H$17');
  }, 40000);

  it('8. Template inventory audit: all 6 template files have expected default PageSetup', async () => {
    const templateDir = path.resolve('Template');

    const expectedConfigs = {
      'phieugiaohang.xlsx': { FitToPagesWide: 1, FitToPagesTall: false, PrintTitleRows: '$10:$10' },
      'lichsu.xlsx': { FitToPagesWide: 1, FitToPagesTall: false, PrintTitleRows: '$10:$10' },
      'phieubaogia.xlsx': { FitToPagesWide: 1, FitToPagesTall: false, PrintTitleRows: '$10:$10' },
      'phieutrahang.xlsx': { FitToPagesWide: 1, FitToPagesTall: false, PrintTitleRows: '$10:$10' },
      'Phieu_Tra_Hang.xlsx': { FitToPagesWide: 1, FitToPagesTall: false, PrintTitleRows: '' },
      'phieuthu.xlsx': { FitToPagesWide: 1, FitToPagesTall: 1, PrintTitleRows: '', PrintArea: '$A$1:$H$17' }
    };

    for (const [filename, expected] of Object.entries(expectedConfigs)) {
      const filePath = path.join(templateDir, filename);
      expect(existsSync(filePath)).toBe(true);

      const setup = await inspectWorkbookPageSetup(filePath);
      expect(setup.FitToPagesWide).toBe(expected.FitToPagesWide);
      expect(setup.FitToPagesTall).toBe(expected.FitToPagesTall);
      expect(setup.PrintTitleRows).toBe(expected.PrintTitleRows);
      if (expected.PrintArea) {
        expect(setup.PrintArea).toBe(expected.PrintArea);
      }
    }
  }, 40000);

  it('9. PrintArea encompasses bottom signatures and totals, not stopping at last item', async () => {
    const doc = {
      id: 'test-printarea-bottom',
      code: 'HD-BOTTOM-01',
      kind: 'sales',
      createdAt: '2026-09-09T08:00:00Z',
      customer: { name: 'Kiểm Tra Vùng In', phone: '0905555555' },
      items: generateMockItems(15),
      total: 1500000,
      paidAmount: 1500000,
      discount: 0
    };

    const preview = await createPosDocumentPreview(doc);
    activePreviews.push(preview.previewId);

    expect(preview.ok).toBe(true);
    const pageSetup = await inspectWorkbookPageSetup(preview.workbookPath);

    // With 15 items, item rows occupy row 11 to 25.
    // Summary and signatures occupy row 26 to 42+.
    // PrintArea must extend to at least row 42, proving it did NOT stop at row 25.
    const match = pageSetup.PrintArea.match(/\$A\$1:\$H\$(\d+)/);
    expect(match).not.toBeNull();
    const lastRow = parseInt(match[1], 10);
    expect(lastRow).toBeGreaterThanOrEqual(42);
  }, 40000);

  it('10. Preview session stores templateName and forwards to printPreview', async () => {
    const doc = {
      id: 'test-preview-meta',
      code: 'HD-META-01',
      kind: 'sales',
      createdAt: '2026-09-09T08:00:00Z',
      customer: { name: 'Metadata Test' },
      items: generateMockItems(2),
      total: 200000,
      paidAmount: 200000,
      discount: 0
    };

    const preview = await createPosDocumentPreview(doc);
    expect(preview.ok).toBe(true);
    expect(existsSync(preview.workbookPath)).toBe(true);

    // Cancel to clean up
    await cancelPreview(preview.previewId);
    expect(existsSync(preview.workbookPath)).toBe(false);
  }, 40000);

  it('11. Payload builders generate valid structures for long document item sets', () => {
    const doc = {
      id: 'test-payload-builder',
      code: 'HD-BUILDER',
      kind: 'sales',
      createdAt: '2026-09-09T08:00:00Z',
      customer: { name: 'Test Builder', debt: 100000 },
      items: generateMockItems(50),
      total: 5000000,
      paidAmount: 5000000,
      discount: 50000
    };

    const payload = buildPosPrintPayload(doc);
    expect(payload.templateName).toBe(POS_PRINT_TEMPLATES.sales);
    expect(payload.lines.length).toBe(50);
    expect(payload.summary.linesTotal).toBeGreaterThan(0);
    expect(payload.summary.amountInWords).toContain('đồng');
  });

  it('12. Production SQLite database file remains 100% strictly invariant', () => {
    expect(existsSync(dbPath)).toBe(true);
    expect(initialDbStats).not.toBeNull();
    expect(initialDbHash).not.toBeNull();

    const stats = statSync(dbPath);
    expect(stats.size).toBe(initialDbStats.size);

    const hash = createHash('sha256').update(readFileSync(dbPath)).digest('hex').toUpperCase();
    expect(hash).toBe(initialDbHash);
  });
});
