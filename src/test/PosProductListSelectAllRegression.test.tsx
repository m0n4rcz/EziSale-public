import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ProductList } from '../components/sales/ProductList';
import type { LineItem } from '../types/sales';

const mockItems: LineItem[] = [
  {
    id: 'item-1',
    index: 1,
    code: 'SP-1',
    name: 'Sản phẩm 1',
    unit: 'Cái',
    price: 100000,
    basePrice: 100000,
    quantity: 2,
    total: 200000
  },
  {
    id: 'item-2',
    index: 2,
    code: 'SP-2',
    name: 'Sản phẩm 2',
    unit: 'Cái',
    price: 50000,
    basePrice: 50000,
    quantity: 1,
    total: 50000
  },
  {
    id: 'item-3',
    index: 3,
    code: 'SP-3',
    name: 'Sản phẩm 3',
    unit: 'Cái',
    price: 75000,
    basePrice: 75000,
    quantity: 3,
    total: 225000
  }
];

describe('PosProductListSelectAllRegression', () => {
  it('renders "Chọn tất cả hàng hóa" checkbox in desktop table header', () => {
    const handleToggleSelectItem = vi.fn();
    const handleToggleSelectAll = vi.fn();

    render(
      <ProductList
        items={mockItems}
        selectedItemIds={new Set()}
        onToggleSelectItem={handleToggleSelectItem}
        onToggleSelectAll={handleToggleSelectAll}
        onQuantityChange={vi.fn()}
        onPriceChange={vi.fn()}
        onPricingChange={vi.fn()}
        onNoteChange={vi.fn()}
        onDuplicate={vi.fn()}
        onRemove={vi.fn()}
      />
    );

    const selectAllCheckbox = screen.getByRole('checkbox', { name: /Chọn tất cả hàng hóa/i });
    expect(selectAllCheckbox).toBeInTheDocument();
    expect(selectAllCheckbox).not.toBeChecked();
    expect(selectAllCheckbox).toHaveAttribute('title', 'Chọn tất cả');
  });

  it('clicking "Chọn tất cả" checkbox triggers onToggleSelectAll with true', () => {
    const handleToggleSelectItem = vi.fn();
    const handleToggleSelectAll = vi.fn();

    render(
      <ProductList
        items={mockItems}
        selectedItemIds={new Set()}
        onToggleSelectItem={handleToggleSelectItem}
        onToggleSelectAll={handleToggleSelectAll}
        onQuantityChange={vi.fn()}
        onPriceChange={vi.fn()}
        onPricingChange={vi.fn()}
        onNoteChange={vi.fn()}
        onDuplicate={vi.fn()}
        onRemove={vi.fn()}
      />
    );

    const selectAllCheckbox = screen.getByRole('checkbox', { name: /Chọn tất cả hàng hóa/i });
    fireEvent.click(selectAllCheckbox);

    expect(handleToggleSelectAll).toHaveBeenCalledWith(true);
  });

  it('shows checked state when all items are selected and unchecks on click', () => {
    const handleToggleSelectAll = vi.fn();

    render(
      <ProductList
        items={mockItems}
        selectedItemIds={new Set(['item-1', 'item-2', 'item-3'])}
        onToggleSelectItem={vi.fn()}
        onToggleSelectAll={handleToggleSelectAll}
        onQuantityChange={vi.fn()}
        onPriceChange={vi.fn()}
        onPricingChange={vi.fn()}
        onNoteChange={vi.fn()}
        onDuplicate={vi.fn()}
        onRemove={vi.fn()}
      />
    );

    const selectAllCheckbox = screen.getByRole('checkbox', { name: /Chọn tất cả hàng hóa/i });
    expect(selectAllCheckbox).toBeChecked();
    expect(selectAllCheckbox).toHaveAttribute('title', 'Bỏ chọn tất cả');

    fireEvent.click(selectAllCheckbox);
    expect(handleToggleSelectAll).toHaveBeenCalledWith(false);
  });

  it('sets indeterminate property when partially selected', () => {
    render(
      <ProductList
        items={mockItems}
        selectedItemIds={new Set(['item-1'])}
        onToggleSelectItem={vi.fn()}
        onToggleSelectAll={vi.fn()}
        onQuantityChange={vi.fn()}
        onPriceChange={vi.fn()}
        onPricingChange={vi.fn()}
        onNoteChange={vi.fn()}
        onDuplicate={vi.fn()}
        onRemove={vi.fn()}
      />
    );

    const selectAllCheckbox = screen.getByRole('checkbox', {
      name: /Chọn tất cả hàng hóa/i
    }) as HTMLInputElement;

    expect(selectAllCheckbox).not.toBeChecked();
    expect(selectAllCheckbox.indeterminate).toBe(true);
  });

  it('falls back to onToggleSelectItem if onToggleSelectAll is not passed', () => {
    const handleToggleSelectItem = vi.fn();

    render(
      <ProductList
        items={mockItems}
        selectedItemIds={new Set()}
        onToggleSelectItem={handleToggleSelectItem}
        onQuantityChange={vi.fn()}
        onPriceChange={vi.fn()}
        onPricingChange={vi.fn()}
        onNoteChange={vi.fn()}
        onDuplicate={vi.fn()}
        onRemove={vi.fn()}
      />
    );

    const selectAllCheckbox = screen.getByRole('checkbox', { name: /Chọn tất cả hàng hóa/i });
    fireEvent.click(selectAllCheckbox);

    expect(handleToggleSelectItem).toHaveBeenCalledTimes(3);
    expect(handleToggleSelectItem).toHaveBeenCalledWith('item-1', true);
    expect(handleToggleSelectItem).toHaveBeenCalledWith('item-2', true);
    expect(handleToggleSelectItem).toHaveBeenCalledWith('item-3', true);
  });

  it('disables select all checkbox when cart is empty', () => {
    render(
      <ProductList
        items={[]}
        selectedItemIds={new Set()}
        onToggleSelectItem={vi.fn()}
        onToggleSelectAll={vi.fn()}
        onQuantityChange={vi.fn()}
        onPriceChange={vi.fn()}
        onPricingChange={vi.fn()}
        onNoteChange={vi.fn()}
        onDuplicate={vi.fn()}
        onRemove={vi.fn()}
      />
    );

    const selectAllCheckbox = screen.getByRole('checkbox', { name: /Chọn tất cả hàng hóa/i });
    expect(selectAllCheckbox).toBeDisabled();
  });
});
