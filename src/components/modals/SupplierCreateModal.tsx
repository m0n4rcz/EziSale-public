import { useState, useMemo } from 'react';
import { FiTruck } from 'react-icons/fi';
import type { Supplier } from '../../types/sales';

export type SupplierCreateModalProps = {
  onClose: () => void;
  isSubmitting?: boolean;
  onSubmit: (payload: Partial<Supplier> & { name: string }) => void | Promise<void>;
};

export function SupplierCreateModal({ onClose, isSubmitting = false, onSubmit }: SupplierCreateModalProps) {
  const [form, setForm] = useState({
    name: '',
    code: '',
    phone: '',
    email: '',
    address: '',
    note: '',
    companyName: '',
    taxCode: ''
  });
  const [error, setError] = useState('');

  const updateField = (key: keyof typeof form, value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
    if (error) setError('');
  };

  const avatarInitial = useMemo(() => {
    const trimmed = form.name.trim();
    if (!trimmed) return null;
    const words = trimmed.split(/\s+/).filter(Boolean);
    if (words.length >= 2) {
      return (words[0][0] + words[words.length - 1][0]).toUpperCase();
    }
    return trimmed.slice(0, 2).toUpperCase();
  }, [form.name]);

  const submit = async () => {
    if (!form.name.trim()) {
      setError('Vui lòng nhập tên nhà cung cấp.');
      return;
    }

    setError('');
    await onSubmit({
      name: form.name.trim(),
      code: form.code.trim() || undefined,
      phone: form.phone.trim() || undefined,
      email: form.email.trim() || undefined,
      address: form.address.trim() || undefined,
      note: form.note.trim() || undefined,
      companyName: form.companyName.trim() || undefined,
      taxCode: form.taxCode.trim() || undefined
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/55 select-none animate-in fade-in duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-[480px] bg-[#F2F2F7] rounded-[24px] border border-[#E5E5EA] shadow-2xl overflow-hidden flex flex-col max-h-[82vh] animate-in zoom-in-95 duration-150"
        role="dialog"
        aria-modal="true"
      >
        {/* HEADER: HỦY (TRÁI) • TIÊU ĐỀ (GIỮA) • LƯU (PHẢI) */}
        <header className="h-[52px] px-4 bg-white border-b border-[#E5E5EA] flex items-center justify-between shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="ios-press text-[#007AFF] hover:text-[#0056B3] active:opacity-70 text-[15px] font-medium cursor-pointer transition-opacity"
          >
            Hủy
          </button>
          <div className="font-bold text-[16px] text-[#1C1C1E] tracking-tight">
            Thêm nhà cung cấp
            <span className="sr-only">Tạo nhà cung cấp</span>
          </div>
          <button
            type="submit"
            form="supplier-create-form"
            disabled={isSubmitting || !form.name.trim()}
            className="ios-press text-[#007AFF] hover:text-[#0056B3] active:opacity-70 disabled:opacity-40 disabled:cursor-not-allowed text-[15px] font-bold cursor-pointer transition-opacity"
          >
            {isSubmitting ? 'Đang lưu...' : 'Lưu'}
          </button>
        </header>

        {/* NỘI DUNG FORM */}
        <form
          id="supplier-create-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!isSubmitting) void submit();
          }}
          className="flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar"
        >
          {error ? (
            <div className="rounded-[12px] border border-[#FF3B30]/30 bg-[#FF3B30]/10 px-3.5 py-2.5 text-[13px] font-medium text-[#D70015]">
              {error}
            </div>
          ) : null}

          {/* Avatar / Icon nhận diện NCC */}
          <div className="flex flex-col items-center justify-center pt-1 pb-1">
            <div className="w-16 h-16 rounded-full bg-[#E5E5EA] text-[#007AFF] font-bold text-xl flex items-center justify-center shadow-sm border border-[#D1D1D6] select-none">
              {avatarInitial ? avatarInitial : <FiTruck className="w-7 h-7 text-[#636366]" />}
            </div>
          </div>

          {/* NHÓM 1: THÔNG TIN LIÊN HỆ CHÍNH */}
          <div>
            <span className="text-[11px] font-semibold text-[#8E8E93] uppercase tracking-wider px-3 mb-1.5 block">
              Thông tin liên hệ chính
            </span>
            <div className="bg-white rounded-[16px] border border-[#E5E5EA] shadow-sm divide-y divide-[#E5E5EA] overflow-hidden">
              <div className="px-3.5 py-2.5">
                <label className="text-[12px] font-medium text-[#8E8E93] block mb-0.5">
                  Tên nhà cung cấp <span className="text-[#FF3B30]">*</span>
                </label>
                <input
                  type="text"
                  autoFocus
                  required
                  className="w-full bg-transparent text-[14px] text-[#1C1C1E] focus:outline-none placeholder:text-[#C7C7CC]"
                  placeholder="Nhập tên nhà cung cấp (bắt buộc)"
                  value={form.name}
                  onChange={(e) => updateField('name', e.target.value)}
                />
              </div>

              <div className="px-3.5 py-2.5">
                <label className="text-[12px] font-medium text-[#8E8E93] block mb-0.5">
                  Mã nhà cung cấp
                </label>
                <input
                  type="text"
                  className="w-full bg-transparent text-[14px] text-[#1C1C1E] focus:outline-none placeholder:text-[#C7C7CC] font-mono"
                  placeholder="Tự động sinh (NCC000...)"
                  value={form.code}
                  onChange={(e) => updateField('code', e.target.value)}
                />
              </div>

              <div className="px-3.5 py-2.5">
                <label className="text-[12px] font-medium text-[#8E8E93] block mb-0.5">
                  Số điện thoại
                </label>
                <input
                  type="tel"
                  className="w-full bg-transparent text-[14px] text-[#1C1C1E] focus:outline-none placeholder:text-[#C7C7CC]"
                  placeholder="Nhập số điện thoại"
                  value={form.phone}
                  onChange={(e) => updateField('phone', e.target.value)}
                />
              </div>

              <div className="px-3.5 py-2.5">
                <label className="text-[12px] font-medium text-[#8E8E93] block mb-0.5">
                  Email
                </label>
                <input
                  type="email"
                  className="w-full bg-transparent text-[14px] text-[#1C1C1E] focus:outline-none placeholder:text-[#C7C7CC]"
                  placeholder="email@ncc.com"
                  value={form.email}
                  onChange={(e) => updateField('email', e.target.value)}
                />
              </div>
            </div>
          </div>

          {/* NHÓM 2: ĐỊA CHỈ & GHI CHÚ */}
          <div>
            <span className="text-[11px] font-semibold text-[#8E8E93] uppercase tracking-wider px-3 mb-1.5 block">
              Địa chỉ & Ghi chú
            </span>
            <div className="bg-white rounded-[16px] border border-[#E5E5EA] shadow-sm divide-y divide-[#E5E5EA] overflow-hidden">
              <div className="px-3.5 py-2.5">
                <label className="text-[12px] font-medium text-[#8E8E93] block mb-0.5">
                  Địa chỉ
                </label>
                <input
                  type="text"
                  className="w-full bg-transparent text-[14px] text-[#1C1C1E] focus:outline-none placeholder:text-[#C7C7CC]"
                  placeholder="Địa chỉ văn phòng, kho xưởng..."
                  value={form.address}
                  onChange={(e) => updateField('address', e.target.value)}
                />
              </div>

              <div className="px-3.5 py-2.5">
                <label className="text-[12px] font-medium text-[#8E8E93] block mb-0.5">
                  Ghi chú
                </label>
                <textarea
                  rows={2}
                  className="w-full bg-transparent text-[14px] text-[#1C1C1E] focus:outline-none placeholder:text-[#C7C7CC] resize-none"
                  placeholder="Ghi chú thêm về nhà cung cấp..."
                  value={form.note}
                  onChange={(e) => updateField('note', e.target.value)}
                />
              </div>
            </div>
          </div>

          {/* NHÓM 3: THÔNG TIN HÓA ĐƠN VAT */}
          <div>
            <span className="text-[11px] font-semibold text-[#8E8E93] uppercase tracking-wider px-3 mb-1.5 block">
              Thông tin xuất hóa đơn VAT
            </span>
            <div className="bg-white rounded-[16px] border border-[#E5E5EA] shadow-sm divide-y divide-[#E5E5EA] overflow-hidden">
              <div className="px-3.5 py-2.5">
                <label className="text-[12px] font-medium text-[#8E8E93] block mb-0.5">
                  Tên công ty / Đơn vị
                </label>
                <input
                  type="text"
                  className="w-full bg-transparent text-[14px] text-[#1C1C1E] focus:outline-none placeholder:text-[#C7C7CC]"
                  placeholder="Công ty TNHH..."
                  value={form.companyName}
                  onChange={(e) => updateField('companyName', e.target.value)}
                />
              </div>

              <div className="px-3.5 py-2.5">
                <label className="text-[12px] font-medium text-[#8E8E93] block mb-0.5">
                  Mã số thuế
                </label>
                <input
                  type="text"
                  className="w-full bg-transparent text-[14px] text-[#1C1C1E] focus:outline-none placeholder:text-[#C7C7CC] font-mono"
                  placeholder="0123456789..."
                  value={form.taxCode}
                  onChange={(e) => updateField('taxCode', e.target.value)}
                />
              </div>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
