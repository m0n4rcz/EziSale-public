import { useState, useEffect, useMemo, memo } from 'react';
import { createPortal } from 'react-dom';
import { FiPrinter, FiEdit2, FiTrash2, FiShare2 } from 'react-icons/fi';
import { formatCurrency, formatDateTime } from '../../lib/format';
import { confirmAction } from '../../context/ConfirmContext';
import { globalToast } from '../../context/ToastContext';
import type { PurchaseReturnState, Supplier } from '../../types/sales';

export interface PurchaseReturnDetailModalProps {
  returnOrder: PurchaseReturnState | null;
  isOpen: boolean;
  onClose: () => void;
  staffName?: string;
  onPrint?: (order: PurchaseReturnState) => void;
  onDeleteDraft?: (id: string) => void | Promise<void>;
  onEditReturn?: (order: PurchaseReturnState) => void;
}

export const PurchaseReturnDetailModal = memo(function PurchaseReturnDetailModal({
  returnOrder,
  isOpen,
  onClose,
  staffName = 'Quản trị viên',
  onPrint,
  onDeleteDraft,
  onEditReturn
}: PurchaseReturnDetailModalProps) {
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
    if (!returnOrder) return {};
    return returnOrder.supplier || {
      id: returnOrder.supplierId,
      name: returnOrder.supplierName || 'Chưa xác định'
    };
  }, [returnOrder]);

  const supplierInitial = useMemo(() => {
    return (supplier.name ? supplier.name.charAt(0) : 'T').toUpperCase();
  }, [supplier.name]);

  const total = useMemo(() => {
    if (!returnOrder?.items) return 0;
    return returnOrder.items.reduce(
      (sum, item) => sum + (item.total ?? (item.price ?? 0) * (item.quantity ?? 0)),
      0
    );
  }, [returnOrder?.items]);

  if (!isOpen || !returnOrder) return null;

  const isCompleted = returnOrder.status === 'completed';

  const modalNode = (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modalPurchaseReturnTitle"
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
        {/* Header Modal */}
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
            <span className="w-8 h-8 rounded-[10px] bg-[#5856D6]/15 text-[#5856D6] flex items-center justify-center font-bold text-[11.5px]">
              THN
            </span>
            <div className="text-center leading-tight">
              <div className="flex items-center gap-2 justify-center">
                <span id="modalPurchaseReturnTitle" className="font-bold text-[15px] text-[#1C1C1E] tracking-tight">
                  {returnOrder.code ?? returnOrder.id}
                </span>
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-bold ${
                    isCompleted
                      ? 'bg-[#34C759]/[0.12] text-[#248A3D]'
                      : 'bg-[#FF9500]/[0.12] text-[#B25000]'
                  }`}
                >
                  {isCompleted ? 'Hoàn thành' : 'Phiếu tạm'}
                </span>
              </div>
              <div className="text-[11px] font-mono text-[#8E8E93]">
                {returnOrder.createdAt ? formatDateTime(returnOrder.createdAt) : ''}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => (onPrint ? onPrint(returnOrder) : window.print())}
              className="ios-press h-[32px] px-3 rounded-[9px] bg-black/[0.05] hover:bg-black/[0.1] text-[#1C1C1E] text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <FiPrinter className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">In phiếu</span>
            </button>
          </div>
        </header>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 custom-scrollbar text-[13px]">
          {/* Card NCC & Đơn nhập gốc */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3.5 rounded-[16px] bg-[#F4F4F8] border border-black/[0.06] flex items-center justify-between">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-[10px] bg-purple-500/15 text-[#5856D6] font-bold text-xs flex items-center justify-center shrink-0">
                  {supplierInitial}
                </div>
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#8E8E93]">
                    ĐỐI TÁC TRẢ HÀNG
                  </div>
                  <div className="font-bold text-[#1C1C1E] text-[13.5px] truncate">
                    {supplier.name}
                  </div>
                  {supplier.phone && (
                    <div className="text-[11px] font-mono text-[#636366]">
                      {supplier.phone}
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="p-3.5 rounded-[16px] bg-[#F4F4F8] border border-black/[0.06] flex flex-col justify-center space-y-1">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#8E8E93]">
                ĐƠN NHẬP GỐC
              </div>
              <div className="font-mono font-bold text-[#007AFF] text-[13.5px]">
                {returnOrder.purchaseDocumentId || 'Trả hàng tự do'}
              </div>
              <div className="text-[11px] text-[#636366]">
                Hình thức: {returnOrder.paymentMethod === 'debt' ? 'Trừ công nợ' : returnOrder.paymentMethod === 'bank' ? 'Chuyển khoản' : 'Tiền mặt'}
              </div>
            </div>
          </div>

          {/* Bảng hàng trả lại */}
          <div className="rounded-[16px] border border-black/[0.06] overflow-hidden bg-white">
            <table className="w-full border-collapse text-left text-[12.5px]">
              <thead className="bg-[#F7F7FA] text-[10.5px] font-bold uppercase tracking-wider text-[#636366] border-b border-black/[0.06]">
                <tr>
                  <th className="py-2.5 pl-4 pr-2 w-10 text-center">STT</th>
                  <th className="py-2.5 px-3 w-[120px]">MÃ HÀNG</th>
                  <th className="py-2.5 px-3 min-w-[200px]">TÊN HÀNG TRẢ</th>
                  <th className="py-2.5 px-2 w-16 text-center">ĐVT</th>
                  <th className="py-2.5 px-2 w-[100px] text-center">SỐ LƯỢNG</th>
                  <th className="py-2.5 px-3 w-[120px] text-right">GIÁ TRẢ</th>
                  <th className="py-2.5 pr-4 pl-3 w-[130px] text-right">THÀNH TIỀN</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.05]">
                {(returnOrder.items ?? []).map((item, idx) => {
                  const lineTotal = (item.quantity ?? 0) * (item.price ?? 0);
                  return (
                    <tr key={item.id ?? idx}>
                      <td className="py-2.5 pl-4 pr-2 text-center text-[#8E8E93] font-semibold">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-3 font-mono font-bold text-[#5856D6]">
                        {item.code || `SP000${idx + 1}`}
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-[#1C1C1E]">
                        {item.name}
                      </td>
                      <td className="py-2.5 px-2 text-center text-[#636366]">
                        {item.unit || 'Cái'}
                      </td>
                      <td className="py-2.5 px-2 text-center font-bold font-mono text-[13px] text-purple-700">
                        {item.quantity ?? 0}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-[#636366]">
                        {formatCurrency(item.price ?? 0)} ₫
                      </td>
                      <td className="py-2.5 pr-4 pl-3 text-right font-mono font-extrabold text-[#1C1C1E]">
                        {formatCurrency(lineTotal)} ₫
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Tổng tiền và ghi chú */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
            <div className="p-3.5 rounded-[16px] bg-[#F4F4F8] border border-black/[0.06] space-y-1">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#8E8E93]">
                GHI CHÚ PHIẾU TRẢ
              </div>
              <div className="text-[12.5px] text-[#1C1C1E] italic">
                {returnOrder.note || 'Không có ghi chú'}
              </div>
            </div>

            <div className="p-3.5 rounded-[16px] bg-[#F4F4F8] border border-black/[0.06] space-y-2">
              <div className="flex justify-between items-center text-[12px]">
                <span className="text-[#636366]">Tổng tiền hàng trả:</span>
                <span className="font-mono font-bold text-[#1C1C1E]">
                  {formatCurrency(total)} ₫
                </span>
              </div>
              <div className="p-2.5 rounded-[12px] bg-[#5856D6]/[0.08] border border-[#5856D6]/20 flex justify-between items-center">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#5856D6]">
                  GIÁ TRỊ HOÀN TRẢ
                </span>
                <span className="tabular-nums font-mono text-[18px] font-extrabold text-[#5856D6]">
                  {formatCurrency(total)} ₫
                </span>
              </div>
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
                    title: 'Xóa phiếu trả hàng',
                    message: `Bạn có chắc chắn muốn xóa phiếu trả hàng ${returnOrder.code ?? returnOrder.id}?`,
                    confirmLabel: 'Xóa',
                    cancelLabel: 'Hủy',
                    tone: 'danger'
                  });
                  if (confirmed) {
                    await onDeleteDraft(returnOrder.id);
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
                const code = String(returnOrder.code ?? returnOrder.id);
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
            {onEditReturn && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEditReturn(returnOrder);
                }}
                className="ios-press h-[34px] px-4 rounded-[10px] bg-[#5856D6] hover:bg-[#4845B8] text-white font-bold text-[12.5px] flex items-center gap-1.5 shadow-md shadow-purple-500/25 cursor-pointer"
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
