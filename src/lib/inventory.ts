import type { InventoryMovement, InventoryMovementKind, InventoryMovementResult, InventorySnapshot } from '../types/inventory';
import type { PosDocumentState } from '../types/sales';

import { roundQty, addQty, subQty } from './precision';

export { roundQty, roundQty as roundQuantity };

function clampQuantity(value: number): number {
  return Math.max(0, roundQty(value));
}

export const DEFAULT_WAREHOUSE_CODE = 'KHO_CHUNG';

export function normalizeWarehouseCode(value?: string): string {
  const text = String(value ?? '').trim();
  return (text || DEFAULT_WAREHOUSE_CODE).toUpperCase().replace(/\s+/g, '_');
}

export function getInventorySnapshotKey(productId: string, warehouseCode?: string): string {
  return `${normalizeWarehouseCode(warehouseCode)}::${productId}`;
}

export function createInventorySnapshotMap(snapshots: InventorySnapshot[]): Map<string, InventorySnapshot> {
  return new Map(
    snapshots.map((snapshot) => {
      const warehouseCode = normalizeWarehouseCode(snapshot.warehouseCode);
      return [getInventorySnapshotKey(snapshot.productId, warehouseCode), { ...snapshot, warehouseCode }];
    })
  );
}

function resolveDelta(snapshot: InventorySnapshot, movement: InventoryMovement): number {
  const quantity = clampQuantity(movement.quantity);

  switch (movement.kind) {
    case 'purchase-receipt':
    case 'sales-return':
      return quantity;
    case 'sales-issue':
    case 'purchase-return':
      return -quantity;
    case 'stock-adjustment': {
      const countedQuantity = clampQuantity(movement.countedQuantity ?? quantity);
      return subQty(countedQuantity, snapshot.stockOnHand);
    }
    default:
      return 0;
  }
}

export function applyInventoryMovement(snapshot: InventorySnapshot, movement: InventoryMovement): InventoryMovementResult {
  const previousStockOnHand = Number.isFinite(snapshot.stockOnHand) ? roundQty(snapshot.stockOnHand) : 0;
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
          ? clampQuantity(movement.countedQuantity)
          : movement.countedQuantity
    }
  };
}

function mapDocumentKindToMovement(kind: PosDocumentState['kind']): InventoryMovementKind {
  return kind === 'sales' ? 'sales-issue' : 'sales-return';
}

export function buildInventoryMovementsFromDocument(document: PosDocumentState, createdAt = new Date().toISOString()): InventoryMovement[] {
  if (document.status !== 'completed') {
    return [];
  }

  const movementKind = mapDocumentKindToMovement(document.kind);

  return document.items
    .filter((item) => item.productId && clampQuantity(item.quantity) > 0)
    .map((item) => ({
      id: `${document.id}-${item.id}`,
      productId: item.productId as string,
      kind: movementKind,
      quantity: clampQuantity(item.quantity),
      documentId: document.id,
      createdAt,
      note: item.note
    }));
}
