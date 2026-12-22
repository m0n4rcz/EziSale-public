import { useState, useEffect, memo } from 'react';
import { createPortal } from 'react-dom';
import { FiTrash2, FiEdit2, FiCheck } from 'react-icons/fi';
import { formatCurrency } from '../../lib/format';
import { confirmAction } from '../../context/ConfirmContext';
import type { PaymentMethod, Supplier } from '../../types/sales';

export interface SupplierDetailModalProps {
  supplier: Supplier | null;
  isOpen: boolean;
  onClose: () => void;
  onUpdateSupplier: (id: string, payload: Partial<Supplier>) => void | Promise<void>;
  onDeleteSupplier: (id: string) => void | Promise<void>;
  onCreateSupplierPayment: (id: string, amount: number, paymentMethod: PaymentMethod, note: string) => void | Promise<void>;
}

export const SupplierDetailModal = memo(function SupplierDetailModal({
  supplier,
  isOpen,
  onClose,
  onUpdateSupplier,
  onDeleteSupplier,
  onCreateSupplierPayment
}: SupplierDetailModalProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState<Partial<Supplier>>({});
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('cash');
  const [payNote, setPayNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (supplier && isOpen) {
      setDraft(supplier);
      setIsEditing(false);
      setPayAmount('');
      setPayNote('');
      setPayMethod('cash');
    }
  }, [supplier?.id, isOpen]);

  // Handle ESC key to close modal smoothly
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !supplier) return null;

  const isInactive = supplier.active === false;
  const debt = Number(supplier.debt ?? 0);

  const handleSaveEdit = async () => {
    if (!draft.name?.trim()) return;
    setIsSubmitting(true);
    try {
      await onUpdateSupplier(supplier.id, draft);
      setIsEditing(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleStatus = async () => {
    setIsSubmitting(true);
    try {
      await onUpdateSupplier(supplier.id, { active: isInactive });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async () => {
    const confirmed = await confirmAction({
      title: 'Xóa nhà cung cấp',
      message: `Bạn có chắc chắn muốn xóa nhà cung cấp "${supplier.name}"?`,
      confirmLabel: 'Xóa',
      cancelLabel: 'Hủy',
      tone: 'danger'
    });
    if (!confirmed) return;
    setIsSubmitting(true);
    try {
      await onDeleteSupplier(supplier.id);
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePayDebt = async () => {
    const amount = Number(payAmount.replace(/[^\d]/g, '')) || 0;
    if (amount <= 0) return;
    setIsSubmitting(true);
    try {
      await onCreateSupplierPayment(supplier.id, amount, payMethod, payNote);
      setPayAmount('');
      setPayNote('');
    } finally {
      setIsSubmitting(false);
    }
  };

  const modalNode = (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="supModalTitle"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/40 select-none animate-in fade-in duration-100"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="ipados-sheet transform-gpu will-change-transform w-full max-w-4xl rounded-[24px] sm:rounded-[28px] overflow-hidden flex flex-col bg-white border border-black/10 max-h-[82vh] animate-sheet-in"
        style={{ contain: 'paint' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Modal */}
        <header className="h-[56px] px-5 bg-white border-b border-black/[0.06] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-[10px] bg-cyan-500/15 text-[#30B0C7] font-bold text-[11.5px] flex items-center justify-center shrink-0">
              NCC
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span id="supModalTitle" className="font-bold text-[15px] text-[#1C1C1E] tracking-tight truncate">
                  {supplier.name}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold shrink-0 ${
                    isInactive
                      ? 'bg-black/[0.05] text-[#8E8E93]'
                      : 'bg-[#34C759]/[0.12] text-[#248A3D]'
                  }`}
                >
                  {isInactive ? 'Ngừng hoạt động' : 'Đang giao dịch'}
                </span>
              </div>
              <div className="text-[11px] font-mono text-[#8E8E93]">
                Mã: {supplier.code || supplier.id}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            title="Đóng"
            className="ios-press w-7 h-7 rounded-full bg-[#767680]/[0.1] hover:bg-[#767680]/[0.18] text-[#1C1C1E] flex items-center justify-center font-bold text-xs shrink-0 cursor-pointer"
          >
            ✕
          </button>
        </header>

        {/* Nội dung 2 Cột chuẩn ncc+modal.html */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 min-h-0 text-[13px] custom-scrollbar">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
            {/* Cột Trái: Thông tin liên hệ & Đăng ký kinh doanh (7 Cột) */}
            <div className="md:col-span-7 p-4 rounded-[20px] ipados-inset-group space-y-3 bg-[#F9F9FB] border border-black/[0.06]">
              <div className="flex items-center justify-between pb-2 border-b border-black/[0.05]">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-[13px] text-[#1C1C1E]">
                    Thông tin liên hệ & Đăng ký kinh doanh
                  </span>
                </div>
                {isEditing && (
                  <span className="text-[10.5px] font-bold text-[#007AFF] bg-blue-500/10 px-2 py-0.5 rounded-full">
                    Đang chỉnh sửa
                  </span>
                )}
              </div>

              {isEditing ? (
                <div className="space-y-2.5 pt-1">
                  <div>
                    <label className="text-[10.5px] font-bold uppercase tracking-wider text-[#8E8E93] block mb-1">
                      TÊN NHÀ CUNG CẤP *
                    </label>
                    <input
                      type="text"
                      className="w-full h-9 px-3 rounded-[10px] bg-white border border-black/[0.1] text-[13px] font-semibold text-[#1C1C1E] focus:border-[#007AFF] focus:outline-none"
                      value={draft.name ?? ''}
                      onChange={(e) => setDraft((c) => ({ ...c, name: e.target.value }))}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="text-[10.5px] font-bold uppercase tracking-wider text-[#8E8E93] block mb-1">
                        ĐIỆN THOẠI
                      </label>
                      <input
                        type="text"
                        className="w-full h-9 px-3 rounded-[10px] bg-white border border-black/[0.1] text-[12.5px] font-mono font-bold text-[#1C1C1E] focus:border-[#007AFF] focus:outline-none"
                        value={draft.phone ?? ''}
                        onChange={(e) => setDraft((c) => ({ ...c, phone: e.target.value }))}
                      />
                    </div>
                    <div>
                      <label className="text-[10.5px] font-bold uppercase tracking-wider text-[#8E8E93] block mb-1">
                        MÃ SỐ THUẾ
                      </label>
                      <input
                        type="text"
                        className="w-full h-9 px-3 rounded-[10px] bg-white border border-black/[0.1] text-[12.5px] font-mono font-bold text-[#1C1C1E] focus:border-[#007AFF] focus:outline-none"
                        value={draft.taxCode ?? ''}
                        onChange={(e) => setDraft((c) => ({ ...c, taxCode: e.target.value }))}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-[10.5px] font-bold uppercase tracking-wider text-[#8E8E93] block mb-1">
                      EMAIL
                    </label>
                    <input
                      type="email"
                      className="w-full h-9 px-3 rounded-[10px] bg-white border border-black/[0.1] text-[12.5px] text-[#007AFF] focus:border-[#007AFF] focus:outline-none"
                      value={draft.email ?? ''}
                      onChange={(e) => setDraft((c) => ({ ...c, email: e.target.value }))}
                    />
                  </div>

                  <div>
                    <label className="text-[10.5px] font-bold uppercase tracking-wider text-[#8E8E93] block mb-1">
                      ĐỊA CHỈ TRỤ SỞ / KHO
                    </label>
                    <input
                      type="text"
                      className="w-full h-9 px-3 rounded-[10px] bg-white border border-black/[0.1] text-[12.5px] text-[#1C1C1E] focus:border-[#007AFF] focus:outline-none"
                      value={draft.address ?? ''}
                      onChange={(e) => setDraft((c) => ({ ...c, address: e.target.value }))}
                    />
                  </div>

                  <div>
                    <label className="text-[10.5px] font-bold uppercase tracking-wider text-[#8E8E93] block mb-1">
                      CÔNG TY XUẤT HÓA ĐƠN
                    </label>
                    <input
                      type="text"
                      className="w-full h-9 px-3 rounded-[10px] bg-white border border-black/[0.1] text-[12.5px] font-semibold text-[#1C1C1E] focus:border-[#007AFF] focus:outline-none"
                      value={draft.companyName ?? ''}
                      onChange={(e) => setDraft((c) => ({ ...c, companyName: e.target.value }))}
                    />
                  </div>

                  <div>
                    <label className="text-[10.5px] font-bold uppercase tracking-wider text-[#8E8E93] block mb-1">
                      GHI CHÚ GIAO DỊCH
                    </label>
                    <input
                      type="text"
                      className="w-full h-9 px-3 rounded-[10px] bg-white border border-black/[0.1] text-[12.5px] text-[#1C1C1E] focus:border-[#007AFF] focus:outline-none"
                      value={draft.note ?? ''}
                      onChange={(e) => setDraft((c) => ({ ...c, note: e.target.value }))}
                    />
                  </div>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <div>
                      <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#8E8E93] block">
                        ĐIỆN THOẠI
                      </span>
                      <span className="font-mono font-bold text-[#1C1C1E] text-[13px]">
                        {supplier.phone || 'Chưa cập nhật'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#8E8E93] block">
                        MÃ SỐ THUẾ
                      </span>
                      <span className="font-mono font-bold text-[#1C1C1E] text-[13px]">
                        {supplier.taxCode || 'Chưa cập nhật'}
                      </span>
                    </div>
                  </div>

                  <div>
                    <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#8E8E93] block">
                      EMAIL
                    </span>
                    <span className="text-[#007AFF] font-medium text-[12.5px]">
                      {supplier.email || 'Chưa cập nhật'}
                    </span>
                  </div>

                  <div className="pt-2 border-t border-black/[0.04]">
                    <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#8E8E93] block">
                      ĐỊA CHỈ TRỤ SỞ / KHO
                    </span>
                    <span className="text-[#1C1C1E] font-medium text-[12.5px]">
                      {supplier.address || 'Chưa cập nhật'}
                    </span>
                  </div>

                  <div className="pt-2 border-t border-black/[0.04]">
                    <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#8E8E93] block">
                      CÔNG TY XUẤT HÓA ĐƠN
                    </span>
                    <span className="text-[#1C1C1E] font-bold text-[12.5px]">
                      {supplier.companyName || supplier.name}
                    </span>
                  </div>

                  <div className="pt-2 border-t border-black/[0.04]">
                    <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#8E8E93] block">
                      GHI CHÚ GIAO DỊCH
                    </span>
                    <span className="text-[#B25000] font-medium italic text-[12.5px]">
                      {supplier.note || 'Không có ghi chú đặc biệt.'}
                    </span>
                  </div>
                </>
              )}
            </div>

            {/* Cột Phải: Thanh toán công nợ (5 Cột) */}
            <div className="md:col-span-5 p-4 rounded-[20px] ipados-inset-group space-y-3.5 flex flex-col justify-between bg-[#F9F9FB] border border-black/[0.06]">
              <div className="space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-black/[0.05]">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-[13px] text-[#1C1C1E]">
                      Thanh toán công nợ
                    </span>
                  </div>
                  <span className="text-[11px] font-semibold text-[#007AFF]">
                    Nợ cần trả NCC
                  </span>
                </div>

                {/* Thẻ số nợ hiện tại màu vàng cam nhạt */}
                <div className="p-3 rounded-[12px] bg-[#FFF8ED] border border-[#FF9500]/25 flex items-center justify-between">
                  <span className="text-[12px] font-semibold text-[#B25000]">
                    Số nợ hiện tại:
                  </span>
                  <strong className="text-[18px] font-extrabold text-[#B25000] num-display tabular-nums font-mono">
                    {formatCurrency(debt)}
                  </strong>
                </div>

                <div>
                  <label className="block text-[10.5px] font-bold uppercase tracking-wider text-[#8E8E93] mb-1">
                    SỐ TIỀN TRẢ (₫)
                  </label>
                  <input
                    type="number"
                    min={0}
                    placeholder="0"
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    className="w-full h-9 px-3 rounded-[10px] bg-white border border-black/[0.08] font-mono font-bold text-[#1C1C1E] text-[13.5px] focus:border-[#007AFF] focus:outline-none tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-[10.5px] font-bold uppercase tracking-wider text-[#8E8E93] mb-1">
                    PHƯƠNG THỨC
                  </label>
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                    className="w-full h-9 px-3 rounded-[10px] bg-white border border-black/[0.08] font-semibold text-[#1C1C1E] text-[13px] focus:border-[#007AFF] focus:outline-none cursor-pointer"
                  >
                    <option value="cash">Tiền mặt</option>
                    <option value="bank">Chuyển khoản ngân hàng</option>
                    <option value="card">Đối trừ công nợ / Thẻ</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10.5px] font-bold uppercase tracking-wider text-[#8E8E93] mb-1">
                    GHI CHÚ THANH TOÁN
                  </label>
                  <input
                    type="text"
                    placeholder="Nhập ghi chú hoặc mã giao dịch..."
                    value={payNote}
                    onChange={(e) => setPayNote(e.target.value)}
                    className="w-full h-9 px-3 rounded-[10px] bg-white border border-black/[0.08] text-[12.5px] text-[#1C1C1E] focus:border-[#007AFF] focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="button"
                disabled={isSubmitting || Number(payAmount) <= 0}
                onClick={handlePayDebt}
                className="ios-press w-full h-[36px] rounded-[10px] bg-[#007AFF] hover:bg-[#0056B3] text-white font-bold text-[13px] flex items-center justify-center gap-1.5 shadow-md shadow-blue-500/20 disabled:opacity-40 cursor-pointer"
              >
                <span>✓ Xác nhận thanh toán nợ</span>
              </button>
            </div>
          </div>
        </div>

        {/* Footer Actions chuẩn ncc+modal.html */}
        <footer className="h-[56px] px-5 bg-white border-t border-black/[0.06] flex items-center justify-between shrink-0">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={handleDelete}
            className="ios-press h-[34px] px-3.5 rounded-[10px] bg-rose-50 hover:bg-rose-100 text-[#FF3B30] font-semibold text-[12px] flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <FiTrash2 className="w-3.5 h-3.5" />
            <span>Xóa</span>
          </button>

          <div className="flex items-center gap-2">
            {isEditing ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setDraft(supplier);
                    setIsEditing(false);
                  }}
                  className="ios-press h-[34px] px-4 rounded-[10px] bg-black/[0.05] hover:bg-black/[0.08] text-[#1C1C1E] font-semibold text-[12.5px] cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={isSubmitting || !draft.name?.trim()}
                  onClick={handleSaveEdit}
                  className="ios-press h-[34px] px-4 rounded-[10px] bg-[#007AFF] hover:bg-[#0056B3] text-white font-bold text-[12.5px] flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
                >
                  <FiCheck className="w-3.5 h-3.5" />
                  <span>Lưu</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleToggleStatus}
                  className={`ios-press h-[34px] px-3.5 rounded-[10px] font-bold text-[12px] cursor-pointer transition ${
                    isInactive
                      ? 'bg-emerald-50 border border-emerald-500/30 text-[#248A3D] hover:bg-emerald-100'
                      : 'bg-black/[0.05] border border-black/[0.08] text-[#636366] hover:bg-black/[0.1]'
                  }`}
                >
                  {isInactive ? 'Kích hoạt' : 'Tạm dừng'}
                </button>
                <button
                  type="button"
                  onClick={() => setIsEditing(true)}
                  className="ios-press h-[34px] px-4 rounded-[10px] bg-[#007AFF] hover:bg-[#0056B3] text-white font-bold text-[12.5px] flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <FiEdit2 className="w-3.5 h-3.5" />
                  <span>Chỉnh sửa</span>
                </button>
              </>
            )}
          </div>
        </footer>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
});
