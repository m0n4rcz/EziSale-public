import type {
  Customer,
  LineItem,
  LineDiscountType,
  PaymentMethod,
  PosDocumentKind,
  PosDocumentState,
  PosDocumentTotals,
  PosLineItem,
  PosValidationResult,
  ReturnAllocationMode,
  ReturnSourceInvoice
} from '../types/sales';
import { confirmActionWithCallback } from '../context/ConfirmContext';

import {
  roundQty,
  roundQuantity,
  roundPercent,
  roundMoney,
  formatQty,
  formatMoney,
  addQty,
  subQty,
  sumQty,
  multiplyQtyPrice,
  parseQuantityInput
} from './precision';

export {
  roundQty,
  roundQuantity,
  roundPercent,
  roundMoney,
  formatQty,
  formatMoney,
  addQty,
  subQty,
  sumQty,
  multiplyQtyPrice,
  parseQuantityInput
};

function clampMoney(value: number): number {
  return Math.max(0, roundMoney(value));
}

export function isGuestCustomer(
  customer?: Pick<Customer, 'id' | 'code' | 'name'> | null
): boolean {
  if (!customer || !customer.id) return true;
  if (
    customer.id === 'guest-new' ||
    customer.id === 'khach-le' ||
    customer.id === 'cust-guest' ||
    customer.id === 'KH_MOI' ||
    customer.code === 'KH_MOI' ||
    customer.code === 'KH0000'
  ) {
    return true;
  }
  const normalizedName = typeof customer.name === 'string' ? customer.name.trim().toLowerCase() : '';
  return normalizedName === 'khách lẻ';
}

function clampQuantity(value: number): number {
  return Math.max(0, roundQty(value));
}

export function clampPercent(value: number): number {
  const num = Number.isFinite(value) ? Math.max(0, value) : 0;
  return Math.min(100, roundPercent(num));
}

function assertDocumentIsEditable(_document: PosDocumentState): void {
  // All invoice statuses are editable from the POS update tab. The backend
  // persists the patch so completed invoices no longer become UI-only edits.
}

function buildDocumentCode(kind: PosDocumentKind, id: string): string {
  return kind === 'return' ? `TH_${id.toUpperCase()}` : `HD_${id.toUpperCase()}`;
}

export function calculateLineTotal(item: Pick<LineItem, 'quantity' | 'price'>): number {
  return multiplyQtyPrice(clampQuantity(item.quantity), clampMoney(item.price));
}

function getSignedLineTotal(documentKind: PosDocumentKind, item: Pick<LineItem, 'quantity' | 'price' | 'lineKind'>): number {
  const total = calculateLineTotal(item);
  return documentKind === 'return' && item.lineKind === 'exchange' ? -total : total;
}

function calculateLineSalePrice(item: Pick<LineItem, 'price' | 'basePrice' | 'discountType' | 'discountValue'>): number {
  const basePrice = clampMoney(item.basePrice ?? item.price);
  const discountType = item.discountType ?? 'amount';
  const discountValue = discountType === 'percent' ? clampPercent(item.discountValue ?? 0) : clampMoney(item.discountValue ?? 0);
  const rawSalePrice = discountType === 'percent' ? basePrice * (1 - discountValue / 100) : basePrice - discountValue;
  return Math.max(0, Math.round(rawSalePrice));
}

export function calculateLineDiscountAmount(item: Pick<LineItem, 'price' | 'basePrice' | 'discountType' | 'discountValue'>): number {
  const basePrice = clampMoney(item.basePrice ?? item.price);
  const salePrice = calculateLineSalePrice(item);
  return Math.max(0, basePrice - salePrice);
}

export function recalculateLineItems(items: PosLineItem[]): PosLineItem[] {
  return items.map((item) => {
    const quantity = clampQuantity(item.quantity);
    const originQuantity = item.originQuantity !== undefined ? roundQuantity(item.originQuantity) : undefined;
    const quantityHint =
      item.quantityHint && originQuantity !== undefined && item.quantityHint.startsWith('/')
        ? `/ ${originQuantity}`
        : (originQuantity !== undefined ? `/ ${originQuantity}` : item.quantityHint);

    return {
      ...item,
      quantity,
      originQuantity,
      quantityHint,
      basePrice: clampMoney(item.basePrice ?? item.price),
      discountValue: item.discountType === 'percent' ? clampPercent(item.discountValue ?? 0) : clampMoney(item.discountValue ?? 0),
      price: calculateLineSalePrice(item),
      total: calculateLineTotal({
        quantity,
        price: calculateLineSalePrice(item)
      }),
      stockWarning:
        item.productType === 'combo'
          ? 'Combo sẽ trừ tồn theo thành phần khi hoàn tất.'
          : ''
    };
  });
}

