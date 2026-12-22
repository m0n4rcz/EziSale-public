import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { PosDocumentsStore } from '../server/store/posDocuments.js';

const tempDirs = [];

function createStore() {
  const dir = mkdtempSync(join(tmpdir(), 'ezisale-p3-'));
  tempDirs.push(dir);
  return new PosDocumentsStore({ runtimeFilePath: join(dir, 'runtime.sqlite') });
}

function createOrderFixture(store, suffix) {
  const customer = store.createCustomer({ code: `KH-P3-${suffix}`, name: 'Khách đặt hàng' });
  const product = store.createProduct({ code: `SP-P3-${suffix}`, name: 'Hàng đặt', unit: 'cái', basePrice: 100000, stockOnHand: 10 });
  const order = store.createBusinessOrder({
    customerId: customer.id,
    items: [{ id: `line-${suffix}`, productId: product.id, code: product.code, name: product.name, unit: product.unit, quantity: 1, price: 100000, total: 100000 }]
  });
  return { order, product };
}

afterEach(() => {
  tempDirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }));
});

describe('P3 text and conversion regressions', () => {
  it('creates a clean Vietnamese note when converting an order to an invoice', () => {
    const store = createStore();
    const { order } = createOrderFixture(store, 'NOTE');
    const invoice = store.convertBusinessOrderToInvoice(order.id);

    expect(invoice.note).toBe(`Tạo từ đơn đặt hàng ${order.code}`);
    expect(invoice.note).not.toMatch(/[�\x00-\x08\x0B\x0C\x0E-\x1F]/);
  });

  it('completes an order even when purchase-return records already exist', () => {
    const store = createStore();
    const supplier = store.createSupplier({ code: 'NCC-P3', name: 'NCC P3' });
    store.purchaseReturnOrders = [{ id: 'purchase-return-existing', code: 'THN-P3', supplier, supplierId: supplier.id, status: 'draft', items: [] }];
    const { order } = createOrderFixture(store, 'COMPLETE');

    expect(() => store.completeBusinessOrder(order.id)).not.toThrow();
    expect(store.getBusinessOrderById(order.id).status).toBe('completed');
  });
});
