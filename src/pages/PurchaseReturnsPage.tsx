import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { useToast } from '../context/ToastContext';
import { confirmAction } from '../context/ConfirmContext';
import {
  FiDownload,
  FiPlus,
  FiSearch,
  FiSliders,
  FiRotateCcw,
  FiArrowLeft,
  FiPrinter,
  FiEye,
  FiHelpCircle,
  FiTrash2,
  FiCheck,
  FiX
} from 'react-icons/fi';
import type { AdminNavigationHandlers } from '../types/navigation';
import { PosIosSidebar } from '../components/sales/PosIosSidebar';
import { SupplierSelectModal } from '../components/modals/SupplierSelectModal';
import { PurchaseReturnDetailModal } from '../components/modals/PurchaseReturnDetailModal';
import { useIsMobile } from '../hooks/useIsMobile';
import { IosDateFilterPopover, type DatePreset } from '../components/common/IosDateFilterPopover';
import { getTableExportUrl } from '../lib/api';
import { formatCurrency, formatDateTime, parseDateTimestamp, parseLocalDateBoundary } from '../lib/format';
import { normalizeSearchText } from '../lib/text';
import type {
  InvoiceTab,
  LineItem,
  PaymentMethod,
  Product,
  PurchaseDocumentState,
  PurchaseReturnState,
  Supplier
} from '../types/sales';

export type PurchaseReturnsPageProps = AdminNavigationHandlers & {
  returns: PurchaseReturnState[];
  purchases: PurchaseDocumentState[];
  suppliers: Supplier[];
  products: Product[];
  onCreatePurchaseReturn: (payload: {
    purchaseDocumentId?: string;
    supplierId?: string;
    items?: PurchaseReturnState['items'];
    paymentMethod?: PaymentMethod;
    note?: string;
  }) => Promise<PurchaseReturnState>;
  onPatchPurchaseReturn: (id: string, payload: Partial<PurchaseReturnState> & { supplierId?: string }) => Promise<PurchaseReturnState>;
  onCompletePurchaseReturn: (id: string) => Promise<PurchaseReturnState>;
  onDeletePurchaseReturn?: (id: string) => Promise<void> | void;
  staffName?: string;
  tabs?: InvoiceTab[];
  activeTabId?: string;
  onSelectTab?: (id: string) => void;
  activeItemCount?: number;
  onOpenCustomerModal?: () => void;
  onOpenReturnInvoiceModal?: () => void;
  onOpenPaymentReceiptModal?: () => void;
  initialSourcePurchase?: PurchaseDocumentState | null;
  onClearInitialSourcePurchase?: () => void;
};

function totalOf(document: PurchaseReturnState) {
  return (
    document.items?.reduce((sum, item) => sum + (item.total ?? (item.price ?? 0) * (item.quantity ?? 1)), 0) ??
    document.total ??
    0
  );
}

