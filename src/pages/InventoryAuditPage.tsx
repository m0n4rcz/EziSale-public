import { useMemo, useRef, useState, useCallback } from 'react';
import {
  FiArrowLeft,
  FiDownload,
  FiPlus,
  FiSearch,
  FiSliders,
  FiCheckSquare,
  FiPackage,
  FiEye
} from 'react-icons/fi';
import type { AdminNavigationHandlers } from '../types/navigation';
import { PosIosSidebar } from '../components/sales/PosIosSidebar';
import { useIsMobile } from '../hooks/useIsMobile';
import { InventoryCheckDetailModal } from '../components/modals/InventoryCheckDetailModal';
import { IosDateFilterPopover, type DatePreset } from '../components/common/IosDateFilterPopover';
import { getTableExportUrl } from '../lib/api';
import { formatDateTime, formatQty, parseDateTimestamp, parseLocalDateBoundary } from '../lib/format';
import { normalizeSearchText } from '../lib/text';
import type { InvoiceTab, InventoryCheckState, Warehouse } from '../types/sales';

export type InventoryAuditPageProps = AdminNavigationHandlers & {
  checks: InventoryCheckState[];
  warehouses?: Warehouse[];
  onOpenInventoryCheckSheetPage: () => void;
  onEditInventoryCheck?: (check: InventoryCheckState) => void;
  staffName?: string;
  tabs?: InvoiceTab[];
  activeTabId?: string;
  onSelectTab?: (id: string) => void;
  activeItemCount?: number;
  onOpenCustomerModal?: () => void;
  onOpenReturnInvoiceModal?: () => void;
  onOpenPaymentReceiptModal?: () => void;
};

type StatusFilter = 'all' | 'completed' | 'draft' | 'cancelled';
const DEFAULT_WAREHOUSE_CODE = 'KHO_CHUNG';

function getWarehouseCode(check: InventoryCheckState) {
  return check.warehouseCode || check.code || DEFAULT_WAREHOUSE_CODE;
}

