import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { useToast } from '../context/ToastContext';
import {
  FiArrowLeft,
  FiCheck,
  FiCheckSquare,
  FiPlus,
  FiPrinter,
  FiSearch,
  FiTrash2,
  FiSave,
  FiX,
  FiAlertCircle
} from 'react-icons/fi';
import type { AdminNavigationHandlers } from '../types/navigation';
import { PosIosSidebar } from '../components/sales/PosIosSidebar';
import { useIsMobile } from '../hooks/useIsMobile';
import { normalizeSearchText } from '../lib/text';
import { formatQty, formatDateTime } from '../lib/format';
import { subQty, parseQuantityInput } from '../lib/precision';
import type {
  InvoiceTab,
  InventoryCheckState,
  LineItem,
  Product,
  Warehouse
} from '../types/sales';

export type InventoryCheckSheetPageProps = AdminNavigationHandlers & {
  products: Product[];
  warehouses?: Warehouse[];
  activeCheck: InventoryCheckState | null;
  onCreateInventoryCheck: (payload: {
    items?: InventoryCheckState['items'];
    note?: string;
    warehouseCode?: string;
    code?: string;
  }) => Promise<InventoryCheckState>;
  onPatchInventoryCheck: (id: string, payload: Partial<InventoryCheckState>) => Promise<InventoryCheckState>;
  onCompleteInventoryCheck: (id: string) => Promise<InventoryCheckState>;
  onDeleteInventoryCheck?: (id: string) => Promise<void> | void;
  onBackToInventoryAuditPage: () => void;
  staffName?: string;
  tabs?: InvoiceTab[];
  activeTabId?: string;
  onSelectTab?: (id: string) => void;
  activeItemCount?: number;
  onOpenCustomerModal?: () => void;
  onOpenReturnInvoiceModal?: () => void;
  onOpenPaymentReceiptModal?: () => void;
};

const DEFAULT_WAREHOUSE_CODE = 'KHO_CHUNG';

function normalizeWarehouseCode(value?: string) {
  const text = String(value ?? '').trim();
  return (text || DEFAULT_WAREHOUSE_CODE).toUpperCase().replace(/\s+/g, '_');
}

function getSystemQuantity(item: LineItem, product?: Product) {
  return Number(item.systemQuantity ?? product?.stockOnHand ?? 0) || 0;
}

function isLineCounted(item: LineItem) {
  return Boolean(item.isCounted || item.countedQuantity !== undefined);
}

function getCountedQuantity(item: LineItem) {
  return Number(item.countedQuantity ?? item.quantity ?? 0) || 0;
}

function getDeltaQuantity(item: LineItem, product?: Product) {
  if (item.deltaQuantity !== undefined) {
    return Number(item.deltaQuantity) || 0;
  }
  return isLineCounted(item) ? subQty(getCountedQuantity(item), getSystemQuantity(item, product)) : 0;
}

type CountedQuantityInputProps = {
  item: LineItem;
  isCounted: boolean;
  countedQuantity: number;
  onUpdateQuantity: (val: string) => void;
  onFlushPatch?: () => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  onStep: (delta: number) => void;
};

function CountedQuantityInput({
  item,
  isCounted,
  countedQuantity,
  onUpdateQuantity,
  onFlushPatch,
  onKeyDown,
  onStep
}: CountedQuantityInputProps) {
  const [text, setText] = useState<string>(() => (isCounted ? String(countedQuantity) : ''));
  const isFocusedRef = useRef(false);

  useEffect(() => {
    // Only update local text from external prop changes if this input is not actively focused by user
    if (!isFocusedRef.current) {
      setText(isCounted ? String(countedQuantity) : '');
    }
  }, [isCounted, countedQuantity]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setText(raw);
    onUpdateQuantity(raw);
  };

  const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    isFocusedRef.current = true;
    e.target.select();
  };

  const handleBlur = () => {
    isFocusedRef.current = false;
    const trimmed = text.trim();
    if (trimmed === '') {
      setText('');
      onUpdateQuantity('');
    } else {
      const parsed = Math.max(0, parseQuantityInput(trimmed));
      setText(String(parsed));
      onUpdateQuantity(String(parsed));
    }
    onFlushPatch?.();
  };

  const handleStep = (delta: number) => {
    onStep(delta);
    const baseQty = isCounted ? countedQuantity : 0;
    const next = Math.max(0, baseQty + delta);
    setText(String(next));
  };

  return (
    <div className="flex items-center justify-center gap-1">
      <button
        type="button"
        onClick={() => handleStep(-1)}
        className="w-6 h-6 rounded-[6px] bg-black/[0.05] hover:bg-black/[0.1] text-[#1C1C1E] flex items-center justify-center text-xs font-bold cursor-pointer select-none"
        tabIndex={-1}
        title="Giảm 1"
      >
        -
      </button>
      <input
        type="text"
        inputMode="decimal"
        data-counted-input="true"
        aria-label={`Số lượng thực tế ${item.name}`}
        value={text}
        placeholder="—"
        onChange={handleChange}
        onFocus={handleFocus}
        onBlur={handleBlur}
        onKeyDown={onKeyDown}
        className="w-16 h-7 text-center font-mono font-bold text-[13px] bg-[#F2F2F7] focus:bg-white border border-black/[0.1] focus:border-[#007AFF] rounded-[7px] text-[#1C1C1E] focus:outline-none transition-colors"
      />
      <button
        type="button"
        onClick={() => handleStep(1)}
        className="w-6 h-6 rounded-[6px] bg-black/[0.05] hover:bg-black/[0.1] text-[#1C1C1E] flex items-center justify-center text-xs font-bold cursor-pointer select-none"
        tabIndex={-1}
        title="Tăng 1"
      >
        +
      </button>
    </div>
  );
}

