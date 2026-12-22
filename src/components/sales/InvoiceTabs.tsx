import { useRef, useEffect } from 'react';
import React from 'react';
import { FiPlus } from 'react-icons/fi';
import type { InvoiceTab } from '../../types/sales';
import { EziSaleLogo } from '../common/EziSaleLogo';

type InvoiceTabsProps = {
  tabs: InvoiceTab[];
  activeTabId: string;
  onSelectTab: (tabId: string) => void;
  onAddTab: () => void;
  onCloseTab: (tabId: string) => void;
  mode?: 'sales' | 'return';
  isCreatingTab?: boolean;
  addTabAriaLabel?: string;
};

export const InvoiceTabs = React.memo(function InvoiceTabs({
  tabs,
  activeTabId,
  onSelectTab,
  onAddTab,
  onCloseTab,
  mode = 'sales',
  isCreatingTab,
  addTabAriaLabel = 'Thêm tab sales'
}: InvoiceTabsProps) {
  const activeTabRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (activeTabRef.current && typeof activeTabRef.current.scrollIntoView === 'function') {
      activeTabRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
        inline: 'nearest'
      });
    }
  }, [activeTabId]);

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.deltaY !== 0) {
      e.currentTarget.scrollLeft += e.deltaY;
    }
  };

  const isReturnMode = mode === 'return';

  return (
    <div className="flex items-center min-w-0 w-full">
      <div
        className="flex items-center gap-1.5 overflow-x-auto min-w-0 flex-1 tab-scrollbar py-0.5 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]"
        onWheel={handleWheel}
      >
        {tabs.map((tab) => {
          const isActive = tab.id === activeTabId;
          const isReturn = tab.kind === 'return';
          const activeClass = isActive
            ? `bg-white text-neutral-900 font-semibold ${isReturn ? 'border-t-amber-600' : 'border-t-teal-700'} border-t-2 border-x border-neutral-300 shadow-sm`
            : 'bg-neutral-200/70 text-neutral-600 hover:bg-neutral-200 hover:text-neutral-800 border-t-2 border-t-transparent border-x border-transparent';

          return (
            <button
              type="button"
              key={tab.id}
              ref={isActive ? activeTabRef : undefined}
              className={`group relative shrink-0 min-w-[120px] max-w-[180px] h-10 pl-3 pr-9 flex items-center gap-1.5 rounded-t text-[15px] transition-colors whitespace-nowrap select-none ${activeClass}`}
              onClick={() => onSelectTab(tab.id)}
              title={tab.label}
            >
              <EziSaleLogo size={14} className="w-3.5 h-3.5 shrink-0 opacity-80 group-hover:opacity-100 transition-opacity" />
              <span className="min-w-0 flex-1 truncate text-left font-semibold">
                {tab.label}
              </span>
              <span
                role="button"
                tabIndex={0}
                aria-label={`Đóng ${tab.label}`}
                className={`absolute right-1.5 top-1/2 -translate-y-1/2 shrink-0 flex items-center justify-center w-7 h-7 rounded text-[16px] font-bold leading-none transition-colors cursor-pointer before:absolute before:-inset-1 before:content-[''] ${
                  isActive
                    ? 'text-neutral-500 hover:bg-rose-100 hover:text-rose-600'
                    : 'text-neutral-500 hover:bg-rose-100 hover:text-rose-600'
                }`}
                onClick={(event) => {
                  event.stopPropagation();
                  onCloseTab(tab.id);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    event.stopPropagation();
                    onCloseTab(tab.id);
                  }
                }}
              >
                ×
              </span>
            </button>
          );
        })}
      </div>
      <button
        type="button"
        className={`group shrink-0 ml-2 mr-1.5 flex h-8 w-8 items-center justify-center rounded-lg border border-neutral-300/80 bg-white text-neutral-600 hover:bg-neutral-50 ${
          isReturnMode
            ? 'hover:text-amber-700 hover:border-amber-400 focus-visible:ring-amber-500/40'
            : 'hover:text-teal-700 hover:border-teal-400 focus-visible:ring-teal-600/40'
        } shadow-sm hover:shadow-sm active:scale-95 transition-all duration-150 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2`}
        onClick={onAddTab}
        disabled={isCreatingTab}
        aria-label={addTabAriaLabel}
        title={isReturnMode ? 'Thêm đơn trả hàng mới' : 'Thêm hóa đơn mới'}
      >
        <FiPlus
          size={16}
          strokeWidth={2.25}
          className={`shrink-0 transition-transform duration-150 group-hover:scale-110 ${
            isReturnMode ? 'group-hover:text-amber-700' : 'group-hover:text-teal-700'
          }`}
        />
      </button>
    </div>
  );
});
