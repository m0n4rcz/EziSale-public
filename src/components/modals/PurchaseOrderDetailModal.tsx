import { useState, useEffect, useMemo, memo } from 'react';
import { createPortal } from 'react-dom';
import { FiPrinter, FiEdit2, FiTrash2, FiShare2, FiCheck, FiRotateCcw } from 'react-icons/fi';
import { formatCurrency, formatDateTime } from '../../lib/format';
import { confirmAction } from '../../context/ConfirmContext';
import { globalToast } from '../../context/ToastContext';
import type { PurchaseDocumentState, Supplier } from '../../types/sales';

export interface PurchaseOrderDetailModalProps {
  order: PurchaseDocumentState | null;
  isOpen: boolean;
  onClose: () => void;
  staffName?: string;
  onPrint?: (order: PurchaseDocumentState) => void;
  onDeleteDraft?: (id: string) => void | Promise<void>;
  onCompleteOrder?: (id: string) => void | Promise<void>;
  onUpdateNote?: (id: string, note: string) => void | Promise<void>;
  onEditOrder?: (order: PurchaseDocumentState) => void;
  onReturnOrder?: (order: PurchaseDocumentState) => void;
}

export const PurchaseOrderDetailModal = memo(function PurchaseOrderDetailModal({
  order,
  isOpen,
  onClose,
  staffName = 'Quản trị viên',
  onPrint,
  onDeleteDraft,
  onCompleteOrder,
  onUpdateNote,
  onEditOrder,
  onReturnOrder
}: PurchaseOrderDetailModalProps) {
  const [note, setNote] = useState('');
  const [isSavingNote, setIsSavingNote] = useState(false);

  useEffect(() => {
    if (order && isOpen) {
      setNote(order.note ?? '');
    }
  }, [order?.id, isOpen]);

  // Handle ESC key to close modal smoothly
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const supplier = useMemo<Partial<Supplier>>(() => {
    return order?.supplier ?? {};
  }, [order?.supplier]);

  const supplierInitial = useMemo(() => {
    return (supplier.name ? supplier.name.charAt(0) : 'N').toUpperCase();
  }, [supplier.name]);

  const subTotal = useMemo(() => {
    if (!order?.items) return 0;
    return order.items.reduce((sum, item) => sum + (item.price ?? 0) * (item.quantity ?? 1), 0);
  }, [order?.items]);

  const total = useMemo(() => order?.total ?? subTotal, [order?.total, subTotal]);
  const isCompleted = order?.status === 'completed';
  const paid = useMemo(() => order?.paidAmount ?? (isCompleted ? total : 0), [order?.paidAmount, isCompleted, total]);
  const debtRemaining = useMemo(() => Math.max(0, total - paid), [total, paid]);

  if (!isOpen || !order) return null;

  const handleSaveNote = async () => {
    if (!onUpdateNote) return;
    setIsSavingNote(true);
    try {
      await onUpdateNote(order.id, note);
    } finally {
      setIsSavingNote(false);
    }
  };

  const handlePrint = () => {
    if (onPrint) {
      onPrint(order);
    } else {
      window.print();
    }
  };

  const modalNode = (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modalPurchaseOrderTitle"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/40 select-none animate-in fade-in duration-100"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="ipados-sheet transform-gpu will-change-transform w-full max-w-4xl rounded-[24px] sm:rounded-[28px] overflow-hidden flex flex-col bg-white border border-black/10 max-h-[82vh] animate-sheet-in"
        style={{ contain: 'paint' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Modal chuẩn ncc+modal.html */}
        <header className="h-[56px] px-5 bg-white border-b border-black/[0.06] flex items-center justify-between shrink-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            title="Đóng"
            className="ios-press w-7 h-7 rounded-full bg-[#767680]/[0.1] hover:bg-[#767680]/[0.18] text-[#1C1C1E] flex items-center justify-center font-bold text-xs shrink-0 cursor-pointer"
          >
            ✕
          </button>

          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-[10px] bg-[#FF9500]/15 text-[#B25000] flex items-center justify-center font-bold text-[11.5px]">
              PN
            </span>
            <div className="text-center leading-tight">
              <div className="flex items-center gap-2 justify-center">
                <span id="modalPurchaseOrderTitle" className="font-bold text-[15px] text-[#1C1C1E] tracking-tight">
                  {order.code ?? order.id}
                </span>
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-bold ${
                    isCompleted
                      ? 'bg-[#34C759]/[0.12] text-[#248A3D]'
                      : 'bg-[#FF9500]/[0.12] text-[#B25000]'
                  }`}
                >
                  {isCompleted ? 'Đã nhập hàng' : 'Phiếu tạm'}
                </span>
              </div>
              <div className="text-[11px] font-mono text-[#8E8E93]">
                {order.createdAt ? formatDateTime(order.createdAt) : ''}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="ios-press h-[32px] px-3 rounded-[9px] bg-white border border-black/[0.08] text-[#1C1C1E] font-semibold text-[12px] flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              <FiPrinter className="w-3.5 h-3.5 text-[#636366]" />
              <span>In</span>
            </button>

            {!isCompleted && onCompleteOrder && (
              <button
                type="button"
                onClick={() => onCompleteOrder(order.id)}
                className="ios-press h-[32px] px-3.5 rounded-[9px] bg-[#007AFF] hover:bg-[#0056B3] text-white font-bold text-[12px] flex items-center gap-1.5 shadow-sm shadow-blue-500/20 cursor-pointer"
              >
                <FiCheck className="w-3.5 h-3.5" />
                <span>Hoàn thành</span>
              </button>
            )}
          </div>
        </header>

        {/* Nội dung chi tiết chuẩn ncc+modal.html */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 min-h-0 text-[13px] custom-scrollbar">
          {/* Box Đối tác & Nhân viên (Hero Card) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="p-3.5 rounded-[18px] ipados-inset-group flex items-start gap-3 bg-[#F9F9FB] border border-black/[0.06]">
              <div className="w-10 h-10 rounded-[12px] bg-gradient-to-tr from-blue-500 to-indigo-600 text-white font-bold text-sm flex items-center justify-center shrink-0">
                {supplierInitial}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#8E8E93]">
                    NHÀ CUNG CẤP
                  </span>
                  <span className="text-[#C7C7CC]">•</span>
                  <span className="font-mono text-[11px] font-bold text-[#007AFF]">
                    {supplier.code ?? 'NCC'}
                  </span>
                </div>
                <div className="font-bold text-[14px] text-[#1C1C1E] mt-0.5 truncate">
                  {supplier.name ?? 'Chưa xác định'}
                </div>
                <div className="text-[11.5px] text-[#636366] mt-0.5">
                  Điện thoại: <strong>{supplier.phone || '—'}</strong>
                </div>
              </div>
            </div>

            <div className="p-3.5 rounded-[18px] ipados-inset-group flex flex-col justify-center text-[12px] bg-[#F9F9FB] border border-black/[0.06] space-y-2">
              <div className="flex justify-between items-center">
                <span className="text-[#8E8E93] text-[11px] font-medium">Người tạo:</span>
                <span className="font-semibold text-[#1C1C1E] text-[12.5px]">{staffName}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-[#8E8E93] text-[11px] font-medium">Chi nhánh:</span>
                <span className="font-semibold text-[#1C1C1E] text-[12.5px]">Cơ sở chính</span>
              </div>
            </div>
          </div>

          {/* Bảng danh sách mặt hàng */}
          <div className="rounded-[18px] ipados-inset-group overflow-hidden border border-black/[0.06] bg-[#F9F9FB]">
            <div className="px-4 py-2 bg-black/[0.02] border-b border-black/[0.05] flex items-center justify-between text-[11px]">
              <span className="font-bold uppercase tracking-wider text-[#8E8E93]">
                DANH SÁCH MẶT HÀNG ({order.items.length} SẢN PHẨM)
              </span>
              <span className="text-[#8E8E93]">ĐVT: theo quy cách</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-[13px] min-w-[650px]">
                <thead className="bg-[#EBEBF0] text-[10.5px] font-bold uppercase tracking-wider text-[#636366] border-b border-black/[0.06]">
                  <tr>
                    <th className="py-2.5 px-4 w-10 text-center">#</th>
                    <th className="py-2.5 px-3 min-w-[220px]">TÊN HÀNG & MÃ SKU</th>
                    <th className="py-2.5 px-3 w-20 text-center">SL</th>
                    <th className="py-2.5 px-3 w-28 text-right">ĐƠN GIÁ</th>
                    <th className="py-2.5 px-3 w-24 text-right">GIẢM GIÁ</th>
                    <th className="py-2.5 px-3 w-28 text-right">GIÁ NHẬP</th>
                    <th className="py-2.5 pr-4 pl-3 w-32 text-right">THÀNH TIỀN</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05] bg-white text-[12.5px]">
                  {order.items.map((item, idx) => {
                    const price = item.price ?? 0;
                    const qty = item.quantity ?? 1;
                    const discount = item.discountValue ?? 0;
                    const cost = price - discount;
                    const lineTotal = item.total ?? cost * qty;

                    return (
                      <tr key={item.id ?? idx} className="hover:bg-blue-50/30 transition-colors">
                        <td className="py-2.5 px-4 text-center tabular-nums font-semibold text-[#8E8E93]">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-bold text-[#1C1C1E] text-[13px]">
                            {item.name}
                          </div>
                          <div className="inline-flex items-center px-1.5 py-0.5 rounded-[4px] bg-black/[0.04] font-mono text-[10.5px] font-semibold text-[#007AFF] mt-0.5">
                            {item.code || item.productId || `SP000${idx + 1}`}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-center font-bold tabular-nums">
                          {qty}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#636366]">
                          {formatCurrency(price)} ₫
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#8E8E93]">
                          {formatCurrency(discount)} ₫
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#1C1C1E]">
                          {formatCurrency(cost)} ₫
                        </td>
                        <td className="py-2.5 pr-4 pl-3 text-right font-mono tabular-nums font-extrabold text-[#1C1C1E] text-[13px]">
                          {formatCurrency(lineTotal)} ₫
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* 2 Cột Ghi chú & Tính toán thanh toán */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
            <div className="md:col-span-7 p-3.5 rounded-[18px] ipados-inset-group flex flex-col justify-between bg-[#F9F9FB] border border-black/[0.06]">
              <div>
                <label className="text-[10.5px] font-bold uppercase tracking-wider text-[#8E8E93] block mb-1">
                  GHI CHÚ HÓA ĐƠN
                </label>
                <textarea
                  rows={3}
                  placeholder="Nhập ghi chú giao nhận, hướng dẫn bốc dỡ..."
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="w-full bg-transparent text-[12.5px] text-[#1C1C1E] focus:outline-none resize-none placeholder:text-[#8E8E93]"
                />
              </div>
              <div className="text-[11px] text-[#8E8E93] pt-2 border-t border-black/[0.04] flex items-center justify-between">
                <span>
                  Lần cập nhật: <strong className="tabular-nums font-mono">{order.completedAt ? formatDateTime(order.completedAt) : (order.createdAt ? formatDateTime(order.createdAt) : '--')}</strong>
                </span>
                {onUpdateNote && (
                  <button
                    type="button"
                    disabled={isSavingNote}
                    onClick={handleSaveNote}
                    className="font-medium text-[#007AFF] hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <span>💾 Lưu ghi chú</span>
                  </button>
                )}
              </div>
            </div>

            <div className="md:col-span-5 p-3.5 rounded-[18px] ipados-inset-group space-y-2 bg-[#F9F9FB] border border-black/[0.06]">
              <div className="flex justify-between items-center text-[12px]">
                <span className="text-[#636366]">Tổng tiền hàng ({order.items.length} món):</span>
                <span className="tabular-nums font-mono font-semibold text-[#1C1C1E]">
                  {formatCurrency(subTotal)} ₫
                </span>
              </div>
              <div className="flex justify-between items-center text-[12px]">
                <span className="text-[#636366]">Giảm giá hóa đơn:</span>
                <span className="tabular-nums font-mono font-semibold text-[#8E8E93]">0 ₫</span>
              </div>
              <div className="p-2.5 rounded-[12px] bg-[#007AFF]/[0.08] border border-[#007AFF]/20 flex justify-between items-center">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#007AFF]">
                  CẦN TRẢ NCC
                </span>
                <span className="tabular-nums font-mono text-[18px] font-extrabold text-[#007AFF]">
                  {formatCurrency(total)} ₫
                </span>
              </div>
              <div className="flex justify-between items-center text-[12px] pt-1">
                <span className="text-[#636366]">Đã thanh toán:</span>
                <span className="tabular-nums font-mono font-bold text-[#34C759]">
                  {formatCurrency(paid)} ₫
                </span>
              </div>
              {debtRemaining > 0 && (
                <div className="flex justify-between items-center text-[12px]">
                  <span className="text-[#636366]">Còn nợ:</span>
                  <span className="tabular-nums font-mono font-bold text-[#B25000]">
                    {formatCurrency(debtRemaining)} ₫
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer Action */}
        <footer className="h-[56px] px-5 bg-white border-t border-black/[0.06] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-1.5">
            {onDeleteDraft && (
              <button
                type="button"
                onClick={async () => {
                  const confirmed = await confirmAction({
                    title: 'Xóa đơn nhập hàng',
                    message: `Bạn có chắc chắn muốn xóa đơn nhập hàng ${order.code ?? order.id}?`,
                    confirmLabel: 'Xóa',
                    cancelLabel: 'Hủy',
                    tone: 'danger'
                  });
                  if (confirmed) {
                    await onDeleteDraft(order.id);
                    onClose();
                  }
                }}
                className="ios-press h-[34px] px-3.5 rounded-[10px] bg-rose-50 hover:bg-rose-100 text-[#FF3B30] font-semibold text-[12.5px] flex items-center gap-1.5 cursor-pointer"
              >
                <FiTrash2 className="w-3.5 h-3.5" />
                <span>Xóa</span>
              </button>
            )}
            <button
              type="button"
              onClick={async () => {
                const code = String(order.code ?? order.id);
                try {
                  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                    await navigator.clipboard.writeText(code);
                  }
                } catch {
                  // ignore clipboard permission error
                }
                globalToast.success(`Đã sao chép mã ${code} vào clipboard!`);
              }}
              className="ios-press h-[34px] px-3 rounded-[10px] bg-black/[0.04] text-[#1C1C1E] font-semibold text-[12px] flex items-center gap-1.5 cursor-pointer"
            >
              <FiShare2 className="w-3.5 h-3.5 text-[#636366]" />
              <span>Sao chép</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            {onReturnOrder && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onReturnOrder(order);
                }}
                className="ios-press h-[34px] px-3.5 rounded-[10px] bg-amber-50 hover:bg-amber-100 text-[#B25000] font-bold text-[12.5px] flex items-center gap-1.5 border border-amber-200/60 cursor-pointer"
              >
                <FiRotateCcw className="w-3.5 h-3.5" />
                <span>+Trả hàng</span>
              </button>
            )}
            {onEditOrder && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEditOrder(order);
                }}
                className="ios-press h-[34px] px-4 rounded-[10px] bg-[#007AFF] hover:bg-[#0056B3] text-white font-bold text-[12.5px] flex items-center gap-1.5 shadow-md shadow-blue-500/25 cursor-pointer"
              >
                <FiEdit2 className="w-3.5 h-3.5" />
                <span>Chỉnh sửa</span>
              </button>
            )}
          </div>
        </footer>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
});
