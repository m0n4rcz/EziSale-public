import { posDataset } from '../data/posDataset';
import { clearStoreCache, getHttpEtagEntry, setHttpEtagEntry } from './cache/posCache';
import { normalizeSearchText } from './text';
import {
  assignCustomerToDocument,
  calculateCustomerRevenueContribution,
  completeDocument as completeLocalDocument,
  createPosDocument as createLocalDocument,
  recalculateLineItems,
  roundQuantity
} from './pos';
import { multiplyQtyPrice, roundMoney, roundQty } from './precision';
import {
  formatOfficialDocumentCode,
  formatDraftDocumentCode,
  isTemporaryCode,
  formatAdjustedDocumentCode,
  deriveMaxOfficialSequence
} from './documentCode';
import type {
  BusinessOrderState,
  Customer,
  CustomerDebtEntry,
  CustomerDebtSummary,
  CustomerLedger,
  InventoryCheckState,
  PosDocumentState,
  Product,
  ProductPayload,
  PurchaseDocumentState,
  PurchaseReturnState,
  ReturnInvoice,
  StaffMember,
  Supplier,
  Warehouse
} from '../types/sales';
import type {
  PaymentBreakdownItem,
  DailyComparisonData,
  DailyTrendPoint,
  HourlyTrendPoint
} from './dashboardMetrics';
import type {
  AppNotification,
  BroadcastNotificationPayload,
  NotificationResponse
} from '../types/notification';

const API_BASE_URL = '';
const useLocalMock = import.meta.env.MODE === 'test';
const localMockNotifications: AppNotification[] = [];
const COMMON_INVENTORY_CHECK_CODE = 'KHO_CHUNG';

type PosDocumentSummary = {
  id: string;
  code?: string;
  kind: 'sales' | 'return';
  status: 'draft' | 'completed' | 'cancelled';
};

const defaultMockSuppliers: Supplier[] = [];

export type CashbookEntryDto = {
  id: string;
  code: string;
  createdAt?: string;
  partnerId?: string;
  partnerName: string;
  type: 'receipt' | 'payment';
  amount: number;
  balance: number;
  category?: string;
  paymentMethod?: string;
  sourceType?: string;
  sourceId?: string;
  note?: string;
};

export type CashbookEntryPayload = {
  type: 'receipt' | 'payment';
  amount: number;
  category?: string;
  partnerId?: string;
  partnerName?: string;
  paymentMethod?: string;
  note?: string;
};

export type ReportSummaryDto = {
  revenue: number;
  returnTotal: number;
  netRevenue: number;
  cashCollected: number;
  outstandingDebt: number;
  invoiceCount: number;
  returnCount: number;
  negativeStock: Array<{ productId: string; code: string; name: string; stockOnHand: number }>;
  topProducts: Array<{ code: string; name: string; quantity: number; total: number }>;
  customerDebts: Array<{ code: string; name: string; debt: number }>;
  endOfDay?: {
    receiptTotal: number;
    paymentTotal: number;
    cashBalance: number;
    salesCount: number;
    returnCount: number;
    orderDepositTotal: number;
    customerPaymentTotal: number;
    paymentBreakdown?: PaymentBreakdownItem[];
    dailyComparison?: DailyComparisonData;
    dailyTrend?: DailyTrendPoint[];
    hourlyTrend?: HourlyTrendPoint[];
  };
  salesReport?: {
    grossRevenue: number;
    discountTotal: number;
    returnTotal: number;
    returnDiscount: number;
    netRevenue: number;
    invoiceCount: number;
    averageInvoiceValue: number;
  };
  productsReport?: {
    topProducts: Array<{ code: string; name: string; quantity: number; total: number }>;
    returnedProducts: Array<{ code: string; name: string; quantity: number; total: number }>;
  };
  inventoryReport?: {
    totalQuantity: number;
    totalValue: number;
    negativeStockCount: number;
    belowMinStockCount: number;
    items: Array<{
      productId: string;
      code: string;
      name: string;
      stockOnHand: number;
      stockValue: number;
      averageCost: number;
      isNegativeStock: boolean;
      isBelowMinStock: boolean;
    }>;
  };
  financeReport?: {
    revenue: number;
    revenueDeductions: number;
    netRevenue: number;
    estimatedCostOfGoodsSold: number;
    grossProfit: number;
    operatingExpenses: number;
    netProfit: number;
    cashIn: number;
    cashOut: number;
    cashBalance: number;
  };
};

export type DashboardReportDto = {
  revenue: number;
  invoiceCount: number;
  newCustomerCount: number;
  returnTotal: number;
  recentRevenue: Array<{ label: string; value: number }>;
  topProducts: Array<{ code: string; name: string; quantity: number }>;
  negativeStock: Array<{ productId: string; code: string; name: string; stockOnHand: number }>;
  paymentBreakdown?: PaymentBreakdownItem[];
  dailyComparison?: DailyComparisonData;
  dailyTrend?: DailyTrendPoint[];
  hourlyTrend?: HourlyTrendPoint[];
};

export type SupplierLedger = {
  supplier: Supplier;
  summary: {
    totalPurchases: number;
    totalReturns: number;
    outstandingDebt: number;
  };
  debtLedger: Array<{
    id: string;
    supplierId: string;
    documentId: string;
    documentCode: string;
    entryType: string;
    amount: number;
    direction: 'increase' | 'decrease';
    createdAt?: string;
    note?: string;
  }>;
  history: Array<Record<string, unknown>>;
};

function mapDraftDocuments() {
  return posDataset.draftDocuments.map((document) =>
    createLocalDocument({
      id: document.id,
      code: document.code,
      kind: document.kind,
      status: document.status,
      customer: posDataset.customers.find((customer) => customer.id === document.customerId) ?? posDataset.customers[0],
      items: document.items.map((item) => ({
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
        productId: item.productId,
        baseLineId: item.baseLineId,
        originQuantity: item.originQuantity !== undefined ? roundQuantity(item.originQuantity) : undefined,
        quantityHint: item.originQuantity !== undefined ? `/ ${roundQuantity(item.originQuantity)}` : undefined
      })),
      discount: document.discount,
      fee: document.fee,
      paymentMethod: document.paymentMethod,
      paidAmount: document.paidAmount,
      referenceDocumentId: document.referenceDocumentId
    })
  );
}

function createMockState() {
  const suppliers = [...(((posDataset as unknown as { suppliers?: Supplier[] }).suppliers?.length ?? 0) > 0 ? (posDataset as unknown as { suppliers: Supplier[] }).suppliers : defaultMockSuppliers)];

  return {
    customers: [...posDataset.customers],
    products: [...posDataset.products],
  returnInvoices: posDataset.completedSalesInvoices.map<ReturnInvoice>((document) => ({
      id: document.id,
      code: document.code,
      time: document.createdAt,
      staff: document.staff,
      customer: posDataset.customers.find((customer) => customer.id === document.customerId)?.name ?? document.customerId,
      total: Math.max(0, Math.round(document.items.reduce((sum, item) => sum + Math.round(item.quantity * item.price), 0) - (document.discount ?? 0))),
      items: (document.items ?? []).map((item) => ({
        productId: item.productId,
        code: item.code,
        name: item.name,
        barcode: posDataset.products.find((p) => p.id === item.productId)?.barcode
      }))
    })),
    documents: new Map(mapDraftDocuments().map((document) => [document.id, document])),
    customerDebtEntries: [] as CustomerDebtEntry[],
    suppliers,
    supplierDebtEntries: [] as any[],
    cancelledCustomerPayments: [] as any[],
    paymentAuditLogs: [] as any[],
    purchaseDocuments: [...((posDataset as unknown as { purchaseDocuments?: PurchaseDocumentState[] }).purchaseDocuments ?? [])],
    purchaseReturns: [...((posDataset as unknown as { purchaseReturnOrders?: PurchaseReturnState[] }).purchaseReturnOrders ?? [])],
    businessOrders: [] as BusinessOrderState[],
    staff: [] as StaffMember[],
    warehouses: [{ code: COMMON_INVENTORY_CHECK_CODE, name: 'Kho chung', active: true, isDefault: true }] as Warehouse[],
    inventoryChecks: [] as InventoryCheckState[],
    cashbookEntries: [] as CashbookEntryDto[],
    documentSequence: 20,
    purchaseSequence: 200,
    purchaseReturnSequence: 0,
    businessOrderSequence: 0,
    staffSequence: 0,
    inventoryCheckSequence: 0,
    paymentSequence: 0,
    customerSequence: posDataset.customers.length,
    productSequence: posDataset.products.length,
    recentDraftCreations: new Map<string, { documentId: string; fingerprint: string; createdAt: number }>()
  };
}

let mockState = createMockState();

export function isTokenExpired(token: string): boolean {
  if (!token || typeof token !== 'string') return true;
  const trimmed = token.trim();
  const rawToken = trimmed.startsWith('Bearer ') ? trimmed.slice(7).trim() : trimmed;
  if (!rawToken || rawToken === 'false' || rawToken === 'null' || rawToken === 'undefined') {
    return true;
  }
  const parts = rawToken.split('.');
  if (parts.length !== 3) {
    // If not a standard 3-part JWT, in test mode allow non-expired mock tokens; in production treat as invalid
    return import.meta.env.MODE !== 'test';
  }
  try {
    const base64Url = parts[1];
    const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
    const jsonPayload = decodeURIComponent(
      atob(base64)
        .split('')
        .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join('')
    );
    const parsed = JSON.parse(jsonPayload);
    if (typeof parsed.exp === 'number') {
      // 5 seconds margin to guard against in-flight clock skew
      return parsed.exp * 1000 <= Date.now() + 5000;
    }
    return false;
  } catch {
    return true;
  }
}

export function clearAuthSession(): void {
  if (typeof window === 'undefined') return;

  // Capture active store code before clearing localStorage so we can wipe its IndexedDB cache too
  let activeStoreCode: string | null = null;
  try {
    const rawStore = localStorage.getItem('pos_store_info');
    if (rawStore) {
      const parsed = JSON.parse(rawStore);
      if (parsed?.code && typeof parsed.code === 'string') {
        activeStoreCode = parsed.code;
      }
    }
  } catch {
    // Ignore parse errors
  }

  localStorage.removeItem('pos_auth_token');
  localStorage.removeItem('pos_auth_user');
  localStorage.removeItem('pos_saved_username');
  localStorage.removeItem('pos_store_info');
  localStorage.removeItem('pos_active_staff_id');
  sessionStorage.removeItem('pos_session_state');
  sessionStorage.removeItem('pos_update_drafts');

  // Dynamically clear all tenant-scoped keys (supports CS01, CS02, CS03, ...)
  try {
    for (let i = localStorage.length - 1; i >= 0; i -= 1) {
      const key = localStorage.key(i);
      if (key && key.startsWith('pos_active_staff_id_')) {
        localStorage.removeItem(key);
      }
    }
    for (let i = sessionStorage.length - 1; i >= 0; i -= 1) {
      const key = sessionStorage.key(i);
      if (key && key.startsWith('pos_session_state_')) {
        sessionStorage.removeItem(key);
      }
    }
  } catch {
    // Ignore storage iteration failures
  }

  // Prevent cross-role credential/revenue leakage via IndexedDB on shared POS terminals
  if (activeStoreCode) {
    void clearStoreCache(activeStoreCode).catch(() => {});
  }
  inFlightGetJsonPromises.clear();
  recentNotificationsByScope.clear();
  try {
    sessionStorage.removeItem(TENANTS_SESSION_CACHE_KEY);
  } catch {}
}

const TENANTS_SESSION_CACHE_KEY = 'ezisale_tenants_cache_v1';
const TENANTS_SESSION_CACHE_TTL_MS = 5 * 60 * 1000;
const inFlightGetJsonPromises = new Map<string, Promise<unknown>>();
const recentNotificationsByScope = new Map<string, { expiresAt: number; data: NotificationResponse }>();

function getAuthIdentityScope(): string {
  if (typeof window === 'undefined') return 'anonymous';
  try {
    const raw = localStorage.getItem('pos_auth_user');
    if (!raw) return 'anonymous';
    const parsed = JSON.parse(raw);
    return `${parsed?.role || 'anonymous'}:${parsed?.id || parsed?.username || ''}`;
  } catch {
    return 'anonymous';
  }
}

export function getValidAuthToken(): string | null {
  if (typeof window === 'undefined') return null;
  const token = localStorage.getItem('pos_auth_token');
  if (!token || token === 'false' || token === 'null' || token === 'undefined') {
    return null;
  }
  if (import.meta.env.MODE === 'test') {
    // In test environment, allow mock tokens; if it is a real JWT, respect expiration
    if (token.split('.').length === 3 && isTokenExpired(token)) {
      clearAuthSession();
      return null;
    }
    return token;
  }
  if (isTokenExpired(token)) {
    clearAuthSession();
    return null;
  }
  return token;
}

const DEFAULT_API_TIMEOUT_MS = 20_000;
const DOWNLOAD_API_TIMEOUT_MS = 60_000;
const NETWORK_CONNECTION_ERROR_MESSAGE =
  'Không thể kết nối đến máy chủ POS. Vui lòng kiểm tra kết nối mạng và thử lại.';

function notifyUnauthorizedSession(path: string, status: number): void {
  if (status !== 401 || typeof window === 'undefined') return;
  const isLoginPath = path === '/api/auth/login' || path.startsWith('/api/auth/login?');
  if (!isLoginPath) {
    clearAuthSession();
    window.dispatchEvent(new CustomEvent('auth_change', { detail: { reason: 'session_expired' } }));
  }
}