export function createPosDocument(params: {
  id: string;
  code?: string;
  kind: PosDocumentKind;
  customer: PosDocumentState['customer'];
  items?: PosLineItem[];
  discount?: number;
  fee?: number;
  paymentMethod?: PaymentMethod;
  receivedAmount?: number;
  paidAmount?: number;
  changeAmount?: number;
  returnValue?: number;
  exchangeValue?: number;
  returnBalance?: number;
  allocationMode?: ReturnAllocationMode;
  debtOffsetAmount?: number;
  refundAmount?: number;
  extraPaidAmount?: number;
  extraDebtAmount?: number;
  orderDepositAmount?: number;
  orderId?: string;
  referenceDocumentId?: string;
  status?: PosDocumentState['status'];
  staff?: string;
  staffId?: string;
  createdAt?: string;
  completedAt?: string;
}): PosDocumentState {
  const paidAmount = clampMoney(params.paidAmount ?? 0);
  const receivedAmount = clampMoney(params.receivedAmount ?? params.paidAmount ?? 0);

  return {
    id: params.id,
    code: params.code ?? buildDocumentCode(params.kind, params.id),
    kind: params.kind,
    status: params.status ?? 'draft',
    customer: params.customer,
    staff: params.staff,
    staffId: params.staffId,
    items: recalculateLineItems(params.items ?? []),
    discount: clampMoney(params.discount ?? 0),
    fee: clampMoney(params.fee ?? 0),
    paymentMethod: params.paymentMethod ?? 'cash',
    receivedAmount,
    paidAmount,
    changeAmount: clampMoney(params.changeAmount ?? 0),
    returnValue: clampMoney(params.returnValue ?? 0),
    exchangeValue: clampMoney(params.exchangeValue ?? 0),
    returnBalance: params.returnBalance,
    allocationMode: params.allocationMode,
    debtOffsetAmount: params.debtOffsetAmount !== undefined ? clampMoney(params.debtOffsetAmount) : undefined,
    refundAmount: params.refundAmount !== undefined ? clampMoney(params.refundAmount) : undefined,
    extraPaidAmount: params.extraPaidAmount !== undefined ? clampMoney(params.extraPaidAmount) : undefined,
    extraDebtAmount: params.extraDebtAmount !== undefined ? clampMoney(params.extraDebtAmount) : undefined,
    orderDepositAmount: clampMoney(params.orderDepositAmount ?? 0),
    orderId: params.orderId,
    referenceDocumentId: params.referenceDocumentId,
    createdAt: params.createdAt,
    completedAt: params.completedAt
  };
}

export function createSalesDraft(params: {
  id: string;
  code?: string;
  customer: Customer;
  items?: PosLineItem[];
  staff?: string;
  staffId?: string;
  createdAt?: string;
}): PosDocumentState {
  return createPosDocument({
    id: params.id,
    code: params.code,
    kind: 'sales',
    customer: params.customer,
    items: params.items,
    staff: params.staff,
    staffId: params.staffId,
    createdAt: params.createdAt
  });
}

export function isDefaultCustomer(customer?: Customer | null): boolean {
  if (!customer) return true;
  const id = (customer.id ?? '').trim().toLowerCase();
  const code = (customer.code ?? '').trim().toUpperCase();
  const name = (customer.name ?? '').trim().toLowerCase();
  return (
    id === 'guest-new' ||
    id === 'guest-local' ||
    id === 'cust-guest' ||
    code === 'KH_MOI' ||
    code === 'KH_LE' ||
    code === '' ||
    name === 'khách mới' ||
    name === 'khách lẻ' ||
    name === 'khach moi' ||
    name === 'khach le'
  );
}

