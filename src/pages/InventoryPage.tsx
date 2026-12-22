import React, { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { globalToast } from '../context/ToastContext';
import { confirmAction } from '../context/ConfirmContext';
import {
  FiCalendar,
  FiDownload,
  FiFileMinus,
  FiFilePlus,
  FiPackage,
  FiPlus,
  FiRefreshCw,
  FiSearch,
  FiSliders,
  FiTrash2,
  FiX,
  FiAlertCircle,
  FiCheck,
  FiDollarSign,
  FiArrowLeft,
  FiEdit2,
} from 'react-icons/fi';
import type { AdminNavigationHandlers } from '../types/navigation';
import { ProductCreateModal } from '../components/modals/ProductCreateModal';
import { ProductImportModal } from '../components/modals/ProductImportModal';
import { ProductDetailSheetModal } from '../components/modals/ProductDetailSheetModal';
import { PosIosSidebar } from '../components/sales/PosIosSidebar';
import { useIsMobile } from '../hooks/useIsMobile';
import { useTableWindow } from '../hooks/useTableWindow';
import { getTableExportUrl } from '../lib/api';
import { formatCurrency, formatQty, parseDateTimestamp } from '../lib/format';
import { createWeakSearchIndex, normalizeSearchText } from '../lib/text';
import type { InvoiceTab, Product, ProductPayload } from '../types/sales';

function formatMoneyInput(value: string | number): string {
  const digits = String(value).replace(/[^\d]/g, '');
  if (!digits) return '';
  return new Intl.NumberFormat('vi-VN').format(Number(digits));
}

export type InventoryPageProps = AdminNavigationHandlers & {
  products: Product[];
  isSubmittingProduct?: boolean;
  onCreateProduct: (payload: ProductPayload) => void | Promise<void>;
  onUpdateProduct: (id: string, payload: Partial<Product>) => void | Promise<void>;
  onImportProducts?: (items: Product[]) => void | Promise<void>;
  staffName?: string;
  tabs?: InvoiceTab[];
  activeTabId?: string;
  onSelectTab?: (id: string) => void;
  activeItemCount?: number;
  onOpenCustomerModal?: () => void;
  onOpenReturnInvoiceModal?: () => void;
  onOpenPaymentReceiptModal?: () => void;
};

const inventoryGridStyle: CSSProperties = {
  gridTemplateColumns: '40px minmax(110px, 1.1fr) minmax(180px, 2.2fr) minmax(120px, 1.2fr) minmax(70px, 0.7fr) minmax(120px, 1.2fr) minmax(100px, 1fr)'
};
const inventoryTableMinWidth = 'w-full min-w-full';

interface ProductDesktopRowProps {
  product: Product;
  isSelected: boolean;
  isChecked: boolean;
  onSelect: (product: Product) => void;
  onToggleCheck: (id: string) => void;
}

const ProductDesktopRow = memo(
  function ProductDesktopRow({
    product,
    isSelected,
    isChecked,
    onSelect,
    onToggleCheck
  }: ProductDesktopRowProps) {
    const isNegativeStock = product.stockOnHand < 0;
    const isBelowMin =
      Number(product.minStock ?? 0) > 0 &&
      product.stockOnHand < Number(product.minStock);

    return (
      <tr
        className={`border-b border-black/[0.05] transition-colors min-h-[52px] cursor-pointer ${
          isChecked
            ? 'bg-[#007AFF]/[0.05] hover:bg-[#007AFF]/[0.08]'
            : isSelected
            ? 'bg-[#007AFF]/[0.06]'
            : 'hover:bg-black/[0.02]'
        }`}
        onClick={() => onSelect(product)}
      >
        <td className="py-3 pl-4 pr-3 w-[130px] min-w-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelect(product);
            }}
            className="font-bold text-[#007AFF] hover:underline tracking-tight text-[13px] font-mono truncate block text-left cursor-pointer"
            title={product.code}
          >
            {product.code}
          </button>
        </td>

        <td className="py-3 px-3 min-w-[200px]">
          <div className="flex flex-col justify-center leading-tight">
            <span className="font-semibold text-[#1C1C1E] text-[13px] tracking-tight truncate block" title={product.name}>
              {product.name}
            </span>
            {product.barcode ? (
              <span className="tabular-nums font-mono text-[11px] text-[#8E8E93] font-medium mt-0.5 truncate block" title={product.barcode}>
                {product.barcode}
              </span>
            ) : null}
          </div>
        </td>

        <td className="py-3 px-3 w-[140px] min-w-0">
          <span className="text-[#636366] text-[12.5px] truncate block" title={product.category || UNCATEGORIZED_GROUP}>
            {product.category || UNCATEGORIZED_GROUP}
          </span>
        </td>

        <td className="py-3 px-2 text-center w-[70px] min-w-0">
          <span className="text-[#8E8E93] text-[12px] whitespace-nowrap">
            {product.unit || 'cái'}
          </span>
        </td>

        <td className="py-3 px-3 text-right font-mono font-bold tabular-nums text-[#1C1C1E] text-[13.5px] whitespace-nowrap w-[120px] min-w-0">
          {formatCurrency(product.basePrice)}
        </td>

        <td className="py-3 pr-4 pl-3 text-right whitespace-nowrap w-[110px] min-w-0">
          <span
            className={`inline-flex min-w-[56px] justify-center whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-mono font-bold leading-normal tabular-nums ${
              isNegativeStock
                ? 'bg-[#FF3B30]/[0.12] text-[#FF3B30]'
                : isBelowMin
                ? 'bg-[#FF9500]/[0.12] text-[#B25000]'
                : 'bg-[#34C759]/[0.12] text-[#248A3D]'
            }`}
          >
            {formatQty(product.stockOnHand)}
          </span>
        </td>
      </tr>
    );
  },
  (prev, next) => {
    return (
      prev.isSelected === next.isSelected &&
      prev.isChecked === next.isChecked &&
      prev.product.id === next.product.id &&
      prev.product.code === next.product.code &&
      prev.product.name === next.product.name &&
      prev.product.basePrice === next.product.basePrice &&
      prev.product.stockOnHand === next.product.stockOnHand &&
      prev.product.category === next.product.category &&
      prev.product.unit === next.product.unit &&
      prev.product.minStock === next.product.minStock &&
      prev.product.averageCost === next.product.averageCost
    );
  }
);

interface ProductMobileCardProps {
  product: Product;
  isSelected: boolean;
  onSelect: (product: Product) => void;
}

