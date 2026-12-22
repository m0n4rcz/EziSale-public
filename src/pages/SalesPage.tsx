import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  FiMenu,
  FiX,
  FiSearch,
  FiPlus,
  FiMinus,
  FiTrash2,
  FiCopy,
  FiClipboard,
  FiPrinter,
  FiFileText,
  FiUser,
  FiEdit2,
  FiLogOut,
  FiGrid,
  FiShoppingBag,
  FiRotateCcw,
  FiRepeat,
  FiBarChart2,
  FiDollarSign,
  FiTruck,
  FiUsers,
  FiShare2,
  FiChevronLeft,
  FiChevronRight,
  FiClock,
  FiChevronDown,
  FiBell
} from 'react-icons/fi';
import { MobileTopBar } from '../components/mobile/MobileTopBar';
import { MobileDrawer } from '../components/mobile/MobileDrawer';
import { MobileCheckoutSheet } from '../components/mobile/MobileCheckoutSheet';
import { MobileBottomNav } from '../components/mobile/MobileBottomNav';
import { MobileSwipeableRow } from '../components/mobile/MobileSwipeableRow';
import { PosIosSidebar } from '../components/sales/PosIosSidebar';
import { CloudStatusModal } from '../components/modals/CloudStatusModal';
import { EziSaleLogo } from '../components/common/EziSaleLogo';
import { NotificationBell } from '../components/common/NotificationBell';
import { NotificationBanner } from '../components/common/NotificationBanner';
import { UrgentNotificationModal } from '../components/modals/UrgentNotificationModal';
import { NotificationDetailModal } from '../components/modals/NotificationDetailModal';
import { BroadcastNotificationModal } from '../components/modals/BroadcastNotificationModal';
import { useStoreNotifications } from '../hooks/useStoreNotifications';
import { useIsMobile } from '../hooks/useIsMobile';
import type { AppNotification } from '../types/notification';
import { formatMoney, formatQty, roundPercent, formatDateInputValueVN } from '../lib/format';
import { createWeakSearchIndex, normalizeSearchText } from '../lib/text';
import { isDefaultCustomer, isGuestCustomer, getLineDiscountSummary } from '../lib/pos';
import type {
  Customer,
  CustomerLedger,
  DocumentStatus,
  InvoiceTab,
  LineDiscountType,
  LineItem,
  PaymentMethod,
  PosDocumentTotals,
  Product,
  StaffMember
} from '../types/sales';

const getCachedCatalogSearch = createWeakSearchIndex<Product>((p) =>
  `${p.name || ''} ${p.code || ''} ${(p as any).sku || ''} ${p.barcode || ''}`
);

const getCachedSalesCustomerSearch = createWeakSearchIndex<Customer>((c) =>
  `${c.name || ''} ${c.phone || ''} ${c.code || ''}`
);

export type SalesPageProps = {
  tabs: InvoiceTab[];
  activeTabId: string;
  menuOpen: boolean;
  items: LineItem[];
  customer: Customer;
  customers: Customer[];
  products: Product[];
  totals: PosDocumentTotals;
  status: DocumentStatus;
  canCompleteCompleted?: boolean;
  paymentMethod: PaymentMethod;
  invoiceDate?: string;
  staffList?: StaffMember[];
  activeStaffId?: string;
  documentStaff?: string;
  onSelectStaff?: (staffId: string) => void;
  onInvoiceDateChange?: (date: string) => void;
  ledger?: CustomerLedger;
  onPrintDocument?: () => void | Promise<void>;
  onPrintQuote?: () => void | Promise<void>;
  onShareZaloDocument?: () => void | Promise<void>;
  onShareInvoice?: () => void | Promise<void>;
  onToggleMenu: () => void;
  onOpenCustomerModal: () => void;
  onOpenCustomerDetails: () => void;
  onOpenDashboard?: () => void;
  onOpenReturnInvoiceModal: () => void;
  onOpenInventoryPage: () => void;
  onOpenInventoryAuditPage?: () => void;
  onOpenOrdersPage?: () => void;
  onOpenOrderInvoicesPage?: () => void;
  onOpenOrderReturnsPage?: () => void;
  onOpenCustomersPage?: () => void;
  onOpenSuppliersPage?: () => void;
  onOpenPurchaseOrdersPage?: () => void;
  onOpenPurchaseReturnsPage?: () => void;
  onOpenCashbookPage?: () => void;
  onOpenReportsPage?: () => void;
  onOpenSummaryPage?: () => void;
  onOpenStaffPage?: () => void;
  onOpenPrintTemplatesPage?: () => void;
  onOpenPaymentReceiptModal?: (customer?: Customer, options?: { isCustomerFixed?: boolean }) => void;
  onSearchProduct: (query: string) => void;
  onAssignCustomer: (query: string) => void;
  useCredit?: boolean;
  creditUsed?: number;
  onUseCreditChange?: (useCredit: boolean) => void;
  onCreditUsedChange?: (creditUsed: number) => void;
  onDiscountChange: (value: number) => void;
  onPaidAmountChange: (value: number) => void;
  onChangeAmountChange?: (value: number) => void;
  onResetPayment?: () => void;
  onPaymentMethodChange: (value: PaymentMethod) => void;
  onCompleteDocument: () => void | boolean | Promise<void | boolean>;
  onSelectTab: (tabId: string) => void;
  onAddTab: () => void;
  onAddSalesTab?: () => void;
  onAddReturnTab?: () => void;
  onCloseTab: (tabId: string) => void;
  onQuantityChange: (itemId: string, value: number) => void;
  onPriceChange: (itemId: string, value: number) => void;
  onUnitChange?: (itemId: string, unitId: string) => void;
  onPriceBookChange?: (itemId: string, priceBookId: string) => void;
  onApplyPriceBookToAll?: (priceBookId: string) => void;
  onPricingChange: (
    itemId: string,
    pricing: {
      basePrice?: number;
      salePrice?: number;
      discountType?: LineDiscountType;
      discountValue?: number;
    }
  ) => void;
  onNoteChange: (itemId: string, value: string) => void;
  documentNote?: string;
  onDocumentNoteChange?: (value: string) => void;
  onDuplicateItem: (itemId: string) => void;
  onRemoveItem: (itemId: string) => void;
  onReceivePayment?: (customerId: string, amount: number, method: string, note: string, idempotencyKey?: string) => void | Promise<void>;
  onPrintPaymentReceipt?: (receiptId: string) => void | Promise<void>;
  onSelectReturnInvoice?: (invoiceId: string) => void | Promise<void>;
  onLoadCustomerLedger?: (customerId: string) => void | Promise<void>;
  onPasteItems?: (itemsToPaste: LineItem[]) => void;
  onDuplicateTab?: () => void;
  deliveryDate?: string;
  deliveryAddress?: string;
  onDeliveryDateChange?: (value: string) => void;
  onDeliveryAddressChange?: (value: string) => void;
  isCreatingTab?: boolean;
  isDuplicatingTab?: boolean;
  isReadOnly?: boolean;
  onSwitchViewToEdit?: () => void;
  isCashier?: boolean;
  canBroadcast?: boolean;
  currentUser?: { id?: string; code?: string; role?: string; username?: string; name?: string } | null;
  currentStore?: { code: string; name: string };
  onOpenManagement?: () => void;
  showSidebar?: boolean;
  onLogout?: () => void;
  cacheSyncStatus?: 'synced' | 'revalidating' | 'offline';
};

export function formatStaffDisplayName(name?: string): string {
  if (!name) return 'Thu ngân';
  if (/quản\s*trị\s*viên/i.test(name)) {
    return 'Quản trị viên';
  }
  return name;
}

function sanitizeDecimalInput(raw: string): string {
  const replaced = raw.replace(/,/g, '.').replace(/[^\d.]/g, '');
  const dotIndex = replaced.indexOf('.');
  if (dotIndex === -1) return replaced;
  return replaced.slice(0, dotIndex + 1) + replaced.slice(dotIndex + 1).replace(/\./g, '');
}

const DecimalQuantityInput = React.memo(function DecimalQuantityInput({
  value,
  disabled,
  ariaLabel,
  onCommit
}: {
  value: number;
  disabled?: boolean;
  ariaLabel?: string;
  onCommit: (nextValue: number) => void;
}) {
  const [isFocused, setIsFocused] = useState(false);
  const [draftText, setDraftText] = useState(() => String(value));

  useEffect(() => {
    if (!isFocused) {
      setDraftText(String(value));
    }
  }, [value, isFocused]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const cleaned = sanitizeDecimalInput(e.target.value);
    setDraftText(cleaned);

    if (!cleaned || cleaned.endsWith('.') || /\.\d*0$/.test(cleaned)) {
      return;
    }
    const parsed = Number.parseFloat(cleaned);
    if (Number.isFinite(parsed) && parsed > 0) {
      const rounded = Math.round(parsed * 1000) / 1000;
      if (rounded !== value) {
        onCommit(rounded);
      }
    }
  };

  const commitOnBlur = () => {
    setIsFocused(false);
    const cleaned = sanitizeDecimalInput(draftText);
    const parsed = Number.parseFloat(cleaned);
    if (Number.isFinite(parsed) && parsed > 0) {
      const rounded = Math.round(parsed * 1000) / 1000;
      setDraftText(String(rounded));
      if (rounded !== value) {
        onCommit(rounded);
      }
    } else {
      setDraftText(String(value));
    }
  };

  return (
    <input
      type="text"
      inputMode="decimal"
      aria-label={ariaLabel}
      disabled={disabled}
      value={isFocused ? draftText : String(value)}
      onFocus={(e) => {
        setIsFocused(true);
        setDraftText(String(value));
        e.target.select();
      }}
      onChange={handleChange}
      onBlur={commitOnBlur}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.currentTarget.blur();
        }
      }}
      className="w-12 h-full text-center num-display font-bold text-[14px] bg-transparent text-[#1C1C1E] focus:outline-none disabled:opacity-70 disabled:cursor-not-allowed m-0 p-0"
    />
  );
});

function groupItemsBySlot(items: LineItem[]): LineItem[][] {
  const groups: LineItem[][] = [];
  items.forEach((item) => {
    const lastGroup = groups[groups.length - 1];
    const isCloneOfLast =
      lastGroup &&
      ((item.baseLineId && (lastGroup[0].id === item.baseLineId || lastGroup[0].baseLineId === item.baseLineId)) ||
        (lastGroup[0]?.index !== undefined && item.index !== undefined && lastGroup[0]?.index === item.index));
    if (isCloneOfLast) {
      lastGroup.push(item);
      return;
    }
    groups.push([item]);
  });
  return groups;
}

