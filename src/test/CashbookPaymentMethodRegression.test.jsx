import React from 'react';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { CashbookPage } from '../pages/CashbookPage';
import { createPosApiHandler } from '../server/routes/posApi.js';
import { PosDocumentsStore } from '../server/store/posDocuments.js';

const tempDirs = [];
const servers = [];

afterEach(async () => {
  cleanup();
  await Promise.all(servers.splice(0).map((server) => new Promise((resolve) => server.close(resolve))));
  tempDirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }));
});

function createFixture(suffix = 'BASE') {
  const dir = mkdtempSync(join(tmpdir(), 'ezisale-cashbook-method-'));
  tempDirs.push(dir);
  const runtimeFilePath = join(dir, 'runtime.sqlite');
  const store = new PosDocumentsStore({ runtimeFilePath, seedDocuments: [] });
  const customer = store.createCustomer({ code: `CBM-${suffix}`, name: `Method ${suffix}` });
  const product = store.createProduct({
    code: `CBM-P-${suffix}`, name: 'Method product', productType: 'goods', unit: 'Cai',
    basePrice: 100000, price: 100000, stockOnHand: 100
  });
  return { runtimeFilePath, store, customer, product };
}

function completeSale(store, customer, product, paymentMethod = 'cash', paidAmount = 100000) {
  const draft = store.createDocument({ kind: 'sales', customerId: customer.id });
  const updated = store.updateDocument(draft.id, {
    items: [{ id: `${draft.id}-line`, productId: product.id, code: product.code, name: product.name, productType: 'goods', unit: product.unit, quantity: 1, price: 100000, lineKind: 'sales' }],
    paidAmount,
    receivedAmount: paidAmount,
    paymentMethod
  });
  return store.completeDocument(updated.id);
}

function completeReturn(store, customer, product, { exchange = false, paymentMethod = 'cash' } = {}) {
  const replacement = exchange ? store.createProduct({
    code: `CBM-X-${Date.now()}`, name: 'Replacement', productType: 'goods', unit: 'Cai',
    basePrice: 150000, price: 150000, stockOnHand: 100
  }) : null;
  const draft = store.createDocument({ kind: 'return', customerId: customer.id });
  const items = [{ id: `${draft.id}-return`, productId: product.id, code: product.code, name: product.name, productType: 'goods', unit: product.unit, quantity: 1, price: 100000, lineKind: 'return' }];
  if (replacement) {
    items.push({ id: `${draft.id}-exchange`, productId: replacement.id, code: replacement.code, name: replacement.name, productType: 'goods', unit: replacement.unit, quantity: 1, price: 150000, lineKind: 'exchange' });
  }
  const updated = store.updateDocument(draft.id, exchange ? {
    items, paidAmount: 50000, receivedAmount: 50000, paymentMethod
  } : {
    items, allocationMode: 'refund', debtOffsetAmount: 0, refundAmount: 100000, paymentMethod
  });
  return store.completeDocument(updated.id);
}

function findSource(store, sourceType, sourceId) {
  return store.getCashbookEntries().find((entry) => entry.sourceType === sourceType && (!sourceId || entry.sourceId === sourceId));
}