const ProductMobileCard = memo(
  function ProductMobileCard({ product, isSelected, onSelect }: ProductMobileCardProps) {
    const isNegativeStock = product.stockOnHand < 0;
    const isBelowMin =
      Number(product.minStock ?? 0) > 0 &&
      product.stockOnHand < Number(product.minStock);

    return (
      <div
        className={`rounded-xl border bg-white shadow-sm overflow-hidden transition cursor-pointer select-none ${
          isSelected
            ? 'border-[#007AFF] ring-1 ring-[#007AFF]/30'
            : 'border-black/[0.08] hover:border-black/[0.14] active:bg-black/[0.02]'
        }`}
        onClick={() => onSelect(product)}
      >
        <div className="p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono font-bold text-[#007AFF] text-sm">
              {product.code}
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                isNegativeStock
                  ? 'bg-[#FF3B30]/[0.12] text-[#FF3B30]'
                  : isBelowMin
                  ? 'bg-[#FF9500]/[0.12] text-[#B25000]'
                  : 'bg-[#34C759]/[0.12] text-[#248A3D]'
              }`}
            >
              Tồn: {formatQty(product.stockOnHand)} {product.unit || 'cái'}
            </span>
          </div>

          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span className="font-bold text-[#1C1C1E] text-sm truncate">
              {product.name}
            </span>
            <span className="font-mono text-base font-extrabold text-[#1C1C1E] shrink-0 tabular-nums">
              {formatCurrency(product.basePrice)}
            </span>
          </div>

          <div className="mt-1 flex items-center justify-between text-xs text-[#636366]">
            <span>Nhóm: {product.category || UNCATEGORIZED_GROUP}</span>
            <span>Vốn: {formatCurrency(product.averageCost ?? 0)}</span>
          </div>
        </div>
      </div>
    );
  },
  (prev, next) => {
    return (
      prev.isSelected === next.isSelected &&
      prev.product.id === next.product.id &&
      prev.product.code === next.product.code &&
      prev.product.name === next.product.name &&
      prev.product.basePrice === next.product.basePrice &&
      prev.product.stockOnHand === next.product.stockOnHand &&
      prev.product.category === next.product.category &&
      prev.product.unit === next.product.unit &&
      prev.product.minStock === next.product.minStock &&
      prev.product.averageCost === next.product.averageCost
    );
  }
);
const UNCATEGORIZED_GROUP = 'Chưa phân loại';

const getCachedProductSearch = createWeakSearchIndex<Product>((product) =>
  `${product.code} ${product.name} ${product.barcode ?? ''} ${product.brand ?? ''} ${product.location ?? ''}`
);

export function InventoryPage(props: InventoryPageProps) {
  const {
    products,
    isSubmittingProduct = false,
    onCreateProduct,
    onUpdateProduct,
    onImportProducts,
    onOpenInventoryAuditPage
  } = props;

  const [isFilterSidebarOpen, setFilterSidebarOpen] = useState(true);
  const isMobile = useIsMobile();
  const [isCreateModalOpen, setCreateModalOpen] = useState(false);
  const [isImportModalOpen, setImportModalOpen] = useState(false);
  const [selectedProductForModal, setSelectedProductForModal] = useState<Product | null>(null);
  const [selectedProductIds, setSelectedProductIds] = useState<Set<string>>(() => new Set());

  const handleOpenProductModal = useCallback((product: Product) => {
    setSelectedProductForModal(product);
  }, []);

  const handleCloseProductModal = useCallback(() => {
    setSelectedProductForModal(null);
  }, []);

  const handleToggleCheckProduct = useCallback((id: string) => {
    setSelectedProductIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);



  const [expandedProductId, setExpandedProductId] = useState<string | null>(null);
  const [activeInlineTab, setActiveInlineTab] = useState<'info' | 'stock'>('info');
  const [query, setQuery] = useState('');
  const [stockFilter, setStockFilter] = useState<'all' | 'negative' | 'below-min'>('all');
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [productDraft, setProductDraft] = useState<Partial<Product>>({});
  const [inlineError, setInlineError] = useState('');
  const [isGroupModalOpen, setGroupModalOpen] = useState(false);
  const [groupSearchQuery, setGroupSearchQuery] = useState('');
  const [selectedCategories, setSelectedCategories] = useState<Set<string>>(() => new Set());
  const [customGroupNames, setCustomGroupNames] = useState<string[]>([]);
  const [isCreatingGroup, setCreatingGroup] = useState(false);
  const [isDeletingGroups, setIsDeletingGroups] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [minStock, setMinStock] = useState('');
  const [maxStock, setMaxStock] = useState('');
  const [dateFilter, setDateFilter] = useState<'all' | 'custom'>('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [isMobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [isFilterPopoverOpen, setFilterPopoverOpen] = useState(false);
  const [mobileVisibleCount, setMobileVisibleCount] = useState(40);
  const filterPopoverRef = useRef<HTMLDivElement>(null);
  const filterBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        isFilterPopoverOpen &&
        filterPopoverRef.current &&
        !filterPopoverRef.current.contains(event.target as Node) &&
        filterBtnRef.current &&
        !filterBtnRef.current.contains(event.target as Node)
      ) {
        setFilterPopoverOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isFilterPopoverOpen]);

  useEffect(() => {
    if (!isGroupModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setGroupModalOpen(false);
        setCreatingGroup(false);
        setNewGroupName('');
        setGroupSearchQuery('');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isGroupModalOpen]);

  const groupOptions = useMemo(() => {
    const counts = new Map<string, number>();
    products.forEach((product) => {
      const category = product.category?.trim() || UNCATEGORIZED_GROUP;
      counts.set(category, (counts.get(category) ?? 0) + 1);
    });
    customGroupNames.forEach((category) => {
      if (!counts.has(category)) {
        counts.set(category, 0);
      }
    });

    const uncatCount = counts.get(UNCATEGORIZED_GROUP) ?? 0;
    const others = Array.from(counts.entries())
      .filter(([name]) => name !== UNCATEGORIZED_GROUP)
      .map(([name, count]) => ({ name, count, isDefault: false }))
      .sort((left, right) => left.name.localeCompare(right.name, 'vi'));

    const result = [];
    if (counts.has(UNCATEGORIZED_GROUP) || customGroupNames.length === 0) {
      result.push({ name: UNCATEGORIZED_GROUP, count: uncatCount, isDefault: true });
    }
    result.push(...others);
    return result;
  }, [customGroupNames, products]);

  const filteredGroupOptions = useMemo(() => {
    const normalized = normalizeSearchText(groupSearchQuery);
    if (!normalized) {
      return groupOptions;
    }

    return groupOptions.filter((group) => normalizeSearchText(group.name).includes(normalized));
  }, [groupOptions, groupSearchQuery]);

  const showAllOption = useMemo(() => {
    if (!groupSearchQuery.trim()) return true;
    return normalizeSearchText('Tất cả').includes(normalizeSearchText(groupSearchQuery));
  }, [groupSearchQuery]);

  const deferredQuery = useDeferredValue(query);

  const filteredProducts = useMemo(() => {
    const normalized = normalizeSearchText(deferredQuery);
    const hasMinPrice = minPrice.trim().length > 0;
    const hasMaxPrice = maxPrice.trim().length > 0;
    const hasMinStock = minStock.trim().length > 0;
    const hasMaxStock = maxStock.trim().length > 0;
    const priceFrom = hasMinPrice ? Number(minPrice) : 0;
    const priceTo = hasMaxPrice ? Number(maxPrice) : 0;
    const stockFrom = hasMinStock ? Number(minStock) : 0;
    const stockTo = hasMaxStock ? Number(maxStock) : 0;
    const hasCategoryFilter = selectedCategories.size > 0;

    return products.filter((product) => {
      if (normalized && !getCachedProductSearch(product).includes(normalized)) {
        return false;
      }

      if (hasCategoryFilter && !selectedCategories.has(product.category?.trim() || UNCATEGORIZED_GROUP)) {
        return false;
      }

      const price = Number(product.basePrice);
      if (hasMinPrice && price < priceFrom) return false;
      if (hasMaxPrice && price > priceTo) return false;

      const stock = Number(product.stockOnHand);
      if (hasMinStock && stock < stockFrom) return false;
      if (hasMaxStock && stock > stockTo) return false;

      if (stockFilter === 'negative' && stock >= 0) return false;
      if (stockFilter === 'below-min') {
        const minS = Number(product.minStock ?? 0);
        if (!(minS > 0 && stock < minS)) return false;
      }

      return true;
    });
  }, [maxPrice, maxStock, minPrice, minStock, products, deferredQuery, selectedCategories, stockFilter]);

  const handleToggleSelectAll = useCallback(() => {
    setSelectedProductIds((prev) => {
      if (prev.size === filteredProducts.length && filteredProducts.length > 0) {
        return new Set();
      }
      return new Set(filteredProducts.map((p) => p.id));
    });
  }, [filteredProducts]);

  const handleUpdateProductFromModal = useCallback(
    async (id: string, payload: Partial<Product>) => {
      await onUpdateProduct(id, payload);
      setSelectedProductForModal((prev) =>
        prev && prev.id === id ? { ...prev, ...payload } : prev
      );
    },
    [onUpdateProduct]
  );

  const handleSellProduct = useCallback(
    (product: Product) => {
      setSelectedProductForModal(null);
      if (props.onBackToPos) {
        props.onBackToPos();
        globalToast.success(`Đã chọn bán mặt hàng: ${product.name}`);
      }
    },
    [props.onBackToPos]
  );

  const handlePrintBarcode = useCallback((product: Product) => {
    globalToast.info(
      `In mã vạch cho sản phẩm: ${product.name} (${product.barcode || product.code})`
    );
  }, []);

  const { countNegative, countBelowMin } = useMemo(() => {
    let neg = 0;
    let below = 0;
    for (let i = 0; i < products.length; i++) {
      const p = products[i];
      const stock = Number(p.stockOnHand);
      if (stock < 0) neg++;
      const minS = Number(p.minStock ?? 0);
      if (minS > 0 && stock < minS) below++;
    }
    return { countNegative: neg, countBelowMin: below };
  }, [products]);

  const { totalStockOnHand, totalRetailValue } = useMemo(() => {
    let stockSum = 0;
    let retailSum = 0;
    for (let i = 0; i < filteredProducts.length; i++) {
      const p = filteredProducts[i];
      const stock = Number(p.stockOnHand) || 0;
      stockSum += stock;
      if (stock > 0) {
        retailSum += (Number(p.basePrice) || 0) * stock;
      }
    }
    return { totalStockOnHand: stockSum, totalRetailValue: retailSum };
  }, [filteredProducts]);

  const {
    scrollContainerRef: desktopScrollRef,
    startIndex: productStartIndex,
    endIndex: productEndIndex,
    topSpacerPx: productTopSpacerPx,
    bottomSpacerPx: productBottomSpacerPx
  } = useTableWindow({
    totalCount: isMobile ? 0 : filteredProducts.length,
    rowHeight: 59,
    overscan: 10,
    threshold: 40
  });

  const windowedDesktopProducts = useMemo(
    () => (isMobile ? [] : filteredProducts.slice(productStartIndex, productEndIndex)),
    [isMobile, filteredProducts, productStartIndex, productEndIndex]
  );

  const selectedVisibleProducts = useMemo(
    () => filteredProducts.filter((product) => selectedProductIds.has(product.id)),
    [filteredProducts, selectedProductIds]
  );
  const isAllVisibleSelected =
    filteredProducts.length > 0 && selectedVisibleProducts.length === filteredProducts.length;

  const toggleVisibleSelection = (checked: boolean) => {
    setSelectedProductIds((current) => {
      const next = new Set(current);
      filteredProducts.forEach((product) => {
        if (checked) {
          next.add(product.id);
        } else {
          next.delete(product.id);
        }
      });
      return next;
    });
  };

  const isAllSelected = useMemo(() => {
    return (
      filteredProducts.length > 0 &&
      filteredProducts.every((p) => selectedProductIds.has(p.id))
    );
  }, [filteredProducts, selectedProductIds]);

  const deletableSelectedGroups = useMemo(() => {
    return Array.from(selectedCategories).filter(
      (name) => name !== UNCATEGORIZED_GROUP
    );
  }, [selectedCategories]);

  const canDeleteSelected = deletableSelectedGroups.length > 0;

  const handleDeleteGroup = async () => {
    if (deletableSelectedGroups.length === 0) return;
    const confirmMessage =
      deletableSelectedGroups.length === 1
        ? `Bạn có chắc chắn muốn xóa nhóm "${deletableSelectedGroups[0]}"?`
        : `Bạn có chắc chắn muốn xóa ${deletableSelectedGroups.length} nhóm hàng đã chọn?`;

    const confirmed = await confirmAction({
      title: 'Xóa nhóm hàng hóa',
      message: confirmMessage,
      confirmLabel: 'Xóa nhóm',
      cancelLabel: 'Hủy',
      tone: 'danger'
    });
    if (!confirmed) return;

    setIsDeletingGroups(true);
    try {
      const toDeleteSet = new Set(deletableSelectedGroups);
      setCustomGroupNames((current) => current.filter((name) => !toDeleteSet.has(name)));

      const affectedProducts = products.filter(
        (p) => p.category && toDeleteSet.has(p.category.trim())
      );
      if (affectedProducts.length > 0) {
        await Promise.all(
          affectedProducts.map((p) =>
            onUpdateProduct(p.id, { category: UNCATEGORIZED_GROUP })
          )
        );
      }

      setSelectedCategories((current) => {
        const next = new Set(current);
        deletableSelectedGroups.forEach((name) => next.delete(name));
        return next;
      });

      globalToast.success(
        deletableSelectedGroups.length === 1
          ? `Đã xóa nhóm "${deletableSelectedGroups[0]}"`
          : `Đã xóa ${deletableSelectedGroups.length} nhóm hàng`
      );
    } catch (error) {
      console.error('Failed to delete groups', error);
      globalToast.error('Lỗi khi xóa nhóm hàng');
    } finally {
      setIsDeletingGroups(false);
    }
  };

  const createGroupOption = () => {
    const trimmed = newGroupName.trim();
    if (!trimmed) {
      return;
    }

    const existing = groupOptions.find(
      (group) => normalizeSearchText(group.name) === normalizeSearchText(trimmed)
    );
    const groupName = existing?.name ?? trimmed;
    if (!existing) {
      setCustomGroupNames((current) =>
        current.some((name) => normalizeSearchText(name) === normalizeSearchText(trimmed))
          ? current
          : [...current, trimmed]
      );
    }

    setSelectedCategories((current) => new Set([...current, groupName]));
    setGroupSearchQuery('');
    setNewGroupName('');
    setCreatingGroup(false);
  };

  const hasActiveFilters =
    query.trim() !== '' ||
    selectedCategories.size > 0 ||
    minPrice !== '' ||
    maxPrice !== '' ||
    minStock !== '' ||
    maxStock !== '' ||
    stockFilter !== 'all' ||
    dateFilter !== 'all';

  const resetAllFilters = () => {
    setQuery('');
    setSelectedCategories(new Set());
    setMinPrice('');
    setMaxPrice('');
    setMinStock('');
    setMaxStock('');
    setStockFilter('all');
    setDateFilter('all');
    setStartDate('');
    setEndDate('');
    setInlineError('Đã xóa bộ lọc hàng hóa.');
  };

  const renderFilterContent = () => (
    <>
      <div className="flex items-center justify-between pb-3 border-b border-black/[0.06]">
        <h2 className="text-base font-bold text-[#1C1C1E]">Hàng hóa</h2>
        <button
          type="button"
          onClick={resetAllFilters}
          className="text-sm font-semibold text-[#007AFF] hover:underline transition cursor-pointer"
        >
          Xóa bộ lọc
        </button>
      </div>

      {/* Nhóm hàng */}
      <div className="border-b border-black/[0.06] py-4">
        <div className="flex items-center justify-between mb-2">
          <span className="text-sm font-bold text-[#1C1C1E]">
            Nhóm hàng
          </span>
          {selectedCategories.size > 0 && (
            <span className="text-sm font-bold text-[#007AFF]">
              {selectedCategories.size} đã chọn
            </span>
          )}
        </div>
        <button
          type="button"
          className="flex w-full items-center justify-between rounded-[10px] border border-black/[0.08] bg-[#F9F9FB] px-3.5 py-2.5 text-sm font-semibold text-[#1C1C1E] hover:bg-black/[0.03] shadow-sm transition cursor-pointer"
          onClick={() => setGroupModalOpen(true)}
        >
          <span>Nhóm hàng {selectedCategories.size > 0 && `(${selectedCategories.size})`}</span>
          <span className="text-[#8E8E93] text-sm">►</span>
        </button>
      </div>

      {/* Giá bán Filter */}
      <div className="space-y-3 border-b border-black/[0.06] py-4">
        <label className="block text-sm font-bold text-[#1C1C1E]">
          Giá bán
        </label>
        <div className="flex items-center gap-2">
          <span className="w-8 text-sm font-medium text-[#636366]">Từ</span>
          <input
            type="number"
            onFocus={(e) => e.target.select()}
            className="h-9.5 flex-1 rounded-[10px] border border-black/[0.1] bg-white px-3 text-sm text-[#1C1C1E] placeholder:text-[#8E8E93] focus:border-[#007AFF] focus:ring-1 focus:ring-[#007AFF]/20 outline-none transition"
            placeholder="Nhập giá trị"
            value={minPrice}
            onChange={(event) => setMinPrice(event.target.value)}
          />
        </div>
        <div className="flex items-center gap-2">
          <span className="w-8 text-sm font-medium text-[#636366]">Tới</span>
          <input
            type="number"
            onFocus={(e) => e.target.select()}
            className="h-9.5 flex-1 rounded-[10px] border border-black/[0.1] bg-white px-3 text-sm text-[#1C1C1E] placeholder:text-[#8E8E93] focus:border-[#007AFF] focus:ring-1 focus:ring-[#007AFF]/20 outline-none transition"
            placeholder="Nhập giá trị"
            value={maxPrice}
            onChange={(event) => setMaxPrice(event.target.value)}
          />
        </div>
      </div>

      {/* Tồn kho Filter */}
      <div className="space-y-3 border-b border-black/[0.06] py-4">
        <label className="block text-sm font-bold text-[#1C1C1E]">
          Tồn kho
        </label>
        <div className="flex items-center gap-2">
          <span className="w-8 text-sm font-medium text-[#636366]">Từ</span>
          <input
            type="number"
            onFocus={(e) => e.target.select()}
            className="h-9.5 flex-1 rounded-[10px] border border-black/[0.1] bg-white px-3 text-sm text-[#1C1C1E] placeholder:text-[#8E8E93] focus:border-[#007AFF] focus:ring-1 focus:ring-[#007AFF]/20 outline-none transition"
            placeholder="Nhập số lượng"
            value={minStock}
            onChange={(event) => setMinStock(event.target.value)}
          />
        </div>
        <div className="flex items-center gap-2">
          <span className="w-8 text-sm font-medium text-[#636366]">Tới</span>
          <input
            type="number"
            onFocus={(e) => e.target.select()}
            className="h-9.5 flex-1 rounded-[10px] border border-black/[0.1] bg-white px-3 text-sm text-[#1C1C1E] placeholder:text-[#8E8E93] focus:border-[#007AFF] focus:ring-1 focus:ring-[#007AFF]/20 outline-none transition"
            placeholder="Nhập số lượng"
            value={maxStock}
            onChange={(event) => setMaxStock(event.target.value)}
          />
        </div>
      </div>

      {/* Ngày tạo Filter */}
      <div className="space-y-3 py-4">
        <label className="block text-sm font-bold text-[#1C1C1E]">
          Ngày tạo
        </label>
        <label
          className={`flex cursor-pointer items-center gap-3 rounded-[10px] border p-2.5 text-sm transition ${
            dateFilter === 'all'
              ? 'border-[#007AFF] bg-blue-50/60 text-[#007AFF] font-bold'
              : 'border-black/[0.08] bg-white hover:bg-black/[0.02] text-[#1C1C1E]'
          }`}
        >
          <input
            type="radio"
            checked={dateFilter === 'all'}
            onChange={() => setDateFilter('all')}
            className="h-4.5 w-4.5 accent-[#007AFF]"
          />
          <span className="flex-1">Toàn thời gian</span>
        </label>
        <label
          className={`flex cursor-pointer items-center gap-3 rounded-[10px] border p-2.5 text-sm transition ${
            dateFilter === 'custom'
              ? 'border-[#007AFF] bg-blue-50/60 text-[#007AFF] font-bold'
              : 'border-black/[0.08] bg-white hover:bg-black/[0.02] text-[#1C1C1E]'
          }`}
        >
          <input
            type="radio"
            checked={dateFilter === 'custom'}
            onChange={() => setDateFilter('custom')}
            className="h-4.5 w-4.5 accent-[#007AFF]"
          />
          <span className="flex-1">Tùy chỉnh</span>
        </label>
        {dateFilter === 'custom' && (
          <div className="mt-2.5 space-y-2.5 pl-2 text-sm">
            <div className="flex items-center gap-2">
              <span className="w-8 text-sm font-medium text-[#636366]">Từ</span>
              <input
                type="date"
                className="h-9.5 flex-1 rounded-[10px] border border-black/[0.1] bg-white px-2.5 text-sm text-[#1C1C1E] outline-none focus:border-[#007AFF]"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </div>
            <div className="flex items-center gap-2">
              <span className="w-8 text-sm font-medium text-[#636366]">Đến</span>
              <input
                type="date"
                className="h-9.5 flex-1 rounded-[10px] border border-black/[0.1] bg-white px-2.5 text-sm text-[#1C1C1E] outline-none focus:border-[#007AFF]"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>
          </div>
        )}
      </div>
    </>
  );

  if (isMobile) {
    const negativeCount = products.filter((p) => (p.stockOnHand ?? 0) < 0).length;
    const belowMinCount = products.filter(
      (p) => Number(p.minStock ?? 0) > 0 && (p.stockOnHand ?? 0) < Number(p.minStock)
    ).length;
    const visibleProducts = filteredProducts.slice(0, mobileVisibleCount);

    return (
      <div
        data-testid="mobile-inventory-page"
        className="flex flex-col h-screen w-screen bg-[#F2F2F7] overflow-hidden select-none font-sans text-[#1C1C1E] antialiased"
      >
        {/* 1. Native Mobile Sticky Header */}
        <header className="sticky top-0 z-30 grid grid-cols-[auto_1fr_auto] items-center gap-2 min-h-[54px] pt-[env(safe-area-inset-top,0px)] px-3.5 bg-white/95 border-b border-black/[0.08] shrink-0">
          {props.onBackToPos ? (
            <button
              type="button"
              data-testid="mobile-inventory-back-btn"
              onClick={props.onBackToPos}
              aria-label="Quay lại POS"
              className="ios-press inline-flex items-center gap-1.5 h-9 min-h-[40px] px-3 rounded-full bg-black/[0.05] active:bg-black/[0.1] text-[#1C1C1E] font-semibold text-[13.5px] cursor-pointer"
            >
              <FiArrowLeft size={16} aria-hidden="true" />
              <span>POS</span>
            </button>
          ) : (
            <span className="w-12" />
          )}

          <div className="text-center min-w-0">
            <h1 className="text-[16px] font-bold text-[#1C1C1E] tracking-[-0.015em] truncate">
              Hàng hóa
            </h1>
            <p className="text-[11px] font-medium text-[#6E6E73] tabular-nums truncate">
              {filteredProducts.length} mặt hàng
            </p>
          </div>

          <button
            type="button"
            aria-label="Thêm hàng hóa"
            onClick={() => setCreateModalOpen(true)}
            className="ios-press inline-flex items-center gap-1 h-9 min-h-[40px] px-3 rounded-full bg-[#007AFF] active:bg-[#0056B3] text-white font-semibold text-[13px] shadow-sm cursor-pointer"
          >
            <FiPlus size={15} aria-hidden="true" />
            <span>Thêm</span>
          </button>
        </header>

        {/* 2. Mobile Search + Essential Filter Chips */}
        <div className="shrink-0 bg-white border-b border-black/[0.06] px-4 py-2.5 space-y-2.5">
          <div className="relative">
            <FiSearch className="w-4 h-4 text-[#8E8E93] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setMobileVisibleCount(40);
              }}
              placeholder="Tìm tên hàng hóa..."
              aria-label="Tìm tên hàng hóa"
              className="w-full h-10 pl-10 pr-9 text-base bg-[#F2F2F7] focus:bg-white border border-transparent focus:border-[#007AFF] rounded-[12px] text-[#1C1C1E] placeholder:text-[#8E8E93] focus:outline-none transition-colors"
            />
            {query && (
              <button
                type="button"
                aria-label="Xóa từ khóa"
                onClick={() => {
                  setQuery('');
                  setMobileVisibleCount(40);
                }}
                className="ios-hit-target absolute right-2.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-black/[0.15] text-white flex items-center justify-center cursor-pointer"
              >
                <FiX size={12} aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-3 p-0.5 rounded-[10px] bg-[#767680]/[0.12] text-[12.5px] font-semibold">
            {[
              { id: 'all' as const, label: `Tất cả (${products.length})` },
              { id: 'below-min' as const, label: `Sắp hết (${belowMinCount})` },
              { id: 'negative' as const, label: `Tồn âm (${negativeCount})` }
            ].map((chip) => {
              const active = stockFilter === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => {
                    setStockFilter(chip.id);
                    setMobileVisibleCount(40);
                  }}
                  className={`ios-press h-8 rounded-[8px] px-1 truncate transition cursor-pointer ${
                    active ? 'bg-white text-[#007AFF] shadow-sm font-bold' : 'text-[#6E6E73]'
                  }`}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* 3. Single-Column Essential Product Cards */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3.5 space-y-2.5 pb-[max(1.75rem,env(safe-area-inset-bottom))] ios-mobile-scroll">
          {visibleProducts.length === 0 ? (
            <div className="ios-mobile-card py-12 px-5 text-center space-y-2">
              <div className="w-12 h-12 mx-auto rounded-full bg-black/[0.05] text-[#8E8E93] flex items-center justify-center">
                <FiPackage size={22} aria-hidden="true" />
              </div>
              <div className="text-[15px] font-bold text-[#1C1C1E]">Không tìm thấy hàng hóa</div>
              <p className="text-[13px] text-[#6E6E73]">
                Thử đổi từ khóa tìm kiếm hoặc chọn bộ lọc khác.
              </p>
            </div>
          ) : (
            <>
              {visibleProducts.map((product) => {
                const stock = product.stockOnHand ?? 0;
                const isNeg = stock < 0;
                const isLow =
                  stock <= 0 ||
                  (Number(product.minStock ?? 0) > 0 && stock < Number(product.minStock));
                return (
                  <button
                    key={product.id}
                    type="button"
                    onClick={() => handleOpenProductModal(product)}
                    className="ios-mobile-card w-full p-3.5 text-left flex items-center justify-between gap-3 active:bg-black/[0.03] transition cursor-pointer"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="text-[15px] font-semibold text-[#1C1C1E] leading-snug line-clamp-2">
                        {product.name}
                      </div>
                      <div className="flex items-center gap-1.5 text-[12px] text-[#6E6E73] truncate">
                        <span>{product.unit || 'cái'}</span>
                        {product.category ? (
                          <>
                            <span aria-hidden="true">•</span>
                            <span className="truncate">{product.category}</span>
                          </>
                        ) : null}
                      </div>
                    </div>

                    <div className="shrink-0 text-right space-y-1.5">
                      <div className="text-[15px] font-bold text-[#1C1C1E] num-display tabular-nums">
                        {formatCurrency(product.basePrice)} ₫
                      </div>
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11.5px] font-bold tabular-nums ${
                          isNeg
                            ? 'bg-[#FF3B30]/[0.12] text-[#D70015]'
                            : isLow
                              ? 'bg-[#FF9500]/[0.14] text-[#B25000]'
                              : 'bg-[#34C759]/[0.12] text-[#248A3D]'
                        }`}
                      >
                        Tồn: {formatQty(stock)}
                      </span>
                    </div>
                  </button>
                );
              })}

              {filteredProducts.length > mobileVisibleCount && (
                <div className="pt-2 text-center">
                  <button
                    type="button"
                    onClick={() => setMobileVisibleCount((c) => c + 40)}
                    className="ios-press h-10 px-5 rounded-full bg-[#007AFF]/10 text-[#007AFF] font-semibold text-[13px] cursor-pointer"
                  >
                    Xem thêm ({filteredProducts.length - mobileVisibleCount} mặt hàng)
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        {/* Shared Modals */}
        <ProductDetailSheetModal
          product={selectedProductForModal}
          isOpen={Boolean(selectedProductForModal)}
          onClose={handleCloseProductModal}
          onUpdateProduct={handleUpdateProductFromModal}
          onSellProduct={handleSellProduct}
          onPrintBarcode={handlePrintBarcode}
          isSubmitting={isSubmittingProduct}
        />

        {isCreateModalOpen && (
          <ProductCreateModal
            existingCategories={groupOptions.map((g) => g.name)}
            isSubmitting={isSubmittingProduct}
            onClose={() => setCreateModalOpen(false)}
            onSubmit={async (payload) => {
              await onCreateProduct(payload);
              setCreateModalOpen(false);
            }}
          />
        )}
      </div>
    );
  }

  return (
    <div className="sales-shell flex h-screen w-screen overflow-hidden bg-[#F2F2F7] p-2.5 gap-2.5 select-none text-[13px] font-sans antialiased">
      {/* 1. VÙNG 1: PANEL TỔNG BÊN TRÁI (PosIosSidebar - Giống hệt Bán Hàng & Hóa Đơn) */}
      {!isMobile && (
        <PosIosSidebar
          activePage="inventory"
          staffName={props.staffName || 'Thu ngân'}
          tabs={props.tabs ?? []}
          activeTabId={props.activeTabId ?? ''}
          activeItemCount={props.activeItemCount ?? (props.tabs?.length || 0)}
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
          onOpenReturnInvoiceModal={props.onOpenReturnInvoiceModal}
          onOpenPaymentReceiptModal={props.onOpenPaymentReceiptModal}
        />
      )}

      {/* 2. VÙNG 2: MÀN HÌNH CHÍNH QUẢN LÝ HÀNG HÓA */}
      <main className="flex min-w-0 flex-1 flex-col overflow-hidden gap-2.5">
        {/* Mobile Header (< md) */}
        {isMobile ? (
          <header className="sticky top-0 z-40 flex h-14 shrink-0 items-center justify-between border border-black/[0.06] rounded-[18px] bg-white/90 backdrop-blur-xl px-3 shadow-sm">
            <div className="flex items-center gap-2 min-w-0">
              {props.onBackToPos && (
                <button
                  type="button"
                  onClick={props.onBackToPos}
                  className="flex h-9 w-9 items-center justify-center rounded-xl bg-black/[0.05] text-[#1C1C1E] active:bg-black/[0.1] cursor-pointer shrink-0"
                  title="Quay lại POS"
                >
                  <FiArrowLeft size={18} />
                </button>
              )}
              <div className="min-w-0">
                <h1 className="font-bold text-[#1C1C1E] text-sm truncate">
                  Quản lý Hàng hóa
                </h1>
                <div className="text-[11px] text-[#636366] font-semibold tabular-nums">
                  {filteredProducts.length} hàng hiển thị
                </div>
              </div>
            </div>

            <button
              type="button"
              aria-label="Tạo mới"
              className="flex h-9 items-center gap-1.5 rounded-[10px] bg-[#007AFF] px-3.5 text-xs font-bold text-white shadow-sm shadow-blue-500/20 active:bg-[#0056B3] transition cursor-pointer"
              onClick={() => setCreateModalOpen(true)}
            >
              <FiPlus size={15} />
              <span>Hàng hóa</span>
            </button>
          </header>
        ) : (
          /* Desktop Header chuẩn iPadOS */
          <header className="h-[52px] px-3.5 bg-white/85 backdrop-blur-xl border border-black/[0.06] rounded-[18px] flex items-center justify-between gap-3 shrink-0 shadow-sm">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-[10px] bg-[#007AFF]/10 text-[#007AFF] flex items-center justify-center font-bold shrink-0">
                  <FiPackage size={17} />
                </span>
                <h1 className="font-bold text-[16px] text-[#1C1C1E] tracking-tight truncate">
                  Quản lý Hàng hóa
                </h1>
                <h2 className="sr-only">Hàng hóa</h2>
                <span className="px-2.5 py-0.5 rounded-full bg-black/[0.05] text-[#636366] text-[11.5px] font-bold tabular-nums shrink-0">
                  {filteredProducts.length} / {products.length} hàng
                </span>
              </div>

              {/* Segmented Control */}
              <div className="hidden md:flex items-center p-0.5 rounded-[10px] bg-[#767680]/[0.1] text-[12px] font-medium ml-1">
                <div
                  data-testid="tab-hang-hoa"
                  className="px-3 py-1 rounded-[8px] bg-white text-[#007AFF] font-bold shadow-sm cursor-default"
                >
                  Hàng hóa
                </div>
                {onOpenInventoryAuditPage && (
                  <button
                    type="button"
                    data-testid="tab-kiem-kho"
                    onClick={onOpenInventoryAuditPage}
                    className="ios-press px-3 py-1 rounded-[8px] text-[#636366] hover:text-[#1C1C1E] transition cursor-pointer"
                  >
                    Kiểm kho
                  </button>
                )}
              </div>

              {/* Backward compatibility hidden links */}
              <div className="sr-only">
                <button type="button" aria-label="Giao dịch" onClick={props.onOpenOrdersPage}>Giao dịch</button>
                <button type="button" aria-label="Đặt hàng" onClick={props.onOpenOrdersPage}>Đặt hàng</button>
                <button type="button" aria-label="Hóa đơn" onClick={props.onOpenOrdersPage}>Hóa đơn</button>
                <button type="button" aria-label="Trả hàng" onClick={props.onOpenOrderReturnsPage}>Trả hàng</button>
                <button type="button" aria-label="Đối tác" onClick={props.onOpenSuppliersPage}>Đối tác</button>
                <button type="button" aria-label="Nhà cung cấp" onClick={props.onOpenSuppliersPage}>Nhà cung cấp</button>
                <button type="button" aria-label="Nhập hàng" onClick={props.onOpenPurchaseOrdersPage}>Nhập hàng</button>
                <button type="button" aria-label="Trả hàng nhập" onClick={props.onOpenPurchaseReturnsPage}>Trả hàng nhập</button>
              </div>
            </div>

            {/* Quick Header Actions */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                aria-label="Tạo mới"
                onClick={() => setCreateModalOpen(true)}
                className="ios-press h-[34px] px-3.5 rounded-[10px] bg-[#007AFF] hover:bg-[#0056B3] text-white font-bold text-[12.5px] flex items-center gap-1.5 shadow-sm shadow-blue-500/20 cursor-pointer"
              >
                <FiPlus size={15} />
                <span>Thêm hàng</span>
              </button>
              <button
                type="button"
                aria-label="Tạo mới"
                onClick={() => setCreateModalOpen(true)}
                className="sr-only"
              >
                Tạo mới
              </button>

              <button
                type="button"
                onClick={() => setImportModalOpen(true)}
                className="ios-press h-[34px] px-3 rounded-[10px] bg-white hover:bg-black/[0.03] border border-black/[0.08] text-[#1C1C1E] font-semibold text-[12.5px] flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                <FiFilePlus size={14} className="text-[#636366]" />
                <span className="hidden sm:inline">Import file</span>
              </button>

              <a
                href={getTableExportUrl('products')}
                onClick={(e) => { e.currentTarget.href = getTableExportUrl('products'); }}
                download="products.csv"
                className="ios-press h-[34px] px-3 rounded-[10px] bg-white hover:bg-black/[0.03] border border-black/[0.08] text-[#1C1C1E] font-semibold text-[12.5px] flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                <FiDownload size={14} className="text-[#636366]" />
                <span className="hidden sm:inline">Xuất file</span>
              </a>
            </div>
          </header>
        )}

        {/* 2. THANH TÌM KIẾM SPOTLIGHT + BỘ LỌC THÔNG SỐ (bo loc.html) + BỘ LỌC TỒN KHO */}
        <section className="h-[46px] px-3.5 bg-white/85 backdrop-blur-xl border border-black/[0.06] rounded-[16px] flex items-center justify-between gap-3 shrink-0 shadow-sm relative z-20">
          <div className="flex items-center gap-2 flex-1 max-w-xl relative">
            {/* Nút Mở bộ lọc kèm Popover từ bo loc.html */}
            <div className="relative">
              <button
                ref={filterBtnRef}
                type="button"
                onClick={() => setFilterPopoverOpen((prev) => !prev)}
                title="Lọc theo thuộc tính"
                className="ios-press h-[32px] px-3 rounded-[9px] bg-[#767680]/[0.08] hover:bg-[#767680]/[0.14] text-[#1C1C1E] font-semibold text-[12px] flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <FiSliders className="w-3.5 h-3.5 text-[#007AFF]" />
                <span>Mở bộ lọc</span>
                {hasActiveFilters && (
                  <span className="w-2 h-2 rounded-full bg-[#007AFF]" />
                )}
              </button>

              {/* MODAL POPOVER NHỎ GỌN iPADOS (TỪ bo loc.html) */}
              {isFilterPopoverOpen && (
                <div
                  ref={filterPopoverRef}
                  className="absolute top-[38px] left-0 z-50 w-[320px] rounded-[22px] p-3.5 space-y-3 bg-white/95 backdrop-blur-2xl border border-black/[0.08] shadow-2xl animate-in fade-in zoom-in-95 duration-150"
                >
                  {/* Header Popover */}
                  <div className="flex items-center justify-between pb-1.5 border-b border-black/[0.06]">
                    <div className="flex items-center gap-1.5">
                      <span className="w-6 h-6 rounded-[7px] bg-[#007AFF]/[0.12] text-[#007AFF] flex items-center justify-center">
                        <FiSliders className="w-3.5 h-3.5 text-[#007AFF]" />
                      </span>
                      <span className="font-bold text-[13.5px] text-[#1C1C1E] tracking-tight">Bộ lọc hàng hóa</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setFilterPopoverOpen(false)}
                      className="ios-press w-6 h-6 rounded-full bg-[#767680]/[0.12] hover:bg-[#767680]/[0.2] text-[#636366] text-xs font-bold flex items-center justify-center cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>

                  {/* Khối 1: Nhóm hàng */}
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-[#8E8E93] pl-0.5">NHÓM HÀNG</label>
                    <button
                      type="button"
                      onClick={() => {
                        setFilterPopoverOpen(false);
                        setGroupModalOpen(true);
                      }}
                      className="w-full h-[32px] px-3 rounded-[9px] bg-[#767680]/[0.08] hover:bg-[#767680]/[0.14] text-[#1C1C1E] font-semibold text-[12px] flex items-center justify-between cursor-pointer transition"
                    >
                      <span>{selectedCategories.size > 0 ? `Đã chọn (${selectedCategories.size}) nhóm` : 'Tất cả các nhóm'}</span>
                      <span className="text-[#8E8E93] text-xs">►</span>
                    </button>
                  </div>

                  {/* Khối 2: Khoảng giá bán */}
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-[#8E8E93] pl-0.5">KHOẢNG GIÁ BÁN</label>
                    <div className="rounded-[12px] overflow-hidden divide-y divide-black/[0.05] bg-[#F2F2F7] border border-black/[0.06]">
                      <div className="flex items-center justify-between px-3 py-1.5 bg-white/70">
                        <span className="text-[11.5px] text-[#636366] font-medium">Từ giá:</span>
                        <input
                          type="number"
                          value={minPrice}
                          onChange={(e) => setMinPrice(e.target.value)}
                          placeholder="0"
                          className="bg-transparent text-[12px] font-bold text-[#1C1C1E] tabular-nums text-right focus:outline-none cursor-pointer w-28"
                        />
                      </div>
                      <div className="flex items-center justify-between px-3 py-1.5 bg-white/70">
                        <span className="text-[11.5px] text-[#636366] font-medium">Đến giá:</span>
                        <input
                          type="number"
                          value={maxPrice}
                          onChange={(e) => setMaxPrice(e.target.value)}
                          placeholder="Tối đa"
                          className="bg-transparent text-[12px] font-bold text-[#1C1C1E] tabular-nums text-right focus:outline-none cursor-pointer w-28"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Khối 3: Khoảng tồn kho */}
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-[#8E8E93] pl-0.5">KHOẢNG TỒN KHO</label>
                    <div className="rounded-[12px] overflow-hidden divide-y divide-black/[0.05] bg-[#F2F2F7] border border-black/[0.06]">
                      <div className="flex items-center justify-between px-3 py-1.5 bg-white/70">
                        <span className="text-[11.5px] text-[#636366] font-medium">Từ tồn:</span>
                        <input
                          type="number"
                          value={minStock}
                          onChange={(e) => setMinStock(e.target.value)}
                          placeholder="0"
                          className="bg-transparent text-[12px] font-bold text-[#1C1C1E] tabular-nums text-right focus:outline-none cursor-pointer w-28"
                        />
                      </div>
                      <div className="flex items-center justify-between px-3 py-1.5 bg-white/70">
                        <span className="text-[11.5px] text-[#636366] font-medium">Đến tồn:</span>
                        <input
                          type="number"
                          value={maxStock}
                          onChange={(e) => setMaxStock(e.target.value)}
                          placeholder="Tối đa"
                          className="bg-transparent text-[12px] font-bold text-[#1C1C1E] tabular-nums text-right focus:outline-none cursor-pointer w-28"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Khối 4: Thao tác */}
                  <div className="flex items-center justify-between pt-1 gap-2 border-t border-black/[0.05]">
                    <button
                      type="button"
                      onClick={resetAllFilters}
                      className="ios-press px-2.5 py-1.5 rounded-[8px] text-[11.5px] font-semibold text-[#8E8E93] hover:text-[#1C1C1E] cursor-pointer"
                    >
                      Thiết lập lại
                    </button>
                    <button
                      type="button"
                      onClick={() => setFilterPopoverOpen(false)}
                      className="ios-press px-3.5 py-1.5 rounded-[8px] bg-[#007AFF] hover:bg-[#0056B3] text-white text-[12px] font-bold shadow-sm cursor-pointer"
                    >
                      Áp dụng
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Spotlight Search Box */}
            <div className="relative flex-1">
              <FiSearch className="w-4 h-4 text-[#8E8E93] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Theo mã, tên hàng..."
                className="w-full h-[32px] pl-9 pr-7 text-[12.5px] bg-[#767680]/[0.08] focus:bg-white border border-transparent focus:border-[#007AFF] rounded-[9px] text-[#1C1C1E] placeholder:text-[#8E8E93] focus:outline-none transition-all"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-[#8E8E93]/30 hover:bg-[#8E8E93]/50 text-[#1C1C1E] text-[10px] font-bold flex items-center justify-center cursor-pointer"
                >
                  ✕
                </button>
              )}
            </div>
          </div>

          {/* Bộ lọc phân loại trạng thái tồn kho bên phải */}
          <div className="flex items-center gap-2">
            <div className="hidden sm:flex items-center p-0.5 rounded-[9px] bg-[#767680]/[0.1] text-[11.5px] font-semibold">
              <button
                type="button"
                onClick={() => setStockFilter('all')}
                className={`ios-press px-2.5 py-1 rounded-[7px] transition cursor-pointer ${
                  stockFilter === 'all'
                    ? 'bg-white text-[#007AFF] font-bold shadow-sm'
                    : 'text-[#636366] hover:text-[#1C1C1E]'
                }`}
              >
                Tất cả ({products.length})
              </button>

              <button
                type="button"
                onClick={() => setStockFilter((prev) => (prev === 'negative' ? 'all' : 'negative'))}
                className={`ios-press px-2.5 py-1 rounded-[7px] transition cursor-pointer ${
                  stockFilter === 'negative'
                    ? 'bg-white text-[#FF3B30] font-bold shadow-sm'
                    : countNegative > 0
                    ? 'text-[#FF3B30]'
                    : 'text-[#8E8E93] hover:text-[#1C1C1E]'
                }`}
              >
                Tồn âm ({countNegative})
              </button>

              <button
                type="button"
                onClick={() => setStockFilter((prev) => (prev === 'below-min' ? 'all' : 'below-min'))}
                className={`ios-press px-2.5 py-1 rounded-[7px] transition cursor-pointer ${
                  stockFilter === 'below-min'
                    ? 'bg-white text-[#FF9500] font-bold shadow-sm'
                    : countBelowMin > 0
                    ? 'text-[#FF9500]'
                    : 'text-[#8E8E93] hover:text-[#1C1C1E]'
                }`}
              >
                Dưới mức ({countBelowMin})
              </button>
            </div>
          </div>
        </section>

        {/* 3. BẢNG DỮ LIỆU HÀNG HÓA CHUẨN SỐ HỌC TÀI CHÍNH TABULAR-NUMS */}
        <section className="flex-1 min-h-0 bg-white rounded-[20px] border border-black/[0.08] shadow-sm overflow-hidden flex flex-col">
          {isMobile ? (
            /* Mobile Touch-Friendly Card View */
            <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
              {/* Mobile Quick Status Filter Chips */}
              <div className="flex items-center gap-1.5 pb-1 overflow-x-auto no-scrollbar">
                <button
                  type="button"
                  onClick={() => setStockFilter('all')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 transition ${
                    stockFilter === 'all'
                      ? 'bg-[#007AFF] text-white shadow-sm'
                      : 'bg-neutral-100 text-neutral-600'
                  }`}
                >
                  Tất cả ({products.length})
                </button>
                <button
                  type="button"
                  onClick={() => setStockFilter('negative')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 transition ${
                    stockFilter === 'negative'
                      ? 'bg-[#FF3B30] text-white shadow-sm'
                      : 'bg-neutral-100 text-neutral-600'
                  }`}
                >
                  Tồn âm ({countNegative})
                </button>
                <button
                  type="button"
                  onClick={() => setStockFilter('below-min')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 transition ${
                    stockFilter === 'below-min'
                      ? 'bg-[#FF9500] text-white shadow-sm'
                      : 'bg-neutral-100 text-neutral-600'
                  }`}
                >
                  Dưới mức ({countBelowMin})
                </button>
              </div>

              {/* Mobile Cards List */}
              {filteredProducts.length > 0 ? (
                filteredProducts.map((product) => (
                  <ProductMobileCard
                    key={product.id}
                    product={product}
                    isSelected={selectedProductForModal?.id === product.id}
                    onSelect={handleOpenProductModal}
                  />
                ))
              ) : (
                <div className="py-12 text-center text-neutral-400 text-sm">
                  Không tìm thấy hàng hóa nào phù hợp.
                </div>
              )}
            </div>
          ) : (
            /* Desktop High-Density Financial Data Table */
            <div ref={desktopScrollRef} className="flex-1 overflow-x-auto overflow-y-auto min-h-0 custom-scrollbar will-change-scroll">
              <table className="w-full border-collapse text-left table-fixed min-w-full">
                {/* THEAD CỐ ĐỊNH, SỐ HỌC TÀI CHÍNH TABULAR-NUMS */}
                <thead className="sticky top-0 z-10 w-full min-w-full border-b border-black/[0.08] bg-[#F7F7FA] text-[11px] font-bold uppercase tracking-wider text-[#636366] select-none">
                  <tr>
                    <th className="py-3 pl-4 pr-3 w-[130px] min-w-0 truncate" title="Mã hàng">Mã hàng</th>
                    <th className="py-3 px-3 min-w-[200px] truncate" title="Tên hàng">Tên hàng</th>
                    <th className="py-3 px-3 w-[140px] min-w-0 truncate" title="Nhóm">Nhóm</th>
                    <th className="py-3 px-2 w-[70px] text-center min-w-0 whitespace-nowrap" title="Đơn vị">Đơn vị</th>
                    <th className="py-3 px-3 w-[120px] text-right min-w-0 truncate" title="Giá bán">Giá bán</th>
                    <th className="py-3 pr-4 pl-3 w-[110px] text-right min-w-0 whitespace-nowrap" title="Tồn kho">Tồn kho</th>
                  </tr>
                </thead>

                {/* TBODY DATA ROWS (WINDOWED VIRTUALIZED SCROLLING) */}
                <tbody className="divide-y divide-black/[0.05] text-[13px]">
                  {windowedDesktopProducts.length > 0 ? (
                    <>
                      {productTopSpacerPx > 0 && (
                        <tr aria-hidden="true" data-virtual-spacer="top" style={{ height: `${productTopSpacerPx}px` }}>
                          <td colSpan={6} className="p-0 border-0 leading-none" style={{ height: `${productTopSpacerPx}px` }} />
                        </tr>
                      )}
                      {windowedDesktopProducts.map((product) => (
                        <ProductDesktopRow
                          key={product.id}
                          product={product}
                          isSelected={selectedProductForModal?.id === product.id}
                          isChecked={selectedProductIds.has(product.id)}
                          onSelect={handleOpenProductModal}
                          onToggleCheck={handleToggleCheckProduct}
                        />
                      ))}
                      {productBottomSpacerPx > 0 && (
                        <tr aria-hidden="true" data-virtual-spacer="bottom" style={{ height: `${productBottomSpacerPx}px` }}>
                          <td colSpan={6} className="p-0 border-0 leading-none" style={{ height: `${productBottomSpacerPx}px` }} />
                        </tr>
                      )}
                    </>
                  ) : (
                    <tr>
                      <td colSpan={6} className="py-16 text-center text-[#8E8E93] text-sm">
                        Không tìm thấy hàng hóa nào phù hợp.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* TFOOT TỔNG KẾT TỒN KHO & GIÁ TRỊ HÀNG BÁN - DECOUPLED FROM SCROLL */}
          <footer className="bg-[#F9F9FB] border-t border-black/[0.08] font-bold text-[12.5px] text-[#1C1C1E] py-2.5 px-4 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-3">
              <span className="uppercase tracking-wider text-[11px] text-[#8E8E93]">TỔNG CỘNG</span>
              <span className="text-[#8E8E93] text-[11.5px] tabular-nums">{filteredProducts.length} mặt hàng</span>
            </div>
            <div className="flex items-center gap-6">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-[#8E8E93] font-medium">Tổng tồn kho:</span>
                <span className="tabular-nums font-extrabold text-[13.5px] text-[#007AFF]">{formatQty(totalStockOnHand)}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-[#8E8E93] font-medium">Tổng giá trị bán:</span>
                <span className="tabular-nums font-extrabold text-[13.5px] text-[#1C1C1E]">{formatCurrency(totalRetailValue)}</span>
              </div>
            </div>
          </footer>
        </section>
      </main>

      {/* Product Detail Sheet Modal */}
      <ProductDetailSheetModal
        product={selectedProductForModal}
        isOpen={Boolean(selectedProductForModal)}
        onClose={handleCloseProductModal}
        onUpdateProduct={handleUpdateProductFromModal}
        onSellProduct={handleSellProduct}
        onPrintBarcode={handlePrintBarcode}
        isSubmitting={isSubmittingProduct}
      />

{/* Product Creation Modal */}
      {isCreateModalOpen && (
        <ProductCreateModal
          existingCategories={groupOptions.map((g) => g.name)}
          isSubmitting={isSubmittingProduct}
          onClose={() => setCreateModalOpen(false)}
          onSubmit={async (payload) => {
            await onCreateProduct(payload);
            setCreateModalOpen(false);
          }}
        />
      )}

      {/* Product Import Modal */}
      {isImportModalOpen && (
        <ProductImportModal
          onClose={() => setImportModalOpen(false)}
          onImported={async (items) => {
            await onImportProducts?.(items);
            setInlineError(`Đã nhập ${items.length} hàng hóa.`);
          }}
        />
      )}

      {/* Product Groups iPadOS Modal (converted from right panel per lochang.html) */}
      {isGroupModalOpen && (
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center p-3 bg-black/40 backdrop-blur-sm select-none"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              setGroupModalOpen(false);
              setCreatingGroup(false);
              setNewGroupName('');
              setGroupSearchQuery('');
            }
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setGroupModalOpen(false);
              setCreatingGroup(false);
              setNewGroupName('');
              setGroupSearchQuery('');
            }
          }}
        >
          <div role="dialog" aria-modal="true" aria-label="Lọc theo nhóm hàng" className="animate-spring ipados-filter-modal w-full max-w-[360px] rounded-[24px] overflow-hidden flex flex-col bg-white">
            {/* 1. HEADER CHÍNH: TIÊU ĐỀ & NÚT ĐÓNG */}
            <header className="h-[52px] px-4 border-b border-black/[0.06] flex items-center justify-between shrink-0 bg-white">
              <h2 className="font-bold text-[15.5px] text-[#1C1C1E] tracking-tight">
                Lọc theo nhóm hàng
              </h2>
              <button
                type="button"
                aria-label="×"
                onClick={() => {
                  setGroupModalOpen(false);
                  setCreatingGroup(false);
                  setNewGroupName('');
                  setGroupSearchQuery('');
                }}
                className="btn-press ios-press w-7 h-7 rounded-full bg-[#F2F2F7] hover:bg-[#E5E5EA] text-[#636366] flex items-center justify-center font-bold text-xs cursor-pointer"
              >
                ✕
              </button>
            </header>

            {/* 2. THANH TÌM KIẾM SPOTLIGHT CHUẨN APPLE */}
            <div className="p-3 border-b border-black/[0.05] bg-white">
              <div className="relative">
                <svg
                  className="w-4 h-4 text-[#8E8E93] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2"
                    d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                  />
                </svg>
                <input
                  type="text"
                  id="searchGroupInput"
                  value={groupSearchQuery}
                  onChange={(e) => setGroupSearchQuery(e.target.value)}
                  placeholder="Tìm nhóm hàng..."
                  className="w-full h-[34px] pl-9 pr-7 rounded-[10px] bg-[#F2F2F7] focus:bg-white border border-transparent focus:border-[#007AFF] text-[13px] text-[#1C1C1E] placeholder:text-[#8E8E93] focus:outline-none transition-all"
                  autoFocus
                />
                {groupSearchQuery && (
                  <button
                    type="button"
                    aria-label="Xóa tìm nhóm hàng"
                    onClick={() => setGroupSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-[#8E8E93]/30 hover:bg-[#8E8E93]/50 text-[#1C1C1E] text-[10px] font-bold flex items-center justify-center cursor-pointer"
                  >
                    ✕
                  </button>
                )}
              </div>
            </div>

            {/* 3. DANH SÁCH NHÓM HÀNG */}
            <div
              className="p-2 overflow-y-auto max-h-[320px] space-y-0.5 custom-scrollbar"
              id="groupListContainer"
            >
              {showAllOption && (
                <label
                  className={`btn-press ios-press px-3 py-2.5 rounded-[12px] flex items-center justify-between cursor-pointer transition-colors ${
                    selectedCategories.size === 0
                      ? 'bg-[#007AFF]/[0.08]'
                      : 'hover:bg-black/[0.03]'
                  }`}
                >
                  <input
                    type="checkbox"
                    className="sr-only"
                    checked={selectedCategories.size === 0}
                    onChange={() => setSelectedCategories(new Set())}
                    aria-label={`Tất cả (${products.length})`}
                  />
                  <div className="flex items-center gap-2 min-w-0 pr-2">
                    <span
                      className={`text-[13px] truncate ${
                        selectedCategories.size === 0
                          ? 'font-bold text-[#007AFF]'
                          : 'font-medium text-[#1C1C1E]'
                      }`}
                    >
                      Tất cả
                    </span>
                    <span className="sr-only">Tất cả ({products.length})</span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`px-2 py-0.5 rounded-full font-semibold text-[11px] tabular-nums ${
                        selectedCategories.size === 0
                          ? 'bg-[#007AFF]/15 text-[#007AFF]'
                          : 'bg-black/[0.05] text-[#636366]'
                      }`}
                    >
                      {products.length}
                    </span>

                    <div className="w-4 flex items-center justify-center">
                      {selectedCategories.size === 0 && (
                        <span className="text-[#007AFF] font-bold text-[14px]">✓</span>
                      )}
                    </div>
                  </div>
                </label>
              )}

              {filteredGroupOptions.map((group) => {
                const isSelected = selectedCategories.has(group.name);
                return (
                  <label
                    key={group.name}
                    className={`btn-press ios-press px-3 py-2.5 rounded-[12px] flex items-center justify-between cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-[#007AFF]/[0.08]'
                        : 'hover:bg-black/[0.03]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="sr-only"
                      checked={isSelected}
                      onChange={(e) => {
                        setSelectedCategories((current) => {
                          const next = new Set(current);
                          if (e.target.checked) next.add(group.name);
                          else next.delete(group.name);
                          return next;
                        });
                      }}
                      aria-label={`${group.name} (${group.count})`}
                    />
                    <div className="flex items-center gap-2 min-w-0 pr-2">
                      <span
                        className={`text-[13px] truncate ${
                          isSelected
                            ? 'font-bold text-[#007AFF]'
                            : 'font-medium text-[#1C1C1E]'
                        }`}
                      >
                        {group.name}
                      </span>
                      <span className="sr-only">{group.name} ({group.count})</span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`px-2 py-0.5 rounded-full font-semibold text-[11px] tabular-nums ${
                          isSelected
                            ? 'bg-[#007AFF]/15 text-[#007AFF]'
                            : 'bg-black/[0.05] text-[#636366]'
                        }`}
                      >
                        {group.count}
                      </span>

                      <div className="w-4 flex items-center justify-center">
                        {isSelected && (
                          <span className="text-[#007AFF] font-bold text-[14px]">✓</span>
                        )}
                      </div>
                    </div>
                  </label>
                );
              })}

              {!showAllOption && filteredGroupOptions.length === 0 && (
                <div className="py-8 text-center text-[#8E8E93] text-[12.5px]">
                  Không tìm thấy nhóm hàng phù hợp.
                </div>
              )}
            </div>

            {/* 4. FOOTER: NÚT THÊM NHÓM MỚI & NÚT XÓA TÁCH BẠCH */}
            {isCreatingGroup ? (
              <div className="p-3 bg-[#F9F9FB] border-t border-black/[0.06] flex flex-col gap-2 shrink-0">
                <input
                  type="text"
                  placeholder="Nhập tên nhóm..."
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') createGroupOption();
                    if (e.key === 'Escape') {
                      setCreatingGroup(false);
                      setNewGroupName('');
                    }
                  }}
                  className="w-full h-[34px] px-3 rounded-[10px] bg-white border border-black/[0.12] focus:border-[#007AFF] text-[13px] text-[#1C1C1E] outline-none"
                  autoFocus
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={createGroupOption}
                    className="ios-press btn-press flex-1 h-[34px] rounded-[10px] bg-[#007AFF] hover:bg-[#0056B3] text-white text-[12.5px] font-bold cursor-pointer"
                  >
                    Lưu
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCreatingGroup(false);
                      setNewGroupName('');
                    }}
                    className="ios-press btn-press flex-1 h-[34px] rounded-[10px] bg-white border border-black/[0.08] hover:bg-black/[0.03] text-[#1C1C1E] text-[12.5px] font-semibold cursor-pointer"
                  >
                    Hủy
                  </button>
                </div>
              </div>
            ) : (
              <footer className="p-3 bg-[#F9F9FB] border-t border-black/[0.06] flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setCreatingGroup(true)}
                  className="btn-press ios-press flex-1 h-[38px] rounded-[11px] bg-white hover:bg-black/[0.02] border border-[#007AFF]/40 text-[#007AFF] font-bold text-[13px] shadow-sm flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span>+</span>
                  <span>Thêm nhóm mới</span>
                </button>

                <button
                  type="button"
                  onClick={handleDeleteGroup}
                  id="btnDeleteGroup"
                  title="Xóa nhóm hàng đang chọn"
                  aria-label="Xóa nhóm hàng"
                  disabled={isDeletingGroups || !canDeleteSelected}
                  className={`btn-press ios-press w-[38px] h-[38px] rounded-[11px] bg-white border border-rose-200 text-[#FF3B30] hover:bg-rose-50 flex items-center justify-center shrink-0 shadow-sm cursor-pointer ${
                    canDeleteSelected ? '' : 'opacity-40 pointer-events-none'
                  }`}
                >
                  <FiTrash2 className="w-4 h-4" />
                </button>
              </footer>
            )}
          </div>
        </div>
      )}

      {/* Mobile / Laptop < 1280px Filter Drawer */}
      {isMobileFilterOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-sm xl:hidden"
          onClick={() => setMobileFilterOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Bộ lọc Hàng hóa"
            className="w-[300px] max-w-[85vw] h-full bg-white p-4 shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-black/[0.06]">
              <h2 className="text-sm font-bold text-[#1C1C1E] flex items-center gap-2">
                <FiSliders size={15} className="text-[#007AFF]" />
                Bộ lọc Hàng hóa
              </h2>
              <button
                type="button"
                onClick={() => setMobileFilterOpen(false)}
                className="rounded p-1 text-[#636366] hover:bg-black/[0.05] hover:text-[#1C1C1E] cursor-pointer"
                aria-label="Đóng bộ lọc"
              >
                <FiX size={18} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto custom-scrollbar py-2">
              {renderFilterContent()}
            </div>
            <div className="pt-3 border-t border-black/[0.06] flex items-center gap-2">
              <button
                type="button"
                onClick={() => resetAllFilters()}
                className="ios-press h-10 flex-1 rounded-[10px] border border-black/[0.08] text-sm font-semibold text-[#1C1C1E] hover:bg-black/[0.03] cursor-pointer"
              >
                Đặt lại
              </button>
              <button
                type="button"
                onClick={() => setMobileFilterOpen(false)}
                className="ios-press h-10 flex-1 rounded-[10px] bg-[#007AFF] text-sm font-bold text-white hover:bg-[#0056B3] shadow-sm cursor-pointer"
              >
                Áp dụng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
