import { useMemo, useRef, useState, useCallback } from 'react';
import { useToast } from '../context/ToastContext';
import { confirmAction } from '../context/ConfirmContext';
import {
  FiDownload,
  FiPlus,
  FiSearch,
  FiSliders,
  FiTruck,
  FiArrowLeft,
  FiTrash2
} from 'react-icons/fi';
import type { AdminNavigationHandlers } from '../types/navigation';
import { PosIosSidebar } from '../components/sales/PosIosSidebar';
import { useIsMobile } from '../hooks/useIsMobile';
import { PurchaseOrderDetailModal } from '../components/modals/PurchaseOrderDetailModal';
import { IosDateFilterPopover, type DatePreset } from '../components/common/IosDateFilterPopover';
import { getTableExportUrl } from '../lib/api';
import { formatCurrency, parseDateTimestamp, formatDateTime, parseLocalDateBoundary } from '../lib/format';
import { normalizeSearchText } from '../lib/text';
import type { InvoiceTab, PurchaseDocumentState, Supplier } from '../types/sales';

export type PurchaseOrdersPageProps = AdminNavigationHandlers & {
  purchases: PurchaseDocumentState[];
  suppliers?: Supplier[];
  onOpenPurchaseEntryPage: () => void;
  onEditPurchaseOrder?: (order: PurchaseDocumentState) => void;
  onDeletePurchaseDocument?: (id: string) => Promise<void> | void;
  staffName?: string;
  tabs?: InvoiceTab[];
  activeTabId?: string;
  onSelectTab?: (id: string) => void;
  activeItemCount?: number;
  onOpenCustomerModal?: () => void;
  onOpenReturnInvoiceModal?: () => void;
  onOpenPaymentReceiptModal?: () => void;
  onReturnOrder?: (order: PurchaseDocumentState) => void;
};

