import { once } from 'node:events';
import { createServer } from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildPosDocumentPrintHtml } from '../lib/printEngine/index.ts';
import { createPosApiHandler } from '../server/routes/posApi.js';
import { createHtmlPdfBuffer } from '../server/services/htmlPdfService.js';

const servers = [];

async function startServer(services) {
  const handler = createPosApiHandler({}, services);
  const server = createServer(async (request, response) => {
    if (await handler(request, response)) return;
    response.statusCode = 404;
    response.end();
  });
  servers.push(server);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return `http://127.0.0.1:${server.address().port}`;
}

function sampleDocument(kind) {
  return {
    id: `${kind}-1`,
    code: kind === 'return' ? 'TH-001' : 'HD-001',
    kind,
    status: 'completed',
    createdAt: '2026-09-20T08:00:00.000Z',
    customer: { id: 'customer-1', name: 'Khách kiểm thử', phone: '0901234567', debt: 0 },
    items: [{
      id: 'line-1',
      productId: 'product-1',
      code: 'SP-001',
      name: 'Sản phẩm kiểm thử',
      unit: 'Cái',
      quantity: 2,
      price: 50000,
      total: 100000
    }],
    discount: 0,
    fee: 0,
    paidAmount: kind === 'return' ? 0 : 100000,
    receivedAmount: kind === 'return' ? 0 : 100000,
    paymentMethod: 'cash'
  };
}

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise((resolve) => server.close(resolve))));
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('Zalo HTML-to-PDF for sales and return invoices', () => {
  it.each(['sales', 'return'])('builds the configured %s print HTML and routes it without Excel COM', async (kind) => {
    const document = sampleDocument(kind);
    const printHtml = buildPosDocumentPrintHtml(document);
    expect(printHtml.toLowerCase()).toContain('<!doctype html>');
    expect(printHtml).toContain(kind === 'return' ? 'PHIẾU TRẢ / ĐỔI HÀNG' : 'PHIẾU GIAO HÀNG');
    expect(printHtml).toContain('Khách kiểm thử');
    expect(printHtml).toContain('Sản phẩm kiểm thử');

    const shareZaloHtmlPosDocument = vi.fn(async (receivedDocument, receivedHtml) => ({
      ok: true,
      phone: receivedDocument.customer.phone,
      engine: 'html',
      receivedHtmlLength: receivedHtml.length
    }));
    const shareZaloPosDocument = vi.fn();
    const baseUrl = await startServer({ shareZaloHtmlPosDocument, shareZaloPosDocument });
    const response = await fetch(`${baseUrl}/api/share-zalo/pos-documents/${document.id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ document, printHtml })
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, engine: 'html' });
    expect(shareZaloHtmlPosDocument).toHaveBeenCalledWith(document, printHtml);
    expect(shareZaloPosDocument).not.toHaveBeenCalled();
  });

  it('returns the HTML-rendered PDF for the remote download branch', async () => {
    const document = sampleDocument('sales');
    const printHtml = buildPosDocumentPrintHtml(document);
    const expectedPdf = Buffer.from('%PDF-1.4 test');
    const createPdf = vi.fn(async () => expectedPdf);
    const legacyShare = vi.fn();
    const baseUrl = await startServer({ createHtmlPdfBuffer: createPdf, shareZaloPosDocument: legacyShare });

    const response = await fetch(`${baseUrl}/api/share-zalo/pos-documents/${document.id}?format=pdf`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ document, printHtml })
    });

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/pdf');
    expect(Buffer.from(await response.arrayBuffer())).toEqual(expectedPdf);
    expect(createPdf).toHaveBeenCalledWith(printHtml);
    expect(legacyShare).not.toHaveBeenCalled();
  });

  it('returns the HTML-rendered PDF for draft or row without explicit kind, without falling back to Excel COM', async () => {
    const document = { id: 'HD_TAM_795', code: 'HD_TAM_795' }; // No 'kind' property
    const printHtml = '<!doctype html><html><body>HD_TAM_795</body></html>';
    const expectedPdf = Buffer.from('%PDF-1.4 test draft');
    const createPdf = vi.fn(async () => expectedPdf);
    const legacyShare = vi.fn();
    const baseUrl = await startServer({ createHtmlPdfBuffer: createPdf, shareZaloPosDocument: legacyShare });

    const response = await fetch(`${baseUrl}/api/share-zalo/pos-documents/${document.id}?format=pdf`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ document, printHtml })
    });

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/pdf');
    expect(Buffer.from(await response.arrayBuffer())).toEqual(expectedPdf);
    expect(createPdf).toHaveBeenCalledWith(printHtml);
    expect(legacyShare).not.toHaveBeenCalled();
  });

  it('rejects with 400 MISSING_PRINT_HTML without calling legacy Excel COM when printHtml is absent', async () => {
    const document = { id: 'HD_TAM_795', code: 'HD_TAM_795' };
    const legacyShare = vi.fn();
    const baseUrl = await startServer({ shareZaloPosDocument: legacyShare });

    const response = await fetch(`${baseUrl}/api/share-zalo/pos-documents/${document.id}?format=pdf`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ document })
    });

    expect(response.status).toBe(400);
    const data = await response.json();
    expect(data.error).toBe('MISSING_PRINT_HTML');
    expect(legacyShare).not.toHaveBeenCalled();
  });

  it('creates a real PDF with Chromium from print HTML', async () => {
    const pdf = await createHtmlPdfBuffer('<!doctype html><html><style>@page{size:A4}</style><body>PDF kiểm thử</body></html>');
    expect(Buffer.isBuffer(pdf)).toBe(true);
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.length).toBeGreaterThan(1000);
  }, 30000);
});
