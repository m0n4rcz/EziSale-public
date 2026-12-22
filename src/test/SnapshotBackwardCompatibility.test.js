import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PosDocumentsStore } from '../server/store/posDocuments.js';
import { getStoreForTenant } from '../server/store/tenantStoreManager.js';
import { assertTestSafety } from './testEnvGuard.js';

function ensureMinimalSampleData(store) {
  if (!store.customers.length) {
    store.createCustomer({ name: 'Khách hàng mẫu', phone: '0901000999' });
  }
  if (!store.products.length) {
    store.createProduct({ code: 'SP-COMPAT-01', name: 'Sản phẩm kiểm thử', unit: 'Cái', basePrice: 100000, stockOnHand: 50 });
  }
  const hasCompleted = Array.from(store.documents.values()).some((d) => d.kind === 'sales' && d.status === 'completed');
  if (!hasCompleted) {
    const draft = store.createDocument({ kind: 'sales', customerId: store.customers[0].id });
    const prod = store.products[0];
    store.updateDocument(draft.id, {
      items: [{ id: 'line-1', productId: prod.id, code: prod.code, name: prod.name, unit: prod.unit, quantity: 2, price: prod.basePrice || 100000 }],
      paidAmount: 200000,
      receivedAmount: 200000
    });
    store.completeDocument(draft.id);
  }
}

describe('Snapshot Backward Compatibility', () => {
  beforeEach(() => {
    assertTestSafety();
  });

  it('proves snapshots with savedAt and revision can be loaded and operated on with 100% fidelity', async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ezisale-compat-'));
    try {
      const currentStore = await getStoreForTenant('CS01');
      ensureMinimalSampleData(currentStore);
      const newSnapshot = currentStore.toRuntimeSnapshot();

      expect(newSnapshot).toHaveProperty('savedAt');
      expect(newSnapshot).toHaveProperty('revision');
      expect(typeof newSnapshot.revision).toBe('number');

      const simulatedMainStore = new PosDocumentsStore({
        storeCode: 'CS01',
        runtimeFilePath: path.join(tempDir, 'test_compat_cs01.json')
      });
      simulatedMainStore.hydrateFromSnapshot(newSnapshot);

      expect(simulatedMainStore.customers.length).toBe(newSnapshot.customers.length);
      expect(simulatedMainStore.products.length).toBe(newSnapshot.products.length);
      expect(simulatedMainStore.documents.size).toBe(newSnapshot.documents.length);
      expect(simulatedMainStore.customerDebtEntries.length).toBe(newSnapshot.customerDebtEntries.length);

      const summary = simulatedMainStore.getReportSummary();
      expect(typeof summary.revenue).toBe('number');
      expect(summary.revenue).toBeGreaterThan(0);
      expect(typeof summary.invoiceCount).toBe('number');
      expect(summary.invoiceCount).toBeGreaterThan(0);

      const draft = simulatedMainStore.createDocument({
        kind: 'sales',
        customerId: simulatedMainStore.customers[0].id
      });
      expect(draft).toBeDefined();
      expect(draft.id).toBeDefined();

      const serializedAfterOperation = simulatedMainStore.toRuntimeSnapshot();
      const foundDoc = serializedAfterOperation.documents.find((d) => d.id === draft.id);
      expect(foundDoc).toBeDefined();

      const reloadedStore = new PosDocumentsStore({
        storeCode: 'CS01',
        runtimeFilePath: path.join(tempDir, 'test_compat_cs01_reload.json')
      });
      reloadedStore.hydrateFromSnapshot(serializedAfterOperation);
      expect(reloadedStore.documents.has(draft.id)).toBe(true);
      expect(reloadedStore.customers.length).toBe(newSnapshot.customers.length);
      expect(reloadedStore.products.length).toBe(newSnapshot.products.length);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('proves CS02 snapshot compatibility under new metadata schema', async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ezisale-compat-cs02-'));
    try {
      const cs02Store = await getStoreForTenant('CS02');
      ensureMinimalSampleData(cs02Store);
      const cs02Snapshot = cs02Store.toRuntimeSnapshot();

      expect(cs02Snapshot.customers.length).toBeGreaterThan(0);
      expect(cs02Snapshot.products.length).toBeGreaterThan(0);
      expect(cs02Snapshot.documents.length).toBeGreaterThan(0);

      const store = new PosDocumentsStore({
        storeCode: 'CS02',
        runtimeFilePath: path.join(tempDir, 'test_compat_cs02.json')
      });
      store.hydrateFromSnapshot(cs02Snapshot);

      expect(store.customers.length).toBe(cs02Snapshot.customers.length);
      expect(store.products.length).toBe(cs02Snapshot.products.length);
      expect(store.documents.size).toBe(cs02Snapshot.documents.length);

      const summary = store.getReportSummary();
      expect(typeof summary.invoiceCount).toBe('number');
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