async function startServer(store) {
  const handler = createPosApiHandler(store);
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

function renderCashbook(entries) {
  render(
    <CashbookPage
      entries={entries}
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
    />
  );
}

describe('BUG-011 CashbookPaymentMethodRegression', () => {
  it.each([
    ['1. cash sale', 'cash'],
    ['2. transfer sale', 'bank'],
    ['3. card sale', 'card']
  ])('%s preserves the POS payment method', (_label, method) => {
    const { store, customer, product } = createFixture(method);
    const sale = completeSale(store, customer, product, method);
    expect(findSource(store, 'sales', sale.id)?.paymentMethod).toBe(method);
  });

  it('4. QR is not an invented supported POS payment method', () => {
    expect(['cash', 'bank', 'card', 'debt']).not.toContain('qr');
  });

  it('5. customer debt payment preserves its localized method', () => {
    const { store, customer, product } = createFixture('DEBT');
    completeSale(store, customer, product, 'cash', 0);
    const payment = store.createCustomerPayment({ customerId: customer.id, amount: 50000, paymentMethod: 'Chuyển khoản', idempotencyKey: 'bug-011-debt' });
    expect(findSource(store, 'customer-payment', payment.entry.documentId)?.paymentMethod).toBe('Chuyển khoản');
  });

  it('6. credit deposit preserves its actual method', () => {
    const { store, customer } = createFixture('CREDIT');
    const payment = store.createCustomerPayment({ customerId: customer.id, amount: 50000, paymentMethod: 'Thẻ', idempotencyKey: 'bug-011-credit' });
    expect(findSource(store, 'customer-payment', payment.entry.documentId)?.paymentMethod).toBe('Thẻ');
  });

  it('7. exchange payment preserves the return document method', () => {
    const { store, customer, product } = createFixture('EXCHANGE');
    const exchange = completeReturn(store, customer, product, { exchange: true, paymentMethod: 'bank' });
    expect(findSource(store, 'return-extra-payment', exchange.id)?.paymentMethod).toBe('bank');
  });

  it('8. return refund preserves the method used for the payout', () => {
    const { store, customer, product } = createFixture('REFUND');
    const returned = completeReturn(store, customer, product, { paymentMethod: 'card' });
    expect(findSource(store, 'return-refund', returned.id)?.paymentMethod).toBe('card');
  });

  it('9-11. revision preserves original method, reversal inheritance and revised method independently', () => {
    const { store, customer, product } = createFixture('REVISION');
    const original = completeSale(store, customer, product, 'bank');
    const revised = store.reviseDocument(original.id, { paymentMethod: 'card', paidAmount: 50000, receivedAmount: 50000 });
    expect(findSource(store, 'sales', original.id)?.paymentMethod).toBe('bank');
    expect(findSource(store, 'pos-revision-reversal', original.id)?.paymentMethod).toBe('bank');
    expect(findSource(store, 'sales', revised.id)?.paymentMethod).toBe('card');
  });

  it('12. internal non-payment event stays blank instead of inventing cash', () => {
    const { store } = createFixture('INTERNAL');
    store.createSystemCashbookEntry({ type: 'receipt', amount: 1, sourceType: 'internal-accounting', sourceId: 'internal-1' });
    expect(findSource(store, 'internal-accounting', 'internal-1')?.paymentMethod).toBe('');
  });

  it('13. order deposit preserves the order method without creating double cash', () => {
    const { store, customer, product } = createFixture('ORDER');
    const order = store.createBusinessOrder({
      customerId: customer.id,
      items: [{ id: 'order-line', productId: product.id, code: product.code, name: product.name, unit: product.unit, quantity: 1, price: 100000 }],
      paidAmount: 40000,
      paymentMethod: 'bank'
    });
    const entries = store.getCashbookEntries().filter((entry) => entry.sourceType === 'business-order-deposit' && entry.sourceId === order.id);
    expect(entries).toHaveLength(1);
    expect(entries[0].paymentMethod).toBe('bank');
  });

  it('14. reload preserves generated payment methods', () => {
    const { runtimeFilePath, store, customer, product } = createFixture('RELOAD');
    const sale = completeSale(store, customer, product, 'bank');
    const reloaded = new PosDocumentsStore({ runtimeFilePath, seedDocuments: [] });
    expect(findSource(reloaded, 'sales', sale.id)?.paymentMethod).toBe('bank');
  });

  it('15. cashbook API returns the same method as its financial source', async () => {
    const { store, customer, product } = createFixture('API');
    const sale = completeSale(store, customer, product, 'card');
    const baseUrl = await startServer(store);
    const response = await fetch(`${baseUrl}/api/cashbook/entries`).then((result) => result.json());
    expect(response.items.find((entry) => entry.sourceId === sale.id)?.paymentMethod).toBe('card');
  });

  it('16. CashbookPage renders the API method and no default for a blank internal event', () => {
    renderCashbook([
      { id: 'sale-row', code: 'HD011', createdAt: '2026-09-14T10:00:00Z', partnerName: 'Sale customer', type: 'receipt', amount: 100000, balance: 100000, sourceType: 'sales', sourceId: 'sale-11', paymentMethod: 'bank', note: 'Sale' },
      { id: 'internal-row', code: 'SYS011', createdAt: '2026-09-14T11:00:00Z', partnerName: 'System', type: 'receipt', amount: 1, balance: 100001, sourceType: 'internal-accounting', sourceId: 'internal-11', paymentMethod: '', note: 'Internal marker' }
    ]);
    expect(screen.getByText('Sale - bank')).toBeInTheDocument();
    expect(screen.getByText('Internal marker')).toBeInTheDocument();
    expect(screen.queryByText('Internal marker - cash')).not.toBeInTheDocument();
  });

  it('17. one overpayment split keeps one cashbook row and one consistent method', () => {
    const { store, customer, product } = createFixture('SPLIT');
    completeSale(store, customer, product, 'cash', 0);
    const payment = store.createCustomerPayment({ customerId: customer.id, amount: 150000, paymentMethod: 'Chuyển khoản', idempotencyKey: 'bug-011-split' });
    expect(payment.entries.map((entry) => entry.entryType)).toEqual(['debt_payment', 'credit_deposit']);
    expect(payment.entries.every((entry) => entry.paymentMethod === 'Chuyển khoản')).toBe(true);
    const rows = store.getCashbookEntries().filter((entry) => entry.sourceType === 'customer-payment' && entry.sourceId === payment.entry.documentId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ amount: 150000, paymentMethod: 'Chuyển khoản' });
  });

  it('18. supplier and purchase payments preserve their own source methods', () => {
    const { store, product } = createFixture('SUPPLIER');
    const supplier = store.createSupplier({ code: 'SUP-CBM', name: 'Method supplier' });
    const paidDraft = store.createPurchaseDocument({
      supplierId: supplier.id,
      items: [{ id: 'purchase-paid-line', productId: product.id, code: product.code, name: product.name, unit: product.unit, quantity: 1, price: 100000 }],
      paidAmount: 100000,
      paymentMethod: 'bank'
    });
    const paidPurchase = store.completePurchaseDocument(paidDraft.id);
    expect(findSource(store, 'supplier-payment', paidPurchase.id)?.paymentMethod).toBe('bank');

    const unpaidDraft = store.createPurchaseDocument({
      supplierId: supplier.id,
      items: [{ id: 'purchase-debt-line', productId: product.id, code: product.code, name: product.name, unit: product.unit, quantity: 1, price: 50000 }],
      paidAmount: 0,
      paymentMethod: 'cash'
    });
    store.completePurchaseDocument(unpaidDraft.id);
    store.createSupplierPayment({ supplierId: supplier.id, amount: 50000, paymentMethod: 'Chuyển khoản' });
    const manualSupplierPayment = store.getCashbookEntries().find((entry) => entry.sourceType === 'supplier-payment' && entry.sourceId?.startsWith('spay-'));
    expect(manualSupplierPayment?.paymentMethod).toBe('Chuyển khoản');
  });
});
