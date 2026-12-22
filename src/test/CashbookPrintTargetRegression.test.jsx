import React from 'react';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CashbookPage, resolveCashbookPrintTarget } from '../pages/CashbookPage';
import { createPosApiHandler } from '../server/routes/posApi.js';
import { buildPaymentReceiptPayload, buildPosDocumentPrintPayload } from '../server/services/printPayloadService.js';
import { PosDocumentsStore } from '../server/store/posDocuments.js';

const tempDirs = [];
const servers = [];

afterEach(async () => {
  cleanup();
  await Promise.all(servers.splice(0).map((server) => new Promise((resolve) => server.close(resolve))));
  tempDirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }));
});

function createFixture(suffix = 'BASE') {
  const dir = mkdtempSync(join(tmpdir(), 'ezisale-cashbook-print-target-'));
  tempDirs.push(dir);
  const runtimeFilePath = join(dir, 'runtime.sqlite');
  const store = new PosDocumentsStore({ runtimeFilePath, seedDocuments: [] });
  const customer = store.createCustomer({ code: `CBP-${suffix}`, name: `Cashbook ${suffix}` });
  const product = store.createProduct({
    code: `CBP-P-${suffix}`,
    name: 'Cashbook product',
    productType: 'goods',
    unit: 'Cai',
    basePrice: 100000,
    price: 100000,
    stockOnHand: 100
  });
  return { runtimeFilePath, store, customer, product };
}

function completeSale(store, customer, product, { amount = 100000, paid = amount } = {}) {
  const draft = store.createDocument({ kind: 'sales', customerId: customer.id });
  const updated = store.updateDocument(draft.id, {
    items: [{
      id: `${draft.id}-line`, productId: product.id, code: product.code, name: product.name,
      productType: 'goods', unit: product.unit, quantity: 1, price: amount, lineKind: 'sales'
    }],
    receivedAmount: paid,
    paidAmount: paid,
    paymentMethod: 'cash'
  });
  return store.completeDocument(updated.id);
}

function completeExchange(store, customer, product) {
  const replacement = store.createProduct({
    code: `CBP-X-${Date.now()}`,
    name: 'Replacement product',
    productType: 'goods',
    unit: 'Cai',
    basePrice: 150000,
    price: 150000,
    stockOnHand: 100
  });
  const draft = store.createDocument({ kind: 'return', customerId: customer.id });
  const updated = store.updateDocument(draft.id, {
    items: [
      { id: `${draft.id}-return`, productId: product.id, code: product.code, name: product.name, productType: 'goods', unit: product.unit, quantity: 1, price: 100000, lineKind: 'return' },
      { id: `${draft.id}-exchange`, productId: replacement.id, code: replacement.code, name: replacement.name, productType: 'goods', unit: replacement.unit, quantity: 1, price: 150000, lineKind: 'exchange' }
    ],
    receivedAmount: 50000,
    paidAmount: 50000,
    paymentMethod: 'cash'
  });
  return store.completeDocument(updated.id);
}

function completeRefund(store, customer, product) {
  const draft = store.createDocument({ kind: 'return', customerId: customer.id });
  const updated = store.updateDocument(draft.id, {
    items: [{ id: `${draft.id}-return`, productId: product.id, code: product.code, name: product.name, productType: 'goods', unit: product.unit, quantity: 1, price: 50000, lineKind: 'return' }],
    allocationMode: 'refund',
    debtOffsetAmount: 0,
    refundAmount: 50000
  });
  return store.completeDocument(updated.id);
}

function row(overrides = {}) {
  return {
    id: 'cashbook-row', code: 'CB001', createdAt: '2026-09-14T10:00:00.000Z',
    partnerName: 'Customer', type: 'receipt', amount: 100000, balance: 100000,
    sourceType: 'manual-cashbook', sourceId: 'source-1', ...overrides
  };
}

function renderRow(entry, handlers = {}) {
  return render(
    <CashbookPage
      entries={[entry]}
      customers={[]}
      onReceivePayment={vi.fn()}
      onCreateManualEntry={vi.fn()}
      onBackToPos={vi.fn()}
      onOpenDashboard={vi.fn()}
      onOpenInventoryPage={vi.fn()}
      onOpenInventoryAuditPage={vi.fn()}
      onOpenCustomersPage={vi.fn()}
      onOpenSuppliersPage={vi.fn()}
      onOpenPurchaseOrdersPage={vi.fn()}
      {...handlers}
    />
  );
}

