import { useEffect, useMemo, memo } from 'react';
import { createPortal } from 'react-dom';
import { FiPrinter, FiEdit2, FiX, FiCheckSquare, FiCheck, FiAlertTriangle } from 'react-icons/fi';
import { formatDateTime, formatQty } from '../../lib/format';
import type { InventoryCheckState } from '../../types/sales';

export interface InventoryCheckDetailModalProps {
  check: InventoryCheckState | null;
  isOpen: boolean;
  onClose: () => void;
  staffName?: string;
  onEditCheck?: (check: InventoryCheckState) => void;
  onPrint?: (check: InventoryCheckState) => void;
}

export const InventoryCheckDetailModal = memo(function InventoryCheckDetailModal({
  check,
  isOpen,
  onClose,
  staffName = 'Quản trị viên',
  onEditCheck,
  onPrint
}: InventoryCheckDetailModalProps) {
  // Handle ESC key to close modal
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const items = check?.items ?? [];

  const summary = useMemo(() => {
    let matchedCount = 0;
    let excessCount = 0; // lệch tăng
    let deficitCount = 0; // lệch giảm
    let totalSystemQty = 0;
    let totalActualQty = 0;
    let totalDiffQty = 0;

    items.forEach((item) => {
      const sysQty = Number(item.systemQuantity ?? 0) || 0;
      const actQty = Number(item.quantity ?? item.countedQuantity ?? 0) || 0;
      const diff = actQty - sysQty;

      totalSystemQty += sysQty;
      totalActualQty += actQty;
      totalDiffQty += diff;

      if (diff === 0) {
        matchedCount += 1;
      } else if (diff > 0) {
        excessCount += 1;
      } else {
        deficitCount += 1;
      }
    });

    return {
      totalItems: items.length,
      matchedCount,
      excessCount,
      deficitCount,
      totalSystemQty,
      totalActualQty,
      totalDiffQty
    };
  }, [items]);

  if (!isOpen || !check) return null;

  const isDraft = check.status === 'draft';
  const isCompleted = check.status === 'completed';

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 select-none bg-black/40 backdrop-blur-sm animate-in fade-in duration-150 cursor-pointer"
      style={{ contain: 'paint' }}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Phiếu kiểm kho ${check.code || check.id}`}
        className="relative flex flex-col w-full max-w-4xl max-h-[82vh] rounded-[24px] bg-white shadow-2xl border border-black/[0.08] overflow-hidden transform-gpu will-change-transform animate-in zoom-in-95 duration-150 text-[13px] text-[#1C1C1E] cursor-default"
        onClick={(e) => e.stopPropagation()}
      >
        {/* ================= HEADER ================= */}
        <header className="flex items-center justify-between px-5 py-3.5 border-b border-black/[0.06] bg-[#F9F9FB] shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-[11px] bg-[#007AFF]/10 text-[#007AFF] flex items-center justify-center shrink-0">
              <FiCheckSquare className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="font-bold text-[16px] text-[#1C1C1E] tracking-tight truncate">
                  Phiếu kiểm kho {check.code || check.id}
                </h2>
                {isCompleted ? (
                  <span className="px-2.5 py-0.5 rounded-full bg-[#34C759]/15 text-[#248A3D] font-bold text-[11px] tracking-wide shrink-0">
                    Đã cân bằng
                  </span>
                ) : isDraft ? (
                  <span className="px-2.5 py-0.5 rounded-full bg-[#FF9500]/15 text-[#B25000] font-bold text-[11px] tracking-wide shrink-0">
                    Phiếu tạm
                  </span>
                ) : (
                  <span className="px-2.5 py-0.5 rounded-full bg-[#8E8E93]/15 text-[#636366] font-bold text-[11px] tracking-wide shrink-0">
                    Đã hủy
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 text-[11.5px] text-[#8E8E93] mt-0.5">
                <span>{formatDateTime(check.createdAt)}</span>
                <span>•</span>
                <span>Kho: {check.warehouseCode || 'Kho chung'}</span>
                <span>•</span>
                <span>Người tạo: {staffName}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onPrint && (
              <button
                type="button"
                onClick={() => onPrint(check)}
                className="ios-press flex items-center justify-center w-8 h-8 rounded-full bg-black/[0.05] hover:bg-black/[0.1] text-[#1C1C1E] cursor-pointer transition"
                title="In phiếu kiểm kho"
              >
                <FiPrinter className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng"
              className="ios-press flex items-center justify-center w-8 h-8 rounded-full bg-black/[0.05] hover:bg-black/[0.1] text-[#8E8E93] hover:text-[#1C1C1E] cursor-pointer transition ml-1"
              title="Đóng"
            >
              <FiX className="w-4 h-4 stroke-[2.5]" />
            </button>
          </div>
        </header>

        {/* ================= SUMMARY STATS CARDS ================= */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-4 bg-[#F2F2F7] border-b border-black/[0.06] shrink-0">
          <div className="p-3 rounded-[14px] bg-white border border-black/[0.06] shadow-sm">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#8E8E93]">Tổng mặt hàng</div>
            <div className="text-[17px] font-extrabold text-[#1C1C1E] font-mono tabular-nums mt-0.5">
              {summary.totalItems}
            </div>
          </div>

          <div className="p-3 rounded-[14px] bg-white border border-black/[0.06] shadow-sm">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#34C759]">Khớp số lượng</div>
            <div className="text-[17px] font-extrabold text-[#34C759] font-mono tabular-nums mt-0.5">
              {summary.matchedCount}
            </div>
          </div>

          <div className="p-3 rounded-[14px] bg-white border border-black/[0.06] shadow-sm">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#007AFF]">Lệch tăng (+)</div>
            <div className="text-[17px] font-extrabold text-[#007AFF] font-mono tabular-nums mt-0.5">
              {summary.excessCount > 0 ? `+${summary.excessCount}` : summary.excessCount}
            </div>
          </div>

          <div className="p-3 rounded-[14px] bg-white border border-black/[0.06] shadow-sm">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#FF3B30]">Lệch giảm (-)</div>
            <div className="text-[17px] font-extrabold text-[#FF3B30] font-mono tabular-nums mt-0.5">
              {summary.deficitCount > 0 ? `-${summary.deficitCount}` : summary.deficitCount}
            </div>
          </div>
        </div>

        {/* ================= ITEMS TABLE ================= */}
        <div className="flex-1 overflow-y-auto min-h-0 bg-white custom-scrollbar">
          {items.length === 0 ? (
            <div className="p-10 text-center text-[#8E8E93]">
              Chưa có mặt hàng nào trong phiếu kiểm kho này.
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
                  <th className="py-2.5 px-3 w-28 text-right">Tồn thực tế</th>
                  <th className="py-2.5 pr-4 pl-3 w-28 text-right">Chênh lệch</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.04]">
                {items.map((item, idx) => {
                  const sysQty = Number(item.systemQuantity ?? 0) || 0;
                  const actQty = Number(item.quantity ?? item.countedQuantity ?? 0) || 0;
                  const diff = actQty - sysQty;

                  return (
                    <tr key={item.id || idx} className="hover:bg-blue-50/30 transition-colors">
                      <td className="py-2.5 px-3.5 text-center text-[#8E8E93] font-mono text-[11.5px]">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-3 font-mono font-semibold text-[#007AFF]">
                        {item.code}
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-[#1C1C1E]">
                        <div>{item.name}</div>
                        {item.note && (
                          <div className="text-[11px] text-[#8E8E93] italic">{item.note}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center text-[#636366]">
                        {item.unit || 'Cái'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#636366]">
                        {formatQty(sysQty)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums text-[#1C1C1E]">
                        {formatQty(actQty)}
                      </td>
                      <td className="py-2.5 pr-4 pl-3 text-right font-mono font-extrabold tabular-nums">
                        {diff > 0 ? (
                          <span className="text-[#007AFF] bg-blue-50 px-2 py-0.5 rounded-full inline-block">
                            +{formatQty(diff)}
                          </span>
                        ) : diff < 0 ? (
                          <span className="text-[#FF3B30] bg-rose-50 px-2 py-0.5 rounded-full inline-block">
                            {formatQty(diff)}
                          </span>
                        ) : (
                          <span className="text-[#8E8E93] bg-neutral-100 px-2 py-0.5 rounded-full inline-block">
                            0
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* ================= FOOTER ================= */}
        <footer className="flex flex-col sm:flex-row items-center justify-between gap-3 px-5 py-3 border-t border-black/[0.06] bg-[#F9F9FB] shrink-0">
          <div className="text-[12px] text-[#636366]">
            {check.note ? (
              <span className="italic">Ghi chú: {check.note}</span>
            ) : (
              <span>Tổng chênh lệch số lượng: <strong className="font-mono text-[#1C1C1E]">{formatQty(summary.totalDiffQty)}</strong></span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {isDraft && onEditCheck && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEditCheck(check);
                }}
                className="ios-press flex items-center gap-1.5 h-8 px-4 rounded-full bg-[#007AFF] hover:bg-[#0056B3] text-white font-bold text-[12.5px] shadow-sm shadow-blue-500/20 cursor-pointer transition"
              >
                <FiEdit2 className="w-3.5 h-3.5" />
                <span>Tiếp tục kiểm</span>
              </button>
            )}
          </div>
        </footer>
      </div>
    </div>,
    document.body
  );
});
