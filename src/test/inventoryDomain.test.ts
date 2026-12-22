import {
  applyInventoryMovement,
  buildInventoryMovementsFromDocument,
  createInventorySnapshotMap,
  getInventorySnapshotKey
} from '../lib/inventory';
import type { InventoryMovement, InventorySnapshot } from '../types/inventory';
import type { PosDocumentState } from '../types/sales';
import { selectedCustomer } from '../data/salesMock';

function createSnapshot(overrides?: Partial<InventorySnapshot>): InventorySnapshot {
  return {
    productId: 'prod-001',
    code: 'P001',
    name: 'Sản phẩm A',
    stockOnHand: 10,
    ...overrides
  };
}

function createMovement(overrides?: Partial<InventoryMovement>): InventoryMovement {
  return {
    id: 'mv-1',
    productId: 'prod-001',
    kind: 'purchase-receipt',
    quantity: 5,
    documentId: 'doc-1',
    createdAt: '2026-04-24T12:00:00.000Z',
    ...overrides
  };
}

test('purchase receipt increases stock on hand', () => {
  const result = applyInventoryMovement(createSnapshot(), createMovement());

  expect(result.stockOnHand).toBe(15);
  expect(result.deltaQuantity).toBe(5);
});

test('sales issue decreases stock on hand', () => {
  const result = applyInventoryMovement(
    createSnapshot({ stockOnHand: 12 }),
    createMovement({ kind: 'sales-issue', quantity: 4 })
  );

  expect(result.stockOnHand).toBe(8);
  expect(result.deltaQuantity).toBe(-4);
});

test('sales issue allows negative stock and marks the warning flag', () => {
  const result = applyInventoryMovement(createSnapshot({ stockOnHand: 2 }), createMovement({ kind: 'sales-issue', quantity: 3 }));

  expect(result.stockOnHand).toBe(-1);
  expect(result.deltaQuantity).toBe(-3);
  expect(result.isNegativeStock).toBe(true);
});

test('sales return increases stock on hand', () => {
  const result = applyInventoryMovement(
    createSnapshot({ stockOnHand: 7 }),
    createMovement({ kind: 'sales-return', quantity: 2 })
  );

  expect(result.stockOnHand).toBe(9);
  expect(result.deltaQuantity).toBe(2);
});

test('purchase return decreases stock on hand', () => {
  const result = applyInventoryMovement(
    createSnapshot({ stockOnHand: 9 }),
    createMovement({ kind: 'purchase-return', quantity: 4 })
  );

  expect(result.stockOnHand).toBe(5);
  expect(result.deltaQuantity).toBe(-4);
});

test('stock adjustment sets stock to counted quantity', () => {
  const result = applyInventoryMovement(
    createSnapshot({ stockOnHand: 14 }),
    createMovement({ kind: 'stock-adjustment', countedQuantity: 11, quantity: 11 })
  );

  expect(result.stockOnHand).toBe(11);
  expect(result.deltaQuantity).toBe(-3);
});

test('builds inventory movements from a completed sales document', () => {
  const document: PosDocumentState = {
    id: 'sales-1',
    code: 'HD001',
    kind: 'sales',
    status: 'completed',
    customer: selectedCustomer,
    discount: 0,
    fee: 0,
    paymentMethod: 'cash',
    paidAmount: 0,
    items: [
      {
        id: 'line-1',
        index: 1,
        productId: 'prod-001',
        code: 'P001',
        name: 'Sản phẩm A',
        unit: 'cái',
        quantity: 2,
        price: 100000,
        total: 200000,
        note: ''
      }
    ]
  };

  const movements = buildInventoryMovementsFromDocument(document, '2026-04-24T12:00:00.000Z');

  expect(movements).toHaveLength(1);
  expect(movements[0]).toMatchObject({
    productId: 'prod-001',
    kind: 'sales-issue',
    quantity: 2,
    documentId: 'sales-1'
  });
});

test('builds inventory movements from a completed return document', () => {
  const document: PosDocumentState = {
    id: 'return-1',
    code: 'TH001',
    kind: 'return',
    status: 'completed',
    customer: selectedCustomer,
    discount: 0,
    fee: 0,
    paymentMethod: 'cash',
    paidAmount: 0,
    referenceDocumentId: 'HD001',
    items: [
      {
        id: 'line-1',
        index: 1,
        productId: 'prod-001',
        code: 'P001',
        name: 'Sản phẩm A',
        unit: 'cái',
        quantity: 1,
        price: 100000,
        total: 100000,
        note: '',
        originQuantity: 2
      }
    ]
  };

  const movements = buildInventoryMovementsFromDocument(document, '2026-04-24T12:00:00.000Z');

  expect(movements).toHaveLength(1);
  expect(movements[0]).toMatchObject({
    productId: 'prod-001',
    kind: 'sales-return',
    quantity: 1,
    documentId: 'return-1'
  });
});

test('creates snapshot map indexed by product and warehouse code', () => {
  const snapshots = createInventorySnapshotMap([
    createSnapshot({ productId: 'prod-001' }),
    createSnapshot({ productId: 'prod-002', warehouseCode: 'KHO_1', code: 'P002', name: 'Sản phẩm B', stockOnHand: 6 })
  ]);

  expect(snapshots.get(getInventorySnapshotKey('prod-001'))?.stockOnHand).toBe(10);
  expect(snapshots.get(getInventorySnapshotKey('prod-002', 'KHO_1'))?.name).toBe('Sản phẩm B');
});
