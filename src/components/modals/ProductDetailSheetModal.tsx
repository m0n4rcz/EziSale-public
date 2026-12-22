import React, { useState, useEffect, useMemo, memo } from 'react';
import {
  FiEdit2,
  FiPrinter,
  FiInfo,
  FiBox,
  FiPackage,
  FiCheck,
  FiX
} from 'react-icons/fi';
import { formatCurrency } from '../../lib/format';
import type { Product } from '../../types/sales';

export type ProductDetailSheetModalProps = {
  product: Product | null;
  isOpen: boolean;
  onClose: () => void;
  onUpdateProduct?: (id: string, payload: Partial<Product>) => void | Promise<void>;
  onSellProduct?: (product: Product) => void;
  onPrintBarcode?: (product: Product) => void;
  isSubmitting?: boolean;
};

export const ProductDetailSheetModal = memo(function ProductDetailSheetModal(props: ProductDetailSheetModalProps) {
  const {
    product,
    isOpen,
    onClose,
    onUpdateProduct,
    onSellProduct,
    onPrintBarcode,
    isSubmitting = false
  } = props;

  const [activeTab, setActiveTab] = useState<'info' | 'stock'>('info');
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState<Partial<Product>>({});
  const [errorMsg, setErrorMsg] = useState('');

  // Reset internal state when product changes or modal opens
  useEffect(() => {
    if (product && isOpen) {
      setDraft(product);
      setIsEditing(false);
      setActiveTab('info');
      setErrorMsg('');
    }
  }, [product?.id, isOpen]);

  // Handle ESC key to close modal
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Calculated values memoized
  const stockValue = useMemo(() => {
    if (!product) return 0;
    const cost = product.averageCost ?? 0;
    const qty = product.stockOnHand ?? 0;
    return Math.round(cost * qty);
  }, [product?.averageCost, product?.stockOnHand]);

  if (!isOpen || !product) return null;

  const handleSaveEdit = async () => {
    if (!onUpdateProduct) return;
    try {
      setErrorMsg('');
      const cleanDraft = { ...draft };
      delete cleanDraft.stockOnHand;
      await onUpdateProduct(product.id, cleanDraft);
      setIsEditing(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể lưu hàng hóa.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="productDetailModalTitle"
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 md:p-6 bg-black/55 select-none animate-in fade-in duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="ipados-sheet w-full max-w-3xl h-[82vh] max-h-[740px] rounded-[24px] sm:rounded-[28px] shadow-2xl bg-[#F2F2F7] border border-black/[0.08] overflow-hidden flex flex-col animate-sheet-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* ==================== 1. TOP HEADER ==================== */}
        <header className="h-[60px] px-4 sm:px-5 bg-white border-b border-black/[0.08] flex items-center justify-between shrink-0 gap-2">
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            title="Đóng chi tiết hàng hóa"
            className="ios-press w-8 h-8 rounded-full bg-[#767680]/[0.1] hover:bg-[#767680]/[0.18] text-[#1C1C1E] flex items-center justify-center font-bold text-sm cursor-pointer shrink-0"
          >
            ✕
          </button>

          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-[10px] bg-[#007AFF]/[0.12] text-[#007AFF] flex items-center justify-center font-bold text-sm shrink-0">
              <FiPackage size={17} />
            </span>
            <div className="text-center leading-tight min-w-0">
              <div
                id="productDetailModalTitle"
                className="font-bold text-[16px] text-[#1C1C1E] tracking-tight truncate max-w-xs sm:max-w-md"
              >
                {product.name}
              </div>
              <div className="text-[11.5px] font-mono font-semibold text-[#007AFF] truncate">
                Mã: {product.code}
              </div>
            </div>
          </div>

          {!isEditing && onUpdateProduct ? (
            <button
              type="button"
              onClick={() => {
                setDraft(product);
                setIsEditing(true);
                setActiveTab('info');
              }}
              aria-label="Chỉnh sửa"
              title="Chỉnh sửa hàng hóa"
              className="ios-press h-[34px] px-3.5 rounded-full font-bold text-[12.5px] flex items-center gap-1.5 shadow-sm transition cursor-pointer shrink-0 bg-[#007AFF] hover:bg-[#0056B3] text-white shadow-blue-500/20"
            >
              <FiEdit2 className="w-3.5 h-3.5" />
              <span>Chỉnh sửa</span>
            </button>
          ) : (
            <div className="w-8" />
          )}
        </header>

        {/* ==================== 2. SEGMENTED CONTROL ==================== */}
        <div className="px-5 pt-3 pb-1 shrink-0 bg-[#F9F9FB] border-b border-black/[0.05]">
          <div className="p-1 rounded-[12px] bg-[#767680]/[0.1] grid grid-cols-2 gap-1 text-[12.5px] font-semibold max-w-xs mx-auto">
            <button
              type="button"
              onClick={() => setActiveTab('info')}
              aria-label="Thông tin"
              className={`ios-press py-1.5 rounded-[9px] flex items-center justify-center gap-1.5 transition cursor-pointer ${
                activeTab === 'info'
                  ? 'bg-white text-[#007AFF] font-bold shadow-sm'
                  : 'text-[#636366] hover:text-[#1C1C1E]'
              }`}
            >
              <FiInfo className="w-4 h-4" />
              <span>Thông tin</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('stock')}
              aria-label="Tồn kho"
              className={`ios-press py-1.5 rounded-[9px] flex items-center justify-center gap-1.5 transition cursor-pointer ${
                activeTab === 'stock'
                  ? 'bg-white text-[#007AFF] font-bold shadow-sm'
                  : 'text-[#636366] hover:text-[#1C1C1E]'
              }`}
            >
              <FiBox className="w-4 h-4" />
              <span>Tồn kho (1 kho)</span>
            </button>
          </div>
        </div>

        {/* ==================== 3. MODAL CONTENT BODY ==================== */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 min-h-0 text-[13.5px] bg-[#F2F2F7] custom-scrollbar">
          {errorMsg && (
            <div className="p-3 rounded-[12px] bg-rose-50 border border-rose-200 text-[#FF3B30] text-xs font-semibold">
              {errorMsg}
            </div>
          )}

          {activeTab === 'info' ? (
            <div className="space-y-4 animate-in fade-in duration-100">
              {isEditing ? (
                /* EDITING MODE FORM */
                <div className="p-4 rounded-[20px] ipados-inset-group bg-white border border-black/[0.06] shadow-sm space-y-3.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#8E8E93] pb-1 border-b border-black/[0.05]">
                    CHỈNH SỬA THÔNG TIN HÀNG HÓA
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="block space-y-1">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#636366]">Mã hàng</span>
                      <input
                        type="text"
                        value={draft.code ?? ''}
                        onChange={(e) => setDraft((prev) => ({ ...prev, code: e.target.value }))}
                        className="w-full h-9 px-3 rounded-[10px] border border-black/[0.12] bg-[#F9F9FB] text-[13px] font-mono font-bold text-[#1C1C1E] focus:outline-none focus:border-[#007AFF]"
                      />
                    </label>

                    <label className="block space-y-1">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#636366]">Tên hàng</span>
                      <input
                        type="text"
                        value={draft.name ?? ''}
                        onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
                        className="w-full h-9 px-3 rounded-[10px] border border-black/[0.12] bg-[#F9F9FB] text-[13px] font-bold text-[#1C1C1E] focus:outline-none focus:border-[#007AFF]"
                      />
                    </label>

                    <label className="block space-y-1">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#636366]">Nhóm hàng</span>
                      <input
                        type="text"
                        value={draft.category ?? ''}
                        onChange={(e) => setDraft((prev) => ({ ...prev, category: e.target.value }))}
                        className="w-full h-9 px-3 rounded-[10px] border border-black/[0.12] bg-[#F9F9FB] text-[13px] text-[#1C1C1E] focus:outline-none focus:border-[#007AFF]"
                      />
                    </label>

                    <label className="block space-y-1">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#636366]">Đơn vị tính</span>
                      <input
                        type="text"
                        value={draft.unit ?? ''}
                        onChange={(e) => setDraft((prev) => ({ ...prev, unit: e.target.value }))}
                        className="w-full h-9 px-3 rounded-[10px] border border-black/[0.12] bg-[#F9F9FB] text-[13px] text-[#1C1C1E] focus:outline-none focus:border-[#007AFF]"
                      />
                    </label>

                    <label className="block space-y-1">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#636366]">Giá bán</span>
                      <input
                        type="number"
                        value={draft.basePrice ?? 0}
                        onChange={(e) => setDraft((prev) => ({ ...prev, basePrice: Number(e.target.value) }))}
                        className="w-full h-9 px-3 rounded-[10px] border border-black/[0.12] bg-[#F9F9FB] text-[13px] font-bold text-[#007AFF] tabular-nums focus:outline-none focus:border-[#007AFF]"
                      />
                    </label>

                    <label className="block space-y-1">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#636366]">Mã vạch (Barcode)</span>
                      <input
                        type="text"
                        value={draft.barcode ?? ''}
                        onChange={(e) => setDraft((prev) => ({ ...prev, barcode: e.target.value }))}
                        className="w-full h-9 px-3 rounded-[10px] border border-black/[0.12] bg-[#F9F9FB] text-[13px] font-mono text-[#1C1C1E] focus:outline-none focus:border-[#007AFF]"
                      />
                    </label>
                  </div>


                </div>
              ) : (
                /* VIEW MODE: 2 BOXES */
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {/* Box Trái: Thuộc tính hàng hóa */}
                  <div className="p-4 rounded-[20px] ipados-inset-group bg-white border border-black/[0.06] shadow-sm space-y-2.5">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[#8E8E93] pb-1 border-b border-black/[0.05]">
                      THÔNG TIN HÀNG HÓA
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-[#636366]">Tên hàng:</span>
                      <strong className="text-[#1C1C1E] font-bold text-right max-w-[200px] truncate" title={product.name}>
                        {product.name}
                      </strong>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-[#636366]">Mã hàng:</span>
                      <span className="px-2 py-0.5 rounded-[6px] bg-[#007AFF]/[0.08] font-mono font-bold text-[#007AFF] text-[12px]">
                        {product.code}
                      </span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-[#636366]">Nhóm hàng:</span>
                      <span className="text-[#1C1C1E] font-medium">
                        {product.category || 'Chưa phân loại'}
                      </span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-[#636366]">Đơn vị tính:</span>
                      <span className="px-2 py-0.5 rounded-[6px] bg-black/[0.05] text-[#1C1C1E] font-bold text-[12px]">
                        {product.unit || 'cái'}
                      </span>
                    </div>
                    {product.barcode && (
                      <div className="flex justify-between items-center pt-1 border-t border-black/[0.04]">
                        <span className="text-[#636366]">Mã vạch:</span>
                        <span className="font-mono text-[#1C1C1E] text-[12px] font-semibold">
                          {product.barcode}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Box Phải: Giá bán, Giá vốn & Định mức */}
                  <div className="p-4 rounded-[20px] ipados-inset-group bg-white border border-black/[0.06] shadow-sm space-y-2.5">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[#8E8E93] pb-1 border-b border-black/[0.05]">
                      GIÁ BÁN & GIÁ VỐN
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-[#636366]">Giá bán hiện tại:</span>
                      <strong className="text-[#007AFF] font-extrabold text-[15px] tabular-nums">
                        {formatCurrency(product.basePrice)}
                      </strong>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-[#636366]">Tồn kho khả dụng:</span>
                      <span className="px-2 py-0.5 rounded-[6px] bg-black/[0.05] font-extrabold text-[#1C1C1E] tabular-nums">
                        {product.stockOnHand}
                      </span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-[#636366]">Giá vốn TB:</span>
                      <span className="tabular-nums font-semibold text-[#1C1C1E]">
                        {formatCurrency(product.averageCost ?? 0)}
                      </span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-[#636366]">Tổng giá trị kho:</span>
                      <span className="tabular-nums font-semibold text-[#1C1C1E]">
                        {formatCurrency(stockValue)}
                      </span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-[#636366]">Định mức (Tối thiểu - Tối đa):</span>
                      <span className="tabular-nums font-medium text-[#8E8E93]">
                        {product.minStock ?? 0} - {product.maxStock ?? 0}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Khối Ghi chú hàng hóa */}
              <div className="p-4 rounded-[20px] ipados-inset-group bg-white border border-black/[0.06] shadow-sm">
                <label className="text-[11px] font-bold uppercase tracking-wider text-[#8E8E93] block mb-1">
                  GHI CHÚ HÀNG HÓA
                </label>
                <div className="text-[#8E8E93] italic text-[13px] py-1">
                  Chưa có ghi chú cho hàng hóa này.
                </div>
              </div>
            </div>
          ) : (
            /* TAB 2: TỒN KHO CHI NHÁNH */
            <div className="space-y-3 animate-in fade-in duration-100">
              <div className="rounded-[20px] ipados-inset-group bg-white overflow-hidden border border-black/[0.06] shadow-sm">
                <table className="w-full border-collapse text-left text-[13px]">
                  <thead className="bg-[#EBEBF0] text-[11px] font-bold uppercase tracking-wider text-[#636366] border-b border-black/[0.06]">
                    <tr>
                      <th className="py-3 px-4">Kho</th>
                      <th className="py-3 px-3">Mã hàng</th>
                      <th className="py-3 px-3 min-w-[200px]">Tên hàng</th>
                      <th className="py-3 pr-4 pl-3 text-right">Tồn hiện tại</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.05] bg-white">
                    <tr className="hover:bg-blue-50/30 transition-colors">
                      <td className="py-3 px-4 font-bold text-[#1C1C1E]">
                        <div className="flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-[#34C759]"></span>
                          <span>Kho tổng</span>
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <span className="font-mono font-semibold text-[#007AFF]">
                          {product.code}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-semibold text-[#1C1C1E]">
                        {product.name}
                      </td>
                      <td className="py-3 pr-4 pl-3 text-right tabular-nums font-extrabold text-[#1C1C1E] text-[14px]">
                        {product.stockOnHand}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div className="text-[12px] text-[#8E8E93] text-center pt-1">
                Hệ thống tự động đồng bộ tồn kho thực tế theo thời gian thực
              </div>
            </div>
          )}
        </div>

        {/* ==================== 4. FOOTER SHEET ==================== */}
        <footer className="h-[60px] px-5 bg-white border-t border-black/[0.08] flex items-center justify-between shrink-0 gap-2">
          {isEditing ? (
            <>
              <div />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsEditing(false);
                    setDraft(product);
                    setErrorMsg('');
                  }}
                  className="ios-press px-4 py-2 rounded-[12px] bg-[#767680]/[0.1] hover:bg-[#767680]/[0.18] text-[13px] font-semibold text-[#1C1C1E] cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={isSubmitting || !String(draft.name ?? '').trim()}
                  onClick={handleSaveEdit}
                  className="ios-press px-5 py-2 rounded-[12px] bg-[#007AFF] hover:bg-[#0056B3] text-white text-[13px] font-bold shadow-sm shadow-blue-500/20 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <span>{isSubmitting ? 'Đang lưu...' : 'Lưu'}</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <div>
                {onPrintBarcode && (
                  <button
                    type="button"
                    onClick={() => onPrintBarcode(product)}
                    className="ios-press px-4 py-2 rounded-[12px] bg-white border border-black/[0.08] hover:bg-black/[0.03] text-[13px] font-semibold text-[#1C1C1E] shadow-sm flex items-center gap-1.5 cursor-pointer"
                  >
                    <FiPrinter className="w-3.5 h-3.5 text-[#636366]" />
                    <span>In mã vạch</span>
                  </button>
                )}
              </div>


            </>
          )}
        </footer>
      </div>
    </div>
  );
});
