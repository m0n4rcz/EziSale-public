import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { PosDocumentsStore } from '../server/store/posDocuments.js';
import { buildTestFoundationSnapshot } from './fixtures/foundationFixture.js';

const tempDirectories = [];

function createStore(label) {
  const directory = mkdtempSync(join(tmpdir(), `ezisale-round5-${label}-`));
  tempDirectories.push(directory);
  const store = new PosDocumentsStore({
    runtimeFilePath: join(directory, 'runtime.sqlite'),
    seedDocuments: []
  });
  store.hydrateFromSnapshot(buildTestFoundationSnapshot());
  store.persist();
  return store;
}

afterEach(() => {
  while (tempDirectories.length > 0) {
    const directory = tempDirectories.pop();
    rmSync(directory, { recursive: true, force: true });
  }
});

describe('BUG-28 and BUG-29 inventory safety regressions', () => {
  it('records opening stock as an inventory movement and rejects direct stock edits', () => {
    const store = createStore('opening-stock');
    const product = store.createProduct({
      code: 'ROUND5-OPENING',
      name: 'Hàng có tồn đầu',
      productType: 'goods',
      unit: 'cái',
      basePrice: 10000,
      stockOnHand: 12
    });

    const openingMovement = store.getInventoryMovements().find(
      (movement) => movement.id === `${product.id}-opening-stock`
    );
    expect(product.stockOnHand).toBe(12);
    expect(openingMovement).toMatchObject({
      productId: product.id,
      documentId: product.id,
      kind: 'stock-adjustment',
      previousStockOnHand: 0,
      stockOnHand: 12,
      deltaQuantity: 12,
      countedQuantity: 12
    });

    const movementCount = store.getInventoryMovements().length;
    expect(() => store.updateProduct(product.id, { stockOnHand: 20 })).toThrow('PRODUCT_STOCK_IMMUTABLE');
    expect(store.getInventorySnapshot(product.id, 'KHO_CHUNG').stockOnHand).toBe(12);
    expect(store.getInventoryMovements()).toHaveLength(movementCount);

    const renamed = store.updateProduct(product.id, { name: 'Hàng đã đổi tên' });
    expect(renamed.name).toBe('Hàng đã đổi tên');
    expect(renamed.stockOnHand).toBe(12);
  });

  it('stops a stale stocktake, preserves the intervening sale and requires a recount', () => {
    const store = createStore('stale-check');
    const product = store.getProducts().find((item) => item.productType === 'goods');
    const initialStock = store.getInventorySnapshot(product.id, 'KHO_CHUNG').stockOnHand;
    const check = store.createInventoryCheck({
      warehouseCode: 'KHO_CHUNG',
      items: [{
        id: 'round5-count-line',
        productId: product.id,
        code: product.code,
        name: product.name,
        unit: product.unit,
        quantity: initialStock,
        countedQuantity: initialStock,
        isCounted: true
      }]
    });

    store.applyMovementToSnapshot({
      id: 'round5-sale-between-count-and-complete',
      productId: product.id,
      warehouseCode: 'KHO_CHUNG',
      kind: 'sales-issue',
      quantity: 2,
      documentId: 'round5-sale',
      createdAt: new Date().toISOString()
    });
    store.persist();

    expect(() => store.completeInventoryCheck(check.id)).toThrow('INVENTORY_CHECK_STALE');
    expect(store.getInventorySnapshot(product.id, 'KHO_CHUNG').stockOnHand).toBe(initialStock - 2);
    expect(store.getInventoryMovements().some((movement) => movement.documentId === check.id)).toBe(false);

    const rebased = store.listInventoryChecks().find((item) => item.id === check.id);
    expect(rebased.status).toBe('draft');
    expect(rebased.items[0].systemQuantity).toBe(initialStock - 2);
    expect(rebased.items[0].isCounted).toBe(false);
    expect(rebased.items[0].countedQuantity).toBeUndefined();

    const recounted = store.updateInventoryCheck(check.id, {
      items: [{
        ...rebased.items[0],
        quantity: initialStock - 2,
        countedQuantity: initialStock - 2,
        isCounted: true
      }]
    });
    expect(store.completeInventoryCheck(recounted.id).status).toBe('completed');
    expect(store.getInventorySnapshot(product.id, 'KHO_CHUNG').stockOnHand).toBe(initialStock - 2);
  });

  it('detects intervening movements even when their net stock change is zero', () => {
    const store = createStore('net-zero');
    const product = store.getProducts().find((item) => item.productType === 'goods');
    const initialStock = store.getInventorySnapshot(product.id, 'KHO_CHUNG').stockOnHand;
    const check = store.createInventoryCheck({
      items: [{
        id: 'round5-net-zero-line',
        productId: product.id,
        code: product.code,
        name: product.name,
        unit: product.unit,
        quantity: initialStock,
        countedQuantity: initialStock,
        isCounted: true
      }]
    });

    store.applyMovementToSnapshot({
      id: 'round5-net-zero-issue',
      productId: product.id,
      warehouseCode: 'KHO_CHUNG',
      kind: 'sales-issue',
      quantity: 1,
      documentId: 'round5-net-zero-sale',
      createdAt: new Date().toISOString()
    });
    store.applyMovementToSnapshot({
      id: 'round5-net-zero-return',
      productId: product.id,
      warehouseCode: 'KHO_CHUNG',
      kind: 'sales-return',
      quantity: 1,
      documentId: 'round5-net-zero-return-doc',
      createdAt: new Date().toISOString()
    });
    store.persist();

    expect(store.getInventorySnapshot(product.id, 'KHO_CHUNG').stockOnHand).toBe(initialStock);
    expect(() => store.completeInventoryCheck(check.id)).toThrow('INVENTORY_CHECK_STALE');
    expect(store.listInventoryChecks().find((item) => item.id === check.id).items[0].isCounted).toBe(false);
  });

  it('rolls back stocktake state when persistence fails during completion', () => {
    const store = createStore('persist-rollback');
    const product = store.getProducts().find((item) => item.productType === 'goods');
    const initialStock = store.getInventorySnapshot(product.id, 'KHO_CHUNG').stockOnHand;
    const check = store.createInventoryCheck({
      items: [{
        id: 'round5-rollback-line',
        productId: product.id,
        code: product.code,
        name: product.name,
        unit: product.unit,
        quantity: initialStock + 3,
        countedQuantity: initialStock + 3,
        isCounted: true
      }]
    });
    const movementCount = store.getInventoryMovements().length;
    store.persist = () => {
      throw new Error('SIMULATED_PERSIST_FAILURE');
    };

    expect(() => store.completeInventoryCheck(check.id)).toThrow('SIMULATED_PERSIST_FAILURE');
    expect(store.getInventorySnapshot(product.id, 'KHO_CHUNG').stockOnHand).toBe(initialStock);
    expect(store.getInventoryMovements()).toHaveLength(movementCount);
    expect(store.inventoryChecks.find((item) => item.id === check.id).status).toBe('draft');
  });
});
