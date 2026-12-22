import { useEffect, useRef, useState } from 'react';
import { FiCalendar } from 'react-icons/fi';

export type DatePreset = 'TODAY' | 'YESTERDAY' | 'LAST_7_DAYS' | 'THIS_MONTH' | 'LAST_MONTH' | 'ALL' | 'CUSTOM';

export function getDateRangeForPreset(preset: DatePreset): { startDate: string; endDate: string } {
  const today = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const formatYMD = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  switch (preset) {
    case 'TODAY': {
      const s = formatYMD(today);
      return { startDate: s, endDate: s };
    }
    case 'YESTERDAY': {
      const y = new Date(today);
      y.setDate(today.getDate() - 1);
      const s = formatYMD(y);
      return { startDate: s, endDate: s };
    }
    case 'LAST_7_DAYS': {
      const d7 = new Date(today);
      d7.setDate(today.getDate() - 6);
      return { startDate: formatYMD(d7), endDate: formatYMD(today) };
    }
    case 'THIS_MONTH': {
      const first = new Date(today.getFullYear(), today.getMonth(), 1);
      return { startDate: formatYMD(first), endDate: formatYMD(today) };
    }
    case 'LAST_MONTH': {
      const first = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      const last = new Date(today.getFullYear(), today.getMonth(), 0);
      return { startDate: formatYMD(first), endDate: formatYMD(last) };
    }
    case 'ALL':
    default:
      return { startDate: '', endDate: '' };
  }
}

export interface IosDateFilterPopoverProps {
  isOpen: boolean;
  onClose: () => void;
  preset: DatePreset;
  startDate: string;
  endDate: string;
  onApply: (preset: DatePreset, startDate: string, endDate: string) => void;
  onReset: () => void;
  title?: string;
  className?: string;
  triggerRef?: React.RefObject<HTMLElement | null>;
}

