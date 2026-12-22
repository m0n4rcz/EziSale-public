import { useEffect, useMemo, useRef, useState } from 'react';
import {
  FiArrowLeft,
  FiCheck,
  FiEye,
  FiHelpCircle,
  FiPlus,
  FiPrinter,
  FiSearch,
  FiTrash2,
  FiTruck,
  FiX
} from 'react-icons/fi';
import type { AdminNavigationHandlers } from '../types/navigation';
import { PosIosSidebar } from '../components/sales/PosIosSidebar';
import { SupplierSelectModal } from '../components/modals/SupplierSelectModal';
import { useIsMobile } from '../hooks/useIsMobile';
import { formatCurrency, formatDateTime } from '../lib/format';
import { normalizeSearchText } from '../lib/text';
import { useToast } from '../context/ToastContext';
import { confirmAction } from '../context/ConfirmContext';
import type { InvoiceTab, LineItem, PaymentMethod, Product, PurchaseDocumentState, Supplier } from '../types/sales';

function formatMoneyInput(value: string | number): string {
  const digits = String(value).replace(/[^\d]/g, '');
  if (!digits) return '0';
  return new Intl.NumberFormat('vi-VN').format(Number(digits));
}

function parseMoneyInput(value: string | number): number {
  const digits = String(value).replace(/[^\d]/g, '');
  return digits ? parseInt(digits, 10) : 0;
}

export type PurchaseEntryPageProps = AdminNavigationHandlers & {
  products: Product[];
  suppliers: Supplier[];
  activePurchase?: PurchaseDocumentState | null;
  isSaving?: boolean;
  errorMessage?: string;
  onBackToPurchaseOrdersPage: () => void;
  onCreatePurchaseDocument: (supplierId?: string) => Promise<PurchaseDocumentState>;
  onPatchPurchaseDocument: (id: string, patch: Partial<PurchaseDocumentState> & { supplierId?: string }) => Promise<PurchaseDocumentState>;
  onCompletePurchaseDocument: (id: string) => Promise<PurchaseDocumentState>;
  onDeletePurchaseDocument?: (id: string) => Promise<void> | void;
  staffName?: string;
  tabs?: InvoiceTab[];
  activeTabId?: string;
  onSelectTab?: (id: string) => void;
  activeItemCount?: number;
  onOpenCustomerModal?: () => void;
  onOpenReturnInvoiceModal?: () => void;
  onOpenPaymentReceiptModal?: () => void;
};

