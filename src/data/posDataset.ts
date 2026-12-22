import rawDataset from '../mocks/pos-core.dataset.json';
import { createPosDocument } from '../lib/pos';
import type { Customer, InvoiceTab, LineItem, ReturnInvoice, SalesInvoiceState, ScreenMode } from '../types/sales';

type PosDatasetLineItem = {
  id: string;
  slotIndex: number;
  productId: string;
  code: string;
  name: string;
  unit: string;
  quantity: number;
  price: number;
  note: string;
  baseLineId?: string;
  originQuantity?: number;
};

type PosDatasetDocument = {
  id: string;
  code: string;
  kind: ScreenMode;
  status: 'draft' | 'completed';
  customerId: string;
  staff: string;
  createdAt: string;
  completedAt?: string;
  paymentMethod: 'cash' | 'bank' | 'card' | 'debt';
  paidAmount: number;
  discount: number;
  fee: number;
  referenceDocumentId?: string;
  items: PosDatasetLineItem[];
};

type PosDataset = {
  products: Array<{
    id: string;
    code: string;
    name: string;
    unit: string;
    basePrice: number;
    category: string;
    stockOnHand: number;
    barcode?: string;
  }>;
  customers: Customer[];
  completedSalesInvoices: PosDatasetDocument[];
  draftDocuments: PosDatasetDocument[];
  returnScenarios: Array<{
    id: string;
    sourceInvoiceId: string;
    customerId: string;
    items: PosDatasetLineItem[];
  }>;
  paymentSamples: Array<{
    id: string;
    method: 'cash' | 'bank' | 'card' | 'debt';
    label: string;
  }>;
};

export const posDataset = rawDataset as PosDataset;

const customersById = new Map(posDataset.customers.map((customer) => [customer.id, customer]));

function getCustomerById(customerId: string): Customer {
  const customer = customersById.get(customerId);

  if (!customer) {
    throw new Error(`Unknown customer in POS dataset: ${customerId}`);
  }

  return customer;
}

function mapDatasetLineItem(item: PosDatasetLineItem, includeQuantityHint = false): LineItem {
  return {
    id: item.id,
    index: item.slotIndex,
    code: item.code,
    name: item.name,
    unit: item.unit,
    quantity: item.quantity,
    basePrice: item.price,
    price: item.price,
    total: Math.round(item.quantity * item.price),
    note: item.note,
    originQuantity: item.originQuantity,
    quantityHint: includeQuantityHint && item.originQuantity !== undefined ? `/${item.originQuantity}` : undefined
  };
}

function mapDatasetDocument(document: PosDatasetDocument): SalesInvoiceState {
  return createPosDocument({
    id: document.id,
    code: document.code,
    kind: document.kind,
    status: document.status,
    customer: getCustomerById(document.customerId),
    items: document.items.map((item) => mapDatasetLineItem(item, document.kind === 'return')),
    discount: document.discount,
    fee: document.fee,
    paymentMethod: document.paymentMethod,
    paidAmount: document.paidAmount,
    referenceDocumentId: document.referenceDocumentId,
    createdAt: document.createdAt,
    completedAt: document.completedAt
  });
}

function calculateGrossTotal(document: PosDatasetDocument): number {
  return Math.round(document.items.reduce((sum, item) => sum + Math.round(item.quantity * item.price), 0));
}

export const selectedCustomer = getCustomerById('guest-new');
export const emptyCustomer = getCustomerById('guest-new');

export function getInitialSalesDocument(): SalesInvoiceState {
  const initialDocument = posDataset.draftDocuments.find((document) => document.id === 'invoice-1') ?? posDataset.draftDocuments[0];

  if (!initialDocument) {
    throw new Error('POS dataset is missing a draft sales document');
  }

  return mapDatasetDocument(initialDocument);
}

export function getInitialPosTabs(): InvoiceTab[] {
  const initialDocument = getInitialSalesDocument();

  return [
    {
      id: initialDocument.id,
      label: 'Hóa đơn 1',
      kind: initialDocument.kind
    }
  ];
}

export function getReturnDraftItems(sourceInvoiceId?: string): LineItem[] {
  const scenario =
    posDataset.returnScenarios.find((item) => item.sourceInvoiceId === sourceInvoiceId) ?? posDataset.returnScenarios[0];

  if (!scenario) {
    return [];
  }

  return scenario.items.map((item) => mapDatasetLineItem(item, true));
}

export const initialSalesInvoiceState = getInitialSalesDocument();
export const initialTabs = getInitialPosTabs();
export const salesItems = initialSalesInvoiceState.items;
export const returnItems = getReturnDraftItems();

export const returnInvoices: ReturnInvoice[] = posDataset.completedSalesInvoices.map((document) => ({
  id: document.id,
  code: document.code,
  time: document.createdAt,
  staff: document.staff,
  customer: getCustomerById(document.customerId).name,
  total: Math.max(0, calculateGrossTotal(document) - document.discount),
  items: (document.items ?? []).map((item) => ({
    productId: item.productId,
    code: item.code,
    name: item.name,
    barcode: posDataset.products.find((p) => p.id === item.productId)?.barcode
  }))
}));