export function PurchaseReturnsPage(props: PurchaseReturnsPageProps) {
  const {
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
  const toast = useToast();

  const completedPurchases = useMemo(
    () => props.purchases.filter((purchase) => purchase.status === 'completed'),
    [props.purchases]
  );

  // LIST VIEW STATE
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'completed' | 'draft'>('all');
  const [isDateFilterOpen, setIsDateFilterOpen] = useState(false);
  const [datePreset, setDatePreset] = useState<DatePreset>('ALL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // WORKSTATION (ENTRY VIEW) STATE
  const [activeReturn, setActiveReturn] = useState<PurchaseReturnState | null>(null);
  const [localItems, setLocalItems] = useState<LineItem[]>([]);
  const [localPaymentMethod, setLocalPaymentMethod] = useState<PaymentMethod>('cash');
  const [localNote, setLocalNote] = useState('');
  const [localSupplier, setLocalSupplier] = useState<Supplier | null>(null);
  const [isSupplierModalOpen, setSupplierModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Product search inside workstation
  const [itemSearchQuery, setItemSearchQuery] = useState('');
  const [isSuggestionOpen, setSuggestionOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const blurTimeoutRef = useRef<number | undefined>(undefined);

  // Sync workstation state when activeReturn changes
  useEffect(() => {
    if (activeReturn) {
      setLocalItems(activeReturn.items ? [...activeReturn.items] : []);
      setLocalPaymentMethod(activeReturn.paymentMethod || 'cash');
      setLocalNote(activeReturn.note || '');
      const sup =
        activeReturn.supplier ||
        props.suppliers.find((s) => s.id === activeReturn.supplierId || s.name === activeReturn.supplierName) ||
        null;
      setLocalSupplier(sup);
      setItemSearchQuery('');
    }
  }, [activeReturn?.id, activeReturn, props.suppliers]);

  useEffect(() => {
    if (props.initialSourcePurchase) {
      const purchase = props.initialSourcePurchase;
      const sourceItems: LineItem[] = (purchase.items || []).map((item, i) => ({
        ...item,
        id: `ret-line-${Date.now()}-${i}`,
        quantity: item.quantity,
        total: (item.quantity || 1) * (item.price || 0),
        originQuantity: item.quantity,
        quantityHint: `/ ${item.quantity}`
      }));

      const sup =
        purchase.supplier ||
        props.suppliers.find((s) => s.id === (purchase as any).supplierId || s.code === (purchase as any).supplierId) ||
        null;

      setActiveReturn({
        id: `draft-new-${Date.now()}`,
        code: 'THN-MỚI',
        kind: 'purchase-return',
        status: 'draft',
        supplier: sup,
        supplierId: sup?.id || '',
        supplierName: sup?.name || '',
        items: sourceItems,
        purchaseDocumentId: purchase.id,
        paymentMethod: 'cash',
        createdAt: new Date().toISOString()
      } as unknown as PurchaseReturnState);

      setLocalItems(sourceItems);
      setLocalSupplier(sup);
      setLocalPaymentMethod('cash');
      setLocalNote(`Trả hàng theo đơn nhập ${purchase.code || purchase.id}`);
      props.onClearInitialSourcePurchase?.();
    }
  }, [props.initialSourcePurchase, props.suppliers, props.onClearInitialSourcePurchase]);

  // Keyboard shortcut F3 & F4 when workstation is active
  useEffect(() => {
    if (!activeReturn) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F3') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      } else if (e.key === 'F4') {
        e.preventDefault();
        setSupplierModalOpen(true);
      } else if (e.key === 'Escape' && !isSupplierModalOpen) {
        setActiveReturn(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeReturn, isSupplierModalOpen]);

  // Counts for list view
  const { completedCount, draftCount } = useMemo(() => {
    let comp = 0;
    let dr = 0;
    props.returns.forEach((r) => {
      if (r.status === 'completed') comp++;
      else dr++;
    });
    return { completedCount: comp, draftCount: dr };
  }, [props.returns]);

  // Filtered returns list
  const filtered = useMemo(() => {
    const normalized = normalizeSearchText(query);
    return props.returns.filter((item) => {
      if (statusFilter === 'completed' && item.status !== 'completed') return false;
      if (statusFilter === 'draft' && item.status === 'completed') return false;

      // Date filtering
      if (startDate || endDate) {
        const created = parseDateTimestamp(item.createdAt);
        const startMs = startDate ? parseLocalDateBoundary(startDate, false) : null;
        const endMs = endDate ? parseLocalDateBoundary(endDate, true) : null;
        if (startMs !== null || endMs !== null) {
          if (Number.isNaN(created)) return false;
          if (startMs !== null && created < startMs) return false;
          if (endMs !== null && created > endMs) return false;
        }
      }

      if (!normalized) return true;
      const supplierName = item.supplier?.name ?? item.supplierName ?? '';
      return normalizeSearchText(`${item.code} ${item.id} ${supplierName}`).includes(normalized);
    });
  }, [props.returns, query, statusFilter, startDate, endDate]);

  const totalReturnAmount = filtered.reduce((sum, item) => sum + totalOf(item), 0);
  const hasActiveDateFilter = datePreset !== 'ALL' || Boolean(startDate) || Boolean(endDate);

  // WORKSTATION DATA CALCULATIONS
  const isWorkstationCompleted = activeReturn?.status === 'completed';
  const activeSupplier: Partial<Supplier> = localSupplier || activeReturn?.supplier || {
    id: activeReturn?.supplierId,
    name: activeReturn?.supplierName,
    code: 'NCC'
  };
  const supplierInitial = (activeSupplier.name ? activeSupplier.name.charAt(0) : 'T').toUpperCase();
  const supplierDebt = Number(activeSupplier.debt ?? 0);

  const workstationTotal = localItems.reduce(
    (sum, item) => sum + (item.quantity || 0) * (item.price || 0),
    0
  );
  const debtReduction = Math.min(workstationTotal, supplierDebt);
  const refundAmount = Math.max(0, workstationTotal - debtReduction);

  // Suggestions for return workstation
  const suggestions = useMemo(() => {
    const normalized = normalizeSearchText(itemSearchQuery);
    if (!normalized) return [];
    return props.products
      .filter((p) => normalizeSearchText(`${p.code} ${p.name} ${p.barcode || ''}`).includes(normalized))
      .slice(0, 8);
  }, [props.products, itemSearchQuery]);

  const openSuggestions = () => {
    if (blurTimeoutRef.current !== undefined) {
      window.clearTimeout(blurTimeoutRef.current);
      blurTimeoutRef.current = undefined;
    }
    setSuggestionOpen(Boolean(normalizeSearchText(itemSearchQuery)));
  };

  const closeSuggestionsSoon = () => {
    if (blurTimeoutRef.current !== undefined) {
      window.clearTimeout(blurTimeoutRef.current);
    }
    blurTimeoutRef.current = window.setTimeout(() => {
      setSuggestionOpen(false);
      blurTimeoutRef.current = undefined;
    }, 150);
  };

  const handleAddProductToReturn = (product: Product) => {
    const existingIndex = localItems.findIndex((i) => i.productId === product.id || i.code === product.code);
    if (existingIndex >= 0) {
      setLocalItems((prev) =>
        prev.map((item, idx) => (idx === existingIndex ? { ...item, quantity: (item.quantity || 0) + 1 } : item))
      );
    } else {
      const returnPrice = product.averageCost && product.averageCost > 0 ? product.averageCost : product.basePrice;
      setLocalItems((prev) => [
        ...prev,
        {
          id: `ret-item-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
          index: prev.length + 1,
          code: product.code,
          name: product.name,
          unit: product.unit || 'Cái',
          quantity: 1,
          price: returnPrice,
          total: returnPrice,
          productId: product.id,
          note: ''
        }
      ]);
    }
    setItemSearchQuery('');
    setSuggestionOpen(false);
    toast.success(`Đã thêm ${product.name} vào phiếu trả`);
  };

  // WORKSTATION HANDLERS
  const handleUpdateQty = (idx: number, delta: number) => {
    if (isWorkstationCompleted) return;
    setLocalItems((prev) =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        const maxQty = (item as LineItem & { originQuantity?: number }).originQuantity;
        const currentQty = item.quantity ?? 0;
        let nextQty = Math.max(0, currentQty + delta);
        if (maxQty !== undefined && nextQty > maxQty) {
          nextQty = maxQty;
        }
        return {
          ...item,
          quantity: nextQty,
          total: nextQty * (item.price || 0)
        };
      })
    );
  };

  const handleSetQtyDirect = (idx: number, val: number) => {
    if (isWorkstationCompleted) return;
    setLocalItems((prev) =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        const maxQty = (item as LineItem & { originQuantity?: number }).originQuantity;
        let nextQty = Math.max(0, val);
        if (maxQty !== undefined && nextQty > maxQty) {
          nextQty = maxQty;
          toast.info(`Số lượng trả tối đa của mặt hàng này là ${maxQty}`);
        }
        return {
          ...item,
          quantity: nextQty,
          total: nextQty * (item.price || 0)
        };
      })
    );
  };

  const handleSetPriceDirect = (idx: number, price: number) => {
    if (isWorkstationCompleted) return;
    setLocalItems((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, price: Math.max(0, price), total: (item.quantity || 0) * Math.max(0, price) } : item))
    );
  };

  const handleRemoveLine = (idx: number) => {
    if (isWorkstationCompleted) return;
    setLocalItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSelectSupplier = async (newSupplier: Supplier) => {
    setLocalSupplier(newSupplier);
    setActiveReturn((prev) =>
      prev ? { ...prev, supplier: newSupplier, supplierId: newSupplier.id, supplierName: newSupplier.name } : null
    );
    if (activeReturn && !activeReturn.id.startsWith('draft-new')) {
      try {
        await props.onPatchPurchaseReturn(activeReturn.id, { supplierId: newSupplier.id });
        toast.success(`Đã đổi nhà cung cấp: ${newSupplier.name}`);
      } catch {
        toast.error('Không thể đổi nhà cung cấp.');
      }
    } else {
      toast.success(`Đã đổi nhà cung cấp: ${newSupplier.name}`);
    }
  };

  // When switching linked source purchase order in workstation
  const handleSelectSourcePurchase = async (purchaseId: string) => {
    if (!activeReturn || isWorkstationCompleted) return;
    const purchase = completedPurchases.find((p) => p.id === purchaseId);
    if (!purchase) return;

    const sourceItems: LineItem[] = purchase.items.map((item, i) => ({
      ...item,
      id: `ret-line-${Date.now()}-${i}`,
      quantity: 0,
      total: 0,
      originQuantity: item.quantity,
      quantityHint: `/ ${item.quantity}`
    }));

    setLocalItems(sourceItems);
    setLocalSupplier(purchase.supplier as Supplier);
    setActiveReturn((prev) =>
      prev
        ? {
            ...prev,
            purchaseDocumentId: purchase.id,
            supplier: purchase.supplier as Supplier,
            supplierId: purchase.supplier?.id,
            supplierName: purchase.supplier?.name,
            items: sourceItems
          }
        : null
    );

    if (!activeReturn.id.startsWith('draft-new')) {
      try {
        await props.onPatchPurchaseReturn(activeReturn.id, {
          purchaseDocumentId: purchase.id,
          supplierId: purchase.supplier?.id,
          items: sourceItems
        });
        toast.success(`Đã tải danh sách hàng từ đơn nhập ${purchase.code}`);
      } catch {
        toast.error('Không thể liên kết đơn nhập gốc.');
      }
    } else {
      toast.success(`Đã tải danh sách hàng từ đơn nhập ${purchase.code}`);
    }
  };

  // State for detail modal
  const [selectedReturnModal, setSelectedReturnModal] = useState<PurchaseReturnState | null>(null);

  const handleOpenDetailModal = useCallback((item: PurchaseReturnState) => {
    setSelectedReturnModal(item);
  }, []);

  const handleCloseDetailModal = useCallback(() => {
    setSelectedReturnModal(null);
  }, []);

  const handleEditReturnModal = useCallback((order: PurchaseReturnState) => {
    setSelectedReturnModal(null);
    setActiveReturn(order);
  }, []);

  const handlePrintReturnModal = useCallback((order: PurchaseReturnState) => {
    toast.info(`Đang in phiếu trả ${order.code ?? ''}`);
  }, [toast]);

  const handleSaveDraft = async () => {
    if (!activeReturn) return;
    if (!localSupplier) {
      toast.error('Vui lòng chọn nhà cung cấp đối tác!');
      setSupplierModalOpen(true);
      return;
    }
    setIsSubmitting(true);
    try {
      let returnId = activeReturn.id;
      if (returnId.startsWith('draft-new')) {
        const created = await props.onCreatePurchaseReturn({
          purchaseDocumentId: activeReturn.purchaseDocumentId || undefined,
          supplierId: localSupplier.id,
          paymentMethod: localPaymentMethod,
          note: localNote,
          items: localItems
        });
        returnId = created.id;
      } else {
        await props.onPatchPurchaseReturn(returnId, {
          items: localItems,
          paymentMethod: localPaymentMethod,
          note: localNote,
          supplierId: localSupplier?.id,
          purchaseDocumentId: activeReturn.purchaseDocumentId || undefined
        });
      }
      toast.success(`✓ Đã lưu tạm phiếu trả hàng`);
      setActiveReturn(null);
    } catch {
      toast.error('Không thể lưu phiếu trả hàng.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleComplete = async () => {
    if (!activeReturn) return;
    if (!localSupplier) {
      toast.error('Vui lòng chọn nhà cung cấp đối tác!');
      setSupplierModalOpen(true);
      return;
    }
    if (!localItems.some((item) => (item.quantity ?? 0) > 0)) {
      toast.error('Vui lòng chọn số lượng trả lớn hơn 0 cho ít nhất 1 mặt hàng!');
      return;
    }
    setIsSubmitting(true);
    try {
      let returnId = activeReturn.id;
      if (returnId.startsWith('draft-new')) {
        const created = await props.onCreatePurchaseReturn({
          purchaseDocumentId: activeReturn.purchaseDocumentId || undefined,
          supplierId: localSupplier.id,
          paymentMethod: localPaymentMethod,
          note: localNote,
          items: localItems
        });
        returnId = created.id;
      } else {
        await props.onPatchPurchaseReturn(returnId, {
          items: localItems,
          paymentMethod: localPaymentMethod,
          note: localNote,
          supplierId: localSupplier?.id,
          purchaseDocumentId: activeReturn.purchaseDocumentId || undefined
        });
      }
      await props.onCompletePurchaseReturn(returnId);
      toast.success(`✓ Đã hoàn tất phiếu trả hàng!`);
      setActiveReturn(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể hoàn thành phiếu trả hàng.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!activeReturn) return;
    if (activeReturn.id.startsWith('draft-new')) {
      setActiveReturn(null);
      return;
    }
    if (!props.onDeletePurchaseReturn) return;
    const confirmed = await confirmAction({
      title: 'Xóa phiếu trả hàng tạm',
      message: `Bạn có chắc chắn muốn xóa phiếu trả hàng tạm ${activeReturn.code || activeReturn.id}?`,
      confirmLabel: 'Xóa phiếu',
      cancelLabel: 'Hủy',
      tone: 'danger'
    });
    if (confirmed) {
      try {
        await props.onDeletePurchaseReturn(activeReturn.id);
        toast.success(`Đã xóa phiếu tạm ${activeReturn.code || activeReturn.id}`);
        setActiveReturn(null);
      } catch {
        toast.error('Không thể xóa phiếu trả hàng.');
      }
    }
  };

  // Open Create New Return Workstation WITHOUT pre-assigning NCC and WITHOUT creating a server draft
  const handleCreateNewReturn = () => {
    setActiveReturn({
      id: `draft-new-${Date.now()}`,
      code: 'THN-MỚI',
      kind: 'purchase-return',
      status: 'draft',
      supplier: null,
      supplierName: '',
      items: [],
      purchaseDocumentId: '',
      paymentMethod: 'cash',
      createdAt: new Date().toISOString()
    } as unknown as PurchaseReturnState);
    setLocalItems([]);
    setLocalSupplier(null);
    setLocalPaymentMethod('cash');
    setLocalNote('');
  };

  return (
    <div className="sales-shell flex h-screen w-screen overflow-hidden bg-[#F2F2F7] p-2.5 gap-2.5 font-sans select-none text-[13px] text-[#1C1C1E]">
      {/* POS Unified Left Sidebar (GIỮ NGUYÊN BẢN THEO YÊU CẦU) */}
      {!isMobile && (
        <PosIosSidebar
          activePage="purchase-returns"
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

      {/* =========================================================================================
           VIEW 1: WORKSTATION LẬP / SỬA PHIẾU TRẢ HÀNG NHẬP (CHUẨN nhaphang.html)
           ========================================================================================= */}
      {activeReturn ? (
        <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden gap-2.5">
          {/* 1. TOP HEADER: NÚT QUAY LẠI • TIÊU ĐỀ • TÌM NHANH HÀNG TRẢ */}
          <header className="h-[52px] px-3.5 bg-white border border-black/[0.06] rounded-[18px] flex items-center justify-between gap-3 shrink-0 shadow-sm">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <button
                type="button"
                onClick={() => setActiveReturn(null)}
                className="ios-press flex items-center gap-1 text-[#007AFF] font-semibold text-[13px] shrink-0 cursor-pointer"
              >
                <FiArrowLeft className="w-4 h-4 stroke-[2.3]" />
                <span>Quay lại</span>
              </button>

              <div className="h-4 w-[1px] bg-black/[0.08]" />

              <div className="flex items-center gap-2 shrink-0">
                <h1 className="font-bold text-[15.5px] text-[#1C1C1E] tracking-tight">Trả hàng nhập</h1>
                <span className="px-2 py-0.5 rounded-full bg-[#5856D6]/[0.12] text-[#5856D6] font-mono font-bold text-[11px]">
                  {activeReturn.code || activeReturn.id}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full font-bold text-[10.5px] ${
                    isWorkstationCompleted ? 'bg-[#34C759]/[0.12] text-[#248A3D]' : 'bg-[#FF9500]/[0.12] text-[#B25000]'
                  }`}
                >
                  {isWorkstationCompleted ? 'Hoàn thành' : 'Phiếu tạm'}
                </span>
              </div>

              {/* Ô tìm kiếm hàng hóa vào phiếu trả (Spotlight search F3) */}
              {!isWorkstationCompleted && (
                <div className="relative flex-1 max-w-lg hidden sm:block">
                  <FiSearch className="w-4 h-4 text-[#8E8E93] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    placeholder="Tìm hàng hóa theo mã hoặc tên (F3)..."
                    value={itemSearchQuery}
                    onChange={(e) => {
                      setItemSearchQuery(e.target.value);
                      openSuggestions();
                    }}
                    onFocus={openSuggestions}
                    onBlur={closeSuggestionsSoon}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && suggestions[0]) {
                        e.preventDefault();
                        handleAddProductToReturn(suggestions[0]);
                      }
                    }}
                    className="w-full h-8 pl-9 pr-8 text-[12.5px] bg-[#F2F2F7] focus:bg-white border border-transparent focus:border-[#007AFF] rounded-[9px] text-[#1C1C1E] placeholder:text-[#8E8E93] focus:outline-none transition-all shadow-sm"
                  />
                  {itemSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setItemSearchQuery('')}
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
                            handleAddProductToReturn(p);
                          }}
                          className="flex w-full items-center justify-between gap-3 border-b border-black/[0.04] px-3.5 py-2 text-left hover:bg-purple-50/50 transition cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-[#1C1C1E] text-[12.5px] truncate">{p.name}</div>
                            <div className="text-[11px] font-mono text-[#8E8E93]">
                              {p.code} • ĐVT: {p.unit || 'Cái'}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="font-bold text-[#5856D6] text-[12px] font-mono tabular-nums">
                              {formatCurrency(p.basePrice)} ₫
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Right Action Icons */}
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                title="In phiếu trả hàng"
                onClick={() => window.print()}
                className="ios-press w-8 h-8 rounded-[8px] bg-[#F2F2F7] text-[#636366] hover:text-[#1C1C1E] flex items-center justify-center cursor-pointer"
              >
                <FiPrinter className="w-4 h-4" />
              </button>
              <button
                type="button"
                title="Xem trước chứng từ"
                onClick={() => toast.info(`Phiếu trả ${activeReturn.code} có ${localItems.length} mặt hàng.`)}
                className="ios-press w-8 h-8 rounded-[8px] bg-[#F2F2F7] text-[#636366] hover:text-[#1C1C1E] flex items-center justify-center cursor-pointer"
              >
                <FiEye className="w-4 h-4" />
              </button>
              <button
                type="button"
                title="Phím tắt: F3 tìm hàng, F4 đổi NCC, ESC quay lại"
                onClick={() => toast.info('Phím tắt: F3 để tìm hàng, F4 để đổi NCC, ESC để quay lại.')}
                className="ios-press w-8 h-8 rounded-[8px] bg-[#F2F2F7] text-[#636366] hover:text-[#1C1C1E] flex items-center justify-center cursor-pointer"
              >
                <FiHelpCircle className="w-4 h-4" />
              </button>
            </div>
          </header>

          {/* 2. VÙNG LÀM VIỆC CHÍNH (BẢNG HÀNG TRẢ TRÁI + PANEL TÍNH TIỀN PHẢI) */}
          <main className="flex-1 flex flex-col lg:flex-row min-h-0 min-w-0 overflow-y-auto lg:overflow-hidden gap-2.5">
            {/* CỘT TRÁI: BẢNG CHI TIẾT CÁC MẶT HÀNG TRẢ */}
            <section className="flex-1 flex flex-col min-w-0 bg-white border border-black/[0.06] rounded-[20px] overflow-hidden shadow-sm">
              <div className="flex-1 overflow-x-auto overflow-y-auto min-h-0 relative custom-scrollbar">
                <table className="w-full border-collapse text-left table-fixed min-w-[700px]">
                  <thead className="bg-[#F7F7FA] sticky top-0 z-10 border-b border-black/[0.06] text-[10.5px] font-bold uppercase tracking-wider text-[#636366]">
                    <tr>
                      <th className="py-2.5 px-3 w-10 text-center">STT</th>
                      <th className="py-2.5 px-3 w-[120px]">MÃ HÀNG</th>
                      <th className="py-2.5 px-3 min-w-[240px]">TÊN HÀNG</th>
                      <th className="py-2.5 px-2 w-16 text-center">ĐVT</th>
                      <th className="py-2.5 px-2 w-[140px] text-center">SL TRẢ</th>
                      <th className="py-2.5 px-3 w-[130px] text-right">GIÁ HOÀN TRẢ</th>
                      <th className="py-2.5 px-3 w-[140px] text-right">THÀNH TIỀN</th>
                      {!isWorkstationCompleted && <th className="py-2.5 pr-3 pl-1 w-10 text-center" />}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.05] text-[13px]">
                    {localItems.map((item, idx) => {
                      const price = item.price ?? 0;
                      const qty = item.quantity ?? 0;
                      const lineTotal = qty * price;
                      const maxQty = (item as LineItem & { originQuantity?: number }).originQuantity;

                      return (
                        <tr key={item.id ?? idx} className="hover:bg-black/[0.02] transition-colors">
                          <td className="py-3 px-3 text-center num-display font-semibold text-[#8E8E93]">
                            {idx + 1}
                          </td>
                          <td className="py-3 px-3 font-mono font-bold text-[#007AFF]">
                            {item.code || `SP000${idx + 1}`}
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-bold text-[#1C1C1E] text-[13px] truncate" title={item.name}>
                              {item.name}
                            </div>
                          </td>
                          <td className="py-3 px-2 text-center text-[#636366] font-medium">
                            {item.unit || 'Cái'}
                          </td>

                          {/* Ô SỐ LƯỢNG TRẢ (CÓ STEPPER THEO CHUẨN nhaphang.html) */}
                          <td className="py-3 px-2 text-center">
                            {isWorkstationCompleted ? (
                              <span className="font-bold tabular-nums text-purple-700 text-[14px]">
                                {qty}
                              </span>
                            ) : (
                              <div className="inline-flex flex-col items-center">
                                <div className="inline-flex items-center h-[28px] px-1 rounded-full bg-black/[0.06]">
                                  <button
                                    type="button"
                                    onClick={() => handleUpdateQty(idx, -1)}
                                    className="ios-press w-5 h-5 rounded-full bg-white shadow-sm text-[#1C1C1E] font-bold text-xs flex items-center justify-center leading-none cursor-pointer"
                                  >
                                    −
                                  </button>
                                  <input
                                    type="number"
                                    min={0}
                                    max={maxQty}
                                    value={qty}
                                    onChange={(e) => handleSetQtyDirect(idx, parseInt(e.target.value, 10) || 0)}
                                    className="w-12 h-full text-center num-display font-bold text-[14px] bg-transparent text-[#1C1C1E] focus:outline-none"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleUpdateQty(idx, 1)}
                                    className="ios-press w-5 h-5 rounded-full bg-white shadow-sm text-[#1C1C1E] font-bold text-xs flex items-center justify-center leading-none cursor-pointer"
                                  >
                                    +
                                  </button>
                                </div>
                                {maxQty !== undefined && (
                                  <span className="text-[10px] text-[#8E8E93] mt-0.5 font-mono">
                                    / {maxQty} đã nhập
                                  </span>
                                )}
                              </div>
                            )}
                          </td>

                          <td className="py-3 px-3 text-right num-display font-semibold text-[#1C1C1E]">
                            <input
                              type="text"
                              disabled={isWorkstationCompleted}
                              value={formatCurrency(price)}
                              onChange={(e) =>
                                handleSetPriceDirect(idx, parseInt(e.target.value.replace(/[^\d]/g, ''), 10) || 0)
                              }
                              className="w-24 text-right font-mono font-semibold text-[13px] bg-transparent border-b border-transparent hover:border-black/20 focus:border-[#007AFF] focus:outline-none"
                            />
                            <span className="text-[11px] text-[#8E8E93] ml-0.5">₫</span>
                          </td>

                          <td className="py-3 px-3 text-right num-display font-extrabold text-[#1C1C1E]">
                            {formatCurrency(lineTotal)} ₫
                          </td>

                          {!isWorkstationCompleted && (
                            <td className="py-3 pr-3 pl-1 text-center">
                              <button
                                type="button"
                                onClick={() => handleRemoveLine(idx)}
                                className="ios-press w-6 h-6 rounded-full hover:bg-rose-50 text-[#8E8E93] hover:text-[#FF3B30] flex items-center justify-center cursor-pointer"
                              >
                                <FiTrash2 size={13} />
                              </button>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>

                {/* Trạng thái trống */}
                {localItems.length === 0 && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center space-y-3">
                    <div className="w-14 h-14 rounded-full bg-[#F2F2F7] flex items-center justify-center text-[#8E8E93]">
                      <FiRotateCcw className="w-7 h-7 stroke-[1.8]" />
                    </div>
                    <div>
                      <div className="font-bold text-[14.5px] text-[#1C1C1E]">
                        Chưa có hàng trong phiếu trả
                      </div>
                      <div className="text-[12px] text-[#8E8E93] mt-0.5">
                        Tìm hàng hóa ở ô tìm kiếm phía trên hoặc chọn mặt hàng mẫu bên dưới
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 pt-1 flex-wrap justify-center">
                      {props.products.slice(0, 3).map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => handleAddProductToReturn(p)}
                          className="ios-press px-2.5 py-1 rounded-[7px] bg-[#F2F2F7] hover:bg-[#E5E5EA] text-[#007AFF] text-[11.5px] font-semibold cursor-pointer"
                        >
                          + {p.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Dòng ghi chú dưới đáy bảng */}
              <div className="h-10 px-3.5 bg-[#F9F9FB] border-t border-black/[0.06] flex items-center gap-2 shrink-0">
                <span className="text-[11.5px] font-semibold text-[#8E8E93] shrink-0">Ghi chú phiếu trả:</span>
                <input
                  type="text"
                  disabled={isWorkstationCompleted}
                  value={localNote}
                  onChange={(e) => setLocalNote(e.target.value)}
                  placeholder="Nhập ghi chú giao nhận, lý do xuất trả hàng lỗi, đối trừ thỏa thuận..."
                  className="flex-1 h-7 px-2 text-[12px] bg-transparent border-0 text-[#1C1C1E] placeholder:text-[#8E8E93] focus:outline-none"
                />
              </div>
            </section>

            {/* CỘT PHẢI (360px): PANEL TỔNG KẾT TRẢ HÀNG & NHÀ CUNG CẤP */}
            <aside className="w-full lg:w-[360px] bg-white border border-black/[0.06] rounded-[20px] flex flex-col justify-between shrink-0 overflow-hidden shadow-sm">
              <div className="flex-1 overflow-y-auto p-3.5 space-y-3 custom-scrollbar">
                {/* THẺ 1: ĐỐI TÁC TRẢ HÀNG (APPLE INSET CAPSULE) */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-[#8E8E93] px-1">
                    <span>Thời gian lập:</span>
                    <span className="num-display font-semibold text-[#1C1C1E]">
                      {activeReturn.createdAt ? formatDateTime(activeReturn.createdAt) : '26/10/2026'}
                    </span>
                  </div>

                  <div className="p-3 rounded-[15px] ipados-inset-group bg-[#F4F4F8] border border-black/[0.06] space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-9 h-9 rounded-[10px] bg-[#007AFF] text-white font-bold text-xs flex items-center justify-center shrink-0">
                          {supplierInitial}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-[#8E8E93]">
                              ĐỐI TÁC TRẢ HÀNG
                            </span>
                            {activeSupplier.code && (
                              <>
                                <span className="text-[#C7C7CC]">•</span>
                                <span className="font-mono text-[11px] font-bold text-[#007AFF]">
                                  {activeSupplier.code}
                                </span>
                              </>
                            )}
                          </div>
                          <div className={`font-bold text-[13px] leading-snug line-clamp-2 mt-0.5 ${activeSupplier.id ? 'text-[#1C1C1E]' : 'text-[#8E8E93]'}`}>
                            {activeSupplier.name || 'Chưa chọn nhà cung cấp'}
                          </div>
                        </div>
                      </div>

                      {!isWorkstationCompleted && (
                        <button
                          type="button"
                          onClick={() => setSupplierModalOpen(true)}
                          className="ios-press px-2.5 py-1 rounded-[7px] bg-white text-[11.5px] font-semibold text-[#007AFF] border border-black/[0.08] shadow-sm shrink-0 cursor-pointer"
                        >
                          {activeSupplier.id ? 'Đổi' : 'Chọn NCC'}
                        </button>
                      )}
                    </div>

                    {/* Chọn đơn nhập gốc của NCC */}
                    <div className="pt-2 border-t border-black/[0.04] space-y-1.5 text-[11.5px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#636366] shrink-0">Đơn nhập gốc:</span>
                        {!isWorkstationCompleted && completedPurchases.length > 0 ? (
                          <select
                            value={activeReturn.purchaseDocumentId || ''}
                            onChange={(e) => void handleSelectSourcePurchase(e.target.value)}
                            className="h-6 px-1.5 rounded-[6px] border border-black/[0.08] bg-white text-[11px] font-mono font-bold text-[#007AFF] outline-none max-w-[180px] truncate cursor-pointer"
                          >
                            <option value="">-- Chọn đơn nhập --</option>
                            {completedPurchases
                              .filter((p) => !activeSupplier.id || p.supplier?.id === activeSupplier.id || (p as any).supplierId === activeSupplier.id)
                              .map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.code} ({p.items.length} món)
                                </option>
                              ))}
                          </select>
                        ) : (
                          <span className="font-mono font-bold text-[#007AFF]">
                            {activeReturn.purchaseDocumentId || '--'}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center justify-between">
                        <span className="text-[#636366]">Nợ cũ nhà cung cấp:</span>
                        <span className="font-extrabold text-[#1C1C1E] tabular-nums font-mono">
                          {formatCurrency(supplierDebt)} ₫
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* THẺ 2: TÍNH TOÁN GIÁ TRỊ HOÀN TRẢ */}
                <div className="p-3 rounded-[15px] ipados-inset-group bg-[#F4F4F8] border border-black/[0.06] space-y-2.5 text-[12.5px]">
                  <div className="flex justify-between items-center">
                    <span className="text-[#636366]">Mã phiếu trả:</span>
                    <span className="font-mono font-bold text-[#1C1C1E]">
                      {activeReturn.code ?? activeReturn.id}
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-[#636366]">Trạng thái:</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold ${
                        isWorkstationCompleted ? 'bg-[#34C759]/[0.12] text-[#248A3D]' : 'bg-[#FF9500]/[0.12] text-[#B25000]'
                      }`}
                    >
                      {isWorkstationCompleted ? 'Hoàn thành' : 'Phiếu tạm'}
                    </span>
                  </div>
                  <div className="flex justify-between items-center pt-1 border-t border-black/[0.04]">
                    <span className="text-[#636366]">Tổng tiền hàng trả:</span>
                    <strong className="text-[#1C1C1E] text-[14px] tabular-nums font-mono">
                      {formatCurrency(workstationTotal)} ₫
                    </strong>
                  </div>

                  {/* KHỐI GIÁ TRỊ HOÀN TRẢ */}
                  <div className="p-2.5 rounded-[12px] bg-white border border-[#D1D1D6] flex items-center justify-between mt-1 shadow-sm">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#5856D6]">
                      GIÁ TRỊ HOÀN TRẢ
                    </span>
                    <div className="text-right">
                      <span className="text-[20px] font-extrabold text-[#5856D6] tabular-nums font-mono">
                        {formatCurrency(workstationTotal)}
                      </span>
                      <span className="text-[12px] font-bold text-[#8E8E93] ml-0.5">₫</span>
                    </div>
                  </div>
                </div>

                {/* THẺ 3: HÌNH THỨC NHẬN TIỀN & ĐỐI TRỪ */}
                <div className="p-3 rounded-[15px] ipados-inset-group bg-[#F4F4F8] border border-black/[0.06] space-y-2.5">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#8E8E93] block mb-1.5">
                      HÌNH THỨC HOÀN TIỀN
                    </span>
                    <div className="grid grid-cols-3 gap-1 p-0.5 rounded-[9px] bg-[#E5E5EA] text-[11.5px] font-semibold">
                      <button
                        type="button"
                        disabled={isWorkstationCompleted}
                        onClick={() => setLocalPaymentMethod('cash')}
                        className={`ios-press h-7 rounded-[7px] cursor-pointer transition ${
                          localPaymentMethod === 'cash'
                            ? 'bg-white text-[#1C1C1E] shadow-sm font-bold'
                            : 'text-[#636366]'
                        }`}
                      >
                        Tiền mặt
                      </button>
                      <button
                        type="button"
                        disabled={isWorkstationCompleted}
                        onClick={() => setLocalPaymentMethod('bank')}
                        className={`ios-press h-7 rounded-[7px] cursor-pointer transition ${
                          localPaymentMethod === 'bank'
                            ? 'bg-white text-[#1C1C1E] shadow-sm font-bold'
                            : 'text-[#636366]'
                        }`}
                      >
                        Chuyển khoản
                      </button>
                      <button
                        type="button"
                        disabled={isWorkstationCompleted}
                        onClick={() => setLocalPaymentMethod('card')}
                        className={`ios-press h-7 rounded-[7px] cursor-pointer transition ${
                          localPaymentMethod === 'card'
                            ? 'bg-white text-[#1C1C1E] shadow-sm font-bold'
                            : 'text-[#636366]'
                        }`}
                      >
                        Trừ nợ
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5 pt-1 text-[12px]">
                    <div className="flex justify-between items-center">
                      <span className="text-[#636366]">Trừ vào công nợ:</span>
                      <span className="tabular-nums font-mono font-bold text-[#34C759]">
                        {formatCurrency(debtReduction)} ₫
                      </span>
                    </div>
                    {refundAmount > 0 && (
                      <div className="flex justify-between items-center pt-1 border-t border-black/[0.04]">
                        <span className="text-[#636366]">NCC hoàn lại:</span>
                        <span className="tabular-nums font-mono font-bold text-[#007AFF]">
                          {formatCurrency(refundAmount)} ₫
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* FOOTER THAO TÁC CỐ ĐỊNH CHÂN TRANG */}
              <div className="p-3 bg-white border-t border-black/[0.06] flex items-center gap-2 shrink-0">
                {!isWorkstationCompleted ? (
                  <>
                    {props.onDeletePurchaseReturn && (
                      <button
                        type="button"
                        onClick={() => void handleDelete()}
                        className="ios-press h-[40px] px-3.5 rounded-[11px] bg-rose-50 hover:bg-rose-100 text-[#FF3B30] font-semibold text-[12.5px] flex items-center gap-1.5 cursor-pointer"
                      >
                        <FiTrash2 size={14} />
                        <span className="hidden sm:inline">Xóa tạm</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => void handleSaveDraft()}
                      className="ios-press h-[40px] px-4 rounded-[11px] bg-[#F2F2F7] hover:bg-[#E5E5EA] text-[#1C1C1E] font-semibold text-[13px] cursor-pointer"
                    >
                      Lưu tạm
                    </button>
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => void handleComplete()}
                      className="ios-press flex-1 h-[40px] rounded-[11px] bg-[#007AFF] hover:bg-[#0056B3] text-white font-bold text-[13px] flex items-center justify-center gap-1.5 shadow-sm shadow-blue-500/20 cursor-pointer disabled:opacity-50"
                    >
                      <FiCheck className="w-4 h-4 stroke-[2.3]" />
                      <span>Hoàn thành</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setActiveReturn(null)}
                    className="ios-press w-full h-[40px] rounded-[11px] bg-[#007AFF] text-white font-bold text-[13px] cursor-pointer"
                  >
                    Đóng
                  </button>
                )}
              </div>
            </aside>
          </main>
        </div>
      ) : (
        /* =========================================================================================
           VIEW 2: DANH SÁCH PHIẾU TRẢ HÀNG NHẬP (LIST VIEW ĐÃ TỐI GIẢN)
           ========================================================================================= */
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
                  <FiRotateCcw size={16} />
                </span>
                <h1 className="font-bold text-[16px] text-[#1C1C1E] tracking-tight truncate">
                  NCC & Nhập hàng
                </h1>
                <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full bg-black/[0.05] text-[#636366] text-[11px] font-bold num-display shrink-0">
                  {filtered.length} / {props.returns.length} Phiếu
                </span>
              </div>

              {/* iPadOS Segmented Switcher */}
              <div className="hidden lg:flex items-center p-0.5 rounded-[10px] bg-[#767680]/[0.1] text-[12px] font-semibold shrink-0 ml-1">
                <button
                  type="button"
                  onClick={props.onOpenSuppliersPage}
                  className="subtab-btn ios-press px-3.5 py-1 rounded-[8px] text-[#636366] hover:text-[#1C1C1E] font-medium transition cursor-pointer"
                >
                  Nhà cung cấp
                </button>
                {props.onOpenPurchaseOrdersPage && (
                  <button
                    type="button"
                    onClick={props.onOpenPurchaseOrdersPage}
                    className="subtab-btn ios-press px-3.5 py-1 rounded-[8px] text-[#636366] hover:text-[#1C1C1E] font-medium transition cursor-pointer"
                  >
                    Đơn nhập hàng
                  </button>
                )}
                <button
                  type="button"
                  className="subtab-btn ios-press px-3.5 py-1 rounded-[8px] bg-white text-[#007AFF] font-bold shadow-sm cursor-pointer"
                >
                  Trả hàng nhập
                </button>
              </div>
            </div>

            {/* ACTION BUTTONS (ĐÃ XÓA DROPDOWN NCC, PHƯƠNG THỨC TT & CS01) */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleCreateNewReturn()}
                className="ios-press h-[34px] px-3.5 rounded-[10px] bg-[#007AFF] hover:bg-[#0056B3] text-white font-bold text-[12.5px] flex items-center gap-1.5 shadow-sm shadow-blue-500/20 cursor-pointer"
              >
                <FiPlus size={15} />
                <span>Trả hàng</span>
              </button>

              <a
                href={getTableExportUrl('purchase-returns')}
                onClick={(e) => { e.currentTarget.href = getTableExportUrl('purchase-returns'); }}
                download="purchase-returns.csv"
                className="ios-press h-[34px] px-3 rounded-[10px] bg-white hover:bg-black/[0.03] border border-black/[0.08] text-[#1C1C1E] font-semibold text-[12px] flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                <FiDownload size={14} className="text-[#636366]" />
                <span className="hidden sm:inline">Xuất file</span>
              </a>
            </div>
          </header>

          {/* 2. SPOTLIGHT SEARCH & CHIP PHÂN LOẠI & BỘ LỌC THỜI GIAN */}
          <section className="h-[46px] px-3.5 bg-white/80 backdrop-blur-xl border border-black/[0.06] rounded-[16px] flex items-center justify-between gap-3 shrink-0 shadow-sm relative z-20">
            <div className="flex items-center gap-2 flex-1 max-w-xl min-w-0 relative">
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setIsDateFilterOpen((prev) => !prev)}
                  className="ios-press h-[32px] px-3 rounded-[9px] bg-[#767680]/[0.08] hover:bg-[#767680]/[0.14] text-[#1C1C1E] font-semibold text-[12px] flex items-center gap-1.5 shrink-0 cursor-pointer"
                  title="Lọc theo thời gian"
                >
                  <FiSliders className="w-3.5 h-3.5 text-[#007AFF]" />
                  <span>Mở bộ lọc</span>
                  {hasActiveDateFilter && <span className="w-2 h-2 rounded-full bg-[#007AFF]" />}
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
                />
              </div>

              {/* Spotlight search input */}
              <div className="relative flex-1 min-w-[200px]">
                <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8E8E93] w-3.5 h-3.5 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Theo mã trả hàng, nhà cung cấp..."
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="w-full h-[32px] pl-8 pr-7 bg-transparent rounded-[8px] text-[12.5px] font-medium text-[#1C1C1E] placeholder:text-[#8E8E93] outline-none focus:bg-black/[0.03] transition"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[#8E8E93] hover:text-[#1C1C1E] p-1 cursor-pointer"
                  >
                    ✕
                  </button>
                )}
              </div>
            </div>

            {/* Status Segmented Switcher */}
            <div className="flex items-center gap-2">
              <div className="flex items-center p-0.5 rounded-[9px] bg-[#767680]/[0.1] text-[11.5px] font-semibold">
                <button
                  type="button"
                  onClick={() => setStatusFilter('all')}
                  className={`ios-press px-2.5 py-1 rounded-[7px] cursor-pointer transition ${
                    statusFilter === 'all' ? 'bg-white text-[#1C1C1E] font-bold shadow-sm' : 'text-[#636366]'
                  }`}
                >
                  Tất cả ({props.returns.length})
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('completed')}
                  className={`ios-press px-2.5 py-1 rounded-[7px] cursor-pointer transition ${
                    statusFilter === 'completed' ? 'bg-white text-[#248A3D] font-bold shadow-sm' : 'text-[#636366]'
                  }`}
                >
                  Hoàn thành ({completedCount})
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('draft')}
                  className={`ios-press px-2.5 py-1 rounded-[7px] cursor-pointer transition ${
                    statusFilter === 'draft' ? 'bg-white text-[#B25000] font-bold shadow-sm' : 'text-[#636366]'
                  }`}
                >
                  Phiếu tạm ({draftCount})
                </button>
              </div>
              <span className="hidden md:inline text-[11px] text-[#8E8E93] font-medium">• Hiển thị: <strong>{filtered.length}</strong> dòng</span>
            </div>
          </section>

          {/* 3. BẢNG DANH SÁCH PHIẾU TRẢ HÀNG NHẬP */}
          <section className="flex-1 min-h-0 bg-white/80 backdrop-blur-xl border border-black/[0.06] rounded-[20px] flex flex-col overflow-hidden shadow-sm">
            <div className="h-[42px] px-4 bg-[#F7F7FA] border-b border-black/[0.06] flex items-center justify-between text-[11px] font-semibold text-[#8E8E93] shrink-0">
              <div className="flex items-center gap-2">
                <span>TỔNG CỘNG ({filtered.length} PHIẾU):</span>
              </div>
              <div className="flex items-center gap-4">
                <span className="font-mono font-extrabold text-[#5856D6] text-[13px] tabular-nums">
                  {formatCurrency(totalReturnAmount)} ₫
                </span>
              </div>
            </div>

            <div className="flex-1 overflow-auto custom-scrollbar">
              <table className="w-full border-collapse text-left table-fixed min-w-[1000px]">
                <thead className="sticky top-0 z-10 w-full min-w-full border-b border-black/[0.08] bg-[#F7F7FA] text-[11px] font-bold uppercase tracking-wider text-[#636366] select-none">
                  <tr>
                    <th className="py-3 pl-4 pr-3 w-[130px]">MÃ TRẢ</th>
                    <th className="py-3 px-3 w-[160px]">THỜI GIAN</th>
                    <th className="py-3 px-3 w-[130px]">ĐƠN NHẬP GỐC</th>
                    <th className="py-3 px-3 min-w-[280px]">NHÀ CUNG CẤP</th>
                    <th className="py-3 px-3 w-[150px] text-right">GIÁ TRỊ TRẢ LẠI</th>
                    <th className="py-3 px-3 w-[130px] text-center">TRẠNG THÁI</th>
                    <th className="py-3 pr-4 pl-2 w-12 text-center" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05] text-[13px] bg-white">
                  {filtered.map((item) => {
                    const isCompleted = item.status === 'completed';
                    const supplierName = item.supplier?.name ?? item.supplierName ?? 'Chưa xác định';

                    return (
                      <tr
                        key={item.id}
                        onClick={() => handleOpenDetailModal(item)}
                        className="hover:bg-purple-50/40 transition-colors cursor-pointer group"
                      >
                        <td className="py-3 pl-4 pr-3 font-mono font-bold text-[#5856D6] text-[13px] group-hover:underline">
                          {item.code}
                        </td>
                        <td className="py-3 px-3 text-[#1C1C1E] font-medium text-[12.5px] font-mono tabular-nums">
                          {item.createdAt ? formatDateTime(item.createdAt) : '26/10/2026'}
                        </td>
                        <td className="py-3 px-3 font-mono text-[#007AFF] text-[12.5px]">
                          {item.purchaseDocumentId || '--'}
                        </td>
                        <td className="py-3 px-3">
                          <span className="font-bold text-[#1C1C1E] truncate max-w-[280px] block text-[13px]" title={supplierName}>
                            {supplierName}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-bold tabular-nums text-[#1C1C1E] text-[13.5px]">
                          {formatCurrency(totalOf(item))} ₫
                        </td>
                        <td className="py-3 px-3 text-center">
                          <span
                            className={`inline-flex min-w-[84px] justify-center whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-bold ${
                              isCompleted
                                ? 'bg-[#34C759]/[0.12] text-[#248A3D]'
                                : 'bg-[#FF9500]/[0.12] text-[#B25000]'
                            }`}
                          >
                            {isCompleted ? 'Hoàn thành' : 'Phiếu tạm'}
                          </span>
                        </td>
                        <td className="py-3 pr-4 pl-2 text-center" onClick={(e) => e.stopPropagation()}>
                          {!isCompleted && props.onDeletePurchaseReturn && (
                            <button
                              type="button"
                              title="Xóa phiếu tạm"
                              onClick={async () => {
                                const confirmed = await confirmAction({
                                  title: 'Xóa phiếu trả hàng tạm',
                                  message: `Bạn có chắc chắn muốn xóa phiếu trả hàng tạm ${item.code || item.id}?`,
                                  confirmLabel: 'Xóa phiếu',
                                  cancelLabel: 'Hủy',
                                  tone: 'danger'
                                });
                                if (confirmed) {
                                  try {
                                    await props.onDeletePurchaseReturn!(item.id);
                                    toast.success(`Đã xóa phiếu tạm ${item.code || item.id}`);
                                  } catch {
                                    toast.error('Không thể xóa phiếu trả hàng.');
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

              {filtered.length === 0 && (
                <div className="py-16 text-center text-[#8E8E93] text-[13px]">
                  Không tìm thấy phiếu trả hàng nhập nào phù hợp
                </div>
              )}
            </div>
          </section>
        </main>
      )}

      {/* MODAL ĐỔI NHÀ CUNG CẤP */}
      <SupplierSelectModal
        isOpen={isSupplierModalOpen}
        onClose={() => setSupplierModalOpen(false)}
        suppliers={props.suppliers}
        selectedSupplierId={activeSupplier.id}
        onSelectSupplier={handleSelectSupplier}
      />

      {/* MODAL CHI TIẾT PHIẾU TRẢ HÀNG NHẬP */}
      <PurchaseReturnDetailModal
        returnOrder={selectedReturnModal}
        isOpen={Boolean(selectedReturnModal)}
        onClose={handleCloseDetailModal}
        staffName={staffName}
        onPrint={handlePrintReturnModal}
        onDeleteDraft={props.onDeletePurchaseReturn}
        onEditReturn={handleEditReturnModal}
      />
    </div>
  );
}
