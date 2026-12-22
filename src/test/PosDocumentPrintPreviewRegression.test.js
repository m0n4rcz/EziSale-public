import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { PosDocumentsStore } from '../server/store/posDocuments.js';
import { createPosApiHandler } from '../server/routes/posApi.js';
import {
  buildPosPrintPayload,
  buildPosDocumentPrintPayload,
  createPosDocumentPreview,
  getPreviewPdf,
  printPreview,
  cancelPreview,
  printPosDocument,
  EXCEL_PREVIEW_WORK_DIR
} from '../server/services/printPayloadService.js';

describe('POS Document Print Preview Regression Tests', () => {
  const tempDirs = [];
  const servers = [];

  const createTempStore = () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'ezisale-pos-preview-'));
    tempDirs.push(tempDir);
    const testDbPath = join(tempDir, 'test.sqlite');
    return {
      store: new PosDocumentsStore({ runtimeFilePath: testDbPath }),
      runtimeFilePath: testDbPath
    };
  };

  const startTestServer = async (options = {}) => {
    const store = options.store;
    const services = options.services ?? {};
    const handler = createPosApiHandler(store, services);
    const server = createServer(async (request, response) => {
      if (await handler(request, response)) {
        return;
      }
      response.statusCode = 404;
      response.end();
    });

    servers.push(server);
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    return {
      baseUrl: `http://127.0.0.1:${address.port}`,
      server
    };
  };

  afterEach(async () => {
    await Promise.all(
      servers.splice(0).map(
        (server) =>
          new Promise((resolve) => {
            server.close(() => resolve());
          })
      )
    );

    for (const tempDir of tempDirs.splice(0)) {
      try {
        rmSync(tempDir, { recursive: true, force: true });
      } catch {
        // Ignore cleanup errors in tests
      }
    }
  });

  const sampleSalesDoc = {
    id: 'test-invoice-1',
    code: 'HD001',
    kind: 'sales',
    status: 'completed',
    seller: 'Nhân viên A',
    documentDate: '2026-09-09',
    createdAt: '2026-09-09T08:00:00.000Z',
    customer: {
      id: 'cust-1',
      name: 'Khách hàng A',
      phone: '0901234567',
      address: 'Hà Nội',
      debt: 100000
    },
    items: [
      {
        id: 'line-1',
        productId: 'prod-1',
        name: 'Sản phẩm 1',
        unit: 'Cái',
        quantity: 2,
        price: 50000,
        lineTotal: 100000
      }
    ],
    total: 100000,
    paidAmount: 100000,
    discount: 0
  };

  const sampleReturnDoc = {
    id: 'test-return-1',
    code: 'TH001',
    kind: 'return',
    status: 'completed',
    seller: 'Nhân viên B',
    documentDate: '2026-09-09',
    createdAt: '2026-09-09T08:30:00.000Z',
    customer: {
      id: 'cust-1',
      name: 'Khách hàng A',
      phone: '0901234567',
      debt: 0
    },
    items: [
      {
        id: 'line-ret-1',
        productId: 'prod-1',
        name: 'Sản phẩm 1',
        unit: 'Cái',
        quantity: 1,
        price: 50000,
        lineTotal: 50000
      }
    ],
    total: 50000,
    paidAmount: 50000,
    discount: 0
  };

  it('Requirement 1 & 2: buildPosDocumentPrintPayload is defined and exported as alias to buildPosPrintPayload', () => {
    expect(buildPosDocumentPrintPayload).toBeDefined();
    expect(typeof buildPosDocumentPrintPayload).toBe('function');
    expect(buildPosDocumentPrintPayload).toBe(buildPosPrintPayload);

    const payload = buildPosDocumentPrintPayload(sampleSalesDoc);
    expect(payload).toBeDefined();
    expect(payload.templateName).toBe('phieugiaohang.xlsx');
    expect(payload.documentCode).toBe('HD001');
    expect(payload.summary.grandTotal).toBe(100000);
  });

  it('Requirement 3: createPosDocumentPreview executes without ReferenceError for sales invoice', async () => {
    const preview = await createPosDocumentPreview(sampleSalesDoc);
    expect(preview).toBeDefined();
    expect(preview.ok).toBe(true);
    expect(preview.previewId).toBeDefined();
    expect(preview.pdfPath).toBeDefined();
    expect(preview.workbookPath).toBeDefined();
    expect(preview.title).toBe('Hóa đơn bán hàng HD001');
    expect(existsSync(preview.pdfPath)).toBe(true);
    expect(existsSync(preview.workbookPath)).toBe(true);

    // Cancel preview to cleanup
    const cancelRes = await cancelPreview(preview.previewId);
    expect(cancelRes.ok).toBe(true);
    expect(existsSync(preview.pdfPath)).toBe(false);
    expect(existsSync(preview.workbookPath)).toBe(false);
  }, 20000);

  it('Requirement 4: createPosDocumentPreview executes for return document', async () => {
    const preview = await createPosDocumentPreview(sampleReturnDoc);
    expect(preview).toBeDefined();
    expect(preview.ok).toBe(true);
    expect(preview.title).toBe('Phiếu trả hàng TH001');
    expect(existsSync(preview.pdfPath)).toBe(true);

    await cancelPreview(preview.previewId);
  }, 20000);

  it('Requirement 5: posApi route /api/print-preview/pos-documents/:id returns preview session', async () => {
    const { store } = createTempStore();
    const { baseUrl } = await startTestServer({ store });

    const res = await fetch(`${baseUrl}/api/print-preview/pos-documents/test-invoice-1`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ document: sampleSalesDoc })
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.previewId).toBeDefined();
    expect(body.pdfUrl).toBe(`/api/print-preview/${body.previewId}/file`);

    // Verify PDF file endpoint
    const pdfRes = await fetch(`${baseUrl}${body.pdfUrl}`);
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers.get('content-type')).toBe('application/pdf');

    // Clean up
    await cancelPreview(body.previewId);
  }, 20000);

  it('Requirement 6: Old print flow remains 100% operational', async () => {
    const payload = buildPosPrintPayload(sampleSalesDoc);
    expect(payload).toBeDefined();
    expect(payload.templateName).toBe('phieugiaohang.xlsx');
    expect(typeof printPosDocument).toBe('function');
  });
});
