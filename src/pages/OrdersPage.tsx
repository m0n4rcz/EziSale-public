import React, { useMemo, useState, useRef, useCallback } from 'react';
import {
  FiCalendar,
  FiCheck,
  FiDownload,
  FiPlus,
  FiPrinter,
  FiSearch,
  FiShoppingCart,
  FiSliders,
  FiX,
  FiArrowLeft,
  FiEye,
  FiClock,
  FiUser
} from 'react-icons/fi';
import type { AdminNavigationHandlers } from '../types/navigation';
import { PosIosSidebar } from '../components/sales/PosIosSidebar';
import { useIsMobile } from '../hooks/useIsMobile';
import { getTableExportUrl } from '../lib/api';
import { formatCurrency, formatDateTime, parseDateTimestamp } from '../lib/format';
import { normalizeSearchText } from '../lib/text';
import type { BusinessOrderState, Customer, InvoiceTab, Product } from '../types/sales';
import { IosDateFilterPopover, type DatePreset } from '../components/common/IosDateFilterPopover';
import { OrderDetailSheetModal } from '../components/modals/OrderDetailSheetModal';
import { useToast } from '../context/ToastContext';

export type OrdersPageProps = AdminNavigationHandlers & {
  orders: BusinessOrderState[];
  customers: Customer[];
  products: Product[];
  isSaving?: boolean;
  onCreateOrderTab?: () => void | Promise<void>;
  onCreateOrder?: (payload: {
    customerId?: string;
    items?: BusinessOrderState['items'];
    paidAmount?: number;
    paymentMethod?: string;
    deliveryDate?: string;
    deliveryAddress?: string;
    note?: string;
    group?: string;
  }) => Promise<BusinessOrderState>;
  onPatchOrder?: (
    id: string,
    payload: Partial<BusinessOrderState> & { customerId?: string }
  ) => Promise<BusinessOrderState>;
  onCompleteOrder?: (id: string) => Promise<BusinessOrderState>;
  onCancelOrder?: (
    id: string,
    options?: { depositHandling?: 'refund' | 'retain'; note?: string }
  ) => Promise<BusinessOrderState>;
  onConvertToInvoice?: (id: string) => Promise<void>;
  onPrintOrder?: (id: string) => Promise<void>;
  onOpenInvoiceViewTab?: (invoice: { id: string }) => void | Promise<void>;
  staffName?: string;
  tabs?: InvoiceTab[];
  activeTabId?: string;
  onSelectTab?: (id: string) => void;
  activeItemCount?: number;
  onOpenCustomerModal?: () => void;
  onOpenReturnInvoiceModal?: () => void;
  onOpenPaymentReceiptModal?: () => void;
  onLogout?: () => void;
};

function formatSplitDateTime(value?: string | number | Date | null) {
  if (!value) return { time: '--', date: '' };
  const str = formatDateTime(value);
  if (!str || str === '--') return { time: '--', date: '' };
  const parts = str.trim().split(/[,\s]+/);
  if (parts.length >= 2) {
    const timePart = parts.find((p) => p.includes(':')) || parts[0];
    const datePart = parts.find((p) => p.includes('/')) || parts[1];
    return { time: timePart, date: datePart };
  }
  return { time: str, date: '' };
}

function getOrderRawStatus(order: BusinessOrderState): 'draft' | 'completed' | 'converted' | 'cancelled' {
  if (order.status) return order.status;
  return 'draft';
}

function getStatusBadge(status: BusinessOrderState['status']) {
  switch (status) {
    case 'completed':
      return {
        label: 'Hoàn thành',
        className: 'bg-emerald-500/10 text-[#248A3D] border-emerald-500/20'
      };
    case 'converted':
      return {
        label: 'Đã tạo hóa đơn',
        className: 'bg-blue-500/10 text-[#007AFF] border-blue-500/20'
      };
    case 'cancelled':
      return {
        label: 'Đã hủy',
        className: 'bg-rose-500/10 text-[#D70015] border-rose-500/20'
      };
    default:
      return {
        label: 'Phiếu tạm',
        className: 'bg-black/[0.05] text-[#636366] border-black/[0.08]'
      };
  }
}

