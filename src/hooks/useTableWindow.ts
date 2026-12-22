import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface UseTableWindowOptions {
  /** Total number of filtered rows available for display. */
  totalCount: number;
  /** Estimated height of each desktop table row in CSS pixels. */
  rowHeight?: number;
  /** Number of extra rows to keep mounted above and below the viewport. */
  overscan?: number;
  /** Minimum row count before windowing activates; small tables render directly. */
  threshold?: number;
}

export interface TableWindowState {
  scrollContainerRef: React.RefObject<HTMLDivElement>;
  measureRowRef: (node: HTMLTableRowElement | null) => void;
  isVirtualized: boolean;
  startIndex: number;
  endIndex: number;
  topSpacerPx: number;
  bottomSpacerPx: number;
}

const DEFAULT_FALLBACK_VIEWPORT_HEIGHT = 900;

function computeWindowRange(
  scrollTop: number,
  viewportHeight: number,
  rowHeight: number,
  totalCount: number,
  overscan: number,
  threshold: number
): { startIndex: number; endIndex: number } {
  if (totalCount <= 0) {
    return { startIndex: 0, endIndex: 0 };
  }
  if (totalCount <= threshold) {
    return { startIndex: 0, endIndex: totalCount };
  }

  const effectiveViewport = viewportHeight > 0 ? viewportHeight : DEFAULT_FALLBACK_VIEWPORT_HEIGHT;
  const visibleRows = Math.max(1, Math.ceil(effectiveViewport / rowHeight));
  const rawFirstVisible = Math.max(0, Math.floor(scrollTop / rowHeight));
  const maxStart = Math.max(0, totalCount - visibleRows);
  const clampedFirstVisible = Math.min(rawFirstVisible, maxStart);

  const startIndex = Math.max(0, clampedFirstVisible - overscan);
  const endIndex = Math.min(totalCount, clampedFirstVisible + visibleRows + overscan);

  return { startIndex, endIndex };
}

/**
 * Lightweight, zero-dependency row windowing hook for sticky-header `<table>` views.
 * Only triggers React state updates when the `[startIndex, endIndex)` slice changes,
 * preserving O(1) DOM node count and smooth scrolling without altering table semantics.
 */
export function useTableWindow({
  totalCount,
  rowHeight = 58,
  overscan = 10,
  threshold = 40
}: UseTableWindowOptions): TableWindowState {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [measuredRowHeight, setMeasuredRowHeight] = useState(rowHeight);
  const hasMeasuredRef = useRef(false);
  const effectiveRowHeight = measuredRowHeight > 0 ? measuredRowHeight : rowHeight;

  const isVirtualized = totalCount > threshold;

  const [range, setRange] = useState<{ startIndex: number; endIndex: number }>(() =>
    computeWindowRange(0, DEFAULT_FALLBACK_VIEWPORT_HEIGHT, effectiveRowHeight, totalCount, overscan, threshold)
  );
  const rangeRef = useRef(range);
  rangeRef.current = range;

  const recalculate = useCallback(() => {
    const el = scrollContainerRef.current;
    const scrollTop = el ? el.scrollTop : 0;
    const clientHeight = el ? el.clientHeight : DEFAULT_FALLBACK_VIEWPORT_HEIGHT;
    const next = computeWindowRange(
      scrollTop,
      clientHeight,
      effectiveRowHeight,
      totalCount,
      overscan,
      threshold
    );

    if (
      next.startIndex !== rangeRef.current.startIndex ||
      next.endIndex !== rangeRef.current.endIndex
    ) {
      rangeRef.current = next;
      setRange(next);
    }
  }, [effectiveRowHeight, overscan, threshold, totalCount]);

  // Clamp scroll offset and recompute slice immediately when filtered totalCount shrinks
  useLayoutEffect(() => {
    const el = scrollContainerRef.current;
    if (el && isVirtualized) {
      const maxScrollTop = Math.max(0, totalCount * effectiveRowHeight - el.clientHeight);
      if (el.scrollTop > maxScrollTop) {
        el.scrollTop = 0;
      }
    }
    recalculate();
  }, [totalCount, isVirtualized, effectiveRowHeight, recalculate]);

  // Passive rAF-throttled scroll listener + ResizeObserver
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el || !isVirtualized) {
      return;
    }

    let rafId: number | null = null;
    const handleScroll = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        recalculate();
      });
    };

    el.addEventListener('scroll', handleScroll, { passive: true });

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        recalculate();
      });
      resizeObserver.observe(el);
    }

    return () => {
      el.removeEventListener('scroll', handleScroll);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      resizeObserver?.disconnect();
    };
  }, [isVirtualized, recalculate]);

  const measureRowRef = useCallback(
    (node: HTMLTableRowElement | null) => {
      if (!node || !isVirtualized || hasMeasuredRef.current) return;
      const h = node.offsetHeight;
      if (h >= 36 && h <= 160) {
        hasMeasuredRef.current = true;
        if (Math.abs(h - measuredRowHeight) >= 3) {
          setMeasuredRowHeight(h);
        }
      }
    },
    [isVirtualized, measuredRowHeight]
  );

  // Compute safe derived bounds synchronously so a shrinking totalCount never reads out-of-range
  const safeStartIndex = isVirtualized ? Math.min(range.startIndex, Math.max(0, totalCount - 1)) : 0;
  const safeEndIndex = isVirtualized ? Math.min(totalCount, Math.max(safeStartIndex, range.endIndex)) : totalCount;

  const topSpacerPx = isVirtualized ? safeStartIndex * effectiveRowHeight : 0;
  const bottomSpacerPx = isVirtualized ? Math.max(0, (totalCount - safeEndIndex) * effectiveRowHeight) : 0;

  return {
    scrollContainerRef,
    measureRowRef,
    isVirtualized,
    startIndex: safeStartIndex,
    endIndex: safeEndIndex,
    topSpacerPx,
    bottomSpacerPx
  };
}
