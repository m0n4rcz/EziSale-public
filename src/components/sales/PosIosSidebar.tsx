import React, { useState, useEffect, useRef } from 'react';
import {
  FiShoppingBag,
  FiBarChart2,
  FiGrid,
  FiTruck,
  FiUser,
  FiUsers,
  FiDollarSign,
  FiPrinter,
  FiRotateCcw,
  FiLogOut,
  FiChevronLeft,
  FiChevronRight
} from 'react-icons/fi';
import type { InvoiceTab } from '../../types/sales';
import { EziSaleLogo } from '../common/EziSaleLogo';

export type PosIosSidebarProps = {
  activePage?:
    | 'pos'
    | 'sales'
    | 'dashboard'
    | 'inventory'
    | 'inventory-audit'
    | 'inventory-check-sheet'
    | 'orders'
    | 'order-invoices'
    | 'order-returns'
    | 'customers'
    | 'suppliers'
    | 'cashbook'
    | 'reports'
    | 'staff'
    | 'print-templates'
    | string;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
  staffName?: string;
  tabs?: InvoiceTab[];
  activeTabId?: string;
  onSelectTab?: (id: string) => void;
  activeItemCount?: number;
  totalOrdersCount?: number;
  isCashier?: boolean;
  onBackToPos?: () => void;
  onOpenDashboard?: () => void;
  onOpenInventoryPage?: () => void;
  onOpenInventoryAuditPage?: () => void;
  onOpenOrdersPage?: () => void;
  onOpenOrderInvoicesPage?: () => void;
  onOpenOrderReturnsPage?: () => void;
  onOpenCustomersPage?: () => void;
  onOpenSuppliersPage?: () => void;
  onOpenPurchaseOrdersPage?: () => void;
  onOpenPurchaseReturnsPage?: () => void;
  onOpenCustomerModal?: () => void;
  onOpenCashbookPage?: () => void;
  onOpenReportsPage?: () => void;
  onOpenStaffPage?: () => void;
  onOpenPrintTemplatesPage?: () => void;
  onOpenReturnInvoiceModal?: () => void;
  onAddReturnTab?: () => void;
  onOpenPaymentReceiptModal?: () => void;
  onLogout?: () => void;
};