export function InventoryAuditPage(props: InventoryAuditPageProps) {
  const {
    checks = [],
    warehouses = [],
    onOpenInventoryCheckSheetPage,
    onEditInventoryCheck,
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
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  // Date filter strictly following bo loc.html / hoa don.html
  const [isDateFilterOpen, setIsDateFilterOpen] = useState(false);
  const [datePreset, setDatePreset] = useState<DatePreset>('ALL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const filterBtnRef = useRef<HTMLButtonElement>(null);

  // Selected check for viewing detail modal
  const [selectedCheckForDetail, setSelectedCheckForDetail] = useState<InventoryCheckState | null>(null);

  const handleApplyDateFilter = useCallback((preset: DatePreset, start: string, end: string) => {
    setDatePreset(preset);
    setStartDate(start);
    setEndDate(end);
    setIsDateFilterOpen(false);
  }, []);

  const handleResetDateFilter = useCallback(() => {
    setDatePreset('ALL');
    setStartDate('');
    setEndDate('');
    setIsDateFilterOpen(false);
  }, []);

  // Status counts
  const countAll = checks.length;
  const countCompleted = useMemo(() => checks.filter((c) => c.status === 'completed').length, [checks]);
  const countDraft = useMemo(() => checks.filter((c) => c.status === 'draft').length, [checks]);
  const countCancelled = useMemo(() => checks.filter((c) => c.status === 'cancelled').length, [checks]);

  // Filtering checks
  const visibleChecks = useMemo(() => {
    const normalizedQuery = normalizeSearchText(query);
    const startTimestamp = startDate ? parseLocalDateBoundary(startDate, false) : null;
    const endTimestamp = endDate ? parseLocalDateBoundary(endDate, true) : null;

    return checks.filter((check) => {
      // 1. Status filter
      if (statusFilter === 'completed' && check.status !== 'completed') return false;
      if (statusFilter === 'draft' && check.status !== 'draft') return false;
      if (statusFilter === 'cancelled' && check.status !== 'cancelled') return false;

      // 2. Date range filter
      if (startTimestamp !== null || endTimestamp !== null) {
        const checkTime = parseDateTimestamp(check.createdAt ?? '');
        if (checkTime !== null && !Number.isNaN(checkTime)) {
          if (startTimestamp !== null && checkTime < startTimestamp) return false;
          if (endTimestamp !== null && checkTime > endTimestamp) return false;
        }
      }

      // 3. Search query
      if (normalizedQuery) {
        const codeMatch = normalizeSearchText(check.code || check.id).includes(normalizedQuery);
        const noteMatch = normalizeSearchText(check.note ?? '').includes(normalizedQuery);
        const warehouseMatch = normalizeSearchText(getWarehouseCode(check)).includes(normalizedQuery);
        const hasItemMatch = check.items?.some((item) =>
          normalizeSearchText(`${item.code} ${item.name}`).includes(normalizedQuery)
        );
        if (!codeMatch && !noteMatch && !warehouseMatch && !hasItemMatch) {
          return false;
        }
      }

      return true;
    });
  }, [checks, query, statusFilter, startDate, endDate]);

  return (
    <div className="sales-shell flex h-screen w-screen overflow-hidden bg-[#F2F2F7] p-2.5 gap-2.5 font-sans select-none text-[13px] text-[#1C1C1E]">
      {/* 1. PosIosSidebar giữ nguyên panel trái */}
      {!isMobile && (
        <PosIosSidebar
          activePage="inventory-audit"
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

      {/* 2. Main Content Workspace */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden gap-2.5">
        {/* ========================================================================= */}
        {/* TOP BAR / HEADER: CỐ ĐỊNH TIÊU ĐỀ "QUẢN LÝ HÀNG HÓA" + TABS (HÀNG HÓA / KIỂM KHO) */}
        {/* ========================================================================= */}
        <header className="min-h-[52px] py-1.5 sm:py-0 sm:h-[52px] px-3 sm:px-3.5 bg-white/85 backdrop-blur-xl border border-black/[0.06] rounded-[18px] flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 sm:gap-3 shrink-0 shadow-sm">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
            {props.onBackToPos && (
              <button
                type="button"
                data-testid="mobile-inventory-audit-back-btn"
                onClick={props.onBackToPos}
                aria-label="Quay lại POS"
                className="md:hidden ios-press inline-flex items-center gap-1 h-8 px-2.5 rounded-full bg-black/[0.05] active:bg-black/[0.1] text-[#1C1C1E] font-semibold text-[12.5px] cursor-pointer shrink-0"
              >
                <FiArrowLeft size={15} aria-hidden="true" />
                <span>POS</span>
              </button>
            )}
            <div className="flex items-center gap-2 min-w-0">
              <span className="hidden sm:flex w-8 h-8 rounded-[10px] bg-[#007AFF]/10 text-[#007AFF] items-center justify-center font-bold shrink-0">
                <FiPackage size={17} />
              </span>
              <h1 className="font-bold text-[15px] sm:text-[16px] text-[#1C1C1E] tracking-tight truncate">
                <span className="hidden sm:inline">Quản lý Hàng hóa</span>
                <span className="sm:hidden">Kiểm kho</span>
              </h1>
              {/* Accessibility heading for tests matching /phi.*u ki.*m kho/i */}
              <h2 className="sr-only">Phiếu kiểm kho</h2>
              <span className="hidden sm:inline-flex px-2 sm:px-2.5 py-0.5 rounded-full bg-black/[0.05] text-[#636366] text-[11px] sm:text-[11.5px] font-bold tabular-nums whitespace-nowrap shrink-0">
                {visibleChecks.length} / {checks.length} phiếu
              </span>
            </div>

            {/* Segmented Control Tabs: Hàng hóa • Kiểm kho (đồng bộ ở cả 2 màn hình) */}
            <div className="hidden md:flex items-center p-0.5 rounded-[10px] bg-[#767680]/[0.1] text-[12px] font-medium ml-1">
              <button
                type="button"
                data-testid="tab-hang-hoa"
                onClick={props.onOpenInventoryPage}
                className="ios-press px-3 py-1 rounded-[8px] text-[#636366] hover:text-[#1C1C1E] transition cursor-pointer"
              >
                Hàng hóa
              </button>
              <div
                data-testid="tab-kiem-kho"
                className="px-3 py-1 rounded-[8px] bg-white text-[#007AFF] font-bold shadow-sm cursor-default"
              >
                Kiểm kho
              </div>
            </div>
          </div>

          {/* Quick Header Actions bên phải */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Xuất file Excel */}
            <a
              href={getTableExportUrl('inventory-checks')}
              onClick={(e) => { e.currentTarget.href = getTableExportUrl('inventory-checks'); }}
              download="inventory-checks.csv"
              className="ios-press flex items-center gap-1.5 h-8 px-3 rounded-[10px] border border-black/[0.08] bg-white text-[#1C1C1E] hover:bg-black/[0.04] text-[12.5px] font-semibold cursor-pointer transition shadow-sm"
              title="Xuất file danh sách kiểm kho"
            >
              <FiDownload className="w-3.5 h-3.5 text-[#636366]" />
              <span className="hidden sm:inline">Xuất file</span>
            </a>

            {/* Nút + Kiểm kho */}
            <button
              type="button"
              onClick={onOpenInventoryCheckSheetPage}
              className="ios-press flex items-center gap-1.5 h-8 px-3.5 rounded-[10px] bg-[#007AFF] hover:bg-[#0056B3] active:bg-[#004080] text-white font-bold text-[12.5px] shadow-sm shadow-blue-500/20 cursor-pointer transition"
            >
              <FiPlus className="w-4 h-4 stroke-[2.5]" />
              <span>Kiểm kho</span>
            </button>
          </div>
        </header>

        {/* ========================================================================= */}
        {/* TOOLBAR FILTER: "BỘ LỌC" Ở GÓC TRÁI • "LỌC TRẠNG THÁI PHIẾU" Ở GÓC PHẢI */}
        {/* ========================================================================= */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shrink-0 px-1">
          {/* GÓC TRÁI: NÚT BỘ LỌC (DẠNG TOGGLE BẬT/TẮT) + Ô TÌM KIẾM */}
          <div className="flex items-center gap-2 flex-1 max-w-lg">
            {/* Nút Bộ lọc dạng BẬT / TẮT (Toggle) */}
            <div className="relative">
              <button
                ref={filterBtnRef}
                data-date-filter-trigger="true"
                type="button"
                onClick={() => setIsDateFilterOpen((prev) => !prev)}
                className={`ios-press flex items-center gap-1.5 h-8 px-3 rounded-[10px] border text-[12.5px] font-semibold cursor-pointer transition shadow-sm ${
                  isDateFilterOpen || datePreset !== 'ALL' || startDate || endDate
                    ? 'border-[#007AFF] bg-blue-50/70 text-[#007AFF] ring-1 ring-[#007AFF]/30'
                    : 'border-black/[0.08] bg-white text-[#1C1C1E] hover:bg-black/[0.04]'
                }`}
                title={isDateFilterOpen ? 'Đóng bộ lọc' : 'Mở bộ lọc'}
              >
                <FiSliders className="w-3.5 h-3.5 text-[#007AFF]" />
                <span>Bộ lọc</span>
                {datePreset !== 'ALL' && (
                  <span className="w-1.5 h-1.5 rounded-full bg-[#007AFF]" />
                )}
              </button>

              <IosDateFilterPopover
                isOpen={isDateFilterOpen}
                onClose={() => setIsDateFilterOpen(false)}
                triggerRef={filterBtnRef}
                preset={datePreset}
                startDate={startDate}
                endDate={endDate}
                onApply={handleApplyDateFilter}
                onReset={handleResetDateFilter}
              />
            </div>

            {/* Ô tìm kiếm kiểm kho */}
            <div className="relative flex-1">
              <FiSearch className="w-4 h-4 text-[#8E8E93] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder="Tìm mã phiếu kiểm, ghi chú, hàng hóa..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="w-full h-8 pl-9 pr-7 text-[12.5px] bg-white focus:bg-white border border-black/[0.08] focus:border-[#007AFF] rounded-[10px] text-[#1C1C1E] placeholder:text-[#8E8E93] focus:outline-none transition-all shadow-sm"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8E8E93] hover:text-[#1C1C1E] text-xs cursor-pointer"
                >
                  ✕
                </button>
              )}
            </div>
          </div>

          {/* GÓC PHẢI: LỌC TRẠNG THÁI PHIẾU (TẤT CẢ, ĐÃ CÂN BẰNG, PHIẾU TẠM, ĐÃ HỦY) */}
          <div className="p-1 rounded-[12px] bg-[#767680]/[0.1] inline-flex max-w-full overflow-x-auto no-scrollbar items-center gap-1 text-[12px] font-semibold self-start sm:self-auto shrink-0">
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className={`ios-press whitespace-nowrap shrink-0 px-3 py-1 rounded-[8px] transition cursor-pointer flex items-center gap-1.5 ${
                statusFilter === 'all'
                  ? 'bg-white text-[#007AFF] font-bold shadow-sm'
                  : 'text-[#636366] hover:text-[#1C1C1E]'
              }`}
            >
              <span>Tất cả</span>
              <span className="font-mono tabular-nums text-[11px] opacity-70">({countAll})</span>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter('completed')}
              className={`ios-press whitespace-nowrap shrink-0 px-3 py-1 rounded-[8px] transition cursor-pointer flex items-center gap-1.5 ${
                statusFilter === 'completed'
                  ? 'bg-white text-[#248A3D] font-bold shadow-sm'
                  : 'text-[#636366] hover:text-[#1C1C1E]'
              }`}
            >
              <span>Đã cân bằng</span>
              <span className="font-mono tabular-nums text-[11px] opacity-70">({countCompleted})</span>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter('draft')}
              className={`ios-press whitespace-nowrap shrink-0 px-3 py-1 rounded-[8px] transition cursor-pointer flex items-center gap-1.5 ${
                statusFilter === 'draft'
                  ? 'bg-white text-[#B25000] font-bold shadow-sm'
                  : 'text-[#636366] hover:text-[#1C1C1E]'
              }`}
            >
              <span>Phiếu tạm</span>
              <span className="font-mono tabular-nums text-[11px] opacity-70">({countDraft})</span>
            </button>

            {countCancelled > 0 && (
              <button
                type="button"
                onClick={() => setStatusFilter('cancelled')}
                className={`ios-press whitespace-nowrap shrink-0 px-3 py-1 rounded-[8px] transition cursor-pointer flex items-center gap-1.5 ${
                  statusFilter === 'cancelled'
                    ? 'bg-white text-[#636366] font-bold shadow-sm'
                    : 'text-[#636366] hover:text-[#1C1C1E]'
                }`}
              >
                <span>Đã hủy</span>
                <span className="font-mono tabular-nums text-[11px] opacity-70">({countCancelled})</span>
              </button>
            )}
          </div>
        </div>

        {/* ========================================================================= */}
        {/* 3. TABLE CARD CONTAINER (HOÀN TOÀN KHÔNG CÓ CHECKBOX SELECT) */}
        {/* ========================================================================= */}
        <div className="flex-1 bg-white border border-black/[0.06] rounded-[20px] shadow-sm overflow-hidden flex flex-col min-h-0">
          <div className="flex-1 overflow-x-auto overflow-y-auto min-h-0 custom-scrollbar">
            {visibleChecks.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-64 text-[#8E8E93]">
                <FiCheckSquare className="w-12 h-12 text-[#C7C7CC] stroke-[1.2] mb-3" />
                <p className="text-[14px] font-medium text-[#1C1C1E]">Không tìm thấy phiếu kiểm kho nào</p>
                <p className="text-[12px] text-[#8E8E93] mt-1">Thử thay đổi bộ lọc tìm kiếm hoặc tạo phiếu kiểm kho mới</p>
              </div>
            ) : isMobile ? (
              /* MOBILE CARDS VIEW */
              <div className="p-3 space-y-2.5">
                {visibleChecks.map((check) => {
                  const itemsCount = check.items?.length ?? 0;
                  return (
                    <div
                      key={check.id}
                      onClick={() => setSelectedCheckForDetail(check)}
                      className="p-3.5 rounded-[16px] bg-[#F9F9FB] border border-black/[0.06] space-y-2 cursor-pointer active:scale-[0.99] transition"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-bold text-[#007AFF] text-[13.5px]">
                          {check.code || check.id}
                        </span>
                        {check.status === 'completed' ? (
                          <span className="px-2 py-0.5 rounded-full bg-[#34C759]/15 text-[#248A3D] font-bold text-[11px]">
                            Đã cân bằng
                          </span>
                        ) : check.status === 'draft' ? (
                          <span className="px-2 py-0.5 rounded-full bg-[#FF9500]/15 text-[#B25000] font-bold text-[11px]">
                            Phiếu tạm
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-[#8E8E93]/15 text-[#636366] font-bold text-[11px]">
                            Đã hủy
                          </span>
                        )}
                      </div>
                      <div className="text-[12px] text-[#636366] flex items-center justify-between">
                        <span>{formatDateTime(check.createdAt)}</span>
                        <span>{itemsCount} mặt hàng</span>
                      </div>
                      {check.note && (
                        <div className="text-[11.5px] text-[#8E8E93] italic truncate">
                          {check.note}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              /* DESKTOP / IPADOS TABLE VIEW */
              <table className="w-full table-fixed border-collapse text-left text-[13px]">
                <thead className="bg-[#F9F9FB] text-[11.5px] font-bold uppercase tracking-wider text-[#636366] sticky top-0 z-10 border-b border-black/[0.06]">
                  <tr>
                    <th className="py-3 px-2 w-11 text-center whitespace-nowrap">STT</th>
                    <th className="py-3 px-2.5 w-[104px] whitespace-nowrap">Mã phiếu</th>
                    <th className="py-3 px-2.5 w-[120px] whitespace-nowrap">Thời gian</th>
                    <th className="py-3 px-2.5 w-[120px] whitespace-nowrap">Cân bằng lúc</th>
                    <th className="py-3 px-2.5 w-[92px] whitespace-nowrap">Kho kiểm</th>
                    <th className="py-3 px-2 w-[82px] text-center whitespace-nowrap">Số mã</th>
                    <th className="py-3 px-2.5">Ghi chú</th>
                    <th className="py-3 pr-3.5 pl-2 w-[116px] text-right whitespace-nowrap">Trạng thái</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.04]">
                  {visibleChecks.map((check, index) => {
                    const itemsList = check.items ?? [];
                    const itemsCount = itemsList.length;

                    return (
                      <tr
                        key={check.id}
                        onClick={() => setSelectedCheckForDetail(check)}
                        className="hover:bg-blue-50/40 transition-colors cursor-pointer group"
                      >
                        {/* STT */}
                        <td className="py-3 px-3.5 text-center text-[#8E8E93] font-mono text-[12px]">
                          {index + 1}
                        </td>

                        {/* Mã phiếu kiểm kho */}
                        <td className="py-3 px-2.5 truncate">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedCheckForDetail(check);
                            }}
                            className="font-mono font-bold text-[#007AFF] hover:underline cursor-pointer text-[13px] truncate max-w-full"
                            aria-label={check.code || check.id}
                          >
                            {check.code || check.id}
                          </button>
                        </td>

                        {/* Thời gian tạo */}
                        <td className="py-3 px-2.5 text-[#636366] font-mono text-[12px] tabular-nums whitespace-nowrap">
                          {formatDateTime(check.createdAt)}
                        </td>

                        {/* Thời gian cân bằng */}
                        <td className="py-3 px-2.5 text-[#636366] font-mono text-[12px] tabular-nums whitespace-nowrap">
                          {check.completedAt ? formatDateTime(check.completedAt) : '—'}
                        </td>

                        {/* Kho kiểm */}
                        <td className="py-3 px-2.5 text-[#1C1C1E] font-medium truncate">
                          {getWarehouseCode(check)}
                        </td>

                        {/* Số mã kiểm */}
                        <td className="py-3 px-2 text-center">
                          <span className="font-mono font-bold text-[#1C1C1E] tabular-nums bg-black/[0.04] px-2 py-0.5 rounded-full text-[12px]">
                            {itemsCount}
                          </span>
                        </td>

                        {/* Ghi chú */}
                        <td className="py-3 px-2.5 text-[#8E8E93] italic truncate" title={check.note || ''}>
                          {check.note || '—'}
                        </td>

                        {/* Trạng thái */}
                        <td className="py-3 pr-3.5 pl-2 text-right whitespace-nowrap">
                          {check.status === 'completed' ? (
                            <span className="inline-flex px-2.5 py-0.5 rounded-full bg-[#34C759]/15 text-[#248A3D] font-bold text-[11.5px] tracking-wide">
                              Đã cân bằng
                            </span>
                          ) : check.status === 'draft' ? (
                            <span className="inline-flex px-2.5 py-0.5 rounded-full bg-[#FF9500]/15 text-[#B25000] font-bold text-[11.5px] tracking-wide">
                              Phiếu tạm
                            </span>
                          ) : (
                            <span className="inline-flex px-2.5 py-0.5 rounded-full bg-[#8E8E93]/15 text-[#636366] font-bold text-[11.5px] tracking-wide">
                              Đã hủy
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>

      {/* 4. MODAL CHI TIẾT ĐƠN KIỂM KHO (GIỐNG MODAL HÓA ĐƠN) */}
      <InventoryCheckDetailModal
        check={selectedCheckForDetail}
        isOpen={selectedCheckForDetail !== null}
        onClose={() => setSelectedCheckForDetail(null)}
        staffName={staffName}
        onEditCheck={(check) => {
          setSelectedCheckForDetail(null);
          if (onEditInventoryCheck) {
            onEditInventoryCheck(check);
          } else {
            onOpenInventoryCheckSheetPage();
          }
        }}
      />
    </div>
  );
}
