import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createPosApiHandler } from '../server/routes/posApi.js';
import { PosDocumentsStore } from '../server/store/posDocuments.js';

const tempDirs = [];
const servers = [];

afterEach(async () => {
  while (servers.length) {
    const server = servers.pop();
    await new Promise((resolve) => server.close(resolve));
  }
  while (tempDirs.length) {
    rmSync(tempDirs.pop(), { recursive: true, force: true });
  }
});

function createHarness(label = 'revision-refund') {
  const dir = mkdtempSync(join(tmpdir(), `ezisale-${label}-`));
  tempDirs.push(dir);
  const runtimeFilePath = join(dir, 'runtime.sqlite');
  const store = new PosDocumentsStore({ runtimeFilePath, seedDocuments: [] });
  const customer = store.createCustomer({ code: `KH-${label}`, name: `Khách ${label}` });
  const product = store.createProduct({
    code: `SP-${label}`,
    name: `Sản phẩm ${label}`,
    productType: 'goods',
    unit: 'Cái',
    basePrice: 100000,
    price: 100000,
    stockOnHand: 100
  });
  return { dir, runtimeFilePath, store, customer, product };
}

function completeDebtSale(store, customer, product, total, suffix = 'line') {
  const draft = store.createDocument({ kind: 'sales', customerId: customer.id });
  store.updateDocument(draft.id, {
    items: [{
      id: `${draft.id}-${suffix}`,
      productId: product.id,
      code: product.code,
      name: product.name,
      unit: product.unit,
      quantity: 1,
      price: total,
      total
    }],
    receivedAmount: 0,
    paidAmount: 0,
    paymentMethod: 'cash'
  });
  return store.completeDocument(draft.id);
}

function reviseDebtSale(store, sale, total, customerId = sale.customer.id) {
  return store.reviseDocument(sale.id, {
    ...sale,
    customerId,
    items: sale.items.map((item) => ({ ...item, price: total, total })),
    receivedAmount: 0,
    paidAmount: 0,
    adjustmentReason: `Giảm ${sale.code}`
  });
}

async function startServer(store) {
  const handler = createPosApiHandler(store, {});
  const server = createServer(async (request, response) => {
    if (await handler(request, response)) return;
    response.statusCode = 404;
    response.end();
  });
  servers.push(server);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  return `http://127.0.0.1:${address.port}`;
}