export function isEmptyNewSalesDraft(doc?: PosDocumentState | null): boolean {
  if (!doc) return false;
  if (doc.kind !== 'sales') return false;
  if (doc.status !== 'draft') return false;

  if (doc.revisionOfId || doc.adjustedById || doc.referenceDocumentId || doc.orderId) {
    return false;
  }

  if (doc.items && doc.items.length > 0) {
    return false;
  }

  if (!isDefaultCustomer(doc.customer)) {
    return false;
  }

  if ((doc.paidAmount ?? 0) > 0 || (doc.receivedAmount ?? 0) > 0) {
    return false;
  }
  if ((doc.discount ?? 0) > 0 || (doc.fee ?? 0) > 0 || (doc.orderDepositAmount ?? 0) > 0) {
    return false;
  }

  if (doc.note && doc.note.trim().length > 0) {
    return false;
  }

  return true;
}

export function isMeaningfulSalesDraft(doc?: PosDocumentState | null): boolean {
  if (!doc) return false;
  return !isEmptyNewSalesDraft(doc);
}

export function isUnmodifiedReturnDraft(doc?: PosDocumentState | null): boolean {
  if (!doc) return false;
  if (doc.kind !== 'return') return false;
  if (doc.status !== 'draft') return false;

  if (doc.revisionOfId || doc.adjustedById) {
    return false;
  }

  if ((doc.paidAmount ?? 0) > 0 || (doc.receivedAmount ?? 0) > 0) {
    return false;
  }
  if ((doc.discount ?? 0) > 0 || (doc.fee ?? 0) > 0) {
    return false;
  }
  if ((doc.debtOffsetAmount ?? 0) > 0 || (doc.refundAmount ?? 0) > 0) {
    return false;
  }
  if (doc.note && doc.note.trim().length > 0) {
    return false;
  }

  const items = doc.items ?? [];

  if (doc.referenceDocumentId) {
    const hasReturnedQty = items.some((item) => (item.quantity ?? 0) > 0);
    const hasExchangeItem = items.some((item) => item.lineKind === 'exchange');
    if (hasReturnedQty || hasExchangeItem) {
      return false;
    }
    return true;
  }

  if (items.length > 0) {
    return false;
  }

  if (!isDefaultCustomer(doc.customer)) {
    return false;
  }

  return true;
}

export function isMeaningfulReturnDraft(doc?: PosDocumentState | null): boolean {
  if (!doc) return false;
  return !isUnmodifiedReturnDraft(doc);
}

export function createReturnDraftFromInvoice(params: {
  id: string;
  code?: string;
  customer: Customer;
  sourceInvoice: ReturnSourceInvoice;
  staff?: string;
  staffId?: string;
  createdAt?: string;
}): PosDocumentState {
  const items = params.sourceInvoice.items.map((item) => {
    const originQuantity = item.originQuantity !== undefined ? roundQuantity(item.originQuantity) : undefined;
    return {
      ...item,
      lineKind: 'return' as const,
      quantity: 0,
      total: 0,
      originQuantity,
      quantityHint: originQuantity !== undefined ? `/ ${originQuantity}` : item.quantityHint
    };
  });

  return createPosDocument({
    id: params.id,
    code: params.code,
    kind: 'return',
    customer: params.customer,
    items,
    referenceDocumentId: params.sourceInvoice.id,
    staff: params.staff,
    staffId: params.staffId,
    createdAt: params.createdAt
  });
}