export const PosIosSidebar = React.memo(function PosIosSidebar(props: PosIosSidebarProps) {
  const {
    activePage = 'pos',
    staffName = 'Thu ngân',
    tabs = [],
    activeTabId,
    onSelectTab,
    activeItemCount = 0,
    totalOrdersCount,
    isCashier,
    onBackToPos,
    onOpenDashboard,
    onOpenInventoryPage,
    onOpenOrdersPage,
    onOpenOrderInvoicesPage,
    onOpenOrderReturnsPage,
    onOpenCustomersPage,
    onOpenSuppliersPage,
    onOpenCashbookPage,
    onOpenReportsPage,
    onOpenStaffPage,
    onOpenPrintTemplatesPage,
    onOpenReturnInvoiceModal,
    onAddReturnTab,
    onOpenPaymentReceiptModal,
    onLogout
  } = props;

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

  // Sidebar collapse state with localStorage persistence and cross-tab/cross-page sync
  const [internalCollapsed, setInternalCollapsed] = useState<boolean>(() => {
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
        setInternalCollapsed(custom.detail.isCollapsed);
      }
    };
    window.addEventListener('ezisale-pos-sidebar-toggle', handleSync);
    return () => window.removeEventListener('ezisale-pos-sidebar-toggle', handleSync);
  }, []);

  const isSidebarCollapsed = props.isCollapsed !== undefined ? props.isCollapsed : internalCollapsed;

  const [hoveredTooltip, setHoveredTooltip] = useState<{ label: string; top: number } | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const handleMouseEnter = (label: string) => (e: React.MouseEvent<HTMLElement>) => {
    if (!isSidebarCollapsed) return;
    const rect = e.currentTarget.getBoundingClientRect();
    setHoveredTooltip({
      label,
      top: rect.top + rect.height / 2,
    });
  };

  const handleMouseLeave = () => {
    if (hoveredTooltip) {
      setHoveredTooltip(null);
    }
  };

  useEffect(() => {
    if (!isSidebarCollapsed) {
      setHoveredTooltip(null);
    }
  }, [isSidebarCollapsed]);

  const [isTransitioning, setIsTransitioning] = useState(false);
  const transitionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const toggleSidebar = () => {
    setIsTransitioning(true);
    if (transitionTimerRef.current) clearTimeout(transitionTimerRef.current);
    transitionTimerRef.current = setTimeout(() => {
      setIsTransitioning(false);
    }, 220);

    const next = !isSidebarCollapsed;
    try {
      localStorage.setItem('ezisale_pos_sidebar_collapsed', String(next));
      window.dispatchEvent(
        new CustomEvent('ezisale-pos-sidebar-toggle', { detail: { isCollapsed: next } })
      );
    } catch {}
    if (props.onToggleCollapse) {
      props.onToggleCollapse();
    } else {
      setInternalCollapsed(next);
    }
  };

  const isDashboardActive = activePage === 'dashboard';
  const isInventoryActive =
    activePage === 'inventory' ||
    activePage === 'inventory-audit' ||
    activePage === 'inventory-check-sheet';
  const isOrdersActive =
    activePage === 'orders' ||
    activePage === 'order-invoices' ||
    activePage === 'order-returns';
  const isCustomersActive = activePage === 'customers';
  const isCashbookActive = activePage === 'cashbook';
  const isSuppliersActive =
    activePage === 'suppliers' ||
    activePage === 'purchase-orders' ||
    activePage === 'purchase-returns' ||
    activePage === 'purchase-entry';
  const isReportsActive = activePage === 'reports';
  const isStaffActive = activePage === 'staff';
  const isPrintTemplatesActive = activePage === 'print-templates';
  const isReturnActive = false; // Luôn giữ Bán hàng là menu cha của cả hóa đơn và phiếu trả hàng
  const isSalesActive =
    (activePage === 'pos' || activePage === 'sales' || activePage === 'return') &&
    !isDashboardActive &&
    !isInventoryActive &&
    !isOrdersActive &&
    !isCustomersActive &&
    !isCashbookActive &&
    !isSuppliersActive &&
    !isReportsActive &&
    !isStaffActive &&
    !isPrintTemplatesActive;

  return (
    <aside
      data-testid="pos-sidebar"
      className={`hidden lg:flex ${
        isSidebarCollapsed ? 'w-[72px] w-16 sidebar-collapsed' : 'w-[238px] w-64'
      } bg-[#222b3a] ios-material-sidebar pos-sidebar-gpu rounded-[22px] flex-col justify-between shrink-0 overflow-hidden ${
        isTransitioning ? 'sidebar-transitioning' : ''
      }`}
      style={{
        transform: 'translate3d(0, 0, 0)',
        willChange: 'transform'
      }}
    >
      <div className="flex flex-col min-h-0 flex-1">
        {/* Header thương hiệu & Tài khoản kiểu Apple ID Card - Giữ DOM không unmount khi toggle */}
        <div
          className={`${
            isSidebarCollapsed ? 'flex' : 'hidden'
          } py-3 px-2 flex-col items-center gap-2 border-b border-black/[0.06] shrink-0 transition-opacity duration-150`}
        >
          <div
            onClick={resolvedIsCashier ? undefined : onOpenDashboard}
            className={`flex items-center justify-center ${!resolvedIsCashier && onOpenDashboard ? 'cursor-pointer' : ''}`}
            title="EziSALE Store"
            aria-label="EziSALE Store"
            onMouseEnter={handleMouseEnter('EziSALE Store')}
            onMouseLeave={handleMouseLeave}
          >
            <EziSaleLogo size={40} className="rounded-[13px] shadow-md shadow-blue-500/20" />
          </div>
          <button
            type="button"
            onClick={toggleSidebar}
            title="Mở rộng thanh bên"
            aria-label="Mở rộng thanh bên"
            onMouseEnter={handleMouseEnter('Mở rộng thanh bên')}
            onMouseLeave={handleMouseLeave}
            className="ios-press w-7 h-7 rounded-full bg-black/[0.05] hover:bg-black/[0.1] text-[#636366] flex items-center justify-center shrink-0 cursor-pointer"
          >
            <FiChevronRight size={16} />
          </button>
        </div>

        <div
          className={`${
            isSidebarCollapsed ? 'hidden' : 'flex'
          } h-[64px] px-3.5 items-center justify-between border-b border-black/[0.06] shrink-0 transition-opacity duration-150`}
        >
          <div
            onClick={resolvedIsCashier ? undefined : onOpenDashboard}
            className={`flex items-center gap-3 min-w-0 ${!resolvedIsCashier && onOpenDashboard ? 'cursor-pointer' : ''}`}
            title="EziSALE"
          >
            <EziSaleLogo size={40} className="rounded-[13px] shadow-md shadow-blue-500/20" />
            <div className="brand-info min-w-0 leading-tight">
              <div className="font-bold text-[15px] text-[#1C1C1E] tracking-tight truncate">
                EziSALE Store
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={toggleSidebar}
            title="Thu gọn thanh bên"
            aria-label="Thu gọn thanh bên"
            className="ios-press w-7 h-7 rounded-full bg-black/[0.05] hover:bg-black/[0.1] text-[#636366] flex items-center justify-center shrink-0 cursor-pointer"
          >
            <FiChevronLeft size={16} />
          </button>
        </div>

        {/* Mục Bán hàng: Action CTA Button khi ở Management, Active Navigation Pill khi ở Sales/POS */}
        <div className="px-2.5 pt-3 pb-1 shrink-0">
          {isSalesActive ? (
            <button
              type="button"
              data-testid="sidebar-ban-hang"
              aria-label="Bán hàng"
              onClick={onBackToPos}
              title="Bán hàng"
              onMouseEnter={handleMouseEnter('Bán hàng')}
              onMouseLeave={handleMouseLeave}
              className="nav-link ios-press w-full relative flex items-center justify-between px-3 py-2.5 rounded-[14px] bg-[#007AFF] text-white font-semibold text-[14px] shadow-md shadow-blue-500/25 cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-[9px] bg-white/20 flex items-center justify-center shrink-0">
                  <FiShoppingBag className="w-4 h-4 text-white" />
                </div>
                <span className="nav-text tracking-tight">Bán hàng</span>
              </div>
              <span
                id="sidebarOpenTabCount"
                title="Số hóa đơn đang mở"
                className="nav-badge min-w-[22px] h-[22px] px-1.5 rounded-full bg-white text-[#007AFF] font-extrabold text-[12px] flex items-center justify-center tabular-nums shadow-sm"
              >
                {tabs.length}
              </span>
            </button>
          ) : (
            <button
              type="button"
              data-testid="sidebar-ban-hang"
              aria-label="Bán hàng"
              onClick={onBackToPos}
              title="Vào Màn hình Bán hàng (POS)"
              onMouseEnter={handleMouseEnter('Bán hàng')}
              onMouseLeave={handleMouseLeave}
              className="action-btn-pos ios-press w-full relative flex items-center justify-between px-3 py-2.5 rounded-[14px] bg-[#007AFF]/10 hover:bg-[#007AFF]/[0.18] active:bg-[#007AFF]/25 text-[#007AFF] border border-[#007AFF]/30 font-bold text-[13.5px] shadow-sm cursor-pointer transition-all group"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-[9px] bg-[#007AFF] text-white flex items-center justify-center shrink-0 shadow-sm">
                  <FiShoppingBag className="w-4 h-4 text-white" />
                </div>
                <span className="nav-text tracking-tight font-bold text-[#007AFF]">Bán hàng</span>
              </div>
              {tabs.length > 0 && (
                <span
                  id="sidebarOpenTabCount"
                  title="Số hóa đơn đang mở"
                  className="nav-badge min-w-[22px] h-[22px] px-1.5 rounded-full bg-[#007AFF] text-white font-extrabold text-[12px] flex items-center justify-center tabular-nums shadow-sm"
                >
                  {tabs.length}
                </span>
              )}
            </button>
          )}
        </div>

        {/* Danh sách chức năng với Squircle Icon đặc trưng của iPadOS Settings */}
        <nav
          onScroll={handleMouseLeave}
          className="flex-1 overflow-y-auto px-2.5 py-1.5 space-y-0.5 text-[13.5px] custom-scrollbar"
        >
          {/* Nhóm 1: Kinh doanh */}
          <div className="nav-group-label px-3 pt-2.5 pb-1 text-[11px] font-bold uppercase tracking-wider text-[#8E8E93]">
            Kinh doanh
          </div>

          {!resolvedIsCashier && onOpenDashboard && (
            <button
              type="button"
              onClick={onOpenDashboard}
              title="Tổng quan"
              aria-label="Tổng quan"
              onMouseEnter={handleMouseEnter('Tổng quan')}
              onMouseLeave={handleMouseLeave}
              className={`nav-link ios-press w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[12px] text-left font-medium cursor-pointer ${
                isDashboardActive
                  ? 'bg-[#007AFF] text-white font-semibold shadow-md shadow-blue-500/25'
                  : 'text-[#1C1C1E] hover:bg-black/[0.05]'
              }`}
            >
              <span
                className={`w-7 h-7 rounded-[8px] flex items-center justify-center shrink-0 ${
                  isDashboardActive ? 'bg-white/20 text-white' : 'bg-black/[0.05] text-[#636366]'
                }`}
              >
                <FiBarChart2 className="w-4 h-4" />
              </span>
              <span className="nav-text">Tổng quan</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenInventoryPage}
            title="Hàng hóa"
            aria-label="Hàng hóa"
            onMouseEnter={handleMouseEnter('Hàng hóa')}
            onMouseLeave={handleMouseLeave}
            className={`nav-link ios-press w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[12px] text-left font-medium cursor-pointer ${
              isInventoryActive
                ? 'bg-[#007AFF] text-white font-semibold shadow-md shadow-blue-500/25'
                : 'text-[#1C1C1E] hover:bg-black/[0.05]'
            }`}
          >
            <span
              className={`w-7 h-7 rounded-[8px] flex items-center justify-center shrink-0 ${
                isInventoryActive ? 'bg-white/20 text-white' : 'bg-black/[0.05] text-[#636366]'
              }`}
            >
              <FiGrid className="w-4 h-4" />
            </span>
            <span className="nav-text">Hàng hóa</span>
          </button>

          {(onOpenOrderInvoicesPage || onOpenOrdersPage || isOrdersActive) && (
            <button
              type="button"
              onClick={onOpenOrderInvoicesPage || onOpenOrdersPage}
              title="Đơn hàng"
              aria-label="Đơn hàng"
              onMouseEnter={handleMouseEnter('Đơn hàng')}
              onMouseLeave={handleMouseLeave}
              className={`nav-link ios-press w-full relative flex items-center justify-between px-3 py-2.5 rounded-[14px] text-left cursor-pointer ${
                isOrdersActive
                  ? 'bg-[#007AFF] text-white font-semibold text-[14px] shadow-md shadow-blue-500/25'
                  : 'px-2.5 py-2 rounded-[12px] text-[#1C1C1E] hover:bg-black/[0.05] font-medium'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <span
                  className={`w-7 h-7 rounded-[8px] flex items-center justify-center shrink-0 ${
                    isOrdersActive ? 'rounded-[9px] bg-white/20 text-white' : 'bg-black/[0.05] text-[#636366]'
                  }`}
                >
                  <FiTruck className="w-4 h-4" />
                </span>
                <span className="nav-text tracking-tight">Đơn hàng</span>
              </div>
            </button>
          )}

          {onOpenCustomersPage && (
            <button
              type="button"
              onClick={onOpenCustomersPage}
              title="Khách hàng"
              aria-label="Khách hàng"
              onMouseEnter={handleMouseEnter('Khách hàng')}
              onMouseLeave={handleMouseLeave}
              className={`nav-link ios-press w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[12px] text-left font-medium cursor-pointer ${
                isCustomersActive
                  ? 'bg-[#007AFF] text-white font-semibold shadow-md shadow-blue-500/25'
                  : 'text-[#1C1C1E] hover:bg-black/[0.05]'
              }`}
            >
              <span
                className={`w-7 h-7 rounded-[8px] flex items-center justify-center shrink-0 ${
                  isCustomersActive ? 'bg-white/20 text-white' : 'bg-black/[0.05] text-[#636366]'
                }`}
              >
                <FiUser className="w-4 h-4" />
              </span>
              <span className="nav-text">Khách hàng</span>
            </button>
          )}

          {!resolvedIsCashier && onOpenSuppliersPage && (
            <button
              type="button"
              onClick={onOpenSuppliersPage}
              title="NCC & Nhập hàng"
              aria-label="NCC & Nhập hàng"
              onMouseEnter={handleMouseEnter('NCC & Nhập hàng')}
              onMouseLeave={handleMouseLeave}
              className={`nav-link ios-press w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[12px] text-left font-medium cursor-pointer ${
                isSuppliersActive
                  ? 'bg-[#007AFF] text-white font-semibold shadow-md shadow-blue-500/25'
                  : 'text-[#1C1C1E] hover:bg-black/[0.05]'
              }`}
            >
              <span
                className={`w-7 h-7 rounded-[8px] flex items-center justify-center shrink-0 ${
                  isSuppliersActive ? 'bg-white/20 text-white' : 'bg-black/[0.05] text-[#636366]'
                }`}
              >
                <FiUsers className="w-4 h-4" />
              </span>
              <span className="nav-text">NCC & Nhập hàng</span>
            </button>
          )}

          <div className="my-2 border-t border-black/[0.06]"></div>

          {/* Nhóm 2: Tài chính & Quản trị */}
          <div className="nav-group-label px-3 pt-1.5 pb-1 text-[11px] font-bold uppercase tracking-wider text-[#8E8E93]">
            Tài chính & Quản trị
          </div>

          {!resolvedIsCashier && onOpenCashbookPage && (
            <button
              type="button"
              onClick={onOpenCashbookPage}
              title="Sổ quỹ"
              aria-label="Sổ quỹ"
              onMouseEnter={handleMouseEnter('Sổ quỹ')}
              onMouseLeave={handleMouseLeave}
              className={`nav-link ios-press w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[12px] text-left font-medium cursor-pointer ${
                isCashbookActive
                  ? 'bg-[#007AFF] text-white font-semibold shadow-md shadow-blue-500/25'
                  : 'text-[#1C1C1E] hover:bg-black/[0.05]'
              }`}
            >
              <span
                className={`w-7 h-7 rounded-[8px] flex items-center justify-center shrink-0 ${
                  isCashbookActive ? 'bg-white/20 text-white' : 'bg-black/[0.05] text-[#636366]'
                }`}
              >
                <FiDollarSign className="w-4 h-4" />
              </span>
              <span className="nav-text">Sổ quỹ</span>
            </button>
          )}

          {!resolvedIsCashier && onOpenStaffPage && (
            <button
              type="button"
              onClick={onOpenStaffPage}
              title="Nhân viên"
              aria-label="Nhân viên"
              onMouseEnter={handleMouseEnter('Nhân viên')}
              onMouseLeave={handleMouseLeave}
              className={`nav-link ios-press w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[12px] text-left font-medium cursor-pointer ${
                isStaffActive
                  ? 'bg-[#007AFF] text-white font-semibold shadow-md shadow-blue-500/25'
                  : 'text-[#1C1C1E] hover:bg-black/[0.05]'
              }`}
            >
              <span
                className={`w-7 h-7 rounded-[8px] flex items-center justify-center shrink-0 ${
                  isStaffActive ? 'bg-white/20 text-white' : 'bg-black/[0.05] text-[#636366]'
                }`}
              >
                <FiUsers className="w-4 h-4" />
              </span>
              <span className="nav-text">Nhân viên</span>
            </button>
          )}

          {onOpenPrintTemplatesPage && (
            <button
              type="button"
              onClick={onOpenPrintTemplatesPage}
              title="Mẫu in"
              aria-label="Mẫu in"
              onMouseEnter={handleMouseEnter('Mẫu in')}
              onMouseLeave={handleMouseLeave}
              className={`nav-link ios-press w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[12px] text-left font-medium cursor-pointer ${
                isPrintTemplatesActive
                  ? 'bg-[#007AFF] text-white font-semibold shadow-md shadow-blue-500/25'
                  : 'text-[#1C1C1E] hover:bg-black/[0.05]'
              }`}
            >
              <span
                className={`w-7 h-7 rounded-[8px] flex items-center justify-center shrink-0 ${
                  isPrintTemplatesActive ? 'bg-white/20 text-white' : 'bg-black/[0.05] text-[#636366]'
                }`}
              >
                <FiPrinter className="w-4 h-4" />
              </span>
              <span className="nav-text">Mẫu in</span>
            </button>
          )}

          
        </nav>
      </div>

      {/* Chân Sidebar: Nút Đăng xuất & Online pill */}
      <div className="h-11 px-3 border-t border-black/[0.06] bg-white/50 flex items-center justify-between text-[12.5px] text-[#636366] shrink-0">
        {onLogout ? (
          <button
            type="button"
            onClick={onLogout}
            title="Đổi cơ sở / Đăng xuất"
            aria-label="Đổi cơ sở / Đăng xuất"
            onMouseEnter={handleMouseEnter('Đăng xuất')}
            onMouseLeave={handleMouseLeave}
            className="ios-press flex items-center gap-1.5 px-2 py-1 rounded-[8px] text-[#D70015] hover:bg-red-500/10 font-semibold text-[12.5px] cursor-pointer transition-colors"
          >
            <FiLogOut className="w-3.5 h-3.5 shrink-0" />
            <span className="nav-text">Đăng xuất</span>
          </button>
        ) : (
          <span className="footer-left-text font-medium text-xs text-[#8E8E93]" />
        )}
        <span
          title={isOnline ? 'Hệ thống trực tuyến' : 'Đang ngoại tuyến (Offline)'}
          aria-label={isOnline ? 'Hệ thống trực tuyến' : 'Đang ngoại tuyến'}
          onMouseEnter={handleMouseEnter(isOnline ? 'Đang kết nối' : 'Ngoại tuyến')}
          onMouseLeave={handleMouseLeave}
          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-bold text-[11.5px] shrink-0 ${
            isOnline ? 'bg-emerald-500/10 text-[#248A3D]' : 'bg-rose-500/10 text-[#D70015]'
          }`}
        >
          <span className={`w-2 h-2 rounded-full ${isOnline ? 'bg-[#34C759] animate-pulse' : 'bg-[#FF3B30]'}`}></span>
          <span className="nav-text">{isOnline ? 'Online' : 'Offline'}</span>
        </span>
      </div>

      {/* Floating Tooltip khi Sidebar thu gọn (Item 5) */}
      {isSidebarCollapsed && hoveredTooltip && (
        <div
          role="tooltip"
          data-testid="sidebar-hover-tooltip"
          style={{ top: `${hoveredTooltip.top}px` }}
          className="fixed left-[80px] -translate-y-1/2 z-[9999] pointer-events-none select-none transition-all duration-150 animate-in fade-in zoom-in-95"
        >
          <div className="bg-[#1C1C1E] text-white text-[12px] font-semibold px-2.5 py-1 rounded-[8px] shadow-xl shadow-black/30 whitespace-nowrap flex items-center relative">
            <span className="absolute -left-1 top-1/2 -translate-y-1/2 border-y-4 border-y-transparent border-r-4 border-r-[#1C1C1E]" />
            {hoveredTooltip.label}
          </div>
        </div>
      )}
    </aside>
  );
});
