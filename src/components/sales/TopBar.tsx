import { useMemo, useRef, useState } from 'react';
import { FiBarChart2, FiGrid, FiLogOut, FiMenu, FiPrinter, FiRefreshCw, FiRepeat, FiRotateCcw, FiSearch, FiShoppingBag } from 'react-icons/fi';
import { normalizeSearchText } from '../../lib/text';
import type { Product } from '../../types/sales';
import { CloudStatusModal } from '../modals/CloudStatusModal';

type TopBarProps = {
  searchPlaceholder: string;
  tabs: React.ReactNode;
  menuOpen: boolean;
  products?: Product[];
  staffPhone?: string;
  storeInfo?: { code: string; name: string };
  onLogout?: () => void;
  isCashier?: boolean;
  onToggleMenu: () => void;
  onOpenReturnInvoiceModal?: () => void;
  onOpenInventoryPage?: () => void;
  onOpenOrdersPage?: () => void;
  onOpenReportsPage?: () => void;
  onPrintDocument?: () => void;
  onShareZaloDocument?: () => void;
  onOpenPaymentReceiptModal?: () => void;
  onSearchSubmit?: (query: string) => void;
};

export function TopBar({
  searchPlaceholder,
  tabs,
  menuOpen,
  products = [],
  staffPhone,
  storeInfo,
  isCashier,
  onLogout,
  onToggleMenu,
  onOpenReturnInvoiceModal,
  onOpenInventoryPage,
  onOpenOrdersPage,
  onOpenReportsPage,
  onPrintDocument,
  onShareZaloDocument,
  onOpenPaymentReceiptModal,
  onSearchSubmit
}: TopBarProps) {
  const [query, setQuery] = useState('');
  const [isSearchFocused, setSearchFocused] = useState(false);
  const [notice, setNotice] = useState('');
  const [isCloudModalOpen, setIsCloudModalOpen] = useState(false);
  const blurTimeoutRef = useRef<number | undefined>(undefined);

  const resolvedIsCashier = isCashier !== undefined ? isCashier : (() => {
    try {
      const raw = typeof window !== 'undefined' ? localStorage.getItem('pos_auth_user') : null;
      return raw ? JSON.parse(raw)?.role === 'cashier' : false;
    } catch {
      return false;
    }
  })();

  const openSearchSuggestions = () => {
    if (blurTimeoutRef.current !== undefined) {
      window.clearTimeout(blurTimeoutRef.current);
      blurTimeoutRef.current = undefined;
    }
    setSearchFocused(true);
  };

  const closeSearchSuggestionsSoon = () => {
    if (blurTimeoutRef.current !== undefined) {
      window.clearTimeout(blurTimeoutRef.current);
    }
    blurTimeoutRef.current = window.setTimeout(() => {
      setSearchFocused(false);
      blurTimeoutRef.current = undefined;
    }, 120);
  };

  const menuItems: ReadonlyArray<readonly [string, React.ReactNode, (() => void) | undefined]> = [
    ...(!resolvedIsCashier
      ? ([['Xem báo cáo cuối ngày', <FiBarChart2 key="report" />, onOpenReportsPage || (() => setNotice('Báo cáo cuối ngày đang dùng trang Tổng quan/Báo cáo trong menu quản lý.'))]] as const)
      : []),
    ['Xử lý đặt hàng', <FiShoppingBag key="bag" />, onOpenOrdersPage || (() => setNotice('Mở Đặt hàng từ menu Quản lý để xử lý đơn đặt hàng.'))],
    ['Chọn hóa đơn trả hàng', <FiRotateCcw key="return" />, onOpenReturnInvoiceModal],
    ['Lập phiếu thu', <FiRepeat key="cash" />, onOpenPaymentReceiptModal],
    ['Import file', <FiRefreshCw key="import" />, onOpenInventoryPage || (() => setNotice('Import hàng hóa nằm trong trang Hàng hóa.'))],
    ['Quản lí', <FiGrid key="manage" />, onOpenInventoryPage]
  ];

  const normalizedQuery = normalizeSearchText(query);
  const productSuggestions = useMemo(() => {
    if (!normalizedQuery) {
      return [];
    }

    return products
      .filter((item) => {
        const code = normalizeSearchText(item.code);
        const name = normalizeSearchText(item.name);
        return code.includes(normalizedQuery) || name.includes(normalizedQuery);
      })
      .slice(0, 8);
  }, [normalizedQuery, products]);

  return (
    <header className="relative z-50 flex flex-col gap-3 bg-brand px-3 py-2 text-white shadow-md xl:flex-row xl:items-center xl:justify-between xl:gap-0">
      {notice ? (
        <div className="absolute right-4 top-full mt-2 max-w-sm rounded bg-white px-4 py-2 text-sm text-slate-700 shadow-xl">
          {notice}
          <button type="button" className="ml-3 font-bold text-brand" onClick={() => setNotice('')}>
            Đóng
          </button>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col gap-3 xl:flex-row xl:items-center xl:gap-2">
        <div className="relative w-full xl:w-[32%]">
          <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-slate-400"><FiSearch /></span>
          <input
            type="text"
            className="w-full rounded bg-white py-2 pl-10 pr-4 text-base xl:text-sm text-slate-800 outline-none"
            placeholder={searchPlaceholder}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              openSearchSuggestions();
            }}
            onFocus={openSearchSuggestions}
            onBlur={closeSearchSuggestionsSoon}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && query.trim()) {
                onSearchSubmit?.(query.trim());
                setQuery('');
              }
            }}
          />
          {isSearchFocused && productSuggestions.length > 0 ? (
            <div className="absolute left-0 right-0 top-[calc(100%+6px)] z-[120] overflow-hidden rounded-lg border border-slate-200 bg-white text-slate-800 shadow-2xl">
              {productSuggestions.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="flex w-full items-start justify-between gap-3 border-b border-slate-100 px-4 py-3 text-left last:border-b-0 hover:bg-teal-50"
                  onMouseDown={(event) => {
                    event.preventDefault();
                    onSearchSubmit?.(item.code);
                    setQuery('');
                    setSearchFocused(false);
                  }}
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-slate-900">{item.name}</div>
                    <div className="mt-1 text-xs text-slate-500">
                      {item.code} - {item.unit} - Tồn {item.stockOnHand}
                    </div>
                  </div>
                  <div className="shrink-0 text-sm font-bold text-[#0f766e]">{item.basePrice.toLocaleString('vi-VN')}</div>
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <div className="sr-only">
          <button type="button" aria-label="Quét mã vạch" onClick={() => setNotice('Có thể nhập mã hàng vào ô tìm kiếm rồi nhấn Enter.')}>
            <span className="text-sm font-semibold">|||</span>
          </button>
        </div>
        <div className="min-w-0 flex-1 overflow-hidden">{tabs}</div>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2 text-white">
        <button
          type="button"
          className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-white/15 transition cursor-pointer text-white"
          aria-label="Xử lý đặt hàng"
          title="Xử lý đơn đặt hàng"
          onClick={() => (onOpenOrdersPage ? onOpenOrdersPage() : setNotice('Mở Đặt hàng từ menu Quản lý để xử lý đơn đặt hàng.'))}
        >
          <FiShoppingBag size={18} />
        </button>
        <button
          type="button"
          className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-white/15 transition cursor-pointer text-white"
          onClick={() => (onOpenReturnInvoiceModal ? onOpenReturnInvoiceModal() : setNotice('Chọn hóa đơn trả hàng trong màn hình Trả hàng.'))}
          aria-label="Chọn hóa đơn trả hàng"
          title="Chọn hóa đơn trả hàng"
        >
          <FiRotateCcw size={18} />
        </button>
        <button
          type="button"
          className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-white/15 transition cursor-pointer text-white"
          aria-label="Import file"
          title="Import hàng hóa"
          onClick={() => (onOpenInventoryPage ? onOpenInventoryPage() : setNotice('Import hàng hóa nằm trong trang Hàng hóa.'))}
        >
          <FiRefreshCw size={18} />
        </button>
        <div className="sr-only">
          <button
            type="button"
            aria-label="In hóa đơn"
            title="In hóa đơn"
            onClick={() => (onPrintDocument ? onPrintDocument() : setNotice('Nút IN ở panel thanh toán sẽ lưu file Excel theo template.'))}
          >
            <FiPrinter size={18} />
          </button>
          <button
            type="button"
            aria-label="Gửi Zalo"
            title="Gửi hóa đơn qua Zalo"
            onClick={() => (onShareZaloDocument ? onShareZaloDocument() : setNotice('Chức năng gửi Zalo.'))}
          >
            <span>Zalo</span>
          </button>
        </div>
        <a
          className="flex h-9 items-center rounded-lg hover:bg-white/15 px-2.5 text-sm font-semibold text-white transition ml-1"
          href={`tel:${staffPhone || '0901000101'}`}
          title="Hotline / Nhân viên"
        >
          {staffPhone || '0901000101'}
        </a>

        {storeInfo && (
          <div className="flex items-center gap-1.5 ml-1 pl-2 border-l border-white/20">
            <button
              type="button"
              onClick={() => setIsCloudModalOpen(true)}
              title="Nhấn để xem trạng thái cơ sở dữ liệu cục bộ"
              className="flex items-center gap-2 bg-black/20 hover:bg-black/30 active:bg-black/40 px-2 py-1 rounded-lg text-left transition cursor-pointer border border-white/10"
            >
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0"></span>
              <div className="hidden sm:flex flex-col text-right">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-teal-200 leading-none">
                  SQLite &bull; {storeInfo.code}
                </span>
                <span className="text-xs font-semibold text-white max-w-[130px] truncate leading-tight" title={storeInfo.name}>
                  {storeInfo.name}
                </span>
              </div>
            </button>
            {onLogout && (
              <button
                type="button"
                onClick={onLogout}
                title="Đăng xuất / Chuyển cơ sở"
                aria-label="Đăng xuất / Chuyển cơ sở"
                className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-rose-500/30 text-white/90 hover:text-white transition cursor-pointer"
              >
                <FiLogOut size={16} />
              </button>
            )}
          </div>
        )}

        <div className="relative ml-1">
          <button
            type="button"
            className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-white/15 transition cursor-pointer text-white"
            onClick={(event) => {
              event.stopPropagation();
              onToggleMenu();
            }}
            aria-label="Mở menu"
            title="Menu chức năng"
          >
            <FiMenu size={20} />
          </button>
          {menuOpen ? (
            <div className="absolute right-0 top-10 z-[100] w-72 rounded-lg border border-slate-100 bg-white py-2 text-slate-800 shadow-2xl">
              {menuItems.map(([label, icon, onClick]) => (
                <button
                  key={String(label)}
                  type="button"
                  className="flex w-full items-center px-4 py-3 text-left transition hover:bg-teal-50"
                  onClick={(event) => {
                    event.stopPropagation();
                    onClick?.();
                  }}
                >
                  <div className="w-10 text-slate-500">{icon}</div>
                  <span className="text-sm font-medium">{label}</span>
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      <CloudStatusModal
        isOpen={isCloudModalOpen}
        onClose={() => setIsCloudModalOpen(false)}
        onRefreshData={() => window.location.reload()}
      />
    </header>
  );
}