export function calculateDocumentTotals(
  document: Pick<
    PosDocumentState,
    | 'kind'
    | 'status'
    | 'items'
    | 'discount'
    | 'fee'
    | 'paidAmount'
    | 'receivedAmount'
    | 'orderDepositAmount'
    | 'customer'
    | 'allocationMode'
    | 'debtOffsetAmount'
    | 'originalDebtOffsetAmount'
    | 'refundAmount'
    | 'extraPaidAmount'
    | 'extraDebtAmount'
    | 'creditUsed'
    | 'amountDueAfterCredit'
    | 'useCredit'
    | 'changeAmount'
  >
): PosDocumentTotals {
  const lineCount = document.items.length;
  const totalQuantity = sumQty(document.items.map((item) => clampQuantity(item.quantity)));
  const returnValue =
    document.kind === 'return'
      ? roundMoney(
          document.items
            .filter((item) => item.lineKind !== 'exchange')
            .reduce((sum, item) => sum + calculateLineTotal(item), 0)
        )
      : 0;
  const exchangeValue =
    document.kind === 'return'
      ? roundMoney(
          document.items
            .filter((item) => item.lineKind === 'exchange')
            .reduce((sum, item) => sum + calculateLineTotal(item), 0)
        )
      : 0;
  const grossTotal =
    document.kind === 'return'
      ? roundMoney(returnValue - exchangeValue)
      : roundMoney(document.items.reduce((sum, item) => sum + getSignedLineTotal(document.kind, item), 0));
  const discountTotal = clampMoney(document.discount);
  const feeTotal = document.kind === 'return' ? clampMoney(document.fee) : 0;
  const netBase = roundMoney(document.kind === 'return' ? returnValue - discountTotal - feeTotal - exchangeValue : grossTotal - discountTotal);
  const netTotal = Math.max(0, netBase);
  const orderDepositAmount = document.kind === 'sales' ? Math.min(clampMoney(document.orderDepositAmount ?? 0), netTotal) : 0;
  const amountDueAfterDeposit = Math.max(0, netTotal - orderDepositAmount);
  const customerCredit = document.kind === 'sales' ? clampMoney(document.customer?.credit ?? 0) : 0;
  const isGuest = isGuestCustomer(document.customer);
  const useCredit = !isGuest && (document as any).useCredit !== false;
  const requestedCredit = (document as any).creditUsed !== undefined ? clampMoney((document as any).creditUsed) : customerCredit;
  const creditUsed = (document.kind === 'sales' && useCredit)
    ? Math.min(requestedCredit, customerCredit, amountDueAfterDeposit)
    : 0;
  const amountDueAfterCredit = document.kind === 'sales' ? Math.max(0, amountDueAfterDeposit - creditUsed) : amountDueAfterDeposit;
  const receivedAmount = clampMoney(document.receivedAmount ?? document.paidAmount);
  const paidAmount = Math.min(receivedAmount, document.kind === 'sales' ? amountDueAfterCredit : netTotal);

  const returnBalance = document.kind === 'return' ? netBase : 0;
  const grossExcess =
    document.kind === 'sales'
      ? Math.max(0, receivedAmount - amountDueAfterCredit)
      : document.kind === 'return' && returnBalance <= 0
        ? Math.max(0, receivedAmount - Math.abs(returnBalance))
        : 0;

  const defaultChange = isGuest ? grossExcess : 0;
  const userChange = document.changeAmount !== undefined ? clampMoney(document.changeAmount) : defaultChange;
  const changeAmount = isGuest
    ? grossExcess
    : Math.min(Math.max(0, userChange), grossExcess);
  const retainedExcess = isGuest ? 0 : Math.max(0, grossExcess - changeAmount);

  const customerDebt = clampMoney(document.customer?.debt ?? 0);
  const debtReduction = Math.min(retainedExcess, Math.max(0, customerDebt));

  const remainingAmount = document.kind === 'sales' ? Math.max(0, amountDueAfterCredit - paidAmount) : Math.max(0, amountDueAfterDeposit - paidAmount);
  const allocationMode = document.kind === 'return' ? document.allocationMode : undefined;
  const requestedDebtOffset = clampMoney(document.debtOffsetAmount ?? 0);
  const restorableCompletedOffset = document.status === 'completed'
    ? clampMoney((document as Partial<PosDocumentState>).originalDebtOffsetAmount ?? requestedDebtOffset)
    : 0;
  const maxDebtOffset = returnBalance > 0 ? Math.min(returnBalance, customerDebt + restorableCompletedOffset) : 0;

  let debtOffsetAmount = 0;
  let refundAmount = 0;
  let returnCreditDeposit = 0;

  if (document.kind === 'return' && returnBalance > 0) {
    if (isGuest) {
      if (
        document.refundAmount !== undefined &&
        document.allocationMode === undefined &&
        (document.status === 'completed' || document.extraPaidAmount !== undefined)
      ) {
        refundAmount = Math.min(returnBalance, clampMoney(document.refundAmount));
      } else {
        refundAmount = returnBalance;
      }
    } else if (allocationMode === 'refund') {
      debtOffsetAmount = 0;
      refundAmount = returnBalance;
    } else if (allocationMode === 'debt_offset') {
      debtOffsetAmount = maxDebtOffset;
      refundAmount = Math.max(0, returnBalance - debtOffsetAmount);
    } else if (allocationMode === 'split') {
      debtOffsetAmount = Math.min(maxDebtOffset, requestedDebtOffset);
      refundAmount = Math.max(0, returnBalance - debtOffsetAmount);
    } else if (document.refundAmount !== undefined) {
      refundAmount = Math.min(returnBalance, clampMoney(document.refundAmount));
      const retained = Math.max(0, returnBalance - refundAmount);
      debtOffsetAmount = Math.min(maxDebtOffset, retained);
      returnCreditDeposit = Math.max(0, retained - debtOffsetAmount);
    } else {
      debtOffsetAmount = maxDebtOffset;
      refundAmount = Math.max(0, returnBalance - debtOffsetAmount);
    }
  }

  const creditDeposit = document.kind === 'return' && returnBalance > 0
    ? returnCreditDeposit
    : Math.max(0, retainedExcess - debtReduction);
  const extraDue = document.kind === 'return' && returnBalance < 0 ? Math.abs(returnBalance) : 0;
  const extraPaidAmount =
    document.kind === 'return' && document.status === 'completed' && document.extraPaidAmount !== undefined
      ? clampMoney(document.extraPaidAmount)
      : document.kind === 'return'
        ? Math.min(receivedAmount, extraDue)
        : 0;
  const extraDebtAmount =
    document.kind === 'return' && document.status === 'completed' && document.extraDebtAmount !== undefined
      ? clampMoney(document.extraDebtAmount)
      : document.kind === 'return'
        ? Math.max(0, extraDue - extraPaidAmount)
        : 0;

  return {
    lineCount,
    totalQuantity,
    grossTotal,
    returnValue,
    exchangeValue,
    discountTotal,
    feeTotal,
    netTotal,
    orderDepositAmount,
    creditUsed,
    amountDueAfterCredit,
    receivedAmount,
    paidAmount,
    changeAmount,
    grossExcess,
    retainedExcess,
    debtReduction,
    creditDeposit,
    remainingAmount,
    returnBalance,
    debtOffsetAmount,
    ...(document.status === 'completed' ? { restorableDebtOffsetAmount: restorableCompletedOffset } : {}),
    refundAmount,
    extraPaidAmount,
    extraDebtAmount
  };
}

