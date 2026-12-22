import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { repairMojibakeDeep } from './textRepair.js';
import { roundQuantity } from './inventoryRuntime.js';
import { multiplyQtyPrice, roundMoney, roundQty } from './precision.js';

const datasetPath = resolve(process.cwd(), 'src', 'mocks', 'pos-core.dataset.json');

let cachedDataset = null;

function readDataset() {
  if (!cachedDataset) {
    cachedDataset = repairMojibakeDeep(JSON.parse(readFileSync(datasetPath, 'utf8')));
  }

  return cachedDataset;
}

function recalculateItems(items = []) {
  return items.map((item, index) => {
    const quantity = roundQuantity(Math.max(0, Number(item.quantity) || 0));
    const price = Math.max(0, Number(item.price) || 0);
    const id = item.id !== undefined && item.id !== null && String(item.id).trim() !== '' ? String(item.id) : `line-${index + 1}`;
    return {
      ...item,
      id,
      quantity,
      price,
      total: multiplyQtyPrice(quantity, price)
    };
  });
}

function mapDatasetItem(item) {
  const originQuantity = item.originQuantity !== undefined ? roundQuantity(item.originQuantity) : undefined;
  return {
    id: item.id,
    index: item.slotIndex,
    code: item.code,
    name: item.name,
    unit: item.unit,
    quantity: roundQuantity(item.quantity),
    price: item.price,
    total: 0,
    note: item.note,
    productId: item.productId,
    baseLineId: item.baseLineId,
    originQuantity,
    quantityHint: originQuantity !== undefined ? `/ ${originQuantity}` : undefined
  };
}

function mapDatasetDocument(document, customersById) {
  const customer = customersById.get(document.customerId);

  if (!customer) {
    throw new Error(`Unknown customer in POS dataset: ${document.customerId}`);
  }

  return {
    id: document.id,
    code: document.code,
    kind: document.kind,
    status: document.status,
    customer,
    items: recalculateItems((document.items ?? []).map(mapDatasetItem)),
    discount: document.discount ?? 0,
    fee: document.fee ?? 0,
    paymentMethod: document.paymentMethod ?? 'cash',
    paidAmount: document.paidAmount ?? 0,
    referenceDocumentId: document.referenceDocumentId,
    createdAt: document.createdAt,
    completedAt: document.completedAt
  };
}

function mapPurchaseDocument(document, suppliersById) {
  const supplier = suppliersById.get(document.supplierId);

  if (!supplier) {
    throw new Error(`Unknown supplier in POS dataset: ${document.supplierId}`);
  }

  return {
    id: document.id,
    code: document.code,
    kind: document.kind ?? 'purchase',
    status: document.status ?? 'draft',
    supplier,
    items: recalculateItems((document.items ?? []).map(mapDatasetItem)),
    createdAt: document.createdAt,
    completedAt: document.completedAt
  };
}

export function loadPosDataset() {
  return readDataset();
}

export function getCustomers() {
  return readDataset().customers;
}

export function getProducts() {
  return readDataset().products;
}

export function getSuppliers() {
  return readDataset().suppliers ?? [];
}

export function getCompletedSalesInvoices() {
  return readDataset().completedSalesInvoices;
}

export function getDraftDocumentSeeds() {
  const dataset = readDataset();
  const customersById = new Map(dataset.customers.map((customer) => [customer.id, customer]));

  return dataset.draftDocuments.map((document) => mapDatasetDocument(document, customersById));
}

export function getPurchaseDocumentSeeds() {
  const dataset = readDataset();
  const suppliersById = new Map((dataset.suppliers ?? []).map((supplier) => [supplier.id, supplier]));

  return (dataset.purchaseDocuments ?? []).map((document) => mapPurchaseDocument(document, suppliersById));
}

export function getPurchaseReturnOrders() {
  const dataset = readDataset();
  const suppliersById = new Map((dataset.suppliers ?? []).map((supplier) => [supplier.id, supplier]));

  return (dataset.purchaseReturnOrders ?? []).map((document) => ({
    ...document,
    supplier: suppliersById.get(document.supplierId) ?? null,
    items: recalculateItems(document.items.map(mapDatasetItem))
  }));
}

export function getReturnableInvoices() {
  const dataset = readDataset();
  const customersById = new Map(dataset.customers.map((customer) => [customer.id, customer]));
  const productsById = new Map((dataset.products ?? []).map((product) => [product.id, product]));

  return dataset.completedSalesInvoices.map((invoice) => {
    const customer = customersById.get(invoice.customerId);
    const total = invoice.items.reduce((sum, item) => sum + multiplyQtyPrice(Math.max(0, item.quantity), Math.max(0, item.price)), 0) - roundMoney(invoice.discount ?? 0);

    return {
      id: invoice.id,
      code: invoice.code,
      createdAt: invoice.createdAt,
      customerId: invoice.customerId,
      customerName: customer?.name ?? invoice.customerId,
      total: Math.max(0, total),
      items: (invoice.items ?? []).map((item) => {
        const product = productsById.get(item.productId);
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
}

export function buildReturnItemsFromInvoice(referenceDocumentId) {
  const dataset = readDataset();
  const scenario = dataset.returnScenarios.find((item) => item.sourceInvoiceId === referenceDocumentId);

  if (scenario) {
    return recalculateItems(
      scenario.items.map((item) =>
        mapDatasetItem({
          ...item,
          quantity: 0
        })
      )
    );
  }

  const sourceInvoice = dataset.completedSalesInvoices.find((invoice) => invoice.id === referenceDocumentId);
  if (!sourceInvoice) {
    return [];
  }

  return recalculateItems(
    sourceInvoice.items.map((item) =>
      mapDatasetItem({
        ...item,
        quantity: 0,
        originQuantity: item.quantity
      })
    )
  );
}

export function getProductById(productId) {
  return getProducts().find((product) => product.id === productId) ?? null;
}
