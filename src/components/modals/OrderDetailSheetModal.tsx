import React, { useEffect, useState } from 'react';
import {
  FiCalendar,
  FiCheck,
  FiPrinter,
  FiShoppingCart,
  FiUser,
  FiX,
  FiFileText,
  FiClock,
  FiMapPin,
  FiPhone,
  FiExternalLink
} from 'react-icons/fi';
import { formatCurrency, formatDateTime } from '../../lib/format';
import type { BusinessOrderState } from '../../types/sales';
import { OrderCancelConfirmModal } from './OrderCancelConfirmModal';
import { OrderCompleteConfirmModal } from './OrderCompleteConfirmModal';
import { OrderConvertConfirmModal } from './OrderConvertConfirmModal';

export type OrderDetailSheetModalProps = {
  order: BusinessOrderState | null;
  onClose: () => void;
  onConvertToInvoice?: (id: string) => void | Promise<void>;
  onCompleteOrder?: (id: string) => void | Promise<void>;
  onCancelOrder?: (
    id: string,
    options?: { depositHandling?: 'refund' | 'retain'; note?: string }
  ) => void | Promise<void>;
  onPrintOrder?: (id: string) => void | Promise<void>;
  onViewInvoice?: (invoiceId: string) => void | Promise<void>;
  isProcessing?: boolean;
};