export function calculateCustomerRevenueContribution(
  document: Pick<PosDocumentState, 'kind' | 'status' | 'items' | 'discount' | 'fee' | 'paidAmount' | 'receivedAmount' | 'customer'> &
    Partial<Pick<PosDocumentState, 'allocationMode' | 'debtOffsetAmount' | 'refundAmount' | 'extraPaidAmount' | 'extraDebtAmount' | 'creditUsed' | 'amountDueAfterCredit' | 'useCredit' | 'changeAmount' | 'orderDepositAmount'>>
): { sales: number; returns: number; netRevenue: number } {
  const totals = calculateDocumentTotals(document);
  const sales = document.kind === 'sales' ? totals.netTotal : totals.exchangeValue ?? 0;
  const returns = document.kind === 'return'
    ? Math.max(0, (totals.returnValue ?? 0) - totals.discountTotal - totals.feeTotal)
    : 0;

  return {
    sales,
    returns,
    netRevenue: sales - returns
  };
}

export function calculateCustomerNetRevenueById(
  documents: PosDocumentState[]
): Record<string, number> {
  const revenueByCustomerId: Record<string, number> = {};

  documents
    .filter((document) => document.status === 'completed' && !document.adjustedById)
    .forEach((document) => {
      const customerId = document.customer?.id;
      if (!customerId) return;
      const contribution = calculateCustomerRevenueContribution(document);
      revenueByCustomerId[customerId] = (revenueByCustomerId[customerId] ?? 0) + contribution.netRevenue;
    });

  Object.keys(revenueByCustomerId).forEach((customerId) => {
    revenueByCustomerId[customerId] = Math.max(0, revenueByCustomerId[customerId]);
  });

  return revenueByCustomerId;
}

export function duplicateLineWithinSlot(document: PosDocumentState, lineId: string, nextId = `${lineId}-copy-${Date.now()}`): PosDocumentState {
  assertDocumentIsEditable(document);

  const sourceIndex = document.items.findIndex((item) => item.id === lineId);
  if (sourceIndex < 0) {
    return document;
  }

  const sourceItem = document.items[sourceIndex];
  const duplicate: PosLineItem = {
    ...sourceItem,
    id: nextId,
    note: '',
    baseLineId: sourceItem.baseLineId ?? sourceItem.id
  };

  const items = [...document.items];
  items.splice(sourceIndex + 1, 0, duplicate);

  return {
    ...document,
    items: recalculateLineItems(items)
  };
}

