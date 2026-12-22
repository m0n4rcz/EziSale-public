import { describe, it, expect, beforeEach } from 'vitest';
import {
  getFullStoreCache,
  saveFullStoreCache,
  getCacheItem,
  setCacheItem,
  clearStoreCache
} from '../lib/cache/posCache';
// @ts-expect-error posDocuments is a JS module
import { PosDocumentsStore } from '../server/store/posDocuments.js';

describe('POS Performance and Cache Regression Suite', () => {
  beforeEach(async () => {
    await clearStoreCache('CS01');
    await clearStoreCache('CS02');
  });

  describe('IndexedDB Multi-tenant Cache Isolation', () => {
    it('saves and retrieves store cache independently for CS01 and CS02', async () => {
      const cs01Data = {
        products: [{ id: 'p1', code: 'SP01', name: 'Product 1', stockOnHand: 10, unit: 'cái', basePrice: 50000, category: 'General' }],
        customers: [{ id: 'c1', code: 'KH01', name: 'Customer CS01', debt: 100000, creator: 'Admin', createdAt: '2026-01-01' }],
        salesInvoices: {},
        returnOrders: {},
        returnInvoices: [],
        suppliers: [],
        staff: [],
        warehouses: [],
        inventoryChecks: [],
        businessOrders: [],
        purchaseDocuments: [],
        purchaseReturns: [],
        dashboardSummary: null,
        reportSummary: null,
        cashbookEntries: []
      };

      const cs02Data = {
        products: [{ id: 'p2', code: 'SP02', name: 'Product 2', stockOnHand: 50, unit: 'hộp', basePrice: 120000, category: 'Hardware' }],
        customers: [{ id: 'c2', code: 'KH02', name: 'Customer CS02', debt: 0, creator: 'Admin', createdAt: '2026-01-01' }],
        salesInvoices: {},
        returnOrders: {},
        returnInvoices: [],
        suppliers: [],
        staff: [],
        warehouses: [],
        inventoryChecks: [],
        businessOrders: [],
        purchaseDocuments: [],
        purchaseReturns: [],
        dashboardSummary: null,
        reportSummary: null,
        cashbookEntries: []
      };

      await saveFullStoreCache('CS01', cs01Data);
      await saveFullStoreCache('CS02', cs02Data);

      const cachedCS01 = await getFullStoreCache('CS01');
      const cachedCS02 = await getFullStoreCache('CS02');

      expect(cachedCS01).toBeDefined();
      expect(cachedCS02).toBeDefined();

      // Verify zero cross-tenant contamination
      expect(cachedCS01?.products?.[0].code).toBe('SP01');
      expect(cachedCS01?.customers?.[0].name).toBe('Customer CS01');
      expect(cachedCS02?.products?.[0].code).toBe('SP02');
      expect(cachedCS02?.customers?.[0].name).toBe('Customer CS02');
    });

    it('updates individual dataset on mutation via setCacheItem', async () => {
      await setCacheItem('CS01', 'products', [
        { id: 'p10', code: 'SP10', name: 'Updated Prod', stockOnHand: 99, unit: 'bao', basePrice: 200000, category: 'Paint' }
      ]);

      const cachedProducts = await getCacheItem('CS01', 'products');
      expect(cachedProducts).toHaveLength(1);
      expect(cachedProducts?.[0].name).toBe('Updated Prod');

      // Verify CS02 is unaffected
      const cs02Products = await getCacheItem('CS02', 'products');
      expect(cs02Products).toBeNull();
    });

    it('clearStoreCache purges only the target tenant store', async () => {
      await setCacheItem('CS01', 'customers', [{ id: 'c1', code: 'KH1', name: 'Cust 1', debt: 0, creator: 'Admin', createdAt: '2026-01-01' }]);
      await setCacheItem('CS02', 'customers', [{ id: 'c2', code: 'KH2', name: 'Cust 2', debt: 0, creator: 'Admin', createdAt: '2026-01-01' }]);

      await clearStoreCache('CS01');

      expect(await getCacheItem('CS01', 'customers')).toBeNull();
      const cs02Cust = await getCacheItem('CS02', 'customers');
      expect(cs02Cust).toHaveLength(1);
      expect(cs02Cust?.[0].name).toBe('Cust 2');
    });
  });

  describe('Server Batch Documents API & Non-blocking Checkout Integrity', () => {
    it('listDocumentDetails returns full document details including items in a single call', () => {
      const store = new PosDocumentsStore();
      const allDocsWithDetails = store.listDocumentDetails();

      expect(Array.isArray(allDocsWithDetails)).toBe(true);
      expect(allDocsWithDetails.length).toBeGreaterThan(0);

      // Verify each document has items array without needing separate listDocumentDetails requests
      const firstDoc = allDocsWithDetails[0];
      expect(firstDoc).toHaveProperty('id');
      expect(firstDoc).toHaveProperty('items');
      expect(Array.isArray(firstDoc.items)).toBe(true);
    });

    it('completeDocument commits document status to completed and returns calculated debt and items', () => {
      const store = new PosDocumentsStore();
      const customer = store.getCustomers()[0] || store.createCustomer({
        code: `KH_TEST_${Date.now()}`,
        name: 'Test Customer'
      });
      const product = store.getProducts()[0] || store.createProduct({
        code: `SP_TEST_${Date.now()}`,
        name: 'Test Product',
        unit: 'cái',
        basePrice: 50000,
        stockOnHand: 10
      });

      // Create draft
      const draft = store.createDocument({
        kind: 'sales',
        customerId: customer.id
      });

      // Add item and patch
      const patched = store.updateDocument(draft.id, {
        items: [{
          productId: product.id,
          code: product.code,
          name: product.name,
          unit: product.unit,
          quantity: 1,
          price: product.basePrice,
          total: product.basePrice
        }],
        paidAmount: product.basePrice
      }, { expectedVersion: draft.version });

      // Complete document
      const completed = store.completeDocument(patched.id, { expectedVersion: patched.version });

      expect(completed.status).toBe('completed');
      expect(completed.id).toBe(draft.id);
      expect(completed.items).toHaveLength(1);
      expect(completed).toHaveProperty('debtAfter');
      expect(completed).toHaveProperty('creditAfter');

      // Verify that the document is retrieved as completed from store
      const retrieved = store.getById(draft.id);
      expect(retrieved?.status).toBe('completed');
    });
  });
});
