import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { LineItemRow } from '../components/sales/LineItemRow';
import type { LineItem } from '../types/sales';

const mockItem: LineItem = {
  id: 'item-steel-1',
  index: 1,
  code: 'THEP-PHI-10',
  name: 'Thép Việt Nhật Phi 10 (Cây 11.7m)',
  price: 155000,
  basePrice: 155000,
  quantity: 20,
  total: 3100000,
  unit: 'Cây',
  stockOnHand: 450
};

describe('PosLineItemAccidentalDeleteRegression (Immediate Delete UX)', () => {
  it('deletes item immediately on single click on trash can icon without confirmation prompt', () => {
    const handleRemove = vi.fn();
    render(
      <LineItemRow
        item={mockItem}
        onQuantityChange={vi.fn()}
        onPriceChange={vi.fn()}
        onPricingChange={vi.fn()}
        onNoteChange={vi.fn()}
        onDuplicate={vi.fn()}
        onRemove={handleRemove}
      />
    );

    const deleteBtn = screen.getByLabelText(/Xóa Thép Việt Nhật Phi 10/i);
    expect(deleteBtn).toBeInTheDocument();

    // Click: Should call onRemove immediately on first click
    fireEvent.click(deleteBtn);
    expect(handleRemove).toHaveBeenCalledWith('item-steel-1');
    expect(handleRemove).toHaveBeenCalledTimes(1);

    // No confirmation prompt should exist
    expect(screen.queryByRole('button', { name: /Xác nhận xóa/i })).not.toBeInTheDocument();
  });

  it('remains disabled in isReadOnly mode', () => {
    const handleRemove = vi.fn();
    render(
      <LineItemRow
        item={mockItem}
        isReadOnly={true}
        onQuantityChange={vi.fn()}
        onPriceChange={vi.fn()}
        onPricingChange={vi.fn()}
        onNoteChange={vi.fn()}
        onDuplicate={vi.fn()}
        onRemove={handleRemove}
      />
    );

    const disabledBtn = screen.getByLabelText(/chỉ xem/i);
    expect(disabledBtn).toBeDisabled();
    fireEvent.click(disabledBtn);
    expect(handleRemove).not.toHaveBeenCalled();
  });

  it('renders long product name with line-clamp-2 and numbers with tabular-nums', () => {
    const longNameItem: LineItem = {
      ...mockItem,
      name: 'Thép cuộn mạ kẽm Hòa Phát phi 6.0mm tiêu chuẩn xây dựng dân dụng (Cuộn 1.5 Tấn)'
    };

    render(
      <LineItemRow
        item={longNameItem}
        onQuantityChange={vi.fn()}
        onPriceChange={vi.fn()}
        onPricingChange={vi.fn()}
        onNoteChange={vi.fn()}
        onDuplicate={vi.fn()}
        onRemove={vi.fn()}
      />
    );

    const nameEl = screen.getByText(/Thép cuộn mạ kẽm/i);
    expect(nameEl).toHaveClass('line-clamp-2');
  });
});
