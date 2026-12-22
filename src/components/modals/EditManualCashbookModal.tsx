import React, { useState } from 'react';
import { FiDollarSign, FiSmartphone, FiCreditCard } from 'react-icons/fi';
import type { CashbookEntry } from '../../pages/CashbookPage';
import { formatDateTime } from '../../lib/format';

export interface EditManualCashbookModalProps {
  entry: CashbookEntry;
  onClose: () => void;
  onSubmit: (data: {
    amount?: number;
    category?: string;
    partnerName?: string;
    paymentMethod?: string;
    note?: string;
  }) => Promise<void>;
}

const receiptCategories = ['Thu khác', 'Thu tiền mặt đầu kỳ', 'Thu hoàn ứng', 'Thu bán tài sản'];
const paymentCategories = ['Chi khác', 'Mặt bằng', 'Lương nhân viên', 'Điện nước Internet', 'Văn phòng phẩm', 'Thuế phí'];
const paymentMethods = ['Tiền mặt', 'Chuyển khoản', 'Thẻ'];

function formatMoneyInput(value: string | number): string {
  const digits = String(value).replace(/[^\d]/g, '');
  if (!digits) return '';
  return new Intl.NumberFormat('vi-VN').format(Number(digits));
}

export function EditManualCashbookModal({
  entry,
  onClose,
  onSubmit
}: EditManualCashbookModalProps) {
  const [amount, setAmount] = useState(String(entry.amount || ''));
  const [category, setCategory] = useState(
    entry.category || (entry.type === 'receipt' ? receiptCategories[0] : paymentCategories[0])
  );
  const [partnerName, setPartnerName] = useState(entry.partnerName || '');
  const [paymentMethod, setPaymentMethod] = useState(entry.paymentMethod || 'Tiền mặt');
  const [note, setNote] = useState(entry.note || '');
  const [errorMessage, setErrorMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const categories = entry.type === 'receipt' ? receiptCategories : paymentCategories;
  const isReceipt = entry.type === 'receipt';

  const handleSubmit = async () => {
    const parsedAmount = Number(amount.replace(/[^\d]/g, ''));
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setErrorMessage('Số tiền phải lớn hơn 0.');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage('');
    try {
      await onSubmit({
        amount: parsedAmount,
        category: category.trim(),
        partnerName: partnerName.trim() || undefined,
        paymentMethod,
        note: note.trim() || undefined
      });
      onClose();
    } catch (err: any) {
      setErrorMessage(err.message || 'Không thể cập nhật phiếu thu/chi.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/55 select-none animate-in fade-in duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onClose();
      }}
    >
      <div
        className="w-full max-w-[480px] bg-[#F2F2F7] rounded-[24px] border border-[#E5E5EA] shadow-2xl overflow-hidden flex flex-col max-h-[85vh] animate-in zoom-in-95 duration-150"
        role="dialog"
        aria-modal="true"
      >
        {/* HEADER: HỦY (TRÁI) • TIÊU ĐỀ (GIỮA) • LƯU (PHẢI) */}
        <header className="h-[52px] px-4 bg-white border-b border-[#E5E5EA] flex items-center justify-between shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="ios-press text-[#007AFF] hover:text-[#0056B3] active:opacity-70 text-[15px] font-medium cursor-pointer transition-opacity disabled:opacity-50"
          >
            Hủy
          </button>
          <div className="flex items-center gap-2">
            <span className="font-bold text-[16px] text-[#1C1C1E] tracking-tight">
              Chỉnh sửa phiếu {isReceipt ? 'thu' : 'chi'} - {entry.code}
            </span>
          </div>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={isSubmitting || Number(amount.replace(/[^\d]/g, '')) <= 0}
            className="ios-press text-[#007AFF] hover:text-[#0056B3] active:opacity-70 disabled:opacity-40 disabled:cursor-not-allowed text-[15px] font-bold cursor-pointer transition-opacity"
          >
            {isSubmitting ? 'Đang lưu...' : 'Lưu thay đổi'}
          </button>
        </header>

        {/* NỘI DUNG FORM */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3.5 custom-scrollbar">
          {errorMessage && (
            <div className="rounded-[12px] border border-[#FF3B30]/30 bg-[#FF3B30]/10 px-3.5 py-2.5 text-[13px] font-medium text-[#D70015]">
              {errorMessage}
            </div>
          )}

          {/* Card 1: Thông tin chứng từ */}
          <div className="bg-white rounded-[16px] border border-[#E5E5EA] p-3.5 shadow-sm space-y-2">
            <div className="flex items-center justify-between text-[13px]">
              <span className="text-[#8E8E93] font-medium">Mã chứng từ:</span>
              <span className="font-mono font-bold text-[#1C1C1E]">{entry.code}</span>
            </div>
            <div className="flex items-center justify-between text-[13px]">
              <span className="text-[#8E8E93] font-medium">Loại phiếu:</span>
              <span
                className={`font-bold px-2 py-0.5 rounded-full text-[11px] ${
                  isReceipt ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                }`}
              >
                {isReceipt ? 'Phiếu thu thủ công' : 'Phiếu chi thủ công'}
              </span>
            </div>
            <div className="flex items-center justify-between text-[13px]">
              <span className="text-[#8E8E93] font-medium">Thời gian tạo:</span>
              <span className="text-[#1C1C1E] font-medium">
                {entry.createdAt ? formatDateTime(entry.createdAt) : '--'}
              </span>
            </div>
          </div>

          {/* Card 2: Số tiền */}
          <div className="bg-white rounded-[16px] border border-[#E5E5EA] p-3.5 shadow-sm space-y-1.5">
            <label
              htmlFor="edit-manual-amount"
              className="text-[12px] font-bold text-[#8E8E93] uppercase tracking-wider block"
            >
              Số tiền {isReceipt ? 'thu' : 'chi'} (VNĐ) <span className="text-[#FF3B30]">*</span>
            </label>
            <div className="relative">
              <input
                id="edit-manual-amount"
                type="text"
                inputMode="numeric"
                autoFocus
                className="w-full h-12 rounded-[12px] bg-[#F2F2F7] border border-[#E5E5EA] px-3.5 text-[22px] font-extrabold font-mono tabular-nums text-[#1C1C1E] outline-none transition focus:bg-white focus:border-[#007AFF] focus:ring-2 focus:ring-[#007AFF]/15"
                value={formatMoneyInput(amount)}
                onFocus={(e) => e.target.select()}
                onChange={(e) => {
                  const raw = e.target.value.replace(/[^\d]/g, '');
                  setAmount(raw);
                  setErrorMessage('');
                }}
              />
              <span className="absolute right-3.5 top-1/2 -translate-y-1/2 font-bold text-[#8E8E93] text-sm">
                ₫
              </span>
            </div>
          </div>

          {/* Card 3: Hạng mục & Người nộp / nhận */}
          <div className="bg-white rounded-[16px] border border-[#E5E5EA] p-3.5 shadow-sm space-y-3">
            <div>
              <label
                htmlFor="edit-manual-category"
                className="text-[12px] font-bold text-[#8E8E93] uppercase tracking-wider block mb-1.5"
              >
                Hạng mục
              </label>
              <select
                id="edit-manual-category"
                className="h-10 w-full rounded-[10px] border border-[#E5E5EA] bg-[#F2F2F7] px-3 text-[13px] font-semibold text-[#1C1C1E] outline-none focus:bg-white focus:border-[#007AFF] transition"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="edit-manual-partner"
                className="text-[12px] font-bold text-[#8E8E93] uppercase tracking-wider block mb-1.5"
              >
                {isReceipt ? 'Người nộp tiền' : 'Người nhận tiền'}
              </label>
              <input
                id="edit-manual-partner"
                className="h-10 w-full rounded-[10px] border border-[#E5E5EA] bg-[#F2F2F7] px-3 text-[13px] text-[#1C1C1E] outline-none focus:bg-white focus:border-[#007AFF] transition"
                placeholder={isReceipt ? 'Tên người nộp tiền' : 'Tên người nhận tiền'}
                value={partnerName}
                onChange={(e) => setPartnerName(e.target.value)}
              />
            </div>
          </div>

          {/* Card 4: Phương thức thanh toán */}
          <div className="bg-white rounded-[16px] border border-[#E5E5EA] p-3.5 shadow-sm space-y-2">
            <label className="text-[12px] font-bold text-[#8E8E93] uppercase tracking-wider block">
              Phương thức thanh toán <span className="text-[#FF3B30]">*</span>
            </label>
            <div className="grid grid-cols-3 gap-2 p-1 bg-[#F2F2F7] rounded-[12px] border border-[#E5E5EA]">
              {paymentMethods.map((m) => {
                const isSelected = paymentMethod === m;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setPaymentMethod(m)}
                    className={`ios-press h-9 rounded-[9px] text-[13px] font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-[#007AFF] text-white shadow-sm'
                        : 'text-[#636366] hover:text-[#1C1C1E]'
                    }`}
                  >
                    {m === 'Tiền mặt' && <FiDollarSign className="w-3.5 h-3.5" />}
                    {m === 'Chuyển khoản' && <FiSmartphone className="w-3.5 h-3.5" />}
                    {m === 'Thẻ' && <FiCreditCard className="w-3.5 h-3.5" />}
                    <span>{m}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Card 5: Ghi chú */}
          <div className="bg-white rounded-[16px] border border-[#E5E5EA] p-3.5 shadow-sm space-y-1.5">
            <label
              htmlFor="edit-manual-note"
              className="text-[12px] font-bold text-[#8E8E93] uppercase tracking-wider block"
            >
              Ghi chú
            </label>
            <textarea
              id="edit-manual-note"
              rows={2}
              className="w-full bg-[#F2F2F7] rounded-[12px] border border-[#E5E5EA] p-3 text-[14px] text-[#1C1C1E] outline-none transition focus:bg-white focus:border-[#007AFF] focus:ring-2 focus:ring-[#007AFF]/15 resize-none placeholder:text-[#C7C7CC]"
              placeholder="Nhập ghi chú chi tiết..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
