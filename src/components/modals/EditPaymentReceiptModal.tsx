import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FiCheck, FiDollarSign, FiCreditCard, FiSmartphone } from 'react-icons/fi';
import type { Customer, CustomerDebtEntry } from '../../types/sales';
import { formatCurrency } from '../../lib/format';

export interface EditPaymentReceiptModalProps {
  receipt: CustomerDebtEntry;
  customer: Customer;
  maxAmount: number;
  onClose: () => void;
  onSubmit: (amount: number, method: string, note: string) => void | Promise<void>;
}

const paymentMethods = ['Tiền mặt', 'Chuyển khoản', 'Thẻ'];

function formatMoneyInput(value: string | number): string {
  const digits = String(value).replace(/[^\d]/g, '');
  if (!digits) return '';
  return new Intl.NumberFormat('vi-VN').format(Number(digits));
}

function extractPaymentMethod(receipt: CustomerDebtEntry): string {
  if (receipt.paymentMethod && paymentMethods.includes(receipt.paymentMethod)) {
    return receipt.paymentMethod;
  }
  if (receipt.note) {
    for (const method of paymentMethods) {
      if (receipt.note.includes(method)) {
        return method;
      }
    }
  }
  return paymentMethods[0];
}

export function EditPaymentReceiptModal({
  receipt,
  customer,
  maxAmount,
  onClose,
  onSubmit
}: EditPaymentReceiptModalProps) {
  const [amount, setAmount] = useState(String(receipt.amount));
  const [paymentMethod, setPaymentMethod] = useState(() => extractPaymentMethod(receipt));
  const [note, setNote] = useState(receipt.note ?? '');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);
  const [errorMessage, setErrorMessage] = useState('');

  const parsedAmount = Number(amount.replace(/[^\d]/g, '')) || 0;

  const handleSubmit = async () => {
    if (isSubmittingRef.current) return;
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setErrorMessage('Số tiền thanh toán phải lớn hơn 0.');
      return;
    }
    if (parsedAmount > maxAmount) {
      setErrorMessage(`Số tiền không được vượt quá số nợ tối đa (${formatCurrency(maxAmount)}).`);
      return;
    }
    if (!paymentMethods.includes(paymentMethod)) {
      setErrorMessage('Phương thức thanh toán không hợp lệ.');
      return;
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setErrorMessage('');
    try {
      await onSubmit(parsedAmount, paymentMethod, note);
      onClose();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Không thể cập nhật phiếu thu.');
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [onClose]);

  const formattedDate = receipt.createdAt
    ? new Intl.DateTimeFormat('vi-VN', {
        dateStyle: 'short',
        timeStyle: 'medium'
      }).format(new Date(receipt.createdAt))
    : 'Chưa xác định';

  const modalNode = (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center px-4 py-6 sm:p-5 bg-black/55 select-none"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-[360px] sm:max-w-[460px] bg-[#F2F2F7] rounded-[22px] sm:rounded-[24px] border border-[#E5E5EA] shadow-2xl overflow-hidden flex flex-col max-h-[78dvh] sm:max-h-[82vh] animate-spring-in"
        role="dialog"
        aria-modal="true"
        aria-label={`Chỉnh sửa phiếu thu ${receipt.documentCode || 'PT'}`}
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
          <div className="flex items-center gap-2">
            <span className="font-bold text-[16px] text-[#1C1C1E] tracking-tight">
              Chỉnh sửa phiếu thu - {receipt.documentCode || 'PT'}
            </span>
          </div>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={isSubmitting || parsedAmount <= 0 || parsedAmount > maxAmount}
            className="ios-press text-[#007AFF] hover:text-[#0056B3] active:opacity-70 disabled:opacity-40 disabled:cursor-not-allowed text-[15px] font-bold cursor-pointer transition-opacity"
          >
            {isSubmitting ? 'Đang lưu...' : 'Lưu thay đổi'}
          </button>
        </header>

        {/* NỘI DUNG FORM */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3.5 custom-scrollbar">
          {errorMessage ? (
            <div className="rounded-[12px] border border-[#FF3B30]/30 bg-[#FF3B30]/10 px-3.5 py-2.5 text-[13px] font-medium text-[#D70015]">
              {errorMessage}
            </div>
          ) : null}

          {/* Card 1: Thông tin khách hàng & Phiếu thu */}
          <div className="bg-white rounded-[16px] border border-[#E5E5EA] p-3.5 shadow-sm space-y-2">
            <div className="flex items-center justify-between text-[13px]">
              <span className="text-[#8E8E93] font-medium">Khách hàng:</span>
              <span className="font-bold text-[#1C1C1E]">
                {customer.name} {customer.code ? `(${customer.code})` : ''}
              </span>
            </div>
            <div className="flex items-center justify-between text-[13px]">
              <span className="text-[#8E8E93] font-medium">Thời gian tạo:</span>
              <span className="text-[#1C1C1E] font-medium">{formattedDate}</span>
            </div>
            <div className="flex items-center justify-between text-[13px] pt-1.5 border-t border-[#E5E5EA]">
              <span className="text-[#8E8E93] font-medium">
                Số tiền tối đa có thể thu:{' '}
                <strong className="font-mono font-bold text-[#248A3D] text-[14px]">
                  {formatCurrency(maxAmount)}
                </strong>
              </span>
            </div>
          </div>

          {/* Card 2: Nhập số tiền thu */}
          <div className="bg-white rounded-[16px] border border-[#E5E5EA] p-3.5 shadow-sm space-y-1.5">
            <label htmlFor="edit-payment-amount" className="text-[12px] font-bold text-[#8E8E93] uppercase tracking-wider block">
              Số tiền thu (VNĐ) <span className="text-[#FF3B30]">*</span>
            </label>
            <div className="relative">
              <input
                id="edit-payment-amount"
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

          {/* Card 3: Phương thức thanh toán (Segmented Control iOS) */}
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

          {/* Card 4: Ghi chú */}
          <div className="bg-white rounded-[16px] border border-[#E5E5EA] p-3.5 shadow-sm space-y-1.5">
            <label htmlFor="edit-payment-note" className="text-[12px] font-bold text-[#8E8E93] uppercase tracking-wider block">
              Ghi chú phiếu thu
            </label>
            <textarea
              id="edit-payment-note"
              rows={2}
              className="w-full bg-[#F2F2F7] rounded-[12px] border border-[#E5E5EA] p-3 text-[14px] text-[#1C1C1E] outline-none transition focus:bg-white focus:border-[#007AFF] focus:ring-2 focus:ring-[#007AFF]/15 resize-none placeholder:text-[#C7C7CC]"
              placeholder="Nhập ghi chú phiếu thu..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
}