export function updateLineQuantity(document: PosDocumentState, lineId: string, quantity: number): PosDocumentState {
  assertDocumentIsEditable(document);

  const items = document.items.map((item) => {
    if (item.id !== lineId) {
      return item;
    }

    const nextQuantity = clampQuantity(quantity);
    if (document.kind === 'return' && item.originQuantity !== undefined && nextQuantity > roundQuantity(item.originQuantity)) {
      throw new Error('RETURN_QUANTITY_EXCEEDS_ORIGIN');
    }

    return {
      ...item,
      quantity: nextQuantity
    };
  });

  return {
    ...document,
    items: recalculateLineItems(items)
  };
}

export function updateLinePrice(document: PosDocumentState, lineId: string, price: number): PosDocumentState {
  assertDocumentIsEditable(document);

  return {
    ...document,
    items: recalculateLineItems(
      document.items.map((item) =>
        item.id === lineId ? { ...item, basePrice: clampMoney(price), price: clampMoney(price), discountType: 'amount', discountValue: 0 } : item
      )
    )
  };
}

export function updateLineUnit(document: PosDocumentState, lineId: string, unitId: string): PosDocumentState {
  assertDocumentIsEditable(document);

  return {
    ...document,
    items: recalculateLineItems(
      document.items.map((item) => {
        if (item.id !== lineId) {
          return item;
        }

        const unit = item.unitOptions?.find((option) => option.id === unitId);
        if (!unit) {
          return item;
        }

        const nextPrice = unit.price && unit.price > 0 ? unit.price : item.basePrice ?? item.price;

        return {
          ...item,
          unitId: unit.id,
          unit: unit.name,
          unitConversionRate: unit.conversionRate,
          basePrice: nextPrice,
          price: nextPrice,
          discountType: 'amount',
          discountValue: 0
        };
      })
    )
  };
}

export function updateLinePriceBook(document: PosDocumentState, lineId: string, priceBookId: string): PosDocumentState {
  assertDocumentIsEditable(document);

  return {
    ...document,
    items: recalculateLineItems(
      document.items.map((item) => {
        if (item.id !== lineId) {
          return item;
        }

        const priceBook = item.priceBookOptions?.find((option) => option.id === priceBookId);
        if (!priceBook) {
          return item;
        }

        return {
          ...item,
          priceBookId: priceBook.id,
          basePrice: priceBook.price,
          price: priceBook.price,
          discountType: 'amount',
          discountValue: 0
        };
      })
    )
  };
}

export function applyPriceBookToDocument(document: PosDocumentState, priceBookId: string): PosDocumentState {
  assertDocumentIsEditable(document);

  return {
    ...document,
    items: recalculateLineItems(
      document.items.map((item) => {
        const priceBook = item.priceBookOptions?.find((option) => option.id === priceBookId);
        if (!priceBook) {
          return item;
        }

        return {
          ...item,
          priceBookId: priceBook.id,
          basePrice: priceBook.price,
          price: priceBook.price,
          discountType: 'amount',
          discountValue: 0
        };
      })
    )
  };
}

export function updateLinePricing(
  document: PosDocumentState,
  lineId: string,
  pricing: {
    basePrice?: number;
    salePrice?: number;
    discountType?: LineDiscountType;
    discountValue?: number;
  }
): PosDocumentState {
  assertDocumentIsEditable(document);

  const items = document.items.map((item) => {
    if (item.id !== lineId) {
      return item;
    }

    const basePrice = clampMoney(pricing.basePrice ?? item.basePrice ?? item.price);
    const discountType = pricing.discountType ?? item.discountType ?? 'amount';

    let discountValue = pricing.discountValue;
    if (pricing.salePrice !== undefined && (pricing.discountValue === undefined || pricing.discountValue === null)) {
      const salePrice = clampMoney(pricing.salePrice);
      discountValue =
        discountType === 'percent'
          ? basePrice === 0
            ? 0
            : ((Math.max(0, basePrice - salePrice) / basePrice) * 100)
          : Math.max(0, basePrice - salePrice);
    }

    return {
      ...item,
      basePrice,
      discountType,
      discountValue: discountType === 'percent' ? clampPercent(discountValue ?? item.discountValue ?? 0) : clampMoney(discountValue ?? item.discountValue ?? 0)
    };
  });

  return {
    ...document,
    items: recalculateLineItems(items)
  };
}