async function fetchWithTimeout(
  url: string,
  init?: RequestInit,
  timeoutMs: number = DEFAULT_API_TIMEOUT_MS
): Promise<Response> {
  if (typeof AbortController === 'undefined' || timeoutMs <= 0) {
    return fetch(url, init);
  }
  const controller = new AbortController();
  const callerSignal = init?.signal;
  if (callerSignal?.aborted) {
    controller.abort(callerSignal.reason);
  } else if (callerSignal) {
    callerSignal.addEventListener('abort', () => controller.abort(callerSignal.reason), { once: true });
  }
  const timer = setTimeout(() => {
    controller.abort(new DOMException('Request timeout', 'TimeoutError'));
  }, timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const method = (init?.method || 'GET').toUpperCase();
  const isGet = method === 'GET';
  const token = getValidAuthToken();
  const defaultStoreCode = typeof window !== 'undefined' ? (localStorage.getItem('pos_store_code') || 'CS01') : 'CS01';
  const headers = new Headers(init?.headers);
  if (!isGet && method !== 'HEAD' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (!headers.has('x-store-code')) {
    headers.set('x-store-code', defaultStoreCode);
  }

  const effectiveStoreCode = (headers.get('x-store-code') || defaultStoreCode).toUpperCase();
  const scopeKey = `${effectiveStoreCode}:${getAuthIdentityScope()}:${path}`;

  const executeRequest = async (): Promise<T> => {
    const canUseEtagCache = isGet && !useLocalMock && !headers.has('If-None-Match');
    const cachedEtagEntry = canUseEtagCache
      ? await getHttpEtagEntry<T>(effectiveStoreCode, scopeKey)
      : null;
    if (cachedEtagEntry?.etag) {
      headers.set('If-None-Match', cachedEtagEntry.etag);
    }

    let response: Response;
    try {
      response = await fetchWithTimeout(`${API_BASE_URL}${path}`, {
        ...init,
        method,
        headers
      });
    } catch (err) {
      if (err instanceof DOMException && (err.name === 'AbortError' || err.name === 'TimeoutError') && !init?.signal?.aborted) {
        throw new Error('Kết nối máy chủ quá thời gian chờ. Vui lòng thử lại.');
      }
      // Retry once after 350ms in case local backend or proxy is momentarily cycling
      await new Promise((resolve) => setTimeout(resolve, 350));
      try {
        response = await fetchWithTimeout(`${API_BASE_URL}${path}`, {
          ...init,
          method,
          headers
        });
      } catch (retryErr) {
        if (retryErr instanceof DOMException && (retryErr.name === 'AbortError' || retryErr.name === 'TimeoutError')) {
          throw new Error('Kết nối máy chủ quá thời gian chờ. Vui lòng thử lại.');
        }
        throw new Error(NETWORK_CONNECTION_ERROR_MESSAGE);
      }
    }

    if (response.status === 304) {
      if (cachedEtagEntry) {
        return cachedEtagEntry.data;
      }
      // Unexpected 304 without cached payload: retry cleanly without If-None-Match
      headers.delete('If-None-Match');
      response = await fetchWithTimeout(`${API_BASE_URL}${path}`, {
        ...init,
        method,
        headers
      });
    }

    if (!response.ok) {
      notifyUnauthorizedSession(path, response.status);
      const payload = await response.json().catch(() => null);
      const error = new Error(payload?.message ?? `Request failed for ${path}`);
      // @ts-expect-error runtime metadata for UI handling
      error.payload = payload;
      // @ts-expect-error runtime metadata for UI handling
      error.status = response.status;
      throw error;
    }

    try {
      const data = (await response.json()) as T;
      if (isGet && !useLocalMock) {
        const responseEtag = response.headers?.get?.('etag');
        if (responseEtag) {
          void setHttpEtagEntry(effectiveStoreCode, scopeKey, responseEtag, data);
        }
      }
      return data;
    } catch {
      throw new Error('Phản hồi từ máy chủ không đúng định dạng dữ liệu.');
    }
  };

  if (isGet && !init?.signal) {
    const existing = inFlightGetJsonPromises.get(scopeKey);
    if (existing) {
      return existing as Promise<T>;
    }
    const promise = executeRequest().finally(() => {
      if (inFlightGetJsonPromises.get(scopeKey) === promise) {
        inFlightGetJsonPromises.delete(scopeKey);
      }
    });
    inFlightGetJsonPromises.set(scopeKey, promise);
    return promise;
  }

  return executeRequest();
}

export type PosBootstrapTier1Payload = {
  ok: boolean;
  tier: '1';
  storeCode: string;
  documents: PosDocumentState[];
  customers: Customer[];
  products: Product[];
  staff: StaffMember[];
  templates: Record<string, any>;
};

export type PosBootstrapTier2Payload = {
  ok: boolean;
  tier: '2';
  storeCode: string;
  returnInvoices: ReturnInvoice[];
  warehouses: Warehouse[];
  businessOrders: BusinessOrderState[];
  suppliers?: Supplier[];
  inventoryChecks?: InventoryCheckState[];
  purchaseReturns?: PurchaseReturnState[];
  purchaseDocuments?: PurchaseDocumentState[];
  cashbookEntries?: CashbookEntryDto[];
  dashboardSummary?: any;
  reportSummary?: ReportSummaryDto;
};

export async function fetchPosBootstrapTier1(): Promise<PosBootstrapTier1Payload> {
  return requestJson<PosBootstrapTier1Payload>('/api/pos/bootstrap?tier=1');
}

export async function fetchPosBootstrapTier2(): Promise<PosBootstrapTier2Payload> {
  return requestJson<PosBootstrapTier2Payload>('/api/pos/bootstrap?tier=2');
}

function buildAbsoluteApiUrl(path: string) {
  return `${API_BASE_URL}${path}`;
}

function getFilenameFromContentDisposition(contentDisposition: string | null, fallback: string) {
  const filenameStar = contentDisposition?.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  if (filenameStar) {
    return decodeURIComponent(filenameStar);
  }

  const filename = contentDisposition?.match(/filename="?([^";]+)"?/i)?.[1];
  return filename || fallback;
}

async function downloadFile(path: string, fallbackFilename: string, init?: RequestInit): Promise<void> {
  let response: Response;
  const token = getValidAuthToken();
  const storeCode = typeof window !== 'undefined' ? (localStorage.getItem('pos_store_code') || 'CS01') : 'CS01';
  const headers = new Headers(init?.headers);
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (!headers.has('x-store-code')) {
    headers.set('x-store-code', storeCode);
  }

  try {
    response = await fetchWithTimeout(`${API_BASE_URL}${path}`, {
      ...init,
      headers
    }, DOWNLOAD_API_TIMEOUT_MS);
  } catch {
    // Retry once after 350ms in case local backend or proxy is momentarily cycling
    await new Promise((resolve) => setTimeout(resolve, 350));
    try {
      response = await fetchWithTimeout(`${API_BASE_URL}${path}`, {
        ...init,
        headers
      }, DOWNLOAD_API_TIMEOUT_MS);
    } catch {
      throw new Error(NETWORK_CONNECTION_ERROR_MESSAGE);
    }
  }

  if (!response.ok) {
    notifyUnauthorizedSession(path, response.status);
    const payload = await response.json().catch(() => null);
    throw new Error(payload?.message ?? `Request failed for ${path}`);
  }

  const blob = await response.blob();
  const filename = getFilenameFromContentDisposition(response.headers.get('Content-Disposition'), fallbackFilename);
  const url = window.URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.URL.revokeObjectURL(url);
}

function getMockDocuments(): PosDocumentState[] {
  return Array.from(mockState.documents.values());
}

function parseMockTimestamp(value?: string): number {
  if (!value) {
    return 0;
  }

  const normalized = value.includes('T') ? value : value.replace(' ', 'T');
  const timestamp = Date.parse(normalized);
  return Number.isNaN(timestamp) ? 0 : timestamp;
}

function sortByCreatedAtAsc<T extends { createdAt?: string }>(items: T[]): T[] {
  return [...items].sort((left, right) => parseMockTimestamp(left.createdAt) - parseMockTimestamp(right.createdAt));
}

function calculateMockDocumentNet(document: { items: Array<{ quantity: number; price: number }>; discount?: number; fee?: number }) {
  const gross = document.items.reduce((sum, item) => sum + Math.round(Math.max(0, item.quantity) * Math.max(0, item.price)), 0);
  return Math.max(0, Math.round(gross - Math.max(0, document.discount ?? 0) - Math.max(0, document.fee ?? 0)));
}

function buildMockCustomerDebt(customerId: string): { summary: CustomerDebtSummary; ledger: CustomerDebtEntry[] } {
  const seededSales = posDataset.completedSalesInvoices
    .filter((document) => document.customerId === customerId)
    .map((document) => ({
      id: document.id,
      code: document.code,
      kind: 'sales' as const,
      createdAt: document.completedAt ?? document.createdAt,
      total: calculateMockDocumentNet(document),
      paidAmount: Math.max(0, document.paidAmount ?? 0)
    }));

  const runtimeCompleted = getMockDocuments()
    .filter((document) => document.customer.id === customerId && document.status === 'completed')
    .map((document) => ({
      id: document.id,
      code: document.code ?? document.id,
      kind: document.kind,
      createdAt: document.completedAt ?? document.createdAt,
      total: calculateMockDocumentNet(document),
      paidAmount: Math.max(0, document.paidAmount ?? 0)
    }));

  const ledger: CustomerDebtEntry[] = [];
  let receivableDebt = 0;
  let refundableCredit = 0;

  sortByCreatedAtAsc([...seededSales, ...runtimeCompleted]).forEach((document) => {
    if (document.kind === 'sales') {
      if (document.paidAmount > 0) {
        ledger.push({
          id: `${document.id}-sales-payment`,
          customerId,
          documentId: document.id,
          documentCode: document.code,
          entryType: 'sales_payment',
          amount: Math.min(document.paidAmount, document.total),
          direction: 'decrease',
          createdAt: document.createdAt,
          note: 'Thanh toán ngay trên hóa đơn bán'
        });
      }

      const remaining = Math.max(0, document.total - document.paidAmount);
      if (remaining > 0) {
        receivableDebt += remaining;
        ledger.push({
          id: `${document.id}-sales-debt`,
          customerId,
          documentId: document.id,
          documentCode: document.code,
          entryType: 'sales_debt',
          amount: remaining,
          direction: 'increase',
          createdAt: document.createdAt,
          note: 'Công nợ phát sinh từ hóa đơn bán'
        });
      }

      return;
    }

    const reducibleDebt = Math.min(receivableDebt, document.total);
    if (reducibleDebt > 0) {
      receivableDebt -= reducibleDebt;
      ledger.push({
        id: `${document.id}-return-reduction`,
        customerId,
        documentId: document.id,
        documentCode: document.code,
        entryType: 'return_reduction',
        amount: reducibleDebt,
        direction: 'decrease',
        createdAt: document.createdAt,
        note: 'Giảm công nợ từ chứng từ trả hàng'
      });
    }

    const refund = Math.max(0, document.total - reducibleDebt);
    if (refund > 0) {
      refundableCredit += refund;
      ledger.push({
        id: `${document.id}-customer-refund`,
        customerId,
        documentId: document.id,
        documentCode: document.code,
        entryType: 'customer_refund',
        amount: refund,
        direction: 'increase',
        createdAt: document.createdAt,
        note: 'Số tiền cần trả lại khách'
      });
    }
  });

  // Add mock debt payments (this would normally come from a persistence layer in mock)
  mockState.customerDebtEntries
    .filter((entry) => entry.customerId === customerId)
    .forEach((entry) => {
      if (entry.entryType === 'debt_payment') {
        receivableDebt = Math.max(0, receivableDebt - entry.amount);
      }
      ledger.push(entry);
    });
  
  return {
    summary: {
      customerId,
      receivableDebt,
      availableCredit: 0,
      refundableCredit,
      netBalance: receivableDebt - refundableCredit
    },
    ledger: ledger.sort((left, right) => parseMockTimestamp(right.createdAt) - parseMockTimestamp(left.createdAt))
  };
}

function hydrateMockCustomer(customer: Customer): Customer {
  const summary = buildMockCustomerDebt(customer.id).summary;
  const receivableDebt = Math.max(0, Number(summary.receivableDebt) || 0);
  const availableCredit = Math.max(
    0,
    Number(customer.credit) || 0,
    Number(summary.availableCredit) || 0
  );
  return {
    ...customer,
    debt: receivableDebt,
    credit: availableCredit,
    netBalance: receivableDebt - availableCredit
  };
}

function mockHasCompletedReturn(id: string, code?: string): boolean {
  const returns = Array.from(mockState.documents.values()).filter(
    (d) => d.kind === 'return' && d.status === 'completed'
  );
  return returns.some(
    (r) => r.referenceDocumentId && (r.referenceDocumentId === id || Boolean(code && r.referenceDocumentId === code))
  );
}

function getMockCustomerLedger(customerId: string): CustomerLedger {
  const customer = hydrateMockCustomer(mockState.customers.find((item) => item.id === customerId) ?? mockState.customers[0]);
  const debtState = buildMockCustomerDebt(customer.id);
  const history = [
    ...posDataset.completedSalesInvoices
      .filter((document) => document.customerId === customerId)
      .map((document) => ({
        id: document.id,
        code: document.code,
        status: document.status,
        entryKind: 'sales' as const,
        hasCompletedReturn: mockHasCompletedReturn(document.id, document.code),
        createdAt: document.createdAt,
        total: Math.max(0, Math.round(document.items.reduce((sum, item) => sum + Math.round(item.quantity * item.price), 0) - (document.discount ?? 0)))
      })),
    ...getMockDocuments()
      .filter((document) => document.customer.id === customerId && document.status === 'completed')
      .map((document) => ({
        id: document.id,
        code: document.code ?? document.id,
        status: document.status,
        entryKind: document.kind,
        hasCompletedReturn: document.kind === 'sales' ? mockHasCompletedReturn(document.id, document.code) : undefined,
        createdAt: document.createdAt,
        total: Math.round(document.items.reduce((sum, item) => sum + item.total, 0) - (document.discount ?? 0) - (document.fee ?? 0))
      }))
  ];

  const revenueDocuments = [
    ...posDataset.completedSalesInvoices.filter((document) => document.customerId === customerId),
    ...getMockDocuments().filter((document) => document.customer.id === customerId && document.status === 'completed')
  ];
  const revenue = revenueDocuments.reduce(
    (summary, document) => {
      const contribution = calculateCustomerRevenueContribution(document as PosDocumentState);
      summary.totalSales += contribution.sales;
      summary.totalReturns += contribution.returns;
      return summary;
    },
    { totalSales: 0, totalReturns: 0 }
  );
  const totalSales = revenue.totalSales;
  const totalReturns = revenue.totalReturns;

  return {
    customer,
    summary: {
      totalSales,
      totalReturns,
      outstandingDebt: debtState.summary.receivableDebt,
      netRevenue: Math.max(0, totalSales - totalReturns)
    },
    debtSummary: debtState.summary,
    debtLedger: debtState.ledger,
    history
  };
}

function getMockCustomerName(customerId?: string, fallback = 'Khach le'): string {
  if (!customerId) {
    return fallback;
  }

  return mockState.customers.find((customer) => customer.id === customerId)?.name ?? fallback;
}

function getCompletedMockSalesDocuments() {
  const seededSales = posDataset.completedSalesInvoices.map((document) => ({
    id: document.id,
    code: document.code,
    createdAt: document.completedAt ?? document.createdAt,
    customerId: document.customerId,
    customerName: getMockCustomerName(document.customerId),
    items: document.items,
    discount: document.discount,
    fee: 0,
    paidAmount: Math.max(0, document.paidAmount ?? 0),
    paymentMethod: document.paymentMethod
  }));

  const runtimeSales = getMockDocuments()
    .filter((document) => document.kind === 'sales' && document.status === 'completed')
    .map((document) => ({
      id: document.id,
      code: document.code,
      createdAt: document.completedAt ?? document.createdAt,
      customerId: document.customer.id,
      customerName: document.customer.name,
      items: document.items,
      discount: document.discount,
      fee: document.fee,
      paidAmount: Math.max(0, document.paidAmount ?? 0),
      paymentMethod: document.paymentMethod
    }));

  return [...seededSales, ...runtimeSales];
}

function getCompletedMockReturnDocuments() {
  return getMockDocuments()
    .filter((document) => document.kind === 'return' && document.status === 'completed')
    .map((document) => ({
      id: document.id,
      code: document.code,
      createdAt: document.completedAt ?? document.createdAt,
      customerId: document.customer.id,
      customerName: document.customer.name,
      items: document.items,
      discount: document.discount,
      fee: document.fee,
      paidAmount: Math.max(0, document.paidAmount ?? 0),
      paymentMethod: document.paymentMethod
    }));
}

function buildMockCashbookEntries(): CashbookEntryDto[] {
  const generatedEntries: Array<Omit<CashbookEntryDto, 'balance'>> = [];

  getCompletedMockSalesDocuments().forEach((document) => {
    const retainedAmount = Math.min(calculateMockDocumentNet(document), Math.max(0, document.paidAmount));
    if (retainedAmount > 0) {
      generatedEntries.push({
        id: `cash-sales-${document.id}`,
        code: `PT-${document.code}`,
        createdAt: document.createdAt,
        partnerId: document.customerId,
        partnerName: document.customerName,
        type: 'receipt',
        amount: retainedAmount,
        category: 'Bán hàng',
        paymentMethod: document.paymentMethod,
        sourceType: 'sales',
        sourceId: document.id,
        note: `Thu tiền hóa đơn ${document.code}`
      });
    }
  });

  getCompletedMockReturnDocuments().forEach((document) => {
    const refundAmount = Math.max(0, document.paidAmount);
    if (refundAmount > 0) {
      generatedEntries.push({
        id: `cash-return-${document.id}`,
        code: `PC-${document.code}`,
        createdAt: document.createdAt,
        partnerId: document.customerId,
        partnerName: document.customerName,
        type: 'payment',
        amount: refundAmount,
        category: 'Trả hàng',
        paymentMethod: document.paymentMethod,
        sourceType: 'return',
        sourceId: document.id,
        note: `Hoàn tiền phiếu trả ${document.code}`
      });
    }
  });

  mockState.customerDebtEntries
    .filter((entry) => entry.entryType === 'debt_payment' || entry.entryType === 'credit_deposit')
    .forEach((entry) => {
      generatedEntries.push({
        id: `cash-${entry.id}`,
        code: entry.documentCode,
        createdAt: entry.createdAt,
        partnerId: entry.customerId,
        partnerName: getMockCustomerName(entry.customerId),
        type: 'receipt',
        amount: Math.max(0, entry.amount),
        category: 'Thu no',
        paymentMethod: entry.paymentMethod,
        sourceType: 'customer-payment',
        sourceId: entry.documentId,
        note: entry.note
      });
    });

  (mockState.supplierDebtEntries ?? [])
    .filter((entry) => entry.entryType === 'supplier_payment' || entry.entryType === 'purchase_payment')
    .forEach((entry) => {
      generatedEntries.push({
        id: `cash-${entry.id}`,
        code: entry.documentCode,
        createdAt: entry.createdAt,
        partnerId: entry.supplierId,
        partnerName: mockState.suppliers.find((s) => s.id === entry.supplierId)?.name ?? 'Nhà cung cấp',
        type: 'payment',
        amount: Math.max(0, entry.amount),
        category: 'Chi trả NCC',
        paymentMethod: entry.paymentMethod,
        sourceType: 'supplier-payment',
        sourceId: entry.documentId,
        note: entry.note
      });
    });

  const allEntries = [...generatedEntries, ...mockState.cashbookEntries].sort(
    (a, b) => parseMockTimestamp(a.createdAt) - parseMockTimestamp(b.createdAt)
  );

  let balance = 0;
  return allEntries.map((entry) => {
    balance += entry.type === 'receipt' ? entry.amount : -entry.amount;
    return {
      ...entry,
      balance
    };
  });
}

function buildMockReportSummary(): ReportSummaryDto {
  const sales = getCompletedMockSalesDocuments();
  const returns = getCompletedMockReturnDocuments();
  const cashbookEntries = buildMockCashbookEntries();
  const salesRevenue = sales.reduce((sum, document) => sum + calculateMockDocumentNet(document), 0);
  const exchangeRevenue = returns.reduce(
    (sum, document) => sum + (document.items ?? []).filter((item) => item.lineKind === 'exchange').reduce((s, it) => s + Math.round(it.quantity * it.price), 0),
    0
  );
  const revenue = salesRevenue + exchangeRevenue;
  const returnTotal = returns.reduce(
    (sum, document) => sum + (document.items ?? []).filter((item) => item.lineKind !== 'exchange').reduce((s, it) => s + Math.round(it.quantity * it.price), 0),
    0
  );
  const netRevenue = Math.max(0, revenue - returnTotal);
  const receiptTotal = cashbookEntries
    .filter((entry) => entry.type === 'receipt')
    .reduce((sum, entry) => sum + entry.amount, 0);
  const paymentTotal = cashbookEntries
    .filter((entry) => entry.type === 'payment')
    .reduce((sum, entry) => sum + entry.amount, 0);
  const customerDebts = mockState.customers
    .map((customer) => ({
      code: customer.code,
      name: customer.name,
      debt: buildMockCustomerDebt(customer.id).summary.netBalance
    }))
    .filter((customer) => customer.debt > 0);
  const outstandingDebt = customerDebts.reduce((sum, customer) => sum + customer.debt, 0);
  const productTotals = new Map<string, { code: string; name: string; quantity: number; total: number; cogs: number }>();

  sales.forEach((document) => {
    document.items.forEach((item) => {
      const key = item.productId ?? item.code;
      const current = productTotals.get(key) ?? {
        code: item.code,
        name: item.name,
        quantity: 0,
        total: 0,
        cogs: 0
      };
      const quantity = Math.max(0, item.quantity);
      current.quantity += quantity;
      current.total += Math.round(quantity * Math.max(0, item.price));
      current.cogs += Math.round(quantity * Math.max(0, (item as { costPriceAtSale?: number }).costPriceAtSale ?? 0));
      productTotals.set(key, current);
    });
  });

  returns.forEach((document) => {
    (document.items ?? []).filter((item) => item.lineKind === 'exchange').forEach((item) => {
      const key = item.productId ?? item.code;
      const current = productTotals.get(key) ?? {
        code: item.code,
        name: item.name,
        quantity: 0,
        total: 0,
        cogs: 0
      };
      const quantity = Math.max(0, item.quantity);
      current.quantity += quantity;
      current.total += Math.round(quantity * Math.max(0, item.price));
      current.cogs += Math.round(quantity * Math.max(0, (item as { costPriceAtSale?: number }).costPriceAtSale ?? 0));
      productTotals.set(key, current);
    });
  });

  const topProducts = Array.from(productTotals.values())
    .sort((a, b) => b.total - a.total)
    .slice(0, 5)
    .map(({ code, name, quantity, total }) => ({ code, name, quantity, total }));
  const inventoryItems = mockState.products.map((product) => {
    const productSnapshot = product as Product;
    const stockOnHand = Math.max(Number.NEGATIVE_INFINITY, Number(productSnapshot.stockOnHand) || 0);
    const averageCost = Math.max(0, productSnapshot.averageCost ?? 0);
    return {
      productId: productSnapshot.id,
      code: productSnapshot.code,
      name: productSnapshot.name,
      stockOnHand,
      stockValue: stockOnHand * averageCost,
      averageCost,
      isNegativeStock: stockOnHand < 0,
      isBelowMinStock: typeof productSnapshot.minStock === 'number' && stockOnHand < productSnapshot.minStock
    };
  });
  const negativeStock = inventoryItems
    .filter((item) => item.isNegativeStock)
    .map((item) => ({
      productId: item.productId,
      code: item.code,
      name: item.name,
      stockOnHand: item.stockOnHand
    }));
  const estimatedCostOfGoodsSold = Array.from(productTotals.values()).reduce((sum, item) => sum + item.cogs, 0);
  const grossProfit = netRevenue - estimatedCostOfGoodsSold;

  return {
    revenue,
    returnTotal,
    netRevenue,
    cashCollected: receiptTotal,
    outstandingDebt,
    invoiceCount: sales.length,
    returnCount: returns.length,
    negativeStock,
    topProducts,
    customerDebts,
    endOfDay: {
      receiptTotal,
      paymentTotal,
      cashBalance: receiptTotal - paymentTotal,
      salesCount: sales.length,
      returnCount: returns.length,
      orderDepositTotal: 0,
      customerPaymentTotal: mockState.customerDebtEntries
        .filter((entry) => entry.entryType === 'debt_payment')
        .reduce((sum, entry) => sum + Math.max(0, entry.amount), 0)
    },
    salesReport: {
      grossRevenue: revenue,
      discountTotal: sales.reduce((sum, document) => sum + Math.max(0, document.discount ?? 0), 0),
      returnTotal,
      returnDiscount: returns.reduce((sum, document) => sum + Math.max(0, document.discount ?? 0), 0),
      netRevenue,
      invoiceCount: sales.length,
      averageInvoiceValue: sales.length > 0 ? netRevenue / sales.length : 0
    },
    productsReport: {
      topProducts,
      returnedProducts: []
    },
    inventoryReport: {
      totalQuantity: inventoryItems.reduce((sum, item) => sum + item.stockOnHand, 0),
      totalValue: inventoryItems.reduce((sum, item) => sum + item.stockValue, 0),
      negativeStockCount: negativeStock.length,
      belowMinStockCount: inventoryItems.filter((item) => item.isBelowMinStock).length,
      items: inventoryItems
    },
    financeReport: {
      revenue,
      revenueDeductions: returnTotal,
      netRevenue,
      estimatedCostOfGoodsSold,
      grossProfit,
      operatingExpenses: 0,
      netProfit: grossProfit,
      cashIn: receiptTotal,
      cashOut: paymentTotal,
      cashBalance: receiptTotal - paymentTotal
    }
  };
}

function buildMockDashboardReport(): DashboardReportDto {
  const summary = buildMockReportSummary();

  return {
    revenue: summary.netRevenue,
    invoiceCount: summary.invoiceCount,
    newCustomerCount: mockState.customers.length,
    returnTotal: summary.returnTotal,
    recentRevenue: [{ label: 'Hom nay', value: summary.netRevenue }],
    topProducts: summary.topProducts.map((item) => ({
      code: item.code,
      name: item.name,
      quantity: item.quantity
    })),
    negativeStock: summary.negativeStock
  };
}

export type DocumentFetchError = {
  id: string;
  error: string;
};

let lastDocumentFetchErrors: DocumentFetchError[] = [];

export function getLastDocumentFetchErrors(): DocumentFetchError[] {
  return [...lastDocumentFetchErrors];
}

export function clearLastDocumentFetchErrors(): void {
  lastDocumentFetchErrors = [];
}

async function mapConcurrent<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  if (items.length === 0) {
    return [];
  }
  const results = new Array<R>(items.length);
  let currentIndex = 0;

  async function worker() {
    while (currentIndex < items.length) {
      const index = currentIndex++;
      results[index] = await fn(items[index], index);
    }
  }

  const workerCount = Math.min(Math.max(1, limit), items.length);
  const workers = Array.from({ length: workerCount }, () => worker());
  await Promise.all(workers);
  return results;
}

