import { useState, useMemo, useRef, useEffect } from 'react';
import { FiSearch, FiX, FiLayers, FiCopy, FiClipboard } from 'react-icons/fi';
import type { LineDiscountType, LineItem, Product } from '../../types/sales';
import { createWeakSearchIndex, normalizeSearchText } from '../../lib/text';
import { formatMoney, formatQty, sumQty } from '../../lib/format';
import { LineItemRow } from './LineItemRow';
import { MobileLineItemCard } from '../mobile/MobileLineItemCard';
import { useIsMobile } from '../../hooks/useIsMobile';

type ProductListProps = {
  items: LineItem[];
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
  onDuplicate: (itemId: string) => void;
  onRemove: (itemId: string) => void;
  compact?: boolean;
  isReadOnly?: boolean;
  isItemsReadOnly?: boolean;
  selectedItemIds?: Set<string>;
  onToggleSelectItem?: (itemId: string, selected: boolean) => void;
  onToggleSelectAll?: (selectAll: boolean) => void;
  // Search & Barcode Omnibar
  products?: Product[];
  onSearchSubmit?: (query: string) => void;
  searchPlaceholder?: string;
  // Order Note
  documentNote?: string;
  onDocumentNoteChange?: (note: string) => void;
  // Tab Duplicate & Batch Actions
  onDuplicateTab?: () => void;
  isDuplicatingTab?: boolean;
  copiedItems?: LineItem[];
  onCopySelected?: () => void;
  onCopyAll?: () => void;
  onPasteItems?: () => void;
};

const getCachedPosProductSearch = createWeakSearchIndex<Product>((item) => {
  const unitBarcodes = item.units?.map((unit) => unit.barcode ?? '').filter(Boolean).join(' ') ?? '';
  return `${item.code} ${item.name} ${item.barcode ?? ''} ${unitBarcodes}`;
});

function groupItemsBySlot(items: LineItem[]): LineItem[][] {
  const groups: LineItem[][] = [];

  items.forEach((item) => {
    const lastGroup = groups[groups.length - 1];
    if (lastGroup && lastGroup[0]?.index === item.index) {
      lastGroup.push(item);
      return;
    }

    groups.push([item]);
  });

  return groups;
}