async function startServer(store, workbookServices) {
  const handler = createPosApiHandler(store, workbookServices);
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

describe('BUG-010 CashbookPrintTargetRegression', () => {
  it('1. sale cash row targets the actual POS document, not its synthetic cashbook id', () => {
    const { store, customer, product } = createFixture('SALE');
    const sale = completeSale(store, customer, product);
    const entry = store.getCashbookEntries().find((item) => item.sourceType === 'sales' && item.sourceId === sale.id);
    expect(entry.id).toBe(`${sale.id}-paid`);
    expect(resolveCashbookPrintTarget(entry)).toEqual({ kind: 'pos-document', id: sale.id });
    expect(store.getPrintablePosDocumentById(sale.id)?.code).toBe(sale.code);
  });

  it('2. customer debt payment targets its printable payment receipt', () => {
    const { store, customer, product } = createFixture('DEBT');
    completeSale(store, customer, product, { amount: 100000, paid: 0 });
    const payment = store.createCustomerPayment({ customerId: customer.id, amount: 60000, paymentMethod: 'Tiền mặt', idempotencyKey: 'bug-010-debt' });
    const entry = store.getCashbookEntries().find((item) => item.sourceType === 'customer-payment' && item.sourceId === payment.entry.documentId);
    expect(resolveCashbookPrintTarget(entry)).toEqual({ kind: 'payment-receipt', id: payment.entry.documentId });
    expect(store.getPaymentReceiptPrintDetail(payment.entry.documentId)?.code).toBe(payment.entry.documentCode);
  });

  it('3. customer credit deposit targets its real payment receipt document id', () => {
    const { store, customer } = createFixture('CREDIT');
    const payment = store.createCustomerPayment({ customerId: customer.id, amount: 50000, paymentMethod: 'Tiền mặt', idempotencyKey: 'bug-010-credit' });
    const entry = store.getCashbookEntries().find((item) => item.sourceType === 'customer-payment');
    expect(entry.sourceId).toBe(payment.entry.documentId);
    expect(resolveCashbookPrintTarget(entry)).toEqual({ kind: 'payment-receipt', id: payment.entry.documentId });
    expect(store.getPaymentReceiptPrintDetail(payment.entry.documentId)?.paidAmount).toBe(50000);
  });

  it('4. return refund is cash out and has no receipt print action', () => {
    const { store, customer, product } = createFixture('REFUND');
    const refund = completeRefund(store, customer, product);
    const entry = store.getCashbookEntries().find((item) => item.sourceType === 'return-refund' && item.sourceId === refund.id);
    expect(entry).toMatchObject({ type: 'payment', amount: 50000 });
    expect(resolveCashbookPrintTarget(entry)).toBeNull();
  });

  it('5. exchange extra payment targets the return/exchange document', () => {
    const { store, customer, product } = createFixture('EXCHANGE');
    const exchange = completeExchange(store, customer, product);
    const entry = store.getCashbookEntries().find((item) => item.sourceType === 'return-extra-payment' && item.sourceId === exchange.id);
    expect(entry.id).toBe(`${exchange.id}-extra-paid`);
    expect(resolveCashbookPrintTarget(entry)).toEqual({ kind: 'pos-document', id: exchange.id });
    expect(buildPosDocumentPrintPayload(store.getPrintablePosDocumentById(exchange.id))).toMatchObject({ documentCode: exchange.code, templateName: 'Phieu_Tra_Hang.xlsx' });
  });

  it('6. reversal/correction cashbook event is not exposed as a new printable receipt', () => {
    expect(resolveCashbookPrintTarget(row({ sourceType: 'pos-revision-reversal' }))).toBeNull();
  });

  it('7. a revision keeps original and revised document targets while hiding its reversal event', () => {
    const { store, customer, product } = createFixture('REVISION');
    const original = completeSale(store, customer, product);
    const revised = store.reviseDocument(original.id, { paidAmount: 50000, receivedAmount: 50000 });
    const entries = store.getCashbookEntries();
    const originalEntry = entries.find((item) => item.sourceType === 'sales' && item.sourceId === original.id);
    const revisedEntry = entries.find((item) => item.sourceType === 'sales' && item.sourceId === revised.id);
    const reversal = entries.find((item) => item.sourceType === 'pos-revision-reversal');
    expect(resolveCashbookPrintTarget(originalEntry)).toEqual({ kind: 'pos-document', id: original.id });
    expect(resolveCashbookPrintTarget(revisedEntry)).toEqual({ kind: 'pos-document', id: revised.id });
    expect(resolveCashbookPrintTarget(reversal)).toBeNull();
  });

  it('8. manual and unsupported internal receipt events have no broken print action', () => {
    expect(resolveCashbookPrintTarget(row({ sourceType: 'manual-cashbook' }))).toBeNull();
    expect(resolveCashbookPrintTarget(row({ sourceType: 'business-order-deposit' }))).toBeNull();
  });

  it('9. missing printable source is handled by hiding the action', () => {
    expect(resolveCashbookPrintTarget(row({ sourceType: 'sales', sourceId: undefined }))).toBeNull();
    expect(resolveCashbookPrintTarget(row({ sourceType: 'customer-payment', sourceId: '   ' }))).toBeNull();
  });

  it('10. reload preserves the real print target', () => {
    const { runtimeFilePath, store, customer, product } = createFixture('RELOAD');
    const sale = completeSale(store, customer, product);
    const reloaded = new PosDocumentsStore({ runtimeFilePath, seedDocuments: [] });
    const entry = reloaded.getCashbookEntries().find((item) => item.sourceType === 'sales' && item.sourceId === sale.id);
    expect(resolveCashbookPrintTarget(entry)).toEqual({ kind: 'pos-document', id: sale.id });
  });

  it('11. UI sends sales and exchange rows to the POS-document callback with sourceId', async () => {
    const user = userEvent.setup();
    const onPrintPosDocument = vi.fn().mockResolvedValue(undefined);
    renderRow(row({ id: 'sale-paid', code: 'HD010', sourceType: 'sales', sourceId: 'sale-010' }), { onPrintPosDocument });
    await user.click(screen.getByTitle('In chứng từ'));
    expect(onPrintPosDocument).toHaveBeenCalledWith('sale-010');
    cleanup();
    renderRow(row({ id: 'return-extra', code: 'TH010', sourceType: 'return-extra-payment', sourceId: 'return-010' }), { onPrintPosDocument });
    await user.click(screen.getByTitle('In chứng từ'));
    expect(onPrintPosDocument).toHaveBeenLastCalledWith('return-010');
  });

  it('12. UI sends debt/credit receipts to the receipt callback with sourceId', async () => {
    const user = userEvent.setup();
    const onPrintPaymentReceipt = vi.fn().mockResolvedValue(undefined);
    renderRow(row({ id: 'ledger-fragment-id', code: 'PT000010', sourceType: 'customer-payment', sourceId: 'pay-10' }), { onPrintPaymentReceipt });
    await user.click(screen.getByTitle('In phiếu thu'));
    expect(onPrintPaymentReceipt).toHaveBeenCalledWith('pay-10');
  });

  it('13. UI hides print for manual, reversal, refund and missing-source rows', () => {
    const handlers = { onPrintPaymentReceipt: vi.fn(), onPrintPosDocument: vi.fn() };
    for (const entry of [
      row({ sourceType: 'manual-cashbook' }),
      row({ sourceType: 'pos-revision-reversal' }),
      row({ type: 'payment', sourceType: 'return-refund' }),
      row({ sourceType: 'sales', sourceId: undefined })
    ]) {
      const view = renderRow(entry, handlers);
      expect(screen.queryByTitle(/In (phiếu thu|chứng từ)/)).not.toBeInTheDocument();
      view.unmount();
    }
  });

  it('14. routed print requests resolve the same backend object and template/code', async () => {
    const { store, customer, product } = createFixture('API');
    const sale = completeSale(store, customer, product);
    const payment = store.createCustomerPayment({ customerId: customer.id, amount: 25000, paymentMethod: 'Tiền mặt', idempotencyKey: 'bug-010-api' });
    const printedPos = vi.fn().mockResolvedValue(undefined);
    const printedReceipt = vi.fn().mockResolvedValue(undefined);
    const baseUrl = await startServer(store, { printPosDocument: printedPos, printPaymentReceipt: printedReceipt });

    expect((await fetch(`${baseUrl}/api/print/pos-documents/${sale.id}`, { method: 'POST' })).status).toBe(200);
    expect((await fetch(`${baseUrl}/api/print/payment-receipts/${payment.entry.documentId}`, { method: 'POST' })).status).toBe(200);

    const posPayload = buildPosDocumentPrintPayload(printedPos.mock.calls[0][0]);
    const receiptPayload = buildPaymentReceiptPayload(printedReceipt.mock.calls[0][0]);
    expect(posPayload).toMatchObject({ documentCode: sale.code, templateName: 'phieugiaohang.xlsx' });
    expect(receiptPayload).toMatchObject({ receiptCode: payment.entry.documentCode, templateName: 'phieuthu.xlsx' });
  });
});
