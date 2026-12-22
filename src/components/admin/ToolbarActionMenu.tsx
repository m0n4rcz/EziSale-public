import type { ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';

export type ToolbarAction = {
  id: string;
  label: string;
  description?: string;
  icon?: ReactNode;
  disabled?: boolean;
  disabledReason?: string;
  onSelect: () => void;
};

type ToolbarActionMenuProps = {
  label: string;
  icon: ReactNode;
  actions: ToolbarAction[];
};

export function ToolbarActionMenu({ label, icon, actions }: ToolbarActionMenuProps) {
  const [isOpen, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }

    const handlePointerDown = (event: PointerEvent) => {
      if (menuRef.current?.contains(event.target as Node)) {
        return;
      }
      setOpen(false);
    };

    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [isOpen]);

  return (
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        className="flex h-10 w-10 items-center justify-center border-l text-slate-500 transition first:border-l-0 hover:bg-slate-50 hover:text-brand"
        title={label}
        aria-label={label}
        onClick={() => setOpen((current) => !current)}
      >
        {icon}
      </button>
      {isOpen ? (
        <div className="absolute right-0 top-[calc(100%+8px)] z-[120] w-80 overflow-hidden rounded-lg border border-slate-200 bg-white text-slate-800 shadow-2xl">
          <div className="border-b bg-slate-50 px-4 py-3 text-sm font-bold">{label}</div>
          <div className="max-h-[360px] overflow-y-auto py-1">
            {actions.map((action) => (
              <button
                key={action.id}
                type="button"
                className="flex w-full items-start gap-3 px-4 py-3 text-left transition hover:bg-blue-50 disabled:cursor-not-allowed disabled:bg-white disabled:opacity-60"
                disabled={action.disabled}
                title={action.disabled ? action.disabledReason : action.description}
                onClick={() => {
                  if (action.disabled) {
                    return;
                  }
                  action.onSelect();
                  setOpen(false);
                }}
              >
                {action.icon ? <span className="mt-0.5 shrink-0 text-brand">{action.icon}</span> : null}
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-slate-900">{action.label}</span>
                  {action.description || action.disabledReason ? (
                    <span className="mt-0.5 block text-xs leading-5 text-slate-500">
                      {action.disabled ? action.disabledReason : action.description}
                    </span>
                  ) : null}
                </span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
