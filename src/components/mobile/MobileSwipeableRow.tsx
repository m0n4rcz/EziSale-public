import React, { useState, useRef, useEffect, useCallback } from 'react';
import { FiTrash2, FiEdit3 } from 'react-icons/fi';

export interface MobileSwipeableRowProps {
  children: React.ReactNode;
  onDelete?: () => void;
  onEdit?: () => void;
  disabled?: boolean;
  editLabel?: string;
  deleteLabel?: string;
  className?: string;
  id?: string;
}

const ACTION_WIDTH = 72; // Width of each action button
const DRAWER_WIDTH = ACTION_WIDTH * 2; // Total width of 2 action buttons = 144px
const SNAP_THRESHOLD = 60; // Min drag to open drawer
const FULL_SWIPE_THRESHOLD = 220; // Full drag to trigger delete directly

export function MobileSwipeableRow({
  children,
  onDelete,
  onEdit,
  disabled = false,
  editLabel = 'Sửa giá',
  deleteLabel = 'Xóa',
  className = '',
  id
}: MobileSwipeableRowProps) {
  const [offsetX, setOffsetX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const isOpen = offsetX <= -DRAWER_WIDTH;

  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const currentOffsetRef = useRef(0);
  const isHorizontalSwipeRef = useRef<boolean | null>(null);
  const hasTriggeredFullSwipeRef = useRef(false);

  // Keep ref in sync with state for event handlers
  currentOffsetRef.current = offsetX;

  const closeDrawer = useCallback(() => {
    setOffsetX(0);
  }, []);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (disabled) return;
    startXRef.current = e.touches[0].clientX;
    startYRef.current = e.touches[0].clientY;
    isHorizontalSwipeRef.current = null;
    hasTriggeredFullSwipeRef.current = false;
    setIsDragging(true);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (disabled || !isDragging) return;

    const currentX = e.touches[0].clientX;
    const currentY = e.touches[0].clientY;
    const dx = currentX - startXRef.current;
    const dy = currentY - startYRef.current;

    // Detect direction on initial movement
    if (isHorizontalSwipeRef.current === null) {
      if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
        // If vertical movement exceeds horizontal, defer to natural page scrolling
        if (Math.abs(dy) > Math.abs(dx)) {
          isHorizontalSwipeRef.current = false;
          setIsDragging(false);
          return;
        } else {
          isHorizontalSwipeRef.current = true;
        }
      } else {
        return;
      }
    }

    if (!isHorizontalSwipeRef.current) return;

    // Prevent default scrolling when confirmed horizontal swipe
    if (e.cancelable) {
      e.preventDefault();
    }

    const baseOffset = isOpen ? -DRAWER_WIDTH : 0;
    let newOffset = baseOffset + dx;

    // Resistance when pulling right beyond 0
    if (newOffset > 0) {
      newOffset = newOffset * 0.2;
    }
    // Resistance when pulling beyond drawer width
    else if (newOffset < -DRAWER_WIDTH) {
      const extra = newOffset + DRAWER_WIDTH;
      newOffset = -DRAWER_WIDTH + extra * 0.35;
    }

    setOffsetX(newOffset);
  };

  const handleTouchEnd = () => {
    if (disabled) return;
    setIsDragging(false);

    if (!isHorizontalSwipeRef.current) {
      return;
    }

    const current = currentOffsetRef.current;

    // Full swipe past threshold triggers delete
    if (current < -FULL_SWIPE_THRESHOLD && onDelete && !hasTriggeredFullSwipeRef.current) {
      hasTriggeredFullSwipeRef.current = true;
      setOffsetX(-350);
      setTimeout(() => {
        onDelete();
        setOffsetX(0);
      }, 200);
      return;
    }

    // Snap to open or closed
    if (current < -SNAP_THRESHOLD) {
      setOffsetX(-DRAWER_WIDTH);
    } else {
      setOffsetX(0);
    }
  };

  // Mouse handlers for desktop browser emulation / testing
  const isMouseDownRef = useRef(false);

  const handleMouseDown = (e: React.MouseEvent) => {
    if (disabled) return;
    // Don't drag if clicking buttons, inputs, or interactive controls
    const target = e.target as HTMLElement;
    if (target.closest('button, input, select, textarea, a, [role="button"]')) {
      return;
    }
    isMouseDownRef.current = true;
    startXRef.current = e.clientX;
    startYRef.current = e.clientY;
    isHorizontalSwipeRef.current = null;
    setIsDragging(true);
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isMouseDownRef.current || disabled) return;
    const dx = e.clientX - startXRef.current;
    const dy = e.clientY - startYRef.current;

    if (isHorizontalSwipeRef.current === null) {
      if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
        if (Math.abs(dy) > Math.abs(dx)) {
          isHorizontalSwipeRef.current = false;
          setIsDragging(false);
          isMouseDownRef.current = false;
          return;
        } else {
          isHorizontalSwipeRef.current = true;
        }
      } else {
        return;
      }
    }

    if (!isHorizontalSwipeRef.current) return;

    const baseOffset = isOpen ? -DRAWER_WIDTH : 0;
    let newOffset = baseOffset + dx;
    if (newOffset > 0) newOffset = newOffset * 0.2;
    else if (newOffset < -DRAWER_WIDTH) {
      newOffset = -DRAWER_WIDTH + (newOffset + DRAWER_WIDTH) * 0.35;
    }
    setOffsetX(newOffset);
  };

  const handleMouseUp = () => {
    if (!isMouseDownRef.current) return;
    isMouseDownRef.current = false;
    handleTouchEnd();
  };

  const handleEditClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    closeDrawer();
    if (onEdit) onEdit();
  };

  const handleDeleteClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    closeDrawer();
    if (onDelete) onDelete();
  };

  // Close when clicking foreground card if drawer is already open
  const handleForegroundClick = (e: React.MouseEvent) => {
    if (isOpen) {
      e.stopPropagation();
      closeDrawer();
    }
  };

  return (
    <div
      id={id}
      data-testid={id ? `swipeable-row-${id}` : 'swipeable-row'}
      className={`relative overflow-hidden rounded-[18px] select-none ${className}`}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
    >
      {/* Background Actions Drawer (Revealed on Swipe Left) */}
      {!disabled && (
        <div
          data-testid="swipe-actions-drawer"
          aria-hidden={!isOpen}
          className="absolute inset-y-0 right-0 flex items-stretch z-0 bg-[#E5E5EA] rounded-r-[18px] overflow-hidden"
          style={{ width: `${DRAWER_WIDTH}px` }}
        >
          {onEdit && (
            <button
              type="button"
              data-testid="swipe-action-edit"
              onClick={handleEditClick}
              aria-label={editLabel}
              title={editLabel}
              tabIndex={isOpen ? 0 : -1}
              className="flex-1 bg-[#007AFF] text-white flex flex-col items-center justify-center gap-1 font-bold text-[12px] active:bg-[#0056B3] cursor-pointer transition select-none"
            >
              <FiEdit3 className="w-5 h-5" />
              <span>{editLabel}</span>
            </button>
          )}

          {onDelete && (
            <button
              type="button"
              data-testid="swipe-action-delete"
              onClick={handleDeleteClick}
              aria-label={deleteLabel}
              title={deleteLabel}
              tabIndex={isOpen ? 0 : -1}
              className="flex-1 bg-[#FF3B30] text-white flex flex-col items-center justify-center gap-1 font-bold text-[12px] active:bg-[#D70015] cursor-pointer transition select-none"
            >
              <FiTrash2 className="w-5 h-5" />
              <span>{deleteLabel}</span>
            </button>
          )}
        </div>
      )}

      {/* Foreground Content Card (Moves on Swipe) */}
      <div
        data-testid="swipeable-foreground"
        onClickCapture={isOpen ? handleForegroundClick : undefined}
        style={{
          transform: `translateX(${offsetX}px)`,
          transition: isDragging ? 'none' : 'transform 0.28s cubic-bezier(0.16, 1, 0.3, 1)'
        }}
        className="relative z-10 w-full bg-white will-change-transform rounded-[18px]"
      >
        {children}
      </div>
    </div>
  );
}
