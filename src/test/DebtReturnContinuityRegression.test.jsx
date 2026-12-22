import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { PosDocumentsStore } from '../server/store/posDocuments.js';
import { DEFAULT_WAREHOUSE_CODE } from '../server/store/inventoryRuntime.js';
import { createPosApiHandler } from '../server/routes/posApi.js';
import { OrderInvoicesPage } from '../pages/OrderInvoicesPage.tsx';
import { CustomersPage } from '../pages/CustomersPage.tsx';
import { CustomerInlinePanel } from '../components/sales/CustomerInlinePanel.tsx';
import * as api from '../lib/api';

function createTestStore(options = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'ezisale-debt-test-'));
  const runtimeFilePath = join(dir, 'pos-runtime.json');
  const store = new PosDocumentsStore({ runtimeFilePath, ...options });
  store.persist = vi.fn();
  return store;
}

describe('Debt & Return Continuity Regression Tests', () => {
  describe('1. Historical Debt Calculation (Signed Delta without intermediate clamping)', () => {
    it('preserves return_reduction across invoice revision reversal chains', () => {
      const store = createTestStore();
      const customerId = 'cust-test-01';
      
      const debtEntries = [
        {
          id: 'e1',
          customerId,
          documentId: 'sales-1',
          entryType: 'sales_debt',
          amount: 42963600,
          createdAt: '2026-05-01T10:00:00Z'
        },
        {
          id: 'e2',
          customerId,
          documentId: 'sales-1',
          entryType: 'debt_payment',
          amount: 42963600,
          createdAt: '2026-05-01T11:00:00Z'
        },
        {
          id: 'e3',
          customerId,
          documentId: 'sales-rev-4',
          entryType: 'sales_debt',
          amount: 43554200,
          createdAt: '2026-05-02T10:00:00Z'
        },
        {
          id: 'e4',
          customerId,
          documentId: 'return-600',
          entryType: 'return_reduction',
          amount: 26502800,
          createdAt: '2026-05-03T10:00:00Z'
        },
        {
          id: 'e5',
          customerId,
          documentId: 'rev-reversal-4',
          entryType: 'return_reduction',
          amount: 43554200,
          createdAt: '2026-05-04T09:00:00Z'
        },
        {
          id: 'e6',
          customerId,
          documentId: 'sales-rev-5',
          entryType: 'sales_debt',
          amount: 41021600,
          createdAt: '2026-05-04T10:00:00Z'
        }
      ];

      store.customerDebtEntries = debtEntries;

      // Target document: return-603
      const targetDocument = {
        id: 'return-603',
        code: 'TH_TAM_603',
        customerId,
        customer: { id: customerId }
      };

      const debtBefore = store.getCustomerReceivableDebtBeforeDocument(targetDocument);
      expect(debtBefore).toBe(14518800);
    });

    it('clamps to zero only at the final balance if total reductions exceed total debts', () => {
      const store = createTestStore();
      const customerId = 'cust-negative-test';

      store.customerDebtEntries = [
        {
          id: 'e1',
          customerId,
          documentId: 'sales-1',
          entryType: 'sales_debt',
          amount: 10000000,
          createdAt: '2026-05-01T10:00:00Z'
        },
        {
          id: 'e2',
          customerId,
          documentId: 'return-1',
          entryType: 'return_reduction',
          amount: 15000000,
          createdAt: '2026-05-02T10:00:00Z'
        }
      ];

      const doc = {
        id: 'sales-2',
        customerId,
        customer: { id: customerId }
      };

      const debtBefore = store.getCustomerReceivableDebtBeforeDocument(doc);
      expect(debtBefore).toBe(0);
    });

    it('correctly calculates previousBalance and remainingAmount in getPaymentReceiptPrintDetail without intermediate clamping', () => {
      const store = createTestStore();
      const customerId = 'cust-receipt-test';
      store.customers = [{ id: customerId, name: 'Khách Test' }];

      const receiptId = 'receipt-01';
      store.customerDebtEntries = [
        {
          id: 'e1',
          customerId,
          entryType: 'sales_debt',
          amount: 20000000,
          createdAt: '2026-05-01T10:00:00Z'
        },
        {
          id: 'e2',
          customerId,
          entryType: 'return_reduction',
          amount: 25000000,
          createdAt: '2026-05-02T10:00:00Z'
        },
        {
          id: 'e3',
          customerId,
          entryType: 'sales_debt',
          amount: 10000000,
          createdAt: '2026-05-03T10:00:00Z'
        },
        {
          id: receiptId,
          customerId,
          documentCode: 'PT000001',
          entryType: 'debt_payment',
          amount: 3000000,
          createdAt: '2026-05-04T10:00:00Z'
        }
      ];

      // Signed delta before receipt: 20M - 25M + 10M = 5M
      // Receipt paid: 3M
      // Remaining debt: 2M
      const detail = store.getPaymentReceiptPrintDetail(receiptId);
      expect(detail).not.toBeNull();
      expect(detail.previousBalance).toBe(5000000);
      expect(detail.remainingAmount).toBe(2000000);
    });
  });

  describe('2. Automated Return Reversal on Sales Invoice Revision', () => {
    let store;
    beforeEach(() => {
      store = createTestStore();
      store.products = [
        { id: 'p1', code: 'SP1', name: 'Product 1', stockOnHand: 100, price: 100000 },
        { id: 'p2', code: 'SP2', name: 'Product 2', stockOnHand: 50, price: 50000 }
      ];
      store.customers = [
        { id: 'c1', code: 'KH1', name: 'Customer 1' },
        { id: 'c2', code: 'KH2', name: 'Customer 2' }
      ];
      store.ensureDefaultSnapshots();
    });

    it('sale -> return -> revise: reverses return movements/status and creates revision', () => {
      const sale = {
        id: 'sales-test-1',
        code: 'HD000001',
        kind: 'sales',
        status: 'completed',
        warehouseCode: DEFAULT_WAREHOUSE_CODE,
        customer: { id: 'c1', name: 'Customer 1' },
        items: [{ id: 'i1', productId: 'p1', quantity: 5, price: 100000, total: 500000 }],
        paidAmount: 0,
        debtAmount: 500000
      };
      store.documents.set(sale.id, sale);
      store.applyMovementToSnapshot({ productId: 'p1', kind: 'sales-issue', quantity: 5, warehouseCode: DEFAULT_WAREHOUSE_CODE });
      expect(store.products.find(p => p.id === 'p1').stockOnHand).toBe(95);

      const returnDoc = {
        id: 'return-test-1',
        code: 'TH000001',
        kind: 'return',
        status: 'completed',
        referenceDocumentId: 'sales-test-1',
        warehouseCode: DEFAULT_WAREHOUSE_CODE,
        customer: { id: 'c1', name: 'Customer 1' },
        items: [{ id: 'ri1', productId: 'p1', quantity: 2, price: 100000, total: 200000 }],
        debtOffsetAmount: 200000
      };
      store.documents.set(returnDoc.id, returnDoc);
      store.applyMovementToSnapshot({ productId: 'p1', kind: 'sales-return', quantity: 2, warehouseCode: DEFAULT_WAREHOUSE_CODE });
      expect(store.products.find(p => p.id === 'p1').stockOnHand).toBe(97);

      const revised = store.reviseDocument('sales-test-1', {
        items: [{ id: 'i1', productId: 'p1', quantity: 4, price: 100000, total: 400000 }],
        paidAmount: 0
      });

      expect(revised.status).toBe('completed');
      expect(store.getById('return-test-1').status).toBe('cancelled');
      // Stock: 100 initially - 4 sold = 96
      expect(store.products.find(p => p.id === 'p1').stockOnHand).toBe(96);
      // Returnable items on revised invoice: 0 returned so far
      const returnedOnRevised = store.getReturnedQuantitiesByReference(revised.id);
      expect(returnedOnRevised.size).toBe(0);
    });

    it('sale -> multiple returns -> revise: reverses multiple returns in newest-first order', () => {
      const sale = {
        id: 'sales-multi',
        code: 'HD_MULTI',
        kind: 'sales',
        status: 'completed',
        warehouseCode: DEFAULT_WAREHOUSE_CODE,
        customer: { id: 'c1', name: 'Customer 1' },
        items: [{ id: 'i1', productId: 'p1', quantity: 10, price: 100000, total: 1000000 }],
        paidAmount: 0
      };
      store.documents.set(sale.id, sale);
      store.applyMovementToSnapshot({ productId: 'p1', kind: 'sales-issue', quantity: 10, warehouseCode: DEFAULT_WAREHOUSE_CODE });

      const ret1 = {
        id: 'r1',
        code: 'TH1',
        kind: 'return',
        status: 'completed',
        referenceDocumentId: 'sales-multi',
        warehouseCode: DEFAULT_WAREHOUSE_CODE,
        customer: { id: 'c1', name: 'Customer 1' },
        items: [{ id: 'ri1', productId: 'p1', quantity: 2, price: 100000, total: 200000 }],
        debtOffsetAmount: 200000,
        completedAt: '2026-05-02T10:00:00Z'
      };
      const ret2 = {
        id: 'r2',
        code: 'TH2',
        kind: 'return',
        status: 'completed',
        referenceDocumentId: 'sales-multi',
        warehouseCode: DEFAULT_WAREHOUSE_CODE,
        customer: { id: 'c1', name: 'Customer 1' },
        items: [{ id: 'ri2', productId: 'p1', quantity: 3, price: 100000, total: 300000 }],
        debtOffsetAmount: 300000,
        completedAt: '2026-05-02T11:00:00Z'
      };
      store.documents.set(ret1.id, ret1);
      store.documents.set(ret2.id, ret2);
      store.applyMovementToSnapshot({ productId: 'p1', kind: 'sales-return', quantity: 5, warehouseCode: DEFAULT_WAREHOUSE_CODE });

      const lineage = store.getCompletedReturnsForLineage('sales-multi');
      expect(lineage[0].id).toBe('r2');
      expect(lineage[1].id).toBe('r1');

      const revised = store.reviseDocument('sales-multi', {
        items: [{ id: 'i1', productId: 'p1', quantity: 8, price: 100000, total: 800000 }],
        paidAmount: 0
      });

      expect(revised.status).toBe('completed');
      expect(store.getById('r1').status).toBe('cancelled');
      expect(store.getById('r2').status).toBe('cancelled');
      expect(store.products.find(p => p.id === 'p1').stockOnHand).toBe(92);
    });

    it('revision lineage -> multiple returns: reverses returns attached to ancestors or previous revisions', () => {
      const root = {
        id: 's_root',
        code: 'HD_ROOT',
        kind: 'sales',
        status: 'completed',
        adjustedById: 's_rev1',
        warehouseCode: DEFAULT_WAREHOUSE_CODE,
        customer: { id: 'c1', name: 'Customer 1' },
        items: [{ id: 'i1', productId: 'p1', quantity: 10, price: 100000, total: 1000000 }]
      };
      const rev1 = {
        id: 's_rev1',
        code: 'HD_ROOT-DC1',
        kind: 'sales',
        status: 'completed',
        revisionOfId: 's_root',
        warehouseCode: DEFAULT_WAREHOUSE_CODE,
        customer: { id: 'c1', name: 'Customer 1' },
        items: [{ id: 'i1', productId: 'p1', quantity: 8, price: 100000, total: 800000 }]
      };
      store.documents.set(root.id, root);
      store.documents.set(rev1.id, rev1);

      const ret1 = {
        id: 'r_root',
        code: 'TH_ROOT',
        kind: 'return',
        status: 'completed',
        referenceDocumentId: 's_root',
        warehouseCode: DEFAULT_WAREHOUSE_CODE,
        customer: { id: 'c1', name: 'Customer 1' },
        items: [{ id: 'ri1', productId: 'p1', quantity: 1, price: 100000, total: 100000 }],
        debtOffsetAmount: 100000,
        completedAt: '2026-05-01T12:00:00Z'
      };
      const ret2 = {
        id: 'r_rev1',
        code: 'TH_REV1',
        kind: 'return',
        status: 'completed',
        referenceDocumentId: 's_rev1',
        warehouseCode: DEFAULT_WAREHOUSE_CODE,
        customer: { id: 'c1', name: 'Customer 1' },
        items: [{ id: 'ri2', productId: 'p1', quantity: 2, price: 100000, total: 200000 }],
        debtOffsetAmount: 200000,
        completedAt: '2026-05-02T12:00:00Z'
      };
      store.documents.set(ret1.id, ret1);
      store.documents.set(ret2.id, ret2);

      const lineageReturns = store.getCompletedReturnsForLineage('s_rev1');
      expect(lineageReturns.length).toBe(2);

      store.reviseDocument('s_rev1', {
        items: [{ id: 'i1', productId: 'p1', quantity: 6, price: 100000, total: 600000 }]
      });

      expect(store.getById('r_root').status).toBe('cancelled');
      expect(store.getById('r_rev1').status).toBe('cancelled');
    });

    it('transaction failure -> rollback toàn bộ: restores returns, inventory, and debt on revision error', () => {
      const sale = {
        id: 's_fail',
        code: 'HD_FAIL',
        kind: 'sales',
        status: 'completed',
        warehouseCode: DEFAULT_WAREHOUSE_CODE,
        customer: { id: 'c1', name: 'Customer 1' },
        items: [{ id: 'i1', productId: 'p1', quantity: 5, price: 100000, total: 500000 }],
        paidAmount: 0
      };
      const ret = {
        id: 'r_fail',
        code: 'TH_FAIL',
        kind: 'return',
        status: 'completed',
        referenceDocumentId: 's_fail',
        warehouseCode: DEFAULT_WAREHOUSE_CODE,
        customer: { id: 'c1', name: 'Customer 1' },
        items: [{ id: 'ri1', productId: 'p1', quantity: 2, price: 100000, total: 200000 }],
        debtOffsetAmount: 200000
      };
      store.documents.set(sale.id, sale);
      store.documents.set(ret.id, ret);

      const stockBefore = store.products.find(p => p.id === 'p1').stockOnHand;
      const debtEntriesCount = store.customerDebtEntries.length;

      expect(() => {
        store.reviseDocument('s_fail', {
          items: [{ productId: 'non-existent-product', quantity: 1, price: 100000, total: 100000 }]
        });
      }).toThrow();

      expect(store.getById('r_fail').status).toBe('completed');
      expect(store.products.find(p => p.id === 'p1').stockOnHand).toBe(stockBefore);
      expect(store.customerDebtEntries.length).toBe(debtEntriesCount);
      expect(store.getById('s_fail').status).toBe('completed');
    });

    it('allows revising a sales invoice with no completed returns directly', () => {
      const sale = {
        id: 's_no_return',
        code: 'HD_NORMAL',
        kind: 'sales',
        status: 'completed',
        warehouseCode: DEFAULT_WAREHOUSE_CODE,
        customer: { id: 'c1', name: 'Customer 1' },
        items: [{ id: 'i1', productId: 'p1', quantity: 5, price: 100000, total: 500000 }],
        paidAmount: 500000
      };
      store.documents.set(sale.id, sale);

      expect(store.hasCompletedReturnForDocument('s_no_return')).toBe(false);
      const revised = store.reviseDocument('s_no_return', { note: 'Revised normally' });
      expect(revised).toBeDefined();
      expect(revised.revisionOfId).toBe('s_no_return');
    });
  });

  describe('3. Automated Return Reversal on Sales Invoice Cancellation', () => {
    let store;
    beforeEach(() => {
      store = createTestStore();
      store.products = [
        { id: 'p1', code: 'SP1', name: 'Product 1', stockOnHand: 100, price: 100000 },
        { id: 'p2', code: 'SP2', name: 'Product 2', stockOnHand: 50, price: 50000 }
      ];
      store.customers = [
        { id: 'c1', code: 'KH1', name: 'Customer 1' },
        { id: 'c2', code: 'KH2', name: 'Customer 2' }
      ];
      store.ensureDefaultSnapshots();
    });

    it('sale -> return -> cancel: reverses returns and cancels sales invoice without double reversal', () => {
      const sale = {
        id: 's_cancel',
        code: 'HD_CANCEL',
        kind: 'sales',
        status: 'completed',
        warehouseCode: DEFAULT_WAREHOUSE_CODE,
        customer: { id: 'c1', name: 'Customer 1' },
        items: [{ id: 'i1', productId: 'p1', quantity: 5, price: 100000, total: 500000 }],
        paidAmount: 100000,
        debtAmount: 400000
      };
      store.documents.set(sale.id, sale);
      store.customerDebtEntries.push({
        id: 'd1', customerId: 'c1', documentId: 's_cancel', entryType: 'sales_debt', amount: 400000, createdAt: '2026-05-01T10:00:00Z'
      });
      store.applyMovementToSnapshot({ productId: 'p1', kind: 'sales-issue', quantity: 5, warehouseCode: DEFAULT_WAREHOUSE_CODE });

      const ret = {
        id: 'r_cancel',
        code: 'TH_CANCEL',
        kind: 'return',
        status: 'completed',
        referenceDocumentId: 's_cancel',
        warehouseCode: DEFAULT_WAREHOUSE_CODE,
        customer: { id: 'c1', name: 'Customer 1' },
        items: [{ id: 'ri1', productId: 'p1', quantity: 2, price: 100000, total: 200000 }],
        debtOffsetAmount: 200000
      };
      store.documents.set(ret.id, ret);
      store.customerDebtEntries.push({
        id: 'd2', customerId: 'c1', documentId: 'r_cancel', entryType: 'return_reduction', amount: 200000, createdAt: '2026-05-02T10:00:00Z'
      });
      store.applyMovementToSnapshot({ productId: 'p1', kind: 'sales-return', quantity: 2, warehouseCode: DEFAULT_WAREHOUSE_CODE });

      const cancelled = store.cancelPosDocument('s_cancel');
      expect(cancelled.status).toBe('cancelled');
      expect(store.getById('r_cancel').status).toBe('cancelled');
      expect(store.products.find(p => p.id === 'p1').stockOnHand).toBe(100);
      expect(store.getCustomerById('c1').debt).toBe(0);

      const refundEntry = store.cashbookEntries.find(e => e.type === 'payment' && e.amount === 100000);
      expect(refundEntry).toBeDefined();
    });

    it('sale -> multiple returns -> cancel: reverses all returns and restores inventory to 100', () => {
      const sale = {
        id: 's_multi_cancel',
        code: 'HD_MULTI_CANCEL',
        kind: 'sales',
        status: 'completed',
        warehouseCode: DEFAULT_WAREHOUSE_CODE,
        customer: { id: 'c1', name: 'Customer 1' },
        items: [{ id: 'i1', productId: 'p1', quantity: 10, price: 100000, total: 1000000 }],
        paidAmount: 0
      };
      store.documents.set(sale.id, sale);
      store.applyMovementToSnapshot({ productId: 'p1', kind: 'sales-issue', quantity: 10, warehouseCode: DEFAULT_WAREHOUSE_CODE });

      const ret1 = {
        id: 'r1',
        code: 'TH1',
        kind: 'return',
        status: 'completed',
        referenceDocumentId: 's_multi_cancel',
        warehouseCode: DEFAULT_WAREHOUSE_CODE,
        customer: { id: 'c1', name: 'Customer 1' },
        items: [{ id: 'ri1', productId: 'p1', quantity: 2, price: 100000, total: 200000 }],
        debtOffsetAmount: 200000,
        completedAt: '2026-05-02T10:00:00Z'
      };
      const ret2 = {
        id: 'r2',
        code: 'TH2',
        kind: 'return',
        status: 'completed',
        referenceDocumentId: 's_multi_cancel',
        warehouseCode: DEFAULT_WAREHOUSE_CODE,
        customer: { id: 'c1', name: 'Customer 1' },
        items: [{ id: 'ri2', productId: 'p1', quantity: 3, price: 100000, total: 300000 }],
        debtOffsetAmount: 300000,
        completedAt: '2026-05-02T11:00:00Z'
      };
      store.documents.set(ret1.id, ret1);
      store.documents.set(ret2.id, ret2);
      store.applyMovementToSnapshot({ productId: 'p1', kind: 'sales-return', quantity: 5, warehouseCode: DEFAULT_WAREHOUSE_CODE });

      store.cancelPosDocument('s_multi_cancel');
      expect(store.getById('s_multi_cancel').status).toBe('cancelled');
      expect(store.getById('r1').status).toBe('cancelled');
      expect(store.getById('r2').status).toBe('cancelled');
      expect(store.products.find(p => p.id === 'p1').stockOnHand).toBe(100);
    });

    it('transaction failure -> rollback toàn bộ on cancellation error: restores returns, inventory, and debt', () => {
      const sale = {
        id: 's_cancel_fail',
        code: 'HD_CANCEL_FAIL',
        kind: 'sales',
        status: 'completed',
        warehouseCode: DEFAULT_WAREHOUSE_CODE,
        customer: { id: 'c1', name: 'Customer 1' },
        items: [{ id: 'i1', productId: 'p1', quantity: 5, price: 100000, total: 500000 }],
        paidAmount: 100000
      };
      const ret = {
        id: 'r_cancel_fail',
        code: 'TH_CANCEL_FAIL',
        kind: 'return',
        status: 'completed',
        referenceDocumentId: 's_cancel_fail',
        warehouseCode: DEFAULT_WAREHOUSE_CODE,
        customer: { id: 'c1', name: 'Customer 1' },
        items: [{ id: 'ri1', productId: 'p1', quantity: 2, price: 100000, total: 200000 }],
        debtOffsetAmount: 200000
      };
      store.documents.set(sale.id, sale);
      store.documents.set(ret.id, ret);

      // Force an error inside cashbook creation during cancel
      vi.spyOn(store, 'createSystemCashbookEntry').mockImplementationOnce(() => {
        throw new Error('CASHBOOK_FAILURE_SIMULATED');
      });

      expect(() => {
        store.cancelPosDocument('s_cancel_fail');
      }).toThrow('CASHBOOK_FAILURE_SIMULATED');

      expect(store.persist).not.toHaveBeenCalled();
      expect(store.getById('r_cancel_fail').status).toBe('completed');
      expect(store.getById('s_cancel_fail').status).toBe('completed');
    });

    it('return có cash refund -> reverse: creates receipt cashbook entry to recover refund', () => {
      const ret = {
        id: 'r_cash_refund',
        code: 'TH_CASH_REFUND',
        kind: 'return',
        status: 'completed',
        warehouseCode: DEFAULT_WAREHOUSE_CODE,
        customer: { id: 'c1', name: 'Customer 1' },
        items: [{ id: 'ri1', productId: 'p1', quantity: 2, price: 100000, total: 200000 }],
        debtOffsetAmount: 0,
        refundAmount: 200000,
        paymentMethod: 'cash'
      };
      store.documents.set(ret.id, ret);

      store.reverseCompletedReturn(ret);
      const receipt = store.cashbookEntries.find(e => e.type === 'receipt' && e.amount === 200000);
      expect(receipt).toBeDefined();
      expect(receipt.category).toBe('Thu lai tien hoan tra hang');
    });

    it('return có extraPaidAmount -> reverse: creates payment cashbook entry to refund extra paid', () => {
      const ret = {
        id: 'r_extra_paid',
        code: 'TH_EXTRA_PAID',
        kind: 'return',
        status: 'completed',
        warehouseCode: DEFAULT_WAREHOUSE_CODE,
        customer: { id: 'c1', name: 'Customer 1' },
        items: [
          { id: 'ri1', productId: 'p1', quantity: 1, price: 100000, total: 100000, lineKind: 'return' },
          { id: 'ex1', productId: 'p2', quantity: 3, price: 50000, total: 150000, lineKind: 'exchange' }
        ],
        debtOffsetAmount: 0,
        refundAmount: 0,
        extraPaidAmount: 50000,
        paymentMethod: 'cash'
      };
      store.documents.set(ret.id, ret);

      store.reverseCompletedReturn(ret);
      const payment = store.cashbookEntries.find(e => e.type === 'payment' && e.amount === 50000);
      expect(payment).toBeDefined();
      expect(payment.category).toBe('Hoan tien doi hang');
    });

    it('return có debt reduction -> reverse: creates sales_debt to restore offset debt', () => {
      const ret = {
        id: 'r_debt_red',
        code: 'TH_DEBT_RED',
        kind: 'return',
        status: 'completed',
        warehouseCode: DEFAULT_WAREHOUSE_CODE,
        customer: { id: 'c1', name: 'Customer 1' },
        items: [{ id: 'ri1', productId: 'p1', quantity: 2, price: 100000, total: 200000 }],
        debtOffsetAmount: 200000
      };
      store.documents.set(ret.id, ret);

      store.reverseCompletedReturn(ret);
      const debtEntry = store.customerDebtEntries.find(e => e.entryType === 'sales_debt' && e.amount === 200000);
      expect(debtEntry).toBeDefined();
      expect(debtEntry.direction).toBe('increase');
    });

    it('return > debt -> reverse: reverses both debt offset and cash refund', () => {
      const ret = {
        id: 'r_split',
        code: 'TH_SPLIT',
        kind: 'return',
        status: 'completed',
        warehouseCode: DEFAULT_WAREHOUSE_CODE,
        customer: { id: 'c1', name: 'Customer 1' },
        items: [{ id: 'ri1', productId: 'p1', quantity: 5, price: 100000, total: 500000 }],
        debtOffsetAmount: 200000,
        refundAmount: 300000,
        paymentMethod: 'cash'
      };
      store.documents.set(ret.id, ret);

      store.reverseCompletedReturn(ret);
      const debtEntry = store.customerDebtEntries.find(e => e.entryType === 'sales_debt' && e.amount === 200000);
      const receipt = store.cashbookEntries.find(e => e.type === 'receipt' && e.amount === 300000);
      expect(debtEntry).toBeDefined();
      expect(receipt).toBeDefined();
    });

    it('reverse lần 2 -> không đảo lần nữa (throws DOCUMENT_ALREADY_CANCELLED)', () => {
      const ret = {
        id: 'r_twice',
        code: 'TH_TWICE',
        kind: 'return',
        status: 'completed',
        warehouseCode: DEFAULT_WAREHOUSE_CODE,
        customer: { id: 'c1', name: 'Customer 1' },
        items: [{ id: 'ri1', productId: 'p1', quantity: 2, price: 100000, total: 200000 }],
        debtOffsetAmount: 200000
      };
      store.documents.set(ret.id, ret);

      store.reverseCompletedReturn(ret);
      const countAfterFirst = store.customerDebtEntries.length;

      expect(() => {
        store.reverseCompletedReturn(ret);
      }).toThrowError('DOCUMENT_ALREADY_CANCELLED');
      expect(store.customerDebtEntries.length).toBe(countAfterFirst);
    });

    it('return của customer khác -> không bị ảnh hưởng khi hủy hóa đơn', () => {
      const saleA = {
        id: 's_A', code: 'HD_A', kind: 'sales', status: 'completed', warehouseCode: DEFAULT_WAREHOUSE_CODE,
        customer: { id: 'c1', name: 'Customer 1' },
        items: [{ id: 'i1', productId: 'p1', quantity: 5, price: 100000, total: 500000 }]
      };
      const retA = {
        id: 'r_A', code: 'TH_A', kind: 'return', status: 'completed', referenceDocumentId: 's_A', warehouseCode: DEFAULT_WAREHOUSE_CODE,
        customer: { id: 'c1', name: 'Customer 1' },
        items: [{ id: 'ri1', productId: 'p1', quantity: 2, price: 100000, total: 200000 }]
      };
      const saleA2 = {
        id: 's_A2', code: 'HD_A2', kind: 'sales', status: 'completed', warehouseCode: DEFAULT_WAREHOUSE_CODE,
        customer: { id: 'c1', name: 'Customer 1' },
        items: [{ id: 'i1', productId: 'p1', quantity: 3, price: 100000, total: 300000 }]
      };
      const retA2 = {
        id: 'r_A2', code: 'TH_A2', kind: 'return', status: 'completed', referenceDocumentId: 's_A2', warehouseCode: DEFAULT_WAREHOUSE_CODE,
        customer: { id: 'c1', name: 'Customer 1' },
        items: [{ id: 'ri1', productId: 'p1', quantity: 1, price: 100000, total: 100000 }]
      };
      const retB = {
        id: 'r_B', code: 'TH_B', kind: 'return', status: 'completed', referenceDocumentId: 's_B', warehouseCode: DEFAULT_WAREHOUSE_CODE,
        customer: { id: 'c2', name: 'Customer 2' },
        items: [{ id: 'ri1', productId: 'p1', quantity: 2, price: 100000, total: 200000 }]
      };

      store.documents.set(saleA.id, saleA);
      store.documents.set(retA.id, retA);
      store.documents.set(saleA2.id, saleA2);
      store.documents.set(retA2.id, retA2);
      store.documents.set(retB.id, retB);

      store.cancelPosDocument('s_A');
      expect(store.getById('r_A').status).toBe('cancelled');
      expect(store.getById('r_A2').status).toBe('completed');
      expect(store.getById('r_B').status).toBe('completed');
    });
  });

  describe('4. Audit Verification: ANH LONG LONG THỚI TH_TAM_603', () => {
    it('verifies historical debt = 14,518,800, debt offset = 14,518,800, refund = 13,415,000, final debt = 0', () => {
      const store = createTestStore();
      const customerId = 'cust-anh-long';
      store.customers = [{ id: customerId, name: 'ANH LONG LONG THỚI' }];

      store.customerDebtEntries = [
        { id: 'e1', customerId, documentId: 's1', entryType: 'sales_debt', amount: 42963600, createdAt: '2026-05-01T10:00:00Z' },
        { id: 'e2', customerId, documentId: 's1', entryType: 'debt_payment', amount: 42963600, createdAt: '2026-05-01T11:00:00Z' },
        { id: 'e3', customerId, documentId: 's-rev-4', entryType: 'sales_debt', amount: 43554200, createdAt: '2026-05-02T10:00:00Z' },
        { id: 'e4', customerId, documentId: 'ret-600', entryType: 'return_reduction', amount: 26502800, createdAt: '2026-05-03T10:00:00Z' },
        { id: 'e5', customerId, documentId: 'rev-rev-4', entryType: 'return_reduction', amount: 43554200, createdAt: '2026-05-04T09:00:00Z' },
        { id: 'e6', customerId, documentId: 's-rev-5', entryType: 'sales_debt', amount: 41021600, createdAt: '2026-05-04T10:00:00Z' }
      ];

      const targetDoc = {
        id: 'ret-603',
        code: 'TH_TAM_603',
        customerId,
        customer: { id: customerId }
      };

      const historicalDebt = store.getCustomerReceivableDebtBeforeDocument(targetDoc);
      expect(historicalDebt).toBe(14518800);

      // Return value: 27,933,800
      const returnValue = 27933800;
      const debtOffsetAmount = Math.min(historicalDebt, returnValue);
      const refundAmount = Math.max(0, returnValue - debtOffsetAmount);

      expect(debtOffsetAmount).toBe(14518800);
      expect(refundAmount).toBe(13415000);

      // Add the return reduction entry
      store.customerDebtEntries.push({
        id: 'e7', customerId, documentId: 'ret-603', entryType: 'return_reduction', amount: debtOffsetAmount, createdAt: '2026-05-05T10:00:00Z'
      });

      const customerSummary = store.getCustomerById(customerId);
      expect(customerSummary.debt).toBe(0);
    });
  });

  describe('5. API Layer Behavior', () => {
    it('successfully processes revise and cancel on invoices with completed returns with HTTP 200', async () => {
      const store = createTestStore();
      store.customers = [{ id: 'c1', name: 'Customer 1' }];
      store.products = [{ id: 'p1', code: 'SP1', name: 'P1', stockOnHand: 10, price: 100000 }];
      store.ensureDefaultSnapshots();

      const salesDoc = {
        id: 'sales-api-test',
        code: 'HD_API_TEST',
        kind: 'sales',
        status: 'completed',
        warehouseCode: DEFAULT_WAREHOUSE_CODE,
        customer: { id: 'c1', name: 'Customer 1' },
        items: [{ id: 'i1', productId: 'p1', quantity: 2, price: 100000, total: 200000 }]
      };
      const returnDoc = {
        id: 'return-api-test',
        code: 'TH_API_TEST',
        kind: 'return',
        status: 'completed',
        referenceDocumentId: 'sales-api-test',
        warehouseCode: DEFAULT_WAREHOUSE_CODE,
        customer: { id: 'c1', name: 'Customer 1' },
        items: [{ id: 'ri1', productId: 'p1', quantity: 1, price: 100000, total: 100000 }]
      };
      store.documents.set(salesDoc.id, salesDoc);
      store.documents.set(returnDoc.id, returnDoc);

      const handler = createPosApiHandler(store);

      // Test Revise API
      const reviseReq = {
        method: 'POST',
        url: '/api/pos/documents/sales-api-test/revise',
        headers: { 'content-type': 'application/json' },
        [Symbol.asyncIterator]: async function* () {
          yield Buffer.from(JSON.stringify({
            expectedVersion: 1,
            items: [{ id: 'i1', productId: 'p1', quantity: 1, price: 100000, total: 100000 }]
          }));
        }
      };
      let reviseResponseCode = 0;
      let reviseResponseBody = '';
      const reviseRes = {
        setHeader: vi.fn(),
        set statusCode(code) { reviseResponseCode = code; },
        get statusCode() { return reviseResponseCode; },
        end: (data) => { reviseResponseBody = data; }
      };

      await handler(reviseReq, reviseRes);
      expect(reviseResponseCode).toBe(200);
      const reviseJson = JSON.parse(reviseResponseBody);
      expect(reviseJson.status).toBe('completed');
      expect(store.getById('return-api-test').status).toBe('cancelled');

      // Test Cancel API on another invoice with return
      const salesDoc2 = {
        id: 'sales-api-test-2',
        code: 'HD_API_TEST_2',
        kind: 'sales',
        status: 'completed',
        warehouseCode: DEFAULT_WAREHOUSE_CODE,
        customer: { id: 'c1', name: 'Customer 1' },
        items: [{ id: 'i2', productId: 'p1', quantity: 2, price: 100000, total: 200000 }]
      };
      const returnDoc2 = {
        id: 'return-api-test-2',
        code: 'TH_API_TEST_2',
        kind: 'return',
        status: 'completed',
        referenceDocumentId: 'sales-api-test-2',
        warehouseCode: DEFAULT_WAREHOUSE_CODE,
        customer: { id: 'c1', name: 'Customer 1' },
        items: [{ id: 'ri2', productId: 'p1', quantity: 1, price: 100000, total: 100000 }]
      };
      store.documents.set(salesDoc2.id, salesDoc2);
      store.documents.set(returnDoc2.id, returnDoc2);

      const cancelReq = {
        method: 'POST',
        url: '/api/pos/documents/sales-api-test-2/cancel',
        headers: { 'content-type': 'application/json' },
        [Symbol.asyncIterator]: async function* () {
          yield Buffer.from(JSON.stringify({ expectedVersion: 1, note: 'Cancel API' }));
        }
      };
      let cancelResponseCode = 0;
      let cancelResponseBody = '';
      const cancelRes = {
        setHeader: vi.fn(),
        set statusCode(code) { cancelResponseCode = code; },
        get statusCode() { return cancelResponseCode; },
        end: (data) => { cancelResponseBody = data; }
      };

      await handler(cancelReq, cancelRes);
      expect(cancelResponseCode).toBe(200);
      const cancelJson = JSON.parse(cancelResponseBody);
      expect(cancelJson.status).toBe('cancelled');
      expect(store.getById('return-api-test-2').status).toBe('cancelled');
    });
  });

  describe('6. Frontend UI Behavior on OrderInvoicesPage', () => {
    it('enables Cancel and Edit buttons and prompts confirmation with exact message when invoice has completed return', () => {
      const mockInvoice = {
        id: 'inv-1',
        code: 'HD000100',
        customerCode: 'KH001',
        customerName: 'Nguyễn Văn A',
        staff: 'Quản trị viên',
        total: 500000,
        amountDue: 500000,
        paidAmount: 500000,
        status: 'Hoàn thành',
        rawStatus: 'completed',
        hasCompletedReturn: true
      };

      const mockDraftInvoice = {
        id: 'inv-draft',
        code: 'HD_DRAFT_RET',
        customerCode: 'KH001',
        customerName: 'Nguyễn Văn A',
        staff: 'Quản trị viên',
        total: 500000,
        amountDue: 500000,
        paidAmount: 500000,
        status: 'Phiếu tạm',
        rawStatus: 'draft',
        hasCompletedReturn: true
      };

      const onCancelInvoice = vi.fn();
      const onOpenEditInvoiceModal = vi.fn();

      const { rerender } = render(
        <OrderInvoicesPage
          invoices={[mockInvoice]}
          onCreateSalesTab={vi.fn()}
          onCancelInvoice={onCancelInvoice}
          onOpenEditInvoiceModal={onOpenEditInvoiceModal}
        />
      );

      // Expand row for completed invoice
      const expandBtn = screen.getByRole('button', { name: /hd000100/i });
      fireEvent.click(expandBtn);

      const cancelBtn = screen.getByRole('button', { name: /^Hủy$/i });
      expect(cancelBtn).not.toBeDisabled();

      const confirmSpy = vi.spyOn(window, 'confirm').mockImplementation(() => false);

      // Click Cancel on completed invoice with return
      fireEvent.click(cancelBtn);
      expect(confirmSpy).toHaveBeenCalledWith(
        'Hóa đơn đã có phiếu trả hàng. Để thực hiện thao tác này, hệ thống sẽ hoàn tác các phiếu trả hàng liên quan. Lịch sử phiếu trả hàng vẫn được lưu.\n\nBạn có chắc chắn muốn tiếp tục?'
      );
      expect(onCancelInvoice).not.toHaveBeenCalled();

      // Now rerender with draft invoice to test Edit button
      rerender(
        <OrderInvoicesPage
          invoices={[mockDraftInvoice]}
          onCreateSalesTab={vi.fn()}
          onCancelInvoice={onCancelInvoice}
          onOpenEditInvoiceModal={onOpenEditInvoiceModal}
        />
      );

      const expandDraftBtn = screen.getByRole('button', { name: /hd_draft_ret/i });
      fireEvent.click(expandDraftBtn);

      const editBtn = screen.getByRole('button', { name: /^Chỉnh sửa$/i });
      expect(editBtn).not.toBeDisabled();

      // Click Edit
      fireEvent.click(editBtn);
      expect(confirmSpy).toHaveBeenCalledWith(
        'Hóa đơn đã có phiếu trả hàng. Để thực hiện thao tác này, hệ thống sẽ hoàn tác các phiếu trả hàng liên quan. Lịch sử phiếu trả hàng vẫn được lưu.\n\nBạn có chắc chắn muốn tiếp tục?'
      );
      expect(onOpenEditInvoiceModal).not.toHaveBeenCalled();

      // When confirm returns true
      confirmSpy.mockImplementation(() => true);
      fireEvent.click(editBtn);
      expect(onOpenEditInvoiceModal).toHaveBeenCalledWith(expect.objectContaining({ id: 'inv-draft' }));

      confirmSpy.mockRestore();
    });

    it('OrderInvoicesPage: opens edit directly without prompt when invoice has no completed return', () => {
      const mockInvoice = {
        id: 'inv-no-ret',
        code: 'HD_NO_RET',
        customerName: 'Khách Không Trả',
        total: 100000,
        amountDue: 100000,
        paidAmount: 100000,
        status: 'Phiếu tạm',
        rawStatus: 'draft',
        hasCompletedReturn: false
      };
      const onOpenEditInvoiceModal = vi.fn();
      const confirmSpy = vi.spyOn(window, 'confirm');

      render(
        <OrderInvoicesPage
          invoices={[mockInvoice]}
          onOpenEditInvoiceModal={onOpenEditInvoiceModal}
        />
      );

      const expandBtn = screen.getByRole('button', { name: /hd_no_ret/i });
      fireEvent.click(expandBtn);

      const editBtn = screen.getByRole('button', { name: /^Chỉnh sửa$/i });
      fireEvent.click(editBtn);

      expect(confirmSpy).not.toHaveBeenCalled();
      expect(onOpenEditInvoiceModal).toHaveBeenCalledWith(expect.objectContaining({ id: 'inv-no-ret' }));
      confirmSpy.mockRestore();
    });

    it('CustomersPage: prompts confirm on edit invoice with completed return, noop on cancel, opens on confirm', async () => {
      const mockCust = { id: 'c-test-1', code: 'KH_T1', name: 'Khách Test 1', debt: 0 };
      const mockLedger = {
        customer: mockCust,
        summary: { totalSales: 100000, totalReturns: 100000, outstandingDebt: 0, netRevenue: 0 },
        debtLedger: [],
        history: [
          {
            id: 's-ret-cust',
            code: 'HD_CUST_RET',
            status: 'draft',
            entryKind: 'sales',
            total: 100000,
            hasCompletedReturn: true
          }
        ]
      };

      vi.spyOn(api, 'getPosDocument').mockResolvedValue({
        id: 's-ret-cust',
        code: 'HD_CUST_RET',
        kind: 'sales',
        status: 'draft',
        customer: mockCust,
        items: [{ id: 'i1', productId: 'p1', name: 'SP1', quantity: 1, price: 100000, total: 100000 }],
        hasCompletedReturn: true
      });

      const onOpenEditInvoice = vi.fn();
      const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);

      render(
        <CustomersPage
          customers={[mockCust]}
          ledgerByCustomerId={{ 'c-test-1': mockLedger }}
          onLoadCustomerLedger={vi.fn()}
          onCreateCustomer={vi.fn()}
          onOpenEditInvoice={onOpenEditInvoice}
        />
      );

      // Open customer details
      const custRow = screen.getByText('Khách Test 1');
      fireEvent.click(custRow);

      // Click history tab
      const historyTab = screen.getByRole('button', { name: /lịch sử bán\/trả hàng/i });
      fireEvent.click(historyTab);

      // Click invoice code to open invoice detail modal
      fireEvent.click(screen.getByText('HD_CUST_RET'));

      await waitFor(() => {
        expect(screen.getByText('Hóa đơn HD_CUST_RET')).toBeInTheDocument();
      });

      // Find "Chỉnh sửa" button inside modal
      const modal = screen.getByRole('dialog');
      const editBtn = within(modal).getByRole('button', { name: /chỉnh sửa/i });

      // 1. Cancel confirm
      confirmSpy.mockReturnValue(false);
      fireEvent.click(editBtn);

      expect(confirmSpy).toHaveBeenCalledWith(
        'Hóa đơn đã có phiếu trả hàng. Để thực hiện thao tác này, hệ thống sẽ hoàn tác các phiếu trả hàng liên quan. Lịch sử phiếu trả hàng vẫn được lưu.\n\nBạn có chắc chắn muốn tiếp tục?'
      );
      expect(onOpenEditInvoice).not.toHaveBeenCalled();

      // 2. Accept confirm
      confirmSpy.mockReturnValue(true);
      fireEvent.click(editBtn);
      expect(onOpenEditInvoice).toHaveBeenCalledWith(expect.objectContaining({ id: 's-ret-cust' }));

      confirmSpy.mockRestore();
    });

    it('CustomersPage: opens edit directly without confirm when invoice has no completed return', async () => {
      const mockCust = { id: 'c-test-2', code: 'KH_T2', name: 'Khách Test 2', debt: 0 };
      const mockLedger = {
        customer: mockCust,
        summary: { totalSales: 100000, totalReturns: 0, outstandingDebt: 0, netRevenue: 100000 },
        debtLedger: [],
        history: [
          {
            id: 's-no-ret-cust',
            code: 'HD_NO_RET_CUST',
            status: 'draft',
            entryKind: 'sales',
            total: 100000,
            hasCompletedReturn: false
          }
        ]
      };

      vi.spyOn(api, 'getPosDocument').mockResolvedValue({
        id: 's-no-ret-cust',
        code: 'HD_NO_RET_CUST',
        kind: 'sales',
        status: 'draft',
        customer: mockCust,
        items: [{ id: 'i1', productId: 'p1', name: 'SP1', quantity: 1, price: 100000, total: 100000 }],
        hasCompletedReturn: false
      });

      const onOpenEditInvoice = vi.fn();
      const confirmSpy = vi.spyOn(window, 'confirm');

      render(
        <CustomersPage
          customers={[mockCust]}
          ledgerByCustomerId={{ 'c-test-2': mockLedger }}
          onLoadCustomerLedger={vi.fn()}
          onCreateCustomer={vi.fn()}
          onOpenEditInvoice={onOpenEditInvoice}
        />
      );

      // Open customer details
      const custRow = screen.getByText('Khách Test 2');
      fireEvent.click(custRow);

      // Click history tab
      const historyTab = screen.getByRole('button', { name: /lịch sử bán\/trả hàng/i });
      fireEvent.click(historyTab);

      // Click invoice code to open invoice detail modal
      fireEvent.click(screen.getByText('HD_NO_RET_CUST'));

      await waitFor(() => {
        expect(screen.getByText('Hóa đơn HD_NO_RET_CUST')).toBeInTheDocument();
      });

      // Find "Chỉnh sửa" button inside modal
      const modal = screen.getByRole('dialog');
      const editBtn = within(modal).getByRole('button', { name: /chỉnh sửa/i });
      fireEvent.click(editBtn);

      expect(confirmSpy).not.toHaveBeenCalled();
      expect(onOpenEditInvoice).toHaveBeenCalledWith(expect.objectContaining({ id: 's-no-ret-cust' }));

      confirmSpy.mockRestore();
    });

    it('CustomerInlinePanel: prompts confirm on edit invoice with completed return, noop on cancel, opens on confirm', async () => {
      const mockCust = { id: 'c-inline-1', code: 'KH_INL1', name: 'Khách Inline 1', debt: 0 };
      const mockLedger = {
        customer: mockCust,
        summary: { totalSales: 100000, totalReturns: 100000, outstandingDebt: 0, netRevenue: 0 },
        debtLedger: [],
        history: [
          {
            id: 's-ret-inline',
            code: 'HD_INLINE_RET',
            status: 'draft',
            entryKind: 'sales',
            total: 100000,
            hasCompletedReturn: true
          }
        ]
      };

      vi.spyOn(api, 'getPosDocument').mockResolvedValue({
        id: 's-ret-inline',
        code: 'HD_INLINE_RET',
        kind: 'sales',
        status: 'draft',
        customer: mockCust,
        items: [{ id: 'i1', productId: 'p1', name: 'SP1', quantity: 1, price: 100000, total: 100000 }],
        hasCompletedReturn: true
      });

      const onOpenEditInvoice = vi.fn();
      const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);

      render(
        <CustomerInlinePanel
          customer={mockCust}
          ledger={mockLedger}
          onOpenEditInvoice={onOpenEditInvoice}
        />
      );

      // Click history tab
      const historyTab = screen.getByRole('button', { name: /lịch sử bán\/trả hàng/i });
      fireEvent.click(historyTab);

      // Click invoice code to open modal
      const invoiceLink = screen.getByText('HD_INLINE_RET');
      fireEvent.click(invoiceLink);

      // Find "Chỉnh sửa" button
      const editBtn = await screen.findByRole('button', { name: /chỉnh sửa/i });

      // 1. Cancel confirm
      confirmSpy.mockReturnValue(false);
      fireEvent.click(editBtn);

      expect(confirmSpy).toHaveBeenCalledWith(
        'Hóa đơn đã có phiếu trả hàng. Để thực hiện thao tác này, hệ thống sẽ hoàn tác các phiếu trả hàng liên quan. Lịch sử phiếu trả hàng vẫn được lưu.\n\nBạn có chắc chắn muốn tiếp tục?'
      );
      expect(onOpenEditInvoice).not.toHaveBeenCalled();

      // 2. Accept confirm
      confirmSpy.mockReturnValue(true);
      fireEvent.click(editBtn);
      expect(onOpenEditInvoice).toHaveBeenCalledWith(expect.objectContaining({ id: 's-ret-inline' }));

      confirmSpy.mockRestore();
    });

    it('CustomerInlinePanel: opens edit directly without confirm when invoice has no completed return', async () => {
      const mockCust = { id: 'c-inline-2', code: 'KH_INL2', name: 'Khách Inline 2', debt: 0 };
      const mockLedger = {
        customer: mockCust,
        summary: { totalSales: 100000, totalReturns: 0, outstandingDebt: 0, netRevenue: 100000 },
        debtLedger: [],
        history: [
          {
            id: 's-no-ret-inline',
            code: 'HD_INLINE_NO_RET',
            status: 'draft',
            entryKind: 'sales',
            total: 100000,
            hasCompletedReturn: false
          }
        ]
      };

      vi.spyOn(api, 'getPosDocument').mockResolvedValue({
        id: 's-no-ret-inline',
        code: 'HD_INLINE_NO_RET',
        kind: 'sales',
        status: 'draft',
        customer: mockCust,
        items: [{ id: 'i1', productId: 'p1', name: 'SP1', quantity: 1, price: 100000, total: 100000 }],
        hasCompletedReturn: false
      });

      const onOpenEditInvoice = vi.fn();
      const confirmSpy = vi.spyOn(window, 'confirm');

      render(
        <CustomerInlinePanel
          customer={mockCust}
          ledger={mockLedger}
          onOpenEditInvoice={onOpenEditInvoice}
        />
      );

      // Click history tab
      const historyTab = screen.getByRole('button', { name: /lịch sử bán\/trả hàng/i });
      fireEvent.click(historyTab);

      // Click invoice code to open modal
      const invoiceLink = screen.getByText('HD_INLINE_NO_RET');
      fireEvent.click(invoiceLink);

      // Find "Chỉnh sửa" button
      const editBtn = await screen.findByRole('button', { name: /chỉnh sửa/i });
      fireEvent.click(editBtn);

      expect(confirmSpy).not.toHaveBeenCalled();
      expect(onOpenEditInvoice).toHaveBeenCalledWith(expect.objectContaining({ id: 's-no-ret-inline' }));

      confirmSpy.mockRestore();
    });
  });
});