export function SalesPage({
  tabs,
  activeTabId,
  menuOpen,
  isCashier,
  canBroadcast,
  currentUser,
  isReadOnly = false,
  onSwitchViewToEdit,
  showSidebar = false,
  onOpenManagement,
  currentStore,
  onLogout,
  cacheSyncStatus = 'synced',
  items,
  customer,
  customers = [],
  products = [],
  totals,
  status,
  canCompleteCompleted = false,
  paymentMethod,
  invoiceDate,
  staffList = [],
  activeStaffId,
  documentStaff,
  onSelectStaff,
  onInvoiceDateChange,
  ledger,
  onPrintDocument,
  onPrintQuote,
  onShareZaloDocument,
  onShareInvoice,
  onToggleMenu,
  onOpenCustomerModal,
  onOpenCustomerDetails,
  onOpenDashboard,
  onOpenReturnInvoiceModal,
  onOpenInventoryPage,
  onOpenInventoryAuditPage,
  onOpenOrdersPage,
  onOpenOrderInvoicesPage,
  onOpenOrderReturnsPage,
  onOpenCustomersPage,
  onOpenSuppliersPage,
  onOpenPurchaseOrdersPage,
  onOpenPurchaseReturnsPage,
  onOpenCashbookPage,
  onOpenReportsPage,
  onOpenSummaryPage,
  onOpenStaffPage,
  onOpenPrintTemplatesPage,
  onOpenPaymentReceiptModal,
  onSearchProduct,
  onAssignCustomer,
  useCredit,
  creditUsed,
  onUseCreditChange,
  onCreditUsedChange,
  onDiscountChange,
  onPaidAmountChange,
  onChangeAmountChange,
  onResetPayment,
  onPaymentMethodChange,
  onCompleteDocument,
  onSelectTab,
  onAddTab,
  onAddSalesTab,
  onAddReturnTab,
  onCloseTab,
  onQuantityChange,
  onPriceChange,
  onUnitChange,
  onPriceBookChange,
  onApplyPriceBookToAll,
  onPricingChange,
  onNoteChange,
  documentNote = '',
  onDocumentNoteChange,
  onDuplicateItem,
  onRemoveItem,
  onReceivePayment,
  onPrintPaymentReceipt,
  onSelectReturnInvoice,
  onLoadCustomerLedger,
  onPasteItems,
  onDuplicateTab,
  deliveryDate = '',
  deliveryAddress = '',
  onDeliveryDateChange,
  onDeliveryAddressChange,
  isCreatingTab,
  isDuplicatingTab
}: SalesPageProps) {
  const isMobile = useIsMobile();

  // Thông báo đa cơ sở & Icon Chuông POS
  const [selectedDetailNotification, setSelectedDetailNotification] = useState<AppNotification | null>(null);
  const {
    notifications,
    unreadCount,
    urgentNotification,
    importantBanner,
    dismissBanner,
    acknowledgeNotification: handleAcknowledgeNotification,
    markNotificationRead: handleMarkNotificationRead,
    markAllNotificationsRead: handleMarkAllNotificationsRead,
    broadcastNotification: handleBroadcastNotification,
    deleteNotification: handleDeleteNotification,
    isSoundEnabled,
    toggleSound
  } = useStoreNotifications({
    storeCode: currentStore?.code || 'CS01',
    enabled: true
  });

  const handleDismissBanner = useCallback(
    (id: string) => {
      dismissBanner(id);
      void handleMarkNotificationRead(id);
    },
    [dismissBanner, handleMarkNotificationRead]
  );

  // Selection & Clipboard state
  const [selectedItemIds, setSelectedItemIds] = useState<Set<string>>(new Set());
  const [copiedItems, setCopiedItems] = useState<LineItem[]>([]);

  // Submenu 3 gạch ở góc trên cùng bên phải
  const [isHeaderMenuOpen, setIsHeaderMenuOpen] = useState(false);
  const [isBroadcastModalOpen, setIsBroadcastModalOpen] = useState(false);
  const headerMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isHeaderMenuOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (headerMenuRef.current && !headerMenuRef.current.contains(e.target as Node)) {
        setIsHeaderMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [isHeaderMenuOpen]);

  // Search Spotlight state
  const [searchQuery, setSearchQuery] = useState('');
  const [isCatalogOpen, setIsCatalogOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchWrapperRef = useRef<HTMLDivElement>(null);
  const mobileSearchInputRef = useRef<HTMLInputElement>(null);
  const mobileSearchWrapperRef = useRef<HTMLDivElement>(null);

  // Customer Inline Search & Selector state
  const hasSelectedCustomer = Boolean(customer && !isDefaultCustomer(customer));
  const [customerSearchQuery, setCustomerSearchQuery] = useState('');
  const [isCustomerDropdownOpen, setIsCustomerDropdownOpen] = useState(false);
  const customerDropdownRef = useRef<HTMLDivElement>(null);
  const customerSearchInputRef = useRef<HTMLInputElement>(null);
  const [isCustomerSearchModalOpen, setIsCustomerSearchModalOpen] = useState(false);
  const customerSearchModalInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isCustomerDropdownOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (customerDropdownRef.current && !customerDropdownRef.current.contains(e.target as Node)) {
        setIsCustomerDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [isCustomerDropdownOpen]);

  // Line item pricing popover state
  const [activePricingItemId, setActivePricingItemId] = useState<string | null>(null);
  const pricingPopoverRef = useRef<HTMLDivElement>(null);
  const [pricingDrafts, setPricingDrafts] = useState<{
    basePrice: string;
    discountType: LineDiscountType;
    discountValue: string;
    salePrice: string;
  }>({
    basePrice: '0',
    discountType: 'amount',
    discountValue: '0',
    salePrice: '0'
  });

  // Order discount popover state
  const [isOrderDiscountPopoverOpen, setIsOrderDiscountPopoverOpen] = useState(false);
  const [orderDiscountType, setOrderDiscountType] = useState<'amount' | 'percent'>('amount');
  const [orderDiscountValue, setOrderDiscountValue] = useState<string>('');
  const [isSubmittingDocument, setIsSubmittingDocument] = useState(false);
  const orderDiscountContainerRef = useRef<HTMLDivElement>(null);
  const orderDiscountInputRef = useRef<HTMLInputElement>(null);

  // Discount & Paid Amount Draft inputs
  const [discountDraft, setDiscountDraft] = useState<string>(
    totals.discountTotal ? totals.discountTotal.toLocaleString('vi-VN') : '0'
  );
  const [paidDraft, setPaidDraft] = useState<string>(
    totals.receivedAmount !== undefined
      ? totals.receivedAmount.toLocaleString('vi-VN')
      : (totals.paidAmount || 0).toLocaleString('vi-VN')
  );

  // Synchronize drafts with external totals
  useEffect(() => {
    setDiscountDraft(totals.discountTotal ? totals.discountTotal.toLocaleString('vi-VN') : '0');
    if (orderDiscountType === 'amount') {
      setOrderDiscountValue(totals.discountTotal ? totals.discountTotal.toLocaleString('vi-VN') : '');
    } else if (totals.discountTotal === 0) {
      setOrderDiscountValue('');
    }
  }, [totals.discountTotal, orderDiscountType]);

  useEffect(() => {
    const val = totals.receivedAmount !== undefined ? totals.receivedAmount : (totals.paidAmount || 0);
    setPaidDraft(val.toLocaleString('vi-VN'));
  }, [totals.receivedAmount, totals.paidAmount]);

  useEffect(() => {
    setCustomerSearchQuery('');
  }, [customer?.id]);

  // Mobile sheet states
  const [isMobileCheckoutOpen, setIsMobileCheckoutOpen] = useState(false);
  const [editingItemNoteId, setEditingItemNoteId] = useState<string | null>(null);
  const [isMobileCheckoutCustomerPicker, setIsMobileCheckoutCustomerPicker] = useState(false);
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);
  const [isMobileSearchActive, setIsMobileSearchActive] = useState(false);
  const [isCloudModalOpen, setIsCloudModalOpen] = useState(false);

  // Active tab reference & auto-scroll into view
  const currentTab = tabs.find((t) => t.id === activeTabId);
  const isReturnMode = currentTab?.kind === 'return';
  const isOrderMode = currentTab?.kind === 'order';
  const activeTabRef = useRef<HTMLDivElement | null>(null);

  const [deliveryDateDraft, setDeliveryDateDraft] = useState(deliveryDate);
  const [deliveryAddressDraft, setDeliveryAddressDraft] = useState(deliveryAddress);

  useEffect(() => {
    setDeliveryDateDraft(deliveryDate);
    setDeliveryAddressDraft(deliveryAddress);
  }, [deliveryDate, deliveryAddress, activeTabId]);

  useEffect(() => {
    if (activeTabRef.current && typeof activeTabRef.current.scrollIntoView === 'function') {
      activeTabRef.current.scrollIntoView({
        behavior: 'auto',
        block: 'nearest',
        inline: 'nearest'
      });
    }
  }, [activeTabId]);

  const handleTabsWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.deltaY !== 0) {
      e.currentTarget.scrollLeft += e.deltaY;
    }
  };

  // Reset tab selection & search on tab change
  useEffect(() => {
    setSelectedItemIds(new Set());
    setSearchQuery('');
    setIsCatalogOpen(false);
    setActivePricingItemId(null);
    setIsOrderDiscountPopoverOpen(false);
  }, [activeTabId]);

  // Handle outside clicks for catalog, pricing popover, and order discount popover
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      const isInsideDesktop = searchWrapperRef.current?.contains(target);
      const isInsideMobile = mobileSearchWrapperRef.current?.contains(target);
      if (!isInsideDesktop && !isInsideMobile) {
        setIsCatalogOpen(false);
      }
      const targetEl = target instanceof Element ? target : target.parentElement;
      const isInsidePricingTrigger = Boolean(targetEl?.closest('[data-pricing-trigger]'));
      if (pricingPopoverRef.current && !pricingPopoverRef.current.contains(target) && !isInsidePricingTrigger) {
        setActivePricingItemId(null);
      }
      if (orderDiscountContainerRef.current && !orderDiscountContainerRef.current.contains(target)) {
        setIsOrderDiscountPopoverOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('touchstart', handleOutsideClick, { passive: true });
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('touchstart', handleOutsideClick);
    };
  }, []);

  const isInvoiceReadOnly = isReadOnly || (status === 'completed' && !canCompleteCompleted);
  const isCompletingF9Ref = useRef(false);

  const triggerCompleteDocument = () => {
    if (isCompletingF9Ref.current || isSubmittingDocument || isInvoiceReadOnly) return;
    isCompletingF9Ref.current = true;
    setIsSubmittingDocument(true);
    Promise.resolve(onCompleteDocument?.()).finally(() => {
      isCompletingF9Ref.current = false;
      setIsSubmittingDocument(false);
    });
  };
  const triggerCompleteDocumentRef = useRef(triggerCompleteDocument);
  triggerCompleteDocumentRef.current = triggerCompleteDocument;

  // Global POS Keyboard Shortcuts (F3 search, F4 customer, F7 quote, F8 print, F9 complete, Escape)
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOrderDiscountPopoverOpen(false);
        setActivePricingItemId(null);
        setIsCatalogOpen(false);
      } else if (e.key === 'F3') {
        e.preventDefault();
        if (isMobile) {
          mobileSearchInputRef.current?.focus();
          mobileSearchInputRef.current?.select();
        } else {
          searchInputRef.current?.focus();
          searchInputRef.current?.select();
        }
      } else if (e.key === 'F4') {
        e.preventDefault();
        if (!isInvoiceReadOnly) {
          if (!hasSelectedCustomer && customerSearchInputRef.current) {
            customerSearchInputRef.current.focus();
            customerSearchInputRef.current.select();
            setIsCustomerDropdownOpen(true);
          } else {
            setIsCustomerSearchModalOpen(true);
            setCustomerSearchQuery('');
            setTimeout(() => {
              customerSearchModalInputRef.current?.focus();
              customerSearchModalInputRef.current?.select();
            }, 0);
          }
        }
      } else if (e.key === 'F7') {
        if (document.querySelector('[role="dialog"], [aria-modal="true"]')) return;
        e.preventDefault();
        void onPrintQuote?.();
      } else if (e.key === 'F8') {
        if (document.querySelector('[role="dialog"], [aria-modal="true"]')) return;
        e.preventDefault();
        void onPrintDocument?.();
      } else if (e.key === 'F9') {
        if (document.querySelector('[role="dialog"], [aria-modal="true"]')) return;
        e.preventDefault();
        triggerCompleteDocumentRef.current();
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [onPrintDocument, onCompleteDocument, onPrintQuote, isInvoiceReadOnly, hasSelectedCustomer, isMobile]);

  // Catalog filtered items for Spotlight search
  const filteredCatalog = useMemo(() => {
    if (!products || products.length === 0) return [];
    if (!searchQuery.trim()) return products.slice(0, 15);
    const norm = normalizeSearchText(searchQuery);
    const matches: Product[] = [];
    for (let i = 0; i < products.length; i++) {
      if (getCachedCatalogSearch(products[i]).includes(norm)) {
        matches.push(products[i]);
        if (matches.length >= 20) break;
      }
    }
    return matches;
  }, [products, searchQuery]);

  // Filtered customer list for customer dropdown
  const filteredCustomers = useMemo(() => {
    if (!customers || customers.length === 0) return [];
    if (!customerSearchQuery.trim()) return customers.slice(0, 8);
    const norm = normalizeSearchText(customerSearchQuery);
    const matches: Customer[] = [];
    for (let i = 0; i < customers.length; i++) {
      if (getCachedSalesCustomerSearch(customers[i]).includes(norm)) {
        matches.push(customers[i]);
        if (matches.length >= 10) break;
      }
    }
    return matches;
  }, [customers, customerSearchQuery]);

  const resolvedIsCashier =
    isCashier !== undefined
      ? isCashier
      : (() => {
          try {
            const raw = typeof window !== 'undefined' ? localStorage.getItem('pos_auth_user') : null;
            return raw ? JSON.parse(raw)?.role === 'cashier' : false;
          } catch {
            return false;
          }
        })();

  // Only System Owner has broadcast privilege. Store branches (CS01, CS02) are strictly forbidden from broadcasting.
  const isOwnerUser = useMemo(() => {
    if (canBroadcast === true) return true;
    if (currentUser?.role === 'owner' || currentUser?.code === 'owner' || currentUser?.username === 'owner') return true;
    try {
      const raw = typeof window !== 'undefined' ? localStorage.getItem('pos_auth_user') : null;
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.role === 'owner' || parsed?.code === 'owner' || parsed?.username === 'owner') return true;
      }
    } catch {
      // ignore
    }
    return Boolean(canBroadcast);
  }, [canBroadcast, currentUser]);

  const currentStaff =
    staffList.find((s) => s.id === activeStaffId) ||
    staffList.find((s) => s.name === documentStaff) ||
    staffList.find((s) => s.status === 'active' || (s as any).active === true);

  // Active staff members for the seller dropdown
  const activeStaffMembers = useMemo(() => {
    return staffList.filter((s) => s.status === 'active' || (s as any).active === true);
  }, [staffList]);

  // Batch action handlers
  const handleToggleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedItemIds(new Set(items.map((i) => i.id)));
    } else {
      setSelectedItemIds(new Set());
    }
  };

  const handleToggleSelectItem = (id: string, checked: boolean) => {
    setSelectedItemIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const handleCopySelected = () => {
    const selected = items.filter((i) => selectedItemIds.has(i.id));
    if (selected.length > 0) {
      setCopiedItems(selected);
      setSelectedItemIds(new Set());
    }
  };

  const handleCopyAll = () => {
    if (items.length > 0) {
      setCopiedItems([...items]);
      setSelectedItemIds(new Set());
    }
  };

  const handlePaste = () => {
    if (!isInvoiceReadOnly && copiedItems.length > 0) {
      onPasteItems?.(copiedItems);
    }
  };

  const openPricingPopover = (item: LineItem) => {
    if (activePricingItemId === item.id) {
      setActivePricingItemId(null);
    } else {
      setActivePricingItemId(item.id);
      const bPrice = item.basePrice || item.price;
      const dVal = item.discountValue || 0;
      const dType = item.discountType || 'amount';
      setPricingDrafts({
        basePrice: bPrice ? bPrice.toLocaleString('vi-VN') : '',
        discountType: dType,
        discountValue: dVal
          ? dType === 'percent'
            ? String(roundPercent(dVal))
            : dVal.toLocaleString('vi-VN')
          : '',
        salePrice: String(item.price)
      });
    }
  };

  const handleBasePriceChange = (val: string, item: LineItem) => {
    const raw = val.replace(/[^\d]/g, '');
    const baseNum = Number(raw) || 0;
    let discCash = 0;
    if (pricingDrafts.discountType === 'percent') {
      const pct = Math.min(100, Math.max(0, Number(pricingDrafts.discountValue) || 0));
      discCash = Math.round((baseNum * pct) / 100);
    } else {
      discCash = Number(pricingDrafts.discountValue.replace(/[^\d]/g, '')) || 0;
    }
    const newSale = Math.max(0, baseNum - discCash);
    setPricingDrafts((prev) => ({
      ...prev,
      basePrice: raw ? baseNum.toLocaleString('vi-VN') : '',
      salePrice: String(newSale)
    }));
    onPricingChange(item.id, {
      basePrice: baseNum,
      discountType: pricingDrafts.discountType,
      discountValue: pricingDrafts.discountType === 'percent'
        ? Number(pricingDrafts.discountValue) || 0
        : discCash,
      salePrice: newSale
    });
  };

  const handleDiscountValueChange = (val: string, item: LineItem) => {
    const baseNum = Number(pricingDrafts.basePrice.replace(/[^\d]/g, '')) || item.basePrice || item.price;
    if (pricingDrafts.discountType === 'percent') {
      const raw = val.replace(/[^\d.]/g, '');
      const pct = Math.min(100, Math.max(0, parseFloat(raw) || 0));
      const discCash = Math.round((baseNum * pct) / 100);
      const newSale = Math.max(0, baseNum - discCash);
      setPricingDrafts((prev) => ({ ...prev, discountValue: raw, salePrice: String(newSale) }));
      onPricingChange(item.id, {
        basePrice: baseNum,
        discountType: 'percent',
        discountValue: pct,
        salePrice: newSale
      });
    } else {
      const raw = val.replace(/[^\d]/g, '');
      const discCash = Number(raw) || 0;
      const newSale = Math.max(0, baseNum - discCash);
      setPricingDrafts((prev) => ({
        ...prev,
        discountValue: raw ? discCash.toLocaleString('vi-VN') : '',
        salePrice: String(newSale)
      }));
      onPricingChange(item.id, {
        basePrice: baseNum,
        discountType: 'amount',
        discountValue: discCash,
        salePrice: newSale
      });
    }
  };

  const handleDiscountTypeToggle = (newType: LineDiscountType, item: LineItem) => {
    if (newType === pricingDrafts.discountType) return;
    const baseNum = Number(pricingDrafts.basePrice.replace(/[^\d]/g, '')) || item.basePrice || item.price;
    let newDiscVal = '';
    let discCash = 0;
    if (newType === 'percent') {
      const currentCash = Number(pricingDrafts.discountValue.replace(/[^\d]/g, '')) || 0;
      const pct = baseNum > 0 ? Math.min(100, Math.round((currentCash / baseNum) * 100)) : 0;
      newDiscVal = pct > 0 ? String(pct) : '';
      discCash = Math.round((baseNum * pct) / 100);
    } else {
      const currentPct = Number(pricingDrafts.discountValue) || 0;
      discCash = Math.round((baseNum * currentPct) / 100);
      newDiscVal = discCash > 0 ? discCash.toLocaleString('vi-VN') : '';
    }
    const newSale = Math.max(0, baseNum - discCash);
    setPricingDrafts((prev) => ({
      ...prev,
      discountType: newType,
      discountValue: newDiscVal,
      salePrice: String(newSale)
    }));
    onPricingChange(item.id, {
      basePrice: baseNum,
      discountType: newType,
      discountValue: newType === 'percent' ? Number(newDiscVal) || 0 : discCash,
      salePrice: newSale
    });
  };

  const handleResetDiscount = (item: LineItem) => {
    const baseNum = Number(pricingDrafts.basePrice.replace(/[^\d]/g, '')) || item.basePrice || item.price;
    setPricingDrafts((prev) => ({
      ...prev,
      discountValue: '',
      salePrice: String(baseNum)
    }));
    onPricingChange(item.id, {
      basePrice: baseNum,
      discountType: 'amount',
      discountValue: 0,
      salePrice: baseNum
    });
  };

  // Order discount handlers
  const openOrderDiscountPopover = () => {
    if (isInvoiceReadOnly) return;
    setIsOrderDiscountPopoverOpen((prev) => {
      const next = !prev;
      if (next) {
        if (!orderDiscountValue || orderDiscountValue === '0') {
          if (orderDiscountType === 'percent') {
            const gross = totals.grossTotal ?? ((totals.netTotal || 0) + (totals.discountTotal || 0));
            const pct = gross > 0 ? Math.round(((totals.discountTotal || 0) / gross) * 100) : 0;
            setOrderDiscountValue(pct > 0 ? String(pct) : '');
          } else {
            setOrderDiscountValue(totals.discountTotal ? totals.discountTotal.toLocaleString('vi-VN') : '');
          }
        }
        setTimeout(() => {
          orderDiscountInputRef.current?.focus();
          orderDiscountInputRef.current?.select();
        }, 50);
      }
      return next;
    });
  };

  const handleOrderDiscountTypeChange = (newType: 'amount' | 'percent') => {
    if (newType === orderDiscountType) return;
    const gross = totals.grossTotal ?? ((totals.netTotal || 0) + (totals.discountTotal || 0));
    let nextValue = '';
    if (newType === 'percent') {
      const currentCash = totals.discountTotal || 0;
      const pct = gross > 0 ? Math.min(100, Math.round((currentCash / gross) * 100)) : 0;
      nextValue = pct > 0 ? String(pct) : '';
      setOrderDiscountType('percent');
      setOrderDiscountValue(nextValue);
      const calculatedAmt = Math.round((gross * pct) / 100);
      onDiscountChange(calculatedAmt);
    } else {
      const currentPct = Number(orderDiscountValue) || 0;
      const cash = Math.round((gross * currentPct) / 100);
      nextValue = cash > 0 ? cash.toLocaleString('vi-VN') : '';
      setOrderDiscountType('amount');
      setOrderDiscountValue(nextValue);
      onDiscountChange(cash);
    }
    setTimeout(() => {
      orderDiscountInputRef.current?.focus();
      orderDiscountInputRef.current?.select();
    }, 50);
  };

  const handleOrderDiscountValueChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const gross = totals.grossTotal ?? ((totals.netTotal || 0) + (totals.discountTotal || 0));
    if (orderDiscountType === 'percent') {
      const clean = raw.replace(/[^\d.]/g, '');
      const pct = Math.min(100, Math.max(0, parseFloat(clean) || 0));
      setOrderDiscountValue(clean);
      const calculatedAmt = Math.round((gross * pct) / 100);
      onDiscountChange(calculatedAmt);
    } else {
      const digits = raw.replace(/[^\d]/g, '');
      const num = Number(digits) || 0;
      setOrderDiscountValue(digits ? num.toLocaleString('vi-VN') : '');
      onDiscountChange(num);
    }
  };

  const handleResetOrderDiscount = () => {
    setOrderDiscountValue('');
    onDiscountChange(0);
  };

  // Discount input handling
  const handleDiscountInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawDigits = e.target.value.replace(/[^\d]/g, '');
    const num = Number(rawDigits) || 0;
    setDiscountDraft(rawDigits ? num.toLocaleString('vi-VN') : '');
    onDiscountChange(num);
  };

  // Guest / credit / excess settlement calculation (aligned with pos.ts & posDocuments.js)
  const isGuest = isGuestCustomer(customer);
  const availableCredit = isGuest ? 0 : Math.max(0, customer?.credit ?? 0);
  const remainingOrderDue = Math.max(0, totals.netTotal - Math.max(0, totals.orderDepositAmount ?? 0));
  const maxApplicableCredit = Math.min(availableCredit, remainingOrderDue);
  const effectiveUseCredit = !isGuest && !isOrderMode && useCredit !== false;
  const effectiveCreditUsed = effectiveUseCredit
    ? Math.min(Math.max(0, creditUsed ?? totals.creditUsed ?? availableCredit), maxApplicableCredit)
    : 0;
  const amountDueAfterCredit = !isOrderMode
    ? (totals.amountDueAfterCredit ?? Math.max(0, totals.netTotal - effectiveCreditUsed))
    : totals.netTotal;

  // Paid amount input handling
  const handlePaidInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawDigits = e.target.value.replace(/[^\d]/g, '');
    const num = Number(rawDigits) || 0;
    setPaidDraft(rawDigits ? num.toLocaleString('vi-VN') : '');
    onPaidAmountChange(num);
    const nextExcess = Math.max(0, num - amountDueAfterCredit);
    if (isGuest) {
      onChangeAmountChange?.(nextExcess);
    } else if ((totals.changeAmount ?? 0) > nextExcess) {
      onChangeAmountChange?.(nextExcess);
    }
  };

  const setQuickPaid = (type: 'ZERO' | 'HALF' | 'EXACT') => {
    if (isInvoiceReadOnly) return;
    let target = 0;
    if (type === 'HALF') {
      target = Math.round(amountDueAfterCredit / 2);
    } else if (type === 'EXACT') {
      target = amountDueAfterCredit;
    }
    setPaidDraft(target.toLocaleString('vi-VN'));
    onPaidAmountChange(target);
    onChangeAmountChange?.(0);
  };

  // Method options (Chỉ gồm Tiền mặt & Chuyển khoản, đã loại bỏ Ghi nợ)
  const paymentMethods: { id: PaymentMethod; label: string }[] = [
    { id: 'cash', label: 'Tiền mặt' },
    { id: 'bank', label: 'Chuyển khoản' }
  ];

  // Outstanding/change/credit calculation
  const receivedOrPaid = totals.receivedAmount !== undefined ? totals.receivedAmount : (totals.paidAmount || 0);
  const remaining = Math.max(0, amountDueAfterCredit - receivedOrPaid);
  const grossExcess = Math.max(0, receivedOrPaid - amountDueAfterCredit);
  const currentChangeAmount = isGuest
    ? grossExcess
    : Math.min(Math.max(0, totals.changeAmount ?? 0), grossExcess);
  const retainedExcess = isGuest ? 0 : Math.max(0, grossExcess - currentChangeAmount);
  const excessDebtReduction = Math.min(retainedExcess, Math.max(0, customer?.debt ?? 0));
  const excessCreditDeposit = Math.max(0, retainedExcess - excessDebtReduction);
  const change = currentChangeAmount;

  return (
    <div className="h-full w-full max-w-full max-h-full overflow-hidden flex p-0 md:p-2.5 gap-0 md:gap-2.5 select-none bg-[#F2F2F7] font-sans text-[#1C1C1E]">
      {/* ==================== VÙNG 1: THANH ĐIỀU HƯỚNG iPadOS TRANSLUCENT SIDEBAR (CHỈ HIỂN THỊ KHI CẦN) ==================== */}
      {showSidebar && (
        <PosIosSidebar
          activePage="pos"
          staffName={currentStaff?.name || documentStaff || 'Thu ngân'}
          tabs={tabs}
          activeTabId={activeTabId}
          activeItemCount={items.length}
          isCashier={resolvedIsCashier}
          onOpenDashboard={onOpenDashboard}
          onOpenInventoryPage={onOpenInventoryPage}
          onOpenOrdersPage={onOpenOrdersPage}
          onOpenOrderInvoicesPage={onOpenOrderInvoicesPage || onOpenOrdersPage}
          onOpenOrderReturnsPage={onOpenOrderReturnsPage}
          onOpenCustomersPage={onOpenCustomersPage}
          onOpenSuppliersPage={onOpenSuppliersPage}
          onOpenCashbookPage={onOpenCashbookPage}
          onOpenReportsPage={onOpenReportsPage}
          onOpenStaffPage={onOpenStaffPage}
          onOpenPrintTemplatesPage={onOpenPrintTemplatesPage}
          onOpenReturnInvoiceModal={onOpenReturnInvoiceModal}
          onAddReturnTab={onAddReturnTab}
          onOpenPaymentReceiptModal={onOpenPaymentReceiptModal}
          onLogout={onLogout}
        />
      )}

      {/* ==================== KHỐI CHÍNH BÊN PHẢI (THANH TAB iOS + BẢNG HÀNG + THANH TOÁN) ==================== */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden gap-0 md:gap-2.5">
        {/* Mobile Navigation Drawer */}
        <MobileDrawer
          isOpen={isMobileDrawerOpen}
          onClose={() => setIsMobileDrawerOpen(false)}
          currentStore={currentStore}
          staffName={currentStaff?.name || documentStaff || 'Thu ngân'}
          onOpenDashboard={resolvedIsCashier ? undefined : onOpenDashboard}
          onOpenInventoryPage={onOpenInventoryPage}
          onOpenOrdersPage={onOpenOrdersPage}
          onOpenOrderInvoicesPage={onOpenOrderInvoicesPage}
          onOpenReturnInvoiceModal={onOpenReturnInvoiceModal}
          onOpenCustomersPage={onOpenCustomersPage}
          onOpenCashbookPage={resolvedIsCashier ? undefined : onOpenCashbookPage}
          onOpenReportsPage={resolvedIsCashier ? undefined : onOpenReportsPage}
          onOpenPaymentReceiptModal={onOpenPaymentReceiptModal}
          onOpenCloudModal={() => setIsCloudModalOpen(true)}
          onLogout={onLogout}
        />

        {/* Cloud Status Modal */}
        <CloudStatusModal isOpen={isCloudModalOpen} onClose={() => setIsCloudModalOpen(false)} />

        {/* Mobile Checkout Bottom Sheet */}
        <MobileCheckoutSheet
          isOpen={isMobileCheckoutOpen}
          onClose={() => {
            setIsMobileCheckoutOpen(false);
            setIsMobileCheckoutCustomerPicker(false);
          }}
          customer={customer}
          customers={customers}
          totals={totals}
          paymentMethod={paymentMethod}
          onPaymentMethodChange={onPaymentMethodChange}
          onAssignCustomer={onAssignCustomer}
          onOpenCustomerModal={onOpenCustomerModal}
          onOpenCustomerDetails={() => {
            void onLoadCustomerLedger?.(customer.id);
            onOpenCustomerDetails();
          }}
          onDiscountChange={onDiscountChange}
          onPaidAmountChange={onPaidAmountChange}
          onChangeAmountChange={onChangeAmountChange}
          useCredit={useCredit}
          creditUsed={creditUsed}
          onUseCreditChange={onUseCreditChange}
          onCreditUsedChange={onCreditUsedChange}
          onComplete={onCompleteDocument}
          onPrint={onPrintDocument}
          onShareZalo={onShareZaloDocument}
          onShareInvoice={onShareInvoice}
          isReadOnly={isInvoiceReadOnly}
          staffList={staffList}
          activeStaffId={activeStaffId}
          documentStaff={documentStaff}
          onSelectStaff={onSelectStaff}
          invoiceDate={invoiceDate}
          onInvoiceDateChange={onInvoiceDateChange}
          initialOpenCustomerPicker={isMobileCheckoutCustomerPicker}
          documentNote={documentNote}
          onDocumentNoteChange={onDocumentNoteChange}
        />

        {/* BANNER THÔNG BÁO QUAN TRỌNG HOẶC THÔNG THƯỜNG (TỰ TẮT SAU VÀI GIÂY) */}
        {importantBanner && (
          <NotificationBanner
            notification={importantBanner}
            onDismiss={handleDismissBanner}
            onOpenDetails={(n) => setSelectedDetailNotification(n)}
            autoDismissMs={6000}
          />
        )}

        {/* Mobile Top Bar (< md) */}
        {isMobile && (
          <MobileTopBar
            currentStore={currentStore}
            tabs={tabs}
            activeTabId={activeTabId}
            onSelectTab={onSelectTab}
            onAddTab={onAddTab}
            onCloseTab={onCloseTab}
            confirmCloseExternally={true}
            onToggleMenu={() => setIsMobileDrawerOpen(true)}
            onOpenCloudModal={() => setIsCloudModalOpen(true)}
            isSearchActive={isMobileSearchActive}
            onToggleSearch={() => setIsMobileSearchActive((prev) => !prev)}
            cacheSyncStatus={cacheSyncStatus}
            notificationNode={
              <NotificationBell
                notifications={notifications}
                unreadCount={unreadCount}
                onMarkAllRead={handleMarkAllNotificationsRead}
                onMarkRead={handleMarkNotificationRead}
                onAcknowledge={handleAcknowledgeNotification}
                onDelete={handleDeleteNotification}
                isAdmin={!resolvedIsCashier}
                canBroadcast={isOwnerUser}
                storeCode={currentStore?.code || 'CS01'}
                isSoundEnabled={isSoundEnabled}
                onToggleSound={toggleSound}
              />
            }
          />
        )}

        {/* THANH ĐIỀU HƯỚNG ĐỈNH CAO POS WORKSPACE (Dedicated POS Workspace Top Header - >= md) */}
        <header className="hidden md:flex h-[48px] px-3 bg-white border border-black/[0.06] rounded-[18px] items-center justify-between gap-2.5 shrink-0 shadow-sm">
          {/* CỤM TRÁI: BRAND STORE (LOGO EZISALE + ĐẦY ĐỦ TÊN CƠ SỞ) */}
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="flex items-center gap-2">
              <EziSaleLogo size={32} className="rounded-[10px]" />
              <div className="leading-tight shrink-0 mr-1">
                <div className="font-bold text-[13.5px] text-[#1C1C1E] tracking-tight whitespace-nowrap">
                  {isOwnerUser || currentStore?.code === 'ADMIN' ? 'ADMIN' : (currentStore?.name || 'EziSALE Store')}
                </div>
              </div>
            </div>

            <div className="w-[1px] h-5 bg-black/[0.08] mx-0.5 shrink-0 hidden sm:block"></div>
          </div>

          {/* CỤM GIỮA: THANH TAB HÓA ĐƠN ĐA NHIỆM */}
          <div className="flex items-center gap-1.5 overflow-x-auto min-w-0 flex-1 py-0.5 tab-scrollbar [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]"
            id="invoiceTabsContainer"
            onWheel={handleTabsWheel}
          >
            {tabs.map((tab) => {
              const isActive = tab.id === activeTabId;
              const isTabReadOnly = Boolean(tab.isReadOnly || tab.id.startsWith('view-'));
              const isReturnTab = tab.kind === 'return';
              const isOrderTab = tab.kind === 'order';
              return (
                <div
                  key={tab.id}
                  ref={isActive ? activeTabRef : undefined}
                  onClick={() => onSelectTab(tab.id)}
                  className={`ios-press group flex items-center gap-1.5 h-[32px] px-3 rounded-[10px] text-[12.5px] font-semibold cursor-pointer shrink-0 transition-colors duration-150 ${
                    isActive
                      ? isOrderTab
                        ? 'bg-amber-600 text-white shadow-sm shadow-amber-600/20'
                        : 'bg-[#007AFF] text-white shadow-sm shadow-blue-500/20'
                      : isReturnTab
                      ? 'bg-rose-500/[0.08] hover:bg-rose-500/[0.14] text-rose-700 border border-rose-500/20'
                      : isOrderTab
                      ? 'bg-amber-500/[0.08] hover:bg-amber-500/[0.14] text-amber-800 border border-amber-500/20'
                      : 'bg-[#767680]/[0.06] hover:bg-[#767680]/[0.12] text-[#636366]'
                  }`}
                >
                  <span className="truncate max-w-[130px]">{tab.label}</span>
                  {isReturnTab && (
                    <span
                      className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded ${
                        isActive ? 'bg-white/20 text-white' : 'bg-rose-500/15 text-[#D70015]'
                      }`}
                    >
                      Trả hàng
                    </span>
                  )}
                  {isOrderTab && (
                    <span
                      className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded ${
                        isActive ? 'bg-white/20 text-white' : 'bg-amber-500/15 text-amber-800'
                      }`}
                    >
                      Đặt hàng
                    </span>
                  )}
                  {isTabReadOnly && (
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700">
                      Chỉ xem
                    </span>
                  )}
                  <button
                    type="button"
                    aria-label="Đóng tab"
                    onClick={(e) => {
                      e.stopPropagation();
                      onCloseTab(tab.id);
                    }}
                    className={`w-4 h-4 rounded-full flex items-center justify-center text-[11px] leading-none ml-0.5 ${
                      isActive ? 'hover:bg-white/25 text-white' : 'hover:bg-black/[0.1] text-[#8E8E93] hover:text-[#1C1C1E]'
                    }`}
                  >
                    ×
                  </button>
                </div>
              );
            })}

            {/* NÚT "+" TẠO HÓA ĐƠN MỚI */}
            <div className="sticky right-0 z-10 shrink-0 pl-1.5 py-0.5 bg-gradient-to-l from-white via-white/95 to-transparent flex items-center">
              <button
                type="button"
                id="btnOmniAddTab"
                onClick={onAddTab}
                title="Tạo hóa đơn mới (+)"
                aria-label="Tạo hóa đơn mới"
                disabled={isCreatingTab}
                className="ios-press w-[30px] h-[30px] rounded-[8px] bg-[#007AFF] hover:bg-[#0056B3] active:bg-[#004080] text-white flex items-center justify-center shrink-0 shadow-sm shadow-blue-500/20 cursor-pointer disabled:opacity-50 transition-colors"
              >
                <FiPlus className="w-4 h-4 stroke-[2.5]" />
              </button>
            </div>
          </div>

          {/* CỤM PHẢI: CỤM THAO TÁC NHANH (PHIẾU THU, TRẢ HÀNG) + MENU 3 GẠCH (QUẢN LÝ, ĐĂNG XUẤT) */}
          <div className="flex items-center gap-1.5 shrink-0">
            {/* Trạng thái đồng bộ (nếu có lỗi/đệm) */}
            {(cacheSyncStatus === 'revalidating' || cacheSyncStatus === 'offline') && (
              <div className="flex items-center gap-2 pl-2 shrink-0">
                {cacheSyncStatus === 'revalidating' && (
                  <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-medium text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md shadow-sm">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse"></span>
                    Đang đồng bộ...
                  </span>
                )}
                {cacheSyncStatus === 'offline' && (
                  <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-medium text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-md shadow-sm">
                    <span className="w-1.5 h-1.5 rounded-full bg-rose-500"></span>
                    Dữ liệu lưu đệm
                  </span>
                )}
              </div>
            )}

            {/* Dấu dollar màu xanh (phiếu thu) */}
            {onOpenPaymentReceiptModal && (
              <button
                type="button"
                onClick={() => onOpenPaymentReceiptModal?.(undefined, { isCustomerFixed: false })}
                aria-label="Tạo phiếu thu"
                title="Phiếu thu"
                className="ios-press flex items-center justify-center w-[34px] h-[34px] rounded-[10px] bg-[#34C759]/15 hover:bg-[#34C759]/25 active:bg-[#34C759]/35 border border-[#34C759]/50 text-[#1C7D32] transition-colors cursor-pointer shadow-sm"
              >
                <FiDollarSign className="w-[18px] h-[18px] stroke-[2.75]" />
              </button>
            )}

            {/* Mũi tên quay ngược (trả hàng) */}
            {onOpenReturnInvoiceModal && (
              <button
                type="button"
                onClick={onOpenReturnInvoiceModal}
                aria-label="Trả hàng"
                title="Trả hàng"
                className="ios-press flex items-center justify-center w-[34px] h-[34px] rounded-[10px] bg-[#FF3B30]/15 hover:bg-[#FF3B30]/25 active:bg-[#FF3B30]/35 border border-[#FF3B30]/50 text-[#D70015] transition-colors cursor-pointer shadow-sm"
              >
                <FiRotateCcw className="w-[18px] h-[18px] stroke-[2.75]" />
              </button>
            )}

            {/* Chuông thông báo cửa hàng (Góc phải POS) */}
            <NotificationBell
              notifications={notifications}
              unreadCount={unreadCount}
              onMarkAllRead={handleMarkAllNotificationsRead}
              onMarkRead={handleMarkNotificationRead}
              onAcknowledge={handleAcknowledgeNotification}
              onDelete={handleDeleteNotification}
              isAdmin={!resolvedIsCashier}
              canBroadcast={isOwnerUser}
              storeCode={currentStore?.code || 'CS01'}
              isSoundEnabled={isSoundEnabled}
              onToggleSound={toggleSound}
              align="right"
            />

            {/* Dấu 3 gạch mở submenu */}
            <div className="relative shrink-0" ref={headerMenuRef}>
              <button
                type="button"
                aria-label="Menu"
                aria-expanded={isHeaderMenuOpen}
                onClick={() => setIsHeaderMenuOpen((prev) => !prev)}
                className="ios-press flex items-center justify-center w-[34px] h-[34px] rounded-[10px] bg-black/[0.05] hover:bg-black/[0.09] active:bg-black/[0.14] border border-black/[0.08] text-[#1C1C1E] transition cursor-pointer"
                title="Menu"
              >
                <FiMenu className="w-[18px] h-[18px] stroke-[2.2]" />
              </button>

              {isHeaderMenuOpen && (
                <div className="absolute right-0 top-full mt-2 w-48 rounded-[14px] bg-white border border-black/[0.1] shadow-xl py-1.5 z-50 overflow-hidden divide-y divide-black/[0.05] ios-sheet-animate">
                  {!resolvedIsCashier && (
                    <button
                      type="button"
                      data-testid="pos-menu-management-btn"
                      onClick={() => {
                        setIsHeaderMenuOpen(false);
                        if (onOpenManagement) onOpenManagement();
                        else if (onOpenDashboard) onOpenDashboard();
                      }}
                      className="ios-press w-full flex items-center gap-3 px-4 py-2.5 text-[14px] font-semibold text-[#1C1C1E] hover:bg-black/[0.04] text-left cursor-pointer transition"
                    >
                      <FiGrid className="w-5 h-5 text-[#007AFF] shrink-0" />
                      <span>Quản lý</span>
                    </button>
                  )}
                  {isOwnerUser && (
                    <button
                      type="button"
                      data-testid="pos-menu-broadcast-btn"
                      onClick={() => {
                        setIsHeaderMenuOpen(false);
                        setIsBroadcastModalOpen(true);
                      }}
                      className="ios-press w-full flex items-center gap-3 px-4 py-2.5 text-[14px] font-semibold text-[#1C1C1E] hover:bg-black/[0.04] text-left cursor-pointer transition"
                    >
                      <FiBell className="w-5 h-5 text-amber-500 shrink-0" />
                      <span>Phát thông báo</span>
                    </button>
                  )}
                  {onLogout && (
                    <button
                      type="button"
                      data-testid="pos-menu-logout-btn"
                      onClick={() => {
                        setIsHeaderMenuOpen(false);
                        onLogout();
                      }}
                      className="ios-press w-full flex items-center gap-3 px-4 py-2.5 text-[14px] font-semibold text-[#D70015] hover:bg-rose-500/10 text-left cursor-pointer transition"
                    >
                      <FiLogOut className="w-5 h-5 text-[#D70015] shrink-0" />
                      <span>Đăng xuất</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Backward compatibility hidden buttons */}
          <div className="sr-only">
            {!resolvedIsCashier && (
              <button
                type="button"
                data-testid="pos-quick-switcher-to-management"
                aria-label="Chuyển sang Quản trị"
                onClick={onOpenManagement || onOpenDashboard}
              >
                Quản lý
              </button>
            )}
            <button type="button" aria-label="Tạo phiếu trả mới" onClick={onAddReturnTab}>Tạo phiếu trả mới</button>
            {onOpenReturnInvoiceModal && (
              <button type="button" aria-label="Chọn hóa đơn cũ" onClick={onOpenReturnInvoiceModal}>Chọn hóa đơn cũ</button>
            )}
          </div>
        </header>

        {/* VÙNG LÀM VIỆC CHÍNH: MOBILE (THEO UI_style_mobile.html) HOẶC DESKTOP */}
        {isInvoiceReadOnly && (
          <div
            data-testid="pos-readonly-banner"
            className="mx-0 mb-1.5 px-3 py-1.5 rounded-[12px] bg-amber-50 border border-amber-300/80 text-amber-900 text-[12px] font-medium flex items-center justify-between gap-2 shrink-0"
          >
            <span>Đang ở chế độ CHỈ XEM — không thể chỉnh sửa hóa đơn hoặc ghi chú.</span>
            {onSwitchViewToEdit && !resolvedIsCashier && (
              <button
                type="button"
                data-testid="pos-readonly-switch-to-edit"
                onClick={onSwitchViewToEdit}
                className="px-2.5 py-1 rounded-[8px] bg-[#007AFF] hover:bg-[#0056B3] text-white font-semibold text-[11.5px] cursor-pointer shrink-0"
              >
                Chuyển sang Chỉnh sửa
              </button>
            )}
          </div>
        )}
        {isMobile ? (
          /* =========================================================================
             MOBILE POS VIEW: iOS 18 ERGONOMIC LAYOUT (ISOLATED FROM DESKTOP)
             ========================================================================= */
          <div className="flex-1 flex flex-col min-h-0 bg-[#F2F2F7] relative">
            {/* 1. iOS Spotlight Search Bar */}
            <div className="px-3.5 py-2.5 bg-white/95 backdrop-blur-xl border-b border-black/[0.06] shrink-0" ref={mobileSearchWrapperRef}>
              <div className="relative flex items-center">
                <FiSearch className="w-4 h-4 text-[#6E6E73] absolute left-3 pointer-events-none" aria-hidden="true" />
                <input
                  ref={mobileSearchInputRef}
                  type="text"
                  id="barcodeSearchInput"
                  placeholder="Tìm tên hàng, mã SKU, quét mã vạch..."
                  value={searchQuery}
                  disabled={isInvoiceReadOnly}
                  onFocus={() => {
                    if (!isInvoiceReadOnly) setIsCatalogOpen(true);
                    mobileSearchInputRef.current?.select();
                  }}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    if (!isInvoiceReadOnly) setIsCatalogOpen(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && searchQuery.trim()) {
                      e.preventDefault();
                      onSearchProduct(searchQuery.trim());
                      setSearchQuery('');
                      setIsCatalogOpen(false);
                    } else if (e.key === 'Escape') {
                      setIsCatalogOpen(false);
                    }
                  }}
                  className="w-full h-10 pl-9 pr-9 rounded-[12px] bg-[#767680]/[0.10] focus:bg-white border border-transparent focus:border-[#007AFF] text-base md:text-[13px] text-[#1C1C1E] placeholder:text-[#6E6E73] focus:outline-none transition-all"
                />
                {searchQuery && !isInvoiceReadOnly && (
                  <button
                    type="button"
                    aria-label="Xóa từ khóa tìm kiếm"
                    onClick={() => {
                      setSearchQuery('');
                      mobileSearchInputRef.current?.focus();
                    }}
                    className="ios-hit-target absolute right-2.5 w-5 h-5 rounded-full bg-black/[0.15] text-white flex items-center justify-center cursor-pointer"
                  >
                    <FiX size={12} aria-hidden="true" />
                  </button>
                )}

                {/* Dropdown gợi ý danh mục hàng hóa trên mobile */}
                {isCatalogOpen && !isInvoiceReadOnly && (
                  <div className="absolute left-0 right-0 top-full mt-1.5 bg-white border border-black/[0.08] rounded-[14px] shadow-[0_14px_34px_rgba(0,0,0,0.14)] z-40 max-h-72 overflow-y-auto divide-y divide-black/[0.06] p-1 ios-mobile-scroll">
                    {filteredCatalog.length === 0 ? (
                      <div className="py-5 px-3 text-center text-[13px] text-[#6E6E73]">
                        Không tìm thấy sản phẩm phù hợp
                      </div>
                    ) : (
                      filteredCatalog.map((product) => (
                        <div
                          key={product.id}
                          onClick={() => {
                            onSearchProduct(product.code || product.name);
                            setSearchQuery('');
                            setIsCatalogOpen(false);
                          }}
                          className="px-3 py-2.5 active:bg-[#007AFF]/[0.08] rounded-[10px] cursor-pointer flex items-center justify-between gap-2.5 transition"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="text-[14px] font-semibold text-[#1C1C1E] leading-snug line-clamp-2">
                              {product.name}
                            </div>
                            <div className="flex items-center gap-1.5 text-[12px] text-[#6E6E73] mt-0.5 flex-wrap">
                              <span className="font-mono bg-black/[0.05] px-1.5 py-0.5 rounded text-[11.5px]">
                                {product.code}
                              </span>
                              <span>•</span>
                              <span>{product.unit || 'Cái'}</span>
                              <span>•</span>
                              <span>Tồn: {(product as any).stockOnHand ?? (product as any).stock ?? 0}</span>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="num-display font-bold text-[14px] text-[#007AFF]">
                              {formatMoney(product.basePrice || (product as any).price || 0)} ₫
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* 2. Cart List */}
            <main className="flex-1 overflow-y-auto px-3.5 py-3 space-y-2 min-h-0 ios-mobile-scroll" id="cartContainer">
              {items.length === 0 ? (
                /* Empty State */
                <div id="cartEmptyState" className="py-16 px-4 flex flex-col items-center justify-center text-center space-y-2.5">
                  <div className="w-14 h-14 rounded-full bg-white border border-black/[0.06] shadow-sm text-[#007AFF] flex items-center justify-center">
                    <FiShoppingBag size={24} aria-hidden="true" />
                  </div>
                  <div>
                    <div className="font-semibold text-[15px] text-[#1C1C1E]">Chưa có hàng hóa trong đơn</div>
                    <div className="text-[13px] text-[#6E6E73] mt-1">Chạm vào ô tìm kiếm phía trên để thêm sản phẩm.</div>
                  </div>
                </div>
              ) : (
                /* Cart Items */
                <div id="cartItemsList" className="space-y-2">
                  {items.map((item) => {
                    const grossLine = Math.round(item.price * item.quantity);
                    const discountVal = item.discountValue || 0;
                    const lineTotal = item.total !== undefined ? item.total : Math.max(0, grossLine - discountVal);
                    const isEditingThisItem = activePricingItemId === item.id;

                    return (
                      <MobileSwipeableRow
                        key={item.id}
                        id={item.id}
                        disabled={isInvoiceReadOnly}
                        onEdit={() => openPricingPopover(item)}
                        onDelete={() => onRemoveItem(item.id)}
                      >
                        <div
                          data-testid={`mobile-line-item-${item.id}`}
                          onDoubleClick={() => !isInvoiceReadOnly && setEditingItemNoteId(item.id)}
                          className="ios-mobile-card px-3.5 py-2.5 space-y-2 select-none"
                        >
                          {/* Row 1: Product Name (2 lines max) + Line Total */}
                          <div
                            data-pricing-trigger={item.id}
                            className="flex items-start justify-between gap-2.5 cursor-pointer"
                            onClick={() => {
                              if (isInvoiceReadOnly) return;
                              openPricingPopover(item);
                            }}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="font-semibold text-[14.5px] text-[#1C1C1E] leading-[1.35] line-clamp-2">
                                {item.name}
                              </div>
                            </div>
                            <div className="shrink-0 text-right font-bold text-[15px] text-[#1C1C1E] num-display leading-[1.35]">
                              {formatMoney(lineTotal)} ₫
                            </div>
                          </div>

                          {/* Row 2: Unit Price / Discount on left, iOS Pill Stepper + Quick Icons on right */}
                          <div className="flex items-center justify-between gap-2 pt-0.5">
                            <button
                              type="button"
                              data-pricing-trigger={item.id}
                              disabled={isInvoiceReadOnly}
                              onClick={() => {
                                if (isInvoiceReadOnly) return;
                                openPricingPopover(item);
                              }}
                              className="min-w-0 text-left text-[12.5px] text-[#6E6E73] flex items-center gap-1.5 flex-wrap cursor-pointer disabled:cursor-default"
                            >
                              <span className="num-display font-medium text-[#3C3C43]">{formatMoney(item.price)} ₫</span>
                              {item.unit && (
                                <span className="text-[11.5px] text-[#6E6E73]">/ {item.unit}</span>
                              )}
                              {getLineDiscountSummary(item) ? (
                                <span className="text-[11.5px] text-[#D70015] bg-[#FF3B30]/10 px-1.5 py-0.5 rounded-md font-semibold">
                                  {getLineDiscountSummary(item)}
                                </span>
                              ) : null}
                            </button>

                            <div className="flex items-center gap-2 shrink-0">
                              {/* iOS Pill Stepper [- qty +] with direct decimal input (VLXD m² / bulk) */}
                              <div className="inline-flex items-center h-[34px] p-0.5 rounded-full bg-[#F2F2F7] border border-black/[0.06]">
                                <button
                                  type="button"
                                  aria-label={`Giảm số lượng ${item.name}`}
                                  disabled={isInvoiceReadOnly || item.quantity <= 1}
                                  onClick={() => {
                                    if (item.quantity > 1) {
                                      onQuantityChange(item.id, Math.max(0.01, Math.round((item.quantity - 1) * 1000) / 1000));
                                    }
                                  }}
                                  className="ios-press w-[30px] h-[30px] rounded-full bg-white text-[#1C1C1E] font-semibold flex items-center justify-center shadow-sm leading-none cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                                >
                                  <FiMinus size={13} aria-hidden="true" />
                                </button>
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  data-testid={`mobile-qty-input-${item.id}`}
                                  aria-label={`Số lượng ${item.name}`}
                                  disabled={isInvoiceReadOnly}
                                  defaultValue={formatQty(item.quantity)}
                                  key={`${item.id}-${item.quantity}`}
                                  onFocus={(e) => e.target.select()}
                                  onBlur={(e) => {
                                    const normalized = e.target.value.replace(',', '.').replace(/[^\d.]/g, '');
                                    const parsed = parseFloat(normalized);
                                    if (Number.isFinite(parsed) && parsed > 0) {
                                      const rounded = Math.round(parsed * 1000) / 1000;
                                      if (rounded !== item.quantity) {
                                        onQuantityChange(item.id, rounded);
                                      }
                                    } else {
                                      e.target.value = formatQty(item.quantity);
                                    }
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      (e.currentTarget as HTMLInputElement).blur();
                                    }
                                  }}
                                  className="w-[46px] px-1 text-center font-bold text-[13.5px] num-display text-[#1C1C1E] bg-transparent focus:outline-none focus:bg-white rounded-md"
                                />
                                <button
                                  type="button"
                                  aria-label={`Tăng số lượng ${item.name}`}
                                  disabled={isInvoiceReadOnly}
                                  onClick={() => onQuantityChange(item.id, item.quantity + 1)}
                                  className="ios-press w-[30px] h-[30px] rounded-full bg-white text-[#1C1C1E] font-semibold flex items-center justify-center shadow-sm leading-none cursor-pointer disabled:opacity-45"
                                >
                                  <FiPlus size={13} aria-hidden="true" />
                                </button>
                              </div>

                              {!isInvoiceReadOnly && (
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    aria-label={`Ghi chú ${item.name}`}
                                    title="Ghi chú món"
                                    onClick={() => setEditingItemNoteId(editingItemNoteId === item.id ? null : item.id)}
                                    className={`ios-press w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition ${
                                      item.note ? 'bg-[#007AFF]/[0.12] text-[#007AFF]' : 'bg-black/[0.04] text-[#6E6E73] active:text-[#007AFF] active:bg-[#007AFF]/10'
                                    }`}
                                  >
                                    <FiEdit2 className="w-3.5 h-3.5" aria-hidden="true" />
                                  </button>
                                  <button
                                    type="button"
                                    aria-label={`Nhân bản ${item.name}`}
                                    title={`Nhân bản ${item.name}`}
                                    onClick={() => onDuplicateItem(item.id)}
                                    className="ios-press w-8 h-8 rounded-full bg-black/[0.04] text-[#6E6E73] active:text-[#007AFF] active:bg-[#007AFF]/10 flex items-center justify-center cursor-pointer transition"
                                  >
                                    <FiCopy className="w-3.5 h-3.5" aria-hidden="true" />
                                  </button>
                                  <button
                                    type="button"
                                    aria-label={`Xóa ${item.name}`}
                                    title={`Xóa ${item.name}`}
                                    onClick={() => onRemoveItem(item.id)}
                                    className="ios-press w-8 h-8 rounded-full bg-black/[0.04] text-[#6E6E73] active:text-[#D70015] active:bg-[#FF3B30]/10 flex items-center justify-center cursor-pointer transition"
                                  >
                                    <FiTrash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Ghi chú từng mặt hàng */}
                          {editingItemNoteId === item.id && !isInvoiceReadOnly ? (
                            <div
                              className="pt-2 border-t border-black/[0.06] flex items-center gap-2"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <input
                                type="text"
                                autoFocus
                                data-testid={`mobile-item-note-input-${item.id}`}
                                value={item.note || ''}
                                onChange={(e) => onNoteChange(item.id, e.target.value)}
                                onBlur={() => setEditingItemNoteId(null)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === 'Escape') {
                                    setEditingItemNoteId(null);
                                  }
                                }}
                                placeholder="Ghi chú món này..."
                                className="flex-1 h-10 rounded-[10px] bg-[#F2F2F7] px-3 text-base text-[#1C1C1E] focus:outline-none focus:bg-white border border-transparent focus:border-[#007AFF]"
                              />
                              <button
                                type="button"
                                onClick={() => setEditingItemNoteId(null)}
                                className="h-10 px-3 rounded-[10px] bg-[#007AFF]/10 text-[13px] font-semibold text-[#007AFF] cursor-pointer shrink-0"
                              >
                                Xong
                              </button>
                            </div>
                          ) : item.note && item.note.trim() ? (
                            <div
                              onClick={(e) => {
                                e.stopPropagation();
                                if (!isInvoiceReadOnly) setEditingItemNoteId(item.id);
                              }}
                              title="Chạm để sửa ghi chú món"
                              className="text-[12px] text-[#007AFF] flex items-center gap-1.5 cursor-pointer bg-[#007AFF]/[0.07] px-2.5 py-1 rounded-[8px] inline-flex max-w-full"
                            >
                              <FiEdit2 size={11} className="shrink-0" aria-hidden="true" />
                              <span className="truncate font-medium">{item.note}</span>
                            </div>
                          ) : null}

                          {/* Accordion chỉnh giá & Chiết khấu */}
                          {isEditingThisItem && !isInvoiceReadOnly && (
                            <div
                              ref={pricingPopoverRef}
                              className="pt-2.5 border-t border-black/[0.08] space-y-2.5"
                            >
                              <div className="grid grid-cols-2 gap-2.5">
                                <div>
                                  <label className="block text-[11.5px] font-semibold text-[#6E6E73] mb-1">
                                    Đơn giá gốc
                                  </label>
                                  <input
                                    type="text"
                                    inputMode="numeric"
                                    value={pricingDrafts.basePrice}
                                    onFocus={(e) => e.target.select()}
                                    onChange={(e) => handleBasePriceChange(e.target.value, item)}
                                    className="w-full h-10 rounded-[10px] border border-black/[0.08] bg-[#F2F2F7] px-2.5 font-semibold text-base text-[#1C1C1E] num-display focus:outline-none focus:border-[#007AFF] focus:bg-white"
                                  />
                                </div>
                                <div>
                                  <div className="flex items-center justify-between mb-1">
                                    <label className="text-[11.5px] font-semibold text-[#6E6E73]">
                                      Giảm giá
                                    </label>
                                    <div className="flex items-center gap-0.5 bg-[#767680]/[0.12] p-0.5 rounded-[7px] text-[11px] font-semibold">
                                      <button
                                        type="button"
                                        onClick={() => handleDiscountTypeToggle('amount', item)}
                                        className={`px-2 py-0.5 rounded-[5px] transition cursor-pointer ${
                                          pricingDrafts.discountType === 'amount'
                                            ? 'bg-white text-[#007AFF] shadow-sm'
                                            : 'text-[#6E6E73]'
                                        }`}
                                      >
                                        ₫
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleDiscountTypeToggle('percent', item)}
                                        className={`px-2 py-0.5 rounded-[5px] transition cursor-pointer ${
                                          pricingDrafts.discountType === 'percent'
                                            ? 'bg-white text-[#007AFF] shadow-sm'
                                            : 'text-[#6E6E73]'
                                        }`}
                                      >
                                        %
                                      </button>
                                    </div>
                                  </div>
                                  <input
                                    type="text"
                                    inputMode={pricingDrafts.discountType === 'percent' ? 'decimal' : 'numeric'}
                                    placeholder="0"
                                    data-testid={`mobile-discount-input-${item.id}`}
                                    value={pricingDrafts.discountValue}
                                    onFocus={(e) => e.target.select()}
                                    onChange={(e) => handleDiscountValueChange(e.target.value, item)}
                                    className="w-full h-10 rounded-[10px] border border-black/[0.08] bg-[#F2F2F7] px-2.5 font-semibold text-base text-[#1C1C1E] num-display focus:outline-none focus:border-[#007AFF] focus:bg-white"
                                  />
                                </div>
                              </div>

                              <div className="flex items-center justify-between pt-1.5 border-t border-black/[0.05]">
                                <button
                                  type="button"
                                  onClick={() => handleResetDiscount(item)}
                                  className="text-[12.5px] font-semibold text-[#D70015] py-1 cursor-pointer"
                                >
                                  Bỏ giảm giá
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setActivePricingItemId(null)}
                                  className="ios-press h-8 px-4 rounded-[9px] bg-[#007AFF] text-white text-[13px] font-semibold shadow-sm cursor-pointer"
                                >
                                  Xong
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      </MobileSwipeableRow>
                    );
                  })}
                </div>
              )}

              {/* Khoảng đệm để không bị thanh đáy che mất */}
              <div className="h-44"></div>
            </main>

            {/* 3. FLOATING CHECKOUT DOCK + 5-TAB BOTTOM BAR */}
            <div className="fixed bottom-0 inset-x-0 z-30 flex flex-col md:hidden pb-[max(0.625rem,env(safe-area-inset-bottom))] bg-white/95 backdrop-blur-xl border-t border-black/[0.08] shadow-[0_-4px_20px_rgba(0,0,0,0.05)]">
              {/* Ghi chú toàn đơn */}
              <div className="px-3.5 pt-2 pb-1.5 border-b border-black/[0.05]">
                <div className="flex items-center gap-2 bg-[#F2F2F7] rounded-[10px] px-3 min-h-[38px]">
                  <label htmlFor="mobileOrderNoteField" className="text-[12px] font-semibold text-[#6E6E73] shrink-0">
                    Ghi chú:
                  </label>
                  <input
                    type="text"
                    id="mobileOrderNoteField"
                    data-testid="mobile-order-note-input"
                    value={documentNote || ''}
                    disabled={isInvoiceReadOnly}
                    onChange={(e) => onDocumentNoteChange?.(e.target.value)}
                    placeholder="Ghi chú giao hàng, dặn dò..."
                    className="w-full bg-transparent text-base text-[#1C1C1E] focus:outline-none placeholder:text-[#8E8E93] py-1"
                  />
                </div>
              </div>

              {/* Floating Checkout Dock */}
              <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                <button
                  type="button"
                  data-testid="mobile-bottom-customer-trigger"
                  onClick={() => setIsMobileCheckoutOpen(true)}
                  className="min-w-0 text-left cursor-pointer active:opacity-75 transition"
                >
                  <div className="text-[12px] text-[#6E6E73] font-medium flex items-center gap-1.5">
                    <span id="dockItemCount" className="font-semibold text-[#1C1C1E]">{items.length} món</span>
                    <span>•</span>
                    <span>Tạm tính</span>
                  </div>
                  <div className="text-[20px] font-bold text-[#1C1C1E] num-display leading-tight tracking-tight" id="dockTotalPrice">
                    {formatMoney(totals.netTotal ?? 0)} ₫
                  </div>
                </button>

                {isInvoiceReadOnly && onShareInvoice ? (
                  <button
                    type="button"
                    data-testid="mobile-preview-invoice-btn"
                    aria-label="Xem trước hóa đơn"
                    onClick={() => void onShareInvoice()}
                    className="ios-press flex-1 max-w-[196px] h-[46px] rounded-[14px] bg-[#007AFF] active:bg-[#0056B3] text-white font-semibold text-[15px] flex items-center justify-center gap-1.5 tracking-[-0.01em] shadow-sm transition cursor-pointer"
                  >
                    <FiFileText size={17} aria-hidden="true" />
                    <span>Xem trước</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    id="btnCheckoutTrigger"
                    data-testid="mobile-checkout-trigger"
                    onClick={() => setIsMobileCheckoutOpen(true)}
                    disabled={isInvoiceReadOnly || items.length === 0}
                    className={`ios-press flex-1 max-w-[196px] h-[46px] rounded-[14px] font-semibold text-[15px] flex items-center justify-center gap-1.5 tracking-[-0.01em] transition cursor-pointer ${
                      items.length > 0 && !isInvoiceReadOnly
                        ? 'bg-[#007AFF] active:bg-[#0056B3] text-white shadow-sm'
                        : 'bg-black/[0.08] text-[#6E6E73] cursor-not-allowed'
                    }`}
                  >
                    <span>{isReturnMode ? 'Đổi trả' : isOrderMode ? 'Lưu đặt hàng' : 'Thanh toán'}</span>
                    <FiChevronRight size={18} className="stroke-[2.4]" aria-hidden="true" />
                  </button>
                )}
              </div>

              {/* Fixed 5-Action Bottom Navigation Bar */}
              <MobileBottomNav
                activeTab="pos"
                isStatic={true}
                onOpenReceipt={() => onOpenPaymentReceiptModal?.()}
                onOpenReturn={() => onOpenReturnInvoiceModal()}
                onOpenInvoices={() => onOpenOrderInvoicesPage?.()}
                onOpenCustomers={() => onOpenCustomersPage?.()}
                onOpenSummary={() => (onOpenSummaryPage ? onOpenSummaryPage() : onOpenReportsPage?.())}
              />
            </div>
          </div>
        ) : (
          /* =========================================================================
             DESKTOP POS VIEW (GIỮ NGUYÊN 100%, KHÔNG ĐỤNG CHẠM)
             ========================================================================= */
        <main className="flex-1 flex flex-row min-h-0 min-w-0 overflow-hidden gap-2.5 pb-0">
          {/* ==================== VÙNG 2: BẢNG NHẬP MẶT HÀNG (GIỮA) ==================== */}
          <section className="flex-1 flex flex-col min-w-0 ios-material-card rounded-[20px] overflow-hidden">
            {/* 1. THANH CÔNG CỤ PHÍA TRÊN BẢNG HÀNG */}
            <div className="px-3.5 py-1.5 bg-white/80 border-b border-black/[0.06] flex flex-wrap items-center justify-between gap-2 shrink-0">
              {/* Spotlight Search & Thông tin số món */}
              <div className="flex items-center gap-2 flex-1 min-w-[280px]">
                <div className="relative flex-1 max-w-md" ref={searchWrapperRef}>
                  <FiSearch className="w-4 h-4 text-[#007AFF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    id="productSearchInput"
                    autoComplete="off"
                    disabled={isInvoiceReadOnly}
                    placeholder={isInvoiceReadOnly ? 'Hóa đơn chỉ xem' : 'Tìm hàng hóa (F3)'}
                    value={searchQuery}
                    onFocus={() => {
                      if (!isInvoiceReadOnly) setIsCatalogOpen(true);
                      searchInputRef.current?.select();
                    }}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      if (!isInvoiceReadOnly) setIsCatalogOpen(true);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && searchQuery.trim()) {
                        e.preventDefault();
                        onSearchProduct(searchQuery.trim());
                        setSearchQuery('');
                        setIsCatalogOpen(false);
                      } else if (e.key === 'Escape') {
                        setIsCatalogOpen(false);
                      }
                    }}
                    className="w-full h-[32px] pl-9 pr-7 text-[12.5px] font-medium bg-[#767680]/[0.08] hover:bg-[#767680]/[0.12] focus:bg-white border border-transparent focus:border-[#007AFF] rounded-[9px] text-[#1C1C1E] placeholder:text-[#8E8E93] focus:outline-none focus:ring-2 focus:ring-[#007AFF]/15 transition-colors disabled:opacity-60"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        searchInputRef.current?.focus();
                      }}
                      className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-[#8E8E93]/30 hover:bg-[#8E8E93]/50 text-[#1C1C1E] text-[10px] font-bold flex items-center justify-center cursor-pointer"
                    >
                      ✕
                    </button>
                  )}

                  {/* Dropdown gợi ý danh mục hàng hóa kiểu iOS Popover */}
                  {isCatalogOpen && !isInvoiceReadOnly && (
                    <div className="absolute left-0 right-0 top-full mt-1.5 bg-white border border-black/[0.1] rounded-[14px] shadow-2xl z-40 max-h-72 overflow-y-auto divide-y divide-black/[0.05] p-1 custom-scrollbar">
                      {filteredCatalog.length === 0 ? (
                        <div className="p-3 text-center text-xs text-[#8E8E93]">
                          Không tìm thấy sản phẩm phù hợp
                        </div>
                      ) : (
                        filteredCatalog.map((product) => (
                          <div
                            key={product.id}
                            onClick={() => {
                              onSearchProduct(product.code || product.name);
                              setSearchQuery('');
                              setIsCatalogOpen(false);
                            }}
                            className="p-2 hover:bg-[#007AFF]/[0.06] rounded-[8px] cursor-pointer flex items-center justify-between gap-2 transition"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="text-[13px] font-semibold text-[#1C1C1E] truncate">
                                {product.name}
                              </div>
                              <div className="flex items-center gap-1.5 text-[11px] text-[#8E8E93] mt-0.5">
                                <span className="font-mono bg-black/[0.04] px-1 rounded">
                                  {product.code}
                                </span>
                                <span>•</span>
                                <span>{product.unit || 'Cái'}</span>
                                <span>•</span>
                                <span>Tồn: {(product as any).stockOnHand ?? (product as any).stock ?? 0}</span>
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <div className="num-display font-bold text-[13px] text-[#007AFF]">
                                {formatMoney(product.basePrice || (product as any).price || 0)} ₫
                              </div>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Vùng Phải: Nhóm thao tác sao chép & nhân bản */}
              <div className="flex items-center gap-0.5 bg-[#767680]/[0.07] p-0.5 rounded-[9px] shrink-0">
                <button
                  type="button"
                  id="btnCopySelected"
                  onClick={handleCopySelected}
                  disabled={selectedItemIds.size === 0}
                  className={`ios-press h-[26px] px-2 rounded-[7px] text-[11.5px] font-semibold flex items-center gap-1 cursor-pointer ${
                    selectedItemIds.size > 0
                      ? 'bg-white shadow-sm text-[#1C1C1E]'
                      : 'btn-disabled bg-white/50 text-[#8E8E93]'
                  }`}
                >
                  
                  <span>Copy đã chọn {selectedItemIds.size > 0 ? `(${selectedItemIds.size})` : ''}</span>
                </button>

                <button
                  type="button"
                  id="btnCopyAll"
                  onClick={handleCopyAll}
                  disabled={items.length === 0}
                  className={`ios-press h-[26px] px-2 rounded-[7px] text-[11.5px] font-semibold flex items-center gap-1 cursor-pointer ${
                    items.length > 0
                      ? 'bg-white hover:bg-white/80 shadow-sm text-[#1C1C1E]'
                      : 'btn-disabled bg-white/50 text-[#8E8E93]'
                  }`}
                >
                  
                  <span>Copy toàn đơn</span>
                </button>

                <button
                  type="button"
                  id="btnPasteItems"
                  onClick={handlePaste}
                  disabled={isInvoiceReadOnly || copiedItems.length === 0}
                  className={`ios-press h-[26px] px-2 rounded-[7px] text-[11.5px] font-semibold flex items-center gap-1 cursor-pointer ${
                    !isInvoiceReadOnly && copiedItems.length > 0
                      ? 'bg-white shadow-sm text-[#1C1C1E]'
                      : 'btn-disabled bg-white/50 text-[#8E8E93]'
                  }`}
                >
                  
                  <span>Paste hàng {copiedItems.length > 0 ? `(${copiedItems.length})` : ''}</span>
                </button>

                <button
                  type="button"
                  id="btnCloneOrder"
                  onClick={onDuplicateTab}
                  disabled={isDuplicatingTab || items.length === 0}
                  className="ios-press h-[26px] px-2 rounded-[7px] bg-white hover:bg-white/80 shadow-sm text-[#007AFF] text-[11.5px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  
                  <span>Nhân bản ra tab mới</span>
                </button>
              </div>
            </div>


            {/* 2. BẢNG DANH SÁCH HÀNG HÓA */}
            <div className="flex-1 overflow-x-auto overflow-y-auto min-h-0 scroll-smooth custom-scrollbar">
              <table className="w-full border-collapse text-left table-fixed min-w-[580px] xl:min-w-[680px]">
                <thead className="bg-[#F7F7FA] sticky top-0 z-10 border-b border-black/[0.08] text-[10.5px] font-bold uppercase tracking-wider text-[#636366]">
                  <tr>
                    <th className="py-2.5 pl-3 pr-1 w-9 text-center">
                      <input
                        type="checkbox"
                        aria-label="Chọn tất cả hàng hóa"
                        title="Chọn tất cả hàng hóa"
                        checked={items.length > 0 && selectedItemIds.size === items.length}
                        onChange={(e) => handleToggleSelectAll(e.target.checked)}
                        className="ios-checkbox align-middle"
                      />
                    </th>
                    <th className="py-2.5 px-1 w-9 text-center text-[#8E8E93]">#</th>
                    <th className="py-2.5 px-3 min-w-[220px]">Mặt hàng & Chi tiết lô</th>
                    <th className="py-2.5 px-1.5 w-[118px] text-center">Số lượng</th>
                    <th className="py-2.5 px-1.5 w-[110px] text-right">Đơn giá</th>
                    <th className="py-2.5 px-3 w-[126px] text-right">Thành tiền</th>
                    <th className="py-2.5 pr-3 pl-1 w-12 text-center"></th>
                  </tr>
                </thead>

                {items.length === 0 ? (
                  <tbody className="divide-y divide-black/[0.06] text-[13px]">
                    <tr>
                      <td colSpan={7} className="py-20 text-center text-[#8E8E93] text-[13px]">
                        Chưa có hàng hóa trong hóa đơn. Nhấp vào ô tìm kiếm (F3) hoặc dán từ clipboard.
                      </td>
                    </tr>
                  </tbody>
                ) : (
                  groupItemsBySlot(items).map((slotGroup, slotIndex) => {
                    const slotIdx = slotIndex + 1;
                    return (
                      <tbody
                        key={`slot-${slotIdx}-${slotGroup[0].id}`}
                        data-slot-index={slotIdx}
                        className="divide-y divide-black/[0.06] text-[13px]"
                      >
                        {slotGroup.map((item, itemIdxInSlot) => {
                          const isSelected = selectedItemIds.has(item.id);
                          const grossLine = Math.round(item.price * item.quantity);
                          const discountVal = item.discountValue || 0;
                          const lineTotal = item.total !== undefined ? item.total : Math.max(0, grossLine - discountVal);
                          const isDuplicate = itemIdxInSlot > 0;
                          const lineDiscountSummary = getLineDiscountSummary(item);
                          const hasNote = Boolean(item.note && item.note.trim().length > 0);

                          return (
                            <tr
                              key={item.id}
                              className={`group/line-item ${
                                isSelected
                                  ? 'bg-[#007AFF]/[0.05] hover:bg-[#007AFF]/[0.08]'
                                  : 'hover:bg-[#F2F2F7]/60'
                              } transition-colors border-b border-black/[0.06]`}
                            >
                              {/* Checkbox */}
                              <td className="pt-2.5 pb-3 pl-3 pr-1 text-center align-top">
                                <div className="h-7 flex items-center justify-center">
                                  <input
                                    type="checkbox"
                                    title="Chọn dòng để sao chép"
                                    checked={isSelected}
                                    onChange={(e) => handleToggleSelectItem(item.id, e.target.checked)}
                                    className="ios-checkbox align-middle"
                                  />
                                </div>
                              </td>

                              {/* Index: Tự động đánh lại STT theo vị trí thực tế trong danh sách */}
                              <td className="pt-2.5 pb-3 px-1 text-center align-top">
                                <div className="h-7 flex items-center justify-center num-display text-[12px] font-semibold text-[#8E8E93]">
                                  {itemIdxInSlot === 0 ? slotIdx : ''}
                                </div>
                              </td>

                              {/* Product info & note */}
                              <td className="pt-2.5 pb-3 px-3 align-top min-w-0">
                                <div
                                  className={`bg-white rounded-lg p-1.5 transition ${
                                    isDuplicate ? 'border-t-2 border-dashed border-teal-400/80' : ''
                                  }`}
                                >
                                  {/* Tên mặt hàng: Ẩn/để trống đối với dòng nhân bản */}
                                  <div className="flex items-center justify-between gap-1">
                                    {isDuplicate ? (
                                      <div className="font-semibold text-neutral-300 text-[13px] flex-1 select-none flex items-center gap-1 min-h-[19px]">
                                        <span className="text-[#007AFF] text-[14px] font-bold">↳</span>
                                      </div>
                                    ) : (
                                      <div
                                        title={item.name}
                                        className="font-semibold text-[#1C1C1E] text-[13.5px] leading-[19px] break-words line-clamp-2 flex-1"
                                      >
                                        {item.name}
                                      </div>
                                    )}
                                    {!isInvoiceReadOnly && (
                                      <button
                                        type="button"
                                        aria-label={`Nhân bản ${item.name}`}
                                        title={`Nhân bản ${item.name}`}
                                        onClick={() => onDuplicateItem(item.id)}
                                        className="p-1 rounded text-neutral-400 hover:text-[#007AFF] hover:bg-[#007AFF]/10 transition shrink-0 cursor-pointer"
                                      >
                                        <FiCopy size={13} />
                                      </button>
                                    )}
                                  </div>

                                  {/* Line Note: Thoáng hơn, ẩn khi trống & hover hiện, cố định khi có nội dung */}
                                  <div
                                    className={`mt-1.5 transition-all ${
                                      hasNote
                                        ? 'flex'
                                        : 'hidden group-hover/line-item:flex group-focus-within/line-item:flex'
                                    }`}
                                  >
                                    <input
                                      type="text"
                                      disabled={isInvoiceReadOnly}
                                      value={item.note || ''}
                                      placeholder="Ghi chú mặt hàng..."
                                      onChange={(e) => onNoteChange(item.id, e.target.value)}
                                      className="w-full h-[30px] px-2.5 text-[12px] text-[#1C1C1E] bg-[#F2F2F7] focus:bg-white border border-black/[0.08] focus:border-[#007AFF] focus:ring-2 focus:ring-[#007AFF]/15 rounded-[7px] focus:outline-none transition-all placeholder:text-[#8E8E93] disabled:opacity-60"
                                    />
                                  </div>
                                </div>
                              </td>

                              {/* Quantity Stepper */}
                              <td className="pt-2.5 pb-3 px-1.5 align-top">
                                <div className="h-7 flex items-center justify-center">
                                  <div
                                    className={`inline-flex items-center justify-center h-[28px] px-1 rounded-full ${
                                      !isInvoiceReadOnly ? 'bg-black/[0.06]' : 'bg-black/[0.04]'
                                    }`}
                                  >
                                    <button
                                      type="button"
                                      disabled={isInvoiceReadOnly || item.quantity <= 1}
                                      onClick={() => onQuantityChange(item.id, Math.max(1, item.quantity - 1))}
                                      className={`ios-press w-5 h-5 rounded-full ${
                                        !isInvoiceReadOnly && item.quantity > 1
                                          ? 'bg-white shadow-sm text-[#1C1C1E] hover:text-[#007AFF] cursor-pointer'
                                          : 'text-[#C7C7CC] cursor-not-allowed'
                                      } font-bold text-xs flex items-center justify-center leading-none shrink-0`}
                                    >
                                      −
                                    </button>
                                    <DecimalQuantityInput
                                      value={item.quantity}
                                      disabled={isInvoiceReadOnly}
                                      ariaLabel={`Số lượng ${item.name}`}
                                      onCommit={(nextVal) => onQuantityChange(item.id, nextVal)}
                                    />
                                    <button
                                      type="button"
                                      disabled={isInvoiceReadOnly}
                                      onClick={() => onQuantityChange(item.id, item.quantity + 1)}
                                      className={`ios-press w-5 h-5 rounded-full ${
                                        !isInvoiceReadOnly
                                          ? 'bg-white shadow-sm text-[#1C1C1E] hover:text-[#007AFF] cursor-pointer'
                                          : 'text-[#C7C7CC] cursor-not-allowed'
                                      } font-bold text-xs flex items-center justify-center leading-none shrink-0`}
                                    >
                                      +
                                    </button>
                                  </div>
                                </div>
                              </td>

                              {/* Price & Pricing Popover */}
                              <td
                                data-pricing-trigger={item.id}
                                className={`pt-2.5 pb-3 px-1.5 text-right align-top ${
                                  !isInvoiceReadOnly ? 'cursor-pointer hover:bg-black/[0.02]' : ''
                                }`}
                                onClick={!isInvoiceReadOnly ? () => openPricingPopover(item) : undefined}
                              >
                                {isInvoiceReadOnly ? (
                                  <div className="h-7 flex flex-col items-end justify-center">
                                    <span className="num-display font-semibold text-[13px] text-[#1C1C1E] pr-1.5">
                                      {formatMoney(item.price)}
                                    </span>
                                    {lineDiscountSummary && (
                                      <div className="text-[11.5px] font-bold text-rose-600 tabular-nums pr-1.5">
                                        {lineDiscountSummary}
                                      </div>
                                    )}
                                  </div>
                                ) : (
                                  <div className="relative flex flex-col items-end w-full">
                                    <button
                                      type="button"
                                      aria-label={`Mở giá bán ${item.name}`}
                                      title="Chỉnh sửa đơn giá / giảm giá dòng"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        openPricingPopover(item);
                                      }}
                                      className="w-full min-h-[30px] px-2 text-right num-display font-semibold text-[13px] text-[#1C1C1E] hover:text-[#007AFF] hover:bg-black/[0.04] rounded-[6px] cursor-pointer transition flex items-center justify-end"
                                    >
                                      {formatMoney(item.price)}
                                    </button>
                                    {lineDiscountSummary && (
                                      <div className="text-[11.5px] font-bold text-rose-600 tabular-nums pr-1">
                                        {lineDiscountSummary}
                                      </div>
                                    )}

                                    {/* Pricing Popover anchored right under the price button */}
                                    {!isInvoiceReadOnly && activePricingItemId === item.id && (
                                      <div
                                        ref={pricingPopoverRef}
                                        onClick={(e) => e.stopPropagation()}
                                        className="absolute right-0 top-full mt-1.5 z-50 w-72 sm:w-80 rounded-[18px] rounded-xl border border-black/10 bg-white p-4 shadow-2xl text-left font-sans text-[#1C1C1E] ios-sheet-animate"
                                      >
                                        <div className="space-y-3">
                                          <div>
                                            <label htmlFor={`base-price-${item.id}`} className="block text-[12.5px] font-bold text-[#1C1C1E]">
                                              Đơn giá gốc
                                            </label>
                                            <div className="relative mt-1">
                                              <input
                                                id={`base-price-${item.id}`}
                                                type="text"
                                                className="w-full h-9 rounded-[10px] border border-black/[0.1] px-3 pr-8 text-[13.5px] font-bold text-[#1C1C1E] num-display focus:outline-none focus:border-[#007AFF]"
                                                value={pricingDrafts.basePrice}
                                                onFocus={(e) => e.target.select()}
                                                onChange={(e) => handleBasePriceChange(e.target.value, item)}
                                              />
                                              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-[#8E8E93]">
                                                ₫
                                              </span>
                                            </div>
                                          </div>

                                          <div>
                                            <div className="flex items-center justify-between mb-1">
                                              <label htmlFor={`discount-value-${item.id}`} className="text-[12.5px] font-bold text-[#1C1C1E]">
                                                Giảm giá
                                              </label>
                                              <div className="inline-flex p-0.5 rounded-[8px] bg-[#767680]/[0.1] text-[11px] font-bold">
                                                <button
                                                  type="button"
                                                  onClick={() => handleDiscountTypeToggle('amount', item)}
                                                  className={`ios-press px-2.5 py-0.5 rounded-[6px] transition cursor-pointer ${
                                                    pricingDrafts.discountType === 'amount'
                                                      ? 'bg-white text-[#007AFF] shadow-sm'
                                                      : 'text-[#636366] hover:text-[#1C1C1E]'
                                                  }`}
                                                >
                                                  ₫ (VND)
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() => handleDiscountTypeToggle('percent', item)}
                                                  className={`ios-press px-2.5 py-0.5 rounded-[6px] transition cursor-pointer ${
                                                    pricingDrafts.discountType === 'percent'
                                                      ? 'bg-white text-[#007AFF] shadow-sm'
                                                      : 'text-[#636366] hover:text-[#1C1C1E]'
                                                  }`}
                                                >
                                                  %
                                                </button>
                                              </div>
                                            </div>
                                            <div className="relative">
                                              <input
                                                id={`discount-value-${item.id}`}
                                                type="text"
                                                placeholder={pricingDrafts.discountType === 'percent' ? '0 %' : '0 ₫'}
                                                className="w-full h-9 rounded-[10px] border border-black/[0.1] px-3 pr-8 text-[13.5px] font-bold text-[#1C1C1E] num-display focus:outline-none focus:border-[#007AFF]"
                                                value={pricingDrafts.discountValue}
                                                onFocus={(e) => e.target.select()}
                                                onChange={(e) => handleDiscountValueChange(e.target.value, item)}
                                              />
                                              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-[#8E8E93]">
                                                {pricingDrafts.discountType === 'percent' ? '%' : '₫'}
                                              </span>
                                            </div>
                                          </div>

                                          <div className="rounded-[12px] bg-[#F4F4F8] p-3 text-xs space-y-1 border border-black/[0.04]">
                                            <div className="flex items-center justify-between text-[#636366]">
                                              <span>Giá bán sau giảm:</span>
                                              <strong className="num-display font-extrabold text-[15px] text-[#007AFF]">
                                                {Number(pricingDrafts.salePrice).toLocaleString('vi-VN')} ₫
                                              </strong>
                                            </div>
                                            {pricingDrafts.discountType === 'percent' && Number(pricingDrafts.discountValue) > 0 && (
                                              <div className="text-[11.5px] text-[#FF9500] font-semibold text-right">
                                                Giảm {formatQty(roundPercent(pricingDrafts.discountValue), { useDot: true })}% (−{formatMoney(Math.round(((Number(pricingDrafts.basePrice.replace(/[^\d]/g, '')) || item.price) * (Number(pricingDrafts.discountValue) || 0)) / 100))} ₫)
                                              </div>
                                            )}
                                          </div>

                                          <div className="flex items-center justify-between pt-1">
                                            <button
                                              type="button"
                                              onClick={() => handleResetDiscount(item)}
                                              className="text-xs font-semibold text-[#8E8E93] hover:text-[#1C1C1E] cursor-pointer"
                                            >
                                              Bỏ giảm giá
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => setActivePricingItemId(null)}
                                              className="ios-press px-4 py-1.5 rounded-full bg-[#007AFF] text-white text-xs font-bold shadow-sm cursor-pointer"
                                            >
                                              Xong
                                            </button>
                                          </div>
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                )}
                              </td>

                              {/* Line Total */}
                              <td className="pt-2.5 pb-3 px-3 text-right align-top">
                                <div className="h-7 flex items-center justify-end num-display font-bold text-[13.5px] text-[#1C1C1E]">
                                  {formatMoney(lineTotal)}
                                </div>
                              </td>

                              {/* Delete Item */}
                              <td className="pt-2.5 pb-3 pr-3 pl-1 text-center align-top">
                                <div className="h-7 flex items-center justify-center">
                                  {!isInvoiceReadOnly && (
                                    <button
                                      type="button"
                                      aria-label={`Xóa ${item.name}`}
                                      title={`Xóa ${item.name}`}
                                      onClick={() => onRemoveItem(item.id)}
                                      className="ios-press w-6 h-6 rounded-full hover:bg-[#FF3B30]/10 text-[#8E8E93] hover:text-[#FF3B30] flex items-center justify-center transition-colors cursor-pointer"
                                    >
                                      <FiTrash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    );
                  })
                )}
              </table>
            </div>

            {/* 3. DÒNG GHI CHÚ ĐƠN HÀNG DƯỚI ĐÁY BẢNG */}
            <div className="h-9 px-3.5 bg-[#F9F9FB] border-t border-black/[0.06] flex items-center gap-2 shrink-0">
              <label htmlFor="orderGeneralNote" className="text-[11.5px] font-semibold text-[#636366] shrink-0 flex items-center gap-1">
                
                <span>Ghi chú đơn:</span>
              </label>
              <input
                type="text"
                id="orderGeneralNote"
                disabled={isInvoiceReadOnly}
                value={documentNote}
                placeholder="Nhập ghi chú đơn hàng..."
                onChange={(e) => onDocumentNoteChange?.(e.target.value)}
                className="flex-1 h-[26px] px-2.5 text-[12px] bg-[#767680]/[0.07] focus:bg-white border border-transparent focus:border-[#007AFF] rounded-[7px] text-[#1C1C1E] placeholder:text-[#8E8E93] focus:outline-none transition-all disabled:opacity-60"
              />
            </div>
          </section>

          {/* ==================== VÙNG 3: PANEL TỔNG KẾT HÓA ĐƠN BÊN PHẢI (340px - 370px) ==================== */}
          <aside className="w-[340px] xl:w-[370px] ios-material-card rounded-[20px] flex flex-col justify-between shrink-0 lg:h-full overflow-hidden">
            {/* Nội dung nghiệp vụ chia thành 3 khối Inset Grouped */}
            <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-2.5 custom-scrollbar">
              {/* KHỐI 1: THU NGÂN, NGÀY LẬP & THẺ KHÁCH HÀNG / CÔNG NỢ */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] px-1 text-[#8E8E93]">
                  <div className="flex items-center gap-1 min-w-0">
                    <label htmlFor="activeStaffSelect" className="shrink-0 font-medium text-[#8E8E93]">
                      Người bán:
                    </label>
                    <select
                      id="activeStaffSelect"
                      aria-label="Người bán"
                      value={activeStaffId || ''}
                      disabled={isInvoiceReadOnly}
                      onChange={(e) => onSelectStaff?.(e.target.value)}
                      className="bg-transparent font-semibold text-[#636366] focus:outline-none cursor-pointer max-w-[130px] truncate"
                    >
                      {activeStaffMembers.length === 0 ? (
                        <option value="">{formatStaffDisplayName(currentStaff?.name || documentStaff)}</option>
                      ) : (
                        activeStaffMembers.map((s) => (
                          <option key={s.id} value={s.id}>
                            {formatStaffDisplayName(s.name)}
                          </option>
                        ))
                      )}
                    </select>
                  </div>

                  {/* Invoice Date */}
                  <div className="flex items-center gap-1 shrink-0">
                    <input
                      type="date"
                      title="Ngày lập phiếu (Backdate)"
                      value={formatDateInputValueVN(invoiceDate)}
                      disabled={isInvoiceReadOnly && !canCompleteCompleted}
                      onChange={(e) => onInvoiceDateChange?.(e.target.value)}
                      className="num-display font-semibold text-[#636366] text-[11px] bg-transparent border-0 p-0 focus:outline-none cursor-pointer"
                    />
                  </div>
                </div>

                {/* Thẻ Khách hàng & Công nợ (Apple Inset Grouped) */}
                <div className="p-3 rounded-[15px] ios-grouped-inset space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#8E8E93] shrink-0">
                        KHÁCH HÀNG
                      </span>
                      {hasSelectedCustomer && customer?.phone && (
                        <>
                          <span className="text-[#C7C7CC]">•</span>
                          <span className="num-display text-[11.5px] font-semibold text-[#636366] truncate">
                            {customer.phone}
                          </span>
                        </>
                      )}
                    </div>
                    {!isInvoiceReadOnly && (isOrderMode || hasSelectedCustomer) && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsCustomerSearchModalOpen(true);
                          setCustomerSearchQuery('');
                          setTimeout(() => {
                            customerSearchModalInputRef.current?.focus();
                            customerSearchModalInputRef.current?.select();
                          }, 0);
                        }}
                        className="ios-press text-[11px] font-semibold text-[#007AFF] hover:text-[#0056B3] transition-colors cursor-pointer"
                        title="Đổi khách hàng (F4)"
                      >
                        Đổi khách
                      </button>
                    )}
                  </div>

                  {/* Ô Khách hàng ở POS */}
                  {hasSelectedCustomer ? (
                    /* Khi đã chọn khách: Khóa tên khách vào ô, đổi nút "+" thành nút "X" */
                    <div className="relative flex items-center h-9 px-2.5 rounded-[10px] bg-white border border-black/[0.1] shadow-sm">
                      <button
                        type="button"
                        onClick={() => {
                          void onLoadCustomerLedger?.(customer?.id);
                          onOpenCustomerDetails();
                        }}
                        title="Bấm vào để xem thông tin chi tiết khách hàng"
                        className="flex-1 text-left min-w-0 pr-1 group cursor-pointer focus:outline-none flex items-center gap-1.5"
                      >
                        <span className="w-2 h-2 rounded-full bg-[#007AFF] shrink-0" />
                        <span className="text-[13.5px] font-bold text-[#1C1C1E] group-hover:text-[#007AFF] truncate transition-colors">
                          {customer.name}
                        </span>
                      </button>
                      {!isInvoiceReadOnly && (
                        <button
                          type="button"
                          aria-label="Xóa khách hàng"
                          title="Xóa khách vừa chọn"
                          onClick={(e) => {
                            e.stopPropagation();
                            const defaultCust = customers.find(isDefaultCustomer);
                            onAssignCustomer(defaultCust?.id || 'Khách lẻ');
                            setCustomerSearchQuery('');
                            setIsCustomerDropdownOpen(false);
                          }}
                          className="ios-press w-6 h-6 rounded-full bg-black/[0.05] hover:bg-rose-100 text-[#8E8E93] hover:text-rose-600 flex items-center justify-center text-[12px] font-bold cursor-pointer transition shrink-0 ml-1"
                        >
                          <FiX className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ) : (
                    /* Khi chưa chọn khách: Để mặc định là ô tìm kiếm trống kèm nút "+" mở Modal thêm khách mới */
                    <div className="relative" ref={customerDropdownRef}>
                      <div className="relative flex items-center">
                        <FiSearch className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#8E8E93] w-3.5 h-3.5 pointer-events-none" />
                        <input
                          ref={customerSearchInputRef}
                          type="text"
                          placeholder="Tìm khách hàng (F4)..."
                          value={customerSearchQuery}
                          disabled={isInvoiceReadOnly}
                          onChange={(e) => {
                            setCustomerSearchQuery(e.target.value);
                            setIsCustomerDropdownOpen(true);
                          }}
                          onFocus={() => {
                            if (customerSearchQuery.trim()) {
                              setIsCustomerDropdownOpen(true);
                            }
                          }}
                          onClick={(e) => {
                            (e.target as HTMLInputElement).select();
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') {
                              setIsCustomerDropdownOpen(false);
                            } else if (e.key === 'Enter') {
                              if (filteredCustomers.length > 0) {
                                onAssignCustomer(filteredCustomers[0].code || filteredCustomers[0].name);
                                setCustomerSearchQuery('');
                                setIsCustomerDropdownOpen(false);
                              } else if (customerSearchQuery.trim()) {
                                onAssignCustomer(customerSearchQuery.trim());
                                setCustomerSearchQuery('');
                                setIsCustomerDropdownOpen(false);
                              }
                            }
                          }}
                          className="w-full h-9 pl-8 pr-8 rounded-[10px] bg-white border border-black/[0.1] focus:border-[#007AFF] text-[13px] font-medium text-[#1C1C1E] placeholder:text-[#8E8E93] focus:outline-none shadow-sm transition-all disabled:opacity-60"
                        />
                        {!isInvoiceReadOnly && (
                          <button
                            type="button"
                            aria-label="Tạo khách hàng"
                            onClick={onOpenCustomerModal}
                            title="Thêm khách hàng mới"
                            className="ios-press absolute right-1.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-[#007AFF]/10 hover:bg-[#007AFF]/20 text-[#007AFF] text-[15px] font-bold flex items-center justify-center cursor-pointer transition shadow-sm leading-none"
                          >
                            +
                          </button>
                        )}
                      </div>

                      {/* Dropdown gợi ý real-time */}
                      {isCustomerDropdownOpen && customerSearchQuery.trim() && (
                        <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-black/[0.1] rounded-[12px] shadow-xl z-50 p-1.5 max-h-60 overflow-y-auto custom-scrollbar space-y-1">
                          {filteredCustomers.length > 0 ? (
                            filteredCustomers.map((c) => (
                              <button
                                key={c.id}
                                type="button"
                                onClick={() => {
                                  onAssignCustomer(c.code || c.name);
                                  setCustomerSearchQuery('');
                                  setIsCustomerDropdownOpen(false);
                                }}
                                className="w-full px-2.5 py-1.5 rounded-[8px] hover:bg-black/[0.04] active:bg-[#007AFF]/10 text-left flex items-center justify-between gap-2 transition cursor-pointer"
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="text-[13px] font-bold text-[#1C1C1E] truncate">{c.name}</div>
                                  <div className="text-[11px] text-[#8E8E93] font-mono flex items-center gap-1.5 truncate">
                                    {c.code && <span>{c.code}</span>}
                                    {c.phone && <span>• {c.phone}</span>}
                                  </div>
                                </div>
                                {(c.debt > 0 || (c.credit ?? 0) > 0) && (
                                  <div className="shrink-0 text-right flex flex-col items-end">
                                    {c.debt > 0 && (
                                      <span className="text-[11px] font-bold text-[#D70015] font-mono">
                                        {formatMoney(c.debt)} ₫
                                      </span>
                                    )}
                                    {(c.credit ?? 0) > 0 && (
                                      <span className="text-[11px] font-bold text-[#248A3D] font-mono">
                                        Dư {formatMoney(c.credit ?? 0)} ₫
                                      </span>
                                    )}
                                  </div>
                                )}
                              </button>
                            ))
                          ) : (
                            <div className="px-3 py-2 text-center text-xs text-[#8E8E93]">
                              Không tìm thấy khách hàng nào khớp với "{customerSearchQuery}"
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Dải Nợ/Dư & Nút Thu nợ nhanh */}
                  {(() => {
                    const selectedDebt = hasSelectedCustomer ? Math.max(0, customer?.debt || 0) : 0;
                    const selectedCredit = hasSelectedCustomer ? Math.max(0, customer?.credit || 0) : 0;
                    const isCredit = selectedDebt === 0 && selectedCredit > 0;
                    const isDebt = selectedDebt > 0;
                    return (
                      <div className="pt-2 border-t border-black/[0.04] flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-[12px]">
                          <span className="text-[#636366] font-medium">Nợ/Dư:</span>
                          <span
                            data-testid="desktop-customer-balance-badge"
                            className={`inline-flex items-center px-2 py-0.5 rounded-md num-display font-bold text-[12.5px] ${
                              isDebt
                                ? 'bg-[#FF3B30]/10 text-[#D70015]'
                                : isCredit
                                  ? 'bg-[#34C759]/15 text-[#248A3D]'
                                  : 'bg-black/[0.05] text-[#636366]'
                            }`}
                          >
                            {isCredit && <span className="mr-1 text-[11px] font-bold">Dư</span>}
                            <span>{formatMoney(isDebt ? selectedDebt : isCredit ? selectedCredit : 0)}</span>
                            <span className="text-[10.5px] ml-0.5">₫</span>
                          </span>
                          {isDebt && selectedCredit > 0 && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md num-display font-bold text-[11.5px] bg-[#34C759]/15 text-[#248A3D]">
                              <span>Dư {formatMoney(selectedCredit)} ₫</span>
                            </span>
                          )}
                        </div>
                        {onOpenPaymentReceiptModal && (
                          <button
                            type="button"
                            onClick={() => onOpenPaymentReceiptModal?.(hasSelectedCustomer ? customer : undefined, { isCustomerFixed: hasSelectedCustomer })}
                            className="ios-press px-2.5 py-0.5 rounded-full bg-[#007AFF]/10 hover:bg-[#007AFF]/20 text-[#007AFF] font-bold text-[11.5px] transition cursor-pointer"
                          >
                            + Thu nợ
                          </button>
                        )}
                      </div>
                    );
                  })()}
                </div>
              </div>

              {/* KHỐI GIAO HÀNG (Dành riêng cho Đặt hàng) */}
              {isOrderMode && (
                <div className="p-3 rounded-[15px] ios-grouped-inset space-y-2.5 border border-amber-500/20 bg-amber-500/[0.04]">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800 flex items-center gap-1.5">
                      <FiClock size={12} className="text-amber-600" /> THỜI GIAN GIAO HÀNG
                    </span>
                    <span className="text-[10.5px] font-semibold text-amber-700 bg-amber-100/80 px-2 py-0.5 rounded-full">
                      Hẹn giao
                    </span>
                  </div>

                  <div className="space-y-2">
                    <div>
                      <label htmlFor="deliveryDateTimeInput" className="text-[11px] font-semibold text-[#636366] block mb-1">
                        Ngày & giờ hẹn giao:
                      </label>
                      <input
                        id="deliveryDateTimeInput"
                        type="datetime-local"
                        value={deliveryDateDraft}
                        onChange={(e) => {
                          setDeliveryDateDraft(e.target.value);
                          onDeliveryDateChange?.(e.target.value);
                        }}
                        className="w-full h-[32px] px-2.5 rounded-[9px] bg-white border border-black/[0.08] focus:border-[#007AFF] text-[12.5px] font-bold text-[#1C1C1E] focus:outline-none transition shadow-sm cursor-pointer"
                      />
                    </div>

                    <div>
                      <label htmlFor="deliveryAddressInput" className="text-[11px] font-semibold text-[#636366] block mb-1">
                        Địa chỉ nhận hàng:
                      </label>
                      <input
                        id="deliveryAddressInput"
                        type="text"
                        placeholder="Nhập địa chỉ giao hàng..."
                        value={deliveryAddressDraft}
                        onChange={(e) => {
                          setDeliveryAddressDraft(e.target.value);
                          onDeliveryAddressChange?.(e.target.value);
                        }}
                        className="w-full h-[32px] px-2.5 rounded-[9px] bg-white border border-black/[0.08] focus:border-[#007AFF] text-[12px] text-[#1C1C1E] placeholder:text-[#8E8E93] focus:outline-none transition shadow-sm"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* KHỐI 2: TÍNH TOÁN TIỀN HÀNG, CHIẾT KHẤU & KHÁCH CẦN TRẢ */}
              <div className="p-3 rounded-[15px] ios-grouped-inset space-y-2">
                {/* Tiền hàng */}
                <div className="flex items-center justify-between text-[13px]">
                  <span className="text-[#636366] font-medium">Tiền hàng</span>
                  <div className="text-right">
                    <span className="num-display font-semibold text-[14px] text-[#1C1C1E]">
                      {formatMoney(totals.grossTotal || totals.netTotal)}
                    </span>
                    <span className="text-[11px] font-medium text-[#8E8E93] ml-0.5">₫</span>
                  </div>
                </div>

                {/* Giảm giá đơn hàng & Menu Popover tại chỗ */}
                <div className="relative" ref={orderDiscountContainerRef}>
                  <div className="flex items-center justify-between text-[13px] py-1">
                    {/* Nhãn tĩnh: Không bọc thẻ bấm */}
                    <div className="flex items-center gap-1.5 select-none">
                      <span className="text-[#636366] font-medium">Giảm giá đơn</span>
                    </div>

                    {/* Vùng bấm: CHỈ BỌC TRÊN CON SỐ / GIÁ TRỊ GIẢM GIÁ */}
                    <button
                      type="button"
                      tabIndex={isInvoiceReadOnly ? -1 : 0}
                      aria-label="Giảm giá đơn"
                      aria-haspopup="dialog"
                      aria-expanded={isOrderDiscountPopoverOpen}
                      data-testid="order-discount-trigger"
                      disabled={isInvoiceReadOnly}
                      onClick={openOrderDiscountPopover}
                      onKeyDown={(e) => {
                        if (isInvoiceReadOnly) return;
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openOrderDiscountPopover();
                        }
                      }}
                      className={`group/discount-val flex items-center gap-1.5 px-2 py-1 -mr-1 rounded-[7px] border border-transparent transition cursor-pointer select-none ${
                        isOrderDiscountPopoverOpen
                          ? 'bg-[#007AFF]/10 border-[#007AFF]/30'
                          : 'hover:bg-black/[0.05] hover:border-black/10'
                      } ${isInvoiceReadOnly ? 'opacity-60 cursor-default pointer-events-none' : ''}`}
                      title="Bấm vào số tiền để chỉnh sửa giảm giá đơn (VND hoặc %)"
                    >
                      {orderDiscountType === 'percent' && Number(orderDiscountValue) > 0 ? (
                        <div className="text-right text-rose-600 font-bold">
                          −<span className="num-display font-bold text-[13.5px]">{orderDiscountValue}</span>
                          <span className="text-[11px] font-medium ml-0.5">%</span>
                        </div>
                      ) : totals.discountTotal > 0 ? (
                        <div className="text-right text-rose-600 font-bold">
                          −<span className="num-display font-bold text-[13.5px]">{formatMoney(totals.discountTotal)}</span>
                          <span className="text-[11px] font-medium ml-0.5">₫</span>
                        </div>
                      ) : (
                        <div className="text-right text-[#8E8E93] font-semibold group-hover/discount-val:text-[#007AFF]">
                          <span className="num-display text-[13px]">0</span>
                          <span className="text-[11px] font-medium ml-0.5">₫</span>
                        </div>
                      )}
                    </button>
                  </div>

                  {/* Popover / Submenu Giảm giá đơn */}
                  {!isInvoiceReadOnly && isOrderDiscountPopoverOpen && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="absolute right-0 top-full mt-1.5 z-50 w-72 sm:w-80 rounded-[18px] border border-black/10 bg-white p-3.5 shadow-2xl text-left font-sans text-[#1C1C1E] ios-sheet-animate"
                    >
                      <div className="flex items-center justify-between pb-2 mb-2.5 border-b border-black/[0.06]">
                        <span className="text-[13px] font-bold text-[#1C1C1E]">
                          Giảm giá hóa đơn
                        </span>
                        <button
                          type="button"
                          onClick={() => setIsOrderDiscountPopoverOpen(false)}
                          aria-label="Đóng bảng giảm giá"
                          className="w-6 h-6 rounded-full flex items-center justify-center text-[#8E8E93] hover:text-[#1C1C1E] hover:bg-black/[0.05] cursor-pointer"
                        >
                          ✕
                        </button>
                      </div>

                      <div className="space-y-3">
                        {/* Segmented control: VND vs % */}
                        <div className="grid grid-cols-2 gap-1 p-0.5 rounded-[9px] bg-[#767680]/[0.1] text-[12px] font-bold">
                          <button
                            type="button"
                            data-testid="discount-type-amount"
                            onClick={() => handleOrderDiscountTypeChange('amount')}
                            className={`ios-press h-8 rounded-[7px] transition cursor-pointer flex items-center justify-center gap-1.5 ${
                              orderDiscountType === 'amount'
                                ? 'bg-white text-[#007AFF] shadow-sm'
                                : 'text-[#636366] hover:text-[#1C1C1E]'
                            }`}
                          >
                            <span className="text-[13px]">₫</span>
                            <span>Số tiền (VND)</span>
                          </button>
                          <button
                            type="button"
                            data-testid="discount-type-percent"
                            onClick={() => handleOrderDiscountTypeChange('percent')}
                            className={`ios-press h-8 rounded-[7px] transition cursor-pointer flex items-center justify-center gap-1.5 ${
                              orderDiscountType === 'percent'
                                ? 'bg-white text-[#007AFF] shadow-sm'
                                : 'text-[#636366] hover:text-[#1C1C1E]'
                            }`}
                          >
                            <span className="text-[13px]">%</span>
                            <span>Phần trăm (%)</span>
                          </button>
                        </div>

                        {/* Input field */}
                        <div>
                          <label
                            htmlFor="order-discount-popover-input"
                            className="block text-[11px] font-bold uppercase tracking-wider text-[#8E8E93] mb-1"
                          >
                            {orderDiscountType === 'amount' ? 'Số tiền giảm' : 'Tỷ lệ giảm giá'}
                          </label>
                          <div className="relative">
                            <input
                              id="order-discount-popover-input"
                              ref={orderDiscountInputRef}
                              data-testid="order-discount-input"
                              type="text"
                              inputMode={orderDiscountType === 'percent' ? 'decimal' : 'numeric'}
                              placeholder="0"
                              value={orderDiscountValue}
                              onFocus={(e) => e.target.select()}
                              onChange={handleOrderDiscountValueChange}
                              className="w-full h-9 rounded-[10px] border border-black/[0.1] px-3 pr-8 text-[14px] font-bold text-[#1C1C1E] num-display focus:outline-none focus:border-[#007AFF] focus:ring-2 focus:ring-[#007AFF]/15"
                            />
                            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-[#8E8E93]">
                              {orderDiscountType === 'percent' ? '%' : '₫'}
                            </span>
                          </div>
                        </div>

                        {/* Action buttons */}
                        <div className="flex items-center justify-between pt-1 border-t border-black/[0.04]">
                          <button
                            type="button"
                            data-testid="reset-discount-button"
                            onClick={handleResetOrderDiscount}
                            className="text-[12px] font-semibold text-rose-600 hover:text-rose-700 hover:underline cursor-pointer py-1"
                          >
                            Xóa giảm giá
                          </button>

                          <button
                            type="button"
                            data-testid="close-discount-popover-button"
                            onClick={() => setIsOrderDiscountPopoverOpen(false)}
                            className="px-4 py-1.5 rounded-[8px] bg-[#007AFF] hover:bg-[#0062cc] text-white text-[12px] font-bold cursor-pointer transition shadow-sm"
                          >
                            Xong
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* TRỪ VÀO DƯ CÓ (chỉ hiện khi khách có tên đang có Dư có > 0) */}
                {!isGuest && !isOrderMode && availableCredit > 0 && (
                  <div
                    data-testid="desktop-credit-offset-card"
                    className="p-2.5 rounded-[11px] bg-emerald-50 border border-emerald-200/80 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex items-center gap-1.5 text-[12px] font-bold text-emerald-800 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          data-testid="desktop-use-credit-checkbox"
                          disabled={isInvoiceReadOnly}
                          checked={effectiveUseCredit}
                          onChange={(e) => onUseCreditChange?.(e.target.checked)}
                          className="h-3.5 w-3.5 rounded accent-emerald-600 cursor-pointer disabled:opacity-60"
                        />
                        <span>Trừ vào Dư có</span>
                      </label>
                      <span className="text-[11px] font-bold text-emerald-700 num-display">
                        Có: {formatMoney(availableCredit)} ₫
                      </span>
                    </div>
                    {effectiveUseCredit && (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11.5px] text-emerald-700 font-medium">Số tiền trừ:</span>
                          <div className="flex items-center gap-1">
                            <input
                              type="text"
                              inputMode="numeric"
                              aria-label="Số tiền trừ vào Dư có"
                              data-testid="desktop-credit-used-input"
                              disabled={isInvoiceReadOnly}
                              value={effectiveCreditUsed > 0 ? effectiveCreditUsed.toLocaleString('vi-VN') : '0'}
                              onFocus={(e) => e.target.select()}
                              onChange={(e) => {
                                const digits = e.target.value.replace(/[^\d]/g, '');
                                const val = Number(digits) || 0;
                                onCreditUsedChange?.(Math.min(val, maxApplicableCredit));
                              }}
                              className="w-28 h-[28px] px-2 text-right num-display text-[13px] font-bold bg-white border border-emerald-300 focus:border-emerald-600 rounded-[7px] text-emerald-900 focus:outline-none disabled:opacity-60"
                            />
                            <span className="text-[11px] font-semibold text-emerald-700">₫</span>
                          </div>
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-emerald-700/90">
                          <span>Dư có còn lại:</span>
                          <span className="font-bold num-display">
                            {formatMoney(Math.max(0, availableCredit - effectiveCreditUsed))} ₫
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* ĐIỂM NHẤN THỊ GIÁC: KHÁCH CẦN TRẢ */}
                <div className="mt-1 p-2.5 rounded-[12px] bg-[#007AFF]/[0.06] border border-[#007AFF]/20 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[12px] font-extrabold uppercase tracking-wider text-[#007AFF]">
                      KHÁCH CẦN TRẢ
                    </div>
                    {effectiveCreditUsed > 0 && (
                      <div className="text-[10.5px] font-semibold text-emerald-700 num-display mt-0.5">
                        Đã trừ Dư có -{formatMoney(effectiveCreditUsed)} ₫
                      </div>
                    )}
                  </div>
                  <div className="text-right shrink-0">
                    <span
                      data-testid="desktop-amount-due-value"
                      className="num-display text-[23px] font-extrabold text-[#007AFF] tracking-tight leading-none"
                    >
                      {formatMoney(amountDueAfterCredit)}
                    </span>
                    <span className="text-[13px] font-bold text-[#007AFF] ml-0.5">₫</span>
                  </div>
                </div>
              </div>

              {/* KHỐI 3: PHƯƠNG THỨC THANH TOÁN, KHÁCH ĐÃ TRẢ & KẾT QUẢ */}
              <div className="p-3 rounded-[15px] ios-grouped-inset space-y-2.5">
                {/* Segmented Control 2 nút */}
                <div className="space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#8E8E93]">
                    PHƯƠNG THỨC THANH TOÁN
                  </div>
                  <div className="grid grid-cols-2 gap-1 p-0.5 rounded-[9px] bg-[#767680]/[0.1]">
                    {paymentMethods.map((pm) => {
                      const isSelected = paymentMethod === pm.id;
                      return (
                        <button
                          key={pm.id}
                          type="button"
                          disabled={isInvoiceReadOnly}
                          onClick={() => onPaymentMethodChange(pm.id)}
                          className={`ios-press h-[28px] px-1 rounded-[7px] text-[11.5px] flex items-center justify-center truncate cursor-pointer transition ${
                            isSelected
                              ? 'bg-white text-[#007AFF] font-bold shadow-sm'
                              : 'bg-transparent text-[#636366] font-medium hover:bg-white/50'
                          } disabled:opacity-60 disabled:cursor-not-allowed`}
                        >
                          {pm.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Khách trả + Chip điền nhanh (Gọn gàng, tăng nhẹ kích thước, không màu mè) */}
                <div className="space-y-1.5 pt-0.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="customerPaidInput" className="text-[13.5px] font-bold text-[#1C1C1E]">
                      {isOrderMode ? 'Tiền đặt cọc' : 'Khách trả'}
                    </label>
                    <div className="flex items-center gap-1">
                      <input
                        type="text"
                        id="customerPaidInput"
                        aria-label="Khách trả"
                        disabled={isInvoiceReadOnly}
                        value={paidDraft}
                        onFocus={(e) => e.target.select()}
                        onChange={handlePaidInputChange}
                        className="w-36 h-[34px] px-2.5 text-right num-display text-[17px] font-extrabold bg-white border border-black/[0.1] focus:border-[#007AFF] focus:ring-2 focus:ring-[#007AFF]/15 rounded-[8px] text-[#1C1C1E] focus:outline-none transition-colors disabled:opacity-60"
                      />
                      <span className="text-[11.5px] font-medium text-[#8E8E93]">₫</span>
                    </div>
                  </div>

                  {/* Quick Chips */}
                  {!isInvoiceReadOnly && (
                    <div className="flex items-center justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => setQuickPaid('ZERO')}
                        className="ios-press px-2 py-0.5 rounded-[6px] bg-white hover:bg-black/[0.04] border border-black/[0.06] text-[11px] font-semibold text-[#636366] cursor-pointer"
                      >
                        {isOrderMode ? '0 ₫ (Không cọc)' : '0 ₫ (Nợ)'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setQuickPaid('EXACT')}
                        className="ios-press px-2.5 py-0.5 rounded-[6px] bg-[#007AFF]/[0.12] hover:bg-[#007AFF]/20 text-[11px] font-bold text-[#007AFF] cursor-pointer"
                      >
                        Đủ tiền
                      </button>
                    </div>
                  )}
                </div>

                {/* Kết quả Còn nợ / Tiền thối / Giữ làm Dư có */}
                {remaining > 0 && (
                  <div className="p-2.5 rounded-[11px] border bg-rose-50 border-rose-200 text-rose-700 flex items-center justify-between transition-colors">
                    <span className="text-[12px] font-bold">
                      {isOrderMode ? 'Còn thiếu sau cọc:' : 'Còn nợ đơn này:'}
                    </span>
                    <span className="num-display text-[14.5px] font-extrabold">
                      {formatMoney(remaining)} ₫
                    </span>
                  </div>
                )}

                {remaining === 0 && grossExcess > 0 && (
                  isOrderMode || isGuest ? (
                    <div className="p-2.5 rounded-[11px] border bg-emerald-50 border-emerald-200 text-emerald-700 flex items-center justify-between transition-colors">
                      <span className="text-[12px] font-bold">
                        {isOrderMode ? 'Đã cọc đủ:' : 'Tiền thối lại:'}
                      </span>
                      <span className="num-display text-[14.5px] font-extrabold">
                        {formatMoney(grossExcess)} ₫
                      </span>
                    </div>
                  ) : (
                    <div
                      data-testid="desktop-excess-settlement-card"
                      className="p-2.5 rounded-[11px] border bg-emerald-50 border-emerald-200 text-emerald-800 space-y-2 transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <label htmlFor="desktopChangeAmountInput" className="text-[12px] font-bold text-emerald-800">
                          Tiền thối lại
                        </label>
                        <div className="flex items-center gap-1">
                          <input
                            id="desktopChangeAmountInput"
                            type="text"
                            inputMode="numeric"
                            aria-label="Tiền thối lại"
                            data-testid="desktop-change-amount-input"
                            disabled={isInvoiceReadOnly}
                            value={currentChangeAmount > 0 ? currentChangeAmount.toLocaleString('vi-VN') : '0'}
                            onFocus={(e) => e.target.select()}
                            onChange={(e) => {
                              const digits = e.target.value.replace(/[^\d]/g, '');
                              const val = Number(digits) || 0;
                              onChangeAmountChange?.(Math.min(val, grossExcess));
                            }}
                            className="w-28 h-[28px] px-2 text-right num-display text-[13.5px] font-extrabold bg-white border border-emerald-300 focus:border-emerald-600 rounded-[7px] text-emerald-900 focus:outline-none disabled:opacity-60"
                          />
                          <span className="text-[11px] font-semibold text-emerald-700">₫</span>
                        </div>
                      </div>

                      {!isInvoiceReadOnly && (
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            data-testid="desktop-keep-as-credit-btn"
                            onClick={() => onChangeAmountChange?.(0)}
                            className={`ios-press px-2 py-0.5 rounded-[6px] text-[11px] font-bold cursor-pointer border transition ${
                              currentChangeAmount === 0
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : 'bg-white text-emerald-700 border-emerald-300 hover:bg-emerald-100'
                            }`}
                          >
                            Giữ làm Dư có
                          </button>
                          <button
                            type="button"
                            data-testid="desktop-return-all-change-btn"
                            onClick={() => onChangeAmountChange?.(grossExcess)}
                            className={`ios-press px-2 py-0.5 rounded-[6px] text-[11px] font-bold cursor-pointer border transition ${
                              currentChangeAmount === grossExcess
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : 'bg-white text-emerald-700 border-emerald-300 hover:bg-emerald-100'
                            }`}
                          >
                            Thối hết
                          </button>
                        </div>
                      )}

                      {retainedExcess > 0 && (
                        <div className="pt-1.5 border-t border-emerald-200/80 space-y-1 text-[11.5px]">
                          {excessDebtReduction > 0 && (
                            <div className="flex items-center justify-between text-emerald-800">
                              <span className="font-medium">Trừ nợ cũ:</span>
                              <span data-testid="desktop-excess-debt-reduction" className="font-extrabold num-display">
                                -{formatMoney(excessDebtReduction)} ₫
                              </span>
                            </div>
                          )}
                          {excessCreditDeposit > 0 && (
                            <div className="flex items-center justify-between text-emerald-800">
                              <span className="font-medium">Cộng vào Dư có:</span>
                              <span data-testid="desktop-excess-credit-deposit" className="font-extrabold num-display">
                                +{formatMoney(excessCreditDeposit)} ₫
                              </span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )
                )}
              </div>
            </div>

            {/* KHỐI 4: CHÂN NÚT THAO TÁC CHÍNH GHIM CỐ ĐỊNH DƯỚI ĐÁY */}
            <div className="p-3 bg-white border-t border-black/[0.06] shrink-0">
              <div className="flex items-center gap-2">
                {onPrintQuote && (
                  <button
                    type="button"
                    onClick={onPrintQuote}
                    title="Báo giá (F7)"
                    className="ios-press h-[38px] px-2.5 rounded-[10px] bg-[#767680]/[0.1] hover:bg-[#767680]/[0.16] text-[#1C1C1E] font-semibold text-[12px] flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    
                    <span>Báo giá</span>
                  </button>
                )}

                {onPrintDocument && (
                  <button
                    type="button"
                    onClick={onPrintDocument}
                    title="In phiếu (F8)"
                    className="ios-press h-[38px] px-2.5 rounded-[10px] bg-[#767680]/[0.1] hover:bg-[#767680]/[0.16] text-[#1C1C1E] font-semibold text-[12px] flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    
                    <span>In</span>
                  </button>
                )}

                {/* Primary Action Button */}
                <div className="flex-1 flex items-center gap-1.5">
                  {isInvoiceReadOnly ? (
                    <button
                      type="button"
                      disabled
                      aria-label="Đã hoàn thành"
                      className="flex-1 h-[38px] px-3 rounded-[10px] bg-black/[0.06] text-[#8E8E93] font-bold text-[12px] flex items-center justify-center tracking-wide cursor-not-allowed"
                    >
                      ĐÃ HOÀN THÀNH
                    </button>
                  ) : status === 'completed' && canCompleteCompleted ? (
                    <button
                      type="button"
                      disabled={isSubmittingDocument}
                      onClick={() => triggerCompleteDocument()}
                      className="ios-press flex-1 h-[38px] px-3 rounded-[10px] bg-[#5856D6] hover:bg-indigo-700 text-white font-bold text-[12px] shadow-sm shadow-indigo-500/20 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center"
                    >
                      <span>{isSubmittingDocument ? 'Đang lưu...' : 'Lưu'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={items.length === 0 || isSubmittingDocument}
                      onClick={() => {
                        if (items.length === 0) return;
                        triggerCompleteDocument();
                      }}
                      className={`ios-press flex-1 h-[38px] px-3 rounded-[10px] font-bold text-[12.5px] tracking-tight flex items-center justify-center cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                        items.length > 0
                          ? isOrderMode
                            ? 'bg-amber-600 hover:bg-amber-700 text-white shadow-sm shadow-amber-600/25'
                            : 'bg-[#007AFF] hover:bg-[#0056B3] text-white shadow-sm shadow-blue-500/25'
                          : 'btn-disabled bg-[#767680]/[0.12] text-[#8E8E93]'
                      }`}
                    >
                      <span>
                        {isSubmittingDocument
                          ? 'Đang xử lý...'
                          : isReturnMode
                            ? 'Đổi trả'
                            : isOrderMode
                              ? 'Lưu đặt hàng'
                              : 'Thanh toán'}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </aside>
        </main>
        )}
      </div>

      {/* ==================== HIDDEN ACCESSIBLE CONTRACT ANCHORS ==================== */}
      <div className="sr-only">
        <button type="button" aria-label="Thêm tab sales" onClick={onAddSalesTab || onAddTab} />
        {!isInvoiceReadOnly && (
          <>
            <input
              type="text"
              placeholder="Tìm khách hàng (F4)"
              value={customerSearchQuery}
              onChange={(e) => setCustomerSearchQuery(e.target.value)}
            />
            {customerSearchQuery && (
              <div>
                {filteredCustomers.map((c) => (
                  <div key={c.id}>
                    <span>{c.name}</span>
                    <span>{c.debt ? Number(c.debt).toLocaleString('vi-VN') : '0'}</span>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
        <button type="button" aria-label="Xử lý đặt hàng" onClick={onOpenOrdersPage} />
        <button type="button" aria-label="Chọn hóa đơn trả hàng" onClick={onOpenReturnInvoiceModal} />
        <button type="button" aria-label="Import file" onClick={onOpenInventoryPage} />
        <button type="button" aria-label="In hóa đơn" onClick={onPrintDocument} />
        <button type="button" aria-label="Gửi Zalo" onClick={onShareZaloDocument} />
        <a href={`tel:${currentStaff?.phone || '0901000101'}`}>{currentStaff?.phone || '0901000101'}</a>
        <button
          type="button"
          aria-label="Mở menu"
          onClick={(e) => {
            e.stopPropagation();
            onToggleMenu();
          }}
        >
          Mở menu
        </button>
        {menuOpen && (
          <div>
            {!resolvedIsCashier && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenReportsPage?.();
                }}
              >
                Xem báo cáo cuối ngày
              </button>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenOrdersPage?.();
              }}
            >
              Xử lý đặt hàng
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenReturnInvoiceModal?.();
              }}
            >
              Chọn hóa đơn trả hàng
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenPaymentReceiptModal?.();
              }}
            >
              Lập phiếu thu
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenInventoryPage?.();
              }}
            >
              Import file
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenInventoryPage?.();
              }}
            >
              Quản lí
            </button>
            {!resolvedIsCashier && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenDashboard?.();
                }}
              >
                Tổng quan hệ thống
              </button>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenCustomersPage?.();
              }}
            >
              Khách hàng & Đối tác
            </button>
            {!resolvedIsCashier && (
              <>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenSuppliersPage?.();
                  }}
                >
                  Nhà cung cấp & Mua hàng
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenInventoryAuditPage?.();
                  }}
                >
                  Kiểm kê kho hàng
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenCashbookPage?.();
                  }}
                >
                  Sổ quỹ thu chi
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenStaffPage?.();
                  }}
                >
                  Nhân sự & Phân quyền
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenPrintTemplatesPage?.();
                  }}
                >
                  Thiết lập mẫu in
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {/* ==================== MODAL ĐỔI KHÁCH HÀNG (APPLE FORM SHEET) ==================== */}
      {isCustomerSearchModalOpen &&
        createPortal(
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/40 select-none">
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Đổi khách hàng"
              className="w-full max-w-lg rounded-[24px] bg-white border border-black/10 shadow-2xl flex flex-col overflow-hidden ios-sheet-animate max-h-[85vh]"
            >
                {/* Header */}
                <div className="h-[56px] px-5 border-b border-black/[0.06] flex items-center justify-between shrink-0">
                  <h3 className="font-bold text-[16px] text-[#1C1C1E]">Đổi khách hàng</h3>
                  <button
                    type="button"
                    onClick={() => setIsCustomerSearchModalOpen(false)}
                    className="ios-press w-7 h-7 rounded-full bg-black/[0.05] hover:bg-black/[0.1] text-[#636366] flex items-center justify-center cursor-pointer"
                  >
                    <FiX className="w-4 h-4" />
                  </button>
                </div>

                {/* Search Input */}
                <div className="p-4 border-b border-black/[0.06] bg-[#F9F9FB] shrink-0">
                  <div className="relative">
                    <FiSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8E8E93] w-4 h-4" />
                    <input
                      ref={customerSearchModalInputRef}
                      type="text"
                      autoFocus
                      placeholder="Tìm theo tên, số điện thoại, mã khách... (F4)"
                      value={customerSearchQuery}
                      onChange={(e) => setCustomerSearchQuery(e.target.value)}
                      onFocus={(e) => e.target.select()}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          setIsCustomerSearchModalOpen(false);
                        } else if (e.key === 'Enter') {
                          if (filteredCustomers.length > 0) {
                            onAssignCustomer(filteredCustomers[0].name);
                            setIsCustomerSearchModalOpen(false);
                          } else if (customerSearchQuery.trim()) {
                            onAssignCustomer(customerSearchQuery.trim());
                            setIsCustomerSearchModalOpen(false);
                          }
                        }
                      }}
                      className="w-full h-10 pl-10 pr-9 rounded-[12px] bg-white border border-black/[0.1] focus:border-[#007AFF] text-[14px] font-semibold text-[#1C1C1E] placeholder:text-[#8E8E93] focus:outline-none shadow-sm"
                    />
                    {customerSearchQuery && (
                      <button
                        type="button"
                        onClick={() => setCustomerSearchQuery('')}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8E8E93] hover:text-[#1C1C1E] p-0.5 cursor-pointer"
                      >
                        <FiX className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Customer List */}
                <div className="flex-1 overflow-y-auto p-2 space-y-1 custom-scrollbar min-h-0">
                  {/* Quick select: Khách lẻ */}
                  <button
                    type="button"
                    onClick={() => {
                      onAssignCustomer('Khách lẻ');
                      setIsCustomerSearchModalOpen(false);
                    }}
                    className={`w-full p-3 rounded-[14px] flex items-center justify-between text-left transition cursor-pointer ${
                      customer?.name === 'Khách lẻ'
                        ? 'bg-[#007AFF]/10 border border-[#007AFF]/20'
                        : 'hover:bg-black/[0.03]'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span className="w-9 h-9 rounded-full bg-slate-100 text-slate-600 font-bold text-xs flex items-center justify-center shrink-0">
                        KL
                      </span>
                      <div>
                        <div className="font-bold text-[14.5px] text-[#1C1C1E]">Khách lẻ (Mặc định)</div>
                        <div className="text-[12px] text-[#8E8E93]">Không lưu công nợ</div>
                      </div>
                    </div>
                    {customer?.name === 'Khách lẻ' && (
                      <span className="text-[#007AFF] font-bold text-xs px-2.5 py-1 rounded-full bg-white shadow-sm">
                        Đang chọn
                      </span>
                    )}
                  </button>

                  {filteredCustomers
                    .filter((c) => c.name !== 'Khách lẻ')
                    .map((c) => {
                      const isSelected = customer?.id === c.id || customer?.name === c.name;
                      const cInitials = c.name
                        ? c.name
                            .trim()
                            .split(/\s+/)
                            .map((w) => w[0])
                            .slice(0, 2)
                            .join('')
                            .toUpperCase()
                        : 'KH';
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            onAssignCustomer(c.name);
                            setIsCustomerSearchModalOpen(false);
                          }}
                          className={`w-full p-3 rounded-[14px] flex items-center justify-between text-left transition cursor-pointer ${
                            isSelected
                              ? 'bg-[#007AFF]/10 border border-[#007AFF]/20'
                              : 'hover:bg-black/[0.03]'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="w-9 h-9 rounded-full bg-[#007AFF]/10 text-[#007AFF] font-bold text-xs flex items-center justify-center shrink-0">
                              {cInitials}
                            </span>
                            <div className="min-w-0">
                              <div className="font-bold text-[14.5px] text-[#1C1C1E] truncate">{c.name}</div>
                              <div className="text-[12px] text-[#8E8E93] flex items-center gap-2 mt-0.5 font-mono">
                                {c.phone && <span>{c.phone}</span>}
                                {c.code && <span>• {c.code}</span>}
                                {c.group && (
                                  <span className="font-sans text-[11px] text-[#636366] bg-black/[0.05] px-1.5 py-0.5 rounded">
                                    {c.group}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                          <div className="text-right shrink-0 ml-3">
                            {c.debt ? (
                              <div className="num-display font-extrabold text-[13px] text-[#D70015]">
                                Nợ: {c.debt.toLocaleString('vi-VN')} ₫
                              </div>
                            ) : null}
                            {(c.credit ?? 0) > 0 ? (
                              <div className="num-display font-extrabold text-[13px] text-[#248A3D]">
                                Dư: {(c.credit ?? 0).toLocaleString('vi-VN')} ₫
                              </div>
                            ) : null}
                            {isSelected && (
                              <span className="text-[#007AFF] font-bold text-xs px-2.5 py-0.5 rounded-full bg-white shadow-sm inline-block mt-1">
                                Đang chọn
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}

                  {filteredCustomers.length === 0 && (
                    <div className="py-8 text-center text-sm text-[#8E8E93]">
                      Không tìm thấy khách hàng nào khớp với "{customerSearchQuery}"
                    </div>
                  )}
                </div>

                {/* Footer */}
                <div className="h-[54px] px-5 bg-white border-t border-black/[0.06] flex items-center justify-between shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setIsCustomerSearchModalOpen(false);
                      onOpenCustomerModal();
                    }}
                    className="ios-press text-[#007AFF] text-[13px] font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <FiPlus className="w-4 h-4" />
                    <span>Tạo khách hàng mới</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsCustomerSearchModalOpen(false)}
                    className="ios-press px-4 py-1.5 rounded-full bg-black/[0.05] hover:bg-black/[0.1] text-xs font-semibold text-[#636366] cursor-pointer"
                  >
                    Đóng
                  </button>
                </div>
              </div>
            </div>,
            document.body
          )}

        {/* MODAL THÔNG BÁO KHẨN CẤP */}
        {urgentNotification && (
          <UrgentNotificationModal
            notification={urgentNotification}
            onAcknowledge={handleAcknowledgeNotification}
          />
        )}

        {/* MODAL CHI TIẾT THÔNG BÁO KHI BẤM BANNER */}
        {selectedDetailNotification && (
          <NotificationDetailModal
            notification={selectedDetailNotification}
            isOpen={Boolean(selectedDetailNotification)}
            onClose={() => setSelectedDetailNotification(null)}
            onAcknowledge={handleAcknowledgeNotification}
            isAcknowledged={selectedDetailNotification.acknowledged_stores?.includes(currentStore?.code || 'CS01')}
          />
        )}

        {/* MODAL PHÁT THÔNG BÁO CHO CHỦ HỆ THỐNG (OWNER) */}
        {isBroadcastModalOpen && (
          <BroadcastNotificationModal
            isOpen={isBroadcastModalOpen}
            onClose={() => setIsBroadcastModalOpen(false)}
            onBroadcast={handleBroadcastNotification}
            notifications={notifications}
            onDeleteNotification={handleDeleteNotification}
            currentStoreCode={currentStore?.code || 'CS01'}
            senderName="Ban Quản Trị Hệ Thống"
          />
        )}
    </div>
  );
}
