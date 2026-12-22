import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { ProductCreateModal } from '../components/modals/ProductCreateModal';

describe('ProductCreateModal UI & iPadOS Form Regression Suite', () => {
  const existingCategories = ['Gạch men', 'Thiết bị vệ sinh', 'Sơn nước'];

  it('1. Renders the modal with iPadOS grouped list layout matching modalhanghoa.html', () => {
    render(
      <ProductCreateModal
        onClose={vi.fn()}
        onSubmit={vi.fn()}
        existingCategories={existingCategories}
      />
    );

    // Header navigation
    expect(screen.getByRole('button', { name: /bỏ qua|hủy/i })).toBeInTheDocument();
    expect(screen.getByText('Thêm hàng hóa')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^lưu$/i })).toBeInTheDocument();

    // Section 1: Bán hàng & Kho cơ bản
    expect(screen.getByText('Bán hàng & Kho cơ bản')).toBeInTheDocument();
    expect(screen.getByText(/tên hàng/i)).toBeInTheDocument();
    expect(screen.getByText('Giá bán lẻ')).toBeInTheDocument();
    expect(screen.getByText('Giá bán sỉ')).toBeInTheDocument();
    expect(screen.getByText('Tồn ban đầu')).toBeInTheDocument();
    expect(screen.getByText('Đơn vị tính')).toBeInTheDocument();

    // Section 2: Mã hàng & Phân loại
    expect(screen.getByText('Mã hàng & Phân loại')).toBeInTheDocument();
    expect(screen.getByText(/mã hàng \(sku\)/i)).toBeInTheDocument();
    expect(screen.getByText('Mã vạch')).toBeInTheDocument();
    expect(screen.getByText('Nhóm hàng')).toBeInTheDocument();
    expect(screen.getByText('Thương hiệu')).toBeInTheDocument();

    // Section 3: Toggle button for advanced information
    expect(screen.getByText(/thêm thông tin mở rộng/i)).toBeInTheDocument();

    // Footer info
    expect(screen.getByText(/dấu/i)).toBeInTheDocument();
    expect(screen.getByText('Mặc định: Hàng hóa bán lẻ')).toBeInTheDocument();
  });

  it('2. Disables "Lưu" button when product name is empty and enables when filled', () => {
    render(
      <ProductCreateModal
        onClose={vi.fn()}
        onSubmit={vi.fn()}
        existingCategories={existingCategories}
      />
    );

    const saveButton = screen.getByRole('button', { name: /^lưu$/i });
    expect(saveButton).toBeDisabled();

    // Type a name
    const nameInput = screen.getByPlaceholderText('Bắt buộc');
    fireEvent.change(nameInput, { target: { value: 'Gạch Prime 60x60' } });

    expect(saveButton).toBeEnabled();
  });

  it('3. Formats currency inputs and submits structured ProductPayload correctly', async () => {
    const handleSubmit = vi.fn();
    const { container } = render(
      <ProductCreateModal
        onClose={vi.fn()}
        onSubmit={handleSubmit}
        existingCategories={existingCategories}
      />
    );

    // Fill basic fields
    const nameInput = screen.getByPlaceholderText('Bắt buộc');
    fireEvent.change(nameInput, { target: { value: 'Sơn Dulux WeatherShield' } });

    const retailPriceInput = container.querySelector('#prodPrice') as HTMLInputElement;
    fireEvent.change(retailPriceInput, { target: { value: '1500000' } });
    // Tabular formatting check:
    expect(retailPriceInput).toHaveValue('1.500.000');

    const wholesalePriceInput = container.querySelector('#prodWholesale') as HTMLInputElement;
    fireEvent.change(wholesalePriceInput, { target: { value: '1400000' } });
    expect(wholesalePriceInput).toHaveValue('1.400.000');

    const stockInput = container.querySelector('#prodStock') as HTMLInputElement;
    fireEvent.change(stockInput, { target: { value: '50' } });

    const skuInput = screen.getByPlaceholderText('Để trống để tự tạo mã');
    fireEvent.change(skuInput, { target: { value: 'SP-DULUX-01' } });

    const barcodeInput = screen.getByPlaceholderText('Quét hoặc nhập mã vạch');
    fireEvent.change(barcodeInput, { target: { value: '893456789012' } });

    const brandInput = screen.getByPlaceholderText('Prime, Inax, Weber...');
    fireEvent.change(brandInput, { target: { value: 'Dulux' } });

    // Expand advanced section
    const advToggle = screen.getByText(/thêm thông tin mở rộng/i);
    fireEvent.click(advToggle);

    // Advanced fields are now visible
    expect(screen.getByPlaceholderText('Dãy A, Kệ 2...')).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('Dãy A, Kệ 2...'), { target: { value: 'Kho B - Kệ 3' } });

    const weightInput = container.querySelector('#prodWeight') as HTMLInputElement;
    fireEvent.change(weightInput, { target: { value: '25' } });

    const conversionUnitInput = screen.getByPlaceholderText('Ví dụ: Thùng, Bao...');
    fireEvent.change(conversionUnitInput, { target: { value: 'Thùng' } });

    const conversionRateInput = container.querySelector('#prodBoxRate') as HTMLInputElement;
    fireEvent.change(conversionRateInput, { target: { value: '4' } });

    const boxPriceInput = container.querySelector('#prodBoxPrice') as HTMLInputElement;
    fireEvent.change(boxPriceInput, { target: { value: '5800000' } });

    const descInput = screen.getByPlaceholderText('Ghi chú chi tiết cho sản phẩm này...');
    fireEvent.change(descInput, { target: { value: 'Sơn ngoại thất chống thấm cao cấp' } });

    // Submit form
    const saveButton = screen.getByRole('button', { name: /^lưu$/i });
    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(handleSubmit).toHaveBeenCalledTimes(1);
    });

    const submitted = handleSubmit.mock.calls[0][0];
    expect(submitted.name).toBe('Sơn Dulux WeatherShield');
    expect(submitted.code).toBe('SP-DULUX-01');
    expect(submitted.barcode).toBe('893456789012');
    expect(submitted.basePrice).toBe(1500000);
    expect(submitted.stockOnHand).toBe(50);
    expect(submitted.brand).toBe('Dulux');
    expect(submitted.location).toBe('Kho B - Kệ 3');
    expect(submitted.description).toBe('Sơn ngoại thất chống thấm cao cấp');

    // Units conversion correctly populated
    expect(submitted.units).toHaveLength(2);
    expect(submitted.units[0].isBase).toBe(true);
    expect(submitted.units[1].name).toBe('Thùng');
    expect(submitted.units[1].conversionRate).toBe(4);

    // Price books correctly populated with wholesale price
    expect(submitted.priceBooks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'retail', price: 1500000 }),
        expect.objectContaining({ id: 'wholesale', price: 1400000 })
      ])
    );
  });

  it('4. Clicking "Hủy" calls onClose handler', () => {
    const handleClose = vi.fn();
    render(
      <ProductCreateModal
        onClose={handleClose}
        onSubmit={vi.fn()}
      />
    );

    const cancelButton = screen.getByRole('button', { name: /bỏ qua|hủy/i });
    fireEvent.click(cancelButton);
    expect(handleClose).toHaveBeenCalledTimes(1);
  });

  it('5. Smart Category combobox provides auto-suggestions from existing categories', () => {
    render(
      <ProductCreateModal
        onClose={vi.fn()}
        onSubmit={vi.fn()}
        existingCategories={existingCategories}
      />
    );

    const categoryInput = screen.getByPlaceholderText('Gạch, Thiết bị vệ sinh...');
    fireEvent.focus(categoryInput);

    // Existing categories should be listed in dropdown
    expect(screen.getByText('Gạch men')).toBeInTheDocument();
    expect(screen.getByText('Thiết bị vệ sinh')).toBeInTheDocument();
    expect(screen.getByText('Sơn nước')).toBeInTheDocument();

    // Select category from dropdown
    fireEvent.click(screen.getByText('Thiết bị vệ sinh'));
    expect(categoryInput).toHaveValue('Thiết bị vệ sinh');
  });
});
