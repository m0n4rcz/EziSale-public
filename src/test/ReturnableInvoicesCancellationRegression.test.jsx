import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { PosDocumentsStore } from '../server/store/posDocuments.js';

describe('ReturnableInvoices Cancellation Cleanup Regression Suite', () => {
  const tempDirs = [];

  const createTempStore = (options = {}) => {
    const dir = mkdtempSync(join(tmpdir(), 'ezisale-returnable-cleanup-test-'));
    tempDirs.push(dir);
    const runtimeFilePath = join(dir, 'pos-runtime.json');
    return {
      store: new PosDocumentsStore({
        runtimeFilePath,
        ...options
      }),
      runtimeFilePath,
      dir
    };
  };

  afterEach(() => {
    while (tempDirs.length) {
      const dir = tempDirs.pop();
      try {
        rmSync(dir, { recursive: true, force: true });
      } catch {}
    }
  });

  function setupCustomerAndProduct(store) {
    const customer = store.createCustomer({ name: 'Khách Test Returnable', debt: 0 });
    const product = store.createProduct({ name: 'SP Test Returnable', price: 100000, basePrice: 80000, stockOnHand: 50 });
    return { customer, product };
  }

  function createAndCompleteInvoice(store, customer, product, { quantity = 1, paidAmount = 100000 } = {}) {
    const doc = store.createDocument({ kind: 'sales', customerId: customer.id });
    store.updateDocument(doc.id, {
      items: [{ productId: product.id, quantity, price: 100000, basePrice: 80000, total: 100000 * quantity }],
      paidAmount
    });
    return store.completeDocument(doc.id, { paidAmount, paymentMethod: paidAmount > 0 ? 'cash' : 'debt' });
  }

  it('1 & 2. Completed sales invoice in returnableInvoices is removed when cancelled', () => {
    const { store } = createTempStore();
    const { customer, product } = setupCustomerAndProduct(store);

    const completed = createAndCompleteInvoice(store, customer, product, { paidAmount: 100000 });

    // Seed/insert completed invoice into store.returnableInvoices
    store.returnableInvoices.push({
      id: completed.id,
      code: completed.code,
      createdAt: completed.createdAt,
      customerId: customer.id,
      customerName: customer.name,
      total: completed.total,
      items: completed.items
    });
    store.persist();

    // 1. Verify invoice is present in returnableInvoices
    expect(store.returnableInvoices.some((inv) => inv.id === completed.id)).toBe(true);

    // 2. Cancel the sales invoice
    const cancelled = store.cancelPosDocument(completed.id, { note: 'Hủy đơn hàng test' });
    expect(cancelled.status).toBe('cancelled');

    // Verify invoice reference is removed from this.returnableInvoices
    expect(store.returnableInvoices.some((inv) => inv.id === completed.id)).toBe(false);
  });

  it('3. Another active returnable invoice remains untouched when one is cancelled', () => {
    const { store } = createTempStore();
    const { customer, product } = setupCustomerAndProduct(store);

    const inv1 = createAndCompleteInvoice(store, customer, product, { paidAmount: 100000 });
    const inv2 = createAndCompleteInvoice(store, customer, product, { paidAmount: 100000 });

    store.returnableInvoices.push({
      id: inv1.id,
      code: inv1.code,
      createdAt: inv1.createdAt,
      customerId: customer.id,
      customerName: customer.name,
      total: inv1.total,
      items: inv1.items
    });
    store.returnableInvoices.push({
      id: inv2.id,
      code: inv2.code,
      createdAt: inv2.createdAt,
      customerId: customer.id,
      customerName: customer.name,
      total: inv2.total,
      items: inv2.items
    });
    store.persist();

    expect(store.returnableInvoices.some((inv) => inv.id === inv1.id)).toBe(true);
    expect(store.returnableInvoices.some((inv) => inv.id === inv2.id)).toBe(true);
    const initialCount = store.returnableInvoices.length;

    // Cancel only inv1
    store.cancelPosDocument(inv1.id);

    // inv1 is removed
    expect(store.returnableInvoices.some((inv) => inv.id === inv1.id)).toBe(false);

    // inv2 is completely untouched
    expect(store.returnableInvoices.some((inv) => inv.id === inv2.id)).toBe(true);
    expect(store.returnableInvoices.length).toBe(initialCount - 1);
  });

  it('4. Cancellation failure/rollback restores the original returnableInvoices', () => {
    const { store } = createTempStore();
    const { customer, product } = setupCustomerAndProduct(store);

    const completed = createAndCompleteInvoice(store, customer, product, { paidAmount: 100000 });

    store.returnableInvoices.push({
      id: completed.id,
      code: completed.code,
      createdAt: completed.createdAt,
      customerId: customer.id,
      customerName: customer.name,
      total: completed.total,
      items: completed.items
    });
    store.persist();

    const originalReturnable = [...store.returnableInvoices];

    // Spy/mock this.persist to throw an error during cancelPosDocument
    vi.spyOn(store, 'persist').mockImplementation(() => {
      throw new Error('MOCK_DISK_PERSISTENCE_FAILURE');
    });

    expect(() => store.cancelPosDocument(completed.id)).toThrow('MOCK_DISK_PERSISTENCE_FAILURE');

    // Verify returnableInvoices was restored atomically on rollback
    expect(store.returnableInvoices).toEqual(originalReturnable);
    expect(store.returnableInvoices.some((inv) => inv.id === completed.id)).toBe(true);

    // Document itself should still be completed (rolled back)
    expect(store.getById(completed.id).status).toBe('completed');
  });

  it('5. Persisted/reloaded state does not reintroduce the cancelled invoice reference', () => {
    const { store, runtimeFilePath } = createTempStore();
    const { customer, product } = setupCustomerAndProduct(store);

    const completed = createAndCompleteInvoice(store, customer, product, { paidAmount: 100000 });

    store.returnableInvoices.push({
      id: completed.id,
      code: completed.code,
      createdAt: completed.createdAt,
      customerId: customer.id,
      customerName: customer.name,
      total: completed.total,
      items: completed.items
    });
    store.persist();

    expect(store.returnableInvoices.some((inv) => inv.id === completed.id)).toBe(true);

    // Cancel invoice
    store.cancelPosDocument(completed.id);
    expect(store.returnableInvoices.some((inv) => inv.id === completed.id)).toBe(false);

    // Create a new store instance from the same persisted file (simulating server restart/reload)
    const reloadedStore = new PosDocumentsStore({ runtimeFilePath });
    expect(reloadedStore.returnableInvoices.some((inv) => inv.id === completed.id)).toBe(false);
  });

  it('6. Existing return flow still works for an active returnable invoice', () => {
    const { store } = createTempStore();
    const { customer, product } = setupCustomerAndProduct(store);

    const inv1 = createAndCompleteInvoice(store, customer, product, { quantity: 2, paidAmount: 200000 });
    const inv2 = createAndCompleteInvoice(store, customer, product, { quantity: 1, paidAmount: 100000 });

    store.returnableInvoices.push({
      id: inv1.id,
      code: inv1.code,
      createdAt: inv1.createdAt,
      customerId: customer.id,
      customerName: customer.name,
      total: inv1.total,
      items: inv1.items
    });
    store.returnableInvoices.push({
      id: inv2.id,
      code: inv2.code,
      createdAt: inv2.createdAt,
      customerId: customer.id,
      customerName: customer.name,
      total: inv2.total,
      items: inv2.items
    });
    store.persist();

    // Cancel inv2
    store.cancelPosDocument(inv2.id);
    expect(store.returnableInvoices.some((inv) => inv.id === inv2.id)).toBe(false);

    // Return flow for inv1: create a return for 1 item from inv1
    const returnDoc = store.createDocument({
      kind: 'return',
      referenceDocumentId: inv1.id,
      customerId: customer.id
    });

    store.updateDocument(returnDoc.id, {
      items: [{
        productId: product.id,
        quantity: 1,
        price: 100000,
        basePrice: 80000,
        total: 100000,
        referenceDocumentItemId: inv1.items[0].id
      }],
      refundAmount: 100000
    });

    const completedReturn = store.completeDocument(returnDoc.id);
    expect(completedReturn.status).toBe('completed');
    expect(completedReturn.kind).toBe('return');
    expect(completedReturn.referenceDocumentId).toBe(inv1.id);

    // Verify stock was restored by 1
    const snapshot = store.getInventorySnapshot(product.id, 'KHO_CHUNG');
    // Initial 50, sold 2 (inv1) + 1 (inv2) = 47. inv2 cancelled (+1 = 48). inv1 returned 1 (+1 = 49).
    expect(snapshot.stockOnHand).toBe(49);
  });
});
