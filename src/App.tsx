import { useEffect, useMemo, useRef, useState, useCallback, lazy, Suspense } from 'react';
import { ToastProvider, useToast } from './context/ToastContext';
import { confirmAction } from './context/ConfirmContext';
import { AppErrorBoundary } from './components/common/AppErrorBoundary';
import { CustomerCreateModal } from './components/modals/CustomerCreateModal';
import { CustomerActionModal } from './components/modals/CustomerActionModal';
import { CustomerDetailsModal } from './components/modals/CustomerDetailsModal';
import { PaymentReceiptModal, isGuestCustomer } from './components/modals/PaymentReceiptModal';
import { ReturnInvoiceModal } from './components/modals/ReturnInvoiceModal';
import { initialSalesInvoiceState, initialTabs, returnInvoices as initialReturnInvoices } from './data/salesMock';
import { posDataset } from './data/posDataset';
import {
  cancelBusinessOrder,
  cancelPosDocument,
  completeBusinessOrder,
  completeInventoryCheck,
  completePosDocument,
  completePurchaseDocument,
  completePurchaseReturn,
  deletePurchaseReturn,
  deletePurchaseDocument,
  convertBusinessOrderToInvoice,
  createBusinessOrder,
  createCashbookEntry,
  createCustomer,
  createCustomerPayment,
  type CustomerPaymentResult,
  createInventoryCheck,
  createPosDocument as createPosDocumentRequest,
  generateClientToken,
  createProduct,
  createPurchaseDocument,
  createPurchaseReturn,
  createSupplier,
  createSupplierPayment,
  deletePosDraftDocument,
  deleteReturnDocument,
  deleteSupplier,
  createStaff,
  deleteStaff,
  fetchPosBootstrapTier1,
  fetchPosBootstrapTier2,
  getCustomerLedger,
  getDashboardReport,
  getPosDocument,
  getReportSummary,
  listBusinessOrders,
  listCashbookEntries,
  updateCashbookEntry,
  deleteCashbookEntry,
  listCustomers,
  listInventoryChecks,
  listPosDocumentDetails,
  listProducts,
  listPurchaseDocuments,
  listPurchaseReturns,
  listReturnInvoices,
  listStaff,
  listSuppliers,
  listWarehouses,
  patchBusinessOrder,
  patchInventoryCheck,
  patchPosDocument,
  patchPurchaseDocument,
  patchPurchaseReturn,
  fetchPaymentReceiptDetail,
  fetchServerPrintTemplates,
  printPosDocument,
  shareZaloPosDocument,
  openZaloConversation,
  revisePosDocument,
  updateCustomer,
  deleteCustomer,
  deactivateCustomer,
  activateCustomer,
  updateCustomerPayment,
  deleteCustomerPayment,
  updateProduct,
  updateStaff,
  updateSupplier
} from './lib/api';
import { DraftCloseConfirmModal } from './components/modals/DraftCloseConfirmModal';
import {
  assignCustomerToDocument,
  calculateCustomerNetRevenueById,
  calculateDocumentTotals,
  duplicateLineWithinSlot,
  isDefaultCustomer,
  isEmptyNewSalesDraft,
  isMeaningfulSalesDraft,
  isUnmodifiedReturnDraft,
  recalculateLineItems,
  removeLine,
  setDocumentDiscount,
  setDocumentFee,
  setDocumentUseCredit,
  setDocumentCreditUsed,
  setDocumentChangeAmount,
  setPaidAmount,
  setPaymentMethod,
  updateLineNote,
  updateLinePrice,
  updateLinePriceBook,
  applyPriceBookToDocument,
  updateLineUnit,
  updateLinePricing,
  updateLineQuantity,
  CONFIRM_ADJUST_COMPLETED_RETURN_MESSAGE,
  CONFIRM_EDIT_INVOICE_WITH_COMPLETED_RETURN_MESSAGE
} from './lib/pos';
import { normalizeSearchText } from './lib/text';
import type { OrderInvoiceRow } from './pages/OrderInvoicesPage';
import type { OrderReturnRow } from './pages/OrderReturnsPage';
import { SalesPage } from './pages/SalesPage';
import { LoginPage } from './pages/LoginPage';
import { getCurrentStoreInfo, getValidAuthToken, isTokenExpired, logout } from './lib/api';
import type { BusinessOrderState, Customer, CustomerLedger, InventoryCheckState, InvoiceTab, LineItem, PosDocumentState, Product, ProductPayload, PurchaseDocumentState, PurchaseReturnState, ReturnAllocationMode, ReturnInvoice, SalesInvoiceState, ScreenMode, StaffMember, Supplier, Warehouse } from './types/sales';

const ReturnPage = lazy(() => import('./pages/ReturnPage').then((m) => ({ default: m.ReturnPage })));
const MobileSummaryPage = lazy(() => import('./components/mobile/MobileSummaryPage').then((m) => ({ default: m.MobileSummaryPage })));

const initialSuppliers: Supplier[] = [];

function parseTimestamp(value?: string | number | null): number {
  if (!value) return 0;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? 0 : time;
}

function parseStoredAuthUser(): any {
  if (typeof window === 'undefined') return null;
  try {
    const userStr = localStorage.getItem('pos_auth_user');
    return userStr ? JSON.parse(userStr) : null;
  } catch {
    try {
      localStorage.removeItem('pos_auth_user');
    } catch {}
    return null;
  }
}

import type { DashboardSummary } from './pages/DashboardPage';
import type { CashbookEntry } from './pages/CashbookPage';
import type { ReportSummary } from './pages/ReportsPage';
import {
  calculatePaymentBreakdown,
  calculateDailyComparison,
  calculateDailyTrend,
  calculateHourlyTrend
} from './lib/dashboardMetrics';
import { useIsMobile } from './hooks/useIsMobile';

const MobileShareInvoiceModal = lazy(() => import('./components/mobile/MobileShareInvoiceModal').then((m) => ({ default: m.MobileShareInvoiceModal })));

const CustomersPage = lazy(() => import('./pages/CustomersPage').then((m) => ({ default: m.CustomersPage })));
const ReportsPage = lazy(() => import('./pages/ReportsPage').then((m) => ({ default: m.ReportsPage })));
const PrintTemplatesPage = lazy(() => import('./pages/PrintTemplatesPage').then((m) => ({ default: m.PrintTemplatesPage })));
const DashboardPage = lazy(() => import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const InventoryPage = lazy(() => import('./pages/InventoryPage').then((m) => ({ default: m.InventoryPage })));
const InventoryAuditPage = lazy(() => import('./pages/InventoryAuditPage').then((m) => ({ default: m.InventoryAuditPage })));
const InventoryCheckSheetPage = lazy(() => import('./pages/InventoryCheckSheetPage').then((m) => ({ default: m.InventoryCheckSheetPage })));
const PurchaseOrdersPage = lazy(() => import('./pages/PurchaseOrdersPage').then((m) => ({ default: m.PurchaseOrdersPage })));
const PurchaseEntryPage = lazy(() => import('./pages/PurchaseEntryPage').then((m) => ({ default: m.PurchaseEntryPage })));
const PurchaseReturnsPage = lazy(() => import('./pages/PurchaseReturnsPage').then((m) => ({ default: m.PurchaseReturnsPage })));
const OrdersPage = lazy(() => import('./pages/OrdersPage').then((m) => ({ default: m.OrdersPage })));
const StaffPage = lazy(() => import('./pages/StaffPage').then((m) => ({ default: m.StaffPage })));
const CashbookPage = lazy(() => import('./pages/CashbookPage').then((m) => ({ default: m.CashbookPage })));
const OrderInvoicesPage = lazy(() => import('./pages/OrderInvoicesPage').then((m) => ({ default: m.OrderInvoicesPage })));
const OrderReturnsPage = lazy(() => import('./pages/OrderReturnsPage').then((m) => ({ default: m.OrderReturnsPage })));
const SuppliersPage = lazy(() => import('./pages/SuppliersPage').then((m) => ({ default: m.SuppliersPage })));

import { PageLoadingFallback } from './components/common/PageLoadingFallback';
export { PageLoadingFallback };
import {
  getFullStoreCache,
  saveFullStoreCache,
  setCacheItem,
  clearStoreCache,
  type CachedDatasetMap
} from './lib/cache/posCache';

type AppPage =
  | 'pos'
  | 'dashboard'
  | 'inventory'
  | 'inventory-audit'
  | 'inventory-check-sheet'
  | 'customers'
  | 'order-invoices'
  | 'order-returns'
  | 'suppliers'
  | 'purchase-orders'
  | 'purchase-entry'
  | 'purchase-returns'
  | 'orders'
  | 'staff'
  | 'cashbook'
  | 'reports'
  | 'print-templates'
  | 'summary';

const CASHIER_FORBIDDEN_PAGES = new Set<AppPage>([
  'dashboard',
  'reports',
  'cashbook',
  'staff',
  'suppliers',
  'purchase-orders',
  'purchase-entry',
  'purchase-returns',
  'inventory-audit',
  'inventory-check-sheet',
  'print-templates'
]);

function isSpecialTab(tab: InvoiceTab) {
  return Boolean(
    tab.id.startsWith('update-') ||
    tab.id.startsWith('view-') ||
    tab.isReadOnly ||
    tab.label.startsWith('Update ') ||
    tab.label.startsWith('Xem ') ||
    tab.documentId
  );
}

export function findExistingUpdateTab(tabsList: InvoiceTab[], docId: string): InvoiceTab | undefined {
  if (!docId || !Array.isArray(tabsList)) return undefined;
  const rawId = docId.startsWith('update-') ? docId.slice('update-'.length) : docId;
  const targetTabId = `update-${rawId}`;
  return tabsList.find(
    (tab) =>
      tab.id.startsWith('update-') &&
      (tab.id === targetTabId ||
        tab.id === docId ||
        tab.documentId === rawId ||
        tab.documentId === docId)
  );
}

export function findEmptySalesDraftTab(
  tabsList: InvoiceTab[],
  salesDocs: Record<string, SalesInvoiceState>
): { tab: InvoiceTab; document: SalesInvoiceState } | undefined {
  if (!Array.isArray(tabsList) || !salesDocs) return undefined;
  for (const tab of tabsList) {
    if (tab.kind !== 'sales' || tab.id.startsWith('update-') || tab.id.startsWith('view-') || tab.isReadOnly) {
      continue;
    }
    const docId = tab.documentId ?? tab.id;
    const doc = salesDocs[docId];
    if (doc && doc.kind === 'sales' && doc.status === 'draft' && (!doc.items || doc.items.length === 0)) {
      return { tab, document: doc };
    }
  }
  return undefined;
}

export function reindexTabs(tabs: InvoiceTab[]): InvoiceTab[] {
  let salesCount = 0;
  let returnCount = 0;
  let orderCount = 0;

  return tabs.map((tab) => {
    if (isSpecialTab(tab)) {
      return tab;
    }

    if (tab.kind === 'sales') {
      salesCount += 1;
      return {
        ...tab,
        label: `Hóa đơn ${salesCount}`
      };
    }

    if (tab.kind === 'return') {
      returnCount += 1;
      return {
        ...tab,
        label: `Trả hàng ${returnCount}`
      };
    }

    if (tab.kind === 'order') {
      orderCount += 1;
      return {
        ...tab,
        label: `Đặt hàng ${orderCount}`
      };
    }

    return tab;
  });
}

export function buildTabLabel(kind: ScreenMode, currentTabs: InvoiceTab[]) {
  const count = currentTabs.filter((tab) => tab.kind === kind && !isSpecialTab(tab)).length + 1;
  if (kind === 'order') return `Đặt hàng ${count}`;
  return kind === 'sales' ? `Hóa đơn ${count}` : `Trả hàng ${count}`;
}

export function buildProductLine(
  product: Product,
  items: LineItem[],
  prefix: string,
  lineKind?: LineItem['lineKind'],
  selectedUnitId?: string
): LineItem {
  const maxIndex = items.reduce((max, item) => Math.max(max, item.index), 0);
  const matchedUnit = selectedUnitId ? product.units?.find((unit) => unit.id === selectedUnitId) : undefined;
  const activeUnit = matchedUnit ?? product.units?.find((unit) => unit.isBase) ?? product.units?.[0];
  const basePriceBook = product.priceBooks?.[0];
  const unitName = activeUnit?.name ?? product.unit;
  const unitPrice = activeUnit?.price && activeUnit.price > 0 ? activeUnit.price : basePriceBook?.price ?? product.basePrice;
  const quantity = 1;
  const conversionRate = activeUnit?.conversionRate ?? 1;
  const stockOnHand = product.productType === 'service' ? undefined : product.stockOnHand;

  return {
    id: `${prefix}-${Date.now()}`,
    index: maxIndex + 1,
    code: product.code,
    name: product.name,
    unit: unitName,
    quantity,
    price: unitPrice,
    basePrice: unitPrice,
    total: unitPrice,
    note: '',
    productId: product.id,
    productType: product.productType ?? 'goods',
    stockOnHand,
    stockWarning: '',
    unitId: activeUnit?.id ?? 'unit-1',
    unitConversionRate: conversionRate,
    unitOptions: product.units,
    priceBookId: basePriceBook?.id,
    priceBookOptions: product.priceBooks,
    comboItems: product.comboItems,
    costPriceAtSale: product.averageCost ?? 0,
    lineKind
  };
}

function mapDocumentsById(documents: SalesInvoiceState[]) {
  return Object.fromEntries(documents.map((document) => [document.id, { ...document, items: recalculateLineItems(document.items) }]));
}

function isDocumentVersionConflict(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const payload = (error as any).payload;
  return (
    error.message === 'DOCUMENT_VERSION_CONFLICT' ||
    error.message === 'DOCUMENT_VERSION_REQUIRED' ||
    payload?.code === 'DOCUMENT_VERSION_CONFLICT' ||
    payload?.code === 'DOCUMENT_VERSION_REQUIRED' ||
    payload?.error === 'DOCUMENT_VERSION_CONFLICT' ||
    payload?.error === 'DOCUMENT_VERSION_REQUIRED'
  );
}

function getPosErrorCode(error: unknown): string {
  if (!(error instanceof Error)) return '';
  const payload = (error as any).payload;
  return String(payload?.code ?? payload?.error ?? error.message ?? '').trim();
}

function isImmutableDocumentPersistError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const code = getPosErrorCode(error);
  if (
    code === 'COMPLETED_DOCUMENT_IMMUTABLE' ||
    code === 'DOCUMENT_ALREADY_COMPLETED' ||
    code === 'DOCUMENT_ALREADY_CANCELLED' ||
    code === 'DOCUMENT_ALREADY_ADJUSTED' ||
    code === 'DOCUMENT_STATUS_INVALID'
  ) {
    return true;
  }

  const status = Number((error as any).status ?? (error as any).payload?.status ?? 0);
  return status === 409 && /hoàn tất|đã hủy|không thể sửa trực tiếp|superseded|immutable/i.test(error.message);
}

function formatPosErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error) {
    if (error.message === 'DOCUMENT_VERSION_CONFLICT' || error.message === 'DOCUMENT_VERSION_REQUIRED') {
      return 'Chứng từ đã được thay đổi ở nơi khác. Vui lòng tải lại trước khi tiếp tục.';
    }
    if (error.message === 'RETURN_QUANTITY_EXCEEDS_ORIGIN') {
      return 'Số lượng trả vượt quá số lượng còn được trả.';
    }
    const payload = (error as any).payload;
    if (
      payload?.code === 'DOCUMENT_VERSION_CONFLICT' ||
      payload?.code === 'DOCUMENT_VERSION_REQUIRED' ||
      payload?.error === 'DOCUMENT_VERSION_CONFLICT' ||
      payload?.error === 'DOCUMENT_VERSION_REQUIRED'
    ) {
      return 'Chứng từ đã được thay đổi ở nơi khác. Vui lòng tải lại trước khi tiếp tục.';
    }
    if (payload?.code === 'RETURN_QUANTITY_EXCEEDS_ORIGIN') {
      return 'Số lượng trả vượt quá số lượng còn được trả.';
    }
    if (payload?.details && Array.isArray(payload.details) && payload.details.includes('RETURN_QUANTITY_EXCEEDS_ORIGIN')) {
      return 'Số lượng trả vượt quá số lượng còn được trả.';
    }
    return error.message;
  }
  return fallback;
}

