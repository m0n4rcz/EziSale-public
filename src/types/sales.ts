export type PosDocumentKind = 'sales' | 'return' | 'order';
export type ReturnAllocationMode = 'refund' | 'debt_offset' | 'split' | 'auto';
export type ScreenMode = PosDocumentKind;
export type DocumentStatus = 'draft' | 'completed' | 'cancelled';
export type PaymentMethod = 'cash' | 'bank' | 'card' | 'debt';
export type LineDiscountType = 'amount' | 'percent';

export type CustomerPanelTab = 'info' | 'shipping' | 'history' | 'debt';

export type InvoiceTab = {
  id: string;
  label: string;
  kind: ScreenMode;
  documentId?: string;
  isReadOnly?: boolean;
  hasItems?: boolean;
  itemCount?: number;
};

export type LineItem = {
  id: string;
  index: number;
  code: string;
  name: string;
  unit: string;
  quantity: number;
  price: number;
  total: number;
  basePrice?: number;
  discountType?: LineDiscountType;
  discountValue?: number;
  subtitle?: string;
  quantityHint?: string;
  note?: string;
  productId?: string;
  baseLineId?: string;
  originQuantity?: number;
  productType?: Product['productType'];
  stockOnHand?: number;
  stockWarning?: string;
  unitId?: string;
  unitConversionRate?: number;
  unitOptions?: ProductUnit[];
  priceBookId?: string;
  priceBookOptions?: ProductPriceBook[];
  comboItems?: ProductComboItem[];
  lineKind?: 'return' | 'exchange';
  costPriceAtSale?: number;
  systemQuantity?: number;
  inventoryMovementVersion?: number;
  countedQuantity?: number;
  deltaQuantity?: number;
  deltaValue?: number;
  isCounted?: boolean;
  warehouseCode?: string;
};

export type PosLineItem = LineItem;

export type Customer = {
  avatar?: string;
  group?: string;
  id: string;
  code: string;
  name: string;
  debt: number;
  credit?: number;
  netBalance?: number;
  creator: string;
  createdAt: string;
  phone?: string;
  email?: string;
  address?: string;
  note?: string;
  active?: boolean;
  invoiceCustomerType?: 'individual' | 'organization';
  identityNumber?: string;
  buyerName?: string;
  passportNumber?: string;
  taxCode?: string;
  invoiceEmail?: string;
  invoiceAddress?: string;
  invoicePhone?: string;
  province?: string;
  ward?: string;
  bankName?: string;
  bankAccount?: string;
};

export type Product = {
  id: string;
  code: string;
  name: string;
  productType?: 'goods' | 'service' | 'combo';
  barcode?: string;
  unit: string;
  basePrice: number;
  category: string;
  brand?: string;
  location?: string;
  description?: string;
  weight?: number;
  averageCost?: number;
  minStock?: number;
  maxStock?: number;
  active?: boolean;
  images?: string[];
  units?: ProductUnit[];
  priceBooks?: ProductPriceBook[];
  comboItems?: ProductComboItem[];
  stockOnHand: number;
};

export type ProductUnit = {
  id: string;
  name: string;
  conversionRate: number;
  barcode?: string;
  price?: number;
  isBase?: boolean;
};

export type ProductPriceBook = {
  id: string;
  name: string;
  price: number;
};

export type ProductComboItem = {
  productId: string;
  code?: string;
  name?: string;
  unit?: string;
  quantity: number;
};

export type ProductPayload = {
  code?: string;
  name: string;
  productType?: Product['productType'];
  barcode?: string;
  unit?: string;
  basePrice?: number;
  category?: string;
  brand?: string;
  location?: string;
  description?: string;
  weight?: number;
  minStock?: number;
  maxStock?: number;
  active?: boolean;
  images?: string[];
  units?: ProductUnit[];
  priceBooks?: ProductPriceBook[];
  comboItems?: ProductComboItem[];
  stockOnHand?: number;
};

export type Supplier = {
  id: string;
  code: string;
  name: string;
  debt?: number;
  createdAt?: string;
  phone?: string;
  email?: string;
  address?: string;
  note?: string;
  companyName?: string;
  taxCode?: string;
  active?: boolean;
  totalPurchases?: number;
};

export type ReturnInvoiceItem = {
  productId?: string;
  code?: string;
  name?: string;
  barcode?: string;
};

export type ReturnInvoice = {
  id: string;
  code: string;
  time: string;
  staff: string;
  customer: string;
  total: number;
  items?: ReturnInvoiceItem[];
  isFullyReturned?: boolean;
};

export type ReturnSourceInvoice = {
  id: string;
  code: string;
  customerId: string;
  items: PosLineItem[];
};

export type PosDocumentTotals = {
  lineCount: number;
  totalQuantity: number;
  grossTotal: number;
  returnValue?: number;
  exchangeValue?: number;
  discountTotal: number;
  feeTotal: number;
  netTotal: number;
  orderDepositAmount?: number;
  creditUsed?: number;
  amountDueAfterCredit?: number;
  receivedAmount?: number;
  paidAmount: number;
  changeAmount?: number;
  grossExcess?: number;
  retainedExcess?: number;
  debtReduction?: number;
  creditDeposit?: number;
  remainingAmount: number;
  returnBalance?: number;
  debtOffsetAmount?: number;
  restorableDebtOffsetAmount?: number;
  refundAmount?: number;
  extraPaidAmount?: number;
  extraDebtAmount?: number;
};

export type PosValidationResult = {
  ok: boolean;
  errors: string[];
};