export async function listPosDocumentDetails(options?: { limit?: number }): Promise<PosDocumentState[]> {
  if (useLocalMock) {
    const docs = getMockDocuments()
      .filter((document) => !document.adjustedById)
      .map((document) => ({
        ...document,
        customer: hydrateMockCustomer(document.customer)
      }));
    return options?.limit ? docs.slice(0, options.limit) : docs;
  }

  const query = options?.limit ? `?details=true&limit=${options.limit}` : '?details=true';
  try {
    const batchPayload = await requestJson<{ items: PosDocumentState[] }>(`/api/pos/documents${query}`);
    if (batchPayload && Array.isArray(batchPayload.items)) {
      lastDocumentFetchErrors = [];
      return batchPayload.items;
    }
  } catch (error) {
    console.warn('[listPosDocumentDetails] Batch fetch failed, falling back to sequential fetch:', error);
  }

  const fallbackQuery = options?.limit ? `?limit=${options.limit}` : '';
  const payload = await requestJson<{ items: PosDocumentSummary[] }>(`/api/pos/documents${fallbackQuery}`);
  if (!payload?.items || payload.items.length === 0) {
    lastDocumentFetchErrors = [];
    return [];
  }

  const CONCURRENCY_LIMIT = 10;
  const errors: DocumentFetchError[] = [];

  const settledResults = await mapConcurrent(payload.items, CONCURRENCY_LIMIT, async (item) => {
    try {
      const detail = await requestJson<PosDocumentState>(`/api/pos/documents/${item.id}`);
      if (!detail || typeof detail !== 'object' || !detail.id) {
        throw new Error(`Malformed document detail response for ${item.id}`);
      }
      return { status: 'fulfilled' as const, value: detail, id: item.id };
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : String(error);
      return { status: 'rejected' as const, reason: errMsg, id: item.id };
    }
  });

  const validDetails: PosDocumentState[] = [];
  for (const res of settledResults) {
    if (res.status === 'fulfilled') {
      validDetails.push(res.value);
    } else {
      errors.push({ id: res.id, error: res.reason });
      console.warn(`[listPosDocumentDetails] Failed to fetch invoice details for ID "${res.id}": ${res.reason}`);
    }
  }

  lastDocumentFetchErrors = errors;
  return validDetails;
}

export function generateClientToken(prefix = 'draft'): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export async function createPosDocument(params: {
  kind: 'sales' | 'return';
  customerId?: string;
  referenceDocumentId?: string;
  staff?: string;
  staffId?: string;
  clientToken?: string;
  allocationMode?: PosDocumentState['allocationMode'];
  debtOffsetAmount?: number;
  refundAmount?: number;
}): Promise<PosDocumentState> {
  if (useLocalMock) {
    const currentFingerprint = `${params.kind || ''}|${params.referenceDocumentId || ''}|${params.customerId || ''}`;
    if (params.clientToken) {
      const cached = mockState.recentDraftCreations?.get(params.clientToken);
      const persistedDoc = Array.from(mockState.documents.values()).find(
        (document) => document.creationClientToken === params.clientToken
      );
      const existingDoc = (cached ? mockState.documents.get(cached.documentId) : undefined) ?? persistedDoc;
      const existingFingerprint = cached?.fingerprint ?? persistedDoc?.creationRequestFingerprint;
      if (existingDoc) {
        if (existingFingerprint === currentFingerprint) {
          return {
            ...existingDoc,
            customer: hydrateMockCustomer(existingDoc.customer)
          };
        }
        throw new Error('IDEMPOTENCY_CONFLICT');
      }
    }

    if (params.kind === 'return' && params.referenceDocumentId) {
      const candidate =
        getMockDocuments().find((document) => document.id === params.referenceDocumentId) ??
        posDataset.completedSalesInvoices.find((invoice) => invoice.id === params.referenceDocumentId);
      if (candidate && 'adjustedById' in candidate && Boolean((candidate as { adjustedById?: string }).adjustedById)) {
        throw new Error('RETURN_SOURCE_INVALID');
      }
    }
    mockState.documentSequence += 1;
    const numericId = String(mockState.documentSequence).padStart(3, '0');
    const sourceInvoice =
      params.referenceDocumentId && params.kind === 'return'
        ? posDataset.completedSalesInvoices.find((invoice) => invoice.id === params.referenceDocumentId) ??
          getMockDocuments().find((document) => document.id === params.referenceDocumentId && document.kind === 'sales')
        : undefined;
    const scenarioItems = posDataset.returnScenarios.find((scenario) => scenario.sourceInvoiceId === params.referenceDocumentId)?.items;
    const returnItems =
      scenarioItems ??
      sourceInvoice?.items.map((item) => ({
        id: `return-${params.referenceDocumentId}-${item.id}`,
        slotIndex: 'slotIndex' in item ? item.slotIndex : item.index,
        code: item.code,
        name: item.name,
        unit: item.unit,
        quantity: item.quantity,
        price: item.price,
        note: item.note ?? '',
        productId: item.productId,
        baseLineId: item.id,
        originQuantity: item.originQuantity ?? item.quantity
      })) ??
      [];
    const sourceCustomerId = sourceInvoice ? ('customerId' in sourceInvoice ? sourceInvoice.customerId : sourceInvoice.customer.id) : undefined;
    const customer =
      mockState.customers.find((item) => item.id === params.customerId) ??
      mockState.customers.find((item) => sourceCustomerId === item.id) ??
      mockState.customers[0];
    const document = createLocalDocument({
      id: `${params.kind}-${numericId}`,
      code: params.kind === 'sales' ? formatDraftDocumentCode(mockState.documentSequence) : formatDraftDocumentCode(mockState.documentSequence),
      kind: params.kind,
      customer,
      staff: params.staff,
      staffId: params.staffId,
      items:
        params.kind === 'return'
          ? recalculateLineItems(
              returnItems.map((item) => ({
                id: item.id,
                index: item.slotIndex,
                code: item.code,
                name: item.name,
                unit: item.unit,
                quantity: item.originQuantity ?? item.quantity ?? 1,
                basePrice: item.price,
                price: item.price,
                total: 0,
                note: item.note,
                productId: item.productId,
                baseLineId: item.baseLineId,
                lineKind: 'return',
                originQuantity: item.originQuantity !== undefined ? roundQuantity(item.originQuantity) : undefined,
                quantityHint: item.originQuantity !== undefined ? `/ ${roundQuantity(item.originQuantity)}` : undefined
              }))
            )
          : [],
      referenceDocumentId: params.referenceDocumentId,
      allocationMode: params.kind === 'return' ? (params.allocationMode ?? (customer && (customer.debt || 0) > 0 ? 'debt_offset' : 'refund')) : undefined,
      debtOffsetAmount: params.debtOffsetAmount,
      refundAmount: params.refundAmount
    });

    document.version = 1;
    document.creationClientToken = params.clientToken;
    document.creationRequestFingerprint = params.clientToken ? currentFingerprint : undefined;
    document.creationRequestCreatedAt = params.clientToken ? new Date().toISOString() : undefined;
    mockState.documents.set(document.id, document);
    if (params.clientToken) {
      if (!mockState.recentDraftCreations) {
        mockState.recentDraftCreations = new Map();
      }
      mockState.recentDraftCreations.set(params.clientToken, {
        documentId: document.id,
        fingerprint: currentFingerprint,
        createdAt: Date.now()
      });
    }
    return {
      ...document,
      customer: hydrateMockCustomer(document.customer)
    };
  }

  return requestJson<PosDocumentState>('/api/pos/documents', {
    method: 'POST',
    body: JSON.stringify(params)
  });
}

