import React, { useState, useEffect, useMemo } from 'react';
import {
  FiPrinter,
  FiEdit2,
  FiSave,
  FiCopy,
  FiFilePlus,
  FiTrash2,
  FiArrowRight,
  FiShare2
} from 'react-icons/fi';
import { formatCurrency, formatDateTime } from '../../lib/format';
import type { OrderInvoiceRow } from '../../pages/OrderInvoicesPage';
import type { DocumentStatus } from '../../types/sales';

export type InvoiceDetailSheetModalProps = {
  invoice: OrderInvoiceRow | null;
  onClose: () => void;
  onPrint?: (invoice: OrderInvoiceRow) => void | Promise<void>;
  onEdit?: (invoice: OrderInvoiceRow) => void | boolean | Promise<boolean | void>;
  onSaveNote?: (invoice: OrderInvoiceRow, note: string) => void | Promise<void>;
  onDuplicate?: (invoice: OrderInvoiceRow) => void | Promise<void>;
  onShareZalo?: (invoice: OrderInvoiceRow) => void | Promise<void>;
  onDeleteDraft?: (invoice: OrderInvoiceRow) => void | boolean | Promise<boolean | void>;
  onCancelInvoice?: (invoice: OrderInvoiceRow) => void | boolean | Promise<boolean | void>;
  onSelectReturn?: (invoice: OrderInvoiceRow) => void | Promise<void>;
  onOpenQr?: (invoice: OrderInvoiceRow) => void;
  onOpenPos?: (invoice: OrderInvoiceRow) => void;
  isPrinting?: boolean;
  isSharingZalo?: boolean;
  isSavingNote?: boolean;
  isCreatingReturn?: boolean;
};

function getRawStatus(invoice: OrderInvoiceRow): DocumentStatus {
  if (invoice.rawStatus) return invoice.rawStatus;
  const normalized = invoice.status.toLowerCase().trim();
  if (normalized.includes('hoàn thành')) return 'completed';
  if (normalized.includes('hủy') || normalized.includes('huỷ')) return 'cancelled';
  return 'draft';
}

function calculateItemDiscount(qty: number, basePrice?: number, salePrice?: number): number {
  const base = basePrice ?? salePrice ?? 0;
  const sale = salePrice ?? base;
  return Math.round(qty * Math.max(0, base - sale));
}

