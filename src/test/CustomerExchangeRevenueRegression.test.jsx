import React from 'react';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { CustomersPage } from '../pages/CustomersPage';
import { calculateCustomerNetRevenueById, calculateCustomerRevenueContribution } from '../lib/pos';
import { createPosApiHandler } from '../server/routes/posApi.js';
import { PosDocumentsStore } from '../server/store/posDocuments.js';
import { openDatabase } from '../server/store/runtimePersistence.js';

const tempDirs = [];
const servers = [];

afterEach(async () => {
  cleanup();
  await Promise.all(servers.splice(0).map((server) => new Promise((resolve) => server.close(resolve))));
  tempDirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }));
});

function createFixture(suffix = 'BASE') {
  const dir = mkdtempSync(join(tmpdir(), 'ezisale-customer-exchange-revenue-'));
  tempDirs.push(dir);
  const runtimeFilePath = join(dir, 'runtime.sqlite');
  const store = new PosDocumentsStore({ runtimeFilePath, seedDocuments: [] });
  const customer = store.createCustomer({ code: `CER-C-${suffix}`, name: `Revenue Customer ${suffix}` });
  const returnedProduct = store.createProduct({
    code: `CER-R-${suffix}`,
    name: 'Returned product',
    productType: 'goods',
    unit: 'Cai',
    basePrice: 100000,
    price: 100000,
    stockOnHand: 100
  });
  const exchangeProduct = store.createProduct({
    code: `CER-E-${suffix}`,
    name: 'Exchange product',
    productType: 'goods',
    unit: 'Cai',
    basePrice: 150000,
    price: 150000,
    stockOnHand: 100
  });
  return { runtimeFilePath, store, customer, returnedProduct, exchangeProduct };
}

function completeSale(store, customer, product, amount = 200000) {
  const draft = store.createDocument({ kind: 'sales', customerId: customer.id });
  const updated = store.updateDocument(draft.id, {
    items: [{
      id: `${draft.id}-sale`,
      productId: product.id,
      code: product.code,
      name: product.name,
      productType: 'goods',
      unit: product.unit,
      quantity: 1,
      price: amount,
      lineKind: 'sales'
    }],
    receivedAmount: amount,
    paidAmount: amount,
    paymentMethod: 'cash'
  });
  return store.completeDocument(updated.id);
}

function exchangeItems(draftId, returnedProduct, exchangeProduct, returnAmount = 100000, exchangeAmount = 150000) {
  return [
    {
      id: `${draftId}-return`,
      productId: returnedProduct.id,
      code: returnedProduct.code,
      name: returnedProduct.name,
      productType: 'goods',
      unit: returnedProduct.unit,
      quantity: 1,
      price: returnAmount,
      lineKind: 'return'
    },
    {
      id: `${draftId}-exchange`,
      productId: exchangeProduct.id,
      code: exchangeProduct.code,
      name: exchangeProduct.name,
      productType: 'goods',
      unit: exchangeProduct.unit,
      quantity: 1,
      price: exchangeAmount,
      lineKind: 'exchange'
    }
  ];
}

function completeExchange(store, customer, returnedProduct, exchangeProduct, options = {}) {
  const returnAmount = options.returnAmount ?? 100000;
  const exchangeAmount = options.exchangeAmount ?? 150000;
  const extraDue = Math.max(0, exchangeAmount + (options.discount ?? 0) + (options.fee ?? 0) - returnAmount);
  const receivedAmount = options.receivedAmount ?? extraDue;
  const draft = store.createDocument({ kind: 'return', customerId: customer.id });
  const updated = store.updateDocument(draft.id, {
    items: exchangeItems(draft.id, returnedProduct, exchangeProduct, returnAmount, exchangeAmount),
    discount: options.discount ?? 0,
    fee: options.fee ?? 0,
    receivedAmount,
    paidAmount: receivedAmount,
    paymentMethod: options.paymentMethod ?? 'cash'
  });
  return store.completeDocument(updated.id);
}

