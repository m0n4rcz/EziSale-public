import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { PosDocumentsStore } from '../server/store/posDocuments.js';
import { createPosApiHandler } from '../server/routes/posApi.js';
import {
  buildDebtStatementPayload,
  buildDebtSummaryPayload,
  buildPaymentReceiptPayload,
  buildQuotePayload,
  buildReturnInvoicePayload,
  buildSalesInvoicePayload
} from '../lib/printEngine/payloadBuilders';
import { buildCustomerHistoryPrintPayload } from '../server/services/printPayloadService.js';
import { renderSalesInvoiceHtml } from '../lib/printEngine/renderers/salesInvoiceRenderer';
import { renderReturnHtml } from '../lib/printEngine/renderers/returnRenderer';
import { renderPaymentReceiptHtml } from '../lib/printEngine/renderers/paymentReceiptRenderer';
import { renderQuoteHtml } from '../lib/printEngine/renderers/quoteRenderer';
import { renderCustomerHistoryHtml } from '../lib/printEngine/customerHistoryRenderer';
import { renderDebtStatementHtml } from '../lib/printEngine/renderers/debtStatementRenderer';
import { renderDebtSummaryHtml } from '../lib/printEngine/renderers/debtSummaryRenderer';
import { getOrCreatePrintIframe, printHtmlDirectly } from '../lib/printEngine/directPrinter';
import { getTemplate } from '../lib/printEngine/templateStorage';

const tempDirs = [];
const servers = [];