export type PosDocumentState = {
  id: string;
  version?: number;
  code?: string;
  originalCode?: string;
  kind: PosDocumentKind;
  status: DocumentStatus;
  customer: Customer;
  staff?: string;
  staffId?: string;
  items: PosLineItem[];
  discount: number;
  fee: number;
  paymentMethod: PaymentMethod;
  receivedAmount?: number;
  paidAmount: number;
  changeAmount?: number;
  grossExcess?: number;
  retainedExcess?: number;
  debtReduction?: number;
  creditDeposit?: number;
  creditUsed?: number;
  amountDueAfterCredit?: number;
  useCredit?: boolean;
  debtAmount?: number;
  returnValue?: number;
  exchangeValue?: number;
  returnBalance?: number;
  allocationMode?: ReturnAllocationMode;
  debtOffsetAmount?: number;
  originalDebtOffsetAmount?: number;
  refundAmount?: number;
  extraPaidAmount?: number;
  extraDebtAmount?: number;
  previousBalance?: number;
  previousDebt?: number;
  previousCredit?: number;
  previousNetBalance?: number;
  debtAfter?: number;
  creditAfter?: number;
  netBalanceAfter?: number;
  orderDepositAmount?: number;
  orderId?: string;
  revisionOfId?: string;
  adjustedById?: string;
  adjustmentReason?: string;
  adjustmentSummary?: {
    originalTotal?: number;
    revisedTotal?: number;
    totalDelta?: number;
    originalPaidAmount?: number;
    revisedPaidAmount?: number;
    paidDelta?: number;
    inventoryDeltaCount?: number;
};
  isHistorical?: boolean;
  invoiceDate?: string;
  createdAt?: string;
  creationClientToken?: string;
  creationRequestFingerprint?: string;
  creationRequestCreatedAt?: string;
  completedAt?: string;
  cancelledAt?: string;
  cancelNote?: string;
  referenceDocumentId?: string;
  referenceDocumentCode?: string;
  note?: string;
  hasCompletedReturn?: boolean;
  confirmedReturnReversal?: boolean;
  originalCreatedAt?: string;
  deliveryDate?: string;
  deliveryAddress?: string;
};

export type SalesInvoiceState = PosDocumentState;

export type PurchaseDocumentState = {
  id: string;
  code?: string;
  kind: 'purchase';
  status: DocumentStatus;
  supplier: Supplier;
  items: PosLineItem[];
  paidAmount?: number;
  paymentMethod?: PaymentMethod;
  invoiceDate?: string;
  createdAt?: string;
  completedAt?: string;
  note?: string;
  total?: number;
  remainingAmount?: number;
};

export type BusinessOrderState = {
  id: string;
  code: string;
  status: 'draft' | 'completed' | 'cancelled' | 'converted';
  customer: Customer;
  items: PosLineItem[];
  paidAmount: number;
  paymentMethod?: PaymentMethod;
  deliveryDate?: string;
  deliveryAddress?: string;
  invoiceDate?: string;
  createdAt?: string;
  completedAt?: string;
  note?: string;
  invoiceId?: string;
  depositHandling?: 'refund' | 'retain';
};

export type StaffMember = {
  id: string;
  code: string;
  name: string;
  phone?: string;
  department: string;
  status: 'active' | 'inactive';
  active?: boolean;
  role?: 'admin' | 'cashier' | string;
  pin?: string;
  createdAt?: string;
};

export type Warehouse = {
  code: string;
  name: string;
  active: boolean;
  isDefault?: boolean;
};

export type InventoryCheckState = {
  id: string;
  code: string;
  warehouseCode?: string;
  status: DocumentStatus;
  items: PosLineItem[];
  createdAt?: string;
  completedAt?: string;
  depositHandling?: 'refund' | 'retain';
  note?: string;
};

export type PurchaseReturnState = {
  id: string;
  code: string;
  kind: 'purchase-return';
  status: DocumentStatus;
  supplier: Supplier;
  supplierId?: string;
  supplierName?: string;
  items: PosLineItem[];
  purchaseDocumentId?: string;
  total?: number;
  createdAt?: string;
  completedAt?: string;
  paymentMethod?: PaymentMethod;
  note?: string;
};

export type CustomerLedgerEntry = {
  id: string;
  code: string;
  status: string;
  kind?: string;
  entryKind: PosDocumentKind;
  createdAt?: string;
  invoiceDate?: string;
  total: number;
  staff?: string;
  staffId?: string;
  hasCompletedReturn?: boolean;
  confirmedReturnReversal?: boolean;
};

export type CustomerDebtEntry = {
  id: string;
  customerId: string;
  documentId: string;
  documentCode: string;
  entryType:
    | 'sales_debt'
    | 'sales_payment'
    | 'return_reduction'
    | 'customer_refund'
    | 'debt_payment'
    | 'order_deposit'
    | 'order_deposit_retained'
    | 'sales_payment_refund'
    | 'cancel_reversal'
    | 'credit_deposit'
    | 'credit_offset'
    | 'credit_restore'
    | 'credit_refund';
  amount: number;
  direction: 'increase' | 'decrease';
  createdAt?: string;
  allocationAt?: string;
  updatedAt?: string;
  paymentMethod?: string;
  note?: string;
  idempotencyKey?: string;
  idempotencyFingerprint?: string;
};

export type CustomerDebtSummary = {
  customerId: string;
  receivableDebt: number;
  availableCredit?: number;
  refundableCredit: number;
  netBalance: number;
};

export type CustomerLedger = {
  customer: Customer;
  summary: {
    totalSales: number;
    totalReturns: number;
    outstandingDebt: number;
    netRevenue: number;
  };
  debtSummary?: CustomerDebtSummary | null;
  debtLedger?: CustomerDebtEntry[];
  history: CustomerLedgerEntry[];
};