export function OrdersPage(props: OrdersPageProps) {
  const {
    orders = [],
    onCreateOrderTab,
    onConvertToInvoice,
    onCompleteOrder,
    onCancelOrder,
    onPrintOrder,
    staffName,
    tabs,
    activeTabId,
    onSelectTab,
    activeItemCount,
    onOpenCustomerModal,
    onOpenReturnInvoiceModal,
    onOpenPaymentReceiptModal,
    onBackToPos,
    onOpenInvoiceViewTab
  } = props;

  const isMobile = useIsMobile();
  const toast = useToast();
  const filterBtnRef = useRef<HTMLButtonElement>(null);

  // Filter States
  const [query, setQuery] = useState('');
  const [isDateFilterOpen, setIsDateFilterOpen] = useState(false);
  const [datePreset, setDatePreset] = useState<DatePreset>('ALL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'draft' | 'completed' | 'converted' | 'cancelled'>('all');

  // Selected Order for Detail Sheet Modal
  const [sheetDetailOrder, setSheetDetailOrder] = useState<BusinessOrderState | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  // Handle Create Order Click -> Opens invoice out in POS!
  const handleCreateOrderClick = useCallback(() => {
    if (onCreateOrderTab) {
      void onCreateOrderTab();
    } else if (onBackToPos) {
      onBackToPos();
    }
  }, [onCreateOrderTab, onBackToPos]);

  // Filter Orders
  const visibleOrders = useMemo(() => {
    const normalized = normalizeSearchText(query);

    return orders.filter((order) => {
      // 1. Status Filter
      if (statusFilter !== 'all') {
        const raw = getOrderRawStatus(order);
        if (raw !== statusFilter) return false;
      }

      // 2. Query Search
      if (normalized) {
        const searchable = `${order.code} ${order.customer?.name || ''} ${order.customer?.phone || ''} ${order.customer?.code || ''} ${order.note || ''}`;
        if (!normalizeSearchText(searchable).includes(normalized)) {
          return false;
        }
      }

      // 3. Date Filter
      if (startDate || endDate) {
        const orderTime = parseDateTimestamp(order.createdAt || order.invoiceDate);
        if (startDate && orderTime < new Date(startDate + 'T00:00:00').getTime()) return false;
        if (endDate && orderTime > new Date(endDate + 'T23:59:59').getTime()) return false;
      }

      return true;
    });
  }, [orders, query, statusFilter, startDate, endDate]);

  // Financial Summaries
  const { sumTotal, sumPaid, sumBalance } = useMemo(() => {
    return visibleOrders.reduce(
      (acc, order) => {
        const total = (order.items ?? []).reduce((s, it) => s + it.total, 0);
        const paid = order.paidAmount ?? 0;
        acc.sumTotal += total;
        acc.sumPaid += paid;
        acc.sumBalance += Math.max(0, total - paid);
        return acc;
      },
      { sumTotal: 0, sumPaid: 0, sumBalance: 0 }
    );
  }, [visibleOrders]);

  // Status Filter Counts
  const statusPills = useMemo(() => {
    const counts = { all: orders.length, draft: 0, completed: 0, converted: 0, cancelled: 0 };
    orders.forEach((o) => {
      const s = getOrderRawStatus(o);
      if (counts[s] !== undefined) counts[s]++;
    });

    return [
      { id: 'all' as const, label: 'Tất cả', count: counts.all },
      { id: 'completed' as const, label: 'Hoàn thành', count: counts.completed },
      { id: 'converted' as const, label: 'Đã tạo HĐ', count: counts.converted },
      { id: 'draft' as const, label: 'Phiếu tạm', count: counts.draft },
      { id: 'cancelled' as const, label: 'Đã hủy', count: counts.cancelled }
    ];
  }, [orders]);

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#F2F2F7] p-2 md:p-3 font-sans text-neutral-900 antialiased">
      {/* Sidebar Desktop */}
      {!isMobile && (
        <PosIosSidebar
          staffName={staffName}
          activePage="orders"
          activeTabId={activeTabId}
          tabs={tabs}
          onSelectTab={onSelectTab}
          activeItemCount={activeItemCount}
          onBackToPos={props.onBackToPos}
          onOpenDashboard={props.onOpenDashboard}
          onOpenInventoryPage={props.onOpenInventoryPage}
          onOpenInventoryAuditPage={props.onOpenInventoryAuditPage}
          onOpenOrdersPage={props.onOpenOrdersPage}
          onOpenOrderInvoicesPage={props.onOpenOrderInvoicesPage}
          onOpenOrderReturnsPage={props.onOpenOrderReturnsPage}
          onOpenCustomersPage={props.onOpenCustomersPage}
          onOpenSuppliersPage={props.onOpenSuppliersPage}
          onOpenPurchaseOrdersPage={props.onOpenPurchaseOrdersPage}
          onOpenPurchaseReturnsPage={props.onOpenPurchaseReturnsPage}
          onOpenCashbookPage={props.onOpenCashbookPage}
          onOpenReportsPage={props.onOpenReportsPage}
          onOpenStaffPage={props.onOpenStaffPage}
          onOpenPrintTemplatesPage={props.onOpenPrintTemplatesPage}
          onOpenReturnInvoiceModal={onOpenReturnInvoiceModal}
          onOpenPaymentReceiptModal={onOpenPaymentReceiptModal}
          onLogout={props.onLogout}
        />
      )}

      {/* Main Workspace Area (iOS High-End Design) */}
      <main className="flex min-w-0 flex-1 flex-col overflow-hidden gap-2.5">
        {/* Mobile Header (< md) */}
        {isMobile ? (
          <header className="sticky top-0 z-40 flex h-14 shrink-0 items-center justify-between border border-black/[0.06] rounded-[18px] bg-white/90 backdrop-blur-xl px-3 shadow-sm">
            <div className="flex items-center gap-2 min-w-0">
              {onBackToPos && (
                <button
                  type="button"
                  onClick={onBackToPos}
                  className="flex h-9 w-9 items-center justify-center rounded-xl bg-black/[0.05] text-[#1C1C1E] active:bg-black/[0.1] cursor-pointer shrink-0"
                  title="Quay lại POS"
                >
                  <FiArrowLeft size={18} />
                </button>
              )}
              <div className="min-w-0">
                <h1 className="font-bold text-[#1C1C1E] text-sm truncate">
                  Quản lý Đặt hàng
                </h1>
                <div className="text-[11px] text-[#636366] font-semibold tabular-nums">
                  {visibleOrders.length} đơn hiển thị
                </div>
              </div>
            </div>

            <button
              type="button"
              className="flex h-9 items-center gap-1.5 rounded-[10px] bg-[#007AFF] px-3.5 text-xs font-bold text-white shadow-sm shadow-blue-500/20 active:bg-[#0056B3] transition cursor-pointer"
              onClick={handleCreateOrderClick}
            >
              <FiPlus size={15} />
              <span>Đặt hàng</span>
            </button>
          </header>
        ) : (
          /* 1. HEADER CHÍNH (TIÊU ĐỀ + SEGMENTED CONTROLS + NÚT HÀNH ĐỘNG TỪ hoa don.html) */
          <header className="h-[52px] px-3.5 bg-white/85 backdrop-blur-xl border border-black/[0.06] rounded-[18px] flex items-center justify-between gap-3 shrink-0 shadow-sm">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-[10px] bg-[#007AFF]/10 text-[#007AFF] flex items-center justify-center font-bold shrink-0">
                  <FiCalendar size={17} />
                </span>
                <h1 className="font-bold text-[16px] text-[#1C1C1E] tracking-tight truncate">
                  Quản lý Đặt hàng
                </h1>
                <span className="px-2.5 py-0.5 rounded-full bg-black/[0.05] text-[#636366] text-[11.5px] font-bold tabular-nums shrink-0">
                  {visibleOrders.length} / {orders.length} đơn đặt hàng
                </span>
              </div>

              {/* iPadOS Segmented Control: [Đặt hàng (Active)] [Hóa đơn] [Trả hàng] */}
              <div className="hidden md:flex items-center p-0.5 rounded-[10px] bg-[#767680]/[0.1] text-[12px] font-medium ml-1">
                <button
                  type="button"
                  className="ios-press px-3 py-1 rounded-[8px] bg-white text-[#007AFF] font-bold shadow-sm cursor-default"
                >
                  Đặt hàng
                </button>
                <button
                  type="button"
                  onClick={props.onOpenOrderInvoicesPage}
                  className="ios-press px-3 py-1 rounded-[8px] text-[#636366] hover:text-[#1C1C1E] transition cursor-pointer"
                >
                  Hóa đơn
                </button>
                <button
                  type="button"
                  onClick={props.onOpenOrderReturnsPage}
                  className="ios-press px-3 py-1 rounded-[8px] text-[#636366] hover:text-[#1C1C1E] transition cursor-pointer"
                >
                  Trả hàng
                </button>
              </div>
            </div>

            {/* Quick Header Actions: + Đặt hàng (mở hóa đơn ra ngoài POS) & Xuất file */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                aria-label="Đặt hàng"
                className="ios-press h-[34px] px-3.5 rounded-[10px] bg-[#007AFF] hover:bg-[#0056B3] text-white font-bold text-[12.5px] flex items-center gap-1.5 shadow-sm shadow-blue-500/20 cursor-pointer"
                onClick={handleCreateOrderClick}
              >
                <FiPlus size={15} />
                <span>Đặt hàng</span>
              </button>

              <a
                href={getTableExportUrl('orders')}
                onClick={(e) => { e.currentTarget.href = getTableExportUrl('orders'); }}
                download="orders.csv"
                className="ios-press h-[34px] px-3 rounded-[10px] bg-white hover:bg-black/[0.03] border border-black/[0.08] text-[#1C1C1E] font-semibold text-[12.5px] flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                <FiDownload size={14} className="text-[#636366]" />
                <span>Xuất file</span>
              </a>
            </div>
          </header>
        )}

        {/* 2. THANH TÌM KIẾM SPOTLIGHT + BỘ LỌC THỜI GIAN + BỘ LỌC TRẠNG THÁI */}
        <section className="h-[46px] px-3.5 bg-white/85 backdrop-blur-xl border border-black/[0.06] rounded-[16px] flex items-center justify-between gap-3 shrink-0 shadow-sm relative z-20">
          <div className="flex items-center gap-2 flex-1 max-w-xl relative">
            {/* Nút Mở bộ lọc thời gian */}
            <div className="relative">
              <button
                ref={filterBtnRef}
                type="button"
                title="Mở bộ lọc thời gian"
                onClick={() => setIsDateFilterOpen((prev) => !prev)}
                className="ios-press h-[32px] px-3 rounded-[9px] bg-[#767680]/[0.08] hover:bg-[#767680]/[0.14] text-[#1C1C1E] font-semibold text-[12px] flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <FiSliders className="w-3.5 h-3.5 text-[#007AFF]" />
                <span>Mở bộ lọc</span>
                {(startDate || endDate) && <span className="w-2 h-2 rounded-full bg-[#007AFF]" />}
              </button>

              <IosDateFilterPopover
                isOpen={isDateFilterOpen}
                onClose={() => setIsDateFilterOpen(false)}
                preset={datePreset}
                startDate={startDate}
                endDate={endDate}
                onApply={(p, s, e) => {
                  setDatePreset(p);
                  setStartDate(s);
                  setEndDate(e);
                  setIsDateFilterOpen(false);
                }}
                onReset={() => {
                  setDatePreset('ALL');
                  setStartDate('');
                  setEndDate('');
                  setIsDateFilterOpen(false);
                }}
                triggerRef={filterBtnRef}
              />
            </div>

            {/* Input Spotlight Search */}
            <div className="relative flex-1">
              <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8E8E93] w-3.5 h-3.5" />
              <input
                type="text"
                placeholder="Tìm theo mã đơn, khách hàng, SĐT, ghi chú..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="w-full h-[32px] pl-8 pr-7 rounded-[9px] bg-[#767680]/[0.08] text-[12.5px] text-[#1C1C1E] placeholder:text-[#8E8E93] border-none focus:outline-none focus:ring-1 focus:ring-[#007AFF]/40"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[#8E8E93] hover:text-[#1C1C1E]"
                >
                  <FiX size={13} />
                </button>
              )}
            </div>
          </div>

          {/* 3. BỘ LỌC PHÂN LOẠI TRẠNG THÁI PHÍA TRÊN BÊN PHẢI (hoa don.html) */}
          <div className="flex items-center gap-2">
            <div className="hidden sm:flex items-center p-0.5 rounded-[9px] bg-[#767680]/[0.1] text-[11.5px] font-semibold">
              {statusPills.map((pill) => {
                const isActive = statusFilter === pill.id;
                let activeColor = 'text-[#007AFF]';
                if (pill.id === 'draft') activeColor = 'text-[#FF9500]';
                else if (pill.id === 'completed') activeColor = 'text-[#248A3D]';
                else if (pill.id === 'converted') activeColor = 'text-[#007AFF]';
                else if (pill.id === 'cancelled') activeColor = 'text-[#FF3B30]';

                return (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setStatusFilter(pill.id)}
                    className={`ios-press px-2.5 py-1 rounded-[7px] transition cursor-pointer select-none flex items-center ${
                      isActive
                        ? `bg-white ${activeColor} font-bold shadow-sm`
                        : 'text-[#636366] hover:text-[#1C1C1E]'
                    }`}
                  >
                    <span>{pill.label} ({pill.count})</span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* 3. BẢNG DỮ LIỆU ĐẶT HÀNG CHUẨN SỐ HỌC TÀI CHÍNH */}
        <section className="flex-1 min-h-0 bg-white/90 backdrop-blur-xl border border-black/[0.06] rounded-[20px] overflow-hidden flex flex-col shadow-sm">
          {isMobile ? (
            /* Mobile Cards */
            <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
              {visibleOrders.length > 0 ? (
                visibleOrders.map((order) => {
                  const total = (order.items ?? []).reduce((s, it) => s + it.total, 0);
                  const statusInfo = getStatusBadge(order.status);
                  return (
                    <div
                      key={order.id}
                      onClick={() => setSheetDetailOrder(order)}
                      className="p-3.5 bg-white rounded-[16px] border border-black/[0.06] shadow-sm active:bg-black/[0.02] cursor-pointer space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-bold text-[#007AFF] text-sm">
                          {order.code}
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold border ${statusInfo.className}`}>
                          {statusInfo.label}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[#1C1C1E]">{order.customer?.name || 'Khách lẻ'}</span>
                        <span className="font-bold tabular-nums text-sm text-[#1C1C1E]">{formatCurrency(total)}</span>
                      </div>
                      <div className="text-[11px] text-[#8E8E93] flex items-center justify-between">
                        <span>{formatDateTime(order.createdAt || order.invoiceDate)}</span>
                        {order.deliveryDate && <span>Hẹn: {order.deliveryDate}</span>}
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="py-12 text-center text-neutral-400 text-sm">
                  Không tìm thấy đơn đặt hàng nào
                </div>
              )}
            </div>
          ) : (
            /* Desktop High-Density Table */
            <div className="flex-1 overflow-y-auto overflow-x-hidden min-h-0 custom-scrollbar will-change-scroll">
              <table className="w-full border-collapse text-left table-fixed min-w-full">
                <thead className="sticky top-0 z-10 w-full min-w-full border-b border-black/[0.08] bg-[#F7F7FA] text-[11px] font-bold uppercase tracking-wider text-[#636366] select-none">
                  <tr>
                    <th className="py-3 pl-4 pr-3 w-[130px] min-w-0 truncate" title="Mã đặt hàng">MÃ ĐẶT HÀNG</th>
                    <th className="py-3 px-3 w-[120px] min-w-0 whitespace-nowrap" title="Thời gian">THỜI GIAN</th>
                    <th className="py-3 px-3 min-w-[180px] truncate" title="Khách hàng">KHÁCH HÀNG</th>
                    <th className="py-3 px-3 w-[120px] min-w-0 truncate" title="Hẹn giao hàng">HẸN GIAO</th>
                    <th className="py-3 px-3 w-[120px] text-right min-w-0 truncate" title="Tổng tiền đơn">TỔNG TIỀN ĐƠN</th>
                    <th className="py-3 px-3 w-[120px] text-right min-w-0 truncate" title="Tiền cọc / Đã trả">TIỀN CỌC</th>
                    <th className="py-3 px-3 w-[120px] text-right min-w-0 truncate" title="Còn phải thu">CÒN PHẢI THU</th>
                    <th className="py-3 pr-4 pl-3 w-[120px] text-center min-w-0 whitespace-nowrap" title="Trạng thái">TRẠNG THÁI</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05] text-[13px]">
                  {visibleOrders.length > 0 ? (
                    visibleOrders.map((order) => {
                      const total = (order.items ?? []).reduce((s, it) => s + it.total, 0);
                      const paid = order.paidAmount ?? 0;
                      const balance = Math.max(0, total - paid);
                      const dt = formatSplitDateTime(order.createdAt || order.invoiceDate);
                      const statusInfo = getStatusBadge(order.status);
                      const isSelected = sheetDetailOrder?.id === order.id;

                      return (
                        <tr
                          key={order.id}
                          onClick={() => setSheetDetailOrder(order)}
                          className={`hover:bg-[#F2F7FF] transition cursor-pointer select-none ${
                            isSelected ? 'bg-blue-50/70' : 'bg-white'
                          }`}
                        >
                          <td className="py-3 pl-4 pr-3 w-[130px] min-w-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSheetDetailOrder(order);
                              }}
                              className="font-bold text-[#007AFF] hover:underline tracking-tight text-[13px] font-mono truncate block text-left cursor-pointer"
                              title={order.code}
                            >
                              {order.code}
                            </button>
                          </td>
                          <td className="py-3 px-3 leading-tight whitespace-nowrap">
                            <div className="font-semibold text-[#1C1C1E] text-[13px]">{dt.time}</div>
                            <div className="font-mono text-[11px] text-[#8E8E93]">{dt.date}</div>
                          </td>
                          <td className="py-3 px-3 truncate">
                            <div className="font-bold text-[#1C1C1E] truncate max-w-[220px]" title={order.customer?.name}>
                              {order.customer?.name || 'Khách lẻ'}
                            </div>
                            {order.customer?.phone && (
                              <div className="text-[11px] text-[#8E8E93] font-mono">{order.customer.phone}</div>
                            )}
                          </td>
                          <td className="py-3 px-3 truncate text-[12px] text-[#636366]">
                            {order.deliveryDate ? (
                              <span className="inline-flex items-center gap-1 font-medium text-[#007AFF]">
                                <FiClock size={11} /> {order.deliveryDate}
                              </span>
                            ) : (
                              <span className="text-[#C7C7CC]">--</span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right font-extrabold tabular-nums font-mono text-[14px] text-[#1C1C1E]">
                            {formatCurrency(total)}
                          </td>
                          <td className="py-3 px-3 text-right font-bold tabular-nums font-mono text-[13.5px] text-[#34C759]">
                            {formatCurrency(paid)}
                          </td>
                          <td className="py-3 px-3 text-right font-bold tabular-nums font-mono text-[13.5px] text-[#007AFF]">
                            {formatCurrency(balance)}
                          </td>
                          <td className="py-3 pr-4 pl-3 text-center whitespace-nowrap w-[120px] min-w-0">
                            <span
                              className={`inline-flex min-w-[76px] justify-center whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-bold leading-normal ${
                                order.status === 'completed'
                                  ? 'bg-[#34C759]/[0.12] text-[#248A3D]'
                                  : order.status === 'converted'
                                  ? 'bg-[#007AFF]/[0.12] text-[#007AFF]'
                                  : order.status === 'cancelled'
                                  ? 'bg-neutral-200 text-neutral-600'
                                  : 'bg-[#FF9500]/[0.12] text-[#B25000]'
                              }`}
                            >
                              {statusInfo.label}
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={8} className="py-16 text-center text-[#8E8E93] text-sm">
                        Không tìm thấy đơn đặt hàng nào phù hợp.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* TFOOT TỔNG KẾT DOANH THU & TIỀN CỌC */}
          <footer className="bg-[#F9F9FB] border-t border-black/[0.08] font-bold text-[12.5px] text-[#1C1C1E] py-2.5 px-4 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-3">
              <span className="uppercase tracking-wider text-[11px] text-[#8E8E93]">TỔNG CỘNG</span>
              <span className="text-[#8E8E93] text-[11.5px] tabular-nums">{visibleOrders.length} đơn đặt hàng</span>
            </div>
            <div className="flex items-center gap-6">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-[#8E8E93] font-medium">Tổng tiền đặt:</span>
                <span className="tabular-nums font-extrabold text-[13.5px] text-[#1C1C1E]">{formatCurrency(sumTotal)}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-[#8E8E93] font-medium">Tiền cọc đã thu:</span>
                <span className="tabular-nums font-extrabold text-[13.5px] text-[#34C759]">{formatCurrency(sumPaid)}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-[#8E8E93] font-medium">Còn phải thu:</span>
                <span className="tabular-nums font-extrabold text-[13.5px] text-[#007AFF]">{formatCurrency(sumBalance)}</span>
              </div>
            </div>
          </footer>
        </section>
      </main>

      {/* MODAL CHI TIẾT ĐƠN ĐẶT HÀNG (OrderDetailSheetModal) */}
      <OrderDetailSheetModal
        order={sheetDetailOrder}
        onClose={() => setSheetDetailOrder(null)}
        onConvertToInvoice={async (id) => {
          setIsProcessing(true);
          try {
            if (onConvertToInvoice) {
              await onConvertToInvoice(id);
              toast.success('Đã chuyển đơn đặt hàng sang hóa đơn bán hàng!');
            }
            setSheetDetailOrder(null);
          } catch (error) {
            const msg = error instanceof Error ? error.message : 'Không thể chuyển đơn đặt hàng sang hóa đơn.';
            toast.error(msg);
          } finally {
            setIsProcessing(false);
          }
        }}
        onCompleteOrder={async (id) => {
          setIsProcessing(true);
          try {
            if (onCompleteOrder) {
              const completed = await onCompleteOrder(id);
              toast.success(`Đã hoàn thành đơn đặt hàng ${completed?.code || ''} thành công!`);
            }
            setSheetDetailOrder(null);
          } catch (error) {
            const msg = error instanceof Error ? error.message : 'Không thể hoàn thành đơn đặt hàng.';
            toast.error(msg);
          } finally {
            setIsProcessing(false);
          }
        }}
        onCancelOrder={async (id, options) => {
          setIsProcessing(true);
          try {
            if (onCancelOrder) {
              const cancelled = await onCancelOrder(id, options);
              toast.success(`Đã hủy đơn đặt hàng ${cancelled?.code || ''} thành công!`);
            }
            setSheetDetailOrder(null);
          } catch (error) {
            const msg = error instanceof Error ? error.message : 'Không thể hủy đơn đặt hàng.';
            toast.error(msg);
          } finally {
            setIsProcessing(false);
          }
        }}
        onPrintOrder={onPrintOrder}
        onViewInvoice={async (invoiceId) => {
          setSheetDetailOrder(null);
          if (onOpenInvoiceViewTab) {
            await onOpenInvoiceViewTab({ id: invoiceId });
          } else if (props.onOpenOrderInvoicesPage) {
            props.onOpenOrderInvoicesPage();
          }
        }}
        isProcessing={isProcessing}
      />
    </div>
  );
}
