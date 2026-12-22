import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { once } from 'node:events';

import { PosDocumentsStore } from '../server/store/posDocuments.js';
import { createPosApiHandler } from '../server/routes/posApi.js';
import { OrderReturnsPage } from '../pages/OrderReturnsPage';
import * as api from '../lib/api';

describe('Production Feature: Return Slip Deletion (Xóa Phiếu Trả Hàng) Regression Suite', () => {
  const tempDirs = [];
  const servers = [];

  const createTempStore = (options = {}) => {
    const dir = mkdtempSync(join(tmpdir(), 'ezisale-return-delete-test-'));
    tempDirs.push(dir);
    return new PosDocumentsStore({
      runtimeFilePath: join(dir, 'pos-runtime.json'),
      ...options
    });
  };

  async function startTestServer(options = {}) {
    const store = options.store ?? createTempStore(options.storeOptions);
    const services = options.services ?? {};
    const handler = createPosApiHandler(store, services);
    const server = createServer(async (request, response) => {
      if (await handler(request, response)) {
        return;
      }
      response.statusCode = 404;
      response.end();
    });

    servers.push(server);
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();

    if (!address || typeof address === 'string') {
      throw new Error('Failed to resolve test server address');
    }

    return { baseUrl: `http://127.0.0.1:${address.port}`, store };
  }

  afterEach(async () => {
    cleanup();
    while (servers.length) {
      const s = servers.pop();
      try {
        await new Promise((resolve) => s.close(resolve));
      } catch {}
    }
  });

  // Helper to create customer, products, and completed sales invoice
  function setupCustomerAndSales(store, { customerDebt = 0, initialStock = 50 } = {}) {
    const uid = Math.random().toString(36).substring(2, 8);
    const customer = store.createCustomer({
      code: `KH_${Date.now()}_${uid}`,
      name: 'Khách Hàng Test Trả',
      phone: '0912345678'
    });

    const productA = store.createProduct({
      name: `Sản phẩm A ${uid}`,
      code: `SP_A_${uid}`,
      retailPrice: 200000,
      stockOnHand: initialStock
    });

    const productB = store.createProduct({
      name: `Sản phẩm B ${uid}`,
      code: `SP_B_${uid}`,
      retailPrice: 150000,
      stockOnHand: initialStock
    });

    const wCode = store.warehouses?.[0]?.code || 'KHO_CHUNG';

    // Create sales invoice: sell 10 of productA at 200,000đ = 2,000,000đ
    const salesDoc = store.createDocument({
      kind: 'sales',
      customerId: customer.id,
      warehouseCode: wCode
    });

    const salesItemId = `sales-item-${uid}`;
    store.updateDocument(salesDoc.id, {
      items: [
        {
          id: salesItemId,
          index: 1,
          productId: productA.id,
          code: productA.code,
          name: productA.name,
          unit: productA.unit || 'Cái',
          quantity: 10,
          price: 200000,
          basePrice: 200000,
          total: 2000000
        }
      ],
      paidAmount: customerDebt > 0 ? (2000000 - customerDebt) : 2000000
    });

    const completedSales = store.completeDocument(salesDoc.id);
    return { customer, productA, productB, salesDoc: completedSales, salesItemId, wCode };
  }

  // =========================================================================
  // SECTION A: DRAFT RETURN DELETION
  // =========================================================================
  describe('Section A: Draft Return Deletion', () => {
    it('1. Draft return deletion removes document from store without side effects', () => {
      const store = createTempStore();
      const { customer, productA, salesDoc, salesItemId } = setupCustomerAndSales(store);

      const draftReturn = store.createDocument({
        kind: 'return',
        customerId: customer.id,
        referenceDocumentId: salesDoc.id
      });
      store.updateDocument(draftReturn.id, {
        items: [
          {
            id: 'ret-item-1',
            baseLineId: salesItemId,
            index: 1,
            productId: productA.id,
            code: productA.code,
            name: productA.name,
            unit: 'Cái',
            quantity: 2,
            price: 200000,
            basePrice: 200000,
            total: 400000,
            lineKind: 'return'
          }
        ]
      });

      expect(store.documents.has(draftReturn.id)).toBe(true);

      const result = store.deleteReturnDocument(draftReturn.id);
      expect(result.success).toBe(true);
      expect(result.status).toBe('draft');
      expect(store.documents.has(draftReturn.id)).toBe(false);

      expect(store.inventoryMovements.some((m) => m.documentId === draftReturn.id)).toBe(false);
      expect(store.customerDebtEntries.some((e) => e.documentId === draftReturn.id)).toBe(false);
    });

    it('2. Draft return deletion does not decrement or reuse sequence', () => {
      const store = createTempStore();
      const seqBefore = store.sequence;

      const draft = store.createDocument({ kind: 'return' });
      const seqAfterCreate = store.sequence;
      expect(seqAfterCreate).toBeGreaterThan(seqBefore);

      store.deleteReturnDocument(draft.id);
      expect(store.sequence).toBe(seqAfterCreate);

      const nextDoc = store.createDocument({ kind: 'return' });
      expect(nextDoc.code).not.toBe(draft.code);
    });

    it('3. API DELETE on draft return returns 200 and document code', async () => {
      const { baseUrl, store } = await startTestServer();
      const draft = store.createDocument({ kind: 'return' });

      const response = await fetch(`${baseUrl}/api/pos/documents/${draft.id}`, {
        method: 'DELETE'
      });

      expect(response.status).toBe(200);
      const data = await response.json();
      expect(data.success).toBe(true);
      expect(data.deletedDocumentCode).toBe(draft.code);
      expect(store.documents.has(draft.id)).toBe(false);
    });
  });

  // =========================================================================
  // SECTION B: COMPLETED RETURN-ONLY DELETION
  // =========================================================================
  describe('Section B: Completed Return-Only Deletion', () => {
    function setupCompletedReturn(store) {
      const { customer, productA, salesDoc, salesItemId, wCode } = setupCustomerAndSales(store, {
        customerDebt: 1000000,
        initialStock: 50
      });

      const returnDoc = store.createDocument({
        kind: 'return',
        customerId: customer.id,
        referenceDocumentId: salesDoc.id,
        warehouseCode: wCode
      });
      store.updateDocument(returnDoc.id, {
        items: [
          {
            id: 'ret-item-1',
            baseLineId: salesItemId,
            index: 1,
            productId: productA.id,
            code: productA.code,
            name: productA.name,
            unit: 'Cái',
            quantity: 3,
            price: 200000,
            basePrice: 200000,
            total: 600000,
            lineKind: 'return'
          }
        ],
        allocationMode: 'debt_offset',
        debtOffsetAmount: 600000,
        refundAmount: 0,
        paidAmount: 0
      });
      store.completeDocument(returnDoc.id);
      return { customer, productA, salesDoc, returnDoc, salesItemId, wCode };
    }

    it('4. Completed return deletion removes document from this.documents', () => {
      const store = createTempStore();
      const { returnDoc } = setupCompletedReturn(store);
      expect(store.documents.has(returnDoc.id)).toBe(true);

      const result = store.deleteReturnDocument(returnDoc.id);
      expect(result.success).toBe(true);
      expect(result.status).toBe('completed');
      expect(store.documents.has(returnDoc.id)).toBe(false);
    });

    it('5. Returned item stock decreased back by return quantity', () => {
      const store = createTempStore();
      const { productA, returnDoc, wCode } = setupCompletedReturn(store);
      const stockKeyA = store.getSnapshotKey(productA.id, wCode);
      expect(store.inventorySnapshots.get(stockKeyA).stockOnHand).toBe(43);

      store.deleteReturnDocument(returnDoc.id);
      expect(store.inventorySnapshots.get(stockKeyA).stockOnHand).toBe(40);
      expect(store.products.find((p) => p.id === productA.id).stockOnHand).toBe(40);
    });

    it('6. Inventory movements for return document are purged', () => {
      const store = createTempStore();
      const { returnDoc } = setupCompletedReturn(store);
      expect(store.inventoryMovements.some((m) => m.documentId === returnDoc.id)).toBe(true);

      store.deleteReturnDocument(returnDoc.id);
      expect(store.inventoryMovements.some((m) => m.documentId === returnDoc.id)).toBe(false);
    });

    it('7. Customer debt entries for return document are purged', () => {
      const store = createTempStore();
      const { returnDoc } = setupCompletedReturn(store);
      expect(store.customerDebtEntries.some((e) => e.documentId === returnDoc.id)).toBe(true);

      store.deleteReturnDocument(returnDoc.id);
      expect(store.customerDebtEntries.some((e) => e.documentId === returnDoc.id)).toBe(false);
      expect(store.customerDebtEntries.some((e) => e.id.startsWith(`${returnDoc.id}-`))).toBe(false);
    });

    it('8. Customer debt ledger has no trace of return document', () => {
      const store = createTempStore();
      const { customer, returnDoc } = setupCompletedReturn(store);

      store.deleteReturnDocument(returnDoc.id);
      const ledger = store.getCustomerDebtLedger(customer.id);
      expect(ledger.some((entry) => entry.documentId === returnDoc.id)).toBe(false);
    });

    it('9. Cashbook projections tied to return document vanish dynamically', () => {
      const store = createTempStore();
      const { returnDoc } = setupCompletedReturn(store);

      store.deleteReturnDocument(returnDoc.id);
      const cashbook = store.getCashbookEntries();
      expect(cashbook.some((c) => c.documentId === returnDoc.id || c.sourceId === returnDoc.id)).toBe(false);
    });

    it('10. Cashbook sequence unchanged by return deletion', () => {
      const store = createTempStore();
      const { returnDoc } = setupCompletedReturn(store);
      const seqBefore = store.cashbookSequence;

      store.deleteReturnDocument(returnDoc.id);
      expect(store.cashbookSequence).toBe(seqBefore);
    });

    it('11. Return document count decremented in document queries', () => {
      const store = createTempStore();
      const { returnDoc } = setupCompletedReturn(store);

      store.deleteReturnDocument(returnDoc.id);
      const returns = Array.from(store.documents.values()).filter((d) => d.kind === 'return');
      expect(returns.some((d) => d.id === returnDoc.id)).toBe(false);
    });
  });

  // =========================================================================
  // SECTION C: COMPLETED RETURN + EXCHANGE DELETION
  // =========================================================================
  describe('Section C: Completed Return + Exchange Deletion', () => {
    function setupReturnWithExchange(store) {
      const { customer, productA, productB, salesDoc, salesItemId, wCode } = setupCustomerAndSales(store, { initialStock: 50 });

      const retDoc = store.createDocument({
        kind: 'return',
        customerId: customer.id,
        referenceDocumentId: salesDoc.id,
        warehouseCode: wCode
      });
      store.updateDocument(retDoc.id, {
        items: [
          {
            id: 'ret-1',
            baseLineId: salesItemId,
            index: 1,
            productId: productA.id,
            code: productA.code,
            name: productA.name,
            unit: 'Cái',
            quantity: 2,
            price: 200000,
            basePrice: 200000,
            total: 400000,
            lineKind: 'return'
          },
          {
            id: 'ex-1',
            index: 2,
            productId: productB.id,
            code: productB.code,
            name: productB.name,
            unit: 'Cái',
            quantity: 1,
            price: 300000,
            basePrice: 300000,
            total: 300000,
            lineKind: 'exchange'
          }
        ],
        paidAmount: 100000
      });
      store.completeDocument(retDoc.id);
      return { customer, productA, productB, salesDoc, retDoc, wCode };
    }

    it('12. Returned product stock is subtracted back', () => {
      const store = createTempStore();
      const { productA, retDoc, wCode } = setupReturnWithExchange(store);
      const stockKeyA = store.getSnapshotKey(productA.id, wCode);
      expect(store.inventorySnapshots.get(stockKeyA).stockOnHand).toBe(42);

      store.deleteReturnDocument(retDoc.id);
      expect(store.inventorySnapshots.get(stockKeyA).stockOnHand).toBe(40);
    });

    it('13. Exchanged product stock is added back', () => {
      const store = createTempStore();
      const { productB, retDoc, wCode } = setupReturnWithExchange(store);
      const stockKeyB = store.getSnapshotKey(productB.id, wCode);
      expect(store.inventorySnapshots.get(stockKeyB).stockOnHand).toBe(49);

      store.deleteReturnDocument(retDoc.id);
      expect(store.inventorySnapshots.get(stockKeyB).stockOnHand).toBe(50);
    });

    it('14. Both sales-return and sales-issue movements are purged', () => {
      const store = createTempStore();
      const { retDoc } = setupReturnWithExchange(store);
      expect(store.inventoryMovements.filter((m) => m.documentId === retDoc.id)).toHaveLength(2);

      store.deleteReturnDocument(retDoc.id);
      expect(store.inventoryMovements.filter((m) => m.documentId === retDoc.id)).toHaveLength(0);
    });

    it('15. Customer debt entries from return+exchange are purged', () => {
      const store = createTempStore();
      const { retDoc } = setupReturnWithExchange(store);

      store.deleteReturnDocument(retDoc.id);
      expect(store.customerDebtEntries.some((e) => e.documentId === retDoc.id)).toBe(false);
    });

    it('16. Return+exchange document completely removed from documents', () => {
      const store = createTempStore();
      const { retDoc } = setupReturnWithExchange(store);

      store.deleteReturnDocument(retDoc.id);
      expect(store.documents.has(retDoc.id)).toBe(false);
    });
  });

  // =========================================================================
  // SECTION D: SOURCE INVOICE RESTORATION
  // =========================================================================
  describe('Section D: Source Invoice Returnable Quantity Restoration', () => {
    it('17. Return on sales invoice reduces returnable quantity; deleting return slip fully restores it', () => {
      const store = createTempStore();
      const { customer, productA, salesDoc, salesItemId, wCode } = setupCustomerAndSales(store);

      const retDoc = store.createDocument({
        kind: 'return',
        customerId: customer.id,
        referenceDocumentId: salesDoc.id,
        warehouseCode: wCode
      });
      store.updateDocument(retDoc.id, {
        items: [
          {
            id: 'ret-item-1',
            baseLineId: salesItemId,
            index: 1,
            productId: productA.id,
            code: productA.code,
            name: productA.name,
            unit: 'Cái',
            quantity: 4,
            price: 200000,
            basePrice: 200000,
            total: 800000,
            lineKind: 'return'
          }
        ]
      });
      store.completeDocument(retDoc.id);

      const returnedQty = store.getReturnedQuantitiesByReference(salesDoc.id);
      expect(returnedQty.get(salesItemId)).toBe(4);

      store.deleteReturnDocument(retDoc.id);

      const restoredReturnedQty = store.getReturnedQuantitiesByReference(salesDoc.id);
      expect(restoredReturnedQty.get(salesItemId) || 0).toBe(0);
    });

    it('18. Fully returned sales invoice is unlocked and can be returned again after return deletion', () => {
      const store = createTempStore();
      const { customer, productA, salesDoc, salesItemId, wCode } = setupCustomerAndSales(store);

      const retDoc = store.createDocument({
        kind: 'return',
        customerId: customer.id,
        referenceDocumentId: salesDoc.id,
        warehouseCode: wCode
      });
      store.updateDocument(retDoc.id, {
        items: [
          {
            id: 'ret-item-1',
            baseLineId: salesItemId,
            index: 1,
            productId: productA.id,
            code: productA.code,
            name: productA.name,
            unit: 'Cái',
            quantity: 10,
            price: 200000,
            basePrice: 200000,
            total: 2000000,
            lineKind: 'return'
          }
        ]
      });
      store.completeDocument(retDoc.id);

      store.deleteReturnDocument(retDoc.id);

      const newRetDoc = store.createDocument({
        kind: 'return',
        customerId: customer.id,
        referenceDocumentId: salesDoc.id,
        warehouseCode: wCode
      });
      store.updateDocument(newRetDoc.id, {
        items: [
          {
            id: 'ret-item-new',
            baseLineId: salesItemId,
            index: 1,
            productId: productA.id,
            code: productA.code,
            name: productA.name,
            unit: 'Cái',
            quantity: 10,
            price: 200000,
            basePrice: 200000,
            total: 2000000,
            lineKind: 'return'
          }
        ]
      });
      const completedNew = store.completeDocument(newRetDoc.id);
      expect(completedNew.status).toBe('completed');
    });
  });

  // =========================================================================
  // SECTION E: SAFETY & GUARDS
  // =========================================================================
  describe('Section E: Safety & Guards', () => {
    it('19. Cancelled return document cannot be deleted (throws DOCUMENT_ALREADY_CANCELLED)', () => {
      const store = createTempStore();
      const doc = store.createDocument({ kind: 'return' });
      doc.status = 'cancelled';
      store.documents.set(doc.id, doc);

      expect(() => store.deleteReturnDocument(doc.id)).toThrow('DOCUMENT_ALREADY_CANCELLED');
    });

    it('20. Revised return document (adjustedById exists) cannot be deleted', () => {
      const store = createTempStore();
      const doc = store.createDocument({ kind: 'return' });
      doc.status = 'completed';
      doc.adjustedById = 'new-revision-id';
      store.documents.set(doc.id, doc);

      expect(() => store.deleteReturnDocument(doc.id)).toThrow('DOCUMENT_HAS_REVISION');
    });

    it('21. Return document with dependencies (referenced by another doc) throws DOCUMENT_HAS_DEPENDENCIES', () => {
      const store = createTempStore();
      const retDoc = store.createDocument({ kind: 'return' });
      retDoc.status = 'completed';
      store.documents.set(retDoc.id, retDoc);

      store.createDocument({
        kind: 'sales',
        referenceDocumentId: retDoc.id
      });

      expect(() => store.deleteReturnDocument(retDoc.id)).toThrow('DOCUMENT_HAS_DEPENDENCIES');
    });

    it('22. Non-return document throws NOT_RETURN_DOCUMENT', () => {
      const store = createTempStore();
      const salesDoc = store.createDocument({ kind: 'sales' });

      expect(() => store.deleteReturnDocument(salesDoc.id)).toThrow('NOT_RETURN_DOCUMENT');
    });

    it('23. Insufficient stock pre-check (allowNegativeStock=false) throws INSUFFICIENT_STOCK_FOR_REVERSAL without partial mutation', () => {
      const store = createTempStore();
      store.settings = { ...store.settings, allowNegativeStock: false };
      const { customer, productA, salesDoc, salesItemId, wCode } = setupCustomerAndSales(store, { initialStock: 20 });

      const retDoc = store.createDocument({
        kind: 'return',
        customerId: customer.id,
        referenceDocumentId: salesDoc.id,
        warehouseCode: wCode
      });
      store.updateDocument(retDoc.id, {
        items: [
          {
            id: 'item-1',
            baseLineId: salesItemId,
            index: 1,
            productId: productA.id,
            code: productA.code,
            name: productA.name,
            unit: 'Cái',
            quantity: 5,
            price: 200000,
            basePrice: 200000,
            total: 1000000,
            lineKind: 'return'
          }
        ]
      });
      store.completeDocument(retDoc.id);

      const stockKeyA = store.getSnapshotKey(productA.id, wCode);
      expect(store.inventorySnapshots.get(stockKeyA).stockOnHand).toBe(15);

      const snap = store.inventorySnapshots.get(stockKeyA);
      store.inventorySnapshots.set(stockKeyA, { ...snap, stockOnHand: 2 });
      store.products = store.products.map((p) => (p.id === productA.id ? { ...p, stockOnHand: 2 } : p));

      expect(() => store.deleteReturnDocument(retDoc.id)).toThrow('INSUFFICIENT_STOCK_FOR_REVERSAL');

      expect(store.inventorySnapshots.get(stockKeyA).stockOnHand).toBe(2);
      expect(store.documents.has(retDoc.id)).toBe(true);
    });

    it('24. Persist failure rolls back all state cleanly', () => {
      const store = createTempStore();
      const { customer, productA, salesDoc, salesItemId, wCode } = setupCustomerAndSales(store);

      const retDoc = store.createDocument({
        kind: 'return',
        customerId: customer.id,
        referenceDocumentId: salesDoc.id,
        warehouseCode: wCode
      });
      store.updateDocument(retDoc.id, {
        items: [
          {
            id: 'item-1',
            baseLineId: salesItemId,
            index: 1,
            productId: productA.id,
            code: productA.code,
            name: productA.name,
            unit: 'Cái',
            quantity: 2,
            price: 200000,
            basePrice: 200000,
            total: 400000,
            lineKind: 'return'
          }
        ]
      });
      store.completeDocument(retDoc.id);

      const stockKeyA = store.getSnapshotKey(productA.id, wCode);
      const stockBefore = store.inventorySnapshots.get(stockKeyA).stockOnHand;

      const originalPersist = store.persist;
      store.persist = () => {
        throw new Error('SIMULATED_PERSIST_DISK_FAILURE');
      };

      expect(() => store.deleteReturnDocument(retDoc.id)).toThrow('SIMULATED_PERSIST_DISK_FAILURE');

      expect(store.inventorySnapshots.get(stockKeyA).stockOnHand).toBe(stockBefore);
      expect(store.documents.has(retDoc.id)).toBe(true);

      store.persist = originalPersist;
    });

    it('25. Double-delete throws DOCUMENT_NOT_FOUND on second call and API returns 404', async () => {
      const { baseUrl, store } = await startTestServer();
      const draft = store.createDocument({ kind: 'return' });

      const res1 = await fetch(`${baseUrl}/api/pos/documents/${draft.id}`, { method: 'DELETE' });
      expect(res1.status).toBe(200);

      const res2 = await fetch(`${baseUrl}/api/pos/documents/${draft.id}`, { method: 'DELETE' });
      expect(res2.status).toBe(404);
      const data2 = await res2.json();
      expect(data2.error).toBe('DOCUMENT_NOT_FOUND');
    });
  });

  // =========================================================================
  // SECTION F: REGRESSION & ISOLATION
  // =========================================================================
  describe('Section F: Regression & Isolation', () => {
    it('26. Deleted return document cannot be fetched via API (404)', async () => {
      const { baseUrl, store } = await startTestServer();
      const draft = store.createDocument({ kind: 'return' });
      const id = draft.id;

      await fetch(`${baseUrl}/api/pos/documents/${id}`, { method: 'DELETE' });

      const getRes = await fetch(`${baseUrl}/api/pos/documents/${id}`);
      expect(getRes.status).toBe(404);
    });

    it('27. Unrelated documents remain completely unaffected by return delete', () => {
      const store = createTempStore();
      const { customer, productA, salesDoc, salesItemId, wCode } = setupCustomerAndSales(store);

      const customer2 = store.createCustomer({
        code: `KH_OTHER_${Date.now()}`,
        name: 'Khách Hàng Khác',
        phone: '0999888777'
      });
      const salesDoc2 = store.createDocument({
        kind: 'sales',
        customerId: customer2.id,
        warehouseCode: wCode
      });
      store.updateDocument(salesDoc2.id, {
        items: [
          {
            id: 'item-2',
            index: 1,
            productId: productA.id,
            code: productA.code,
            name: productA.name,
            unit: 'Cái',
            quantity: 3,
            price: 200000,
            basePrice: 200000,
            total: 600000
          }
        ]
      });
      store.completeDocument(salesDoc2.id);

      const retDoc = store.createDocument({
        kind: 'return',
        customerId: customer.id,
        referenceDocumentId: salesDoc.id,
        warehouseCode: wCode
      });
      store.updateDocument(retDoc.id, {
        items: [
          {
            id: 'ret-1',
            baseLineId: salesItemId,
            index: 1,
            productId: productA.id,
            code: productA.code,
            name: productA.name,
            unit: 'Cái',
            quantity: 1,
            price: 200000,
            basePrice: 200000,
            total: 200000,
            lineKind: 'return'
          }
        ]
      });
      store.completeDocument(retDoc.id);

      store.deleteReturnDocument(retDoc.id);
      expect(store.documents.has(salesDoc2.id)).toBe(true);
    });

    it('28. Unrelated customer debt ledger remains completely identical', () => {
      const store = createTempStore();
      const { customer, productA, salesDoc, salesItemId, wCode } = setupCustomerAndSales(store);

      const customer2 = store.createCustomer({
        code: `KH_OTHER_${Date.now()}`,
        name: 'Khách Hàng Khác',
        phone: '0999888777'
      });
      const salesDoc2 = store.createDocument({
        kind: 'sales',
        customerId: customer2.id,
        warehouseCode: wCode
      });
      store.updateDocument(salesDoc2.id, {
        items: [
          {
            id: 'item-2',
            index: 1,
            productId: productA.id,
            code: productA.code,
            name: productA.name,
            unit: 'Cái',
            quantity: 3,
            price: 200000,
            basePrice: 200000,
            total: 600000
          }
        ]
      });
      store.completeDocument(salesDoc2.id);

      const retDoc = store.createDocument({
        kind: 'return',
        customerId: customer.id,
        referenceDocumentId: salesDoc.id,
        warehouseCode: wCode
      });
      store.updateDocument(retDoc.id, {
        items: [
          {
            id: 'ret-1',
            baseLineId: salesItemId,
            index: 1,
            productId: productA.id,
            code: productA.code,
            name: productA.name,
            unit: 'Cái',
            quantity: 1,
            price: 200000,
            basePrice: 200000,
            total: 200000,
            lineKind: 'return'
          }
        ]
      });
      store.completeDocument(retDoc.id);

      const customer2DebtBefore = store.getCustomerDebtLedger(customer2.id);
      store.deleteReturnDocument(retDoc.id);
      expect(store.getCustomerDebtLedger(customer2.id)).toEqual(customer2DebtBefore);
    });

    it('29. Monotonic sequence: sequence never decreases after deletion', () => {
      const store = createTempStore();
      const ret1 = store.createDocument({ kind: 'return' });
      const num1 = parseInt(ret1.code.match(/\d+/)[0], 10);

      store.deleteReturnDocument(ret1.id);

      const ret2 = store.createDocument({ kind: 'return' });
      const num2 = parseInt(ret2.code.match(/\d+/)[0], 10);

      expect(num2).toBeGreaterThan(num1);
    });

    it('30. Frontend api.deleteReturnDocument works in mock mode', async () => {
      const draft = await api.createPosDocument({ kind: 'return' });
      const res = await api.deleteReturnDocument(draft.id);
      expect(res.success).toBe(true);
      await expect(api.deleteReturnDocument('non-existent-return-id')).rejects.toThrow('DOCUMENT_NOT_FOUND');
    });
  });

  // =========================================================================
  // SECTION G: CRITICAL STATE EQUIVALENCE TEST (Baseline vs Post-Delete)
  // =========================================================================
  describe('Section G: Critical State Equivalence Test', () => {
    it('CRITICAL: State after deleting completed return is 100% equivalent to baseline state before return', () => {
      const store = createTempStore();
      const { customer, productA, productB, salesDoc, salesItemId, wCode } = setupCustomerAndSales(store, {
        customerDebt: 1000000, // 1M debt remains on sales invoice
        initialStock: 100
      });

      // 1. CAPTURE COMPLETE BASELINE (B0)
      const baselineStockA = store.inventorySnapshots.get(store.getSnapshotKey(productA.id, wCode)).stockOnHand;
      const baselineStockB = store.inventorySnapshots.get(store.getSnapshotKey(productB.id, wCode)).stockOnHand;
      const baselineMovementsCount = store.inventoryMovements.length;
      const baselineDebtEntriesCount = store.customerDebtEntries.length;
      const baselineDebtLedger = JSON.parse(JSON.stringify(store.getCustomerDebtLedger(customer.id)));
      const baselineCashbookEntries = JSON.parse(JSON.stringify(store.getCashbookEntries()));
      const baselineReturnableQtyA = store.getReturnedQuantitiesByReference(salesDoc.id).get(salesItemId) || 0;
      const baselineDocumentsCount = store.documents.size;

      // 2. CREATE AND COMPLETE RETURN + EXCHANGE
      const returnDoc = store.createDocument({
        kind: 'return',
        customerId: customer.id,
        referenceDocumentId: salesDoc.id,
        warehouseCode: wCode
      });
      store.updateDocument(returnDoc.id, {
        items: [
          {
            id: 'ret-item',
            baseLineId: salesItemId,
            index: 1,
            productId: productA.id,
            code: productA.code,
            name: productA.name,
            unit: 'Cái',
            quantity: 3,
            price: 200000,
            basePrice: 200000,
            total: 600000,
            lineKind: 'return'
          },
          {
            id: 'ex-item',
            index: 2,
            productId: productB.id,
            code: productB.code,
            name: productB.name,
            unit: 'Cái',
            quantity: 2,
            price: 150000,
            basePrice: 150000,
            total: 300000,
            lineKind: 'exchange'
          }
        ],
        allocationMode: 'debt_offset',
        debtOffsetAmount: 300000,
        refundAmount: 0,
        paidAmount: 0 // Net difference 300,000đ offsets customer debt
      });
      store.completeDocument(returnDoc.id);

      // Verify that state HAS changed from baseline
      expect(store.documents.size).toBe(baselineDocumentsCount + 1);
      expect(store.inventoryMovements.length).toBe(baselineMovementsCount + 2);
      expect(store.customerDebtEntries.length).toBe(baselineDebtEntriesCount + 1);
      expect(store.getReturnedQuantitiesByReference(salesDoc.id).get(salesItemId)).toBe(3);

      // 3. EXECUTE DELETE RETURN DOCUMENT
      const deleteResult = store.deleteReturnDocument(returnDoc.id);
      expect(deleteResult.success).toBe(true);

      // 4. VERIFY 100% EQUIVALENCE WITH BASELINE B0
      // Dim 1: Product A stock matches baseline
      expect(store.inventorySnapshots.get(store.getSnapshotKey(productA.id, wCode)).stockOnHand).toBe(baselineStockA);
      // Dim 2: Product B stock matches baseline
      expect(store.inventorySnapshots.get(store.getSnapshotKey(productB.id, wCode)).stockOnHand).toBe(baselineStockB);
      // Dim 3: Inventory movements count and contents match baseline
      expect(store.inventoryMovements.length).toBe(baselineMovementsCount);
      expect(store.inventoryMovements.some((m) => m.documentId === returnDoc.id)).toBe(false);
      // Dim 4: Customer debt entries count matches baseline
      expect(store.customerDebtEntries.length).toBe(baselineDebtEntriesCount);
      // Dim 5: Customer debt ledger matches baseline exactly
      expect(store.getCustomerDebtLedger(customer.id)).toEqual(baselineDebtLedger);
      // Dim 6: Cashbook entries match baseline
      expect(store.getCashbookEntries()).toEqual(baselineCashbookEntries);
      // Dim 7: Source invoice returnable quantities match baseline
      expect(store.getReturnedQuantitiesByReference(salesDoc.id).get(salesItemId) || 0).toBe(baselineReturnableQtyA);
      // Dim 8: Documents count matches baseline
      expect(store.documents.size).toBe(baselineDocumentsCount);
      // Dim 9: No orphan records remain in any collection
      expect(store.documents.has(returnDoc.id)).toBe(false);
    });
  });

  // =========================================================================
  // SECTION H: ORDER RETURNS PAGE UI INTEGRATION
  // =========================================================================
  describe('Section H: OrderReturnsPage UI Integration', () => {
    const mockReturnRow = {
      id: 'ret-row-1',
      code: 'TH000101',
      createdAt: '2026-09-08T10:00:00.000Z',
      customerCode: 'KH01',
      customerName: 'Nguyễn Văn Test',
      customerId: 'cust-1',
      staff: 'Admin',
      referenceDocumentCode: 'HD000001',
      referenceDocumentId: 'sales-1',
      returnValue: 500000,
      exchangeValue: 200000,
      total: 300000,
      paidAmount: 300000,
      status: 'Hoàn thành',
      rawStatus: 'completed'
    };

    it('31. Renders red [Xóa] button for completed return when row is expanded', () => {
      render(
        <OrderReturnsPage
          returns={[mockReturnRow]}
          onOpenReturnInvoiceModal={vi.fn()}
          onDeleteReturn={vi.fn()}
        />
      );

      fireEvent.click(screen.getByText('TH000101'));

      const deleteBtn = screen.getByRole('button', { name: /^Xóa$/i });
      expect(deleteBtn).toBeInTheDocument();
      expect(deleteBtn.className).toMatch(/red/);
    });

    it('32. Renders disabled [Xóa] button with tooltip if completed return has revision', () => {
      const rowWithRevision = { ...mockReturnRow, id: 'rev-row-1', code: 'TH000102', adjustedById: 'rev-2' };
      render(
        <OrderReturnsPage
          returns={[rowWithRevision]}
          onOpenReturnInvoiceModal={vi.fn()}
          onDeleteReturn={vi.fn()}
        />
      );

      fireEvent.click(screen.getByText('TH000102'));
      const deleteBtn = screen.getByRole('button', { name: /^Xóa$/i });
      expect(deleteBtn).toBeInTheDocument();
      expect(deleteBtn).toBeDisabled();
      expect(deleteBtn).toHaveAttribute('title', 'Phiếu trả đã được điều chỉnh, không thể xóa trực tiếp');
    });

    it('33. Clicking [Xóa] opens confirmation modal with details', () => {
      render(
        <OrderReturnsPage
          returns={[mockReturnRow]}
          onOpenReturnInvoiceModal={vi.fn()}
          onDeleteReturn={vi.fn()}
        />
      );

      fireEvent.click(screen.getByText('TH000101'));
      fireEvent.click(screen.getByRole('button', { name: /^Xóa$/i }));

      expect(screen.getByText(/Xác nhận xóa phiếu trả hàng/i)).toBeInTheDocument();
      expect(screen.getAllByText('TH000101').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText(/Nguyễn Văn Test/).length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText(/Hoàn tác tồn kho/i)).toBeInTheDocument();
    });

    it('34. Clicking "Hủy" in confirmation modal closes modal without deleting', () => {
      const onDelete = vi.fn();
      render(
        <OrderReturnsPage
          returns={[mockReturnRow]}
          onOpenReturnInvoiceModal={vi.fn()}
          onDeleteReturn={onDelete}
        />
      );

      fireEvent.click(screen.getByText('TH000101'));
      fireEvent.click(screen.getByRole('button', { name: /^Xóa$/i }));
      expect(screen.getByText(/Xác nhận xóa phiếu trả hàng/i)).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /^Hủy$/i }));
      expect(screen.queryByText(/Xác nhận xóa phiếu trả hàng/i)).not.toBeInTheDocument();
      expect(onDelete).not.toHaveBeenCalled();
    });

    it('35. Confirming delete calls onDeleteReturn and disables button to guard against double-clicks', async () => {
      let resolveDelete;
      const deletePromise = new Promise((resolve) => {
        resolveDelete = resolve;
      });
      const onDelete = vi.fn().mockImplementation(() => deletePromise);

      render(
        <OrderReturnsPage
          returns={[mockReturnRow]}
          onOpenReturnInvoiceModal={vi.fn()}
          onDeleteReturn={onDelete}
        />
      );

      fireEvent.click(screen.getByText('TH000101'));
      fireEvent.click(screen.getByRole('button', { name: /^Xóa$/i }));

      const modal = screen.getByText(/Xác nhận xóa phiếu trả hàng/i).closest('.fixed') || document.body;
      const confirmBtn = within(modal).getByRole('button', { name: /Xóa phiếu trả hàng/i });
      fireEvent.click(confirmBtn);

      expect(onDelete).toHaveBeenCalledWith(mockReturnRow);
      expect(confirmBtn).toBeDisabled();

      resolveDelete();
      await waitFor(() => {
        expect(screen.queryByText(/Xác nhận xóa phiếu trả hàng/i)).not.toBeInTheDocument();
      });
    });

    it('36. Draft return slip shows [Mở / Sửa phiếu] and enabled [Xóa], but NOT [In]', () => {
      const draftRow = {
        ...mockReturnRow,
        id: 'draft-row-1',
        code: 'TH_DRAFT_01',
        rawStatus: 'draft',
        status: 'Phiếu tạm'
      };
      render(
        <OrderReturnsPage
          returns={[draftRow]}
          onOpenReturnInvoiceModal={vi.fn()}
          onOpenEditReturnModal={vi.fn()}
          onPrintReturn={vi.fn()}
          onDeleteReturn={vi.fn()}
        />
      );

      fireEvent.click(screen.getByText('TH_DRAFT_01'));
      expect(screen.getByRole('button', { name: /Mở \/ Sửa phiếu/i })).toBeInTheDocument();
      const deleteBtn = screen.getByRole('button', { name: /^Xóa$/i });
      expect(deleteBtn).toBeInTheDocument();
      expect(deleteBtn).not.toBeDisabled();
      expect(screen.queryByRole('button', { name: /^In$/ })).not.toBeInTheDocument();
    });

    it('37. Cancelled return slip does NOT show [Xóa] button', () => {
      const cancelledRow = {
        ...mockReturnRow,
        id: 'cancelled-row-1',
        code: 'TH_CANCEL_01',
        rawStatus: 'cancelled',
        status: 'Đã hủy'
      };
      render(
        <OrderReturnsPage
          returns={[cancelledRow]}
          onOpenReturnInvoiceModal={vi.fn()}
          onOpenEditReturnModal={vi.fn()}
          onPrintReturn={vi.fn()}
          onDeleteReturn={vi.fn()}
        />
      );

      // Check 'Đã hủy' in filter sidebar to show cancelled slips
      fireEvent.click(screen.getByText('Đã hủy'));

      fireEvent.click(screen.getByText('TH_CANCEL_01'));
      expect(screen.queryByRole('button', { name: /^Xóa$/i })).not.toBeInTheDocument();
    });

    it('38. Return slip referenced as revision by another document shows disabled [Xóa] with tooltip', () => {
      const originalRow = {
        ...mockReturnRow,
        id: 'orig-row-1',
        code: 'TH_ORIG_01',
        adjustedById: 'rev-row-2'
      };
      const revisionRow = {
        ...mockReturnRow,
        id: 'rev-row-2',
        code: 'TH_REV_02',
        revisionOfId: 'orig-row-1'
      };
      render(
        <OrderReturnsPage
          returns={[originalRow, revisionRow]}
          onOpenReturnInvoiceModal={vi.fn()}
          onDeleteReturn={vi.fn()}
        />
      );

      // Expand original row -> adjustedById makes it disabled
      fireEvent.click(screen.getByText('TH_ORIG_01'));
      const origDeleteBtn = screen.getByRole('button', { name: /^Xóa$/i });
      expect(origDeleteBtn).toBeDisabled();
      expect(origDeleteBtn).toHaveAttribute('title', 'Phiếu trả đã được điều chỉnh, không thể xóa trực tiếp');

      // Expand revision row -> orig-row-1 adjustedById points to rev-row-2, so revision is also disabled
      fireEvent.click(screen.getByText('TH_REV_02'));
      const allDeleteBtns = screen.getAllByRole('button', { name: /^Xóa$/i });
      const revDeleteBtn = allDeleteBtns[allDeleteBtns.length - 1];
      expect(revDeleteBtn).toBeDisabled();
      expect(revDeleteBtn).toHaveAttribute('title', 'Phiếu trả đã được điều chỉnh, không thể xóa trực tiếp');
    });
  });
});
