import { useState, useEffect, useMemo } from 'react';
import { FiX, FiPrinter, FiCalendar, FiAlertCircle } from 'react-icons/fi';

export interface CustomerHistoryPrintModalProps {
  onClose: () => void;
  onPrint: (fromDate: string, toDate: string, filter?: 'all' | 'sales' | 'return') => Promise<void> | void;
  initialFilter?: 'all' | 'sales' | 'return';
  isPrinting?: boolean;
  customerName?: string;
  customerCode?: string;
}

const DATE_PRESETS = [
  { key: '7days' as const, label: '7 ngày gần nhất' },
  { key: '1month' as const, label: '1 tháng gần nhất' },
  { key: '1year' as const, label: '1 năm gần nhất' },
  { key: 'custom' as const, label: 'Tùy chọn khoảng thời gian' }
];

export function CustomerHistoryPrintModal({
  onClose,
  onPrint,
  initialFilter = 'all',
  isPrinting,
  customerName,
  customerCode
}: CustomerHistoryPrintModalProps) {
  const [mode, setMode] = useState<'7days' | '1month' | '1year' | 'custom'>('1month');
  const [filter, setFilter] = useState<'all' | 'sales' | 'return'>(initialFilter);
  const [errorMessage, setErrorMessage] = useState('');

  // Default custom date range: past 30 days to today
  const todayStr = useMemo(() => {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }, []);

  const monthAgoStr = useMemo(() => {
    const d = new Date();
    d.setMonth(d.getMonth() - 1);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }, []);

  const [customFrom, setCustomFrom] = useState(monthAgoStr);
  const [customTo, setCustomTo] = useState(todayStr);

  // Esc key & body scroll lock
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    const originalOverflow = document.body.style.overflow;
    const originalOverscroll = document.body.style.overscrollBehaviorY;
    document.body.style.overflow = 'hidden';
    document.body.style.overscrollBehaviorY = 'contain';
    return () => {
      document.body.style.overflow = originalOverflow;
      document.body.style.overscrollBehaviorY = originalOverscroll;
    };
  }, []);

  const resolveDates = (): { fromStr: string; toStr: string } | null => {
    let startD = new Date();
    let endD = new Date();

    if (mode === '7days') {
      startD.setDate(startD.getDate() - 6);
    } else if (mode === '1month') {
      startD.setMonth(startD.getMonth() - 1);
    } else if (mode === '1year') {
      startD.setFullYear(startD.getFullYear() - 1);
    } else {
      if (!customFrom || !customTo) {
        setErrorMessage('Vui lòng chọn đầy đủ ngày bắt đầu và ngày kết thúc.');
        return null;
      }
      if (customFrom > customTo) {
        setErrorMessage('Ngày bắt đầu không được lớn hơn ngày kết thúc.');
        return null;
      }
      return { fromStr: customFrom, toStr: customTo };
    }

    const pad = (n: number) => String(n).padStart(2, '0');
    const fromStr = `${startD.getFullYear()}-${pad(startD.getMonth() + 1)}-${pad(startD.getDate())}`;
    const toStr = `${endD.getFullYear()}-${pad(endD.getMonth() + 1)}-${pad(endD.getDate())}`;
    return { fromStr, toStr };
  };

  const handleSubmit = async () => {
    setErrorMessage('');
    const dates = resolveDates();
    if (!dates) return;

    try {
      await onPrint(dates.fromStr, dates.toStr, filter);
      onClose();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Không thể in lịch sử lúc này.');
    }
  };

  const isLoading = isPrinting;

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/45 backdrop-blur-sm p-3 sm:p-4 select-none animate-in fade-in duration-150 overscroll-contain"
      onClick={onClose}
      role="presentation"
    >
      <div
        className="ipados-sheet w-full max-w-[440px] bg-[#F2F2F7] rounded-[24px] border border-[#E5E5EA] shadow-2xl overflow-hidden flex flex-col animate-sheet-in text-[#1C1C1E] overscroll-contain"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="In lịch sử mua hàng"
      >
        {/* Header */}
        <header className="h-[52px] px-5 bg-white border-b border-[#E5E5EA] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-[10px] bg-[#007AFF]/10 text-[#007AFF] flex items-center justify-center shrink-0">
              <FiPrinter size={16} />
            </span>
            <div className="min-w-0">
              <h2 className="font-bold text-[15.5px] text-[#1C1C1E] tracking-tight truncate">
                In lịch sử mua hàng
              </h2>
              {customerName ? (
                <p className="text-[11px] text-[#8E8E93] truncate max-w-[260px] font-medium leading-none mt-0.5">
                  {customerName} {customerCode ? `• ${customerCode}` : ''}
                </p>
              ) : null}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            title="Đóng (Esc)"
            className="w-8 h-8 rounded-full bg-[#F2F2F7] hover:bg-[#E5E5EA] active:bg-[#D1D1D6] text-[#636366] hover:text-[#1C1C1E] flex items-center justify-center font-bold text-xs cursor-pointer transition shrink-0"
          >
            <FiX size={16} />
          </button>
        </header>

        {/* Form Body */}
        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto custom-scrollbar">
          {errorMessage ? (
            <div className="p-3 rounded-[14px] bg-rose-50 border border-rose-200 text-[12.5px] font-medium text-[#FF3B30] flex items-center gap-2 animate-in fade-in">
              <FiAlertCircle size={16} className="shrink-0" />
              <span>{errorMessage}</span>
            </div>
          ) : null}

          {/* 1. Khoảng thời gian */}
          <div>
            <label className="text-[11px] font-bold uppercase tracking-wider text-[#8E8E93] px-1 mb-1.5 block">
              Khoảng thời gian
            </label>
            <div className="bg-white rounded-[16px] border border-[#E5E5EA] divide-y divide-[#E5E5EA] overflow-hidden shadow-sm">
              {DATE_PRESETS.map((opt) => {
                const isSelected = mode === opt.key;
                return (
                  <label
                    key={opt.key}
                    className={`flex items-center px-3.5 py-2.5 cursor-pointer transition-colors ${
                      isSelected ? 'bg-[#007AFF]/[0.04]' : 'hover:bg-black/[0.02]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-[18px] h-[18px] rounded-full border flex items-center justify-center shrink-0 transition-all ${
                          isSelected ? 'border-[#007AFF] bg-[#007AFF]' : 'border-[#C7C7CC] bg-white'
                        }`}
                      >
                        {isSelected && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                      </div>
                      <input
                        type="radio"
                        name="history-date-mode"
                        checked={isSelected}
                        onChange={() => {
                          setMode(opt.key);
                          setErrorMessage('');
                        }}
                        className="sr-only"
                      />
                      <span
                        className={`text-[13px] ${
                          isSelected ? 'font-bold text-[#1C1C1E]' : 'font-medium text-[#3A3A3C]'
                        }`}
                      >
                        {opt.label}
                      </span>
                    </div>
                  </label>
                );
              })}

              {/* Tùy chọn khoảng thời gian chi tiết */}
              {mode === 'custom' && (
                <div className="p-3 bg-[#F9F9FB] border-t border-[#E5E5EA] space-y-2 animate-in fade-in duration-150">
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="text-[11px] font-semibold text-[#8E8E93] mb-1 flex items-center gap-1">
                        <FiCalendar size={12} />
                        <span>Từ ngày</span>
                      </label>
                      <input
                        type="date"
                        value={customFrom}
                        onChange={(e) => {
                          setCustomFrom(e.target.value);
                          setErrorMessage('');
                        }}
                        className="w-full h-9 px-2.5 rounded-[10px] bg-white border border-[#D1D1D6] focus:border-[#007AFF] focus:ring-2 focus:ring-[#007AFF]/15 text-[12.5px] font-mono font-medium text-[#1C1C1E] outline-none transition"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-[#8E8E93] mb-1 flex items-center gap-1">
                        <FiCalendar size={12} />
                        <span>Đến ngày</span>
                      </label>
                      <input
                        type="date"
                        value={customTo}
                        onChange={(e) => {
                          setCustomTo(e.target.value);
                          setErrorMessage('');
                        }}
                        className="w-full h-9 px-2.5 rounded-[10px] bg-white border border-[#D1D1D6] focus:border-[#007AFF] focus:ring-2 focus:ring-[#007AFF]/15 text-[12.5px] font-mono font-medium text-[#1C1C1E] outline-none transition"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 2. Loại chứng từ */}
          <div>
            <label className="text-[11px] font-bold uppercase tracking-wider text-[#8E8E93] px-1 mb-1.5 block">
              Loại chứng từ
            </label>
            <div className="grid grid-cols-3 gap-1 p-1 rounded-[12px] bg-[#E5E5EA] text-[12.5px] font-semibold">
              {[
                { key: 'all' as const, label: 'Tất cả' },
                { key: 'sales' as const, label: 'Phiếu mua' },
                { key: 'return' as const, label: 'Phiếu trả' }
              ].map((item) => {
                const isSelected = filter === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setFilter(item.key)}
                    className={`ios-press h-[34px] rounded-[9px] transition-all flex items-center justify-center cursor-pointer ${
                      isSelected
                        ? 'bg-white text-[#007AFF] font-bold shadow-sm'
                        : 'text-[#636366] hover:text-[#1C1C1E]'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer: Rút gọn tối đa, chỉ các nút thao tác */}
        <footer className="px-5 py-3.5 bg-white border-t border-[#E5E5EA] flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="btn-press h-[36px] min-h-[36px] px-4 rounded-[10px] bg-white border border-[#D1D1D6] hover:bg-[#F2F2F7] active:bg-[#E5E5EA] text-[#1C1C1E] font-medium text-[13px] cursor-pointer transition"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={isLoading}
            onClick={handleSubmit}
            className="btn-press h-[36px] min-h-[36px] px-4 sm:px-5 rounded-[10px] bg-[#007AFF] hover:bg-[#0062cc] active:bg-[#0051a8] text-white font-bold text-[13px] flex items-center gap-2 shadow-sm shadow-blue-500/25 cursor-pointer disabled:opacity-50 transition"
          >
            <FiPrinter size={15} />
            <span>{isLoading ? 'Đang chuẩn bị...' : 'In lịch sử'}</span>
          </button>
        </footer>
      </div>
    </div>
  );
}
