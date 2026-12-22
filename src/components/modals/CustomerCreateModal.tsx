import { useEffect, useRef, useState } from 'react';
import { FiUser } from 'react-icons/fi';
import { useIsMobile } from '../../hooks/useIsMobile';

type CustomerCreateModalProps = {
  onClose: () => void;
  onSubmit: (payload: {
    name: string;
    code?: string;
    phone?: string;
    email?: string;
    address?: string;
    note?: string;
    group?: string;
  }) => void | Promise<void>;
  isSubmitting?: boolean;
  initialData?: {
    name?: string;
    code?: string;
    phone?: string;
    email?: string;
    address?: string;
    note?: string;
    group?: string;
  };
  existingGroups?: string[];
};

export function CustomerGroupCombobox({
  value,
  onChange,
  existingGroups = [],
  hideLabel = false,
  id = 'custGroup',
  inputClassName,
  placeholder = 'Khách lẻ, Thợ, Đại lý...'
}: {
  value: string;
  onChange: (value: string) => void;
  existingGroups?: string[];
  hideLabel?: boolean;
  id?: string;
  inputClassName?: string;
  placeholder?: string;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const baseGroups = existingGroups.length > 0 ? existingGroups : ['Khách lẻ', 'Thợ', 'Đại lý', 'Công ty', 'Khách quen'];
  const filtered = baseGroups.filter(
    (g) => g.toLowerCase().includes((value || '').toLowerCase()) && g !== 'Chưa phân loại'
  );

  return (
    <div className={hideLabel ? 'relative flex-1' : 'relative space-y-1 text-sm text-slate-700'}>
      {!hideLabel && <span className="font-medium text-[#1C1C1E]">Nhóm khách hàng</span>}
      <input
        id={id}
        aria-label="Nhóm khách hàng"
        className={
          inputClassName ||
          (hideLabel
            ? 'w-full bg-transparent text-[13px] text-[#1C1C1E] focus:outline-none placeholder:text-[#C7C7CC]'
            : 'h-11 w-full rounded-xl border border-[#E5E5EA] bg-white px-3.5 text-[14px] text-[#1C1C1E] outline-none transition focus:border-[#007AFF] focus:ring-2 focus:ring-[#007AFF]/15')
        }
        placeholder={placeholder}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setIsOpen(true);
        }}
        onFocus={() => setIsOpen(true)}
        onBlur={() => setTimeout(() => setIsOpen(false), 200)}
      />
      {isOpen && filtered.length > 0 && (
        <div className="absolute left-0 right-0 top-full mt-1.5 z-40 max-h-40 overflow-y-auto rounded-[12px] border border-[#E5E5EA] bg-white py-1 shadow-xl divide-y divide-black/[0.04]">
          {filtered.map((g) => (
            <button
              key={g}
              type="button"
              className="w-full px-3.5 py-1.5 text-left text-[13px] hover:bg-black/[0.04] text-[#1C1C1E] font-medium transition-colors cursor-pointer"
              onMouseDown={(e) => {
                e.preventDefault();
                onChange(g);
                setIsOpen(false);
              }}
            >
              {g}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function getAvatarInitial(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return '👤';
  const parts = trimmed.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '👤';
  if (parts.length === 1) {
    return parts[0].charAt(0).toUpperCase();
  }
  const first = parts[0].charAt(0);
  const last = parts[parts.length - 1].charAt(0);
  return (first + last).toUpperCase();
}

export function CustomerCreateModal({
  onClose,
  onSubmit,
  isSubmitting = false,
  initialData,
  existingGroups = []
}: CustomerCreateModalProps) {
  const isMobile = useIsMobile();
  const isLocalSubmittingRef = useRef(false);
  const [form, setForm] = useState({
    name: initialData?.name ?? '',
    code: initialData?.code ?? '',
    phone: initialData?.phone ?? '',
    email: initialData?.email ?? '',
    address: initialData?.address ?? '',
    note: initialData?.note ?? '',
    group: initialData?.group ?? 'Khách lẻ'
  });

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const generateCustId = () => {
    const randomNum = Math.floor(100 + Math.random() * 900);
    setForm((current) => ({ ...current, code: 'KH000' + randomNum }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLocalSubmittingRef.current || isSubmitting) return;
    if (!form.name.trim()) return;

    isLocalSubmittingRef.current = true;
    try {
      await onSubmit({
        name: form.name.trim(),
        code: form.code.trim() || undefined,
        phone: form.phone.trim() || undefined,
        email: form.email.trim() || undefined,
        address: form.address.trim() || undefined,
        note: form.note.trim() || undefined,
        group: form.group.trim() || 'Khách lẻ'
      });
    } finally {
      isLocalSubmittingRef.current = false;
    }
  };

  const avatarInitial = getAvatarInitial(form.name);

  return (
    <div
      className={
        isMobile
          ? 'fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-center justify-center px-4 py-6 select-none text-[13px] animate-in fade-in duration-150'
          : 'fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-3 select-none text-[13px] animate-in fade-in duration-150'
      }
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* MODAL THÊM KHÁCH HÀNG CHUẨN iPADOS FORM SHEET */}
      <div
        className={
          isMobile
            ? 'ios-mobile-dialog w-full max-w-[360px] overflow-hidden flex flex-col max-h-[78dvh] animate-spring-in'
            : 'w-full max-w-[480px] bg-[#F2F2F7] rounded-[24px] border border-[#E5E5EA] shadow-2xl overflow-hidden flex flex-col max-h-[82vh] animate-in zoom-in-95 duration-150'
        }
        role="dialog"
        aria-modal="true"
      >
        {/* 1. HEADER CHÍNH: HỦY (TRÁI) • TIÊU ĐỀ (GIỮA) • LƯU (PHẢI) */}
        <header className={isMobile ? 'h-[48px] px-3.5 bg-white/95 border-b border-black/[0.06] flex items-center justify-between shrink-0' : 'h-[52px] px-4 bg-white border-b border-[#E5E5EA] flex items-center justify-between shrink-0'}>
          <button
            type="button"
            onClick={onClose}
            className="ios-press text-[#007AFF] hover:text-[#0056B3] active:opacity-70 text-[15px] font-medium cursor-pointer transition-opacity"
          >
            Hủy
          </button>
          <div className={isMobile ? 'font-semibold text-[15px] text-[#1C1C1E] tracking-[-0.01em]' : 'font-bold text-[16px] text-[#1C1C1E] tracking-tight'}>
            {initialData ? 'Chỉnh sửa khách hàng' : 'Thêm khách hàng'}
            <span className="sr-only">Tạo khách hàng</span>
          </div>
          <button
            type="submit"
            form="customer-create-form"
            id="btnSave"
            disabled={isSubmitting || !form.name.trim()}
            className="ios-press text-[#007AFF] hover:text-[#0056B3] active:opacity-70 disabled:opacity-40 disabled:cursor-not-allowed text-[15px] font-bold cursor-pointer transition-opacity"
          >
            {isSubmitting ? 'Đang lưu...' : 'Lưu'}
          </button>
        </header>

        {/* 2. NỘI DUNG FORM TUYẾN TÍNH CHUẨN DANH BẠ APPLE */}
        <form
          id="customer-create-form"
          onSubmit={handleSubmit}
          className={isMobile ? 'flex-1 overflow-y-auto p-3 space-y-3 ios-mobile-scroll' : 'flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar'}
        >
          {/* Avatar tự động lấy theo tên khách gõ vào */}
          <div className={`flex flex-col items-center justify-center ${isMobile ? 'pt-0.5 pb-0.5' : 'pt-1 pb-1'}`}>
            <div
              id="avatarInitial"
              className={
                isMobile
                  ? 'w-12 h-12 rounded-full bg-[#E5E5EA] text-[#636366] font-bold text-base flex items-center justify-center border border-[#D1D1D6] select-none'
                  : 'w-16 h-16 rounded-full bg-[#E5E5EA] text-[#636366] font-bold text-xl flex items-center justify-center shadow-sm border border-[#D1D1D6] select-none'
              }
            >
              {isMobile && !form.name.trim() ? <FiUser size={20} aria-hidden="true" /> : avatarInitial}
            </div>
          </div>

          {/* NHÓM 1: THÔNG TIN LIÊN HỆ CHÍNH (DÙNG 95% THỜI GIAN) */}
          <div>
            <span className="text-[11px] font-semibold text-[#8E8E93] uppercase tracking-wider px-3 mb-1.5 block">
              Thông tin liên hệ chính
            </span>

            <div className="bg-white rounded-[16px] border border-[#E5E5EA] divide-y divide-[#E5E5EA] overflow-hidden">
              {/* Tên khách hàng */}
              <div className={isMobile ? 'flex flex-col gap-1 px-3 py-2.5' : 'flex items-center px-3.5 py-3'}>
                <label
                  htmlFor="custName"
                  className={isMobile ? 'text-[12px] font-semibold text-[#6E6E73] cursor-pointer' : 'w-28 text-[13.5px] font-medium text-[#1C1C1E] shrink-0 cursor-pointer'}
                >
                  Tên khách <span className="text-[#FF3B30]">*</span>
                </label>
                <input
                  type="text"
                  id="custName"
                  aria-label="Tên khách hàng"
                  value={form.name}
                  onChange={(e) => setForm((current) => ({ ...current, name: e.target.value }))}
                  placeholder="Nhập họ và tên khách hàng..."
                  autoFocus
                  required
                  className="w-full bg-transparent text-[14px] font-bold text-[#1C1C1E] focus:outline-none placeholder:text-[#C7C7CC] placeholder:font-normal"
                />
              </div>

              {/* Số điện thoại */}
              <div className={isMobile ? 'flex flex-col gap-1 px-3 py-2.5' : 'flex items-center px-3.5 py-2.5'}>
                <label
                  htmlFor="custPhone"
                  className={isMobile ? 'text-[12px] font-semibold text-[#6E6E73] cursor-pointer' : 'w-28 text-[13.5px] font-medium text-[#1C1C1E] shrink-0 cursor-pointer'}
                >
                  Điện thoại
                </label>
                <input
                  type="tel"
                  id="custPhone"
                  aria-label="Điện thoại"
                  value={form.phone}
                  onChange={(e) => setForm((current) => ({ ...current, phone: e.target.value }))}
                  placeholder="Số điện thoại di động..."
                  className="w-full bg-transparent font-mono font-semibold text-[13.5px] text-[#1C1C1E] focus:outline-none placeholder:text-[#C7C7CC]"
                />
              </div>

              {/* Nhóm khách hàng */}
              <div className={isMobile ? 'flex flex-col gap-1 px-3 py-2.5' : 'flex items-center px-3.5 py-2.5'}>
                <label
                  htmlFor="custGroup"
                  className={isMobile ? 'text-[12px] font-semibold text-[#6E6E73] cursor-pointer' : 'w-28 text-[13.5px] font-medium text-[#1C1C1E] shrink-0 cursor-pointer'}
                >
                  Nhóm khách
                </label>
                <CustomerGroupCombobox
                  id="custGroup"
                  hideLabel
                  value={form.group}
                  onChange={(value) => setForm((current) => ({ ...current, group: value }))}
                  existingGroups={existingGroups}
                />
              </div>
            </div>
          </div>

          {/* NHÓM 2: MÃ KHÁCH & ĐỊA CHỈ GIAO NHẬN */}
          <div>
            <span className="text-[11px] font-semibold text-[#8E8E93] uppercase tracking-wider px-3 mb-1.5 block">
              Định danh & Địa chỉ
            </span>

            <div className="bg-white rounded-[16px] border border-[#E5E5EA] divide-y divide-[#E5E5EA] overflow-hidden">
              {/* Mã khách hàng */}
              <div className={isMobile ? 'flex flex-col gap-1 px-3 py-2.5' : 'flex items-center px-3.5 py-2.5'}>
                <label
                  htmlFor="custId"
                  className={isMobile ? 'text-[12px] font-semibold text-[#6E6E73] cursor-pointer' : 'w-28 text-[13px] text-[#636366] shrink-0 cursor-pointer'}
                >
                  Mã khách
                </label>
                <div className={isMobile ? 'flex-1 flex items-center justify-between gap-2' : 'flex-1 flex items-center justify-between'}>
                  <input
                    type="text"
                    id="custId"
                    aria-label="Mã khách hàng"
                    value={form.code}
                    onChange={(e) => setForm((current) => ({ ...current, code: e.target.value }))}
                    placeholder="Để trống để tự tạo mã"
                    className="w-full bg-transparent font-mono text-[13px] text-[#007AFF] font-bold focus:outline-none placeholder:text-[#C7C7CC] placeholder:font-normal"
                  />
                  <button
                    type="button"
                    onClick={generateCustId}
                    className={`${isMobile ? 'text-[12px]' : 'text-[11px]'} text-[#007AFF] hover:underline font-semibold shrink-0 ml-1 cursor-pointer`}
                  >
                    Tự tạo
                  </button>
                </div>
              </div>

              {/* Email */}
              <div className={isMobile ? 'flex flex-col gap-1 px-3 py-2.5' : 'flex items-center px-3.5 py-2.5'}>
                <label
                  htmlFor="custEmail"
                  className={isMobile ? 'text-[12px] font-semibold text-[#6E6E73] cursor-pointer' : 'w-28 text-[13px] text-[#636366] shrink-0 cursor-pointer'}
                >
                  Email
                </label>
                <input
                  type="email"
                  id="custEmail"
                  aria-label="Email"
                  value={form.email}
                  onChange={(e) => setForm((current) => ({ ...current, email: e.target.value }))}
                  placeholder="email@example.com"
                  className="w-full bg-transparent text-[13px] text-[#1C1C1E] focus:outline-none placeholder:text-[#C7C7CC]"
                />
              </div>

              {/* Địa chỉ giao hàng */}
              <div className="flex items-center px-3.5 py-2.5">
                <label
                  htmlFor="custAddress"
                  className="w-28 text-[13px] text-[#636366] shrink-0 cursor-pointer"
                >
                  Địa chỉ
                </label>
                <input
                  type="text"
                  id="custAddress"
                  aria-label="Địa chỉ"
                  value={form.address}
                  onChange={(e) => setForm((current) => ({ ...current, address: e.target.value }))}
                  placeholder="Số nhà, đường, phường xã, huyện..."
                  className="w-full bg-transparent text-[13px] text-[#1C1C1E] focus:outline-none placeholder:text-[#C7C7CC]"
                />
              </div>
            </div>
          </div>

          {/* NHÓM 3: GHI CHÚ BỔ SUNG */}
          <div>
            <span className="text-[11px] font-semibold text-[#8E8E93] uppercase tracking-wider px-3 mb-1.5 block">
              Ghi chú
            </span>

            <div className="bg-white rounded-[16px] border border-[#E5E5EA] p-3">
              <textarea
                id="custNote"
                aria-label="Ghi chú"
                rows={2}
                value={form.note}
                onChange={(e) => setForm((current) => ({ ...current, note: e.target.value }))}
                placeholder="Nhập ghi chú sở thích, thói quen thanh toán, người giới thiệu..."
                className="w-full bg-transparent text-[13px] text-[#1C1C1E] focus:outline-none resize-none placeholder:text-[#C7C7CC] leading-relaxed"
              />
            </div>
          </div>
        </form>

        {/* Chân trang đơn giản */}
        <footer className="h-10 px-4 bg-white border-t border-[#E5E5EA] flex items-center justify-between text-[11.5px] text-[#8E8E93] shrink-0">
          <span>
            Dấu <strong className="text-[#FF3B30]">*</strong> là bắt buộc
          </span>
          <span>Mặc định: Nhóm {form.group || 'Khách lẻ'}</span>
        </footer>
      </div>
    </div>
  );
}