function buildPurchaseLine(product: Product, items: LineItem[]): LineItem {
  const maxIndex = items.reduce((max, item) => Math.max(max, item.index), 0);
  const purchasePrice = product.averageCost && product.averageCost > 0 ? product.averageCost : product.basePrice;

  return {
    id: `purchase-line-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
    index: maxIndex + 1,
    code: product.code,
    name: product.name,
    unit: product.unit || 'Cái',
    quantity: 1,
    basePrice: product.basePrice,
    price: purchasePrice,
    total: purchasePrice,
    productId: product.id,
    note: ''
  };
}

function recalculate(items: LineItem[]) {
  return items.map((item, index) => ({
    ...item,
    index: index + 1,
    quantity: Math.max(0, Number(item.quantity) || 0),
    price: Math.max(0, Number(item.price) || 0),
    total: Math.max(0, Number(item.quantity) || 0) * Math.max(0, Number(item.price) || 0)
  }));
}

export function PurchaseEntryPage(props: PurchaseEntryPageProps) {
  const {
    products,
    suppliers,
    activePurchase,
    isSaving = false,
    errorMessage = '',
    onBackToPurchaseOrdersPage,
    onCreatePurchaseDocument,
    onPatchPurchaseDocument,
    onCompletePurchaseDocument,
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
  const searchInputRef = useRef<HTMLInputElement>(null);
  const blurTimeoutRef = useRef<number | undefined>(undefined);

  const [query, setQuery] = useState('');
  const [isSuggestionOpen, setSuggestionOpen] = useState(false);
  const [isSupplierModalOpen, setSupplierModalOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'bank' | 'card'>('cash');
  const [paidInputString, setPaidInputString] = useState<string>('0');
  const [note, setNote] = useState<string>('');

  const [localItems, setLocalItems] = useState<LineItem[]>([]);
  const [selectedSupplier, setSelectedSupplier] = useState<Supplier | null>(null);

  // Sync state when activePurchase changes
  useEffect(() => {
    if (activePurchase) {
      setLocalItems(activePurchase.items ? recalculate(activePurchase.items) : []);
      const foundSupplier =
        activePurchase.supplier ||
        suppliers.find((s) => s.id === (activePurchase as any).supplierId || s.code === (activePurchase as any).supplierId) ||
        null;
      setSelectedSupplier(foundSupplier);
      setPaymentMethod((activePurchase.paymentMethod as 'cash' | 'bank' | 'card') || 'cash');
      setPaidInputString(formatMoneyInput(activePurchase.paidAmount ?? 0));
      setNote(activePurchase.note ?? '');
    } else {
      setLocalItems([]);
      setSelectedSupplier(null);
      setPaidInputString('0');
      setNote('');
    }
  }, [activePurchase?.id, activePurchase, suppliers]);

  // Keyboard shortcut F3 and F4
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F3') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      } else if (e.key === 'F4') {
        e.preventDefault();
        setSupplierModalOpen(true);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const items = localItems;
  const total = items.reduce((sum, item) => sum + (item.total ?? (item.price ?? 0) * (item.quantity ?? 1)), 0);
  const currentPaid = parseMoneyInput(paidInputString);
  const newDebt = Math.max(0, total - currentPaid);

  const currentSupplier = selectedSupplier;
  const supplierInitial = (currentSupplier?.name ? currentSupplier.name.charAt(0) : '?').toUpperCase();

  // Search suggestions
  const suggestions = useMemo(() => {
    const normalized = normalizeSearchText(query);
    if (!normalized) return [];
    return products
      .filter((p) => normalizeSearchText(`${p.code} ${p.name} ${p.barcode || ''}`).includes(normalized))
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
    if (blurTimeoutRef.current !== undefined) {
      window.clearTimeout(blurTimeoutRef.current);
    }
    blurTimeoutRef.current = window.setTimeout(() => {
      setSuggestionOpen(false);
      blurTimeoutRef.current = undefined;
    }, 150);
  };

  const persistItems = async (nextItems: LineItem[]) => {
    const recalced = recalculate(nextItems);
    setLocalItems(recalced);
    if (!activePurchase || activePurchase.status === 'completed') return;
    await onPatchPurchaseDocument(activePurchase.id, {
      items: recalced
    });
  };

  const addProduct = async (product: Product) => {
    const existingIndex = items.findIndex((i) => i.productId === product.id || i.code === product.code);
    if (existingIndex >= 0) {
      const nextItems = [...items];
      nextItems[existingIndex] = {
        ...nextItems[existingIndex],
        quantity: (nextItems[existingIndex].quantity || 1) + 1
      };
      await persistItems(nextItems);
    } else {
      await persistItems([...items, buildPurchaseLine(product, items)]);
    }
    setQuery('');
    setSuggestionOpen(false);
  };

  const updateLineQty = async (lineId: string, delta: number) => {
    const nextItems = items.map((item) => {
      if (item.id === lineId) {
        const nextQty = Math.max(1, (item.quantity || 1) + delta);
        return { ...item, quantity: nextQty };
      }
      return item;
    });
    await persistItems(nextItems);
  };

  const setLineQtyDirect = async (lineId: string, val: number) => {
    const nextItems = items.map((item) => {
      if (item.id === lineId) {
        return { ...item, quantity: Math.max(1, val) };
      }
      return item;
    });
    await persistItems(nextItems);
  };

  const setLinePriceDirect = async (lineId: string, price: number) => {
    const nextItems = items.map((item) => {
      if (item.id === lineId) {
        return { ...item, price: Math.max(0, price) };
      }
      return item;
    });
    await persistItems(nextItems);
  };

  const removeLine = async (lineId: string) => {
    await persistItems(items.filter((item) => item.id !== lineId));
  };

  const handlePaidChange = (str: string) => {
    const amount = parseMoneyInput(str);
    setPaidInputString(formatMoneyInput(amount));
    if (activePurchase) {
      void onPatchPurchaseDocument(activePurchase.id, { paidAmount: amount });
    }
  };

  const setQuickPaid = (type: 'EXACT' | 'ZERO') => {
    const val = type === 'EXACT' ? total : 0;
    setPaidInputString(formatMoneyInput(val));
    if (activePurchase) {
      void onPatchPurchaseDocument(activePurchase.id, { paidAmount: val });
    }
  };

  const handleSelectPayMethod = (method: 'cash' | 'bank' | 'card') => {
    setPaymentMethod(method);
    if (activePurchase) {
      void onPatchPurchaseDocument(activePurchase.id, { paymentMethod: method });
    }
  };

  const handleSelectSupplier = async (supplier: Supplier) => {
    setSelectedSupplier(supplier);
    setSupplierModalOpen(false);
    if (activePurchase && activePurchase.status !== 'completed') {
      try {
        await onPatchPurchaseDocument(activePurchase.id, { supplierId: supplier.id });
        toast.success(`Đã đổi nhà cung cấp: ${supplier.name}`);
      } catch {
        toast.error('Không thể đổi nhà cung cấp.');
      }
    }
  };

  const handleSaveDraft = async () => {
    if (items.length === 0 && !selectedSupplier) {
      toast.info('Chưa có thông tin để lưu.');
      return;
    }
    if (!selectedSupplier) {
      toast.error('Vui lòng chọn nhà cung cấp!');
      setSupplierModalOpen(true);
      return;
    }
    try {
      let targetPurchase = activePurchase;
      if (!targetPurchase) {
        targetPurchase = await onCreatePurchaseDocument(selectedSupplier.id);
      }
      await onPatchPurchaseDocument(targetPurchase.id, {
        supplierId: selectedSupplier.id,
        supplier: selectedSupplier,
        items,
        note,
        paidAmount: currentPaid,
        paymentMethod
      });
      toast.success(`✓ Đã lưu tạm phiếu nhập ${targetPurchase.code || targetPurchase.id}`);
      onBackToPurchaseOrdersPage();
    } catch {
      toast.error('Không thể lưu tạm phiếu nhập.');
    }
  };

  const handleComplete = async () => {
    if (items.length === 0) {
      toast.error('Vui lòng thêm ít nhất 1 mặt hàng vào phiếu nhập!');
      return;
    }
    if (!selectedSupplier) {
      toast.error('Vui lòng chọn nhà cung cấp!');
      setSupplierModalOpen(true);
      return;
    }
    try {
      let targetPurchase = activePurchase;
      if (!targetPurchase) {
        targetPurchase = await onCreatePurchaseDocument(selectedSupplier.id);
      }
      await onPatchPurchaseDocument(targetPurchase.id, {
        supplierId: selectedSupplier.id,
        supplier: selectedSupplier,
        items,
        note,
        paidAmount: currentPaid,
        paymentMethod
      });
      await onCompletePurchaseDocument(targetPurchase.id);
      toast.success(`✓ Đã hoàn tất nhập kho phiếu ${targetPurchase.code || targetPurchase.id}!`);
      onBackToPurchaseOrdersPage();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể hoàn thành phiếu nhập.');
    }
  };

  const handleDeleteDraft = async () => {
    if (!activePurchase) {
      onBackToPurchaseOrdersPage();
      return;
    }
    if (!props.onDeletePurchaseDocument) return;
    const confirmed = await confirmAction({
      title: 'Xóa phiếu nhập tạm',
      message: `Bạn có chắc chắn muốn xóa phiếu nhập tạm ${activePurchase.code || activePurchase.id}?`,
      confirmLabel: 'Xóa phiếu',
      cancelLabel: 'Hủy',
      tone: 'danger'
    });
    if (confirmed) {
      try {
        await props.onDeletePurchaseDocument(activePurchase.id);
        toast.success(`Đã xóa phiếu tạm ${activePurchase.code || activePurchase.id}`);
        onBackToPurchaseOrdersPage();
      } catch {
        toast.error('Không thể xóa phiếu nhập hàng.');
      }
    }
  };

  return (
    <div className="sales-shell flex h-screen w-screen overflow-hidden bg-[#F2F2F7] p-2.5 gap-2.5 font-sans select-none text-[13px] text-[#1C1C1E]">
      {/* PosIosSidebar giữ nguyên panel trái */}
      {!isMobile && (
        <PosIosSidebar
          activePage="purchase-entry"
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

      {/* Main Workspace (nhaphang.html) */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden gap-2.5">
        {/* 1. TOP HEADER: NÚT QUAY LẠI • TIÊU ĐỀ • TÌM NHANH HÀNG HÓA */}
        <header className="h-[52px] px-3.5 bg-white border border-black/[0.06] rounded-[18px] flex items-center justify-between gap-3 shrink-0 shadow-sm">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={onBackToPurchaseOrdersPage}
              className="ios-press flex items-center gap-1 text-[#007AFF] font-semibold text-[13px] shrink-0 cursor-pointer"
            >
              <FiArrowLeft className="w-4 h-4 stroke-[2.3]" />
              <span>Quay lại</span>
            </button>

            <div className="h-4 w-[1px] bg-black/[0.08]" />

            <div className="flex items-center gap-2 shrink-0">
              <h1 className="font-bold text-[15.5px] text-[#1C1C1E] tracking-tight">Nhập hàng</h1>
              <span className="px-2 py-0.5 rounded-full bg-[#FF9500]/[0.12] text-[#B25000] font-mono font-bold text-[11px]">
                {activePurchase?.code || activePurchase?.id || 'Phiếu mới'}
              </span>
            </div>

            {/* Ô tìm kiếm hàng hóa vào phiếu nhập (Spotlight search F3) */}
            <div className="relative flex-1 max-w-lg hidden sm:block">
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
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && suggestions[0]) {
                    e.preventDefault();
                    void addProduct(suggestions[0]);
                  }
                }}
                className="w-full h-8 pl-9 pr-8 text-[12.5px] bg-[#F2F2F7] focus:bg-white border border-transparent focus:border-[#007AFF] rounded-[9px] text-[#1C1C1E] placeholder:text-[#8E8E93] focus:outline-none transition-all shadow-sm"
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
                        <div className="text-[11px] font-mono text-[#8E8E93]">{p.code} • ĐVT: {p.unit || 'Cái'}</div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-bold text-[#007AFF] text-[12px] font-mono tabular-nums">
                          {formatCurrency(p.basePrice)} ₫
                        </div>
                        <div className="text-[10.5px] text-[#8E8E93]">
                          Tồn: {(p as unknown as { stock?: number; inventory?: number }).stock ?? (p as unknown as { stock?: number; inventory?: number }).inventory ?? 0}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
</header>

        {/* 2. VÙNG LÀM VIỆC CHÍNH (BẢNG HÀNG NHẬP TRÁI + PANEL TÍNH TIỀN PHẢI) */}
        <main className="flex-1 flex flex-col lg:flex-row min-h-0 min-w-0 overflow-y-auto lg:overflow-hidden gap-2.5">
          {/* CỘT TRÁI: BẢNG CHI TIẾT CÁC MẶT HÀNG NHẬP VÀO KHO */}
          <section className="flex-1 flex flex-col min-w-0 bg-white border border-black/[0.06] rounded-[20px] overflow-hidden shadow-sm">
            <div className="flex-1 overflow-x-auto overflow-y-auto min-h-0 relative custom-scrollbar">
              <table className="w-full border-collapse text-left table-fixed min-w-[700px]">
                <thead className="bg-[#F7F7FA] sticky top-0 z-10 border-b border-black/[0.06] text-[10.5px] font-bold uppercase tracking-wider text-[#636366]">
                  <tr>
                    <th className="py-2.5 px-3 w-10 text-center">STT</th>
                    <th className="py-2.5 px-3 w-[120px]">MÃ HÀNG</th>
                    <th className="py-2.5 px-3 min-w-[240px]">TÊN HÀNG</th>
                    <th className="py-2.5 px-2 w-16 text-center">ĐVT</th>
                    <th className="py-2.5 px-2 w-[130px] text-center">SỐ LƯỢNG</th>
                    <th className="py-2.5 px-3 w-[130px] text-right">GIÁ NHẬP</th>
                    <th className="py-2.5 px-3 w-[140px] text-right">THÀNH TIỀN</th>
                    <th className="py-2.5 pr-3 pl-1 w-10 text-center" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05] text-[13px]">
                  {items.map((item, idx) => {
                    const lineTotal = (item.quantity || 1) * (item.price || 0);
                    return (
                      <tr key={item.id} className="hover:bg-black/[0.02] transition-colors">
                        <td className="py-3 px-3 text-center num-display font-semibold text-[#8E8E93]">
                          {idx + 1}
                        </td>
                        <td className="py-3 px-3 font-mono font-bold text-[#007AFF]">
                          {item.code}
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-bold text-[#1C1C1E] text-[13px] truncate" title={item.name}>
                            {item.name}
                          </div>
                        </td>
                        <td className="py-3 px-2 text-center text-[#636366] font-medium">
                          {item.unit || 'Cái'}
                        </td>
                        <td className="py-3 px-2 text-center">
                          <div className="inline-flex items-center h-[28px] px-1 rounded-full bg-black/[0.06]">
                            <button
                              type="button"
                              onClick={() => void updateLineQty(item.id, -1)}
                              className="ios-press w-5 h-5 rounded-full bg-white shadow-sm text-[#1C1C1E] font-bold text-xs flex items-center justify-center leading-none cursor-pointer"
                            >
                              −
                            </button>
                            <input
                              type="number"
                              min={1}
                              value={item.quantity || ''}
                              onChange={(e) => void setLineQtyDirect(item.id, parseInt(e.target.value, 10) || 1)}
                              className="w-12 h-full text-center num-display font-bold text-[14px] bg-transparent text-[#1C1C1E] focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => void updateLineQty(item.id, 1)}
                              className="ios-press w-5 h-5 rounded-full bg-white shadow-sm text-[#1C1C1E] font-bold text-xs flex items-center justify-center leading-none cursor-pointer"
                            >
                              +
                            </button>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right num-display font-semibold text-[#1C1C1E]">
                          <input
                            type="text"
                            value={formatMoneyInput(item.price)}
                            onChange={(e) => void setLinePriceDirect(item.id, parseMoneyInput(e.target.value))}
                            className="w-24 text-right font-mono font-semibold text-[13px] bg-transparent border-b border-transparent hover:border-black/20 focus:border-[#007AFF] focus:outline-none"
                          />
                          <span className="text-[11px] text-[#8E8E93] ml-0.5">₫</span>
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-extrabold text-[#007AFF] tabular-nums text-[13.5px]">
                          {formatCurrency(lineTotal)} ₫
                        </td>
                        <td className="py-3 pr-3 pl-1 text-center">
                          <button
                            type="button"
                            onClick={() => void removeLine(item.id)}
                            className="ios-press w-6 h-6 rounded-full hover:bg-rose-50 text-[#8E8E93] hover:text-[#FF3B30] flex items-center justify-center cursor-pointer"
                          >
                            <FiTrash2 size={13} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {/* Trạng thái trống (Apple Clean Empty State) */}
              {items.length === 0 && (
                <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center space-y-3">
                  <div className="w-14 h-14 rounded-full bg-[#F2F2F7] flex items-center justify-center text-[#8E8E93]">
                    <FiTruck className="w-7 h-7 stroke-[1.8]" />
                  </div>
                  <div>
                    <div className="font-bold text-[14.5px] text-[#1C1C1E]">
                      Chưa có hàng trong phiếu nhập
                    </div>
                    <div className="text-[12px] text-[#8E8E93] mt-0.5">
                      Tìm hàng hóa ở ô tìm kiếm phía trên hoặc chọn mặt hàng mẫu bên dưới
                    </div>
                  </div>
                  {/* Phím tắt thêm nhanh mẫu thử */}
                  <div className="flex items-center gap-1.5 pt-1 flex-wrap justify-center">
                    {products.slice(0, 3).map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => void addProduct(p)}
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
              <span className="text-[11.5px] font-semibold text-[#8E8E93] shrink-0">Ghi chú phiếu:</span>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Nhập ghi chú giao nhận, biển số xe tải, người giao..."
                className="flex-1 h-7 px-2 text-[12px] bg-transparent border-0 text-[#1C1C1E] placeholder:text-[#8E8E93] focus:outline-none"
              />
            </div>
          </section>

          {/* CỘT PHẢI (360px): PANEL TỔNG KẾT NHẬP KHO & NHÀ CUNG CẤP */}
          <aside className="w-full lg:w-[360px] bg-white border border-black/[0.06] rounded-[20px] flex flex-col justify-between shrink-0 overflow-hidden shadow-sm">
            <div className="flex-1 overflow-y-auto p-3.5 space-y-3 custom-scrollbar">
              {/* THẺ 1: NHÀ CUNG CẤP (APPLE INSET CAPSULE) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-[#8E8E93] px-1">
                  <span>Thời gian tạo:</span>
                  <span className="num-display font-semibold text-[#1C1C1E]">
                    {activePurchase?.createdAt ? formatDateTime(activePurchase.createdAt) : '14:46 26/10/2026'}
                  </span>
                </div>

                {/* Thẻ thông tin Nhà cung cấp */}
                <div className="p-3 rounded-[15px] ipados-inset-group bg-[#F4F4F8] border border-black/[0.06] space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-[10px] bg-[#30B0C7]/15 text-[#30B0C7] font-bold text-xs flex items-center justify-center shrink-0">
                        {currentSupplier ? supplierInitial : '?'}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[#8E8E93]">
                            NHÀ CUNG CẤP
                          </span>
                          {currentSupplier?.code && (
                            <>
                              <span className="text-[#C7C7CC]">•</span>
                              <span className="font-mono text-[11px] font-bold text-[#007AFF]">
                                {currentSupplier.code}
                              </span>
                            </>
                          )}
                        </div>
                        <div className={`font-bold text-[13px] leading-snug line-clamp-2 mt-0.5 ${currentSupplier ? 'text-[#1C1C1E]' : 'text-[#8E8E93]'}`}>
                          {currentSupplier?.name || 'Chưa chọn nhà cung cấp'}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSupplierModalOpen(true)}
                      className="ios-press px-2.5 py-1 rounded-[7px] bg-white text-[11.5px] font-semibold text-[#007AFF] border border-black/[0.08] shadow-sm shrink-0 cursor-pointer"
                    >
                      {currentSupplier ? 'Đổi' : 'Chọn NCC'}
                    </button>
                  </div>

                  {currentSupplier && (
                    <div className="pt-2 border-t border-black/[0.04] flex items-center justify-between text-[11.5px]">
                      <span className="text-[#636366]">Nợ cũ nhà cung cấp:</span>
                      <span className="font-extrabold text-[#1C1C1E] tabular-nums font-mono">
                        {formatCurrency(Number(currentSupplier?.debt || 0))} ₫
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* THẺ 2: TÍNH TOÁN TIỀN HÀNG NHẬP */}
              <div className="p-3 rounded-[15px] ipados-inset-group bg-[#F4F4F8] border border-black/[0.06] space-y-2.5 text-[12.5px]">
                <div className="flex justify-between items-center">
                  <span className="text-[#636366]">Mã phiếu nhập:</span>
                  <span className="font-mono font-bold text-[#1C1C1E]">
                    {activePurchase?.code || activePurchase?.id || 'Phiếu mới'}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-[#636366]">Trạng thái:</span>
                  <span className="px-2 py-0.5 rounded-full bg-[#FF9500]/[0.12] text-[#B25000] font-bold text-[10.5px]">
                    {activePurchase?.status === 'completed' ? 'Đã nhập hàng' : 'Phiếu tạm'}
                  </span>
                </div>
                <div className="flex justify-between items-center pt-1 border-t border-black/[0.04]">
                  <span className="text-[#636366]">Tổng tiền hàng:</span>
                  <strong className="text-[#1C1C1E] text-[14px] tabular-nums font-mono">
                    {formatCurrency(total)} ₫
                  </strong>
                </div>

                {/* CẦN TRẢ NCC */}
                <div className="p-2.5 rounded-[12px] bg-white border border-[#D1D1D6] flex items-center justify-between mt-1 shadow-sm">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#1C1C1E]">
                    CẦN TRẢ NCC
                  </span>
                  <div className="text-right">
                    <span className="text-[20px] font-extrabold text-[#1C1C1E] tabular-nums font-mono">
                      {formatCurrency(total)}
                    </span>
                    <span className="text-[12px] font-bold text-[#8E8E93] ml-0.5">₫</span>
                  </div>
                </div>
              </div>

              {/* THẺ 3: THANH TOÁN & TIỀN ĐÃ TRẢ */}
              <div className="p-3 rounded-[15px] ipados-inset-group bg-[#F4F4F8] border border-black/[0.06] space-y-2.5">
                {/* Phương thức thanh toán (Segmented 3 nút Apple) */}
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#8E8E93] block mb-1.5">
                    HÌNH THỨC TRẢ TIỀN
                  </span>
                  <div className="grid grid-cols-3 gap-1 p-0.5 rounded-[9px] bg-[#E5E5EA] text-[11.5px] font-semibold">
                    <button
                      type="button"
                      onClick={() => handleSelectPayMethod('cash')}
                      className={`ios-press h-7 rounded-[7px] cursor-pointer transition ${
                        paymentMethod === 'cash'
                          ? 'bg-white text-[#1C1C1E] shadow-sm font-bold'
                          : 'text-[#636366]'
                      }`}
                    >
                      Tiền mặt
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectPayMethod('bank')}
                      className={`ios-press h-7 rounded-[7px] cursor-pointer transition ${
                        paymentMethod === 'bank'
                          ? 'bg-white text-[#1C1C1E] shadow-sm font-bold'
                          : 'text-[#636366]'
                      }`}
                    >
                      Chuyển khoản
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        handleSelectPayMethod('card');
                        setQuickPaid('ZERO');
                      }}
                      className={`ios-press h-7 rounded-[7px] cursor-pointer transition ${
                        paymentMethod === 'card'
                          ? 'bg-white text-[#1C1C1E] shadow-sm font-bold'
                          : 'text-[#636366]'
                      }`}
                    >
                      Ghi nợ
                    </button>
                  </div>
                </div>

                {/* Tiền đã trả NCC & Chip chọn nhanh */}
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-bold text-[#1C1C1E]">Đã trả NCC:</span>
                    <div className="flex items-center gap-1">
                      <input
                        type="text"
                        value={paidInputString}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) => handlePaidChange(e.target.value)}
                        className="w-32 h-8 px-2 text-right font-mono font-bold text-[14px] bg-white border border-[#D1D1D6] focus:border-[#007AFF] rounded-[7px] focus:outline-none"
                      />
                      <span className="text-[11px] text-[#8E8E93]">₫</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-1 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setQuickPaid('EXACT')}
                      className="ios-press px-2 py-0.5 rounded-[6px] bg-white border border-black/[0.08] text-[#007AFF] font-bold cursor-pointer"
                    >
                      Trả đủ
                    </button>
                    <button
                      type="button"
                      onClick={() => setQuickPaid('ZERO')}
                      className="ios-press px-2 py-0.5 rounded-[6px] bg-white border border-black/[0.08] text-[#636366] font-medium cursor-pointer"
                    >
                      Nợ 100%
                    </button>
                  </div>
                </div>

                {/* Tính số tiền nợ lại phát sinh */}
                <div className="pt-2 border-t border-black/[0.04] flex items-center justify-between text-[12px]">
                  <span className="text-[#636366]">Ghi nợ đơn này:</span>
                  <span className="font-extrabold tabular-nums font-mono text-[#D70015]">
                    {formatCurrency(newDebt)} ₫
                  </span>
                </div>
              </div>

              {errorMessage && (
                <div className="rounded-[10px] bg-rose-50 border border-rose-200 p-2.5 text-[12px] text-[#FF3B30] font-medium">
                  {errorMessage}
                </div>
              )}
            </div>

            {/* FOOTER THAO TÁC CỐ ĐỊNH CHÂN TRANG */}
            <div className="p-3 bg-white border-t border-black/[0.06] flex items-center gap-2 shrink-0">
              {props.onDeletePurchaseDocument && activePurchase?.status !== 'completed' && (
                <button
                  type="button"
                  onClick={() => void handleDeleteDraft()}
                  className="ios-press h-[40px] px-3.5 rounded-[11px] bg-rose-50 hover:bg-rose-100 text-[#FF3B30] font-semibold text-[12.5px] flex items-center gap-1.5 cursor-pointer"
                >
                  <FiTrash2 size={14} />
                  <span className="hidden sm:inline">Xóa tạm</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleSaveDraft()}
                className="ios-press h-[40px] px-4 rounded-[11px] bg-[#F2F2F7] hover:bg-[#E5E5EA] text-[#1C1C1E] font-semibold text-[13px] cursor-pointer"
              >
                Lưu tạm
              </button>
              <button
                type="button"
                disabled={isSaving || activePurchase?.status === 'completed'}
                onClick={() => void handleComplete()}
                className="ios-press flex-1 h-[40px] rounded-[11px] bg-[#007AFF] hover:bg-[#0056B3] text-white font-bold text-[13px] flex items-center justify-center gap-1.5 shadow-sm shadow-blue-500/20 cursor-pointer disabled:opacity-50"
              >
                <FiCheck className="w-4 h-4 stroke-[2.3]" />
                <span>Hoàn thành</span>
              </button>
            </div>
          </aside>
        </main>
      </div>

      {/* Modal Đổi Nhà Cung Cấp chuẩn modal đổi khách hàng */}
      <SupplierSelectModal
        isOpen={isSupplierModalOpen}
        onClose={() => setSupplierModalOpen(false)}
        suppliers={suppliers}
        selectedSupplierId={currentSupplier?.id}
        onSelectSupplier={handleSelectSupplier}
      />
    </div>
  );
}
