import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MobileSwipeableRow } from '../components/mobile/MobileSwipeableRow';

describe('MobileSwipeableRow Component Regression Suite', () => {
  it('1. Renders children correctly with initial closed state', () => {
    render(
      <MobileSwipeableRow id="item-test-1">
        <div data-testid="child-content">Sản phẩm A</div>
      </MobileSwipeableRow>
    );

    expect(screen.getByTestId('child-content')).toHaveTextContent('Sản phẩm A');
    const drawer = screen.getByTestId('swipe-actions-drawer');
    expect(drawer).toHaveAttribute('aria-hidden', 'true');
  });

  it('2. Clicking swipe action buttons triggers onEdit and onDelete callbacks', () => {
    const handleEdit = vi.fn();
    const handleDelete = vi.fn();

    render(
      <MobileSwipeableRow
        id="item-test-2"
        onEdit={handleEdit}
        onDelete={handleDelete}
      >
        <div>Sản phẩm B</div>
      </MobileSwipeableRow>
    );

    const editBtn = screen.getByTestId('swipe-action-edit');
    const deleteBtn = screen.getByTestId('swipe-action-delete');

    fireEvent.click(editBtn);
    expect(handleEdit).toHaveBeenCalledTimes(1);

    fireEvent.click(deleteBtn);
    expect(handleDelete).toHaveBeenCalledTimes(1);
  });

  it('3. Touch gestures swipe left to reveal actions drawer', () => {
    render(
      <MobileSwipeableRow id="item-test-3" onEdit={vi.fn()} onDelete={vi.fn()}>
        <div>Sản phẩm C</div>
      </MobileSwipeableRow>
    );

    const row = screen.getByTestId('swipeable-row-item-test-3');
    const foreground = screen.getByTestId('swipeable-foreground');

    // Simulate touch drag left
    fireEvent.touchStart(row, { touches: [{ clientX: 200, clientY: 100 }] });
    fireEvent.touchMove(row, { touches: [{ clientX: 100, clientY: 100 }] });
    fireEvent.touchEnd(row);

    // Should snap open to -144px
    expect(foreground).toHaveStyle({ transform: 'translateX(-144px)' });
    const drawer = screen.getByTestId('swipe-actions-drawer');
    expect(drawer).toHaveAttribute('aria-hidden', 'false');
  });

  it('4. When disabled is true, swipe actions drawer is not rendered', () => {
    render(
      <MobileSwipeableRow id="item-test-4" disabled={true} onEdit={vi.fn()} onDelete={vi.fn()}>
        <div>Sản phẩm D (Chỉ xem)</div>
      </MobileSwipeableRow>
    );

    expect(screen.queryByTestId('swipe-actions-drawer')).toBeNull();
  });
});
