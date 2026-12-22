import { roundQty, addQty, subQty } from './precision.js';

export { roundQty, roundQty as roundQuantity };

function clampQuantity(value) {
  return Math.max(0, roundQty(value));
}

function normalizeSignedQuantity(value) {
  const num = Number(value);
  return Number.isFinite(num) ? roundQty(num) : 0;
}

export const DEFAULT_WAREHOUSE_CODE = 'KHO_CHUNG';

export function normalizeWarehouseCode(value) {
  const text = String(value ?? '').trim();
  return (text || DEFAULT_WAREHOUSE_CODE).toUpperCase().replace(/\s+/g, '_');
}

export function getInventorySnapshotKey(productId, warehouseCode) {
  return `${normalizeWarehouseCode(warehouseCode)}::${productId}`;
}

export function createInventorySnapshotMap(snapshots) {
  return new Map(
    snapshots.map((snapshot) => {
      const warehouseCode = normalizeWarehouseCode(snapshot.warehouseCode);
      return [getInventorySnapshotKey(snapshot.productId, warehouseCode), { ...snapshot, warehouseCode }];
    })
  );
}

function resolveDelta(snapshot, movement) {
  const quantity = clampQuantity(movement.quantity);

  switch (movement.kind) {
    case 'purchase-receipt':
    case 'sales-return':
      return quantity;
    case 'sales-issue':
    case 'purchase-return':
      return -quantity;
    case 'stock-adjustment': {
      const countedQuantity = movement.countedQuantity !== undefined
        ? normalizeSignedQuantity(movement.countedQuantity)
        : normalizeSignedQuantity(movement.quantity);
      return subQty(countedQuantity, snapshot.stockOnHand);
    }
    default:
      return 0;
  }
}

export function applyInventoryMovement(snapshot, movement) {
  const previousStockOnHand = Number.isFinite(Number(snapshot.stockOnHand)) ? roundQty(snapshot.stockOnHand) : 0;
  const deltaQuantity = roundQty(resolveDelta({ ...snapshot, stockOnHand: previousStockOnHand }, movement));
  const stockOnHand = addQty(previousStockOnHand, deltaQuantity);

  return {
    productId: snapshot.productId,
    warehouseCode: normalizeWarehouseCode(snapshot.warehouseCode),
    previousStockOnHand,
    stockOnHand,
    deltaQuantity,
    isNegativeStock: stockOnHand < 0,
    movement: {
      ...movement,
      warehouseCode: normalizeWarehouseCode(movement.warehouseCode ?? snapshot.warehouseCode),
      quantity: clampQuantity(movement.quantity),
      countedQuantity:
        movement.kind === 'stock-adjustment' && movement.countedQuantity !== undefined
          ? normalizeSignedQuantity(movement.countedQuantity)
          : movement.countedQuantity
    }
  };
}

function mapDocumentKindToMovement(kind) {
  return kind === 'sales' ? 'sales-issue' : 'sales-return';
}

export function buildInventoryMovementsFromDocument(document, createdAt = new Date().toISOString()) {
  if (document.status !== 'completed') {
    return [];
  }

  const movementKind = mapDocumentKindToMovement(document.kind);

  return document.items
    .filter((item) => item.productId && clampQuantity(item.quantity) > 0)
    .map((item) => ({
      id: `${document.id}-${item.id}`,
      productId: item.productId,
      kind: movementKind,
      quantity: clampQuantity(item.quantity),
      documentId: document.id,
      createdAt,
      note: item.note
    }));
}
