import { useEffect } from 'react';
import type { PropsWithChildren, ReactNode } from 'react';
import { FiX } from 'react-icons/fi';
import { useIsMobile } from '../../hooks/useIsMobile';

type ModalShellProps = PropsWithChildren<{
  title: string;
  onClose: () => void;
  footer?: ReactNode;
  contentClassName?: string;
  maxWidthClassName?: string;
  zIndexClassName?: string;
}>;

export function ModalShell({
  title,
  onClose,
  footer,
  contentClassName = '',
  maxWidthClassName = 'max-w-5xl',
  zIndexClassName = 'z-[120]',
  children
}: ModalShellProps) {
  const isMobile = useIsMobile();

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

  return (
    <div
      className={
        isMobile
          ? `fixed inset-0 ${zIndexClassName} flex items-center justify-center bg-black/45 px-4 py-6 backdrop-blur-[2px] overscroll-contain`
          : `fixed inset-0 ${zIndexClassName} flex items-center justify-center bg-slate-900/45 p-2.5 sm:p-4 backdrop-blur-sm overscroll-contain`
      }
      onClick={onClose}
      role="presentation"
    >
      <div
        className={
          isMobile
            ? 'animate-spring-in flex max-h-[78dvh] w-full max-w-[360px] flex-col min-h-0 overflow-hidden rounded-[22px] bg-white border border-black/[0.08] shadow-[0_20px_50px_rgba(0,0,0,0.22)] overscroll-contain'
            : `flex max-h-[82vh] h-full sm:h-auto w-full flex-col min-h-0 overflow-hidden rounded-2xl bg-white shadow-floating overscroll-contain ${maxWidthClassName}`
        }
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div
          className={
            isMobile
              ? 'flex shrink-0 items-center justify-between border-b border-black/[0.06] px-4 py-3 bg-white/95'
              : 'flex shrink-0 items-center justify-between border-b border-neutral-200 px-4 py-3 sm:px-6'
          }
        >
          <h2 className={isMobile ? 'text-[15px] font-semibold text-[#1C1C1E] truncate min-w-0 pr-2' : 'text-base font-bold text-slate-800 sm:text-lg truncate min-w-0 pr-2'}>
            {title}
          </h2>
          <button
            type="button"
            className={
              isMobile
                ? 'ios-press ios-hit-target flex h-7 w-7 items-center justify-center rounded-full bg-black/[0.07] text-[#6E6E73] cursor-pointer shrink-0'
                : 'flex h-9 w-9 min-w-[36px] items-center justify-center rounded-xl text-neutral-400 transition hover:bg-neutral-100 hover:text-neutral-700 active:bg-neutral-200 cursor-pointer shrink-0 outline-none focus:ring-2 focus:ring-[#14b8a6]/20'
            }
            onClick={onClose}
            aria-label="Đóng"
            title="Đóng (Esc)"
          >
            <FiX size={isMobile ? 15 : 20} aria-hidden="true" />
          </button>
        </div>
        <div className={`min-h-0 flex-1 flex flex-col ${contentClassName}`}>{children}</div>
        {footer ? (
          <div
            className={
              isMobile
                ? 'shrink-0 border-t border-neutral-200 bg-white px-3.5 py-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))]'
                : 'shrink-0 border-t border-neutral-200 bg-white px-4 py-3 sm:px-6 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-3'
            }
          >
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}