export function ProductList({
  items,
  onQuantityChange,
  onPriceChange,
  onUnitChange,
  onPriceBookChange,
  onApplyPriceBookToAll,
  onPricingChange,
  onNoteChange,
  onDuplicate,
  onRemove,
  isReadOnly = false,
  isItemsReadOnly = false,
  selectedItemIds,
  onToggleSelectItem,
  onToggleSelectAll,
  products = [],
  onSearchSubmit,
  searchPlaceholder = 'Tìm hàng hóa (F3)',
  documentNote = '',
  onDocumentNoteChange,
  onDuplicateTab,
  isDuplicatingTab,
  copiedItems = [],
  onCopySelected,
  onCopyAll,
  onPasteItems
}: ProductListProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const isMobile = useIsMobile();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const selectAllRef = useRef<HTMLInputElement>(null);

  const isAllSelected = items.length > 0 && items.every((item) => selectedItemIds?.has(item.id));
  const isSomeSelected = items.length > 0 && !isAllSelected && items.some((item) => selectedItemIds?.has(item.id));

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = isSomeSelected;
    }
  }, [isSomeSelected]);

  const handleToggleSelectAll = (checked: boolean) => {
    if (onToggleSelectAll) {
      onToggleSelectAll(checked);
    } else if (onToggleSelectItem) {
      items.forEach((item) => {
        onToggleSelectItem(item.id, checked);
      });
    }
  };

  const totalQuantity = sumQty(items);

  // Keyboard shortcut listener for F3
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F3') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const normalizedQuery = normalizeSearchText(searchQuery);
  const filteredSuggestions = useMemo(() => {
    if (!normalizedQuery) return [];
    const results: Product[] = [];
    for (let i = 0; i < products.length; i++) {
      if (getCachedPosProductSearch(products[i]).includes(normalizedQuery)) {
        results.push(products[i]);
        if (results.length >= 8) break;
      }
    }
    return results;
  }, [normalizedQuery, products]);


  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded border border-neutral-300 bg-white">
      {/* Top Bar: Search Omnibar (F3) + Barcode Scanner + Item Count */}
      <div className="flex shrink-0 items-center justify-between gap-2 sm:gap-3 border-b border-neutral-200 bg-white px-3 sm:px-4 py-2 min-w-0">
        {/* Search Omnibar */}
        <div className="relative flex-1 min-w-0 sm:max-w-sm">
          <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-neutral-400">
            <FiSearch size={15} />
          </span>
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            readOnly={isReadOnly}
            disabled={isReadOnly}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setIsSearchOpen(true);
            }}
            onFocus={() => setIsSearchOpen(true)}
            onBlur={() => setTimeout(() => setIsSearchOpen(false), 200)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && searchQuery.trim()) {
                e.preventDefault();
                onSearchSubmit?.(searchQuery.trim());
                setSearchQuery('');
                setIsSearchOpen(false);
              }
            }}
            data-mobile-search-input="true"
            placeholder={
              isReadOnly
                ? 'Hóa đơn chỉ xem'
                : isMobile
                  ? searchPlaceholder.replace(/\s*\(F3\)/i, '').trim().replace(/\.*$/, '...')
                  : searchPlaceholder
            }
            className={`h-10 sm:h-9 w-full rounded-xl sm:rounded border border-neutral-300 bg-white pl-9 ${
              searchQuery ? 'pr-8' : 'pr-3'
            } text-base md:text-sm text-neutral-900 placeholder:text-neutral-400 outline-none focus:border-teal-700 focus:ring-1 focus:ring-teal-700/20 disabled:opacity-60 transition`}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute inset-y-0 right-0 flex items-center pr-3 text-neutral-400 hover:text-neutral-600"
            >
              <FiX size={14} />
            </button>
          )}

          {/* Autocomplete Suggestions - Dedicated Width for Clear Multi-Column Display */}
          {!isReadOnly && isSearchOpen && filteredSuggestions.length > 0 && (
            <div className="absolute left-0 top-full z-50 mt-1.5 w-[calc(100vw-32px)] sm:w-[480px] max-w-lg max-h-80 overflow-y-auto rounded-xl border border-neutral-300 bg-white p-2.5 shadow-2xl">
              <div className="px-2.5 py-1.5 text-[12px] font-bold uppercase tracking-wider text-neutral-400">
                Gợi ý hàng hóa ({filteredSuggestions.length})
              </div>
              {filteredSuggestions.map((prod) => (
                <button
                  key={prod.id}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onSearchSubmit?.(prod.code);
                    setSearchQuery('');
                    setIsSearchOpen(false);
                  }}
                  onTouchStart={(e) => {
                    e.preventDefault();
                    onSearchSubmit?.(prod.code);
                    setSearchQuery('');
                    setIsSearchOpen(false);
                  }}
                  className="flex w-full items-start justify-between gap-3 rounded-lg px-3 py-2 text-left transition hover:bg-neutral-100"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-[15px] font-semibold text-neutral-900 leading-snug">{prod.name}</div>
                    <div className="mt-0.5 text-[13px] text-neutral-500">
                      {prod.code} • {prod.unit} • Tồn: <span className="font-semibold text-neutral-700">{formatQty(prod.stockOnHand)}</span>
                    </div>
                  </div>
                  <div className="font-mono text-[15px] font-bold text-[#007AFF] shrink-0 whitespace-nowrap pl-2">
                    {formatMoney(prod.basePrice)} ₫
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Desktop batch actions & count - Hidden on mobile */}
        <div className="hidden md:flex shrink-0 items-center gap-2 border-l border-neutral-200 pl-2 sm:pl-3">
          <span className="text-sm text-neutral-700 whitespace-nowrap hidden sm:inline">
            <strong className="text-neutral-900 font-bold">{items.length}</strong> món ({formatQty(totalQuantity)})
          </span>

          <div className="flex shrink-0 items-center gap-1 rounded-lg border border-neutral-300 bg-neutral-100/90 p-0.5 shadow-sm">
            {onCopySelected && (
              <button
                type="button"
                disabled={!selectedItemIds || selectedItemIds.size === 0}
                onClick={onCopySelected}
                aria-label={`Copy đã chọn (${selectedItemIds ? selectedItemIds.size : 0})`}
                className="flex h-[30px] items-center gap-1 rounded-md px-2 text-[12px] font-medium text-neutral-700 hover:bg-white hover:shadow-sm transition disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:shadow-none cursor-pointer whitespace-nowrap"
                title="Sao chép các dòng đã chọn"
              >
                <FiCopy size={13} className="text-neutral-500 shrink-0" />
                <span>Copy chọn</span>
                <span>({selectedItemIds ? selectedItemIds.size : 0})</span>
              </button>
            )}

            {onCopyAll && (
              <button
                type="button"
                onClick={onCopyAll}
                aria-label="Copy toàn đơn"
                className="flex h-[30px] items-center gap-1 rounded-md px-2 text-[12px] font-medium text-neutral-700 hover:bg-white hover:shadow-sm transition cursor-pointer whitespace-nowrap"
                title="Sao chép toàn bộ đơn hàng"
              >
                <FiCopy size={13} className="text-neutral-500 shrink-0" />
                <span>Toàn đơn</span>
              </button>
            )}

            {onPasteItems && (
              <button
                type="button"
                disabled={isReadOnly || !copiedItems || copiedItems.length === 0}
                onClick={onPasteItems}
                aria-label={`Paste hàng (${copiedItems ? copiedItems.length : 0})`}
                className="flex h-[30px] items-center gap-1 rounded-md px-2 text-[12px] font-semibold text-teal-800 hover:bg-white hover:text-teal-900 hover:shadow-sm transition disabled:opacity-40 disabled:hover:bg-transparent disabled:text-neutral-400 disabled:hover:shadow-none cursor-pointer whitespace-nowrap"
                title="Dán các dòng đã sao chép"
              >
                <FiClipboard size={13} className="text-teal-600 shrink-0" />
                <span>Dán</span>
                <span>({copiedItems ? copiedItems.length : 0})</span>
              </button>
            )}

            {onDuplicateTab && (
              <button
                type="button"
                disabled={isDuplicatingTab}
                onClick={onDuplicateTab}
                aria-label={isDuplicatingTab ? 'Đang nhân bản...' : 'Nhân bản ra tab mới'}
                title="Nhân bản đơn hàng này sang tab mới"
                className="flex h-[30px] items-center gap-1 rounded-md px-2 text-[12px] font-medium text-neutral-700 hover:bg-white hover:shadow-sm transition disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                <FiLayers size={13} className="text-neutral-500 shrink-0" />
                <span>{isDuplicatingTab ? 'Đang nhân bản...' : 'Nhân bản'}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Column Headers for Immediate Scannability - Desktop Only */}
      <div className="hidden md:flex h-9 shrink-0 items-center justify-between border-b border-neutral-200 bg-neutral-50 px-3.5 sm:px-4 text-[12px] font-bold uppercase tracking-wider text-neutral-500">
        <div className="flex items-center gap-2 flex-1 min-w-0">
          {onToggleSelectItem && (
            <input
              ref={selectAllRef}
              type="checkbox"
              checked={isAllSelected}
              disabled={items.length === 0}
              onChange={(e) => handleToggleSelectAll(e.target.checked)}
              aria-label="Chọn tất cả hàng hóa"
              title={isAllSelected ? 'Bỏ chọn tất cả' : 'Chọn tất cả'}
              className="h-3.5 w-3.5 shrink-0 cursor-pointer rounded border-neutral-300 text-teal-800 focus:ring-teal-700 accent-teal-800 disabled:opacity-40 disabled:cursor-not-allowed"
            />
          )}
          <span className="w-4 text-center">#</span>
          <span>Tên hàng hóa</span>
        </div>
        <div className="flex shrink-0 items-center gap-2.5 sm:gap-3 text-right whitespace-nowrap">
          <span className="w-24 sm:w-28 text-right">Đơn giá</span>
          <span className="w-24 sm:w-26 text-center">Số lượng</span>
          <span className="w-28 sm:w-32 text-right">Thành tiền</span>
          <span className="w-16 sm:w-20 shrink-0 text-center">Thao tác</span>
        </div>
      </div>

      {/* Items List */}
      <div className="custom-scrollbar flex-1 overflow-y-auto p-2.5 sm:p-0 pt-1">
        {items.length > 0 ? (
          isMobile ? (
            /* Mobile Touch View: Clean Touch Cards */
            <div className="flex flex-col gap-2.5">
              {items.map((item) => (
                <MobileLineItemCard
                  key={item.id}
                  item={item}
                  isReadOnly={isReadOnly || isItemsReadOnly}
                  onQuantityChange={onQuantityChange}
                  onPriceChange={onPriceChange}
                  onPricingChange={onPricingChange}
                  onUnitChange={onUnitChange}
                  onNoteChange={onNoteChange}
                  onRemove={onRemove}
                />
              ))}
            </div>
          ) : (
            /* Desktop View: Full Table Rows */
            <div>
              {groupItemsBySlot(items).map((group) => (
                <div
                  key={`${group[0].index}-${group[0].id}`}
                  data-slot-index={group[0].index}
                >
                  {group.map((item, itemIndex) => (
                    <div key={item.id} className={itemIndex > 0 ? 'border-t border-dashed border-neutral-300' : ''}>
                      <LineItemRow
                        item={item}
                        isReadOnly={isReadOnly || isItemsReadOnly}
                        onQuantityChange={onQuantityChange}
                        onPriceChange={onPriceChange}
                        onUnitChange={onUnitChange}
                        onPriceBookChange={onPriceBookChange}
                        onPricingChange={onPricingChange}
                        onNoteChange={onNoteChange}
                        onDuplicate={onDuplicate}
                        onRemove={onRemove}
                        selectedForCopy={selectedItemIds?.has(item.id) || false}
                        onToggleSelectForCopy={onToggleSelectItem}
                      />
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )
        ) : (
          <div className="flex h-64 flex-col items-center justify-center p-8 text-center text-neutral-400">
            <p className="text-[16px] font-medium text-neutral-600">Đơn hàng đang trống</p>
            <p className="mt-1.5 text-[14px] text-neutral-400">
              Tìm kiếm sản phẩm để thêm vào đơn.
            </p>
          </div>
        )}
      </div>

      {/* Docked Order Note Footer (Desktop Only) */}
      <div className="hidden md:flex items-center gap-2 border-t border-neutral-200 bg-neutral-50/90 px-3 sm:px-4 py-2 text-sm text-neutral-700">
        <span className="text-neutral-600 font-bold shrink-0 text-xs sm:text-[13px]">Ghi chú:</span>
        <input
          type="text"
          value={documentNote}
          disabled={isReadOnly}
          onChange={(e) => onDocumentNoteChange?.(e.target.value)}
          placeholder="Nhập ghi chú đơn hàng..."
          className="min-w-0 flex-1 h-9 sm:h-8 bg-white border border-neutral-300 rounded-lg px-3 text-sm md:text-[13px] text-neutral-900 outline-none placeholder:text-neutral-400 focus:border-teal-700 focus:ring-1 focus:ring-teal-700/20 disabled:opacity-70 transition-colors"
        />
        {documentNote && !isReadOnly && (
          <button
            type="button"
            onClick={() => onDocumentNoteChange?.('')}
            className="shrink-0 h-9 sm:h-8 px-2.5 rounded-lg text-xs font-bold text-neutral-500 hover:text-neutral-800 hover:bg-neutral-200 active:bg-neutral-300 transition-colors cursor-pointer"
            title="Xóa ghi chú"
          >
            Xóa
          </button>
        )}
      </div>
    </div>
  );
}