export function InventoryCheckSheetPage(props: InventoryCheckSheetPageProps) {
  const {
    products = [],
    warehouses = [{ code: DEFAULT_WAREHOUSE_CODE, name: 'Kho chung', active: true, isDefault: true }],
    activeCheck,
    onCreateInventoryCheck,
    onPatchInventoryCheck,
    onCompleteInventoryCheck,
    onDeleteInventoryCheck,
    onBackToInventoryAuditPage,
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
  const [localItems, setLocalItems] = useState<LineItem[]>(() => activeCheck?.items ?? []);
  const pendingPatchTimerRef = useRef<number | undefined>(undefined);
  const pendingItemsRef = useRef<LineItem[] | null>(null);
  const activeCheckIdRef = useRef<string | undefined>(activeCheck?.id);
  const items = localItems;

  const [lineFilter, setLineFilter] = useState<'all' | 'matched' | 'variance' | 'unchecked'>('all');
  const [query, setQuery] = useState('');
  const [warehouseInput, setWarehouseInput] = useState(DEFAULT_WAREHOUSE_CODE);
  const [noteInput, setNoteInput] = useState(activeCheck?.note ?? '');
  const [isSuggestionOpen, setSuggestionOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const toast = useToast();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const blurTimeoutRef = useRef<number | undefined>(undefined);

  const activeWarehouseCode = normalizeWarehouseCode(warehouseInput || activeCheck?.warehouseCode || activeCheck?.code);
  const isDraft = activeCheck?.status !== 'completed' && activeCheck?.status !== 'cancelled';

  useEffect(() => {
    if (activeCheck?.id !== activeCheckIdRef.current) {
      if (pendingPatchTimerRef.current !== undefined) {
        window.clearTimeout(pendingPatchTimerRef.current);
        pendingPatchTimerRef.current = undefined;
      }
      pendingItemsRef.current = null;
      activeCheckIdRef.current = activeCheck?.id;
      setLocalItems(activeCheck?.items ?? []);
    } else if (!pendingItemsRef.current && activeCheck?.items) {
      setLocalItems(activeCheck.items);
    }
  }, [activeCheck?.id, activeCheck?.items]);

  useEffect(() => {
    setWarehouseInput(normalizeWarehouseCode(activeCheck?.warehouseCode ?? activeCheck?.code));
  }, [activeCheck?.code, activeCheck?.warehouseCode]);

  useEffect(() => {
    setNoteInput(activeCheck?.note ?? '');
  }, [activeCheck?.id, activeCheck?.note]);

  // Flush any pending debounced changes before unmounting
  useEffect(() => {
    return () => {
      if (pendingPatchTimerRef.current !== undefined) {
        window.clearTimeout(pendingPatchTimerRef.current);
        pendingPatchTimerRef.current = undefined;
        const itemsToPersist = pendingItemsRef.current;
        if (itemsToPersist && activeCheckIdRef.current) {
          void onPatchInventoryCheck(activeCheckIdRef.current, {
            warehouseCode: activeWarehouseCode,
            items: itemsToPersist
          });
        }
      }
    };
  }, [activeWarehouseCode, onPatchInventoryCheck]);

  const flushPendingPatch = useCallback(async () => {
    if (pendingPatchTimerRef.current !== undefined) {
      window.clearTimeout(pendingPatchTimerRef.current);
      pendingPatchTimerRef.current = undefined;
    }
    const itemsToPersist = pendingItemsRef.current;
    if (!itemsToPersist || !activeCheck) return;
    pendingItemsRef.current = null;

    try {
      await onPatchInventoryCheck(activeCheck.id, {
        warehouseCode: activeWarehouseCode,
        items: itemsToPersist
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể cập nhật số lượng.');
    }
  }, [activeCheck, activeWarehouseCode, onPatchInventoryCheck, toast]);

  const queuePatch = useCallback(
    (nextItems: LineItem[]) => {
      pendingItemsRef.current = nextItems;
      if (pendingPatchTimerRef.current !== undefined) {
        window.clearTimeout(pendingPatchTimerRef.current);
      }
      pendingPatchTimerRef.current = window.setTimeout(() => {
        void flushPendingPatch();
      }, 400);
    },
    [flushPendingPatch]
  );

  // Product map for fast lookup
  const productMap = useMemo(() => {
    const map = new Map<string, Product>();
    products.forEach((p) => map.set(p.id, p));
    return map;
  }, [products]);

  // Product suggestions for search bar
  const suggestions = useMemo(() => {
    const normalized = normalizeSearchText(query);
    if (!normalized) return [];

    return products
      .filter((product) => {
        if (product.active === false || product.productType === 'service' || product.productType === 'combo') {
          return false;
        }
        const unitBarcodes = product.units?.map((unit) => unit.barcode).filter(Boolean).join(' ') ?? '';
        return normalizeSearchText(`${product.code} ${product.barcode ?? ''} ${unitBarcodes} ${product.name}`).includes(normalized);
      })
      .slice(0, 8);
  }, [products, query]);

  const openSuggestions = () => {
    if (blurTimeoutRef.current !== undefined) {
      window.clearTimeout(blurTimeoutRef.current);
      blurTimeoutRef.current = undefined;
    }
    setSuggestionOpen(Boolean(normalizeSearchText(query)));
  };

  const closeSuggestionsSoon = () => {
    blurTimeoutRef.current = window.setTimeout(() => {
      setSuggestionOpen(false);
    }, 200);
  };

  const ensureDraftCheck = async () => {
    if (activeCheck) return activeCheck;
    const warehouseCode = activeWarehouseCode;
    const created = await onCreateInventoryCheck({
      warehouseCode,
      code: warehouseCode,
      note: noteInput
    });
    activeCheckIdRef.current = created.id;
    setLocalItems(created.items ?? []);
    return created;
  };

  const addProduct = async (product: Product) => {
    try {
      const check = await ensureDraftCheck();
      const warehouseCode = activeWarehouseCode;
      const currentList = pendingItemsRef.current ?? localItems;

      if (currentList.some((item) => item.productId === product.id)) {
        toast.info(`${product.name} đã có trong phiếu kiểm kho.`);
        setQuery('');
        setSuggestionOpen(false);
        return;
      }

      if (pendingPatchTimerRef.current !== undefined) {
        window.clearTimeout(pendingPatchTimerRef.current);
        pendingPatchTimerRef.current = undefined;
      }
      pendingItemsRef.current = null;

      const nextItems = [
        ...currentList,
        {
          id: `check-line-${Date.now()}`,
          index: currentList.length + 1,
          code: product.code,
          name: product.name,
          unit: product.unit || 'Cái',
          quantity: product.stockOnHand ?? 0,
          countedQuantity: product.stockOnHand ?? 0,
          isCounted: true,
          systemQuantity: product.stockOnHand ?? 0,
          deltaQuantity: 0,
          price: product.averageCost || product.basePrice || 0,
          total: 0,
          productId: product.id,
          productType: product.productType ?? 'goods',
          warehouseCode
        }
      ];

      setLocalItems(nextItems);
      await onPatchInventoryCheck(check.id, {
        warehouseCode,
        code: warehouseCode,
        items: nextItems
      });
      setQuery('');
      setSuggestionOpen(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể thêm hàng vào phiếu kiểm kho.');
    }
  };

  const loadAllProducts = async () => {
    try {
      const check = await ensureDraftCheck();
      const warehouseCode = activeWarehouseCode;
      const currentList = pendingItemsRef.current ?? localItems;
      const existingProductIds = new Set(currentList.map((i) => i.productId));
      const newItems = products
        .filter((p) => p.active !== false && p.productType !== 'service' && p.productType !== 'combo' && !existingProductIds.has(p.id))
        .map((product, idx) => ({
          id: `check-line-${Date.now()}-${idx}`,
          index: currentList.length + idx + 1,
          code: product.code,
          name: product.name,
          unit: product.unit || 'Cái',
          quantity: product.stockOnHand ?? 0,
          countedQuantity: product.stockOnHand ?? 0,
          isCounted: true,
          systemQuantity: product.stockOnHand ?? 0,
          deltaQuantity: 0,
          price: product.averageCost || product.basePrice || 0,
          total: 0,
          productId: product.id,
          productType: product.productType ?? 'goods',
          warehouseCode
        }));

      if (newItems.length === 0) {
        toast.info('Tất cả hàng hóa hợp lệ đã có trong phiếu.');
        return;
      }

      if (pendingPatchTimerRef.current !== undefined) {
        window.clearTimeout(pendingPatchTimerRef.current);
        pendingPatchTimerRef.current = undefined;
      }
      pendingItemsRef.current = null;

      const nextItems = [...currentList, ...newItems];
      setLocalItems(nextItems);
      await onPatchInventoryCheck(check.id, {
        warehouseCode,
        code: warehouseCode,
        items: nextItems
      });
      toast.success(`Đã nạp ${newItems.length} mặt hàng vào phiếu kiểm.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể nạp hàng hóa.');
    }
  };

  const handleUpdateCountedQuantity = useCallback(
    (item: LineItem, rawValue: string) => {
      if (!activeCheck) return;
      const trimmed = rawValue.trim();
      const value = trimmed === '' ? undefined : Math.max(0, parseQuantityInput(trimmed));
      const prod = productMap.get(item.productId ?? '');
      const sysQty = getSystemQuantity(item, prod);
      const delta = value !== undefined ? subQty(value, sysQty) : 0;

      setLocalItems((currentItems) => {
        const nextItems = currentItems.map((old) =>
          old.id === item.id
            ? {
                ...old,
                quantity: value ?? 0,
                countedQuantity: value,
                isCounted: value !== undefined,
                deltaQuantity: delta,
                warehouseCode: activeWarehouseCode
              }
            : old
        );
        queuePatch(nextItems);
        return nextItems;
      });
    },
    [activeCheck, productMap, activeWarehouseCode, queuePatch]
  );

  const handleStepQuantity = useCallback(
    (item: LineItem, deltaChange: number) => {
      if (!activeCheck) return;
      setLocalItems((currentItems) => {
        const target = currentItems.find((i) => i.id === item.id) ?? item;
        const currentQty = getCountedQuantity(target);
        const nextQty = Math.max(0, currentQty + deltaChange);
        const prod = productMap.get(item.productId ?? '');
        const sysQty = getSystemQuantity(item, prod);
        const delta = subQty(nextQty, sysQty);

        const nextItems = currentItems.map((old) =>
          old.id === item.id
            ? {
                ...old,
                quantity: nextQty,
                countedQuantity: nextQty,
                isCounted: true,
                deltaQuantity: delta,
                warehouseCode: activeWarehouseCode
              }
            : old
        );
        queuePatch(nextItems);
        return nextItems;
      });
    },
    [activeCheck, productMap, activeWarehouseCode, queuePatch]
  );

  const handleRemoveLine = async (itemId: string) => {
    if (!activeCheck) return;
    if (pendingPatchTimerRef.current !== undefined) {
      window.clearTimeout(pendingPatchTimerRef.current);
      pendingPatchTimerRef.current = undefined;
    }
    const baseItems = pendingItemsRef.current ?? localItems;
    pendingItemsRef.current = null;
    const nextItems = baseItems.filter((item) => item.id !== itemId).map((item, idx) => ({ ...item, index: idx + 1 }));
    setLocalItems(nextItems);
    try {
      await onPatchInventoryCheck(activeCheck.id, {
        warehouseCode: activeWarehouseCode,
        items: nextItems
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể xóa mặt hàng.');
    }
  };

  const handleSaveDraft = async () => {
    if (!activeCheck) {
      toast.info('Chưa có phiếu kiểm kho để lưu.');
      return;
    }
    setIsSaving(true);
    try {
      if (pendingPatchTimerRef.current !== undefined) {
        window.clearTimeout(pendingPatchTimerRef.current);
        pendingPatchTimerRef.current = undefined;
      }
      const itemsToSave = pendingItemsRef.current ?? localItems;
      pendingItemsRef.current = null;

      await onPatchInventoryCheck(activeCheck.id, {
        warehouseCode: activeWarehouseCode,
        note: noteInput,
        items: itemsToSave
      });
      toast.success('Đã lưu tạm phiếu kiểm kho.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể lưu tạm phiếu kiểm kho.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleComplete = async () => {
    if (!activeCheck) {
      toast.info('Chưa có phiếu kiểm kho để hoàn thành.');
      return;
    }
    const itemsToComplete = pendingItemsRef.current ?? localItems;
    if (itemsToComplete.length === 0) {
      toast.warning('Phiếu kiểm kho chưa có hàng hóa nào.');
      return;
    }

    setIsSaving(true);
    try {
      if (pendingPatchTimerRef.current !== undefined) {
        window.clearTimeout(pendingPatchTimerRef.current);
        pendingPatchTimerRef.current = undefined;
        pendingItemsRef.current = null;
        await onPatchInventoryCheck(activeCheck.id, {
          warehouseCode: activeWarehouseCode,
          note: noteInput,
          items: itemsToComplete
        });
      }

      await onCompleteInventoryCheck(activeCheck.id);
      toast.success('✓ Đã hoàn thành kiểm kho và cân bằng tồn kho!');
      onBackToInventoryAuditPage();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể hoàn thành phiếu kiểm kho.');
    } finally {
      setIsSaving(false);
    }
  };

  // Keyboard navigation between counted inputs
  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, currentIndex: number) => {
    const list = document.querySelectorAll<HTMLInputElement>('input[data-counted-input="true"]');
    if (e.key === 'ArrowDown' || e.key === 'Enter') {
      e.preventDefault();
      void flushPendingPatch();
      const next = list[currentIndex + 1];
      if (next) {
        next.focus();
        next.select();
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      void flushPendingPatch();
      const prev = list[currentIndex - 1];
      if (prev) {
        prev.focus();
        prev.select();
      }
    }
  };

  // Summary statistics
  const summary = useMemo(() => {
    let matchedCount = 0;
    let excessCount = 0;
    let deficitCount = 0;
    let uncheckedCount = 0;
    let totalActualQty = 0;
    let totalDiffQty = 0;

    items.forEach((item) => {
      const prod = productMap.get(item.productId ?? '');
      const sysQty = getSystemQuantity(item, prod);
      const actQty = getCountedQuantity(item);
      const isCounted = isLineCounted(item);

      if (!isCounted) {
        uncheckedCount += 1;
      } else {
        const diff = actQty - sysQty;
        totalActualQty += actQty;
        totalDiffQty += diff;
        if (diff === 0) matchedCount += 1;
        else if (diff > 0) excessCount += 1;
        else deficitCount += 1;
      }
    });

    return {
      totalItems: items.length,
      matchedCount,
      excessCount,
      deficitCount,
      uncheckedCount,
      totalActualQty,
      totalDiffQty
    };
  }, [items, productMap]);

  // Filtered line items
  const visibleItems = useMemo(() => {
    return items.filter((item) => {
      const prod = productMap.get(item.productId ?? '');
      const sysQty = getSystemQuantity(item, prod);
      const actQty = getCountedQuantity(item);
      const diff = actQty - sysQty;
      const isCounted = isLineCounted(item);

      if (lineFilter === 'matched') return isCounted && diff === 0;
      if (lineFilter === 'variance') return isCounted && diff !== 0;
      if (lineFilter === 'unchecked') return !isCounted;
      return true;
    });
  }, [items, lineFilter, productMap]);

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

      {/* 2. Main Workspace (Giao diện chuẩn nhập hàng & trả hàng nhập) */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden gap-2.5">
        {/* TOP BAR / HEADER */}
        <header className="h-[52px] px-3.5 bg-white border border-black/[0.06] rounded-[18px] flex items-center justify-between gap-3 shrink-0 shadow-sm">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={onBackToInventoryAuditPage}
              className="ios-press flex items-center gap-1 text-[#007AFF] font-semibold text-[13px] shrink-0 cursor-pointer"
            >
              <FiArrowLeft className="w-4 h-4 stroke-[2.3]" />
              <span>Quay lại</span>
            </button>

            <div className="h-4 w-[1px] bg-black/[0.08]" />

            <div className="flex items-center gap-2 shrink-0">
              <h1 className="font-bold text-[15.5px] text-[#1C1C1E] tracking-tight" aria-label="Bắt đầu kiểm kho">
                Kiểm kho
              </h1>
              <span className="px-2 py-0.5 rounded-full bg-[#FF9500]/[0.12] text-[#B25000] font-mono font-bold text-[11px]">
                {activeCheck?.code || activeCheck?.id || 'Phiếu mới'}
              </span>
            </div>

            {/* Ô tìm kiếm hàng hóa vào phiếu kiểm (Spotlight F3) */}
            <div className="relative flex-1 max-w-md hidden sm:block">
              <FiSearch className="w-4 h-4 text-[#8E8E93] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                placeholder="Tìm hàng hóa theo mã hoặc tên (F3)..."
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  openSuggestions();
                }}
                onFocus={openSuggestions}
                onBlur={closeSuggestionsSoon}
                className="w-full h-8 pl-9 pr-7 text-[12.5px] bg-[#F2F2F7] focus:bg-white border border-transparent focus:border-[#007AFF] rounded-[9px] text-[#1C1C1E] placeholder:text-[#8E8E93] focus:outline-none transition-all shadow-sm"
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

              {/* Suggestions Popup */}
              {isSuggestionOpen && suggestions.length > 0 && (
                <div className="absolute left-0 right-0 top-[calc(100%+4px)] z-50 overflow-hidden rounded-[14px] border border-black/10 bg-white shadow-xl max-h-64 overflow-y-auto custom-scrollbar">
                  {suggestions.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        void addProduct(p);
                      }}
                      className="flex w-full items-center justify-between gap-3 border-b border-black/[0.04] px-3.5 py-2 text-left hover:bg-blue-50/50 transition cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-[#1C1C1E] text-[12.5px] truncate">{p.name}</div>
                        <div className="text-[11px] font-mono text-[#8E8E93]">
                          <span>{p.code}</span>
                          <span> • ĐVT: {p.unit || 'Cái'}</span>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-[11.5px] font-bold text-[#1C1C1E] font-mono tabular-nums">
                          Tồn: {formatQty(p.stockOnHand ?? 0)}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Nút Nạp toàn bộ hàng hóa */}
            {isDraft && (
              <button
                type="button"
                onClick={loadAllProducts}
                className="ios-press hidden lg:flex items-center gap-1 h-8 px-2.5 rounded-[9px] border border-black/[0.08] bg-[#F2F2F7] hover:bg-black/[0.05] text-[#1C1C1E] font-semibold text-[12px] cursor-pointer transition shadow-sm shrink-0"
                title="Nạp toàn bộ hàng hóa vào phiếu kiểm"
              >
                <FiPlus className="w-3.5 h-3.5 text-[#007AFF]" />
                <span>Nạp toàn bộ hàng hóa</span>
              </button>
            )}
          </div>

          {/* Action buttons right */}
          <div className="flex items-center gap-2 shrink-0"></div>
        </header>

        {/* 2-COLUMN WORKSPACE: LEFT (TABLE) + RIGHT (SUMMARY & INFO) */}
        <div className="flex-1 flex flex-col lg:flex-row min-h-0 gap-2.5 overflow-hidden">
          {/* ================= LEFT AREA: BẢNG HÀNG HÓA KIỂM KHO ================= */}
          <div className="flex-1 flex flex-col min-h-0 bg-white border border-black/[0.06] rounded-[20px] shadow-sm overflow-hidden">
            {/* Filter toolbar inside table */}
            <div className="px-4 py-2.5 border-b border-black/[0.06] bg-[#F9F9FB] flex items-center justify-between gap-3 shrink-0">
              <div className="p-0.5 rounded-[9px] bg-[#767680]/[0.1] inline-flex items-center gap-0.5 text-[11.5px] font-semibold">
                <button
                  type="button"
                  onClick={() => setLineFilter('all')}
                  className={`ios-press px-2.5 py-1 rounded-[7px] transition cursor-pointer ${
                    lineFilter === 'all' ? 'bg-white text-[#007AFF] font-bold shadow-sm' : 'text-[#636366]'
                  }`}
                >
                  Tất cả ({items.length})
                </button>
                <button
                  type="button"
                  onClick={() => setLineFilter('matched')}
                  className={`ios-press px-2.5 py-1 rounded-[7px] transition cursor-pointer ${
                    lineFilter === 'matched' ? 'bg-white text-[#248A3D] font-bold shadow-sm' : 'text-[#636366]'
                  }`}
                >
                  Khớp ({summary.matchedCount})
                </button>
                <button
                  type="button"
                  onClick={() => setLineFilter('variance')}
                  className={`ios-press px-2.5 py-1 rounded-[7px] transition cursor-pointer ${
                    lineFilter === 'variance' ? 'bg-white text-[#FF3B30] font-bold shadow-sm' : 'text-[#636366]'
                  }`}
                >
                  Lệch ({summary.excessCount + summary.deficitCount})
                </button>
                {summary.uncheckedCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setLineFilter('unchecked')}
                    className={`ios-press px-2.5 py-1 rounded-[7px] transition cursor-pointer ${
                      lineFilter === 'unchecked' ? 'bg-white text-[#B25000] font-bold shadow-sm' : 'text-[#636366]'
                    }`}
                  >
                    Chưa kiểm ({summary.uncheckedCount})
                  </button>
                )}
              </div>

              <div className="text-[12px] text-[#8E8E93]">
                {visibleItems.length} mặt hàng
              </div>
            </div>

            {/* Bảng danh sách hàng kiểm kho */}
            <div className="flex-1 overflow-y-auto min-h-0 custom-scrollbar">
              {items.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-64 text-[#8E8E93]">
                  <FiCheckSquare className="w-12 h-12 text-[#C7C7CC] stroke-[1.2] mb-3" />
                  <p className="text-[14px] font-medium text-[#1C1C1E]">Chưa có hàng hóa trong phiếu kiểm kho</p>
                  <p className="text-[12px] text-[#8E8E93] mt-1">Tìm kiếm hàng ở thanh trên hoặc bấm "Nạp toàn bộ hàng hóa"</p>
                </div>
              ) : (
                <table className="w-full border-collapse text-left text-[12.5px]">
                  <thead className="bg-[#F9F9FB] text-[11px] font-bold uppercase tracking-wider text-[#636366] sticky top-0 z-10 border-b border-black/[0.06]">
                    <tr>
                      <th className="py-2.5 px-3.5 w-12 text-center">STT</th>
                      <th className="py-2.5 px-3 w-28">Mã hàng</th>
                      <th className="py-2.5 px-3 min-w-[200px]">Tên hàng hóa</th>
                      <th className="py-2.5 px-3 w-20 text-center">ĐVT</th>
                      <th className="py-2.5 px-3 w-28 text-right">Tồn hệ thống</th>
                      <th className="py-2.5 px-3 w-36 text-center">Thực tế</th>
                      <th className="py-2.5 px-3 w-28 text-right">Chênh lệch</th>
                      {isDraft && <th className="py-2.5 pr-3.5 pl-2 w-10 text-center"></th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.04]">
                    {visibleItems.map((item, idx) => {
                      const prod = productMap.get(item.productId ?? '');
                      const sysQty = getSystemQuantity(item, prod);
                      const actQty = getCountedQuantity(item);
                      const isCounted = isLineCounted(item);
                      const diff = isCounted ? actQty - sysQty : 0;

                      return (
                        <tr key={item.id} className="hover:bg-blue-50/25 transition-colors">
                          <td className="py-2.5 px-3.5 text-center text-[#8E8E93] font-mono text-[11.5px]">
                            {idx + 1}
                          </td>
                          <td className="py-2.5 px-3 font-mono font-semibold text-[#007AFF]">
                            {item.code}
                          </td>
                          <td className="py-2.5 px-3 font-semibold text-[#1C1C1E]">
                            <div>{item.name}</div>
                          </td>
                          <td className="py-2.5 px-3 text-center text-[#636366]">
                            {item.unit || 'Cái'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#636366]">
                            {formatQty(sysQty)}
                          </td>
                          <td className="py-2 px-3 text-center">
                            {isDraft ? (
                              <CountedQuantityInput
                                item={item}
                                isCounted={isCounted}
                                countedQuantity={actQty}
                                onUpdateQuantity={(val) => handleUpdateCountedQuantity(item, val)}
                                onFlushPatch={() => void flushPendingPatch()}
                                onKeyDown={(e) => handleInputKeyDown(e, idx)}
                                onStep={(delta) => handleStepQuantity(item, delta)}
                              />
                            ) : (
                              <span className="font-mono font-bold tabular-nums text-[#1C1C1E]">
                                {formatQty(actQty)}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-extrabold tabular-nums">
                            {!isCounted ? (
                              <span className="text-[#8E8E93] text-[11px] italic">Chưa kiểm</span>
                            ) : diff > 0 ? (
                              <span className="text-[#007AFF] bg-blue-50 px-2 py-0.5 rounded-full inline-block">
                                +{formatQty(diff)}
                              </span>
                            ) : diff < 0 ? (
                              <span className="text-[#FF3B30] bg-rose-50 px-2 py-0.5 rounded-full inline-block">
                                {formatQty(diff)}
                              </span>
                            ) : (
                              <span className="text-[#34C759] bg-green-50 px-2 py-0.5 rounded-full inline-block">
                                0
                              </span>
                            )}
                          </td>
                          {isDraft && (
                            <td className="py-2.5 pr-3.5 pl-2 text-center">
                              <button
                                type="button"
                                onClick={() => void handleRemoveLine(item.id)}
                                className="w-6 h-6 rounded-full hover:bg-rose-50 text-[#8E8E93] hover:text-[#FF3B30] flex items-center justify-center cursor-pointer transition"
                                title="Xóa dòng"
                              >
                                <FiTrash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          {/* ================= RIGHT AREA: THÔNG TIN VÀ TỔNG KẾT KIỂM KHO ================= */}
          <div className="w-full lg:w-80 shrink-0 flex flex-col gap-2.5">
            {/* THẺ THÔNG TIN PHIẾU */}
            <div className="p-4 rounded-[20px] bg-white border border-black/[0.06] shadow-sm space-y-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#8E8E93] pb-1 border-b border-black/[0.05]">
                THÔNG TIN PHIẾU KIỂM
              </div>

              <div className="space-y-2 text-[12.5px]">
                <div className="flex items-center justify-between">
                  <span className="text-[#8E8E93]">Mã phiếu:</span>
                  <span className="font-mono font-bold text-[#1C1C1E]">
                    {activeCheck?.code || activeCheck?.id || 'Tự động tạo'}
                  </span>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-[#8E8E93]">Thời gian:</span>
                  <span className="font-mono text-[#1C1C1E]">
                    {formatDateTime(activeCheck?.createdAt)}
                  </span>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-[#8E8E93]">Người kiểm:</span>
                  <span className="font-semibold text-[#1C1C1E]">{staffName}</span>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-[#8E8E93]">Kho kiểm:</span>
                  <span className="font-semibold text-[#007AFF]">{activeWarehouseCode}</span>
                </div>
              </div>

              <div>
                <label className="text-[11px] font-bold uppercase tracking-wider text-[#8E8E93] block mb-1">
                  Ghi chú
                </label>
                <textarea
                  rows={2}
                  value={noteInput}
                  disabled={!isDraft}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder="Ghi chú đợt kiểm kho..."
                  className="w-full p-2.5 text-[12.5px] bg-[#F2F2F7] focus:bg-white border border-transparent focus:border-[#007AFF] rounded-[10px] text-[#1C1C1E] placeholder:text-[#8E8E93] focus:outline-none transition resize-none"
                />
              </div>
            </div>

            {/* THẺ THỐNG KÊ KẾT QUẢ KIỂM */}
            <div className="p-4 rounded-[20px] bg-white border border-black/[0.06] shadow-sm space-y-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#8E8E93] pb-1 border-b border-black/[0.05]">
                KẾT QUẢ KIỂM KÊ
              </div>

              <div className="space-y-2.5 text-[13px]">
                <div className="flex items-center justify-between">
                  <span className="text-[#636366]">Tổng mặt hàng đã kiểm:</span>
                  <span className="font-mono font-bold text-[#1C1C1E] text-[14px]">
                    {summary.totalItems - summary.uncheckedCount} / {summary.totalItems}
                  </span>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-[#34C759] font-medium">Khớp số lượng:</span>
                  <span className="font-mono font-bold text-[#34C759] text-[14px]">
                    {summary.matchedCount}
                  </span>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-[#007AFF] font-medium">Lệch tăng (+):</span>
                  <span className="font-mono font-bold text-[#007AFF] text-[14px]">
                    +{summary.excessCount}
                  </span>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-[#FF3B30] font-medium">Lệch giảm (-):</span>
                  <span className="font-mono font-bold text-[#FF3B30] text-[14px]">
                    -{summary.deficitCount}
                  </span>
                </div>

                <div className="pt-2 border-t border-black/[0.06] flex items-center justify-between">
                  <span className="font-bold text-[#1C1C1E]">Tổng chênh lệch:</span>
                  <span className="font-mono font-extrabold text-[15px] tabular-nums">
                    {summary.totalDiffQty > 0 ? (
                      <span className="text-[#007AFF]">+{formatQty(summary.totalDiffQty)}</span>
                    ) : summary.totalDiffQty < 0 ? (
                      <span className="text-[#FF3B30]">{formatQty(summary.totalDiffQty)}</span>
                    ) : (
                      <span className="text-[#34C759]">0</span>
                    )}
                  </span>
                </div>
              </div>

              {isDraft && (
                <div className="pt-2 space-y-2">
                  <button
                    type="button"
                    onClick={handleComplete}
                    disabled={isSaving || items.length === 0}
                    className="ios-press w-full h-10 rounded-[12px] bg-[#007AFF] hover:bg-[#0056B3] active:bg-[#004080] text-white font-bold text-[13.5px] shadow-sm shadow-blue-500/25 flex items-center justify-center gap-2 cursor-pointer transition disabled:opacity-50"
                  >
                    <FiCheck className="w-4 h-4 stroke-[2.5]" />
                    <span>Cân bằng kho</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleSaveDraft}
                    disabled={isSaving}
                    className="ios-press w-full h-9 rounded-[11px] bg-black/[0.05] hover:bg-black/[0.08] text-[#1C1C1E] font-semibold text-[13px] flex items-center justify-center gap-1.5 cursor-pointer transition"
                  >
                    <FiSave className="w-3.5 h-3.5 text-[#636366]" />
                    <span>Lưu tạm</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
