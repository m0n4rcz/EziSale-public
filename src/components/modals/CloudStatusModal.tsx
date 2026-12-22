import React, { useState, useEffect } from 'react';
import { getCloudStatus, reloadCloudData, type CloudStatusInfo } from '../../lib/api';
import { FiDatabase, FiCheckCircle, FiAlertCircle, FiRefreshCw, FiHardDrive, FiServer, FiX } from 'react-icons/fi';

type CloudStatusModalProps = {
  isOpen: boolean;
  onClose: () => void;
  onRefreshData?: () => void;
};

export function CloudStatusModal({ isOpen, onClose, onRefreshData }: CloudStatusModalProps) {
  const [status, setStatus] = useState<CloudStatusInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [error, setError] = useState('');

  const fetchStatus = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getCloudStatus();
      setStatus(data);
    } catch (err: any) {
      setError(err?.message || 'Không thể kiểm tra trạng thái cơ sở dữ liệu cục bộ.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      void fetchStatus();
    }
  }, [isOpen]);

  const handleReloadData = async () => {
    setReloading(true);
    try {
      await reloadCloudData();
      await fetchStatus();
      if (onRefreshData) {
        onRefreshData();
      }
    } catch (err: any) {
      setError(err?.message || 'Không thể nạp lại dữ liệu từ SQLite.');
    } finally {
      setReloading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[250] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Trạng thái cơ sở dữ liệu"
        className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150"
      >
        {/* Header */}
        <div className="bg-gradient-to-r from-teal-800 to-teal-900 px-4 sm:px-6 py-3.5 text-white flex items-center justify-between">
          <div className="flex items-center gap-3 min-w-0 pr-2">
            <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center text-teal-200 shrink-0">
              <FiDatabase size={22} />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-white truncate">Trạng thái Cơ sở dữ liệu</h3>
              <p className="text-xs text-teal-200 truncate">SQLite WAL Cục bộ &amp; Multi-Tenant</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="w-9 h-9 min-w-[36px] rounded-xl flex items-center justify-center text-white/80 hover:text-white hover:bg-white/10 active:bg-white/20 transition cursor-pointer shrink-0"
          >
            <FiX size={20} />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-6 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
              <FiAlertCircle className="shrink-0 text-rose-600 mt-0.5" size={16} />
              <span>{error}</span>
            </div>
          )}

          {loading && !status ? (
            <div className="py-8 flex flex-col items-center justify-center gap-3 text-slate-500">
              <span className="w-8 h-8 rounded-full border-2 border-teal-600/20 border-t-teal-600 animate-spin"></span>
              <span className="text-sm">Đang kiểm tra kết nối cơ sở dữ liệu cục bộ...</span>
            </div>
          ) : status ? (
            <div className="space-y-4 text-sm">
              {/* Connection Banner */}
              <div className="p-3.5 sm:p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping shrink-0"></div>
                  <div className="min-w-0">
                    <div className="font-bold text-emerald-900 flex items-center gap-1.5 truncate">
                      <FiCheckCircle className="text-emerald-600 shrink-0" />
                      <span className="truncate">SQLite Cục Bộ Hoạt Động Tốt</span>
                    </div>
                    <div className="text-xs text-emerald-700 mt-0.5 truncate">
                      Chế độ: {status.region} &bull; Phản hồi: <span className="font-bold tabular-nums">{status.latencyMs}ms</span>
                    </div>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-600 text-white shrink-0">
                  LOCAL
                </span>
              </div>

              {/* Tenant & DB Details */}
              <div className="bg-slate-50 rounded-xl p-3.5 sm:p-4 border border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between text-xs border-b border-slate-200 pb-2">
                  <span className="text-slate-500 flex items-center gap-1.5 shrink-0">
                    <FiServer size={14} /> Cơ sở đang hoạt động
                  </span>
                  <span className="font-bold text-slate-900 text-sm truncate max-w-[180px] text-right">
                    [{status.tenantCode}] {status.tenantName}
                  </span>
                </div>

                {status.storagePath && (
                  <div className="flex items-center justify-between text-xs border-b border-slate-200 pb-2">
                    <span className="text-slate-500 flex items-center gap-1.5 shrink-0">
                      <FiHardDrive size={14} /> Tệp dữ liệu SQLite
                    </span>
                    <span className="font-mono text-[11px] text-teal-800 max-w-[220px] truncate text-right" title={status.storagePath}>
                      {status.storagePath}
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500 shrink-0">Lần lưu gần nhất</span>
                  <span className="text-slate-700 text-right truncate">
                    {status.savedAt ? new Date(status.savedAt).toLocaleString('vi-VN') : 'Đã đồng bộ mới nhất'}
                  </span>
                </div>
              </div>

              {/* Data Summary Grid */}
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                  Thống kê dữ liệu ({status.tenantCode})
                </h4>
                <div className="grid grid-cols-2 gap-2 text-center">
                  <div className="p-3 bg-white rounded-xl border border-slate-200 shadow-sm">
                    <div className="text-xs text-slate-500">Hóa đơn hoàn tất</div>
                    <div className="text-lg font-bold text-slate-900 mt-0.5 tabular-nums">
                      {status.stats.invoiceCount}
                    </div>
                  </div>
                  <div className="p-3 bg-white rounded-xl border border-slate-200 shadow-sm">
                    <div className="text-xs text-slate-500">Doanh thu tích lũy</div>
                    <div className="text-lg font-bold text-teal-700 mt-0.5 tabular-nums truncate">
                      {status.stats.revenue.toLocaleString('vi-VN')} đ
                    </div>
                  </div>
                  <div className="p-3 bg-white rounded-xl border border-slate-200 shadow-sm">
                    <div className="text-xs text-slate-500">Tổng sản phẩm</div>
                    <div className="text-lg font-bold text-slate-900 mt-0.5 tabular-nums">
                      {status.stats.productCount} SP
                    </div>
                  </div>
                  <div className="p-3 bg-white rounded-xl border border-slate-200 shadow-sm">
                    <div className="text-xs text-slate-500">Tổng khách hàng</div>
                    <div className="text-lg font-bold text-slate-900 mt-0.5 tabular-nums">
                      {status.stats.customerCount} KH
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : null}
        </div>

        {/* Footer */}
        <div className="bg-slate-50 px-4 sm:px-6 py-3 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-3">
          <button
            type="button"
            disabled={loading || reloading}
            onClick={fetchStatus}
            className="flex items-center justify-center gap-1.5 h-10 min-h-[40px] px-3.5 rounded-xl text-xs sm:text-sm font-bold text-slate-700 hover:text-slate-900 hover:bg-slate-200/60 active:bg-slate-200 transition cursor-pointer disabled:opacity-50"
          >
            <FiRefreshCw className={loading ? 'animate-spin' : ''} size={15} />
            Kiểm tra lại
          </button>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={loading || reloading}
              onClick={handleReloadData}
              className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 h-10 min-h-[40px] px-4 rounded-xl text-xs sm:text-sm font-bold text-teal-700 bg-teal-50 hover:bg-teal-100 border border-teal-200 active:bg-teal-200 transition cursor-pointer disabled:opacity-50"
            >
              {reloading ? (
                <>
                  <span className="w-3 h-3 rounded-full border-2 border-teal-600/20 border-t-teal-600 animate-spin"></span>
                  Đang nạp lại...
                </>
              ) : (
                'Nạp lại dữ liệu'
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
