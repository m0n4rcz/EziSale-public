import { applyInventoryMovement, createInventorySnapshotMap, DEFAULT_WAREHOUSE_CODE, getInventorySnapshotKey, normalizeWarehouseCode } from './inventoryRuntime.js';
import { roundQty, roundMoney, formatQty, formatMoney, toScaledQty, fromScaledQty, addQty, subQty, sumQty, multiplyQtyPrice, roundPercent } from './precision.js';
const roundQuantity = roundQty;
import { getRuntimeFilePath, loadRuntimeSnapshot, saveRuntimeSnapshot, openDatabase } from './runtimePersistence.js';
import { hashSecret, isHashedSecret, verifySecret } from '../services/authService.js';
import { existsSync, readFileSync } from 'node:fs';
import { extname } from 'node:path';

export { roundQty, roundQty as roundQuantity, roundMoney, formatQty, formatMoney, addQty, subQty, sumQty, multiplyQtyPrice, roundPercent };
import {
  buildReturnItemsFromInvoice,
  getCompletedSalesInvoices,
  getCustomers,
  getDraftDocumentSeeds,
  getProductById,
  getProducts,
  getPurchaseDocumentSeeds,
  getPurchaseReturnOrders,
  getReturnableInvoices,
  getSuppliers
} from './posDataset.js';
import {
  formatOfficialDocumentCode,
  formatDraftDocumentCode,
  isTemporaryCode,
  formatAdjustedDocumentCode,
  normalizeLegacyCode,
  deriveMaxOfficialSequence,
  promoteToOfficialCode,
  migrateLegacyDocumentCodes
} from './documentCode.js';

function clampNumber(value) {
  return Math.max(0, Number(value) || 0);
}

const validProductTypes = new Set(['goods', 'service', 'combo']);
const validCashbookTypes = new Set(['receipt', 'payment']);
const CUSTOMER_PAYMENT_METHODS = Object.freeze(['Tiền mặt', 'Chuyển khoản', 'Thẻ']);
const COMMON_INVENTORY_CHECK_CODE = DEFAULT_WAREHOUSE_CODE;

function normalizeString(value, fallback = '') {
  const text = value === undefined || value === null ? '' : String(value).trim();
  return text || fallback;
}

function createDefaultWarehouses() {
  return [
    {
      code: DEFAULT_WAREHOUSE_CODE,
      name: 'Kho chung',
      active: true,
      isDefault: true
    }
  ];
}

function normalizeWarehouse(value = {}) {
  const code = normalizeWarehouseCode(value.code ?? value.warehouseCode);
  return {
    code,
    name: normalizeString(value.name, code === DEFAULT_WAREHOUSE_CODE ? 'Kho chung' : code),
    active: value.active === undefined ? true : Boolean(value.active),
    isDefault: code === DEFAULT_WAREHOUSE_CODE || Boolean(value.isDefault)
  };
}

function normalizeWarehouseList(values = []) {
  const normalized = values.map(normalizeWarehouse);
  if (!normalized.some((warehouse) => warehouse.code === DEFAULT_WAREHOUSE_CODE)) {
    normalized.unshift(createDefaultWarehouses()[0]);
  }
  return normalized.map((warehouse) => ({
    ...warehouse,
    isDefault: warehouse.code === DEFAULT_WAREHOUSE_CODE
  }));
}

function normalizeSignedStock(value) {
  const num = Number(value);
  return Number.isFinite(num) ? roundQuantity(num) : 0;
}

function normalizeInventorySnapshot(snapshot = {}) {
  return {
    ...snapshot,
    warehouseCode: normalizeWarehouseCode(snapshot.warehouseCode),
    productId: normalizeString(snapshot.productId),
    code: normalizeString(snapshot.code),
    name: normalizeString(snapshot.name),
    stockOnHand: normalizeSignedStock(snapshot.stockOnHand)
  };
}

function normalizeInventoryMovement(movement = {}) {
  return {
    ...movement,
    warehouseCode: normalizeWarehouseCode(movement.warehouseCode),
    quantity: roundQuantity(clampNumber(movement.quantity)),
    countedQuantity:
      movement.countedQuantity !== undefined
        ? (movement.kind === 'stock-adjustment'
            ? normalizeSignedStock(movement.countedQuantity)
            : roundQuantity(clampNumber(movement.countedQuantity)))
        : movement.countedQuantity
  };
}

function normalizeInventoryCheck(check = {}, fallbackNumber = 1) {
  const warehouseCode = normalizeWarehouseCode(check.warehouseCode ?? check.code);
  return {
    ...check,
    id: normalizeString(check.id, `check-${String(fallbackNumber).padStart(6, '0')}`),
    code: warehouseCode,
    warehouseCode,
    status: check.status ?? 'draft',
    items: recalculateStandaloneItems(check.items ?? []),
    note: normalizeString(check.note),
    createdAt: normalizeString(check.createdAt, new Date().toISOString())
  };
}

function normalizeProductUnit(unit, index, baseUnitName, basePrice) {
  const name = normalizeString(unit?.name ?? unit?.unit, index === 0 ? baseUnitName : '');
  if (!name) {
    return null;
  }

  const conversionRate = index === 0 ? 1 : Math.max(0.000001, Number(unit?.conversionRate ?? unit?.rate ?? 1) || 1);

  return {
    id: normalizeString(unit?.id, `unit-${index + 1}`),
    name,
    conversionRate,
    barcode: normalizeString(unit?.barcode),
    price: clampNumber(unit?.price ?? (index === 0 ? basePrice : 0)),
    isBase: index === 0 ? true : Boolean(unit?.isBase)
  };
}

function normalizeProductPriceBook(priceBook, index) {
  const name = normalizeString(priceBook?.name, index === 0 ? 'Giá bán lẻ' : '');
  if (!name) {
    return null;
  }

  return {
    id: normalizeString(priceBook?.id, `price-book-${index + 1}`),
    name,
    price: clampNumber(priceBook?.price)
  };
}

function normalizeComboItem(item) {
  const productId = normalizeString(item?.productId);
  if (!productId) {
    return null;
  }

  return {
    productId,
    code: normalizeString(item?.code),
    name: normalizeString(item?.name),
    unit: normalizeString(item?.unit),
    quantity: clampNumber(item?.quantity)
  };
}

function normalizeManualCashbookEntry(entry, fallbackNumber = 1) {
  const amount = Math.round(clampNumber(entry?.amount));
  const type = validCashbookTypes.has(entry?.type) ? entry.type : 'receipt';
  const numericId = String(fallbackNumber).padStart(6, '0');
  const documentId = normalizeString(entry?.documentId);
  const referenceId = normalizeString(entry?.referenceId);
  const paymentAllocations = Array.isArray(entry?.paymentAllocations)
    ? entry.paymentAllocations
        .map((allocation) => ({
          paymentId: normalizeString(allocation?.paymentId),
          paymentDocumentId: normalizeString(allocation?.paymentDocumentId),
          paymentDocumentCode: normalizeString(allocation?.paymentDocumentCode),
          amount: Math.round(clampNumber(allocation?.amount)),
          paymentMethod: normalizeString(allocation?.paymentMethod),
          createdAt: normalizeString(allocation?.createdAt),
          allocationAt: normalizeString(allocation?.allocationAt, normalizeString(allocation?.createdAt))
        }))
        .filter((allocation) => allocation.paymentId && allocation.amount > 0)
    : [];

  return {
    id: normalizeString(entry?.id, `cash-${numericId}`),
    code: normalizeString(entry?.code, `${type === 'receipt' ? 'PT' : 'PC'}${numericId}`),
    createdAt: normalizeString(entry?.createdAt, new Date().toISOString()),
    partnerId: normalizeString(entry?.partnerId),
    partnerName: normalizeString(entry?.partnerName, type === 'receipt' ? 'Khách lẻ' : 'Chi phí cửa hàng'),
    type,
    amount,
    category: normalizeString(entry?.category, type === 'receipt' ? 'Thu khác' : 'Chi khác'),
    paymentMethod: normalizeString(entry?.paymentMethod),
    sourceType: normalizeString(entry?.sourceType, 'manual-cashbook'),
    sourceId: normalizeString(entry?.sourceId, normalizeString(entry?.id, `cash-${numericId}`)),
    ...(documentId ? { documentId } : {}),
    ...(referenceId ? { referenceId } : {}),
    ...(paymentAllocations.length > 0 ? { paymentAllocations } : {}),
    ...(entry?.creator ? { creator: normalizeString(entry?.creator) } : {}),
    ...(entry?.staffName ? { staffName: normalizeString(entry?.staffName) } : {}),
    note: normalizeString(entry?.note)
  };
}

function normalizeCustomerPaymentMethod(value) {
  const normalized = typeof value === 'string' && value.trim().length > 0 ? value.trim() : 'Tiền mặt';
  const aliases = {
    cash: 'Tiền mặt',
    bank: 'Chuyển khoản',
    card: 'Thẻ',
    'tien mat': 'Tiền mặt',
    'chuyen khoan': 'Chuyển khoản',
    the: 'Thẻ'
  };
  const aliasKey = normalized
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
  return aliases[aliasKey] ?? normalized;
}

function normalizeCustomerPaymentNote(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function getCustomerPaymentIdempotencyFingerprint(customerId, amount, paymentMethod, note) {
  return JSON.stringify([
    String(customerId),
    Math.round(clampNumber(amount)),
    normalizeCustomerPaymentMethod(paymentMethod),
    normalizeCustomerPaymentNote(note)
  ]);
}

function normalizeProduct(product, fallbackNumber = 1) {
  const numericId = String(fallbackNumber).padStart(6, '0');
  const unit = normalizeString(product.unit, 'cái');
  const basePrice = clampNumber(product.basePrice ?? product.price);
  const productType = validProductTypes.has(product.productType) ? product.productType : 'goods';
  const units = Array.isArray(product.units)
    ? product.units.map((item, index) => normalizeProductUnit(item, index, unit, basePrice)).filter(Boolean)
    : [];
  const normalizedUnits =
    units.length > 0
      ? units.map((item, index) => ({ ...item, isBase: index === 0 ? true : Boolean(item.isBase) }))
      : [
          {
            id: 'unit-1',
            name: unit,
            conversionRate: 1,
            barcode: normalizeString(product.barcode),
            price: basePrice,
            isBase: true
          }
        ];
  const priceBooks = Array.isArray(product.priceBooks)
    ? product.priceBooks.map(normalizeProductPriceBook).filter(Boolean)
    : [];
  const normalizedPriceBooks =
    priceBooks.length > 0
      ? priceBooks
      : [
          {
            id: 'retail',
            name: 'Giá bán lẻ',
            price: basePrice
          }
        ];

  return {
    id: normalizeString(product.id, `prod-${String(fallbackNumber).padStart(3, '0')}`),
    code: normalizeString(product.code, `SP${numericId}`),
    name: normalizeString(product.name, `Hàng hóa ${numericId}`),
    productType,
    barcode: normalizeString(product.barcode),
    unit,
    basePrice,
    category: normalizeString(product.category, 'Chưa phân loại'),
    brand: normalizeString(product.brand),
    location: normalizeString(product.location),
    description: normalizeString(product.description),
    weight: clampNumber(product.weight),
    averageCost: clampNumber(product.averageCost ?? product.costPrice),
    minStock: clampNumber(product.minStock),
    maxStock: clampNumber(product.maxStock),
    active: product.active === undefined ? true : Boolean(product.active),
    images: Array.isArray(product.images) ? product.images.map((item) => normalizeString(item)).filter(Boolean).slice(0, 5) : [],
    units: normalizedUnits,
    priceBooks: normalizedPriceBooks,
    comboItems: Array.isArray(product.comboItems) ? product.comboItems.map(normalizeComboItem).filter(Boolean) : [],
    stockOnHand: productType === 'service' ? 0 : roundQuantity(normalizeSignedStock(product.stockOnHand))
  };
}

function getLineSaleUnitPrice(item) {
  const basePrice = clampNumber(item.basePrice ?? item.price);
  const discountType = item.discountType ?? 'amount';
  const rawDiscountValue = clampNumber(item.discountValue);
  const discountValue = discountType === 'percent'
    ? Math.min(100, Math.max(0, roundPercent(rawDiscountValue)))
    : rawDiscountValue;
  if (discountValue <= 0) {
    return clampNumber(item.price);
  }

  if (discountType === 'percent') {
    return Math.max(0, Math.round(basePrice * (1 - discountValue / 100)));
  }

  return Math.max(0, Math.round(basePrice - discountValue));
}

function recalculateItems(items = []) {
  const seenIds = new Set();
  return items.map((item, index) => {
    const quantity = roundQuantity(clampNumber(item.quantity));
    const discountType = item.discountType ?? 'amount';
    const rawDiscountValue = clampNumber(item.discountValue);
    const discountValue = discountType === 'percent'
      ? Math.min(100, Math.max(0, roundPercent(rawDiscountValue)))
      : rawDiscountValue;
    const price = Math.round(getLineSaleUnitPrice({ ...item, discountType, discountValue }));
    const originQuantity = item.originQuantity !== undefined ? roundQuantity(clampNumber(item.originQuantity)) : undefined;
    const quantityHint =
      item.quantityHint && originQuantity !== undefined && String(item.quantityHint).trim().startsWith('/')
        ? `/ ${originQuantity}`
        : item.quantityHint;

    const fallbackIndex = index + 1;
    const rawId = item.id !== undefined && item.id !== null ? String(item.id).trim() : '';
    let id = rawId || `line-${fallbackIndex}`;
    if (seenIds.has(id)) {
      let suffix = fallbackIndex;
      while (seenIds.has(`${id}-${suffix}`)) {
        suffix++;
      }
      id = `${id}-${suffix}`;
    }
    seenIds.add(id);

    return {
      ...item,
      id,
      index: item.index ?? item.slotIndex ?? fallbackIndex,
      quantity,
      originQuantity,
      quantityHint,
      price,
      basePrice: Math.round(clampNumber(item.basePrice ?? item.price)),
      discountType,
      discountValue,
      total: Math.round(quantity * price)
    };
  });
}

function getLineUnitConversionRate(item) {
  return Math.max(0.000001, Number(item?.unitConversionRate ?? 1) || 1);
}

function getLineBaseQuantity(item) {
  return roundQuantity(clampNumber(item?.quantity) * getLineUnitConversionRate(item));
}

function getDocumentReceivedAmount(document) {
  return clampNumber(document.receivedAmount ?? document.paidAmount);
}

function getSalesCashbookAmount(document) {
  return clampNumber(document.receivedAmount !== undefined
    ? Math.max(0, clampNumber(document.receivedAmount) - clampNumber(document.changeAmount))
    : Math.min(clampNumber(document.paidAmount), clampNumber(document.amountDueAfterCredit ?? document.total ?? calculateDocumentTotal(document.items, document.discount, document.fee))));
}

function getReturnExtraCashbookAmount(document) {
  // Only exchange/even return documents (returnBalance <= 0) can collect extra cash from customer.
  // Pure cash returns (returnBalance > 0) NEVER generate an extra receipt even if receivedAmount mirrors refundAmount.
  const returnBalance = document.returnBalance !== undefined && document.returnBalance !== null
    ? Number(document.returnBalance)
    : computeReturnBalance(document).returnBalance;
  if (returnBalance > 0) {
    return 0;
  }
  return clampNumber(document.receivedAmount !== undefined
    ? Math.max(0, clampNumber(document.receivedAmount) - clampNumber(document.changeAmount))
    : clampNumber(document.extraPaidAmount));
}

function getCashbookDocumentTimestamp(document) {
  return document.adjustedFromId
    ? document.completedAt ?? document.createdAt ?? document.invoiceDate
    : document.invoiceDate ?? document.completedAt ?? document.createdAt;
}

export function getLineGrossTotal(item) {
  return Math.round(clampNumber(item.quantity) * clampNumber(item.basePrice ?? item.price));
}

function getLineNetTotal(item) {
  return Math.round(clampNumber(item.quantity) * clampNumber(item.price));
}

function getLineDocumentTotal(item) {
  return item.total !== undefined ? Math.round(clampNumber(item.total)) : getLineNetTotal(item);
}

function getLineDiscountTotal(item) {
  return Math.max(0, getLineGrossTotal(item) - getLineNetTotal(item));
}

function getLineCostPriceAtSale(item, products = []) {
  if (item.costPriceAtSale !== undefined) {
    return clampNumber(item.costPriceAtSale);
  }

  const product = products.find((entry) => entry.id === item.productId);
  return clampNumber(product?.averageCost);
}

function calculateLineCostTotal(item, products = []) {
  const product = products.find((entry) => entry.id === item.productId);
  const productType = item.productType ?? product?.productType ?? 'goods';
  if (productType === 'service') {
    return 0;
  }

  if (productType === 'combo') {
    if (item.costPriceAtSale !== undefined) {
      return getLineBaseQuantity(item) * getLineCostPriceAtSale(item, products);
    }

    const comboItems = item.comboItems?.length ? item.comboItems : product?.comboItems ?? [];
    return comboItems.reduce((sum, comboItem) => {
      const component = products.find((entry) => entry.id === comboItem.productId);
      return sum + getLineBaseQuantity(item) * clampNumber(comboItem.quantity) * clampNumber(component?.averageCost);
    }, 0);
  }

  return getLineBaseQuantity(item) * getLineCostPriceAtSale(item, products);
}

function snapshotLineCosts(items = [], products = []) {
  return items.map((item) => {
    const product = products.find((entry) => entry.id === item.productId);
    const productType = item.productType ?? product?.productType ?? 'goods';
    const comboCost =
      productType === 'combo'
        ? (item.comboItems?.length ? item.comboItems : product?.comboItems ?? []).reduce((sum, comboItem) => {
            const component = products.find((entry) => entry.id === comboItem.productId);
            return sum + clampNumber(comboItem.quantity) * clampNumber(component?.averageCost);
          }, 0)
        : undefined;

    return {
      ...item,
      productType,
      unitConversionRate: getLineUnitConversionRate(item),
      costPriceAtSale: productType === 'service' ? 0 : productType === 'combo' ? comboCost : getLineCostPriceAtSale(item, products)
    };
  });
}

function mapDatasetLineItemForDocument(item) {
  const quantity = roundQuantity(item.quantity);
  const originQuantity = item.originQuantity !== undefined ? roundQuantity(item.originQuantity) : undefined;
  const quantityHint =
    originQuantity !== undefined
      ? `/ ${originQuantity}`
      : item.quantityHint && typeof item.quantityHint === 'string' && item.quantityHint.startsWith('/')
        ? `/ ${roundQuantity(item.quantityHint.replace('/', '').trim())}`
        : item.quantityHint;

  return {
    id: item.id,
    index: item.index ?? item.slotIndex ?? 1,
    code: item.code,
    name: item.name,
    unit: item.unit,
    quantity,
    price: item.price,
    basePrice: item.basePrice ?? item.price,
    discountType: item.discountType,
    discountValue: item.discountType === 'percent' && item.discountValue !== undefined && item.discountValue !== null ? Math.min(100, Math.max(0, roundPercent(item.discountValue))) : item.discountValue,
    discountAmount: item.discountAmount,
    total: item.total,
    note: item.note,
    productId: item.productId,
    baseLineId: item.baseLineId,
    originQuantity,
    unitConversionRate: item.unitConversionRate ?? 1,
    costPriceAtSale: item.costPriceAtSale,
    quantityHint
  };
}

function mapCompletedSalesInvoiceForPrint(invoice, customer) {
  return {
    id: invoice.id,
    code: invoice.code,
    kind: invoice.kind ?? 'sales',
    status: invoice.status ?? 'completed',
    customer,
    items: recalculateItems((invoice.items ?? []).map(mapDatasetLineItemForDocument)),
    discount: invoice.discount ?? 0,
    fee: invoice.fee ?? 0,
    paymentMethod: invoice.paymentMethod ?? 'cash',
    receivedAmount: invoice.receivedAmount ?? invoice.paidAmount ?? 0,
    paidAmount: invoice.paidAmount ?? 0,
    changeAmount: invoice.changeAmount ?? 0,
    referenceDocumentId: invoice.referenceDocumentId,
    previousBalance: invoice.previousBalance,
    debtAfter: invoice.debtAfter,
    originalCreatedAt: invoice.originalCreatedAt ?? invoice.createdAt,
    isHistorical: true,
    createdAt: invoice.createdAt,
    completedAt: invoice.completedAt
  };
}

function healDocumentQuantities(document) {
  if (!document || !Array.isArray(document.items)) {
    return document;
  }
  let changed = false;
  const items = document.items.map((item) => {
    const rawQty = item.quantity;
    const roundedQty = rawQty !== undefined ? roundQuantity(rawQty) : undefined;
    const rawOriginQty = item.originQuantity;
    const roundedOriginQty = rawOriginQty !== undefined ? roundQuantity(rawOriginQty) : undefined;
    const rawStock = item.stockOnHand;
    const roundedStock = rawStock !== undefined ? roundQuantity(rawStock) : undefined;
    const rawDiscount = item.discountValue;
    const isPercent = item.discountType === 'percent';
    const roundedDiscount = (isPercent && rawDiscount !== undefined && rawDiscount !== null)
      ? Math.min(100, Math.max(0, roundPercent(rawDiscount)))
      : rawDiscount;

    let nextHint = item.quantityHint;
    if (nextHint && roundedOriginQty !== undefined && String(nextHint).trim().startsWith('/')) {
      nextHint = `/ ${roundedOriginQty}`;
    }

    if (
      (roundedQty !== undefined && roundedQty !== rawQty) ||
      (roundedOriginQty !== undefined && roundedOriginQty !== rawOriginQty) ||
      (roundedStock !== undefined && roundedStock !== rawStock) ||
      (roundedDiscount !== undefined && roundedDiscount !== rawDiscount) ||
      nextHint !== item.quantityHint
    ) {
      changed = true;
      return {
        ...item,
        ...(roundedQty !== undefined ? { quantity: roundedQty } : {}),
        ...(roundedOriginQty !== undefined ? { originQuantity: roundedOriginQty } : {}),
        ...(roundedStock !== undefined ? { stockOnHand: roundedStock } : {}),
        ...(roundedDiscount !== undefined ? { discountValue: roundedDiscount } : {}),
        quantityHint: nextHint
      };
    }
    return item;
  });

  if (!changed) {
    return document;
  }

  return {
    ...document,
    items
  };
}

function buildInventoryMovementsFromPosDocument(document, products, createdAt = new Date().toISOString()) {
  if (document.status !== 'completed') {
    return [];
  }
  const productsById = new Map(products.map((product) => [product.id, product]));
  const movements = [];

  document.items
    .filter((item) => item.productId && clampNumber(item.quantity) > 0)
    .forEach((item, lineIndex) => {
      const product = productsById.get(item.productId);
      const productType = item.productType ?? product?.productType ?? 'goods';
      const movementKind = document.kind === 'return' && item.lineKind === 'exchange' ? 'sales-issue' : document.kind === 'sales' ? 'sales-issue' : 'sales-return';
      const lineKey = item.id || `line-${lineIndex + 1}`;

      if (productType === 'service') {
        return;
      }

      if (productType === 'combo') {
        const comboItems = item.comboItems?.length ? item.comboItems : product?.comboItems ?? [];
        comboItems
          .filter((comboItem) => comboItem.productId && clampNumber(comboItem.quantity) > 0)
          .forEach((comboItem, index) => {
            movements.push({
              id: `${document.id}-${lineKey}-combo-${index + 1}`,
              productId: comboItem.productId,
              warehouseCode: normalizeWarehouseCode(document.warehouseCode),
              kind: movementKind,
              quantity: getLineBaseQuantity(item) * clampNumber(comboItem.quantity),
              documentId: document.id,
              createdAt,
              note: item.note || `Combo ${item.code}`
            });
          });
        return;
      }

      movements.push({
        id: `${document.id}-${lineKey}`,
        productId: item.productId,
        warehouseCode: normalizeWarehouseCode(document.warehouseCode),
        kind: movementKind,
        quantity: getLineBaseQuantity(item),
        documentId: document.id,
        createdAt,
        note: item.note
      });
    });

  return movements;
}

function validateInventoryMovements(movements, products) {
  const productIds = new Set(products.map((product) => product.id));
  const missingMovement = movements.find((movement) => !productIds.has(movement.productId) && !getProductById(movement.productId));
  if (!missingMovement) {
    return;
  }

  const error = new Error('PRODUCT_NOT_FOUND');
  error.details = {
    productId: missingMovement.productId,
    requestedQuantity: clampNumber(missingMovement.quantity)
  };
  throw error;
}

function reverseInventoryMovementKind(kind) {
  if (kind === 'sales-issue' || kind === 'purchase-return') {
    return 'sales-return';
  }

  if (kind === 'sales-return' || kind === 'purchase-receipt') {
    return 'sales-issue';
  }

  return kind;
}

function buildInventoryReversalMovementsFromPosDocument(document, products, createdAt = new Date().toISOString()) {
  return buildInventoryMovementsFromPosDocument({ ...document, status: 'completed' }, products, createdAt).map((movement, index) => ({
    ...movement,
    id: `${document.id}-cancel-${index + 1}`,
    kind: reverseInventoryMovementKind(movement.kind),
    documentId: document.id,
    createdAt,
    note: `Cancel ${document.code ?? document.id}`
  }));
}

function calculateDocumentTotal(items, discount = 0, fee = 0) {
  const grossTotal = items.reduce((sum, item) => {
    const lineTotal = getLineDocumentTotal(item);
    return sum + (item.lineKind === 'exchange' ? -lineTotal : lineTotal);
  }, 0);
  return Math.max(0, Math.round(grossTotal - clampNumber(discount) - clampNumber(fee)));
}

function calculateReturnRevenueContribution(document) {
  const returnValue = clampNumber(
    document.returnValue ??
      (document.items ?? [])
        .filter((item) => item.lineKind !== 'exchange')
        .reduce((sum, item) => sum + getLineDocumentTotal(item), 0)
  );
  const exchangeSales = clampNumber(
    document.exchangeValue ??
      (document.items ?? [])
        .filter((item) => item.lineKind === 'exchange')
        .reduce((sum, item) => sum + getLineDocumentTotal(item), 0)
  );
  const returnDeduction = Math.max(
    0,
    returnValue - clampNumber(document.discount) - clampNumber(document.fee)
  );

  return { exchangeSales, returnDeduction, returnValue };
}

function calculateCustomerRevenueSummary(salesDocuments, returnDocuments) {
  const invoiceSales = salesDocuments.reduce((sum, document) => sum + clampNumber(document.total), 0);
  const returnContribution = returnDocuments.reduce(
    (summary, document) => {
      const contribution = calculateReturnRevenueContribution(document);
      summary.exchangeSales += contribution.exchangeSales;
      summary.returnDeduction += contribution.returnDeduction;
      return summary;
    },
    { exchangeSales: 0, returnDeduction: 0 }
  );
  const totalSales = invoiceSales + returnContribution.exchangeSales;
  const totalReturns = returnContribution.returnDeduction;

  return {
    totalSales,
    totalReturns,
    netRevenue: Math.max(0, totalSales - totalReturns)
  };
}

function isGuestCustomer(customer, fallbackCustomerId) {
  const customerId = customer?.id ?? fallbackCustomerId;
  const code = typeof customer?.code === 'string' ? customer.code.trim().toUpperCase() : '';
  const name = typeof customer?.name === 'string' ? customer.name.trim().toLowerCase() : '';
  return (
    !customerId ||
    customerId === 'guest-new' ||
    customerId === 'khach-le' ||
    customerId === 'KH_MOI' ||
    customerId === 'cust-guest' ||
    code === 'KH_MOI' ||
    code === 'KH0000' ||
    name === 'khách lẻ'
  );
}

function calculateSalesSettlement(document, options = {}) {
  const netTotal = calculateDocumentTotal(document.items ?? [], document.discount, document.fee);
  const orderDepositAmount = Math.min(Math.round(clampNumber(document.orderDepositAmount)), netTotal);
  const amountDueAfterDeposit = Math.max(0, netTotal - orderDepositAmount);

  const isGuest = isGuestCustomer(document.customer, document.customerId);

  let availableCredit = 0;
  let useCredit = !isGuest && document.useCredit !== false;

  if (options && options.liveCredit !== undefined) {
    availableCredit = isGuest ? 0 : clampNumber(options.liveCredit);
    if (options.useCredit !== undefined) {
      useCredit = !isGuest && options.useCredit !== false;
    }
  } else if (!isGuest && document.creditUsed !== undefined) {
    availableCredit = clampNumber(document.creditUsed);
  }

  const requestedCredit = (!isGuest && document.creditUsed !== undefined)
    ? clampNumber(document.creditUsed)
    : availableCredit;

  const creditUsed = useCredit
    ? Math.min(requestedCredit, availableCredit, amountDueAfterDeposit)
    : 0;

  const amountDueAfterCredit = Math.max(0, amountDueAfterDeposit - creditUsed);
  const receivedAmount = Math.round(getDocumentReceivedAmount(document));
  const paidAmount = Math.min(receivedAmount, amountDueAfterCredit);

  const grossExcess = Math.max(0, receivedAmount - amountDueAfterCredit);
  const defaultChange = isGuest ? grossExcess : 0;
  const userChange = document.changeAmount !== undefined ? clampNumber(document.changeAmount) : defaultChange;
  const changeAmount = isGuest ? grossExcess : Math.min(Math.max(0, userChange), grossExcess);
  const retainedExcess = isGuest ? 0 : Math.max(0, grossExcess - changeAmount);

  const priorDebt = isGuest ? 0 : Math.max(0, clampNumber(options.liveDebt ?? document.customer?.debt ?? 0));
  const debtReduction = Math.min(retainedExcess, priorDebt);
  const creditDeposit = Math.max(0, retainedExcess - debtReduction);
  const debtAmount = Math.max(0, amountDueAfterCredit - paidAmount);

  return {
    netTotal,
    orderDepositAmount,
    amountDueAfterDeposit,
    creditUsed,
    amountDueAfterCredit,
    receivedAmount,
    paidAmount,
    changeAmount,
    grossExcess,
    retainedExcess,
    debtReduction,
    creditDeposit,
    debtAmount
  };
}

const RETURN_ALLOCATION_MODES = new Set(['refund', 'debt_offset', 'split', 'auto']);

function createReturnAllocationError(code, details = {}) {
  const error = new Error(code);
  error.code = code;
  error.details = details;
  return error;
}

function createGuestPaymentRequiredError(document, settlement) {
  const remainingAmount = clampNumber(settlement?.debtAmount ?? settlement?.extraDebtAmount);
  const error = new Error('GUEST_PAYMENT_REQUIRED');
  error.code = 'GUEST_PAYMENT_REQUIRED';
  error.details = {
    documentId: document?.id,
    documentCode: document?.code,
    amountDue: clampNumber(settlement?.amountDueAfterCredit ?? settlement?.extraDueAmount),
    receivedAmount: clampNumber(settlement?.receivedAmount),
    remainingAmount
  };
  return error;
}

function readReturnAllocationAmount(value, field) {
  if (value === undefined || value === null) {
    return undefined;
  }
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) {
    throw createReturnAllocationError('INVALID_RETURN_ALLOCATION', { field, value });
  }
  return Math.round(amount);
}

function computeReturnBalance(document) {
  const items = document.items ?? [];
  const returnValue = Math.round(
    items
      .filter((item) => item.lineKind !== 'exchange')
      .reduce((sum, item) => sum + getLineDocumentTotal(item), 0)
  );
  const exchangeValue = Math.round(
    items
      .filter((item) => item.lineKind === 'exchange')
      .reduce((sum, item) => sum + getLineDocumentTotal(item), 0)
  );
  const returnFee = Math.round(clampNumber(document.fee));
  const discount = Math.round(clampNumber(document.discount));
  return {
    returnValue,
    exchangeValue,
    returnFee,
    discount,
    returnBalance: Math.round(returnValue - discount - returnFee - exchangeValue)
  };
}

function calculateReturnSettlement(document, currentSummary) {
  const {
    returnValue,
    exchangeValue,
    returnFee,
    discount,
    returnBalance
  } = computeReturnBalance(document);
  const receivedAmount = Math.round(getDocumentReceivedAmount(document));
  const isGuest = isGuestCustomer(document.customer, document.customerId);
  const liveDebt = isGuest ? 0 : Math.max(0, Math.round(clampNumber(currentSummary?.receivableDebt)));
  const allocationMode = document.allocationMode;
  let debtOffsetAmount = 0;
  let refundAmount = 0;
  let creditDeposit = 0;

  if (allocationMode !== undefined && !RETURN_ALLOCATION_MODES.has(allocationMode)) {
    throw createReturnAllocationError('INVALID_RETURN_ALLOCATION', { allocationMode });
  }

  if (returnBalance > 0) {
    if (isGuest) {
      if (
        (allocationMode !== undefined && allocationMode !== 'refund') ||
        clampNumber(document.debtOffsetAmount) > 0 ||
        (document.refundAmount !== undefined && readReturnAllocationAmount(document.refundAmount, 'refundAmount') !== returnBalance && currentSummary !== undefined)
      ) {
        throw createReturnAllocationError('INVALID_RETURN_ALLOCATION', {
          allocationMode,
          debtOffsetAmount: document.debtOffsetAmount,
          refundAmount: document.refundAmount,
          returnBalance
        });
      }
      debtOffsetAmount = 0;
      refundAmount = returnBalance;
      creditDeposit = 0;
    } else {
      const requestedRefund = readReturnAllocationAmount(document.refundAmount, 'refundAmount');
      const requestedDebtOffset = readReturnAllocationAmount(document.debtOffsetAmount, 'debtOffsetAmount');

      if (requestedDebtOffset !== undefined) {
        if (requestedDebtOffset > returnBalance) {
          throw createReturnAllocationError('RETURN_ALLOCATION_EXCEEDS_VALUE', {
            debtOffsetAmount: requestedDebtOffset,
            returnBalance
          });
        }
        if (currentSummary !== undefined && requestedDebtOffset > liveDebt) {
          throw createReturnAllocationError('RETURN_ALLOCATION_EXCEEDS_DEBT', {
            debtOffsetAmount: requestedDebtOffset,
            liveDebt
          });
        }
      }

      if (requestedRefund !== undefined && requestedRefund > returnBalance) {
        throw createReturnAllocationError('RETURN_ALLOCATION_EXCEEDS_VALUE', {
          refundAmount: requestedRefund,
          returnBalance
        });
      }

      if (allocationMode === 'refund') {
        if (currentSummary !== undefined && requestedDebtOffset !== undefined && requestedDebtOffset > 0) {
          throw createReturnAllocationError('RETURN_ALLOCATION_CONFLICT', {
            allocationMode,
            debtOffsetAmount: requestedDebtOffset,
            returnBalance
          });
        }
        debtOffsetAmount = 0;
        refundAmount = requestedRefund ?? returnBalance;
        if (currentSummary !== undefined && refundAmount !== returnBalance) {
          throw createReturnAllocationError('RETURN_ALLOCATION_CONFLICT', {
            allocationMode,
            debtOffsetAmount,
            refundAmount,
            returnBalance
          });
        }
        creditDeposit = 0;
      } else if (allocationMode === 'debt_offset' || allocationMode === 'split') {
        debtOffsetAmount = requestedDebtOffset !== undefined ? requestedDebtOffset : Math.min(liveDebt, returnBalance);
        refundAmount = requestedRefund !== undefined ? requestedRefund : (returnBalance - debtOffsetAmount);
        if (currentSummary !== undefined && debtOffsetAmount + refundAmount !== returnBalance) {
          throw createReturnAllocationError('RETURN_ALLOCATION_CONFLICT', {
            allocationMode,
            debtOffsetAmount,
            refundAmount,
            returnBalance
          });
        }
        creditDeposit = 0;
      } else {
        // Legacy draft compatibility or Phương án 2 auto-allocation:
        // If explicit refundAmount is provided (Phương án 2), keep retained = returnBalance - refundAmount,
        // offset live debt first, and deposit any remainder into customer credit.
        if (requestedRefund !== undefined) {
          refundAmount = requestedRefund;
          const retained = Math.max(0, returnBalance - refundAmount);
          if (requestedDebtOffset !== undefined) {
            if (requestedDebtOffset > retained) {
              throw createReturnAllocationError('RETURN_ALLOCATION_CONFLICT', {
                allocationMode: allocationMode ?? 'auto',
                debtOffsetAmount: requestedDebtOffset,
                refundAmount,
                returnBalance
              });
            }
            debtOffsetAmount = requestedDebtOffset;
          } else {
            debtOffsetAmount = Math.min(liveDebt, retained);
          }
          creditDeposit = Math.max(0, retained - debtOffsetAmount);
        } else {
          debtOffsetAmount = requestedDebtOffset !== undefined ? requestedDebtOffset : Math.min(liveDebt, returnBalance);
          refundAmount = returnBalance - debtOffsetAmount;
          creditDeposit = Math.max(0, returnBalance - debtOffsetAmount - refundAmount);
        }
      }
    }
  }
  const extraDueAmount = returnBalance < 0 ? Math.abs(returnBalance) : 0;
  const extraPaidAmount = Math.min(receivedAmount, extraDueAmount);
  const extraDebtAmount = Math.max(0, extraDueAmount - extraPaidAmount);

  const grossExcess = returnBalance <= 0 ? Math.max(0, receivedAmount - extraDueAmount) : 0;
  const defaultChange = isGuest ? grossExcess : 0;
  const userChange = document.changeAmount !== undefined ? clampNumber(document.changeAmount) : defaultChange;
  const changeAmount = isGuest ? grossExcess : Math.min(Math.max(0, userChange), grossExcess);
  const retainedExcess = isGuest ? 0 : Math.max(0, grossExcess - changeAmount);
  const priorDebt = isGuest ? 0 : Math.max(0, clampNumber(currentSummary?.receivableDebt ?? document.customer?.debt ?? 0));
  const debtReduction = Math.min(retainedExcess, priorDebt);
  if (returnBalance <= 0) {
    creditDeposit = Math.max(0, retainedExcess - debtReduction);
  }

  return {
    returnValue,
    exchangeValue,
    returnFee,
    discount,
    returnBalance,
    debtOffsetAmount,
    refundAmount,
    extraDueAmount,
    extraPaidAmount,
    extraDebtAmount,
    grossExcess,
    retainedExcess,
    debtReduction,
    creditDeposit,
    changeAmount,
    receivedAmount
  };
}

function getReturnLineKey(item) {
  if (!item) return '';
  const baseLineId = typeof item.baseLineId === 'string' ? item.baseLineId.trim() : '';
  if (baseLineId) return baseLineId;
  const id = typeof item.id === 'string' ? item.id.trim() : typeof item.id === 'number' ? String(item.id) : '';
  if (id) return id;
  const code = typeof item.code === 'string' ? item.code.trim() : '';
  if (code) return code;
  const productId = typeof item.productId === 'string' ? item.productId.trim() : '';
  if (productId) return productId;
  return String(item.index ?? '');
}

function addQuantityToMap(map, key, quantity) {
  map.set(key, roundQuantity(clampNumber(map.get(key)) + clampNumber(quantity)));
}

function buildRemainingReturnItems(items, returnedQuantities) {
  return items.map((item) => {
    const lineKey = getReturnLineKey(item);
    const unitConversionRate = getLineUnitConversionRate(item);
    const originQuantity = roundQuantity(clampNumber(item.originQuantity ?? item.quantity));
    const originBaseQuantity = roundQuantity(originQuantity * unitConversionRate);
    const returnedBaseQuantity = roundQuantity(clampNumber(returnedQuantities.get(lineKey)));
    const remainingQuantity = roundQuantity(Math.max(0, originBaseQuantity - returnedBaseQuantity) / unitConversionRate);

    return {
      ...item,
      lineKind: item.lineKind ?? 'return',
      quantity: 0,
      total: 0,
      originQuantity: remainingQuantity,
      quantityHint: `/ ${remainingQuantity}`
    };
  });
}

function isInvoiceFullyReturned(items = [], returnedQuantities = new Map()) {
  if (!Array.isArray(items) || items.length === 0) {
    return false;
  }
  return items.every((item) => {
    const lineKey = getReturnLineKey(item);
    const unitConversionRate = getLineUnitConversionRate(item);
    const originQuantity = roundQuantity(clampNumber(item.originQuantity ?? item.quantity));
    const originBaseQuantity = roundQuantity(originQuantity * unitConversionRate);
    const returnedBaseQuantity = roundQuantity(clampNumber(returnedQuantities.get(lineKey)));
    const remainingQuantity = roundQuantity((originBaseQuantity - returnedBaseQuantity) / unitConversionRate);
    return remainingQuantity <= 0;
  });
}

function buildDebtEntry({
  id,
  customerId,
  documentId,
  documentCode,
  entryType,
  amount,
  direction,
  createdAt,
  allocationAt,
  updatedAt,
  paymentMethod,
  note,
  idempotencyKey,
  idempotencyFingerprint
}) {
  return {
    id,
    customerId,
    documentId,
    documentCode,
    entryType,
    amount: Math.round(clampNumber(amount)),
    direction,
    createdAt,
    allocationAt: allocationAt ?? createdAt,
    ...(updatedAt ? { updatedAt } : {}),
    ...(paymentMethod ? { paymentMethod } : {}),
    note: note ?? '',
    ...(idempotencyKey ? { idempotencyKey } : {}),
    ...(idempotencyFingerprint ? { idempotencyFingerprint } : {})
  };
}

export function deriveMaxCustomerPaymentSequence(entries = []) {
  if (!Array.isArray(entries)) {
    return 0;
  }

  let maxSequence = 0;
  for (const entry of entries) {
    if (!entry || entry.entryType !== 'debt_payment') {
      continue;
    }

    const candidates = [entry.id, entry.documentId, entry.documentCode];
    for (const val of candidates) {
      if (typeof val !== 'string') {
        continue;
      }
      let match = val.match(/^pay-(\d+)$/);
      if (!match) {
        match = val.match(/^PT(\d+)$/);
      }
      if (match && match[1]) {
        const num = Number.parseInt(match[1], 10);
        if (Number.isSafeInteger(num) && num > maxSequence) {
          maxSequence = num;
        }
      }
    }
  }

  return maxSequence;
}

export function deriveMaxSupplierSequence(sources = {}) {
  let maxSequence = 0;

  const checkValue = (val) => {
    if (typeof val !== 'string') {
      return;
    }
    const trimmed = val.trim();
    let match = trimmed.match(/^sup-(\d+)$/i);
    if (!match) {
      match = trimmed.match(/^NCC(\d+)$/i);
    }
    if (match && match[1]) {
      const num = Number.parseInt(match[1], 10);
      if (Number.isSafeInteger(num) && num > maxSequence) {
        maxSequence = num;
      }
    }
  };

  const suppliers = Array.isArray(sources.suppliers) ? sources.suppliers : [];
  for (const supplier of suppliers) {
    if (!supplier) continue;
    checkValue(supplier.id);
    checkValue(supplier.code);
  }

  const purchaseDocuments =
    sources.purchaseDocuments instanceof Map
      ? Array.from(sources.purchaseDocuments.values())
      : Array.isArray(sources.purchaseDocuments)
        ? sources.purchaseDocuments
        : [];
  for (const doc of purchaseDocuments) {
    if (!doc) continue;
    checkValue(doc.supplierId);
    checkValue(doc.supplier?.id);
    checkValue(doc.supplier?.code);
  }

  const purchaseReturnOrders = Array.isArray(sources.purchaseReturnOrders) ? sources.purchaseReturnOrders : [];
  for (const doc of purchaseReturnOrders) {
    if (!doc) continue;
    checkValue(doc.supplierId);
    checkValue(doc.supplier?.id);
    checkValue(doc.supplier?.code);
  }

  const supplierDebtEntries = Array.isArray(sources.supplierDebtEntries) ? sources.supplierDebtEntries : [];
  for (const entry of supplierDebtEntries) {
    if (!entry) continue;
    checkValue(entry.supplierId);
  }

  return maxSequence;
}

export function deriveMaxDocumentSequence(documents) {
  let maxSequence = 0;
  const docList =
    documents instanceof Map
      ? Array.from(documents.values())
      : Array.isArray(documents)
        ? documents
        : [];

  for (const doc of docList) {
    if (!doc) continue;
    const id = typeof doc === 'string' ? doc : doc.id;
    if (typeof id !== 'string') continue;
    const match = id.match(/^(?:sales|return|draft)-(\d+)$/);
    if (match && match[1]) {
      const num = Number.parseInt(match[1], 10);
      if (Number.isSafeInteger(num) && num > maxSequence) {
        maxSequence = num;
      }
    }
  }

  return maxSequence;
}

export function calculateDebtSummaryFromEntries(entries) {
  const safeEntries = Array.isArray(entries) ? entries : [];

  const debtIncreases = safeEntries
    .filter((entry) => entry.entryType === 'sales_debt' || entry.entryType === 'exchange_debt')
    .reduce((sum, entry) => sum + clampNumber(entry.amount), 0);

  const debtDecreases = safeEntries
    .filter((entry) => entry.entryType === 'return_reduction' || entry.entryType === 'debt_payment')
    .reduce((sum, entry) => sum + clampNumber(entry.amount), 0);

  const directCreditIncreases = safeEntries
    .filter((entry) => entry.entryType === 'credit_deposit' || entry.entryType === 'credit_restore' || entry.entryType === 'customer_refund')
    .reduce((sum, entry) => sum + clampNumber(entry.amount), 0);

  const directCreditDecreases = safeEntries
    .filter((entry) => entry.entryType === 'credit_offset' || entry.entryType === 'credit_refund')
    .reduce((sum, entry) => sum + clampNumber(entry.amount), 0);

  const refundableCredit = safeEntries
    .filter((entry) => entry.entryType === 'customer_refund')
    .reduce((sum, entry) => sum + clampNumber(entry.amount), 0);

  // If debt payments exceeded debt charges (e.g. legacy data or overpaid before split), that excess is available credit
  const uncoveredCreditDecreases = Math.max(0, directCreditDecreases - directCreditIncreases);
  const effectiveDebtDecreases = debtDecreases - uncoveredCreditDecreases;

  const receivableDebt = Math.max(0, debtIncreases - effectiveDebtDecreases);
  const legacyExcessCredit = Math.max(0, effectiveDebtDecreases - debtIncreases);

  const directCreditExcess = Math.max(0, directCreditIncreases - directCreditDecreases);
  const availableCredit = directCreditExcess + legacyExcessCredit;

  const netBalance = receivableDebt - availableCredit;

  return {
    receivableDebt,
    availableCredit,
    refundableCredit,
    netBalance
  };
}

function applyReceivableDebtEntry(balance, entry) {
  const amount = clampNumber(entry.amount);
  if (entry.entryType === 'sales_debt' || entry.entryType === 'exchange_debt') {
    return balance + amount;
  }

  if (entry.entryType === 'return_reduction' || entry.entryType === 'debt_payment') {
    return balance - amount;
  }

  return balance;
}

function getDebtAllocationTimestamp(entry) {
  return parseTimestamp(entry?.allocationAt ?? entry?.createdAt);
}

function orderDebtEntriesForAllocation(entries) {
  const ordered = Array.isArray(entries) ? entries.slice() : [];
  if (ordered.some((entry) => !entry?.allocationAt)) {
    return ordered;
  }
  return ordered.sort(
    (left, right) => getDebtAllocationTimestamp(left) - getDebtAllocationTimestamp(right)
  );
}

export function simplifyDebtDescription(desc, fallback = '') {
  if (!desc || typeof desc !== 'string') return fallback;
  const trimmed = desc.trim();
  const lower = trimmed.toLowerCase();

  // 1. Nhóm điều chỉnh / đảo công nợ kỹ thuật (ưu tiên các trường hợp cụ thể trước)
  if (
    lower.includes('dao hoan tien') ||
    lower.includes('dao cong no tra hang') ||
    ((lower.includes('đảo') || lower.includes('dao ') || lower.includes('điều chỉnh')) &&
      (lower.includes('trả hàng') || lower.includes('tra hang')))
  ) {
    return 'Điều chỉnh trả hàng';
  }
  if (
    lower.includes('dao thu tien') ||
    lower.includes('dao cong no doi hang') ||
    ((lower.includes('đảo') || lower.includes('dao ') || lower.includes('điều chỉnh')) &&
      (lower.includes('đổi hàng') || lower.includes('doi hang')))
  ) {
    return 'Điều chỉnh đổi hàng';
  }
  if (
    lower.startsWith('đảo') ||
    lower.startsWith('dao ') ||
    lower.includes('đảo công nợ') ||
    lower.includes('dao cong no') ||
    lower.includes('đảo nợ') ||
    lower.includes('dao no') ||
    lower.includes('đảo giảm nợ') ||
    lower.includes('điều chỉnh đảo') ||
    lower.includes('dao giao dich')
  ) {
    return 'Điều chỉnh công nợ';
  }
  if (lower.includes('khôi phục nợ') || lower.includes('khoi phuc no')) {
    return 'Điều chỉnh công nợ';
  }
  if (
    lower.includes('hoàn lại dư có') ||
    lower.includes('hủy nạp dư có') ||
    lower.includes('huy nap du co')
  ) {
    return 'Điều chỉnh dư có';
  }
  if (lower.includes('ghi nhận tiền thu nợ đã hoàn')) {
    return 'Điều chỉnh thu nợ';
  }
  if (
    lower.includes('hoàn tiền do điều chỉnh') ||
    lower.includes('hoan tien thu no du') ||
    lower.includes('hoan tien dieu chinh')
  ) {
    return 'Hoàn tiền điều chỉnh';
  }
  if (lower.includes('điều chỉnh áp dụng')) {
    return 'Áp dụng điều chỉnh';
  }

  // 2. Tiền thừa / cấn trừ
  if (lower.includes('cấn trừ tiền thừa') || lower.includes('trừ tiền thừa')) {
    return 'Trừ tiền thừa vào hóa đơn';
  }
  if (lower.includes('thu nợ từ tiền thừa')) {
    return 'Thu nợ từ tiền thừa';
  }
  if (lower.includes('nạp dư có / tiền thanh toán dư') || lower === 'nạp dư có / tiền thanh toán dư') {
    return 'Nạp dư có';
  }
  if (lower.includes('nạp dư có từ tiền thừa')) {
    return 'Nạp dư có';
  }

  // 3. Nghiệp vụ bán lẻ / thanh toán / trả hàng dài dòng
  if (
    lower === 'công nợ phát sinh từ hóa đơn bán' ||
    lower === 'phát sinh nợ bán hàng' ||
    lower === 'bán hàng theo hóa đơn'
  ) {
    return 'Bán hàng';
  }
  if (
    lower === 'thanh toán ngay trên hóa đơn bán' ||
    lower === 'thanh toán tiền hàng'
  ) {
    return 'Thanh toán';
  }
  if (
    lower === 'giảm công nợ từ chứng từ trả hàng' ||
    lower === 'trả hàng (giảm nợ)'
  ) {
    return 'Trả hàng';
  }
  if (lower === 'trả hàng (hoàn tiền)') {
    return 'Hoàn tiền trả hàng';
  }
  if (lower === 'công nợ phát sinh từ đổi hàng') {
    return 'Đổi hàng';
  }
  if (lower === 'thu nợ khách hàng') {
    return 'Thu nợ';
  }
  if (lower.startsWith('thu nợ khách hàng (')) {
    return trimmed.replace(/^thu nợ khách hàng/i, 'Thu nợ');
  }
  if (lower === 'hoàn tiền hđ hủy') {
    return 'Hủy hóa đơn';
  }

  return trimmed;
}

export function isTechnicalDebtEntry(entry) {
  if (!entry) return false;
  const id = String(entry.id || '').toLowerCase();
  if (
    id.includes('-reversal') ||
    id.includes('-cancel-') ||
    id.includes('-revision-') ||
    id.includes('-adjustment')
  ) {
    return true;
  }
  const entryType = String(entry.entryType || '').toLowerCase();
  if (
    entryType === 'sales_payment_refund' ||
    entryType === 'order_deposit' ||
    entryType === 'reversal' ||
    entryType === 'adjustment' ||
    entryType === 'debt_adjustment' ||
    entryType === 'debt_reversal' ||
    entryType === 'credit_restore'
  ) {
    return true;
  }
  const note = String(entry.note || '').toLowerCase().trim();
  if (
    note.startsWith('đảo') ||
    note.startsWith('dao ') ||
    note.includes('đảo nợ') ||
    note.includes('dao no') ||
    note.includes('đảo công nợ') ||
    note.includes('dao cong no') ||
    note.includes('reversal') ||
    note.includes('điều chỉnh công nợ') ||
    note.includes('dieu chinh cong no')
  ) {
    return true;
  }
  return false;
}

function getCustomerDebtEntryEffect(entry) {
  const amount = clampNumber(entry?.amount);
  if (
    entry?.entryType === 'sales_debt' ||
    entry?.entryType === 'exchange_debt' ||
    entry?.entryType === 'credit_offset' ||
    entry?.entryType === 'credit_refund'
  ) {
    return amount;
  }
  if (
    entry?.entryType === 'return_reduction' ||
    entry?.entryType === 'debt_payment' ||
    entry?.entryType === 'credit_deposit' ||
    entry?.entryType === 'credit_restore'
  ) {
    return -amount;
  }
  return 0;
}

function isCrossPeriodTechnicalAdjustment(entry, entries, startMs) {
  if (!isTechnicalDebtEntry(entry) || !entry?.documentId || startMs <= 0) {
    return false;
  }
  if (parseTimestamp(entry.createdAt) < startMs) {
    return false;
  }

  return entries.some((candidate) =>
    candidate !== entry &&
    candidate?.documentId === entry.documentId &&
    !isTechnicalDebtEntry(candidate) &&
    parseTimestamp(candidate.createdAt) < startMs &&
    getCustomerDebtEntryEffect(candidate) !== 0
  );
}

function getEntryLineageInfo(entry) {
  const docId = String(entry?.documentId || entry?.id || '');
  const cleanDocId = docId.replace(/-revision-\d+.*$/, '').replace(/-cancel-.*$/, '');
  const revMatch = cleanDocId.match(/^(.+)-rev-(\d+)$/);
  const rootId = revMatch ? revMatch[1] : cleanDocId;
  const revSeq = revMatch ? Number.parseInt(revMatch[2], 10) : 0;
  const id = String(entry?.id || '').toLowerCase();
  const sourceType = String(entry?.sourceType || '').toLowerCase();
  const isReversal =
    id.includes('-reversal') ||
    id.includes('-cancel-') ||
    id.includes('-revision-') ||
    sourceType === 'pos-revision-reversal' ||
    sourceType === 'pos-revision-refund-ledger';
  const phase = isReversal ? 1 : 0;
  return { rootId, revSeq, phase, id: String(entry?.id || '') };
}

export function compareCustomerDebtEntries(left, right) {
  const leftTime = parseTimestamp(left?.createdAt);
  const rightTime = parseTimestamp(right?.createdAt);
  if (leftTime !== rightTime) {
    return leftTime - rightTime;
  }

  const leftAlloc = parseTimestamp(left?.allocationAt);
  const rightAlloc = parseTimestamp(right?.allocationAt);
  if (leftAlloc > 0 && rightAlloc > 0 && leftAlloc !== rightAlloc) {
    return leftAlloc - rightAlloc;
  }

  const leftInfo = getEntryLineageInfo(left);
  const rightInfo = getEntryLineageInfo(right);

  if (leftInfo.rootId !== rightInfo.rootId) {
    return String(leftInfo.rootId).localeCompare(String(rightInfo.rootId), undefined, { numeric: true });
  }
  if (leftInfo.revSeq !== rightInfo.revSeq) {
    return leftInfo.revSeq - rightInfo.revSeq;
  }
  if (leftInfo.phase !== rightInfo.phase) {
    return leftInfo.phase - rightInfo.phase;
  }
  return String(leftInfo.id).localeCompare(String(rightInfo.id), undefined, { numeric: true });
}

export function calculateDocumentChronologicalBalances(entries, document, documents) {
  const customerId = document?.customer?.id ?? document?.customerId;
  if (!customerId || customerId === 'guest-new' || customerId === 'cust-guest' || customerId === 'KH_MOI' || document?.customer?.code === 'KH_MOI') {
    return {
      previousBalance: 0,
      previousDebt: 0,
      previousCredit: 0,
      previousNetBalance: 0,
      debtAfter: 0,
      creditAfter: 0,
      netBalanceAfter: 0
    };
  }

  if (document?.status === 'cancelled') {
    const prevDebt = clampNumber(document?.previousDebt ?? (clampNumber(document?.previousBalance) > 0 ? document.previousBalance : 0));
    const prevCredit = clampNumber(document?.previousCredit ?? (clampNumber(document?.previousBalance) < 0 ? Math.abs(document.previousBalance) : 0));
    const prevNet = (prevDebt > 0 || prevCredit > 0) ? (prevDebt - prevCredit) : clampNumber(document?.previousNetBalance);
    return {
      previousBalance: prevDebt,
      previousDebt: prevDebt,
      previousCredit: prevCredit,
      previousNetBalance: prevNet,
      debtAfter: prevDebt,
      creditAfter: prevCredit,
      netBalanceAfter: prevNet
    };
  }

  if (document?.adjustedById) {
    const prevDebt = clampNumber(document?.previousDebt ?? (clampNumber(document?.previousBalance) > 0 ? document.previousBalance : 0));
    const prevCredit = clampNumber(document?.previousCredit ?? (clampNumber(document?.previousBalance) < 0 ? Math.abs(document.previousBalance) : 0));
    const prevNet = (prevDebt > 0 || prevCredit > 0) ? (prevDebt - prevCredit) : clampNumber(document?.previousNetBalance);
    const afterDebt = clampNumber(document?.debtAfter ?? (clampNumber(document?.netBalanceAfter) > 0 ? document.netBalanceAfter : 0));
    const afterCredit = clampNumber(document?.creditAfter ?? (clampNumber(document?.netBalanceAfter) < 0 ? Math.abs(document.netBalanceAfter) : 0));
    const afterNet = document?.netBalanceAfter !== undefined ? clampNumber(document.netBalanceAfter) : (afterDebt - afterCredit);
    return {
      previousBalance: prevDebt,
      previousDebt: prevDebt,
      previousCredit: prevCredit,
      previousNetBalance: prevNet,
      debtAfter: afterDebt,
      creditAfter: afterCredit,
      netBalanceAfter: afterNet
    };
  }

  const rootId = document?.revisionOfId ?? (document?.adjustedById ? document?.id : undefined);
  const sameLineageOtherDocIds = new Set();
  const lineageLeafMap = new Map();
  if (documents instanceof Map) {
    for (const d of documents.values()) {
      const root = d.revisionOfId || d.id;
      if (!d.adjustedById) {
        lineageLeafMap.set(root, d);
      }
      if (rootId && (d?.id === rootId || d?.revisionOfId === rootId) && d?.id !== document?.id) {
        sameLineageOtherDocIds.add(d.id);
      }
    }
  } else if (Array.isArray(documents)) {
    for (const d of documents) {
      const root = d.revisionOfId || d.id;
      if (!d.adjustedById) {
        lineageLeafMap.set(root, d);
      }
      if (rootId && (d?.id === rootId || d?.revisionOfId === rootId) && d?.id !== document?.id) {
        sameLineageOtherDocIds.add(d.id);
      }
    }
  }
  if (document?.revisionOfId && document.revisionOfId !== document.id) {
    sameLineageOtherDocIds.add(document.revisionOfId);
  }
  if (document?.adjustedFromId && document.adjustedFromId !== document.id) {
    sameLineageOtherDocIds.add(document.adjustedFromId);
  }

  const isCancelledOrSupersededEntry = (entry) => {
    if (!entry) return false;
    const docId = entry.documentId || entry.referenceId;
    if (!docId) return false;

    // Never filter out the current document being inspected
    if (document?.id && (entry.documentId === document.id || entry.referenceId === document.id || entry.id === document.id)) {
      return false;
    }

    let entryDoc = null;
    if (documents instanceof Map) {
      entryDoc = documents.get(docId);
    } else if (Array.isArray(documents)) {
      entryDoc = documents.find((doc) => doc.id === docId);
    }

    const entryRootId = entryDoc?.revisionOfId ?? entryDoc?.id ?? docId;
    const leafDoc = lineageLeafMap.get(entryRootId);

    // 1. Cancelled lineage: If the document or its active leaf is cancelled, or it is a cancel entry
    if (entryDoc?.status === 'cancelled' || leafDoc?.status === 'cancelled' || String(entry.id).includes('-cancel-')) {
      const entryDocId = entryDoc?.id ?? docId;
      const docEntries = (entries || []).filter(
        (e) => (e.documentId === entryDocId || e.referenceId === entryDocId) && !String(e.id).includes('-auto-cancel-balance')
      );
      let docNet = 0;
      for (const e of docEntries) {
        if (e.direction === 'increase') docNet += clampNumber(e.amount);
        else docNet -= clampNumber(e.amount);
      }
      if (Math.abs(docNet) > 0.01 && entry.entryType === 'sales_debt') {
        return false;
      }
      return true;
    }

    // 2. Intermediate superseded revision of another lineage:
    if (entryRootId !== rootId) {
      if (entryDoc?.adjustedById) {
        return true;
      }
      if (String(entry.id).includes('-revision-')) {
        return true;
      }
    }

    return false;
  };

  const isOtherLineageEntry = (entry) => {
    if (sameLineageOtherDocIds.size === 0) return false;
    if (document?.id && (entry.documentId === document.id || entry.referenceId === document.id)) {
      return false;
    }
    return (
      (entry.documentId && sameLineageOtherDocIds.has(entry.documentId)) ||
      (entry.referenceId && sameLineageOtherDocIds.has(entry.referenceId))
    );
  };

  const customerEntries = (entries || [])
    .filter((entry) => entry.customerId === customerId && !isCancelledOrSupersededEntry(entry) && !isOtherLineageEntry(entry))
    .sort(compareCustomerDebtEntries);

  if (customerEntries.length === 0) {
    const prevDebt = clampNumber(document?.previousDebt ?? (clampNumber(document?.previousBalance) > 0 ? document.previousBalance : 0));
    const prevCredit = clampNumber(document?.previousCredit ?? (clampNumber(document?.previousBalance) < 0 ? Math.abs(document.previousBalance) : 0));
    const prevNet = (prevDebt > 0 || prevCredit > 0) ? (prevDebt - prevCredit) : clampNumber(document?.previousNetBalance);
    const afterDebt = clampNumber(document?.debtAfter ?? (clampNumber(document?.netBalanceAfter) > 0 ? document.netBalanceAfter : 0));
    const afterCredit = clampNumber(document?.creditAfter ?? (clampNumber(document?.netBalanceAfter) < 0 ? Math.abs(document.netBalanceAfter) : 0));
    const afterNet = document?.netBalanceAfter !== undefined ? clampNumber(document.netBalanceAfter) : (afterDebt - afterCredit);
    return {
      previousBalance: prevDebt,
      previousDebt: prevDebt,
      previousCredit: prevCredit,
      previousNetBalance: prevNet,
      debtAfter: afterDebt,
      creditAfter: afterCredit,
      netBalanceAfter: afterNet
    };
  }

  const docId = document?.id;
  const docCode = document?.code;
  const isMatchingEntry = (entry) =>
    Boolean((docId && (entry.documentId === docId || entry.referenceId === docId || entry.id === docId)) ||
    (docCode && entry.documentCode === docCode));

  const firstIndex = customerEntries.findIndex(isMatchingEntry);
  let lastIndex = -1;
  for (let i = customerEntries.length - 1; i >= 0; i -= 1) {
    if (isMatchingEntry(customerEntries[i])) {
      lastIndex = i;
      break;
    }
  }

  if (firstIndex >= 0) {
    const entriesBefore = customerEntries.slice(0, firstIndex);
    const entriesThrough = customerEntries.slice(0, lastIndex + 1);
    const summaryBefore = calculateDebtSummaryFromEntries(entriesBefore);
    const summaryAfter = calculateDebtSummaryFromEntries(entriesThrough);

    const previousDebt = summaryBefore.receivableDebt;
    const previousCredit = summaryBefore.availableCredit;
    const previousNetBalance = summaryBefore.netBalance;
    const previousBalance = previousDebt;

    const debtAfter = summaryAfter.receivableDebt;
    const creditAfter = summaryAfter.availableCredit;
    const netBalanceAfter = summaryAfter.netBalance;

    return {
      previousBalance,
      previousDebt,
      previousCredit,
      previousNetBalance,
      debtAfter,
      creditAfter,
      netBalanceAfter
    };
  }

  // Not in entries yet (e.g. draft)
  const docTimestamp = parseTimestamp(document?.invoiceDate ?? document?.completedAt ?? document?.createdAt);
  let insertIndex = customerEntries.length;
  for (let i = 0; i < customerEntries.length; i += 1) {
    const entry = customerEntries[i];
    const entryTime = parseTimestamp(entry.createdAt);
    if (docTimestamp > 0) {
      if (entryTime > docTimestamp) {
        insertIndex = i;
        break;
      }
      if (entryTime === docTimestamp && docId) {
        const simulatedDocEntry = {
          id: docId,
          documentId: docId,
          createdAt: document?.invoiceDate ?? document?.completedAt ?? document?.createdAt
        };
        if (compareCustomerDebtEntries(entry, simulatedDocEntry) >= 0) {
          insertIndex = i;
          break;
        }
      }
    }
  }

  const entriesBefore = customerEntries.slice(0, insertIndex);
  const summaryBefore = calculateDebtSummaryFromEntries(entriesBefore);
  const previousDebt = summaryBefore.receivableDebt;
  const previousCredit = summaryBefore.availableCredit;
  const previousNetBalance = summaryBefore.netBalance;
  const previousBalance = previousDebt;

  let debtAfter = previousDebt;
  let creditAfter = previousCredit;
  if (document?.kind === 'sales' || !document?.kind) {
    const settlement = calculateSalesSettlement(document, {
      liveCredit: previousCredit,
      liveDebt: previousDebt,
      useCredit: document?.useCredit !== false
    });
    debtAfter = Math.max(0, previousDebt - settlement.debtReduction) + settlement.debtAmount;
    creditAfter = Math.max(0, previousCredit - settlement.creditUsed + settlement.creditDeposit);
  } else if (document?.kind === 'return') {
    let debtReduction = clampNumber(document?.debtOffsetAmount) + clampNumber(document?.debtReduction);
    let extraDebt = clampNumber(document?.extraDebtAmount);
    let creditDep = clampNumber(document?.creditDeposit);
    try {
      const settlement = calculateReturnSettlement(
        document,
        document?.status === 'completed'
          ? {
              receivableDebt: previousDebt,
              availableCredit: previousCredit,
              netBalance: previousNetBalance
            }
          : undefined
      );
      debtReduction = settlement.debtOffsetAmount + settlement.debtReduction;
      extraDebt = settlement.extraDebtAmount;
      creditDep = settlement.creditDeposit;
    } catch {
      // Invalid draft allocations are validated on completeDocument / revisePosDocument, not draft readback
    }
    debtAfter = Math.max(0, previousDebt - debtReduction + extraDebt);
    creditAfter = Math.max(0, previousCredit + creditDep);
  }
  const netBalanceAfter = debtAfter - creditAfter;

  return {
    previousBalance,
    previousDebt,
    previousCredit,
    previousNetBalance,
    debtAfter,
    creditAfter,
    netBalanceAfter
  };
}

function calculateReceivableDebtBeforeDocument(entries, document, documents) {
  return calculateDocumentChronologicalBalances(entries, document, documents).previousDebt;
}

function getDebtPaymentAllocationsForDocument(entries, documentId) {
  const openDebts = [];
  const allocations = [];

  orderDebtEntriesForAllocation(entries)
    .forEach((entry) => {
      const amount = clampNumber(entry.amount);
      if (amount <= 0) {
        return;
      }

      if (entry.entryType === 'sales_debt') {
        openDebts.push({
          documentId: entry.documentId,
          remaining: amount
        });
        return;
      }

      // A document-specific cancellation or revision reversal directly offsets that document's open debt
      if (isTechnicalDebtEntry(entry) && entry.documentId) {
        const targetDebt = openDebts.find((d) => d.documentId === entry.documentId && d.remaining > 0);
        if (targetDebt) {
          const reversed = Math.min(targetDebt.remaining, amount);
          targetDebt.remaining -= reversed;
        }
        return;
      }

      if (entry.entryType !== 'debt_payment' && entry.entryType !== 'return_reduction') {
        return;
      }

      let remainingPayment = amount;
      for (const debt of openDebts) {
        if (remainingPayment <= 0) {
          break;
        }

        const applied = Math.min(debt.remaining, remainingPayment);
        if (debt.documentId === documentId && entry.entryType === 'debt_payment') {
          allocations.push({
            paymentId: entry.id,
            paymentDocumentId: entry.documentId || entry.id,
            paymentDocumentCode: entry.documentCode,
            amount: applied,
            paymentMethod: entry.paymentMethod,
            createdAt: entry.createdAt,
            allocationAt: entry.allocationAt ?? entry.createdAt
          });
        }
        debt.remaining -= applied;
        remainingPayment -= applied;
      }
    });

  return allocations;
}

function selectRefundedPaymentAllocations(allocations, refundAmount) {
  let remainingRefund = clampNumber(refundAmount);
  const refundedAllocations = [];

  // The newest portion of a FIFO debt collection is the excess returned first.
  for (let index = allocations.length - 1; index >= 0 && remainingRefund > 0; index -= 1) {
    const allocation = allocations[index];
    const amount = Math.min(clampNumber(allocation.amount), remainingRefund);
    if (amount <= 0) continue;
    refundedAllocations.push({ ...allocation, amount });
    remainingRefund -= amount;
  }

  return refundedAllocations.reverse();
}

function getDocumentLineageIds(documents, document) {
  const rootId = document?.revisionOfId ?? document?.id;
  const ids = new Set([rootId, document?.id].filter(Boolean));
  const values = documents instanceof Map
    ? Array.from(documents.values())
    : Array.isArray(documents)
      ? documents
      : [];
  for (const candidate of values) {
    if (candidate?.id === rootId || candidate?.revisionOfId === rootId) {
      ids.add(candidate.id);
    }
  }
  return ids;
}

function getRetainedDebtPaymentAllocationsForLineage({
  entries,
  documents,
  cashbookEntries,
  document,
  customerId
}) {
  const lineageIds = getDocumentLineageIds(documents, document);
  const customerEntries = entries.filter((entry) => entry.customerId === customerId);
  const allocationsByPayment = new Map();

  for (const documentId of lineageIds) {
    for (const allocation of getDebtPaymentAllocationsForDocument(customerEntries, documentId)) {
      const key = allocation.paymentId;
      const existing = allocationsByPayment.get(key);
      if (existing) {
        existing.amount += clampNumber(allocation.amount);
      } else {
        allocationsByPayment.set(key, { ...allocation });
      }
    }
  }

  const retained = Array.from(allocationsByPayment.values()).sort((left, right) => {
    const timeDiff = getDebtAllocationTimestamp(left) - getDebtAllocationTimestamp(right);
    if (timeDiff !== 0) return timeDiff;
    return String(left.paymentId).localeCompare(String(right.paymentId));
  });
  const priorRefunds = (cashbookEntries ?? [])
    .filter((entry) =>
      entry.type === 'payment' &&
      entry.sourceType === 'pos-revision-refund' &&
      lineageIds.has(entry.sourceId) &&
      (!entry.partnerId || entry.partnerId === customerId)
    )
    .slice()
    .sort((left, right) => parseTimestamp(left.createdAt) - parseTimestamp(right.createdAt));

  for (const refund of priorRefunds) {
    if (Array.isArray(refund.paymentAllocations) && refund.paymentAllocations.length > 0) {
      for (const refundedAllocation of refund.paymentAllocations) {
        const target = retained.find((allocation) =>
          allocation.paymentId === refundedAllocation.paymentId ||
          (refundedAllocation.paymentDocumentId && allocation.paymentDocumentId === refundedAllocation.paymentDocumentId) ||
          (refundedAllocation.paymentDocumentCode && allocation.paymentDocumentCode === refundedAllocation.paymentDocumentCode)
        );
        if (target) {
          target.amount = Math.max(0, clampNumber(target.amount) - clampNumber(refundedAllocation.amount));
        }
      }
      continue;
    }

    // Legacy revision refunds did not identify their source receipts. Rebuild the
    // same newest-allocation-first consumption used by current revisions.
    let remainingLegacyRefund = clampNumber(refund.amount);
    for (let index = retained.length - 1; index >= 0 && remainingLegacyRefund > 0; index -= 1) {
      const allocation = retained[index];
      const consumed = Math.min(clampNumber(allocation.amount), remainingLegacyRefund);
      allocation.amount -= consumed;
      remainingLegacyRefund -= consumed;
    }
  }

  return retained.filter((allocation) => clampNumber(allocation.amount) > 0);
}

function groupRefundAllocationsByPaymentMethod(allocations, fallbackMethod, directAmount = 0) {
  const groups = new Map();
  const addToGroup = (method, amount, allocation) => {
    const normalizedMethod = normalizeCustomerPaymentMethod(method || fallbackMethod);
    const current = groups.get(normalizedMethod) ?? {
      paymentMethod: normalizedMethod,
      amount: 0,
      paymentAllocations: []
    };
    current.amount += clampNumber(amount);
    if (allocation) current.paymentAllocations.push(allocation);
    groups.set(normalizedMethod, current);
  };

  if (clampNumber(directAmount) > 0) {
    addToGroup(fallbackMethod, directAmount, null);
  }
  for (const allocation of allocations) {
    addToGroup(allocation.paymentMethod, allocation.amount, allocation);
  }

  return Array.from(groups.values()).filter((group) => group.amount > 0);
}

export function findCancelledDocumentLockingPayment({
  customerId,
  paymentEntry,
  customerDebtEntries = [],
  documents = new Map(),
  cashbookEntries = []
}) {
  const customerLedger = customerDebtEntries.filter((e) => e.customerId === customerId);
  const sortedEntries = orderDebtEntriesForAllocation(customerLedger);

  const openDebts = [];
  const targetAllocations = [];
  const paymentIdentity = new Set(
    [paymentEntry.id, paymentEntry.documentId, paymentEntry.documentCode]
      .filter(Boolean)
      .map((value) => String(value))
  );

  const explicitIssuedRefund = (cashbookEntries ?? []).find(
    (entry) =>
      entry.type === 'payment' &&
      (entry.sourceType === 'pos-revision-refund' || entry.sourceType === 'pos-cancel-reversal') &&
      (!entry.partnerId || entry.partnerId === customerId) &&
      Array.isArray(entry.paymentAllocations) &&
      entry.paymentAllocations.some((allocation) =>
        paymentIdentity.has(String(allocation.paymentId || allocation.paymentDocumentId || allocation.paymentDocumentCode || ''))
      )
  );
  if (explicitIssuedRefund) {
    const allocation = explicitIssuedRefund.paymentAllocations.find((item) =>
      paymentIdentity.has(String(item.paymentId || item.paymentDocumentId || item.paymentDocumentCode || ''))
    );
    const revisionDocument = documents instanceof Map
      ? documents.get(explicitIssuedRefund.sourceId)
      : Array.isArray(documents)
        ? documents.find((document) => document.id === explicitIssuedRefund.sourceId)
        : null;
    return {
      locked: true,
      documentId: explicitIssuedRefund.sourceId,
      documentCode: revisionDocument?.code,
      allocatedAmount: clampNumber(allocation?.amount),
      refundAmount: clampNumber(explicitIssuedRefund.amount),
      refundSourceType: explicitIssuedRefund.sourceType
    };
  }

  for (const entry of sortedEntries) {
    const amount = clampNumber(entry.amount);
    if (amount <= 0) continue;

    if (entry.entryType === 'sales_debt') {
      openDebts.push({
        documentId: entry.documentId,
        remaining: amount
      });
      continue;
    }

    // A document-specific cancellation or revision reversal directly offsets that document's debt
    if (isTechnicalDebtEntry(entry) && entry.documentId) {
      const targetDebt = openDebts.find((d) => d.documentId === entry.documentId && d.remaining > 0);
      if (targetDebt) {
        const reversed = Math.min(targetDebt.remaining, amount);
        targetDebt.remaining -= reversed;
      }
      continue;
    }

    if (entry.entryType !== 'debt_payment' && entry.entryType !== 'return_reduction') {
      continue;
    }

    let remainingPayment = amount;
    for (const debt of openDebts) {
      if (remainingPayment <= 0) break;
      if (debt.remaining <= 0) continue;

      const applied = Math.min(debt.remaining, remainingPayment);
      if (entry.id === paymentEntry.id && applied > 0) {
        targetAllocations.push({
          documentId: debt.documentId,
          allocatedAmount: applied
        });
      }
      debt.remaining -= applied;
      remainingPayment -= applied;
    }
  }

  for (const alloc of targetAllocations) {
    const doc = (documents instanceof Map ? documents.get(alloc.documentId) : null) ||
      (Array.isArray(documents) ? documents.find((d) => d.id === alloc.documentId) : null);
    if (doc && doc.status === 'cancelled') {
      // Only lock if a cash refund was actually issued for this cancelled document
      const refundEntry = (cashbookEntries ?? []).find(
        (cb) => cb.sourceId === doc.id && cb.sourceType === 'pos-cancel-reversal' && cb.type === 'payment'
      );
      if (refundEntry && refundEntry.amount > 0) {
        return {
          locked: true,
          documentId: doc.id,
          documentCode: doc.code,
          allocatedAmount: alloc.allocatedAmount,
          refundAmount: refundEntry.amount
        };
      }
    }

    // Compatibility for revision refunds created before allocation metadata existed.
    if (doc?.adjustedById) {
      const refundEntry = (cashbookEntries ?? []).find(
        (cb) =>
          cb.sourceId === doc.adjustedById &&
          cb.sourceType === 'pos-revision-refund' &&
          cb.type === 'payment' &&
          !Array.isArray(cb.paymentAllocations)
      );
      if (refundEntry && refundEntry.amount > 0) {
        const revisionDocument = documents instanceof Map
          ? documents.get(doc.adjustedById)
          : Array.isArray(documents)
            ? documents.find((document) => document.id === doc.adjustedById)
            : null;
        return {
          locked: true,
          documentId: doc.adjustedById,
          documentCode: revisionDocument?.code,
          allocatedAmount: alloc.allocatedAmount,
          refundAmount: refundEntry.amount,
          refundSourceType: refundEntry.sourceType
        };
      }
    }
  }

  return { locked: false };
}

function findCancelledDocumentLockingPaymentReceipt({
  customerId,
  paymentEntries = [],
  customerDebtEntries = [],
  documents = new Map(),
  cashbookEntries = []
}) {
  for (const paymentEntry of paymentEntries) {
    if (paymentEntry.entryType !== 'debt_payment') {
      continue;
    }

    const lockInfo = findCancelledDocumentLockingPayment({
      customerId,
      paymentEntry,
      customerDebtEntries,
      documents,
      cashbookEntries
    });

    if (lockInfo.locked) {
      return {
        ...lockInfo,
        paymentId: paymentEntry.id
      };
    }
  }

  return { locked: false };
}

function getMaxReceivablePaymentAmount(summary) {
  return clampNumber(summary?.receivableDebt);
}

function getMaxSupplierPaymentAmount(supplier) {
  return clampNumber(supplier?.debt);
}

function calculateOrderTotal(order) {
  return calculateDocumentTotal(order.items ?? [], 0, 0);
}

function buildDebtEntriesForCompletedSales(document, settlementParam) {
  const settlement = settlementParam ?? calculateSalesSettlement(document);
  const netTotal = settlement.netTotal;
  const paidAmount = settlement.paidAmount;
  const creditUsed = settlement.creditUsed ?? clampNumber(document.creditUsed);
  const remainingAmount = settlement.debtAmount;
  const createdAt = document.invoiceDate ?? document.completedAt ?? document.createdAt ?? new Date().toISOString();
  const allocationAt = document.completedAt ?? document.createdAt ?? createdAt;
  const customerId = document.customer?.id ?? document.customerId;
  const isGuest = isGuestCustomer(document.customer, customerId);
  const entries = [];

  if (isGuest) {
    return entries;
  }

  if (creditUsed > 0) {
    entries.push(
      buildDebtEntry({
        id: `${document.id}-credit-offset`,
        customerId,
        documentId: document.id,
        documentCode: document.code,
        entryType: 'credit_offset',
        amount: creditUsed,
        direction: 'decrease',
        createdAt,
        allocationAt,
        note: `Cấn trừ tiền thừa vào hóa đơn ${document.code || document.id}`
      })
    );
  }

  if (paidAmount > 0) {
    entries.push(
      buildDebtEntry({
        id: `${document.id}-sales-payment`,
        customerId,
        documentId: document.id,
        documentCode: document.code,
        entryType: 'sales_payment',
        amount: Math.min(paidAmount, netTotal),
        direction: 'decrease',
        createdAt,
        allocationAt,
        paymentMethod: document.paymentMethod ?? 'cash',
        note: 'Thanh toán ngay trên hóa đơn bán'
      })
    );
  }

  if (remainingAmount > 0) {
    entries.push(
      buildDebtEntry({
        id: `${document.id}-sales-debt`,
        customerId,
        documentId: document.id,
        documentCode: document.code,
        entryType: 'sales_debt',
        amount: remainingAmount,
        direction: 'increase',
        createdAt,
        allocationAt,
        note: 'Công nợ phát sinh từ hóa đơn bán'
      })
    );
  }

  if (settlement.debtReduction > 0) {
    entries.push(
      buildDebtEntry({
        id: `${document.id}-excess-debt-payment`,
        customerId,
        documentId: document.id,
        documentCode: document.code,
        entryType: 'debt_payment',
        amount: settlement.debtReduction,
        direction: 'decrease',
        createdAt,
        allocationAt,
        paymentMethod: document.paymentMethod ?? 'cash',
        note: `Thu nợ từ tiền thừa hóa đơn ${document.code || document.id}`
      })
    );
  }

  if (settlement.creditDeposit > 0) {
    entries.push(
      buildDebtEntry({
        id: `${document.id}-excess-credit-deposit`,
        customerId,
        documentId: document.id,
        documentCode: document.code,
        entryType: 'credit_deposit',
        amount: settlement.creditDeposit,
        direction: 'decrease',
        createdAt,
        allocationAt,
        paymentMethod: document.paymentMethod ?? 'cash',
        note: `Nạp dư có từ tiền thừa hóa đơn ${document.code || document.id}`
      })
    );
  }

  return entries;
}

function buildDebtEntriesForCompletedReturn(document, currentSummary) {
  const settlement = calculateReturnSettlement(document, currentSummary);
  const createdAt = document.invoiceDate ?? document.completedAt ?? document.createdAt ?? new Date().toISOString();
  const allocationAt = document.completedAt ?? document.createdAt ?? createdAt;
  const entries = [];
  const reducibleDebt = settlement.debtOffsetAmount;
  const extraDebtAmount = settlement.extraDebtAmount;
  const isGuest = isGuestCustomer(document.customer, document.customerId);

  if (reducibleDebt > 0) {
    entries.push(
      buildDebtEntry({
        id: `${document.id}-return-reduction`,
        customerId: document.customer.id,
        documentId: document.id,
        documentCode: document.code,
        entryType: 'return_reduction',
        amount: reducibleDebt,
        direction: 'decrease',
        createdAt,
        allocationAt,
        note: 'Giảm công nợ từ chứng từ trả hàng'
      })
    );
  }

  if (!isGuest && extraDebtAmount > 0) {
    entries.push(
      buildDebtEntry({
        id: `${document.id}-exchange-debt`,
        customerId: document.customer.id,
        documentId: document.id,
        documentCode: document.code,
        entryType: 'sales_debt',
        amount: extraDebtAmount,
        direction: 'increase',
        createdAt,
        allocationAt,
        note: 'Công nợ phát sinh từ đổi hàng'
      })
    );
  }

  if (!isGuest && settlement.debtReduction > 0) {
    entries.push(
      buildDebtEntry({
        id: `${document.id}-excess-debt-payment`,
        customerId: document.customer.id,
        documentId: document.id,
        documentCode: document.code,
        entryType: 'debt_payment',
        amount: settlement.debtReduction,
        direction: 'decrease',
        createdAt,
        allocationAt,
        paymentMethod: document.paymentMethod ?? 'cash',
        note: `Thu nợ từ tiền thừa đổi hàng ${document.code || document.id}`
      })
    );
  }

  if (!isGuest && settlement.creditDeposit > 0) {
    entries.push(
      buildDebtEntry({
        id: `${document.id}-excess-credit-deposit`,
        customerId: document.customer.id,
        documentId: document.id,
        documentCode: document.code,
        entryType: 'credit_deposit',
        amount: settlement.creditDeposit,
        direction: 'decrease',
        createdAt,
        allocationAt,
        paymentMethod: document.paymentMethod ?? 'cash',
        note:
          settlement.returnBalance > 0
            ? `Nạp dư có từ tiền giữ lại trả hàng ${document.code || document.id}`
            : `Nạp dư có từ tiền thừa đổi hàng ${document.code || document.id}`
      })
    );
  }

  return entries;
}

function buildDebtReversalEntriesForCompletedReturn(document, createdAt, suffix = 'revision', existingEntries = []) {
  const entries = [];
  const customerId = document.customer?.id;
  if (!customerId) {
    return entries;
  }

  const debtOffsetAmount = clampNumber(document.debtOffsetAmount);
  if (debtOffsetAmount > 0) {
    entries.push(
      buildDebtEntry({
        id: `${document.id}-${suffix}-return-reduction-reversal`,
        customerId,
        documentId: document.id,
        documentCode: document.code,
        entryType: 'sales_debt',
        amount: debtOffsetAmount,
        direction: 'increase',
        createdAt,
        note: `Dao cong no tra hang truoc khi dieu chinh ${document.code ?? document.id}`
      })
    );
  }

  const extraDebtAmount = clampNumber(document.extraDebtAmount);
  if (extraDebtAmount > 0) {
    entries.push(
      buildDebtEntry({
        id: `${document.id}-${suffix}-exchange-debt-reversal`,
        customerId,
        documentId: document.id,
        documentCode: document.code,
        entryType: 'return_reduction',
        amount: extraDebtAmount,
        direction: 'decrease',
        createdAt,
        note: `Dao cong no doi hang truoc khi dieu chinh ${document.code ?? document.id}`
      })
    );
  }

  const excessDebtEntry = Array.isArray(existingEntries) ? existingEntries.find((e) => e.id === `${document.id}-excess-debt-payment`) : null;
  const excessDebtPayment = clampNumber(document.debtReduction ?? excessDebtEntry?.amount);
  if (excessDebtPayment > 0) {
    entries.push(
      buildDebtEntry({
        id: `${document.id}-${suffix}-excess-debt-reversal`,
        customerId,
        documentId: document.id,
        documentCode: document.code,
        entryType: 'sales_debt',
        amount: excessDebtPayment,
        direction: 'increase',
        createdAt,
        note: `Khôi phục nợ đổi hàng trước khi điều chỉnh ${document.code ?? document.id}`
      })
    );
  }

  const excessCreditEntry = Array.isArray(existingEntries) ? existingEntries.find((e) => e.id === `${document.id}-excess-credit-deposit`) : null;
  const excessCreditDeposit = clampNumber(document.creditDeposit ?? excessCreditEntry?.amount);
  if (excessCreditDeposit > 0) {
    entries.push(
      buildDebtEntry({
        id: `${document.id}-${suffix}-excess-credit-reversal`,
        customerId,
        documentId: document.id,
        documentCode: document.code,
        entryType: 'credit_offset',
        amount: excessCreditDeposit,
        direction: 'increase',
        createdAt,
        note: `Hủy nạp dư có đổi hàng trước khi điều chỉnh ${document.code ?? document.id}`
      })
    );
  }

  return entries;
}

function buildDebtReversalEntriesForCompletedSales(document, createdAt, suffix = 'revision', existingEntries = []) {
  const entries = [];
  const customerId = document.customer?.id ?? document.customerId;
  if (!customerId) {
    return entries;
  }

  const originalDebt = Math.max(0, clampNumber(document.debtAmount !== undefined ? document.debtAmount : calculateSalesSettlement(document).debtAmount));
  if (originalDebt > 0) {
    entries.push(
      buildDebtEntry({
        id: `${document.id}-${suffix}-debt-reversal`,
        customerId,
        documentId: document.id,
        documentCode: document.code,
        entryType: 'return_reduction',
        amount: originalDebt,
        direction: 'decrease',
        createdAt,
        note: `Đảo công nợ trước khi điều chỉnh ${document.code ?? document.id}`
      })
    );
  }

  const creditUsed = clampNumber(document.creditUsed);
  if (creditUsed > 0) {
    entries.push(
      buildDebtEntry({
        id: `${document.id}-${suffix}-credit-restore`,
        customerId,
        documentId: document.id,
        documentCode: document.code,
        entryType: 'credit_restore',
        amount: creditUsed,
        direction: 'increase',
        createdAt,
        note: `Hoàn lại dư có trước khi điều chỉnh ${document.code ?? document.id}`
      })
    );
  }

  const excessDebtEntry = Array.isArray(existingEntries) ? existingEntries.find((e) => e.id === `${document.id}-excess-debt-payment`) : null;
  const excessDebtPayment = clampNumber(document.debtReduction ?? excessDebtEntry?.amount);
  if (excessDebtPayment > 0) {
    entries.push(
      buildDebtEntry({
        id: `${document.id}-${suffix}-excess-debt-reversal`,
        customerId,
        documentId: document.id,
        documentCode: document.code,
        entryType: 'sales_debt',
        amount: excessDebtPayment,
        direction: 'increase',
        createdAt,
        note: `Khôi phục nợ do điều chỉnh hóa đơn ${document.code ?? document.id}`
      })
    );
  }

  const excessCreditEntry = Array.isArray(existingEntries) ? existingEntries.find((e) => e.id === `${document.id}-excess-credit-deposit`) : null;
  const excessCreditDeposit = clampNumber(document.creditDeposit ?? excessCreditEntry?.amount);
  if (excessCreditDeposit > 0) {
    entries.push(
      buildDebtEntry({
        id: `${document.id}-${suffix}-excess-credit-reversal`,
        customerId,
        documentId: document.id,
        documentCode: document.code,
        entryType: 'credit_offset',
        amount: excessCreditDeposit,
        direction: 'increase',
        createdAt,
        note: `Hủy nạp dư có do điều chỉnh hóa đơn ${document.code ?? document.id}`
      })
    );
  }

  return entries;
}

function validateDocument(document, options = {}) {
  const { forCompletion = false } = options;
  const errors = [];

  if (document.status !== 'draft') {
    errors.push('DOCUMENT_ALREADY_COMPLETED');
  }

  if (!document.items.length) {
    errors.push('DOCUMENT_ITEMS_REQUIRED');
  }

  if (forCompletion && !document.items.some((item) => clampNumber(item.quantity) > 0)) {
    errors.push('DOCUMENT_POSITIVE_QUANTITY_REQUIRED');
  }

  if (document.kind === 'return') {
    const returnedByLine = new Map();
    document.items.filter((item) => item.lineKind !== 'exchange').forEach((item) => {
      const lineKey = getReturnLineKey(item);
      const returnBaseQuantity = getLineBaseQuantity(item);
      addQuantityToMap(returnedByLine, lineKey, returnBaseQuantity);

      if (item.originQuantity !== undefined && returnBaseQuantity > roundQuantity(clampNumber(item.originQuantity) * getLineUnitConversionRate(item))) {
        errors.push('RETURN_QUANTITY_EXCEEDS_ORIGIN');
      }
    });

    returnedByLine.forEach((quantity, lineKey) => {
      const sourceItem = document.items.find((item) => getReturnLineKey(item) === lineKey);
      if (sourceItem?.originQuantity !== undefined && quantity > roundQuantity(clampNumber(sourceItem.originQuantity) * getLineUnitConversionRate(sourceItem))) {
        errors.push('RETURN_QUANTITY_EXCEEDS_ORIGIN');
      }
    });
  }

  return {
    ok: errors.length === 0,
    errors
  };
}

function validateReturnAgainstCompletedQuantities(document, returnedQuantities) {
  const errors = [];
  const currentQuantities = new Map();

  document.items.filter((item) => item.lineKind !== 'exchange').forEach((item) => {
    addQuantityToMap(currentQuantities, getReturnLineKey(item), getLineBaseQuantity(item));
  });

  currentQuantities.forEach((quantity, lineKey) => {
    const sourceItem = document.items.find((item) => getReturnLineKey(item) === lineKey);
    const originQuantity = roundQuantity(clampNumber(sourceItem?.originQuantity) * getLineUnitConversionRate(sourceItem));
    const alreadyReturnedQuantity = roundQuantity(clampNumber(returnedQuantities.get(lineKey)));

    if (originQuantity > 0 && roundQuantity(quantity + alreadyReturnedQuantity) > originQuantity) {
      errors.push('RETURN_QUANTITY_EXCEEDS_ORIGIN');
    }
  });

  return {
    ok: errors.length === 0,
    errors
  };
}

function buildReturnOriginQuantities(items = []) {
  const originQuantities = new Map();

  items.forEach((item) => {
    addQuantityToMap(originQuantities, getReturnLineKey(item), roundQuantity(clampNumber(item.originQuantity ?? item.quantity) * getLineUnitConversionRate(item)));
  });

  return originQuantities;
}

function validatePurchaseDocument(document) {
  const errors = [];

  if (document.status === 'completed') {
    errors.push('DOCUMENT_ALREADY_COMPLETED');
  }

  if (!document.items.length) {
    errors.push('DOCUMENT_ITEMS_REQUIRED');
  }

  if (!document.items.some((item) => clampNumber(item.quantity) > 0)) {
    errors.push('DOCUMENT_POSITIVE_QUANTITY_REQUIRED');
  }

  return {
    ok: errors.length === 0,
    errors
  };
}

function buildPurchaseMovement(document, item, createdAt, lineIndex = 0) {
  const lineKey = item.id || `line-${lineIndex + 1}`;
  return {
    id: `${document.id}-${lineKey}`,
    productId: item.productId,
    warehouseCode: normalizeWarehouseCode(document.warehouseCode),
    kind: 'purchase-receipt',
    quantity: getLineBaseQuantity(item),
    documentId: document.id,
    createdAt,
    note: item.note
  };
}

function buildPurchaseReturnMovement(document, item, createdAt, lineIndex = 0) {
  const lineKey = item.id || `line-${lineIndex + 1}`;
  return {
    id: `${document.id}-${lineKey}`,
    productId: item.productId,
    warehouseCode: normalizeWarehouseCode(document.warehouseCode),
    kind: 'purchase-return',
    quantity: getLineBaseQuantity(item),
    documentId: document.id,
    createdAt,
    note: item.note
  };
}

function calculateItemsTotal(items = []) {
  return items.reduce((sum, item) => sum + multiplyQtyPrice(item.quantity, item.price), 0);
}

function calculateRemainingPayment(total, paidAmount) {
  return Math.max(0, roundMoney(clampNumber(total) - clampNumber(paidAmount)));
}

function recalculateStandaloneItems(items = []) {
  return items.map((item, index) => {
    const quantity = roundQty(clampNumber(item.quantity));
    const price = roundMoney(getLineSaleUnitPrice(item));
    return {
      ...item,
      id: item.id ?? `line-${Date.now()}-${index}`,
      index: item.index ?? index + 1,
      quantity,
      price,
      basePrice: roundMoney(clampNumber(item.basePrice ?? item.price)),
      total: multiplyQtyPrice(quantity, price)
    };
  });
}

function createDefaultStaff() {
  const isProd = process.env.NODE_ENV === 'production';
  const hashIfPresent = (secret) => (secret ? hashSecret(secret) : '');
  return [
    {
      id: 'staff-001',
      code: 'admin_cs01',
      name: 'Quản trị viên',
      phone: process.env.CS01_ADMIN_PHONE || '0901000101',
      department: 'Quản lý',
      status: 'active',
      role: 'admin',
      password: hashIfPresent(process.env.CS01_ADMIN_PASSWORD || (isProd ? '' : 'demo_cs01_pass')),
      pin: hashIfPresent(process.env.CS01_ADMIN_PIN || (isProd ? '' : '6868')),
      createdAt: '2026-04-24T08:00:00.000Z'
    },
    {
      id: 'staff-002',
      code: 'cashier_cs01',
      name: 'Thu ngân',
      phone: process.env.CS01_CASHIER_PHONE || '0901234567',
      department: 'Bán hàng',
      status: 'active',
      role: 'cashier',
      password: hashIfPresent(process.env.CS01_CASHIER_PASSWORD || (isProd ? '' : 'demo_cs01_pass')),
      pin: hashIfPresent(process.env.CS01_CASHIER_PIN || (isProd ? '' : '1111')),
      createdAt: '2026-04-24T08:05:00.000Z'
    },
    {
      id: 'staff-003',
      code: 'NV003',
      name: 'Thủ kho',
      phone: '0901234568',
      department: 'Kho',
      status: 'active',
      role: 'warehouse_manager',
      pin: hashIfPresent(process.env.WAREHOUSE_DEFAULT_PIN || (isProd ? '' : '2222')),
      createdAt: '2026-04-24T08:10:00.000Z'
    }
  ];
}

function buildSupplierDebtEntry({ id, supplierId, documentId, documentCode, entryType, amount, direction, createdAt, paymentMethod, note }) {
  return {
    id,
    supplierId,
    documentId,
    documentCode,
    entryType,
    amount: clampNumber(amount),
    direction,
    createdAt,
    ...(paymentMethod ? { paymentMethod } : {}),
    note: note ?? ''
  };
}

function calculateSupplierDebt(entries) {
  return entries.reduce((balance, entry) => {
    if (entry.direction === 'increase') {
      return balance + clampNumber(entry.amount);
    }

    return balance - clampNumber(entry.amount);
  }, 0);
}

function parseTimestamp(value) {
  if (!value) {
    return 0;
  }

  const raw = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const ms = Date.parse(`${raw}T00:00:00.000+07:00`);
    return Number.isNaN(ms) ? 0 : ms;
  }

  let normalized = raw.includes('T') ? raw : raw.replace(' ', 'T');
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(normalized)) {
    normalized = `${normalized}+07:00`;
  }
  const ms = Date.parse(normalized);
  return Number.isNaN(ms) ? 0 : ms;
}

function formatDateTimeForStatement(value) {
  if (!value) {
    return '';
  }
  const ts = parseTimestamp(value);
  if (!ts) {
    return String(value);
  }
  const date = new Date(ts);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).formatToParts(date);
  const getPart = (type) => parts.find((p) => p.type === type)?.value || '00';
  const hh = getPart('hour') === '24' ? '00' : getPart('hour');
  return `${getPart('day')}/${getPart('month')}/${getPart('year')}\n${hh}:${getPart('minute')}`;
}
function sortByCreatedAtDesc(items) {
  return [...items].sort((left, right) => {
    const rightTime = parseTimestamp(right.invoiceDate ?? right.originalCreatedAt ?? right.completedAt ?? right.createdAt);
    const leftTime = parseTimestamp(left.invoiceDate ?? left.originalCreatedAt ?? left.completedAt ?? left.createdAt);
    return rightTime - leftTime;
  });
}

function getDocumentVersion(document) {
  const value = Number(document?.version);
  return Number.isSafeInteger(value) && value > 0 ? value : 1;
}

function assertDocumentVersion(current, expectedVersion, { required = false } = {}) {
  if (expectedVersion === undefined || expectedVersion === null) {
    if (!required) return;
    const error = new Error('DOCUMENT_VERSION_REQUIRED');
    error.code = 'DOCUMENT_VERSION_REQUIRED';
    error.details = { currentVersion: getDocumentVersion(current) };
    throw error;
  }

  const parsedExpectedVersion = Number(expectedVersion);
  const currentVersion = getDocumentVersion(current);
  if (!Number.isSafeInteger(parsedExpectedVersion) || parsedExpectedVersion <= 0 || parsedExpectedVersion !== currentVersion) {
    const error = new Error('DOCUMENT_VERSION_CONFLICT');
    error.code = 'DOCUMENT_VERSION_CONFLICT';
    error.details = { expectedVersion: parsedExpectedVersion, currentVersion };
    throw error;
  }
}

function captureCustomerMutationState(store) {
  return {
    customerSequence: store.customerSequence,
    customers: store.customers.map((customer) => ({ ...customer })),
    documents: new Map(
      Array.from(store.documents.entries()).map(([id, document]) => [
        id,
        { ...document, customer: document.customer ? { ...document.customer } : document.customer }
      ])
    ),
    businessOrders: store.businessOrders.map((document) => ({
      ...document,
      customer: document.customer ? { ...document.customer } : document.customer
    }))
  };
}

function restoreCustomerMutationState(store, snapshot) {
  store.customerSequence = snapshot.customerSequence;
  store.customers = snapshot.customers;
  store.documents = snapshot.documents;
  store.businessOrders = snapshot.businessOrders;
}

export class PosDocumentsStore {
  isRestoring = false;
  recentDraftCreations = new Map();
  inFlightDraftCreations = new Map();

  findDraftCreationByToken(clientToken) {
    const cached = this.recentDraftCreations.get(clientToken);
    if (cached) {
      const cachedDocument = this.documents.get(cached.documentId);
      if (cachedDocument) {
        return { entry: cached, document: cachedDocument };
      }
      this.recentDraftCreations.delete(clientToken);
    }

    const persistedDocument = Array.from(this.documents.values()).find(
      (document) => document.creationClientToken === clientToken
    );
    if (!persistedDocument) {
      return null;
    }

    const entry = {
      documentId: persistedDocument.id,
      fingerprint: persistedDocument.creationRequestFingerprint ?? '',
      createdAt: Number.isFinite(Date.parse(persistedDocument.creationRequestCreatedAt))
        ? Date.parse(persistedDocument.creationRequestCreatedAt)
        : Date.now()
    };
    this.recentDraftCreations.set(clientToken, entry);
    return { entry, document: persistedDocument };
  }

  pruneRecentDraftCreations() {
    const now = Date.now();
    const MAX_AGE_MS = 5 * 60 * 1000;
    const MAX_ENTRIES = 100;

    for (const [token, entry] of this.recentDraftCreations.entries()) {
      if (now - entry.createdAt > MAX_AGE_MS) {
        this.recentDraftCreations.delete(token);
      }
    }
    if (this.recentDraftCreations.size > MAX_ENTRIES) {
      const oldestKeys = Array.from(this.recentDraftCreations.keys()).slice(0, this.recentDraftCreations.size - MAX_ENTRIES);
      for (const k of oldestKeys) {
        this.recentDraftCreations.delete(k);
      }
    }
  }

  acquireRestoreLock() {
    if (this.isRestoring) {
      const error = new Error('Database is already undergoing restore maintenance');
      error.code = 'DATABASE_RESTORING';
      throw error;
    }
    this.isRestoring = true;
  }

  releaseRestoreLock() {
    this.isRestoring = false;
  }

  hydrateFromSnapshot(runtimeSnapshot) {
    this.savedAt = runtimeSnapshot?.savedAt || new Date().toISOString();
    this.revision = Number(runtimeSnapshot?.revision) || 0;
    this.documents = new Map();
    this.purchaseDocuments = new Map();
    this.inventoryMovements = [];

    this.customers = runtimeSnapshot.customers ?? [];
    this.products = (runtimeSnapshot.products ?? []).map((product, index) => normalizeProduct(product, index + 1));
    this.suppliers = runtimeSnapshot.suppliers ?? [];
    this.returnableInvoices = runtimeSnapshot.returnableInvoices ?? [];
    this.completedSalesInvoices = runtimeSnapshot.completedSalesInvoices ?? [];
    this.purchaseReturnOrders = runtimeSnapshot.purchaseReturnOrders ?? [];
    const rawSequence = runtimeSnapshot.sequence;
    const sanitizedSequence =
      typeof rawSequence === 'number' &&
      Number.isFinite(rawSequence) &&
      rawSequence >= 0 &&
      rawSequence <= Number.MAX_SAFE_INTEGER
        ? Math.floor(rawSequence)
        : 3;
    this.sequence = sanitizedSequence;
    this.purchaseSequence = runtimeSnapshot.purchaseSequence ?? 152;
    this.customerSequence = runtimeSnapshot.customerSequence ?? this.customers.length;
    this.productSequence = runtimeSnapshot.productSequence ?? this.products.length;
    this.customerDebtEntries = runtimeSnapshot.customerDebtEntries ?? [];
    const derivedPaymentSequence = deriveMaxCustomerPaymentSequence(this.customerDebtEntries);
    const rawPaymentSequence = runtimeSnapshot.paymentSequence;
    const sanitizedPaymentSequence =
      typeof rawPaymentSequence === 'number' &&
      Number.isFinite(rawPaymentSequence) &&
      rawPaymentSequence >= 0 &&
      rawPaymentSequence <= Number.MAX_SAFE_INTEGER
        ? Math.floor(rawPaymentSequence)
        : 0;
    this.paymentSequence = Math.max(sanitizedPaymentSequence, derivedPaymentSequence);
    this.supplierDebtEntries = runtimeSnapshot.supplierDebtEntries ?? [];
    const derivedSupplierSequence = deriveMaxSupplierSequence({
      suppliers: this.suppliers,
      purchaseDocuments: runtimeSnapshot.purchaseDocuments,
      purchaseReturnOrders: this.purchaseReturnOrders,
      supplierDebtEntries: this.supplierDebtEntries
    });
    const rawSupplierSequence = runtimeSnapshot.supplierSequence;
    const sanitizedSupplierSequence =
      typeof rawSupplierSequence === 'number' &&
      Number.isFinite(rawSupplierSequence) &&
      rawSupplierSequence >= 0 &&
      rawSupplierSequence <= Number.MAX_SAFE_INTEGER
        ? Math.floor(rawSupplierSequence)
        : 0;
    this.supplierSequence = Math.max(sanitizedSupplierSequence, derivedSupplierSequence);
    this.cashbookEntries = (runtimeSnapshot.cashbookEntries ?? []).map((entry, index) => normalizeManualCashbookEntry(entry, index + 1));
    this.cashbookSequence = runtimeSnapshot.cashbookSequence ?? this.cashbookEntries.length;
    this.cancelledCustomerPayments = (runtimeSnapshot.cancelledCustomerPayments ?? []).slice();
    this.paymentAuditLogs = (runtimeSnapshot.paymentAuditLogs ?? []).slice();
    this.businessOrders = (runtimeSnapshot.businessOrders ?? []).map((order) => {
      const items = recalculateStandaloneItems(order.items ?? []);
      return {
        ...order,
        items,
        paidAmount: Math.min(clampNumber(order.paidAmount), calculateDocumentTotal(items, 0, 0)),
        paymentMethod: order.paymentMethod ?? 'cash'
      };
    });
    this.staff = (runtimeSnapshot.staff ?? (this.disableDefaultSeeds ? [] : createDefaultStaff())).map((member) => {
      if (!member || typeof member !== 'object') return member;
      const next = { ...member };
      if (next.password && !isHashedSecret(next.password)) {
        next.password = hashSecret(next.password);
      }
      if (next.pin && !isHashedSecret(next.pin)) {
        next.pin = hashSecret(next.pin);
      }
      return next;
    });
    const rawOwnerTv = Number(runtimeSnapshot?.ownerTokenVersion);
    this.ownerTokenVersion = Number.isFinite(rawOwnerTv) && rawOwnerTv >= 1 ? Math.floor(rawOwnerTv) : 1;
    const isProd = process.env.NODE_ENV === 'production';
    const hasAdmin = this.staff.some((s) => s.role === 'admin' || s.code === 'NV001' || s.code === 'admin_cs01' || s.code === 'admin_cs02' || /^admin_cs\d{2,3}$/i.test(s.code || '') || s.department === 'Quản lý');
    if (!hasAdmin && !this.disableDefaultSeeds) {
      const rawFallbackPass = process.env.CS01_ADMIN_PASSWORD || (isProd ? '' : 'demo_cs01_pass');
      const rawFallbackPin = process.env.CS01_ADMIN_PIN || (isProd ? '' : '6868');
      this.staff.unshift({
        id: 'staff-001',
        code: 'admin_cs01',
        name: 'Quản trị viên',
        phone: process.env.CS01_ADMIN_PHONE || '0901000101',
        department: 'Quản lý',
        status: 'active',
        role: 'admin',
        password: rawFallbackPass ? hashSecret(rawFallbackPass) : '',
        pin: rawFallbackPin ? hashSecret(rawFallbackPin) : '',
        createdAt: '2026-04-24T08:00:00.000Z'
      });
    }
    this.warehouses = normalizeWarehouseList(runtimeSnapshot.warehouses ?? createDefaultWarehouses());
    this.settings = runtimeSnapshot.settings ?? { allowNegativeStock: true, requirePinForPos: true };
    this.notifications = Array.isArray(runtimeSnapshot.notifications) ? runtimeSnapshot.notifications : [];
    this.inventoryChecks = (runtimeSnapshot.inventoryChecks ?? []).map((check, index) => normalizeInventoryCheck(check, index + 1));
    this.inventoryMovements = (runtimeSnapshot.inventoryMovements ?? []).map(normalizeInventoryMovement);
    this.inventorySnapshots = createInventorySnapshotMap((runtimeSnapshot.inventorySnapshots ?? []).map(normalizeInventorySnapshot));
    this.ensureDefaultSnapshots();
    this.syncProductsFromDefaultWarehouse();
    
    const guestCust = this.customers.find(c => c.id === 'guest-new' || (c.code ?? '').trim().toUpperCase() === 'KH_MOI');
    if (!guestCust && !this.disableDefaultSeeds) {
      this.customers.push({
        id: 'guest-new',
        code: 'KH_MOI',
        name: 'Khách lẻ',
        group: 'Khách lẻ',
        debt: 0,
        createdAt: new Date().toISOString()
      });
    } else if (guestCust) {
      guestCust.name = 'Khách lẻ';
    }

    (runtimeSnapshot.documents ?? []).forEach((document) => {
      const healedDoc = healDocumentQuantities(document);
      if (healedDoc.customer && (
        healedDoc.customer.id === 'guest-new' ||
        healedDoc.customer.code === 'KH_MOI' ||
        healedDoc.customer.name === 'Khách mới' ||
        healedDoc.customer.name === 'KHACH MOI'
      )) {
        healedDoc.customer = {
          ...healedDoc.customer,
          id: healedDoc.customer.id || 'guest-new',
          name: 'Khách lẻ'
        };
      }
      this.documents.set(document.id, {
        ...healedDoc,
        version: getDocumentVersion(document)
      });
    });

    const derivedDocSequence = deriveMaxDocumentSequence(this.documents);
    this.sequence = Math.max(this.sequence, derivedDocSequence);

    (runtimeSnapshot.purchaseDocuments ?? []).forEach((document) => {
      this.purchaseDocuments.set(document.id, healDocumentQuantities(document));
    });

    const migrationResult = migrateLegacyDocumentCodes(this);
    if (migrationResult && migrationResult.migratedCount > 0 && this.runtimeFilePath) {
      try {
        this.persist();
      } catch (err) {
        // Ignored if read-only or in testing environment
      }
    }
    this.healCancelledDocumentsDebtEntries();
  }

  createBackup() {
    this.persist();
    if (this.runtimeFilePath && existsSync(this.runtimeFilePath)) {
      if (extname(this.runtimeFilePath).toLowerCase() === '.sqlite') {
        try {
          const db = openDatabase(this.runtimeFilePath);
          db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
          db.close();
        } catch {
          // ignore checkpoint error if handle is busy
        }
      }
      return readFileSync(this.runtimeFilePath);
    }
    throw new Error('BACKUP_SOURCE_NOT_FOUND: Không tìm thấy file dữ liệu SQLite để sao lưu.');
  }

  reloadFromDisk() {
    const runtimeSnapshot = loadRuntimeSnapshot(this.runtimeFilePath);
    if (!runtimeSnapshot) {
      throw new Error('DATABASE_SNAPSHOT_NOT_FOUND: Không tìm thấy snapshot dữ liệu hợp lệ trong file runtime.');
    }
    this.hydrateFromSnapshot(runtimeSnapshot);
    return true;
  }

  loadDataset() {
    return this.reloadFromDisk();
  }

  constructor(options = {}) {
    const seedDocuments = Array.isArray(options) ? options : options.seedDocuments;
    const disableDiskLoad = Boolean(!Array.isArray(options) && (options.disableDiskLoad || options.runtimeFilePath === null));
    this.disableDefaultSeeds = Boolean(!Array.isArray(options) && options.disableDefaultSeeds);
    this.runtimeFilePath = disableDiskLoad
      ? null
      : getRuntimeFilePath(Array.isArray(options) ? undefined : options.runtimeFilePath);
    this.documents = new Map();
    this.purchaseDocuments = new Map();
    this.inventoryMovements = [];
    const runtimeSnapshot = this.runtimeFilePath ? loadRuntimeSnapshot(this.runtimeFilePath) : null;

    if (runtimeSnapshot) {
      this.hydrateFromSnapshot(runtimeSnapshot);
      return;
    }

    this.ownerTokenVersion = 1;

    this.savedAt = new Date().toISOString();
    this.revision = 0;

    this.customers = getCustomers();
    this.products = getProducts().map((product, index) => normalizeProduct(product, index + 1));
    this.suppliers = getSuppliers();
    this.returnableInvoices = getReturnableInvoices();
    this.completedSalesInvoices = getCompletedSalesInvoices();
    this.purchaseReturnOrders = getPurchaseReturnOrders();
    this.sequence = 3;
    this.purchaseSequence = 152;
    this.customerSequence = this.customers.length;
    this.productSequence = this.products.length;
    this.customerDebtEntries = [];
    this.paymentSequence = 0;
    this.supplierDebtEntries = [];
    this.supplierSequence = deriveMaxSupplierSequence({
      suppliers: this.suppliers,
      purchaseDocuments: this.purchaseDocuments,
      purchaseReturnOrders: this.purchaseReturnOrders,
      supplierDebtEntries: this.supplierDebtEntries
    });
    this.cashbookEntries = [];
    this.cashbookSequence = 0;
    this.cancelledCustomerPayments = [];
    this.paymentAuditLogs = [];
    this.businessOrders = [];
    this.staff = createDefaultStaff();
    this.inventoryChecks = [];
    this.warehouses = createDefaultWarehouses();
    this.settings = { allowNegativeStock: true, requirePinForPos: true };
    this.notifications = [];

    this.inventorySnapshots = createInventorySnapshotMap(
      this.products.map((product) => ({
        productId: product.id,
        warehouseCode: DEFAULT_WAREHOUSE_CODE,
        code: product.code,
        name: product.name,
        stockOnHand: normalizeSignedStock(product.stockOnHand)
      }))
    );

    const defaults = seedDocuments ?? getDraftDocumentSeeds();

    defaults.forEach((document) => {
      this.documents.set(document.id, {
        ...document,
        version: getDocumentVersion(document)
      });
    });
    this.sequence = Math.max(this.sequence, deriveMaxDocumentSequence(this.documents));

    getPurchaseDocumentSeeds().forEach((document) => {
      this.purchaseDocuments.set(document.id, document);
    });

    this.completedSalesInvoices.forEach((document) => {
      const mappedDocument = {
        ...document,
        customer: this.getCustomerById(document.customerId)
      };
      this.customerDebtEntries.push(...buildDebtEntriesForCompletedSales(mappedDocument));
    });

    this.persist();
  }

  toRuntimeSnapshot() {
    this.syncCustomerDebtProjection();
    return {
      savedAt: this.savedAt,
      revision: this.revision,
      customers: this.customers,
      products: this.products,
      suppliers: this.suppliers,
      returnableInvoices: this.returnableInvoices,
      completedSalesInvoices: this.completedSalesInvoices,
      purchaseReturnOrders: this.purchaseReturnOrders,
      documents: Array.from(this.documents.values()),
      purchaseDocuments: Array.from(this.purchaseDocuments.values()),
      customerDebtEntries: this.customerDebtEntries,
      supplierDebtEntries: this.supplierDebtEntries,
      cashbookEntries: this.cashbookEntries,
      cashbookSequence: this.cashbookSequence,
      cancelledCustomerPayments: this.cancelledCustomerPayments,
      paymentAuditLogs: this.paymentAuditLogs,
      businessOrders: this.businessOrders,
      staff: this.staff,
      ownerTokenVersion: this.ownerTokenVersion ?? 1,
      warehouses: this.warehouses,
      settings: this.settings,
      notifications: this.notifications || [],
      inventoryChecks: this.inventoryChecks,
      inventorySnapshots: Array.from(this.inventorySnapshots.values()),
      inventoryMovements: this.inventoryMovements,
      sequence: this.sequence,
      purchaseSequence: this.purchaseSequence,
      customerSequence: this.customerSequence,
      productSequence: this.productSequence,
      paymentSequence: this.paymentSequence,
      supplierSequence: this.supplierSequence
    };
  }

  persist() {
    if (this.isRestoring) {
      const error = new Error('Cannot persist while database is undergoing restore maintenance');
      error.code = 'DATABASE_RESTORING';
      throw error;
    }
    const now = new Date().toISOString();
    if (this.savedAt && now <= this.savedAt) {
      const dateObj = new Date(this.savedAt);
      dateObj.setMilliseconds(dateObj.getMilliseconds() + 1);
      this.savedAt = dateObj.toISOString();
    } else {
      this.savedAt = now;
    }
    this.revision = (this.revision || 0) + 1;
    if (this.runtimeFilePath) {
      saveRuntimeSnapshot(this.runtimeFilePath, this.toRuntimeSnapshot());
    }
  }

  getSnapshotKey(productId, warehouseCode = DEFAULT_WAREHOUSE_CODE) {
    return getInventorySnapshotKey(productId, warehouseCode);
  }

  ensureWarehouse(code = DEFAULT_WAREHOUSE_CODE) {
    const warehouseCode = normalizeWarehouseCode(code);
    const existing = this.warehouses.find((warehouse) => warehouse.code === warehouseCode);
    if (existing) {
      return existing;
    }

    const warehouse = normalizeWarehouse({ code: warehouseCode });
    this.warehouses = [...this.warehouses, warehouse];
    return warehouse;
  }

  listWarehouses() {
    return normalizeWarehouseList(this.warehouses).sort((left, right) => Number(right.isDefault) - Number(left.isDefault) || left.code.localeCompare(right.code));
  }

  createWarehouse(payload = {}) {
    const warehouse = normalizeWarehouse(payload);
    const existing = this.warehouses.find((item) => item.code === warehouse.code);
    if (existing) {
      return existing;
    }

    this.warehouses = [...this.warehouses, warehouse];
    this.persist();
    return warehouse;
  }

  ensureDefaultSnapshots() {
    this.products.forEach((product) => {
      const key = this.getSnapshotKey(product.id, DEFAULT_WAREHOUSE_CODE);
      if (!this.inventorySnapshots.has(key)) {
        this.inventorySnapshots.set(key, {
          productId: product.id,
          warehouseCode: DEFAULT_WAREHOUSE_CODE,
          code: product.code,
          name: product.name,
          stockOnHand: roundQuantity(normalizeSignedStock(product.stockOnHand))
        });
      }
    });
  }

  getInventorySnapshot(productId, warehouseCode = DEFAULT_WAREHOUSE_CODE) {
    return this.inventorySnapshots.get(this.getSnapshotKey(productId, warehouseCode));
  }

  syncProductsFromDefaultWarehouse() {
    this.products = this.products.map((product) => {
      const snapshot = this.getInventorySnapshot(product.id, DEFAULT_WAREHOUSE_CODE);
      return snapshot ? { ...product, stockOnHand: normalizeSignedStock(snapshot.stockOnHand) } : product;
    });
  }

  list() {
    const liveDocuments = Array.from(this.documents.values())
      .filter((document) => !document.adjustedById)
      .map((document) => {
        const rootId = document.revisionOfId;
        const rootDoc = rootId ? this.documents.get(rootId) : null;
        const originalCreatedAt = document.originalCreatedAt ?? rootDoc?.originalCreatedAt ?? rootDoc?.createdAt ?? document.createdAt;
        return {
          id: document.id,
          code: document.code,
          kind: document.kind,
          status: document.status,
          customerCode: document.customer.code,
          customerName: document.customer.name,
          lineCount: document.items.length,
          originalCreatedAt,
          createdAt: document.createdAt,
          completedAt: document.completedAt,
          invoiceDate: document.invoiceDate,
          revisionOfId: document.revisionOfId,
          adjustedById: document.adjustedById
        };
      });
    const liveIds = new Set(liveDocuments.map((document) => document.id));
    const completedHistory = this.completedSalesInvoices
      .filter((invoice) => !liveIds.has(invoice.id))
      .map((invoice) => {
        const customer = this.getCustomerById(invoice.customerId);
        const rootId = invoice.revisionOfId;
        const rootDoc = rootId ? this.documents.get(rootId) : null;
        const originalCreatedAt = invoice.originalCreatedAt ?? rootDoc?.originalCreatedAt ?? rootDoc?.createdAt ?? invoice.createdAt;
        return {
          id: invoice.id,
          code: invoice.code,
          kind: invoice.kind ?? 'sales',
          status: invoice.status ?? 'completed',
          customerCode: customer?.code ?? invoice.customerId,
          customerName: customer?.name ?? invoice.customerId,
          lineCount: (invoice.items ?? []).length,
          originalCreatedAt,
          createdAt: invoice.createdAt,
          completedAt: invoice.completedAt
        };
      });

    return sortByCreatedAtDesc([...completedHistory, ...liveDocuments]);
  }

  listDocumentDetails(options = {}) {
    const limit = typeof options?.limit === 'number' && options.limit > 0 ? options.limit : null;
    let summaries = this.list();
    if (limit) {
      summaries = summaries.slice(0, limit);
    }
    return summaries
      .map((item) => this.getPosDocumentById(item.id) || this.getById(item.id))
      .filter(Boolean);
  }

  findCustomerById(customerId) {
    return this.customers.find((customer) => customer.id === customerId) ?? null;
  }

  hydrateCustomerDebt(customer) {
    if (!customer) {
      return null;
    }

    if (customer.id === 'guest-new' || customer.code === 'KH_MOI') {
      return {
        ...customer,
        debt: 0,
        credit: 0,
        netBalance: 0,
        active: customer.active === undefined ? true : Boolean(customer.active)
      };
    }

    const summary = calculateDebtSummaryFromEntries(this.customerDebtEntries.filter((entry) => entry.customerId === customer.id));
    return {
      ...customer,
      debt: summary.receivableDebt,
      credit: summary.availableCredit,
      netBalance: summary.netBalance,
      active: customer.active === undefined ? true : Boolean(customer.active)
    };
  }

  syncCustomerDebtProjection(customerId) {
    if (customerId) {
      const customer = this.findCustomerById(customerId);
      if (customer) {
        if (customer.id === 'guest-new' || customer.code === 'KH_MOI') {
          customer.debt = 0;
          customer.credit = 0;
          customer.netBalance = 0;
          return;
        }
        const entries = this.customerDebtEntries.filter((entry) => entry.customerId === customer.id);
        const summary = calculateDebtSummaryFromEntries(entries);
        customer.debt = summary.receivableDebt;
        customer.credit = summary.availableCredit;
        customer.netBalance = summary.netBalance;
      }
      return;
    }

    const debtByCustomer = new Map();
    for (const entry of this.customerDebtEntries) {
      if (!debtByCustomer.has(entry.customerId)) {
        debtByCustomer.set(entry.customerId, []);
      }
      debtByCustomer.get(entry.customerId).push(entry);
    }
    for (const customer of this.customers) {
      if (customer.id === 'guest-new' || customer.code === 'KH_MOI') {
        customer.debt = 0;
        customer.credit = 0;
        customer.netBalance = 0;
        continue;
      }
      const entries = debtByCustomer.get(customer.id) || [];
      const summary = calculateDebtSummaryFromEntries(entries);
      customer.debt = summary.receivableDebt;
      customer.credit = summary.availableCredit;
      customer.netBalance = summary.netBalance;
    }
  }

  healCancelledDocumentsDebtEntries() {
    let mutated = false;
    // Heal legacy excess-credit-reversal entries whose direction was previously saved as 'decrease'
    // instead of 'increase' (which opposes credit_deposit's 'decrease').
    for (const entry of this.customerDebtEntries) {
      if (
        entry?.entryType === 'credit_offset' &&
        String(entry?.id || '').includes('-excess-credit-reversal') &&
        entry.direction !== 'increase'
      ) {
        entry.direction = 'increase';
        mutated = true;
      }
    }

    const allDocs = Array.from(this.documents.values());
    const cancelledDocs = allDocs.filter((d) => d.status === 'cancelled');

    for (const doc of cancelledDocs) {
      const custId = doc.customer?.id ?? doc.customerId;
      const isGuest = isGuestCustomer(doc.customer, custId);

      if (isGuest) {
        const guestEntries = this.customerDebtEntries.filter((e) => e.documentId === doc.id || e.documentCode === doc.code);
        if (guestEntries.length > 0) {
          this.customerDebtEntries = this.customerDebtEntries.filter((e) => !(e.documentId === doc.id || e.documentCode === doc.code));
          mutated = true;
        }
        continue;
      }

      // Check if this document has cash refund in cashbook from cancellation
      const cashRefunds = (this.cashbookEntries || []).filter(
        (cb) => cb.sourceId === doc.id && cb.sourceType === 'pos-cancel-reversal' && cb.type === 'payment'
      );
      const cashRefundTotal = cashRefunds.reduce((sum, cb) => sum + clampNumber(cb.amount), 0);

      const docEntries = this.customerDebtEntries.filter(
        (e) => (e.documentId === doc.id || e.documentCode === doc.code) && !String(e.id).includes('-auto-cancel-balance')
      );
      let net = 0;
      for (const e of docEntries) {
        if (e.direction === 'increase') net += e.amount;
        else net -= e.amount;
      }

      const hasPaymentRefundEntry = docEntries.some(
        (e) => e.entryType === 'sales_payment_refund' || String(e.id).includes('-cancel-sales-payment-reversal')
      );
      const effectiveCashRefund = hasPaymentRefundEntry ? 0 : cashRefundTotal;
      let unrefundedNet;
      if (net > 0) {
        unrefundedNet = Math.max(0, net - effectiveCashRefund);
      } else {
        unrefundedNet = net;
      }
      const reversalId = `${doc.id}-auto-cancel-balance`;

      if (Math.abs(unrefundedNet) <= 0.01) {
        if (this.customerDebtEntries.some((e) => e.id === reversalId)) {
          this.customerDebtEntries = this.customerDebtEntries.filter((e) => e.id !== reversalId);
          mutated = true;
        }
        continue;
      }

      if (Math.abs(unrefundedNet) > 0.01) {
        if (!this.customerDebtEntries.some((e) => e.id === reversalId)) {
          const direction = unrefundedNet > 0 ? 'decrease' : 'increase';
          const amount = Math.abs(unrefundedNet);
          this.customerDebtEntries.push({
            id: reversalId,
            customerId: custId,
            documentId: doc.id,
            documentCode: doc.code,
            entryType: direction === 'decrease' ? 'return_reduction' : 'sales_debt',
            amount,
            direction,
            createdAt: doc.cancelledAt || doc.metadata?.cancelledAt || new Date().toISOString(),
            note: `Cân bằng công nợ đơn hủy ${doc.code || doc.id}`
          });
          mutated = true;
        }
      }
    }

    if (mutated) {
      this.syncCustomerDebtProjection();
    }
    return mutated;
  }

  getDocumentChronologicalBalances(document) {
    return calculateDocumentChronologicalBalances(this.customerDebtEntries, document, this.documents);
  }

  getCustomerReceivableDebtBeforeDocument(document) {
    return this.getDocumentChronologicalBalances(document).previousDebt;
  }

  normalizeReturnDraftLineIdentities(document) {
    if (!document || document.kind !== 'return' || document.status !== 'draft' || !Array.isArray(document.items) || !document.referenceDocumentId) {
      return document;
    }

    const baseLineCounts = new Map();
    document.items.forEach((item) => {
      const baseId = typeof item.baseLineId === 'string' ? item.baseLineId.trim() : '';
      if (baseId) {
        baseLineCounts.set(baseId, (baseLineCounts.get(baseId) ?? 0) + 1);
      }
    });

    const hasDuplicateBaseLineId = Array.from(baseLineCounts.values()).some((count) => count > 1);
    if (!hasDuplicateBaseLineId) {
      return document;
    }

    const sourceInvoice = this.documents.get(document.referenceDocumentId);
    if (!sourceInvoice || !Array.isArray(sourceInvoice.items)) {
      return document;
    }

    const sourceItemIds = new Set(sourceInvoice.items.map((item) => item.id));
    let changed = false;
    const items = document.items.map((item) => {
      if (sourceItemIds.has(item.id) && item.baseLineId !== item.id) {
        changed = true;
        return {
          ...item,
          baseLineId: item.id
        };
      }
      return item;
    });

    if (!changed) {
      return document;
    }

    return {
      ...document,
      items
    };
  }

  getById(id) {
    const document = this.documents.get(id);
    if (!document) {
      return null;
    }

    const healedDoc = healDocumentQuantities(document);
    const normalizedDoc = this.normalizeReturnDraftLineIdentities(healedDoc);
    const balances = this.getDocumentChronologicalBalances(normalizedDoc);
    const rootId = normalizedDoc.revisionOfId;
    const rootDoc = rootId ? (this.documents.get(rootId) || this.completedSalesInvoices.find((inv) => inv.id === rootId || inv.code === rootId)) : null;
    const originalCreatedAt = normalizedDoc.originalCreatedAt ?? rootDoc?.originalCreatedAt ?? rootDoc?.createdAt ?? normalizedDoc.createdAt;

    return {
      ...normalizedDoc,
      originalCreatedAt,
      ...balances,
      customer: this.hydrateCustomerDebt(normalizedDoc.customer) ?? normalizedDoc.customer
    };
  }

  getPosDocumentById(id) {
    const doc = this.getById(id) ?? this.getPrintablePosDocumentById(id);
    if (!doc) return null;
    const balances = this.getDocumentChronologicalBalances(doc);
    let result = {
      ...doc,
      ...balances
    };
    if (result.kind === 'sales') {
      result.hasCompletedReturn = this.hasCompletedReturnForDocument(result.id);
    }
    if (result.kind === 'return' && result.referenceDocumentId && !result.referenceDocumentCode) {
      const refDoc = this.getById(result.referenceDocumentId) ?? this.completedSalesInvoices.find((invoice) => invoice.id === result.referenceDocumentId || invoice.code === result.referenceDocumentId);
      if (refDoc && refDoc.code) {
        result.referenceDocumentCode = refDoc.code;
      }
    }
    return result;
  }

  getReportDocument(id) {
    const live = this.documents.get(id);
    if (live) {
      const healedDoc = healDocumentQuantities(live);
      return this.normalizeReturnDraftLineIdentities(healedDoc);
    }
    const historical = this.completedSalesInvoices.find((inv) => inv.id === id || inv.code === id);
    if (historical) {
      const customer = this.getCustomerById(historical.customerId);
      return mapCompletedSalesInvoiceForPrint(historical, customer);
    }
    return null;
  }

  getPrintablePosDocumentById(id) {
    const liveDocument = this.getById(id);
    if (liveDocument) {
      const balances = this.getDocumentChronologicalBalances(liveDocument);
      return {
        ...liveDocument,
        ...balances
      };
    }

    const completedSalesInvoice = this.completedSalesInvoices.find((invoice) => invoice.id === id || invoice.code === id);
    if (!completedSalesInvoice) {
      return null;
    }

    const customer = this.getCustomerById(completedSalesInvoice.customerId);
    if (!customer) {
      return null;
    }

    const mapped = mapCompletedSalesInvoiceForPrint(completedSalesInvoice, customer);
    const balances = this.getDocumentChronologicalBalances(mapped);
    return {
      ...mapped,
      ...balances
    };
  }

  getCustomers() {
    return this.customers.map((customer) => this.hydrateCustomerDebt(customer));
  }

  getProducts() {
    return this.products;
  }

  getSuppliers() {
    return this.suppliers.map((supplier) => this.hydrateSupplierDebt(supplier));
  }

  getReturnableInvoices() {
    const seededIds = new Set(this.returnableInvoices.map((invoice) => invoice.id));
    const liveCompletedSales = Array.from(this.documents.values())
      .filter((document) => document.kind === 'sales' && document.status === 'completed')
      .filter((document) => !document.adjustedById)
      .filter((document) => !seededIds.has(document.id))
      .map((document) => {
        const returnedQuantities = this.getReturnedQuantitiesByReference(document.id);
        const isFullyReturned = isInvoiceFullyReturned(document.items, returnedQuantities);
        return {
          id: document.id,
          code: document.code,
          createdAt: document.invoiceDate ?? document.completedAt ?? document.createdAt,
          customerId: document.customer.id,
          customerName: document.customer.name,
          staff: document.staff || 'Quản trị viên',
          total: calculateDocumentTotal(document.items, document.discount, document.fee),
          isFullyReturned,
          items: (document.items ?? []).map((item) => {
            const product = this.products.find((p) => p.id === item.productId);
            const barcodes = [
              item.barcode,
              product?.barcode,
              ...(product?.units ?? []).map((u) => u.barcode)
            ].filter(Boolean);
            return {
              productId: item.productId,
              code: item.code ?? product?.code,
              name: item.name ?? product?.name,
              barcode: barcodes.join(' ')
            };
          })
        };
      });

    const normalizedSeeded = this.returnableInvoices.map((invoice) => {
      const original = this.completedSalesInvoices.find((c) => c.id === invoice.id);
      const returnedQuantities = this.getReturnedQuantitiesByReference(invoice.id);
      const isFullyReturned = isInvoiceFullyReturned(original?.items ?? invoice.items, returnedQuantities);
      if (invoice.items && invoice.items.length > 0) {
        return {
          ...invoice,
          isFullyReturned
        };
      }
      const items = (original?.items ?? []).map((item) => {
        const product = this.products.find((p) => p.id === item.productId);
        const barcodes = [
          item.barcode,
          product?.barcode,
          ...(product?.units ?? []).map((u) => u.barcode)
        ].filter(Boolean);
        return {
          productId: item.productId,
          code: item.code ?? product?.code,
          name: item.name ?? product?.name,
          barcode: barcodes.join(' ')
        };
      });
      return {
        ...invoice,
        isFullyReturned,
        items
      };
    });

    return sortByCreatedAtDesc([...normalizedSeeded, ...liveCompletedSales]);
  }

  getInventorySnapshots() {
    return Array.from(this.inventorySnapshots.values())
      .map((snapshot) => {
        const product = this.products.find((item) => item.id === snapshot.productId);
        const averageCost = clampNumber(product?.averageCost ?? product?.basePrice);
        const signedStock = normalizeSignedStock(snapshot.stockOnHand);
        return {
          ...snapshot,
          stockOnHand: signedStock,
          warehouseCode: normalizeWarehouseCode(snapshot.warehouseCode),
          productType: product?.productType ?? 'goods',
          category: product?.category ?? '',
          minStock: clampNumber(product?.minStock),
          maxStock: clampNumber(product?.maxStock),
          averageCost,
          stockValue: clampNumber(signedStock) * averageCost,
          isNegativeStock: signedStock < 0,
          isBelowMinStock: product?.productType !== 'service' && clampNumber(product?.minStock) > 0 && signedStock < clampNumber(product?.minStock),
          suggestedPurchaseQuantity: product?.productType !== 'service' && clampNumber(product?.maxStock) > signedStock 
            ? roundQuantity(clampNumber(product?.maxStock) - signedStock)
            : 0
        };
      })
      .sort((left, right) => left.warehouseCode.localeCompare(right.warehouseCode) || left.code.localeCompare(right.code));
  }

  getInventoryMovements() {
    return sortByCreatedAtDesc(this.inventoryMovements);
  }

  getInventoryCard(productId) {
    const product = this.products.find((item) => item.id === productId || item.code === productId);
    if (!product) {
      return null;
    }

    const movements = this.inventoryMovements
      .filter((movement) => movement.productId === product.id)
      .sort((left, right) => parseTimestamp(left.createdAt) - parseTimestamp(right.createdAt));
    const card = movements.map((movement) => {
      return {
        ...movement,
        runningStock: normalizeSignedStock(movement.stockOnHand)
      };
    });

    return {
      product,
      snapshot: this.getInventorySnapshots().find((item) => item.productId === product.id && item.warehouseCode === DEFAULT_WAREHOUSE_CODE) ?? null,
      movements: sortByCreatedAtDesc(card)
    };
  }

  getInventoryValuation() {
    const items = this.getInventorySnapshots().filter((item) => item.productType !== 'service' && item.productType !== 'combo');
    return {
      totalQuantity: sumQty(items.map((item) => normalizeSignedStock(item.stockOnHand))),
      totalValue: roundMoney(items.reduce((sum, item) => sum + clampNumber(item.stockValue), 0)),
      negativeStock: items.filter((item) => item.isNegativeStock),
      belowMinStock: items.filter((item) => item.isBelowMinStock),
      items
    };
  }

  getCustomerById(customerId) {
    return this.hydrateCustomerDebt(this.findCustomerById(customerId));
  }

  getSupplierById(supplierId) {
    const supplier = this.suppliers.find((item) => item.id === supplierId) ?? null;
    return supplier ? this.hydrateSupplierDebt(supplier) : null;
  }

  getRawSupplierById(supplierId) {
    return this.suppliers.find((supplier) => supplier.id === supplierId) ?? null;
  }

  hydrateSupplierDebt(supplier) {
    if (!supplier) {
      return null;
    }

    const ledger = this.getSupplierDebtLedger(supplier.id);
    const debtFromLedger = calculateSupplierDebt(ledger);
    const totalPurchases = Array.from(this.purchaseDocuments.values())
      .filter((document) => document.status === 'completed')
      .filter((document) => document.supplier?.id === supplier.id || document.supplierId === supplier.id)
      .reduce((sum, document) => sum + calculateDocumentTotal(document.items), 0);
    return {
      ...supplier,
      active: supplier.active !== false,
      debt: Math.max(0, clampNumber(supplier.debt) + debtFromLedger),
      totalPurchases
    };
  }

  getReturnedQuantitiesByReference(referenceDocumentId, excludeDocumentId) {
    const returnedQuantities = new Map();

    Array.from(this.documents.values())
      .filter((document) => document.kind === 'return')
      .filter((document) => !document.adjustedById)
      .filter((document) => document.status === 'completed')
      .filter((document) => document.referenceDocumentId === referenceDocumentId)
      .filter((document) => document.id !== excludeDocumentId)
      .forEach((document) => {
        document.items.filter((item) => item.lineKind !== 'exchange').forEach((item) => {
          const lineKey = getReturnLineKey(item);
          returnedQuantities.set(lineKey, roundQuantity(clampNumber(returnedQuantities.get(lineKey)) + getLineBaseQuantity(item)));
        });
      });

    return returnedQuantities;
  }

  resolveReturnSourceLineage(document) {
    if (!document || document.kind !== 'return' || !document.referenceDocumentId) {
      return { ok: true, sourceDoc: null, latestSource: null, isRevised: false };
    }

    const sourceDoc = this.getById(document.referenceDocumentId) ?? this.findReturnableInvoice(document.referenceDocumentId);
    if (!sourceDoc) {
      return { ok: false, errorCode: 'RETURN_SOURCE_NOT_FOUND', message: 'Hóa đơn nguồn không tồn tại.' };
    }

    if (!sourceDoc.adjustedById) {
      if (sourceDoc.status !== 'completed' || sourceDoc.kind !== 'sales') {
        return { ok: false, errorCode: 'RETURN_SOURCE_INVALID', message: 'Hóa đơn nguồn không hợp lệ để trả hàng.' };
      }
      return { ok: true, sourceDoc, latestSource: sourceDoc, isRevised: false };
    }

    const latestSource = this.getEffectiveDocumentForLineage(sourceDoc);
    if (!latestSource || latestSource.status !== 'completed' || latestSource.kind !== 'sales' || latestSource.adjustedById) {
      return { ok: false, errorCode: 'RETURN_SOURCE_INVALID', message: 'Hóa đơn phiên bản mới nhất không hợp lệ.' };
    }

    const docCustId = document.customer?.id ?? document.customerId;
    const latestCustId = latestSource.customer?.id ?? latestSource.customerId;
    if (docCustId && latestCustId && docCustId !== latestCustId) {
      return { ok: false, errorCode: 'RETURN_SOURCE_REVISED_MANUAL_SELECTION_REQUIRED', message: 'Hóa đơn nguồn đã được điều chỉnh cho khách hàng khác.' };
    }

    const items = Array.isArray(document.items) ? document.items.filter((i) => i.lineKind !== 'exchange') : [];
    const latestItems = Array.isArray(latestSource.items) ? latestSource.items : [];
    const returnedQuantitiesOnLatest = this.getReturnedQuantitiesByReference(latestSource.id, document.id);

    let isSafe = true;
    for (const returnItem of items) {
      const returnQty = roundQuantity(clampNumber(returnItem.quantity));
      if (returnQty === 0) {
        const hasMatchingProduct = latestItems.some((li) => li.productId === returnItem.productId || li.id === returnItem.baseLineId);
        if (!hasMatchingProduct) {
          isSafe = false;
          break;
        }
        continue;
      }

      const matchingLine = latestItems.find((li) => li.id === returnItem.baseLineId) ??
                           latestItems.find((li) => li.productId === returnItem.productId && Math.abs(clampNumber(li.price) - clampNumber(returnItem.price)) < 0.01);

      if (!matchingLine) {
        isSafe = false;
        break;
      }

      if (Math.abs(clampNumber(matchingLine.price) - clampNumber(returnItem.price)) > 0.01) {
        isSafe = false;
        break;
      }

      const lineKey = getReturnLineKey(matchingLine);
      const alreadyReturned = returnedQuantitiesOnLatest.get(lineKey) || 0;
      const remainingReturnable = roundQuantity(clampNumber(matchingLine.quantity) - alreadyReturned);

      if (returnQty > remainingReturnable) {
        return {
          ok: false,
          errorCode: 'RETURN_QUANTITY_EXCEEDS_ORIGIN',
          message: `Số lượng trả (${returnQty}) vượt quá số lượng còn được trả (${remainingReturnable}) của hóa đơn phiên bản mới nhất.`
        };
      }
    }

    if (!isSafe) {
      return {
        ok: false,
        errorCode: 'RETURN_SOURCE_REVISED_MANUAL_SELECTION_REQUIRED',
        message: 'Hóa đơn nguồn đã được điều chỉnh. Vui lòng chọn hóa đơn phiên bản mới nhất.'
      };
    }

    return {
      ok: true,
      sourceDoc,
      latestSource,
      isRevised: true
    };
  }

  getReturnDraftItems(referenceDocumentId, excludeDocumentId) {
    const liveDoc = this.getById(referenceDocumentId);
    const effectiveDoc = (liveDoc?.adjustedById ? this.getEffectiveDocumentForLineage(liveDoc) : null) ?? liveDoc;
    const effectiveId = effectiveDoc?.id ?? referenceDocumentId;
    this.assertReturnSourceIsValid(effectiveId);
    const returnedQuantities = this.getReturnedQuantitiesByReference(effectiveId, excludeDocumentId);
    const sourceInvoice = this.getById(effectiveId);

    if (sourceInvoice) {
      return buildRemainingReturnItems(
        sourceInvoice.items.map((item) => {
          const originQty = roundQuantity(item.originQuantity ?? item.quantity);
          return {
            ...item,
            baseLineId: item.id,
            quantity: originQty,
            total: Math.round(originQty * clampNumber(item.price)),
            originQuantity: originQty,
            quantityHint: undefined
          };
        }),
        returnedQuantities
      );
    }

    return buildRemainingReturnItems(buildReturnItemsFromInvoice(effectiveId), returnedQuantities);
  }

  getReturnOriginQuantities(referenceDocumentId) {
    const liveDoc = this.getById(referenceDocumentId);
    const effectiveDoc = (liveDoc?.adjustedById ? this.getEffectiveDocumentForLineage(liveDoc) : null) ?? liveDoc;
    const effectiveId = effectiveDoc?.id ?? referenceDocumentId;
    this.assertReturnSourceIsValid(effectiveId);
    const sourceInvoice = this.getById(effectiveId);
    if (sourceInvoice) {
      return buildReturnOriginQuantities(
        sourceInvoice.items.map((item) => ({
          ...item,
          baseLineId: item.id,
          originQuantity: roundQuantity(item.originQuantity ?? item.quantity)
        }))
      );
    }

    return buildReturnOriginQuantities(buildReturnItemsFromInvoice(effectiveId));
  }

  findReturnableInvoice(referenceDocumentId) {
    if (!referenceDocumentId) {
      return null;
    }

    return this.getReturnableInvoices().find((invoice) => invoice.id === referenceDocumentId || invoice.code === referenceDocumentId) ?? null;
  }

  assertReturnSourceIsValid(referenceDocumentId, { allowLineage = false } = {}) {
    if (!referenceDocumentId) {
      return;
    }

    let liveSource = this.getById(referenceDocumentId);
    if (liveSource && allowLineage && liveSource.adjustedById) {
      liveSource = this.getEffectiveDocumentForLineage(liveSource);
    }
    if (liveSource) {
      if (liveSource.kind !== 'sales' || liveSource.status !== 'completed' || liveSource.adjustedById) {
        throw new Error('RETURN_SOURCE_INVALID');
      }
      return;
    }

    if (!this.findReturnableInvoice(referenceDocumentId)) {
      throw new Error('RETURN_SOURCE_INVALID');
    }
  }

  validateReturnQuantitiesAgainstSource(document) {
    if (document.kind !== 'return' || !document.referenceDocumentId) {
      return {
        ok: true,
        errors: []
      };
    }

    const errors = [];
    const originQuantities = this.getReturnOriginQuantities(document.referenceDocumentId);
    const alreadyReturnedQuantities = this.getReturnedQuantitiesByReference(document.referenceDocumentId, document.id);
    const currentQuantities = new Map();

    document.items.filter((item) => item.lineKind !== 'exchange').forEach((item) => {
      addQuantityToMap(currentQuantities, getReturnLineKey(item), getLineBaseQuantity(item));
    });

    currentQuantities.forEach((quantity, lineKey) => {
      const originQuantity = roundQuantity(clampNumber(originQuantities.get(lineKey)));
      const alreadyReturnedQuantity = roundQuantity(clampNumber(alreadyReturnedQuantities.get(lineKey)));

      if (quantity > 0 && originQuantity <= 0) {
        errors.push('RETURN_LINE_NOT_IN_SOURCE');
        return;
      }

      if (originQuantity > 0 && roundQuantity(quantity + alreadyReturnedQuantity) > originQuantity) {
        errors.push('RETURN_QUANTITY_EXCEEDS_ORIGIN');
      }
    });

    return {
      ok: errors.length === 0,
      errors
    };
  }

  createCustomer(payload = {}) {
    const rawCode = typeof payload?.code === 'string' ? payload.code.trim() : '';
    if (rawCode) {
      const normalizedCode = rawCode.toLowerCase();
      const existing = this.customers.find((c) => (c.code ?? '').trim().toLowerCase() === normalizedCode);
      if (existing) {
        const error = new Error('CUSTOMER_CODE_EXISTS');
        error.details = { code: rawCode };
        throw error;
      }
    }

    const previousState = captureCustomerMutationState(this);
    let nextNumber = this.customerSequence + 1;
    let numericId = String(nextNumber).padStart(6, '0');
    if (!rawCode) {
      while (this.customers.some((c) => (c.code ?? '').trim().toLowerCase() === `kh${numericId}` || c.id === `kh-${numericId}`)) {
        nextNumber += 1;
        numericId = String(nextNumber).padStart(6, '0');
      }
    }
    this.customerSequence = nextNumber;

    const customer = {
      id: `kh-${numericId}`,
      code: rawCode || `KH${numericId}`,
      name: payload.name?.trim() || `Khach ${numericId}`,
      group: payload.group?.trim() || '',
      debt: 0,
      creator: payload.creator?.trim() || 'Quản trị viên',
      createdAt: new Date().toLocaleDateString('en-GB'),
      phone: payload.phone?.trim() || '',
      email: payload.email?.trim() || '',
      address: payload.address?.trim() || '',
      note: payload.note?.trim() || '',
      active: payload.active === undefined ? true : Boolean(payload.active)
    };

    try {
      this.customers = [customer, ...this.customers];
      this.persist();
      return this.hydrateCustomerDebt(customer);
    } catch (error) {
      restoreCustomerMutationState(this, previousState);
      throw error;
    }
  }

  updateCustomer(id, patch) {
    const index = this.customers.findIndex((item) => item.id === id);
    if (index === -1) {
      throw new Error('CUSTOMER_NOT_FOUND');
    }
    
    const current = this.customers[index];

    if (patch.active !== undefined && Boolean(patch.active) === false && (current.id === 'guest-new' || (current.code ?? '').trim().toUpperCase() === 'KH_MOI')) {
      const error = new Error('CUSTOMER_DEFAULT_IMMUTABLE');
      error.details = { id: current.id, code: current.code };
      throw error;
    }

    if (patch.code !== undefined) {
      const normalizedCode = String(patch.code).trim().toLowerCase();
      const duplicate = this.customers.find(
        (customer) => customer.id !== id && (customer.code ?? '').trim().toLowerCase() === normalizedCode
      );
      if (duplicate) {
        const error = new Error('CUSTOMER_CODE_EXISTS');
        error.details = { code: patch.code };
        throw error;
      }
    }

    const previousState = captureCustomerMutationState(this);

    const {
      id: _ignoreId,
      debt: _ignoreDebt,
      credit: _ignoreCredit,
      netBalance: _ignoreNetBalance,
      customerDebtEntries: _ignoreEntries,
      createdAt: _ignoreCreatedAt,
      creator: _ignoreCreator,
      totalSales: _ignoreTotalSales,
      netRevenue: _ignoreNetRevenue,
      ...safePatch
    } = patch && typeof patch === 'object' ? patch : {};

    const updated = {
      ...current,
      ...safePatch,
      code: patch.code !== undefined ? patch.code : current.code,
      name: patch.name !== undefined ? patch.name : current.name,
      phone: patch.phone !== undefined ? patch.phone : current.phone,
      email: patch.email !== undefined ? patch.email : current.email,
      address: patch.address !== undefined ? patch.address : current.address,
      note: patch.note !== undefined ? patch.note : current.note,
      active: patch.active !== undefined ? Boolean(patch.active) : (current.active === undefined ? true : Boolean(current.active)),
    };
    
    this.customers = this.customers.map((customer, customerIndex) => customerIndex === index ? updated : customer);
    const hydratedUpdated = this.hydrateCustomerDebt(updated);

    // IMPORTANT: Update embedded customer in all historical documents
    for (const [docId, doc] of this.documents.entries()) {
      if (doc.customer && doc.customer.id === id) {
        this.documents.set(docId, {
          ...doc,
          customer: {
            ...doc.customer,
            ...hydratedUpdated,
          }
        });
      }
    }

    this.businessOrders = this.businessOrders.map((doc) => {
      if (doc.customer && doc.customer.id === id) {
        return {
          ...doc,
          customer: {
            ...doc.customer,
            ...hydratedUpdated,
          }
        };
      }
      return doc;
    });

    try {
      this.persist();
      return hydratedUpdated;
    } catch (error) {
      restoreCustomerMutationState(this, previousState);
      throw error;
    }
  }

  deactivateCustomer(id) {
    const index = this.customers.findIndex((item) => item.id === id);
    if (index === -1) {
      throw new Error('CUSTOMER_NOT_FOUND');
    }

    const current = this.customers[index];
    if (current.id === 'guest-new' || (current.code ?? '').trim().toUpperCase() === 'KH_MOI') {
      const error = new Error('CUSTOMER_DEFAULT_IMMUTABLE');
      error.details = { id: current.id, code: current.code };
      throw error;
    }

    const updated = {
      ...current,
      active: false
    };

    this.customers[index] = updated;
    this.persist();
    return this.hydrateCustomerDebt(updated);
  }

  activateCustomer(id) {
    const index = this.customers.findIndex((item) => item.id === id);
    if (index === -1) {
      throw new Error('CUSTOMER_NOT_FOUND');
    }

    const current = this.customers[index];
    const updated = {
      ...current,
      active: true
    };

    this.customers[index] = updated;
    this.persist();
    return this.hydrateCustomerDebt(updated);
  }

  deleteCustomer(id) {
    const customer = this.findCustomerById(id);
    if (!customer) {
      throw new Error('CUSTOMER_NOT_FOUND');
    }

    if (customer.id === 'guest-new' || (customer.code ?? '').trim().toUpperCase() === 'KH_MOI') {
      const error = new Error('CUSTOMER_DEFAULT_IMMUTABLE');
      error.details = { id: customer.id, code: customer.code };
      throw error;
    }

    const hydrated = this.hydrateCustomerDebt(customer);
    const debt = clampNumber(hydrated?.debt ?? customer.debt);
    const summary = calculateDebtSummaryFromEntries(this.customerDebtEntries.filter((entry) => entry.customerId === customer.id));
    if (Math.abs(debt) > 0.001 || summary.receivableDebt !== 0 || summary.refundableCredit !== 0) {
      const error = new Error('CUSTOMER_HAS_DEBT');
      error.details = {
        debt,
        receivableDebt: summary.receivableDebt,
        refundableCredit: summary.refundableCredit
      };
      throw error;
    }

    const docCount = Array.from(this.documents.values()).filter((doc) => doc.customerId === id || doc.customer?.id === id).length;
    const completedSalesCount = (this.completedSalesInvoices ?? []).filter((inv) => inv.customerId === id || inv.customer?.id === id).length;
    const returnableInvoicesCount = (this.returnableInvoices ?? []).filter((inv) => inv.customerId === id || inv.customer?.id === id).length;
    const orderCount = (this.businessOrders ?? []).filter((doc) => doc.customer?.id === id || doc.customerId === id).length;
    const debtEntriesCount = (this.customerDebtEntries ?? []).filter((entry) => entry.customerId === id).length;
    const cashbookCount = (this.cashbookEntries ?? []).filter((entry) => entry.partnerId === id).length;

    const totalDocuments = docCount + completedSalesCount + returnableInvoicesCount + orderCount + debtEntriesCount + cashbookCount;

    if (totalDocuments > 0) {
      const error = new Error('CUSTOMER_HAS_DOCUMENTS');
      error.details = {
        totalDocuments,
        docCount,
        completedSalesCount,
        returnableInvoicesCount,
        orderCount,
        debtEntriesCount,
        cashbookCount
      };
      throw error;
    }

    const previousCustomers = [...this.customers];
    this.customers = this.customers.filter((c) => c.id !== id);

    try {
      this.persist();
    } catch (error) {
      this.customers = previousCustomers;
      throw error;
    }

    return {
      success: true,
      id: customer.id,
      code: customer.code,
      name: customer.name
    };
  }


  createProduct(payload) {
    const nextNumber = this.productSequence + 1;
    const product = normalizeProduct(
      {
        ...payload,
        id: `prod-${String(nextNumber).padStart(3, '0')}`
      },
      nextNumber
    );

    if (this.products.some((item) => item.code === product.code)) {
      throw new Error('PRODUCT_CODE_DUPLICATED');
    }
    if (product.barcode && this.products.some((item) => item.barcode === product.barcode || item.units?.some((unit) => unit.barcode === product.barcode))) {
      throw new Error('PRODUCT_BARCODE_DUPLICATED');
    }

    const previousState = {
      productSequence: this.productSequence,
      products: this.products.map((item) => ({ ...item })),
      inventorySnapshots: new Map(
        Array.from(this.inventorySnapshots.entries()).map(([key, value]) => [key, { ...value }])
      ),
      inventoryMovements: [...this.inventoryMovements]
    };
    const initialStockOnHand = product.stockOnHand;
    const productWithoutOpeningStock = { ...product, stockOnHand: 0 };

    try {
      this.productSequence = nextNumber;
      this.products = [productWithoutOpeningStock, ...this.products];
      this.inventorySnapshots.set(this.getSnapshotKey(product.id, DEFAULT_WAREHOUSE_CODE), {
        productId: product.id,
        warehouseCode: DEFAULT_WAREHOUSE_CODE,
        code: product.code,
        name: product.name,
        stockOnHand: 0
      });

      if (product.productType !== 'service' && initialStockOnHand !== 0) {
        this.applyMovementToSnapshot({
          id: `${product.id}-opening-stock`,
          productId: product.id,
          warehouseCode: DEFAULT_WAREHOUSE_CODE,
          kind: 'stock-adjustment',
          quantity: Math.abs(initialStockOnHand),
          countedQuantity: initialStockOnHand,
          documentId: product.id,
          createdAt: new Date().toISOString(),
          note: 'Tồn đầu khi tạo hàng hóa'
        });
      }

      this.persist();
      return this.products.find((item) => item.id === product.id) ?? productWithoutOpeningStock;
    } catch (error) {
      this.productSequence = previousState.productSequence;
      this.products = previousState.products;
      this.inventorySnapshots = previousState.inventorySnapshots;
      this.inventoryMovements = previousState.inventoryMovements;
      throw error;
    }
  }

  updateProduct(id, patch) {
    const current = this.products.find((product) => product.id === id);
    if (!current) {
      throw new Error('PRODUCT_NOT_FOUND');
    }

    const snapshot = this.getInventorySnapshot(id, DEFAULT_WAREHOUSE_CODE);
    const authoritativeStockOnHand = roundQuantity(normalizeSignedStock(snapshot?.stockOnHand ?? current.stockOnHand));
    if (
      patch.stockOnHand !== undefined &&
      roundQuantity(normalizeSignedStock(patch.stockOnHand)) !== authoritativeStockOnHand
    ) {
      const error = new Error('PRODUCT_STOCK_IMMUTABLE');
      error.details = {
        productId: id,
        currentStockOnHand: authoritativeStockOnHand,
        requestedStockOnHand: roundQuantity(normalizeSignedStock(patch.stockOnHand))
      };
      throw error;
    }

    const updated = normalizeProduct({
      ...current,
      ...patch,
      stockOnHand: authoritativeStockOnHand,
      code: patch.code !== undefined ? normalizeString(patch.code, current.code) : current.code,
      name: patch.name !== undefined ? normalizeString(patch.name, current.name) : current.name,
      unit: patch.unit !== undefined ? normalizeString(patch.unit, current.unit) : current.unit,
      category: patch.category !== undefined ? normalizeString(patch.category, current.category) : current.category
    });

    if (this.products.some((product) => product.id !== id && product.code === updated.code)) {
      throw new Error('PRODUCT_CODE_DUPLICATED');
    }
    if (
      updated.barcode &&
      this.products.some((product) => product.id !== id && (product.barcode === updated.barcode || product.units?.some((unit) => unit.barcode === updated.barcode)))
    ) {
      throw new Error('PRODUCT_BARCODE_DUPLICATED');
    }

    this.products = this.products.map((product) => (product.id === id ? updated : product));

    this.inventorySnapshots.set(this.getSnapshotKey(id, DEFAULT_WAREHOUSE_CODE), {
      productId: id,
      warehouseCode: DEFAULT_WAREHOUSE_CODE,
      code: updated.code,
      name: updated.name,
      stockOnHand: authoritativeStockOnHand
    });

    this.persist();
    return updated;
  }

  updateSupplier(id, patch) {
    const current = this.getRawSupplierById(id);
    if (!current) {
      throw new Error('SUPPLIER_NOT_FOUND');
    }

    const nextCode = patch.code !== undefined ? patch.code.trim() || current.code : current.code;
    if (this.suppliers.some((supplier) => supplier.id !== id && supplier.code.trim().toLowerCase() === nextCode.toLowerCase())) {
      const error = new Error('SUPPLIER_CODE_EXISTS');
      error.details = { code: nextCode };
      throw error;
    }

    const updated = {
      ...current,
      code: nextCode,
      name: patch.name !== undefined ? patch.name.trim() || current.name : current.name,
      phone: patch.phone !== undefined ? patch.phone.trim() : current.phone,
      email: patch.email !== undefined ? patch.email.trim() : current.email,
      address: patch.address !== undefined ? patch.address.trim() : current.address,
      note: patch.note !== undefined ? patch.note.trim() : current.note,
      companyName: patch.companyName !== undefined ? patch.companyName.trim() : current.companyName,
      taxCode: patch.taxCode !== undefined ? patch.taxCode.trim() : current.taxCode,
      active: patch.active !== undefined ? Boolean(patch.active) : current.active !== false,
      debt: patch.debt !== undefined ? Number(patch.debt) || 0 : current.debt
    };

    this.suppliers = this.suppliers.map((supplier) => (supplier.id === id ? updated : supplier));
    this.purchaseDocuments = new Map(
      Array.from(this.purchaseDocuments.entries()).map(([documentId, document]) => [
        documentId,
        document.supplier.id === id ? { ...document, supplier: updated } : document
      ])
    );
    this.purchaseReturnOrders = this.purchaseReturnOrders.map((document) =>
      document.supplier?.id === id || document.supplierId === id ? { ...document, supplier: updated } : document
    );

    this.persist();
    return this.hydrateSupplierDebt(updated);
  }

  createSupplier(payload) {
    const previousSequence = this.supplierSequence;
    const previousSuppliers = [...this.suppliers];
    const requestedCode = payload.code?.trim();
    if (requestedCode && this.suppliers.some((supplier) => supplier.code.trim().toLowerCase() === requestedCode.toLowerCase())) {
      const error = new Error('SUPPLIER_CODE_EXISTS');
      error.details = { code: requestedCode };
      throw error;
    }

    this.supplierSequence += 1;
    const numericId = String(this.supplierSequence).padStart(6, '0');
    const supplier = {
      id: `sup-${numericId}`,
      code: requestedCode || `NCC${numericId}`,
      name: payload.name?.trim() || `Nhà cung cấp ${numericId}`,
      phone: payload.phone?.trim() || '',
      email: payload.email?.trim() || '',
      address: payload.address?.trim() || '',
      note: payload.note?.trim() || '',
      companyName: payload.companyName?.trim() || '',
      taxCode: payload.taxCode?.trim() || '',
      active: payload.active === undefined ? true : Boolean(payload.active),
      debt: clampNumber(payload.debt),
      createdAt: new Date().toLocaleDateString('en-GB')
    };

    this.suppliers = [supplier, ...this.suppliers];

    try {
      this.persist();
    } catch (error) {
      this.supplierSequence = previousSequence;
      this.suppliers = previousSuppliers;
      throw error;
    }

    return this.hydrateSupplierDebt(supplier);
  }

  deleteSupplier(id) {
    const current = this.getSupplierById(id);
    if (!current) {
      throw new Error('SUPPLIER_NOT_FOUND');
    }

    if (Math.abs(current.debt) > 0.001) {
      const error = new Error('SUPPLIER_HAS_OUTSTANDING_DEBT');
      error.details = { debt: current.debt };
      throw error;
    }

    const hasDebtEntries = this.supplierDebtEntries.some((entry) => entry.supplierId === id);
    const hasPurchaseDocs = Array.from(this.purchaseDocuments.values()).some((doc) => doc.supplier?.id === id || doc.supplierId === id);
    const hasPurchaseReturns = this.purchaseReturnOrders.some((doc) => doc.supplier?.id === id || doc.supplierId === id);

    if (hasDebtEntries || hasPurchaseDocs || hasPurchaseReturns) {
      const error = new Error('SUPPLIER_HAS_TRANSACTIONS');
      error.details = {
        debtEntriesCount: this.supplierDebtEntries.filter((entry) => entry.supplierId === id).length,
        purchaseCount: Array.from(this.purchaseDocuments.values()).filter((doc) => doc.supplier?.id === id || doc.supplierId === id).length,
        purchaseReturnCount: this.purchaseReturnOrders.filter((doc) => doc.supplier?.id === id || doc.supplierId === id).length
      };
      throw error;
    }

    const previousSuppliers = [...this.suppliers];
    this.suppliers = this.suppliers.filter((supplier) => supplier.id !== id);

    try {
      this.persist();
    } catch (error) {
      this.suppliers = previousSuppliers;
      throw error;
    }

    return { ok: true };
  }

  getSupplierDebtLedger(supplierId) {
    return sortByCreatedAtDesc(this.supplierDebtEntries.filter((entry) => entry.supplierId === supplierId));
  }

  getSupplierLedger(supplierId) {
    const supplier = this.getSupplierById(supplierId);
    if (!supplier) {
      return null;
    }

    const purchases = this.listPurchaseDocuments()
      .filter((document) => document.supplierId === supplierId)
      .filter((document) => document.status === 'completed');
    const purchaseReturns = this.getPurchaseReturnOrders()
      .filter((document) => document.supplierId === supplierId)
      .filter((document) => document.status === 'completed');

    return {
      supplier,
      summary: {
        totalPurchases: purchases.reduce((sum, document) => sum + clampNumber(document.total), 0),
        totalReturns: purchaseReturns.reduce((sum, document) => sum + clampNumber(document.total), 0),
        outstandingDebt: clampNumber(supplier.debt)
      },
      debtLedger: this.getSupplierDebtLedger(supplierId),
      history: sortByCreatedAtDesc([
        ...purchases.map((document) => ({ ...document, entryKind: 'purchase' })),
        ...purchaseReturns.map((document) => ({ ...document, entryKind: 'purchase-return' }))
      ])
    };
  }

  createSupplierPayment({ supplierId, amount, paymentMethod, note }) {
    const supplier = this.getSupplierById(supplierId);
    if (!supplier) {
      throw new Error('SUPPLIER_NOT_FOUND');
    }

    const paymentAmount = clampNumber(amount);
    const maxPaymentAmount = getMaxSupplierPaymentAmount(supplier);
    if (paymentAmount <= 0 || paymentAmount > maxPaymentAmount) {
      const error = new Error('PAYMENT_AMOUNT_INVALID');
      error.details = {
        maxAmount: maxPaymentAmount,
        requestedAmount: paymentAmount
      };
      throw error;
    }

    const previousSupplierDebtEntries = [...this.supplierDebtEntries];
    const nextNumber = this.supplierDebtEntries.length + 1;
    const entry = buildSupplierDebtEntry({
      id: `spay-${nextNumber}`,
      supplierId,
      documentId: `spay-${nextNumber}`,
      documentCode: `PC${String(nextNumber).padStart(6, '0')}`,
      entryType: 'supplier_payment',
      amount: paymentAmount,
      direction: 'decrease',
      createdAt: new Date().toISOString(),
      paymentMethod: paymentMethod || 'cash',
      note: note || `Thanh toán nhà cung cấp (${paymentMethod || 'cash'})`
    });

    try {
      this.supplierDebtEntries.push(entry);
      this.persist();
    } catch (error) {
      this.supplierDebtEntries = previousSupplierDebtEntries;
      throw error;
    }
    return this.getSupplierLedger(supplierId);
  }

  listStaff() {
    return [...this.staff].sort((a, b) => {
      const isAAdmin = a.role === 'admin' || a.department === 'Quản lý' || ['admin_cs01', 'admin_cs02', 'admin'].includes((a.code || '').toLowerCase());
      const isBAdmin = b.role === 'admin' || b.department === 'Quản lý' || ['admin_cs01', 'admin_cs02', 'admin'].includes((b.code || '').toLowerCase());
      if (isAAdmin && !isBAdmin) return -1;
      if (!isAAdmin && isBAdmin) return 1;

      const isACashier =
        ['cashier_cs01', 'cashier_cs02'].includes((a.code || '').toLowerCase()) ||
        (a.code || '').toLowerCase().startsWith('cashier_') ||
        (a.code || '').toLowerCase().startsWith('thungan_') ||
        ['staff-cs01-cashier', 'staff-cs02-cashier'].includes((a.id || '').toLowerCase());
      const isBCashier =
        ['cashier_cs01', 'cashier_cs02'].includes((b.code || '').toLowerCase()) ||
        (b.code || '').toLowerCase().startsWith('cashier_') ||
        (b.code || '').toLowerCase().startsWith('thungan_') ||
        ['staff-cs01-cashier', 'staff-cs02-cashier'].includes((b.id || '').toLowerCase());
      if (isACashier && !isBCashier) return -1;
      if (!isACashier && isBCashier) return 1;

      const dateA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const dateB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      if (dateA !== dateB) return dateB - dateA;
      return (a.code || '').localeCompare(b.code || '');
    });
  }

  createStaff(payload) {
    const nextNumber = this.staff.length + 1;
    const numericId = String(nextNumber).padStart(3, '0');
    const staff = {
      id: `staff-${numericId}`,
      code: payload.code?.trim() || `NV${numericId}`,
      name: payload.name?.trim() || `Nhân viên ${numericId}`,
      phone: payload.phone?.trim() || '',
      department: payload.department?.trim() || 'Bán hàng',
      role: payload.role?.trim() || 'sales',
      status: payload.status ?? 'active',
      createdAt: new Date().toISOString()
    };

    this.staff = [staff, ...this.staff];
    this.persist();
    return staff;
  }

  updateStaff(id, patch) {
    const current = this.staff.find((staff) => staff.id === id);
    if (!current) {
      throw new Error('STAFF_NOT_FOUND');
    }

    const code = (current.code || '').toLowerCase().trim();
    const targetId = (current.id || '').toLowerCase().trim();
    const isProtectedRole =
      ['admin_cs01', 'admin_cs02', 'cs01_admin', 'cs02_admin'].includes(code) ||
      /^admin_cs\d{2,3}$/i.test(code) ||
      /^staff-cs\d{2,3}-(admin|cashier)$/i.test(targetId) ||
      ['cashier_cs01', 'cashier_cs02', 'thungan_cs01', 'thungan_cs02'].includes(code) ||
      ['staff-cs01-admin', 'staff-cs02-admin', 'staff-cs01-cashier', 'staff-cs02-cashier'].includes(targetId) ||
      code.startsWith('cashier_') ||
      code.startsWith('thungan_') ||
      (current.role === 'admin' && (current.name?.includes('Quản trị') || code === 'admin_cs01' || code === 'admin_cs02'));

    const updated = {
      ...current,
      code: patch.code !== undefined ? patch.code.trim() || current.code : current.code,
      name: patch.name !== undefined ? patch.name.trim() || current.name : current.name,
      phone: patch.phone !== undefined ? patch.phone.trim() : current.phone,
      department: patch.department !== undefined ? patch.department.trim() || current.department : current.department,
      role: patch.role !== undefined ? patch.role.trim() || current.role : current.role,
      status: isProtectedRole ? 'active' : (patch.status ?? current.status)
    };

    this.staff = this.staff.map((staff) => (staff.id === id ? updated : staff));
    this.persist();
    return updated;
  }

  deleteStaff(id) {
    const target = this.staff.find((staff) => staff.id === id);
    if (!target) {
      throw new Error('STAFF_NOT_FOUND');
    }

    const code = (target.code || '').toLowerCase().trim();
    const targetId = (target.id || '').toLowerCase().trim();

    const isProtectedAdmin =
      ['admin_cs01', 'admin_cs02', 'cs01_admin', 'cs02_admin'].includes(code) ||
      /^admin_cs\d{2,3}$/i.test(code) ||
      /^staff-cs\d{2,3}-admin$/i.test(targetId) ||
      ['staff-cs01-admin', 'staff-cs02-admin'].includes(targetId) ||
      (target.role === 'admin' && (target.name?.includes('Quản trị') || code === 'admin_cs01' || code === 'admin_cs02'));

    const isProtectedCashier =
      ['cashier_cs01', 'cashier_cs02', 'thungan_cs01', 'thungan_cs02'].includes(code) ||
      /^staff-cs\d{2,3}-cashier$/i.test(targetId) ||
      ['staff-cs01-cashier', 'staff-cs02-cashier'].includes(targetId) ||
      code.startsWith('cashier_') ||
      code.startsWith('thungan_');

    if (isProtectedAdmin || isProtectedCashier) {
      const err = new Error('Không thể xóa tài khoản Quản trị viên hoặc Thu ngân hệ thống.');
      err.code = 'CANNOT_DELETE_SYSTEM_ROLE';
      throw err;
    }

    this.staff = this.staff.filter((staff) => staff.id !== id);
    this.persist();
    return { ok: true };
  }

  getStaffById(id) {
    return this.staff.find((staff) => staff.id === id);
  }

  authenticateStaff(code, pin) {
    const user = this.staff.find((staff) => staff.code === code && staff.status === 'active');
    if (!user) {
      throw new Error('STAFF_NOT_FOUND');
    }

    if (!verifySecret(pin, user.pin)) {
      throw new Error('INVALID_PIN');
    }

    return user;
  }

  listBusinessOrders() {
    return sortByCreatedAtDesc(this.businessOrders);
  }

  getBusinessOrderDepositBalance(orderId) {
    const depositBalance = this.customerDebtEntries
      .filter((entry) => entry.documentId === orderId && entry.entryType === 'order_deposit')
      .reduce(
        (sum, entry) => sum + (entry.direction === 'increase' ? -clampNumber(entry.amount) : clampNumber(entry.amount)),
        0
      );
    return Math.max(0, depositBalance);
  }

  upsertBusinessOrderDeposit(order) {
    const targetDepositAmount = Math.min(clampNumber(order.paidAmount), calculateOrderTotal(order));
    const currentDepositAmount = this.getBusinessOrderDepositBalance(order.id);
    const deltaAmount = targetDepositAmount - currentDepositAmount;
    if (Math.abs(deltaAmount) <= 0.0001) {
      return;
    }

    if (deltaAmount > 0) {
      const depositIndex =
        this.customerDebtEntries.filter((entry) => entry.documentId === order.id && entry.entryType === 'order_deposit').length + 1;
      this.customerDebtEntries.push(
        buildDebtEntry({
          id: `${order.id}-deposit-${depositIndex}`,
          customerId: order.customer.id,
          documentId: order.id,
          documentCode: order.code,
          entryType: 'order_deposit',
          amount: deltaAmount,
          direction: 'decrease',
          createdAt: depositIndex === 1 ? order.createdAt ?? new Date().toISOString() : new Date().toISOString(),
          paymentMethod: order.paymentMethod,
          note: `Dat coc don dat hang ${order.code}`
        })
      );
      this.createSystemCashbookEntry({
        partnerId: order.customer.id,
        partnerName: order.customer.name,
        type: 'receipt',
        amount: deltaAmount,
        category: 'Thu coc don dat hang',
        paymentMethod: order.paymentMethod ?? 'cash',
        sourceType: 'business-order-deposit-receipt',
        sourceId: order.id,
        note: `Thu coc don dat hang ${order.code}`
      });
      return;
    }

    this.createSystemCashbookEntry({
      partnerId: order.customer.id,
      partnerName: order.customer.name,
      type: 'payment',
      amount: Math.abs(deltaAmount),
      category: 'Dieu chinh coc don dat hang',
      paymentMethod: order.paymentMethod ?? 'cash',
      sourceType: 'business-order-deposit-adjustment',
      sourceId: order.id,
      note: `Dieu chinh giam coc don dat hang ${order.code}`
    });

    const depositIndex = this.customerDebtEntries.filter((entry) => entry.documentId === order.id && entry.entryType === 'order_deposit').length + 1;
    this.customerDebtEntries.push(
      buildDebtEntry({
        id: `${order.id}-deposit-${depositIndex}`,
        customerId: order.customer.id,
        documentId: order.id,
        documentCode: order.code,
        entryType: 'order_deposit',
        amount: Math.abs(deltaAmount),
        direction: 'increase',
        createdAt: new Date().toISOString(),
        note: `Dieu chinh giam coc don dat hang ${order.code}`
      })
    );
  }

  createBusinessOrder(payload = {}) {
    const nextNumber = this.businessOrders.length + 1;
    const numericId = String(nextNumber).padStart(4, '0');
    const customer = this.getCustomerById(payload.customerId ?? 'guest-new');
    if (!customer) {
      throw new Error('CUSTOMER_NOT_FOUND');
    }

    const items = recalculateStandaloneItems(payload.items ?? []);
    const order = {
      id: `order-${numericId}`,
      code: `DH${numericId}`,
      status: 'draft',
      customer,
      items,
      paidAmount: Math.min(clampNumber(payload.paidAmount), calculateDocumentTotal(items, 0, 0)),
      paymentMethod: payload.paymentMethod ?? 'cash',
      deliveryDate: payload.deliveryDate ?? '',
      deliveryAddress: payload.deliveryAddress ?? customer.address ?? '',
      note: payload.note ?? '',
      createdAt: new Date().toISOString()
    };

    const previousBusinessOrders = [...this.businessOrders];
    const previousCustomerDebtEntries = [...this.customerDebtEntries];
    const previousCashbookEntries = [...this.cashbookEntries];
    const previousCashbookSequence = this.cashbookSequence;
    try {
      this.businessOrders = [order, ...this.businessOrders];
      this.upsertBusinessOrderDeposit(order);
      this.persist();
    } catch (error) {
      this.businessOrders = previousBusinessOrders;
      this.customerDebtEntries = previousCustomerDebtEntries;
      this.cashbookEntries = previousCashbookEntries;
      this.cashbookSequence = previousCashbookSequence;
      throw error;
    }
    return order;
  }

  updateBusinessOrder(id, patch = {}) {
    const current = this.businessOrders.find((order) => order.id === id);
    if (!current) {
      throw new Error('ORDER_NOT_FOUND');
    }

    if (current.status === 'completed' || current.status === 'converted' || current.status === 'cancelled') {
      throw new Error('ORDER_STATUS_INVALID');
    }

    const serverOwnedFields = ['status', 'invoiceId', 'depositHandling', 'completedAt'];
    if (serverOwnedFields.some((field) => Object.prototype.hasOwnProperty.call(patch, field))) {
      throw new Error('ORDER_FIELD_IMMUTABLE');
    }

    const nextCustomerId = patch.customerId ? String(patch.customerId) : undefined;
    if (nextCustomerId && nextCustomerId !== current.customer.id && this.getBusinessOrderDepositBalance(current.id) > 0) {
      throw new Error('ORDER_CUSTOMER_LOCKED');
    }

    const customer = nextCustomerId ? this.getCustomerById(nextCustomerId) : current.customer;
    if (!customer) {
      throw new Error('CUSTOMER_NOT_FOUND');
    }

    const updatedItems = patch.items ? recalculateStandaloneItems(patch.items) : current.items;
    const requestedPaidAmount = patch.paidAmount !== undefined ? clampNumber(patch.paidAmount) : current.paidAmount;
    const updated = {
      ...current,
      customer,
      items: updatedItems,
      paidAmount: Math.min(requestedPaidAmount, calculateDocumentTotal(updatedItems, 0, 0)),
      paymentMethod: patch.paymentMethod ?? current.paymentMethod ?? 'cash',
      deliveryDate: patch.deliveryDate !== undefined ? String(patch.deliveryDate) : current.deliveryDate,
      deliveryAddress: patch.deliveryAddress !== undefined ? String(patch.deliveryAddress) : current.deliveryAddress,
      note: patch.note !== undefined ? String(patch.note) : current.note
    };

    const previousBusinessOrders = [...this.businessOrders];
    const previousCustomerDebtEntries = [...this.customerDebtEntries];
    const previousCashbookEntries = [...this.cashbookEntries];
    const previousCashbookSequence = this.cashbookSequence;
    try {
      this.businessOrders = this.businessOrders.map((order) => (order.id === id ? updated : order));
      this.upsertBusinessOrderDeposit(updated);
      this.persist();
    } catch (error) {
      this.businessOrders = previousBusinessOrders;
      this.customerDebtEntries = previousCustomerDebtEntries;
      this.cashbookEntries = previousCashbookEntries;
      this.cashbookSequence = previousCashbookSequence;
      throw error;
    }
    return updated;
  }

  completeBusinessOrder(id) {
    const current = this.getBusinessOrderById(id);
    if (!current) {
      throw new Error('ORDER_NOT_FOUND');
    }

    if (current.status === 'completed') {
      throw new Error('DOCUMENT_ALREADY_COMPLETED');
    }

    if (current.status === 'converted' || current.status === 'cancelled') {
      throw new Error('ORDER_STATUS_INVALID');
    }

    const previousDocuments = new Map(this.documents);
    const previousSequence = this.sequence;
    const previousInventorySnapshots = new Map(
      Array.from(this.inventorySnapshots.entries()).map(([key, value]) => [key, { ...value }])
    );
    const previousProducts = this.products.map((product) => ({ ...product }));
    const previousInventoryMovements = [...this.inventoryMovements];
    const previousCustomerDebtEntries = [...this.customerDebtEntries];
    const previousCashbookEntries = [...this.cashbookEntries];
    const previousCashbookSequence = this.cashbookSequence;
    const previousBusinessOrders = [...this.businessOrders];
    try {
      const document = this.createDocument({
        kind: 'sales',
        customerId: current.customer.id
      });
      const draftInvoice = this.updateDocument(document.id, {
        items: current.items,
        paidAmount: 0,
        receivedAmount: 0,
        orderDepositAmount: this.getBusinessOrderDepositBalance(current.id),
        orderId: current.id,
        deliveryDate: current.deliveryDate,
        deliveryAddress: current.deliveryAddress,
        note: `Tạo và hoàn thành từ đơn đặt hàng ${current.code}`
      });
      const completedInvoice = this.completeDocument(draftInvoice.id);
      const completed = {
        ...current,
        status: 'completed',
        invoiceId: completedInvoice.id,
        completedAt: new Date().toISOString()
      };

      this.businessOrders = this.businessOrders.map((order) => (order.id === id ? completed : order));
      this.persist();
      return completed;
    } catch (error) {
      this.documents = previousDocuments;
      this.sequence = previousSequence;
      this.inventorySnapshots = previousInventorySnapshots;
      this.products = previousProducts;
      this.inventoryMovements = previousInventoryMovements;
      this.customerDebtEntries = previousCustomerDebtEntries;
      this.cashbookEntries = previousCashbookEntries;
      this.cashbookSequence = previousCashbookSequence;
      this.businessOrders = previousBusinessOrders;
      try {
        this.persist();
      } catch {
        // Preserve the original completion error after restoring the in-memory snapshot.
      }
      throw error;
    }
  }

  getBusinessOrderById(id) {
    return this.businessOrders.find((order) => order.id === id || order.code === id) ?? null;
  }

  cancelBusinessOrder(id, options = {}) {
    const current = this.getBusinessOrderById(id);
    if (!current) {
      throw new Error('ORDER_NOT_FOUND');
    }

    if (current.status === 'converted') {
      throw new Error('ORDER_STATUS_INVALID');
    }

    const depositAmount = this.getBusinessOrderDepositBalance(current.id);
    const depositHandling = options.depositHandling === 'refund' ? 'refund' : 'retain';
    if (current.status === 'completed' || current.status === 'cancelled') {
      throw new Error('ORDER_STATUS_INVALID');
    }

    const cancelled = {
      ...current,
      status: 'cancelled',
      depositHandling,
      note: options.note !== undefined ? options.note : current.note
    };
    const previousBusinessOrders = [...this.businessOrders];
    const previousCustomerDebtEntries = [...this.customerDebtEntries];
    const previousCashbookEntries = [...this.cashbookEntries];
    const previousCashbookSequence = this.cashbookSequence;

    try {
      this.businessOrders = this.businessOrders.map((order) => (order.id === id ? cancelled : order));

      if (depositHandling === 'refund' && depositAmount > 0) {
        const nextNumber = this.cashbookSequence + 1;
        this.cashbookSequence = nextNumber;
        this.cashbookEntries.push(
          normalizeManualCashbookEntry(
            {
              id: `cash-${String(nextNumber).padStart(6, '0')}`,
              code: `PC${String(nextNumber).padStart(6, '0')}`,
              createdAt: new Date().toISOString(),
              partnerId: current.customer.id,
              partnerName: current.customer.name,
              type: 'payment',
              amount: depositAmount,
              category: 'Hoan coc don dat hang',
              paymentMethod: current.paymentMethod ?? 'cash',
              sourceType: 'business-order-deposit-refund',
              sourceId: current.id,
              note: options.note ?? `Hoan coc don dat hang ${current.code}`
            },
            nextNumber
          )
        );

        const depositIndex = this.customerDebtEntries.filter((entry) => entry.documentId === current.id && entry.entryType === 'order_deposit').length + 1;
        this.customerDebtEntries.push(
          buildDebtEntry({
            id: `${current.id}-deposit-${depositIndex}`,
            customerId: current.customer.id,
            documentId: current.id,
            documentCode: current.code,
            entryType: 'order_deposit',
            amount: depositAmount,
            direction: 'increase',
            createdAt: new Date().toISOString(),
            note: options.note ?? `Hoan coc don dat hang ${current.code}`
          })
        );
      }

      this.persist();
    } catch (error) {
      this.businessOrders = previousBusinessOrders;
      this.customerDebtEntries = previousCustomerDebtEntries;
      this.cashbookEntries = previousCashbookEntries;
      this.cashbookSequence = previousCashbookSequence;
      throw error;
    }
    return cancelled;
  }

  convertBusinessOrderToInvoice(id) {
    const order = this.businessOrders.find((item) => item.id === id);
    if (!order) {
      throw new Error('ORDER_NOT_FOUND');
    }

    if (order.status === 'completed' || order.status === 'converted' || order.status === 'cancelled') {
      throw new Error('ORDER_STATUS_INVALID');
    }

    const previousDocuments = new Map(this.documents);
    const previousSequence = this.sequence;
    const previousCustomers = [...this.customers];
    const previousBusinessOrders = [...this.businessOrders];

    try {
      const linkedDocument = Array.from(this.documents.values()).find(
        (document) => document.kind === 'sales' && document.orderId === order.id && !document.adjustedById
      );
      const document = linkedDocument ?? this.createDocument({
        kind: 'sales',
        customerId: order.customer.id
      }, { persist: false });
      const updated = document.status === 'draft'
        ? this.updateDocument(document.id, {
            items: order.items,
            paidAmount: 0,
            receivedAmount: 0,
            orderDepositAmount: this.getBusinessOrderDepositBalance(order.id),
            orderId: order.id,
            deliveryDate: order.deliveryDate,
            deliveryAddress: order.deliveryAddress,
            note: `Tạo từ đơn đặt hàng ${order.code}`
          }, { persist: false })
        : this.getById(document.id);

      this.businessOrders = this.businessOrders.map((item) => (
        item.id === id
          ? {
              ...item,
              status: updated.status === 'completed' ? 'completed' : 'converted',
              invoiceId: updated.id,
              previousStatus: item.status,
              ...(updated.status === 'completed' ? { completedAt: updated.completedAt ?? new Date().toISOString() } : {})
            }
          : item
      ));
      this.persist();
      return updated;
    } catch (error) {
      this.documents = previousDocuments;
      this.sequence = previousSequence;
      this.customers = previousCustomers;
      this.businessOrders = previousBusinessOrders;
      throw error;
    }
  }

  normalizeInventoryCheckItems(items = [], warehouseCode = DEFAULT_WAREHOUSE_CODE) {
    const normalizedWarehouseCode = normalizeWarehouseCode(warehouseCode);
    return recalculateStandaloneItems(items).map((item) => {
      const product = this.products.find((entry) => entry.id === item.productId);
      const snapshot = item.productId ? this.getInventorySnapshot(item.productId, normalizedWarehouseCode) : null;
      const currentMovementVersion = item.productId
        ? this.getInventoryMovementVersion(item.productId, normalizedWarehouseCode)
        : 0;
      const hasCapturedBaseline = Number.isSafeInteger(Number(item.inventoryMovementVersion));
      const currentSystemQuantity = snapshot?.stockOnHand ?? (
        normalizedWarehouseCode === DEFAULT_WAREHOUSE_CODE ? product?.stockOnHand : 0
      );
      const systemQuantity = normalizeSignedStock(
        hasCapturedBaseline ? item.systemQuantity : currentSystemQuantity
      );
      const isCounted = item.isCounted !== undefined ? Boolean(item.isCounted) : item.countedQuantity !== undefined || item.quantity !== undefined;
      const countedQuantity = isCounted ? clampNumber(item.countedQuantity ?? item.quantity) : undefined;
      const deltaQuantity = isCounted ? countedQuantity - systemQuantity : 0;
      const averageCost = clampNumber(product?.averageCost);

      return {
        ...item,
        code: item.code ?? product?.code ?? '',
        name: item.name ?? product?.name ?? '',
        unit: item.unit ?? product?.unit ?? '',
        productType: item.productType ?? product?.productType ?? 'goods',
        warehouseCode: normalizedWarehouseCode,
        inventoryMovementVersion: hasCapturedBaseline
          ? Number(item.inventoryMovementVersion)
          : currentMovementVersion,
        systemQuantity,
        countedQuantity,
        isCounted,
        quantity: isCounted ? countedQuantity : 0,
        deltaQuantity,
        deltaValue: deltaQuantity * averageCost
      };
    });
  }

  getInventoryMovementVersion(productId, warehouseCode = DEFAULT_WAREHOUSE_CODE) {
    const normalizedWarehouseCode = normalizeWarehouseCode(warehouseCode);
    return this.inventoryMovements.filter(
      (movement) =>
        movement.productId === productId &&
        normalizeWarehouseCode(movement.warehouseCode) === normalizedWarehouseCode
    ).length;
  }

  listInventoryChecks() {
    return sortByCreatedAtDesc(
      this.inventoryChecks.map((check, index) => {
        const normalized = normalizeInventoryCheck(check, index + 1);
        return {
          ...normalized,
          items: this.normalizeInventoryCheckItems(normalized.items, normalized.warehouseCode)
        };
      })
    );
  }

  createInventoryCheck(payload = {}) {
    const warehouseCode = normalizeWarehouseCode(payload.warehouseCode ?? payload.code);
    this.ensureWarehouse(warehouseCode);
    const existingDraft = this.inventoryChecks.find((check) => normalizeWarehouseCode(check.warehouseCode ?? check.code) === warehouseCode && check.status === 'draft');
    if (existingDraft) {
      return {
        ...existingDraft,
        code: warehouseCode,
        warehouseCode,
        items: this.normalizeInventoryCheckItems(existingDraft.items, warehouseCode)
      };
    }

    const nextNumber = this.inventoryChecks.length + 1;
    const numericId = String(nextNumber).padStart(6, '0');
    const check = {
      id: `check-${numericId}`,
      code: warehouseCode,
      warehouseCode,
      status: 'draft',
      items: this.normalizeInventoryCheckItems(payload.items ?? [], warehouseCode),
      note: payload.note ?? '',
      createdAt: new Date().toISOString()
    };

    this.inventoryChecks = [check, ...this.inventoryChecks];
    this.persist();
    return check;
  }

  updateInventoryCheck(id, patch = {}) {
    const current = this.inventoryChecks.find((check) => check.id === id);
    if (!current) {
      throw new Error('INVENTORY_CHECK_NOT_FOUND');
    }

    if (current.status !== 'draft') {
      throw new Error('COMPLETED_DOCUMENT_IMMUTABLE');
    }

    const nextWarehouseCode = normalizeWarehouseCode(patch.warehouseCode ?? patch.code ?? current.warehouseCode ?? current.code);
    if (nextWarehouseCode !== normalizeWarehouseCode(current.warehouseCode ?? current.code) && current.items.length > 0) {
      throw new Error('INVENTORY_CHECK_WAREHOUSE_IMMUTABLE');
    }
    this.ensureWarehouse(nextWarehouseCode);

    const updated = {
      ...current,
      code: nextWarehouseCode,
      warehouseCode: nextWarehouseCode,
      items: patch.items ? this.normalizeInventoryCheckItems(patch.items, nextWarehouseCode) : this.normalizeInventoryCheckItems(current.items, nextWarehouseCode),
      note: patch.note !== undefined ? String(patch.note) : current.note
    };

    this.inventoryChecks = this.inventoryChecks.map((check) => (check.id === id ? updated : check));
    this.persist();
    return updated;
  }

  completeInventoryCheck(id) {
    const current = this.inventoryChecks.find((check) => check.id === id);
    if (!current) {
      throw new Error('INVENTORY_CHECK_NOT_FOUND');
    }

    if (current.status === 'completed') {
      throw new Error('DOCUMENT_ALREADY_COMPLETED');
    }

    if (!current.items.length) {
      const error = new Error('DOCUMENT_VALIDATION_FAILED');
      error.details = ['DOCUMENT_ITEMS_REQUIRED'];
      throw error;
    }

    const warehouseCode = normalizeWarehouseCode(current.warehouseCode ?? current.code);
    this.ensureWarehouse(warehouseCode);
    const items = this.normalizeInventoryCheckItems(current.items, warehouseCode);
    const validationErrors = [];
    items.forEach((item) => {
      const product = this.products.find((entry) => entry.id === item.productId);
      if (!product) {
        validationErrors.push('PRODUCT_NOT_FOUND');
      }
      if (product?.productType === 'service' || product?.productType === 'combo') {
        validationErrors.push('INVENTORY_CHECK_PRODUCT_NOT_STOCKED');
      }
      if (!item.isCounted || item.countedQuantity === undefined) {
        validationErrors.push('INVENTORY_CHECK_LINE_NOT_COUNTED');
      }
    });
    if (validationErrors.length > 0) {
      const error = new Error('DOCUMENT_VALIDATION_FAILED');
      error.details = Array.from(new Set(validationErrors));
      throw error;
    }

    const staleItems = items.flatMap((item) => {
      if (!item.productId) {
        return [];
      }
      const snapshot = this.getInventorySnapshot(item.productId, warehouseCode);
      const currentSystemQuantity = roundQuantity(normalizeSignedStock(snapshot?.stockOnHand));
      const currentMovementVersion = this.getInventoryMovementVersion(item.productId, warehouseCode);
      const baselineMovementVersion = Number(item.inventoryMovementVersion);
      const baselineSystemQuantity = roundQuantity(normalizeSignedStock(item.systemQuantity));
      if (
        baselineMovementVersion === currentMovementVersion &&
        baselineSystemQuantity === currentSystemQuantity
      ) {
        return [];
      }
      return [{
        productId: item.productId,
        code: item.code,
        name: item.name,
        baselineSystemQuantity,
        currentSystemQuantity,
        baselineMovementVersion,
        currentMovementVersion
      }];
    });

    if (staleItems.length > 0) {
      const staleByProductId = new Map(staleItems.map((item) => [item.productId, item]));
      const rebasedItems = current.items.map((item) => {
        const stale = item.productId ? staleByProductId.get(item.productId) : null;
        if (!stale) {
          return item;
        }
        return {
          ...item,
          systemQuantity: stale.currentSystemQuantity,
          inventoryMovementVersion: stale.currentMovementVersion,
          countedQuantity: undefined,
          isCounted: false,
          quantity: 0,
          deltaQuantity: 0,
          deltaValue: 0
        };
      });
      const rebasedCheck = {
        ...current,
        items: this.normalizeInventoryCheckItems(rebasedItems, warehouseCode)
      };
      const previousInventoryChecks = [...this.inventoryChecks];
      try {
        this.inventoryChecks = this.inventoryChecks.map((check) => check.id === id ? rebasedCheck : check);
        this.persist();
      } catch (persistError) {
        this.inventoryChecks = previousInventoryChecks;
        throw persistError;
      }
      const error = new Error('INVENTORY_CHECK_STALE');
      error.details = {
        warehouseCode,
        staleItems,
        check: rebasedCheck
      };
      throw error;
    }

    const completedAt = new Date().toISOString();
    const completed = {
      ...current,
      code: warehouseCode,
      warehouseCode,
      items,
      status: 'completed',
      completedAt
    };

    const movements = completed.items
      .filter((item) => item.productId)
      .map((item, lineIndex) => {
        const lineKey = item.id || `line-${lineIndex + 1}`;
        const countedBaseQuantity = clampNumber(item.countedQuantity) * getLineUnitConversionRate(item);
        return {
          id: `${completed.id}-${lineKey}`,
          productId: item.productId,
          warehouseCode,
          kind: 'stock-adjustment',
          quantity: countedBaseQuantity,
          countedQuantity: countedBaseQuantity,
          documentId: completed.id,
          createdAt: completedAt,
          note: item.note
        };
      });
    validateInventoryMovements(movements, this.products);
    const previousInventorySnapshots = new Map(
      Array.from(this.inventorySnapshots.entries()).map(([key, value]) => [key, { ...value }])
    );
    const previousProducts = this.products.map((product) => ({ ...product }));
    const previousInventoryMovements = [...this.inventoryMovements];
    const previousInventoryChecks = [...this.inventoryChecks];
    try {
      movements.forEach((movement) => this.applyMovementToSnapshot(movement));
      this.inventoryChecks = this.inventoryChecks.map((check) => (check.id === id ? completed : check));
      this.persist();
      return completed;
    } catch (error) {
      this.inventorySnapshots = previousInventorySnapshots;
      this.products = previousProducts;
      this.inventoryMovements = previousInventoryMovements;
      this.inventoryChecks = previousInventoryChecks;
      throw error;
    }
  }

  applyMovementToSnapshot(movement) {
    const warehouseCode = normalizeWarehouseCode(movement.warehouseCode);
    this.ensureWarehouse(warehouseCode);
    const snapshotKey = this.getSnapshotKey(movement.productId, warehouseCode);
    const currentSnapshot = this.inventorySnapshots.get(snapshotKey);
    if (!currentSnapshot) {
      const product = this.products.find((item) => item.id === movement.productId) ?? getProductById(movement.productId);
      if (!product) {
        throw new Error('PRODUCT_NOT_FOUND');
      }

      this.inventorySnapshots.set(snapshotKey, {
        productId: product.id,
        warehouseCode,
        code: product.code,
        name: product.name,
        stockOnHand: 0
      });
    }

    const snapshot = this.inventorySnapshots.get(snapshotKey);
    const result = applyInventoryMovement(snapshot, { ...movement, warehouseCode });

    this.inventorySnapshots.set(snapshotKey, {
      ...snapshot,
      warehouseCode,
      stockOnHand: result.stockOnHand
    });
    if (warehouseCode === DEFAULT_WAREHOUSE_CODE) {
      this.products = this.products.map((product) => (product.id === movement.productId ? { ...product, stockOnHand: result.stockOnHand } : product));
    }

    this.inventoryMovements.unshift({
      ...result.movement,
      previousStockOnHand: result.previousStockOnHand,
      stockOnHand: result.stockOnHand,
      deltaQuantity: result.deltaQuantity,
      isNegativeStock: result.isNegativeStock
    });

    if (result.isNegativeStock && this.settings?.allowNegativeStock === false) {
      if (movement.kind === 'sales-issue' || movement.kind === 'purchase-return') {
        throw new Error('INSUFFICIENT_STOCK');
      }
    }

    return result;
  }

  updateAverageCostFromPurchase(item) {
    const product = this.products.find((entry) => entry.id === item.productId);
    if (!product || product.productType === 'service') {
      return;
    }

    const snapshot = this.getInventorySnapshot(product.id, normalizeWarehouseCode(item.warehouseCode));
    const previousQuantity = Math.max(0, clampNumber(snapshot?.stockOnHand));
    const purchaseQuantity = getLineBaseQuantity(item);
    if (purchaseQuantity <= 0) {
      return;
    }

    const previousAverageCost = clampNumber(product.averageCost);
    const purchaseCost = clampNumber(item.price) / getLineUnitConversionRate(item);
    const nextAverageCost =
      previousQuantity + purchaseQuantity > 0
        ? Math.round(((previousQuantity * previousAverageCost) + (purchaseQuantity * purchaseCost)) / (previousQuantity + purchaseQuantity))
        : purchaseCost;

    this.products = this.products.map((entry) => (entry.id === product.id ? { ...entry, averageCost: nextAverageCost } : entry));
  }

  createDocument(params, options = {}) {
    const previousMutationState = {
      sequence: this.sequence,
      customers: [...this.customers]
    };
    const rawToken = params.clientToken;
    const clientToken = typeof rawToken === 'string' && rawToken.trim().length > 0 ? rawToken.trim() : null;
    const requestFingerprint = `${params.kind || ''}|${params.referenceDocumentId || ''}|${params.customerId || ''}`;

    if (clientToken) {
      const existingCreation = this.findDraftCreationByToken(clientToken);
      if (existingCreation) {
        if (existingCreation.entry.fingerprint === requestFingerprint) {
          return this.getById(existingCreation.document.id);
        }
        const conflictError = new Error('IDEMPOTENCY_CONFLICT');
        conflictError.code = 'IDEMPOTENCY_CONFLICT';
        throw conflictError;
      }
    }

    if (params.kind === 'return' && params.referenceDocumentId) {
      this.assertReturnSourceIsValid(params.referenceDocumentId);
    }

    const sourceReturnDocument =
      params.kind === 'return' && params.referenceDocumentId ? this.getById(params.referenceDocumentId) : null;
    const sourceReturnInvoice =
      params.kind === 'return' && params.referenceDocumentId ? this.findReturnableInvoice(params.referenceDocumentId) : null;
    const inferredCustomerId =
      params.kind === 'return' && params.referenceDocumentId && !params.customerId
        ? sourceReturnDocument?.customer?.id ?? sourceReturnInvoice?.customerId
        : undefined;
    let customer =
      (params.customerId ? this.getCustomerById(params.customerId) : null) ??
      (params.customer?.id ? this.getCustomerById(params.customer.id) : null);

    if (!customer && params.customer && typeof params.customer === 'object' && (params.customer.id || params.customer.name)) {
      customer = {
        id: params.customer.id || 'cust-custom',
        code: params.customer.code || 'KH_CUSTOM',
        name: params.customer.name || 'Khách hàng',
        phone: params.customer.phone || '',
        debt: clampNumber(params.customer.debt)
      };
      if (!this.customers.some((c) => c.id === customer.id)) {
        this.customers.push(customer);
      }
    }

    if (!customer && inferredCustomerId) {
      customer = this.getCustomerById(inferredCustomerId);
    }

    if (!customer) {
      customer = this.getCustomerById('guest-new');
    }
    if (customer && (customer.id === 'guest-new' || customer.code === 'KH_MOI' || customer.name === 'Khách mới' || customer.name === 'KHACH MOI')) {
      customer = {
        ...customer,
        id: 'guest-new',
        name: 'Khách lẻ'
      };
    }

    if (!customer) {
      throw new Error('CUSTOMER_NOT_FOUND');
    }

    let numericId;
    let id;
    let code;
    do {
      this.sequence += 1;
      numericId = String(this.sequence).padStart(3, '0');
      id = `${params.kind}-${numericId}`;
      code = params.code || (params.kind === 'return' ? `TH_TAM_${numericId}` : `TAM${String(this.sequence).padStart(2, '0')}`);
    } while (this.documents.has(id));

    let items = Array.isArray(params.items) && params.items.length > 0 ? params.items : [];
    if (params.kind === 'return' && params.referenceDocumentId && items.length === 0) {
      items = this.getReturnDraftItems(params.referenceDocumentId);
    }

    const resolvedStaff = params.staff?.trim() || (params.staffId ? this.getStaffById(params.staffId)?.name : undefined);
    const document = {
      id,
      code,
      kind: params.kind,
      status: 'draft',
      version: 1,
      customer,
      staff: resolvedStaff,
      staffId: params.staffId ? String(params.staffId) : undefined,
      items: recalculateItems(items),
      discount: clampNumber(params.discount),
      fee: clampNumber(params.fee),
      paymentMethod: params.paymentMethod ?? 'cash',
      receivedAmount: clampNumber(params.receivedAmount ?? params.paidAmount),
      paidAmount: clampNumber(params.paidAmount),
      changeAmount: params.changeAmount !== undefined ? clampNumber(params.changeAmount) : undefined,
      creditUsed: params.creditUsed !== undefined ? clampNumber(params.creditUsed) : undefined,
      useCredit: params.useCredit !== undefined ? Boolean(params.useCredit) : undefined,
      allocationMode: params.kind === 'return' ? (params.allocationMode ?? 'refund') : undefined,
      debtOffsetAmount: readReturnAllocationAmount(params.debtOffsetAmount, 'debtOffsetAmount'),
      refundAmount: readReturnAllocationAmount(params.refundAmount, 'refundAmount'),
      referenceDocumentId: params.referenceDocumentId,
      invoiceDate: params.invoiceDate,
      createdAt: params.createdAt ?? new Date().toISOString(),
      creationClientToken: clientToken ?? undefined,
      creationRequestFingerprint: clientToken ? requestFingerprint : undefined,
      creationRequestCreatedAt: clientToken ? new Date().toISOString() : undefined
    };

    this.documents.set(document.id, document);
    if (options.persist !== false) {
      try {
        this.persist();
      } catch (error) {
        this.sequence = previousMutationState.sequence;
        this.customers = previousMutationState.customers;
        this.documents.delete(document.id);
        throw error;
      }
    }

    if (clientToken) {
      this.recentDraftCreations.set(clientToken, {
        documentId: document.id,
        fingerprint: requestFingerprint,
        createdAt: Date.now()
      });
      this.pruneRecentDraftCreations();
    }

    return this.getById(document.id);
  }

  updateDocument(id, patch, options = {}) {
    const previousDocument = this.documents.get(id);
    const current = this.getById(id);
    if (!current) {
      throw new Error('DOCUMENT_NOT_FOUND');
    }

    const patchKeys = Object.keys(patch ?? {}).filter((key) => key !== 'expectedVersion' && patch[key] !== undefined);
    const isAllowedCompletedPatch = patchKeys.every((key) => key === 'note' || key === 'invoiceDate' || key === 'itemNotes');
    if (current.status !== 'draft' && !isAllowedCompletedPatch) {
      throw new Error('COMPLETED_DOCUMENT_IMMUTABLE');
    }

    assertDocumentVersion(current, options.expectedVersion, { required: options.requireVersion === true });

    const updatesCompletedBusinessDate = current.status === 'completed' && patch.invoiceDate !== undefined;
    const previousMutationState = updatesCompletedBusinessDate
      ? {
          customerDebtEntries: this.customerDebtEntries.map((entry) => ({ ...entry })),
          returnableInvoices: this.returnableInvoices.map((invoice) => ({ ...invoice })),
          inventoryMovements: this.inventoryMovements.map((movement) => ({ ...movement }))
        }
      : null;

    const nextCustomer = patch.customerId ? this.getCustomerById(patch.customerId) : current.customer;
    if (!nextCustomer) {
      throw new Error('CUSTOMER_NOT_FOUND');
    }

    const rawSource = current.kind === 'return' && current.referenceDocumentId ? this.documents.get(current.referenceDocumentId) : null;
    const sourceInvoice = rawSource?.adjustedById ? (this.getEffectiveDocumentForLineage(rawSource) || rawSource) : rawSource;
    const sourceItemIds = new Set((sourceInvoice?.items ?? []).map((item) => item.id));

    const nextItems = patch.items
      ? recalculateItems(
          patch.items.map((item) => {
            const quantity = roundQuantity(clampNumber(item.quantity));
            const originQuantity = item.originQuantity !== undefined ? roundQuantity(clampNumber(item.originQuantity)) : undefined;
            if (
              current.kind === 'return' &&
              originQuantity !== undefined &&
              roundQuantity(quantity * getLineUnitConversionRate(item)) > roundQuantity(originQuantity * getLineUnitConversionRate(item))
            ) {
              throw new Error('RETURN_QUANTITY_EXCEEDS_ORIGIN');
            }

            const baseLineId = (sourceItemIds.has(item.id) && item.baseLineId !== item.id)
              ? item.id
              : (item.baseLineId ?? item.id);

            return {
              ...item,
              baseLineId,
              quantity,
              originQuantity,
              price: clampNumber(item.price)
            };
          })
        )
      : patch.itemNotes && typeof patch.itemNotes === 'object'
        ? current.items.map((item) => {
            if (Array.isArray(patch.itemNotes)) {
              const found = patch.itemNotes.find((entry) => entry && entry.id === item.id);
              return found ? { ...item, note: String(found.note ?? '') } : item;
            }
            return Object.prototype.hasOwnProperty.call(patch.itemNotes, item.id)
              ? { ...item, note: String(patch.itemNotes[item.id] ?? '') }
              : item;
          })
        : current.items;

    if (current.kind === 'return' && patch.items && nextItems.length > 0) {
      const draftValidation = validateDocument({
        ...current,
        items: nextItems
      }, { forCompletion: false });
      if (!draftValidation.ok) {
        const error = new Error(draftValidation.errors[0] ?? 'DOCUMENT_VALIDATION_FAILED');
        error.details = draftValidation.errors;
        throw error;
      }
    }

    const updated = {
      ...current,
      version: getDocumentVersion(current) + 1,
      customer: nextCustomer,
      items: nextItems,
      discount: patch.discount !== undefined ? clampNumber(patch.discount) : current.discount,
      fee: patch.fee !== undefined ? clampNumber(patch.fee) : current.fee,
      paymentMethod: patch.paymentMethod ?? current.paymentMethod,
      receivedAmount:
        patch.receivedAmount !== undefined
          ? clampNumber(patch.receivedAmount)
          : patch.paidAmount !== undefined
            ? clampNumber(patch.paidAmount)
            : current.receivedAmount ?? current.paidAmount,
      paidAmount: patch.paidAmount !== undefined ? clampNumber(patch.paidAmount) : current.paidAmount,
      changeAmount: patch.changeAmount !== undefined ? clampNumber(patch.changeAmount) : current.changeAmount,
      creditUsed:
        patch.creditUsed === null
          ? undefined
          : patch.creditUsed !== undefined
            ? clampNumber(patch.creditUsed)
            : current.creditUsed,
      useCredit: patch.useCredit !== undefined ? Boolean(patch.useCredit) : current.useCredit,
      allocationMode: patch.allocationMode !== undefined ? String(patch.allocationMode) : current.allocationMode,
      debtOffsetAmount: patch.debtOffsetAmount === null
        ? undefined
        : patch.debtOffsetAmount !== undefined
          ? readReturnAllocationAmount(patch.debtOffsetAmount, 'debtOffsetAmount')
          : current.debtOffsetAmount,
      refundAmount: patch.refundAmount === null
        ? undefined
        : patch.refundAmount !== undefined
          ? readReturnAllocationAmount(patch.refundAmount, 'refundAmount')
          : current.refundAmount,
      orderDepositAmount: patch.orderDepositAmount !== undefined ? clampNumber(patch.orderDepositAmount) : current.orderDepositAmount,
      orderId: patch.orderId !== undefined ? String(patch.orderId) : current.orderId,
      deliveryDate: patch.deliveryDate !== undefined ? String(patch.deliveryDate) : current.deliveryDate,
      deliveryAddress: patch.deliveryAddress !== undefined ? String(patch.deliveryAddress) : current.deliveryAddress,
      note: patch.note !== undefined ? String(patch.note) : current.note,
      invoiceDate: patch.invoiceDate !== undefined ? patch.invoiceDate : current.invoiceDate,
      staff: patch.staff !== undefined ? (patch.staff ? String(patch.staff) : undefined) : (patch.staffId ? this.getStaffById(patch.staffId)?.name : current.staff),
      staffId: patch.staffId !== undefined ? (patch.staffId ? String(patch.staffId) : undefined) : current.staffId
    };

    if (current.status === 'completed' && patch.invoiceDate !== undefined) {
      const newDate = patch.invoiceDate;
      if (Array.isArray(this.customerDebtEntries)) {
        this.customerDebtEntries.forEach((entry) => {
          if (entry.documentId === id) {
            entry.allocationAt = entry.allocationAt ?? entry.createdAt;
            entry.createdAt = newDate;
          }
        });
      }
      if (Array.isArray(this.returnableInvoices)) {
        this.returnableInvoices.forEach((inv) => {
          if (inv.id === id) {
            inv.createdAt = newDate;
          }
        });
      }
      if (Array.isArray(this.inventoryMovements)) {
        this.inventoryMovements.forEach((movement) => {
          if (movement.documentId === id) {
            movement.createdAt = newDate;
          }
        });
      }
    }

    this.documents.set(id, updated);
    if (options.persist !== false) {
      try {
        this.persist();
      } catch (error) {
        if (previousDocument) {
          this.documents.set(id, previousDocument);
        }
        if (previousMutationState) {
          this.customerDebtEntries = previousMutationState.customerDebtEntries;
          this.returnableInvoices = previousMutationState.returnableInvoices;
          this.inventoryMovements = previousMutationState.inventoryMovements;
        }
        throw error;
      }
    }
    return this.getById(id);
  }

  getCompletedReturnsForLineage(documentOrId) {
    const documentId = typeof documentOrId === 'string' ? documentOrId : documentOrId?.id;
    const current = this.getById(documentId);
    if (!current) return [];

    const rootRevisionId = current.revisionOfId ?? current.id;
    const lineageIds = new Set([current.id, rootRevisionId]);
    const lineageCodes = new Set();
    if (current.code) lineageCodes.add(current.code);

    const rootDoc = this.documents.get(rootRevisionId);
    if (rootDoc?.code) lineageCodes.add(rootDoc.code);

    for (const doc of this.documents.values()) {
      if (doc.id === rootRevisionId || doc.revisionOfId === rootRevisionId) {
        lineageIds.add(doc.id);
        if (doc.code) lineageCodes.add(doc.code);
      }
    }

    const returns = Array.from(this.documents.values()).filter((doc) => {
      if (doc.kind !== 'return' || doc.status !== 'completed') {
        return false;
      }
      if (doc.adjustedById) {
        return false;
      }
      const refId = doc.referenceDocumentId;
      const refCode = doc.referenceDocumentCode;
      return (
        (refId && (lineageIds.has(refId) || lineageCodes.has(refId))) ||
        (refCode && (lineageIds.has(refCode) || lineageCodes.has(refCode)))
      );
    });

    return returns.sort((a, b) => {
      const timeA = parseTimestamp(a.completedAt ?? a.createdAt);
      const timeB = parseTimestamp(b.completedAt ?? b.createdAt);
      if (timeB !== timeA) return timeB - timeA;
      return String(b.id).localeCompare(String(a.id));
    });
  }

  hasCompletedReturnForDocument(documentId) {
    return this.getCompletedReturnsForLineage(documentId).length > 0;
  }

  getEffectiveDocumentForLineage(documentOrId) {
    const startDoc = typeof documentOrId === 'string' ? this.getById(documentOrId) : documentOrId;
    if (!startDoc) return null;

    const rootId = startDoc.revisionOfId ?? startDoc.id;
    let curr = this.getById(rootId) ?? startDoc;
    const visited = new Set([curr.id]);
    while (curr.adjustedById && this.documents.has(curr.adjustedById)) {
      const nextDoc = this.documents.get(curr.adjustedById);
      if (visited.has(nextDoc.id)) {
        break;
      }
      visited.add(nextDoc.id);
      curr = nextDoc;
    }
    return curr;
  }

  reverseCompletedReturn(returnDocOrId, options = {}) {
    const returnId = typeof returnDocOrId === 'string' ? returnDocOrId : returnDocOrId?.id;
    const current = this.getById(returnId);
    if (!current) {
      throw new Error('DOCUMENT_NOT_FOUND');
    }
    if (current.kind !== 'return') {
      throw new Error('DOCUMENT_KIND_INVALID');
    }
    if (current.status === 'cancelled') {
      throw new Error('DOCUMENT_ALREADY_CANCELLED');
    }
    if (current.status !== 'completed') {
      throw new Error('DOCUMENT_STATUS_INVALID');
    }
    if (current.adjustedById) {
      throw new Error('DOCUMENT_ALREADY_ADJUSTED');
    }

    const reversedAt = new Date().toISOString();
    const reversalMovements = buildInventoryReversalMovementsFromPosDocument(current, this.products, reversedAt);
    validateInventoryMovements(reversalMovements, this.products);

    const previousInventorySnapshots = new Map(this.inventorySnapshots);
    const previousProducts = this.products;
    const previousInventoryMovements = [...this.inventoryMovements];
    const previousCustomerDebtEntries = [...this.customerDebtEntries];
    const previousCashbookEntries = [...this.cashbookEntries];
    const previousCashbookSequence = this.cashbookSequence;
    const previousDocument = this.documents.get(current.id);

    try {
      reversalMovements.forEach((movement) => this.applyMovementToSnapshot(movement));

      const debtOffsetAmount = clampNumber(current.debtOffsetAmount ?? current.debtOffset);
      if (debtOffsetAmount > 0) {
        this.customerDebtEntries.push(
          buildDebtEntry({
            id: `${current.id}-cancel-return-debt`,
            customerId: current.customer.id,
            documentId: current.id,
            documentCode: current.code,
            entryType: 'sales_debt',
            amount: debtOffsetAmount,
            direction: 'increase',
            createdAt: reversedAt,
            note: options.note ?? 'Huy phieu tra hang'
          })
        );
      }

      const extraDebtAmount = clampNumber(current.extraDebtAmount ?? current.extraDebt);
      if (extraDebtAmount > 0) {
        this.customerDebtEntries.push(
          buildDebtEntry({
            id: `${current.id}-cancel-return-extra-debt`,
            customerId: current.customer.id,
            documentId: current.id,
            documentCode: current.code,
            entryType: 'return_reduction',
            amount: extraDebtAmount,
            direction: 'decrease',
            createdAt: reversedAt,
            note: options.note ?? 'Huy cong no doi hang'
          })
        );
      }

      const refundAmount = clampNumber(current.refundAmount ?? current.refund);
      if (refundAmount > 0) {
        this.createSystemCashbookEntry({
          partnerId: current.customer.id,
          partnerName: current.customer.name,
          type: 'receipt',
          amount: refundAmount,
          category: 'Thu lai tien hoan tra hang',
          paymentMethod: current.paymentMethod ?? 'cash',
          sourceType: 'pos-cancel-reversal',
          sourceId: current.id,
          note: options.note ?? `Thu lai tien hoan ${current.code ?? current.id}`
        });
      }

      const excessDebtPaymentEntry = this.customerDebtEntries.find((e) => e.id === `${current.id}-excess-debt-payment`);
      if (excessDebtPaymentEntry && clampNumber(excessDebtPaymentEntry.amount) > 0) {
        this.customerDebtEntries.push(
          buildDebtEntry({
            id: `${current.id}-cancel-excess-debt-reversal`,
            customerId: current.customer.id,
            documentId: current.id,
            documentCode: current.code,
            entryType: 'sales_debt',
            amount: clampNumber(excessDebtPaymentEntry.amount),
            direction: 'increase',
            createdAt: reversedAt,
            note: options.note ?? `Khoi phuc no do huy phieu tra/doi hang ${current.code ?? current.id}`
          })
        );
      }

      const excessCreditDepositEntry = this.customerDebtEntries.find((e) => e.id === `${current.id}-excess-credit-deposit`);
      if (excessCreditDepositEntry && clampNumber(excessCreditDepositEntry.amount) > 0) {
        this.customerDebtEntries.push(
          buildDebtEntry({
            id: `${current.id}-cancel-excess-credit-reversal`,
            customerId: current.customer.id,
            documentId: current.id,
            documentCode: current.code,
            entryType: 'credit_offset',
            amount: clampNumber(excessCreditDepositEntry.amount),
            direction: 'increase',
            createdAt: reversedAt,
            note: options.note ?? `Hủy nạp dư có do hủy phiếu trả/đổi hàng ${current.code ?? current.id}`
          })
        );
      }

      const netCashToRefund = clampNumber(
        current.receivedAmount !== undefined
          ? Math.max(0, clampNumber(current.receivedAmount) - clampNumber(current.changeAmount))
          : clampNumber(current.extraPaidAmount ?? current.extraPaid)
      );
      if (netCashToRefund > 0) {
        this.createSystemCashbookEntry({
          partnerId: current.customer.id,
          partnerName: current.customer.name,
          type: 'payment',
          amount: netCashToRefund,
          category: 'Hoan tien doi hang',
          paymentMethod: current.paymentMethod ?? 'cash',
          sourceType: 'pos-cancel-reversal',
          sourceId: current.id,
          note: options.note ?? `Hoan tien doi hang ${current.code ?? current.id}`
        });
      }

      const reversedDoc = {
        ...current,
        version: getDocumentVersion(current) + 1,
        status: 'cancelled',
        cancelledAt: reversedAt,
        cancelNote: options.note ?? 'Hoàn tác phiếu trả hàng'
      };
      this.documents.set(current.id, reversedDoc);
      this.syncCustomerDebtProjection(current.customer.id);

      if (options.persist !== false) {
        this.persist();
      }
      return reversedDoc;
    } catch (error) {
      this.inventorySnapshots = previousInventorySnapshots;
      this.products = previousProducts;
      this.inventoryMovements = previousInventoryMovements;
      this.customerDebtEntries = previousCustomerDebtEntries;
      this.cashbookEntries = previousCashbookEntries;
      this.cashbookSequence = previousCashbookSequence;
      this.documents.set(current.id, previousDocument);
      this.syncCustomerDebtProjection(current.customer.id);
      throw error;
    }
  }

  reverseCompletedReturnsForDocument(documentId, options = {}) {
    const returns = this.getCompletedReturnsForLineage(documentId);
    if (returns.length === 0) {
      return [];
    }

    const previousInventorySnapshots = new Map(
      Array.from(this.inventorySnapshots.entries()).map(([k, v]) => [k, { ...v }])
    );
    const previousProducts = this.products.map((p) => ({ ...p }));
    const previousInventoryMovements = [...this.inventoryMovements];
    const previousCustomerDebtEntries = [...this.customerDebtEntries];
    const previousCashbookEntries = [...this.cashbookEntries];
    const previousCashbookSequence = this.cashbookSequence;
    const previousDocuments = new Map(
      Array.from(this.documents.entries()).map(([k, v]) => [k, { ...v }])
    );
    const previousReturnableInvoices = Array.isArray(this.returnableInvoices)
      ? this.returnableInvoices.map((inv) => ({ ...inv }))
      : [];
    const previousSequence = this.sequence;

    try {
      const reversed = [];
      for (const ret of returns) {
        reversed.push(
          this.reverseCompletedReturn(ret, {
            ...options,
            persist: false,
            note: options.note ?? `Hoàn tác phiếu trả hàng ${ret.code ?? ret.id} để điều chỉnh/hủy hóa đơn`
          })
        );
      }

      if (options.persist !== false) {
        this.persist();
      }
      return reversed;
    } catch (error) {
      this.inventorySnapshots = previousInventorySnapshots;
      this.products = previousProducts;
      this.inventoryMovements = previousInventoryMovements;
      this.customerDebtEntries = previousCustomerDebtEntries;
      this.cashbookEntries = previousCashbookEntries;
      this.cashbookSequence = previousCashbookSequence;
      this.documents = previousDocuments;
      this.returnableInvoices = previousReturnableInvoices;
      this.sequence = previousSequence;
      throw error;
    }
  }

  reviseAfterReturnReversal(id, patch = {}, options = {}) {
    const current = this.getById(id);
    if (!current) {
      throw new Error('DOCUMENT_NOT_FOUND');
    }

    if (current.isHistorical) {
      throw new Error('HISTORICAL_DOCUMENT_REVISION_UNSUPPORTED');
    }

    if (current.status !== 'completed') {
      throw new Error('DOCUMENT_STATUS_INVALID');
    }

    if (current.adjustedById) {
      throw new Error('DOCUMENT_ALREADY_ADJUSTED');
    }

    const previousInventorySnapshots = new Map(
      Array.from(this.inventorySnapshots.entries()).map(([k, v]) => [k, { ...v }])
    );
    const previousProducts = this.products.map((p) => ({ ...p }));
    const previousInventoryMovements = [...this.inventoryMovements];
    const previousCustomerDebtEntries = [...this.customerDebtEntries];
    const previousCashbookEntries = [...this.cashbookEntries];
    const previousCashbookSequence = this.cashbookSequence;
    const previousDocuments = new Map(
      Array.from(this.documents.entries()).map(([k, v]) => [k, { ...v }])
    );
    const previousReturnableInvoices = Array.isArray(this.returnableInvoices)
      ? this.returnableInvoices.map((inv) => ({ ...inv }))
      : [];
    const previousSequence = this.sequence;

    try {
      this.reverseCompletedReturnsForDocument(id, {
        persist: false,
        note: options.note ?? `Hoàn tác phiếu trả hàng để điều chỉnh hóa đơn ${current.code ?? current.id}`
      });

      const revised = this.reviseDocument(id, patch, { ...options, persist: false });
      if (options.persist !== false) {
        this.persist();
      }
      return revised;
    } catch (error) {
      this.inventorySnapshots = previousInventorySnapshots;
      this.products = previousProducts;
      this.inventoryMovements = previousInventoryMovements;
      this.customerDebtEntries = previousCustomerDebtEntries;
      this.cashbookEntries = previousCashbookEntries;
      this.cashbookSequence = previousCashbookSequence;
      this.documents = previousDocuments;
      this.returnableInvoices = previousReturnableInvoices;
      this.sequence = previousSequence;
      throw error;
    }
  }

  revisePosDocument(id, patch = {}, options = {}) {
    return this.reviseDocument(id, patch, options);
  }

  reviseDocument(id, patch = {}, options = {}) {
    const current = this.getById(id);
    if (!current) {
      throw new Error('DOCUMENT_NOT_FOUND');
    }


    assertDocumentVersion(current, options.expectedVersion, { required: options.requireVersion === true });

    if (current.isHistorical) {
      throw new Error('HISTORICAL_DOCUMENT_REVISION_UNSUPPORTED');
    }

    if (current.status !== 'completed') {
      throw new Error('DOCUMENT_STATUS_INVALID');
    }

    if (current.adjustedById) {
      throw new Error('DOCUMENT_ALREADY_ADJUSTED');
    }

    if (current.kind === 'sales') {
      const completedReturns = this.getCompletedReturnsForLineage(id);
      if (completedReturns.length > 0) {
        return this.reviseAfterReturnReversal(id, patch, options);
      }
    }

    const previousSequence = this.sequence;
    const requestedCustomerId = patch.customerId ?? patch.customer?.id;
    const nextCustomer = requestedCustomerId
      ? this.getCustomerById(requestedCustomerId)
      : patch.customer
        ? null
        : current.customer;

    if (!nextCustomer) {
      throw new Error('CUSTOMER_NOT_FOUND');
    }

    const rootRevisionId = current.revisionOfId ?? current.id;
    const rootDoc = this.documents.get(rootRevisionId);
    const originalCreatedAt = current.originalCreatedAt ?? rootDoc?.originalCreatedAt ?? rootDoc?.createdAt ?? current.createdAt;
    const revisionNumber = Array.from(this.documents.values()).filter((document) => document.revisionOfId === rootRevisionId).length + 1;
    let numericId;
    let revisedId;
    let allocatedSequence = previousSequence;
    do {
      allocatedSequence += 1;
      numericId = String(allocatedSequence).padStart(3, '0');
      revisedId = `${rootRevisionId}-rev-${numericId}`;
    } while (this.documents.has(revisedId));
    const revisedAt = new Date().toISOString();
    const revisedItems = snapshotLineCosts(recalculateItems(patch.items ?? current.items), this.products);
    const rootCode = rootDoc?.code || current.code || current.id;
    const revisedCode = formatAdjustedDocumentCode(rootCode, revisionNumber, current.kind);

    let revised = {
      ...current,
      id: revisedId,
      code: revisedCode,
      originalCode: current.code,
      originalCreatedAt,
      referenceDocumentId: current.kind === 'return' ? current.referenceDocumentId : current.id,
      adjustedFromId: current.id,
      customer: nextCustomer,
      items: revisedItems,
      discount: patch.discount !== undefined ? clampNumber(patch.discount) : current.discount,
      fee: patch.fee !== undefined ? clampNumber(patch.fee) : current.fee,
      paymentMethod: patch.paymentMethod ?? current.paymentMethod,
      receivedAmount:
        patch.receivedAmount !== undefined
          ? clampNumber(patch.receivedAmount)
          : patch.paidAmount !== undefined
            ? clampNumber(patch.paidAmount)
            : current.receivedAmount ?? current.paidAmount,
      paidAmount: patch.paidAmount !== undefined ? clampNumber(patch.paidAmount) : current.paidAmount,
      changeAmount:
        patch.changeAmount !== undefined
          ? clampNumber(patch.changeAmount)
          : current.changeAmount ?? 0,
      orderDepositAmount: patch.orderDepositAmount !== undefined ? clampNumber(patch.orderDepositAmount) : current.orderDepositAmount,
      useCredit: patch.useCredit !== undefined ? Boolean(patch.useCredit) : current.useCredit,
      creditUsed:
        patch.useCredit === false
          ? 0
          : patch.creditUsed === null
            ? undefined
            : patch.creditUsed !== undefined
              ? clampNumber(patch.creditUsed)
              : current.creditUsed,
      allocationMode: patch.allocationMode !== undefined ? String(patch.allocationMode) : current.allocationMode,
      debtOffsetAmount: patch.debtOffsetAmount === null
        ? undefined
        : patch.debtOffsetAmount !== undefined
          ? readReturnAllocationAmount(patch.debtOffsetAmount, 'debtOffsetAmount')
          : current.debtOffsetAmount,
      refundAmount: patch.refundAmount === null
        ? undefined
        : patch.refundAmount !== undefined
          ? readReturnAllocationAmount(patch.refundAmount, 'refundAmount')
          : current.refundAmount,
      note: patch.note !== undefined ? String(patch.note) : current.note,
      invoiceDate: patch.invoiceDate !== undefined ? patch.invoiceDate : current.invoiceDate,
      createdAt: revisedAt,
      completedAt: revisedAt,
      revisionOfId: rootRevisionId,
      adjustmentReason: patch.adjustmentReason ? String(patch.adjustmentReason) : `Điều chỉnh hóa đơn ${current.code ?? current.id}`,
      adjustedById: undefined,
      version: 1
    };

    const validation = validateDocument({
      ...revised,
      status: 'draft'
    }, { forCompletion: true });
    if (!validation.ok) {
      const error = new Error('DOCUMENT_VALIDATION_FAILED');
      error.details = validation.errors;
      throw error;
    }

    const revisionBusinessDate = revised.invoiceDate ?? revised.createdAt ?? revisedAt;

    let returnReversalEntries = [];
    let revisedReturnSummary = null;
    let salesReversalEntries = [];
    let revisedSalesSummary = null;
    if (current.kind === 'return') {
      returnReversalEntries = buildDebtReversalEntriesForCompletedReturn(
        current,
        revisionBusinessDate,
        `revision-${revisionNumber}`,
        this.customerDebtEntries
      ).map((entry) => ({ ...entry, allocationAt: revisedAt }));
      const revisedCustomerLedger = this.getCustomerDebtLedger(revised.customer.id);
      const revisedCustomerSettlementLedger =
        current.customer.id === revised.customer.id ? [...revisedCustomerLedger, ...returnReversalEntries] : revisedCustomerLedger;
      revisedReturnSummary = {
        customerId: revised.customer.id,
        ...calculateDebtSummaryFromEntries(revisedCustomerSettlementLedger)
      };
    } else if (current.kind === 'sales') {
      salesReversalEntries = buildDebtReversalEntriesForCompletedSales(
        current,
        revisionBusinessDate,
        `revision-${revisionNumber}`,
        this.customerDebtEntries
      ).map((entry) => ({ ...entry, allocationAt: revisedAt }));
      const revisedCustomerLedger = this.getCustomerDebtLedger(revised.customer.id);
      const revisedCustomerSettlementLedger =
        current.customer.id === revised.customer.id ? [...revisedCustomerLedger, ...salesReversalEntries] : revisedCustomerLedger;
      revisedSalesSummary = {
        customerId: revised.customer.id,
        ...calculateDebtSummaryFromEntries(revisedCustomerSettlementLedger)
      };
    }

    let salesSettlement = null;
    let returnSettlement = null;

    if (revised.kind === 'sales') {
      const isGuest = isGuestCustomer(revised.customer, revised.customerId);
      const liveCredit = (!isGuest && revisedSalesSummary) ? (revisedSalesSummary.availableCredit ?? 0) : 0;
      const liveDebt = (!isGuest && revisedSalesSummary) ? (revisedSalesSummary.receivableDebt ?? 0) : 0;
      const useCredit = !isGuest && revised.useCredit !== false;
      salesSettlement = calculateSalesSettlement(revised, { liveCredit, liveDebt, useCredit });
      if (isGuest && salesSettlement.debtAmount > 0) {
        throw createGuestPaymentRequiredError(revised, salesSettlement);
      }
      revised = {
        ...revised,
        creditUsed: salesSettlement.creditUsed,
        amountDueAfterCredit: salesSettlement.amountDueAfterCredit,
        receivedAmount: salesSettlement.receivedAmount,
        paidAmount: salesSettlement.paidAmount,
        changeAmount: salesSettlement.changeAmount,
        grossExcess: salesSettlement.grossExcess,
        retainedExcess: salesSettlement.retainedExcess,
        debtReduction: salesSettlement.debtReduction,
        creditDeposit: salesSettlement.creditDeposit,
        debtAmount: salesSettlement.debtAmount
      };
    } else if (revised.kind === 'return') {
      returnSettlement = calculateReturnSettlement(revised, revisedReturnSummary);
      const isGuest = isGuestCustomer(revised.customer, revised.customerId);
      if (isGuest && returnSettlement.extraDebtAmount > 0) {
        throw createGuestPaymentRequiredError(revised, returnSettlement);
      }
      revised = {
        ...revised,
        receivedAmount: returnSettlement.receivedAmount,
        paidAmount: returnSettlement.extraPaidAmount,
        returnValue: returnSettlement.returnValue,
        exchangeValue: returnSettlement.exchangeValue,
        returnBalance: returnSettlement.returnBalance,
        debtOffsetAmount: returnSettlement.debtOffsetAmount,
        refundAmount: returnSettlement.refundAmount,
        extraDueAmount: returnSettlement.extraDueAmount,
        extraPaidAmount: returnSettlement.extraPaidAmount,
        extraDebtAmount: returnSettlement.extraDebtAmount,
        changeAmount: returnSettlement.changeAmount,
        grossExcess: returnSettlement.grossExcess,
        retainedExcess: returnSettlement.retainedExcess,
        debtReduction: returnSettlement.debtReduction,
        creditDeposit: returnSettlement.creditDeposit
      };
    }

    const reversalMovements = buildInventoryReversalMovementsFromPosDocument(current, this.products, revisedAt).map((movement) => ({
      ...movement,
      id: `${revised.id}-reverse-${movement.id}`,
      documentId: revised.id,
      note: `Điều chỉnh đảo ${current.code ?? current.id}`
    }));
    const revisedMovements = buildInventoryMovementsFromPosDocument(revised, this.products, revisedAt).map((movement) => ({
      ...movement,
      id: `${revised.id}-apply-${movement.id}`,
      documentId: revised.id,
      note: `Điều chỉnh áp dụng ${revised.code ?? revised.id}`
    }));
    const movements = [...reversalMovements, ...revisedMovements];
    validateInventoryMovements(movements, this.products);

    const originalTotal = calculateDocumentTotal(current.items, current.discount, current.fee);
    const revisedTotal = calculateDocumentTotal(revised.items, revised.discount, revised.fee);
    revised = {
      ...revised,
      adjustmentSummary: {
        originalTotal,
        revisedTotal,
        totalDelta: revisedTotal - originalTotal,
        originalPaidAmount: clampNumber(current.paidAmount),
        revisedPaidAmount: clampNumber(revised.paidAmount),
        paidDelta: clampNumber(revised.paidAmount) - clampNumber(current.paidAmount),
        inventoryDeltaCount: movements.length
      }
    };

    const retainedDebtPaymentAllocationsBeforeRevision = current.kind === 'sales'
      ? getRetainedDebtPaymentAllocationsForLineage({
          entries: this.customerDebtEntries,
          documents: this.documents,
          cashbookEntries: this.cashbookEntries,
          document: current,
          customerId: current.customer.id
        })
      : [];

    const previousInventorySnapshots = new Map(
      Array.from(this.inventorySnapshots.entries()).map(([k, v]) => [k, { ...v }])
    );
    const previousProducts = this.products.map((p) => ({ ...p }));
    const previousInventoryMovements = [...this.inventoryMovements];
    const previousCustomerDebtEntries = [...this.customerDebtEntries];
    const previousCashbookEntries = [...this.cashbookEntries];
    const previousCashbookSequence = this.cashbookSequence;
    const previousDocument = this.documents.get(current.id);

    try {
      this.sequence = allocatedSequence;
      movements.forEach((movement) => this.applyMovementToSnapshot(movement));

      if (current.kind === 'sales') {
        const originalCashAmount = getSalesCashbookAmount(current);
        if (originalCashAmount > 0) {
          this.createSystemCashbookEntry({
            partnerId: current.customer.id,
            partnerName: current.customer.name,
            type: 'payment',
            amount: originalCashAmount,
            category: 'Dao giao dich dieu chinh hoa don',
            paymentMethod: current.paymentMethod ?? 'cash',
            sourceType: 'pos-revision-reversal',
            sourceId: current.id,
            documentId: current.id,
            referenceId: revised.id,
            createdAt: revisedAt,
            note: `Dao giao dich goc ${current.code ?? current.id} cho ${revised.code ?? revised.id}`
          });
        }
      } else if (current.kind === 'return') {
        const originalRefundAmount = clampNumber(current.refundAmount);
        if (originalRefundAmount > 0) {
          this.createSystemCashbookEntry({
            partnerId: current.customer.id,
            partnerName: current.customer.name,
            type: 'receipt',
            amount: originalRefundAmount,
            category: 'Dao hoan tien dieu chinh tra hang',
            paymentMethod: current.paymentMethod ?? 'cash',
            sourceType: 'pos-revision-reversal',
            sourceId: current.id,
            documentId: current.id,
            referenceId: revised.id,
            createdAt: revisedAt,
            note: `Dao hoan tien goc ${current.code ?? current.id} cho ${revised.code ?? revised.id}`
          });
        }

        const originalExtraCashAmount = getReturnExtraCashbookAmount(current);
        if (originalExtraCashAmount > 0) {
          this.createSystemCashbookEntry({
            partnerId: current.customer.id,
            partnerName: current.customer.name,
            type: 'payment',
            amount: originalExtraCashAmount,
            category: 'Dao thu tien dieu chinh doi hang',
            paymentMethod: current.paymentMethod ?? 'cash',
            sourceType: 'pos-revision-reversal',
            sourceId: current.id,
            documentId: current.id,
            referenceId: revised.id,
            createdAt: revisedAt,
            note: `Dao thu tien goc ${current.code ?? current.id} cho ${revised.code ?? revised.id}`
          });
        }
      }

      let previousBalance = 0;
      let debtAfter = 0;

      if (current.kind === 'sales') {
        this.customerDebtEntries.push(...salesReversalEntries);

        const revisedDebt = revised.debtAmount;
        const debtPaymentAllocations = retainedDebtPaymentAllocationsBeforeRevision;
        const allocatedDebtPayments = debtPaymentAllocations.reduce(
          (sum, allocation) => sum + clampNumber(allocation.amount),
          0
        );
        const debtPaymentRefundAmount =
          current.customer.id === revised.customer.id
            ? Math.max(0, allocatedDebtPayments - revisedDebt)
            : allocatedDebtPayments;
        const refundedPaymentAllocations = selectRefundedPaymentAllocations(
          debtPaymentAllocations,
          debtPaymentRefundAmount
        );

        previousBalance = revisedSalesSummary?.receivableDebt ?? 0;
        this.customerDebtEntries.push(...buildDebtEntriesForCompletedSales(revised, salesSettlement));

        if (debtPaymentRefundAmount > 0) {
          this.customerDebtEntries.push({
            ...buildDebtEntry({
              id: `${current.id}-revision-${revisionNumber}-payment-refund`,
              customerId: current.customer.id,
              documentId: current.id,
              documentCode: current.code,
              entryType: 'credit_refund',
              amount: debtPaymentRefundAmount,
              direction: 'increase',
              createdAt: revisionBusinessDate,
              allocationAt: revisedAt,
              paymentMethod: revised.paymentMethod ?? current.paymentMethod ?? 'cash',
              note: `Ghi nhận tiền thu nợ đã hoàn khi điều chỉnh ${current.code ?? current.id}`
            }),
            sourceType: 'pos-revision-refund-ledger',
            referenceId: revised.id,
            paymentAllocations: refundedPaymentAllocations
          });
          const refundGroups = groupRefundAllocationsByPaymentMethod(
            refundedPaymentAllocations,
            revised.paymentMethod ?? current.paymentMethod ?? 'cash'
          );
          for (const refundGroup of refundGroups) {
            this.createSystemCashbookEntry({
              partnerId: current.customer.id,
              partnerName: current.customer.name,
              type: 'payment',
              amount: refundGroup.amount,
              category: 'Hoan tien dieu chinh hoa don',
              paymentMethod: refundGroup.paymentMethod,
              sourceType: 'pos-revision-refund',
              sourceId: revised.id,
              documentId: current.id,
              referenceId: revised.id,
              paymentAllocations: refundGroup.paymentAllocations,
              createdAt: revisedAt,
              note: `Hoan tien thu no du sau khi dieu chinh ${current.code ?? current.id}`
            });
          }
        }

        const revisedCustomerFinalSummary = this.getCustomerDebtSummary(revised.customer.id);
        debtAfter = revisedCustomerFinalSummary?.receivableDebt ?? 0;
        revised = {
          ...revised,
          creditAfter: revisedCustomerFinalSummary?.availableCredit ?? 0,
          netBalanceAfter: revisedCustomerFinalSummary?.netBalance ?? debtAfter
        };
      } else if (current.kind === 'return') {
        this.customerDebtEntries.push(...returnReversalEntries);
        previousBalance = revisedReturnSummary?.receivableDebt ?? 0;
        this.customerDebtEntries.push(...buildDebtEntriesForCompletedReturn(revised, revisedReturnSummary));
        const revisedCustomerFinalSummary = this.getCustomerDebtSummary(revised.customer.id);
        debtAfter = revisedCustomerFinalSummary?.receivableDebt ?? 0;
        revised = {
          ...revised,
          previousDebt: previousBalance,
          previousCredit: revisedReturnSummary?.availableCredit ?? 0,
          previousNetBalance: revisedReturnSummary?.netBalance ?? previousBalance,
          creditAfter: revisedCustomerFinalSummary?.availableCredit ?? 0,
          netBalanceAfter: revisedCustomerFinalSummary?.netBalance ?? debtAfter
        };
      }

      const balances = this.getDocumentChronologicalBalances(revised);
      revised = {
        ...revised,
        previousBalance: balances.previousBalance,
        previousDebt: balances.previousDebt,
        previousCredit: balances.previousCredit,
        previousNetBalance: balances.previousNetBalance,
        debtAfter: balances.debtAfter,
        creditAfter: balances.creditAfter,
        netBalanceAfter: balances.netBalanceAfter
      };

      this.documents.set(current.id, {
        ...current,
        version: getDocumentVersion(current) + 1,
        adjustedById: revised.id,
        adjustmentReason: revised.adjustmentReason,
        adjustmentSummary: revised.adjustmentSummary
      });
      this.documents.set(revised.id, revised);
      this.syncCustomerDebtProjection(current.customer.id);
      if (revised.customer.id !== current.customer.id) {
        this.syncCustomerDebtProjection(revised.customer.id);
      }
      if (options.persist !== false) {
        this.persist();
      }
      return this.getById(revised.id);
    } catch (error) {
      this.inventorySnapshots = previousInventorySnapshots;
      this.products = previousProducts;
      this.inventoryMovements = previousInventoryMovements;
      this.customerDebtEntries = previousCustomerDebtEntries;
      this.cashbookEntries = previousCashbookEntries;
      this.cashbookSequence = previousCashbookSequence;
      this.sequence = previousSequence;
      if (previousDocument) {
        this.documents.set(current.id, previousDocument);
      }
      this.documents.delete(revised.id);
      throw error;
    }
  }

  completeDocument(id, options = {}) {
    const current = this.getById(id);
    if (!current) {
      throw new Error('DOCUMENT_NOT_FOUND');
    }


    assertDocumentVersion(current, options.expectedVersion, { required: options.requireVersion === true });

    const validation = validateDocument(current, { forCompletion: true });
    if (!validation.ok) {
      const error = new Error('DOCUMENT_VALIDATION_FAILED');
      error.details = validation.errors;
      throw error;
    }

    let docToComplete = current;
    if (current.kind === 'return') {
      const lineageResolution = this.resolveReturnSourceLineage(current);
      if (!lineageResolution.ok) {
        const error = new Error(lineageResolution.errorCode);
        error.code = lineageResolution.errorCode;
        error.details = lineageResolution.message;
        throw error;
      }

      const effectiveSourceId = lineageResolution.isRevised ? lineageResolution.latestSource.id : current.referenceDocumentId;
      const effectiveSourceCode = lineageResolution.isRevised ? lineageResolution.latestSource.code : current.referenceDocumentCode;

      if (lineageResolution.isRevised) {
        docToComplete = {
          ...current,
          referenceDocumentId: effectiveSourceId,
          referenceDocumentCode: effectiveSourceCode
        };
      }

      this.assertReturnSourceIsValid(effectiveSourceId);
      const returnValidation = this.validateReturnQuantitiesAgainstSource(docToComplete);
      if (!returnValidation.ok) {
        const error = new Error('DOCUMENT_VALIDATION_FAILED');
        error.details = returnValidation.errors;
        throw error;
      }
    }

    const completedAt = new Date().toISOString();
    let completedCode = docToComplete.code;
    let originalCode = docToComplete.originalCode;
    if (isTemporaryCode(completedCode)) {
      const nextSeq = deriveMaxOfficialSequence(this.documents, docToComplete.kind, [this.returnableInvoices, this.completedSalesInvoices]) + 1;
      completedCode = promoteToOfficialCode(docToComplete, nextSeq);
      originalCode = docToComplete.code || undefined;
    }

    let completed = {
      ...docToComplete,
      code: completedCode,
      originalCode,
      version: getDocumentVersion(current) + 1,
      items: snapshotLineCosts(recalculateItems(docToComplete.items ?? []), this.products),
      status: 'completed',
      completedAt
    };
    const movements = buildInventoryMovementsFromPosDocument(completed, this.products, completed.invoiceDate ?? completed.completedAt);
    validateInventoryMovements(movements, this.products);
    let pendingDebtEntries = [];

    const previousSummary = this.getCustomerDebtSummary(completed.customer.id);
    const previousBalance = previousSummary?.receivableDebt ?? 0;

    if (completed.kind === 'sales') {
      const isGuest = isGuestCustomer(completed.customer, completed.customerId);
      const liveCredit = (!isGuest && previousSummary)
        ? (previousSummary.availableCredit ?? 0)
        : 0;
      const liveDebt = (!isGuest && previousSummary)
        ? (previousSummary.receivableDebt ?? 0)
        : 0;
      const useCredit = !isGuest && completed.useCredit !== false;
      const settlement = calculateSalesSettlement(completed, { liveCredit, liveDebt, useCredit });
      if (isGuest && settlement.debtAmount > 0) {
        throw createGuestPaymentRequiredError(completed, settlement);
      }
      completed = {
        ...completed,
        creditUsed: settlement.creditUsed,
        amountDueAfterCredit: settlement.amountDueAfterCredit,
        receivedAmount: settlement.receivedAmount,
        paidAmount: settlement.paidAmount,
        changeAmount: settlement.changeAmount,
        grossExcess: settlement.grossExcess,
        retainedExcess: settlement.retainedExcess,
        debtReduction: settlement.debtReduction,
        creditDeposit: settlement.creditDeposit,
        debtAmount: settlement.debtAmount
      };
      pendingDebtEntries = buildDebtEntriesForCompletedSales(completed, settlement);
    } else if (completed.kind === 'return') {
      const currentSummary = previousSummary;
      const settlement = calculateReturnSettlement(completed, currentSummary);
      const isGuest = isGuestCustomer(completed.customer, completed.customerId);
      if (isGuest && settlement.extraDebtAmount > 0) {
        throw createGuestPaymentRequiredError(completed, settlement);
      }
      completed = {
        ...completed,
        receivedAmount: settlement.receivedAmount,
        paidAmount: settlement.extraPaidAmount,
        returnValue: settlement.returnValue,
        exchangeValue: settlement.exchangeValue,
        returnBalance: settlement.returnBalance,
        debtOffsetAmount: settlement.debtOffsetAmount,
        refundAmount: settlement.refundAmount,
        extraDueAmount: settlement.extraDueAmount,
        extraPaidAmount: settlement.extraPaidAmount,
        extraDebtAmount: settlement.extraDebtAmount,
        changeAmount: settlement.changeAmount,
        grossExcess: settlement.grossExcess,
        retainedExcess: settlement.retainedExcess,
        debtReduction: settlement.debtReduction,
        creditDeposit: settlement.creditDeposit
      };
      pendingDebtEntries = buildDebtEntriesForCompletedReturn(completed, currentSummary);
    }

    const previousCompletionState = {
      documents: this.documents,
      inventorySnapshots: this.inventorySnapshots,
      products: this.products,
      inventoryMovements: this.inventoryMovements,
      customerDebtEntries: this.customerDebtEntries,
      customers: this.customers,
      warehouses: this.warehouses,
      cashbookEntries: this.cashbookEntries,
      cashbookSequence: this.cashbookSequence
    };

    this.documents = new Map(this.documents);
    this.inventorySnapshots = new Map(this.inventorySnapshots);
    this.products = [...this.products];
    this.inventoryMovements = [...this.inventoryMovements];
    this.customerDebtEntries = [...this.customerDebtEntries];
    this.customers = this.customers.map((customer) => ({ ...customer }));
    this.warehouses = [...this.warehouses];
    this.cashbookEntries = [...this.cashbookEntries];

    try {
      movements.forEach((movement) => {
        this.applyMovementToSnapshot(movement);
      });

      this.customerDebtEntries.push(...pendingDebtEntries);
      this.syncCustomerDebtProjection(completed.customer.id);
      const balances = this.getDocumentChronologicalBalances(completed);
      completed = {
        ...completed,
        previousBalance: balances.previousBalance,
        previousDebt: balances.previousDebt,
        previousCredit: balances.previousCredit,
        previousNetBalance: balances.previousNetBalance,
        debtAfter: balances.debtAfter,
        creditAfter: balances.creditAfter,
        netBalanceAfter: balances.netBalanceAfter
      };
      this.documents.set(id, completed);
      this.persist();
    } catch (error) {
      this.documents = previousCompletionState.documents;
      this.inventorySnapshots = previousCompletionState.inventorySnapshots;
      this.products = previousCompletionState.products;
      this.inventoryMovements = previousCompletionState.inventoryMovements;
      this.customerDebtEntries = previousCompletionState.customerDebtEntries;
      this.customers = previousCompletionState.customers;
      this.warehouses = previousCompletionState.warehouses;
      this.cashbookEntries = previousCompletionState.cashbookEntries;
      this.cashbookSequence = previousCompletionState.cashbookSequence;

      if (error instanceof Error && error.message === 'INSUFFICIENT_STOCK') {
        const failedMovement = movements.find((movement) => {
          const snapshot = this.inventorySnapshots.get(
            getInventorySnapshotKey(movement.productId, movement.warehouseCode)
          );
          return movement.kind !== 'sales-return' && normalizeSignedStock(snapshot?.stockOnHand) < clampNumber(movement.quantity);
        });
        const movement = failedMovement ?? movements[0];
        const snapshot = this.getInventorySnapshot(movement.productId, movement.warehouseCode);
        const product = this.getProducts().find((item) => item.id === movement.productId);
        const stockError = new Error('INSUFFICIENT_STOCK');
        stockError.details = {
          productId: movement.productId,
          productCode: product?.code ?? snapshot?.code ?? movement.productId,
          productName: product?.name ?? snapshot?.name ?? '',
          availableStock: normalizeSignedStock(snapshot?.stockOnHand),
          requestedQuantity: clampNumber(movement.quantity)
        };
        throw stockError;
      }

      throw error;
    }

    return this.getById(id);
  }

  createSystemCashbookEntry(payload = {}) {
    const nextNumber = this.cashbookSequence + 1;
    this.cashbookSequence = nextNumber;
    const entry = normalizeManualCashbookEntry(
      {
        ...payload,
        id: `cash-${String(nextNumber).padStart(6, '0')}`,
        code: payload.code ?? `${payload.type === 'payment' ? 'PC' : 'PT'}${String(nextNumber).padStart(6, '0')}`,
        createdAt: payload.createdAt ?? new Date().toISOString()
      },
      nextNumber
    );
    this.cashbookEntries.push(entry);
    return entry;
  }

  cancelDocument(id, options = {}) {
    return this.cancelPosDocument(id, options);
  }

  cancelAfterReturnReversal(id, options = {}) {
    const current = this.getById(id);
    if (!current) {
      throw new Error('DOCUMENT_NOT_FOUND');
    }

    if (current.status === 'cancelled') {
      throw new Error('DOCUMENT_ALREADY_CANCELLED');
    }

    if (current.status !== 'completed') {
      throw new Error('DOCUMENT_STATUS_INVALID');
    }

    if (current.adjustedById) {
      throw new Error('DOCUMENT_ALREADY_ADJUSTED');
    }

    const previousInventorySnapshots = new Map(
      Array.from(this.inventorySnapshots.entries()).map(([k, v]) => [k, { ...v }])
    );
    const previousProducts = this.products.map((p) => ({ ...p }));
    const previousInventoryMovements = [...this.inventoryMovements];
    const previousCustomerDebtEntries = [...this.customerDebtEntries];
    const previousCashbookEntries = [...this.cashbookEntries];
    const previousCashbookSequence = this.cashbookSequence;
    const previousDocuments = new Map(
      Array.from(this.documents.entries()).map(([k, v]) => [k, { ...v }])
    );
    const previousReturnableInvoices = Array.isArray(this.returnableInvoices)
      ? this.returnableInvoices.map((inv) => ({ ...inv }))
      : [];
    const previousSequence = this.sequence;

    try {
      this.reverseCompletedReturnsForDocument(id, {
        persist: false,
        note: options.note ?? `Hoàn tác phiếu trả hàng để hủy hóa đơn ${current.code ?? current.id}`
      });

      const cancelled = this.cancelPosDocument(id, { ...options, persist: false });
      if (options.persist !== false) {
        this.persist();
      }
      return cancelled;
    } catch (error) {
      this.inventorySnapshots = previousInventorySnapshots;
      this.products = previousProducts;
      this.inventoryMovements = previousInventoryMovements;
      this.customerDebtEntries = previousCustomerDebtEntries;
      this.cashbookEntries = previousCashbookEntries;
      this.cashbookSequence = previousCashbookSequence;
      this.documents = previousDocuments;
      this.returnableInvoices = previousReturnableInvoices;
      this.sequence = previousSequence;
      throw error;
    }
  }

  cancelPosDocument(id, options = {}) {
    const current = this.getById(id);
    if (!current) {
      throw new Error('DOCUMENT_NOT_FOUND');
    }

    assertDocumentVersion(current, options.expectedVersion, { required: options.requireVersion === true });

    if (current.status === 'cancelled') {
      throw new Error('DOCUMENT_ALREADY_CANCELLED');
    }

    if (current.status !== 'completed') {
      throw new Error('DOCUMENT_STATUS_INVALID');
    }

    if (current.adjustedById) {
      throw new Error('DOCUMENT_ALREADY_ADJUSTED');
    }

    if (current.kind === 'return') {
      return this.reverseCompletedReturn(current, options);
    }

    if (current.kind === 'sales') {
      const completedReturns = this.getCompletedReturnsForLineage(id);
      if (completedReturns.length > 0) {
        return this.cancelAfterReturnReversal(id, options);
      }
    }

    const cancelledAt = new Date().toISOString();
    const reversalMovements = buildInventoryReversalMovementsFromPosDocument(current, this.products, cancelledAt);
    validateInventoryMovements(reversalMovements, this.products);

    const previousInventorySnapshots = new Map(
      Array.from(this.inventorySnapshots.entries()).map(([k, v]) => [k, { ...v }])
    );
    const previousProducts = this.products.map((p) => ({ ...p }));
    const previousInventoryMovements = [...this.inventoryMovements];
    const previousCustomerDebtEntries = [...this.customerDebtEntries];
    const previousCashbookEntries = [...this.cashbookEntries];
    const previousCashbookSequence = this.cashbookSequence;
    const previousDocument = this.documents.get(id);
    const previousReturnableInvoices = Array.isArray(this.returnableInvoices) ? [...this.returnableInvoices] : [];
    const previousSequence = this.sequence;

    try {
      reversalMovements.forEach((movement) => this.applyMovementToSnapshot(movement));

      if (current.kind === 'sales') {
        const originalDebt = Math.max(0, calculateSalesSettlement(current).debtAmount);
        const retainedDebtPaymentAllocations = getRetainedDebtPaymentAllocationsForLineage({
          entries: this.customerDebtEntries,
          documents: this.documents,
          cashbookEntries: this.cashbookEntries,
          document: current,
          customerId: current.customer.id
        });
        const retainedDebtPaymentAmount = retainedDebtPaymentAllocations.reduce(
          (sum, allocation) => sum + clampNumber(allocation.amount),
          0
        );
        const debtPaymentAmountToRefund = Math.min(originalDebt, retainedDebtPaymentAmount);
        const refundedPaymentAllocations = selectRefundedPaymentAllocations(
          retainedDebtPaymentAllocations,
          debtPaymentAmountToRefund
        );
        const outstandingDebtToReverse = Math.max(0, originalDebt - debtPaymentAmountToRefund);

        if (outstandingDebtToReverse > 0) {
          this.customerDebtEntries.push(
            buildDebtEntry({
              id: `${current.id}-cancel-debt-reversal`,
              customerId: current.customer.id,
              documentId: current.id,
              documentCode: current.code,
              entryType: 'return_reduction',
              amount: outstandingDebtToReverse,
              direction: 'decrease',
              createdAt: cancelledAt,
              note: options.note ?? 'Huy hoa don ban hang'
            })
          );
        }

        const isGuest = isGuestCustomer(current.customer, current.customerId);
        const salesPaymentAmount = Math.min(clampNumber(current.paidAmount), calculateSalesSettlement(current).netTotal);
        if (!isGuest && salesPaymentAmount > 0 && !this.customerDebtEntries.some((e) => e.id === `${current.id}-cancel-sales-payment-reversal`)) {
          this.customerDebtEntries.push(
            buildDebtEntry({
              id: `${current.id}-cancel-sales-payment-reversal`,
              customerId: current.customer.id,
              documentId: current.id,
              documentCode: current.code,
              entryType: 'sales_payment_refund',
              amount: salesPaymentAmount,
              direction: 'increase',
              createdAt: cancelledAt,
              note: options.note ?? `Hoan tien thanh toan hoa don ${current.code ?? current.id}`
            })
          );
        }

        if (!isGuest && clampNumber(current.creditUsed) > 0) {
          this.customerDebtEntries.push(
            buildDebtEntry({
              id: `${current.id}-cancel-credit-restore`,
              customerId: current.customer.id,
              documentId: current.id,
              documentCode: current.code,
              entryType: 'credit_restore',
              amount: clampNumber(current.creditUsed),
              direction: 'increase',
              createdAt: cancelledAt,
              note: options.note ?? `Hoàn lại dư có do hủy hóa đơn ${current.code ?? current.id}`
            })
          );
        }

        const excessDebtPaymentEntry = this.customerDebtEntries.find((e) => e.id === `${current.id}-excess-debt-payment`);
        if (excessDebtPaymentEntry && clampNumber(excessDebtPaymentEntry.amount) > 0) {
          this.customerDebtEntries.push(
            buildDebtEntry({
              id: `${current.id}-cancel-excess-debt-reversal`,
              customerId: current.customer.id,
              documentId: current.id,
              documentCode: current.code,
              entryType: 'sales_debt',
              amount: clampNumber(excessDebtPaymentEntry.amount),
              direction: 'increase',
              createdAt: cancelledAt,
              note: options.note ?? `Khoi phuc no do huy hoa don ${current.code ?? current.id}`
            })
          );
        }

        const excessCreditDepositEntry = this.customerDebtEntries.find((e) => e.id === `${current.id}-excess-credit-deposit`);
        if (excessCreditDepositEntry && clampNumber(excessCreditDepositEntry.amount) > 0) {
          this.customerDebtEntries.push(
            buildDebtEntry({
              id: `${current.id}-cancel-excess-credit-reversal`,
              customerId: current.customer.id,
              documentId: current.id,
              documentCode: current.code,
              entryType: 'credit_offset',
              amount: clampNumber(excessCreditDepositEntry.amount),
              direction: 'increase',
              createdAt: cancelledAt,
              note: options.note ?? `Hủy nạp dư có do hủy hóa đơn ${current.code ?? current.id}`
            })
          );
        }

        const netCashReceived = Math.max(0, clampNumber(current.receivedAmount ?? current.paidAmount) - clampNumber(current.changeAmount));
        const directCashAmountToReverse = netCashReceived + clampNumber(current.orderDepositAmount);
        const refundGroups = groupRefundAllocationsByPaymentMethod(
          refundedPaymentAllocations,
          current.paymentMethod ?? 'cash',
          directCashAmountToReverse
        );
        for (const refundGroup of refundGroups) {
          this.createSystemCashbookEntry({
            partnerId: current.customer.id,
            partnerName: current.customer.name,
            type: 'payment',
            amount: refundGroup.amount,
            category: 'Hoan tien huy hoa don',
            paymentMethod: refundGroup.paymentMethod,
            sourceType: 'pos-cancel-reversal',
            sourceId: current.id,
            documentId: current.id,
            paymentAllocations: refundGroup.paymentAllocations,
            note: options.note ?? `Hoan tien huy hoa don ${current.code ?? current.id}`
          });
        }

        if (Array.isArray(this.returnableInvoices)) {
          this.returnableInvoices = this.returnableInvoices.filter(
            (invoice) => invoice.id !== id && (!current.code || invoice.code !== current.code)
          );
        }
      } else if (current.kind === 'return') {
        if (clampNumber(current.debtOffsetAmount) > 0) {
          this.customerDebtEntries.push(
            buildDebtEntry({
              id: `${current.id}-cancel-return-debt`,
              customerId: current.customer.id,
              documentId: current.id,
              documentCode: current.code,
              entryType: 'sales_debt',
              amount: clampNumber(current.debtOffsetAmount),
              direction: 'increase',
              createdAt: cancelledAt,
              note: options.note ?? 'Huy phieu tra hang'
            })
          );
        }

        if (clampNumber(current.extraDebtAmount) > 0) {
          this.customerDebtEntries.push(
            buildDebtEntry({
              id: `${current.id}-cancel-return-extra-debt`,
              customerId: current.customer.id,
              documentId: current.id,
              documentCode: current.code,
              entryType: 'return_reduction',
              amount: clampNumber(current.extraDebtAmount),
              direction: 'decrease',
              createdAt: cancelledAt,
              note: options.note ?? 'Huy cong no doi hang'
            })
          );
        }

        if (clampNumber(current.refundAmount) > 0) {
          this.createSystemCashbookEntry({
            partnerId: current.customer.id,
            partnerName: current.customer.name,
            type: 'receipt',
            amount: clampNumber(current.refundAmount),
            category: 'Thu lai tien hoan tra hang',
            paymentMethod: current.paymentMethod ?? 'cash',
            sourceType: 'pos-cancel-reversal',
            sourceId: current.id,
            note: options.note ?? `Thu lai tien hoan ${current.code ?? current.id}`
          });
        }

        const excessDebtPaymentEntry = this.customerDebtEntries.find((e) => e.id === `${current.id}-excess-debt-payment`);
        if (excessDebtPaymentEntry && clampNumber(excessDebtPaymentEntry.amount) > 0) {
          this.customerDebtEntries.push(
            buildDebtEntry({
              id: `${current.id}-cancel-excess-debt-reversal`,
              customerId: current.customer.id,
              documentId: current.id,
              documentCode: current.code,
              entryType: 'sales_debt',
              amount: clampNumber(excessDebtPaymentEntry.amount),
              direction: 'increase',
              createdAt: cancelledAt,
              note: options.note ?? `Khoi phuc no do huy phieu tra/doi hang ${current.code ?? current.id}`
            })
          );
        }

        const excessCreditDepositEntry = this.customerDebtEntries.find((e) => e.id === `${current.id}-excess-credit-deposit`);
        if (excessCreditDepositEntry && clampNumber(excessCreditDepositEntry.amount) > 0) {
          this.customerDebtEntries.push(
            buildDebtEntry({
              id: `${current.id}-cancel-excess-credit-reversal`,
              customerId: current.customer.id,
              documentId: current.id,
              documentCode: current.code,
              entryType: 'credit_offset',
              amount: clampNumber(excessCreditDepositEntry.amount),
              direction: 'increase',
              createdAt: cancelledAt,
              note: options.note ?? `Hủy nạp dư có do hủy phiếu tra/đổi hàng ${current.code ?? current.id}`
            })
          );
        }

        const netCashToRefund = clampNumber(
          current.receivedAmount !== undefined
            ? Math.max(0, clampNumber(current.receivedAmount) - clampNumber(current.changeAmount))
            : clampNumber(current.extraPaidAmount ?? current.extraPaid)
        );
        if (netCashToRefund > 0) {
          this.createSystemCashbookEntry({
            partnerId: current.customer.id,
            partnerName: current.customer.name,
            type: 'payment',
            amount: netCashToRefund,
            category: 'Hoan tien doi hang',
            paymentMethod: current.paymentMethod ?? 'cash',
            sourceType: 'pos-cancel-reversal',
            sourceId: current.id,
            note: options.note ?? `Hoan tien doi hang ${current.code ?? current.id}`
          });
        }
      }

      this.documents.set(id, {
        ...current,
        version: getDocumentVersion(current) + 1,
        status: 'cancelled',
        cancelledAt,
        cancelNote: options.note ?? ''
      });
      this.syncCustomerDebtProjection(current.customer.id);
      if (options.persist !== false) {
        this.persist();
      }
    } catch (error) {
      this.inventorySnapshots = previousInventorySnapshots;
      this.products = previousProducts;
      this.inventoryMovements = previousInventoryMovements;
      this.customerDebtEntries = previousCustomerDebtEntries;
      this.cashbookEntries = previousCashbookEntries;
      this.cashbookSequence = previousCashbookSequence;
      this.returnableInvoices = previousReturnableInvoices;
      this.sequence = previousSequence;
      if (previousDocument !== undefined) {
        this.documents.set(id, previousDocument);
      } else {
        this.documents.delete(id);
      }
      throw error;
    }

    return this.getById(id);
  }

  discardDraftDocument(id) {
    const current = this.documents.get(id);
    if (!current) {
      throw new Error('DOCUMENT_NOT_FOUND');
    }

    if (current.status !== 'draft') {
      throw new Error('DOCUMENT_STATUS_INVALID');
    }

    if (this.customerDebtEntries?.some((e) => e.documentId === id || e.referenceId === id)) {
      throw new Error('DOCUMENT_HAS_DEPENDENCIES');
    }

    if (this.cashbookEntries?.some((c) => c.documentId === id || c.referenceId === id || c.sourceId === id)) {
      throw new Error('DOCUMENT_HAS_DEPENDENCIES');
    }

    if (this.inventoryMovements?.some((m) => m.documentId === id || m.referenceId === id)) {
      throw new Error('DOCUMENT_HAS_DEPENDENCIES');
    }

    if (current.adjustedById || current.revisionOfId) {
      throw new Error('DOCUMENT_HAS_DEPENDENCIES');
    }

    if (Array.from(this.documents.values()).some((d) => d.referenceDocumentId === id || d.revisionOfId === id || d.adjustedById === id)) {
      throw new Error('DOCUMENT_HAS_DEPENDENCIES');
    }

    if (this.businessOrders) {
      const completedLinkedOrder = this.businessOrders.find(
        (o) => (o.invoiceId === id || o.convertedInvoiceId === id) && o.status === 'completed'
      );
      if (completedLinkedOrder) {
        throw new Error('DOCUMENT_HAS_DEPENDENCIES');
      }

      this.businessOrders = this.businessOrders.map((order) => {
        if (
          (order.invoiceId === id || order.convertedInvoiceId === id || current.orderId === order.id) &&
          order.status === 'converted'
        ) {
          const { invoiceId, convertedInvoiceId, previousStatus, ...rest } = order;
          return {
            ...rest,
            status: previousStatus || 'draft'
          };
        }
        return order;
      });
    }
    // business orders rolled back above
    //
    //

    this.documents.delete(id);
    this.persist();

    return {
      success: true,
      id
    };
  }

  deleteReturnDocument(id) {
    const current = this.documents.get(id);
    if (!current) {
      throw new Error('DOCUMENT_NOT_FOUND');
    }

    if (current.kind !== 'return') {
      throw new Error('NOT_RETURN_DOCUMENT');
    }

    if (current.status === 'cancelled') {
      throw new Error('DOCUMENT_ALREADY_CANCELLED');
    }

    if (current.adjustedById) {
      const error = new Error('DOCUMENT_HAS_REVISION');
      error.details = { adjustedById: current.adjustedById };
      throw error;
    }

    // Check if any other document references this document
    const isReferenced = Array.from(this.documents.values()).some(
      (d) => d.id !== id && (d.referenceDocumentId === id || d.revisionOfId === id || d.adjustedById === id)
    );
    if (isReferenced) {
      throw new Error('DOCUMENT_HAS_DEPENDENCIES');
    }

    // Case 1: Draft return
    if (current.status === 'draft') {
      const hasMovements = this.inventoryMovements?.some((m) => m.documentId === id);
      const hasDebt = this.customerDebtEntries?.some((e) => e.documentId === id);
      if (hasMovements || hasDebt) {
        throw new Error('DOCUMENT_HAS_DEPENDENCIES');
      }

      this.documents.delete(id);
      this.persist();
      return {
        success: true,
        id,
        code: current.code,
        deletedDocumentCode: current.code,
        status: 'draft'
      };
    }

    if (current.status !== 'completed') {
      throw new Error('DOCUMENT_STATUS_INVALID');
    }

    // Case 2: Completed return
    const previousInventorySnapshots = new Map(this.inventorySnapshots);
    const previousProducts = this.products;
    const previousInventoryMovements = [...this.inventoryMovements];
    const previousCustomerDebtEntries = [...this.customerDebtEntries];
    const previousCashbookEntries = [...this.cashbookEntries];
    const previousCashbookSequence = this.cashbookSequence;
    const previousDocuments = new Map(this.documents);

    try {
      const docMovements = this.inventoryMovements.filter((m) => m.documentId === id);
      const stockDeltas = new Map();

      if (docMovements.length > 0) {
        for (const m of docMovements) {
          const warehouseCode = normalizeWarehouseCode(m.warehouseCode || current.warehouseCode);
          const key = this.getSnapshotKey(m.productId, warehouseCode);
          // In completion:
          // sales-return added quantity -> reversal subtracts quantity (-quantity)
          // sales-issue subtracted quantity -> reversal adds quantity (+quantity)
          const delta = m.kind === 'sales-return' ? -clampNumber(m.quantity) : clampNumber(m.quantity);
          stockDeltas.set(key, (stockDeltas.get(key) || 0) + delta);
        }
      } else {
        for (const item of (current.items || [])) {
          if (!item.productId || clampNumber(item.quantity) <= 0) continue;
          const warehouseCode = normalizeWarehouseCode(current.warehouseCode);
          const key = this.getSnapshotKey(item.productId, warehouseCode);
          const baseQty = getLineBaseQuantity(item);
          const delta = item.lineKind === 'exchange' ? baseQty : -baseQty;
          stockDeltas.set(key, (stockDeltas.get(key) || 0) + delta);
        }
      }

      // Pre-validate stock levels if allowNegativeStock === false
      if (this.settings?.allowNegativeStock === false) {
        for (const [key, delta] of stockDeltas.entries()) {
          const snapshot = this.inventorySnapshots.get(key);
          const currentStock = normalizeSignedStock(snapshot?.stockOnHand);
          if (currentStock + delta < 0) {
            const [wCode, prodId] = key.split('::');
            const product = this.products.find((p) => p.id === prodId) || getProductById(prodId);
            const error = new Error('INSUFFICIENT_STOCK_FOR_REVERSAL');
            error.details = {
              productId: prodId,
              productCode: product?.code ?? prodId,
              productName: product?.name ?? '',
              currentStock,
              requiredDelta: delta,
              resultingStock: currentStock + delta
            };
            throw error;
          }
        }
      }

      // Apply stock reversals
      for (const [key, delta] of stockDeltas.entries()) {
        const snapshot = this.inventorySnapshots.get(key);
        if (snapshot) {
          const newStock = Math.round((normalizeSignedStock(snapshot.stockOnHand) + delta) * 1000) / 1000;
          this.inventorySnapshots.set(key, {
            ...snapshot,
            stockOnHand: newStock
          });
          const [wCode, prodId] = key.split('::');
          if (normalizeWarehouseCode(wCode) === DEFAULT_WAREHOUSE_CODE) {
            this.products = this.products.map((p) => (p.id === prodId ? { ...p, stockOnHand: newStock } : p));
          }
        }
      }

      // Remove inventory movements belonging to this document
      this.inventoryMovements = this.inventoryMovements.filter(
        (m) => m.documentId !== id && m.referenceId !== id
      );

      // Remove customerDebtEntries belonging to this document
      this.customerDebtEntries = this.customerDebtEntries.filter(
        (e) => e.documentId !== id && e.referenceId !== id && !e.id.startsWith(`${id}-`)
      );

      // Remove any manual/system cashbook entries directly tied to this document
      this.cashbookEntries = this.cashbookEntries.filter(
        (c) => c.documentId !== id && c.sourceId !== id && c.referenceId !== id
      );

      // Remove document from this.documents
      // Note: this.sequence is intentionally NOT decremented to prevent reuse of TH numbers.
      this.documents.delete(id);

      this.persist();
    } catch (error) {
      this.inventorySnapshots = previousInventorySnapshots;
      this.products = previousProducts;
      this.inventoryMovements = previousInventoryMovements;
      this.customerDebtEntries = previousCustomerDebtEntries;
      this.cashbookEntries = previousCashbookEntries;
      this.cashbookSequence = previousCashbookSequence;
      this.documents = previousDocuments;
      throw error;
    }

    return {
      success: true,
      id,
      code: current.code,
      deletedDocumentCode: current.code,
      status: 'completed'
    };
  }

  getCustomerDebtLedger(customerId) {
    return sortByCreatedAtDesc(this.customerDebtEntries.filter((entry) => entry.customerId === customerId));
  }

  getCustomerDebtSummary(customerId) {
    const customer = this.findCustomerById(customerId);
    if (!customer) {
      return null;
    }

    if (customer.id === 'guest-new' || customer.code === 'KH_MOI') {
      return {
        customerId,
        receivableDebt: 0,
        availableCredit: 0,
        refundableCredit: 0,
        netBalance: 0
      };
    }

    return {
      customerId,
      ...calculateDebtSummaryFromEntries(this.getCustomerDebtLedger(customerId))
    };
  }

  getCustomerDebtStatement({ customerId, fromDate, toDate }) {
    const customer = this.findCustomerById(customerId) ?? this.getCustomerById(customerId);
    if (!customer) {
      return null;
    }

    const startMs = fromDate ? new Date(`${fromDate}T00:00:00.000+07:00`).getTime() : 0;
    const endMs = toDate ? new Date(`${toDate}T23:59:59.999+07:00`).getTime() : Number.MAX_SAFE_INTEGER;

    // Precompute net debt effect per documentId for this customer so cancelled invoices
    // paid by a separate debt_payment (which were refunded in cash and therefore keep sales_debt + debt_payment = 0)
    // are NOT asymmetrically stripped (which would create phantom negative credit!).
    const isRevisionRefundEntry = (entry) =>
      entry?.entryType === 'credit_refund' && entry?.sourceType === 'pos-revision-refund-ledger';
    const isExcludedFromDocNetCheck = (entry) =>
      (entry?.entryType === 'debt_payment' && !String(entry?.id || '').endsWith('-excess-debt-payment')) ||
      (entry?.entryType === 'credit_deposit' && !String(entry?.id || '').endsWith('-excess-credit-deposit')) ||
      isRevisionRefundEntry(entry);

    const docNetEffectById = new Map();
    for (const e of this.customerDebtEntries) {
      if (e.customerId !== customerId || !e.documentId || isExcludedFromDocNetCheck(e)) continue;
      docNetEffectById.set(
        e.documentId,
        (docNetEffectById.get(e.documentId) ?? 0) + getCustomerDebtEntryEffect(e)
      );
    }

    const isInactiveDocumentId = (docId) => {
      if (!docId) return false;
      const d = (this.documents instanceof Map ? this.documents.get(docId) : null) ||
        (Array.isArray(this.completedSalesInvoices) ? this.completedSalesInvoices.find((i) => i.id === docId) : null);
      if (d?.status === 'cancelled' || Boolean(d?.adjustedById)) return true;
      return this.customerDebtEntries.some(
        (e) => e.customerId === customerId && e.documentId === docId && String(e.id).includes('-cancel-')
      );
    };

    const isCancelledDocEntry = (entry) => {
      if (!entry?.documentId || isRevisionRefundEntry(entry)) return false;
      const entryDocId = entry.documentId;
      const d = (this.documents instanceof Map ? this.documents.get(entryDocId) : null) ||
        (Array.isArray(this.completedSalesInvoices) ? this.completedSalesInvoices.find((i) => i.id === entryDocId) : null);
      const isCancelled = d?.status === 'cancelled' ||
        this.customerDebtEntries.some((e) => e.customerId === customerId && e.documentId === entryDocId && String(e.id).includes('-cancel-'));
      if (isCancelled) {
        if (Math.abs(docNetEffectById.get(entryDocId) ?? 0) > 0.01) {
          return false;
        }
        const docEntries = this.customerDebtEntries.filter(
          (e) => e.customerId === customerId && e.documentId === entryDocId && !isRevisionRefundEntry(e)
        );
        if (startMs > 0) {
          const hasPre = docEntries.some((e) => parseTimestamp(e.createdAt) < startMs);
          const hasPost = docEntries.some((e) => parseTimestamp(e.createdAt) >= startMs);
          if (hasPre && hasPost) {
            return false;
          }
        }
        if (endMs < Number.MAX_SAFE_INTEGER) {
          const hasUpToEnd = docEntries.some((e) => parseTimestamp(e.createdAt) <= endMs);
          const hasAfterEnd = docEntries.some((e) => parseTimestamp(e.createdAt) > endMs);
          if (hasUpToEnd && hasAfterEnd) {
            return false;
          }
        }
        if (isCrossPeriodTechnicalAdjustment(entry, this.customerDebtEntries, startMs)) {
          return false;
        }
        return true;
      }
      return false;
    };

    const allEntries = [...this.customerDebtEntries]
      .filter((entry) => entry.customerId === customerId && !isCancelledDocEntry(entry))
      .sort(compareCustomerDebtEntries);

    let openingBalance = 0;
    const periodEntries = [];

    for (const entry of allEntries) {
      const entryMs = parseTimestamp(entry.createdAt);
      const effect = getCustomerDebtEntryEffect(entry);

      if (entryMs < startMs) {
        openingBalance += effect;
      } else if (entryMs <= endMs) {
        periodEntries.push({ entry, effect });
      }
    }

    let runningBalance = openingBalance;
    const rows = [];
    const transactions = [];

    rows.push({
      rowKind: 'opening',
      date: '',
      documentCode: '',
      documentType: 'opening',
      description: 'Số dư đầu kỳ',
      productCode: '',
      productName: '',
      unit: '',
      quantity: null,
      unitPrice: null,
      discount: null,
      vat: null,
      finalPrice: null,
      lineTotal: null,
      debtIncrease: null,
      debtDecrease: null,
      displayAmount: null,
      paidAmount: null,
      financialEffect: 0,
      runningBalanceAfter: openingBalance
    });

    let totalDebtIncrease = 0;
    let totalDebtDecrease = 0;
    let totalSales = 0;
    let totalPaid = 0;
    let totalRefundIncrease = 0;

    const periodDocNetById = new Map();
    for (const { entry, effect } of periodEntries) {
      if (!entry?.documentId || isExcludedFromDocNetCheck(entry)) continue;
      periodDocNetById.set(entry.documentId, (periodDocNetById.get(entry.documentId) ?? 0) + effect);
    }

    for (const { entry, effect } of periodEntries) {
      runningBalance += effect;

      const isRevisionRefund = isRevisionRefundEntry(entry);
      const isCrossPeriodAdjustment =
        !isRevisionRefund && isCrossPeriodTechnicalAdjustment(entry, this.customerDebtEntries, startMs);
      const docPeriodNetZero = entry.documentId
        ? Math.abs(periodDocNetById.get(entry.documentId) ?? 0) <= 0.01
        : true;
      if (isTechnicalDebtEntry(entry) && !isRevisionRefund && !isCrossPeriodAdjustment) {
        if (isInactiveDocumentId(entry.documentId) && !docPeriodNetZero && effect !== 0) {
          const adjAmt = Math.abs(effect);
          if (effect > 0) {
            totalDebtIncrease += adjAmt;
          } else {
            totalDebtDecrease += adjAmt;
          }
          const dateStrTech = entry.createdAt ? formatDateTimeForStatement(entry.createdAt) : '';
          const techRow = {
            rowKind: 'transaction',
            date: dateStrTech,
            documentCode: entry.documentCode ?? entry.documentId ?? entry.id,
            documentType: 'adjustment',
            description: simplifyDebtDescription(entry.note) || `Điều chỉnh công nợ ${entry.documentCode || entry.documentId || ''}`.trim(),
            productCode: '',
            productName: '',
            unit: '',
            quantity: null,
            unitPrice: null,
            discount: null,
            vat: null,
            finalPrice: null,
            lineTotal: null,
            debtIncrease: effect > 0 ? adjAmt : null,
            debtDecrease: effect < 0 ? adjAmt : null,
            displayAmount: adjAmt,
            paidAmount: null,
            financialEffect: effect,
            runningBalanceAfter: runningBalance
          };
          rows.push(techRow);
          transactions.push({ header: techRow, items: [], financialEffect: effect });
        }
        continue;
      }

      const dateStr = entry.createdAt ? formatDateTimeForStatement(entry.createdAt) : '';

      if (isCrossPeriodAdjustment) {
        const adjustmentAmount = Math.abs(effect);
        if (effect > 0) {
          totalDebtIncrease += adjustmentAmount;
        } else if (effect < 0) {
          totalDebtDecrease += adjustmentAmount;
        }

        const headerRow = {
          rowKind: 'transaction',
          date: dateStr,
          documentCode: entry.documentCode ?? entry.documentId ?? entry.id,
          documentType: 'adjustment',
          description: simplifyDebtDescription(entry.note) || `Điều chỉnh công nợ ${entry.documentCode || entry.documentId || ''}`.trim(),
          productCode: '',
          productName: '',
          unit: '',
          quantity: null,
          unitPrice: null,
          discount: null,
          vat: null,
          finalPrice: null,
          lineTotal: null,
          debtIncrease: effect > 0 ? adjustmentAmount : null,
          debtDecrease: effect < 0 ? adjustmentAmount : null,
          displayAmount: adjustmentAmount,
          paidAmount: null,
          financialEffect: effect,
          runningBalanceAfter: runningBalance
        };

        rows.push(headerRow);
        transactions.push({
          header: headerRow,
          items: [],
          financialEffect: effect
        });
      } else if (isRevisionRefund) {
        const refundAmount = clampNumber(entry.amount);
        const revisedDocument = entry.referenceId
          ? (this.documents.get(entry.referenceId) ?? this.getPosDocumentById(entry.referenceId))
          : null;
        totalDebtIncrease += refundAmount;
        totalRefundIncrease += refundAmount;

        const headerRow = {
          rowKind: 'transaction',
          date: dateStr,
          documentCode: revisedDocument?.code ?? entry.documentCode ?? entry.documentId ?? entry.id,
          documentType: 'refund',
          description: simplifyDebtDescription(entry.note) || `Hoàn tiền điều chỉnh ${entry.documentCode || entry.documentId || ''}`.trim(),
          productCode: '',
          productName: '',
          unit: '',
          quantity: null,
          unitPrice: null,
          discount: null,
          vat: null,
          finalPrice: null,
          lineTotal: null,
          debtIncrease: refundAmount,
          debtDecrease: null,
          displayAmount: refundAmount,
          paidAmount: null,
          financialEffect: effect,
          runningBalanceAfter: runningBalance
        };

        rows.push(headerRow);
        transactions.push({
          header: headerRow,
          items: [],
          financialEffect: effect
        });
      } else if (entry.entryType === 'credit_refund') {
        const refundAmt = clampNumber(entry.amount);
        totalDebtIncrease += refundAmt;
        totalRefundIncrease += refundAmt;

        const headerRow = {
          rowKind: 'transaction',
          date: dateStr,
          documentCode: entry.documentCode ?? entry.documentId ?? entry.id,
          documentType: 'refund',
          description: simplifyDebtDescription(entry.note) || 'Hoàn trả dư có khách hàng',
          productCode: '',
          productName: '',
          unit: '',
          quantity: null,
          unitPrice: null,
          discount: null,
          vat: null,
          finalPrice: null,
          lineTotal: null,
          debtIncrease: refundAmt,
          debtDecrease: null,
          displayAmount: refundAmt,
          paidAmount: null,
          financialEffect: effect,
          runningBalanceAfter: runningBalance
        };

        rows.push(headerRow);
        transactions.push({
          header: headerRow,
          items: [],
          financialEffect: effect
        });
      } else if (entry.entryType === 'sales_debt' || entry.entryType === 'exchange_debt') {
        const doc = this.documents.get(entry.documentId) ?? this.getPosDocumentById(entry.documentId);
        const docPeriodNetZero = entry.documentId
          ? Math.abs(periodDocNetById.get(entry.documentId) ?? 0) <= 0.01
          : false;
        if ((doc?.adjustedById && docPeriodNetZero) || (doc?.status === 'cancelled' && docPeriodNetZero)) {
          continue;
        }

        let invoiceTotal = clampNumber(entry.amount);
        let immediatePaid = null;

        if (doc && (doc.kind === 'sales' || !doc.kind)) {
          if (doc.items && doc.items.length > 0) {
            const settlement = calculateSalesSettlement(doc);
            invoiceTotal = clampNumber(settlement.netTotal);
            if (settlement.paidAmount > 0) {
              immediatePaid = clampNumber(settlement.paidAmount);
            }
          } else {
            invoiceTotal = clampNumber(doc.finalTotal ?? doc.total ?? entry.amount);
            if (doc.paidAmount > 0) {
              immediatePaid = clampNumber(doc.paidAmount);
            }
          }
        }

        const actualDebtIncrease = clampNumber(entry.amount);
        totalDebtIncrease += actualDebtIncrease;
        totalSales += invoiceTotal;
        if (immediatePaid) {
          totalPaid += immediatePaid;
        }

        const headerRow = {
          rowKind: 'transaction',
          date: dateStr,
          documentCode: entry.documentCode ?? doc?.code ?? entry.documentId,
          documentType: 'sales',
          description: simplifyDebtDescription(doc?.note) || (entry.entryType === 'exchange_debt' ? 'Hàng đổi' : 'Bán hàng'),
          productCode: '',
          productName: '',
          unit: '',
          quantity: null,
          unitPrice: null,
          discount: null,
          vat: null,
          finalPrice: null,
          lineTotal: null,
          debtIncrease: actualDebtIncrease,
          debtDecrease: null,
          displayAmount: invoiceTotal,
          paidAmount: immediatePaid,
          financialEffect: effect,
          runningBalanceAfter: runningBalance
        };

        const itemRows = [];
        const rawItems = Array.isArray(doc?.items) ? doc.items : [];
        for (const it of rawItems) {
          const qty = clampNumber(it.quantity);
          const prc = clampNumber(it.price);
          const disc = clampNumber(it.discountAmount ?? it.discount ?? 0);
          const vat = clampNumber(it.vat ?? 0);
          const finalPrc = clampNumber(it.finalPrice ?? (qty > 0 && disc > 0 ? prc - disc / qty : prc));
          const total = clampNumber(it.total ?? (qty * finalPrc));

          let desc = it.name || '';
          if (it.note && it.note.trim()) {
            desc = `${desc}\n${it.note.trim()}`;
          }

          let prodCode = it.code || it.productCode || '';
          if (!prodCode && it.productId && Array.isArray(this.products)) {
            const matchedProd = this.products.find((p) => p.id === it.productId);
            if (matchedProd) {
              prodCode = matchedProd.code || '';
            }
          }

          itemRows.push({
            rowKind: 'item',
            date: '',
            documentCode: '',
            documentType: 'sales',
            description: desc,
            productCode: prodCode,
            productName: it.name || '',
            unit: it.unit || '',
            quantity: qty,
            unitPrice: prc,
            discount: disc,
            vat: vat,
            finalPrice: finalPrc,
            lineTotal: total,
            debtIncrease: null,
            debtDecrease: null,
            displayAmount: null,
            paidAmount: null,
            financialEffect: 0,
            runningBalanceAfter: null
          });
        }

        rows.push(headerRow);
        rows.push(...itemRows);

        transactions.push({
          header: headerRow,
          items: itemRows,
          financialEffect: effect
        });
      } else if (entry.entryType === 'debt_payment' || entry.entryType === 'credit_deposit') {
        if (
          entry.documentId &&
          (entry.entryType === 'credit_deposit' || String(entry.id || '').endsWith('-excess-debt-payment'))
        ) {
          const doc = this.documents.get(entry.documentId) ?? this.getPosDocumentById(entry.documentId);
          const docPeriodNetZero = Math.abs(periodDocNetById.get(entry.documentId) ?? 0) <= 0.01;
          if ((doc?.adjustedById && docPeriodNetZero) || (doc?.status === 'cancelled' && docPeriodNetZero)) {
            continue;
          }
        }
        const paidAmt = clampNumber(entry.amount);
        totalDebtDecrease += paidAmt;
        totalPaid += paidAmt;

        const defaultNote = entry.entryType === 'credit_deposit' ? 'Nạp dư có' : 'Thanh toán';
        const rawNote = entry.note && !entry.note.startsWith('Thu nợ khách hàng') && !entry.note.startsWith('Thu tiền khách hàng')
          ? entry.note
          : '';
        const noteText = rawNote ? simplifyDebtDescription(rawNote) : '';

        const headerRow = {
          rowKind: 'transaction',
          date: dateStr,
          documentCode: entry.documentCode || entry.id,
          documentType: 'payment',
          description: noteText ? `Thanh toán (${noteText})` : defaultNote,
          productCode: '',
          productName: '',
          unit: '',
          quantity: null,
          unitPrice: null,
          discount: null,
          vat: null,
          finalPrice: null,
          lineTotal: null,
          debtIncrease: null,
          debtDecrease: paidAmt,
          displayAmount: null,
          paidAmount: paidAmt,
          financialEffect: effect,
          runningBalanceAfter: runningBalance
        };

        const itemRows = [];

        rows.push(headerRow);
        rows.push(...itemRows);

        transactions.push({
          header: headerRow,
          items: itemRows,
          financialEffect: effect
        });
      } else if (entry.entryType === 'return_reduction') {
        const doc = this.documents.get(entry.documentId) ?? this.getPosDocumentById(entry.documentId);
        const docPeriodNetZero = entry.documentId
          ? Math.abs(periodDocNetById.get(entry.documentId) ?? 0) <= 0.01
          : false;
        if ((doc?.adjustedById && docPeriodNetZero) || (doc?.status === 'cancelled' && docPeriodNetZero)) {
          continue;
        }

        const returnAmt = clampNumber(entry.amount);
        totalDebtDecrease += returnAmt;

        const headerRow = {
          rowKind: 'transaction',
          date: dateStr,
          documentCode: entry.documentCode || doc?.code || entry.id,
          documentType: 'return',
          description: simplifyDebtDescription(entry.note || doc?.note) || 'Trả hàng',
          productCode: '',
          productName: '',
          unit: '',
          quantity: null,
          unitPrice: null,
          discount: null,
          vat: null,
          finalPrice: null,
          lineTotal: null,
          debtIncrease: null,
          debtDecrease: returnAmt,
          displayAmount: null,
          paidAmount: returnAmt,
          financialEffect: effect,
          runningBalanceAfter: runningBalance
        };

        const itemRows = [];
        const rawItems = Array.isArray(doc?.items) ? doc.items : [];
        for (const it of rawItems) {
          const qty = clampNumber(it.quantity);
          const prc = clampNumber(it.price);
          const disc = clampNumber(it.discountAmount ?? it.discount ?? 0);
          const vat = clampNumber(it.vat ?? 0);
          const finalPrc = clampNumber(it.finalPrice ?? prc);
          const total = clampNumber(it.total ?? (qty * finalPrc));

          let desc = it.name || '';
          if (it.note && it.note.trim()) {
            desc = `${desc}\n${it.note.trim()}`;
          }

          let prodCode = it.code || it.productCode || '';
          if (!prodCode && it.productId && Array.isArray(this.products)) {
            const matchedProd = this.products.find((p) => p.id === it.productId);
            if (matchedProd) {
              prodCode = matchedProd.code || '';
            }
          }

          itemRows.push({
            rowKind: 'item',
            date: '',
            documentCode: '',
            documentType: 'return',
            description: desc,
            productCode: prodCode,
            productName: it.name || '',
            unit: it.unit || '',
            quantity: qty,
            unitPrice: prc,
            discount: disc,
            vat: vat,
            finalPrice: finalPrc,
            lineTotal: total,
            debtIncrease: null,
            debtDecrease: null,
            displayAmount: null,
            paidAmount: null,
            financialEffect: 0,
            runningBalanceAfter: null
          });
        }

        rows.push(headerRow);
        rows.push(...itemRows);

        transactions.push({
          header: headerRow,
          items: itemRows,
          financialEffect: effect
        });
      } else if (entry.entryType === 'credit_offset') {
        const doc = this.documents.get(entry.documentId) ?? this.getPosDocumentById(entry.documentId);
        const docPeriodNetZero = entry.documentId
          ? Math.abs(periodDocNetById.get(entry.documentId) ?? 0) <= 0.01
          : false;
        if ((doc?.adjustedById && docPeriodNetZero) || (doc?.status === 'cancelled' && docPeriodNetZero)) {
          continue;
        }

        const offsetAmt = clampNumber(entry.amount);
        totalDebtIncrease += offsetAmt;
        const hasSalesDebt = allEntries.some(
          (e) =>
            (e.entryType === 'sales_debt' || e.entryType === 'exchange_debt') &&
            ((entry.documentId && e.documentId === entry.documentId) ||
              (entry.documentCode && e.documentCode === entry.documentCode))
        );

        if (!hasSalesDebt) {
          let invoiceTotal = offsetAmt;
          if (doc && (doc.kind === 'sales' || !doc.kind)) {
            if (doc.items && doc.items.length > 0) {
              const settlement = calculateSalesSettlement(doc);
              invoiceTotal = clampNumber(settlement.netTotal);
            } else {
              invoiceTotal = clampNumber(doc.finalTotal ?? doc.total ?? entry.amount);
            }
          }

          totalSales += invoiceTotal;

          const headerRow = {
            rowKind: 'transaction',
            date: dateStr,
            documentCode: entry.documentCode ?? doc?.code ?? entry.documentId,
            documentType: 'sales',
            description: simplifyDebtDescription(doc?.note) || 'Bán hàng (Trừ tiền thừa)',
            productCode: '',
            productName: '',
            unit: '',
            quantity: null,
            unitPrice: null,
            discount: null,
            vat: null,
            finalPrice: null,
            lineTotal: null,
            debtIncrease: offsetAmt,
            debtDecrease: null,
            displayAmount: invoiceTotal,
            paidAmount: null,
            financialEffect: effect,
            runningBalanceAfter: runningBalance
          };

          const itemRows = [];
          const rawItems = Array.isArray(doc?.items) ? doc.items : [];
          for (const it of rawItems) {
            const qty = clampNumber(it.quantity);
            const prc = clampNumber(it.price);
            const disc = clampNumber(it.discountAmount ?? it.discount ?? 0);
            const vat = clampNumber(it.vat ?? 0);
            const finalPrc = clampNumber(it.finalPrice ?? (qty > 0 && disc > 0 ? prc - disc / qty : prc));
            const total = clampNumber(it.total ?? qty * finalPrc);

            let desc = it.name || '';
            if (it.note && it.note.trim()) {
              desc = `${desc}\n${it.note.trim()}`;
            }

            let prodCode = it.code || it.productCode || '';
            if (!prodCode && it.productId && Array.isArray(this.products)) {
              const matchedProd = this.products.find((p) => p.id === it.productId);
              if (matchedProd) {
                prodCode = matchedProd.code || '';
              }
            }

            itemRows.push({
              rowKind: 'item',
              date: '',
              documentCode: '',
              documentType: 'sales',
              description: desc,
              productCode: prodCode,
              productName: it.name || '',
              unit: it.unit || '',
              quantity: qty,
              unitPrice: prc,
              discount: disc,
              vat: vat,
              finalPrice: finalPrc,
              lineTotal: total,
              debtIncrease: null,
              debtDecrease: null,
              displayAmount: null,
              paidAmount: null,
              financialEffect: 0,
              runningBalanceAfter: null
            });
          }

          rows.push(headerRow);
          rows.push(...itemRows);

          transactions.push({
            header: headerRow,
            items: itemRows,
            financialEffect: effect
          });
        } else {
          const headerRow = {
            rowKind: 'transaction',
            date: dateStr,
            documentCode: entry.documentCode ?? doc?.code ?? entry.documentId,
            documentType: 'credit_offset',
            description: simplifyDebtDescription(entry.note) || `Trừ tiền thừa vào hóa đơn ${entry.documentCode || doc?.code || ''}`.trim(),
            productCode: '',
            productName: '',
            unit: '',
            quantity: null,
            unitPrice: null,
            discount: null,
            vat: null,
            finalPrice: null,
            lineTotal: null,
            debtIncrease: offsetAmt,
            debtDecrease: null,
            displayAmount: offsetAmt,
            paidAmount: null,
            financialEffect: effect,
            runningBalanceAfter: runningBalance
          };

          rows.push(headerRow);

          transactions.push({
            header: headerRow,
            items: [],
            financialEffect: effect
          });
        }
      }
    }

    return {
      customer: {
        id: customer.id,
        code: customer.code ?? '',
        name: customer.name ?? '',
        phone: customer.phone ?? '',
        address: customer.address ?? ''
      },
      fromDate: fromDate ?? '',
      toDate: toDate ?? '',
      openingBalance,
      openingDebt: Math.max(0, openingBalance),
      openingCredit: Math.max(0, -openingBalance),
      closingBalance: runningBalance,
      closingDebt: Math.max(0, runningBalance),
      closingCredit: Math.max(0, -runningBalance),
      totalDebtIncrease,
      totalDebtDecrease,
      totalSales,
      totalPaid,
      totalRefundIncrease,
      transactions,
      rows
    };
  }

  getCustomerDebtSummaryReport({ fromDate, toDate, customerId }) {
    const startMs = fromDate ? new Date(`${fromDate}T00:00:00.000+07:00`).getTime() : 0;
    const endMs = toDate ? new Date(`${toDate}T23:59:59.999+07:00`).getTime() : Number.MAX_SAFE_INTEGER;

    let targetCustomers = this.customers;
    if (customerId) {
      const single = this.findCustomerById(customerId) ?? this.getCustomerById(customerId);
      targetCustomers = single ? [single] : [];
    }

    const reportCustomers = [];

    for (const cust of targetCustomers) {
      const custEntries = this.customerDebtEntries.filter((e) => e.customerId === cust.id);
      
      let openingBalance = 0;
      let salesIncrease = 0;
      let refundIncrease = 0;
      let periodPaid = 0;
      let periodReduction = 0;
      let adjustmentIncrease = 0;
      let adjustmentDecrease = 0;
      let periodBalanceEffect = 0;

      const periodNetByDocId = new Map();
      for (const entry of custEntries) {
        const entryMs = parseTimestamp(entry.createdAt);
        const isExcluded =
          (entry.entryType === 'debt_payment' && !String(entry.id || '').endsWith('-excess-debt-payment')) ||
          (entry.entryType === 'credit_deposit' && !String(entry.id || '').endsWith('-excess-credit-deposit')) ||
          (entry.entryType === 'credit_refund' && entry.sourceType === 'pos-revision-refund-ledger');
        if (entryMs >= startMs && entryMs <= endMs && entry.documentId && !isExcluded) {
          periodNetByDocId.set(entry.documentId, (periodNetByDocId.get(entry.documentId) ?? 0) + getCustomerDebtEntryEffect(entry));
        }
      }

      for (const entry of custEntries) {
        const entryMs = parseTimestamp(entry.createdAt);
        const amt = clampNumber(entry.amount);
        const balanceEffect = getCustomerDebtEntryEffect(entry);

        if (entryMs < startMs) {
          openingBalance += balanceEffect;
        } else if (entryMs <= endMs) {
          periodBalanceEffect += balanceEffect;

          const isRevisionRefund =
            entry.entryType === 'credit_refund' && entry.sourceType === 'pos-revision-refund-ledger';
          const document = entry.documentId
            ? (this.documents.get(entry.documentId) ?? this.getPosDocumentById(entry.documentId))
            : null;
          const belongsToInactiveDocument = document?.status === 'cancelled' || Boolean(document?.adjustedById);
          const isCrossPeriodAdjustment =
            !isRevisionRefund && isCrossPeriodTechnicalAdjustment(entry, custEntries, startMs);

          if (isCrossPeriodAdjustment) {
            if (balanceEffect > 0) {
              adjustmentIncrease += Math.abs(balanceEffect);
            } else if (balanceEffect < 0) {
              adjustmentDecrease += Math.abs(balanceEffect);
            }
            continue;
          }

          const docPeriodNetZero = entry.documentId
            ? Math.abs(periodNetByDocId.get(entry.documentId) ?? 0) <= 0.01
            : true;
          const isTech = isTechnicalDebtEntry(entry);
          if (!isRevisionRefund && ((isTech && (!belongsToInactiveDocument || docPeriodNetZero)) || (belongsToInactiveDocument && docPeriodNetZero))) {
            continue;
          }
          if (!isRevisionRefund && isTech && belongsToInactiveDocument && !docPeriodNetZero) {
            if (balanceEffect > 0) {
              adjustmentIncrease += Math.abs(balanceEffect);
            } else if (balanceEffect < 0) {
              adjustmentDecrease += Math.abs(balanceEffect);
            }
            continue;
          }

          if (
            entry.entryType === 'sales_debt' ||
            entry.entryType === 'exchange_debt' ||
            entry.entryType === 'credit_offset'
          ) {
            salesIncrease += amt;
          } else if (entry.entryType === 'credit_refund') {
            refundIncrease += amt;
          } else if (entry.entryType === 'debt_payment' || entry.entryType === 'credit_deposit') {
            periodPaid += amt;
          } else if (entry.entryType === 'return_reduction' || entry.entryType === 'credit_restore') {
            periodReduction += amt;
          }
        }
      }

      const debtDecrease = periodPaid + periodReduction + adjustmentDecrease;
      const debtIncrease = salesIncrease + refundIncrease + adjustmentIncrease;
      const closingBalance = openingBalance + periodBalanceEffect;
      const closingDebt = Math.max(0, closingBalance);
      const closingCredit = Math.max(0, -closingBalance);

      if (customerId || openingBalance !== 0 || debtIncrease > 0 || debtDecrease > 0 || closingBalance !== 0) {
        reportCustomers.push({
          id: cust.id,
          code: cust.code ?? cust.id,
          name: cust.name ?? '',
          phone: cust.phone ?? '',
          address: cust.address ?? '',
          openingBalance,
          closingDebt,
          closingCredit,
          salesIncrease,
          refundIncrease,
          adjustmentIncrease,
          adjustmentDecrease,
          debtIncrease,
          periodPaid,
          periodReduction,
          debtDecrease,
          closingBalance,
          openingDebt: openingBalance,
          periodSales: salesIncrease
        });
      }
    }

    reportCustomers.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'vi'));

    const summary = {
      totalOpening: reportCustomers.reduce((s, c) => s + c.openingBalance, 0),
      totalIncrease: reportCustomers.reduce((s, c) => s + c.debtIncrease, 0),
      totalSales: reportCustomers.reduce((s, c) => s + c.salesIncrease, 0),
      totalRefundIncrease: reportCustomers.reduce((s, c) => s + c.refundIncrease, 0),
      totalAdjustmentIncrease: reportCustomers.reduce((s, c) => s + c.adjustmentIncrease, 0),
      totalAdjustmentDecrease: reportCustomers.reduce((s, c) => s + c.adjustmentDecrease, 0),
      totalPaid: reportCustomers.reduce((s, c) => s + c.periodPaid, 0),
      totalReduction: reportCustomers.reduce((s, c) => s + c.periodReduction, 0),
      totalDecrease: reportCustomers.reduce((s, c) => s + c.debtDecrease, 0),
      totalClosing: reportCustomers.reduce((s, c) => s + c.closingBalance, 0)
    };

    return {
      fromDate: fromDate ?? '',
      toDate: toDate ?? '',
      customers: reportCustomers,
      summary,
      totalOpeningDebt: summary.totalOpening,
      totalIncrease: summary.totalIncrease,
      totalSales: summary.totalSales,
      totalRefundIncrease: summary.totalRefundIncrease,
      totalAdjustmentIncrease: summary.totalAdjustmentIncrease,
      totalAdjustmentDecrease: summary.totalAdjustmentDecrease,
      totalPaid: summary.totalPaid,
      totalReduction: summary.totalReduction,
      totalDecrease: summary.totalDecrease,
      totalClosingDebt: summary.totalClosing
    };
  }

  getPaymentReceiptPrintDetail(id) {
    const receipt = this.customerDebtEntries.find(
      (entry) =>
        (entry.entryType === 'debt_payment' || entry.entryType === 'sales_payment' || entry.entryType === 'credit_deposit') &&
        (entry.id === id || entry.documentId === id || entry.documentCode === id)
    );

    if (!receipt) {
      return null;
    }

    const customer = this.getCustomerById(receipt.customerId);
    if (!customer) {
      return null;
    }

    const receiptDocId = receipt.documentId || receipt.id;
    const receiptDocCode = receipt.documentCode;
    const allReceiptEntries = this.customerDebtEntries.filter(
      (entry) =>
        (entry.entryType === 'debt_payment' || entry.entryType === 'sales_payment' || entry.entryType === 'credit_deposit') &&
        (
          (receiptDocId && (entry.documentId === receiptDocId || entry.id === receiptDocId)) ||
          (receiptDocCode && entry.documentCode === receiptDocCode) ||
          entry.id === receipt.id
        )
    );
    const totalReceiptAmount = allReceiptEntries.reduce((sum, e) => sum + clampNumber(e.amount), 0);

    const customerEntries = orderDebtEntriesForAllocation(
      this.customerDebtEntries.filter((entry) => entry.customerId === receipt.customerId)
    );
    const receiptEntryIds = new Set(allReceiptEntries.map((entry) => entry.id));
    const firstReceiptIndex = customerEntries.findIndex((entry) => receiptEntryIds.has(entry.id));
    let lastReceiptIndex = -1;
    for (let index = customerEntries.length - 1; index >= 0; index -= 1) {
      if (receiptEntryIds.has(customerEntries[index].id)) {
        lastReceiptIndex = index;
        break;
      }
    }

    const entriesBeforeReceipt = firstReceiptIndex >= 0
      ? customerEntries.slice(0, firstReceiptIndex)
      : customerEntries;
    const entriesThroughReceipt = lastReceiptIndex >= 0
      ? customerEntries.slice(0, lastReceiptIndex + 1)
      : customerEntries;
    const balanceBefore = calculateDebtSummaryFromEntries(entriesBeforeReceipt);
    const balanceAfter = calculateDebtSummaryFromEntries(entriesThroughReceipt);
    const previousBalance = Math.max(0, balanceBefore.receivableDebt);
    const previousCredit = Math.max(0, balanceBefore.availableCredit);
    const remainingAmount = Math.max(0, balanceAfter.receivableDebt);
    const remainingCredit = Math.max(0, balanceAfter.availableCredit);
    const creditDeposited = allReceiptEntries
      .filter((entry) => entry.entryType === 'credit_deposit')
      .reduce((sum, entry) => sum + clampNumber(entry.amount), 0);

    return {
      id: receipt.id,
      code: receipt.documentCode,
      documentCode: receipt.documentCode,
      createdAt: receipt.createdAt,
      customer,
      debtBefore: previousBalance,
      creditBefore: previousCredit,
      paymentAmount: totalReceiptAmount,
      debtAfter: remainingAmount,
      creditDeposited,
      creditAfter: remainingCredit,
      netBalanceBefore: previousBalance - previousCredit,
      netBalanceAfter: remainingAmount - remainingCredit,
      previousBalance,
      previousCredit,
      paidAmount: totalReceiptAmount,
      amount: totalReceiptAmount,
      remainingAmount,
      note: receipt.note
    };
  }

  listSalesOrders() {
    const isAdjusted = (doc) => {
      if (!doc) return false;
      const adj = doc.adjustedById ?? doc.adjusted_by_id;
      return typeof adj === 'string' && adj.trim() !== '';
    };

    const adjustedIds = new Set();
    for (const doc of this.documents.values()) {
      if (isAdjusted(doc)) {
        adjustedIds.add(doc.id);
      }
      if (typeof doc.revisionOfId === 'string' && doc.revisionOfId.trim() !== '' && doc.revisionOfId !== doc.id) {
        adjustedIds.add(doc.revisionOfId);
      }
    }
    for (const invoice of this.completedSalesInvoices) {
      if (isAdjusted(invoice)) {
        adjustedIds.add(invoice.id);
      }
      if (typeof invoice.revisionOfId === 'string' && invoice.revisionOfId.trim() !== '' && invoice.revisionOfId !== invoice.id) {
        adjustedIds.add(invoice.revisionOfId);
      }
    }

    const ordersById = new Map();

    // 1. Live documents are the authority
    for (const document of this.documents.values()) {
      if (document.kind !== 'sales') {
        continue;
      }
      if (isAdjusted(document) || adjustedIds.has(document.id)) {
        continue;
      }

      const rootId = document.revisionOfId;
      const rootDoc = rootId ? this.documents.get(rootId) : null;
      const originalCreatedAt = document.originalCreatedAt ?? rootDoc?.originalCreatedAt ?? rootDoc?.createdAt ?? document.createdAt;

      ordersById.set(document.id, {
        id: document.id,
        code: document.code,
        status: document.status,
        kind: document.kind,
        customerId: document.customer.id,
        customerName: document.customer.name,
        originalCreatedAt,
        createdAt: document.createdAt,
        completedAt: document.completedAt,
        invoiceDate: document.invoiceDate,
        receivedAmount: getDocumentReceivedAmount(document),
        changeAmount: clampNumber(document.changeAmount),
        creditUsed: clampNumber(document.creditUsed),
        amountDueAfterCredit: document.amountDueAfterCredit !== undefined ? clampNumber(document.amountDueAfterCredit) : undefined,
        paidAmount: clampNumber(document.paidAmount),
        debtAmount: clampNumber(document.debtAmount),
        total: calculateDocumentTotal(document.items, document.discount, document.fee),
        revisionOfId: document.revisionOfId,
        adjustedById: document.adjustedById
      });
    }

    // 2. Seeded / historical invoices: include only if not present in live documents and not adjusted
    for (const invoice of this.completedSalesInvoices) {
      if (this.documents.has(invoice.id) || ordersById.has(invoice.id)) {
        continue;
      }
      if (isAdjusted(invoice) || adjustedIds.has(invoice.id)) {
        continue;
      }

      const rootId = invoice.revisionOfId;
      const rootDoc = rootId ? this.documents.get(rootId) : null;
      const originalCreatedAt = invoice.originalCreatedAt ?? rootDoc?.originalCreatedAt ?? rootDoc?.createdAt ?? invoice.createdAt;

      ordersById.set(invoice.id, {
        id: invoice.id,
        code: invoice.code,
        status: invoice.status,
        kind: invoice.kind,
        customerId: invoice.customerId,
        customerName: this.getCustomerById(invoice.customerId)?.name ?? invoice.customerId,
        originalCreatedAt,
        createdAt: invoice.createdAt,
        completedAt: invoice.completedAt,
        invoiceDate: invoice.invoiceDate,
        receivedAmount: clampNumber(invoice.receivedAmount ?? invoice.paidAmount),
        changeAmount: clampNumber(invoice.changeAmount),
        creditUsed: clampNumber(invoice.creditUsed),
        amountDueAfterCredit: invoice.amountDueAfterCredit !== undefined ? clampNumber(invoice.amountDueAfterCredit) : undefined,
        paidAmount: clampNumber(invoice.paidAmount),
        debtAmount: clampNumber(invoice.debtAmount),
        total: calculateDocumentTotal(invoice.items, invoice.discount, invoice.fee),
        revisionOfId: invoice.revisionOfId,
        adjustedById: invoice.adjustedById
      });
    }

    return sortByCreatedAtDesc(Array.from(ordersById.values()));
  }

  listReturnOrders() {
    return sortByCreatedAtDesc(
      Array.from(this.documents.values())
        .filter((document) => document.kind === 'return')
        .filter((document) => !document.adjustedById)
        .map((document) => {
          const rootId = document.revisionOfId;
          const rootDoc = rootId ? this.documents.get(rootId) : null;
          const originalCreatedAt = document.originalCreatedAt ?? rootDoc?.originalCreatedAt ?? rootDoc?.createdAt ?? document.createdAt;
          return {
            id: document.id,
            code: document.code,
            status: document.status,
            kind: document.kind,
            customerId: document.customer.id,
            customerName: document.customer.name,
            originalCreatedAt,
            createdAt: document.createdAt,
            completedAt: document.completedAt,
            invoiceDate: document.invoiceDate,
            paidAmount: clampNumber(document.paidAmount),
            receivedAmount: getDocumentReceivedAmount(document),
            returnValue: clampNumber(document.returnValue),
            exchangeValue: clampNumber(document.exchangeValue),
            discount: clampNumber(document.discount),
            fee: clampNumber(document.fee),
            returnBalance: document.returnBalance,
            debtOffsetAmount: clampNumber(document.debtOffsetAmount),
            refundAmount: clampNumber(document.refundAmount),
            extraPaidAmount: clampNumber(document.extraPaidAmount),
            extraDebtAmount: clampNumber(document.extraDebtAmount),
            paymentMethod: document.paymentMethod ?? 'cash',
            total: calculateDocumentTotal(document.items, document.discount, document.fee),
            referenceDocumentId: document.referenceDocumentId
          };
        })
    );
  }

  listPurchaseDocuments() {
    return sortByCreatedAtDesc(
      Array.from(this.purchaseDocuments.values()).map((document) => ({
        id: document.id,
        code: document.code,
        kind: document.kind,
        status: document.status,
        supplier: document.supplier,
        supplierId: document.supplier?.id || document.supplierId,
        supplierName: document.supplier?.name || document.supplierName,
        items: document.items,
        createdAt: document.createdAt,
        completedAt: document.completedAt,
        invoiceDate: document.invoiceDate,
        paidAmount: clampNumber(document.paidAmount),
        paymentMethod: document.paymentMethod ?? 'cash',
        note: document.note ?? '',
        total: calculateDocumentTotal(document.items),
        remainingAmount: calculateRemainingPayment(calculateDocumentTotal(document.items), document.paidAmount)
      }))
    );
  }

  getPurchaseDocumentById(id) {
    return this.purchaseDocuments.get(id) ?? null;
  }

  createPurchaseDocument(params = {}) {
    const defaultSupplierId = this.suppliers.find((item) => item.active !== false)?.id;
    const supplier = this.getSupplierById(params.supplierId ?? defaultSupplierId);
    if (!supplier) {
      throw new Error('SUPPLIER_NOT_FOUND');
    }
    if (supplier.active === false) {
      throw new Error('SUPPLIER_INACTIVE');
    }

    this.purchaseSequence += 1;
    const numericId = String(this.purchaseSequence).padStart(4, '0');
    const document = {
      id: `pn-${numericId}`,
      code: `PN${numericId}`,
      kind: 'purchase',
      status: 'draft',
      supplier,
      items: recalculateItems(params.items ?? []),
      paidAmount: clampNumber(params.paidAmount),
      paymentMethod: params.paymentMethod ?? 'cash',
      createdAt: new Date().toISOString()
    };

    this.purchaseDocuments.set(document.id, document);
    this.persist();
    return document;
  }

  updatePurchaseDocument(id, patch) {
    const current = this.getPurchaseDocumentById(id);
    if (!current) {
      throw new Error('PURCHASE_DOCUMENT_NOT_FOUND');
    }

    if (current.status === 'completed') {
      throw new Error('COMPLETED_DOCUMENT_IMMUTABLE');
    }

    const supplier = patch.supplierId ? this.getSupplierById(patch.supplierId) : current.supplier;
    if (!supplier) {
      throw new Error('SUPPLIER_NOT_FOUND');
    }
    if (patch.supplierId && supplier.active === false) {
      throw new Error('SUPPLIER_INACTIVE');
    }

    const items = patch.items
      ? recalculateItems(
          patch.items.map((item) => ({
            ...item,
            quantity: clampNumber(item.quantity),
            price: clampNumber(item.price)
          }))
        )
      : current.items;

    const updated = {
      ...current,
      supplier,
      items,
      paidAmount: patch.paidAmount !== undefined ? clampNumber(patch.paidAmount) : current.paidAmount,
      paymentMethod: patch.paymentMethod ?? current.paymentMethod ?? 'cash',
      note: patch.note ?? current.note
    };

    this.purchaseDocuments.set(id, updated);
    this.persist();
    return updated;
  }

  deletePurchaseDocument(id) {
    const current = this.getPurchaseDocumentById(id);
    if (!current) {
      throw new Error('PURCHASE_DOCUMENT_NOT_FOUND');
    }
    if (current.status === 'completed') {
      throw new Error('COMPLETED_DOCUMENT_IMMUTABLE');
    }
    this.purchaseDocuments.delete(current.id);
    this.persist();
    return { success: true };
  }

  completePurchaseDocument(id) {
    const current = this.getPurchaseDocumentById(id);
    if (!current) {
      throw new Error('PURCHASE_DOCUMENT_NOT_FOUND');
    }

    const validation = validatePurchaseDocument(current);
    if (!validation.ok) {
      const error = new Error('DOCUMENT_VALIDATION_FAILED');
      error.details = validation.errors;
      throw error;
    }

    let completed = {
      ...current,
      status: 'completed',
      completedAt: new Date().toISOString()
    };

    const stockItems = completed.items.filter((item) => {
      if (!item.productId || clampNumber(item.quantity) <= 0) {
        return false;
      }
      const product = this.products.find((entry) => entry.id === item.productId);
      const productType = item.productType ?? product?.productType ?? 'goods';
      return productType !== 'service';
    });
    const movements = stockItems.map((item, index) => buildPurchaseMovement(completed, item, completed.invoiceDate ?? completed.completedAt, index));
    validateInventoryMovements(movements, this.products);

    const previousInventorySnapshots = new Map(
      Array.from(this.inventorySnapshots.entries()).map(([key, value]) => [key, { ...value }])
    );
    const previousProducts = this.products.map((product) => ({ ...product }));
    const previousInventoryMovements = [...this.inventoryMovements];
    const previousSupplierDebtEntries = [...this.supplierDebtEntries];
    const previousPurchaseDocument = this.purchaseDocuments.get(id);

    try {
      stockItems.forEach((item, index) => {
        this.updateAverageCostFromPurchase(item);
        this.applyMovementToSnapshot(movements[index]);
      });

      const total = calculateItemsTotal(completed.items);
      const paidAmount = Math.min(clampNumber(completed.paidAmount), total);
      const remainingDebt = calculateRemainingPayment(total, paidAmount);
      completed = {
        ...completed,
        paidAmount
      };
      if (total > 0) {
        this.supplierDebtEntries.push(
          buildSupplierDebtEntry({
            id: `${completed.id}-purchase-debt`,
            supplierId: completed.supplier.id,
            documentId: completed.id,
            documentCode: completed.code,
            entryType: 'purchase_debt',
            amount: total,
            direction: 'increase',
            createdAt: completed.completedAt,
            note: 'Công nợ phát sinh từ phiếu nhập hàng'
          })
        );
      }
      if (paidAmount > 0) {
        this.supplierDebtEntries.push(
          buildSupplierDebtEntry({
            id: `${completed.id}-purchase-payment`,
            supplierId: completed.supplier.id,
            documentId: completed.id,
            documentCode: completed.code,
            entryType: 'purchase_payment',
            amount: paidAmount,
            direction: 'decrease',
            createdAt: completed.completedAt,
            paymentMethod: completed.paymentMethod,
            note: 'Thanh toán ngay trên phiếu nhập hàng'
          })
        );
      }

      this.purchaseDocuments.set(id, completed);
      this.persist();
      return completed;
    } catch (error) {
      this.inventorySnapshots = previousInventorySnapshots;
      this.products = previousProducts;
      this.inventoryMovements = previousInventoryMovements;
      this.supplierDebtEntries = previousSupplierDebtEntries;
      if (previousPurchaseDocument !== undefined) {
        this.purchaseDocuments.set(id, previousPurchaseDocument);
      } else {
        this.purchaseDocuments.delete(id);
      }
      throw error;
    }
  }

  getPurchaseReturnOrders() {
    return sortByCreatedAtDesc(
      this.purchaseReturnOrders.map((document) => ({
        id: document.id,
        code: document.code,
        status: document.status,
        supplierId: document.supplier?.id,
        supplierName: document.supplier?.name ?? '',
        createdAt: document.createdAt,
        completedAt: document.completedAt,
        paymentMethod: document.paymentMethod ?? 'cash',
        total: calculateItemsTotal(document.items),
        items: recalculateStandaloneItems(document.items ?? []),
        supplier: document.supplier
      }))
    );
  }

  getPurchaseReturnById(id) {
    return this.purchaseReturnOrders.find((document) => document.id === id || document.code === id) ?? null;
  }

  createPurchaseReturn(params = {}) {
    const sourcePurchase = params.purchaseDocumentId ? this.getPurchaseDocumentById(params.purchaseDocumentId) : null;
    if (params.purchaseDocumentId && (!sourcePurchase || sourcePurchase.status !== 'completed')) {
      throw new Error('PURCHASE_RETURN_SOURCE_INVALID');
    }

    const supplier = sourcePurchase?.supplier ?? this.getSupplierById(params.supplierId ?? this.suppliers[0]?.id);
    if (!supplier) {
      throw new Error('SUPPLIER_NOT_FOUND');
    }

    const nextNumber = this.purchaseReturnOrders.length + 1;
    const numericId = String(nextNumber).padStart(4, '0');
    const sourceItems = params.items ?? (sourcePurchase?.items ?? []).map((item) => ({
      ...item,
      quantity: 0,
      total: 0,
      originQuantity: item.quantity,
      quantityHint: `/ ${item.quantity}`
    }));
    const document = {
      id: `prn-${numericId}`,
      code: `THN${numericId}`,
      kind: 'purchase-return',
      status: 'draft',
      supplier,
      items: recalculateStandaloneItems(sourceItems),
      purchaseDocumentId: params.purchaseDocumentId,
      paymentMethod: params.paymentMethod ?? sourcePurchase?.paymentMethod ?? 'cash',
      createdAt: new Date().toISOString(),
      note: params.note ?? ''
    };

    this.purchaseReturnOrders = [document, ...this.purchaseReturnOrders];
    this.persist();
    return document;
  }

  getReturnedPurchaseQuantitiesByReference(purchaseDocumentId, excludeDocumentId) {
    const returnedQuantities = new Map();

    this.purchaseReturnOrders
      .filter((document) => document.status === 'completed')
      .filter((document) => document.purchaseDocumentId === purchaseDocumentId)
      .filter((document) => document.id !== excludeDocumentId)
      .forEach((document) => {
        (document.items ?? []).forEach((item) => {
          addQuantityToMap(returnedQuantities, getReturnLineKey(item), getLineBaseQuantity(item));
        });
      });

    return returnedQuantities;
  }

  validatePurchaseReturnQuantities(document, items) {
    const currentQuantities = new Map();
    const originQuantities = new Map();
    const sourcePurchase = document.purchaseDocumentId ? this.getPurchaseDocumentById(document.purchaseDocumentId) : null;
    const alreadyReturnedQuantities = document.purchaseDocumentId
      ? this.getReturnedPurchaseQuantitiesByReference(document.purchaseDocumentId, document.id)
      : new Map();
    if (document.purchaseDocumentId && (!sourcePurchase || sourcePurchase.status !== 'completed')) {
      return ['PURCHASE_RETURN_SOURCE_INVALID'];
    }

    if (sourcePurchase) {
      (sourcePurchase.items ?? []).forEach((item) => {
        addQuantityToMap(originQuantities, getReturnLineKey(item), getLineBaseQuantity(item));
      });
    } else {
      (document.items ?? []).forEach((item) => {
        if (item.originQuantity !== undefined) {
          addQuantityToMap(originQuantities, getReturnLineKey(item), clampNumber(item.originQuantity) * getLineUnitConversionRate(item));
        }
      });
    }

    items.forEach((item) => {
      const lineKey = getReturnLineKey(item);
      addQuantityToMap(currentQuantities, lineKey, getLineBaseQuantity(item));
      if (item.originQuantity !== undefined && roundQuantity(clampNumber(item.quantity)) > roundQuantity(clampNumber(item.originQuantity))) {
        addQuantityToMap(originQuantities, lineKey, roundQuantity(clampNumber(item.originQuantity) * getLineUnitConversionRate(item)));
      }
    });

    const errors = [];
    currentQuantities.forEach((quantity, lineKey) => {
      const originQuantity = roundQuantity(clampNumber(originQuantities.get(lineKey)));
      const alreadyReturnedQuantity = roundQuantity(clampNumber(alreadyReturnedQuantities.get(lineKey)));

      if (sourcePurchase && quantity > 0 && originQuantity <= 0) {
        errors.push('PURCHASE_RETURN_LINE_NOT_IN_SOURCE');
        return;
      }

      if (originQuantity > 0 && roundQuantity(quantity + alreadyReturnedQuantity) > originQuantity) {
        errors.push('PURCHASE_RETURN_QUANTITY_EXCEEDS_ORIGIN');
      }
    });

    return errors;
  }

  updatePurchaseReturn(id, patch = {}) {
    const current = this.getPurchaseReturnById(id);
    if (!current) {
      throw new Error('PURCHASE_RETURN_NOT_FOUND');
    }

    if (current.status === 'completed') {
      throw new Error('COMPLETED_DOCUMENT_IMMUTABLE');
    }

    const supplier = patch.supplierId ? this.getSupplierById(patch.supplierId) : current.supplier;
    if (!supplier) {
      throw new Error('SUPPLIER_NOT_FOUND');
    }

    const updated = {
      ...current,
      supplier,
      items: patch.items ? recalculateStandaloneItems(patch.items) : current.items,
      paymentMethod: patch.paymentMethod ?? current.paymentMethod ?? 'cash',
      note: patch.note !== undefined ? String(patch.note) : current.note
    };

    this.purchaseReturnOrders = this.purchaseReturnOrders.map((document) => (document.id === current.id ? updated : document));
    this.persist();
    return updated;
  }

  deletePurchaseReturn(id) {
    const current = this.getPurchaseReturnById(id);
    if (!current) {
      throw new Error('PURCHASE_RETURN_NOT_FOUND');
    }
    if (current.status === 'completed') {
      throw new Error('COMPLETED_DOCUMENT_IMMUTABLE');
    }
    this.purchaseReturnOrders = this.purchaseReturnOrders.filter((doc) => doc.id !== current.id && doc.code !== current.code);
    this.persist();
    return { success: true };
  }

  completePurchaseReturn(id) {
    const current = this.getPurchaseReturnById(id);
    if (!current) {
      throw new Error('PURCHASE_RETURN_NOT_FOUND');
    }

    if (current.status === 'completed') {
      throw new Error('DOCUMENT_ALREADY_COMPLETED');
    }

    const items = recalculateStandaloneItems(current.items ?? []);
    if (!items.some((item) => clampNumber(item.quantity) > 0)) {
      const error = new Error('DOCUMENT_VALIDATION_FAILED');
      error.details = ['DOCUMENT_POSITIVE_QUANTITY_REQUIRED'];
      throw error;
    }

    const quantityErrors = this.validatePurchaseReturnQuantities(current, items);
    if (quantityErrors.length > 0) {
      const error = new Error('DOCUMENT_VALIDATION_FAILED');
      error.details = quantityErrors;
      throw error;
    }

    const completedAt = new Date().toISOString();
    const completed = {
      ...current,
      items,
      status: 'completed',
      completedAt
    };

    const movements = items
      .filter((item) => item.productId && clampNumber(item.quantity) > 0)
      .map((item, index) => buildPurchaseReturnMovement(completed, item, completed.invoiceDate ?? completedAt, index));
    validateInventoryMovements(movements, this.products);

    const previousInventorySnapshots = new Map(
      Array.from(this.inventorySnapshots.entries()).map(([key, value]) => [key, { ...value }])
    );
    const previousProducts = this.products.map((product) => ({ ...product }));
    const previousInventoryMovements = [...this.inventoryMovements];
    const previousSupplierDebtEntries = [...this.supplierDebtEntries];
    const previousCashbookEntries = [...this.cashbookEntries];
    const previousCashbookSequence = this.cashbookSequence;
    const previousPurchaseReturnOrders = [...this.purchaseReturnOrders];

    try {
      movements.forEach((movement) => this.applyMovementToSnapshot(movement));

      const total = calculateItemsTotal(items);
      const currentSupplier = this.getSupplierById(completed.supplier.id) ?? completed.supplier;
      const debtReductionAmount = Math.min(total, clampNumber(currentSupplier.debt));
      const supplierRefundAmount = Math.max(0, total - debtReductionAmount);
      if (debtReductionAmount > 0) {
        this.supplierDebtEntries.push(
          buildSupplierDebtEntry({
            id: `${completed.id}-purchase-return-reduction`,
            supplierId: completed.supplier.id,
            documentId: completed.id,
            documentCode: completed.code,
            entryType: 'purchase_return_reduction',
            amount: debtReductionAmount,
            direction: 'decrease',
            createdAt: completedAt,
            paymentMethod: completed.paymentMethod ?? 'cash',
            note: 'Giảm công nợ từ phiếu trả hàng nhập'
          })
        );
      }

      if (supplierRefundAmount > 0) {
        this.createSystemCashbookEntry({
          partnerId: completed.supplier.id,
          partnerName: completed.supplier.name,
          type: 'receipt',
          amount: supplierRefundAmount,
          category: 'Nhà cung cấp hoàn tiền trả hàng nhập',
          paymentMethod: completed.paymentMethod ?? 'cash',
          sourceType: 'purchase-return-refund',
          sourceId: completed.id,
          note: `Nhận hoàn tiền từ phiếu trả hàng nhập ${completed.code}`
        });
      }

      this.purchaseReturnOrders = this.purchaseReturnOrders.map((document) => (document.id === current.id ? completed : document));
      this.persist();
      return completed;
    } catch (error) {
      this.inventorySnapshots = previousInventorySnapshots;
      this.products = previousProducts;
      this.inventoryMovements = previousInventoryMovements;
      this.supplierDebtEntries = previousSupplierDebtEntries;
      this.cashbookEntries = previousCashbookEntries;
      this.cashbookSequence = previousCashbookSequence;
      this.purchaseReturnOrders = previousPurchaseReturnOrders;
      throw error;
    }
  }

  getCustomerLedger(customerId) {
    const customer = this.getCustomerById(customerId);
    if (!customer) {
      return null;
    }

    const salesHistory = this.listSalesOrders().filter((document) => document.customerId === customerId && document.status === 'completed');
    const returnHistory = this.listReturnOrders().filter((document) => document.customerId === customerId && document.status === 'completed');
    const revenueSummary = calculateCustomerRevenueSummary(salesHistory, returnHistory);

    const debtSummary = this.getCustomerDebtSummary(customerId);

    return {
      customer,
      summary: {
        totalSales: revenueSummary.totalSales,
        totalReturns: revenueSummary.totalReturns,
        outstandingDebt: debtSummary?.receivableDebt ?? 0,
        netRevenue: revenueSummary.netRevenue
      },
      debtSummary,
      debtLedger: this.getCustomerDebtLedger(customerId),
      cancelledPayments: this.getCancelledCustomerPayments(customerId),
      history: sortByCreatedAtDesc([
        ...salesHistory.map((document) => ({
          ...document,
          entryKind: 'sales',
          hasCompletedReturn: this.hasCompletedReturnForDocument(document.id)
        })),
        ...returnHistory.map((document) => ({ ...document, entryKind: 'return' }))
      ])
    };
  }

  createCustomerPayment({ customerId, amount, paymentMethod, note, idempotencyKey, createdAt, paymentDate }) {
    const customer = this.findCustomerById(customerId);
    if (!customer) {
      throw new Error('CUSTOMER_NOT_FOUND');
    }

    const isGuest = isGuestCustomer(customer, customerId);
    const paymentAmount = Math.round(clampNumber(amount));

    if (paymentAmount <= 0) {
      const error = new Error('PAYMENT_AMOUNT_INVALID');
      error.details = {
        maxAmount: 0,
        requestedAmount: paymentAmount
      };
      throw error;
    }

    if (isGuest) {
      const error = new Error('PAYMENT_AMOUNT_INVALID');
      error.details = {
        maxAmount: 0,
        requestedAmount: paymentAmount,
        reason: 'GUEST_CUSTOMER_CANNOT_HOLD_DEBT_OR_CREDIT'
      };
      throw error;
    }

    const normalizedKey = typeof idempotencyKey === 'string' && idempotencyKey.trim().length > 0
      ? idempotencyKey.trim()
      : null;
    const normalizedMethod = normalizeCustomerPaymentMethod(paymentMethod);
    const normalizedNote = normalizeCustomerPaymentNote(note);

    if (!CUSTOMER_PAYMENT_METHODS.includes(normalizedMethod)) {
      const error = new Error('PAYMENT_METHOD_INVALID');
      error.details = {
        allowedMethods: CUSTOMER_PAYMENT_METHODS,
        requestedMethod: paymentMethod
      };
      throw error;
    }

    const requestFingerprint = getCustomerPaymentIdempotencyFingerprint(
      customerId,
      paymentAmount,
      normalizedMethod,
      normalizedNote
    );

    if (normalizedKey) {
      const existingEntries = this.customerDebtEntries.filter(
        (entry) => entry.idempotencyKey === normalizedKey ||
                   (entry.idempotencyKey && entry.idempotencyKey.startsWith(`${normalizedKey}:`))
      );

      if (existingEntries.length > 0) {
        const existingCustomerId = existingEntries[0].customerId;
        const totalExistingAmount = existingEntries.reduce((sum, e) => sum + clampNumber(e.amount), 0);
        const existingFingerprint = existingEntries.find((entry) => entry.idempotencyFingerprint)?.idempotencyFingerprint;
        const payloadMismatch = existingCustomerId !== customerId ||
          Math.abs(totalExistingAmount - paymentAmount) > 0.001 ||
          (existingFingerprint !== undefined && existingFingerprint !== requestFingerprint);

        if (payloadMismatch) {
          const mismatchError = new Error('IDEMPOTENCY_PAYLOAD_MISMATCH');
          mismatchError.details = {
            idempotencyKey: normalizedKey,
            existingCustomerId,
            requestedCustomerId: customerId,
            existingAmount: totalExistingAmount,
            requestedAmount: paymentAmount,
            existingPaymentMethod: existingEntries[0].paymentMethod,
            requestedPaymentMethod: normalizedMethod,
            existingNote: existingEntries[0].note,
            requestedNote: normalizedNote
          };
          throw mismatchError;
        }

        return {
          entry: existingEntries[0],
          entries: existingEntries,
          ledger: this.getCustomerLedger(customerId),
          isIdempotentReplay: true
        };
      }
    }

    const previousMutationState = {
      paymentSequence: this.paymentSequence,
      customerDebtEntries: this.customerDebtEntries.map((entry) => ({ ...entry })),
      customers: this.customers.map((item) => ({ ...item }))
    };
    const debtSummary = this.getCustomerDebtSummary(customerId);
    const currentDebt = Math.max(0, clampNumber(debtSummary?.receivableDebt ?? 0));

    const debtSettled = Math.min(paymentAmount, currentDebt);
    const creditDeposited = paymentAmount - debtSettled;

    this.paymentSequence += 1;
    const nextNumber = this.paymentSequence;
    const docCode = `PT${String(nextNumber).padStart(6, '0')}`;
    const docId = `pay-${nextNumber}`;
    const now = (typeof createdAt === 'string' && createdAt.trim())
      ? createdAt.trim()
      : (typeof paymentDate === 'string' && paymentDate.trim())
        ? paymentDate.trim()
        : new Date().toISOString();

    const createdEntries = [];

    if (debtSettled > 0) {
      const debtEntry = buildDebtEntry({
        id: docId,
        customerId,
        documentId: docId,
        documentCode: docCode,
        entryType: 'debt_payment',
        amount: debtSettled,
        direction: 'decrease',
        createdAt: now,
        paymentMethod: normalizedMethod,
        note: normalizedNote || `Thu nợ khách hàng (${normalizedMethod})`,
        idempotencyKey: normalizedKey ? (creditDeposited > 0 ? `${normalizedKey}:debt` : normalizedKey) : undefined,
        idempotencyFingerprint: normalizedKey ? requestFingerprint : undefined
      });
      createdEntries.push(debtEntry);
    }

    if (creditDeposited > 0) {
      const creditEntry = buildDebtEntry({
        id: debtSettled > 0 ? `${docId}-credit` : docId,
        customerId,
        documentId: docId,
        documentCode: docCode,
        entryType: 'credit_deposit',
        amount: creditDeposited,
        direction: 'decrease',
        createdAt: now,
        paymentMethod: normalizedMethod,
        note: debtSettled > 0
          ? (normalizedNote ? `${normalizedNote} (Tiền thừa nạp dư có)` : `Nạp tiền dư có / tiền thừa thanh toán (${normalizedMethod})`)
          : (normalizedNote || `Nạp tiền dư có (${normalizedMethod})`),
        idempotencyKey: normalizedKey ? (debtSettled > 0 ? `${normalizedKey}:credit` : normalizedKey) : undefined,
        idempotencyFingerprint: normalizedKey ? requestFingerprint : undefined
      });
      createdEntries.push(creditEntry);
    }

    this.customerDebtEntries.push(...createdEntries);
    this.syncCustomerDebtProjection(customerId);
    try {
      this.persist();
    } catch (error) {
      this.paymentSequence = previousMutationState.paymentSequence;
      this.customerDebtEntries = previousMutationState.customerDebtEntries;
      this.customers = previousMutationState.customers;
      throw error;
    }

    return {
      entry: createdEntries[0],
      creditEntry: createdEntries.find((e) => e.entryType === 'credit_deposit'),
      entries: createdEntries,
      ledger: this.getCustomerLedger(customerId)
    };
  }

  updateCustomerPayment(customerId, paymentId, payload = {}) {
    const customer = this.findCustomerById(customerId);
    if (!customer) {
      throw new Error('CUSTOMER_NOT_FOUND');
    }

    const entry = this.customerDebtEntries.find(
      (e) => e.customerId === customerId && (e.id === paymentId || e.documentId === paymentId || e.documentCode === paymentId)
    );
    if (!entry) {
      throw new Error('PAYMENT_NOT_FOUND');
    }

    if (entry.entryType !== 'debt_payment' && entry.entryType !== 'credit_deposit') {
      const error = new Error('PAYMENT_NOT_EDITABLE');
      error.details = {
        entryType: entry.entryType,
        id: entry.id
      };
      throw error;
    }

    const docId = entry.documentId || entry.id;
    const docCode = entry.documentCode;

    // Find all entries linked to this payment receipt
    const matchingEntries = this.customerDebtEntries.filter(
      (e) => e.customerId === customerId && (
        (docId && (e.documentId === docId || e.id === docId)) ||
        (docCode && e.documentCode === docCode) ||
        e.id === entry.id
      ) && (e.entryType === 'debt_payment' || e.entryType === 'credit_deposit')
    );

    const cancellationLock = findCancelledDocumentLockingPaymentReceipt({
      customerId,
      paymentEntries: matchingEntries,
      customerDebtEntries: this.customerDebtEntries,
      documents: this.documents,
      cashbookEntries: this.cashbookEntries
    });
    if (cancellationLock.locked) {
      const error = new Error('CUSTOMER_PAYMENT_LOCKED_BY_CANCELLED_DOCUMENT');
      error.details = {
        customerId,
        paymentId: cancellationLock.paymentId,
        documentId: cancellationLock.documentId,
        documentCode: cancellationLock.documentCode,
        allocatedAmount: cancellationLock.allocatedAmount,
        refundAmount: cancellationLock.refundAmount,
        refundSourceType: cancellationLock.refundSourceType ?? 'pos-cancel-reversal'
      };
      throw error;
    }

    const paymentAmount = Math.round(clampNumber(payload.amount));
    if (paymentAmount <= 0) {
      const error = new Error('PAYMENT_AMOUNT_INVALID');
      error.details = {
        maxAmount: 0,
        requestedAmount: paymentAmount,
        oldAmount: matchingEntries.reduce((sum, e) => sum + clampNumber(e.amount), 0)
      };
      throw error;
    }

    const isGuest = isGuestCustomer(customer, customerId);
    if (isGuest) {
      const error = new Error('PAYMENT_AMOUNT_INVALID');
      error.details = {
        maxAmount: 0,
        requestedAmount: paymentAmount,
        reason: 'GUEST_CUSTOMER_CANNOT_HOLD_DEBT_OR_CREDIT'
      };
      throw error;
    }

    const newPaymentMethod = payload.paymentMethod === undefined
      ? normalizeCustomerPaymentMethod(entry.paymentMethod)
      : normalizeCustomerPaymentMethod(payload.paymentMethod);

    if (!CUSTOMER_PAYMENT_METHODS.includes(newPaymentMethod)) {
      const error = new Error('PAYMENT_METHOD_INVALID');
      error.details = {
        allowedMethods: CUSTOMER_PAYMENT_METHODS,
        requestedMethod: payload.paymentMethod
      };
      throw error;
    }

    const newNote = payload.note !== undefined
      ? (typeof payload.note === 'string' ? payload.note.trim() : '')
      : entry.note;
    const updatedIdempotencyFingerprint = matchingEntries.some((item) => item.idempotencyKey)
      ? getCustomerPaymentIdempotencyFingerprint(customerId, paymentAmount, newPaymentMethod, newNote)
      : undefined;

    // Calculate customer debt strictly excluding this entire payment receipt
    const entriesExcludingReceipt = this.customerDebtEntries.filter(
      (e) => !matchingEntries.includes(e)
    );
    const summaryExcludingReceipt = calculateDebtSummaryFromEntries(
      entriesExcludingReceipt.filter((e) => e.customerId === customerId)
    );
    const receivableDebtBeforeReceipt = Math.max(0, clampNumber(summaryExcludingReceipt.receivableDebt));

    // Re-allocate new payment amount into debt payment and credit deposit
    const newDebtSettled = Math.min(paymentAmount, receivableDebtBeforeReceipt);
    const newCreditDeposited = paymentAmount - newDebtSettled;

    // Transactional rollback safety
    const previousCustomerDebtEntries = [...this.customerDebtEntries];

    const firstIndex = this.customerDebtEntries.indexOf(matchingEntries[0]);
    const cleanEntries = this.customerDebtEntries.filter((e) => !matchingEntries.includes(e));

    const updatedEntries = [];
    const now = new Date().toISOString();
    const existingCreatedAt = matchingEntries[0].createdAt || now;
    const existingAllocationAt = matchingEntries[0].allocationAt ?? existingCreatedAt;

    if (newDebtSettled > 0) {
      const debtEntry = buildDebtEntry({
        id: docId,
        customerId,
        documentId: docId,
        documentCode: docCode,
        entryType: 'debt_payment',
        amount: newDebtSettled,
        direction: 'decrease',
        createdAt: existingCreatedAt,
        allocationAt: existingAllocationAt,
        updatedAt: now,
        paymentMethod: newPaymentMethod,
        note: newNote || `Thu nợ khách hàng (${newPaymentMethod})`,
        idempotencyKey: matchingEntries[0]?.idempotencyKey,
        idempotencyFingerprint: updatedIdempotencyFingerprint
      });
      updatedEntries.push(debtEntry);
    }

    if (newCreditDeposited > 0) {
      const creditEntry = buildDebtEntry({
        id: newDebtSettled > 0 ? `${docId}-credit` : docId,
        customerId,
        documentId: docId,
        documentCode: docCode,
        entryType: 'credit_deposit',
        amount: newCreditDeposited,
        direction: 'decrease',
        createdAt: existingCreatedAt,
        allocationAt: existingAllocationAt,
        updatedAt: now,
        paymentMethod: newPaymentMethod,
        note: newDebtSettled > 0
          ? (newNote ? `${newNote} (Tiền thừa nạp dư có)` : `Nạp tiền dư có / tiền thừa thanh toán (${newPaymentMethod})`)
          : (newNote || `Nạp tiền dư có (${newPaymentMethod})`),
        idempotencyKey: matchingEntries.find((e) => e.entryType === 'credit_deposit')?.idempotencyKey,
        idempotencyFingerprint: updatedIdempotencyFingerprint
      });
      updatedEntries.push(creditEntry);
    }

    cleanEntries.splice(firstIndex >= 0 ? firstIndex : cleanEntries.length, 0, ...updatedEntries);
    this.customerDebtEntries = cleanEntries;
    this.syncCustomerDebtProjection(customerId);

    try {
      this.persist();
    } catch (persistError) {
      this.customerDebtEntries = previousCustomerDebtEntries;
      this.syncCustomerDebtProjection(customerId);
      throw persistError;
    }

    return {
      entry: updatedEntries[0],
      entries: updatedEntries,
      ledger: this.getCustomerLedger(customerId)
    };
  }

  deleteCustomerPayment(customerId, paymentId, options = {}) {
    const customer = this.findCustomerById(customerId);
    if (!customer) {
      throw new Error('CUSTOMER_NOT_FOUND');
    }

    const entry = this.customerDebtEntries.find(
      (e) => e.customerId === customerId && (e.id === paymentId || e.documentId === paymentId || e.documentCode === paymentId)
    );
    if (!entry) {
      throw new Error('PAYMENT_NOT_FOUND');
    }

    if (entry.entryType !== 'debt_payment' && entry.entryType !== 'credit_deposit') {
      const error = new Error('PAYMENT_NOT_DELETABLE');
      error.details = {
        entryType: entry.entryType,
        id: entry.id
      };
      throw error;
    }

    const docId = entry.documentId || entry.id;
    const docCode = entry.documentCode;

    // Find all entries linked to this payment receipt (both debt_payment and credit_deposit)
    const matchingEntries = this.customerDebtEntries.filter(
      (e) => e.customerId === customerId && (
        (docId && (e.documentId === docId || e.id === docId)) ||
        (docCode && e.documentCode === docCode) ||
        e.id === entry.id
      ) && (e.entryType === 'debt_payment' || e.entryType === 'credit_deposit')
    );

    const cancellationLock = findCancelledDocumentLockingPaymentReceipt({
      customerId,
      paymentEntries: matchingEntries,
      customerDebtEntries: this.customerDebtEntries,
      documents: this.documents,
      cashbookEntries: this.cashbookEntries
    });
    if (cancellationLock.locked) {
      const error = new Error('CUSTOMER_PAYMENT_LOCKED_BY_CANCELLED_DOCUMENT');
      error.details = {
        customerId,
        paymentId: cancellationLock.paymentId,
        documentId: cancellationLock.documentId,
        documentCode: cancellationLock.documentCode,
        allocatedAmount: cancellationLock.allocatedAmount,
        refundAmount: cancellationLock.refundAmount,
        refundSourceType: cancellationLock.refundSourceType ?? 'pos-cancel-reversal'
      };
      throw error;
    }

    const totalDeletedAmount = matchingEntries.reduce((sum, e) => sum + clampNumber(e.amount), 0);

    const cancelledRecord = {
      id: `cancel-${entry.id}-${Date.now()}`,
      customerId,
      paymentId: entry.id,
      documentCode: entry.documentCode,
      amount: totalDeletedAmount,
      cancelledAt: options?.cancelledAt || new Date().toISOString(),
      reason: options?.reason || options?.note || `Hủy phiếu thu ${entry.documentCode || entry.id}`,
      cancelledBy: options?.user || 'Thu ngân',
      entries: matchingEntries.map((e) => ({ ...e }))
    };

    // Transactional rollback safety: snapshot state before deletion
    const previousCustomerDebtEntries = [...this.customerDebtEntries];
    const previousCancelledCustomerPayments = [...(this.cancelledCustomerPayments ?? [])];
    const previousPaymentAuditLogs = [...(this.paymentAuditLogs ?? [])];

    this.customerDebtEntries = this.customerDebtEntries.filter((e) => !matchingEntries.includes(e));
    if (!this.cancelledCustomerPayments) {
      this.cancelledCustomerPayments = [];
    }
    this.cancelledCustomerPayments.push(cancelledRecord);
    if (!this.paymentAuditLogs) {
      this.paymentAuditLogs = [];
    }
    this.paymentAuditLogs.push(cancelledRecord);
    this.syncCustomerDebtProjection(customerId);

    try {
      this.persist();
    } catch (persistError) {
      this.customerDebtEntries = previousCustomerDebtEntries;
      this.cancelledCustomerPayments = previousCancelledCustomerPayments;
      this.paymentAuditLogs = previousPaymentAuditLogs;
      this.syncCustomerDebtProjection(customerId);
      throw persistError;
    }

    // Note: this.paymentSequence is intentionally NOT decremented to prevent reuse of PT numbers.

    return {
      success: true,
      deletedEntryId: entry.id,
      deletedDocumentCode: entry.documentCode,
      deletedAmount: totalDeletedAmount,
      cancelledAt: cancelledRecord.cancelledAt,
      reason: cancelledRecord.reason,
      cancelledRecord,
      ledger: this.getCustomerLedger(customerId)
    };
  }

  getCancelledCustomerPayments(customerId) {
    if (!this.cancelledCustomerPayments) return [];
    if (!customerId) return [...this.cancelledCustomerPayments];
    return this.cancelledCustomerPayments.filter((c) => c.customerId === customerId);
  }

  cancelCustomerPayment(customerId, paymentId, options = {}) {
    return this.deleteCustomerPayment(customerId, paymentId, options);
  }

  createCashbookEntry(payload = {}) {
    const amount = clampNumber(payload.amount);
    if (!validCashbookTypes.has(payload.type) || amount <= 0) {
      const error = new Error('CASHBOOK_ENTRY_INVALID');
      error.details = {
        type: payload.type,
        amount
      };
      throw error;
    }

    const previousMutationState = {
      cashbookSequence: this.cashbookSequence,
      cashbookEntries: [...this.cashbookEntries]
    };
    const nextNumber = this.cashbookSequence + 1;
    this.cashbookSequence = nextNumber;
    const entry = normalizeManualCashbookEntry(
      {
        ...payload,
        id: `cash-${String(nextNumber).padStart(6, '0')}`,
        code: `${payload.type === 'receipt' ? 'PT' : 'PC'}${String(nextNumber).padStart(6, '0')}`,
        createdAt: new Date().toISOString()
      },
      nextNumber
    );

    this.cashbookEntries.push(entry);
    try {
      this.persist();
    } catch (error) {
      this.cashbookSequence = previousMutationState.cashbookSequence;
      this.cashbookEntries = previousMutationState.cashbookEntries;
      throw error;
    }
    return entry;
  }

  updateCashbookEntry(entryId, patch = {}) {
    const targetId = normalizeString(entryId);
    const existingIndex = this.cashbookEntries.findIndex(
      (entry) => entry.id === targetId || entry.sourceId === targetId || entry.code === targetId
    );
    if (existingIndex === -1) {
      const error = new Error('CASHBOOK_ENTRY_NOT_FOUND');
      error.details = { entryId };
      throw error;
    }

    const currentEntry = this.cashbookEntries[existingIndex];
    if (
      currentEntry.sourceType &&
      currentEntry.sourceType !== 'manual' &&
      currentEntry.sourceType !== 'manual-cashbook'
    ) {
      const error = new Error('CASHBOOK_ENTRY_NOT_MANUAL');
      error.details = { entryId, sourceType: currentEntry.sourceType };
      throw error;
    }

    const previousMutationState = {
      cashbookEntries: [...this.cashbookEntries]
    };

    const nextAmount = patch.amount !== undefined ? clampNumber(patch.amount) : currentEntry.amount;
    if (nextAmount <= 0) {
      const error = new Error('CASHBOOK_ENTRY_INVALID');
      error.details = { amount: nextAmount };
      throw error;
    }

    const updated = {
      ...currentEntry,
      amount: Math.round(nextAmount),
      ...(patch.category !== undefined ? { category: normalizeString(patch.category, currentEntry.category) } : {}),
      ...(patch.partnerName !== undefined ? { partnerName: normalizeString(patch.partnerName, currentEntry.partnerName) } : {}),
      ...(patch.paymentMethod !== undefined ? { paymentMethod: normalizeString(patch.paymentMethod, currentEntry.paymentMethod) } : {}),
      ...(patch.note !== undefined ? { note: normalizeString(patch.note) } : {}),
      updatedAt: new Date().toISOString()
    };

    this.cashbookEntries[existingIndex] = updated;

    try {
      this.persist();
    } catch (error) {
      this.cashbookEntries = previousMutationState.cashbookEntries;
      throw error;
    }

    return updated;
  }

  deleteCashbookEntry(entryId, options = {}) {
    const targetId = normalizeString(entryId);
    const existingIndex = this.cashbookEntries.findIndex(
      (entry) => entry.id === targetId || entry.sourceId === targetId || entry.code === targetId
    );
    if (existingIndex === -1) {
      const error = new Error('CASHBOOK_ENTRY_NOT_FOUND');
      error.details = { entryId };
      throw error;
    }

    const currentEntry = this.cashbookEntries[existingIndex];
    if (
      currentEntry.sourceType &&
      currentEntry.sourceType !== 'manual' &&
      currentEntry.sourceType !== 'manual-cashbook'
    ) {
      const error = new Error('CASHBOOK_ENTRY_NOT_MANUAL');
      error.details = { entryId, sourceType: currentEntry.sourceType };
      throw error;
    }

    const previousMutationState = {
      cashbookEntries: [...this.cashbookEntries]
    };

    this.cashbookEntries.splice(existingIndex, 1);

    try {
      this.persist();
    } catch (error) {
      this.cashbookEntries = previousMutationState.cashbookEntries;
      throw error;
    }

    return {
      deleted: true,
      entry: currentEntry
    };
  }

  getCashbookEntries() {
    const liveSalesIds = new Set(
      Array.from(this.documents.values())
        .filter((document) => document.kind === 'sales')
        .map((document) => document.id)
    );
    const cashbookSalesDocuments = [
      ...Array.from(this.documents.values()).filter((document) => document.kind === 'sales'),
      ...this.completedSalesInvoices.filter((document) => !liveSalesIds.has(document.id))
    ];
    const salesReceipts = cashbookSalesDocuments
      .filter((document) => (document.status === 'completed' || document.status === 'cancelled') && (clampNumber(document.paidAmount) > 0 || clampNumber(document.receivedAmount) > 0))
      .map((document) => {
        const netCash = getSalesCashbookAmount(document);
        return {
          id: `${document.id}-paid`,
          code: document.code,
          createdAt: getCashbookDocumentTimestamp(document),
          partnerId: document.customer?.id ?? document.customerId,
          partnerName: document.customer?.name ?? document.customerName,
          type: 'receipt',
          amount: Math.round(netCash),
          sourceType: 'sales',
          sourceId: document.id,
          paymentMethod: document.paymentMethod,
          note: 'Thu tien hoa don'
        };
      })
      .filter((entry) => entry.amount > 0);
    const completedReturns = Array.from(this.documents.values()).filter(
      (document) => document.kind === 'return' && (document.status === 'completed' || document.status === 'cancelled')
    );
    const returnRefundPayments = completedReturns
      .filter((document) => clampNumber(document.refundAmount) > 0)
      .map((document) => ({
        id: `${document.id}-refund`,
        code: document.code,
        createdAt: getCashbookDocumentTimestamp(document),
        partnerId: document.customer.id,
        partnerName: document.customer.name,
        type: 'payment',
        amount: Math.round(clampNumber(document.refundAmount)),
        sourceType: 'return-refund',
        sourceId: document.id,
        paymentMethod: document.paymentMethod,
        note: 'Hoan tien tra hang'
      }));
    const returnExtraReceipts = completedReturns
      .map((document) => {
        const netCash = getReturnExtraCashbookAmount(document);
        return {
          id: `${document.id}-extra-paid`,
          code: document.code,
          createdAt: getCashbookDocumentTimestamp(document),
          partnerId: document.customer.id,
          partnerName: document.customer.name,
          type: 'receipt',
          amount: Math.round(netCash),
          sourceType: 'return-extra-payment',
          sourceId: document.id,
          paymentMethod: document.paymentMethod,
          note: 'Thu them tu doi hang'
        };
      })
      .filter((entry) => entry.amount > 0);

    const paymentMap = new Map();
    for (const entry of this.customerDebtEntries) {
      if (entry.entryType === 'debt_payment' || entry.entryType === 'credit_deposit') {
        if (
          entry.sourceType === 'pos_sales_excess' ||
          entry.id.includes('-excess-') ||
          entry.id.includes('-credit-deposit') ||
          (entry.documentId && (String(entry.documentId).startsWith('sales-') || String(entry.documentId).startsWith('return-')))
        ) {
          continue;
        }
        const key = entry.documentId || entry.documentCode || entry.id;
        if (!paymentMap.has(key)) {
          paymentMap.set(key, {
            id: entry.documentId || entry.id,
            code: entry.documentCode,
            createdAt: entry.createdAt,
            partnerId: entry.customerId,
            partnerName: this.getCustomerById(entry.customerId)?.name ?? entry.customerId,
            type: 'receipt',
            amount: clampNumber(entry.amount),
            sourceType: 'customer-payment',
            sourceId: entry.documentId || entry.id,
            paymentMethod: entry.paymentMethod,
            note: entry.note
          });
        } else {
          const existing = paymentMap.get(key);
          existing.amount += clampNumber(entry.amount);
          if (entry.note && !existing.note?.includes(entry.note)) {
            existing.note = `${existing.note}; ${entry.note}`;
          }
        }
      }
    }
    const debtReceipts = Array.from(paymentMap.values()).map((entry) => ({
      ...entry,
      amount: Math.round(clampNumber(entry.amount))
    }));
    const creditRefundPayments = this.customerDebtEntries
      .filter((entry) => entry.entryType === 'credit_refund' && entry.sourceType !== 'pos-revision-refund-ledger')
      .map((entry) => ({
        id: entry.id,
        code: entry.documentCode,
        createdAt: entry.createdAt,
        partnerId: entry.customerId,
        partnerName: this.getCustomerById(entry.customerId)?.name ?? entry.customerId,
        type: 'payment',
        amount: Math.round(clampNumber(entry.amount)),
        sourceType: 'customer-credit-refund',
        sourceId: entry.documentId || entry.id,
        paymentMethod: entry.paymentMethod,
        note: entry.note
      }));
    const orderDeposits = this.customerDebtEntries
      .filter((entry) => entry.entryType === 'order_deposit' && entry.direction !== 'increase')
      .map((entry) => ({
        id: entry.id,
        code: entry.documentCode,
        createdAt: entry.createdAt,
        partnerId: entry.customerId,
        partnerName: this.getCustomerById(entry.customerId)?.name ?? entry.customerId,
        type: 'receipt',
        amount: Math.round(clampNumber(entry.amount)),
        sourceType: 'business-order-deposit',
        sourceId: entry.documentId,
        paymentMethod: entry.paymentMethod ?? this.getBusinessOrderById(entry.documentId)?.paymentMethod,
        note: entry.note
      }));
    const supplierPayments = this.supplierDebtEntries
      .filter((entry) => entry.entryType === 'supplier_payment' || entry.entryType === 'purchase_payment')
      .map((entry) => ({
        id: entry.id,
        code: entry.documentCode,
        createdAt: entry.createdAt,
        partnerId: entry.supplierId,
        partnerName: this.getSupplierById(entry.supplierId)?.name ?? entry.supplierId,
        type: 'payment',
        amount: Math.round(clampNumber(entry.amount)),
        sourceType: 'supplier-payment',
        sourceId: entry.documentId,
        paymentMethod: entry.paymentMethod,
        note: entry.note
      }));
    const manualEntries = this.cashbookEntries
      .filter(entry => entry.sourceType !== 'business-order-deposit-receipt')
      .map((entry) => ({
      ...entry,
      amount: Math.round(clampNumber(entry.amount)),
      sourceType: entry.sourceType ?? 'manual-cashbook',
      sourceId: entry.sourceId ?? entry.id
    }));

    let balance = 0;
    return sortByCreatedAtDesc(
      [...salesReceipts, ...returnRefundPayments, ...returnExtraReceipts, ...debtReceipts, ...creditRefundPayments, ...orderDeposits, ...supplierPayments, ...manualEntries]
        .sort((left, right) => parseTimestamp(left.createdAt) - parseTimestamp(right.createdAt))
        .map((entry) => {
          balance += entry.type === 'receipt' ? entry.amount : -entry.amount;
          return {
            ...entry,
            balance
          };
        })
    );
  }

  getReportSummary() {
    const useFastCalc = process.env.ENABLE_FAST_REPORT_CALC !== 'false';
    const sales = this.listSalesOrders()
      .filter((document) => document.status === 'completed')
      .map((document) => (useFastCalc ? this.getReportDocument(document.id) : this.getPosDocumentById(document.id)))
      .filter(Boolean);
    const returns = this.listReturnOrders().filter((document) => document.status === 'completed');
    const completedRuntimeReturns = Array.from(this.documents.values()).filter(
      (document) => document.kind === 'return' && !document.adjustedById && document.status === 'completed'
    );
    const exchangeRevenue = completedRuntimeReturns.reduce(
      (sum, document) => sum + (document.items ?? []).filter((item) => item.lineKind === 'exchange').reduce((itemSum, item) => itemSum + getLineGrossTotal(item), 0),
      0
    );
    const grossSalesRevenue = sales.reduce(
      (sum, document) =>
        sum +
        (document.items ?? [])
          .filter((item) => item.lineKind !== 'exchange')
          .reduce((itemSum, item) => itemSum + getLineGrossTotal(item), 0),
      0
    );
    const returnTotal = completedRuntimeReturns.reduce(
      (sum, document) =>
        sum +
        clampNumber(
          document.returnValue ??
            (document.items ?? [])
              .filter((item) => item.lineKind !== 'exchange')
              .reduce((itemSum, item) => itemSum + clampNumber(item.total), 0)
        ),
      0
    );
    const returnRevenueDeduction = completedRuntimeReturns.reduce((sum, document) => {
      const documentReturnValue = clampNumber(
        document.returnValue ??
          (document.items ?? [])
            .filter((item) => item.lineKind !== 'exchange')
            .reduce((itemSum, item) => itemSum + clampNumber(item.total), 0)
      );
      return sum + Math.max(0, documentReturnValue - clampNumber(document.discount) - clampNumber(document.fee));
    }, 0);
    const returnFeeTotal = completedRuntimeReturns.reduce((sum, document) => sum + clampNumber(document.fee), 0);
    const revenue = grossSalesRevenue + exchangeRevenue;
    const cashbookEntries = this.getCashbookEntries();
    const totalReceipts = cashbookEntries.reduce((sum, entry) => (entry.type === 'receipt' ? sum + clampNumber(entry.amount) : sum), 0);
    const totalPayments = cashbookEntries.reduce((sum, entry) => (entry.type === 'payment' ? sum + clampNumber(entry.amount) : sum), 0);
    const cashCollected = totalReceipts - totalPayments;
    const outstandingDebt = this.getCustomers().reduce((sum, customer) => sum + Math.max(0, clampNumber(customer.debt)), 0);
    const productTotals = new Map();
    const returnProductTotals = new Map();
    const salesLineDiscount = sales.reduce(
      (sum, document) => sum + (document.items ?? []).filter((item) => item.lineKind !== 'exchange').reduce((itemSum, item) => itemSum + getLineDiscountTotal(item), 0),
      0
    );
    const exchangeLineDiscount = completedRuntimeReturns.reduce(
      (sum, document) => sum + (document.items ?? []).filter((item) => item.lineKind === 'exchange').reduce((itemSum, item) => itemSum + getLineDiscountTotal(item), 0),
      0
    );
    const salesDiscount = sales.reduce((sum, document) => sum + clampNumber(document.discount), 0) + salesLineDiscount + exchangeLineDiscount;
    const returnDiscount = completedRuntimeReturns.reduce((sum, document) => sum + clampNumber(document.discount), 0);

    sales.forEach((document) => {
      (document.items ?? []).forEach((line) => {
        const key = line.code ?? line.productId ?? line.id;
        const current = productTotals.get(key) ?? {
          code: line.code,
          name: line.name,
          quantity: 0,
          total: 0
        };
        current.quantity = roundQuantity(current.quantity + clampNumber(line.quantity));
        current.total += clampNumber(line.total);
        productTotals.set(key, current);
      });
    });
    completedRuntimeReturns.forEach((document) => {
      (document.items ?? [])
        .filter((line) => line.lineKind === 'exchange')
        .forEach((line) => {
          const key = line.code ?? line.productId ?? line.id;
          const current = productTotals.get(key) ?? {
            code: line.code,
            name: line.name,
            quantity: 0,
            total: 0
          };
          current.quantity = roundQuantity(current.quantity + clampNumber(line.quantity));
          current.total += clampNumber(line.total);
          productTotals.set(key, current);
        });
      (document.items ?? []).filter((line) => line.lineKind !== 'exchange').forEach((line) => {
        const key = line.code ?? line.productId ?? line.id;
        const current = returnProductTotals.get(key) ?? {
          code: line.code,
          name: line.name,
          quantity: 0,
          total: 0
        };
        current.quantity = roundQuantity(current.quantity + clampNumber(line.quantity));
        current.total += clampNumber(line.total);
        returnProductTotals.set(key, current);
      });
    });

    const topProducts = Array.from(productTotals.values()).sort((left, right) => right.total - left.total);
    const returnedProducts = Array.from(returnProductTotals.values()).sort((left, right) => right.total - left.total);
    const inventoryValuation = this.getInventoryValuation();
    const salesCostOfGoods = sales.reduce(
      (sum, document) => sum + (document.items ?? []).reduce((itemSum, item) => itemSum + calculateLineCostTotal(item, this.products), 0),
      0
    );
    const returnCostImpact = completedRuntimeReturns.reduce(
      (sum, document) =>
        sum +
        (document.items ?? []).reduce((itemSum, item) => {
          const cost = calculateLineCostTotal(item, this.products);
          return itemSum + (item.lineKind === 'exchange' ? cost : -cost);
        }, 0),
      0
    );
    const estimatedCostOfGoodsSold = Math.max(0, salesCostOfGoods + returnCostImpact);
    const revenueDeductions = salesDiscount + returnRevenueDeduction;
    const netRevenue = Math.max(0, revenue - revenueDeductions);
    const grossProfit = netRevenue - estimatedCostOfGoodsSold;
    const operatingExpenses = this.cashbookEntries
      .filter((entry) => entry.type === 'payment' && (entry.sourceType ?? 'manual-cashbook') === 'manual-cashbook')
      .reduce((sum, entry) => sum + clampNumber(entry.amount), 0);
    const netProfit = grossProfit - operatingExpenses;
    const orderDepositNetTotal = cashbookEntries.reduce((sum, entry) => {
      if (entry.sourceType === 'business-order-deposit') {
        return sum + clampNumber(entry.amount);
      }
      if (entry.sourceType === 'business-order-deposit-adjustment' || entry.sourceType === 'business-order-deposit-refund') {
        return sum - clampNumber(entry.amount);
      }
      return sum;
    }, 0);

    return {
      revenue,
      returnTotal,
      returnRevenueDeduction,
      returnFeeTotal,
      netRevenue,
      cashCollected,
      outstandingDebt,
      invoiceCount: sales.length,
      returnCount: returns.length,
      negativeStock: this.getNegativeInventorySnapshots(),
      topProducts,
      customerDebts: this.getCustomers()
        .filter((customer) => clampNumber(customer.debt) > 0)
        .sort((left, right) => clampNumber(right.debt) - clampNumber(left.debt))
        .map((customer) => ({
          code: customer.code,
          name: customer.name,
          debt: clampNumber(customer.debt)
        })),
      endOfDay: {
        receiptTotal: totalReceipts,
        paymentTotal: totalPayments,
        cashBalance: cashCollected,
        salesCount: sales.length,
        returnCount: returns.length,
        orderDepositTotal: orderDepositNetTotal,
        customerPaymentTotal: cashbookEntries
          .filter((entry) => entry.sourceType === 'customer-payment')
          .reduce((sum, entry) => sum + clampNumber(entry.amount), 0),
        paymentBreakdown: (() => {
          const methodMap = {
            cash: { total: 0, count: 0, label: 'Tiền mặt', color: '#10b981' },
            bank: { total: 0, count: 0, label: 'Chuyển khoản', color: '#0ea5e9' },
            card: { total: 0, count: 0, label: 'Thẻ POS', color: '#6366f1' },
            debt: { total: 0, count: 0, label: 'Ghi nợ', color: '#f59e0b' }
          };
          sales.forEach((doc) => {
            const detail = useFastCalc ? doc : this.getPosDocumentById(doc.id);
            const val = (detail?.items ?? [])
              .filter((item) => item.lineKind !== 'exchange')
              .reduce((sum, item) => sum + getLineGrossTotal(item), 0);
            const m = doc.paymentMethod && methodMap[doc.paymentMethod] ? doc.paymentMethod : 'cash';
            methodMap[m].total += val;
            methodMap[m].count += 1;
          });
          const grand = Object.values(methodMap).reduce((sum, item) => sum + item.total, 0);
          return Object.keys(methodMap).map((m) => ({
            method: m,
            label: methodMap[m].label,
            total: methodMap[m].total,
            count: methodMap[m].count,
            percentage: grand > 0 ? Math.round((methodMap[m].total / grand) * 1000) / 10 : 0,
            color: methodMap[m].color
          })).sort((a, b) => b.total - a.total);
        })()
      },
      salesReport: {
        grossRevenue: revenue,
        discountTotal: salesDiscount,
        returnTotal,
        returnDiscount,
        returnFeeTotal,
        returnRevenueDeduction,
        netRevenue,
        invoiceCount: sales.length,
        averageInvoiceValue: sales.length > 0 ? netRevenue / sales.length : 0
      },
      productsReport: {
        topProducts,
        returnedProducts
      },
      inventoryReport: {
        totalQuantity: inventoryValuation.totalQuantity,
        totalValue: inventoryValuation.totalValue,
        negativeStockCount: inventoryValuation.negativeStock.length,
        belowMinStockCount: inventoryValuation.belowMinStock.length,
        items: inventoryValuation.items
      },
      financeReport: {
        revenue,
        revenueDeductions,
        netRevenue,
        estimatedCostOfGoodsSold,
        grossProfit,
        operatingExpenses,
        netProfit,
        cashIn: totalReceipts,
        cashOut: totalPayments,
        cashBalance: cashCollected
      }
    };
  }

  getDashboardReport() {
    const useFastCalc = process.env.ENABLE_FAST_REPORT_CALC !== 'false';
    const summary = this.getReportSummary();
    const salesRevenueEntries = this.listSalesOrders()
      .filter((document) => document.status === 'completed')
      .map((document) => {
        const detail = useFastCalc ? this.getReportDocument(document.id) : this.getPosDocumentById(document.id);
        return {
          label: document.code,
          createdAt: document.invoiceDate ?? document.completedAt ?? document.createdAt,
          value: (detail?.items ?? [])
            .filter((item) => item.lineKind !== 'exchange')
            .reduce((sum, item) => sum + getLineGrossTotal(item), 0)
        };
      });
    const exchangeRevenueEntries = Array.from(this.documents.values())
      .filter((document) => document.kind === 'return' && !document.adjustedById && document.status === 'completed')
      .map((document) => ({
        label: document.code,
        createdAt: document.invoiceDate ?? document.completedAt ?? document.createdAt,
        value: (document.items ?? [])
          .filter((item) => item.lineKind === 'exchange')
          .reduce((sum, item) => sum + getLineGrossTotal(item), 0)
      }))
      .filter((entry) => entry.value > 0);
    const recentRevenue = [...salesRevenueEntries, ...exchangeRevenueEntries]
      .sort((left, right) => parseTimestamp(right.createdAt) - parseTimestamp(left.createdAt))
      .slice(0, 7)
      .reverse()
      .map(({ label, value }) => ({ label, value }));

    return {
      revenue: summary.revenue,
      invoiceCount: summary.invoiceCount,
      newCustomerCount: this.customers.length,
      returnTotal: summary.returnTotal,
      recentRevenue,
      topProducts: summary.topProducts.slice(0, 5).map((product) => ({
        code: product.code,
        name: product.name,
        quantity: product.quantity
      })),
      negativeStock: summary.negativeStock,
      paymentBreakdown: summary.endOfDay?.paymentBreakdown ?? [],
      oldDebtCollected: summary.endOfDay?.customerPaymentTotal ?? 0
    };
  }

  getNotifications({ limit = 50, includeInactive = false, storeCode } = {}) {
    const currentCode = storeCode || this.tenantCode || 'CS01';
    const now = Date.now();
    return (this.notifications || [])
      .filter((n) => {
        if (!n) return false;
        if (!includeInactive && n.is_active === 0) return false;
        if (n.expires_at) {
          const expTime = new Date(n.expires_at).getTime();
          if (!isNaN(expTime) && expTime < now) return false;
        }
        if (n.target_store && n.target_store !== 'all' && n.target_store !== currentCode) {
          return false;
        }
        return true;
      })
      .slice(0, limit);
  }

  addNotification({
    id,
    title,
    content,
    priority = 'normal',
    target_store = 'all',
    sender_name = 'Quản trị viên',
    sender_role = 'admin',
    expires_at = null,
    created_at = null
  }) {
    if (!Array.isArray(this.notifications)) {
      this.notifications = [];
    }
    const notifId = id || `notif-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const normalizedTargetStore = typeof target_store === 'string' ? target_store.trim().toUpperCase() : 'all';
    const resolvedTargetStore =
      normalizedTargetStore === 'ALL'
        ? 'all'
        : /^CS\d{2,3}$/.test(normalizedTargetStore)
          ? normalizedTargetStore
          : 'all';
    const notification = {
      id: notifId,
      title: String(title || '').trim(),
      content: String(content || '').trim(),
      priority: ['normal', 'important', 'urgent'].includes(priority) ? priority : 'normal',
      target_store: resolvedTargetStore,
      sender_name: String(sender_name || 'Quản lý').trim(),
      sender_role: sender_role || 'admin',
      created_at: created_at || new Date().toISOString(),
      expires_at: expires_at || null,
      acknowledged_stores: [],
      read_by: [],
      is_active: 1
    };

    const existingIndex = this.notifications.findIndex((n) => n.id === notifId);
    if (existingIndex >= 0) {
      this.notifications[existingIndex] = { ...this.notifications[existingIndex], ...notification };
    } else {
      this.notifications.unshift(notification);
    }

    if (this.notifications.length > 100) {
      this.notifications = this.notifications.slice(0, 100);
    }

    this.persist();
    return notification;
  }

  acknowledgeNotification(id, storeCode) {
    const code = storeCode || this.tenantCode || 'CS01';
    if (!Array.isArray(this.notifications)) {
      return null;
    }
    const notif = this.notifications.find((n) => n.id === id);
    if (!notif) return null;

    if (!Array.isArray(notif.acknowledged_stores)) {
      notif.acknowledged_stores = [];
    }
    if (!notif.acknowledged_stores.includes(code)) {
      notif.acknowledged_stores.push(code);
    }
    if (!Array.isArray(notif.read_by)) {
      notif.read_by = [];
    }
    if (!notif.read_by.includes(code)) {
      notif.read_by.push(code);
    }
    this.persist();
    return notif;
  }

  markNotificationRead(id, storeCode) {
    const code = storeCode || this.tenantCode || 'CS01';
    if (!Array.isArray(this.notifications)) {
      return null;
    }
    const notif = this.notifications.find((n) => n.id === id);
    if (!notif) return null;

    if (!Array.isArray(notif.read_by)) {
      notif.read_by = [];
    }
    if (!notif.read_by.includes(code)) {
      notif.read_by.push(code);
    }
    this.persist();
    return notif;
  }

  markAllNotificationsRead(storeCode) {
    const code = storeCode || this.tenantCode || 'CS01';
    if (!Array.isArray(this.notifications)) {
      return;
    }
    let changed = false;
    this.notifications.forEach((notif) => {
      if (notif.target_store === 'all' || notif.target_store === code) {
        if (!Array.isArray(notif.read_by)) {
          notif.read_by = [];
        }
        if (!notif.read_by.includes(code)) {
          notif.read_by.push(code);
          changed = true;
        }
      }
    });
    if (changed) {
      this.persist();
    }
  }

  deleteNotification(id) {
    if (!Array.isArray(this.notifications)) return false;
    const notif = this.notifications.find((n) => n.id === id);
    if (!notif) return false;
    notif.is_active = 0;
    this.persist();
    return true;
  }

  getNegativeInventorySnapshots() {
    return this.getInventorySnapshots().filter((snapshot) => normalizeSignedStock(snapshot.stockOnHand) < 0);
  }
}

