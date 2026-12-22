import { useState, useMemo } from 'react';
import { ModalShell } from './ModalShell';
import { printPosDocument } from '../../lib/api';
import { formatCurrency, formatQty, formatQuantity, formatDateTime, roundPercent } from '../../lib/format';
import { calculateDocumentTotals } from '../../lib/pos';
import type { PosDocumentState, LineItem } from '../../types/sales';
import { FiPrinter, FiRotateCcw, FiEdit2, FiEye } from 'react-icons/fi';

export interface PosDocumentViewModalProps {
  document: PosDocumentState | null;
  isLoading?: boolean;
  onClose: () => void;
  onPrint?: (documentId: string) => Promise<void> | void;
  onShareZalo?: (document: PosDocumentState) => Promise<void> | void;
  onSelectReturnInvoice?: (invoiceId: string) => void;
  onOpenEditInvoice?: (invoice: PosDocumentState) => void;
  onOpenEditReturn?: (returnDoc: PosDocumentState) => void;
  onOpenInvoiceViewTab?: (invoice: PosDocumentState) => void;
}

export function PosDocumentViewModal({
  document,
  isLoading = false,
  onClose,
  onPrint,
  onShareZalo,
  onSelectReturnInvoice,
  onOpenEditInvoice,
  onOpenEditReturn,
  onOpenInvoiceViewTab
}: PosDocumentViewModalProps) {
  const [isSharingZalo, setIsSharingZalo] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);
  const [actionError, setActionError] = useState('');

  const isSales = document?.kind === 'sales';
  const isReturn = document?.kind === 'return';
  const isAdjusted = Boolean(document?.adjustedById && document.adjustedById.trim().length > 0);
  const isCancelled = document?.status === 'cancelled';

  const canEditSales = isSales && Boolean(onOpenEditInvoice) && !isCancelled && !isAdjusted;
  const canEditReturn = isReturn && Boolean(onOpenEditReturn) && (
    document?.status === 'draft' ||
    (document?.status === 'completed' && !isAdjusted && !document.isHistorical)
  );
  const canEdit = canEditSales || canEditReturn;

  const docTotals = useMemo(() => {
    return document ? calculateDocumentTotals(document) : null;
  }, [document]);

  const items = document?.items ?? [];
  const returnItems = useMemo(
    () => (isReturn ? items.filter((item) => item.lineKind !== 'exchange') : items),
    [isReturn, items]
  );
  const exchangeItems = useMemo(
    () => (isReturn ? items.filter((item) => item.lineKind === 'exchange') : []),
    [isReturn, items]
  );

  const handlePrint = async () => {
    if (!document) return;
    setIsPrinting(true);
    setActionError('');
    try {
      if (onPrint) {
        await onPrint(document.id);
      } else {
        await printPosDocument(document.id);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Không thể in chứng từ.');
    } finally {
      setIsPrinting(false);
    }
  };

  const handleShareZalo = async () => {
    if (!document || !onShareZalo) return;
    setIsSharingZalo(true);
    setActionError('');
    try {
      await onShareZalo(document);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Không thể gửi Zalo.');
    } finally {
      setIsSharingZalo(false);
    }
  };

  if (!document && !isLoading) {
    return null;
  }

  const title = document
    ? `${isReturn ? 'Phiếu trả hàng' : 'Hóa đơn'} ${document.code || document.id}`
    : 'Chi tiết chứng từ';

  const customerName = document?.customer?.name || 'Khách lẻ';
  const customerPhone = document?.customer?.phone;
  const rawStatus = document?.status;
  const statusLabel = rawStatus === 'completed'
    ? (isReturn ? 'Đã trả' : 'Hoàn thành')
    : rawStatus === 'cancelled'
      ? 'Đã hủy'
      : 'Phiếu tạm';

  const statusBadgeClass = rawStatus === 'completed'
    ? 'border-green-200 bg-green-100 text-green-800'
    : rawStatus === 'cancelled'
      ? 'border-slate-300 bg-slate-100 text-slate-600'
      : 'border-amber-200 bg-amber-100 text-amber-800';

  const footerActions = (
    <div className="flex flex-wrap items-center justify-between gap-3 w-full">
      <div className="flex items-center gap-2">
        {actionError ? <span className="text-xs font-semibold text-red-600">{actionError}</span> : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {isSales && onSelectReturnInvoice ? (
          <button
            type="button"
            className="flex items-center gap-1.5 rounded bg-teal-50 px-4 py-2 text-sm font-bold text-teal-800 hover:bg-teal-100 transition shadow-sm"
            onClick={() => {
              const invoiceId = document.id;
              onClose();
              void onSelectReturnInvoice(invoiceId);
            }}
          >
            <FiRotateCcw size={16} />
            <span>Trả hàng</span>
          </button>
        ) : null}

        {canEdit ? (
          <button
            type="button"
            className="flex items-center gap-1.5 rounded bg-brand px-4 py-2 text-sm font-bold text-white shadow-sm transition hover:bg-brand-dark"
            onClick={() => {
              if (isReturn && onOpenEditReturn && document) {
                onOpenEditReturn(document);
              } else if (isSales && onOpenEditInvoice && document) {
                onOpenEditInvoice(document);
              }
            }}
          >
            <FiEdit2 size={16} />
            <span>{isReturn && document?.status === 'completed' ? 'Điều chỉnh' : 'Chỉnh sửa'}</span>
          </button>
        ) : null}

        {isSales && onOpenInvoiceViewTab ? (
          <button
            type="button"
            className="flex items-center gap-1.5 rounded bg-brand px-4 py-2 text-sm font-bold text-white shadow-sm transition hover:bg-brand-dark"
            onClick={() => {
              if (!document) return;
              onClose();
              onOpenInvoiceViewTab(document);
            }}
          >
            <FiEye size={16} />
            <span>Xem</span>
          </button>
        ) : null}

        {isSales && onShareZalo ? (
          <button
            type="button"
            className="flex items-center gap-1.5 rounded border border-teal-200 bg-teal-50 px-4 py-2 text-sm font-semibold text-teal-800 transition hover:bg-teal-100 disabled:opacity-50 shadow-sm"
            disabled={isSharingZalo}
            onClick={() => void handleShareZalo()}
          >
            <span className="font-bold text-xs bg-teal-700 text-white rounded px-1.5 py-0.5">Zalo</span>
            <span>{isSharingZalo ? 'Đang gửi...' : 'Gửi Zalo'}</span>
          </button>
        ) : null}

        <button
          type="button"
          className="flex items-center gap-1.5 rounded border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-50"
          disabled={isPrinting}
          onClick={() => void handlePrint()}
        >
          <FiPrinter size={16} />
          <span>{isPrinting ? 'Đang tạo...' : 'In'}</span>
        </button>

        <button
          type="button"
          className="rounded border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50"
          onClick={onClose}
        >
          Đóng
        </button>
      </div>
    </div>
  );

  return (
    <ModalShell
      title={title}
      onClose={onClose}
      maxWidthClassName="max-w-4xl"
      contentClassName="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6"
      footer={footerActions}
    >
      {isLoading && !document ? (
        <div className="py-16 text-center text-sm text-slate-500">
          Đang tải chi tiết chứng từ...
        </div>
      ) : document ? (
        <div className="space-y-5 p-1 text-slate-800">
          {/* Header metadata grid */}
          <div className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-4 text-sm sm:grid-cols-4 border border-slate-200">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600">Mã chứng từ</span>
              <div className="mt-0.5 font-bold text-slate-900">{document.code || document.id}</div>
            </div>
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600">Thời gian</span>
              <div className="mt-0.5 font-semibold text-slate-900">
                {formatDateTime(document.invoiceDate || document.createdAt)}
              </div>
            </div>
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600">Nhân viên</span>
              <div className="mt-0.5 font-semibold text-slate-900">{document.staff || 'Quản trị viên'}</div>
            </div>
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600">Trạng thái</span>
              <div className="mt-0.5">
                <span className={`inline-block rounded px-2.5 py-0.5 text-xs font-bold border ${statusBadgeClass}`}>
                  {statusLabel}
                </span>
              </div>
            </div>
            <div className={isReturn ? 'col-span-2' : 'col-span-2'}>
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600">Khách hàng</span>
              <div className="mt-0.5 font-semibold text-slate-900">
                {customerName} {customerPhone ? `(${customerPhone})` : ''}
              </div>
            </div>
            {isReturn ? (
              <div className="col-span-2">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-600">Hóa đơn tham chiếu</span>
                <div className="mt-0.5 font-semibold text-brand">
                  {document.referenceDocumentCode || document.referenceDocumentId || '—'}
                </div>
              </div>
            ) : null}
            <div className="col-span-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600">Ghi chú</span>
              <div className="mt-0.5 italic font-medium text-slate-700">{document.note || '—'}</div>
            </div>
          </div>

          {/* Return items table: HÀNG KHÁCH TRẢ */}
          {isReturn ? (
            <div className="space-y-4">
              <div>
                <h4 className="mb-2 text-sm font-bold uppercase text-slate-800">Hàng khách trả</h4>
                <div className="overflow-x-auto rounded border border-slate-200">
                  <table className="w-full min-w-[760px] text-left text-sm">
                    <thead className="border-b bg-slate-100 font-bold text-slate-800">
                      <tr>
                        <th className="px-3.5 py-2.5 text-center w-10">STT</th>
                        <th className="px-3.5 py-2.5 w-28">Mã SP</th>
                        <th className="px-3.5 py-2.5">Tên SP</th>
                        <th className="px-3.5 py-2.5 text-center w-16">ĐVT</th>
                        <th className="px-3.5 py-2.5 text-right w-16">SL</th>
                        <th className="px-3.5 py-2.5 text-right w-32 min-w-[110px]">Đơn giá</th>
                        <th className="px-3.5 py-2.5 text-right w-28 min-w-[95px]">Giảm giá</th>
                        <th className="px-3.5 py-2.5 text-right w-36 min-w-[130px]">Thành tiền</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {returnItems.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="px-4 py-6 text-center text-slate-600">
                            Không có mặt hàng trả.
                          </td>
                        </tr>
                      ) : (
                        returnItems.map((item, index) => {
                          const discountText = item.discountValue
                            ? item.discountType === 'percent'
                              ? `${formatQty(roundPercent(item.discountValue), { useDot: true })}%`
                              : formatCurrency(item.discountValue)
                            : '—';
                          return (
                            <tr key={item.id || index} className="hover:bg-slate-50">
                              <td className="px-3.5 py-2.5 text-center text-slate-600 font-medium">{index + 1}</td>
                              <td className="px-3.5 py-2.5 font-mono font-semibold text-brand">{item.code || '—'}</td>
                              <td className="px-3.5 py-2.5 font-semibold text-slate-900">{item.name}</td>
                              <td className="px-3.5 py-2.5 text-center text-slate-700">{item.unit || '—'}</td>
                              <td className="px-3.5 py-2.5 text-right font-bold text-slate-900 tabular-nums">{formatQuantity(item.quantity)}</td>
                              <td className="px-3.5 py-2.5 text-right text-slate-800 font-medium font-mono tabular-nums whitespace-nowrap">{formatCurrency(item.basePrice ?? item.price)}</td>
                              <td className="px-3.5 py-2.5 text-right text-slate-700 font-medium font-mono tabular-nums whitespace-nowrap">{discountText}</td>
                              <td className="px-3.5 py-2.5 text-right font-bold text-slate-950 font-mono tabular-nums whitespace-nowrap">{formatCurrency(item.total)}</td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* HÀNG KHÁCH ĐỔI (if any) */}
              {exchangeItems.length > 0 ? (
                <div>
                  <h4 className="mb-2 text-sm font-bold uppercase text-teal-800">Hàng khách đổi</h4>
                  <div className="overflow-x-auto rounded border border-teal-200">
                    <table className="w-full min-w-[760px] text-left text-sm">
                      <thead className="border-b bg-teal-50 font-bold text-teal-950">
                        <tr>
                          <th className="px-3.5 py-2.5 text-center w-10">STT</th>
                          <th className="px-3.5 py-2.5 w-28">Mã SP</th>
                          <th className="px-3.5 py-2.5">Tên SP</th>
                          <th className="px-3.5 py-2.5 text-center w-16">ĐVT</th>
                          <th className="px-3.5 py-2.5 text-right w-16">SL</th>
                          <th className="px-3.5 py-2.5 text-right w-32 min-w-[110px]">Đơn giá</th>
                          <th className="px-3.5 py-2.5 text-right w-28 min-w-[95px]">Giảm giá</th>
                          <th className="px-3.5 py-2.5 text-right w-36 min-w-[130px]">Thành tiền</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-teal-50 bg-white">
                        {exchangeItems.map((item, index) => (
                          <tr key={item.id || index} className="hover:bg-teal-50/50">
                            <td className="px-3.5 py-2.5 text-center text-slate-600 font-medium">{index + 1}</td>
                            <td className="px-3.5 py-2.5 font-mono font-semibold text-brand">{item.code || '—'}</td>
                            <td className="px-3.5 py-2.5 font-semibold text-slate-900">{item.name}</td>
                            <td className="px-3.5 py-2.5 text-center text-slate-700">{item.unit || '—'}</td>
                            <td className="px-3.5 py-2.5 text-right font-bold text-slate-900 tabular-nums">{formatQty(item.quantity)}</td>
                            <td className="px-3.5 py-2.5 text-right text-slate-800 font-medium font-mono tabular-nums whitespace-nowrap">{formatCurrency(item.basePrice ?? item.price)}</td>
                            <td className="px-3.5 py-2.5 text-right text-slate-700 font-medium font-mono tabular-nums whitespace-nowrap">—</td>
                            <td className="px-3.5 py-2.5 text-right font-bold text-slate-950 font-mono tabular-nums whitespace-nowrap">{formatCurrency(item.total)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : null}
            </div>
          ) : (
            /* Sales items table */
            <div>
              <div className="mb-2 flex items-center justify-between">
                <h4 className="text-sm font-bold uppercase tracking-wider text-slate-800">Danh sách hàng hóa</h4>
              </div>
              <div className="overflow-x-auto rounded border border-slate-200">
                <table className="w-full min-w-[760px] text-left text-sm">
                  <thead className="border-b bg-slate-100 font-bold text-slate-800">
                    <tr>
                      <th className="px-3.5 py-2.5 text-center w-10">STT</th>
                      <th className="px-3.5 py-2.5 w-28">Mã hàng</th>
                      <th className="px-3.5 py-2.5">Tên hàng hóa</th>
                      <th className="px-3.5 py-2.5 text-center w-16">ĐVT</th>
                      <th className="px-3.5 py-2.5 text-right w-16">SL</th>
                      <th className="px-3.5 py-2.5 text-right w-32 min-w-[110px]">Đơn giá</th>
                      <th className="px-3.5 py-2.5 text-right w-28 min-w-[95px]">Giảm giá</th>
                      <th className="px-3.5 py-2.5 text-right w-36 min-w-[130px]">Thành tiền</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {items.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-4 py-6 text-center text-slate-500">
                          Không có mặt hàng nào.
                        </td>
                      </tr>
                    ) : (
                      items.map((item, index) => {
                        const itemKey = item.id || item.code;
                        const discountText = item.discountValue
                          ? item.discountType === 'percent'
                            ? `${formatQty(roundPercent(item.discountValue), { useDot: true })}%`
                            : formatCurrency(item.discountValue)
                          : '—';

                        return (
                          <tr key={itemKey || index} className="hover:bg-slate-50">
                            <td className="px-3.5 py-2.5 text-center text-slate-600 font-medium">{index + 1}</td>
                            <td className="px-3.5 py-2.5 font-mono font-semibold text-brand">{item.code || '—'}</td>
                            <td className="px-3.5 py-2.5 font-semibold text-slate-900">
                              {item.name}
                              {item.note ? <span className="block text-xs text-slate-600 font-normal">({item.note})</span> : null}
                            </td>
                            <td className="px-3.5 py-2.5 text-center text-slate-700">{item.unit || '—'}</td>
                            <td className="px-3.5 py-2.5 text-right font-bold text-slate-900 tabular-nums">{formatQty(item.quantity)}</td>
                            <td className="px-3.5 py-2.5 text-right text-slate-800 font-medium font-mono tabular-nums whitespace-nowrap">{formatCurrency(item.basePrice ?? item.price)}</td>
                            <td className="px-3.5 py-2.5 text-right text-slate-700 font-medium font-mono tabular-nums whitespace-nowrap">{discountText}</td>
                            <td className="px-3.5 py-2.5 text-right font-bold text-slate-950 font-mono tabular-nums whitespace-nowrap">{formatCurrency(item.total)}</td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Financial summary breakdown */}
          <div className="flex justify-end pt-2">
            <div className="w-[352px] sm:w-96 space-y-2 text-sm text-slate-700 font-medium">
              {isReturn ? (
                <>
                  <div className="flex justify-between gap-3">
                    <span>Tổng hàng trả:</span>
                    <span className="font-bold text-slate-900 font-mono tabular-nums shrink-0">
                      {formatCurrency(document.returnValue ?? docTotals?.returnValue ?? 0)}
                    </span>
                  </div>
                  {(document.exchangeValue || (docTotals && (docTotals.exchangeValue ?? 0) > 0)) ? (
                    <div className="flex justify-between gap-3">
                      <span>Tổng hàng đổi:</span>
                      <span className="font-semibold text-slate-800 font-mono tabular-nums shrink-0">
                        {formatCurrency(document.exchangeValue ?? docTotals?.exchangeValue ?? 0)}
                      </span>
                    </div>
                  ) : null}
                  {docTotals && docTotals.discountTotal > 0 ? (
                    <div className="flex justify-between gap-3 text-orange-600">
                      <span>Giảm giá:</span>
                      <span className="font-semibold font-mono tabular-nums shrink-0">-{formatCurrency(docTotals.discountTotal)}</span>
                    </div>
                  ) : null}
                  {docTotals && docTotals.feeTotal > 0 ? (
                    <div className="flex justify-between gap-3">
                      <span>Chi phí khác:</span>
                      <span className="font-semibold font-mono tabular-nums shrink-0">{formatCurrency(docTotals.feeTotal)}</span>
                    </div>
                  ) : null}
                  <div className="flex justify-between gap-3 border-t border-slate-200 pt-1.5 text-sm font-bold text-slate-900">
                    <span>Hoàn tiền:</span>
                    <span className="text-teal-700 font-mono tabular-nums shrink-0">
                      {formatCurrency(document.refundAmount ?? docTotals?.refundAmount ?? 0)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span>Công nợ cấn trừ:</span>
                    <span className="font-semibold text-slate-800 font-mono tabular-nums shrink-0">
                      {formatCurrency(document.debtOffsetAmount ?? docTotals?.debtOffsetAmount ?? 0)}
                    </span>
                  </div>
                  {(document.extraPaidAmount || (docTotals && (docTotals.extraPaidAmount ?? 0) > 0)) ? (
                    <div className="flex justify-between gap-3">
                      <span>Khách trả thêm:</span>
                      <span className="font-semibold text-green-700 font-mono tabular-nums shrink-0">
                        {formatCurrency(document.extraPaidAmount ?? docTotals?.extraPaidAmount ?? 0)}
                      </span>
                    </div>
                  ) : null}
                  {(document.extraDebtAmount || (docTotals && (docTotals.extraDebtAmount ?? 0) > 0)) ? (
                    <div className="flex justify-between gap-3">
                      <span>Nợ ghi thêm:</span>
                      <span className="font-semibold text-red-600 font-mono tabular-nums shrink-0">
                        {formatCurrency(document.extraDebtAmount ?? docTotals?.extraDebtAmount ?? 0)}
                      </span>
                    </div>
                  ) : null}
                </>
              ) : (
                <>
                  <div className="flex justify-between gap-3">
                    <span>Tổng tiền hàng:</span>
                    <span className="font-semibold text-slate-800 font-mono tabular-nums shrink-0">
                      {formatCurrency(docTotals ? docTotals.grossTotal : 0)}
                    </span>
                  </div>
                  {docTotals && docTotals.discountTotal > 0 ? (
                    <div className="flex justify-between gap-3 text-orange-600">
                      <span>Giảm giá hóa đơn:</span>
                      <span className="font-semibold font-mono tabular-nums shrink-0">-{formatCurrency(docTotals.discountTotal)}</span>
                    </div>
                  ) : null}
                  {docTotals && docTotals.feeTotal > 0 ? (
                    <div className="flex justify-between gap-3">
                      <span>Chi phí khác:</span>
                      <span className="font-semibold font-mono tabular-nums shrink-0">{formatCurrency(docTotals.feeTotal)}</span>
                    </div>
                  ) : null}
                  {(document.creditUsed || (docTotals && (docTotals.creditUsed ?? 0) > 0)) ? (
                    <div className="flex justify-between gap-3 text-emerald-600">
                      <span>Trừ tiền thừa (Dư có):</span>
                      <span className="font-semibold font-mono tabular-nums shrink-0">
                        -{formatCurrency(document.creditUsed ?? docTotals?.creditUsed ?? 0)}
                      </span>
                    </div>
                  ) : null}
                  <div className="flex justify-between gap-3 border-t border-slate-200 pt-1.5 text-sm font-bold text-slate-900">
                    <span>Khách cần trả:</span>
                    <span className="text-teal-700 font-mono tabular-nums shrink-0">
                      {formatCurrency(document.amountDueAfterCredit ?? docTotals?.amountDueAfterCredit ?? (docTotals ? docTotals.netTotal : 0))}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span>Khách đã trả:</span>
                    <span className="font-semibold text-green-700 font-mono tabular-nums shrink-0">
                      {formatCurrency(docTotals ? docTotals.paidAmount : 0)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span>Còn nợ:</span>
                    <span className="font-semibold text-slate-900 font-mono tabular-nums shrink-0">
                      {formatCurrency(docTotals ? docTotals.remainingAmount : 0)}
                    </span>
                  </div>
                </>
              )}
              <div className="flex justify-between text-slate-700 font-medium pt-0.5">
                <span>Phương thức:</span>
                <span className="font-semibold text-slate-900">
                  {document.paymentMethod === 'bank' ? 'Chuyển khoản' : document.paymentMethod === 'card' ? 'Thẻ' : 'Tiền mặt'}
                </span>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </ModalShell>
  );
}
