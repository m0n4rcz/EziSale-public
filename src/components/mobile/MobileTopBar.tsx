import { useState } from 'react';
import { createPortal } from 'react-dom';
import { FiPlus, FiX, FiCheck, FiChevronDown, FiArrowLeft, FiAlertTriangle, FiMenu } from 'react-icons/fi';
import type { DocumentStatus, InvoiceTab } from '../../types/sales';

type MobileTopBarProps = {
  currentStore?: { code: string; name: string };
  tabs: InvoiceTab[];
  activeTabId: string;
  onSelectTab: (tabId: string) => void;
  onAddTab: () => void;
  onCloseTab?: (tabId: string) => void;
  onToggleMenu?: () => void;
  onOpenCloudModal?: () => void;
  isSearchActive?: boolean;
  onToggleSearch?: () => void;
  cacheSyncStatus?: 'synced' | 'revalidating' | 'offline';
  mode?: 'sales' | 'return';
  onBackToPos?: () => void;
  onOpenReturnInvoiceModal?: () => void;
  status?: DocumentStatus;
  notificationNode?: React.ReactNode;
  activeItemCount?: number;
  confirmCloseExternally?: boolean;
};

export function MobileTopBar({
  currentStore,
  tabs,
  activeTabId,
  onSelectTab,
  onAddTab,
  onCloseTab,
  onToggleMenu,
  onOpenCloudModal,
  isSearchActive,
  onToggleSearch,
  cacheSyncStatus = 'synced',
  mode = 'sales',
  onBackToPos,
  onOpenReturnInvoiceModal,
  status,
  notificationNode,
  activeItemCount,
  confirmCloseExternally = false
}: MobileTopBarProps) {
  const [isTabDropdownOpen, setIsTabDropdownOpen] = useState(false);
  const [tabToConfirmClose, setTabToConfirmClose] = useState<InvoiceTab | null>(null);
  const activeTab = tabs.find((t) => t.id === activeTabId) || tabs[0];

  const tabSheetPortal = isTabDropdownOpen && !tabToConfirmClose && typeof document !== 'undefined'
    ? createPortal(
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center px-3.5 py-6 md:hidden overscroll-contain select-none"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsTabDropdownOpen(false);
          }}
        >
          {/* Full-screen dimmed backdrop */}
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-[2px]"
            onClick={() => setIsTabDropdownOpen(false)}
          />

          {/* Centered iOS Modal for Open Invoices */}
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Chọn đơn hàng đang mở"
            className="ios-mobile-sheet relative z-10 w-full max-w-[380px] max-h-[70dvh] flex flex-col overflow-hidden animate-spring-in"
          >
            {/* Sheet Header */}
            <div className="px-3.5 py-2.5 border-b border-black/[0.06] bg-white/95 flex items-center justify-between shrink-0">
              <div className="text-[15px] font-semibold text-[#1C1C1E] tracking-[-0.01em]">
                Đơn hàng đang mở ({tabs.length})
              </div>
              <button
                type="button"
                onClick={() => setIsTabDropdownOpen(false)}
                aria-label="Đóng danh sách đơn hàng"
                className="ios-press ios-hit-target w-7 h-7 rounded-full bg-black/[0.07] text-[#6E6E73] flex items-center justify-center cursor-pointer"
              >
                <FiX size={15} aria-hidden="true" />
              </button>
            </div>

            {/* Grouped List of Tabs */}
            <div className="flex-1 overflow-y-auto px-3.5 py-3 ios-mobile-scroll">
              <div className="ios-mobile-card overflow-hidden divide-y divide-black/[0.06]">
                {tabs.map((tab) => {
                  const isActive = tab.id === activeTabId;
                  return (
                    <div
                      key={tab.id}
                      className={`flex items-center justify-between px-3 transition min-h-[48px] ${
                        isActive ? 'bg-[#007AFF]/[0.07] text-[#007AFF]' : 'text-[#1C1C1E] active:bg-black/[0.04]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onSelectTab(tab.id);
                          setIsTabDropdownOpen(false);
                        }}
                        className="flex-1 text-left truncate flex items-center gap-2.5 py-2.5 min-h-[44px] cursor-pointer"
                      >
                        {isActive ? (
                          <FiCheck size={16} className="text-[#007AFF] shrink-0 stroke-[2.5]" aria-hidden="true" />
                        ) : (
                          <span className="w-4 shrink-0" />
                        )}
                        <span className={`truncate text-[14.5px] ${isActive ? 'font-semibold text-[#007AFF]' : 'font-medium text-[#1C1C1E]'}`}>
                          {tab.label}
                        </span>
                      </button>
                      {onCloseTab && (
                        <button
                          type="button"
                          data-testid={`mobile-dropdown-close-${tab.id}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (!confirmCloseExternally && (tab.hasItems || (tab.id === activeTabId && (activeItemCount ?? 0) > 0))) {
                              setTabToConfirmClose(tab);
                              return;
                            }
                            setIsTabDropdownOpen(false);
                            onCloseTab(tab.id);
                          }}
                          className="flex h-11 w-11 min-h-[44px] min-w-[44px] items-center justify-center text-[#6E6E73] active:text-[#D70015] active:bg-[#FF3B30]/10 rounded-[10px] cursor-pointer shrink-0 ml-1"
                          aria-label={`Đóng ${tab.label}`}
                        >
                          <FiX size={16} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Quick Create New Invoice Button inside sheet */}
              <button
                type="button"
                onClick={() => {
                  setIsTabDropdownOpen(false);
                  onAddTab();
                }}
                className="ios-press mt-3 w-full h-[46px] rounded-[13px] bg-white border border-black/[0.06] text-[#007AFF] font-semibold text-[14.5px] flex items-center justify-center gap-1.5 shadow-sm active:bg-[#007AFF]/[0.06] cursor-pointer"
              >
                <FiPlus size={16} className="stroke-[2.4]" aria-hidden="true" />
                <span>Tạo hóa đơn mới</span>
              </button>
            </div>
          </div>
        </div>,
        document.body
      )
    : null;

  const confirmClosePortal = tabToConfirmClose && typeof document !== 'undefined'
    ? createPortal(
        <div
          role="presentation"
          className="fixed inset-0 z-[130] flex items-center justify-center bg-black/55 backdrop-blur-[4px] p-5"
          data-testid="mobile-confirm-close-tab-modal"
          onClick={() => setTabToConfirmClose(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Xác nhận đóng ${tabToConfirmClose.label}`}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[310px] rounded-[22px] bg-white shadow-[0_24px_60px_-12px_rgba(0,0,0,0.32)] text-center overflow-hidden border border-black/[0.08] animate-spring-in"
          >
            <div className="px-5 pt-5 pb-4 space-y-2 bg-white">
              <div className="w-11 h-11 rounded-full bg-[#FF3B30]/[0.12] text-[#D70015] flex items-center justify-center mx-auto">
                <FiAlertTriangle size={20} aria-hidden="true" />
              </div>
              <h3 className="font-semibold text-[16px] text-[#1C1C1E] tracking-[-0.01em]">
                Đóng {tabToConfirmClose.label}?
              </h3>
              <p className="text-[13px] text-[#52525B] leading-relaxed">
                {tabToConfirmClose.kind === 'return'
                  ? 'Phiếu trả hàng đang có thay đổi chưa hoàn tất. Bạn có chắc chắn muốn hủy và đóng tab này không?'
                  : 'Đơn hàng đang có sản phẩm chưa thanh toán. Bạn có chắc chắn muốn đóng tab này không?'}
              </p>
            </div>
            <div className="grid grid-cols-2 border-t border-black/[0.08] divide-x divide-black/[0.08] bg-white">
              <button
                type="button"
                onClick={() => setTabToConfirmClose(null)}
                className="h-11 min-h-[44px] text-[15px] font-medium text-[#007AFF] active:bg-black/[0.05] cursor-pointer"
              >
                Giữ lại
              </button>
              <button
                type="button"
                data-testid="mobile-confirm-close-tab-btn"
                onClick={() => {
                  const id = tabToConfirmClose.id;
                  setTabToConfirmClose(null);
                  setIsTabDropdownOpen(false);
                  onCloseTab?.(id);
                }}
                className="h-11 min-h-[44px] text-[15px] font-semibold text-[#D70015] active:bg-[#FF3B30]/10 cursor-pointer"
              >
                Đóng tab
              </button>
            </div>
          </div>
        </div>,
        document.body
      )
    : null;

  return (
    <>
      <header className="sticky top-0 z-40 flex items-center justify-between min-h-[50px] pt-[env(safe-area-inset-top,0px)] w-full shrink-0 border-b border-black/[0.08] bg-white/95 px-3.5 md:hidden select-none">
        {/* Left: Menu (Sales) / Back (Return) + Active Invoice Tab Switcher Pill */}
        <div className="flex items-center gap-2 min-w-0">
          {mode === 'return' && onBackToPos ? (
            <button
              type="button"
              onClick={onBackToPos}
              aria-label="Về bán hàng"
              title="Về màn hình bán hàng"
              className="ios-press ios-hit-target flex h-8 w-8 items-center justify-center rounded-full bg-black/[0.06] text-[#1C1C1E] active:bg-black/[0.12] transition cursor-pointer shrink-0"
            >
              <FiArrowLeft size={16} aria-hidden="true" />
            </button>
          ) : onToggleMenu ? (
            <button
              type="button"
              data-testid="mobile-topbar-menu-btn"
              onClick={onToggleMenu}
              aria-label="Mở menu điều hướng"
              title="Mở menu điều hướng"
              className="ios-press ios-hit-target flex h-8 w-8 items-center justify-center rounded-full bg-black/[0.06] text-[#1C1C1E] active:bg-black/[0.12] transition cursor-pointer shrink-0"
            >
              <FiMenu size={16} aria-hidden="true" />
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => setIsTabDropdownOpen((prev) => !prev)}
            className="ios-press h-[34px] px-3 rounded-full bg-[#767680]/[0.10] text-[#1C1C1E] font-semibold text-[13.5px] tracking-[-0.01em] flex items-center gap-1.5 active:bg-[#767680]/[0.18] transition cursor-pointer min-w-0"
          >
            <span className={`w-2 h-2 rounded-full shrink-0 ${mode === 'return' ? 'bg-[#FF3B30]' : 'bg-[#007AFF]'}`}></span>
            <span className="max-w-[140px] truncate">{activeTab?.label || 'Hóa đơn 1'}</span>
            {tabs.length > 1 && (
              <span className="text-[11px] font-semibold text-[#6E6E73] tabular-nums">({tabs.length})</span>
            )}
            <FiChevronDown
              size={14}
              aria-hidden="true"
              className={`text-[#6E6E73] shrink-0 transition-transform duration-150 ${isTabDropdownOpen ? 'rotate-180' : ''}`}
            />
          </button>

          {currentStore?.code && (
            <span
              data-testid="mobile-topbar-store-badge"
              className="px-1.5 py-0.5 rounded-md bg-[#007AFF]/10 text-[#007AFF] font-mono font-bold text-[10.5px] shrink-0"
            >
              {currentStore.code}
            </span>
          )}
        </div>

        {/* Right: Notification & Add Tab */}
        <div className="flex items-center justify-end gap-2 shrink-0">
          {notificationNode}

          <button
            type="button"
            onClick={onAddTab}
            aria-label="Thêm hóa đơn mới"
            className="ios-press ios-hit-target flex h-8 w-8 items-center justify-center rounded-full bg-[#007AFF] text-white shadow-sm active:bg-[#0056B3] transition cursor-pointer shrink-0"
            title="Tạo hóa đơn mới"
          >
            <FiPlus size={16} className="stroke-[2.4]" aria-hidden="true" />
          </button>
        </div>
      </header>

      {tabSheetPortal}
      {confirmClosePortal}
    </>
  );
}