export async function patchPosDocument(
  id: string,
  patch: Partial<PosDocumentState> & { customerId?: string },
  expectedVersion = 1
): Promise<PosDocumentState> {
  if (useLocalMock) {
    const current = mockState.documents.get(id);
    if (!current) {
      throw new Error('Document not found');
    }

    if ((current.version ?? 1) !== expectedVersion) {
      throw new Error('DOCUMENT_VERSION_CONFLICT');
    }

    const patchKeys = Object.keys(patch).filter((key) => patch[key as keyof typeof patch] !== undefined);
    const isAllowedCompletedPatch = patchKeys.every((key) => key === 'note' || key === 'invoiceDate');
    if (current.status !== 'draft' && !isAllowedCompletedPatch) {
      throw new Error('COMPLETED_DOCUMENT_IMMUTABLE');
    }

    const customer = mockState.customers.find((item) => item.id === patch.customerId) ?? patch.customer ?? current.customer;
    const next = {
      ...current,
      ...patch,
      version: (current.version ?? 1) + 1,
      customer,
      items: patch.items ? recalculateLineItems(patch.items) : current.items
    } as PosDocumentState;

    mockState.documents.set(id, next);
    return {
      ...next,
      customer: hydrateMockCustomer(next.customer)
    };
  }

  return requestJson<PosDocumentState>(`/api/pos/documents/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ ...patch, expectedVersion })
  });
}

export async function getPosDocument(id: string): Promise<PosDocumentState> {
  if (useLocalMock) {
    const current = mockState.documents.get(id);
    if (!current) {
      throw new Error('Document not found');
    }
    const hasCompletedReturn = current.kind === 'sales' ? mockHasCompletedReturn(current.id, current.code) : undefined;
    return {
      ...current,
      hasCompletedReturn: current.hasCompletedReturn ?? hasCompletedReturn,
      customer: hydrateMockCustomer(current.customer)
    };
  }

  return requestJson<PosDocumentState>(`/api/pos/documents/${id}`);
}

export async function completePosDocument(id: string, expectedVersion = 1): Promise<PosDocumentState> {
  if (useLocalMock) {
    const current = mockState.documents.get(id);
    if (!current) {
      throw new Error('Document not found');
    }

    if ((current.version ?? 1) !== expectedVersion) {
      throw new Error('DOCUMENT_VERSION_CONFLICT');
    }

    const next = { ...completeLocalDocument(current), version: (current.version ?? 1) + 1 };
    if (isTemporaryCode(next.code)) {
      const maxSeq = deriveMaxOfficialSequence(mockState.documents, next.kind);
      next.code = formatOfficialDocumentCode(next.kind, maxSeq + 1);
      next.originalCode = current.code;
    }
    if (Array.isArray(next.items)) {
      next.items.forEach((item) => {
        if (!item.productId || !item.quantity) return;
        const product = mockState.products.find((p) => p.id === item.productId);
        if (!product) return;
        const baseQty = (item.quantity ?? 0) * (item.unitConversionRate ?? 1);
        const currentStock = typeof product.stockOnHand === 'number' ? product.stockOnHand : 0;
        if (next.kind === 'sales') {
          product.stockOnHand = currentStock - baseQty;
        } else if (next.kind === 'return') {
          if (item.lineKind === 'exchange') {
            product.stockOnHand = currentStock - baseQty;
          } else {
            product.stockOnHand = currentStock + baseQty;
          }
        }
      });
    }
    mockState.documents.set(id, next);
    return {
      ...next,
      customer: hydrateMockCustomer(next.customer)
    };
  }

  return requestJson<PosDocumentState>(`/api/pos/documents/${id}/complete`, {
    method: 'POST',
    body: JSON.stringify({ expectedVersion })
  });
}

export async function revisePosDocument(
  id: string,
  patch: Partial<PosDocumentState> & { customerId?: string; adjustmentReason?: string },
  expectedVersion = 1
): Promise<PosDocumentState> {
  if (useLocalMock) {
    const current = mockState.documents.get(id);
    if (!current) {
      throw new Error('Document not found');
    }
    if ((current.version ?? 1) !== expectedVersion) {
      throw new Error('DOCUMENT_VERSION_CONFLICT');
    }
    if (current.status !== 'completed') {
      throw new Error('DOCUMENT_STATUS_INVALID');
    }

    if (current.adjustedById) {
      throw new Error('DOCUMENT_ALREADY_ADJUSTED');
    }

    if (current.kind === 'sales') {
      const rootId = current.revisionOfId ?? current.id;
      const lineageIds = new Set<string>([current.id, rootId]);
      if (current.code) lineageIds.add(current.code);
      for (const d of mockState.documents.values()) {
        if (d.id === rootId || d.revisionOfId === rootId) {
          lineageIds.add(d.id);
          if (d.code) lineageIds.add(d.code);
        }
      }
      for (const d of mockState.documents.values()) {
        if (d.kind === 'return' && d.status === 'completed' && d.referenceDocumentId && lineageIds.has(d.referenceDocumentId)) {
          if (Array.isArray(d.items)) {
            d.items.forEach((item) => {
              if (!item.productId || !item.quantity) return;
              const product = mockState.products.find((p) => p.id === item.productId);
              if (!product) return;
              const baseQty = (item.quantity ?? 0) * (item.unitConversionRate ?? 1);
              const currentStock = typeof product.stockOnHand === 'number' ? product.stockOnHand : 0;
              if (item.lineKind === 'exchange') {
                product.stockOnHand = currentStock + baseQty;
              } else {
                product.stockOnHand = currentStock - baseQty;
              }
            });
          }
          mockState.documents.set(d.id, {
            ...d,
            status: 'cancelled',
            cancelledAt: new Date().toISOString(),
            cancelNote: 'Hoàn tác phiếu trả hàng'
          });
        }
      }
    }

    const rootId = current.revisionOfId ?? current.id;
    mockState.documentSequence += 1;
    const revisionNumber = Array.from(mockState.documents.values()).filter((d) => (d.revisionOfId ?? d.id) === rootId && d.id !== rootId).length + 1;
    const rootDoc = mockState.documents.get(rootId);
    const rootCode = rootDoc?.code || current.code || id;
    const revisedCode = formatAdjustedDocumentCode(rootCode, revisionNumber, current.kind);
    const revisedId = `${rootId}-rev-${String(mockState.documentSequence).padStart(3, '0')}`;

    const revised = {
      ...current,
      ...patch,
      id: revisedId,
      code: revisedCode,
      originalCode: current.code,
      referenceDocumentId: current.kind === 'return' ? current.referenceDocumentId : current.id,
      adjustedFromId: current.id,
      customer: mockState.customers.find((item) => item.id === patch.customerId) ?? patch.customer ?? current.customer,
      items: patch.items ? recalculateLineItems(patch.items) : current.items,
      revisionOfId: rootId,
      adjustmentReason: patch.adjustmentReason ?? `Điều chỉnh ${current.code ?? current.id}`,
      adjustedById: undefined,
      status: 'completed' as const,
      version: 1,
      completedAt: new Date().toISOString()
    } as PosDocumentState;

    mockState.documents.set(id, {
      ...current,
      version: (current.version ?? 1) + 1,
      adjustedById: revised.id,
      adjustmentReason: revised.adjustmentReason
    });
    mockState.documents.set(revised.id, revised);
    return {
      ...revised,
      customer: hydrateMockCustomer(revised.customer)
    };
  }

  return requestJson<PosDocumentState>(`/api/pos/documents/${id}/revise`, {
    method: 'POST',
    body: JSON.stringify({ ...patch, expectedVersion })
  });
}

export async function cancelPosDocument(
  id: string,
  payload: { expectedVersion: number; note?: string; group?: string }
): Promise<PosDocumentState> {
  if (useLocalMock) {
    const current = mockState.documents.get(id);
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

    if (payload.expectedVersion !== (current.version ?? 1)) {
      throw new Error('DOCUMENT_VERSION_CONFLICT');
    }

    if (current.kind === 'sales') {
      const rootId = current.revisionOfId ?? current.id;
      const lineageIds = new Set<string>([current.id, rootId]);
      if (current.code) lineageIds.add(current.code);
      for (const d of mockState.documents.values()) {
        if (d.id === rootId || d.revisionOfId === rootId) {
          lineageIds.add(d.id);
          if (d.code) lineageIds.add(d.code);
        }
      }
      for (const d of mockState.documents.values()) {
        if (d.kind === 'return' && d.status === 'completed' && d.referenceDocumentId && lineageIds.has(d.referenceDocumentId)) {
          if (Array.isArray(d.items)) {
            d.items.forEach((item) => {
              if (!item.productId || !item.quantity) return;
              const product = mockState.products.find((p) => p.id === item.productId);
              if (!product) return;
              const baseQty = (item.quantity ?? 0) * (item.unitConversionRate ?? 1);
              const currentStock = typeof product.stockOnHand === 'number' ? product.stockOnHand : 0;
              if (item.lineKind === 'exchange') {
                product.stockOnHand = currentStock + baseQty;
              } else {
                product.stockOnHand = currentStock - baseQty;
              }
            });
          }
          mockState.documents.set(d.id, {
            ...d,
            version: (d.version ?? 1) + 1,
            status: 'cancelled',
            cancelledAt: new Date().toISOString(),
            cancelNote: 'Hoàn tác phiếu trả hàng'
          });
        }
      }
    }

    if (Array.isArray(current.items)) {
      current.items.forEach((item) => {
        if (!item.productId || !item.quantity) return;
        const product = mockState.products.find((p) => p.id === item.productId);
        if (!product) return;
        const baseQty = (item.quantity ?? 0) * (item.unitConversionRate ?? 1);
        const currentStock = typeof product.stockOnHand === 'number' ? product.stockOnHand : 0;
        if (current.kind === 'sales') {
          product.stockOnHand = currentStock + baseQty;
        } else if (current.kind === 'return') {
          if (item.lineKind === 'exchange') {
            product.stockOnHand = currentStock + baseQty;
          } else {
            product.stockOnHand = currentStock - baseQty;
          }
        }
      });
    }

    const next = {
      ...current,
      version: (current.version ?? 1) + 1,
      status: 'cancelled' as const,
      cancelledAt: new Date().toISOString(),
      note: payload.note ?? current.note
    };
    mockState.documents.set(id, next);

    const custId = current.customer?.id;
    const isGuest = !custId || custId === 'guest-new' || custId === 'KH_MOI' || current.customer?.code === 'KH_MOI';
    if (isGuest) {
      mockState.customerDebtEntries = mockState.customerDebtEntries.filter((e) => e.documentId !== id && e.documentCode !== current.code);
    } else {
      const docEntries = mockState.customerDebtEntries.filter((e) => e.documentId === id || e.documentCode === current.code);
      let net = 0;
      for (const e of docEntries) {
        if (e.direction === 'increase') net += e.amount;
        else net -= e.amount;
      }
      if (Math.abs(net) > 0.01) {
        const reversalId = `${id}-cancel-debt-reversal`;
        if (!mockState.customerDebtEntries.some((e) => e.id === reversalId)) {
          mockState.customerDebtEntries.push({
            id: reversalId,
            customerId: custId,
            documentId: current.id,
            documentCode: current.code,
            entryType: net > 0 ? 'return_reduction' : 'sales_debt',
            amount: Math.abs(net),
            direction: net > 0 ? 'decrease' : 'increase',
            createdAt: new Date().toISOString(),
            note: payload.note ?? `Hủy hóa đơn ${current.code ?? current.id}`
          } as CustomerDebtEntry);
        }
      }
    }
    return {
      ...next,
      customer: hydrateMockCustomer(next.customer)
    };
  }

  return requestJson<PosDocumentState>(`/api/pos/documents/${id}/cancel`, {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function deletePosDraftDocument(id: string): Promise<{ success: boolean; id: string }> {
  if (useLocalMock) {
    const current = mockState.documents.get(id);
    if (!current) {
      throw new Error('DOCUMENT_NOT_FOUND');
    }
    if (current.status !== 'draft') {
      throw new Error('DOCUMENT_STATUS_INVALID');
    }
    mockState.documents.delete(id);
    mockState.businessOrders = mockState.businessOrders.map((order) => {
      if (
        (order.invoiceId === id || (order as any).convertedInvoiceId === id || current.orderId === order.id) &&
        order.status === 'converted'
      ) {
        const { invoiceId, ...rest } = order;
        return {
          ...rest,
          status: (order as any).previousStatus || 'draft'
        };
      }
      return order;
    });
    return { success: true, id };
  }

  return requestJson<{ success: boolean; id: string }>(`/api/pos/documents/${encodeURIComponent(id)}`, {
    method: 'DELETE'
  });
}

export async function deleteReturnDocument(id: string): Promise<{ success: boolean; id: string; code?: string; status?: string }> {
  if (useLocalMock) {
    const current = mockState.documents.get(id);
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
      throw new Error('DOCUMENT_HAS_REVISION');
    }

    if (current.status === 'completed') {
      for (const item of (current.items || [])) {
        if (!item.productId || !item.quantity) continue;
        const prod = mockState.products.find((p) => p.id === item.productId);
        if (prod) {
          const delta = item.lineKind === 'exchange' ? item.quantity : -item.quantity;
          prod.stockOnHand = Math.max(0, (prod.stockOnHand || 0) + delta);
        }
      }
      mockState.customerDebtEntries = mockState.customerDebtEntries.filter(
        (e) => e.documentId !== id && !e.id.startsWith(`${id}-`)
      );
    }
    mockState.documents.delete(id);
    return { success: true, id, code: current.code, status: current.status };
  }

  return requestJson<{ success: boolean; id: string; code?: string; status?: string }>(
    `/api/pos/documents/${encodeURIComponent(id)}`,
    {
      method: 'DELETE'
    }
  );
}

export async function listReturnInvoices(): Promise<ReturnInvoice[]> {
  if (useLocalMock) {
    const returnedQuantitiesByRef = new Map<string, Map<string, number>>();
    for (const doc of mockState.documents.values()) {
      if (doc.kind === 'return' && doc.status === 'completed' && !doc.adjustedById && doc.referenceDocumentId) {
        let refMap = returnedQuantitiesByRef.get(doc.referenceDocumentId);
        if (!refMap) {
          refMap = new Map();
          returnedQuantitiesByRef.set(doc.referenceDocumentId, refMap);
        }
        for (const item of (doc.items ?? [])) {
          if (item.lineKind !== 'exchange') {
            const key = item.productId || item.code || '';
            refMap.set(key, (refMap.get(key) ?? 0) + (item.quantity ?? 0));
          }
        }
      }
    }

    const liveSales = Array.from(mockState.documents.values())
      .filter((doc) => doc.kind === 'sales' && doc.status === 'completed' && !doc.adjustedById)
      .map<ReturnInvoice>((doc) => {
        const refMap = returnedQuantitiesByRef.get(doc.id);
        const isFullyReturned = Boolean(
          doc.items && doc.items.length > 0 &&
          doc.items.every((item) => {
            const key = item.productId || item.code || '';
            const returned = refMap?.get(key) ?? 0;
            return (item.quantity ?? 0) - returned <= 0.000001;
          })
        );
        return {
          id: doc.id,
          code: doc.code ?? doc.id.toUpperCase(),
          time: doc.completedAt ?? doc.createdAt ?? '',
          staff: (doc as any).staff || 'Quản trị viên',
          customer: doc.customer?.name ?? 'Khách lẻ',
          total: Math.max(0, (doc.items ?? []).reduce((sum, item) => sum + (item.total != null ? roundMoney(item.total) : multiplyQtyPrice(item.quantity ?? 0, item.price ?? 0)), 0) - roundMoney(doc.discount ?? 0)),
          isFullyReturned,
          items: (doc.items ?? []).map((item) => {
            const product = mockState.products.find((p) => p.id === item.productId);
            const barcodes = [
              (item as any).barcode,
              (product as any)?.barcode,
              ...(((product as any)?.units as any[]) ?? []).map((u: any) => u.barcode)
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
    const liveIds = new Set(liveSales.map((s) => s.id));
    const seeded = mockState.returnInvoices
      .filter((inv) => !liveIds.has(inv.id))
      .map((inv) => ({
        ...inv,
        isFullyReturned: Boolean(inv.isFullyReturned)
      }));
    return [...liveSales, ...seeded];
  }

  const payload = await requestJson<{
    items: Array<{
      id: string;
      code: string;
      createdAt: string;
      customerName: string;
      staff?: string;
      total: number;
      isFullyReturned?: boolean;
      items?: ReturnInvoice['items'];
    }>;
  }>('/api/pos/returnable-invoices');

  return payload.items.map((invoice) => ({
    id: invoice.id,
    code: invoice.code,
    time: invoice.createdAt,
    staff: invoice.staff || 'Quản trị viên',
    customer: invoice.customerName,
    total: invoice.total,
    isFullyReturned: Boolean(invoice.isFullyReturned),
    items: invoice.items ?? []
  }));
}

export async function listCustomers(): Promise<Customer[]> {
  if (useLocalMock) {
    return mockState.customers.map((customer) => hydrateMockCustomer(customer));
  }

  const payload = await requestJson<{ items: Customer[] }>('/api/pos/customers');
  return payload.items;
}

export async function createCustomer(payload: { name: string; code?: string; phone?: string; email?: string; address?: string; note?: string; group?: string }): Promise<Customer> {
  if (useLocalMock) {
    const normalizedCode = payload.code?.trim().toLowerCase();
    if (normalizedCode && mockState.customers.some((customer) => (customer.code ?? '').trim().toLowerCase() === normalizedCode)) {
      throw new Error('CUSTOMER_CODE_EXISTS');
    }
    mockState.customerSequence += 1;
    const numericId = String(mockState.customerSequence).padStart(6, '0');
    const customer: Customer = {
      id: `kh-${numericId}`,
      code: payload.code?.trim() || `KH${numericId}`,
      name: payload.name,
      group: payload.group,
      debt: 0,
      creator: 'Quản trị viên',
      createdAt: '25/04/2026',
      phone: payload.phone,
      email: payload.email,
      address: payload.address,
      note: payload.note
    };

    mockState.customers = [customer, ...mockState.customers];
    return customer;
  }

  return requestJson<Customer>('/api/pos/customers', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function updateCustomer(id: string, payload: Partial<Customer>): Promise<Customer> {
  if (useLocalMock) {
    const customer = mockState.customers.find((item) => item.id === id);
    if (!customer) {
      throw new Error('Customer not found');
    }

    if (payload.code !== undefined) {
      const normalizedCode = String(payload.code).trim().toLowerCase();
      if (mockState.customers.some((item) => item.id !== id && (item.code ?? '').trim().toLowerCase() === normalizedCode)) {
        throw new Error('CUSTOMER_CODE_EXISTS');
      }
    }

    const updated = { ...customer, ...payload };
    mockState.customers = mockState.customers.map((item) => (item.id === id ? updated : item));
    return updated;
  }

  return requestJson<Customer>(`/api/pos/customers/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload)
  });
}

export async function deactivateCustomer(id: string): Promise<Customer> {
  if (useLocalMock) {
    const customer = mockState.customers.find((item) => item.id === id);
    if (!customer) {
      throw new Error('Customer not found');
    }
    if (customer.id === 'guest-new' || (customer.code ?? '').trim().toUpperCase() === 'KH_MOI') {
      throw new Error('Khách hàng mặc định không thể ngừng hoạt động.');
    }
    const updated = { ...customer, active: false };
    mockState.customers = mockState.customers.map((item) => (item.id === id ? updated : item));
    return updated;
  }

  return requestJson<Customer>(`/api/pos/customers/${id}/deactivate`, {
    method: 'POST'
  });
}

export async function activateCustomer(id: string): Promise<Customer> {
  if (useLocalMock) {
    const customer = mockState.customers.find((item) => item.id === id);
    if (!customer) {
      throw new Error('Customer not found');
    }
    const updated = { ...customer, active: true };
    mockState.customers = mockState.customers.map((item) => (item.id === id ? updated : item));
    return updated;
  }

  return requestJson<Customer>(`/api/pos/customers/${id}/activate`, {
    method: 'POST'
  });
}

export async function deleteCustomer(id: string): Promise<{ success: boolean; id: string; code?: string; name?: string }> {
  if (useLocalMock) {
    const customer = mockState.customers.find((item) => item.id === id);
    if (!customer) {
      throw new Error('Customer not found');
    }
    if (customer.id === 'guest-new' || (customer.code ?? '').trim().toUpperCase() === 'KH_MOI') {
      throw new Error('Khách hàng mặc định không thể xóa.');
    }
    const hydrated = hydrateMockCustomer(customer);
    const debt = Number(hydrated?.debt ?? customer.debt ?? 0);
    if (Math.abs(debt) > 0.001) {
      throw new Error('Khách hàng còn công nợ, không thể xóa.');
    }
    const hasDoc = Array.from(mockState.documents.values()).some((d) => d.customer?.id === id);
    const hasDebtEntry = (mockState.customerDebtEntries ?? []).some((e) => e.customerId === id);
    const hasOrder = (mockState.businessOrders ?? []).some((o) => o.customer?.id === id);
    const hasCashbook = (mockState.cashbookEntries ?? []).some((c: any) => c.partnerId === id);
    if (hasDoc || hasDebtEntry || hasOrder || hasCashbook) {
      throw new Error('Khách hàng đã có hóa đơn hoặc chứng từ phát sinh, không thể xóa.');
    }

    mockState.customers = mockState.customers.filter((c) => c.id !== id);
    return { success: true, id, code: customer.code, name: customer.name };
  }

  return requestJson<{ success: boolean; id: string; code?: string; name?: string }>(`/api/pos/customers/${encodeURIComponent(id)}`, {
    method: 'DELETE'
  });
}

export async function getCustomerLedger(customerId: string): Promise<CustomerLedger> {
  if (useLocalMock) {
    return getMockCustomerLedger(customerId);
  }

  return requestJson<CustomerLedger>(`/api/customers/${customerId}/ledger`);
}

export type CustomerPaymentResult = {
  entry: CustomerDebtEntry;
  entries?: CustomerDebtEntry[];
  creditEntry?: CustomerDebtEntry;
  ledger: CustomerLedger;
  isIdempotentReplay?: boolean;
};