export function getLineDiscountSummary(item: Pick<LineItem, 'price' | 'basePrice' | 'discountType' | 'discountValue'>): string {
  const discountAmount = calculateLineDiscountAmount(item);
  if (discountAmount <= 0) {
    return '';
  }

  if (item.discountType === 'percent') {
    const percent = clampPercent(item.discountValue ?? 0);
    if (percent > 0) {
      return `-${formatQty(percent, { useDot: true })}%`;
    }
  }

  return `-${discountAmount.toLocaleString('vi-VN')}`;
}

export function updateLineNote(document: PosDocumentState, lineId: string, note: string): PosDocumentState {
  assertDocumentIsEditable(document);

  return {
    ...document,
    items: recalculateLineItems(document.items.map((item) => (item.id === lineId ? { ...item, note } : item)))
  };
}

export function removeLine(document: PosDocumentState, lineId: string): PosDocumentState {
  assertDocumentIsEditable(document);

  return {
    ...document,
    items: recalculateLineItems(document.items.filter((item) => item.id !== lineId))
  };
}

export function assignCustomerToDocument(document: PosDocumentState, customer: Customer): PosDocumentState {
  assertDocumentIsEditable(document);

  if (document.kind === 'return' && isGuestCustomer(customer)) {
    return {
      ...document,
      customer,
      allocationMode: 'refund',
      debtOffsetAmount: 0,
      refundAmount: undefined,
      paymentMethod: document.paymentMethod === 'debt' ? 'cash' : document.paymentMethod
    };
  }

  return {
    ...document,
    customer
  };
}

export function setDocumentDiscount(document: PosDocumentState, discount: number): PosDocumentState {
  assertDocumentIsEditable(document);

  return {
    ...document,
    discount: clampMoney(discount)
  };
}

export function setDocumentFee(document: PosDocumentState, fee: number): PosDocumentState {
  assertDocumentIsEditable(document);

  return {
    ...document,
    fee: clampMoney(fee)
  };
}

export function setPaymentMethod(document: PosDocumentState, paymentMethod: PaymentMethod): PosDocumentState {
  assertDocumentIsEditable(document);

  return {
    ...document,
    paymentMethod
  };
}

export function setPaidAmount(document: PosDocumentState, paidAmount: number): PosDocumentState {
  assertDocumentIsEditable(document);
  const receivedAmount = clampMoney(paidAmount);

  return {
    ...document,
    receivedAmount,
    paidAmount: receivedAmount
  };
}

export function setDocumentUseCredit(document: PosDocumentState, useCredit: boolean): PosDocumentState {
  assertDocumentIsEditable(document);
  return {
    ...document,
    useCredit: Boolean(useCredit)
  };
}

export function setDocumentCreditUsed(document: PosDocumentState, creditUsed: number): PosDocumentState {
  assertDocumentIsEditable(document);
  return {
    ...document,
    creditUsed: clampMoney(creditUsed)
  };
}

export function setDocumentChangeAmount(document: PosDocumentState, changeAmount: number | undefined): PosDocumentState {
  assertDocumentIsEditable(document);
  return {
    ...document,
    changeAmount: changeAmount !== undefined ? Math.max(0, clampMoney(changeAmount)) : undefined
  };
}

export function validateDraftForCompletion(document: PosDocumentState): PosValidationResult {
  const errors: string[] = [];

  if (document.status === 'completed') {
    errors.push('DOCUMENT_ALREADY_COMPLETED');
  }

  if (document.items.length === 0) {
    errors.push('DOCUMENT_ITEMS_REQUIRED');
  }

  const hasPositiveQuantity = document.items.some((item) => clampQuantity(item.quantity) > 0);
  if (!hasPositiveQuantity) {
    errors.push('DOCUMENT_POSITIVE_QUANTITY_REQUIRED');
  }

  if (document.kind === 'return') {
    document.items.filter((item) => item.lineKind !== 'exchange').forEach((item) => {
      if (item.originQuantity !== undefined && clampQuantity(item.quantity) > roundQuantity(item.originQuantity)) {
        errors.push('RETURN_QUANTITY_EXCEEDS_ORIGIN');
      }
    });
  }

  return {
    ok: errors.length === 0,
    errors
  };
}

