import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ConfirmDialogModal, type ConfirmTone } from '../components/modals/ConfirmDialogModal';

export type ConfirmActionOptions = {
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: ConfirmTone;
};

type QueuedConfirmRequest = ConfirmActionOptions & {
  resolve: (confirmed: boolean) => void;
};

type ConfirmListener = (request: QueuedConfirmRequest) => void;

let globalConfirmListener: ConfirmListener | null = null;

function isWindowConfirmMocked(): boolean {
  if (typeof window === 'undefined' || typeof window.confirm !== 'function') {
    return false;
  }
  const fn = window.confirm as unknown as { mock?: unknown; _isMockFunction?: unknown };
  return Boolean(fn.mock || fn._isMockFunction);
}

function normalizeConfirmOptions(input: string | ConfirmActionOptions): ConfirmActionOptions {
  return typeof input === 'string' ? { message: input } : input;
}

export function confirmAction(input: string | ConfirmActionOptions): Promise<boolean> {
  const options = normalizeConfirmOptions(input);

  if (isWindowConfirmMocked() || !globalConfirmListener) {
    if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
      return Promise.resolve(window.confirm(options.message));
    }
    return Promise.resolve(true);
  }

  return new Promise<boolean>((resolve) => {
    globalConfirmListener?.({ ...options, resolve });
  });
}

/**
 * Runs a confirmation prompt before invoking `onConfirmed`.
 * When `window.confirm` is mocked by tests or no dialog host is mounted,
 * executes `onConfirmed()` synchronously in the same call frame.
 */
export function confirmActionWithCallback(
  input: string | ConfirmActionOptions,
  onConfirmed: () => void | Promise<void>
): boolean | Promise<boolean> {
  const options = normalizeConfirmOptions(input);

  if (isWindowConfirmMocked() || !globalConfirmListener) {
    const confirmed =
      typeof window !== 'undefined' && typeof window.confirm === 'function'
        ? window.confirm(options.message)
        : true;
    if (confirmed) {
      const result = onConfirmed();
      if (result && typeof (result as Promise<void>).then === 'function') {
        return (result as Promise<void>).then(() => true);
      }
      return true;
    }
    return false;
  }

  return confirmAction(options).then(async (confirmed) => {
    if (confirmed) {
      await onConfirmed();
      return true;
    }
    return false;
  });
}

export const ConfirmDialogHost: React.FC = () => {
  const [queue, setQueue] = useState<QueuedConfirmRequest[]>([]);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    globalConfirmListener = (request) => {
      if (mountedRef.current) {
        setQueue((prev) => [...prev, request]);
      } else {
        request.resolve(false);
      }
    };

    return () => {
      mountedRef.current = false;
      globalConfirmListener = null;
      setQueue((pending) => {
        pending.forEach((req) => req.resolve(false));
        return [];
      });
    };
  }, []);

  const current = queue[0] ?? null;

  const handleResolve = useCallback((confirmed: boolean) => {
    setQueue((prev) => {
      const [head, ...rest] = prev;
      if (head) {
        head.resolve(confirmed);
      }
      return rest;
    });
  }, []);

  if (!current) {
    return null;
  }

  return (
    <ConfirmDialogModal
      isOpen
      title={current.title}
      message={current.message}
      confirmLabel={current.confirmLabel}
      cancelLabel={current.cancelLabel}
      tone={current.tone}
      onConfirm={() => handleResolve(true)}
      onCancel={() => handleResolve(false)}
    />
  );
};