export async function createCustomerPayment(
  customerId: string,
  payload: { amount: number; paymentMethod: string; note?: string; group?: string; idempotencyKey?: string; createdAt?: string; paymentDate?: string }
): Promise<CustomerPaymentResult> {
  if (useLocalMock) {
    const customer = mockState.customers.find((item) => item.id === customerId);
    if (!customer) {
      throw new Error('Customer not found');
    }

    const allowedMethods = ['Tiền mặt', 'Chuyển khoản', 'Thẻ'];
    const rawMethod = payload.paymentMethod?.trim() || 'Tiền mặt';
    const methodAliases: Record<string, string> = {
      cash: 'Tiền mặt',
      bank: 'Chuyển khoản',
      card: 'Thẻ',
      'tien mat': 'Tiền mặt',
      'chuyen khoan': 'Chuyển khoản',
      the: 'Thẻ'
    };
    const methodAliasKey = rawMethod
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toLowerCase();
    const normalizedMethod = methodAliases[methodAliasKey] ?? rawMethod;
    const normalizedNote = payload.note?.trim() || '';
    if (!allowedMethods.includes(normalizedMethod)) {
      const error = new Error('Phương thức thanh toán không hợp lệ.');
      (error as any).code = 'PAYMENT_METHOD_INVALID';
      (error as any).details = { allowedMethods, requestedMethod: payload.paymentMethod };
      throw error;
    }

    const roundedAmount = Math.round(Number(payload.amount));
    const requestFingerprint = JSON.stringify([customerId, roundedAmount, normalizedMethod, normalizedNote]);

    if (payload.idempotencyKey) {
      const existingEntries = mockState.customerDebtEntries.filter(
        (entry) => entry.idempotencyKey === payload.idempotencyKey || entry.idempotencyKey?.startsWith(`${payload.idempotencyKey}:`)
      );
      if (existingEntries.length > 0) {
        const existingAmount = existingEntries.reduce((sum, entry) => sum + Number(entry.amount || 0), 0);
        const existingFingerprint = existingEntries.find((entry) => entry.idempotencyFingerprint)?.idempotencyFingerprint;
        if (
          existingEntries[0].customerId !== customerId ||
          Math.abs(existingAmount - roundedAmount) > 0.001 ||
          (existingFingerprint !== undefined && existingFingerprint !== requestFingerprint)
        ) {
          const error = new Error('Giao dịch với khóa idempotency này đã tồn tại với thông tin thanh toán khác.');
          (error as any).code = 'IDEMPOTENCY_PAYLOAD_MISMATCH';
          throw error;
        }
        return {
          entry: existingEntries[0],
          entries: existingEntries,
          ledger: getMockCustomerLedger(customerId),
          isIdempotentReplay: true
        };
      }
    }

    const paymentAmount = roundedAmount;
    const isGuest = customer.id === 'guest-new' || customer.code === 'KH_MOI';
    if (!Number.isFinite(paymentAmount) || paymentAmount <= 0) {
      const error = new Error('Số tiền thanh toán phải lớn hơn 0.');
      (error as any).code = 'PAYMENT_AMOUNT_INVALID';
      (error as any).details = {
        maxAmount: 0,
        requestedAmount: paymentAmount
      };
      throw error;
    }

    if (isGuest) {
      const error = new Error('Khách hàng mới không thể ghi nhận công nợ hoặc dư có.');
      (error as any).code = 'PAYMENT_AMOUNT_INVALID';
      (error as any).details = {
        maxAmount: 0,
        requestedAmount: paymentAmount
      };
      throw error;
    }

    const ledger = getMockCustomerLedger(customerId);
    const currentDebt = Math.max(0, ledger?.summary?.outstandingDebt ?? customer.debt ?? 0);
    const debtSettled = Math.min(paymentAmount, currentDebt);
    const creditDeposited = paymentAmount - debtSettled;

    mockState.paymentSequence += 1;
    const documentCode = `PT${String(mockState.paymentSequence).padStart(6, '0')}`;
    const docId = `mock-payment-${mockState.paymentSequence}`;
    const now = payload.createdAt || payload.paymentDate || new Date().toISOString();
    const createdEntries: CustomerDebtEntry[] = [];

    if (debtSettled > 0) {
      createdEntries.push({
        id: docId,
        customerId,
        documentId: docId,
        documentCode,
        entryType: 'debt_payment',
        amount: debtSettled,
        direction: 'decrease',
        createdAt: now,
        paymentMethod: normalizedMethod,
        note: normalizedNote || `Thu no khach hang (${normalizedMethod})`,
        idempotencyKey: payload.idempotencyKey ? (creditDeposited > 0 ? `${payload.idempotencyKey}:debt` : payload.idempotencyKey) : undefined,
        idempotencyFingerprint: payload.idempotencyKey ? requestFingerprint : undefined
      });
    }

    if (creditDeposited > 0) {
      createdEntries.push({
        id: debtSettled > 0 ? `${docId}-credit` : docId,
        customerId,
        documentId: docId,
        documentCode,
        entryType: 'credit_deposit',
        amount: creditDeposited,
        direction: 'decrease',
        createdAt: now,
        paymentMethod: normalizedMethod,
        note: debtSettled > 0
          ? (normalizedNote ? `${normalizedNote} (Tiền thừa nạp dư có)` : `Nạp tiền dư có / tiền thừa thanh toán (${normalizedMethod})`)
          : (normalizedNote || `Nạp tiền dư có (${normalizedMethod})`),
        idempotencyKey: payload.idempotencyKey ? (debtSettled > 0 ? `${payload.idempotencyKey}:credit` : payload.idempotencyKey) : undefined,
        idempotencyFingerprint: payload.idempotencyKey ? requestFingerprint : undefined
      });
    }

    mockState.customerDebtEntries.push(...createdEntries);

    return {
      entry: createdEntries[0],
      entries: createdEntries,
      ledger: getMockCustomerLedger(customerId)
    };
  }

  return requestJson<CustomerPaymentResult>(`/api/customers/${customerId}/payments`, {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function updateCustomerPayment(
  customerId: string,
  paymentId: string,
  payload: { amount: number; paymentMethod: string; note?: string }
): Promise<CustomerPaymentResult> {
  if (useLocalMock) {
    const customer = mockState.customers.find((item) => item.id === customerId);
    if (!customer) {
      throw new Error('Customer not found');
    }

    const entry = mockState.customerDebtEntries.find(
      (e) => e.customerId === customerId && (e.id === paymentId || e.documentId === paymentId || e.documentCode === paymentId)
    );
    if (!entry) {
      throw new Error('Payment receipt not found');
    }

    if (entry.entryType !== 'debt_payment' && entry.entryType !== 'credit_deposit') {
      const error = new Error('Chỉ được chỉnh sửa phiếu thu nợ.');
      (error as any).code = 'PAYMENT_NOT_EDITABLE';
      throw error;
    }

    const paymentAmount = Number(payload.amount);
    if (!Number.isFinite(paymentAmount) || paymentAmount <= 0) {
      const error = new Error('Số tiền thanh toán phải lớn hơn 0.');
      (error as any).code = 'PAYMENT_AMOUNT_INVALID';
      (error as any).details = {
        maxAmount: 0,
        requestedAmount: paymentAmount,
        oldAmount: entry.amount
      };
      throw error;
    }

    const allowedMethods = ['Tiền mặt', 'Chuyển khoản', 'Thẻ'];
    const method = payload.paymentMethod?.trim() || entry.paymentMethod || 'Tiền mặt';
    if (!allowedMethods.includes(method)) {
      const error = new Error('Phương thức thanh toán không hợp lệ.');
      (error as any).code = 'PAYMENT_METHOD_INVALID';
      throw error;
    }

    entry.amount = paymentAmount;
    entry.paymentMethod = method;
    entry.note = payload.note !== undefined ? payload.note : `Thu no khach hang (${method})`;
    entry.updatedAt = new Date().toISOString();

    return {
      entry,
      ledger: getMockCustomerLedger(customerId)
    };
  }

  return requestJson<CustomerPaymentResult>(`/api/customers/${customerId}/payments/${paymentId}`, {
    method: 'PUT',
    body: JSON.stringify(payload)
  });
}

export type CustomerPaymentDeleteResult = {
  success: boolean;
  deletedEntryId: string;
  deletedDocumentCode: string;
  deletedAmount: number;
  cancelledAt?: string;
  reason?: string;
  cancelledRecord?: any;
  ledger?: CustomerLedger;
};

export async function deleteCustomerPayment(
  customerId: string,
  paymentId: string,
  options?: { reason?: string; note?: string }
): Promise<CustomerPaymentDeleteResult> {
  if (useLocalMock) {
    const customer = mockState.customers.find((item) => item.id === customerId);
    if (!customer) {
      throw new Error('Customer not found');
    }

    const entry = mockState.customerDebtEntries.find(
      (e) => e.customerId === customerId && (e.id === paymentId || e.documentId === paymentId || e.documentCode === paymentId)
    );
    if (!entry) {
      throw new Error('Payment receipt not found');
    }

    if (entry.entryType !== 'debt_payment') {
      const error = new Error('Chỉ được xóa phiếu thu nợ.');
      (error as any).code = 'PAYMENT_NOT_DELETABLE';
      throw error;
    }

    const customerLedger = (mockState.customerDebtEntries ?? []).filter((e) => e.customerId === customerId);
    const sortedEntries = customerLedger
      .slice()
      .sort((left, right) => (Date.parse(left.createdAt ?? '') || 0) - (Date.parse(right.createdAt ?? '') || 0));

    const openDebts: { documentId?: string; remaining: number }[] = [];
    const targetAllocations: { documentId?: string; allocatedAmount: number }[] = [];

    for (const item of sortedEntries) {
      const amount = Math.max(0, Number(item.amount) || 0);
      if (amount <= 0) continue;

      if (item.entryType === 'sales_debt') {
        openDebts.push({ documentId: item.documentId, remaining: amount });
        continue;
      }

      // If this is a document-specific cancellation or revision reversal, it directly offsets that document's open debt
      const itemId = String(item.id || '').toLowerCase();
      const isTech = itemId.includes('-reversal') || itemId.includes('-cancel-') || itemId.includes('-revision-');
      if (isTech && item.documentId) {
        const targetDebt = openDebts.find((d) => d.documentId === item.documentId && d.remaining > 0);
        if (targetDebt) {
          const reversed = Math.min(targetDebt.remaining, amount);
          targetDebt.remaining -= reversed;
        }
        continue;
      }

      if (item.entryType !== 'debt_payment' && item.entryType !== 'return_reduction') {
        continue;
      }

      let remainingPayment = amount;
      for (const debt of openDebts) {
        if (remainingPayment <= 0) break;
        if (debt.remaining <= 0) continue;

        const applied = Math.min(debt.remaining, remainingPayment);
        if (item.id === entry.id && applied > 0) {
          targetAllocations.push({ documentId: debt.documentId, allocatedAmount: applied });
        }
        debt.remaining -= applied;
        remainingPayment -= applied;
      }
    }

    for (const alloc of targetAllocations) {
      const doc = alloc.documentId ? mockState.documents.get(alloc.documentId) : null;
      if (doc && doc.status === 'cancelled') {
        const refundEntry = (mockState.cashbookEntries ?? []).find(
          (cb) => cb.sourceId === doc.id && cb.sourceType === 'pos-cancel-reversal' && cb.type === 'payment'
        );
        if (refundEntry && refundEntry.amount > 0) {
          const error = new Error('Phiếu thu này liên quan đến hóa đơn đã hủy và tiền đã được hoàn lại; không thể xóa vì sẽ làm sai công nợ.');
          (error as any).code = 'CUSTOMER_PAYMENT_LOCKED_BY_CANCELLED_DOCUMENT';
          (error as any).details = {
            customerId,
            paymentId: entry.id,
            documentId: doc.id,
            documentCode: doc.code,
            allocatedAmount: alloc.allocatedAmount,
            refundAmount: refundEntry.amount
          };
          throw error;
        }
      }
    }

    if (!mockState.cancelledCustomerPayments) {
      mockState.cancelledCustomerPayments = [];
    }
    const cancelledRecord = {
      id: `cancel-${entry.id}-${Date.now()}`,
      customerId,
      paymentId: entry.id,
      documentCode: entry.documentCode,
      amount: entry.amount,
      cancelledAt: new Date().toISOString(),
      reason: options?.reason || options?.note || `Hủy phiếu thu ${entry.documentCode || entry.id}`,
      cancelledBy: 'Thu ngân',
      entry: { ...entry }
    };
    mockState.cancelledCustomerPayments.push(cancelledRecord);
    mockState.customerDebtEntries = mockState.customerDebtEntries.filter((e) => e.id !== entry.id);

    return {
      success: true,
      deletedEntryId: entry.id,
      deletedDocumentCode: entry.documentCode,
      deletedAmount: entry.amount,
      cancelledAt: cancelledRecord.cancelledAt,
      reason: cancelledRecord.reason,
      cancelledRecord,
      ledger: getMockCustomerLedger(customerId)
    };
  }

  return requestJson<CustomerPaymentDeleteResult>(`/api/customers/${encodeURIComponent(customerId)}/payments/${encodeURIComponent(paymentId)}`, {
    method: 'DELETE',
    ...(options ? { body: JSON.stringify(options) } : {})
  });
}

export async function listProducts(): Promise<Product[]> {
  if (useLocalMock) {
    return mockState.products;
  }

  const payload = await requestJson<{ items: Product[] }>('/api/pos/products');
  return payload.items;
}

export async function createProduct(payload: ProductPayload): Promise<Product> {
  if (useLocalMock) {
    mockState.productSequence += 1;
    const numericId = String(mockState.productSequence).padStart(6, '0');
    const product: Product = {
      id: `prod-${String(mockState.productSequence).padStart(3, '0')}`,
      code: payload.code?.trim() || `SP${numericId}`,
      name: payload.name,
      unit: payload.unit || 'cái',
      basePrice: Number(payload.basePrice ?? 0),
      category: payload.category || 'Chưa phân loại',
      stockOnHand: Number(payload.stockOnHand ?? 0)
    };

    mockState.products = [product, ...mockState.products];
    return product;
  }

  return requestJson<Product>('/api/pos/products', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function updateProduct(id: string, payload: Partial<Product>): Promise<Product> {
  if (useLocalMock) {
    const current = mockState.products.find((item) => item.id === id);
    if (!current) {
      throw new Error('Product not found');
    }

    if (payload.stockOnHand !== undefined && Number(payload.stockOnHand) !== Number(current.stockOnHand)) {
      throw new Error('Tồn kho không thể sửa trong hồ sơ hàng hóa. Hãy dùng phiếu kiểm kho hoặc nghiệp vụ kho.');
    }
    const updated = { ...current, ...payload, stockOnHand: current.stockOnHand };
    mockState.products = mockState.products.map((item) => (item.id === id ? updated : item));
    return updated;
  }

  return requestJson<Product>(`/api/pos/products/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload)
  });
}

export async function listSuppliers(): Promise<Supplier[]> {
  if (useLocalMock) {
    return mockState.suppliers.map((supplier) => ({ ...supplier, active: supplier.active !== false }));
  }

  const payload = await requestJson<{ items: Supplier[] }>('/api/suppliers');
  return payload.items;
}

export async function updateSupplier(id: string, payload: Partial<Supplier>): Promise<Supplier> {
  if (useLocalMock) {
    const current = mockState.suppliers.find((item) => item.id === id);
    if (!current) {
      throw new Error('Supplier not found');
    }

    if (payload.code !== undefined) {
      const normalizedCode = String(payload.code).trim().toLowerCase();
      if (mockState.suppliers.some((item) => item.id !== id && item.code.trim().toLowerCase() === normalizedCode)) {
        throw new Error('SUPPLIER_CODE_EXISTS');
      }
    }
    const updated = { ...current, ...payload, active: payload.active ?? current.active ?? true };
    mockState.suppliers = mockState.suppliers.map((item) => (item.id === id ? updated : item));
    mockState.purchaseDocuments = mockState.purchaseDocuments.map((document) =>
      document.supplier.id === id ? { ...document, supplier: updated } : document
    );
    return updated;
  }

  return requestJson<Supplier>(`/api/suppliers/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload)
  });
}

export async function createSupplier(payload: Partial<Supplier> & { name: string }): Promise<Supplier> {
  if (useLocalMock) {
    const normalizedCode = payload.code?.trim().toLowerCase();
    if (normalizedCode && mockState.suppliers.some((item) => item.code.trim().toLowerCase() === normalizedCode)) {
      throw new Error('SUPPLIER_CODE_EXISTS');
    }
    const supplier: Supplier = {
      id: `supplier-${mockState.suppliers.length + 1}`,
      code: payload.code || `NCC${String(mockState.suppliers.length + 1).padStart(4, '0')}`,
      name: payload.name,
      phone: payload.phone,
      email: payload.email,
      address: payload.address,
      note: payload.note,
      companyName: payload.companyName,
      taxCode: payload.taxCode,
      active: payload.active ?? true,
      totalPurchases: 0,
      debt: payload.debt ?? 0,
      createdAt: new Date().toISOString()
    };
    mockState.suppliers = [supplier, ...mockState.suppliers];
    return supplier;
  }

  return requestJson<Supplier>('/api/suppliers', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function deleteSupplier(id: string): Promise<void> {
  if (useLocalMock) {
    const supplier = mockState.suppliers.find((item) => item.id === id);
    if (!supplier) {
      throw new Error('Supplier was not found.');
    }
    if (Math.abs(supplier.debt ?? 0) > 0.001) {
      throw new Error('Không thể xóa nhà cung cấp còn công nợ.');
    }
    const hasPurchases = (mockState.purchaseDocuments ?? []).some((doc) => doc.supplier?.id === id);
    if (hasPurchases) {
      throw new Error('Không thể xóa nhà cung cấp đã phát sinh giao dịch hoặc lịch sử công nợ. Vui lòng sử dụng tính năng Ngừng hoạt động.');
    }
    mockState.suppliers = mockState.suppliers.filter((supplier) => supplier.id !== id);
    return;
  }

  await requestJson<{ ok: true }>(`/api/suppliers/${id}`, {
    method: 'DELETE'
  });
}

export async function getSupplierLedger(supplierId: string): Promise<SupplierLedger> {
  if (useLocalMock) {
    const supplier = mockState.suppliers.find((item) => item.id === supplierId) ?? mockState.suppliers[0];
    return {
      supplier,
      summary: {
        totalPurchases: 0,
        totalReturns: 0,
        outstandingDebt: supplier.debt ?? 0
      },
      debtLedger: [],
      history: []
    };
  }

  return requestJson<SupplierLedger>(`/api/suppliers/${supplierId}/ledger`);
}

export async function createSupplierPayment(supplierId: string, payload: { amount: number; paymentMethod: string; note?: string; group?: string }): Promise<SupplierLedger> {
  if (useLocalMock) {
    const supplier = mockState.suppliers.find((item) => item.id === supplierId) ?? mockState.suppliers[0];
    const updated = {
      ...supplier,
      debt: Math.max(0, Number(supplier.debt ?? 0) - Number(payload.amount ?? 0))
    };
    mockState.suppliers = mockState.suppliers.map((item) => (item.id === supplierId ? updated : item));
    if (!mockState.supplierDebtEntries) {
      mockState.supplierDebtEntries = [];
    }
    mockState.supplierDebtEntries.push({
      id: `spay-${Date.now()}`,
      supplierId,
      documentId: `spay-${Date.now()}`,
      documentCode: `PC${String(Date.now()).slice(-6)}`,
      entryType: 'supplier_payment',
      amount: payload.amount,
      direction: 'decrease',
      createdAt: new Date().toISOString(),
      paymentMethod: payload.paymentMethod || 'cash',
      note: payload.note || `Thanh toán nhà cung cấp (${payload.paymentMethod || 'cash'})`
    });
    return getSupplierLedger(supplierId);
  }

  return requestJson<SupplierLedger>(`/api/suppliers/${supplierId}/payments`, {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function listStaff(): Promise<StaffMember[]> {
  if (useLocalMock) {
    return mockState.staff;
  }

  const payload = await requestJson<{ items: StaffMember[] }>('/api/staff');
  return payload.items;
}

export async function createStaff(payload: Partial<StaffMember> & { name: string }): Promise<StaffMember> {
  if (useLocalMock) {
    mockState.staffSequence += 1;
    const staff: StaffMember = {
      id: `staff-${mockState.staffSequence}`,
      code: payload.code || `NV${String(mockState.staffSequence).padStart(4, '0')}`,
      name: payload.name,
      phone: payload.phone,
      department: payload.department || 'Bán hàng',
      status: payload.status || 'active',
      createdAt: new Date().toISOString()
    };
    mockState.staff = [staff, ...mockState.staff];
    return staff;
  }

  return requestJson<StaffMember>('/api/staff', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function updateStaff(id: string, payload: Partial<StaffMember>): Promise<StaffMember> {
  if (useLocalMock) {
    const current = mockState.staff.find((item) => item.id === id);
    if (!current) {
      throw new Error('Staff not found');
    }
    const updated = { ...current, ...payload };
    mockState.staff = mockState.staff.map((item) => (item.id === id ? updated : item));
    return updated;
  }

  return requestJson<StaffMember>(`/api/staff/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload)
  });
}

export async function deleteStaff(id: string): Promise<void> {
  if (useLocalMock) {
    mockState.staff = mockState.staff.filter((item) => item.id !== id);
    return;
  }

  await requestJson<{ ok: true }>(`/api/staff/${id}`, {
    method: 'DELETE'
  });
}

export async function listBusinessOrders(): Promise<BusinessOrderState[]> {
  if (useLocalMock) {
    return mockState.businessOrders;
  }

  const payload = await requestJson<{ items: BusinessOrderState[] }>('/api/orders/business');
  return payload.items;
}

export async function createBusinessOrder(payload: { customerId?: string; items?: BusinessOrderState['items']; paidAmount?: number; paymentMethod?: string; deliveryDate?: string; deliveryAddress?: string; note?: string; group?: string }): Promise<BusinessOrderState> {
  if (useLocalMock) {
    mockState.businessOrderSequence += 1;
    const customer = mockState.customers.find((item) => item.id === payload.customerId) ?? mockState.customers[0];
    const items = recalculateLineItems(payload.items ?? []);
    const total = items.reduce((sum, item) => sum + item.total, 0);
    const order: BusinessOrderState = {
      id: `order-${mockState.businessOrderSequence}`,
      code: `DH${String(mockState.businessOrderSequence).padStart(4, '0')}`,
      status: 'draft',
      customer,
      items,
      paidAmount: Math.min(Math.max(0, Number(payload.paidAmount ?? 0)), total),
      paymentMethod: payload.paymentMethod as BusinessOrderState['paymentMethod'],
      deliveryDate: payload.deliveryDate,
      deliveryAddress: payload.deliveryAddress,
      note: payload.note,
      createdAt: new Date().toISOString()
    };
    mockState.businessOrders = [order, ...mockState.businessOrders];
    return order;
  }

  return requestJson<BusinessOrderState>('/api/orders/business', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function patchBusinessOrder(id: string, payload: Partial<BusinessOrderState> & { customerId?: string }): Promise<BusinessOrderState> {
  if (useLocalMock) {
    const current = mockState.businessOrders.find((item) => item.id === id);
    if (!current) {
      throw new Error('Order not found');
    }
    const customer = mockState.customers.find((item) => item.id === payload.customerId) ?? payload.customer ?? current.customer;
    const items = payload.items ? recalculateLineItems(payload.items) : current.items;
    const total = items.reduce((sum, item) => sum + item.total, 0);
    const updated = {
      ...current,
      ...payload,
      customer,
      items,
      paidAmount: Math.min(Math.max(0, Number(payload.paidAmount ?? current.paidAmount)), total)
    };
    mockState.businessOrders = mockState.businessOrders.map((item) => (item.id === id ? updated : item));
    return updated;
  }

  return requestJson<BusinessOrderState>(`/api/orders/business/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload)
  });
}

export async function completeBusinessOrder(id: string): Promise<BusinessOrderState> {
  if (useLocalMock) {
    const current = mockState.businessOrders.find((item) => item.id === id);
    if (!current) {
      throw new Error('Không tìm thấy đơn đặt hàng.');
    }
    const customerId = current.customer?.id;
    const customerCode = current.customer?.code?.trim().toUpperCase();
    const isGuest = !customerId || customerId === 'guest-new' || customerId === 'KH_MOI' || customerId === 'cust-guest' || customerCode === 'KH_MOI';
    const total = current.items.reduce((sum, item) => sum + item.total, 0);
    if (isGuest && Number(current.paidAmount ?? 0) < total) {
      throw new Error(`Khách lẻ phải thanh toán đủ trước khi hoàn tất đơn đặt hàng. Còn thiếu ${Math.max(0, total - Number(current.paidAmount ?? 0))}.`);
    }
    return patchBusinessOrder(id, { status: 'completed', completedAt: new Date().toISOString() });
  }

  return requestJson<BusinessOrderState>(`/api/orders/business/${id}/complete`, {
    method: 'POST',
    body: JSON.stringify({})
  });
}

export async function cancelBusinessOrder(id: string, options: { depositHandling?: 'refund' | 'retain'; note?: string; group?: string } = {}): Promise<BusinessOrderState> {
  if (useLocalMock) {
    return patchBusinessOrder(id, { status: 'cancelled', depositHandling: options.depositHandling ?? 'retain', note: options.note });
  }

  return requestJson<BusinessOrderState>(`/api/orders/business/${id}/cancel`, {
    method: 'POST',
    body: JSON.stringify(options)
  });
}

export async function convertBusinessOrderToInvoice(id: string): Promise<PosDocumentState> {
  if (useLocalMock) {
    const order = mockState.businessOrders.find((item) => item.id === id);
    const document = await createPosDocument({ kind: 'sales', customerId: order?.customer.id });
    const orderTotal = (order?.items ?? []).reduce((sum, item) => sum + (item.total != null ? roundMoney(item.total) : multiplyQtyPrice(item.quantity ?? 0, item.price ?? 0)), 0);
    const updated = await patchPosDocument(document.id, {
      items: order?.items ?? [],
      note: order?.note,
      orderId: order?.id,
      orderDepositAmount: Math.min(order?.paidAmount ?? 0, orderTotal)
    }, document.version ?? 1);
    mockState.businessOrders = mockState.businessOrders.map((item) => (item.id === id ? { ...item, status: 'converted', invoiceId: updated.id } : item));
    return updated;
  }

  return requestJson<PosDocumentState>(`/api/orders/business/${id}/convert-to-invoice`, {
    method: 'POST',
    body: JSON.stringify({})
  });
}

export async function listPurchaseDocuments(): Promise<PurchaseDocumentState[]> {
  if (useLocalMock) {
    return mockState.purchaseDocuments;
  }

  const payload = await requestJson<{ items: PurchaseDocumentState[] }>('/api/purchases/documents');
  return payload.items;
}

export async function createPurchaseDocument(payload: { supplierId?: string; items?: PurchaseDocumentState['items']; paidAmount?: number; paymentMethod?: string }): Promise<PurchaseDocumentState> {
  if (useLocalMock) {
    mockState.purchaseSequence += 1;
    const supplier = mockState.suppliers.find((item) => item.id === payload.supplierId) ?? mockState.suppliers[0];
    if (!supplier) {
      throw new Error('Supplier not found');
    }

    const id = `pn-${String(mockState.purchaseSequence).padStart(4, '0')}`;
    const document: PurchaseDocumentState = {
      id,
      code: `PN${String(mockState.purchaseSequence).padStart(4, '0')}`,
      kind: 'purchase',
      status: 'draft',
      supplier,
      items: recalculateLineItems(payload.items ?? []),
      paidAmount: payload.paidAmount ?? 0,
      paymentMethod: payload.paymentMethod as PurchaseDocumentState['paymentMethod'],
      createdAt: new Date().toISOString()
    };
    mockState.purchaseDocuments = [document, ...mockState.purchaseDocuments];
    return document;
  }

  return requestJson<PurchaseDocumentState>('/api/purchases/documents', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function patchPurchaseDocument(id: string, patch: Partial<PurchaseDocumentState> & { supplierId?: string }): Promise<PurchaseDocumentState> {
  if (useLocalMock) {
    const current = mockState.purchaseDocuments.find((item) => item.id === id);
    if (!current) {
      throw new Error('Purchase document not found');
    }

    const supplier = mockState.suppliers.find((item) => item.id === patch.supplierId) ?? patch.supplier ?? current.supplier;
    const next = {
      ...current,
      ...patch,
      supplier,
      items: patch.items ? recalculateLineItems(patch.items) : current.items
    };
    mockState.purchaseDocuments = mockState.purchaseDocuments.map((item) => (item.id === id ? next : item));
    return next;
  }

  return requestJson<PurchaseDocumentState>(`/api/purchases/documents/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(patch)
  });
}

export async function completePurchaseDocument(id: string): Promise<PurchaseDocumentState> {
  if (useLocalMock) {
    const current = mockState.purchaseDocuments.find((item) => item.id === id);
    if (!current) {
      throw new Error('Purchase document not found');
    }

    const next = {
      ...current,
      status: 'completed' as const,
      completedAt: new Date().toISOString()
    };
    mockState.purchaseDocuments = mockState.purchaseDocuments.map((item) => (item.id === id ? next : item));
    if (next.paidAmount && next.paidAmount > 0) {
      if (!mockState.supplierDebtEntries) {
        mockState.supplierDebtEntries = [];
      }
      mockState.supplierDebtEntries.push({
        id: `${next.id}-purchase-payment`,
        supplierId: next.supplier?.id ?? 'default-supplier',
        documentId: next.id,
        documentCode: next.code,
        entryType: 'purchase_payment',
        amount: next.paidAmount,
        direction: 'decrease',
        createdAt: next.completedAt,
        paymentMethod: next.paymentMethod,
        note: 'Thanh toán ngay trên phiếu nhập hàng'
      });
    }
    return next;
  }

  return requestJson<PurchaseDocumentState>(`/api/purchases/documents/${id}/complete`, {
    method: 'POST',
    body: JSON.stringify({})
  });
}

export async function deletePurchaseDocument(id: string): Promise<{ success: boolean }> {
  if (useLocalMock) {
    mockState.purchaseDocuments = mockState.purchaseDocuments.filter((item) => item.id !== id && item.code !== id);
    return { success: true };
  }

  return requestJson<{ success: boolean }>(`/api/purchases/documents/${encodeURIComponent(id)}`, {
    method: 'DELETE'
  });
}

export async function listPurchaseReturns(): Promise<PurchaseReturnState[]> {
  if (useLocalMock) {
    return mockState.purchaseReturns;
  }

  const payload = await requestJson<{ items: PurchaseReturnState[] }>('/api/orders/purchase-returns');
  return payload.items;
}

export async function createPurchaseReturn(payload: { purchaseDocumentId?: string; supplierId?: string; items?: PurchaseReturnState['items']; paymentMethod?: PurchaseReturnState['paymentMethod']; note?: string; group?: string }): Promise<PurchaseReturnState> {
  if (useLocalMock) {
    mockState.purchaseReturnSequence += 1;
    const purchase = mockState.purchaseDocuments.find((item) => item.id === payload.purchaseDocumentId);
    const supplier = mockState.suppliers.find((item) => item.id === payload.supplierId) ?? purchase?.supplier ?? mockState.suppliers[0];
    const document: PurchaseReturnState = {
      id: `purchase-return-${mockState.purchaseReturnSequence}`,
      code: `THN${String(mockState.purchaseReturnSequence).padStart(4, '0')}`,
      kind: 'purchase-return',
      status: 'draft',
      supplier,
      supplierId: supplier.id,
      supplierName: supplier.name,
      items: recalculateLineItems(payload.items ?? purchase?.items ?? []),
      purchaseDocumentId: payload.purchaseDocumentId,
      paymentMethod: payload.paymentMethod ?? 'cash',
      createdAt: new Date().toISOString(),
      note: payload.note
    };
    mockState.purchaseReturns = [document, ...mockState.purchaseReturns];
    return document;
  }

  return requestJson<PurchaseReturnState>('/api/orders/purchase-returns', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function patchPurchaseReturn(id: string, payload: Partial<PurchaseReturnState> & { supplierId?: string }): Promise<PurchaseReturnState> {
  if (useLocalMock) {
    const current = mockState.purchaseReturns.find((item) => item.id === id);
    if (!current) {
      throw new Error('Purchase return not found');
    }
    const supplier = mockState.suppliers.find((item) => item.id === payload.supplierId) ?? payload.supplier ?? current.supplier;
    const updated = {
      ...current,
      ...payload,
      supplier,
      supplierId: supplier.id,
      supplierName: supplier.name,
      items: payload.items ? recalculateLineItems(payload.items) : current.items
    };
    mockState.purchaseReturns = mockState.purchaseReturns.map((item) => (item.id === id ? updated : item));
    return updated;
  }

  return requestJson<PurchaseReturnState>(`/api/orders/purchase-returns/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload)
  });
}

export async function completePurchaseReturn(id: string): Promise<PurchaseReturnState> {
  if (useLocalMock) {
    const current = mockState.purchaseReturns.find((item) => item.id === id);
    if (!current) {
      throw new Error('Purchase return not found');
    }
    const updated = { ...current, status: 'completed' as const, completedAt: new Date().toISOString() };
    mockState.purchaseReturns = mockState.purchaseReturns.map((item) => (item.id === id ? updated : item));
    return updated;
  }

  return requestJson<PurchaseReturnState>(`/api/orders/purchase-returns/${id}/complete`, {
    method: 'POST',
    body: JSON.stringify({})
  });
}

export async function deletePurchaseReturn(id: string): Promise<{ success: boolean }> {
  if (useLocalMock) {
    mockState.purchaseReturns = mockState.purchaseReturns.filter((item) => item.id !== id && item.code !== id);
    return { success: true };
  }

  return requestJson<{ success: boolean }>(`/api/orders/purchase-returns/${encodeURIComponent(id)}`, {
    method: 'DELETE'
  });
}

export async function listInventoryChecks(): Promise<InventoryCheckState[]> {
  if (useLocalMock) {
    return mockState.inventoryChecks;
  }

  const payload = await requestJson<{ items: InventoryCheckState[] }>('/api/inventory/checks');
  return payload.items;
}

export async function listWarehouses(): Promise<Warehouse[]> {
  if (useLocalMock) {
    return mockState.warehouses;
  }

  const payload = await requestJson<{ items: Warehouse[] }>('/api/inventory/warehouses');
  return payload.items;
}

export async function createWarehouse(payload: Partial<Warehouse>): Promise<Warehouse> {
  if (useLocalMock) {
    const code = String(payload.code || COMMON_INVENTORY_CHECK_CODE).trim().toUpperCase().replace(/\s+/g, '_');
    const existing = mockState.warehouses.find((warehouse) => warehouse.code === code);
    if (existing) {
      return existing;
    }
    const warehouse = { code, name: payload.name || code, active: payload.active ?? true, isDefault: code === COMMON_INVENTORY_CHECK_CODE };
    mockState.warehouses = [...mockState.warehouses, warehouse];
    return warehouse;
  }

  return requestJson<Warehouse>('/api/inventory/warehouses', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function createInventoryCheck(payload: { items?: InventoryCheckState['items']; note?: string; warehouseCode?: string; code?: string }): Promise<InventoryCheckState> {
  if (useLocalMock) {
    const warehouseCode = String(payload.warehouseCode || payload.code || COMMON_INVENTORY_CHECK_CODE).trim().toUpperCase().replace(/\s+/g, '_');
    const draft = mockState.inventoryChecks.find((item) => item.status === 'draft' && (item.warehouseCode || item.code) === warehouseCode);
    if (draft) {
      return draft;
    }
    mockState.inventoryCheckSequence += 1;
    const document: InventoryCheckState = {
      id: `inventory-check-${mockState.inventoryCheckSequence}`,
      code: warehouseCode,
      warehouseCode,
      status: 'draft',
      items: recalculateLineItems(payload.items ?? []),
      note: payload.note,
      createdAt: new Date().toISOString()
    };
    mockState.inventoryChecks = [document, ...mockState.inventoryChecks];
    return document;
  }

  return requestJson<InventoryCheckState>('/api/inventory/checks', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function patchInventoryCheck(id: string, payload: Partial<InventoryCheckState>): Promise<InventoryCheckState> {
  if (useLocalMock) {
    const current = mockState.inventoryChecks.find((item) => item.id === id);
    if (!current) {
      throw new Error('Inventory check not found');
    }
    const updated = {
      ...current,
      ...payload,
      items: payload.items ? recalculateLineItems(payload.items) : current.items
    };
    mockState.inventoryChecks = mockState.inventoryChecks.map((item) => (item.id === id ? updated : item));
    return updated;
  }

  return requestJson<InventoryCheckState>(`/api/inventory/checks/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload)
  });
}

export async function completeInventoryCheck(id: string): Promise<InventoryCheckState> {
  if (useLocalMock) {
    const current = mockState.inventoryChecks.find((item) => item.id === id);
    if (!current) {
      throw new Error('Inventory check not found');
    }
    const updated = { ...current, status: 'completed' as const, completedAt: new Date().toISOString() };
    mockState.inventoryChecks = mockState.inventoryChecks.map((item) => (item.id === id ? updated : item));
    return updated;
  }

  return requestJson<InventoryCheckState>(`/api/inventory/checks/${id}/complete`, {
    method: 'POST',
    body: JSON.stringify({})
  });
}

export function getTableExportUrl(kind: string, options?: { format?: string }): string {
  const token = getValidAuthToken();
  const storeCode = typeof window !== 'undefined' ? (localStorage.getItem('pos_store_code') || 'CS01') : 'CS01';
  const query = new URLSearchParams();
  if (options?.format) {
    query.set('format', options.format);
  }
  if (token) {
    query.set('token', token);
  }
  if (storeCode) {
    query.set('storeCode', storeCode);
  }
  const qs = query.toString();
  return buildAbsoluteApiUrl(`/api/export/table/${encodeURIComponent(kind)}${qs ? `?${qs}` : ''}`);
}

export async function previewCustomerImport(rows: Array<Record<string, unknown>>): Promise<{ ok: boolean; items: Customer[]; errors: Array<{ row: number; field: string; message: string }> }> {
  if (useLocalMock) {
    const errors: Array<{ row: number; field: string; message: string }> = [];
    const items: Customer[] = [];
    rows.forEach((row, i) => {
      const rowNum = i + 2;
      const name = String(row.name ?? '').trim();
      if (!name) {
        errors.push({ row: rowNum, field: 'name', message: 'Tên khách hàng không hợp lệ' });
        return;
      }
      items.push({
        id: `import-${Math.random().toString(36).substring(2, 9)}`,
        code: typeof row.code === 'string' && row.code ? row.code : `KH${Math.floor(Math.random() * 10000)}`,
        name,
        phone: typeof row.phone === 'string' ? row.phone : undefined,
        address: typeof row.address === 'string' ? row.address : undefined,
        group: typeof row.group === 'string' ? row.group : undefined,
        note: typeof row.note === 'string' ? row.note : undefined,
        debt: 0,
        creator: 'Nhập từ file',
        createdAt: new Date().toISOString()
      });
    });
    return { ok: errors.length === 0, items, errors };
  }

  return requestJson('/api/import/customers/preview', {
    method: 'POST',
    body: JSON.stringify({ rows })
  });
}

export async function commitCustomerImport(rows: Array<Record<string, unknown>>): Promise<Customer[]> {
  if (useLocalMock) {
    const preview = await previewCustomerImport(rows);
    if (!preview.ok) {
      throw new Error('Customer import has validation errors.');
    }
    const created = await Promise.all(
      preview.items.map((item) =>
        createCustomer({
          name: item.name,
          code: item.code,
          phone: item.phone,
          email: item.email,
          address: item.address,
          note: item.note,
          group: item.group
        })
      )
    );
    return created;
  }

  const payload = await requestJson<{ items: Customer[] }>('/api/import/customers/commit', {
    method: 'POST',
    body: JSON.stringify({ rows })
  });
  return payload.items;
}

export async function previewSupplierImport(rows: Array<Record<string, unknown>>): Promise<{ ok: boolean; items: Supplier[]; errors: Array<{ row: number; field: string; message: string }> }> {
  return requestJson('/api/import/suppliers/preview', {
    method: 'POST',
    body: JSON.stringify({ rows })
  });
}

export async function commitSupplierImport(rows: Array<Record<string, unknown>>): Promise<Supplier[]> {
  const payload = await requestJson<{ items: Supplier[] }>('/api/import/suppliers/commit', {
    method: 'POST',
    body: JSON.stringify({ rows })
  });
  return payload.items;
}

export async function previewProductImport(rows: Array<Record<string, unknown>>): Promise<{ ok: boolean; items: Product[]; errors: Array<{ row: number; field: string; message: string }> }> {
  return requestJson('/api/import/products/preview', {
    method: 'POST',
    body: JSON.stringify({ rows })
  });
}

export async function commitProductImport(rows: Array<Record<string, unknown>>): Promise<Product[]> {
  const payload = await requestJson<{ items: Product[] }>('/api/import/products/commit', {
    method: 'POST',
    body: JSON.stringify({ rows })
  });
  return payload.items;
}

export async function getDashboardReport(): Promise<DashboardReportDto> {
  if (useLocalMock) {
    return buildMockDashboardReport();
  }

  return requestJson<DashboardReportDto>('/api/reports/dashboard');
}

export async function getReportSummary(): Promise<ReportSummaryDto> {
  if (useLocalMock) {
    return buildMockReportSummary();
  }

  return requestJson<ReportSummaryDto>('/api/reports/summary');
}

export async function listCashbookEntries(): Promise<CashbookEntryDto[]> {
  if (useLocalMock) {
    return buildMockCashbookEntries().sort((a, b) => parseMockTimestamp(b.createdAt) - parseMockTimestamp(a.createdAt));
  }

  const payload = await requestJson<{ items: CashbookEntryDto[] }>('/api/cashbook/entries');
  return payload.items;
}

export async function createCashbookEntry(payload: CashbookEntryPayload): Promise<CashbookEntryDto> {
  if (useLocalMock) {
    const amount = Math.max(0, Number(payload.amount) || 0);
    const entry: CashbookEntryDto = {
      id: `manual-cashbook-${Date.now()}-${mockState.cashbookEntries.length + 1}`,
      code: `${payload.type === 'receipt' ? 'PT' : 'PC'}${String(mockState.cashbookEntries.length + 1).padStart(6, '0')}`,
      createdAt: new Date().toISOString(),
      partnerId: payload.partnerId,
      partnerName: payload.partnerName || 'Khach le',
      type: payload.type,
      amount,
      balance: 0,
      category: payload.category,
      paymentMethod: payload.paymentMethod,
      sourceType: 'manual',
      note: payload.note
    };
    mockState.cashbookEntries = [entry, ...mockState.cashbookEntries];
    return buildMockCashbookEntries().find((item) => item.id === entry.id) ?? entry;
  }

  return requestJson<CashbookEntryDto>('/api/cashbook/entries', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export interface UpdateCashbookEntryPayload {
  amount?: number;
  category?: string;
  partnerName?: string;
  paymentMethod?: string;
  note?: string;
}

export async function updateCashbookEntry(
  entryId: string,
  payload: UpdateCashbookEntryPayload
): Promise<CashbookEntryDto> {
  if (useLocalMock) {
    const idx = mockState.cashbookEntries.findIndex((e) => e.id === entryId || e.sourceId === entryId || e.code === entryId);
    if (idx === -1) {
      throw new Error('CASHBOOK_ENTRY_NOT_FOUND');
    }
    const current = mockState.cashbookEntries[idx];
    const updated: CashbookEntryDto = {
      ...current,
      ...(payload.amount !== undefined ? { amount: Math.max(0, Number(payload.amount) || 0) } : {}),
      ...(payload.category !== undefined ? { category: payload.category } : {}),
      ...(payload.partnerName !== undefined ? { partnerName: payload.partnerName } : {}),
      ...(payload.paymentMethod !== undefined ? { paymentMethod: payload.paymentMethod } : {}),
      ...(payload.note !== undefined ? { note: payload.note } : {})
    };
    mockState.cashbookEntries[idx] = updated;
    return buildMockCashbookEntries().find((item) => item.id === current.id) ?? updated;
  }

  return requestJson<CashbookEntryDto>(`/api/cashbook/entries/${encodeURIComponent(entryId)}`, {
    method: 'PUT',
    body: JSON.stringify(payload)
  });
}

export async function deleteCashbookEntry(entryId: string): Promise<{ deleted: boolean }> {
  if (useLocalMock) {
    const idx = mockState.cashbookEntries.findIndex((e) => e.id === entryId || e.sourceId === entryId || e.code === entryId);
    if (idx === -1) {
      throw new Error('CASHBOOK_ENTRY_NOT_FOUND');
    }
    mockState.cashbookEntries = mockState.cashbookEntries.filter((_, i) => i !== idx);
    return { deleted: true };
  }

  return requestJson<{ deleted: boolean }>(`/api/cashbook/entries/${encodeURIComponent(entryId)}`, {
    method: 'DELETE'
  });
}

export function getPosDocumentExportUrl(documentId: string): string {
  const token = getValidAuthToken();
  const storeCode = typeof window !== 'undefined' ? (localStorage.getItem('pos_store_code') || 'CS01') : 'CS01';
  const query = new URLSearchParams();
  if (token) {
    query.set('token', token);
  }
  if (storeCode) {
    query.set('storeCode', storeCode);
  }
  const qs = query.toString();
  return buildAbsoluteApiUrl(`/api/export/pos-documents/${encodeURIComponent(documentId)}${qs ? `?${qs}` : ''}`);
}

export function getPosDocumentPrintUrl(documentId: string): string {
  const token = getValidAuthToken();
  const storeCode = typeof window !== 'undefined' ? (localStorage.getItem('pos_store_code') || 'CS01') : 'CS01';
  const query = new URLSearchParams();
  if (token) {
    query.set('token', token);
  }
  if (storeCode) {
    query.set('storeCode', storeCode);
  }
  const qs = query.toString();
  return buildAbsoluteApiUrl(`/api/print/pos-documents/${encodeURIComponent(documentId)}${qs ? `?${qs}` : ''}`);
}

export async function printPosDocument(documentId: string): Promise<void> {
  if (useLocalMock) {
    return;
  }

  await requestJson(`/api/print/pos-documents/${encodeURIComponent(documentId)}`, {
    method: 'POST',
    body: JSON.stringify({})
  });
}

function isMobileClient(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function openZaloConversation(phone?: string): void {
  const cleanPhone = (phone || '').replace(/[^\d+]/g, '');
  let formatted = cleanPhone;
  if (formatted.startsWith('+84')) {
    formatted = '0' + formatted.slice(3);
  } else if (formatted.startsWith('84') && formatted.length >= 11) {
    formatted = '0' + formatted.slice(2);
  }

  const isMobile = isMobileClient();

  if (typeof window !== 'undefined') {
    if (isMobile) {
      // Case 1: Mobile (iOS Safari / Android)
      // Official Zalo Universal Link: on iOS/Android, this opens the Zalo mobile app directly.
      // Opened in a new window/tab to prevent replacing the POS app shell on iOS Safari.
      const zaloUrl = formatted ? `https://zalo.me/${formatted}` : 'https://zalo.me';
      const anchor = document.createElement('a');
      anchor.href = zaloUrl;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    } else {
      // Case 2: Desktop (Windows / macOS / Linux)
      // Native Zalo Desktop Protocol: opens the installed Zalo PC desktop app directly,
      // avoiding opening Zalo Web (chat.zalo.me login) in a browser tab.
      const appUrl = formatted ? `zalo://conversation?phone=${formatted}` : 'zalo://';
      const anchor = document.createElement('a');
      anchor.href = appUrl;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    }
  }
}

export async function getPosDocumentPdfBlob(
  documentId: string,
  payload?: any,
  printHtml?: string
): Promise<{ blob: Blob; filename: string }> {
  const docCode: string = String((payload as any)?.code || documentId || 'don-hang').replace(/[^a-zA-Z0-9._-]+/g, '-');
  const isReturn = (payload as any)?.kind === 'return' || (payload as any)?.businessKind === 'return';
  const defaultFilename = `${isReturn ? 'phieu-tra-hang' : 'hoa-don-ban-hang'}-${docCode}.pdf`;

  if (import.meta.env.MODE === 'test') {
    const mockContent = `%PDF-1.4 mock pdf for ${docCode}`;
    return {
      blob: new Blob([mockContent], { type: 'application/pdf' }),
      filename: defaultFilename
    };
  }

  const storeCode = typeof window !== 'undefined' ? (localStorage.getItem('pos_store_code') || 'CS01') : 'CS01';
  const docPayload = payload ? { ...payload, kind: isReturn ? 'return' : 'sales' } : undefined;

  let effectivePrintHtml = printHtml;
  if (!effectivePrintHtml && docPayload) {
    try {
      const { buildPosDocumentPrintHtml } = await import('./printEngine');
      effectivePrintHtml = buildPosDocumentPrintHtml(docPayload, docPayload?.customer, storeCode);
    } catch {
      // ignore
    }
  }

  // 1. Primary: Authoritative desktop server endpoint (Playwright Chromium vector PDF)
  const printPath = `/api/share-zalo/pos-documents/${encodeURIComponent(documentId)}?format=pdf`;
  const token = getValidAuthToken();

  const headers: Record<string, string> = {
    'Content-Type': 'application/json'
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  headers['x-store-code'] = storeCode;

  try {
    const response = await fetchWithTimeout(`${API_BASE_URL}${printPath}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(docPayload || effectivePrintHtml ? { document: docPayload, printHtml: effectivePrintHtml } : {})
    }, DOWNLOAD_API_TIMEOUT_MS);

    notifyUnauthorizedSession(printPath, response.status);

    if (response.ok) {
      const blob = await response.blob();
      const disposition = response.headers.get('content-disposition');
      let filename = defaultFilename;
      if (disposition) {
        const match = /filename\*?=['"]?(?:UTF-\d['"]*)?([^;\r\n"']*)['"]?/i.exec(disposition);
        if (match && match[1]) {
          try {
            filename = decodeURIComponent(match[1].trim());
          } catch {
            filename = match[1].trim();
          }
        }
      }
      return { blob, filename };
    }
  } catch (netErr) {
    console.warn('Server PDF fetch failed, falling back to client-side generator:', netErr);
  }

  // 2. Client-side fallback if server is unreachable (offline / network issue)
  if (effectivePrintHtml && typeof window !== 'undefined') {
    try {
      const { generateClientPdfBlobFromHtml } = await import('./clientPdfGenerator');
      const clientResult = await generateClientPdfBlobFromHtml(effectivePrintHtml, {
        filename: defaultFilename
      });
      if (clientResult && clientResult.blob) {
        return clientResult;
      }
    } catch (clientErr) {
      console.warn('Client-side fallback PDF generation error:', clientErr);
    }
  }

  throw new Error('Không thể tạo file PDF từ hóa đơn.');
}

export async function generateClientInvoiceImageBlob(
  html: string,
  options?: import('./clientPdfGenerator').GenerateClientImageOptions
): Promise<Blob | null> {
  const mod = await import('./clientPdfGenerator');
  return mod.generateClientInvoiceImageBlob(html, options);
}

export async function copyImageBlobToClipboard(imageBlob: Blob): Promise<boolean> {
  const mod = await import('./clientPdfGenerator');
  return mod.copyImageBlobToClipboard(imageBlob);
}

export async function shareZaloPosDocument(documentId: string, payload?: any, printHtml?: string): Promise<{ ok: boolean; phone?: string; downloaded?: boolean; copiedImage?: boolean }> {
  const phone: string = (payload as any)?.customer?.phone || (payload as any)?.customerPhone || '';
  const printPath = `/api/share-zalo/pos-documents/${encodeURIComponent(documentId)}`;
  const token = getValidAuthToken();
  const storeCode = typeof window !== 'undefined' ? (localStorage.getItem('pos_store_code') || 'CS01') : 'CS01';

  const isLocal = typeof window !== 'undefined' &&
    (window.location.hostname === '127.0.0.1' ||
     window.location.hostname === 'localhost' ||
     window.location.hostname === '::1' ||
     window.location.hostname === '[::1]');

  if (isLocal) {
    try {
      const result = await requestJson<{ ok: boolean; phone?: string }>(printPath, {
        method: 'POST',
        body: JSON.stringify({ document: payload, printHtml })
      });
      return { ok: true, phone: result.phone || phone, downloaded: false, copiedImage: false };
    } catch {
      // Local clipboard copy failed; proceed to download branch below
    }
  }

  const isMobile = isMobileClient();

  // Desktop on remote server (e.g. Render / Cloud):
  // Option 1: Render the invoice as a crisp PNG image and copy to system clipboard
  // so the cashier only has to press Ctrl + V in Zalo PC without downloading or searching for files.
  if (!isLocal && !isMobile) {
    let effectivePrintHtml = printHtml;
    if (!effectivePrintHtml && payload) {
      try {
        const isReturn = (payload as any)?.kind === 'return' || (payload as any)?.businessKind === 'return';
        const docPayload = { ...payload, kind: isReturn ? 'return' : 'sales' };
        const { buildPosDocumentPrintHtml } = await import('./printEngine');
        effectivePrintHtml = buildPosDocumentPrintHtml(docPayload, docPayload?.customer, storeCode);
      } catch {
        // fallback
      }
    }

    if (effectivePrintHtml) {
      try {
        const { generateClientInvoiceImageBlob, copyImageBlobToClipboard } = await import('./clientPdfGenerator');
        const imageBlob = await generateClientInvoiceImageBlob(effectivePrintHtml);
        if (imageBlob) {
          const copied = await copyImageBlobToClipboard(imageBlob);
          if (copied) {
            return { ok: true, phone, downloaded: false, copiedImage: true };
          }
        }
      } catch (imageErr) {
        console.warn('Failed to copy invoice image to clipboard, falling back to PDF download:', imageErr);
      }
    }
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json'
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  headers['x-store-code'] = storeCode;

  const options: RequestInit = {
    method: 'POST',
    headers,
    body: JSON.stringify(payload || printHtml ? { document: payload, printHtml } : {})
  };

  const docCode: string = (payload as any)?.code ?? documentId;
  const filename = `hoadon-${docCode}.pdf`;

  let blob: Blob | null = null;
  let effectiveFilename = filename;

  // Try server first with authenticated headers
  try {
    const response = await fetchWithTimeout(`${API_BASE_URL}${printPath}?format=pdf`, options, DOWNLOAD_API_TIMEOUT_MS);
    notifyUnauthorizedSession(printPath, response.status);
    if (response && response.ok) {
      blob = await response.blob();
      const disposition = response.headers?.get('content-disposition');
      if (disposition) {
        const match = /filename\*?=['"]?(?:UTF-\d['"]*)?([^;\r\n"']*)['"]?/i.exec(disposition);
        if (match && match[1]) {
          try {
            effectiveFilename = decodeURIComponent(match[1].trim());
          } catch {
            effectiveFilename = match[1].trim();
          }
        }
      }
    }
  } catch {
    // Server fetch interrupted or network issue
  }

  // If server PDF failed or unavailable, fallback to client-side in-browser generation
  if (!blob) {
    try {
      const clientPdf = await getPosDocumentPdfBlob(documentId, payload, printHtml);
      blob = clientPdf.blob;
      effectiveFilename = clientPdf.filename || filename;
    } catch {
      // Proceed cleanly
    }
  }

  if (blob) {
    // Only invoke Web Share API on mobile devices (iOS Safari, Android) where native apps (like Zalo)
    // are registered in the mobile share sheet.
    // Desktop Windows/macOS/Linux should NEVER call navigator.share because OS dialogs
    // (such as Windows 10/11 Share Flyout) do not support desktop Win32 Zalo and block user flow.
    const isMobile = isMobileClient();

    if (isMobile && typeof navigator !== 'undefined' && typeof File !== 'undefined' && navigator.canShare) {
      try {
        const file = new File([blob], effectiveFilename, { type: 'application/pdf' });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: `Hóa đơn ${docCode}`,
            files: [file]
          });
          return { ok: true, phone, downloaded: true };
        }
      } catch {
        // Native share cancelled or aborted; continue to browser download fallback
      }
    }

    // Browser download (Standard on Desktop, Fallback on Mobile)
    if (typeof window !== 'undefined' && typeof window.URL?.createObjectURL === 'function') {
      const blobUrl = window.URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = blobUrl;
      anchor.download = effectiveFilename;
      anchor.rel = 'noopener noreferrer';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => window.URL.revokeObjectURL(blobUrl), 2000);
    }

    return { ok: true, phone, downloaded: true };
  }

  return { ok: true, phone, downloaded: false };
}

export async function printPaymentReceipt(receiptId: string): Promise<void> {
  if (useLocalMock) {
    return;
  }

  await requestJson(`/api/print/payment-receipts/${encodeURIComponent(receiptId)}`, {
    method: 'POST',
    body: JSON.stringify({})
  });
}

export async function printCustomerHistory(customerId: string, fromDate: string, toDate: string, filter: 'all' | 'sales' | 'return' = 'all'): Promise<void> {
  if (useLocalMock) {
    return;
  }

  await requestJson(`/api/print/customer-history/${encodeURIComponent(customerId)}`, {
    method: 'POST',
    body: JSON.stringify({ fromDate, toDate, filter })
  });
}

export interface CustomerHistoryPreviewResponse {
  ok: boolean;
  previewId: string;
  pdfUrl: string;
  title?: string;
}

export type PrintPreviewResponse = CustomerHistoryPreviewResponse;

export async function requestCustomerHistoryPreview(
  customerId: string,
  fromDate: string,
  toDate: string,
  filter: 'all' | 'sales' | 'return' = 'all'
): Promise<CustomerHistoryPreviewResponse> {
  if (useLocalMock) {
    return { ok: true, previewId: 'mock-preview-id', pdfUrl: '' };
  }

  return requestJson<CustomerHistoryPreviewResponse>(`/api/print-preview/customer-history/${encodeURIComponent(customerId)}`, {
    method: 'POST',
    body: JSON.stringify({ fromDate, toDate, filter })
  });
}

export interface CustomerHistoryPrintDataResponse {
  ok: boolean;
  payload: any;
  defaultTemplate: any;
  renderedHtml: string;
  fullDocumentHtml: string;
}

export async function fetchCustomerHistoryPrintData(
  customerId: string,
  fromDate: string,
  toDate: string,
  filter: 'all' | 'sales' | 'return' = 'all',
  template?: any
): Promise<CustomerHistoryPrintDataResponse> {
  if (useLocalMock) {
    return {
      ok: true,
      payload: {
        header: { customerName: 'Khách hàng', address: '', phone: '' },
        lines: [],
        summary: { totalLabel: 'CỘNG', linesTotal: 0 }
      },
      defaultTemplate: {},
      renderedHtml: '<div>Mock Preview</div>',
      fullDocumentHtml: '<div>Mock Preview</div>'
    };
  }

  return requestJson<CustomerHistoryPrintDataResponse>(`/api/print-engine/customer-history/${encodeURIComponent(customerId)}`, {
    method: 'POST',
    body: JSON.stringify({ fromDate, toDate, filter, template })
  });
}

export async function requestPosDocumentPreview(
  documentId: string,
  document?: PosDocumentState
): Promise<PrintPreviewResponse> {
  if (useLocalMock) {
    return { ok: true, previewId: 'mock-pos-preview-id', pdfUrl: '', title: 'Bản in chứng từ' };
  }

  return requestJson<PrintPreviewResponse>(`/api/print-preview/pos-documents/${encodeURIComponent(documentId)}`, {
    method: 'POST',
    body: JSON.stringify(document ? { document } : {})
  });
}

export async function requestPaymentReceiptPreview(
  receiptId: string
): Promise<PrintPreviewResponse> {
  if (useLocalMock) {
    return { ok: true, previewId: 'mock-receipt-preview-id', pdfUrl: '', title: 'Phiếu thu' };
  }

  return requestJson<PrintPreviewResponse>(`/api/print-preview/payment-receipts/${encodeURIComponent(receiptId)}`, {
    method: 'POST',
    body: JSON.stringify({})
  });
}

export async function fetchPaymentReceiptDetail(
  receiptId: string
): Promise<{ ok: boolean; receipt: any }> {
  return requestJson<{ ok: boolean; receipt: any }>(`/api/print-engine/payment-receipts/${encodeURIComponent(receiptId)}`);
}

export async function printPreview(previewId: string): Promise<{ ok: boolean; printed: boolean }> {
  if (useLocalMock) {
    return { ok: true, printed: true };
  }

  return requestJson<{ ok: boolean; printed: boolean }>(`/api/print-preview/${encodeURIComponent(previewId)}/print`, {
    method: 'POST',
    body: JSON.stringify({})
  });
}

export async function cancelPreview(previewId: string): Promise<{ ok: boolean; cancelled: boolean }> {
  if (useLocalMock) {
    return { ok: true, cancelled: true };
  }

  return requestJson<{ ok: boolean; cancelled: boolean }>(`/api/print-preview/${encodeURIComponent(previewId)}/cancel`, {
    method: 'POST',
    body: JSON.stringify({})
  });
}

export function getPreviewFileUrl(previewId: string): string {
  return buildAbsoluteApiUrl(`/api/print-preview/${encodeURIComponent(previewId)}/file`);
}

export const printCustomerHistoryPreview = printPreview;
export const cancelCustomerHistoryPreview = cancelPreview;
export const getCustomerHistoryPreviewFileUrl = getPreviewFileUrl;

export type CustomerDebtStatementRow = {
  rowKind?: 'transaction' | 'item' | 'note' | 'opening';
  date: string;
  documentCode: string;
  documentType: 'opening' | 'sales' | 'payment' | 'return' | 'refund' | 'reversal' | 'exchange' | 'adjustment' | 'credit_offset';
  description: string;
  productCode?: string;
  productName?: string;
  unit?: string;
  quantity?: number | null;
  unitPrice?: number | null;
  discount?: number | null;
  vat?: number | null;
  finalPrice?: number | null;
  lineTotal?: number | null;
  debtIncrease?: number | null;
  debtDecrease?: number | null;
  displayAmount: number | null;
  paidAmount: number | null;
  financialEffect: number;
  runningBalanceAfter: number | null;
  note?: string;
};

export type CustomerDebtStatementTransaction = {
  header: CustomerDebtStatementRow;
  items: CustomerDebtStatementRow[];
  financialEffect: number;
};

export type CustomerDebtStatement = {
  customer: {
    id: string;
    code?: string;
    name: string;
    phone: string;
    address: string;
  };
  fromDate: string;
  toDate: string;
  openingBalance: number;
  openingDebt?: number;
  openingCredit?: number;
  closingBalance: number;
  closingDebt?: number;
  closingCredit?: number;
  totalDebtIncrease?: number;
  totalDebtDecrease?: number;
  totalRefundIncrease?: number;
  totalSales: number;
  totalPaid: number;
  transactions?: CustomerDebtStatementTransaction[];
  rows: CustomerDebtStatementRow[];
};

export type CustomerDebtSummaryItem = {
  id: string;
  code: string;
  name: string;
  phone: string;
  address: string;
  openingBalance: number;
  salesIncrease: number;
  refundIncrease?: number;
  debtIncrease?: number;
  periodPaid: number;
  periodReduction: number;
  debtDecrease: number;
  closingBalance: number;
  openingDebt: number;
  periodSales: number;
  closingDebt: number;
};

export type CustomerDebtSummaryReport = {
  fromDate: string;
  toDate: string;
  customers: CustomerDebtSummaryItem[];
  summary: {
    totalOpening: number;
    totalIncrease: number;
    totalSales?: number;
    totalRefundIncrease?: number;
    totalPaid: number;
    totalReduction: number;
    totalDecrease: number;
    totalClosing: number;
  };
  totalOpeningDebt: number;
  totalIncrease?: number;
  totalSales: number;
  totalRefundIncrease?: number;
  totalPaid: number;
  totalReduction?: number;
  totalDecrease: number;
  totalClosingDebt: number;
};

export async function fetchCustomerDebtSummaryReport(params: {
  fromDate?: string;
  toDate?: string;
  customerId?: string;
} = {}): Promise<CustomerDebtSummaryReport> {
  const query = new URLSearchParams();
  if (params.fromDate) query.set('fromDate', params.fromDate);
  if (params.toDate) query.set('toDate', params.toDate);
  if (params.customerId) query.set('customerId', params.customerId);
  return requestJson<CustomerDebtSummaryReport>(`/api/pos/debt-reports/summary?${query.toString()}`);
}

export async function fetchCustomerDebtStatement(params: {
  customerId: string;
  fromDate?: string;
  toDate?: string;
}): Promise<CustomerDebtStatement> {
  const query = new URLSearchParams();
  query.set('customerId', params.customerId);
  if (params.fromDate) query.set('fromDate', params.fromDate);
  if (params.toDate) query.set('toDate', params.toDate);
  return requestJson<CustomerDebtStatement>(`/api/pos/debt-reports/statement?${query.toString()}`);
}

/** @deprecated Legacy Excel preview endpoint. The server returns HTTP 410; use printDebtStatementDirectly. */
export async function previewCustomerDebtStatement(params: {
  customerId: string;
  fromDate?: string;
  toDate?: string;
}): Promise<PrintPreviewResponse> {
  return requestJson<PrintPreviewResponse>('/api/print-preview/debt-statement', {
    method: 'POST',
    body: JSON.stringify(params)
  });
}

/** @deprecated Legacy Excel preview endpoint. The server returns HTTP 410; use printDebtSummaryDirectly. */
export async function previewCustomerDebtSummary(params: {
  fromDate?: string;
  toDate?: string;
  customerId?: string;
} = {}): Promise<PrintPreviewResponse> {
  return requestJson<PrintPreviewResponse>('/api/print-preview/debt-summary', {
    method: 'POST',
    body: JSON.stringify(params)
  });
}

/** @deprecated Legacy Excel print endpoint. The server returns HTTP 410; use printDebtStatementDirectly. */
export async function printCustomerDebtStatement(params: {
  customerId: string;
  fromDate?: string;
  toDate?: string;
}): Promise<{ ok: boolean; printed: boolean }> {
  return requestJson<{ ok: boolean; printed: boolean }>('/api/print/debt-statement', {
    method: 'POST',
    body: JSON.stringify(params)
  });
}

/** @deprecated Legacy Excel print endpoint. The server returns HTTP 410; use printDebtSummaryDirectly. */
export async function printCustomerDebtSummary(params: {
  fromDate?: string;
  toDate?: string;
  customerId?: string;
} = {}): Promise<{ ok: boolean; printed: boolean }> {
  return requestJson<{ ok: boolean; printed: boolean }>('/api/print/debt-summary', {
    method: 'POST',
    body: JSON.stringify(params)
  });
}


export function getPurchaseDocumentExportUrl(documentId: string): string {
  const token = getValidAuthToken();
  const storeCode = typeof window !== 'undefined' ? (localStorage.getItem('pos_store_code') || 'CS01') : 'CS01';
  const query = new URLSearchParams();
  if (token) {
    query.set('token', token);
  }
  if (storeCode) {
    query.set('storeCode', storeCode);
  }
  const qs = query.toString();
  return buildAbsoluteApiUrl(`/api/export/purchases/${encodeURIComponent(documentId)}${qs ? `?${qs}` : ''}`);
}

export async function assignCustomerLocally(document: PosDocumentState, customerIdOrQuery: string): Promise<PosDocumentState> {
  const normalized = normalizeSearchText(customerIdOrQuery);
  const customer =
    mockState.customers.find((item) => item.id === customerIdOrQuery) ??
    mockState.customers.find((item) => normalizeSearchText(item.code) === normalized) ??
    mockState.customers.find(
      (item) =>
        normalizeSearchText(item.name).includes(normalized) ||
        normalizeSearchText(item.code).includes(normalized) ||
        (item.phone ?? '').includes(normalized)
    );

  if (!customer) {
    throw new Error('Customer not found');
  }

  return assignCustomerToDocument(document, customer);
}

export function __resetMockApi() {
  mockState = createMockState();
}

export type TenantInfo = {
  code: string;
  name: string;
};

const cachedTenantNames = new Map<string, string>();

function rememberTenants(tenants: TenantInfo[]) {
  for (const t of tenants || []) {
    if (t?.code && t?.name) {
      cachedTenantNames.set(t.code.toUpperCase(), t.name);
    }
  }
}

function resolveStoreDisplayName(storeCode: string): string {
  const code = (storeCode || 'CS01').toUpperCase();
  if (code === 'ADMIN') return 'ADMIN';
  const cached = cachedTenantNames.get(code);
  if (cached) return cached;
  if (code === 'CS01') return 'Chi nhánh Trung tâm';
  if (code === 'CS02') return 'Chi nhánh Thủ Đức';
  return `Cơ sở ${code}`;
}

export async function listTenants(): Promise<TenantInfo[]> {
  if (!useLocalMock && typeof sessionStorage !== 'undefined') {
    try {
      const raw = sessionStorage.getItem(TENANTS_SESSION_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { savedAt: number; tenants: TenantInfo[] };
        if (parsed && Array.isArray(parsed.tenants) && parsed.tenants.length > 0 && Date.now() - parsed.savedAt < TENANTS_SESSION_CACHE_TTL_MS) {
          rememberTenants(parsed.tenants);
          return parsed.tenants;
        }
      }
    } catch {}
  }

  try {
    const data = await requestJson<{ ok: boolean; tenants: TenantInfo[] }>('/api/auth/tenants');
    const tenants = data.tenants || [];
    rememberTenants(tenants);
    if (!useLocalMock && typeof sessionStorage !== 'undefined' && tenants.length > 0) {
      try {
        sessionStorage.setItem(TENANTS_SESSION_CACHE_KEY, JSON.stringify({ savedAt: Date.now(), tenants }));
      } catch {}
    }
    return tenants;
  } catch {
    return [
      { code: 'CS01', name: 'Chi nhánh Trung tâm' },
      { code: 'CS02', name: 'Chi nhánh Thủ Đức' }
    ];
  }
}

export async function login(
  storeCode: string,
  code: string,
  pin: string
): Promise<{ token: string; user: any; store: any }> {
  const isOwnerLogin = code.trim().toLowerCase() === 'owner' || code.trim().toLowerCase() === 'admin';
  const targetCode = isOwnerLogin ? 'ADMIN' : (storeCode || 'CS01').toUpperCase();
  const data = await requestJson<{ ok: boolean; token: string; user: any; store: any }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      storeCode: targetCode,
      username: code,
      code,
      password: pin,
      pin
    }),
    headers: { 'x-store-code': targetCode }
  });

  if (data.ok && typeof window !== 'undefined') {
    // Clear any prior session or tenant artifacts completely
    clearAuthSession();
    const isOwner = data.user?.role === 'owner' || data.user?.code === 'owner' || data.user?.username === 'owner';
    const effectiveStoreCode = isOwner ? 'ADMIN' : (data.store?.code || targetCode);
    if (data.store?.code && data.store?.name) {
      rememberTenants([{ code: data.store.code, name: data.store.name }]);
    }
    const effectiveStore = isOwner
      ? { code: 'ADMIN', name: 'ADMIN' }
      : (data.store || { code: effectiveStoreCode, name: resolveStoreDisplayName(effectiveStoreCode) });

    localStorage.setItem('pos_store_code', effectiveStoreCode);
    localStorage.setItem('pos_auth_token', data.token);
    localStorage.setItem('pos_auth_user', JSON.stringify(data.user));
    localStorage.setItem('pos_store_info', JSON.stringify(effectiveStore));
    window.dispatchEvent(new CustomEvent('auth_change', { detail: { reason: 'login_success' } }));
  }

  return { token: data.token, user: data.user, store: data.store };
}

export function logout(): void {
  if (typeof window !== 'undefined') {
    clearAuthSession();
    window.dispatchEvent(new CustomEvent('auth_change', { detail: { reason: 'logout' } }));
  }
}

export function getCurrentStoreInfo(): TenantInfo {
  if (typeof window === 'undefined') return { code: 'CS01', name: 'Cơ sở 1' };
  try {
    const userStr = localStorage.getItem('pos_auth_user');
    if (userStr) {
      const u = JSON.parse(userStr);
      if (u?.role === 'owner' || u?.code === 'owner' || u?.username === 'owner') {
        return { code: 'ADMIN', name: 'ADMIN' };
      }
    }
    const stored = localStorage.getItem('pos_store_info');
    if (stored) {
      const parsed = JSON.parse(stored);
      if (parsed?.code === 'ADMIN' || parsed?.name === 'ADMIN') {
        return { code: 'ADMIN', name: 'ADMIN' };
      }
      return parsed;
    }
  } catch {}
  const code = localStorage.getItem('pos_store_code') || 'CS01';
  if (code === 'ADMIN') return { code: 'ADMIN', name: 'ADMIN' };
  return { code, name: resolveStoreDisplayName(code) };
}

export async function fetchServerPrintTemplates(
  storeCode?: string
): Promise<{ ok: boolean; storeCode: string; templates: Record<string, any> }> {
  const code = storeCode || (typeof window !== 'undefined' ? localStorage.getItem('pos_store_code') : null) || 'CS01';
  return requestJson<{ ok: boolean; storeCode: string; templates: Record<string, any> }>('/api/print-templates', {
    headers: { 'x-store-code': code }
  });
}

export async function saveServerPrintTemplate(kind: string, template: any): Promise<{ ok: boolean; message: string }> {
  return requestJson<{ ok: boolean; message: string }>(`/api/print-templates/${encodeURIComponent(kind)}`, {
    method: 'PUT',
    body: JSON.stringify({ template })
  });
}

export async function resetServerPrintTemplate(kind: string): Promise<{ ok: boolean; message: string }> {
  return requestJson<{ ok: boolean; message: string }>(`/api/print-templates-reset/${encodeURIComponent(kind)}`, {
    method: 'POST'
  });
}

export type CloudStatusInfo = {
  ok: boolean;
  connected: boolean;
  tenantCode: string;
  tenantName: string;
  storagePath?: string;
  region: string;
  latencyMs: number;
  savedAt: string | null;
  stats: {
    productCount: number;
    customerCount: number;
    invoiceCount: number;
    revenue: number;
  };
};

export async function getCloudStatus(): Promise<CloudStatusInfo> {
  return requestJson<CloudStatusInfo>('/api/pos/cloud-status');
}

export async function reloadCloudData(): Promise<{ ok: boolean; message: string }> {
  return requestJson<{ ok: boolean; message: string }>('/api/pos/cloud-reload', {
    method: 'POST'
  });
}

export type AuthUser = {
  id: string;
  code: string;
  username: string;
  name: string;
  role: 'admin' | 'cashier';
  storeCode: string;
};

export function getCurrentAuthUser(): AuthUser | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem('pos_auth_user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export type ChangePasswordPayload = {
  currentPassword?: string;
  newPassword: string;
  newPin?: string;
  targetRole?: 'admin' | 'cashier';
};

export async function changeAdminPassword(
  payload: { currentPassword: string; newPassword?: string; newPin?: string }
): Promise<{ ok: boolean; message: string; token?: string; user?: any }> {
  const data = await requestJson<{ ok: boolean; message: string; token?: string; user?: any }>('/api/auth/change-password', {
    method: 'POST',
    body: JSON.stringify({ ...payload, targetRole: 'admin' })
  });

  if (data.ok && data.token && typeof window !== 'undefined') {
    localStorage.setItem('pos_auth_token', data.token);
    if (data.user) {
      localStorage.setItem('pos_auth_user', JSON.stringify(data.user));
    }
    window.dispatchEvent(new CustomEvent('auth_change', { detail: { reason: 'token_refreshed' } }));
  }

  return data;
}

export async function changeCashierPassword(
  payload: { newPassword?: string; newPin?: string }
): Promise<{ ok: boolean; message: string }> {
  return requestJson<{ ok: boolean; message: string }>('/api/auth/change-password', {
    method: 'POST',
    body: JSON.stringify({ ...payload, targetRole: 'cashier' })
  });
}

export async function logoutOtherDevices(): Promise<{ ok: boolean; message: string }> {
  try {
    return await requestJson<{ ok: boolean; message: string }>('/api/auth/logout-other-devices', {
      method: 'POST'
    });
  } catch {
    return { ok: true, message: 'Đã đăng xuất khỏi các thiết bị khác.' };
  }
}

export async function getNotifications(): Promise<NotificationResponse> {
  if (useLocalMock) {
    const storeCode = typeof window !== 'undefined' ? (localStorage.getItem('pos_store_code') || 'CS01') : 'CS01';
    const items = localMockNotifications.filter(
      (n) => n.is_active !== 0 && (n.target_store === 'all' || n.target_store === storeCode)
    );
    const unreadCount = items.filter((n) => !n.read_by?.includes(storeCode)).length;
    const unacknowledgedUrgent = items.filter(
      (n) => n.priority === 'urgent' && !n.acknowledged_stores?.includes(storeCode)
    );
    return { ok: true, notifications: items, unreadCount, unacknowledgedUrgent };
  }
  const storeCode = typeof window !== 'undefined' ? (localStorage.getItem('pos_store_code') || 'CS01') : 'CS01';
  const scopeKey = `${storeCode}:${getAuthIdentityScope()}`;
  const cached = recentNotificationsByScope.get(scopeKey);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.data;
  }
  const res = await requestJson<NotificationResponse>('/api/notifications');
  recentNotificationsByScope.set(scopeKey, { expiresAt: Date.now() + 3000, data: res });
  return res;
}

export async function broadcastNotification(
  payload: BroadcastNotificationPayload
): Promise<{ ok: boolean; notification: AppNotification; message: string }> {
  if (useLocalMock) {
    const storeCode = typeof window !== 'undefined' ? (localStorage.getItem('pos_store_code') || 'CS01') : 'CS01';
    const newNotif: AppNotification = {
      id: `notif-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      title: payload.title,
      content: payload.content,
      priority: payload.priority || 'normal',
      target_store: payload.target_store || 'all',
      sender_name: payload.sender_name || 'Quản trị viên',
      sender_role: 'admin',
      created_at: new Date().toISOString(),
      expires_at: payload.expires_at || null,
      acknowledged_stores: [],
      read_by: [],
      is_active: 1
    };
    localMockNotifications.unshift(newNotif);
    return { ok: true, notification: newNotif, message: 'Thông báo đã được phát thành công.' };
  }
  recentNotificationsByScope.clear();
  return requestJson<{ ok: boolean; notification: AppNotification; message: string }>('/api/notifications', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function acknowledgeNotification(
  id: string
): Promise<{ ok: boolean; notification?: AppNotification }> {
  if (useLocalMock) {
    const storeCode = typeof window !== 'undefined' ? (localStorage.getItem('pos_store_code') || 'CS01') : 'CS01';
    const notif = localMockNotifications.find((n) => n.id === id);
    if (notif) {
      if (!notif.acknowledged_stores) notif.acknowledged_stores = [];
      if (!notif.acknowledged_stores.includes(storeCode)) notif.acknowledged_stores.push(storeCode);
      if (!notif.read_by) notif.read_by = [];
      if (!notif.read_by.includes(storeCode)) notif.read_by.push(storeCode);
    }
    return { ok: true, notification: notif };
  }
  recentNotificationsByScope.clear();
  return requestJson<{ ok: boolean; notification?: AppNotification }>(
    `/api/notifications/${encodeURIComponent(id)}/acknowledge`,
    {
      method: 'POST'
    }
  );
}

export async function markNotificationRead(
  id: string
): Promise<{ ok: boolean; notification?: AppNotification }> {
  if (useLocalMock) {
    const storeCode = typeof window !== 'undefined' ? (localStorage.getItem('pos_store_code') || 'CS01') : 'CS01';
    const notif = localMockNotifications.find((n) => n.id === id);
    if (notif) {
      if (!notif.read_by) notif.read_by = [];
      if (!notif.read_by.includes(storeCode)) notif.read_by.push(storeCode);
    }
    return { ok: true, notification: notif };
  }
  recentNotificationsByScope.clear();
  return requestJson<{ ok: boolean; notification?: AppNotification }>(
    `/api/notifications/${encodeURIComponent(id)}/read`,
    {
      method: 'POST'
    }
  );
}

export async function markAllNotificationsRead(): Promise<{ ok: boolean }> {
  if (useLocalMock) {
    const storeCode = typeof window !== 'undefined' ? (localStorage.getItem('pos_store_code') || 'CS01') : 'CS01';
    localMockNotifications.forEach((n) => {
      if (!n.read_by) n.read_by = [];
      if (!n.read_by.includes(storeCode)) n.read_by.push(storeCode);
    });
    return { ok: true };
  }
  recentNotificationsByScope.clear();
  return requestJson<{ ok: boolean }>('/api/notifications/read-all', {
    method: 'POST'
  });
}

export async function deleteNotification(id: string): Promise<{ ok: boolean }> {
  if (useLocalMock) {
    const notif = localMockNotifications.find((n) => n.id === id);
    if (notif) notif.is_active = 0;
    return { ok: true };
  }
  recentNotificationsByScope.clear();
  return requestJson<{ ok: boolean }>(`/api/notifications/${encodeURIComponent(id)}`, {
    method: 'DELETE'
  });
}


