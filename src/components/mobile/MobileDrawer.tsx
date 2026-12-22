import React, { useEffect } from 'react';
import { EziSaleLogo } from '../common/EziSaleLogo';
import {
  FiX,
  FiBarChart2,
  FiBox,
  FiDollarSign,
  FiLogOut,
  FiHome,
  FiChevronRight
} from 'react-icons/fi';

type MobileDrawerProps = {
  isOpen: boolean;
  onClose: () => void;
  currentStore?: { code: string; name: string };
  staffName?: string;
  onOpenDashboard?: () => void;
  onOpenInventoryPage?: () => void;
  onOpenOrdersPage?: () => void;
  onOpenOrderInvoicesPage?: () => void;
  onOpenReturnInvoiceModal?: () => void;
  onBackToPos?: () => void;
  onOpenCustomersPage?: () => void;
  onOpenCashbookPage?: () => void;
  onOpenReportsPage?: () => void;
  onOpenPaymentReceiptModal?: () => void;
  onOpenCloudModal?: () => void;
  onLogout?: () => void;
};

export function MobileDrawer({
  isOpen,
  onClose,
  currentStore,
  staffName = 'Thu ngân',
  onOpenInventoryPage,
  onBackToPos,
  onOpenCashbookPage,
  onOpenReportsPage,
  onLogout
}: MobileDrawerProps) {
  useEffect(() => {
    if (!isOpen) return;
    const originalOverflow = document.body.style.overflow;
    const originalOverscroll = document.body.style.overscrollBehaviorY;
    document.body.style.overflow = 'hidden';
    document.body.style.overscrollBehaviorY = 'contain';
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = originalOverflow;
      document.body.style.overscrollBehaviorY = originalOverscroll;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const navigateTo = (action?: () => void) => {
    onClose();
    action?.();
  };

  const hasExtendedManagement = Boolean(onOpenReportsPage || onOpenInventoryPage || onOpenCashbookPage);

  return (
    <div
      data-testid="mobile-drawer"
      className="fixed inset-0 z-50 flex md:hidden overscroll-contain"
      aria-hidden={!isOpen}
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/45 backdrop-blur-[2px] overscroll-contain animate-in fade-in duration-150"
        onClick={onClose}
      />

      {/* Drawer Panel — Streamlined for mobile (zero duplication with footer bottom nav) */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Menu điều hướng"
        className="relative z-50 flex w-[280px] max-w-[80vw] flex-col bg-[#F2F2F7] shadow-2xl overscroll-contain pt-[env(safe-area-inset-top,0px)]"
      >
        {/* Header */}
        <div className="shrink-0 border-b border-black/[0.08] bg-white px-4 py-4">
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-3 min-w-0">
              <EziSaleLogo size={36} className="rounded-[10px] shrink-0 shadow-sm" />
              <div className="min-w-0">
                <div className="text-[11px] font-bold uppercase tracking-[0.05em] text-[#007AFF]">
                  {currentStore?.code || 'CS01'}
                </div>
                <div className="text-[15px] font-bold text-[#1C1C1E] leading-snug truncate" title={currentStore?.name}>
                  {currentStore?.name || 'Cơ sở bán hàng'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng menu"
              className="ios-press ios-hit-target flex h-8 w-8 items-center justify-center rounded-full bg-black/[0.06] text-[#6E6E73] active:bg-black/[0.12] shrink-0 cursor-pointer"
            >
              <FiX size={16} aria-hidden="true" />
            </button>
          </div>
          <div className="mt-2.5 flex items-center gap-1.5 text-[12.5px] text-[#6E6E73] truncate">
            <span>Nhân viên:</span>
            <span className="font-semibold text-[#1C1C1E] truncate">{staffName}</span>
          </div>
        </div>

        {/* Navigation Sections — Strictly non-redundant items */}
        <div className="flex-1 overflow-y-auto px-3.5 py-4 space-y-5 ios-mobile-scroll">
          {/* Quầy Bán Hàng */}
          <div className="ios-mobile-card overflow-hidden">
            <button
              type="button"
              data-testid="mobile-drawer-pos-btn"
              onClick={() => {
                if (onBackToPos) {
                  navigateTo(onBackToPos);
                } else {
                  onClose();
                }
              }}
              className="flex w-full min-h-[48px] items-center justify-between gap-3 px-3.5 py-3 text-[15px] font-semibold text-[#007AFF] bg-[#007AFF]/[0.06] active:bg-[#007AFF]/[0.12] transition cursor-pointer"
            >
              <span className="flex items-center gap-3 min-w-0">
                <span className="w-8 h-8 rounded-[9px] bg-[#007AFF] text-white flex items-center justify-center shrink-0">
                  <FiHome size={16} aria-hidden="true" />
                </span>
                <span className="truncate">Bán hàng POS</span>
              </span>
              <FiChevronRight size={16} className="text-[#007AFF]/60 shrink-0" aria-hidden="true" />
            </button>
          </div>

          {/* Quản lý mở rộng (các mục không có trên thanh chân trang) */}
          {hasExtendedManagement && (
            <div className="space-y-2">
              <div className="px-2 ios-mobile-section-label">
                Quản lý mở rộng
              </div>
              <div className="ios-mobile-card overflow-hidden divide-y divide-black/[0.06]">
                {onOpenReportsPage && (
                  <button
                    type="button"
                    data-testid="mobile-drawer-reports-btn"
                    onClick={() => navigateTo(onOpenReportsPage)}
                    className="flex w-full min-h-[48px] items-center justify-between gap-3 px-3.5 py-3 text-[15px] font-medium text-[#1C1C1E] active:bg-black/[0.04] transition cursor-pointer"
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <span className="w-8 h-8 rounded-[9px] bg-[#5856D6]/[0.12] text-[#5856D6] flex items-center justify-center shrink-0">
                        <FiBarChart2 size={16} aria-hidden="true" />
                      </span>
                      <span className="truncate">Báo cáo cuối ngày</span>
                    </span>
                    <FiChevronRight size={16} className="text-[#C7C7CC] shrink-0" aria-hidden="true" />
                  </button>
                )}

                {onOpenInventoryPage && (
                  <button
                    type="button"
                    data-testid="mobile-drawer-inventory-btn"
                    onClick={() => navigateTo(onOpenInventoryPage)}
                    className="flex w-full min-h-[48px] items-center justify-between gap-3 px-3.5 py-3 text-[15px] font-medium text-[#1C1C1E] active:bg-black/[0.04] transition cursor-pointer"
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <span className="w-8 h-8 rounded-[9px] bg-[#30B0C7]/[0.14] text-[#0C7C91] flex items-center justify-center shrink-0">
                        <FiBox size={16} aria-hidden="true" />
                      </span>
                      <span className="truncate">Danh mục Hàng hóa</span>
                    </span>
                    <FiChevronRight size={16} className="text-[#C7C7CC] shrink-0" aria-hidden="true" />
                  </button>
                )}

                {onOpenCashbookPage && (
                  <button
                    type="button"
                    data-testid="mobile-drawer-cashbook-btn"
                    onClick={() => navigateTo(onOpenCashbookPage)}
                    className="flex w-full min-h-[48px] items-center justify-between gap-3 px-3.5 py-3 text-[15px] font-medium text-[#1C1C1E] active:bg-black/[0.04] transition cursor-pointer"
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <span className="w-8 h-8 rounded-[9px] bg-[#34C759]/[0.14] text-[#248A3D] flex items-center justify-center shrink-0">
                        <FiDollarSign size={16} aria-hidden="true" />
                      </span>
                      <span className="truncate">Sổ quỹ thu chi</span>
                    </span>
                    <FiChevronRight size={16} className="text-[#C7C7CC] shrink-0" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer: Logout / Switch Facility */}
        <div className="px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-black/[0.08] bg-white shrink-0">
          {onLogout && (
            <button
              type="button"
              data-testid="mobile-drawer-logout-btn"
              onClick={() => {
                onClose();
                onLogout();
              }}
              className="ios-press flex w-full min-h-[46px] items-center justify-center gap-2 rounded-[13px] bg-[#FF3B30]/10 py-2.5 text-[14.5px] font-semibold text-[#D70015] active:bg-[#FF3B30]/[0.18] transition cursor-pointer"
            >
              <FiLogOut size={16} aria-hidden="true" />
              <span>Đổi cơ sở / Đăng xuất</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