export function AppContent() {
  const [authInit] = useState(() => {
    if (typeof window === 'undefined') {
      return { isAuthenticated: false, isSessionExpired: false };
    }
    const rawToken = localStorage.getItem('pos_auth_token');
    const hasToken = Boolean(rawToken && rawToken !== 'false' && rawToken !== 'null' && rawToken !== 'undefined');
    const isExpired = hasToken && isTokenExpired(rawToken!);
    if (import.meta.env.MODE === 'test') {
      if (rawToken === 'false' || isExpired) {
        return { isAuthenticated: false, isSessionExpired: isExpired };
      }
      return { isAuthenticated: true, isSessionExpired: false };
    }
    const validToken = getValidAuthToken();
    return {
      isAuthenticated: Boolean(validToken),
      isSessionExpired: isExpired
    };
  });

  const [isAuthenticated, setIsAuthenticated] = useState(authInit.isAuthenticated);
  const [isSessionExpired, setIsSessionExpired] = useState(authInit.isSessionExpired);
  const [currentUser, setCurrentUser] = useState(() => parseStoredAuthUser());
  const [currentStoreInfo, setCurrentStoreInfo] = useState(() => getCurrentStoreInfo());
  const isMobile = useIsMobile();

  const [currentPage, setCurrentPage] = useState<AppPage>(() => {
    if (typeof window === 'undefined') return 'pos';
    const hash = window.location.hash.replace('#', '') as AppPage;
    const validPages: AppPage[] = [
      'pos', 'dashboard', 'inventory', 'inventory-audit', 'inventory-check-sheet',
      'orders', 'order-invoices', 'order-returns', 'customers', 'suppliers',
      'purchase-orders', 'purchase-entry', 'purchase-returns', 'cashbook',
      'reports', 'staff', 'print-templates', 'summary'
    ];
    const isMobileInit = window.innerWidth < 768;
    if (validPages.includes(hash)) {
      if (!isMobileInit && hash === 'summary') return 'dashboard';
      return hash;
    }
    const saved = localStorage.getItem('ezisale_last_page') as AppPage;
    if (saved && validPages.includes(saved)) {
      if (!isMobileInit && saved === 'summary') return 'dashboard';
      return saved;
    }
    return 'pos';
  });
  const [lastManagementPage, setLastManagementPage] = useState<AppPage>(() => {
    try {
      const saved = localStorage.getItem('ezisale_last_management_page') as AppPage;
      if (saved && saved !== 'pos' && saved !== 'summary') return saved;
    } catch {}
    return 'dashboard';
  });
  const [screenMode, setScreenMode] = useState<ScreenMode>('sales');
  const [tabs, setTabs] = useState<InvoiceTab[]>([]);
  const [activeTabId, setActiveTabId] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [isCustomerModalOpen, setCustomerModalOpen] = useState(false);
  const [isCustomerDetailsOpen, setCustomerDetailsOpen] = useState(false);
  const [customerActionPrompt, setCustomerActionPrompt] = useState<{
    currentCustomerName: string;
    newCustomerName: string;
    isExistingCustomer: boolean;
    resolve: (option: 'new_tab' | 'nothing' | 'replace' | null) => void;
  } | null>(null);

  const promptCustomerAction = (currentName: string, nextName: string, isExistingCustomer = false) => {
    return new Promise<'new_tab' | 'nothing' | 'replace' | null>((resolve) => {
      setCustomerActionPrompt({
        currentCustomerName: currentName,
        newCustomerName: nextName,
        isExistingCustomer,
        resolve
      });
    });
  };
  const [isPaymentReceiptModalOpen, setPaymentReceiptModalOpen] = useState(false);
  const [paymentReceiptInitialCustomer, setPaymentReceiptInitialCustomer] = useState<Customer | undefined>(undefined);
  const [isPaymentReceiptCustomerFixed, setPaymentReceiptCustomerFixed] = useState(false);

  const handleOpenPaymentReceipt = useCallback(
    (customer?: Customer, options?: { isCustomerFixed?: boolean }) => {
      if (customer && 'id' in customer && !isGuestCustomer(customer) && !isDefaultCustomer(customer)) {
        setPaymentReceiptInitialCustomer(customer);
        setPaymentReceiptCustomerFixed(options?.isCustomerFixed ?? false);
      } else {
        setPaymentReceiptInitialCustomer(undefined);
        setPaymentReceiptCustomerFixed(false);
      }
      setPaymentReceiptModalOpen(true);
    },
    []
  );
  const [isReturnInvoiceModalOpen, setReturnInvoiceModalOpen] = useState(false);
  const [salesInvoices, setSalesInvoices] = useState<Record<string, SalesInvoiceState>>({});
  const [returnOrders, setReturnOrders] = useState<Record<string, SalesInvoiceState>>({});
  const [updateDrafts, setUpdateDrafts] = useState<Record<string, SalesInvoiceState>>({});
  const updateDraftsRef = useRef<Record<string, SalesInvoiceState>>(updateDrafts);
  updateDraftsRef.current = updateDrafts;
  const [viewDrafts, setViewDrafts] = useState<Record<string, SalesInvoiceState>>({});
  const [staleDraftRecovery, setStaleDraftRecovery] = useState<{
    document: SalesInvoiceState;
    detectedAt: string;
  } | null>(null);
  const [draftToClosePrompt, setDraftToClosePrompt] = useState<{
    tabId: string;
    document: SalesInvoiceState;
  } | null>(null);
  const [mobileShareDocument, setMobileShareDocument] = useState<{ doc: any; customer?: any } | null>(null);
  const isCreatingSalesTabRef = useRef<string | null>(null);
  const isCreatingReturnTabRef = useRef<string | null>(null);
  const isDuplicatingTabRef = useRef<string | null>(null);
  const [isCreatingTab, setIsCreatingTab] = useState(false);
  const [isDuplicatingTab, setIsDuplicatingTab] = useState(false);
  const [cacheSyncStatus, setCacheSyncStatus] = useState<'synced' | 'revalidating' | 'offline'>('synced');
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [activePurchase, setActivePurchase] = useState<PurchaseDocumentState | null>(null);
  const [initialReturnSourcePurchase, setInitialReturnSourcePurchase] = useState<PurchaseDocumentState | null>(null);
  const [purchaseDocuments, setPurchaseDocuments] = useState<PurchaseDocumentState[]>([]);
  const [purchaseReturns, setPurchaseReturns] = useState<PurchaseReturnState[]>([]);
  const [businessOrders, setBusinessOrders] = useState<BusinessOrderState[]>([]);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([{ code: 'KHO_CHUNG', name: 'Kho chung', active: true, isDefault: true }]);
  const [inventoryChecks, setInventoryChecks] = useState<InventoryCheckState[]>([]);
  const [activeInventoryCheck, setActiveInventoryCheck] = useState<InventoryCheckState | null>(null);
  const [returnInvoices, setReturnInvoices] = useState<ReturnInvoice[]>([]);
  const [ledgerByCustomerId, setLedgerByCustomerId] = useState<Record<string, CustomerLedger | undefined>>({});
  const [isSubmittingCustomer, setSubmittingCustomer] = useState(false);
  const isSubmittingCustomerRef = useRef(false);
  const persistDebounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestDraftToPersistRef = useRef<SalesInvoiceState | null>(null);
  const promotingDraftsRef = useRef<Map<string, Promise<SalesInvoiceState>>>(new Map());
  const persistQueueByDocumentIdRef = useRef<Map<string, Promise<SalesInvoiceState>>>(new Map());
  const lastPersistedVersionByDocumentIdRef = useRef<Map<string, number>>(new Map());
  const inFlightEditInvoiceRef = useRef<Map<string, Promise<void>>>(new Map());
  const inFlightEditReturnRef = useRef<Map<string, Promise<void>>>(new Map());
  const tabsRef = useRef<InvoiceTab[]>([]);
  tabsRef.current = tabs;
  const salesInvoicesRef = useRef<Record<string, SalesInvoiceState>>(salesInvoices);
  salesInvoicesRef.current = salesInvoices;
  const returnOrdersRef = useRef<Record<string, SalesInvoiceState>>(returnOrders);
  returnOrdersRef.current = returnOrders;
  const activeTabIdRef = useRef<string>(activeTabId);
  activeTabIdRef.current = activeTabId;
  const currentPageRef = useRef<AppPage>(currentPage);
  currentPageRef.current = currentPage;
  const inFlightPersistPromiseRef = useRef<Promise<SalesInvoiceState | undefined> | null>(null);
  const isCompletingDocumentRef = useRef(false);
  const [isSubmittingProduct, setSubmittingProduct] = useState(false);
  const [isSavingPurchase, setSavingPurchase] = useState(false);
  const toast = useToast();
  const [purchaseErrorMessage, setPurchaseErrorMessage] = useState('');
  const [errorMessage, setErrorMessageState] = useState('');
  const setErrorMessage = (msg: string) => {
    setErrorMessageState(msg);
    if (!msg) return;
    if (msg.startsWith('Đã lưu') || msg.includes('thành công') || msg.startsWith('Đã tạo') || msg.startsWith('Đã xóa') || msg.startsWith('Đổi mật khẩu')) {
      toast.success(msg);
    } else if (
      msg.includes('Ngoại tuyến') ||
      msg.includes('Thu ngân không có quyền') ||
      msg.includes('bản điều chỉnh mới hơn') ||
      msg.includes('đã hoàn thành') ||
      msg.includes('đã hủy') ||
      msg.includes('in thất bại') ||
      msg.includes('Chưa chọn') ||
      msg.includes('Không tìm thấy')
    ) {
      toast.warning(msg);
    } else {
      toast.error(msg);
    }
  };
  const [bootstrapRetryTick, setBootstrapRetryTick] = useState(0);
  const [dashboardSummary, setDashboardSummary] = useState<DashboardSummary | null>(null);
  const [reportSummary, setReportSummary] = useState<ReportSummary | null>(null);
  const [cashbookEntries, setCashbookEntries] = useState<CashbookEntry[]>([]);
  const [isAdminSidebarCollapsed, setAdminSidebarCollapsed] = useState(false);
  const [isPosSidebarCollapsed, setPosSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('ezisale_pos_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const handleSync = (e: Event) => {
      const custom = e as CustomEvent<{ isCollapsed: boolean }>;
      if (custom?.detail && typeof custom.detail.isCollapsed === 'boolean') {
        setPosSidebarCollapsed(custom.detail.isCollapsed);
      }
    };
    window.addEventListener('ezisale-pos-sidebar-toggle', handleSync);

    const handleAuthChange = (event?: Event) => {
      const customEvent = event as CustomEvent<{ reason?: string }> | undefined;
      const reason = customEvent?.detail?.reason;
      const validToken = getValidAuthToken();
      const isAuth = Boolean(validToken);

      setIsAuthenticated(isAuth);
      setErrorMessage('');
      setPurchaseErrorMessage('');

      if (isAuth) {
        setIsSessionExpired(false);
        setCurrentUser(parseStoredAuthUser());
        setCurrentStoreInfo(getCurrentStoreInfo());
        // Clear previous tenant's draft state to ensure 100% clean isolation
        setTabs([]);
        setActiveTabId('');
        setSalesInvoices({});
        setReturnOrders({});
        setUpdateDrafts({});
        setViewDrafts({});
        // Re-trigger bootstrap data loading for the new session
        setBootstrapRetryTick((tick) => tick + 1);
      } else {
        if (reason === 'session_expired') {
          setIsSessionExpired(true);
        }
        setCurrentUser(null);
        // Wipe all in-memory protected datasets on session expiration/logout to guarantee safety
        setTabs([]);
        setActiveTabId('');
        setSalesInvoices({});
        setReturnOrders({});
        setUpdateDrafts({});
        setViewDrafts({});
        setCustomers([]);
        setProducts([]);
        setSuppliers([]);
        setPurchaseDocuments([]);
        setPurchaseReturns([]);
        setBusinessOrders([]);
        setStaff([]);
        setInventoryChecks([]);
        setDashboardSummary(null);
        setReportSummary(null);
        setCashbookEntries([]);
        setReturnInvoices([]);
      }
    };
    window.addEventListener('auth_change', handleAuthChange);

    return () => {
      window.removeEventListener('ezisale-pos-sidebar-toggle', handleSync);
      window.removeEventListener('auth_change', handleAuthChange);
    };
  }, []);
  const [activeStaffId, setActiveStaffId] = useState<string>(() => {
    try {
      const code = getCurrentStoreInfo().code;
      return localStorage.getItem(`pos_active_staff_id_${code}`) || localStorage.getItem('pos_active_staff_id') || '';
    } catch {
      return '';
    }
  });
  const fallbackCustomer: Customer = useMemo(() => {
    const defaultCust =
      customers.find((c) => c.id === 'guest-new' || c.code === 'KH_MOI' || c.code === 'KH_LE') ??
      customers.find((c) => isDefaultCustomer(c));
    return (
      defaultCust
        ? {
            ...defaultCust,
            name: 'Khách lẻ',
            code: defaultCust.code || 'KH_LE'
          }
        : {
            id: 'guest-new',
            code: 'KH_LE',
            name: 'Khách lẻ',
            phone: '',
            debt: 0,
            creator: 'Quản trị viên',
            createdAt: '25/04/2026'
          }
    );
  }, [customers]);

  useEffect(() => {
    const activeStaffList = staff.filter((s) => s.status === 'active' || (s as any).active === true || (!s.status && (s as any).active !== false));
    if (activeStaffList.length > 0) {
      if (!activeStaffId || !activeStaffList.some((s) => s.id === activeStaffId)) {
        const defaultId = activeStaffList[0].id;
        setActiveStaffId(defaultId);
        try {
          const code = currentStoreInfo.code;
          localStorage.setItem(`pos_active_staff_id_${code}`, defaultId);
          localStorage.setItem('pos_active_staff_id', defaultId);
        } catch {}
      }
    }
  }, [staff, activeStaffId, currentStoreInfo.code]);

  const currentStaff = useMemo(() => {
    return staff.find((s) => s.id === activeStaffId) || staff.find((s) => s.status === 'active' || (s as any).active === true || (!s.status && (s as any).active !== false));
  }, [staff, activeStaffId]);

  useEffect(() => {
    const closeMenu = () => setMenuOpen(false);
    window.addEventListener('click', closeMenu);
    return () => {
      window.removeEventListener('click', closeMenu);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (persistDebounceTimerRef.current !== null) {
        clearTimeout(persistDebounceTimerRef.current);
        persistDebounceTimerRef.current = null;
      }
      latestDraftToPersistRef.current = null;
    };
  }, []);

  useEffect(() => {
    document.body.classList.toggle('admin-sidebar-collapsed', isAdminSidebarCollapsed && currentPage !== 'pos');
    return () => {
      document.body.classList.remove('admin-sidebar-collapsed');
    };
  }, [currentPage, isAdminSidebarCollapsed]);
  
  useEffect(() => {
    if (!isAuthenticated) {
      return;
    }
    let ignore = false;

    async function bootstrap() {
      setErrorMessage('');
      setPurchaseErrorMessage('');
      setCacheSyncStatus('revalidating');
      const tenantCode = currentStoreInfo.code;

      const isOwner = currentUser?.role === 'owner' || currentUser?.code === 'owner' || tenantCode === 'ADMIN';
      if (isOwner) {
        // Owner account (ADMIN) is strictly decoupled from facility data of all stores (CS01, CS02)
        setCustomers([]);
        setProducts([]);
        setStaff([]);
        setSalesInvoices({});
        setReturnOrders({});
        setReturnInvoices([]);
        setSuppliers([]);
        setWarehouses([]);
        setInventoryChecks([]);
        setBusinessOrders([]);
        setPurchaseReturns([]);
        setPurchaseDocuments([]);
        setCashbookEntries([]);
        setDashboardSummary(null);
        setReportSummary(null);
        setTabs([]);
        setActiveTabId('');
        setErrorMessage('');
        setCacheSyncStatus('synced');
        return;
      }

      const isTestEnv = import.meta.env.MODE === 'test';
      let hydratedFromCache = false;

      try {
        const allowCacheHydration = !isTestEnv || sessionStorage.getItem('__enable_test_pos_cache__') === 'true';
        const cached = allowCacheHydration ? await getFullStoreCache(tenantCode) : null;
        if (cached && !ignore) {
          hydratedFromCache = true;
          if (cached.customers && cached.customers.length > 0) setCustomers(cached.customers);
          if (cached.products && cached.products.length > 0) setProducts(cached.products);
          if (cached.salesInvoices && Object.keys(cached.salesInvoices).length > 0) {
            setSalesInvoices(cached.salesInvoices);
            salesInvoicesRef.current = cached.salesInvoices;
          }
          if (cached.returnOrders && Object.keys(cached.returnOrders).length > 0) {
            setReturnOrders(cached.returnOrders);
            returnOrdersRef.current = cached.returnOrders;
          }
          if (cached.returnInvoices) setReturnInvoices(cached.returnInvoices);
          if (cached.warehouses) setWarehouses(cached.warehouses);
          if (cached.businessOrders) setBusinessOrders(cached.businessOrders);

          const isCashierRole = currentUser?.role === 'cashier';
          if (!isCashierRole) {
            if (cached.suppliers) setSuppliers(cached.suppliers);
            if (cached.staff) setStaff(cached.staff);
            if (cached.inventoryChecks) setInventoryChecks(cached.inventoryChecks);
            if (cached.purchaseReturns) setPurchaseReturns(cached.purchaseReturns);
            if (cached.dashboardSummary) setDashboardSummary(cached.dashboardSummary);
            if (cached.purchaseDocuments) setPurchaseDocuments(cached.purchaseDocuments);
            if (cached.reportSummary) setReportSummary(cached.reportSummary);
            if (cached.cashbookEntries) setCashbookEntries(cached.cashbookEntries);
          }

          // Fast restore of tabs from session storage so user sees their open tab immediately
          try {
            const scopedKey = `pos_session_state_${tenantCode}`;
            const savedSession = sessionStorage.getItem(scopedKey) || sessionStorage.getItem('pos_session_state');
            if (savedSession) {
              const state = JSON.parse(savedSession);
              const matchesTenant = !state.storeCode || state.storeCode === tenantCode;
              if (matchesTenant && state.tabs && state.tabs.length > 0) {
                setTabs(reindexTabs(state.tabs));
                if (state.activeTabId) setActiveTabId(state.activeTabId);
                if (state.screenMode) setScreenMode(state.screenMode || 'sales');
                if (state.currentPage) setCurrentPage(state.currentPage);
                if (state.updateDrafts && typeof state.updateDrafts === 'object') {
                  const cleanedDrafts = Object.fromEntries(
                    Object.entries(state.updateDrafts).map(([k, doc]) => [
                      k,
                      doc && typeof doc === 'object'
                        ? { ...(doc as SalesInvoiceState), items: recalculateLineItems((doc as SalesInvoiceState).items || []) }
                        : doc
                    ])
                  );
                  setUpdateDrafts(cleanedDrafts as Record<string, SalesInvoiceState>);
                }
                if (state.staleDraftRecovery?.document?.id) {
                  setStaleDraftRecovery(state.staleDraftRecovery);
                }
              }
            }
          } catch (e) {
            console.warn('[posCache] Session restore from cache error:', e);
          }
        }
      } catch (cacheErr) {
        console.warn('[posCache] Cache hydration error (non-fatal):', cacheErr);
      }

      // PHASE 2: BACKGROUND REVALIDATION FROM BACKEND (TIERED DATA LOADING)
      try {
        const isCashier = currentUser?.role === 'cashier';

        const applyTier2Bundle = (bundle: {
          returnInvoices?: ReturnInvoice[];
          warehouses?: Warehouse[];
          businessOrders?: BusinessOrderState[];
          suppliers?: Supplier[];
          inventoryChecks?: InventoryCheckState[];
          purchaseReturns?: PurchaseReturnState[];
          purchaseDocuments?: PurchaseDocumentState[];
          cashbookEntries?: CashbookEntry[];
          dashboardSummary?: DashboardSummary | null;
          reportSummary?: ReportSummary | null;
        }) => {
          if (ignore) return;
          if (bundle.returnInvoices) setReturnInvoices(bundle.returnInvoices);
          if (bundle.warehouses) setWarehouses(bundle.warehouses);
          if (bundle.businessOrders) setBusinessOrders(bundle.businessOrders);
          if (!isCashier) {
            if (bundle.suppliers) setSuppliers(bundle.suppliers);
            if (bundle.inventoryChecks) setInventoryChecks(bundle.inventoryChecks);
            if (bundle.purchaseReturns) setPurchaseReturns(bundle.purchaseReturns);
            if (bundle.purchaseDocuments) setPurchaseDocuments(bundle.purchaseDocuments);
            if (bundle.cashbookEntries) setCashbookEntries(bundle.cashbookEntries);
            if (bundle.dashboardSummary !== undefined) setDashboardSummary(bundle.dashboardSummary);
            if (bundle.reportSummary !== undefined) setReportSummary(bundle.reportSummary);
          }
          void saveFullStoreCache(tenantCode, bundle);
        };

        const loadTier2Legacy = () => {
          const tier2Updates: Record<string, unknown> = {};
          let flushTimer: ReturnType<typeof setTimeout> | null = null;
          const scheduleCacheFlush = (patch: Record<string, unknown>) => {
            Object.assign(tier2Updates, patch);
            if (flushTimer !== null) return;
            flushTimer = setTimeout(() => {
              flushTimer = null;
              const payload = { ...tier2Updates };
              for (const k of Object.keys(tier2Updates)) delete tier2Updates[k];
              if (Object.keys(payload).length > 0) {
                void saveFullStoreCache(tenantCode, payload);
              }
            }, 60);
          };

          listReturnInvoices()
            .then((res) => { if (!ignore && res) { setReturnInvoices(res); scheduleCacheFlush({ returnInvoices: res }); } })
            .catch(() => {});

          listWarehouses()
            .then((res) => { if (!ignore && res) { setWarehouses(res); scheduleCacheFlush({ warehouses: res }); } })
            .catch(() => {});

          listBusinessOrders()
            .then((res) => { if (!ignore && res) { setBusinessOrders(res); scheduleCacheFlush({ businessOrders: res }); } })
            .catch(() => {});

          if (!isCashier) {
            listSuppliers()
              .then((res) => { if (!ignore && res) { setSuppliers(res); scheduleCacheFlush({ suppliers: res }); } })
              .catch(() => {});

            listInventoryChecks()
              .then((res) => { if (!ignore && res) { setInventoryChecks(res); scheduleCacheFlush({ inventoryChecks: res }); } })
              .catch(() => {});

            listPurchaseReturns()
              .then((res) => { if (!ignore && res) { setPurchaseReturns(res); scheduleCacheFlush({ purchaseReturns: res }); } })
              .catch(() => {});

            listPurchaseDocuments()
              .then((res) => { if (!ignore && res) { setPurchaseDocuments(res); scheduleCacheFlush({ purchaseDocuments: res }); } })
              .catch(() => {});

            listCashbookEntries()
              .then((res) => { if (!ignore && res) { setCashbookEntries(res); scheduleCacheFlush({ cashbookEntries: res }); } })
              .catch(() => {});

            getDashboardReport()
              .then((res) => { if (!ignore && res) { setDashboardSummary(res); scheduleCacheFlush({ dashboardSummary: res }); } })
              .catch(() => {});

            getReportSummary()
              .then((res) => { if (!ignore && res) { setReportSummary(res); scheduleCacheFlush({ reportSummary: res }); } })
              .catch(() => {});
          }
        };

        const loadTier2 = () => {
          if (isTestEnv) {
            loadTier2Legacy();
            return;
          }
          fetchPosBootstrapTier2()
            .then((bundle) => {
              if (!ignore && bundle) {
                applyTier2Bundle(bundle);
              }
            })
            .catch((err: any) => {
              if (!ignore && err?.status === 404) {
                loadTier2Legacy();
              }
            });
        };

        void loadTier2();

        // TIER 1: CRITICAL PATH - POS SELLING READY (Products, Customers, POS Invoices, Staff, Templates)
        let documents: PosDocumentState[];
        let nextCustomers: Customer[];
        let nextProducts: Product[];
        let nextStaff: StaffMember[];
        let serverTemplatesResult: { ok: boolean; templates: Record<string, any> } | null;

        if (!isTestEnv) {
          try {
            const tier1 = await fetchPosBootstrapTier1();
            documents = tier1.documents || [];
            nextCustomers = tier1.customers || [];
            nextProducts = tier1.products || [];
            nextStaff = isCashier
              ? (currentUser ? [currentUser as StaffMember] : [])
              : (tier1.staff || []);
            serverTemplatesResult = { ok: true, templates: tier1.templates || {} };
          } catch (err: any) {
            if (err?.status !== 404) {
              throw err;
            }
            [documents, nextCustomers, nextProducts, nextStaff, serverTemplatesResult] = await Promise.all([
              listPosDocumentDetails(),
              listCustomers(),
              listProducts(),
              isCashier ? Promise.resolve(currentUser ? [currentUser as StaffMember] : []) : listStaff().catch(() => []),
              fetchServerPrintTemplates(currentStoreInfo.code).catch(() => null)
            ]);
          }
        } else {
          [documents, nextCustomers, nextProducts, nextStaff, serverTemplatesResult] = await Promise.all([
            listPosDocumentDetails(),
            listCustomers(),
            listProducts(),
            isCashier ? Promise.resolve(currentUser ? [currentUser as StaffMember] : []) : listStaff().catch(() => []),
            fetchServerPrintTemplates(currentStoreInfo.code).catch(() => null)
          ]);
        }

        if (ignore) {
          return;
        }

        if (serverTemplatesResult?.ok && serverTemplatesResult.templates) {
          const templatesToSync = serverTemplatesResult.templates;
          const storeCodeToSync = currentStoreInfo.code;
          void import('./lib/printEngine/templateStorage')
            .then(({ syncTemplatesFromServer }) => {
              syncTemplatesFromServer(templatesToSync, storeCodeToSync);
            })
            .catch(() => {});
        }

        const salesDocuments = documents.filter((document) => document.kind === 'sales');
        const returnDocuments = documents.filter((document) => document.kind === 'return');
        const draftSalesDocuments = salesDocuments.filter((document) => document.status === 'draft');
        const primarySales = draftSalesDocuments.find((document) => document.id === 'invoice-1') ?? draftSalesDocuments[0];
        const defaultCustomerFromApi =
          nextCustomers.find((c) => c.id === 'guest-new' || c.code === 'KH_MOI') ??
          nextCustomers.find((c) => isDefaultCustomer(c)) ??
          fallbackCustomer;

        let sessionRestored = false;
        try {
          const scopedKey = `pos_session_state_${tenantCode}`;
          const savedSession = sessionStorage.getItem(scopedKey) || sessionStorage.getItem('pos_session_state');
          if (savedSession) {
            const state = JSON.parse(savedSession);
            // Strict tenant isolation: do not restore tabs belonging to a different facility
            const matchesTenant = !state.storeCode || state.storeCode === tenantCode;
            if (matchesTenant && state.tabs && state.tabs.length > 0) {
              const mappedSales = mapDocumentsById(salesDocuments);
              state.tabs.forEach((tab: InvoiceTab) => {
                const existingLocal = salesInvoicesRef.current[tab.id];
                if (existingLocal && existingLocal.status === 'draft') {
                  const serverDoc = mappedSales[tab.id];
                  if (!serverDoc || (existingLocal.items && existingLocal.items.length > 0 && (!serverDoc.items || serverDoc.items.length === 0))) {
                    mappedSales[tab.id] = { ...existingLocal, items: recalculateLineItems(existingLocal.items || []) };
                  }
                } else if (tab.id.startsWith('local-') && !mappedSales[tab.id]) {
                  mappedSales[tab.id] = {
                    id: tab.id,
                    kind: 'sales',
                    status: 'draft',
                    customer: defaultCustomerFromApi,
                    items: [],
                    discount: 0,
                    fee: 0,
                    paymentMethod: 'cash',
                    receivedAmount: 0,
                    paidAmount: 0,
                    changeAmount: 0,
                    createdAt: new Date().toISOString()
                  };
                }
              });
              setSalesInvoices(mappedSales);
              setReturnOrders(mapDocumentsById(returnDocuments));
              setTabs(reindexTabs(state.tabs));
              setActiveTabId(state.activeTabId);
              setScreenMode(state.screenMode || 'sales');
              if (state.currentPage) setCurrentPage(state.currentPage);
              if (state.updateDrafts && typeof state.updateDrafts === 'object') {
                const validUpdateTabIds = new Set(
                  state.tabs.filter((tab: InvoiceTab) => tab.id.startsWith('update-')).map((tab: InvoiceTab) => tab.id)
                );
                const restoredDrafts = Object.fromEntries(
                  Object.entries(state.updateDrafts).filter(([key, value]) => validUpdateTabIds.has(key) && value && typeof value === 'object')
                    .map(([key, value]) => [key, { ...(value as SalesInvoiceState), items: recalculateLineItems((value as SalesInvoiceState).items || []) }])
                ) as Record<string, SalesInvoiceState>;
                setUpdateDrafts(restoredDrafts);
              }
              if (state.staleDraftRecovery?.document?.id) {
                setStaleDraftRecovery(state.staleDraftRecovery);
              }
              sessionRestored = true;
            }
          }
        } catch (e) {
          console.error('Failed to restore POS session', e);
        }

        if (!sessionRestored) {
          if (primarySales) {
            setSalesInvoices(mapDocumentsById(salesDocuments));
            setReturnOrders(mapDocumentsById(returnDocuments));
            setTabs([{ id: primarySales.id, label: 'Hóa đơn 1', kind: 'sales' }]);
            setActiveTabId(primarySales.id);
            setScreenMode('sales');
          } else {
            const activeStaffFromApi = nextStaff.find((s) => {
              try {
                const code = currentStoreInfo.code;
                const savedId = localStorage.getItem(`pos_active_staff_id_${code}`) || localStorage.getItem('pos_active_staff_id');
                return savedId ? s.id === savedId : (s.status === 'active' || (s as any).active === true);
              } catch {
                return s.status === 'active' || (s as any).active === true;
              }
            }) || nextStaff.find((s) => s.status === 'active' || (s as any).active === true);

            const localDraft: SalesInvoiceState = {
              id: 'local-sales-1',
              kind: 'sales',
              status: 'draft',
              customer: defaultCustomerFromApi,
              staff: activeStaffFromApi?.name || 'Quản trị viên',
              staffId: activeStaffFromApi?.id,
              items: [],
              discount: 0,
              fee: 0,
              paymentMethod: 'cash',
              receivedAmount: 0,
              paidAmount: 0,
              changeAmount: 0,
              createdAt: new Date().toISOString()
            };

            setSalesInvoices({ ...mapDocumentsById(salesDocuments), [localDraft.id]: localDraft });
            setReturnOrders(mapDocumentsById(returnDocuments));
            setTabs([{ id: localDraft.id, label: 'Hóa đơn 1', kind: 'sales' }]);
            setActiveTabId(localDraft.id);
            setScreenMode('sales');
          }
        }

        setCustomers(nextCustomers);
        setProducts(nextProducts);
        setStaff(nextStaff);
        setErrorMessage('');
        setCacheSyncStatus('synced');

        // Persist Tier 1 critical POS dataset to IndexedDB cache
        const finalSales = mapDocumentsById(salesDocuments);
        const finalReturns = mapDocumentsById(returnDocuments);
        void saveFullStoreCache(tenantCode, {
          products: nextProducts,
          customers: nextCustomers,
          salesInvoices: finalSales,
          returnOrders: finalReturns,
          staff: nextStaff
        });

// Tier 2 concurrent hydration already initiated at top of bootstrap
      } catch (error) {
        if (!ignore) {
          const status = (error as any)?.status;
          const msg = error instanceof Error ? error.message : '';
          const isAuthError =
            status === 401 ||
            msg.includes('hết hạn') ||
            msg.includes('INVALID_TOKEN') ||
            msg.includes('UNAUTHORIZED');

          if (isAuthError) {
            setIsSessionExpired(true);
            setIsAuthenticated(false);
          } else if (hydratedFromCache) {
            console.warn('[Bootstrap] Backend sync error, served from local cache:', error);
            setCacheSyncStatus('offline');
            setErrorMessage('Đang hiển thị dữ liệu lưu đệm (Ngoại tuyến). Chưa kết nối được máy chủ.');
          } else {
            setCacheSyncStatus('offline');
            setErrorMessage(msg || 'Không thể tải dữ liệu backend POS.');
          }
        }
      } finally {
      }
    }

    void bootstrap();
    return () => {
      ignore = true;
    };
  }, [bootstrapRetryTick, isAuthenticated, currentStoreInfo.code]);

  useEffect(() => {
    if (tabs.length > 0 && activeTabId) {
      const tenantCode = currentStoreInfo.code;
      if (tenantCode === 'ADMIN' || currentUser?.role === 'owner') return;
      const validUpdateTabIds = new Set(tabs.filter((tab) => tab.id.startsWith('update-')).map((tab) => tab.id));
      const sanitizedUpdateDrafts = Object.fromEntries(
        Object.entries(updateDrafts).filter(([key]) => validUpdateTabIds.has(key))
      );
      const sessionPayload = JSON.stringify({
        storeCode: tenantCode,
        tabs,
        activeTabId,
        screenMode,
        currentPage,
        updateDrafts: sanitizedUpdateDrafts,
        staleDraftRecovery
      });
      sessionStorage.setItem(`pos_session_state_${tenantCode}`, sessionPayload);
      sessionStorage.setItem('pos_session_state', sessionPayload);
    }
  }, [tabs, activeTabId, screenMode, currentPage, updateDrafts, staleDraftRecovery, currentStoreInfo.code, currentUser?.role]);

  useEffect(() => {
    if (!isAuthenticated || !currentStoreInfo.code || currentStoreInfo.code === 'ADMIN' || currentUser?.role === 'owner') return;
    const tenantCode = currentStoreInfo.code;
    if (customers.length > 0) {
      void setCacheItem(tenantCode, 'customers', customers);
    }
  }, [customers, isAuthenticated, currentStoreInfo.code, currentUser?.role]);

  useEffect(() => {
    if (!isAuthenticated || !currentStoreInfo.code || currentStoreInfo.code === 'ADMIN' || currentUser?.role === 'owner') return;
    const tenantCode = currentStoreInfo.code;
    if (products.length > 0) {
      void setCacheItem(tenantCode, 'products', products);
    }
  }, [products, isAuthenticated, currentStoreInfo.code, currentUser?.role]);

  useEffect(() => {
    if (!isAuthenticated || !currentStoreInfo.code || currentStoreInfo.code === 'ADMIN' || currentUser?.role === 'owner') return;
    const tenantCode = currentStoreInfo.code;
    if (Object.keys(salesInvoices).length > 0) {
      void setCacheItem(tenantCode, 'salesInvoices', salesInvoices);
    }
  }, [salesInvoices, isAuthenticated, currentStoreInfo.code, currentUser?.role]);

  useEffect(() => {
    if (!isAuthenticated || !currentStoreInfo.code || currentStoreInfo.code === 'ADMIN' || currentUser?.role === 'owner') return;
    const tenantCode = currentStoreInfo.code;
    if (Object.keys(returnOrders).length > 0) {
      void setCacheItem(tenantCode, 'returnOrders', returnOrders);
    }
  }, [returnOrders, isAuthenticated, currentStoreInfo.code, currentUser?.role]);

  useEffect(() => {
    if (!isAuthenticated || !currentStoreInfo.code || currentStoreInfo.code === 'ADMIN' || currentUser?.role === 'owner' || currentUser?.role === 'cashier') return;
    const tenantCode = currentStoreInfo.code;
    if (cashbookEntries.length > 0) {
      void setCacheItem(tenantCode, 'cashbookEntries', cashbookEntries);
    }
  }, [cashbookEntries, isAuthenticated, currentStoreInfo.code, currentUser?.role]);

  useEffect(() => {
    if (!errorMessage.includes('backend POS')) {
      return undefined;
    }

    const retryTimer = window.setTimeout(() => {
      setBootstrapRetryTick((tick) => tick + 1);
    }, 2500);

    return () => window.clearTimeout(retryTimer);
  }, [errorMessage]);

  const activeTab = tabs.find((tab) => tab.id === activeTabId);
  const activeDocumentId = activeTab?.documentId ?? activeTabId;
  const isActiveUpdateTab = Boolean(activeTab?.id.startsWith('update-'));
  const isActiveViewTab = Boolean(activeTab?.id.startsWith('view-') || activeTab?.isReadOnly);
  const activeSalesInvoice = salesInvoices[activeDocumentId];
    const activeReturnOrder = returnOrders[activeDocumentId];
    const baseActiveDocument = (screenMode === 'sales' || screenMode === 'order') ? activeSalesInvoice : activeReturnOrder;
    const activeDocument = isActiveViewTab
      ? (viewDrafts[activeTabId] ?? baseActiveDocument)
      : isActiveUpdateTab
        ? (updateDrafts[activeTabId] ?? baseActiveDocument)
        : baseActiveDocument;
  const activeItems = activeDocument?.items ?? [];
  const activeCustomer = activeDocument?.customer ?? fallbackCustomer;
  const displayedActiveCustomer = activeCustomer;
  const activePaymentMethod = activeDocument?.paymentMethod ?? 'cash';
  const activeTotals = useMemo(
    () =>
      calculateDocumentTotals(
        activeDocument
          ? {
              ...activeDocument,
              ...(isActiveUpdateTab && baseActiveDocument?.debtOffsetAmount !== undefined
                ? { originalDebtOffsetAmount: baseActiveDocument.debtOffsetAmount }
                : {})
            }
          : {
              kind: screenMode,
              status: 'draft' as const,
              customer: fallbackCustomer,
              items: [],
              discount: 0,
              fee: 0,
              paidAmount: 0
            }
      ),
    [activeDocument, baseActiveDocument, isActiveUpdateTab, screenMode]
  );
  const completedSalesDocuments = useMemo(
    () => Object.values(salesInvoices).filter((document) => document.kind === 'sales' && document.status === 'completed'),
    [salesInvoices]
  );
  const completedReturnDocuments = useMemo(
    () => Object.values(returnOrders).filter((document) => document.kind === 'return' && document.status === 'completed'),
    [returnOrders]
  );
  const invoiceIdsWithCompletedReturn = useMemo(() => {
    const ids = new Set<string>();
    if (completedReturnDocuments.length === 0) return ids;

    const allSales = Object.values(salesInvoices);
    completedReturnDocuments.forEach((retDoc) => {
      const ref = retDoc.referenceDocumentId;
      if (!ref) return;
      const targetDoc = allSales.find((d) => d.id === ref || d.code === ref);
      if (targetDoc) {
        const rootId = targetDoc.revisionOfId ?? targetDoc.id;
        allSales.forEach((d) => {
          if (d.id === rootId || d.revisionOfId === rootId) {
            ids.add(d.id);
            if (d.code) ids.add(d.code);
          }
        });
      } else {
        ids.add(ref);
      }
    });
    return ids;
  }, [salesInvoices, completedReturnDocuments]);
  const invoiceRowCacheRef = useRef<Map<string, { version?: number; hasCompletedReturn: boolean; status: string; row: OrderInvoiceRow }>>(new Map());
  const orderInvoiceRows = useMemo<OrderInvoiceRow[]>(() => {
    if (currentPage !== 'order-invoices') {
      return [];
    }
    const cache = invoiceRowCacheRef.current;
    const documents = Object.values(salesInvoices);
    const result: OrderInvoiceRow[] = [];

    for (let i = 0; i < documents.length; i++) {
      const document = documents[i];
      if (document.id.startsWith('local-')) continue;

      const hasReturn =
        invoiceIdsWithCompletedReturn.has(document.id) ||
        (document.code ? invoiceIdsWithCompletedReturn.has(document.code) : false);
      const displayStatus =
        document.status === 'cancelled'
          ? 'Đã hủy'
          : document.status === 'completed'
          ? 'Hoàn thành'
          : 'Phiếu tạm';

      const cached = cache.get(document.id);
      if (
        cached &&
        cached.version === document.version &&
        cached.hasCompletedReturn === hasReturn &&
        cached.status === displayStatus
      ) {
        result.push(cached.row);
        continue;
      }

      const totals = calculateDocumentTotals(document);
      const row: OrderInvoiceRow = {
        id: document.id,
        version: document.version,
        code: document.code ?? document.id.toUpperCase(),
        originalCreatedAt: document.originalCreatedAt,
        createdAt: document.createdAt,
        completedAt: document.completedAt,
        invoiceDate: document.invoiceDate,
        customerCode: isDefaultCustomer(document.customer) ? '' : (document.customer?.code || ''),
        customerName: isDefaultCustomer(document.customer) ? 'Khách lẻ' : (document.customer?.name || 'Khách lẻ'),
        customerPhone: document.customer?.phone,
        staff: document.staff || 'Quản trị viên',
        total: totals.grossTotal,
        amountDue: totals.netTotal,
        creditUsed: document.creditUsed ?? totals.creditUsed,
        amountDueAfterCredit: document.amountDueAfterCredit ?? totals.amountDueAfterCredit,
        paidAmount: document.paidAmount !== undefined ? document.paidAmount : totals.paidAmount,
        receivedAmount: totals.receivedAmount,
        changeAmount: totals.changeAmount,
        items: document.items,
        discount: document.discount,
        fee: document.fee,
        paymentMethod: document.paymentMethod,
        revisionOfId: document.revisionOfId,
        adjustedById: document.adjustedById,
        adjustmentSummary: document.adjustmentSummary,
        hasCompletedReturn: hasReturn,
        rawStatus: document.status,
        isHistorical: document.isHistorical,
        note: document.note,
        status: displayStatus
      };

      cache.set(document.id, {
        version: document.version,
        hasCompletedReturn: hasReturn,
        status: displayStatus,
        row
      });
      result.push(row);
    }

    result.sort((left, right) => {
      const rightTime = parseTimestamp(right.invoiceDate ?? right.originalCreatedAt ?? right.completedAt ?? right.createdAt);
      const leftTime = parseTimestamp(left.invoiceDate ?? left.originalCreatedAt ?? left.completedAt ?? left.createdAt);
      return rightTime - leftTime;
    });
    return result;
  }, [currentPage, salesInvoices, invoiceIdsWithCompletedReturn]);
  const netRevenueByCustomerId = useMemo<Record<string, number>>(() => {
    return calculateCustomerNetRevenueById([
      ...completedSalesDocuments,
      ...completedReturnDocuments
    ]);
  }, [completedSalesDocuments, completedReturnDocuments]);
  const orderReturnRows = useMemo<OrderReturnRow[]>(
    () =>
      Object.values(returnOrders)
        .slice()
        .sort((left, right) => {
          const rightTime = parseTimestamp(right.invoiceDate ?? right.originalCreatedAt ?? right.completedAt ?? right.createdAt);
          const leftTime = parseTimestamp(left.invoiceDate ?? left.originalCreatedAt ?? left.completedAt ?? left.createdAt);
          return rightTime - leftTime;
        })
        .map((document) => {
          const totals = calculateDocumentTotals(document);
          return {
            id: document.id,
            code: document.code ?? document.id.toUpperCase(),
            originalCreatedAt: document.originalCreatedAt,
            createdAt: document.completedAt ?? document.createdAt,
            invoiceDate: document.invoiceDate,
            customerId: document.customer?.id,
            customerCode: isDefaultCustomer(document.customer) ? '' : (document.customer?.code || ''),
            customerName: isDefaultCustomer(document.customer) ? 'Khách lẻ' : (document.customer?.name || 'Khách lẻ'),
            customerPhone: document.customer.phone,
            staff: document.staff || 'Quản trị viên',
            total: totals.netTotal,
            paidAmount: totals.paidAmount,
            refundAmount: totals.refundAmount,
            debtOffsetAmount: totals.debtOffsetAmount,
            rawStatus: document.status,
            status: document.status === 'completed' ? 'Đã trả' : document.status === 'cancelled' ? 'Đã hủy' : 'Phiếu tạm',
            referenceDocumentId: document.referenceDocumentId,
            referenceDocumentCode: document.referenceDocumentId
              ? (salesInvoices[document.referenceDocumentId]?.code ?? document.referenceDocumentId)
              : undefined,
            adjustedById: document.adjustedById,
            note: document.note,
            paymentMethod: document.paymentMethod,
            discount: document.discount,
            fee: document.fee,
            items: document.items,
            returnValue: totals.returnValue,
            exchangeValue: totals.exchangeValue,
            extraPaidAmount: totals.extraPaidAmount,
            extraDebtAmount: totals.extraDebtAmount,
            returnBalance: totals.returnBalance
          };
        }),
    [returnOrders]
  );
  const localDashboardSummary = useMemo<DashboardSummary>(() => {
    if (currentUser?.role === 'cashier') {
      return {
        revenue: 0,
        invoiceCount: 0,
        newCustomerCount: 0,
        returnTotal: 0,
        recentRevenue: [],
        topProducts: [],
        paymentBreakdown: [],
        dailyComparison: calculateDailyComparison([]),
        dailyTrend: [],
        hourlyTrend: []
      };
    }
    const salesRevenue = completedSalesDocuments.reduce((sum, document) => sum + calculateDocumentTotals(document).netTotal, 0);
    const exchangeRevenue = completedReturnDocuments.reduce((sum, document) => sum + (calculateDocumentTotals(document).exchangeValue ?? 0), 0);
    const revenue = salesRevenue + exchangeRevenue;
    const returnTotal = completedReturnDocuments.reduce(
      (sum, document) => sum + (document.returnValue ?? calculateDocumentTotals(document).returnValue ?? 0),
      0
    );
    const productMap = new Map<string, { code: string; name: string; quantity: number; total: number }>();

    completedSalesDocuments.forEach((document) => {
      document.items.forEach((item) => {
        const current = productMap.get(item.code) ?? { code: item.code, name: item.name, quantity: 0, total: 0 };
        current.quantity += item.quantity;
        current.total += item.total;
        productMap.set(item.code, current);
      });
    });

    completedReturnDocuments.forEach((document) => {
      document.items.filter((item) => item.lineKind === 'exchange').forEach((item) => {
        const current = productMap.get(item.code) ?? { code: item.code, name: item.name, quantity: 0, total: 0 };
        current.quantity += item.quantity;
        current.total += item.total;
        productMap.set(item.code, current);
      });
    });

    const salesRecent = completedSalesDocuments.map((document) => ({
      label: document.code ?? document.id,
      createdAt: document.invoiceDate ?? document.completedAt ?? document.createdAt ?? '',
      value: calculateDocumentTotals(document).netTotal
    }));
    const exchangeRecent = completedReturnDocuments.map((document) => {
      const totals = calculateDocumentTotals(document);
      return {
        label: document.code ?? document.id,
        createdAt: document.invoiceDate ?? document.completedAt ?? document.createdAt ?? '',
        value: totals.exchangeValue ?? 0
      };
    }).filter((entry) => entry.value > 0);

    const recentRevenue = [...salesRecent, ...exchangeRecent]
      .sort((left, right) => (right.createdAt || '').localeCompare(left.createdAt || ''))
      .slice(0, 7)
      .reverse()
      .map(({ label, value }) => ({ label, value }));

    return {
      revenue,
      invoiceCount: completedSalesDocuments.length,
      newCustomerCount: customers.length,
      returnTotal,
      recentRevenue,
      topProducts: Array.from(productMap.values())
        .sort((left, right) => right.quantity - left.quantity)
        .slice(0, 5)
        .map(({ code, name, quantity }) => ({ code, name, quantity })),
      paymentBreakdown: calculatePaymentBreakdown(completedSalesDocuments, completedReturnDocuments),
      dailyComparison: calculateDailyComparison(completedSalesDocuments),
      dailyTrend: calculateDailyTrend(completedSalesDocuments),
      hourlyTrend: calculateHourlyTrend(completedSalesDocuments)
    };
  }, [completedReturnDocuments, completedSalesDocuments, customers.length, currentUser?.role]);
  const localReportSummary = useMemo<ReportSummary>(() => {
    if (currentUser?.role === 'cashier') {
      return {
        revenue: 0,
        returnTotal: 0,
        netRevenue: 0,
        outstandingDebt: 0,
        cashCollected: 0,
        invoiceCount: 0,
        returnCount: 0,
        topProducts: [],
        customerDebts: [],
        endOfDay: {
          receiptTotal: 0,
          paymentTotal: 0,
          cashBalance: 0,
          salesCount: 0,
          returnCount: 0,
          orderDepositTotal: 0,
          customerPaymentTotal: 0,
          paymentBreakdown: [],
          dailyComparison: calculateDailyComparison([]),
          dailyTrend: [],
          hourlyTrend: []
        }
      };
    }
    const salesRevenue = completedSalesDocuments.reduce((sum, document) => sum + calculateDocumentTotals(document).netTotal, 0);
    const exchangeRevenue = completedReturnDocuments.reduce((sum, document) => sum + (calculateDocumentTotals(document).exchangeValue ?? 0), 0);
    const revenue = salesRevenue + exchangeRevenue;
    const returnTotal = completedReturnDocuments.reduce(
      (sum, document) => sum + (document.returnValue ?? calculateDocumentTotals(document).returnValue ?? 0),
      0
    );
    const cashCollected = completedSalesDocuments.reduce((sum, document) => sum + calculateDocumentTotals(document).paidAmount, 0)
      + completedReturnDocuments.reduce((sum, document) => sum + (calculateDocumentTotals(document).extraPaidAmount ?? 0), 0);
    const productMap = new Map<string, { code: string; name: string; quantity: number; total: number }>();

    completedSalesDocuments.forEach((document) => {
      document.items.forEach((item) => {
        const current = productMap.get(item.code) ?? { code: item.code, name: item.name, quantity: 0, total: 0 };
        current.quantity += item.quantity;
        current.total += item.total;
        productMap.set(item.code, current);
      });
    });

    completedReturnDocuments.forEach((document) => {
      document.items.filter((item) => item.lineKind === 'exchange').forEach((item) => {
        const current = productMap.get(item.code) ?? { code: item.code, name: item.name, quantity: 0, total: 0 };
        current.quantity += item.quantity;
        current.total += item.total;
        productMap.set(item.code, current);
      });
    });

    return {
      revenue,
      returnTotal,
      netRevenue: Math.max(0, revenue - returnTotal),
      outstandingDebt: customers.reduce((sum, customer) => sum + Math.max(0, customer.debt), 0),
      cashCollected,
      invoiceCount: completedSalesDocuments.length,
      returnCount: completedReturnDocuments.length,
      topProducts: Array.from(productMap.values()).sort((left, right) => right.total - left.total),
      customerDebts: customers
        .filter((customer) => customer.debt > 0)
        .sort((left, right) => right.debt - left.debt)
        .map((customer) => ({ code: customer.code, name: customer.name, debt: customer.debt })),
      endOfDay: {
        receiptTotal: cashCollected,
        paymentTotal: returnTotal,
        cashBalance: Math.max(0, cashCollected - returnTotal),
        salesCount: completedSalesDocuments.length,
        returnCount: completedReturnDocuments.length,
        orderDepositTotal: 0,
        customerPaymentTotal: 0,
        paymentBreakdown: calculatePaymentBreakdown(completedSalesDocuments, completedReturnDocuments),
        dailyComparison: calculateDailyComparison(completedSalesDocuments),
        dailyTrend: calculateDailyTrend(completedSalesDocuments),
        hourlyTrend: calculateHourlyTrend(completedSalesDocuments)
      }
    };
  }, [completedReturnDocuments, completedSalesDocuments, customers, currentUser?.role]);
  const localCashbookEntries = useMemo<CashbookEntry[]>(() => {
    if (currentUser?.role === 'cashier') {
      return [];
    }
    const documentEntries: Omit<CashbookEntry, 'balance'>[] = completedSalesDocuments
      .filter((document) => calculateDocumentTotals(document).paidAmount > 0)
      .map((document) => ({
        id: `${document.id}-paid`,
        code: document.code ?? document.id,
        createdAt: document.completedAt ?? document.createdAt,
        partnerId: document.customer?.id,
        partnerName: document.customer.name,
        type: 'receipt' as const,
        amount: calculateDocumentTotals(document).paidAmount,
        sourceType: 'sales',
        sourceId: document.id,
        paymentMethod: document.paymentMethod,
        note: 'Thu tiền hóa đơn'
      }));
    const ledgerEntries: Omit<CashbookEntry, 'balance'>[] = Object.values(ledgerByCustomerId)
      .flatMap((ledger) => ledger?.debtLedger ?? [])
      .filter((entry) => entry.entryType === 'debt_payment')
      .map((entry) => ({
        id: entry.id,
        code: entry.documentCode,
        createdAt: entry.createdAt,
        partnerId: entry.customerId,
        partnerName: customers.find((customer) => customer.id === entry.customerId)?.name ?? entry.customerId,
        type: 'receipt' as const,
        amount: entry.amount,
        sourceType: 'customer-payment',
        sourceId: entry.documentId || entry.id,
        paymentMethod: entry.paymentMethod,
        note: entry.note
      }));
    const purchaseEntries: Omit<CashbookEntry, 'balance'>[] = purchaseDocuments
      .filter((doc) => doc.status === 'completed' && (doc.paidAmount ?? 0) > 0)
      .map((doc) => ({
        id: `${doc.id}-paid`,
        code: doc.code ?? doc.id,
        createdAt: doc.completedAt ?? doc.createdAt,
        partnerId: doc.supplier?.id,
        partnerName: doc.supplier?.name ?? 'Nhà cung cấp',
        type: 'payment' as const,
        amount: doc.paidAmount ?? 0,
        sourceType: 'supplier-payment',
        sourceId: doc.id,
        paymentMethod: doc.paymentMethod,
        note: 'Chi tiền nhập hàng'
      }));
    const returnRefundEntries: Omit<CashbookEntry, 'balance'>[] = completedReturnDocuments
      .filter((doc) => (calculateDocumentTotals(doc).refundAmount ?? 0) > 0)
      .map((doc) => ({
        id: `${doc.id}-refund`,
        code: doc.code ?? doc.id,
        createdAt: doc.completedAt ?? doc.createdAt,
        partnerId: doc.customer?.id,
        partnerName: doc.customer?.name ?? 'Khách hàng',
        type: 'payment' as const,
        amount: calculateDocumentTotals(doc).refundAmount ?? 0,
        sourceType: 'return-refund',
        sourceId: doc.id,
        paymentMethod: doc.paymentMethod,
        note: 'Hoàn tiền trả hàng'
      }));
    const returnExtraEntries: Omit<CashbookEntry, 'balance'>[] = completedReturnDocuments
      .filter((doc) => (calculateDocumentTotals(doc).extraPaidAmount ?? 0) > 0)
      .map((doc) => ({
        id: `${doc.id}-extra-paid`,
        code: doc.code ?? doc.id,
        createdAt: doc.completedAt ?? doc.createdAt,
        partnerId: doc.customer?.id,
        partnerName: doc.customer?.name ?? 'Khách hàng',
        type: 'receipt' as const,
        amount: calculateDocumentTotals(doc).extraPaidAmount ?? 0,
        sourceType: 'return-extra-payment',
        sourceId: doc.id,
        paymentMethod: doc.paymentMethod,
        note: 'Thu thêm từ đổi hàng'
      }));
    let balance = 0;

    return [...documentEntries, ...ledgerEntries, ...purchaseEntries, ...returnRefundEntries, ...returnExtraEntries]
      .sort((left, right) => (left.createdAt ?? '').localeCompare(right.createdAt ?? ''))
      .map((entry) => {
        balance += entry.type === 'receipt' ? entry.amount : -entry.amount;
        return { ...entry, balance };
      })
      .reverse();
  }, [completedReturnDocuments, completedSalesDocuments, customers, ledgerByCustomerId, purchaseDocuments]);

  const setDocument = (document: SalesInvoiceState) => {
      if (isActiveViewTab) {
        return;
      }
      if (isActiveUpdateTab) {
        const next = {
          ...updateDraftsRef.current,
          [activeTabId]: document
        };
        updateDraftsRef.current = next;
        setUpdateDrafts(next);
        return;
      }
      if (document.kind === 'sales' || document.kind === 'order') {
        salesInvoicesRef.current = {
          ...salesInvoicesRef.current,
          [document.id]: document
        };
        setSalesInvoices((current) => ({
          ...current,
          [document.id]: document
        }));
        return;
      }

      returnOrdersRef.current = {
        ...returnOrdersRef.current,
        [document.id]: document
      };
      setReturnOrders((current) => ({
        ...current,
        [document.id]: document
      }));
  };

  const handleSelectStaff = (staffId: string) => {
    if (isActiveViewTab) {
      return;
    }
    setActiveStaffId(staffId);
    try {
      const code = currentStoreInfo.code;
      localStorage.setItem(`pos_active_staff_id_${code}`, staffId);
      localStorage.setItem('pos_active_staff_id', staffId);
    } catch (e) {
      console.error('Failed to save active staff to localStorage', e);
    }
    const selected = staff.find((s) => s.id === staffId);
    if (selected && activeDocument && activeDocument.status === 'draft') {
      if (activeDocument.id.startsWith('local-')) {
        setDocument({
          ...activeDocument,
          staff: selected.name,
          staffId: selected.id
        });
      } else {
        void patchPosDocument(activeDocument.id, {
          staff: selected.name,
          staffId: selected.id
        }, activeDocument.version ?? 1).then((updated) => {
          setDocument(updated);
          if (updated.kind === 'sales' || updated.kind === 'order') {
            salesInvoicesRef.current = { ...salesInvoicesRef.current, [updated.id]: updated };
          } else {
            returnOrdersRef.current = { ...returnOrdersRef.current, [updated.id]: updated };
          }
          if (updated.version !== undefined) {
            lastPersistedVersionByDocumentIdRef.current.set(updated.id, updated.version);
          }
        }).catch((err) => {
          if (isImmutableDocumentPersistError(err)) {
            void getPosDocument(activeDocument.id).then((canonical) => {
              if (canonical.kind === 'sales' || canonical.kind === 'order') {
                const next = { ...salesInvoicesRef.current, [canonical.id]: canonical };
                salesInvoicesRef.current = next;
                setSalesInvoices(next);
              } else {
                const next = { ...returnOrdersRef.current, [canonical.id]: canonical };
                returnOrdersRef.current = next;
                setReturnOrders(next);
              }
              setDocument(canonical);
            }).catch(() => {});
            return;
          }
          console.error('Failed to patch document staff', err);
          setErrorMessage(formatPosErrorMessage(err, 'Không thể cập nhật nhân viên bán hàng.'));
        });
      }
    }
  };

  const syncCustomerAcrossState = (customer: Customer) => {
    setCustomers((current) => current.map((item) => (item.id === customer.id ? { ...item, ...customer } : item)));
    setSalesInvoices((current) =>
      Object.fromEntries(
        Object.entries(current).map(([id, document]) => [
          id,
          document.customer.id === customer.id ? { ...document, customer: { ...document.customer, ...customer } } : document
        ])
      )
    );
    setReturnOrders((current) =>
      Object.fromEntries(
        Object.entries(current).map(([id, document]) => [
          id,
          document.customer.id === customer.id ? { ...document, customer: { ...document.customer, ...customer } } : document
        ])
      )
    );
    setUpdateDrafts((current) =>
      Object.fromEntries(
        Object.entries(current).map(([id, document]) => [
          id,
          document.customer.id === customer.id ? { ...document, customer: { ...document.customer, ...customer } } : document
        ])
      )
    );
  };

  const refreshCustomerDebt = async (customerId: string) => {
    const ledger = await getCustomerLedger(customerId);
    const nextCustomer = {
      ...ledger.customer,
      debt: ledger.debtSummary?.receivableDebt ?? ledger.summary.outstandingDebt,
      credit: ledger.debtSummary?.availableCredit ?? ledger.customer.credit ?? 0,
      netBalance: ledger.debtSummary?.netBalance ?? ledger.customer.netBalance
    };

    setLedgerByCustomerId((current) => ({
      ...current,
      [customerId]: ledger
    }));
    syncCustomerAcrossState(nextCustomer);
    return nextCustomer;
  };

  const ensurePersistedDraft = async (document: SalesInvoiceState): Promise<SalesInvoiceState> => {
    if (!document.id.startsWith('local-')) {
      return document;
    }

    const existingPromise = promotingDraftsRef.current.get(document.id);
    if (existingPromise) {
      return existingPromise;
    }

    const localId = document.id;
    const isReturnDoc = document.kind === 'return';
    const promotePromise = (async () => {
      const freshDraft = await createPosDocumentRequest({
        kind: isReturnDoc ? 'return' : 'sales',
        referenceDocumentId: isReturnDoc ? document.referenceDocumentId : undefined,
        staff: document.staff || currentStaff?.name || 'Quản trị viên',
        staffId: document.staffId || currentStaff?.id,
        customerId: isDefaultCustomer(document.customer) ? undefined : document.customer.id
      });

      const serverDocId = freshDraft.id;

      setTabs((current) => {
        const next = current.map((tab) => (tab.id === localId ? { ...tab, id: serverDocId } : tab));
        tabsRef.current = next;
        return next;
      });

      setActiveTabId((current) => {
        const next = current === localId ? serverDocId : current;
        activeTabIdRef.current = next;
        return next;
      });

      let promotedDoc: SalesInvoiceState;
      if (isReturnDoc) {
        const latestLocal = returnOrdersRef.current[localId] ?? document;
        promotedDoc = {
          ...latestLocal,
          id: serverDocId,
          code: freshDraft.code,
          version: freshDraft.version
        };
        setReturnOrders((current) => {
          const { [localId]: _removed, ...rest } = current;
          const next = {
            ...rest,
            [serverDocId]: promotedDoc
          };
          returnOrdersRef.current = next;
          return next;
        });
      } else {
        const latestLocal = salesInvoicesRef.current[localId] ?? document;
        promotedDoc = {
          ...latestLocal,
          id: serverDocId,
          code: freshDraft.code,
          version: freshDraft.version
        };
        setSalesInvoices((current) => {
          const { [localId]: _removed, ...rest } = current;
          const next = {
            ...rest,
            [serverDocId]: promotedDoc
          };
          salesInvoicesRef.current = next;
          return next;
        });
      }

      return promotedDoc;
    })().finally(() => {
      promotingDraftsRef.current.delete(localId);
    });

    promotingDraftsRef.current.set(localId, promotePromise);
    return promotePromise;
  };

  const persistDocument = async (document: SalesInvoiceState) => {
    if (isActiveViewTab || document.status !== 'draft' || document.kind === 'order') {
      return document;
    }

    if (document.id.startsWith('local-') && (isEmptyNewSalesDraft(document) || isUnmodifiedReturnDraft(document))) {
      return document;
    }

    const targetDocument = document.id.startsWith('local-')
      ? await ensurePersistedDraft(document)
      : document;
    const queueKey = targetDocument.id;
    const precedingPersist = persistQueueByDocumentIdRef.current.get(queueKey);
    let queuedPersist: Promise<SalesInvoiceState>;

    queuedPersist = (async () => {
      // Mutations from this client may arrive while the preceding PATCH is still
      // in flight. Preserve CAS, but carry its returned version into this save.
      const precedingSaved = precedingPersist ? await precedingPersist : undefined;
      const expectedVersion = precedingSaved?.version
        ?? lastPersistedVersionByDocumentIdRef.current.get(queueKey)
        ?? targetDocument.version
        ?? 1;
      const queuedDocument = expectedVersion === targetDocument.version
        ? targetDocument
        : { ...targetDocument, version: expectedVersion };
      const returnTotals = queuedDocument.kind === 'return' ? calculateDocumentTotals(queuedDocument) : undefined;

      const saved = await patchPosDocument(queuedDocument.id, {
        customer: queuedDocument.customer,
        items: queuedDocument.items,
        discount: queuedDocument.discount,
        fee: queuedDocument.fee,
        paymentMethod: queuedDocument.paymentMethod,
        receivedAmount: queuedDocument.receivedAmount ?? queuedDocument.paidAmount,
        paidAmount: queuedDocument.paidAmount,
        changeAmount: queuedDocument.changeAmount,
        customerId: queuedDocument.customer.id,
        invoiceDate: queuedDocument.invoiceDate,
        note: queuedDocument.note,
        useCredit: queuedDocument.useCredit,
        creditUsed: (queuedDocument.useCredit === true && queuedDocument.creditUsed === undefined ? null : queuedDocument.creditUsed) as number | undefined,
        allocationMode: queuedDocument.kind === 'return' ? (queuedDocument.allocationMode ?? 'refund') : undefined,
        debtOffsetAmount:
          queuedDocument.kind === 'return'
            ? (queuedDocument.allocationMode === 'auto' ? (null as unknown as number) : returnTotals?.debtOffsetAmount)
            : undefined,
        refundAmount: returnTotals?.refundAmount
      } as Partial<SalesInvoiceState> & { customerId: string }, expectedVersion);

      if (saved.version !== undefined) {
        lastPersistedVersionByDocumentIdRef.current.set(queueKey, saved.version);
      }

      if (saved.kind === 'sales' || saved.kind === 'order') {
        const currentLocal = salesInvoicesRef.current[saved.id];
        const nextLocal = currentLocal && currentLocal !== targetDocument
          ? { ...saved, ...currentLocal, code: saved.code, version: saved.version }
          : saved;
        const next = { ...salesInvoicesRef.current, [saved.id]: nextLocal };
        salesInvoicesRef.current = next;
        setSalesInvoices(next);
      } else {
        const currentLocal = returnOrdersRef.current[saved.id];
        const nextLocal = currentLocal && currentLocal !== targetDocument
          ? { ...saved, ...currentLocal, code: saved.code, version: saved.version }
          : saved;
        const next = { ...returnOrdersRef.current, [saved.id]: nextLocal };
        returnOrdersRef.current = next;
        setReturnOrders(next);
      }

      return saved;
    })();

    persistQueueByDocumentIdRef.current.set(queueKey, queuedPersist);
    try {
      return await queuedPersist;
    } finally {
      if (persistQueueByDocumentIdRef.current.get(queueKey) === queuedPersist) {
        persistQueueByDocumentIdRef.current.delete(queueKey);
      }
    }
  };

  type FlushPendingDraftPersistOptions = {
    source?: string;
    errorPolicy?: 'foreground' | 'background';
  };

  const flushPendingDraftPersist = async (
    options?: FlushPendingDraftPersistOptions
  ): Promise<SalesInvoiceState | undefined> => {
    if (persistDebounceTimerRef.current !== null) {
      clearTimeout(persistDebounceTimerRef.current);
      persistDebounceTimerRef.current = null;
    }

    const target = latestDraftToPersistRef.current;
    latestDraftToPersistRef.current = null;

    if (inFlightPersistPromiseRef.current) {
      try {
        await inFlightPersistPromiseRef.current;
      } catch (e) {
        if (options?.source === 'takeover-demote') {
          throw e;
        }
      }
    }

    if (!target || target.status !== 'draft' || target.kind === 'order') {
      return target ?? undefined;
    }

    if (target.id.startsWith('local-') && (isEmptyNewSalesDraft(target) || isUnmodifiedReturnDraft(target))) {
      return undefined;
    }

    let currentPromise: Promise<SalesInvoiceState | undefined>;
    const persistTask = async (): Promise<SalesInvoiceState | undefined> => {
      try {
        const saved = await persistDocument(target);
        return saved;
      } catch (error) {
        if (isImmutableDocumentPersistError(error)) {
          // A completed/cancelled/superseded document can never accept another
          // draft PATCH. Keep one explicit recovery copy instead of retrying the
          // same impossible request on every navigation.
          setStaleDraftRecovery((current) => current?.document.id === target.id
            ? current
            : { document: target, detectedAt: new Date().toISOString() });
          lastPersistedVersionByDocumentIdRef.current.delete(target.id);

          try {
            const canonical = await getPosDocument(target.id);
            if (canonical.kind === 'sales' || canonical.kind === 'order') {
              const next = { ...salesInvoicesRef.current, [canonical.id]: canonical };
              salesInvoicesRef.current = next;
              setSalesInvoices(next);
            } else {
              const next = { ...returnOrdersRef.current, [canonical.id]: canonical };
              returnOrdersRef.current = next;
              setReturnOrders(next);
            }
          } catch {
            // The recovery copy is sufficient if the canonical refresh is unavailable.
          }

          console.warn(
            `[POS] Stopped retrying immutable draft (source: ${options?.source ?? 'unknown'}, doc: ${target.id}).`
          );
          return undefined;
        }

        // Only retry transient/conflict failures. Terminal immutable failures are
        // handled above and must not poison future navigation flushes.
        latestDraftToPersistRef.current = target;

        if (isDocumentVersionConflict(error)) {
          setErrorMessage(formatPosErrorMessage(error, 'Chứng từ đã được thay đổi ở nơi khác.'));
        }

        const isBackground = (options?.errorPolicy === 'background' || currentPageRef.current !== 'pos') && options?.source !== 'takeover-demote';
        if (isBackground) {
          console.warn(
            `[POS] Background draft persist failed (source: ${options?.source ?? 'unknown'}, doc: ${target.id}):`,
            error
          );
          return undefined;
        }
        setErrorMessage(formatPosErrorMessage(error, 'Có lỗi xảy ra khi lưu chứng từ.'));
        throw error;
      } finally {
        if (inFlightPersistPromiseRef.current === currentPromise) {
          inFlightPersistPromiseRef.current = null;
        }
      }
    };

    currentPromise = persistTask();
    inFlightPersistPromiseRef.current = currentPromise;
    return await currentPromise;
  };

  const navigateToPage = (targetPage: AppPage) => {
    if ((targetPage as string) === "reports") targetPage = "dashboard";
    // Tách bạch Desktop & Mobile: 'summary' là giao diện rút gọn của Mobile.
    // Khi đang ở Desktop (!isMobile), điều hướng 'summary' về trang quản lý chuẩn 'dashboard'.
    if (!isMobile && targetPage === 'summary') {
      targetPage = 'dashboard';
    }
    if (currentUser?.role === 'cashier' && CASHIER_FORBIDDEN_PAGES.has(targetPage)) {
      setErrorMessage('Tài khoản Thu ngân không có quyền truy cập trang này theo chuẩn phân quyền bán lẻ.');
      setMenuOpen(false);
      return;
    }
    if (currentPageRef.current === 'pos' && targetPage !== 'pos') {
      void flushPendingDraftPersist({ source: `nav-to-${targetPage}`, errorPolicy: 'background' });
    }
    currentPageRef.current = targetPage;
    setCurrentPage(targetPage);
    // Không lưu 'summary' làm trang quản lý của Desktop
    if (targetPage !== 'pos' && targetPage !== 'summary') {
      setLastManagementPage(targetPage);
      try {
        localStorage.setItem('ezisale_last_management_page', targetPage);
      } catch {}
    }
    try {
      localStorage.setItem('ezisale_last_page', targetPage);
      const targetHash = targetPage === 'pos' ? '' : `#${targetPage}`;
      if (window.location.hash !== targetHash) {
        if (targetHash) {
          window.location.hash = targetHash;
        } else if (window.location.hash) {
          history.pushState(null, '', window.location.pathname + window.location.search);
        }
      }
    } catch {}
    setMenuOpen(false);
  };

  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash.replace('#', '') as AppPage;
      const validPages: AppPage[] = [
        'pos', 'dashboard', 'inventory', 'inventory-audit', 'inventory-check-sheet',
        'orders', 'order-invoices', 'order-returns', 'customers', 'suppliers',
        'purchase-orders', 'purchase-entry', 'purchase-returns', 'cashbook',
        'reports', 'staff', 'print-templates', 'summary'
      ];
      if (validPages.includes(hash) && hash !== currentPageRef.current) {
        if (!isMobile && hash === 'summary') {
          navigateToPage('dashboard');
        } else {
          navigateToPage(hash);
        }
      } else if (!hash && currentPageRef.current !== 'pos') {
        navigateToPage('pos');
      }
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, [isMobile]);

  // Đồng bộ tức thì nếu đổi kích thước màn hình sang Desktop khi đang ở summary
  useEffect(() => {
    if (!isMobile && currentPage === 'summary') {
      navigateToPage('dashboard');
    }
  }, [isMobile, currentPage]);

  const handleRecoverStaleDraft = () => {
    if (!staleDraftRecovery) return;
    const source = staleDraftRecovery.document;
    const localId = `local-${source.kind}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const recovered: SalesInvoiceState = {
      ...source,
      id: localId,
      code: '',
      status: 'draft',
      version: undefined,
      createdAt: new Date().toISOString(),
      completedAt: undefined,
      cancelledAt: undefined,
      adjustedById: undefined,
      receivedAmount: 0,
      paidAmount: 0,
      changeAmount: 0,
      useCredit: false,
      creditUsed: undefined
    };

    if (recovered.kind === 'sales') {
      const next = { ...salesInvoicesRef.current, [localId]: recovered };
      salesInvoicesRef.current = next;
      setSalesInvoices(next);
    } else {
      const next = { ...returnOrdersRef.current, [localId]: recovered };
      returnOrdersRef.current = next;
      setReturnOrders(next);
    }

    setTabs((current) => reindexTabs([
      ...current,
      { id: localId, label: buildTabLabel(recovered.kind, current), kind: recovered.kind }
    ]));
    setActiveTabId(localId);
    setScreenMode(recovered.kind);
    setStaleDraftRecovery(null);
    setErrorMessage('');
    navigateToPage('pos');
  };

  const handleDiscardStaleRecovery = async () => {
    if (!staleDraftRecovery) return;
    const docId = staleDraftRecovery.document.id;
    setStaleDraftRecovery(null);
    try {
      const cached = salesInvoicesRef.current[docId] ?? returnOrdersRef.current[docId];
      const canonical = (cached && cached.status !== 'draft') ? cached : (await getPosDocument(docId));
      if (canonical) {
        if (canonical.kind === 'sales') {
          const next = { ...salesInvoicesRef.current, [canonical.id]: canonical };
          salesInvoicesRef.current = next;
          setSalesInvoices(next);
        } else {
          const next = { ...returnOrdersRef.current, [canonical.id]: canonical };
          returnOrdersRef.current = next;
          setReturnOrders(next);
        }
        if (activeTabIdRef.current === docId) {
          setDocument(canonical);
        }
      }
    } catch {}
  };

  const mutateActiveDocument = async (
    mutator: (document: SalesInvoiceState) => SalesInvoiceState,
    options?: { debounce?: boolean }
  ) => {
    const currentTabId = activeTabIdRef.current;
    const currentTab = tabsRef.current.find((tab) => tab.id === currentTabId) ?? activeTab;
    const isCurViewTab = Boolean(currentTab?.id.startsWith('view-') || currentTab?.isReadOnly);
    const isCurUpdateTab = Boolean(currentTab?.id.startsWith('update-'));
    const docId = currentTab?.documentId ?? currentTabId;
    const curSalesDoc = salesInvoicesRef.current[docId];
    const curReturnDoc = returnOrdersRef.current[docId] ?? returnOrders[docId];
      const curActiveDoc = isCurViewTab
        ? (viewDrafts[currentTabId] ?? activeDocument)
        : isCurUpdateTab
        ? (updateDraftsRef.current[currentTabId] ?? activeDocument)
        : ((currentTab?.kind === 'return' ? curReturnDoc : curSalesDoc) ?? activeDocument);

    if (!curActiveDoc || isCurViewTab || isCompletingDocumentRef.current || (curActiveDoc.status === 'completed' && !isCurUpdateTab)) {
      return;
    }

    try {
      const nextDocument = mutator(curActiveDoc);
      setDocument(nextDocument);
      if (nextDocument.kind === 'sales' || nextDocument.kind === 'order') {
        salesInvoicesRef.current = {
          ...salesInvoicesRef.current,
          [nextDocument.id]: nextDocument
        };
      } else {
        returnOrdersRef.current = {
          ...returnOrdersRef.current,
          [nextDocument.id]: nextDocument
        };
      }

      if (nextDocument.kind === 'order') {
        return;
      }

      if (nextDocument.id.startsWith('local-') && (isEmptyNewSalesDraft(nextDocument) || isUnmodifiedReturnDraft(nextDocument))) {
        return;
      }

      if (options?.debounce && nextDocument.status === 'draft') {
        if (latestDraftToPersistRef.current && latestDraftToPersistRef.current.id !== nextDocument.id) {
          void flushPendingDraftPersist({ source: 'switch-draft-mutation', errorPolicy: 'background' });
        }
        latestDraftToPersistRef.current = nextDocument;
        if (persistDebounceTimerRef.current !== null) {
          clearTimeout(persistDebounceTimerRef.current);
        }
        persistDebounceTimerRef.current = setTimeout(() => {
          void flushPendingDraftPersist({ source: 'debounce-timer', errorPolicy: 'foreground' });
        }, 500);
        return;
      }

      if (latestDraftToPersistRef.current && latestDraftToPersistRef.current.id !== nextDocument.id) {
        void flushPendingDraftPersist({ source: 'switch-draft-immediate', errorPolicy: 'background' });
      } else if (persistDebounceTimerRef.current !== null) {
        clearTimeout(persistDebounceTimerRef.current);
        persistDebounceTimerRef.current = null;
        latestDraftToPersistRef.current = null;
      }

      try {
        await persistDocument(nextDocument);
      } catch (error) {
        if (isImmutableDocumentPersistError(error)) {
          setStaleDraftRecovery((current) => current?.document.id === nextDocument.id
            ? current
            : { document: nextDocument, detectedAt: new Date().toISOString() });
          lastPersistedVersionByDocumentIdRef.current.delete(nextDocument.id);
          try {
            const canonical = await getPosDocument(nextDocument.id);
            if (canonical.kind === 'sales' || canonical.kind === 'order') {
              const next = { ...salesInvoicesRef.current, [canonical.id]: canonical };
              salesInvoicesRef.current = next;
              setSalesInvoices(next);
            } else {
              const next = { ...returnOrdersRef.current, [canonical.id]: canonical };
              returnOrdersRef.current = next;
              setReturnOrders(next);
            }
          } catch {}
          return;
        }
        setDocument(curActiveDoc);
        toast.error(formatPosErrorMessage(error, 'Lưu thay đổi thất bại — đã hoàn tác lại dữ liệu trước đó.'));
        throw error;
      }
    } catch (error) {
      setErrorMessage(formatPosErrorMessage(error, 'Có lỗi xảy ra khi cập nhật chứng từ.'));
    }
  };

  const handleQuantityChange = (itemId: string, value: number) => {
    void mutateActiveDocument((document) => updateLineQuantity(document, itemId, value), { debounce: true });
  };

  const handlePriceChange = (itemId: string, value: number) => {
    void mutateActiveDocument((document) => updateLinePrice(document, itemId, value));
  };

  const handleUnitChange = (itemId: string, unitId: string) => {
    void mutateActiveDocument((document) => updateLineUnit(document, itemId, unitId));
  };

  const handlePriceBookChange = (itemId: string, priceBookId: string) => {
    void mutateActiveDocument((document) => updateLinePriceBook(document, itemId, priceBookId));
  };

  const handleApplyPriceBookToAll = (priceBookId: string) => {
    void mutateActiveDocument((document) => applyPriceBookToDocument(document, priceBookId));
  };

  const handleLinePricingChange = (
    itemId: string,
    pricing: {
      basePrice?: number;
      salePrice?: number;
      discountType?: 'amount' | 'percent';
      discountValue?: number;
    }
  ) => {
    void mutateActiveDocument((document) => updateLinePricing(document, itemId, pricing));
  };

  const handleNoteChange = (itemId: string, value: string) => {
    void mutateActiveDocument((document) => updateLineNote(document, itemId, value), { debounce: true });
  };

  const handleDocumentNoteChange = (value: string) => {
    void mutateActiveDocument((document) => ({ ...document, note: value }), { debounce: true });
  };

  const handleDeliveryDateChange = (value: string) => {
    void mutateActiveDocument((document) => ({ ...document, deliveryDate: value }), { debounce: true });
  };

  const handleDeliveryAddressChange = (value: string) => {
    void mutateActiveDocument((document) => ({ ...document, deliveryAddress: value }), { debounce: true });
  };

  const handleDuplicateItem = (itemId: string) => {
    void mutateActiveDocument((document) => duplicateLineWithinSlot(document, itemId, `${itemId}-copy-${Date.now()}`));
  };

  const handleRemoveItem = (itemId: string) => {
    void mutateActiveDocument((document) => removeLine(document, itemId));
  };

  const ensureDraftForNextSale = (): { tabId: string; document: SalesInvoiceState } => {
    const existing = findEmptySalesDraftTab(tabsRef.current, salesInvoicesRef.current);
    if (existing) {
      setActiveTabId(existing.tab.id);
      activeTabIdRef.current = existing.tab.id;
      setScreenMode('sales');
      return { tabId: existing.tab.id, document: existing.document };
    }

    const localId = `local-sales-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const newDocument: SalesInvoiceState = {
      id: localId,
      code: '',
      kind: 'sales',
      status: 'draft',
      customer: fallbackCustomer,
      staff: currentStaff?.name || 'Quản trị viên',
      staffId: currentStaff?.id,
      items: [],
      discount: 0,
      fee: 0,
      paymentMethod: 'cash',
      receivedAmount: 0,
      paidAmount: 0,
      changeAmount: 0,
      createdAt: new Date().toISOString()
    };

    const nextTab: InvoiceTab = {
      id: localId,
      label: buildTabLabel('sales', tabsRef.current),
      kind: 'sales'
    };
    const nextTabs = reindexTabs([...tabsRef.current, nextTab]);
    tabsRef.current = nextTabs;
    setTabs(nextTabs);

    salesInvoicesRef.current = {
      ...salesInvoicesRef.current,
      [localId]: newDocument
    };
    setSalesInvoices((current) => ({
      ...current,
      [localId]: newDocument
    }));

    setActiveTabId(localId);
    activeTabIdRef.current = localId;
    setScreenMode('sales');
    return { tabId: localId, document: newDocument };
  };

  const handleSearchProductAs = (query: string, returnLineKind?: LineItem['lineKind']) => {
    if (!activeDocument || isActiveViewTab) {
      return;
    }

    const normalized = normalizeSearchText(query);
    if (!normalized) {
      return;
    }

    let matchedUnitId: string | undefined;

    // Ưu tiên 1: Khớp chính xác theo mã hàng (code), mã vạch chính (barcode), hoặc mã vạch đơn vị (unit.barcode)
    let product = products.find((item) => {
      const code = normalizeSearchText(item.code);
      const barcode = normalizeSearchText(item.barcode ?? '');
      const matchedUnit = item.units?.find((unit) => unit.barcode && normalizeSearchText(unit.barcode) === normalized);
      if (matchedUnit) {
        matchedUnitId = matchedUnit.id;
        return true;
      }
      return code === normalized || barcode === normalized;
    });

    // Ưu tiên 2: Khớp một phần (tìm kiếm tương đối) theo code, barcode, name khi không có khớp chính xác
    if (!product) {
      product = products.find((item) => {
        const code = normalizeSearchText(item.code);
        const name = normalizeSearchText(item.name);
        const barcode = normalizeSearchText(item.barcode ?? '');
        return code.includes(normalized) || barcode.includes(normalized) || name.includes(normalized);
      });
    }

    if (!product) {
      setErrorMessage(`Không tìm thấy hàng hóa cho từ khóa: ${query}`);
      return;
    }

    // Nếu tìm thấy qua tìm kiếm tương đối nhưng sản phẩm này có unit trùng barcode, nhận diện đúng unit đó
    if (!matchedUnitId && product.units) {
      const matchedUnit = product.units.find((unit) => unit.barcode && normalizeSearchText(unit.barcode) === normalized);
      if (matchedUnit) {
        matchedUnitId = matchedUnit.id;
      }
    }

    const currentTabId = activeTabIdRef.current;
    const currentTab = tabsRef.current.find((tab) => tab.id === currentTabId) ?? activeTab;
    const isCurViewTab = Boolean(currentTab?.id.startsWith('view-') || currentTab?.isReadOnly);
    const isCurUpdateTab = Boolean(currentTab?.id.startsWith('update-'));
    if (isCurViewTab) {
      return;
    }

    const docId = currentTab?.documentId ?? currentTabId;
    const curSalesDoc = salesInvoicesRef.current[docId];
    const curReturnDoc = returnOrdersRef.current[docId] ?? returnOrders[docId];
    const curDoc = isCurUpdateTab
      ? (updateDrafts[currentTabId] ?? (currentTab?.kind === 'return' ? curReturnDoc : curSalesDoc))
      : ((currentTab?.kind === 'return' ? curReturnDoc : curSalesDoc) ?? activeDocument);

    if (curDoc?.status === 'completed' && !isCurUpdateTab) {
      if (curDoc.kind === 'return') {
        setErrorMessage('Phiếu trả hàng đã hoàn thành, không thể chỉnh sửa.');
        return;
      }

      // Cashier is entering goods on a completed sales invoice -> route seamlessly to draft
      const { document: targetDraft } = ensureDraftForNextSale();
      const updatedDraft: SalesInvoiceState = {
        ...targetDraft,
        items: recalculateLineItems([
          ...targetDraft.items,
          buildProductLine(product, targetDraft.items, targetDraft.id, undefined, matchedUnitId)
        ])
      };
      salesInvoicesRef.current[targetDraft.id] = updatedDraft;
      setDocument(updatedDraft);
      setErrorMessage('');
      persistDocument(updatedDraft).catch((error) => {
        if (isImmutableDocumentPersistError(error)) {
          return;
        }
        setErrorMessage(formatPosErrorMessage(error, 'Có lỗi xảy ra khi cập nhật chứng từ.'));
      });
      return;
    }

    void mutateActiveDocument((document) => {
      const lineKind = document.kind === 'return' ? returnLineKind ?? (document.referenceDocumentId ? 'exchange' : 'return') : undefined;
      return {
        ...document,
        items: recalculateLineItems([...document.items, buildProductLine(product, document.items, document.id, lineKind, matchedUnitId)])
      };
    });
  };

  const handleSearchProduct = (query: string) => {
    handleSearchProductAs(query);
  };

  const handleSearchReturnProduct = (query: string) => {
    handleSearchProductAs(query, 'return');
  };

  const handleSearchExchangeProduct = (query: string) => {
    handleSearchProductAs(query, 'exchange');
  };

  const recreateQuickReturnDraftWithCustomer = async (document: SalesInvoiceState, customer: Customer) => {
    const created = await createPosDocumentRequest({
      kind: 'return',
      customerId: customer.id,
      staff: currentStaff?.name || 'Quản trị viên',
      staffId: currentStaff?.id
    });
    const saved =
      document.items.length > 0
          ? await patchPosDocument(created.id, {
            customerId: customer.id,
            items: document.items,
            discount: document.discount,
            fee: document.fee,
            paymentMethod: document.paymentMethod,
            receivedAmount: document.receivedAmount ?? document.paidAmount,
            paidAmount: document.paidAmount,
            changeAmount: document.changeAmount
          }, created.version ?? 1)
        : created;

    setReturnOrders((current) => {
      const { [document.id]: _removed, ...rest } = current;
      return {
        ...rest,
        [saved.id]: saved
      };
    });
    setTabs((current) => current.map((tab) => (tab.id === document.id ? { ...tab, id: saved.id } : tab)));
    setActiveTabId(saved.id);
    setScreenMode('return');
    return saved;
  };

  const handleAssignCustomer = (query: string) => {
    if (!activeDocument || isActiveViewTab) {
      return;
    }

    const normalized = normalizeSearchText(query);
    const customer =
      customers.find((item) => item.id === query) ??
      customers.find((item) => normalizeSearchText(item.code) === normalized) ??
      customers.find(
        (item) =>
          normalizeSearchText(item.name).includes(normalized) ||
          normalizeSearchText(item.code).includes(normalized) ||
          (item.phone ?? '').includes(normalized)
      );

    if (!customer) {
      setErrorMessage(`Không tìm thấy khách hàng cho từ khóa: ${query}`);
      return;
    }

    const previousDocument = activeDocument;

    void (async () => {
      let shouldCreateNewTab = false;
      if (
        previousDocument.status !== 'draft' ||
        (!isDefaultCustomer(previousDocument.customer) && previousDocument.customer.id !== customer.id && !isDefaultCustomer(customer))
      ) {
        const option = await promptCustomerAction(previousDocument.customer.name, customer.name, true);
        if (option === null) return;
        if (option === 'nothing') return;
        if (option === 'new_tab') shouldCreateNewTab = true;
        if (option === 'replace') shouldCreateNewTab = false;
      }

      if (previousDocument.status !== 'draft' || shouldCreateNewTab) {
        if (previousDocument.kind === 'order') {
          const localId = `local-order-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
          const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
          const defaultDeliveryDate = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}T10:00`;
          const newDoc: PosDocumentState = {
            id: localId,
            code: '',
            kind: 'order',
            status: 'draft',
            customer,
            staff: currentStaff?.name || 'Thu ngân',
            staffId: currentStaff?.id,
            items: [],
            discount: 0,
            fee: 0,
            paymentMethod: 'cash',
            receivedAmount: 0,
            paidAmount: 0,
            changeAmount: 0,
            deliveryDate: defaultDeliveryDate,
            deliveryAddress: customer.address || '',
            note: '',
            createdAt: new Date().toISOString()
          };
          salesInvoicesRef.current = { ...salesInvoicesRef.current, [localId]: newDoc };
          setSalesInvoices((current) => ({ ...current, [localId]: newDoc }));
          setTabs((current) => reindexTabs([...current, { id: localId, label: buildTabLabel('order', current), kind: 'order' }]));
          setActiveTabId(localId);
          setScreenMode('order');
          return;
        }

        const newDoc = await createPosDocumentRequest({
          kind: previousDocument.kind === 'return' ? 'return' : 'sales',
          staff: currentStaff?.name || 'Quản trị viên',
          staffId: currentStaff?.id
        });
        const saved = await patchPosDocument(newDoc.id, { customerId: customer.id }, newDoc.version ?? 1);
        if (previousDocument.kind === 'sales') {
          setSalesInvoices((current) => ({ ...current, [saved.id]: saved }));
          setTabs((current) => reindexTabs([...current, { id: saved.id, label: buildTabLabel('sales', current), kind: 'sales' }]));
          setScreenMode('sales');
        } else {
          setReturnOrders((current) => ({ ...current, [saved.id]: saved }));
          setTabs((current) => reindexTabs([...current, { id: saved.id, label: buildTabLabel('return', current), kind: 'return' }]));
          setScreenMode('return');
        }
        setActiveTabId(saved.id);
        return;
      }

      const nextDocument = assignCustomerToDocument(activeDocument, customer);
      if (previousDocument.kind === 'order' && customer.address && !nextDocument.deliveryAddress) {
        nextDocument.deliveryAddress = customer.address;
      }
      setDocument(nextDocument);

      if (previousDocument.kind === 'order') {
        return;
      }

      try {
        if (!nextDocument.id.startsWith('local-') || !isDefaultCustomer(customer)) {
          await persistDocument(nextDocument);
        }
      } catch (error) {
        if (isImmutableDocumentPersistError(error)) {
          try {
            const canonical = await getPosDocument(previousDocument.id);
            if (canonical) {
              if (canonical.kind === 'sales') {
                const next = { ...salesInvoicesRef.current, [canonical.id]: canonical };
                salesInvoicesRef.current = next;
                setSalesInvoices(next);
              } else {
                const next = { ...returnOrdersRef.current, [canonical.id]: canonical };
                returnOrdersRef.current = next;
                setReturnOrders(next);
              }
              setDocument(canonical);
            }
          } catch {}
          return;
        }
        if (previousDocument.kind === 'return' && previousDocument.status === 'draft' && !previousDocument.referenceDocumentId) {
          try {
            await recreateQuickReturnDraftWithCustomer(previousDocument, customer);
            return;
          } catch {
            // Fall through to the original visible error below.
          }
        }

        setDocument(previousDocument);
        setErrorMessage(error instanceof Error ? error.message : 'Không thể cập nhật khách hàng cho chứng từ POS.');
      }
    })();
  };

  const handleInvoiceDateChange = (date: string) => {
    void mutateActiveDocument((document) => ({
      ...document,
      invoiceDate: date
    }));
  };

  const handleDiscountChange = (value: number) => {
    void mutateActiveDocument((document) => setDocumentDiscount(document, value));
  };

  const handleFeeChange = (value: number) => {
    void mutateActiveDocument((document) => setDocumentFee(document, value));
  };

  const handlePaidAmountChange = (value: number) => {
    void mutateActiveDocument((document) => setPaidAmount(document, value));
  };

  const handleChangeAmountChange = (value: number) => {
    void mutateActiveDocument((document) => setDocumentChangeAmount(document, value));
  };

  const handleResetPayment = () => {
    void mutateActiveDocument((document) => setDocumentChangeAmount(setPaidAmount(document, 0), 0));
  };

  const handleUseCreditChange = (value: boolean) => {
    void mutateActiveDocument((document) => {
      const next = setDocumentUseCredit(document, value);
      if (!value) {
        return setDocumentCreditUsed(next, 0);
      }
      return {
        ...next,
        creditUsed: undefined
      };
    });
  };

  const handleCreditUsedChange = (value: number) => {
    void mutateActiveDocument((document) => setDocumentCreditUsed(document, value));
  };

  const getRestorableCompletedDebtOffset = (document: PosDocumentState): number => {
    if (document.status !== 'completed') return 0;
    const baseline = document.kind === 'return'
      ? (returnOrdersRef.current[document.id] ?? document)
      : (salesInvoicesRef.current[document.id] ?? document);
    return Math.max(0, Math.round(baseline?.debtOffsetAmount ?? document.debtOffsetAmount ?? 0));
  };

  const handleReturnAllocationModeChange = (allocationMode: ReturnAllocationMode) => {
    void mutateActiveDocument((document) => {
      if (document.kind !== 'return') return document;
      const restorableOffset = getRestorableCompletedDebtOffset(document);
      const totals = calculateDocumentTotals({ ...document, originalDebtOffsetAmount: restorableOffset });
      const returnBalance = Math.max(0, Math.round(totals.returnBalance ?? 0));
      const liveDebt = Math.max(0, Math.round(document.customer.debt ?? 0)) + restorableOffset;
      const maximumOffset = Math.min(liveDebt, returnBalance);
      const debtOffsetAmount = allocationMode === 'refund'
        ? 0
        : allocationMode === 'debt_offset'
          ? maximumOffset
          : Math.min(Math.max(0, Math.round(document.debtOffsetAmount ?? 0)), maximumOffset);
      return {
        ...document,
        allocationMode,
        debtOffsetAmount,
        refundAmount: returnBalance - debtOffsetAmount
      };
    });
  };

  const handleReturnDebtOffsetAmountChange = (value: number) => {
    void mutateActiveDocument((document) => {
      if (document.kind !== 'return') return document;
      const restorableOffset = getRestorableCompletedDebtOffset(document);
      const totals = calculateDocumentTotals({ ...document, originalDebtOffsetAmount: restorableOffset });
      const returnBalance = Math.max(0, Math.round(totals.returnBalance ?? 0));
      const availableDebt = Math.max(0, Math.round(document.customer.debt ?? 0)) + restorableOffset;
      const maximumOffset = Math.min(availableDebt, returnBalance);
      const debtOffsetAmount = Math.min(Math.max(0, Math.round(value)), maximumOffset);
      return {
        ...document,
        allocationMode: 'split',
        debtOffsetAmount,
        refundAmount: returnBalance - debtOffsetAmount
      };
    });
  };

  const handleReturnRefundAmountChange = (value: number) => {
    void mutateActiveDocument((document) => {
      if (document.kind !== 'return') return document;
      const restorableOffset = getRestorableCompletedDebtOffset(document);
      const totals = calculateDocumentTotals({ ...document, originalDebtOffsetAmount: restorableOffset });
      const returnBalance = Math.max(0, Math.round(totals.returnBalance ?? 0));
      if (isGuestCustomer(document.customer)) {
        return {
          ...document,
          allocationMode: 'refund',
          debtOffsetAmount: 0,
          refundAmount: returnBalance,
          receivedAmount: returnBalance,
          paidAmount: returnBalance,
          paymentMethod: document.paymentMethod === 'debt' ? 'cash' : document.paymentMethod
        };
      }
      const clampedRefund = Math.min(Math.max(0, Math.round(value)), returnBalance);
      const retained = Math.max(0, returnBalance - clampedRefund);
      const availableDebt = Math.max(0, Math.round(document.customer.debt ?? 0)) + restorableOffset;
      const debtOffsetAmount = Math.min(availableDebt, retained);
      const creditDeposit = Math.max(0, retained - debtOffsetAmount);
      const nextMode: ReturnAllocationMode =
        clampedRefund === returnBalance
          ? 'refund'
          : creditDeposit === 0 && clampedRefund === 0 && debtOffsetAmount === returnBalance
            ? 'debt_offset'
            : creditDeposit === 0
              ? 'split'
              : 'auto';
      const nextPaymentMethod =
        clampedRefund === 0 && returnBalance > 0
          ? 'debt'
          : document.paymentMethod === 'debt'
            ? 'cash'
            : document.paymentMethod;
      return {
        ...document,
        paymentMethod: nextPaymentMethod,
        allocationMode: nextMode,
        debtOffsetAmount,
        refundAmount: clampedRefund,
        receivedAmount: clampedRefund,
        paidAmount: clampedRefund
      };
    });
  };

  const handlePaymentMethodChange = (value: SalesInvoiceState['paymentMethod']) => {
    void mutateActiveDocument((document) => {
      let nextDocument = setPaymentMethod(document, value);
      const restorableOffset = getRestorableCompletedDebtOffset(document);
      const totals = calculateDocumentTotals({ ...nextDocument, originalDebtOffsetAmount: restorableOffset });

      if (document.kind === 'return') {
        const returnBalance = Math.round(totals.returnBalance ?? 0);
        if (returnBalance > 0) {
          if (value === 'debt') {
            if (isGuestCustomer(document.customer)) {
              return {
                ...document,
                paymentMethod: 'cash',
                allocationMode: 'refund',
                debtOffsetAmount: 0,
                refundAmount: returnBalance,
                receivedAmount: returnBalance,
                paidAmount: returnBalance
              };
            }
            const availableDebt = Math.max(0, Math.round(document.customer.debt ?? 0)) + restorableOffset;
            const debtOffsetAmount = Math.min(availableDebt, returnBalance);
            const nextMode: ReturnAllocationMode = debtOffsetAmount === returnBalance ? 'debt_offset' : 'auto';
            return {
              ...nextDocument,
              allocationMode: nextMode,
              debtOffsetAmount,
              refundAmount: 0,
              receivedAmount: 0,
              paidAmount: 0
            };
          }
          return {
            ...nextDocument,
            allocationMode: 'refund',
            debtOffsetAmount: 0,
            refundAmount: returnBalance,
            receivedAmount: returnBalance,
            paidAmount: returnBalance
          };
        }
        const extraDue = Math.abs(Math.min(0, returnBalance));
        nextDocument = setPaidAmount(nextDocument, value === 'debt' ? 0 : extraDue);
        nextDocument = setDocumentChangeAmount(nextDocument, 0);
        return nextDocument;
      }

      if (value === 'debt') {
        nextDocument = setPaidAmount(nextDocument, 0);
      } else if (value === 'cash' || value === 'bank' || value === 'card') {
        const amountDue = totals.amountDueAfterCredit !== undefined
          ? totals.amountDueAfterCredit
          : Math.max(0, totals.netTotal - Math.max(0, nextDocument.orderDepositAmount ?? 0));
        nextDocument = setPaidAmount(nextDocument, amountDue);
      }

      return nextDocument;
    });
  };

  const handleAddSalesTab = (_clientToken?: string) => {
    const localId = `local-sales-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const newDocument: SalesInvoiceState = {
      id: localId,
      code: '',
      kind: 'sales',
      status: 'draft',
      customer: fallbackCustomer,
      staff: currentStaff?.name || 'Quản trị viên',
      staffId: currentStaff?.id,
      items: [],
      discount: 0,
      fee: 0,
      paymentMethod: 'cash',
      receivedAmount: 0,
      paidAmount: 0,
      changeAmount: 0,
      createdAt: new Date().toISOString()
    };

    setSalesInvoices((current) => ({
      ...current,
      [localId]: newDocument
    }));

    setTabs((current) => {
      const nextTab = {
        id: localId,
        label: buildTabLabel('sales', current),
        kind: 'sales' as const
      };
      return reindexTabs([...current, nextTab]);
    });
    setActiveTabId(localId);
    setScreenMode('sales');
  };

  const handleAddOrderTab = () => {
    const localId = `local-order-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const defaultDeliveryDate = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}T10:00`;
    const newDocument: PosDocumentState = {
      id: localId,
      code: '',
      kind: 'order',
      status: 'draft',
      customer: fallbackCustomer,
      staff: currentStaff?.name || 'Thu ngân',
      staffId: currentStaff?.id,
      items: [],
      discount: 0,
      fee: 0,
      paymentMethod: 'cash',
      receivedAmount: 0,
      paidAmount: 0,
      changeAmount: 0,
      deliveryDate: defaultDeliveryDate,
      deliveryAddress: '',
      note: '',
      createdAt: new Date().toISOString()
    };

    salesInvoicesRef.current = {
      ...salesInvoicesRef.current,
      [localId]: newDocument
    };
    setSalesInvoices((current) => ({
      ...current,
      [localId]: newDocument
    }));

    setTabs((current) => {
      const nextTab = {
        id: localId,
        label: buildTabLabel('order', current),
        kind: 'order' as const
      };
      return reindexTabs([...current, nextTab]);
    });
    setActiveTabId(localId);
    setScreenMode('order');
    navigateToPage('pos');
  };

  const handleDuplicateActiveSalesTab = async (clientToken?: string) => {
    if (!activeDocument || isDuplicatingTabRef.current) return;
    const token = clientToken ?? generateClientToken(`dup_${activeDocument.id}`);
    isDuplicatingTabRef.current = token;
    setIsDuplicatingTab(true);

    try {
      const document = await createPosDocumentRequest({ 
        kind: 'sales', 
        customerId: activeDocument.customer.id !== 'guest-new' ? activeDocument.customer.id : undefined,
        staff: currentStaff?.name || 'Quản trị viên',
        staffId: currentStaff?.id,
        clientToken: token
      });
      
      // Copy items over with new IDs
      const productsById = new Map(products.map((product) => [product.id, product]));
      const copiedItems = activeDocument.items
        .filter((item) => item.lineKind !== 'exchange')
        .map((item, index) => {
          const product = item.productId ? productsById.get(item.productId) : undefined;
          const {
            baseLineId: _baseLineId,
            originQuantity: _originQuantity,
            quantityHint: _quantityHint,
            lineKind: _lineKind,
            costPriceAtSale: _costPriceAtSale,
            stockWarning: _stockWarning,
            ...copyableItem
          } = item;

          return {
            ...copyableItem,
            id: `${document.id}-copy-${index + 1}`,
            index: index + 1,
            stockOnHand: product?.productType === 'service' ? undefined : product?.stockOnHand ?? item.stockOnHand
          };
        });

      const saved = await patchPosDocument(document.id, {
        customerId: activeDocument.customer.id !== 'guest-new' ? activeDocument.customer.id : undefined,
        items: copiedItems
      }, document.version ?? 1);

      setSalesInvoices((current) => ({
        ...current,
        [saved.id]: saved
      }));

      setTabs((current) => {
        const nextTab = {
          id: saved.id,
          label: buildTabLabel('sales', current),
          kind: 'sales' as const
        };
        return reindexTabs([...current, nextTab]);
      });
      setActiveTabId(saved.id);
      setScreenMode('sales');
    } finally {
      isDuplicatingTabRef.current = null;
      setIsDuplicatingTab(false);
    }
  };

  const handlePasteItems = (itemsToPaste: LineItem[]) => {
    if (!itemsToPaste || itemsToPaste.length === 0) return;
    const productsById = new Map(products.map((product) => [product.id, product]));
    void mutateActiveDocument((document) => {
      const maxIndex = document.items.reduce((max, item) => Math.max(max, item.index), 0);
      const newItems = itemsToPaste
        .filter((item) => item.lineKind !== 'exchange')
        .map((item, index) => {
          const product = item.productId ? productsById.get(item.productId) : undefined;
          const {
            baseLineId: _baseLineId,
            originQuantity: _originQuantity,
            quantityHint: _quantityHint,
            lineKind: _lineKind,
            costPriceAtSale: _costPriceAtSale,
            stockWarning: _stockWarning,
            ...copyableItem
          } = item;

          return {
            ...copyableItem,
            id: `${document.id}-pasted-${maxIndex + index + 1}-${Date.now()}-${index}`,
            index: maxIndex + index + 1,
            stockOnHand: product?.productType === 'service' ? undefined : product?.stockOnHand ?? item.stockOnHand
          };
        });

      return {
        ...document,
        items: recalculateLineItems([...document.items, ...newItems])
      };
    });
  };

  const handleDuplicateInvoiceToSalesTab = async (
    invoice: OrderInvoiceRow | PosDocumentState | { id: string },
    clientToken?: string,
    selectedItemCodesOrIds?: string[]
  ) => {
    if (isDuplicatingTabRef.current) return;
    let source = salesInvoices[invoice.id];
    if (!source) {
      try {
        source = await getPosDocument(invoice.id);
      } catch {
        throw new Error('Không tìm thấy hóa đơn gốc để sao chép.');
      }
    }
    if (!source) {
      throw new Error('Không tìm thấy hóa đơn gốc để sao chép.');
    }

    const token = clientToken ?? generateClientToken(`dup_inv_${invoice.id}`);
    isDuplicatingTabRef.current = token;
    setIsDuplicatingTab(true);

    try {
      const draft = await createPosDocumentRequest({
        kind: 'sales',
        customerId: source.customer?.id,
        staff: currentStaff?.name || 'Quản trị viên',
        staffId: currentStaff?.id,
        clientToken: token
      });
      const productsById = new Map(products.map((product) => [product.id, product]));
      const sourceItems = source.items ?? [];
      const hasItemFilter = Boolean(selectedItemCodesOrIds && selectedItemCodesOrIds.length > 0);
      const itemsToCopy = hasItemFilter
        ? sourceItems.filter((item) => selectedItemCodesOrIds!.includes(item.id) || selectedItemCodesOrIds!.includes(item.code))
        : sourceItems;

      const copiedItems = itemsToCopy
        .filter((item) => item.lineKind !== 'exchange')
        .map((item, index) => {
          const product = item.productId ? productsById.get(item.productId) : undefined;
          const {
            baseLineId: _baseLineId,
            originQuantity: _originQuantity,
            quantityHint: _quantityHint,
            lineKind: _lineKind,
            costPriceAtSale: _costPriceAtSale,
            stockWarning: _stockWarning,
            ...copyableItem
          } = item;

          return {
            ...copyableItem,
            id: `${draft.id}-copy-${index + 1}`,
            index: index + 1,
            stockOnHand: product?.productType === 'service' ? undefined : product?.stockOnHand ?? item.stockOnHand
          };
        });

      const copied = await patchPosDocument(draft.id, {
        customerId: source.customer?.id,
        items: recalculateLineItems(copiedItems),
        discount: hasItemFilter ? 0 : source.discount,
        fee: 0,
        paymentMethod: source.paymentMethod,
        paidAmount: 0,
        receivedAmount: 0,
        note: source.note ? `Sao chép từ ${source.code ?? source.id}: ${source.note}` : `Sao chép từ ${source.code ?? source.id}`
      }, draft.version ?? 1);

      setSalesInvoices((current) => ({
        ...current,
        [copied.id]: copied
      }));
      setTabs((current) => reindexTabs([...current, { id: copied.id, label: buildTabLabel('sales', current), kind: 'sales' }]));
      setActiveTabId(copied.id);
      setScreenMode('sales');
      navigateToPage('pos');
    } finally {
      isDuplicatingTabRef.current = null;
      setIsDuplicatingTab(false);
    }
  };

  const handleOpenInvoiceUpdateTab = async (
    invoice: OrderInvoiceRow | PosDocumentState | { id: string; code?: string; adjustedById?: string; hasCompletedReturn?: boolean; confirmedReturnReversal?: boolean }
  ) => {
    if (!invoice?.id) return;
    const targetId = invoice.id;

    // Early guard: if revision is already superseded, reject immediately
    if ((invoice as any).adjustedById && (invoice as any).adjustedById.trim().length > 0) {
      setErrorMessage('Hóa đơn đã có bản điều chỉnh mới hơn, không thể chỉnh sửa.');
      return;
    }

    // Flush any pending POS draft persist from previous draft in background before opening edit tab
    try {
      await flushPendingDraftPersist({ source: 'before-invoice-edit', errorPolicy: 'background' });
    } catch {
      // Background flush errors must not abort or contaminate foreground invoice editing
    }

    // 1. Fast check: if an update tab already exists for this document, focus it immediately
    const existingTab = findExistingUpdateTab(tabsRef.current, targetId);
    if (existingTab) {
      setActiveTabId(existingTab.id);
      setScreenMode(existingTab.kind);
      navigateToPage('pos');
      return;
    }

    // 2. In-flight guard: if another request is currently opening an update tab for this document, wait for it
    if (inFlightEditInvoiceRef.current.has(targetId)) {
      try {
        await inFlightEditInvoiceRef.current.get(targetId);
      } catch {
        // Continue to evaluate
      }
      const existingAfterInFlight = findExistingUpdateTab(tabsRef.current, targetId);
      if (existingAfterInFlight) {
        setActiveTabId(existingAfterInFlight.id);
        setScreenMode(existingAfterInFlight.kind);
        navigateToPage('pos');
      }
      return;
    }

    let resolveInFlight!: () => void;
    let rejectInFlight!: (err: any) => void;
    const inFlightPromise = new Promise<void>((resolve, reject) => {
      resolveInFlight = resolve;
      rejectInFlight = reject;
    });
    inFlightEditInvoiceRef.current.set(targetId, inFlightPromise);

    try {
      let source = salesInvoices[targetId];
      if (!source) {
        try {
          source = await getPosDocument(targetId);
          setSalesInvoices((current) => ({ ...current, [source.id]: source }));
        } catch {
          setErrorMessage('Không tìm thấy hóa đơn cần chỉnh sửa.');
          return;
        }
      }

      if (!source) {
        setErrorMessage('Không tìm thấy hóa đơn cần chỉnh sửa.');
        return;
      }

      // Guard against editing superseded revisions
      if (source.adjustedById && source.adjustedById.trim().length > 0) {
        setErrorMessage('Hóa đơn đã có bản điều chỉnh mới hơn, không thể chỉnh sửa.');
        return;
      }

      // Check again with authoritative source.id in case targetId was code/alias
      const existingBySource = findExistingUpdateTab(tabsRef.current, source.id);
      if (existingBySource) {
        setActiveTabId(existingBySource.id);
        setScreenMode(existingBySource.kind);
        navigateToPage('pos');
        return;
      }

      const hasCompletedReturn =
        Boolean((invoice as any).hasCompletedReturn) ||
        Boolean(source.hasCompletedReturn) ||
        invoiceIdsWithCompletedReturn.has(invoice.id) ||
        Boolean(invoice.code && invoiceIdsWithCompletedReturn.has(invoice.code)) ||
        (source && (
          invoiceIdsWithCompletedReturn.has(source.id) ||
          Boolean(source.code && invoiceIdsWithCompletedReturn.has(source.code)) ||
          Boolean(source.revisionOfId && invoiceIdsWithCompletedReturn.has(source.revisionOfId))
        ));

      if (hasCompletedReturn && !(invoice as any).confirmedReturnReversal) {
        const confirmed = await confirmAction({
          title: 'Xác nhận sửa hóa đơn có trả hàng',
          message: CONFIRM_EDIT_INVOICE_WITH_COMPLETED_RETURN_MESSAGE,
          confirmLabel: 'Tiếp tục',
          cancelLabel: 'Hủy',
          tone: 'warning'
        });
        if (!confirmed) {
          return false;
        }
      }

      const tabId = `update-${source.id}`;
      // Preserve existing update draft if present (e.g. user modifications in progress)
      setUpdateDrafts((current) => {
        if (current[tabId]) {
          return current;
        }
        return {
          ...current,
          [tabId]: structuredClone(source)
        };
      });

      setTabs((current) => {
        if (findExistingUpdateTab(current, source.id)) {
          return current;
        }

        const next = [
          ...current,
          {
            id: tabId,
            documentId: source.id,
            label: `Update ${source.code ?? invoice.code ?? source.id}`,
            kind: 'sales' as const
          }
        ];
        tabsRef.current = next;
        return next;
      });

      setActiveTabId(tabId);
      setScreenMode('sales');
      navigateToPage('pos');
      return true;
    } catch (error) {
      rejectInFlight(error);
      throw error;
    } finally {
      inFlightEditInvoiceRef.current.delete(targetId);
      resolveInFlight();
    }
  };

  const handleOpenReturnViewTab = async (
    returnDoc: OrderReturnRow | PosDocumentState | { id: string; code?: string }
  ) => {
    try {
      await flushPendingDraftPersist({ source: 'before-return-view', errorPolicy: 'background' });
    } catch {
      // ignore
    }

    let source = returnOrders[returnDoc.id];
    if (!source) {
      try {
        source = await getPosDocument(returnDoc.id);
        setReturnOrders((current) => ({ ...current, [source.id]: source }));
      } catch {
        setErrorMessage('Không tìm thấy phiếu trả hàng cần xem.');
        return;
      }
    }

    const tabId = `view-${source.id}`;
    setViewDrafts((current) => ({
      ...current,
      [tabId]: structuredClone(source)
    }));
    setTabs((current) => {
      if (current.some((tab) => tab.id === tabId)) {
        return current;
      }

      return [
        ...current,
        {
          id: tabId,
          documentId: source.id,
          label: `Xem ${source.code ?? returnDoc.code ?? source.id}`,
          kind: 'return' as const,
          isReadOnly: true
        }
      ];
    });
    setActiveTabId(tabId);
    setScreenMode('return');
    navigateToPage('pos');
  };

  const handleOpenInvoiceViewTab = async (
    invoice: OrderInvoiceRow | PosDocumentState | { id: string; code?: string }
  ) => {
    try {
      await flushPendingDraftPersist({ source: 'before-invoice-view', errorPolicy: 'background' });
    } catch {
      // ignore
    }

    let source = salesInvoices[invoice.id];
    if (!source) {
      try {
        source = await getPosDocument(invoice.id);
        setSalesInvoices((current) => ({ ...current, [source.id]: source }));
      } catch {
        setErrorMessage('Không tìm thấy hóa đơn cần xem.');
        return;
      }
    }

    if (source.kind !== 'sales') {
      setErrorMessage('Chỉ hỗ trợ xem hóa đơn bán hàng.');
      return;
    }

    const tabId = `view-${source.id}`;
    setViewDrafts((current) => ({
      ...current,
      [tabId]: structuredClone(source)
    }));
    setTabs((current) => {
      if (current.some((tab) => tab.id === tabId)) {
        return current;
      }

      return [
        ...current,
        {
          id: tabId,
          documentId: source.id,
          label: `Xem ${source.code ?? invoice.code ?? source.id}`,
          kind: 'sales' as const,
          isReadOnly: true
        }
      ];
    });
    setActiveTabId(tabId);
    setScreenMode('sales');
    navigateToPage('pos');
  };

  const handleAddReturnTab = async (referenceDocumentId?: string, clientToken?: string) => {
    if (!referenceDocumentId) {
      const localId = `local-return-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const localReturnDraft: SalesInvoiceState = {
        id: localId,
        code: '',
        kind: 'return',
        status: 'draft',
        customer: fallbackCustomer,
        staff: currentStaff?.name || 'Quản trị viên',
        staffId: currentStaff?.id,
        items: [],
        discount: 0,
        fee: 0,
        paymentMethod: 'cash',
        receivedAmount: 0,
        paidAmount: 0,
        changeAmount: 0,
        allocationMode: 'refund',
        debtOffsetAmount: undefined,
        refundAmount: undefined,
        createdAt: new Date().toISOString()
      };

      returnOrdersRef.current = {
        ...returnOrdersRef.current,
        [localId]: localReturnDraft
      };
      setReturnOrders((current) => ({
        ...current,
        [localId]: localReturnDraft
      }));

      setTabs((current) => {
        const nextTab = {
          id: localId,
          label: buildTabLabel('return', current),
          kind: 'return' as const
        };
        return reindexTabs([...current, nextTab]);
      });
      setActiveTabId(localId);
      setScreenMode('return');
      return;
    }

    if (isCreatingReturnTabRef.current) {
      return;
    }
    const token = clientToken ?? generateClientToken(`return_${referenceDocumentId}`);
    isCreatingReturnTabRef.current = token;
    setIsCreatingTab(true);

    try {
      const document = await createPosDocumentRequest({
        kind: 'return',
        referenceDocumentId,
        staff: currentStaff?.name || 'Quản trị viên',
        staffId: currentStaff?.id,
        clientToken: token
      });

      returnOrdersRef.current = {
        ...returnOrdersRef.current,
        [document.id]: document
      };
      setReturnOrders((current) => ({
        ...current,
        [document.id]: document
      }));

      setTabs((current) => {
        const nextTab = {
          id: document.id,
          label: buildTabLabel('return', current),
          kind: 'return' as const
        };
        return reindexTabs([...current, nextTab]);
      });
      setActiveTabId(document.id);
      setScreenMode('return');
    } catch (error) {
      console.error(error);
      setErrorMessage(error instanceof Error ? error.message : String(error));
    } finally {
      isCreatingReturnTabRef.current = null;
      setIsCreatingTab(false);
    }
  };

  const performCloseTabUi = (tabId: string) => {
    const closedIndex = tabs.findIndex((tab) => tab.id === tabId);
    if (closedIndex === -1) {
      return;
    }

    const filtered = tabs.filter((tab) => tab.id !== tabId);
    if (filtered.length === 0) {
      const activeStaffFromList = staff.find((s) => s.id === activeStaffId) || currentStaff;
      const localDraft: SalesInvoiceState = {
        id: `local-sales-${Date.now()}`,
        kind: 'sales',
        status: 'draft',
        customer: fallbackCustomer,
        staff: activeStaffFromList?.name || 'Quản trị viên',
        staffId: activeStaffFromList?.id,
        items: [],
        discount: 0,
        fee: 0,
        paymentMethod: 'cash',
        receivedAmount: 0,
        paidAmount: 0,
        changeAmount: 0,
        createdAt: new Date().toISOString()
      };

      setSalesInvoices((current) => ({
        ...current,
        [localDraft.id]: localDraft
      }));
      salesInvoicesRef.current = {
        ...salesInvoicesRef.current,
        [localDraft.id]: localDraft
      };
      const tenantCode = currentStoreInfo.code;
      if (tenantCode) {
        void setCacheItem(tenantCode, 'salesInvoices', salesInvoicesRef.current);
      }
      setTabs([{ id: localDraft.id, label: 'Hóa đơn 1', kind: 'sales' }]);
      setActiveTabId(localDraft.id);
      setScreenMode('sales');
      return;
    }

    if (activeTabId === tabId) {
      const nextIndex = Math.min(closedIndex >= 0 ? closedIndex : 0, filtered.length - 1);
      const fallback = filtered[nextIndex] ?? filtered[0];
      if (fallback) {
        setActiveTabId(fallback.id);
        setScreenMode(fallback.kind);
      }
    }

    setTabs(reindexTabs(filtered));
  };

  const discardDraftAndCleanup = async (tabId: string, targetDoc: SalesInvoiceState) => {
    // Safeguard: Never delete completed documents
    if (targetDoc.status === 'completed') {
      performCloseTabUi(tabId);
      return;
    }

    if (latestDraftToPersistRef.current?.id === tabId) {
      if (persistDebounceTimerRef.current !== null) {
        clearTimeout(persistDebounceTimerRef.current);
        persistDebounceTimerRef.current = null;
      }
      latestDraftToPersistRef.current = null;
    }

    let resolvedId = tabId;
    const inFlightPromote = promotingDraftsRef.current.get(tabId);
    if (inFlightPromote) {
      try {
        const promoted = await inFlightPromote;
        if (promoted?.id) {
          resolvedId = promoted.id;
        }
      } catch {
        // Promotion failed; continue cleaning up local state
      }
    }

    const queuedPersist = persistQueueByDocumentIdRef.current.get(resolvedId);
    if (queuedPersist) {
      try {
        await queuedPersist;
      } catch {
        // Ignore persist errors on a draft being discarded
      }
    }

    if (latestDraftToPersistRef.current?.id === resolvedId) {
      if (persistDebounceTimerRef.current !== null) {
        clearTimeout(persistDebounceTimerRef.current);
        persistDebounceTimerRef.current = null;
      }
      latestDraftToPersistRef.current = null;
    }

    const isReturnDoc = targetDoc.kind === 'return' || tabId.startsWith('return-') || tabId.startsWith('local-return-');

    // Remove from local UI & memory immediately so closed draft never lingers as "Phiếu tạm"
    if (isReturnDoc) {
      setReturnOrders((current) => {
        const next = { ...current };
        delete next[tabId];
        delete next[resolvedId];
        return next;
      });
      delete returnOrdersRef.current[tabId];
      delete returnOrdersRef.current[resolvedId];
      const tenantCode = currentStoreInfo.code;
      if (tenantCode) {
        void setCacheItem(tenantCode, 'returnOrders', returnOrdersRef.current);
      }
    } else {
      setSalesInvoices((current) => {
        const next = { ...current };
        delete next[tabId];
        delete next[resolvedId];
        return next;
      });
      delete salesInvoicesRef.current[tabId];
      delete salesInvoicesRef.current[resolvedId];
      const tenantCode = currentStoreInfo.code;
      if (tenantCode) {
        void setCacheItem(tenantCode, 'salesInvoices', salesInvoicesRef.current);
      }
    }

    setLedgerByCustomerId((current) => {
      const next = { ...current };
      Object.keys(next).forEach((cId) => {
        const ledger = next[cId];
        if (ledger?.history) {
          next[cId] = {
            ...ledger,
            history: ledger.history.filter(
              (entry) =>
                entry.id !== tabId &&
                entry.id !== resolvedId &&
                (!targetDoc.code || entry.code !== targetDoc.code)
            )
          };
        }
      });
      return next;
    });

    performCloseTabUi(resolvedId !== tabId && tabsRef.current.some((t) => t.id === resolvedId) ? resolvedId : tabId);

    if (!resolvedId.startsWith('local-')) {
      try {
        await deletePosDraftDocument(resolvedId);
        if (!isReturnDoc) {
          const nextOrders = await listBusinessOrders();
          setBusinessOrders(nextOrders);
        }
      } catch (error) {
        console.error('Failed to delete draft document on tab close', error);
      }
    }

    const customerId = targetDoc.customer?.id;
    if (customerId && customerId !== 'guest-new' && customerId !== 'guest-local') {
      try {
        await refreshCustomerDebt(customerId);
      } catch (err) {
        console.error('Failed to reload customer ledger after discarding draft', err);
      }
    }
  };

  const handleConfirmDiscardDraft = async () => {
    if (!draftToClosePrompt) return;
    const { tabId, document: targetDoc } = draftToClosePrompt;
    setDraftToClosePrompt(null);
    await discardDraftAndCleanup(tabId, targetDoc);
  };

  const handleCloseTab = (tabId: string) => {
    if (tabId.startsWith('update-')) {
      setUpdateDrafts((current) => {
        const next = { ...current };
        delete next[tabId];
        return next;
      });
      performCloseTabUi(tabId);
      return;
    }

    if (tabId.startsWith('view-')) {
      setViewDrafts((current) => {
        const next = { ...current };
        delete next[tabId];
        return next;
      });
      performCloseTabUi(tabId);
      return;
    }

    const tab = tabs.find((t) => t.id === tabId);
    if (tab?.kind === 'return' || tabId.startsWith('return-') || tabId.startsWith('local-return-')) {
      const targetReturnDoc = returnOrdersRef.current[tabId] ?? returnOrders[tabId];

      if (targetReturnDoc && targetReturnDoc.status === 'draft') {
        if (isUnmodifiedReturnDraft(targetReturnDoc)) {
          void discardDraftAndCleanup(tabId, targetReturnDoc);
          return;
        }

        // Return draft has user edits: prompt confirmation before discarding
        setDraftToClosePrompt({
          tabId,
          document: targetReturnDoc
        });
        return;
      }

      if (targetReturnDoc && targetReturnDoc.status === 'completed') {
        performCloseTabUi(tabId);
        return;
      }

      // Transient local return tab without stored state
      setReturnOrders((current) => {
        if (!(tabId in current)) return current;
        const next = { ...current };
        delete next[tabId];
        return next;
      });
      delete returnOrdersRef.current[tabId];
      performCloseTabUi(tabId);
      return;
    }

    const targetDoc = salesInvoicesRef.current[tabId] ?? salesInvoices[tabId];

    // 1. Any sales invoice draft (both local and server drafts)
    if (targetDoc && targetDoc.status === 'draft') {
      if (isEmptyNewSalesDraft(targetDoc)) {
        void discardDraftAndCleanup(tabId, targetDoc);
        return;
      }

      // Meaningful draft with items or edits: prompt user confirmation before discarding
      setDraftToClosePrompt({
        tabId,
        document: targetDoc
      });
      return;
    }

    // 2. Completed invoice: do NOT delete or alter database/orders!
    // Simply close the tab and reset to a new empty draft if it was the only tab
    if (targetDoc && targetDoc.status === 'completed') {
      performCloseTabUi(tabId);
      return;
    }

    // 3. Other local transient tabs
    if (tabId.startsWith('local-')) {
      if (latestDraftToPersistRef.current?.id === tabId) {
        if (persistDebounceTimerRef.current !== null) {
          clearTimeout(persistDebounceTimerRef.current);
          persistDebounceTimerRef.current = null;
        }
        latestDraftToPersistRef.current = null;
      }
      setSalesInvoices((current) => {
        const next = { ...current };
        delete next[tabId];
        return next;
      });
      delete salesInvoicesRef.current[tabId];
      const tenantCode = currentStoreInfo.code;
      if (tenantCode) {
        void setCacheItem(tenantCode, 'salesInvoices', salesInvoicesRef.current);
      }
      performCloseTabUi(tabId);
      return;
    }

    performCloseTabUi(tabId);
  };

  const handleSelectTab = (tabId: string) => {
    if (latestDraftToPersistRef.current && latestDraftToPersistRef.current.id !== tabId) {
      void flushPendingDraftPersist({ source: 'switch-tab', errorPolicy: 'background' });
    }
    setActiveTabId(tabId);
    activeTabIdRef.current = tabId;
    const tab = tabs.find((item) => item.id === tabId);
    if (tab) {
      setScreenMode(tab.kind);
    }
  };

  
  const handleOpenReturnUpdateTab = async (invoice: OrderReturnRow | PosDocumentState | { id: string; code?: string }) => {
    if (!invoice?.id) return;
    const targetId = invoice.id;

    if ((invoice as PosDocumentState).adjustedById) {
      setErrorMessage('Phiếu trả hàng đã có bản điều chỉnh mới hơn, không thể điều chỉnh lại phiên bản này.');
      return;
    }

    if ((invoice as PosDocumentState).isHistorical) {
      setErrorMessage('Phiếu trả hàng lịch sử chưa có dữ liệu movement để điều chỉnh an toàn.');
      return;
    }

    try {
      await flushPendingDraftPersist({ source: 'before-return-edit', errorPolicy: 'background' });
    } catch {
      // Background flush errors must not abort or contaminate foreground return editing
    }

    const existingTab = findExistingUpdateTab(tabsRef.current, targetId);
    if (existingTab) {
      setActiveTabId(existingTab.id);
      setScreenMode(existingTab.kind);
      navigateToPage('pos');
      return;
    }

    if (inFlightEditReturnRef.current.has(targetId)) {
      try {
        await inFlightEditReturnRef.current.get(targetId);
      } catch {
        // Continue
      }
      const existingAfterInFlight = findExistingUpdateTab(tabsRef.current, targetId);
      if (existingAfterInFlight) {
        setActiveTabId(existingAfterInFlight.id);
        setScreenMode(existingAfterInFlight.kind);
        navigateToPage('pos');
      }
      return;
    }

    let resolveInFlight!: () => void;
    let rejectInFlight!: (err: any) => void;
    const inFlightPromise = new Promise<void>((resolve, reject) => {
      resolveInFlight = resolve;
      rejectInFlight = reject;
    });
    inFlightEditReturnRef.current.set(targetId, inFlightPromise);

    try {
      let source = returnOrders[targetId];
      if (!source) {
        try {
          source = await getPosDocument(targetId);
          setReturnOrders((current) => ({ ...current, [source.id]: source }));
        } catch {
          setErrorMessage('Không tìm thấy phiếu trả hàng cần chỉnh sửa.');
          return;
        }
      }

      if (source.adjustedById) {
        setErrorMessage('Phiếu trả hàng đã có bản điều chỉnh mới hơn, không thể điều chỉnh lại phiên bản này.');
        return;
      }

      if (source.isHistorical) {
        setErrorMessage('Phiếu trả hàng lịch sử chưa có dữ liệu movement để điều chỉnh an toàn.');
        return;
      }

      const sourceStatus = source.status ?? (source as any).rawStatus;
      if (sourceStatus === 'cancelled') {
        setErrorMessage('Phiếu trả hàng đã hủy, không thể điều chỉnh.');
        return;
      }

      if (sourceStatus === 'completed') {
        const confirmed = await confirmAction({
          title: 'Điều chỉnh phiếu trả hàng đã hoàn tất',
          message: CONFIRM_ADJUST_COMPLETED_RETURN_MESSAGE,
          confirmLabel: 'Tiếp tục',
          cancelLabel: 'Hủy',
          tone: 'warning'
        });
        if (!confirmed) {
          return false;
        }
      }

      const existingBySource = findExistingUpdateTab(tabsRef.current, source.id);
      if (existingBySource) {
        setActiveTabId(existingBySource.id);
        setScreenMode(existingBySource.kind);
        navigateToPage('pos');
        return;
      }

      const tabId = `update-${source.id}`;
      setUpdateDrafts((current) => {
        if (current[tabId]) {
          return current;
        }
        return {
          ...current,
          [tabId]: structuredClone(source)
        };
      });

      setTabs((current) => {
        if (findExistingUpdateTab(current, source.id)) {
          return current;
        }

        const next = [
          ...current,
          {
            id: tabId,
            documentId: source.id,
            label: `${sourceStatus === 'completed' ? 'Điều chỉnh' : 'Update'} ${source.code ?? invoice.code ?? source.id}`,
            kind: 'return' as const
          }
        ];
        tabsRef.current = next;
        return next;
      });

      setActiveTabId(tabId);
      setScreenMode('return');
      navigateToPage('pos');
      return true;
    } catch (error) {
      rejectInFlight(error);
      throw error;
    } finally {
      inFlightEditReturnRef.current.delete(targetId);
      resolveInFlight();
    }
  };

  const handleCompleteDocument = async (): Promise<boolean> => {
    if (isCompletingDocumentRef.current) {
      return false;
    }
    if (!activeDocument || isActiveViewTab) {
      return false;
    }
    isCompletingDocumentRef.current = true;
    try {
      if (activeDocument.kind === 'order') {
        if (!activeDocument.items || activeDocument.items.length === 0) {
          toast.error('Vui lòng chọn ít nhất 1 mặt hàng để tạo đơn đặt hàng.');
          return false;
        }

        const totals = calculateDocumentTotals(activeDocument);
        const createdOrder = await handleCreateBusinessOrder({
          customerId: activeDocument.customer.id,
          items: activeDocument.items,
          paidAmount: Math.min(activeDocument.paidAmount ?? 0, totals.netTotal),
          paymentMethod: activeDocument.paymentMethod,
          deliveryDate: activeDocument.deliveryDate,
          deliveryAddress: activeDocument.deliveryAddress,
          note: activeDocument.note
        });

        toast.success(`Đã lưu đơn đặt hàng ${createdOrder.code} thành công!`);
        handleCloseTab(activeTabId);
        return true;
      }

      let flushedDraft: SalesInvoiceState | undefined;
      try {
        flushedDraft = await flushPendingDraftPersist({ source: 'before-complete', errorPolicy: 'foreground' });
        while (true) {
          const queuedPersist = persistQueueByDocumentIdRef.current.get(activeDocument.id);
          if (!queuedPersist) break;
          flushedDraft = await queuedPersist;
          if (persistQueueByDocumentIdRef.current.get(activeDocument.id) === queuedPersist) break;
        }
      } catch {
        return false;
      }

      const currentPersisted = activeDocument.kind === 'sales'
        ? salesInvoicesRef.current[activeDocument.id]
        : (returnOrdersRef.current[activeDocument.id] ?? returnOrders[activeDocument.id]);
      const effectiveDocument = currentPersisted ?? activeDocument;

      if (effectiveDocument.status === 'completed' && !isActiveUpdateTab) {
        setDocument(effectiveDocument);
        setErrorMessage('Hóa đơn đã được hoàn tất trước đó.');
        return false;
      }

      try {
      if (activeDocument.status === 'completed' && isActiveUpdateTab) {
        const originalDocument = activeDocument.kind === 'sales'
          ? salesInvoices[activeDocument.id]
          : returnOrders[activeDocument.id];

        const isItemsIdentical = () => {
          if (!originalDocument?.items || !activeDocument.items) return false;
          if (originalDocument.items.length !== activeDocument.items.length) return false;
          for (let i = 0; i < originalDocument.items.length; i++) {
            const o = originalDocument.items[i];
            const a = activeDocument.items[i];
            if (
              o.productId !== a.productId ||
              o.quantity !== a.quantity ||
              o.price !== a.price ||
              o.discountType !== a.discountType ||
              (o.discountValue ?? 0) !== (a.discountValue ?? 0) ||
              o.unitId !== a.unitId
            ) {
              return false;
            }
          }
          return true;
        };

        const isMetadataOnly = Boolean(
          originalDocument &&
          isItemsIdentical() &&
          originalDocument.customer?.id === activeDocument.customer?.id &&
          (originalDocument.discount ?? 0) === (activeDocument.discount ?? 0) &&
          (originalDocument.fee ?? 0) === (activeDocument.fee ?? 0) &&
          (originalDocument.receivedAmount ?? originalDocument.paidAmount ?? 0) ===
            (activeDocument.receivedAmount ?? activeDocument.paidAmount ?? 0) &&
          (originalDocument.paidAmount ?? 0) === (activeDocument.paidAmount ?? 0) &&
          (originalDocument.useCredit !== false) === (activeDocument.useCredit !== false) &&
          (originalDocument.creditUsed ?? 0) === (activeDocument.creditUsed ?? 0) &&
          (originalDocument.allocationMode ?? 'refund') === (activeDocument.allocationMode ?? 'refund') &&
          (originalDocument.debtOffsetAmount ?? 0) === (activeDocument.debtOffsetAmount ?? 0) &&
          (originalDocument.refundAmount ?? 0) === (activeDocument.refundAmount ?? 0) &&
          (originalDocument.changeAmount ?? 0) === (activeDocument.changeAmount ?? 0) &&
          (originalDocument.orderDepositAmount ?? 0) === (activeDocument.orderDepositAmount ?? 0) &&
          (originalDocument.paymentMethod ?? 'cash') === (activeDocument.paymentMethod ?? 'cash')
        );

        if (isMetadataOnly) {
          const isNoteChanged = (originalDocument?.note ?? '') !== (activeDocument.note ?? '');
          const isInvoiceDateChanged = (originalDocument?.invoiceDate ?? '') !== (activeDocument.invoiceDate ?? '');
          const changedItemNotes: Record<string, string> = {};
          if (originalDocument?.items && activeDocument.items) {
            for (let i = 0; i < activeDocument.items.length; i++) {
              const o = originalDocument.items[i];
              const a = activeDocument.items[i];
              if (a && o && (o.note ?? '') !== (a.note ?? '')) {
                changedItemNotes[a.id] = a.note ?? '';
              }
            }
          }
          const hasItemNotesChanged = Object.keys(changedItemNotes).length > 0;
          const isNoOp = !isNoteChanged && !isInvoiceDateChanged && !hasItemNotesChanged;

          const patchPayload: Record<string, any> = {};
          if (activeDocument.invoiceDate !== undefined) {
            patchPayload.invoiceDate = activeDocument.invoiceDate;
          }
          if (activeDocument.note !== undefined) {
            patchPayload.note = activeDocument.note;
          }
          if (hasItemNotesChanged) {
            patchPayload.itemNotes = changedItemNotes;
          }

          const updated = await patchPosDocument(activeDocument.id, patchPayload, activeDocument.version ?? 1);

          if (updated.kind === 'sales') {
            salesInvoicesRef.current = { ...salesInvoicesRef.current, [updated.id]: updated };
            setSalesInvoices((current) => ({ ...current, [updated.id]: updated }));
          } else {
            returnOrdersRef.current = { ...returnOrdersRef.current, [updated.id]: updated };
            setReturnOrders((current) => ({ ...current, [updated.id]: updated }));
          }

          setUpdateDrafts((curr) => {
            const next = { ...curr };
            delete next[activeTabId];
            return next;
          });

          const closedIndex = tabs.findIndex((tab) => tab.id === activeTabId);
          const remainingTabs = tabs.filter((tab) => tab.id !== activeTabId);
          if (remainingTabs.length > 0) {
            const nextIndex = Math.min(closedIndex >= 0 ? closedIndex : 0, remainingTabs.length - 1);
            const fallback = remainingTabs[nextIndex] ?? remainingTabs[0];
            setActiveTabId(fallback.id);
            setScreenMode(fallback.kind);
            setTabs(reindexTabs(remainingTabs));
          } else {
            const defaultTab = { id: 'sales-default', label: 'Hóa đơn 1', kind: 'sales' as const };
            setActiveTabId(defaultTab.id);
            setScreenMode('sales');
            setTabs([defaultTab]);
          }

          const [nextReturnInvoices] = await Promise.all([
            listReturnInvoices(),
            updated.customer?.id ? refreshCustomerDebt(updated.customer.id) : Promise.resolve(null)
          ]);
          setReturnInvoices(nextReturnInvoices);
          const docLabel = updated.kind === 'return' ? 'Phiếu trả' : 'Hóa đơn';
          if (isNoOp) {
            toast.info(`${docLabel} ${updated.code ?? updated.id} không có thay đổi.`);
          } else {
            toast.success(`Đã lưu thay đổi ${updated.code ?? updated.id}.`);
          }
          return true;
        }

        const revisionReturnAllocation = (() => {
          if (activeDocument.kind !== 'return') return {};
          const restorableOffset = Math.max(0, Math.round(originalDocument?.debtOffsetAmount ?? 0));
          const totals = calculateDocumentTotals({
            ...activeDocument,
            originalDebtOffsetAmount: restorableOffset
          });
          const returnBalance = Math.max(0, Math.round(totals.returnBalance ?? 0));
          const allocationMode = activeDocument.allocationMode ?? 'refund';
          const maximumOffset = Math.min(
            returnBalance,
            Math.max(0, Math.round(activeDocument.customer.debt ?? 0)) + restorableOffset
          );
          if (allocationMode === 'auto') {
            const refundAmount = Math.min(
              returnBalance,
              Math.max(0, Math.round(totals.refundAmount ?? activeDocument.refundAmount ?? 0))
            );
            return {
              allocationMode: 'auto' as const,
              debtOffsetAmount: null as unknown as number,
              refundAmount
            };
          }
          const debtOffsetAmount = allocationMode === 'refund'
            ? 0
            : allocationMode === 'debt_offset'
              ? maximumOffset
              : Math.min(Math.max(0, Math.round(activeDocument.debtOffsetAmount ?? 0)), maximumOffset);
          return {
            allocationMode,
            debtOffsetAmount,
            refundAmount: returnBalance - debtOffsetAmount
          };
        })();
        const revised = await revisePosDocument(activeDocument.id, {
          ...activeDocument,
          creditUsed: (activeDocument.useCredit === true && activeDocument.creditUsed === undefined ? null : activeDocument.creditUsed) as number | undefined,
          ...revisionReturnAllocation,
          customerId: activeDocument.customer.id,
          adjustmentReason: `Điều chỉnh từ tab ${activeTab?.label ?? activeDocument.code ?? activeDocument.id}`
        }, activeDocument.version ?? 1);
        const originalDocId = activeDocument.id;
        if (revised.kind === 'sales') {
          const updatedOriginal = salesInvoicesRef.current[originalDocId]
            ? { ...salesInvoicesRef.current[originalDocId], adjustedById: revised.id }
            : undefined;
          const nextSales = {
            ...salesInvoicesRef.current,
            ...(updatedOriginal ? { [originalDocId]: updatedOriginal } : {}),
            [revised.id]: revised
          };
          salesInvoicesRef.current = nextSales;
          setSalesInvoices((documents) => ({
            ...documents,
            ...(documents[originalDocId] ? { [originalDocId]: { ...documents[originalDocId], adjustedById: revised.id } } : {}),
            [revised.id]: revised
          }));
        } else {
          const updatedOriginal = returnOrdersRef.current[originalDocId]
            ? { ...returnOrdersRef.current[originalDocId], adjustedById: revised.id }
            : undefined;
          const nextReturns = {
            ...returnOrdersRef.current,
            ...(updatedOriginal ? { [originalDocId]: updatedOriginal } : {}),
            [revised.id]: revised
          };
          returnOrdersRef.current = nextReturns;
          setReturnOrders((documents) => ({
            ...documents,
            ...(documents[originalDocId] ? { [originalDocId]: { ...documents[originalDocId], adjustedById: revised.id } } : {}),
            [revised.id]: revised
          }));
        }
        setUpdateDrafts((curr) => {
          const next = { ...curr };
          delete next[activeTabId];
          return next;
        });
        setTabs((current) =>
          current.map((tab) =>
            tab.id === activeTabId
            ? {
                ...tab,
                documentId: revised.id,
                label: `${revised.kind === 'return' ? 'Điều chỉnh' : 'Update'} ${revised.code ?? revised.id}`
              }
            : tab
          )
        );
        if (revised.customer?.id) {
          setCustomers((curr) =>
            curr.map((c) =>
              c.id === revised.customer.id
                ? {
                    ...c,
                    debt: revised.debtAfter ?? c.debt,
                    credit: revised.creditAfter ?? c.credit
                  }
                : c
            )
          );
        }

        const tenantCode = currentStoreInfo.code;
        if (tenantCode) {
          if (revised.kind === 'sales') {
            void setCacheItem(tenantCode, 'salesInvoices', salesInvoicesRef.current);
          } else {
            void setCacheItem(tenantCode, 'returnOrders', returnOrdersRef.current);
          }
        }

        const isAdminRole = currentUser?.role !== 'cashier';
        void (async () => {
          try {
            const [documents, nextProducts, nextReturnInvoices] = await Promise.all([
              listPosDocumentDetails(),
              listProducts(),
              listReturnInvoices()
            ]);
            setSalesInvoices(Object.fromEntries(documents.filter((document) => document.kind === 'sales').map((document) => [document.id, document])));
            setReturnOrders(Object.fromEntries(documents.filter((document) => document.kind === 'return').map((document) => [document.id, document])));
            setProducts(nextProducts);
            setReturnInvoices(nextReturnInvoices);
            if (isAdminRole) {
              const [nextCashbookEntries, nextDashboard, nextReport] = await Promise.all([
                listCashbookEntries(),
                getDashboardReport(),
                getReportSummary()
              ]);
              setCashbookEntries(nextCashbookEntries);
              setDashboardSummary(nextDashboard);
              setReportSummary(nextReport);
            }
            if (revised.customer?.id) {
              await refreshCustomerDebt(revised.customer.id);
            }
            const previousCustomerId = activeDocument.customer?.id;
            if (previousCustomerId && previousCustomerId !== revised.customer?.id) {
              await refreshCustomerDebt(previousCustomerId);
            }
          } catch (syncError) {
            console.error('[handleCompleteDocument revision] Background sync failed:', syncError);
            const status = (syncError as any)?.status;
            const msg = syncError instanceof Error ? syncError.message : '';
            if (status === 401 || msg.includes('hết hạn') || msg.includes('INVALID_TOKEN') || msg.includes('UNAUTHORIZED')) {
              setIsSessionExpired(true);
              setIsAuthenticated(false);
            }
          }
        })();
        setErrorMessage(`Đã lưu điều chỉnh ${revised.code ?? revised.id}.`);
        return true;
      }

      const resolvedDocId = flushedDraft?.id ?? activeDocument.id;
      const targetVersion = (flushedDraft?.id === resolvedDocId ? flushedDraft.version : undefined)
        ?? lastPersistedVersionByDocumentIdRef.current.get(resolvedDocId)
        ?? activeDocument.version
        ?? 1;

      const completed = await completePosDocument(
        resolvedDocId,
        targetVersion
      );
      setDocument(completed);
      let updatedSalesInvoices = salesInvoicesRef.current;
      let updatedReturnOrders = returnOrdersRef.current;
      if (completed.kind === 'sales') {
        updatedSalesInvoices = {
          ...salesInvoicesRef.current,
          [completed.id]: completed
        };
        salesInvoicesRef.current = updatedSalesInvoices;
        setSalesInvoices((documents) => ({ ...documents, [completed.id]: completed }));
      } else {
        updatedReturnOrders = {
          ...returnOrdersRef.current,
          [completed.id]: completed
        };
        returnOrdersRef.current = updatedReturnOrders;
        setReturnOrders((documents) => ({ ...documents, [completed.id]: completed }));
      }

      let updatedCustomers = customers;
      if (completed.customer?.id) {
        updatedCustomers = customers.map((c) =>
          c.id === completed.customer.id
            ? {
                ...c,
                debt: completed.debtAfter ?? c.debt,
                credit: completed.creditAfter ?? c.credit
              }
            : c
        );
        setCustomers(updatedCustomers);
      }

      let updatedProducts = products;
      if (completed.items && completed.items.length > 0) {
        const itemQtyMap = new Map<string, number>();
        for (const it of completed.items ?? []) {
          if (!it.productId || (it as any).productType === 'service') continue;
          const conversionRate = Number((it as any).unitConversionRate) > 0 ? Number((it as any).unitConversionRate) : 1;
          const baseQty = (it.quantity ?? 0) * conversionRate;
          const direction = completed.kind === 'sales'
            ? -baseQty
            : (it.lineKind === 'exchange' ? -baseQty : baseQty);
          itemQtyMap.set(it.productId, (itemQtyMap.get(it.productId) ?? 0) + direction);
        }
        updatedProducts = products.map((p) => {
          if ((p as any).productType === 'service') return p;
          const delta = itemQtyMap.get(p.id);
          if (delta !== undefined) {
            const nextStock = Math.round(((p.stockOnHand ?? 0) + delta) * 1000) / 1000;
            return { ...p, stockOnHand: nextStock };
          }
          return p;
        });
        setProducts(updatedProducts);
      }

      const tenantCode = currentStoreInfo.code;
      if (tenantCode) {
        if (completed.kind === 'sales') {
          void setCacheItem(tenantCode, 'salesInvoices', updatedSalesInvoices);
        } else {
          void setCacheItem(tenantCode, 'returnOrders', updatedReturnOrders);
        }
        if (completed.customer?.id) {
          void setCacheItem(tenantCode, 'customers', updatedCustomers);
        }
        if (completed.items && completed.items.length > 0) {
          void setCacheItem(tenantCode, 'products', updatedProducts);
        }
      }

      const isAdminRole = currentUser?.role !== 'cashier';
      void (async () => {
        try {
          const [nextProducts, nextReturnInvoices] = await Promise.all([
            listProducts(),
            listReturnInvoices()
          ]);
          setProducts(nextProducts);
          setReturnInvoices(nextReturnInvoices);
          if (isAdminRole) {
            const [nextCashbookEntries, nextDashboard, nextReport] = await Promise.all([
              listCashbookEntries(),
              getDashboardReport(),
              getReportSummary()
            ]);
            setCashbookEntries(nextCashbookEntries);
            setDashboardSummary(nextDashboard);
            setReportSummary(nextReport);
          }
          if (completed.customer?.id) {
            await refreshCustomerDebt(completed.customer.id);
          }
        } catch (syncError) {
          console.error('[handleCompleteDocument] Background sync failed:', syncError);
          const status = (syncError as any)?.status;
          const msg = syncError instanceof Error ? syncError.message : '';
          if (status === 401 || msg.includes('hết hạn') || msg.includes('INVALID_TOKEN') || msg.includes('UNAUTHORIZED')) {
            setIsSessionExpired(true);
            setIsAuthenticated(false);
          }
        }
      })();
      return true;
    } catch (error) {
      if (isImmutableDocumentPersistError(error)) {
        try {
          const canonical = await getPosDocument(activeDocument.id);
          if (canonical) {
            if (canonical.kind === 'sales' || canonical.kind === 'order') {
              const next = { ...salesInvoicesRef.current, [canonical.id]: canonical };
              salesInvoicesRef.current = next;
              setSalesInvoices(next);
            } else {
              const next = { ...returnOrdersRef.current, [canonical.id]: canonical };
              returnOrdersRef.current = next;
              setReturnOrders(next);
            }
            setDocument(canonical);
          }
        } catch {}
        setErrorMessage('Hóa đơn đã được hoàn tất trước đó.');
        return false;
      }
      setErrorMessage(error instanceof Error ? error.message : 'Không thể hoàn tất chứng từ.');
      return false;
    }
  } finally {
    isCompletingDocumentRef.current = false;
  }
};

  const handleCancelInvoice = async (invoice: OrderInvoiceRow) => {
    if (currentUser?.role === 'cashier') {
      throw new Error('Thu ngân không có quyền hủy hóa đơn.');
    }
    const current = salesInvoices[invoice.id];
    if (!current) {
      throw new Error('Không tìm thấy hóa đơn cần hủy.');
    }

    const cancelled = await cancelPosDocument(invoice.id, {
      expectedVersion: current.version ?? 1,
      note: `Hủy hóa đơn ${invoice.code}`
    });
    const updatedSalesInvoices = { ...salesInvoicesRef.current, [invoice.id]: cancelled };
    setSalesInvoices(updatedSalesInvoices);
    salesInvoicesRef.current = updatedSalesInvoices;

    const tenantCode = currentStoreInfo.code;
    if (tenantCode) {
      void setCacheItem(tenantCode, 'salesInvoices', updatedSalesInvoices);
    }

    void (async () => {
      try {
        const [nextProducts, nextCashbookEntries, nextReturnInvoices, nextDashboard, nextReport] = await Promise.all([
          listProducts(),
          listCashbookEntries(),
          listReturnInvoices(),
          getDashboardReport(),
          getReportSummary()
        ]);
        setProducts(nextProducts);
        setCashbookEntries(nextCashbookEntries);
        setReturnInvoices(nextReturnInvoices);
        setDashboardSummary(nextDashboard);
        setReportSummary(nextReport);
        if (cancelled.customer?.id) {
          await refreshCustomerDebt(cancelled.customer.id);
        }
      } catch (err) {
        console.error('[handleCancelInvoice] Background sync failed:', err);
        const status = (err as any)?.status;
        const msg = err instanceof Error ? err.message : '';
        if (status === 401 || msg.includes('hết hạn') || msg.includes('INVALID_TOKEN') || msg.includes('UNAUTHORIZED')) {
          setIsSessionExpired(true);
          setIsAuthenticated(false);
        }
      }
    })();
  };

  const handleDeleteReturn = async (invoice: OrderReturnRow) => {
    if (currentUser?.role === 'cashier') {
      throw new Error('Thu ngân không có quyền xóa phiếu trả.');
    }
    await deleteReturnDocument(invoice.id);

    setReturnOrders((current) => {
      const next = { ...current };
      delete next[invoice.id];
      return next;
    });
    setSalesInvoices((current) => {
      const next = { ...current };
      delete next[invoice.id];
      return next;
    });
    delete salesInvoicesRef.current[invoice.id];
    delete returnOrdersRef.current[invoice.id];
    const tenantCode = currentStoreInfo.code;
    if (tenantCode) {
      void setCacheItem(tenantCode, 'returnOrders', returnOrdersRef.current);
    }

    setTabs((current) => {
      if (current.some((tab) => tab.id === invoice.id || tab.documentId === invoice.id || tab.id === `update-${invoice.id}`)) {
        return reindexTabs(current.filter((tab) => tab.id !== invoice.id && tab.documentId !== invoice.id && tab.id !== `update-${invoice.id}`));
      }
      return current;
    });

    const [nextProducts, nextCashbookEntries, nextReturnInvoices, nextDashboard, nextReport] = await Promise.all([
      listProducts(),
      listCashbookEntries(),
      listReturnInvoices(),
      getDashboardReport(),
      getReportSummary()
    ]);
    setProducts(nextProducts);
    setCashbookEntries(nextCashbookEntries);
    setReturnInvoices(nextReturnInvoices);
    setDashboardSummary(nextDashboard);
    setReportSummary(nextReport);
    if (invoice.customerId) {
      await refreshCustomerDebt(invoice.customerId);
    }
  };

  const openCustomerDetailsDialog = (customerId = activeCustomer.id) => {
    setCustomerDetailsOpen(true);
    void refreshCustomerDebt(customerId).catch((error) => {
      setErrorMessage(error instanceof Error ? error.message : 'Không thể tải công nợ khách hàng.');
    });
  };

  const openReturnInvoiceDialog = () => {
    setReturnInvoiceModalOpen(true);
    void listReturnInvoices()
      .then(setReturnInvoices)
      .catch((error) => {
        setErrorMessage(error instanceof Error ? error.message : 'Không thể tải danh sách hóa đơn trả hàng.');
      });
  };

  const printPosDocumentNative = async (documentId: string, document?: PosDocumentState): Promise<void> => {
    try {
      let doc = document || salesInvoices[documentId] || returnOrders[documentId];
      if (!doc) {
        try {
          doc = await getPosDocument(documentId);
        } catch {
          // ignore
        }
      }
      if (doc) {
        const docCustId = doc.customer?.id ?? (doc as any).customerId;
        const matchedCustomer = customers.find((c) => c.id === docCustId);
        const printEngine = await import('./lib/printEngine');
        if (doc.kind === 'return') {
          await printEngine.printReturnInvoiceDirectly(doc, matchedCustomer, currentStoreInfo.code);
        } else if ((doc as any).kind === 'quote' || (doc as any).businessKind === 'quote') {
          await printEngine.printQuoteDirectly(doc, matchedCustomer, currentStoreInfo.code);
        } else {
          await printEngine.printSalesInvoiceDirectly(doc, matchedCustomer, currentStoreInfo.code);
        }
        return;
      }
      throw new Error('Không tìm thấy chứng từ cần in.');
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Không thể in hóa đơn.';
      setErrorMessage(msg);
      throw error;
    }
  };

  const handlePrintBusinessOrder = async (orderId: string): Promise<void> => {
    const order = businessOrders.find((item) => item.id === orderId);
    if (!order) {
      throw new Error('Không tìm thấy đơn đặt hàng cần in báo giá.');
    }
    const { printQuoteDirectly } = await import('./lib/printEngine');
    await printQuoteDirectly({
      ...order,
      kind: 'quote',
      businessKind: 'quote',
      discount: 0,
      fee: 0,
      receivedAmount: order.paidAmount
    } as any, undefined, currentStoreInfo.code);
  };

  const printPaymentReceiptNative = async (receiptId: string): Promise<void> => {
    try {
      const res = await fetchPaymentReceiptDetail(receiptId);
      if (res?.receipt) {
        const { printPaymentReceiptDirectly } = await import('./lib/printEngine');
        await printPaymentReceiptDirectly(res.receipt, undefined, currentStoreInfo.code);
        return;
      }
      throw new Error('Không tìm thấy phiếu thu cần in.');
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Không thể in phiếu thu.';
      setErrorMessage(msg);
      throw error;
    }
  };

  const printCustomerHistoryNative = async (customerId: string, fromDate: string, toDate: string, filter?: 'all' | 'sales' | 'return'): Promise<void> => {
    try {
      const { printCustomerHistoryDirectly } = await import('./lib/printEngine/customerHistoryPrinter');
      await printCustomerHistoryDirectly(customerId, fromDate, toDate, filter || 'all', undefined, currentStoreInfo.code);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Không thể in lịch sử lúc này.';
      setErrorMessage(msg);
      throw error;
    }
  };

  const ensureDocumentForPrintOrShare = async (doc: SalesInvoiceState): Promise<SalesInvoiceState> => {
    if (doc.status !== 'draft') {
      return doc;
    }
    const isDirtyPending =
      latestDraftToPersistRef.current?.id === doc.id ||
      persistDebounceTimerRef.current !== null ||
      Boolean(inFlightPersistPromiseRef.current);

    if (!isDirtyPending && !doc.id.startsWith('local-')) {
      const queuedPersist = persistQueueByDocumentIdRef.current.get(doc.id);
      if (queuedPersist) {
        try {
          return await queuedPersist;
        } catch {
          return doc;
        }
      }
      return doc;
    }

    try {
      const flushed = await flushPendingDraftPersist({ source: 'before-print', errorPolicy: 'foreground' });
      if (flushed && flushed.id === doc.id) {
        return flushed;
      }
      const cached = (doc.kind === 'sales' || doc.kind === 'order')
        ? salesInvoicesRef.current[doc.id]
        : (returnOrdersRef.current[doc.id] ?? returnOrders[doc.id]);
      if (cached && cached.status !== 'draft') {
        setDocument(cached);
        return cached;
      }
      if (!doc.id.startsWith('local-') && cached && !latestDraftToPersistRef.current) {
        return cached;
      }
      return await persistDocument(doc);
    } catch (error) {
      if (isImmutableDocumentPersistError(error)) {
        try {
          const canonical = await getPosDocument(doc.id);
          if (canonical) {
            if (canonical.kind === 'sales' || canonical.kind === 'order') {
              const next = { ...salesInvoicesRef.current, [canonical.id]: canonical };
              salesInvoicesRef.current = next;
              setSalesInvoices(next);
            } else {
              const next = { ...returnOrdersRef.current, [canonical.id]: canonical };
              returnOrdersRef.current = next;
              setReturnOrders(next);
            }
            setDocument(canonical);
            return canonical;
          }
        } catch {}
        return doc;
      }
      throw error;
    }
  };

  const handlePrintActiveDocument = async () => {
    if (!activeDocument) {
      throw new Error('Không có chứng từ để in.');
    }

    let docToPrint: PosDocumentState = activeDocument;
    if (activeDocument.status === 'draft') {
      try {
        docToPrint = await ensureDocumentForPrintOrShare(activeDocument);
      } catch (error) {
        const msg = formatPosErrorMessage(error, 'Không thể lưu phiếu tạm trước khi in. Vui lòng thử lại.');
        setErrorMessage(msg);
        toast.error(msg);
        throw error;
      }
    }
    await printPosDocumentNative(docToPrint.id, docToPrint);
  };

  const handlePrintQuote = async () => {
    if (!activeDocument || !activeDocument.items || activeDocument.items.length === 0) {
      setErrorMessage('Đơn hàng chưa có sản phẩm để in báo giá.');
      return;
    }
    const { printQuoteDirectly } = await import('./lib/printEngine');
    await printQuoteDirectly(activeDocument, displayedActiveCustomer, currentStoreInfo.code);
  };

  const handleShareZaloDocument = async (doc: PosDocumentState | OrderInvoiceRow | { id: string; customerPhone?: string; customer?: { phone?: string } }) => {
    try {
      let documentToShare: any = doc;
      if ((documentToShare.kind !== 'sales' && documentToShare.kind !== 'return') && doc.id) {
        documentToShare = await getPosDocument(doc.id);
      }
      const documentKind = documentToShare.kind;
      let printHtml: string | undefined;
      if (documentKind === 'sales' || documentKind === 'return') {
        const { buildPosDocumentPrintHtml } = await import('./lib/printEngine');
        printHtml = buildPosDocumentPrintHtml(documentToShare, undefined, currentStoreInfo.code);
      }
      const result = await shareZaloPosDocument(doc.id, documentToShare, printHtml);
      if (result?.ok) {
        const rawPhone = result.phone || (doc as any).customer?.phone || (doc as any).customerPhone || '';
        openZaloConversation(rawPhone);
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Không thể chia sẻ Zalo.');
    }
  };

  const handleShareZaloActiveDocument = async () => {
    if (!activeDocument) {
      throw new Error('Không có chứng từ để chia sẻ Zalo.');
    }

    const documentToPrint = await ensureDocumentForPrintOrShare(activeDocument);
    await handleShareZaloDocument(documentToPrint);
  };

  const handleShareActiveDocument = async () => {
    if (!activeDocument) {
      throw new Error('Không có chứng từ để chia sẻ.');
    }

    const documentToShare = await ensureDocumentForPrintOrShare(activeDocument);
    setMobileShareDocument({ doc: documentToShare, customer: displayedActiveCustomer });
  };

  const handleCreateCustomer = async (payload: { name: string; code?: string; phone?: string; email?: string; address?: string; note?: string; group?: string }) => {
    if (isSubmittingCustomerRef.current) return;
    isSubmittingCustomerRef.current = true;
    setSubmittingCustomer(true);
    try {
      const customer = await createCustomer(payload);
      setCustomers((current) => [customer, ...current]);

      if (currentPage === 'pos' && activeDocument) {
        let shouldCreateNewTab = false;
        if (
          activeDocument.status !== 'draft' ||
          (!isDefaultCustomer(activeDocument.customer) && activeDocument.customer.id !== customer.id)
        ) {
          const option = await promptCustomerAction(activeDocument.customer.name, customer.name, false);
          if (option === null) return true; // consider true so the create modal closes
          if (option === 'nothing') return true;
          if (option === 'new_tab') shouldCreateNewTab = true;
          if (option === 'replace') shouldCreateNewTab = false;
        }

        if (activeDocument.status !== 'draft' || shouldCreateNewTab) {
          if (activeDocument.kind === 'order') {
            const localId = `local-order-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
            const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
            const defaultDeliveryDate = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}T10:00`;
            const newDoc: PosDocumentState = {
              id: localId,
              code: '',
              kind: 'order',
              status: 'draft',
              customer,
              staff: currentStaff?.name || 'Thu ngân',
              staffId: currentStaff?.id,
              items: [],
              discount: 0,
              fee: 0,
              paymentMethod: 'cash',
              receivedAmount: 0,
              paidAmount: 0,
              changeAmount: 0,
              deliveryDate: defaultDeliveryDate,
              deliveryAddress: customer.address || '',
              note: '',
              createdAt: new Date().toISOString()
            };
            salesInvoicesRef.current = { ...salesInvoicesRef.current, [localId]: newDoc };
            setSalesInvoices((current) => ({ ...current, [localId]: newDoc }));
            setTabs((current) => reindexTabs([...current, { id: localId, label: buildTabLabel('order', current), kind: 'order' }]));
            setActiveTabId(localId);
            setScreenMode('order');
            return true;
          }

          const newDoc = await createPosDocumentRequest({
            kind: activeDocument.kind === 'return' ? 'return' : 'sales',
            staff: currentStaff?.name || 'Quản trị viên',
            staffId: currentStaff?.id
          });
          const saved = await patchPosDocument(newDoc.id, { customerId: customer.id }, newDoc.version ?? 1);
          if (activeDocument.kind === 'sales') {
            setSalesInvoices((current) => ({ ...current, [saved.id]: saved }));
            setTabs((current) => reindexTabs([...current, { id: saved.id, label: buildTabLabel('sales', current), kind: 'sales' }]));
            setScreenMode('sales');
          } else {
            setReturnOrders((current) => ({ ...current, [saved.id]: saved }));
            setTabs((current) => reindexTabs([...current, { id: saved.id, label: buildTabLabel('return', current), kind: 'return' }]));
            setScreenMode('return');
          }
          setActiveTabId(saved.id);
        } else {
          const updated = assignCustomerToDocument(activeDocument, customer);
          if (activeDocument.kind === 'order' && customer.address && !updated.deliveryAddress) {
            updated.deliveryAddress = customer.address;
          }
          setDocument(updated);
          if (activeDocument.kind === 'order') {
            return true;
          }
          try {
            const saved = await patchPosDocument(updated.id, {
              customerId: customer.id
            }, updated.version ?? 1);
            setDocument(saved);
          } catch (error) {
            if (isImmutableDocumentPersistError(error)) {
              try {
                const canonical = await getPosDocument(activeDocument.id);
                if (canonical) {
                  if (canonical.kind === 'sales' || canonical.kind === 'order') {
                    const next = { ...salesInvoicesRef.current, [canonical.id]: canonical };
                    salesInvoicesRef.current = next;
                    setSalesInvoices(next);
                  } else {
                    const next = { ...returnOrdersRef.current, [canonical.id]: canonical };
                    returnOrdersRef.current = next;
                    setReturnOrders(next);
                  }
                  setDocument(canonical);
                }
              } catch {}
              return;
            }
            if (activeDocument.kind === 'return' && activeDocument.status === 'draft' && !activeDocument.referenceDocumentId) {
              await recreateQuickReturnDraftWithCustomer(activeDocument, customer);
            } else {
              throw error;
            }
          }
        }
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Không thể tạo khách hàng.');
      throw error;
    } finally {
      isSubmittingCustomerRef.current = false;
      setSubmittingCustomer(false);
    }
  };

  const handleCreateProduct = async (payload: ProductPayload) => {
    setSubmittingProduct(true);
    try {
      const product = await createProduct(payload);
      setProducts((current) => [product, ...current]);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Không thể tạo hàng hóa.');
      throw error;
    } finally {
      setSubmittingProduct(false);
    }
  };

  const handleUpdateProduct = async (id: string, data: Partial<Product>) => {
    setSubmittingProduct(true);
    try {
      const updated = await updateProduct(id, data);
      setProducts((current) => current.map((product) => (product.id === id ? updated : product)));
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Không thể cập nhật hàng hóa.');
      throw error;
    } finally {
      setSubmittingProduct(false);
    }
  };

  const handleUpdateSupplier = async (id: string, data: Partial<Supplier>) => {
    try {
      const updated = await updateSupplier(id, data);
      setSuppliers((current) => current.map((supplier) => (supplier.id === id ? updated : supplier)));
      setActivePurchase((current) => (current?.supplier.id === id ? { ...current, supplier: updated } : current));
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Không thể cập nhật nhà cung cấp.');
      throw error;
    }
  };

  const handleCreateSupplier = async (data: Partial<Supplier> & { name: string }) => {
    try {
      const created = await createSupplier(data);
      setSuppliers((current) => [created, ...current]);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Không thể tạo nhà cung cấp.');
      throw error;
    }
  };

  const handleDeleteSupplier = async (id: string) => {
    try {
      await deleteSupplier(id);
      setSuppliers((current) => current.filter((supplier) => supplier.id !== id));
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Không thể xóa nhà cung cấp.');
      throw error;
    }
  };

  const handleCreateSupplierPayment = async (id: string, amount: number, paymentMethod: BusinessOrderState['paymentMethod'], note: string) => {
    try {
      await createSupplierPayment(id, {
        amount,
        paymentMethod: paymentMethod ?? 'cash',
        note
      });
      const nextSuppliers = await listSuppliers();
      setSuppliers(nextSuppliers);
      const nextCashbookEntries = await listCashbookEntries();
      setCashbookEntries(nextCashbookEntries);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Không thể thanh toán công nợ nhà cung cấp.');
      throw error;
    }
  };

  const handleCreatePurchaseDocument = async (supplierId?: string) => {
    setSavingPurchase(true);
    setPurchaseErrorMessage('');
    try {
      const document = await createPurchaseDocument({ supplierId });
      setActivePurchase(document);
      setPurchaseDocuments((current) => [document, ...current]);
      return document;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Không thể tạo phiếu nhập.';
      setPurchaseErrorMessage(message);
      throw error;
    } finally {
      setSavingPurchase(false);
    }
  };

  const handlePatchPurchaseDocument = async (id: string, patch: Partial<PurchaseDocumentState> & { supplierId?: string }) => {
    setSavingPurchase(true);
    setPurchaseErrorMessage('');
    try {
      const document = await patchPurchaseDocument(id, patch);
      setActivePurchase(document);
      setPurchaseDocuments((current) => current.map((item) => (item.id === id ? document : item)));
      return document;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Không thể cập nhật phiếu nhập.';
      setPurchaseErrorMessage(message);
      throw error;
    } finally {
      setSavingPurchase(false);
    }
  };

  const handleCompletePurchaseDocument = async (id: string) => {
    setSavingPurchase(true);
    setPurchaseErrorMessage('');
    try {
      const document = await completePurchaseDocument(id);
      setActivePurchase(document);
      setPurchaseDocuments((current) => current.map((item) => (item.id === id ? document : item)));
      const [nextProducts, nextSuppliers, nextCashbook] = await Promise.all([
        listProducts(),
        listSuppliers(),
        listCashbookEntries()
      ]);
      setProducts(nextProducts);
      setSuppliers(nextSuppliers);
      setCashbookEntries(nextCashbook);
      return document;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Không thể hoàn thành phiếu nhập.';
      setPurchaseErrorMessage(message);
      throw error;
    } finally {
      setSavingPurchase(false);
    }
  };

  const handleCreateBusinessOrder = async (payload: { customerId?: string; items?: BusinessOrderState['items']; paidAmount?: number; paymentMethod?: string; deliveryDate?: string; deliveryAddress?: string; note?: string; group?: string }) => {
    const order = await createBusinessOrder(payload);
    setBusinessOrders((current) => [order, ...current]);
    return order;
  };

  const handlePatchBusinessOrder = async (id: string, payload: Partial<BusinessOrderState> & { customerId?: string }) => {
    const order = await patchBusinessOrder(id, payload);
    setBusinessOrders((current) => current.map((item) => (item.id === id ? order : item)));
    return order;
  };

  const handleCompleteBusinessOrder = async (id: string) => {
    const order = await completeBusinessOrder(id);
    setBusinessOrders((current) => current.map((item) => (item.id === id ? order : item)));
    const isCashier = currentUser?.role === 'cashier';
    const [documents, nextProducts, nextReturnInvoices, nextCashbookEntries, nextDashboard, nextReport] = await Promise.all([
      listPosDocumentDetails(),
      listProducts(),
      listReturnInvoices(),
      isCashier ? Promise.resolve(null) : listCashbookEntries(),
      isCashier ? Promise.resolve(null) : getDashboardReport(),
      isCashier ? Promise.resolve(null) : getReportSummary()
    ]);
    setSalesInvoices(Object.fromEntries(documents.filter((document) => document.kind === 'sales').map((document) => [document.id, document])));
    setReturnOrders(Object.fromEntries(documents.filter((document) => document.kind === 'return').map((document) => [document.id, document])));
    setProducts(nextProducts);
    setReturnInvoices(nextReturnInvoices);
    if (nextCashbookEntries) setCashbookEntries(nextCashbookEntries);
    if (nextDashboard) setDashboardSummary(nextDashboard);
    if (nextReport) setReportSummary(nextReport);
    await refreshCustomerDebt(order.customer.id);
    return order;
  };

  const handleCancelBusinessOrder = async (id: string, options?: { depositHandling?: 'refund' | 'retain'; note?: string }) => {
    const order = await cancelBusinessOrder(id, options);
    setBusinessOrders((current) => current.map((item) => (item.id === id ? order : item)));
    const isCashier = currentUser?.role === 'cashier';
    try {
      if (!isCashier) {
        const [nextCashbookEntries, nextDashboard, nextReport] = await Promise.all([
          listCashbookEntries(),
          getDashboardReport(),
          getReportSummary()
        ]);
        setCashbookEntries(nextCashbookEntries);
        setDashboardSummary(nextDashboard);
        setReportSummary(nextReport);
      }
      if (order.customer?.id) {
        await refreshCustomerDebt(order.customer.id);
      }
    } catch (syncError) {
      console.error('[handleCancelBusinessOrder] Background sync failed:', syncError);
    }
    return order;
  };

  const handleConvertBusinessOrderToInvoice = async (id: string) => {
    const invoice = await convertBusinessOrderToInvoice(id);
    setSalesInvoices((current) => ({ ...current, [invoice.id]: invoice }));
    setBusinessOrders((current) => current.map((item) => (item.id === id ? { ...item, status: 'converted' } : item)));
    setTabs((current) => reindexTabs([...current, { id: invoice.id, label: buildTabLabel('sales', current), kind: 'sales' }]));
    setActiveTabId(invoice.id);
    setScreenMode('sales');
    navigateToPage('pos');
  };

  const handleCreateStaff = async (payload: Partial<StaffMember> & { name: string }) => {
    const created = await createStaff(payload);
    setStaff((current) => [created, ...current]);
    return created;
  };

  const handleUpdateStaff = async (id: string, payload: Partial<StaffMember>) => {
    const updated = await updateStaff(id, payload);
    setStaff((current) => current.map((item) => (item.id === id ? updated : item)));
    return updated;
  };

  const handleDeleteStaff = async (id: string) => {
    await deleteStaff(id);
    setStaff((current) => current.filter((item) => item.id !== id));
  };

  const handleCreateInventoryCheck = async (payload: { items?: InventoryCheckState['items']; note?: string; warehouseCode?: string; code?: string }) => {
    const check = await createInventoryCheck(payload);
    setInventoryChecks((current) => [check, ...current.filter((item) => item.id !== check.id)]);
    setActiveInventoryCheck(check);
    return check;
  };

  const handlePatchInventoryCheck = async (id: string, payload: Partial<InventoryCheckState>) => {
    const check = await patchInventoryCheck(id, payload);
    setInventoryChecks((current) => [check, ...current.filter((item) => item.id !== id)]);
    setActiveInventoryCheck(check);
    return check;
  };

  const handleCompleteInventoryCheck = async (id: string) => {
    try {
      const check = await completeInventoryCheck(id);
      setActiveInventoryCheck(check);
      const [nextProducts, nextChecks, nextWarehouses] = await Promise.all([listProducts(), listInventoryChecks(), listWarehouses()]);
      setProducts(nextProducts);
      setInventoryChecks(nextChecks);
      setWarehouses(nextWarehouses);
      return check;
    } catch (error) {
      const errorCode = (error as { payload?: { error?: string } })?.payload?.error;
      if (errorCode === 'INVENTORY_CHECK_STALE') {
        const [nextProducts, nextChecks, nextWarehouses] = await Promise.all([listProducts(), listInventoryChecks(), listWarehouses()]);
        setProducts(nextProducts);
        setInventoryChecks(nextChecks);
        setWarehouses(nextWarehouses);
        setActiveInventoryCheck(nextChecks.find((check) => check.id === id) ?? null);
      }
      throw error;
    }
  };

  const handleCreatePurchaseReturn = async (payload: { purchaseDocumentId?: string; supplierId?: string; items?: PurchaseReturnState['items']; paymentMethod?: PurchaseReturnState['paymentMethod']; note?: string; group?: string }) => {
    const document = await createPurchaseReturn(payload);
    setPurchaseReturns((current) => [document, ...current]);
    return document;
  };

  const handlePatchPurchaseReturn = async (id: string, payload: Partial<PurchaseReturnState> & { supplierId?: string }) => {
    const document = await patchPurchaseReturn(id, payload);
    setPurchaseReturns((current) => current.map((item) => (item.id === id ? document : item)));
    return document;
  };

  const handleCompletePurchaseReturn = async (id: string) => {
    const document = await completePurchaseReturn(id);
    setPurchaseReturns((current) => current.map((item) => (item.id === id ? document : item)));
    const [nextProducts, nextSuppliers] = await Promise.all([listProducts(), listSuppliers()]);
    setProducts(nextProducts);
    setSuppliers(nextSuppliers);
    return document;
  };

  const handleDeletePurchaseReturn = async (id: string) => {
    await deletePurchaseReturn(id);
    setPurchaseReturns((current) => current.filter((item) => item.id !== id && item.code !== id));
  };

  const handleDeletePurchaseDocument = async (id: string) => {
    await deletePurchaseDocument(id);
    setPurchaseDocuments((current) => current.filter((item) => item.id !== id && item.code !== id));
  };

  const handleLoadCustomerLedger = async (customerId: string) => {
    try {
      await refreshCustomerDebt(customerId);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Không thể tải công nợ khách hàng.');
    }
  };

  const handleReceivePayment = async (
    customerId: string,
    amount: number,
    method: string,
    note: string,
    arg5?: boolean | string,
    arg6?: string
  ) => {
    const idempotencyKey = typeof arg5 === 'string' ? arg5 : typeof arg6 === 'string' ? arg6 : undefined;
    const shouldPrint = typeof arg5 === 'boolean' ? arg5 : false;
    let paymentResult: CustomerPaymentResult | undefined;

    try {
      paymentResult = await createCustomerPayment(customerId, {
        amount,
        paymentMethod: method,
        note,
        idempotencyKey
      });
      await refreshCustomerDebt(customerId);
      if (currentUser?.role !== 'cashier') {
        const [nextCashbookEntries, nextDashboard, nextReport] = await Promise.all([
          listCashbookEntries(),
          getDashboardReport(),
          getReportSummary()
        ]);
        setCashbookEntries(nextCashbookEntries);
        setDashboardSummary(nextDashboard);
        setReportSummary(nextReport);
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Không thể thực hiện thu nợ.');
      throw error;
    }

    if (shouldPrint && paymentResult?.entry?.id) {
      try {
        await printPaymentReceiptNative(paymentResult.entry.id);
      } catch (printError) {
        console.error('Failed to print payment receipt:', printError);
        setErrorMessage(printError instanceof Error ? printError.message : 'Đã lưu phiếu thu nhưng in thất bại.');
      }
    }
  };

  const handleUpdatePaymentReceipt = async (
    customerId: string,
    paymentId: string,
    data: { amount: number; paymentMethod: string; note: string }
  ) => {
    try {
      await updateCustomerPayment(customerId, paymentId, data);
      await refreshCustomerDebt(customerId);
      if (currentUser?.role !== 'cashier') {
        const [nextCashbookEntries, nextDashboard, nextReport] = await Promise.all([
          listCashbookEntries(),
          getDashboardReport(),
          getReportSummary()
        ]);
        setCashbookEntries(nextCashbookEntries);
        setDashboardSummary(nextDashboard);
        setReportSummary(nextReport);
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Không thể cập nhật phiếu thu.');
      throw error;
    }
  };

  const handleDeletePaymentReceipt = async (customerId: string, paymentId: string) => {
    try {
      await deleteCustomerPayment(customerId, paymentId);
      await refreshCustomerDebt(customerId);
      if (currentUser?.role !== 'cashier') {
        const [nextCashbookEntries, nextDashboard, nextReport] = await Promise.all([
          listCashbookEntries(),
          getDashboardReport(),
          getReportSummary()
        ]);
        setCashbookEntries(nextCashbookEntries);
        setDashboardSummary(nextDashboard);
        setReportSummary(nextReport);
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Không thể xóa phiếu thu.');
      throw error;
    }
  };

  const handleCreateCashbookEntry = async (payload: {
    type: 'receipt' | 'payment';
    amount: number;
    category?: string;
    partnerId?: string;
    partnerName?: string;
    paymentMethod?: string;
    note?: string;
  }) => {
    try {
      await createCashbookEntry(payload);
      setCashbookEntries(await listCashbookEntries());
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Không thể lập phiếu thu chi.');
      throw error;
    }
  };

  const handleUpdateManualCashbookEntry = async (
    entryId: string,
    data: { amount?: number; category?: string; partnerName?: string; paymentMethod?: string; note?: string }
  ) => {
    try {
      await updateCashbookEntry(entryId, data);
      const [nextCashbookEntries, nextDashboard, nextReport] = await Promise.all([
        listCashbookEntries(),
        getDashboardReport(),
        getReportSummary()
      ]);
      setCashbookEntries(nextCashbookEntries);
      setDashboardSummary(nextDashboard);
      setReportSummary(nextReport);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Không thể cập nhật phiếu thu/chi.');
      throw error;
    }
  };

  const handleDeleteManualCashbookEntry = async (entryId: string) => {
    try {
      await deleteCashbookEntry(entryId);
      const [nextCashbookEntries, nextDashboard, nextReport] = await Promise.all([
        listCashbookEntries(),
        getDashboardReport(),
        getReportSummary()
      ]);
      setCashbookEntries(nextCashbookEntries);
      setDashboardSummary(nextDashboard);
      setReportSummary(nextReport);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Không thể xóa phiếu thu/chi.');
      throw error;
    }
  };

  const handleUpdateCustomer = async (id: string, data: Partial<Customer>) => {
    try {
      const updated = await updateCustomer(id, data);
      syncCustomerAcrossState(updated);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Không thể cập nhật khách hàng.');
      throw error;
    }
  };

  const handleDeleteCustomer = async (id: string) => {
    try {
      await deleteCustomer(id);
      setCustomers((current) => current.filter((c) => c.id !== id));
      setLedgerByCustomerId((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
      setErrorMessage('');
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Không thể xóa khách hàng.';
      setErrorMessage(msg);
      throw error;
    }
  };

  const handleDeactivateCustomer = async (id: string) => {
    try {
      const updated = await deactivateCustomer(id);
      syncCustomerAcrossState(updated);
      setErrorMessage('');
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Không thể ngừng hoạt động khách hàng.';
      setErrorMessage(msg);
      throw error;
    }
  };

  const handleActivateCustomer = async (id: string) => {
    try {
      const updated = await activateCustomer(id);
      syncCustomerAcrossState(updated);
      setErrorMessage('');
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Không thể kích hoạt lại khách hàng.';
      setErrorMessage(msg);
      throw error;
    }
  };

  const handleBackToPos = () => {
    navigateToPage('pos');
    const currentTab = tabs.find((t) => t.id === activeTabId);
    if (currentTab?.kind !== 'sales') {
      const firstSales = tabs.find((t) => t.kind === 'sales');
      if (firstSales) {
        setActiveTabId(firstSales.id);
        setScreenMode('sales');
      } else {
        void handleAddSalesTab();
      }
    }
  };

  const handleOpenManagement = () => {
    const target =
      lastManagementPage &&
      lastManagementPage !== 'pos' &&
      lastManagementPage !== 'summary'
        ? lastManagementPage
        : 'dashboard';
    navigateToPage(target);
  };

  const adminNavigationHandlers = {
    onBackToPos: handleBackToPos,
    onOpenManagement: handleOpenManagement,
    onAddOrderTab: () => void handleAddOrderTab(),
    onAddReturnTab: () => void handleAddReturnTab(),
    onOpenDashboard: () => navigateToPage('dashboard'),
    onOpenInventoryPage: () => navigateToPage('inventory'),
    onOpenInventoryAuditPage: () => navigateToPage('inventory-audit'),
    onOpenCustomersPage: () => navigateToPage('customers'),
    onOpenOrderInvoicesPage: () => navigateToPage('order-invoices'),
    onOpenOrderReturnsPage: () => navigateToPage('order-returns'),
    onOpenSuppliersPage: () => navigateToPage('suppliers'),
    onOpenPurchaseOrdersPage: () => navigateToPage('purchase-orders'),
    onOpenPurchaseReturnsPage: () => navigateToPage('purchase-returns'),
    onOpenOrdersPage: () => navigateToPage('orders'),
    onOpenStaffPage: () => navigateToPage('staff'),
    onOpenCashbookPage: () => navigateToPage('cashbook'),
    onOpenReportsPage: () => navigateToPage('dashboard'),
    onOpenSummaryPage: () => navigateToPage('summary'),
    onOpenPrintTemplatesPage: () => navigateToPage('print-templates'),
    isAdminSidebarCollapsed,
    onToggleAdminSidebar: () => setAdminSidebarCollapsed((value) => !value),
    isPosSidebarCollapsed,
    onTogglePosSidebar: () => {
      setPosSidebarCollapsed((prev) => {
        const next = !prev;
        try {
          localStorage.setItem('ezisale_pos_sidebar_collapsed', String(next));
          window.dispatchEvent(
            new CustomEvent('ezisale-pos-sidebar-toggle', { detail: { isCollapsed: next } })
          );
        } catch {}
        return next;
      });
    }
  };

  const handleCreateReturnTabFromManagement = useCallback(() => {
    navigateToPage('pos');
    void handleAddReturnTab();
  }, [navigateToPage, handleAddReturnTab]);

  const handleOpenReturnInvoiceModalFromManagement = useCallback(() => {
    navigateToPage('pos');
    openReturnInvoiceDialog();
  }, [navigateToPage]);

  const handlePrintReturnFromManagement = useCallback(async (id: string) => {
    await printPosDocumentNative(id);
  }, []);

  const handleOpenCustomerModalFromManagement = useCallback(() => {
    setCustomerModalOpen(true);
  }, []);

  const handleOpenPaymentReceiptFromReturn = useCallback(
    (customer?: Customer, options?: { isCustomerFixed?: boolean }) => {
      navigateToPage('pos');
      handleOpenPaymentReceipt(customer, options);
    },
    [navigateToPage, handleOpenPaymentReceipt]
  );

  if (!isAuthenticated) {
    return <LoginPage sessionExpired={isSessionExpired} />;
  }

  return (
    <>
      {/* Replaced by Impeccable ToastContainer */}
      {staleDraftRecovery ? (
        <div className="fixed right-4 top-4 z-[199] max-w-lg rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 shadow-lg">
          <div className="font-semibold">Phiếu đang sửa đã hoàn tất, bị hủy hoặc có bản mới hơn.</div>
          <div className="mt-1">Thay đổi chưa lưu đã được giữ lại và sẽ không tự gửi lại.</div>
          <div className="mt-3 flex justify-end gap-2">
            <button
              type="button"
              className="rounded border border-amber-400 px-3 py-1.5 font-medium hover:bg-amber-100"
              onClick={() => void handleDiscardStaleRecovery()}
            >
              Bỏ bản lưu
            </button>
            <button
              type="button"
              className="rounded bg-amber-700 px-3 py-1.5 font-semibold text-white hover:bg-amber-800"
              onClick={handleRecoverStaleDraft}
            >
              Sao chép sang phiếu mới
            </button>
          </div>
        </div>
      ) : null}
      
      <AppErrorBoundary resetKey={currentPage} scopeLabel="trang hiện tại" onNavigateHome={() => navigateToPage('pos')}>
      <Suspense fallback={<PageLoadingFallback />}>
        {currentUser?.role === 'cashier' && CASHIER_FORBIDDEN_PAGES.has(currentPage) ? (
          <div className="flex flex-col items-center justify-center min-h-[60vh] p-8 text-center bg-gray-50">
            <div className="w-16 h-16 rounded-full bg-red-100 text-red-600 flex items-center justify-center mb-4">
              <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
            </div>
            <h2 className="text-xl font-bold text-gray-800 mb-2">Quyền truy cập bị từ chối (403)</h2>
            <p className="text-gray-600 mb-6 max-w-md">
              Tài khoản thu ngân không có quyền truy cập vào chức năng này theo quy định phân quyền hệ thống.
            </p>
            <button
              type="button"
              onClick={() => navigateToPage('pos')}
              className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-lg shadow-sm transition-colors"
            >
              Quay lại màn hình bán hàng
            </button>
          </div>
        ) : currentPage === 'dashboard' ? (
        <DashboardPage
          summary={dashboardSummary ?? localDashboardSummary}
          salesDocuments={completedSalesDocuments}
          returnDocuments={completedReturnDocuments}
          products={products}
          customers={customers}
          cashbookEntries={cashbookEntries.length > 0 ? cashbookEntries : localCashbookEntries}
          staffName={currentStaff?.name || 'Thu ngân'}
          tabs={tabs}
          activeTabId={activeTabId}
          onSelectTab={handleSelectTab}
          activeItemCount={activeItems.length}
          onOpenCustomerModal={() => setCustomerModalOpen(true)}
          onOpenReturnInvoiceModal={() => {
            navigateToPage('pos');
            openReturnInvoiceDialog();
          }}
          onOpenPaymentReceiptModal={() => {
            navigateToPage('pos');
            handleOpenPaymentReceipt();
          }}
          onRefresh={async () => {
            try {
              const nextDashboard = await getDashboardReport();
              setDashboardSummary(nextDashboard);
            } catch (err) {
              console.error('Failed to refresh dashboard report', err);
            }
          }}
          {...adminNavigationHandlers}
        />
      ) : currentPage === 'inventory' ? (
        <InventoryPage
          products={products}
          isSubmittingProduct={isSubmittingProduct}
          onCreateProduct={handleCreateProduct}
          onUpdateProduct={handleUpdateProduct}
          onImportProducts={(items) => {
            setProducts((current) => {
              const byId = new Map(current.map((item) => [item.id, item]));
              items.forEach((item) => byId.set(item.id, item));
              return Array.from(byId.values());
            });
          }}
          staffName={currentStaff?.name || 'Thu ngân'}
          tabs={tabs}
          activeTabId={activeTabId}
          onSelectTab={handleSelectTab}
          activeItemCount={activeItems.length}
          onOpenCustomerModal={() => setCustomerModalOpen(true)}
          onOpenReturnInvoiceModal={() => {
            navigateToPage('pos');
            openReturnInvoiceDialog();
          }}
          onOpenPaymentReceiptModal={() => {
            navigateToPage('pos');
            handleOpenPaymentReceipt();
          }}
          {...adminNavigationHandlers}
        />
      ) : currentPage === 'inventory-audit' ? (
        <InventoryAuditPage
          checks={inventoryChecks}
          warehouses={warehouses}
          {...adminNavigationHandlers}
          onOpenInventoryCheckSheetPage={() => {
            navigateToPage('inventory-check-sheet');
            void handleCreateInventoryCheck({});
          }}
          onEditInventoryCheck={(check) => {
            setActiveInventoryCheck(check);
            navigateToPage('inventory-check-sheet');
          }}
          staffName={currentStaff?.name || 'Thu ngân'}
          tabs={tabs}
          activeTabId={activeTabId}
          onSelectTab={handleSelectTab}
          activeItemCount={activeItems.length}
          onOpenCustomerModal={() => setCustomerModalOpen(true)}
          onOpenReturnInvoiceModal={() => {
            navigateToPage('pos');
            openReturnInvoiceDialog();
          }}
          onOpenPaymentReceiptModal={() => {
            navigateToPage('pos');
            handleOpenPaymentReceipt();
          }}
        />
      ) : currentPage === 'inventory-check-sheet' ? (
        <InventoryCheckSheetPage
          products={products}
          warehouses={warehouses}
          activeCheck={activeInventoryCheck}
          onCreateInventoryCheck={handleCreateInventoryCheck}
          onPatchInventoryCheck={handlePatchInventoryCheck}
          onCompleteInventoryCheck={handleCompleteInventoryCheck}
          {...adminNavigationHandlers}
          onBackToInventoryAuditPage={() => {
            navigateToPage('inventory-audit');
          }}
          staffName={currentStaff?.name || 'Thu ngân'}
          tabs={tabs}
          activeTabId={activeTabId}
          onSelectTab={handleSelectTab}
          activeItemCount={activeItems.length}
          onOpenCustomerModal={() => setCustomerModalOpen(true)}
          onOpenReturnInvoiceModal={() => {
            navigateToPage('pos');
            openReturnInvoiceDialog();
          }}
          onOpenPaymentReceiptModal={() => {
            navigateToPage('pos');
            handleOpenPaymentReceipt();
          }}
        />
      ) : currentPage === 'purchase-orders' ? (
        <PurchaseOrdersPage
          purchases={purchaseDocuments}
          suppliers={suppliers}
          onDeletePurchaseDocument={handleDeletePurchaseDocument}
          onOpenPurchaseEntryPage={() => {
            setActivePurchase(null);
            navigateToPage('purchase-entry');
          }}
          onEditPurchaseOrder={(order) => {
            setActivePurchase(order);
            navigateToPage('purchase-entry');
          }}
          onReturnOrder={(order) => {
            setInitialReturnSourcePurchase(order);
            navigateToPage('purchase-returns');
          }}
          staffName={currentStaff?.name || 'Thu ngân'}
          tabs={tabs}
          activeTabId={activeTabId}
          onSelectTab={handleSelectTab}
          activeItemCount={activeItems.length}
          onOpenCustomerModal={() => setCustomerModalOpen(true)}
          onOpenReturnInvoiceModal={() => {
            navigateToPage('pos');
            openReturnInvoiceDialog();
          }}
          onOpenPaymentReceiptModal={() => {
            navigateToPage('pos');
            handleOpenPaymentReceipt();
          }}
          {...adminNavigationHandlers}
        />
      ) : currentPage === 'purchase-entry' ? (
        <PurchaseEntryPage
          products={products}
          suppliers={suppliers}
          activePurchase={activePurchase}
          isSaving={isSavingPurchase}
          errorMessage={purchaseErrorMessage}
          onCreatePurchaseDocument={handleCreatePurchaseDocument}
          onPatchPurchaseDocument={handlePatchPurchaseDocument}
          onCompletePurchaseDocument={handleCompletePurchaseDocument}
          onDeletePurchaseDocument={handleDeletePurchaseDocument}
          onBackToPurchaseOrdersPage={() => {
            navigateToPage('purchase-orders');
          }}
          staffName={currentStaff?.name || 'Thu ngân'}
          tabs={tabs}
          activeTabId={activeTabId}
          onSelectTab={handleSelectTab}
          activeItemCount={activeItems.length}
          onOpenCustomerModal={() => setCustomerModalOpen(true)}
          onOpenReturnInvoiceModal={() => {
            navigateToPage('pos');
            openReturnInvoiceDialog();
          }}
          onOpenPaymentReceiptModal={() => {
            navigateToPage('pos');
            handleOpenPaymentReceipt();
          }}
          {...adminNavigationHandlers}
        />
      ) : currentPage === 'purchase-returns' ? (
        <PurchaseReturnsPage
          initialSourcePurchase={initialReturnSourcePurchase}
          onClearInitialSourcePurchase={() => setInitialReturnSourcePurchase(null)}
          returns={purchaseReturns}
          purchases={purchaseDocuments}
          suppliers={suppliers}
          products={products}
          onCreatePurchaseReturn={handleCreatePurchaseReturn}
          onPatchPurchaseReturn={handlePatchPurchaseReturn}
          onCompletePurchaseReturn={handleCompletePurchaseReturn}
          onDeletePurchaseReturn={handleDeletePurchaseReturn}
          staffName={currentStaff?.name || 'Thu ngân'}
          tabs={tabs}
          activeTabId={activeTabId}
          onSelectTab={handleSelectTab}
          activeItemCount={activeItems.length}
          onOpenCustomerModal={() => setCustomerModalOpen(true)}
          onOpenReturnInvoiceModal={() => {
            navigateToPage('pos');
            openReturnInvoiceDialog();
          }}
          onOpenPaymentReceiptModal={() => {
            navigateToPage('pos');
            handleOpenPaymentReceipt();
          }}
          {...adminNavigationHandlers}
        />
      ) : currentPage === 'orders' ? (
        <OrdersPage
          orders={businessOrders}
          customers={customers}
          products={products}
          onCreateOrderTab={() => {
            void handleAddOrderTab();
          }}
          onCreateOrder={handleCreateBusinessOrder}
          onPatchOrder={handlePatchBusinessOrder}
          onCompleteOrder={handleCompleteBusinessOrder}
          onCancelOrder={handleCancelBusinessOrder}
          onConvertToInvoice={handleConvertBusinessOrderToInvoice}
          onPrintOrder={handlePrintBusinessOrder}
          onOpenInvoiceViewTab={handleOpenInvoiceViewTab}
          staffName={currentStaff?.name || 'Thu ngân'}
          tabs={tabs}
          activeTabId={activeTabId}
          onSelectTab={handleSelectTab}
          activeItemCount={activeItems.length}
          onOpenCustomerModal={() => setCustomerModalOpen(true)}
          onOpenReturnInvoiceModal={() => {
            navigateToPage('pos');
            openReturnInvoiceDialog();
          }}
          onOpenPaymentReceiptModal={() => {
            navigateToPage('pos');
            handleOpenPaymentReceipt();
          }}
          {...adminNavigationHandlers}
        />
      ) : currentPage === 'staff' ? (
        <StaffPage
          staff={staff}
          onCreateStaff={handleCreateStaff}
          onUpdateStaff={handleUpdateStaff}
          onDeleteStaff={handleDeleteStaff}
          staffName={currentStaff?.name || 'Thu ngân'}
          tabs={tabs}
          activeTabId={activeTabId}
          onSelectTab={handleSelectTab}
          activeItemCount={activeItems.length}
          onOpenCustomerModal={() => setCustomerModalOpen(true)}
          onOpenReturnInvoiceModal={() => {
            navigateToPage('pos');
            openReturnInvoiceDialog();
          }}
          onOpenPaymentReceiptModal={() => {
            navigateToPage('pos');
            handleOpenPaymentReceipt();
          }}
          {...adminNavigationHandlers}
        />
      ) : currentPage === 'cashbook' ? (
        <CashbookPage
          entries={cashbookEntries.length ? cashbookEntries : localCashbookEntries}
          customers={customers}
          onReceivePayment={handleReceivePayment}
          onCreateManualEntry={handleCreateCashbookEntry}
          onPrintPaymentReceipt={printPaymentReceiptNative}
          onPrintPosDocument={printPosDocumentNative}
          onUpdatePaymentReceipt={handleUpdatePaymentReceipt}
          onDeletePaymentReceipt={handleDeletePaymentReceipt}
          onUpdateManualEntry={handleUpdateManualCashbookEntry}
          onDeleteManualEntry={handleDeleteManualCashbookEntry}
          staffName={currentStaff?.name || 'Thu ngân'}
          tabs={tabs}
          activeTabId={activeTabId}
          onSelectTab={handleSelectTab}
          activeItemCount={activeItems.length}
          onOpenCustomerModal={() => setCustomerModalOpen(true)}
          onOpenReturnInvoiceModal={() => {
            navigateToPage('pos');
            openReturnInvoiceDialog();
          }}
          onOpenPaymentReceiptModal={() => {
            navigateToPage('pos');
            handleOpenPaymentReceipt();
          }}
          {...adminNavigationHandlers}
        />
      ) : isMobile && (currentPage === 'summary' || currentPage === 'reports') ? (
        <MobileSummaryPage
          onBackToPos={handleBackToPos}
          customers={customers}
          cashbookEntries={cashbookEntries.length > 0 ? cashbookEntries : localCashbookEntries}
          storeCode={currentStoreInfo.code}
          onPrintReceipt={printPaymentReceiptNative}
          onOpenReceiptModal={() => {
            navigateToPage('pos');
            handleOpenPaymentReceipt();
          }}
          onOpenReturnModal={() => {
            navigateToPage('pos');
            openReturnInvoiceDialog();
          }}
          onOpenInvoicesPage={() => navigateToPage('order-invoices')}
          onOpenCustomersPage={() => navigateToPage('customers')}
        />
      ) : currentPage === 'reports' || currentPage === 'summary' ? (
        <DashboardPage
          summary={dashboardSummary ?? localDashboardSummary}
          salesDocuments={completedSalesDocuments}
          returnDocuments={completedReturnDocuments}
          products={products}
          customers={customers}
          cashbookEntries={cashbookEntries.length > 0 ? cashbookEntries : localCashbookEntries}
          staffName={currentStaff?.name || 'Thu ngân'}
          tabs={tabs}
          activeTabId={activeTabId}
          onSelectTab={handleSelectTab}
          activeItemCount={activeItems.length}
          onOpenCustomerModal={() => setCustomerModalOpen(true)}
          onOpenReturnInvoiceModal={() => {
            navigateToPage('pos');
            openReturnInvoiceDialog();
          }}
          onOpenPaymentReceiptModal={() => {
            navigateToPage('pos');
            handleOpenPaymentReceipt();
          }}
          {...adminNavigationHandlers}
        />
      ) : currentPage === 'print-templates' ? (
        <PrintTemplatesPage
          storeCode={currentStoreInfo.code}
          staffName={currentStaff?.name || 'Thu ngân'}
          tabs={tabs}
          activeTabId={activeTabId}
          onSelectTab={handleSelectTab}
          activeItemCount={activeItems.length}
          onOpenCustomerModal={() => setCustomerModalOpen(true)}
          onOpenReturnInvoiceModal={() => {
            navigateToPage('pos');
            openReturnInvoiceDialog();
          }}
          onOpenPaymentReceiptModal={() => {
            navigateToPage('pos');
            handleOpenPaymentReceipt();
          }}
          {...adminNavigationHandlers}
        />
      ) : currentPage === 'customers' ? (
        <CustomersPage
          storeCode={currentStoreInfo.code}
          customers={customers}
          ledgerByCustomerId={ledgerByCustomerId}
          netRevenueByCustomerId={netRevenueByCustomerId}
          isSubmittingCustomer={isSubmittingCustomer}
          onCreateCustomer={handleCreateCustomer}
          onImportCustomers={(items) => {
            setCustomers((current) => {
              const byId = new Map(current.map((item) => [item.id, item]));
              const newItems: Customer[] = [];
              items.forEach((item) => {
                if (byId.has(item.id)) {
                  byId.set(item.id, item);
                } else {
                  newItems.push(item);
                }
              });
              return [...newItems, ...Array.from(byId.values())];
            });
          }}
          onUpdateCustomer={handleUpdateCustomer}
          onDeleteCustomer={currentUser?.role === 'admin' ? handleDeleteCustomer : undefined}
          onDeactivateCustomer={currentUser?.role === 'admin' ? handleDeactivateCustomer : undefined}
          onActivateCustomer={handleActivateCustomer}
          onDeletePaymentReceipt={handleDeletePaymentReceipt}
          onLoadCustomerLedger={handleLoadCustomerLedger}
          onReceivePayment={handleReceivePayment}
          onPrintPaymentReceipt={printPaymentReceiptNative}
          onUpdatePaymentReceipt={handleUpdatePaymentReceipt}
          onPrintCustomerHistory={printCustomerHistoryNative}
          onSelectReturnInvoice={(invoiceId) => {
            navigateToPage('pos');
            void handleAddReturnTab(invoiceId);
          }}
          onOpenEditInvoice={handleOpenInvoiceUpdateTab}
          onOpenInvoiceViewTab={handleOpenInvoiceViewTab}
          onOpenEditReturn={handleOpenReturnUpdateTab}
          onPrintInvoice={async (documentId) => {
            await printPosDocumentNative(documentId);
          }}
          onShareZaloDocument={handleShareZaloDocument}
          onCopySelectedItems={(doc, selectedCodes) => void handleDuplicateInvoiceToSalesTab(doc, undefined, selectedCodes)}
          onOpenPaymentReceipt={(customer) => {
            handleOpenPaymentReceipt(customer);
          }}
          staffName={currentStaff?.name || 'Thu ngân'}
          tabs={tabs}
          activeTabId={activeTabId}
          onSelectTab={handleSelectTab}
          activeItemCount={activeItems.length}
          onOpenCustomerModal={() => setCustomerModalOpen(true)}
          onOpenReturnInvoiceModal={() => {
            navigateToPage('pos');
            openReturnInvoiceDialog();
          }}
          onOpenPaymentReceiptModal={() => {
            navigateToPage('pos');
            handleOpenPaymentReceipt();
          }}
          {...adminNavigationHandlers}
        />
      ) : currentPage === 'order-invoices' ? (
        <OrderInvoicesPage
          invoices={orderInvoiceRows}
          {...adminNavigationHandlers}
          onCreateSalesTab={(clientToken) => {
            navigateToPage('pos');
            void handleAddSalesTab(clientToken);
          }}
          onDuplicateInvoice={(invoice, clientToken, selectedCodes) => void handleDuplicateInvoiceToSalesTab(invoice, clientToken, selectedCodes)}
          onShareZaloInvoice={handleShareZaloDocument}
          onSelectReturnInvoice={(invoice, clientToken) => {
            navigateToPage('pos');
            void handleAddReturnTab(invoice.id, clientToken);
          }}
          onOpenReturnInvoiceModal={() => {
              navigateToPage('pos');
              openReturnInvoiceDialog();
            }}
            
          onOpenEditInvoiceModal={currentUser?.role !== 'cashier' ? handleOpenInvoiceUpdateTab : undefined}
          onOpenInvoiceViewTab={handleOpenInvoiceViewTab}
          onSaveInvoiceNote={async (invoice, note) => {
            let expectedVersion = salesInvoicesRef.current[invoice.id]?.version ?? salesInvoices[invoice.id]?.version;
            if (expectedVersion === undefined) {
              const latest = await getPosDocument(invoice.id);
              expectedVersion = latest?.version ?? 1;
            }
            const updated = await patchPosDocument(invoice.id, { note }, expectedVersion);
            salesInvoicesRef.current = { ...salesInvoicesRef.current, [invoice.id]: updated };
            setSalesInvoices((current) => ({ ...current, [invoice.id]: updated }));
          }}
          onPrintInvoice={async (invoice) => {
            const current = salesInvoices[invoice.id];
            const toPrint = current ? await ensureDocumentForPrintOrShare(current) : undefined;
            await printPosDocumentNative(invoice.id, toPrint);
          }}
          onCancelInvoice={currentUser?.role !== 'cashier' ? handleCancelInvoice : undefined}
          onDeleteDraftInvoice={async (invoice) => {
            await deletePosDraftDocument(invoice.id);
            setSalesInvoices((current) => {
              const next = { ...current };
              delete next[invoice.id];
              return next;
            });
            delete salesInvoicesRef.current[invoice.id];
            setReturnOrders((current) => {
              const next = { ...current };
              delete next[invoice.id];
              return next;
            });
            delete returnOrdersRef.current[invoice.id];
            const tenantCode = currentStoreInfo.code;
            if (tenantCode) {
              void setCacheItem(tenantCode, 'salesInvoices', salesInvoicesRef.current);
              void setCacheItem(tenantCode, 'returnOrders', returnOrdersRef.current);
            }
            setTabs((current) => {
              if (current.some((tab) => tab.id === invoice.id)) {
                return reindexTabs(current.filter((tab) => tab.id !== invoice.id));
              }
              return current;
            });
            const nextOrders = await listBusinessOrders();
            setBusinessOrders(nextOrders);
          }}
          staffName={currentStaff?.name || 'Thu ngân'}
          tabs={tabs}
          activeTabId={activeTabId}
          onSelectTab={handleSelectTab}
          activeItemCount={activeItems.length}
          onOpenCustomerModal={() => setCustomerModalOpen(true)}
          onOpenPaymentReceiptModal={() => {
            navigateToPage('pos');
            handleOpenPaymentReceipt();
          }}
        />
      ) : currentPage === 'order-returns' ? (
        <OrderReturnsPage
          returns={orderReturnRows}
          {...adminNavigationHandlers}
          onCreateReturnTab={handleCreateReturnTabFromManagement}
          onOpenReturnInvoiceModal={handleOpenReturnInvoiceModalFromManagement}
          onOpenEditReturnModal={handleOpenReturnUpdateTab}
          onOpenReturnViewTab={handleOpenReturnViewTab}
          onPrintReturn={handlePrintReturnFromManagement}
          onDeleteReturn={currentUser?.role !== 'cashier' ? handleDeleteReturn : undefined}
          staffName={currentStaff?.name || 'Thu ngân'}
          tabs={tabs}
          activeTabId={activeTabId}
          onSelectTab={handleSelectTab}
          activeItemCount={activeItems.length}
          onOpenCustomerModal={handleOpenCustomerModalFromManagement}
          onOpenPaymentReceiptModal={handleOpenPaymentReceiptFromReturn}
        />
      ) : currentPage === 'suppliers' ? (
        <SuppliersPage
          suppliers={suppliers}
          onCreateSupplier={handleCreateSupplier}
          onImportSuppliers={(items) => {
            setSuppliers((current) => {
              const byId = new Map(current.map((item) => [item.id, item]));
              const imported: Supplier[] = [];
              items.forEach((item) => {
                if (byId.has(item.id)) {
                  byId.set(item.id, item);
                } else {
                  imported.push(item);
                }
              });
              return [...imported, ...Array.from(byId.values())];
            });
          }}
          onUpdateSupplier={handleUpdateSupplier}
          onDeleteSupplier={handleDeleteSupplier}
          onCreateSupplierPayment={handleCreateSupplierPayment}
          staffName={currentStaff?.name || 'Thu ngân'}
          tabs={tabs}
          activeTabId={activeTabId}
          onSelectTab={handleSelectTab}
          activeItemCount={activeItems.length}
          onOpenCustomerModal={() => setCustomerModalOpen(true)}
          onOpenReturnInvoiceModal={() => {
            navigateToPage('pos');
            openReturnInvoiceDialog();
          }}
          onOpenPaymentReceiptModal={() => {
            navigateToPage('pos');
            handleOpenPaymentReceipt();
          }}
          {...adminNavigationHandlers}
        />
      ) : (screenMode === 'sales' || screenMode === 'order') ? (
        <SalesPage
          isCashier={currentUser?.role === 'cashier'}
          canBroadcast={currentUser?.role === 'owner'}
          currentUser={currentUser}
          tabs={tabs}
          activeTabId={activeTabId}
          menuOpen={menuOpen}
          isReadOnly={isActiveViewTab}
          onSwitchViewToEdit={
            isActiveViewTab &&
            currentUser?.role !== 'cashier' &&
            activeDocument?.status === 'completed' &&
            !activeDocument?.adjustedById
              ? () => void handleOpenInvoiceUpdateTab(activeDocument)
              : undefined
          }
          cacheSyncStatus={cacheSyncStatus}
          items={activeItems}
          customer={displayedActiveCustomer}
          customers={customers}
          products={products}
          totals={activeTotals}
          status={activeDocument?.status ?? 'draft'}
          canCompleteCompleted={isActiveUpdateTab}
          paymentMethod={activePaymentMethod}
          invoiceDate={activeDocument?.invoiceDate ?? activeDocument?.createdAt}
          deliveryDate={activeDocument?.deliveryDate}
          deliveryAddress={activeDocument?.deliveryAddress}
          onInvoiceDateChange={handleInvoiceDateChange}
          onDeliveryDateChange={handleDeliveryDateChange}
          onDeliveryAddressChange={handleDeliveryAddressChange}
          onPrintDocument={activeDocument ? handlePrintActiveDocument : undefined}
          onPrintQuote={activeDocument ? handlePrintQuote : undefined}
          onShareZaloDocument={activeDocument ? handleShareZaloActiveDocument : undefined}
          onShareInvoice={activeDocument ? handleShareActiveDocument : undefined}
          ledger={ledgerByCustomerId[activeCustomer.id]}
          currentStore={currentStoreInfo}
          onLogout={logout}
          {...adminNavigationHandlers}
          onToggleMenu={() => setMenuOpen((current) => !current)}
          onOpenCustomerModal={() => setCustomerModalOpen(true)}
          onOpenCustomerDetails={() => openCustomerDetailsDialog(activeCustomer.id)}
          onOpenDashboard={() => navigateToPage('dashboard')}
          onOpenReturnInvoiceModal={() => {
            navigateToPage('pos');
            openReturnInvoiceDialog();
          }}
          onOpenInventoryPage={() => {
            navigateToPage('inventory');
          }}
          onOpenOrdersPage={() => {
            navigateToPage('orders');
          }}
          onOpenReportsPage={() => {
            navigateToPage('dashboard');
          }}
          onOpenPaymentReceiptModal={(customer, options) => {
            setMenuOpen(false);
            handleOpenPaymentReceipt(customer, options);
          }}
          onSearchProduct={handleSearchProduct}
          onAssignCustomer={handleAssignCustomer}
          useCredit={activeDocument?.useCredit}
          creditUsed={activeDocument?.creditUsed}
          onUseCreditChange={handleUseCreditChange}
          onCreditUsedChange={handleCreditUsedChange}
          onDiscountChange={handleDiscountChange}
          onPaidAmountChange={handlePaidAmountChange}
          onChangeAmountChange={handleChangeAmountChange}
          onResetPayment={handleResetPayment}
          onPaymentMethodChange={handlePaymentMethodChange}
          onCompleteDocument={handleCompleteDocument}
          onSelectTab={handleSelectTab}
          onAddTab={() => void handleAddSalesTab()}
          onAddSalesTab={() => void handleAddSalesTab()}
          onAddReturnTab={() => void handleAddReturnTab()}
          onCloseTab={handleCloseTab}
          onQuantityChange={handleQuantityChange}
          onPriceChange={handlePriceChange}
          onUnitChange={handleUnitChange}
          onPriceBookChange={handlePriceBookChange}
          onApplyPriceBookToAll={handleApplyPriceBookToAll}
          onPricingChange={handleLinePricingChange}
          onNoteChange={handleNoteChange}
          documentNote={activeDocument?.note ?? ''}
          onDocumentNoteChange={handleDocumentNoteChange}
          onDuplicateItem={handleDuplicateItem}
          onRemoveItem={handleRemoveItem}
          onDuplicateTab={() => void handleDuplicateActiveSalesTab()}
          onPasteItems={(items: LineItem[]) => void handlePasteItems(items)}
          onReceivePayment={handleReceivePayment}
          onPrintPaymentReceipt={printPaymentReceiptNative}
          onSelectReturnInvoice={(invoiceId) => {
            navigateToPage('pos');
            void handleAddReturnTab(invoiceId);
          }}
          onLoadCustomerLedger={handleLoadCustomerLedger}
          staffList={staff}
          activeStaffId={activeStaffId}
          documentStaff={activeDocument?.staff}
          onSelectStaff={handleSelectStaff}
          isCreatingTab={isCreatingTab}
          isDuplicatingTab={isDuplicatingTab}
        />
      ) : (
        <ReturnPage
          isCashier={currentUser?.role === 'cashier'}
          canBroadcast={currentUser?.role === 'owner'}
          currentUser={currentUser}
          isReadOnly={isActiveViewTab}
          onOpenEditReturnModal={handleOpenReturnUpdateTab}
          cacheSyncStatus={cacheSyncStatus}
          tabs={tabs}
          activeTabId={activeTabId}
          menuOpen={menuOpen}
          items={activeItems}
          customer={displayedActiveCustomer}
          products={products}
          customers={customers}
          totals={activeTotals}
          status={activeDocument?.status ?? 'draft'}
          canCompleteCompleted={isActiveUpdateTab}
          paymentMethod={activePaymentMethod}
          allocationMode={activeDocument?.allocationMode}
          debtOffsetAmount={activeDocument?.debtOffsetAmount}
          refundAmount={activeDocument?.refundAmount}
          onReturnAllocationModeChange={handleReturnAllocationModeChange}
          onReturnDebtOffsetAmountChange={handleReturnDebtOffsetAmountChange}
          onReturnRefundAmountChange={handleReturnRefundAmountChange}
          invoiceDate={activeDocument?.invoiceDate ?? activeDocument?.createdAt}
          onInvoiceDateChange={handleInvoiceDateChange}
          onPrintDocument={activeDocument ? handlePrintActiveDocument : undefined}
          onShareZaloDocument={activeDocument ? handleShareZaloActiveDocument : undefined}
          onShareInvoice={activeDocument ? handleShareActiveDocument : undefined}
          ledger={ledgerByCustomerId[activeCustomer.id]}
          currentStore={currentStoreInfo}
          onLogout={logout}
          {...adminNavigationHandlers}
          onToggleMenu={() => setMenuOpen((current) => !current)}
          onOpenCustomerModal={() => setCustomerModalOpen(true)}
          onOpenCustomerDetails={() => openCustomerDetailsDialog(activeCustomer.id)}
          onOpenDashboard={() => navigateToPage('dashboard')}
          onOpenReturnInvoiceModal={() => {
            navigateToPage('pos');
            openReturnInvoiceDialog();
          }}
          onOpenInventoryPage={() => {
            navigateToPage('inventory');
          }}
          onOpenOrdersPage={() => {
            navigateToPage('orders');
          }}
          onOpenReportsPage={() => {
            navigateToPage('dashboard');
          }}
          onOpenPaymentReceiptModal={(customer, options) => {
            setMenuOpen(false);
            handleOpenPaymentReceipt(customer, options);
          }}
          onSearchReturnProduct={handleSearchReturnProduct}
          onSearchExchangeProduct={handleSearchExchangeProduct}
          onAssignCustomer={handleAssignCustomer}
          onDiscountChange={handleDiscountChange}
          onFeeChange={handleFeeChange}
          onPaidAmountChange={handlePaidAmountChange}
          onResetPayment={handleResetPayment}
          onPaymentMethodChange={handlePaymentMethodChange}
          onCompleteDocument={handleCompleteDocument}
          onSelectTab={handleSelectTab}
          onAddTab={() => void handleAddSalesTab()}
          onAddSalesTab={() => void handleAddSalesTab()}
          onAddReturnTab={() => void handleAddReturnTab()}
          onCloseTab={handleCloseTab}
          onQuantityChange={handleQuantityChange}
          onPriceChange={handlePriceChange}
          onUnitChange={handleUnitChange}
          onPriceBookChange={handlePriceBookChange}
          onApplyPriceBookToAll={handleApplyPriceBookToAll}
          onPricingChange={handleLinePricingChange}
          onNoteChange={handleNoteChange}
          documentNote={activeDocument?.note ?? ''}
          onDocumentNoteChange={handleDocumentNoteChange}
          onDuplicateItem={handleDuplicateItem}
          onRemoveItem={handleRemoveItem}
          onDuplicateTab={() => void handleDuplicateActiveSalesTab()}
          onPasteItems={(items: LineItem[]) => void handlePasteItems(items)}
          onLoadCustomerLedger={handleLoadCustomerLedger}
          staffList={staff}
          activeStaffId={activeStaffId}
          documentStaff={activeDocument?.staff}
          onSelectStaff={handleSelectStaff}
          isCreatingTab={isCreatingTab}
          isDuplicatingTab={isDuplicatingTab}
        />
      )}
      </Suspense>
      </AppErrorBoundary>

      
      {isCustomerModalOpen ? <CustomerCreateModal isSubmitting={isSubmittingCustomer} onClose={() => setCustomerModalOpen(false)} onSubmit={async (payload) => { await handleCreateCustomer(payload); setCustomerModalOpen(false); }} /> : null}
      {isCustomerDetailsOpen && activeCustomer ? (
        <CustomerDetailsModal
          customer={activeCustomer}
          ledger={ledgerByCustomerId[activeCustomer.id]}
          onClose={() => setCustomerDetailsOpen(false)}
          onReceivePayment={(amount, method, note, idempotencyKey) => handleReceivePayment(activeCustomer.id, amount, method, note, idempotencyKey)}
          onUpdateCustomer={handleUpdateCustomer}
          onDeleteCustomer={currentUser?.role === 'admin' ? handleDeleteCustomer : undefined}
          onDeactivateCustomer={currentUser?.role === 'admin' ? handleDeactivateCustomer : undefined}
          onActivateCustomer={handleActivateCustomer}
          onPrintPaymentReceipt={printPaymentReceiptNative}
          onUpdatePaymentReceipt={(paymentId, data) => handleUpdatePaymentReceipt(activeCustomer.id, paymentId, data)}
          onDeletePaymentReceipt={(paymentId) => handleDeletePaymentReceipt(activeCustomer.id, paymentId)}
          onOpenPaymentReceipt={(customer) => {
            setCustomerDetailsOpen(false);
            handleOpenPaymentReceipt(customer);
          }}
        />
      ) : null}
      {isReturnInvoiceModalOpen ? (
        <ReturnInvoiceModal
          invoices={returnInvoices}
          onClose={() => setReturnInvoiceModalOpen(false)}
          onQuickReturn={(clientToken) => {
            setReturnInvoiceModalOpen(false);
            void handleAddReturnTab(undefined, clientToken);
          }}
          onSelectInvoice={(invoice, clientToken) => {
            setReturnInvoiceModalOpen(false);
            void handleAddReturnTab(invoice.id, clientToken);
          }}
        />
      ) : null}
      {isPaymentReceiptModalOpen ? (
        <PaymentReceiptModal
          customers={customers}
          initialCustomer={paymentReceiptInitialCustomer}
          isCustomerFixed={isPaymentReceiptCustomerFixed}
          onClose={() => {
            setPaymentReceiptModalOpen(false);
            setPaymentReceiptInitialCustomer(undefined);
            setPaymentReceiptCustomerFixed(false);
          }}
          onSubmit={handleReceivePayment}
        />
      ) : null}
      {customerActionPrompt ? (
        <CustomerActionModal
          currentCustomerName={customerActionPrompt.currentCustomerName}
          newCustomerName={customerActionPrompt.newCustomerName}
          isExistingCustomer={customerActionPrompt.isExistingCustomer}
          onClose={() => {
            customerActionPrompt.resolve(null);
            setCustomerActionPrompt(null);
          }}
          onSelectOption={(option) => {
            customerActionPrompt.resolve(option);
            setCustomerActionPrompt(null);
          }}
        />
      ) : null}

      {draftToClosePrompt ? (
        <DraftCloseConfirmModal
          invoiceCode={draftToClosePrompt.document.code || draftToClosePrompt.document.id}
          customerName={draftToClosePrompt.document.customer?.name}
          documentKind={draftToClosePrompt.document.kind}
          onClose={() => setDraftToClosePrompt(null)}
          onConfirmDiscard={() => void handleConfirmDiscardDraft()}
        />
      ) : null}

      {mobileShareDocument ? (
        <Suspense fallback={null}>
          <MobileShareInvoiceModal
            isOpen={Boolean(mobileShareDocument)}
            onClose={() => setMobileShareDocument(null)}
            document={mobileShareDocument.doc}
            customer={mobileShareDocument.customer}
            storeCode={currentStoreInfo.code}
          />
        </Suspense>
      ) : null}

    </>
  );
}

export default function App(props: any) {
  return (
    <ToastProvider>
      <AppContent {...props} />
    </ToastProvider>
  );
}