afterEach(async () => {
  vi.useRealTimers();
  document.getElementById('ezisale-direct-print-frame')?.remove();
  await Promise.all(servers.splice(0).map((server) => new Promise((resolve) => server.close(resolve))));
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function saleDocument(overrides = {}) {
  return {
    id: 'sale-total-test',
    code: 'HD-TOTAL-TEST',
    kind: 'sales',
    status: 'completed',
    previousBalance: 0,
    netBalanceAfter: 0,
    paidAmount: 1_000_000,
    discount: 0,
    items: [{ id: 'line-1', name: 'Hàng hóa', unit: 'Cái', quantity: 1, price: 1_000_000, total: 1_000_000 }],
    ...overrides
  };
}

function extractFinancialValue(html, label) {
  const normalized = html.replace(/\s+/g, ' ');
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = normalized.match(new RegExp(`<span[^>]*>${escaped}:?<\\/span>\\s*<span[^>]*>([^<]+)<\\/span>`));
  return match?.[1]?.trim();
}

function renderSale(document) {
  const payload = buildSalesInvoicePayload(document);
  return { payload, html: renderSalesInvoiceHtml(getTemplate('sales'), payload) };
}

function createTempStore() {
  const dir = mkdtempSync(join(tmpdir(), 'ezisale-print-total-'));
  tempDirs.push(dir);
  const runtimeFilePath = join(dir, 'banhang.sqlite');
  return { dir, runtimeFilePath, store: new PosDocumentsStore({ runtimeFilePath, seedDocuments: [] }) };
}

async function startServer(store) {
  const handler = createPosApiHandler(store, {});
  const server = createServer(async (request, response) => {
    if (!(await handler(request, response))) {
      response.statusCode = 404;
      response.end();
    }
  });
  servers.push(server);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return `http://127.0.0.1:${server.address().port}`;
}

describe('PrintTotalSemanticsRegression', () => {
  it('1. sale full payment prints merchandise total only', () => {
    const { payload, html } = renderSale(saleDocument());
    expect(payload.summary.grandTotal).toBe(1_000_000);
    expect(extractFinancialValue(html, 'Tổng tiền')).toBe('1.000.000');
  });

  it('2. sale with prior debt and partial payment does not add debt to Tổng tiền', () => {
    const { payload, html } = renderSale(saleDocument({ previousBalance: 300_000, paidAmount: 700_000, netBalanceAfter: 600_000 }));
    expect(payload.summary).toMatchObject({ grandTotal: 1_000_000, previousBalance: 300_000, remainingBalance: 600_000 });
    expect(extractFinancialValue(html, 'Nợ cũ')).toBe('300.000');
    expect(extractFinancialValue(html, 'Tổng tiền')).toBe('1.000.000');
    expect(extractFinancialValue(html, 'Còn nợ')).toBe('600.000');
  });

  it('3. sale fully on debt prints merchandise total only', () => {
    const { html } = renderSale(saleDocument({ previousBalance: 1_000_000, paidAmount: 0, netBalanceAfter: 2_000_000 }));
    expect(extractFinancialValue(html, 'Tổng tiền')).toBe('1.000.000');
    expect(extractFinancialValue(html, 'Còn nợ')).toBe('2.000.000');
  });

  it('4. sale overpayment never turns payment into merchandise total', () => {
    const { html } = renderSale(saleDocument({ paidAmount: 1_300_000, netBalanceAfter: -300_000 }));
    expect(extractFinancialValue(html, 'Tổng tiền')).toBe('1.000.000');
    expect(extractFinancialValue(html, 'Trả')).toBe('1.300.000');
    expect(extractFinancialValue(html, 'Dư có')).toBe('300.000');
  });

  it('5. sale discount keeps existing post-discount merchandise semantics', () => {
    const { payload, html } = renderSale(saleDocument({ discount: 100_000, paidAmount: 900_000 }));
    expect(payload.summary).toMatchObject({ linesTotal: 1_000_000, discountAmount: 100_000, grandTotal: 900_000 });
    expect(extractFinancialValue(html, 'Tổng tiền')).toBe('900.000');
  });

  it('6. pure return keeps returned value, refund and balance semantics separate', () => {
    const payload = buildReturnInvoicePayload({
      kind: 'return', previousBalance: 300_000, netBalanceAfter: 0, paidAmount: 700_000,
      items: [{ name: 'Hàng trả', quantity: 1, price: 1_000_000, total: 1_000_000, lineKind: 'return' }]
    });
    const html = renderReturnHtml(getTemplate('return'), payload);
    expect(payload.summary).toMatchObject({ returnValue: 1_000_000, exchangeValue: 0, difference: 1_000_000 });
    expect(extractFinancialValue(html, 'Tổng tiền hàng trả') || extractFinancialValue(html, 'Giá trị hàng trả')).toBe('1.000.000');
    expect(html).not.toContain('Tổng tiền:');
  });

  it('7. exchange prints return, replacement and net difference without double-counting', () => {
    const payload = buildReturnInvoicePayload({
      kind: 'return', previousBalance: 0, netBalanceAfter: 0, paidAmount: 0,
      items: [
        { name: 'Hàng trả', quantity: 1, price: 1_000_000, total: 1_000_000, lineKind: 'return' },
        { name: 'Hàng đổi', quantity: 1, price: 600_000, total: 600_000, lineKind: 'exchange' }
      ]
    });
    const html = renderReturnHtml(getTemplate('return'), payload);
    expect(payload.summary).toMatchObject({ returnValue: 1_000_000, exchangeValue: 600_000, difference: 400_000 });
    expect(extractFinancialValue(html, 'Tổng tiền hàng trả') || extractFinancialValue(html, 'Giá trị hàng trả')).toBe('1.000.000');
    expect(extractFinancialValue(html, 'Tổng tiền hàng đổi') || extractFinancialValue(html, 'Giá trị hàng đổi')).toBe('600.000');
    expect(extractFinancialValue(html, 'Chênh lệch (trả lại khách)') || extractFinancialValue(html, 'Chênh lệch (trả - đổi)')).toBe('400.000');
  });

  it('8. receipt keeps Nợ, Thu and ending Dư có semantics', () => {
    const payload = buildPaymentReceiptPayload({ debtBefore: 1_000_000, paymentAmount: 4_000_000, debtAfter: 0 });
    const html = renderPaymentReceiptHtml(getTemplate('receipt'), payload);
    expect(html).toContain('>Nợ</td>');
    expect(html).toContain('1.000.000');
    expect(html).toContain('>Thu</td>');
    expect(html).toContain('4.000.000');
    expect(html).toContain('>Dư có</td>');
    expect(html).toContain('3.000.000');
  });

  it('9. quote total remains post-discount merchandise total', () => {
    const payload = buildQuotePayload(saleDocument({ previousBalance: 300_000, discount: 100_000 }));
    const html = renderQuoteHtml(getTemplate('quote'), payload);
    expect(payload.summary.grandTotal).toBe(900_000);
    expect(extractFinancialValue(html, 'Tổng cộng tiền hàng')).toBe('900.000');
    expect(html).not.toContain('Nợ cũ:');
  });

  it('10. customer history total is merchandise history, not a debt balance', () => {
    const payload = buildCustomerHistoryPrintPayload(
      { name: 'Khách lịch sử' },
      [{ name: 'Hàng bán', quantity: 1, unitPrice: 1_000_000, lineTotal: 1_000_000 }],
      { filter: 'sales' }
    );
    const html = renderCustomerHistoryHtml(getTemplate('history'), payload);
    expect(payload.summary.linesTotal).toBe(1_000_000);
    expect(html).toContain('1.000.000');
    expect(html).not.toContain('Nợ cũ:');
  });

  it('11. debt statement totals only debt movements', () => {
    const payload = buildDebtStatementPayload({
      customer: { id: 'c1', name: 'Khách nợ' }, fromDate: '2026-09-01', toDate: '2026-09-30',
      openingBalance: 300_000, closingBalance: 600_000, totalSales: 1_000_000, totalPaid: 700_000,
      totalDebtIncrease: 300_000, totalDebtDecrease: 0, rows: []
    });
    const html = renderDebtStatementHtml(getTemplate('debtStatement'), payload);
    expect(html).toContain('TỔNG CỘNG PHÁT SINH');
    expect(html).toContain('300.000');
    expect(html).not.toContain('Tổng tiền:');
  });

  it('12. debt summary totals debt columns rather than merchandise totals', () => {
    const payload = buildDebtSummaryPayload({
      fromDate: '2026-09-01', toDate: '2026-09-30',
      customers: [{ id: 'c1', code: 'KH1', name: 'Khách nợ', openingBalance: 300_000, salesIncrease: 300_000, debtDecrease: 0, closingBalance: 600_000 }],
      summary: { totalOpening: 300_000, totalIncrease: 300_000, totalDecrease: 0, totalClosing: 600_000 }
    });
    const html = renderDebtSummaryHtml(getTemplate('debtSummary'), payload);
    expect(html).toContain('CỘNG TỔNG CỘNG');
    expect(html).not.toContain('Tổng tiền:');
  });

  it('13-14. TEMP DB revision, cancellation, reload and API preserve document totals', async () => {
    const { runtimeFilePath, store } = createTempStore();
    const customer = store.createCustomer({ code: 'KH-TOTAL', name: 'Khách total' });
    const product = store.createProduct({ code: 'SP-TOTAL', name: 'Hàng total', unit: 'Cái', basePrice: 1_000_000, stockOnHand: 20 });
    const seed = store.completeDocument(store.createDocument({
      kind: 'sales', customer,
      items: [{ productId: product.id, code: product.code, name: product.name, unit: product.unit, quantity: 0.3, price: 1_000_000, total: 300_000 }],
      paidAmount: 0
    }).id);
    expect(seed.debtAfter).toBe(300_000);

    const sale = store.completeDocument(store.createDocument({
      kind: 'sales', customer,
      items: [{ productId: product.id, code: product.code, name: product.name, unit: product.unit, quantity: 1, price: 1_000_000, total: 1_000_000 }],
      paidAmount: 700_000
    }).id);
    expect(sale.previousBalance).toBe(300_000);
    expect(extractFinancialValue(renderSale(sale).html, 'Tổng tiền')).toBe('1.000.000');

    const revised = store.reviseDocument(sale.id, {
      items: [{ productId: product.id, code: product.code, name: product.name, unit: product.unit, quantity: 1.25, price: 1_000_000, total: 1_250_000 }],
      paidAmount: 700_000
    });
    expect(store.getEffectiveDocumentForLineage(sale.id).id).toBe(revised.id);
    expect(extractFinancialValue(renderSale(revised).html, 'Tổng tiền')).toBe('1.250.000');

    const cancelled = store.completeDocument(store.createDocument({
      kind: 'sales', customer,
      items: [{ productId: product.id, code: product.code, name: product.name, unit: product.unit, quantity: 0.4, price: 1_000_000, total: 400_000 }],
      paidAmount: 400_000
    }).id);
    store.cancelPosDocument(cancelled.id);
    expect(store.getById(cancelled.id).status).toBe('cancelled');
    expect(extractFinancialValue(renderSale(store.getById(cancelled.id)).html, 'Tổng tiền')).toBe('400.000');

    const reloaded = new PosDocumentsStore({ runtimeFilePath, seedDocuments: [] });
    const persisted = reloaded.getById(revised.id);
    expect(extractFinancialValue(renderSale(persisted).html, 'Tổng tiền')).toBe('1.250.000');

    const baseUrl = await startServer(reloaded);
    const response = await fetch(`${baseUrl}/api/pos/documents/${revised.id}`);
    expect(response.status).toBe(200);
    const apiDocument = await response.json();
    const apiPayload = buildSalesInvoicePayload(apiDocument);
    expect(apiPayload.summary).toMatchObject({ grandTotal: 1_250_000, previousBalance: 300_000 });
    expect(extractFinancialValue(renderSalesInvoiceHtml(getTemplate('sales'), apiPayload), 'Tổng tiền')).toBe('1.250.000');
  });

  it('15. native browser print receives HTML with the corrected rendered total', async () => {
    vi.useFakeTimers();
    const { html } = renderSale(saleDocument({ previousBalance: 300_000, paidAmount: 700_000, netBalanceAfter: 600_000 }));
    const iframe = getOrCreatePrintIframe();
    const nativePrint = vi.fn();
    Object.defineProperty(iframe.contentWindow, 'focus', { configurable: true, value: vi.fn() });
    Object.defineProperty(iframe.contentWindow, 'print', { configurable: true, value: nativePrint });
    const pending = printHtmlDirectly(`<!doctype html><html><body>${html}</body></html>`);
    await vi.runAllTimersAsync();
    await pending;
    expect(iframe.contentDocument.body.innerHTML).toContain('Tổng tiền:');
    expect(extractFinancialValue(iframe.contentDocument.body.innerHTML, 'Tổng tiền')).toBe('1.000.000');
    expect(nativePrint).toHaveBeenCalledTimes(1);
  });
});