describe('BUG-12/13 revision debt-payment refund consistency and mutation guard', () => {
  it('records the revision cash refund in debt ledger without duplicating the cashbook payment', () => {
    const { store, customer, product } = createHarness('single');
    const sale = completeDebtSale(store, customer, product, 100000);
    const payment = store.createCustomerPayment({
      customerId: customer.id,
      amount: 50000,
      paymentMethod: 'Tiền mặt'
    });

    const revised = reviseDebtSale(store, sale, 30000);
    const summary = store.getCustomerDebtSummary(customer.id);
    const revisionRefunds = store.getCashbookEntries().filter((entry) => entry.sourceType === 'pos-revision-refund');
    const refundLedger = store.getCustomerDebtLedger(customer.id).find(
      (entry) => entry.sourceType === 'pos-revision-refund-ledger'
    );
    const statement = store.getCustomerDebtStatement({ customerId: customer.id });

    expect(summary).toMatchObject({ receivableDebt: 0, availableCredit: 0, netBalance: 0 });
    expect(revised).toMatchObject({ debtAfter: 0, creditAfter: 0, netBalanceAfter: 0 });
    expect(revisionRefunds).toHaveLength(1);
    expect(revisionRefunds[0]).toMatchObject({ type: 'payment', amount: 20000 });
    expect(revisionRefunds[0].paymentAllocations).toEqual([
      expect.objectContaining({ paymentId: payment.entry.id, amount: 20000 })
    ]);
    expect(refundLedger).toMatchObject({ entryType: 'credit_refund', amount: 20000 });
    expect(statement).toMatchObject({ closingBalance: 0, closingDebt: 0, closingCredit: 0 });
  });

  it('keeps the remaining debt exact across multiple invoices and after reload', () => {
    const { runtimeFilePath, store, customer, product } = createHarness('multi');
    const first = completeDebtSale(store, customer, product, 100000, 'first');
    completeDebtSale(store, customer, product, 100000, 'second');
    const payment = store.createCustomerPayment({
      customerId: customer.id,
      amount: 150000,
      paymentMethod: 'Tiền mặt'
    });

    reviseDebtSale(store, first, 30000);

    expect(store.getCustomerDebtSummary(customer.id)).toMatchObject({
      receivableDebt: 50000,
      availableCredit: 0,
      netBalance: 50000
    });
    const reportRow = store.getCustomerDebtSummaryReport({ customerId: customer.id }).customers[0];
    expect(reportRow.closingDebt).toBe(50000);

    const reloaded = new PosDocumentsStore({ runtimeFilePath, seedDocuments: [] });
    expect(reloaded.getCustomerDebtSummary(customer.id)).toMatchObject({
      receivableDebt: 50000,
      availableCredit: 0,
      netBalance: 50000
    });
    expect(reloaded.getCashbookEntries().filter((entry) => entry.sourceType === 'pos-revision-refund')).toEqual([
      expect.objectContaining({
        amount: 70000,
        paymentAllocations: [expect.objectContaining({ paymentId: payment.entry.id, amount: 70000 })]
      })
    ]);
    expect(() => reloaded.deleteCustomerPayment(customer.id, payment.entry.id)).toThrow(
      'CUSTOMER_PAYMENT_LOCKED_BY_CANCELLED_DOCUMENT'
    );
  });

  it('locks only receipts that actually contributed to the revision refund', () => {
    const { store, customer, product } = createHarness('split');
    const sale = completeDebtSale(store, customer, product, 100000);
    const firstPayment = store.createCustomerPayment({ customerId: customer.id, amount: 60000, paymentMethod: 'Tiền mặt' });
    const secondPayment = store.createCustomerPayment({ customerId: customer.id, amount: 40000, paymentMethod: 'Tiền mặt' });

    reviseDebtSale(store, sale, 70000);

    const refund = store.getCashbookEntries().find((entry) => entry.sourceType === 'pos-revision-refund');
    expect(refund.paymentAllocations).toEqual([
      expect.objectContaining({ paymentId: secondPayment.entry.id, amount: 30000 })
    ]);
    expect(() => store.updateCustomerPayment(customer.id, secondPayment.entry.id, {
      amount: 10000,
      paymentMethod: 'Tiền mặt'
    })).toThrow('CUSTOMER_PAYMENT_LOCKED_BY_CANCELLED_DOCUMENT');

    const deleteResult = store.deleteCustomerPayment(customer.id, firstPayment.entry.id);
    expect(deleteResult.success).toBe(true);
    expect(store.getCustomerDebtSummary(customer.id)).toMatchObject({ receivableDebt: 60000, availableCredit: 0 });
    expect(() => store.deleteCustomerPayment(customer.id, secondPayment.entry.id)).toThrow(
      'CUSTOMER_PAYMENT_LOCKED_BY_CANCELLED_DOCUMENT'
    );
  });

  it('refunds the original customer ledger correctly when a revision changes customer', () => {
    const { store, customer, product } = createHarness('customer-change');
    const replacementCustomer = store.createCustomer({ code: 'KH-NEW', name: 'Khách mới' });
    const sale = completeDebtSale(store, customer, product, 100000);
    const payment = store.createCustomerPayment({ customerId: customer.id, amount: 50000, paymentMethod: 'Tiền mặt' });

    reviseDebtSale(store, sale, 100000, replacementCustomer.id);

    expect(store.getCustomerDebtSummary(customer.id)).toMatchObject({ receivableDebt: 0, availableCredit: 0, netBalance: 0 });
    expect(store.getCustomerDebtSummary(replacementCustomer.id)).toMatchObject({
      receivableDebt: 100000,
      availableCredit: 0,
      netBalance: 100000
    });
    expect(() => store.deleteCustomerPayment(customer.id, payment.entry.id)).toThrow(
      'CUSTOMER_PAYMENT_LOCKED_BY_CANCELLED_DOCUMENT'
    );
  });

  it('returns typed HTTP errors for both update and delete after a revision refund', async () => {
    const { store, customer, product } = createHarness('http');
    const sale = completeDebtSale(store, customer, product, 100000);
    const payment = store.createCustomerPayment({ customerId: customer.id, amount: 50000, paymentMethod: 'Tiền mặt' });
    const revised = reviseDebtSale(store, sale, 30000);
    const baseUrl = await startServer(store);

    const updateResponse = await fetch(`${baseUrl}/api/customers/${customer.id}/payments/${payment.entry.id}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ amount: 10000, paymentMethod: 'Tiền mặt' })
    });
    const updateBody = await updateResponse.json();
    expect(updateResponse.status).toBe(400);
    expect(updateBody).toMatchObject({
      error: 'CUSTOMER_PAYMENT_LOCKED_BY_CANCELLED_DOCUMENT',
      details: {
        documentId: revised.id,
        allocatedAmount: 20000,
        refundAmount: 20000,
        refundSourceType: 'pos-revision-refund'
      }
    });
    expect(updateBody.message).toContain('điều chỉnh hóa đơn');

    const deleteResponse = await fetch(`${baseUrl}/api/customers/${customer.id}/payments/${payment.entry.id}`, {
      method: 'DELETE'
    });
    const deleteBody = await deleteResponse.json();
    expect(deleteResponse.status).toBe(400);
    expect(deleteBody.error).toBe('CUSTOMER_PAYMENT_LOCKED_BY_CANCELLED_DOCUMENT');
    expect(deleteBody.details.refundSourceType).toBe('pos-revision-refund');
    expect(deleteBody.message).toContain('điều chỉnh hóa đơn');
    expect(store.getCustomerDebtSummary(customer.id)).toMatchObject({ receivableDebt: 0, availableCredit: 0 });
  });

  it('rolls debt refund and allocation metadata back when revision persistence fails', () => {
    const { store, customer, product } = createHarness('rollback');
    const sale = completeDebtSale(store, customer, product, 100000);
    store.createCustomerPayment({ customerId: customer.id, amount: 50000, paymentMethod: 'Tiền mặt' });
    const before = {
      debtEntries: structuredClone(store.customerDebtEntries),
      cashbookEntries: structuredClone(store.cashbookEntries),
      documents: structuredClone(Array.from(store.documents.entries())),
      sequence: store.sequence
    };
    const originalPersist = store.persist.bind(store);
    store.persist = () => {
      throw new Error('PERSIST_FAIL');
    };

    expect(() => reviseDebtSale(store, sale, 30000)).toThrow('PERSIST_FAIL');
    store.persist = originalPersist;

    expect(store.customerDebtEntries).toEqual(before.debtEntries);
    expect(store.cashbookEntries).toEqual(before.cashbookEntries);
    expect(Array.from(store.documents.entries())).toEqual(before.documents);
    expect(store.sequence).toBe(before.sequence);
    expect(store.getCustomerDebtSummary(customer.id)).toMatchObject({ receivableDebt: 50000, availableCredit: 0 });
  });
});
