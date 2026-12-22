import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MobileLineItemCard } from '../components/mobile/MobileLineItemCard';
import { ProductList } from '../components/sales/ProductList';
import * as useIsMobileHook from '../hooks/useIsMobile';
import type { LineItem } from '../types/sales';

describe('MobileLineItemCard Pricing & Discount Regression Suite (P0 Fix)', () => {
  const mockItem: LineItem = {
    id: 'item-1',
    index: 1,
    code: 'SP001',
    name: 'Sơn Dulux 5L',
    unit: 'Thùng',
    price: 500000,
    basePrice: 500000,
    quantity: 2,
    discountType: 'amount',
    discountValue: 0,
    total: 1000000
  };

  it('1. Renders price and allows clicking "Sửa giá" button to open pricing panel', async () => {
    const onPriceChange = vi.fn();
    const onPricingChange = vi.fn();

    render(
      <MobileLineItemCard
        item={mockItem}
        onQuantityChange={vi.fn()}
        onPriceChange={onPriceChange}
        onPricingChange={onPricingChange}
        onNoteChange={vi.fn()}
        onRemove={vi.fn()}
      />
    );

    // Initial price should be visible
    expect(screen.getByText(/500\.000/)).toBeInTheDocument();

    // Click "Sửa giá" button
    const editPriceBtn = screen.getByRole('button', { name: /sửa giá/i });
    expect(editPriceBtn).toBeInTheDocument();
    fireEvent.click(editPriceBtn);

    // Panel should open
    expect(screen.getByText(/sửa giá & giảm giá/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/đóng sửa giá/i)).toBeInTheDocument();
  });

  it('2. Changes base price and calls onPricingChange with new price', async () => {
    const user = userEvent.setup();
    const onPricingChange = vi.fn();

    render(
      <MobileLineItemCard
        item={mockItem}
        onQuantityChange={vi.fn()}
        onPriceChange={vi.fn()}
        onPricingChange={onPricingChange}
        onNoteChange={vi.fn()}
        onRemove={vi.fn()}
      />
    );

    // Open panel
    await user.click(screen.getByRole('button', { name: /sửa giá/i }));

    // Find price input and change value
    const priceInputs = screen.getAllByRole('textbox');
    // First textbox in panel is price
    const priceInput = priceInputs.find((input) => (input as HTMLInputElement).value.includes('500.000'));
    expect(priceInput).toBeDefined();

    await user.clear(priceInput!);
    await user.type(priceInput!, '450000');

    // Click "Áp dụng"
    await user.click(screen.getByRole('button', { name: /áp dụng/i }));

    expect(onPricingChange).toHaveBeenCalledWith('item-1', expect.objectContaining({
      basePrice: 450000
    }));
  });

  it('3. Applies percent discount and displays badge', async () => {
    const user = userEvent.setup();
    const onPricingChange = vi.fn();

    const discountedItem: LineItem = {
      ...mockItem,
      basePrice: 500000,
      price: 450000,
      discountType: 'percent',
      discountValue: 10
    };

    const { rerender } = render(
      <MobileLineItemCard
        item={discountedItem}
        onQuantityChange={vi.fn()}
        onPriceChange={vi.fn()}
        onPricingChange={onPricingChange}
        onNoteChange={vi.fn()}
        onRemove={vi.fn()}
      />
    );

    // Should display discount badge -10%
    expect(screen.getByText('-10%')).toBeInTheDocument();
  });

  it('4. ReadOnly mode hides Sửa giá button and disables editing', () => {
    render(
      <MobileLineItemCard
        item={mockItem}
        isReadOnly={true}
        onQuantityChange={vi.fn()}
        onPriceChange={vi.fn()}
        onNoteChange={vi.fn()}
        onRemove={vi.fn()}
      />
    );

    expect(screen.queryByRole('button', { name: /sửa giá/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /ghi chú/i })).not.toBeInTheDocument();
  });

  it('5. UI Alignment: Đơn giá and Giảm giá inputs and labels are strictly aligned on the same axis with uniform height', () => {
    render(
      <MobileLineItemCard
        item={mockItem}
        onQuantityChange={vi.fn()}
        onPriceChange={vi.fn()}
        onPricingChange={vi.fn()}
        onNoteChange={vi.fn()}
        onRemove={vi.fn()}
      />
    );

    // Open pricing panel
    fireEvent.click(screen.getByRole('button', { name: /sửa giá/i }));

    const priceInput = screen.getByTestId('mobile-line-price-input');
    const discountInput = screen.getByTestId('mobile-line-discount-input');

    expect(priceInput).toBeInTheDocument();
    expect(discountInput).toBeInTheDocument();

    // Verify both inputs have identical height class and styling
    expect(priceInput.className).toContain('h-10');
    expect(discountInput.className).toContain('h-10');
    expect(priceInput.className).toContain('rounded-lg');
    expect(discountInput.className).toContain('rounded-lg');

    // Verify grid container uses 2-row grid with gap-x-2 and gap-y-1.5
    const gridContainer = priceInput.closest('.grid');
    expect(gridContainer).toBeInTheDocument();
    expect(gridContainer?.className).toContain('grid-cols-2');
    expect(gridContainer?.className).toContain('gap-x-2');
    expect(gridContainer?.className).toContain('gap-y-1.5');

    // Verify both label headers have identical h-6 flex items-center height
    const priceLabel = screen.getByText('Đơn giá (₫)').parentElement;
    const discountLabel = screen.getByText('Giảm giá').parentElement;
    expect(priceLabel?.className).toContain('h-6');
    expect(priceLabel?.className).toContain('items-center');
    expect(discountLabel?.className).toContain('h-6');
    expect(discountLabel?.className).toContain('items-center');
  });

  it('6. Unit Conversion: Renders unit select dropdown when multiple unitOptions exist and calls onUnitChange', () => {
    const onUnitChange = vi.fn();
    const multiUnitItem: LineItem = {
      ...mockItem,
      unit: 'Thùng',
      unitId: 'unit-1',
      unitOptions: [
        { id: 'unit-1', name: 'Thùng', conversionRate: 1, isBase: true },
        { id: 'unit-2', name: 'Hộp', conversionRate: 4, isBase: false }
      ]
    };

    const { rerender } = render(
      <MobileLineItemCard
        item={multiUnitItem}
        onQuantityChange={vi.fn()}
        onPriceChange={vi.fn()}
        onPricingChange={vi.fn()}
        onUnitChange={onUnitChange}
        onNoteChange={vi.fn()}
        onRemove={vi.fn()}
      />
    );

    const unitSelect = screen.getByTestId('mobile-unit-select') as HTMLSelectElement;
    expect(unitSelect).toBeInTheDocument();
    expect(unitSelect.value).toBe('unit-1');

    // Change unit to 'Hộp' (unit-2)
    fireEvent.change(unitSelect, { target: { value: 'unit-2' } });
    expect(onUnitChange).toHaveBeenCalledWith('item-1', 'unit-2');

    // In read-only mode, select dropdown should NOT be rendered
    rerender(
      <MobileLineItemCard
        item={multiUnitItem}
        isReadOnly={true}
        onQuantityChange={vi.fn()}
        onPriceChange={vi.fn()}
        onPricingChange={vi.fn()}
        onUnitChange={onUnitChange}
        onNoteChange={vi.fn()}
        onRemove={vi.fn()}
      />
    );

    expect(screen.queryByTestId('mobile-unit-select')).not.toBeInTheDocument();
    expect(screen.getByText('/ Thùng')).toBeInTheDocument();
  });

  it('7. Mobile Search Omnibar removes "(F3)" desktop keyboard shortcut on mobile screens', () => {
    const spy = vi.spyOn(useIsMobileHook, 'useIsMobile').mockReturnValue(true);

    const { rerender } = render(
      <ProductList
        {...({
          items: [],
          products: [],
          onQuantityChange: vi.fn(),
          onPriceChange: vi.fn(),
          onPricingChange: vi.fn(),
          onNoteChange: vi.fn(),
          onDuplicate: vi.fn(),
          onRemove: vi.fn(),
          searchPlaceholder: "Tìm hàng hóa (F3)"
        } as any)}
      />
    );

    // Should NOT have "(F3)" on mobile
    expect(screen.queryByPlaceholderText('Tìm hàng hóa (F3)')).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText('Tìm hàng hóa...')).toBeInTheDocument();

    // Check return mode search placeholder
    rerender(
      <ProductList
        {...({
          items: [],
          products: [],
          onQuantityChange: vi.fn(),
          onPriceChange: vi.fn(),
          onPricingChange: vi.fn(),
          onNoteChange: vi.fn(),
          onDuplicate: vi.fn(),
          onRemove: vi.fn(),
          searchPlaceholder: "Tìm hàng trả (F3)"
        } as any)}
      />
    );
    expect(screen.queryByPlaceholderText('Tìm hàng trả (F3)')).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText('Tìm hàng trả...')).toBeInTheDocument();

    spy.mockRestore();
  });
});