export function completeDocument(document: PosDocumentState, completedAt = new Date().toISOString()): PosDocumentState {
  const validation = validateDraftForCompletion(document);

  if (!validation.ok) {
    throw new Error(validation.errors.join(','));
  }

  const totals = calculateDocumentTotals(document);
  return {
    ...document,
    status: 'completed',
    completedAt,
    creditUsed: totals.creditUsed,
    amountDueAfterCredit: totals.amountDueAfterCredit,
    paidAmount: totals.paidAmount,
    changeAmount: totals.changeAmount,
    debtAmount: totals.remainingAmount,
    items: recalculateLineItems(document.items)
  };
}

export const CONFIRM_EDIT_INVOICE_WITH_COMPLETED_RETURN_MESSAGE =
  'Hóa đơn đã có phiếu trả hàng. Để thực hiện thao tác này, hệ thống sẽ hoàn tác các phiếu trả hàng liên quan. Lịch sử phiếu trả hàng vẫn được lưu.\n\nBạn có chắc chắn muốn tiếp tục?';

export const CONFIRM_ADJUST_COMPLETED_RETURN_MESSAGE =
  'Điều chỉnh phiếu trả hàng đã hoàn tất sẽ tạo một phiên bản điều chỉnh mới. Khi lưu, hệ thống sẽ đảo tác động tồn kho, công nợ và tiền của phiên bản hiện tại rồi áp dụng phiên bản mới. Phiếu gốc vẫn được giữ trong lịch sử.\n\nBạn có chắc chắn muốn tiếp tục?';

export function promptConfirmCompletedReturnReversal(): boolean {
  if (typeof window === 'undefined' || typeof window.confirm !== 'function') {
    return true;
  }
  return window.confirm(CONFIRM_EDIT_INVOICE_WITH_COMPLETED_RETURN_MESSAGE);
}

export function promptConfirmCompletedReturnAdjustment(): boolean {
  if (typeof window === 'undefined' || typeof window.confirm !== 'function') {
    return true;
  }
  return window.confirm(CONFIRM_ADJUST_COMPLETED_RETURN_MESSAGE);
}

export function isInvoiceWithCompletedReturn(
  invoice: any,
  ledgerEntries?: Array<{ entryKind?: string; status?: string; referenceDocumentId?: string }>
): boolean {
  if (!invoice) return false;
  if (invoice.hasCompletedReturn === true) return true;

  if (Array.isArray(ledgerEntries)) {
    const invId = invoice.id;
    const invCode = invoice.code;
    return ledgerEntries.some(
      (entry) =>
        entry.entryKind === 'return' &&
        entry.status === 'completed' &&
        entry.referenceDocumentId &&
        (entry.referenceDocumentId === invId || Boolean(invCode && entry.referenceDocumentId === invCode))
    );
  }

  return Boolean(invoice.hasCompletedReturn);
}

/**
 * Shared guard for editing sales invoices.
 * If the invoice has completed returns and hasn't been confirmed yet, prompts the user.
 * If confirmed, executes onProceed with confirmedReturnReversal: true.
 * If cancelled, returns undefined (noop).
 */
export function executeWithReturnReversalGuard<T>(
  invoice: any,
  onProceed: (confirmedInvoice: any) => T,
  ledgerEntries?: any[]
): T | boolean | undefined | Promise<boolean> {
  const hasReturn = isInvoiceWithCompletedReturn(invoice, ledgerEntries);
  const confirmedInvoice = (hasReturn || invoice?.confirmedReturnReversal)
    ? { ...invoice, confirmedReturnReversal: true }
    : invoice;

  if (hasReturn && !invoice?.confirmedReturnReversal) {
    let syncResult: T | undefined;
    const outcome = confirmActionWithCallback(
      {
        title: 'Xác nhận sửa hóa đơn có trả hàng',
        message: CONFIRM_EDIT_INVOICE_WITH_COMPLETED_RETURN_MESSAGE,
        confirmLabel: 'Tiếp tục',
        cancelLabel: 'Hủy',
        tone: 'warning'
      },
      async () => {
        syncResult = await onProceed(confirmedInvoice);
      }
    );
    if (typeof outcome === 'boolean') {
      return outcome ? syncResult : false;
    }
    return outcome;
  }

  return onProceed(confirmedInvoice);
}