export function IosDateFilterPopover({
  isOpen,
  onClose,
  preset,
  startDate,
  endDate,
  onApply,
  onReset,
  title = 'Lọc theo thời gian',
  className = '',
  triggerRef
}: IosDateFilterPopoverProps) {
  const [tempPreset, setTempPreset] = useState<DatePreset>(preset);
  const [tempStartDate, setTempStartDate] = useState(startDate);
  const [tempEndDate, setTempEndDate] = useState(endDate);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isOpen) {
      setTempPreset(preset);
      setTempStartDate(startDate);
      setTempEndDate(endDate);
    }
  }, [isOpen, preset, startDate, endDate]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (!isOpen) return;
      const target = event.target as Node;
      if (
        popoverRef.current &&
        !popoverRef.current.contains(target) &&
        (!triggerRef?.current || !triggerRef.current.contains(target)) &&
        !(target instanceof Element && target.closest('[data-date-filter-trigger="true"]'))
      ) {
        onClose();
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen, onClose, triggerRef]);

  if (!isOpen) return null;

  const handleSelectPreset = (p: DatePreset) => {
    setTempPreset(p);
    const range = getDateRangeForPreset(p);
    setTempStartDate(range.startDate);
    setTempEndDate(range.endDate);
  };

  const handleCustomDateChange = (start: string, end: string) => {
    setTempPreset('CUSTOM');
    setTempStartDate(start);
    setTempEndDate(end);
  };

  return (
    <div
      ref={popoverRef}
      className={`ipados-popover absolute top-[38px] left-0 z-50 w-[320px] sm:w-[340px] rounded-[24px] p-4 space-y-3.5 bg-white/95 backdrop-blur-2xl border border-black/[0.08] shadow-2xl animate-in fade-in zoom-in-95 duration-150 select-none ${className}`}
    >
      {/* Header Popover: Tiêu đề + Nút Đóng */}
      <div className="flex items-center justify-between pb-1 border-b border-black/[0.05]">
        <div className="flex items-center gap-1.5">
          <span className="w-6 h-6 rounded-[7px] bg-[#007AFF]/[0.12] text-[#007AFF] flex items-center justify-center">
            <FiCalendar className="w-3.5 h-3.5" />
          </span>
          <span className="font-bold text-[14px] text-[#1C1C1E] tracking-tight">{title}</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="ios-press w-6 h-6 rounded-full bg-[#767680]/[0.12] hover:bg-[#767680]/[0.2] text-[#636366] text-xs font-bold flex items-center justify-center cursor-pointer"
        >
          ✕
        </button>
      </div>

      {/* KHỐI 1: CÁC MỐC CHỌN NHANH 1-CHẠM (QUICK PRESETS) */}
      <div className="space-y-1.5">
        <label className="text-[10px] font-bold uppercase tracking-wider text-[#8E8E93] pl-1 block">
          MỐC NHANH
        </label>
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => handleSelectPreset('TODAY')}
            className={`ios-press h-[30px] rounded-[9px] text-[12px] flex items-center justify-center cursor-pointer transition ${
              tempPreset === 'TODAY'
                ? 'bg-[#007AFF] text-white font-bold shadow-sm'
                : 'bg-[#767680]/[0.08] text-[#1C1C1E] font-semibold hover:bg-[#767680]/[0.14]'
            }`}
          >
            Hôm nay
          </button>
          <button
            type="button"
            onClick={() => handleSelectPreset('YESTERDAY')}
            className={`ios-press h-[30px] rounded-[9px] text-[12px] flex items-center justify-center cursor-pointer transition ${
              tempPreset === 'YESTERDAY'
                ? 'bg-[#007AFF] text-white font-bold shadow-sm'
                : 'bg-[#767680]/[0.08] text-[#1C1C1E] font-semibold hover:bg-[#767680]/[0.14]'
            }`}
          >
            Hôm qua
          </button>
          <button
            type="button"
            onClick={() => handleSelectPreset('LAST_7_DAYS')}
            className={`ios-press h-[30px] rounded-[9px] text-[12px] flex items-center justify-center cursor-pointer transition ${
              tempPreset === 'LAST_7_DAYS'
                ? 'bg-[#007AFF] text-white font-bold shadow-sm'
                : 'bg-[#767680]/[0.08] text-[#1C1C1E] font-semibold hover:bg-[#767680]/[0.14]'
            }`}
          >
            7 ngày qua
          </button>
          <button
            type="button"
            onClick={() => handleSelectPreset('THIS_MONTH')}
            className={`ios-press h-[30px] rounded-[9px] text-[12px] flex items-center justify-center cursor-pointer transition ${
              tempPreset === 'THIS_MONTH'
                ? 'bg-[#007AFF] text-white font-bold shadow-sm'
                : 'bg-[#767680]/[0.08] text-[#1C1C1E] font-semibold hover:bg-[#767680]/[0.14]'
            }`}
          >
            Tháng này
          </button>
          <button
            type="button"
            onClick={() => handleSelectPreset('LAST_MONTH')}
            className={`ios-press h-[30px] rounded-[9px] text-[12px] flex items-center justify-center cursor-pointer transition ${
              tempPreset === 'LAST_MONTH'
                ? 'bg-[#007AFF] text-white font-bold shadow-sm'
                : 'bg-[#767680]/[0.08] text-[#1C1C1E] font-semibold hover:bg-[#767680]/[0.14]'
            }`}
          >
            Tháng trước
          </button>
          <button
            type="button"
            onClick={() => handleSelectPreset('ALL')}
            className={`ios-press h-[30px] rounded-[9px] text-[12px] flex items-center justify-center cursor-pointer transition ${
              tempPreset === 'ALL'
                ? 'bg-[#007AFF] text-white font-bold shadow-sm'
                : 'bg-[#767680]/[0.08] text-[#1C1C1E] font-semibold hover:bg-[#767680]/[0.14]'
            }`}
          >
            Tất cả
          </button>
        </div>
      </div>

      {/* KHỐI 2: KHOẢNG NGÀY TÙY CHỌN (APPLE INSET FORM) */}
      <div className="space-y-1.5">
        <label className="text-[10px] font-bold uppercase tracking-wider text-[#8E8E93] pl-1 block">
          KHOẢNG NGÀY CỤ THỂ
        </label>
        <div className="rounded-[14px] bg-[#F2F2F7] border border-black/[0.06] overflow-hidden divide-y divide-black/[0.05]">
          {/* Từ ngày */}
          <div className="flex items-center justify-between px-3 py-2 bg-white/70">
            <span className="text-[12px] text-[#636366] font-medium">Từ ngày:</span>
            <input
              type="date"
              value={tempStartDate}
              onChange={(e) => handleCustomDateChange(e.target.value, tempEndDate)}
              className="bg-transparent text-[12.5px] font-bold text-[#1C1C1E] tabular-nums focus:outline-none cursor-pointer"
            />
          </div>
          {/* Đến ngày */}
          <div className="flex items-center justify-between px-3 py-2 bg-white/70">
            <span className="text-[12px] text-[#636366] font-medium">Đến ngày:</span>
            <input
              type="date"
              value={tempEndDate}
              onChange={(e) => handleCustomDateChange(tempStartDate, e.target.value)}
              className="bg-transparent text-[12.5px] font-bold text-[#1C1C1E] tabular-nums focus:outline-none cursor-pointer"
            />
          </div>
        </div>
      </div>

      {/* KHỐI 3: NÚT THAO TÁC THIẾT LẬP LẠI & ÁP DỤNG */}
      <div className="flex items-center justify-between pt-1 gap-2 border-t border-black/[0.05]">
        <button
          type="button"
          onClick={() => {
            handleSelectPreset('ALL');
            onReset();
          }}
          className="ios-press px-3 py-1.5 rounded-[10px] text-[12px] font-semibold text-[#8E8E93] hover:text-[#1C1C1E] hover:bg-black/[0.04] cursor-pointer"
        >
          Thiết lập lại
        </button>
        <button
          type="button"
          onClick={() => {
            onApply(tempPreset, tempStartDate, tempEndDate);
            onClose();
          }}
          className="ios-press px-4 py-1.5 rounded-[10px] bg-[#007AFF] hover:bg-[#0056B3] text-white text-[12.5px] font-bold shadow-sm cursor-pointer"
        >
          Áp dụng
        </button>
      </div>
    </div>
  );
}