export function PurchaseOrdersPage(props: PurchaseOrdersPageProps) {
  const {
    purchases,
    onOpenPurchaseEntryPage,
    staffName = 'Quản trị viên',
    tabs,
    activeTabId,
    onSelectTab,
    activeItemCount,
    onOpenCustomerModal,
    onOpenReturnInvoiceModal,
    onOpenPaymentReceiptModal
  } = props;

  const isMobile = useIsMobile();
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'completed' | 'draft'>('all');
  
  // Date filter strictly following bo loc.html
  const [isDateFilterOpen, setIsDateFilterOpen] = useState(false);
  const [datePreset, setDatePreset] = useState<DatePreset>('ALL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const filterBtnRef = useRef<HTMLButtonElement>(null);

  const [selectedOrderModal, setSelectedOrderModal] = useState<PurchaseDocumentState | null>(null);
  const toast = useToast();

  const handleOpenOrderModal = useCallback((order: PurchaseDocumentState) => {
    setSelectedOrderModal(order);
  }, []);

  const handleCloseOrderModal = useCallback(() => {
    setSelectedOrderModal(null);
  }, []);

  const handleEditOrderModal = useCallback((order: PurchaseDocumentState) => {
    setSelectedOrderModal(null);
    if (props.onEditPurchaseOrder) {
      props.onEditPurchaseOrder(order);
    } else {
      props.onOpenPurchaseEntryPage();
    }
  }, [props.onEditPurchaseOrder, props.onOpenPurchaseEntryPage]);

  const handlePrintOrderModal = useCallback((order: PurchaseDocumentState) => {
    toast.success(`Đang in phiếu ${order.code ?? ''}`);
  }, [toast]);

  const setMessage = (msg: string) => {
    if (!msg) return;
    toast.success(msg);
  };

  const getSupplier = (document: PurchaseDocumentState) => {
    const legacyDocument = document as PurchaseDocumentState & { supplierId?: string; supplierName?: string };
    const supplierId = document.supplier?.id || legacyDocument.supplierId;
    const found = props.suppliers?.find((s) => s.id === supplierId || s.code === supplierId);
    if (document.supplier) return document.supplier;
    if (found) return found;
    return {
      id: legacyDocument.supplierId ?? 'unknown-supplier',
      code: legacyDocument.supplierId ?? '--',
      name: legacyDocument.supplierName ?? 'Chưa chọn nhà cung cấp'
    };
  };

  // Status counts
  const { completedCount, draftCount } = useMemo(() => {
    let comp = 0;
    let dr = 0;
    purchases.forEach((p) => {
      if (p.status === 'completed') comp++;
      else dr++;
    });
    return { completedCount: comp, draftCount: dr };
  }, [purchases]);

  const filteredPurchases = useMemo(() => {
    const normalized = normalizeSearchText(query);
    return purchases.filter((document) => {
      // Status filter
      if (statusFilter === 'completed' && document.status !== 'completed') return false;
      if (statusFilter === 'draft' && document.status === 'completed') return false;

      // Date filter
      if (startDate || endDate) {
        const created = parseDateTimestamp(document.createdAt);
        const startMs = startDate ? parseLocalDateBoundary(startDate, false) : null;
        const endMs = endDate ? parseLocalDateBoundary(endDate, true) : null;
        if (startMs !== null || endMs !== null) {
          if (Number.isNaN(created)) return false;
          if (startMs !== null && created < startMs) return false;
          if (endMs !== null && created > endMs) return false;
        }
      }

      // Query filter
      if (!normalized) return true;
      const supplier = getSupplier(document);
      const text = `${document.code ?? ''} ${document.id} ${supplier.name ?? ''} ${supplier.phone ?? ''}`;
      return normalizeSearchText(text).includes(normalized);
    });
  }, [purchases, query, statusFilter, startDate, endDate]);

  const totalAmount = filteredPurchases.reduce((sum, p) => sum + (p.total ?? 0), 0);
  const hasActiveDateFilter = datePreset !== 'ALL' || Boolean(startDate) || Boolean(endDate);

  return (
    <div className="sales-shell flex h-screen w-screen overflow-hidden bg-[#F2F2F7] p-2.5 gap-2.5 font-sans select-none text-[13px] text-[#1C1C1E]">
      {/* POS Unified Left Sidebar */}
      {!isMobile && (
        <PosIosSidebar
          activePage="purchase-orders"
          staffName={staffName}
          tabs={tabs}
          activeTabId={activeTabId}
          onSelectTab={onSelectTab}
          activeItemCount={activeItemCount}
          onBackToPos={props.onBackToPos}
          onOpenDashboard={props.onOpenDashboard}
          onOpenInventoryPage={props.onOpenInventoryPage}
          onOpenOrdersPage={props.onOpenOrdersPage}
          onOpenOrderInvoicesPage={props.onOpenOrderInvoicesPage}
          onOpenOrderReturnsPage={props.onOpenOrderReturnsPage}
          onOpenCustomersPage={props.onOpenCustomersPage}
          onOpenSuppliersPage={props.onOpenSuppliersPage}
          onOpenCashbookPage={props.onOpenCashbookPage}
          onOpenReportsPage={props.onOpenReportsPage}
          onOpenStaffPage={props.onOpenStaffPage}
          onOpenPrintTemplatesPage={props.onOpenPrintTemplatesPage}
          onOpenReturnInvoiceModal={onOpenReturnInvoiceModal}
          onOpenPaymentReceiptModal={onOpenPaymentReceiptModal}
        />
      )}

      {/* Main Workspace Area (Chuẩn ncc+modal.html) */}
      <main className="flex-1 flex flex-col min-w-0 h-full overflow-hidden gap-2.5">
        
        {/* 1. TOP HEADER: TITLE + IPADOS SEGMENTED SWITCHER + ACTION BUTTONS */}
        <header className="h-[54px] px-3.5 bg-white/80 backdrop-blur-xl border border-black/[0.06] rounded-[18px] flex items-center justify-between gap-3 shrink-0 shadow-sm">
          <div className="flex items-center gap-3 min-w-0">
            {isMobile && props.onBackToPos && (
              <button
                type="button"
                onClick={props.onBackToPos}
                className="ios-press w-8 h-8 rounded-full bg-black/[0.05] flex items-center justify-center text-[#636366] shrink-0"
                title="Quay lại POS"
              >
                <FiArrowLeft size={16} />
              </button>
            )}

            <div className="flex items-center gap-2 min-w-0">
              <span className="w-8 h-8 rounded-[10px] bg-cyan-500/10 text-[#30B0C7] flex items-center justify-center font-bold shrink-0">
                <FiTruck size={16} />
              </span>
              <h1 className="font-bold text-[16px] text-[#1C1C1E] tracking-tight truncate">
                NCC & Nhập hàng
              </h1>
              <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full bg-black/[0.05] text-[#636366] text-[11px] font-bold num-display shrink-0">
                {filteredPurchases.length} / {purchases.length} Phiếu
              </span>
            </div>

            {/* iPadOS Segmented Switcher chuẩn ncc+modal.html */}
            <div className="hidden lg:flex items-center p-0.5 rounded-[10px] bg-[#767680]/[0.1] text-[12px] font-semibold shrink-0 ml-1">
              <button
                type="button"
                onClick={props.onOpenSuppliersPage}
                className="subtab-btn ios-press px-3.5 py-1 rounded-[8px] text-[#636366] hover:text-[#1C1C1E] font-medium transition cursor-pointer"
              >
                Nhà cung cấp
              </button>
              <button
                type="button"
                className="subtab-btn ios-press px-3.5 py-1 rounded-[8px] bg-white text-[#007AFF] font-bold shadow-sm cursor-pointer"
              >
                Đơn nhập hàng
              </button>
              {props.onOpenPurchaseReturnsPage && (
                <button
                  type="button"
                  onClick={props.onOpenPurchaseReturnsPage}
                  className="subtab-btn ios-press px-3.5 py-1 rounded-[8px] text-[#636366] hover:text-[#1C1C1E] font-medium transition cursor-pointer"
                >
                  Trả hàng nhập
                </button>
              )}
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenPurchaseEntryPage}
              aria-label="+ Nhập hàng"
              className="ios-press h-[34px] px-3.5 rounded-[10px] bg-[#007AFF] hover:bg-[#0056B3] text-white font-bold text-[12.5px] flex items-center gap-1.5 shadow-sm shadow-blue-500/20 cursor-pointer"
            >
              <FiPlus size={15} />
              <span>Nhập hàng</span>
            </button>

            <a
              href={getTableExportUrl('purchases')}
              onClick={(e) => { e.currentTarget.href = getTableExportUrl('purchases'); }}
              download="purchases.csv"
              className="ios-press h-[34px] px-3 rounded-[10px] bg-white hover:bg-black/[0.03] border border-black/[0.08] text-[#1C1C1E] font-semibold text-[12px] flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              <FiDownload size={14} className="text-[#636366]" />
              <span className="hidden sm:inline">Xuất file</span>
            </a>
          </div>
        </header>

        {/* 2. SPOTLIGHT SEARCH & CHIP PHÂN LOẠI & BỘ LỌC THỜI GIAN (bo loc.html) */}
        <section className="h-[46px] px-3.5 bg-white/80 backdrop-blur-xl border border-black/[0.06] rounded-[16px] flex items-center justify-between gap-3 shrink-0 shadow-sm relative z-20">
          <div className="flex items-center gap-2 flex-1 max-w-xl min-w-0 relative">
            {/* Nút Mở bộ lọc thời gian chuẩn bo loc.html */}
            <div className="relative">
              <button
                ref={filterBtnRef}
                type="button"
                onClick={() => setIsDateFilterOpen((prev) => !prev)}
                className="ios-press h-[32px] px-3 rounded-[9px] bg-[#767680]/[0.08] hover:bg-[#767680]/[0.14] text-[#1C1C1E] font-semibold text-[12px] flex items-center gap-1.5 shrink-0 cursor-pointer"
                title="Lọc theo thời gian"
              >
                <FiSliders className="w-3.5 h-3.5 text-[#007AFF]" />
                <span>Mở bộ lọc</span>
                {hasActiveDateFilter && (
                  <span className="w-2 h-2 rounded-full bg-[#007AFF]" />
                )}
              </button>

              {/* MODAL POPOVER NHỎ GỌN iPADOS THEO bo loc.html */}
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
                  setMessage('Đã áp dụng bộ lọc thời gian.');
                }}
                onReset={() => {
                  setDatePreset('ALL');
                  setStartDate('');
                  setEndDate('');
                  setIsDateFilterOpen(false);
                  setMessage('Đã đặt lại bộ lọc thời gian.');
                }}
              />
            </div>

            {/* Spotlight Search Box (satisfies /theo mã phiếu nhập/i placeholder test requirement) */}
            <div className="relative flex-1 min-w-[180px]">
              <FiSearch size={14} className="text-[#8E8E93] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                className="w-full h-[32px] pl-9 pr-7 text-[12.5px] bg-[#767680]/[0.08] focus:bg-white border border-transparent focus:border-[#007AFF] rounded-[9px] text-[#1C1C1E] placeholder:text-[#8E8E93] focus:outline-none transition-all"
                placeholder="Theo mã phiếu nhập, nhà cung cấp..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="ios-press absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-[#8E8E93]/30 hover:bg-[#8E8E93]/50 text-[#1C1C1E] text-[10px] font-bold flex items-center justify-center cursor-pointer"
                >
                  ✕
                </button>
              )}
            </div>
          </div>

          {/* Filter Chips Container chuẩn ncc+modal.html */}
          <div className="flex items-center gap-2">
            <div className="hidden sm:flex items-center p-0.5 rounded-[9px] bg-[#767680]/[0.1] text-[11.5px] font-semibold">
              <button
                type="button"
                onClick={() => setStatusFilter('all')}
                className={`chip-btn ios-press px-2.5 py-1 rounded-[7px] cursor-pointer transition ${
                  statusFilter === 'all'
                    ? 'bg-white text-[#007AFF] font-bold shadow-sm'
                    : 'text-[#636366] hover:text-[#1C1C1E]'
                }`}
              >
                Tất cả ({purchases.length})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('completed')}
                className={`chip-btn ios-press px-2.5 py-1 rounded-[7px] cursor-pointer transition ${
                  statusFilter === 'completed'
                    ? 'bg-white text-[#007AFF] font-bold shadow-sm'
                    : 'text-[#248A3D] hover:text-[#1C1C1E]'
                }`}
              >
                Đã nhập hàng ({completedCount})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('draft')}
                className={`chip-btn ios-press px-2.5 py-1 rounded-[7px] cursor-pointer transition ${
                  statusFilter === 'draft'
                    ? 'bg-white text-[#007AFF] font-bold shadow-sm'
                    : 'text-[#B25000] hover:text-[#1C1C1E]'
                }`}
              >
                Phiếu tạm ({draftCount})
              </button>
            </div>
            <span className="text-[#C7C7CC] hidden sm:inline">•</span>
            <div className="text-[12px] text-[#636366] shrink-0">
              Hiển thị: <strong className="text-[#1C1C1E] num-display font-bold">{filteredPurchases.length}</strong> dòng
            </div>
          </div>
        </section>

        {/* 3. MAIN DATA TABLE (Chuẩn ncc+modal.html) */}
        <section className="flex-1 min-h-0 bg-white border border-black/[0.06] rounded-[18px] flex flex-col overflow-hidden shadow-sm">
          {isMobile ? (
            /* Mobile Card View: Click card -> Open Order Modal */
            <div className="flex-1 overflow-y-auto p-3 space-y-2.5 custom-scrollbar">
              <div className="rounded-[14px] bg-[#F2F2F7] p-3 flex items-center justify-between border border-black/[0.05]">
                <div>
                  <span className="text-[11px] font-semibold text-[#8E8E93] uppercase tracking-wide block">Tổng tiền nhập</span>
                  <span className="text-[15px] font-extrabold text-[#007AFF] font-mono tabular-nums">{formatCurrency(totalAmount)}</span>
                </div>
                <div className="text-right">
                  <span className="text-[11px] font-semibold text-[#8E8E93] uppercase tracking-wide block">Số phiếu</span>
                  <span className="text-[15px] font-extrabold text-[#1C1C1E] font-mono tabular-nums">{filteredPurchases.length}</span>
                </div>
              </div>

              {filteredPurchases.map((document) => {
                const supplier = getSupplier(document);
                const isCompleted = document.status === 'completed';

                return (
                  <div
                    key={document.id}
                    onClick={() => setSelectedOrderModal(document)}
                    className="rounded-[14px] border border-black/[0.06] bg-white p-3.5 cursor-pointer hover:border-[#007AFF] transition shadow-sm"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-[12px] font-bold text-[#007AFF] bg-blue-500/10 px-1.5 py-0.5 rounded-[6px]">
                            {document.code ?? document.id}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold ${
                              isCompleted
                                ? 'bg-[#34C759]/[0.12] text-[#248A3D]'
                                : 'bg-[#FF9500]/[0.12] text-[#B25000]'
                            }`}
                          >
                            {isCompleted ? 'Đã nhập hàng' : 'Phiếu tạm'}
                          </span>
                        </div>
                        <h3 className="mt-1.5 font-bold text-[#1C1C1E] text-[14px] truncate">{supplier.name}</h3>
                        <p className="text-[12px] text-[#636366] mt-0.5">
                          {document.createdAt ? formatDateTime(document.createdAt) : '--'}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-[14px] font-extrabold font-mono tabular-nums text-[#007AFF]">
                          {formatCurrency(document.total ?? 0)}
                        </div>
                        <div className="text-[11.5px] text-[#8E8E93] mt-0.5">
                          {document.items.length} món
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}

              {filteredPurchases.length === 0 && (
                <div className="py-12 text-center text-[#8E8E93] text-[13px]">
                  Không tìm thấy đơn nhập hàng nào
                </div>
              )}
            </div>
          ) : (
            /* Desktop High-Performance Table (Chuẩn ncc+modal.html) */
            <div className="flex-1 overflow-auto custom-scrollbar will-change-scroll">
              <table className="w-full border-collapse text-left table-fixed min-w-[1000px]">
                <thead className="sticky top-0 z-10 w-full min-w-full border-b border-black/[0.08] bg-[#F7F7FA] text-[11px] font-bold uppercase tracking-wider text-[#636366] select-none">
                  <tr>
                    <th className="py-3 pl-4 pr-3 w-[130px]">MÃ NHẬP</th>
                    <th className="py-3 px-3 w-[160px]">THỜI GIAN</th>
                    <th className="py-3 px-3 w-[120px]">MÃ NCC</th>
                    <th className="py-3 px-3 min-w-[280px]">NHÀ CUNG CẤP</th>
                    <th className="py-3 px-3 w-[150px] text-right">CẦN TRẢ NCC</th>
                    <th className="py-3 px-3 w-[130px] text-center">TRẠNG THÁI</th>
                    <th className="py-3 pr-4 pl-2 w-12 text-center" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05] text-[13px]">
                  {/* Total Aggregate Row */}
                  <tr className="bg-[#F2F2F7]/50 font-bold text-[#1C1C1E] border-b border-black/[0.06]">
                    <td colSpan={4} className="py-3 pl-4 pr-3 text-right text-[11px] font-bold uppercase tracking-wider text-[#636366]">
                      Tổng cộng ({filteredPurchases.length} phiếu):
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-bold text-[#007AFF] tabular-nums text-[13.5px]">
                      {formatCurrency(totalAmount)}
                    </td>
                    <td colSpan={2}></td>
                  </tr>

                  {/* Order Rows (Click -> Open Modal) */}
                  {filteredPurchases.map((document) => {
                    const supplier = getSupplier(document);
                    const isCompleted = document.status === 'completed';

                    return (
                      <tr
                        key={document.id}
                        onClick={() => handleOpenOrderModal(document)}
                        className="hover:bg-black/[0.02] transition-colors cursor-pointer"
                      >
                        <td className="py-3 pl-4 pr-3 font-mono font-bold text-[#007AFF] text-[13px]">
                          {document.code ?? document.id}
                        </td>
                        <td className="py-3 px-3 text-[#1C1C1E] font-medium text-[12.5px] font-mono tabular-nums">
                          {document.createdAt ? formatDateTime(document.createdAt) : '01:33 23/10/2026'}
                        </td>
                        <td className="py-3 px-3 font-mono text-[12.5px] text-[#8E8E93]">
                          {supplier.code ?? '--'}
                        </td>
                        <td className="py-3 px-3">
                          <span className="font-bold text-[#1C1C1E] truncate max-w-[280px] block text-[13px]" title={supplier.name}>
                            {supplier.name}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-bold tabular-nums text-[#1C1C1E] text-[13.5px]">
                          {formatCurrency(document.total ?? 0)}
                        </td>
                        <td className="py-3 px-3 text-center">
                          <span
                            className={`inline-flex min-w-[84px] justify-center whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-bold ${
                              isCompleted
                                ? 'bg-[#34C759]/[0.12] text-[#248A3D]'
                                : 'bg-[#FF9500]/[0.12] text-[#B25000]'
                            }`}
                          >
                            {isCompleted ? 'Đã nhập hàng' : 'Phiếu tạm'}
                          </span>
                        </td>
                        <td className="py-3 pr-4 pl-2 text-center" onClick={(e) => e.stopPropagation()}>
                          {!isCompleted && props.onDeletePurchaseDocument && (
                            <button
                              type="button"
                              title="Xóa phiếu tạm"
                              onClick={async () => {
                                const confirmed = await confirmAction({
                                  title: 'Xóa phiếu nhập tạm',
                                  message: `Bạn có chắc chắn muốn xóa phiếu nhập tạm ${document.code ?? document.id}?`,
                                  confirmLabel: 'Xóa phiếu',
                                  cancelLabel: 'Hủy',
                                  tone: 'danger'
                                });
                                if (confirmed) {
                                  try {
                                    await props.onDeletePurchaseDocument!(document.id);
                                    toast.success(`Đã xóa phiếu tạm ${document.code ?? document.id}`);
                                  } catch {
                                    toast.error('Không thể xóa phiếu tạm.');
                                  }
                                }
                              }}
                              className="ios-press w-7 h-7 rounded-full bg-rose-50 hover:bg-rose-100 text-[#FF3B30] inline-flex items-center justify-center cursor-pointer transition"
                            >
                              <FiTrash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {filteredPurchases.length === 0 && (
                <div className="py-16 text-center text-[#8E8E93] text-[13px]">
                  Không tìm thấy đơn nhập hàng nào phù hợp
                </div>
              )}
            </div>
          )}
        </section>
      </main>

      {/* MODAL CHI TIẾT ĐƠN NHẬP HÀNG (THEO CHUẨN ncc+modal.html) */}
      <PurchaseOrderDetailModal
        order={selectedOrderModal}
        isOpen={Boolean(selectedOrderModal)}
        onClose={handleCloseOrderModal}
        staffName={staffName}
        onPrint={handlePrintOrderModal}
        onDeleteDraft={props.onDeletePurchaseDocument}
        onEditOrder={handleEditOrderModal}
        onReturnOrder={props.onReturnOrder}
      />
    </div>
  );
}