export const InvoiceDetailSheetModal = React.memo(function InvoiceDetailSheetModal(props: InvoiceDetailSheetModalProps) {
  const {
    invoice,
    onClose,
    onPrint,
    onEdit,
    onSaveNote,
    onDuplicate,
    onShareZalo,
    onDeleteDraft,
    onCancelInvoice,
    onSelectReturn,
    onOpenQr,
    onOpenPos,
    isPrinting = false,
    isSharingZalo = false,
    isSavingNote = false,
    isCreatingReturn = false
  } = props;

  const [noteDraft, setNoteDraft] = useState('');
  const [noteFeedback, setNoteFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (invoice) {
      setNoteDraft(invoice.note ?? '');
      setNoteFeedback(null);
    }
  }, [invoice?.id, invoice?.note]);

  // Handle ESC key to close modal
  useEffect(() => {
    if (!invoice) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [invoice, onClose]);

  const processedItems = useMemo(() => {
    if (!invoice?.items) return [];
    return invoice.items.map((item, index) => {
      const lineNo = (item as any).index ?? index + 1;
      const basePrice = (item as any).basePrice ?? (item as any).unitPrice ?? item.price ?? 0;
      const salePrice = item.price ?? (item as any).salePrice ?? basePrice;
      const discountAmount = calculateItemDiscount(item.quantity, basePrice, salePrice);
      const lineTotal = item.total ?? (item.quantity * salePrice);
      return {
        ...item,
        lineNo,
        basePrice,
        salePrice,
        discountAmount,
        lineTotal
      };
    });
  }, [invoice?.items]);

  if (!invoice) return null;

  const rawStatus = getRawStatus(invoice);
  const isCompleted = rawStatus === 'completed';
  const isDraft = rawStatus === 'draft';
  const isCancelled = rawStatus === 'cancelled';
  const itemCount = processedItems.length;
  const payableAmount = invoice.amountDueAfterCredit ?? invoice.amountDue ?? 0;
  const unpaidBalance = Math.max(0, payableAmount - (invoice.paidAmount || 0));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modalInvoiceSheetTitle"
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 md:p-6 bg-black/55 select-none animate-in fade-in duration-150"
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
            title="Đóng chi tiết hóa đơn"
            className="ios-press w-8 h-8 rounded-full bg-[#767680]/[0.1] hover:bg-[#767680]/[0.18] text-[#1C1C1E] flex items-center justify-center font-bold text-sm cursor-pointer shrink-0"
          >
            ✕
          </button>

          {/* Tiêu đề hóa đơn & trạng thái ở trung tâm */}
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className={`w-8 h-8 rounded-[10px] flex items-center justify-center font-extrabold text-xs shrink-0 ${
                isCompleted
                  ? 'bg-[#34C759]/15 text-[#248A3D]'
                  : isCancelled
                  ? 'bg-neutral-200 text-neutral-600'
                  : 'bg-[#FF9500]/15 text-[#B25000]'
              }`}
            >
              HD
            </span>
            <div className="text-left sm:text-center leading-tight min-w-0">
              <div className="flex items-center gap-2">
                <span
                  id="modalInvoiceSheetTitle"
                  className="font-bold text-[15px] sm:text-[16px] text-[#1C1C1E] tracking-tight font-mono truncate"
                >
                  {invoice.code}
                </span>
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap ${
                    isCompleted
                      ? 'bg-[#34C759]/[0.12] text-[#248A3D]'
                      : isCancelled
                      ? 'bg-neutral-200 text-neutral-600'
                      : 'bg-[#FF9500]/[0.12] text-[#B25000]'
                  }`}
                >
                  {invoice.status}
                </span>
              </div>
              <div className="text-[11.5px] text-[#8E8E93] font-medium truncate">
                Chi nhánh trung tâm
              </div>
            </div>
          </div>

          {/* Nút Chi tiết & In bên phải */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {onOpenPos && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenPos(invoice);
                }}
                aria-label="Chi tiết"
                className="ios-press flex h-[32px] px-3 rounded-[9px] bg-black/[0.04] hover:bg-black/[0.08] text-[#007AFF] font-bold text-[12px] items-center gap-1 cursor-pointer transition-colors"
              >
                Chi tiết
              </button>
            )}
            {onPrint && (
              <button
                type="button"
                onClick={() => void onPrint(invoice)}
                aria-label="In"
                title="In hóa đơn"
                disabled={isPrinting}
                className="ios-press h-[32px] px-3 rounded-[9px] bg-white border border-black/[0.08] hover:bg-black/[0.03] text-[#1C1C1E] font-semibold text-[12px] flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
              >
                <FiPrinter className="w-3.5 h-3.5 text-[#636366]" />
                <span className="hidden sm:inline">{isPrinting ? 'Đang in...' : 'In'}</span>
              </button>
            )}
          </div>
        </header>

        {/* ==================== 2. NỘI DUNG CUỘN CHI TIẾT ĐƠN HÀNG ==================== */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 min-h-0 custom-scrollbar text-[13px] bg-[#F2F2F7]">
          {/* THẺ 1: THÔNG TIN KHÁCH HÀNG & NHÂN VIÊN PHỤ TRÁCH (APPLE INSET CAPSULES) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* Box Khách hàng */}
            <div className="p-3.5 rounded-[18px] ipados-inset-group bg-white border border-black/[0.06] shadow-sm flex items-start gap-3">
              <div className="w-10 h-10 rounded-[12px] bg-gradient-to-tr from-blue-500 to-indigo-600 text-white font-bold text-sm flex items-center justify-center shrink-0 shadow-sm uppercase tracking-tight">
                {invoice.customerName ? invoice.customerName.slice(0, 2) : 'KH'}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#8E8E93]">
                    KHÁCH HÀNG
                  </span>
                  {invoice.customerCode && (
                    <>
                      <span className="text-[#C7C7CC]">•</span>
                      <span className="font-mono text-[11px] font-bold text-[#007AFF]">
                        {invoice.customerCode}
                      </span>
                    </>
                  )}
                </div>
                <div className="font-bold text-[14.5px] text-[#1C1C1E] mt-0.5 truncate uppercase">
                  {invoice.customerName || 'Khách lẻ'}
                </div>
                <div className="text-[11.5px] text-[#636366] mt-0.5 flex items-center gap-2">
                  <span>
                    Điện thoại:{' '}
                    <strong className="font-semibold text-[#1C1C1E] font-mono">
                      {invoice.customerPhone || '—'}
                    </strong>
                  </span>
                </div>
              </div>
            </div>

            {/* Box Nhân viên & Thuộc tính bán hàng */}
            <div className="p-3.5 rounded-[18px] ipados-inset-group bg-white border border-black/[0.06] shadow-sm grid grid-cols-2 gap-2 text-[12px]">
              <div>
                <div className="text-[#8E8E93] text-[11px] font-medium">Người bán:</div>
                <div className="font-bold text-[#1C1C1E] truncate">
                  {invoice.staff || 'Quản trị viên'}
                </div>
              </div>
              <div>
                <div className="text-[#8E8E93] text-[11px] font-medium">Thời gian bán:</div>
                <div className="font-bold text-[#1C1C1E] tabular-nums">
                  {formatDateTime(invoice.invoiceDate ?? invoice.createdAt)}
                </div>
              </div>
              <div className="pt-1.5 border-t border-black/[0.04]">
                <div className="text-[#8E8E93] text-[11px] font-medium">Kênh bán hàng:</div>
                <div className="font-semibold text-[#1C1C1E]">Bán trực tiếp</div>
              </div>
              <div className="pt-1.5 border-t border-black/[0.04]">
                <div className="text-[#8E8E93] text-[11px] font-medium">Áp dụng bảng giá:</div>
                <div className="font-semibold text-[#1C1C1E]">Bảng giá chung</div>
              </div>
            </div>
          </div>

          {/* THẺ 2: BẢNG DANH SÁCH MẶT HÀNG (APPLE LIST TABLE) */}
          <div className="rounded-[20px] ipados-inset-group bg-white overflow-hidden border border-black/[0.06] shadow-sm">
            <div className="px-4 py-2.5 bg-black/[0.02] border-b border-black/[0.05] flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#8E8E93]">
                DANH SÁCH MẶT HÀNG ({itemCount} SẢN PHẨM)
              </span>
              <span className="text-[11.5px] text-[#8E8E93]">
                {processedItems[0]?.unit ? `ĐVT: ${processedItems[0].unit}` : 'Chi tiết đơn'}
              </span>
            </div>

            <div className="overflow-x-auto max-h-[340px] overflow-y-auto custom-scrollbar">
              <table className="w-full border-collapse text-left text-[13px] min-w-[650px]">
                <thead className="bg-[#EBEBF0] text-[10.5px] font-bold uppercase tracking-wider text-[#636366] border-b border-black/[0.06] sticky top-0 z-10">
                  <tr>
                    <th className="py-2.5 px-4 w-10 text-center">#</th>
                    <th className="py-2.5 px-3 min-w-[220px]">TÊN HÀNG & MÃ SKU</th>
                    <th className="py-2.5 px-3 w-20 text-center">SL</th>
                    <th className="py-2.5 px-3 w-28 text-right">ĐƠN GIÁ</th>
                    <th className="py-2.5 px-3 w-24 text-right">GIẢM GIÁ</th>
                    <th className="py-2.5 px-3 w-28 text-right">GIÁ BÁN</th>
                    <th className="py-2.5 pr-4 pl-3 w-32 text-right">THÀNH TIỀN</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05] bg-white">
                  {processedItems.length > 0 ? (
                    processedItems.map((item) => (
                      <tr key={item.id || item.code || item.lineNo} className="hover:bg-blue-50/30 transition-colors">
                        <td className="py-3 px-4 text-center tabular-nums font-semibold text-[#8E8E93]">
                          {item.lineNo}
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-bold text-[#1C1C1E] text-[13.5px]">
                            {item.name}
                          </div>
                          <div className="inline-flex items-center px-1.5 py-0.5 rounded-[4px] bg-black/[0.04] font-mono text-[11px] font-semibold text-[#007AFF] mt-0.5">
                            {item.code}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-center">
                          <span className="px-2 py-0.5 rounded-[6px] bg-[#767680]/[0.1] font-bold tabular-nums text-[#1C1C1E]">
                            {item.quantity}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums font-medium text-[#636366]">
                          {formatCurrency(item.basePrice)}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums font-medium text-[#8E8E93]">
                          {item.discountAmount > 0 ? formatCurrency(item.discountAmount) : '0 ₫'}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums font-semibold text-[#1C1C1E]">
                          {formatCurrency(item.salePrice)}
                        </td>
                        <td className="py-3 pr-4 pl-3 text-right tabular-nums font-extrabold text-[14px] text-[#1C1C1E]">
                          {formatCurrency(item.lineTotal)}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-[#8E8E93]">
                        Chưa có mặt hàng trong đơn hàng này.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* THẺ 3: GHI CHÚ VÀ BẢNG TÍNH TIỀN HÀNG (2 CỘT CÂN ĐỐI) */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
            {/* Cột Trái: Ghi chú đơn hàng (7 Cột) */}
            <div className="md:col-span-7 p-3.5 rounded-[18px] ipados-inset-group bg-white border border-black/[0.06] shadow-sm flex flex-col justify-between">
              <div>
                <label className="text-[11px] font-bold uppercase tracking-wider text-[#8E8E93] block mb-1">
                  GHI CHÚ HÓA ĐƠN
                </label>
                <textarea
                  rows={3}
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  placeholder="Nhập ghi chú giao hàng, dặn dò tài xế, hướng dẫn lắp đặt..."
                  className="w-full bg-transparent text-[13px] text-[#1C1C1E] focus:outline-none resize-none placeholder:text-[#8E8E93]"
                />
              </div>
              <div className="text-[11.5px] text-[#8E8E93] pt-2 border-t border-black/[0.04] flex items-center justify-between">
                <span>
                  Lần cập nhật cuối:{' '}
                  <strong>{formatDateTime(invoice.invoiceDate ?? invoice.createdAt)}</strong>
                </span>
                {onSaveNote && (
                  <button
                    type="button"
                    onClick={async () => {
                      setNoteFeedback(null);
                      try {
                        await onSaveNote(invoice, noteDraft);
                        setNoteFeedback({ type: 'success', text: 'Đã lưu ghi chú.' });
                      } catch (err) {
                        setNoteFeedback({
                          type: 'error',
                          text: err instanceof Error ? err.message : 'Không thể lưu ghi chú.'
                        });
                      }
                    }}
                    disabled={isSavingNote}
                    className="font-bold text-[#007AFF] hover:underline cursor-pointer flex items-center gap-1 disabled:opacity-50"
                  >
                    <FiSave size={13} />
                    <span>{isSavingNote ? 'Đang lưu...' : 'Lưu ghi chú'}</span>
                  </button>
                )}
              </div>
              {noteFeedback && (
                <div
                  role={noteFeedback.type === 'error' ? 'alert' : 'status'}
                  className={`mt-1.5 text-[11.5px] font-medium ${
                    noteFeedback.type === 'error' ? 'text-[#D70015]' : 'text-[#248A3D]'
                  }`}
                >
                  {noteFeedback.text}
                </div>
              )}
            </div>

            {/* Cột Phải: Bảng tính tiền chi tiết (5 Cột) */}
            <div className="md:col-span-5 p-3.5 rounded-[18px] ipados-inset-group bg-white border border-black/[0.06] shadow-sm space-y-2">
              <div className="flex justify-between items-center text-[12.5px]">
                <span className="text-[#636366]">Tổng tiền hàng ({itemCount} món):</span>
                <span className="tabular-nums font-semibold text-[#1C1C1E]">
                  {formatCurrency(invoice.total)}
                </span>
              </div>
              <div className="flex justify-between items-center text-[12.5px]">
                <span className="text-[#636366]">Giảm giá hóa đơn</span>
                <span className="tabular-nums font-semibold text-[#8E8E93]">
                  {invoice.discount ? formatCurrency(invoice.discount) : '0'}
                </span>
              </div>

              {/* Khách cần trả (Highlight iPadOS) */}
              <div className="p-2.5 rounded-[12px] bg-[#007AFF]/[0.08] border border-[#007AFF]/20 flex justify-between items-center mt-1">
                <span className="text-[11.5px] font-bold uppercase tracking-wider text-[#007AFF]">
                  KHÁCH CẦN TRẢ
                </span>
                <span className="tabular-nums text-[18px] font-extrabold text-[#007AFF]">
                  {formatCurrency(payableAmount)}
                </span>
              </div>

              <div className="flex justify-between items-center text-[12.5px] pt-1">
                <span className="text-[#636366] font-medium">Khách đã thanh toán:</span>
                <span className="tabular-nums font-bold text-[#34C759]">
                  {formatCurrency(invoice.paidAmount)}
                </span>
              </div>

              {unpaidBalance > 0 && (
                <div className="flex justify-between items-center text-[12.5px] pt-1 border-t border-black/[0.04]">
                  <span className="text-[#D70015] font-semibold">Còn nợ đơn:</span>
                  <span className="tabular-nums font-extrabold text-[#D70015]">
                    {formatCurrency(unpaidBalance)}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ==================== 3. FLOATING BOTTOM ACTION BAR ==================== */}
        <footer className="h-[64px] px-4 sm:px-5 bg-white border-t border-black/[0.08] flex items-center justify-between shrink-0 gap-2 overflow-x-auto">
          {/* Nhóm nút tác vụ phụ bên trái */}
          <div className="flex items-center gap-1.5 shrink-0">
            {isDraft && onDeleteDraft && (
              <button
                type="button"
                onClick={() => {
                  const res = onDeleteDraft(invoice);
                  if (res && typeof (res as Promise<unknown>).then === 'function') {
                    void (res as Promise<unknown>).then((ok) => {
                      if (ok !== false) onClose();
                    });
                  } else if (res !== false) {
                    onClose();
                  }
                }}
                className="ios-press h-[34px] px-3 rounded-[10px] bg-rose-50 hover:bg-rose-100 text-[#FF3B30] font-semibold text-[12px] flex items-center gap-1.5 cursor-pointer"
              >
                <FiTrash2 className="w-3.5 h-3.5" />
                <span>Xóa phiếu tạm</span>
              </button>
            )}

            {!isDraft && onCancelInvoice && !isCancelled && (
              <button
                type="button"
                onClick={() => {
                  const res = onCancelInvoice(invoice);
                  if (res && typeof (res as Promise<unknown>).then === 'function') {
                    void (res as Promise<unknown>).then((ok) => {
                      if (ok !== false) onClose();
                    });
                  } else if (res !== false) {
                    onClose();
                  }
                }}
                className="ios-press h-[34px] px-3 rounded-[10px] bg-rose-50 hover:bg-rose-100 text-[#FF3B30] font-semibold text-[12px] flex items-center gap-1.5 cursor-pointer"
              >
                <FiTrash2 className="w-3.5 h-3.5" />
                <span>Hủy hóa đơn</span>
              </button>
            )}

            {onDuplicate && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  void onDuplicate(invoice);
                }}
                aria-label="Sao chép"
                title="Sao chép hóa đơn này sang tab mới"
                className="ios-press h-[34px] px-3 rounded-[10px] bg-black/[0.04] hover:bg-black/[0.08] text-[#1C1C1E] font-semibold text-[12px] flex items-center gap-1.5 cursor-pointer"
              >
                <FiCopy className="w-3.5 h-3.5 text-[#636366]" />
                <span>Sao chép</span>
              </button>
            )}

            {onShareZalo && (
              <button
                type="button"
                onClick={() => void onShareZalo(invoice)}
                disabled={isSharingZalo}
                className="ios-press h-[34px] px-3 rounded-[10px] bg-blue-50 hover:bg-blue-100 text-[#007AFF] font-semibold text-[12px] flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <span className="font-bold text-[10px] bg-[#007AFF] text-white rounded px-1 py-0.5">
                  Zalo
                </span>
                <span>{isSharingZalo ? 'Đang gửi...' : 'Gửi Zalo'}</span>
              </button>
            )}
          </div>

          {/* Nhóm nút tác vụ tài chính & bán hàng bên phải */}
          <div className="flex items-center gap-2 shrink-0">


            {isCompleted && onSelectReturn && !invoice.hasCompletedReturn && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  void onSelectReturn(invoice);
                }}
                disabled={isCreatingReturn}
                className="ios-press h-[36px] px-3 rounded-[10px] bg-black/[0.04] hover:bg-black/[0.08] text-[#1C1C1E] font-semibold text-[12.5px] cursor-pointer disabled:opacity-50"
              >
                <FiFilePlus className="w-4 h-4 text-[#636366] inline mr-1" />
                <span>{isCreatingReturn ? 'Đang tạo...' : 'Trả hàng'}</span>
              </button>
            )}

            {(onEdit || onOpenPos) && (
              <button
                type="button"
                onClick={() => {
                  if (onEdit) {
                    const res = onEdit(invoice);
                    if (res && typeof (res as Promise<unknown>).then === 'function') {
                      void (res as Promise<unknown>).then((ok) => {
                        if (ok !== false) onClose();
                      });
                    } else if (res !== false) {
                      onClose();
                    }
                  } else if (onOpenPos) {
                    onClose();
                    onOpenPos(invoice);
                  }
                }}
                className="ios-press h-[36px] px-4 rounded-[10px] bg-[#007AFF] hover:bg-[#0056B3] text-white font-bold text-[13px] flex items-center gap-1.5 shadow-md shadow-blue-500/25 cursor-pointer"
              >
                <FiEdit2 className="w-3.5 h-3.5" />
                <span>{onEdit ? 'Chỉnh sửa' : 'Xem POS'}</span>
              </button>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
});
