import React, { useEffect, useMemo } from 'react';
import {
  FiPrinter,
  FiEdit2,
  FiTrash2
} from 'react-icons/fi';
import { formatCurrency, formatDateTime } from '../../lib/format';
import type { OrderReturnRow } from '../../pages/OrderReturnsPage';

export type ReturnDetailSheetModalProps = {
  returnDoc: OrderReturnRow | null;
  onClose: () => void;
  onPrint?: (id: string) => void | Promise<void>;
  onOpenEdit?: (doc: OrderReturnRow) => void | boolean | Promise<boolean | void>;
  onDelete?: (doc: OrderReturnRow) => void | Promise<void>;
  onOpenViewTab?: (doc: OrderReturnRow) => void;
  isProcessing?: boolean;
};

export const ReturnDetailSheetModal = React.memo(function ReturnDetailSheetModal({
  returnDoc,
  onClose,
  onPrint,
  onOpenEdit,
  onDelete,
  onOpenViewTab,
  isProcessing = false
}: ReturnDetailSheetModalProps) {
  useEffect(() => {
    if (!returnDoc) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [returnDoc, onClose]);

  const items = useMemo(() => returnDoc?.items ?? [], [returnDoc?.items]);
  const itemCount = items.length;

  const rawStatus = useMemo(() => {
    if (!returnDoc) return 'draft';
    return (
      returnDoc.rawStatus ||
      (returnDoc.status?.toLowerCase().includes('hủy') || returnDoc.status?.toLowerCase().includes('huỷ')
        ? 'cancelled'
        : returnDoc.status?.toLowerCase().includes('tạm')
        ? 'draft'
        : 'completed')
    );
  }, [returnDoc]);

  const isCompleted = rawStatus === 'completed';
  const isDraft = rawStatus === 'draft';
  const isCancelled = rawStatus === 'cancelled';
  const hasRevision = Boolean(returnDoc?.adjustedById || returnDoc?.revisionOfId);

  const statusInfo = useMemo(() => {
    if (!returnDoc) return { label: '', bg: '' };
    switch (rawStatus) {
      case 'completed':
        return {
          label: returnDoc.status || 'Đã trả hàng',
          bg: 'bg-[#34C759]/[0.12] text-[#248A3D]'
        };
      case 'cancelled':
        return {
          label: returnDoc.status || 'Đã hủy',
          bg: 'bg-rose-500/[0.12] text-[#D70015]'
        };
      default:
        return {
          label: returnDoc.status || 'Phiếu tạm',
          bg: 'bg-[#FF9500]/[0.12] text-[#B25000]'
        };
    }
  }, [rawStatus, returnDoc]);

  if (!returnDoc) return null;

  const totalReturn = returnDoc.total ?? 0;
  const refundAmount = returnDoc.paidAmount ?? returnDoc.refundAmount ?? 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="return-sheet-title"
      className="fixed inset-0 z-[180] flex items-center justify-center p-2 sm:p-4 md:p-6 bg-black/55 select-none animate-in fade-in duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="ipados-sheet w-full max-w-4xl h-[82vh] max-h-[760px] rounded-[24px] sm:rounded-[28px] overflow-hidden flex flex-col shadow-2xl bg-[#F2F2F7] border border-black/[0.08] animate-sheet-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* ==================== 1. TOP NAVIGATION BAR ==================== */}
        <header className="h-[60px] px-4 sm:px-5 bg-white border-b border-black/[0.08] flex items-center justify-between shrink-0 gap-2">
          {/* Nút đóng bên trái */}
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            title="Đóng chi tiết phiếu trả"
            className="ios-press w-8 h-8 rounded-full bg-[#767680]/[0.1] hover:bg-[#767680]/[0.18] text-[#1C1C1E] flex items-center justify-center font-bold text-sm cursor-pointer shrink-0"
          >
            ✕
          </button>

          {/* Tiêu đề phiếu trả & trạng thái ở trung tâm */}
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className={`w-8 h-8 rounded-[10px] flex items-center justify-center font-extrabold text-xs shrink-0 ${
                isCompleted
                  ? 'bg-rose-500/[0.12] text-[#D70015]'
                  : isCancelled
                  ? 'bg-neutral-200 text-neutral-600'
                  : 'bg-[#FF9500]/[0.12] text-[#B25000]'
              }`}
            >
              TH
            </span>
            <div className="text-left sm:text-center leading-tight min-w-0">
              <div className="flex items-center gap-2">
                <span
                  id="return-sheet-title"
                  className="font-bold text-[15px] sm:text-[16px] text-[#1C1C1E] tracking-tight font-mono truncate"
                >
                  {returnDoc.code}
                </span>
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap ${statusInfo.bg}`}
                >
                  {statusInfo.label}
                </span>
              </div>
              <div className="text-[11.5px] text-[#8E8E93] font-medium truncate">
                Chi nhánh trung tâm
              </div>
            </div>
          </div>

          {/* Nút Chi tiết & In bên phải */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {onOpenViewTab && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenViewTab(returnDoc);
                }}
                aria-label="Chi tiết"
                className="ios-press flex h-[32px] px-3 rounded-[9px] bg-black/[0.04] hover:bg-black/[0.08] text-[#007AFF] font-bold text-[12px] items-center gap-1 cursor-pointer transition-colors"
              >
                Chi tiết
              </button>
            )}
            {onPrint && !isDraft && (
              <button
                type="button"
                onClick={() => void onPrint(returnDoc.id)}
                aria-label="In"
                title="In phiếu trả hàng"
                disabled={isProcessing}
                className="ios-press h-[32px] px-3 rounded-[9px] bg-white border border-black/[0.08] hover:bg-black/[0.03] text-[#1C1C1E] font-semibold text-[12px] flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
              >
                <FiPrinter className="w-3.5 h-3.5 text-[#636366]" />
                <span className="hidden sm:inline">In</span>
              </button>
            )}
          </div>
        </header>

        {/* ==================== 2. NỘI DUNG CUỘN CHI TIẾT PHIẾU TRẢ ==================== */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 min-h-0 custom-scrollbar text-[13px] bg-[#F2F2F7]">
          {/* THẺ 1: THÔNG TIN KHÁCH HÀNG & THÔNG TIN LẬP PHIẾU (APPLE INSET CAPSULES) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* Box Khách hàng */}
            <div className="p-3.5 rounded-[18px] ipados-inset-group bg-white border border-black/[0.06] shadow-sm flex items-start gap-3">
              <div className="w-10 h-10 rounded-[12px] bg-gradient-to-tr from-rose-500 to-red-600 text-white font-bold text-sm flex items-center justify-center shrink-0 shadow-sm uppercase tracking-tight">
                {returnDoc.customerName ? returnDoc.customerName.slice(0, 2) : 'KH'}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#8E8E93]">
                    KHÁCH HÀNG
                  </span>
                  {returnDoc.customerCode && (
                    <>
                      <span className="text-[#C7C7CC]">•</span>
                      <span className="font-mono text-[11px] font-bold text-[#007AFF]">
                        {returnDoc.customerCode}
                      </span>
                    </>
                  )}
                </div>
                <div className="font-bold text-[14.5px] text-[#1C1C1E] mt-0.5 truncate uppercase">
                  {returnDoc.customerName || 'Khách lẻ'}
                </div>
                <div className="text-[11.5px] text-[#636366] mt-0.5 flex items-center gap-2">
                  <span>
                    Điện thoại:{' '}
                    <strong className="font-semibold text-[#1C1C1E] font-mono">
                      {returnDoc.customerPhone || '—'}
                    </strong>
                  </span>
                </div>
              </div>
            </div>

            {/* Box Thông tin lập phiếu */}
            <div className="p-3.5 rounded-[18px] ipados-inset-group bg-white border border-black/[0.06] shadow-sm grid grid-cols-2 gap-2 text-[12px]">
              <div>
                <div className="text-[#8E8E93] text-[11px] font-medium">Người lập phiếu:</div>
                <div className="font-bold text-[#1C1C1E] truncate">
                  {returnDoc.staff || 'Hệ thống'}
                </div>
              </div>
              <div>
                <div className="text-[#8E8E93] text-[11px] font-medium">Thời gian trả:</div>
                <div className="font-bold text-[#1C1C1E] tabular-nums">
                  {formatDateTime(returnDoc.createdAt || returnDoc.invoiceDate)}
                </div>
              </div>
              <div className="pt-1.5 border-t border-black/[0.04]">
                <div className="text-[#8E8E93] text-[11px] font-medium">Hình thức hoàn tiền:</div>
                <div className="font-semibold text-[#1C1C1E]">
                  {returnDoc.paymentMethod === 'bank'
                    ? 'Chuyển khoản'
                    : returnDoc.paymentMethod === 'debt'
                    ? 'Trừ vào công nợ'
                    : 'Tiền mặt'}
                </div>
              </div>
              <div className="pt-1.5 border-t border-black/[0.04]">
                <div className="text-[#8E8E93] text-[11px] font-medium">Hóa đơn gốc:</div>
                <div
                  className="font-semibold text-[#1C1C1E] font-mono truncate"
                  title={returnDoc.referenceDocumentId || (returnDoc as any).referenceDocumentCode || 'Trả nhanh'}
                >
                  {(returnDoc as any).referenceDocumentCode || returnDoc.referenceDocumentId || 'Trả nhanh'}
                </div>
              </div>
            </div>
          </div>

          {/* THẺ 2: BẢNG DANH SÁCH MẶT HÀNG TRẢ (APPLE LIST TABLE) */}
          <div className="rounded-[20px] ipados-inset-group bg-white overflow-hidden border border-black/[0.06] shadow-sm">
            <div className="px-4 py-2.5 bg-black/[0.02] border-b border-black/[0.05] flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#8E8E93]">
                DANH SÁCH MẶT HÀNG TRẢ ({itemCount} SẢN PHẨM)
              </span>
              <span className="text-[11.5px] text-[#8E8E93]">
                Chi tiết phiếu
              </span>
            </div>

            <div className="overflow-x-auto max-h-[340px] overflow-y-auto custom-scrollbar">
              <table className="w-full border-collapse text-left text-[13px] min-w-[620px]">
                <thead className="bg-[#EBEBF0] text-[10.5px] font-bold uppercase tracking-wider text-[#636366] border-b border-black/[0.06] sticky top-0 z-10">
                  <tr>
                    <th className="py-2.5 px-4 w-12 text-center">#</th>
                    <th className="py-2.5 px-3 min-w-[220px]">TÊN HÀNG & MÃ SKU</th>
                    <th className="py-2.5 px-3 w-20 text-center">ĐVT</th>
                    <th className="py-2.5 px-3 w-24 text-center">SL TRẢ</th>
                    <th className="py-2.5 px-3 w-28 text-right">ĐƠN GIÁ</th>
                    <th className="py-2.5 pr-4 pl-3 w-32 text-right">THÀNH TIỀN</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05] bg-white">
                  {items.length > 0 ? (
                    items.map((item, idx) => (
                      <tr key={item.id || idx} className="hover:bg-rose-50/20 transition-colors">
                        <td className="py-3 px-4 text-center tabular-nums font-semibold text-[#8E8E93]">
                          {idx + 1}
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-bold text-[#1C1C1E] text-[13.5px]">
                            {item.name}
                          </div>
                          {item.code && (
                            <div className="inline-flex items-center px-1.5 py-0.5 rounded-[4px] bg-black/[0.04] font-mono text-[11px] font-semibold text-[#007AFF] mt-0.5">
                              {item.code}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-center text-[#636366] text-xs">
                          {item.unit || '--'}
                        </td>
                        <td className="py-3 px-3 text-center">
                          <span className="px-2.5 py-0.5 rounded-[6px] bg-rose-500/10 font-bold tabular-nums text-rose-600">
                            {item.quantity}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums font-medium text-[#636366]">
                          {formatCurrency(item.price)}
                        </td>
                        <td className="py-3 pr-4 pl-3 text-right tabular-nums font-extrabold text-[14px] text-[#1C1C1E]">
                          {formatCurrency(item.total)}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-[#8E8E93]">
                        Chứng từ gốc hiển thị tổng giá trị trả.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* THẺ 3: GHI CHÚ VÀ BẢNG TÍNH TIỀN HOÀN TRẢ (2 CỘT CÂN ĐỐI) */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
            {/* Cột Trái: Ghi chú phiếu trả (7 Cột) */}
            <div className="md:col-span-7 p-3.5 rounded-[18px] ipados-inset-group bg-white border border-black/[0.06] shadow-sm flex flex-col justify-between">
              <div>
                <label className="text-[11px] font-bold uppercase tracking-wider text-[#8E8E93] block mb-1">
                  GHI CHÚ PHIẾU TRẢ
                </label>
                <div className="text-[13px] text-[#1C1C1E] min-h-[50px] py-1">
                  {returnDoc.note ? (
                    <p className="whitespace-pre-wrap">{returnDoc.note}</p>
                  ) : (
                    <span className="text-[#8E8E93] italic">Không có ghi chú cho phiếu trả này.</span>
                  )}
                </div>
              </div>
              <div className="text-[11.5px] text-[#8E8E93] pt-2 border-t border-black/[0.04] flex items-center justify-between">
                <span>
                  Lập lúc: <strong>{formatDateTime(returnDoc.createdAt || returnDoc.invoiceDate)}</strong>
                </span>
                <span>
                  Thu ngân: <strong>{returnDoc.staff || 'Hệ thống'}</strong>
                </span>
              </div>
            </div>

            {/* Cột Phải: Bảng tính hoàn tiền (5 Cột) */}
            <div className="md:col-span-5 p-3.5 rounded-[18px] ipados-inset-group bg-white border border-black/[0.06] shadow-sm space-y-2">
              <div className="flex justify-between items-center text-[12.5px]">
                <span className="text-[#636366]">Tổng tiền hàng trả ({itemCount} món):</span>
                <span className="tabular-nums font-semibold text-[#1C1C1E]">
                  {formatCurrency(totalReturn)}
                </span>
              </div>

              {Boolean(returnDoc.fee) && (
                <div className="flex justify-between items-center text-[12.5px]">
                  <span className="text-[#636366]">Phí trả hàng</span>
                  <span className="tabular-nums font-semibold text-[#8E8E93]">
                    {formatCurrency(returnDoc.fee)}
                  </span>
                </div>
              )}

              {Boolean(returnDoc.debtOffsetAmount) && (
                <div className="flex justify-between items-center text-[12.5px]">
                  <span className="text-[#636366]">Trừ vào công nợ</span>
                  <span className="tabular-nums font-semibold text-[#007AFF]">
                    {formatCurrency(returnDoc.debtOffsetAmount)}
                  </span>
                </div>
              )}

              {/* Cần trả khách (Highlight iPadOS) */}
              <div className="p-2.5 rounded-[12px] bg-rose-500/[0.08] border border-rose-500/20 flex justify-between items-center mt-1">
                <span className="text-[11.5px] font-bold uppercase tracking-wider text-[#D70015]">
                  CẦN TRẢ KHÁCH
                </span>
                <span className="tabular-nums text-[18px] font-extrabold text-[#D70015]">
                  {formatCurrency(totalReturn - (returnDoc.fee || 0))}
                </span>
              </div>

              <div className="flex justify-between items-center text-[12.5px] pt-1">
                <span className="text-[#636366] font-medium">Đã hoàn tiền khách:</span>
                <span className="tabular-nums font-bold text-[#34C759]">
                  {formatCurrency(refundAmount)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* ==================== 3. FLOATING BOTTOM ACTION BAR ==================== */}
        <footer className="h-[64px] px-4 sm:px-5 bg-white border-t border-black/[0.08] flex items-center justify-between shrink-0 gap-2 overflow-x-auto">
          {/* Nhóm nút tác vụ bên trái: Xóa */}
          <div className="flex items-center gap-2 shrink-0">
            {onDelete && !isCancelled && (
              <button
                type="button"
                disabled={hasRevision}
                title={hasRevision ? 'Phiếu trả đã được điều chỉnh, không thể xóa trực tiếp' : 'Xóa phiếu trả hàng'}
                onClick={() => void onDelete(returnDoc)}
                className="ios-press h-[34px] px-3.5 rounded-[10px] bg-red-50 hover:bg-red-100 text-red-600 font-semibold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed border border-red-200 shadow-sm"
              >
                <FiTrash2 size={14} />
                <span>Xóa</span>
              </button>
            )}
          </div>

          {/* Nhóm nút bên phải: Mở / Sửa phiếu hoặc Điều chỉnh */}
          <div className="flex items-center gap-2 shrink-0">
            {onOpenEdit && isDraft && (
              <button
                type="button"
                onClick={async () => {
                  const opened = await onOpenEdit(returnDoc);
                  if (opened !== false) {
                    onClose();
                  }
                }}
                disabled={isProcessing}
                className="ios-press h-[36px] px-4 rounded-[10px] bg-[#007AFF] hover:bg-[#0056B3] text-white font-bold text-[13px] flex items-center gap-1.5 shadow-md shadow-blue-500/25 cursor-pointer disabled:opacity-50"
              >
                <FiEdit2 size={14} />
                <span>Mở / Sửa phiếu</span>
              </button>
            )}

            {onOpenEdit && isCompleted && !hasRevision && !returnDoc.isHistorical && (
              <button
                type="button"
                onClick={async () => {
                  const opened = await onOpenEdit(returnDoc);
                  if (opened !== false) {
                    onClose();
                  }
                }}
                disabled={isProcessing}
                className="ios-press h-[36px] px-4 rounded-[10px] bg-[#007AFF] hover:bg-[#0056B3] text-white font-bold text-[13px] flex items-center gap-1.5 shadow-md shadow-blue-500/25 cursor-pointer disabled:opacity-50"
              >
                <FiEdit2 size={14} />
                <span>Điều chỉnh</span>
              </button>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
});