export const OrderDetailSheetModal = React.memo(function OrderDetailSheetModal({
  order,
  onClose,
  onConvertToInvoice,
  onCompleteOrder,
  onCancelOrder,
  onPrintOrder,
  onViewInvoice,
  isProcessing = false
}: OrderDetailSheetModalProps) {
  const [isCancelModalOpen, setIsCancelModalOpen] = useState(false);
  const [isCompleteModalOpen, setIsCompleteModalOpen] = useState(false);
  const [isConvertModalOpen, setIsConvertModalOpen] = useState(false);

  useEffect(() => {
    if (!order) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === 'Escape' &&
        !isCancelModalOpen &&
        !isCompleteModalOpen &&
        !isConvertModalOpen
      ) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [order, onClose, isCancelModalOpen, isCompleteModalOpen, isConvertModalOpen]);

  if (!order) return null;

  const totalAmount = (order.items ?? []).reduce((sum, item) => sum + item.total, 0);
  const paidAmount = order.paidAmount ?? 0;
  const balanceDue = Math.max(0, totalAmount - paidAmount);

  const isDraft = !order.status || order.status === 'draft';
  const isCompleted = order.status === 'completed';
  const isConverted = order.status === 'converted';
  const isCancelled = order.status === 'cancelled';

  const getStatusBadge = (status: BusinessOrderState['status']) => {
    switch (status) {
      case 'completed':
        return {
          label: 'Hoàn thành',
          bg: 'bg-emerald-500/10 text-[#248A3D] border-emerald-500/20'
        };
      case 'converted':
        return {
          label: 'Đã tạo hóa đơn',
          bg: 'bg-blue-500/10 text-[#007AFF] border-blue-500/20'
        };
      case 'cancelled':
        return {
          label: 'Đã hủy',
          bg: 'bg-rose-500/10 text-[#D70015] border-rose-500/20'
        };
      default:
        return {
          label: 'Phiếu tạm',
          bg: 'bg-black/[0.05] text-[#636366] border-black/[0.08]'
        };
    }
  };

  const statusInfo = getStatusBadge(order.status);

  return (
    <>
      <div
        className="fixed inset-0 z-[180] flex items-center justify-center bg-black/40 backdrop-blur-sm p-3 sm:p-5 select-none animate-in fade-in duration-150 cursor-pointer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="order-sheet-title"
        onClick={onClose}
      >
        <div
          className="w-full max-w-3xl max-h-[82vh] flex flex-col bg-white rounded-[22px] border border-black/[0.08] shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150"
          onClick={(e) => e.stopPropagation()}
        >
          {/* HEADER MODAL */}
          <header className="px-5 py-4 bg-[#F7F7FA] border-b border-black/[0.06] flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-10 h-10 rounded-[12px] bg-[#007AFF]/10 text-[#007AFF] flex items-center justify-center font-bold shrink-0">
                <FiCalendar size={20} />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 id="order-sheet-title" className="font-bold text-[17px] text-[#1C1C1E] tracking-tight">
                    Đơn đặt hàng: {order.code}
                  </h2>
                  <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${statusInfo.bg}`}>
                    {statusInfo.label}
                  </span>
                  {order.invoiceId && (
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#007AFF]/10 text-[#007AFF] border border-[#007AFF]/20 font-mono">
                      HĐ: {order.invoiceId}
                    </span>
                  )}
                </div>
                <div className="text-[12px] text-[#8E8E93] mt-0.5 flex flex-wrap items-center gap-2">
                  <span>Tạo lúc: {formatDateTime(order.createdAt || order.invoiceDate)}</span>
                  {order.deliveryDate && (
                    <>
                      <span>•</span>
                      <span className="text-[#007AFF] font-medium flex items-center gap-1">
                        <FiClock size={12} /> Hẹn giao: {order.deliveryDate}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="ios-press w-8 h-8 rounded-full bg-black/[0.05] hover:bg-black/[0.1] text-[#636366] hover:text-[#1C1C1E] flex items-center justify-center transition cursor-pointer shrink-0"
              aria-label="Đóng"
            >
              <FiX size={16} />
            </button>
          </header>

          {/* NỘI DUNG CUỘN */}
          <div className="flex-1 overflow-y-auto p-5 space-y-4 text-[13px]">
            {/* THẺ THÔNG TIN KHÁCH HÀNG & GIAO HÀNG */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="p-3.5 rounded-[14px] bg-[#F9F9FB] border border-black/[0.05] space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#8E8E93] flex items-center gap-1.5">
                  <FiUser size={13} className="text-[#007AFF]" />
                  <span>Khách hàng</span>
                </div>
                <div className="font-bold text-[#1C1C1E] text-[14px] truncate">
                  {order.customer?.name || 'Khách lẻ'}
                </div>
                {order.customer?.code && (
                  <div className="text-[12px] text-[#636366] font-mono">
                    Mã: {order.customer.code}
                  </div>
                )}
                {order.customer?.phone && (
                  <div className="text-[12px] text-[#007AFF] flex items-center gap-1">
                    <FiPhone size={12} /> {order.customer.phone}
                  </div>
                )}
              </div>

              <div className="p-3.5 rounded-[14px] bg-[#F9F9FB] border border-black/[0.05] space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#8E8E93] flex items-center gap-1.5">
                  <FiMapPin size={13} className="text-[#FF9500]" />
                  <span>Địa chỉ & Ghi chú giao hàng</span>
                </div>
                <div className="text-[#1C1C1E] text-[12.5px] leading-snug">
                  {order.deliveryAddress || 'Nhận tại cửa hàng'}
                </div>
                {order.note && (
                  <div className="text-[12px] text-[#636366] italic bg-white/70 p-2 rounded-[8px] border border-black/[0.04]">
                    {order.note}
                  </div>
                )}
              </div>
            </div>

            {/* BẢNG CHI TIẾT SẢN PHẨM ĐẶT */}
            <div className="rounded-[16px] border border-black/[0.06] overflow-hidden">
              <div className="px-4 py-2.5 bg-[#F7F7FA] border-b border-black/[0.06] flex items-center justify-between">
                <span className="font-bold text-[12.5px] text-[#1C1C1E] flex items-center gap-1.5">
                  <FiFileText size={14} className="text-[#007AFF]" />
                  <span>Danh sách mặt hàng ({order.items?.length || 0})</span>
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-[#FAFAFC] text-[11px] font-bold uppercase tracking-wider text-[#8E8E93] border-b border-black/[0.04]">
                    <tr>
                      <th className="py-2.5 pl-4 pr-2 w-10 text-center">STT</th>
                      <th className="py-2.5 px-3">Tên sản phẩm</th>
                      <th className="py-2.5 px-2 w-20 text-center">ĐVT</th>
                      <th className="py-2.5 px-2 w-20 text-right">SL</th>
                      <th className="py-2.5 px-3 w-28 text-right">Đơn giá</th>
                      <th className="py-2.5 pr-4 pl-3 w-32 text-right">Thành tiền</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.04]">
                    {order.items && order.items.length > 0 ? (
                      order.items.map((item, idx) => (
                        <tr key={item.id || idx} className="hover:bg-black/[0.01]">
                          <td className="py-2.5 pl-4 pr-2 text-center text-[#8E8E93] text-xs tabular-nums">
                            {idx + 1}
                          </td>
                          <td className="py-2.5 px-3 font-semibold text-[#1C1C1E]">
                            <div className="truncate max-w-[280px]">{item.name}</div>
                            {item.code && (
                              <div className="text-[11px] font-mono text-[#8E8E93]">{item.code}</div>
                            )}
                          </td>
                          <td className="py-2.5 px-2 text-center text-[#636366] text-xs">{item.unit || '--'}</td>
                          <td className="py-2.5 px-2 text-right font-bold tabular-nums text-[#1C1C1E]">
                            {item.quantity}
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums text-[#636366]">
                            {formatCurrency(item.price)}
                          </td>
                          <td className="py-2.5 pr-4 pl-3 text-right font-bold tabular-nums text-[#1C1C1E]">
                            {formatCurrency(item.total)}
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={6} className="py-6 text-center text-[#8E8E93]">
                          Không có sản phẩm nào trong đơn đặt hàng.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* TỔNG KẾT TÀI CHÍNH */}
            <div className="flex justify-end pt-1">
              <div className="w-full sm:w-72 space-y-2 p-3.5 rounded-[16px] bg-[#F9F9FB] border border-black/[0.06]">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#636366]">Tổng tiền đơn:</span>
                  <span className="font-bold text-[#1C1C1E] tabular-nums">{formatCurrency(totalAmount)}</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#636366]">Tiền cọc / Đã trả:</span>
                  <span className="font-bold text-[#34C759] tabular-nums">{formatCurrency(paidAmount)}</span>
                </div>
                <div className="pt-2 border-t border-black/[0.06] flex items-center justify-between">
                  <span className="font-bold text-[13px] text-[#1C1C1E]">Còn phải thu:</span>
                  <span className="font-extrabold text-[15px] text-[#007AFF] tabular-nums font-mono">
                    {formatCurrency(balanceDue)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* FOOTER ACTIONS */}
          <footer className="px-5 py-3.5 bg-[#F7F7FA] border-t border-black/[0.06] flex flex-wrap items-center justify-between gap-2.5 shrink-0">
            <div className="flex items-center gap-2">
              {onPrintOrder && (
                <button
                  type="button"
                  onClick={() => onPrintOrder(order.id)}
                  className="ios-press h-[34px] px-3.5 rounded-[10px] bg-white border border-black/[0.08] hover:bg-black/[0.02] text-[#1C1C1E] text-xs font-semibold flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <FiPrinter size={14} className="text-[#636366]" />
                  <span>In phiếu đặt</span>
                </button>
              )}

              {/* Chỉ cho phép Hủy đơn khi đơn đang là Phiếu tạm (chưa hoàn thành, chưa chuyển HĐ, chưa hủy) */}
              {isDraft && onCancelOrder && (
                <button
                  type="button"
                  onClick={() => setIsCancelModalOpen(true)}
                  className="ios-press h-[34px] px-3.5 rounded-[10px] bg-white border border-rose-200 hover:bg-rose-50 text-[#D70015] text-xs font-semibold flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <FiX size={14} />
                  <span>Hủy đơn</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              {/* Xem hóa đơn liên kết nếu đơn đã hoàn thành hoặc đã tạo hóa đơn */}
              {(isCompleted || isConverted) && order.invoiceId && onViewInvoice && (
                <button
                  type="button"
                  onClick={() => onViewInvoice(order.invoiceId!)}
                  className="ios-press h-[34px] px-3.5 rounded-[10px] bg-[#007AFF]/10 hover:bg-[#007AFF]/20 text-[#007AFF] text-xs font-bold flex items-center gap-1.5 border border-[#007AFF]/25 cursor-pointer"
                >
                  <FiExternalLink size={14} />
                  <span>Xem hóa đơn ({order.invoiceId})</span>
                </button>
              )}

              {/* Chỉ hiển thị Hoàn thành khi đơn đang là Phiếu tạm -> Bấm vào mở OrderCompleteConfirmModal */}
              {isDraft && onCompleteOrder && (
                <button
                  type="button"
                  onClick={() => setIsCompleteModalOpen(true)}
                  disabled={isProcessing}
                  className="ios-press h-[34px] px-3.5 rounded-[10px] bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm shadow-emerald-600/20 cursor-pointer disabled:opacity-50"
                >
                  <FiCheck size={14} />
                  <span>Hoàn thành</span>
                </button>
              )}

              {/* Chỉ hiển thị Xuất bán khi đơn đang là Phiếu tạm -> Bấm vào mở OrderConvertConfirmModal */}
              {isDraft && onConvertToInvoice && (
                <button
                  type="button"
                  onClick={() => setIsConvertModalOpen(true)}
                  disabled={isProcessing}
                  className="ios-press h-[34px] px-4 rounded-[10px] bg-[#007AFF] hover:bg-[#0056B3] text-white text-xs font-bold flex items-center gap-1.5 shadow-sm shadow-blue-500/25 cursor-pointer disabled:opacity-50"
                >
                  <FiShoppingCart size={14} />
                  <span>Xuất bán</span>
                </button>
              )}
            </div>
          </footer>
        </div>
      </div>

      {/* 1. Modal xác nhận hủy đơn hàng */}
      <OrderCancelConfirmModal
        isOpen={isCancelModalOpen}
        orderCode={order.code}
        customerName={order.customer?.name}
        depositAmount={paidAmount}
        onClose={() => setIsCancelModalOpen(false)}
        onConfirmCancel={async (options) => {
          setIsCancelModalOpen(false);
          if (onCancelOrder) {
            await onCancelOrder(order.id, options);
          }
        }}
        isProcessing={isProcessing}
      />

      {/* 2. Modal xác nhận hoàn thành đơn hàng */}
      <OrderCompleteConfirmModal
        isOpen={isCompleteModalOpen}
        orderCode={order.code}
        customer={order.customer}
        totalAmount={totalAmount}
        paidAmount={paidAmount}
        onClose={() => setIsCompleteModalOpen(false)}
        onConfirmComplete={async () => {
          setIsCompleteModalOpen(false);
          if (onCompleteOrder) {
            await onCompleteOrder(order.id);
          }
        }}
        onSwitchToConvert={() => {
          setIsCompleteModalOpen(false);
          setIsConvertModalOpen(true);
        }}
        isProcessing={isProcessing}
      />

      {/* 3. Modal xác nhận xuất bán sang POS */}
      <OrderConvertConfirmModal
        isOpen={isConvertModalOpen}
        orderCode={order.code}
        customer={order.customer}
        itemCount={order.items?.length || 0}
        totalAmount={totalAmount}
        paidAmount={paidAmount}
        onClose={() => setIsConvertModalOpen(false)}
        onConfirmConvert={async () => {
          setIsConvertModalOpen(false);
          if (onConvertToInvoice) {
            await onConvertToInvoice(order.id);
          }
        }}
        isProcessing={isProcessing}
      />
    </>
  );
});
