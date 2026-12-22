export type AdminPageKey =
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
  | 'print-templates';

export type AdminNavigationHandlers = {
  onBackToPos: () => void;
  onOpenDashboard: () => void;
  onOpenInventoryPage: () => void;
  onOpenInventoryAuditPage: () => void;
  onOpenCustomersPage: () => void;
  onOpenOrderInvoicesPage?: () => void;
  onOpenOrderReturnsPage?: () => void;
  onOpenSuppliersPage: () => void;
  onOpenPurchaseOrdersPage: () => void;
  onOpenPurchaseReturnsPage?: () => void;
  onOpenOrdersPage?: () => void;
  onOpenStaffPage?: () => void;
  onOpenCashbookPage?: () => void;
  onOpenReportsPage?: () => void;
  onOpenPrintTemplatesPage?: () => void;
  isAdminSidebarCollapsed?: boolean;
  onToggleAdminSidebar?: () => void;
};
