import type { PosDocumentKind } from './sales';

export type InventoryMovementKind =
  | 'purchase-receipt'
  | 'sales-issue'
  | 'sales-return'
  | 'purchase-return'
  | 'stock-adjustment';

export type InventorySnapshot = {
  productId: string;
  warehouseCode?: string;
  code: string;
  name: string;
  stockOnHand: number;
};

export type InventoryMovement = {
  id: string;
  productId: string;
  warehouseCode?: string;
  kind: InventoryMovementKind;
  quantity: number;
  documentId: string;
  createdAt: string;
  countedQuantity?: number;
  note?: string;
};

export type InventoryMovementResult = {
  productId: string;
  warehouseCode: string;
  previousStockOnHand: number;
  stockOnHand: number;
  deltaQuantity: number;
  isNegativeStock: boolean;
  movement: InventoryMovement;
};

export type InventoryDocumentSource = Extract<PosDocumentKind, 'sales' | 'return'> | 'purchase' | 'purchase-return' | 'stock-audit';
