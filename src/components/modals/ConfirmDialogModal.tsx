import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { FiAlertTriangle, FiHelpCircle, FiTrash2 } from 'react-icons/fi';

export type ConfirmTone = 'warning' | 'danger' | 'primary';

export type ConfirmDialogModalProps = {
  isOpen: boolean;
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: ConfirmTone;
  onConfirm: () => void;
  onCancel: () => void;
};

export function ConfirmDialogModal({
  isOpen,
  title = 'Xác nhận thao tác',
  message,
  confirmLabel = 'Tiếp tục',
  cancelLabel = 'Hủy',
  tone = 'warning',
  onConfirm,
  onCancel
}: ConfirmDialogModalProps) {
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);
  const confirmBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onCancel();
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    const focusTimer = window.setTimeout(() => {
      if (tone === 'danger') {
        cancelBtnRef.current?.focus();
      } else {
        confirmBtnRef.current?.focus();
      }
    }, 0);

    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      window.clearTimeout(focusTimer);
    };
  }, [isOpen, tone, onCancel]);

  if (!isOpen) {
    return null;
  }

  const paragraphs = message
    .split(/\n{2,}/)
    .map((part) => part.trim())
    .filter(Boolean);

  const iconStyle =
    tone === 'danger'
      ? 'bg-[#FF3B30]/[0.12] text-[#FF3B30]'
      : tone === 'warning'
        ? 'bg-[#FF9500]/[0.14] text-[#D97706]'
        : 'bg-[#007AFF]/[0.12] text-[#007AFF]';

  const confirmBtnStyle =
    tone === 'danger'
      ? 'bg-[#FF3B30] hover:bg-[#D70015] active:bg-[#B80012] text-white shadow-sm shadow-red-500/20'
      : 'bg-[#007AFF] hover:bg-[#0056B3] active:bg-[#004080] text-white shadow-sm shadow-blue-500/20';

  const content = (
    <div
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onCancel();
        }
      }}
      className="fixed inset-0 z-[10060] flex items-center justify-center bg-black/50 backdrop-blur-[4px] p-4 select-none animate-in fade-in duration-150"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-message"
        data-testid="in-app-confirm-dialog"
        className="animate-ios-pop w-full max-w-[390px] rounded-[26px] p-5 flex flex-col items-center text-center space-y-4 bg-white border border-black/[0.08] shadow-[0_24px_60px_-12px_rgba(0,0,0,0.28)]"
      >
        <div className={`w-[50px] h-[50px] rounded-[16px] flex items-center justify-center shrink-0 ${iconStyle}`}>
          {tone === 'danger' ? (
            <FiTrash2 className="w-6 h-6" aria-hidden="true" />
          ) : tone === 'warning' ? (
            <FiAlertTriangle className="w-6 h-6" aria-hidden="true" />
          ) : (
            <FiHelpCircle className="w-6 h-6" aria-hidden="true" />
          )}
        </div>

        <div className="space-y-2 w-full">
          <h3 id="confirm-dialog-title" className="text-[17px] font-bold text-[#1C1C1E] tracking-tight leading-snug">
            {title}
          </h3>
          <div id="confirm-dialog-message" className="space-y-2 text-[13.5px] text-[#52525B] leading-relaxed">
            {(paragraphs.length > 0 ? paragraphs : [message]).map((para, idx) => (
              <p key={idx} className={idx === paragraphs.length - 1 && paragraphs.length > 1 ? 'font-semibold text-[#1C1C1E]' : undefined}>
                {para}
              </p>
            ))}
          </div>
        </div>

        <div className="w-full grid grid-cols-2 gap-2.5 pt-1">
          <button
            ref={cancelBtnRef}
            type="button"
            data-testid="confirm-dialog-cancel-btn"
            onClick={onCancel}
            className="ios-press min-h-[44px] px-4 rounded-[13px] bg-[#F2F2F7] hover:bg-[#E5E5EA] active:bg-[#D1D1D6] text-[#1C1C1E] font-semibold text-[14px] cursor-pointer transition-colors"
          >
            {cancelLabel}
          </button>
          <button
            ref={confirmBtnRef}
            type="button"
            data-testid="confirm-dialog-confirm-btn"
            onClick={onConfirm}
            className={`ios-press min-h-[44px] px-4 rounded-[13px] font-bold text-[14px] cursor-pointer transition-colors ${confirmBtnStyle}`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(content, document.body);
  }
  return content;
}