function completePureReturn(store, customer, product, amount = 50000) {
  const draft = store.createDocument({ kind: 'return', customerId: customer.id });
  const updated = store.updateDocument(draft.id, {
    items: [{
      id: `${draft.id}-pure-return`,
      productId: product.id,
      code: product.code,
      name: product.name,
      productType: 'goods',
      unit: product.unit,
      quantity: 1,
      price: amount,
      lineKind: 'return'
    }],
    allocationMode: 'refund',
    debtOffsetAmount: 0,
    refundAmount: amount
  });
  return store.completeDocument(updated.id);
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

describe('BUG-009 CustomerExchangeRevenueRegression', () => {
  it('1. normal completed sale contributes ordinary customer revenue', () => {
    const { store, customer, returnedProduct } = createFixture('NORMAL');
    completeSale(store, customer, returnedProduct, 200000);
    expect(store.getCustomerLedger(customer.id).summary).toMatchObject({ totalSales: 200000, totalReturns: 0, netRevenue: 200000 });
  });

  it('2. exchange is represented as a return plus a new sale', () => {
    const { store, customer, returnedProduct, exchangeProduct } = createFixture('EXCHANGE');
    completeExchange(store, customer, returnedProduct, exchangeProduct);
    expect(store.getCustomerLedger(customer.id).summary).toMatchObject({ totalSales: 150000, totalReturns: 100000, netRevenue: 50000 });
  });

  it('3. normal sale and exchange aggregate without omitting the replacement sale', () => {
    const { store, customer, returnedProduct, exchangeProduct } = createFixture('COMBINED');
    completeSale(store, customer, returnedProduct, 200000);
    completeExchange(store, customer, returnedProduct, exchangeProduct);
    expect(store.getCustomerLedger(customer.id).summary).toMatchObject({ totalSales: 350000, totalReturns: 100000, netRevenue: 250000 });
  });

  it('4. exchange and later pure return preserve separate sales and return components', () => {
    const { store, customer, returnedProduct, exchangeProduct } = createFixture('RETURN');
    completeExchange(store, customer, returnedProduct, exchangeProduct);
    completePureReturn(store, customer, returnedProduct, 50000);
    expect(store.getCustomerLedger(customer.id).summary).toMatchObject({ totalSales: 150000, totalReturns: 150000, netRevenue: 0 });
  });

  it('5. cash-paid exchange changes cash but not the revenue formula', () => {
    const { store, customer, returnedProduct, exchangeProduct } = createFixture('CASH');
    const exchange = completeExchange(store, customer, returnedProduct, exchangeProduct, { receivedAmount: 50000 });
    expect(store.getCashbookEntries().filter((entry) => entry.sourceId === exchange.id && entry.type === 'receipt')).toHaveLength(1);
    expect(store.getCustomerLedger(customer.id).summary).toMatchObject({ totalSales: 150000, totalReturns: 100000, netRevenue: 50000 });
  });

  it('6. debt-funded exchange has the same revenue and records debt independently', () => {
    const { store, customer, returnedProduct, exchangeProduct } = createFixture('DEBT');
    completeExchange(store, customer, returnedProduct, exchangeProduct, { receivedAmount: 0 });
    expect(store.getCustomerDebtSummary(customer.id).receivableDebt).toBe(50000);
    expect(store.getCustomerLedger(customer.id).summary).toMatchObject({ totalSales: 150000, totalReturns: 100000, netRevenue: 50000 });
  });

  it('7. existing customer credit remains independent from exchange revenue', () => {
    const { store, customer, returnedProduct, exchangeProduct } = createFixture('CREDIT');
    store.createCustomerPayment({ customerId: customer.id, amount: 80000, paymentMethod: 'cash', idempotencyKey: 'credit-seed' });
    completeExchange(store, customer, returnedProduct, exchangeProduct, { returnAmount: 150000, exchangeAmount: 100000, receivedAmount: 0 });
    expect(store.getCustomerDebtSummary(customer.id)).toMatchObject({ receivableDebt: 0, availableCredit: 80000 });
    expect(store.getCustomerLedger(customer.id).summary).toMatchObject({ totalSales: 100000, totalReturns: 150000, netRevenue: 0 });
  });

  it('8. exchange revision replaces the original revenue effect', () => {
    const { store, customer, returnedProduct, exchangeProduct } = createFixture('REVISION');
    const original = completeExchange(store, customer, returnedProduct, exchangeProduct);
    const revised = store.reviseDocument(original.id, {
      items: exchangeItems('revised-exchange', returnedProduct, exchangeProduct, 100000, 200000),
      receivedAmount: 100000,
      paidAmount: 100000
    });
    expect(revised.revisionOfId).toBe(original.id);
    expect(store.getCustomerLedger(customer.id).summary).toMatchObject({ totalSales: 200000, totalReturns: 100000, netRevenue: 100000 });
  });

  it('9. cancelling an exchange rolls its customer revenue back', () => {
    const { store, customer, returnedProduct, exchangeProduct } = createFixture('CANCEL');
    const exchange = completeExchange(store, customer, returnedProduct, exchangeProduct);
    store.cancelPosDocument(exchange.id);
    expect(store.getCustomerLedger(customer.id).summary).toMatchObject({ totalSales: 0, totalReturns: 0, netRevenue: 0 });
  });

  it('10. multiple exchange documents are each counted once', () => {
    const { store, customer, returnedProduct, exchangeProduct } = createFixture('MULTI');
    completeExchange(store, customer, returnedProduct, exchangeProduct);
    completeExchange(store, customer, returnedProduct, exchangeProduct, { returnAmount: 50000, exchangeAmount: 100000 });
    expect(store.getCustomerLedger(customer.id).summary).toMatchObject({ totalSales: 250000, totalReturns: 150000, netRevenue: 100000 });
  });

  it('11. persisted exchange values produce the same projection after restart', () => {
    const { runtimeFilePath, store, customer, returnedProduct, exchangeProduct } = createFixture('RELOAD');
    const exchange = completeExchange(store, customer, returnedProduct, exchangeProduct);
    const db = openDatabase(runtimeFilePath, { readOnly: true });
    const persisted = JSON.parse(db.prepare('SELECT payload_json FROM pos_documents WHERE id = ?').get(exchange.id).payload_json);
    db.close();
    const reloaded = new PosDocumentsStore({ runtimeFilePath });

    expect(persisted).toMatchObject({ returnValue: 100000, exchangeValue: 150000 });
    expect(reloaded.getCustomerLedger(customer.id).summary).toMatchObject({ totalSales: 150000, totalReturns: 100000, netRevenue: 50000 });
  });

  it('12. refresh/UI projection uses the shared return-plus-sale contribution', () => {
    const { store, customer, returnedProduct, exchangeProduct } = createFixture('UI');
    const exchange = completeExchange(store, customer, returnedProduct, exchangeProduct);
    const contribution = calculateCustomerRevenueContribution(exchange);
    const refreshedProjection = calculateCustomerNetRevenueById([exchange]);

    render(
      <CustomersPage
        customers={[store.getCustomerById(customer.id)]}
        ledgerByCustomerId={{}}
        netRevenueByCustomerId={refreshedProjection}
        onCreateCustomer={vi.fn()}
        onLoadCustomerLedger={vi.fn()}
        onBackToPos={vi.fn()}
        onOpenDashboard={vi.fn()}
        onOpenInventoryPage={vi.fn()}
        onOpenInventoryAuditPage={vi.fn()}
        onOpenCustomersPage={vi.fn()}
        onOpenSuppliersPage={vi.fn()}
        onOpenPurchaseOrdersPage={vi.fn()}
      />
    );
    expect(screen.getByText('50.000')).toBeInTheDocument();
    expect(refreshedProjection[customer.id]).toBe(contribution.netRevenue);
  });

  it('13. multiple revisions do not double-count superseded exchange documents', () => {
    const { store, customer, returnedProduct, exchangeProduct } = createFixture('MULTIREV');
    const a = completeExchange(store, customer, returnedProduct, exchangeProduct);
    const b = store.reviseDocument(a.id, {
      items: exchangeItems('revision-b', returnedProduct, exchangeProduct, 100000, 200000),
      receivedAmount: 100000,
      paidAmount: 100000
    });
    const c = store.reviseDocument(b.id, {
      items: exchangeItems('revision-c', returnedProduct, exchangeProduct, 100000, 250000),
      receivedAmount: 150000,
      paidAmount: 150000
    });
    expect(store.getCustomerLedger(customer.id).summary).toMatchObject({ totalSales: 250000, totalReturns: 100000, netRevenue: 150000 });
    expect(calculateCustomerNetRevenueById([store.getById(a.id), store.getById(b.id), c])[customer.id]).toBe(150000);
  });

  it('14. cancelling the effective exchange revision leaves no revenue from its lineage', () => {
    const { store, customer, returnedProduct, exchangeProduct } = createFixture('REVCANCEL');
    const original = completeExchange(store, customer, returnedProduct, exchangeProduct);
    const revised = store.reviseDocument(original.id, {
      items: exchangeItems('cancel-revision', returnedProduct, exchangeProduct, 100000, 200000),
      receivedAmount: 100000,
      paidAmount: 100000
    });
    store.cancelPosDocument(revised.id);
    expect(store.getCustomerLedger(customer.id).summary).toMatchObject({ totalSales: 0, totalReturns: 0, netRevenue: 0 });
  });

  it('15. exchange revenue is isolated to its owning customer', () => {
    const fixture = createFixture('ISOLATION');
    const other = fixture.store.createCustomer({ code: 'CER-C-OTHER', name: 'Other customer' });
    completeExchange(fixture.store, fixture.customer, fixture.returnedProduct, fixture.exchangeProduct);
    completeSale(fixture.store, other, fixture.returnedProduct, 300000);
    expect(fixture.store.getCustomerLedger(fixture.customer.id).summary.netRevenue).toBe(50000);
    expect(fixture.store.getCustomerLedger(other.id).summary.netRevenue).toBe(300000);
  });

  it('16. customer ledger API returns the corrected persisted revenue projection', async () => {
    const { store, customer, returnedProduct, exchangeProduct } = createFixture('API');
    completeSale(store, customer, returnedProduct, 200000);
    completeExchange(store, customer, returnedProduct, exchangeProduct);
    const baseUrl = await startServer(store);
    const response = await fetch(`${baseUrl}/api/customers/${customer.id}/ledger`);
    const payload = await response.json();

    expect(response.ok).toBe(true);
    expect(payload.summary).toMatchObject({ totalSales: 350000, totalReturns: 100000, netRevenue: 250000 });
  });
});
