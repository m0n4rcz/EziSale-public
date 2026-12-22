import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { CustomerCreateModal, CustomerGroupCombobox } from '../components/modals/CustomerCreateModal';

describe('CustomerCreateModal UI & iPadOS Form Regression Suite (modalthemkhach.html)', () => {
  const existingGroups = ['Khách lẻ', 'Thợ', 'Đại lý', 'Công ty'];

  it('1. Renders the modal with iPadOS Form Sheet layout matching modalthemkhach.html', () => {
    render(
      <CustomerCreateModal
        onClose={vi.fn()}
        onSubmit={vi.fn()}
        existingGroups={existingGroups}
      />
    );

    // Header buttons & title
    expect(screen.getByRole('button', { name: /hủy/i })).toBeInTheDocument();
    expect(screen.getByText('Thêm khách hàng')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^lưu$/i })).toBeInTheDocument();

    // Default Avatar initial icon
    expect(screen.getByText('👤')).toBeInTheDocument();

    // Nhóm 1: Thông tin liên hệ chính
    expect(screen.getByText('Thông tin liên hệ chính')).toBeInTheDocument();
    expect(screen.getByText(/tên khách/i)).toBeInTheDocument();
    expect(screen.getByText('Điện thoại')).toBeInTheDocument();
    expect(screen.getByText('Nhóm khách')).toBeInTheDocument();

    // Nhóm 2: Định danh & Địa chỉ
    expect(screen.getByText('Định danh & Địa chỉ')).toBeInTheDocument();
    expect(screen.getByText('Mã khách')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /tự tạo/i })).toBeInTheDocument();
    expect(screen.getByText('Email')).toBeInTheDocument();
    expect(screen.getByText('Địa chỉ')).toBeInTheDocument();

    // Nhóm 3: Ghi chú
    expect(screen.getByText('Ghi chú')).toBeInTheDocument();

    // Footer
    expect(screen.getByText(/dấu/i)).toBeInTheDocument();
    expect(screen.getByText(/mặc định: nhóm khách lẻ/i)).toBeInTheDocument();
  });

  it('2. Dynamically updates avatar initial when typing customer name', () => {
    render(
      <CustomerCreateModal
        onClose={vi.fn()}
        onSubmit={vi.fn()}
        existingGroups={existingGroups}
      />
    );

    const nameInput = screen.getByPlaceholderText('Nhập họ và tên khách hàng...');
    const avatarEl = document.getElementById('avatarInitial');
    expect(avatarEl?.textContent).toBe('👤');

    // 1 word name
    fireEvent.change(nameInput, { target: { value: 'Minh' } });
    expect(avatarEl?.textContent).toBe('M');

    // Multi-word name
    fireEvent.change(nameInput, { target: { value: 'Nguyễn Văn Minh' } });
    expect(avatarEl?.textContent).toBe('NM');

    // Clearing name restores icon
    fireEvent.change(nameInput, { target: { value: '   ' } });
    expect(avatarEl?.textContent).toBe('👤');
  });

  it('3. Generates random customer code when clicking "Tự tạo"', () => {
    render(
      <CustomerCreateModal
        onClose={vi.fn()}
        onSubmit={vi.fn()}
        existingGroups={existingGroups}
      />
    );

    const codeInput = screen.getByPlaceholderText('Để trống để tự tạo mã') as HTMLInputElement;
    expect(codeInput.value).toBe('');

    const generateBtn = screen.getByRole('button', { name: /tự tạo/i });
    fireEvent.click(generateBtn);

    expect(codeInput.value).toMatch(/^KH000\d{3}$/);
  });

  it('4. Disables "Lưu" button when name is empty and enables when filled', () => {
    render(
      <CustomerCreateModal
        onClose={vi.fn()}
        onSubmit={vi.fn()}
        existingGroups={existingGroups}
      />
    );

    const saveButton = screen.getByRole('button', { name: /^lưu$/i });
    expect(saveButton).toBeDisabled();

    const nameInput = screen.getByPlaceholderText('Nhập họ và tên khách hàng...');
    fireEvent.change(nameInput, { target: { value: 'Anh Ba Hưng' } });
    expect(saveButton).toBeEnabled();

    fireEvent.change(nameInput, { target: { value: '   ' } });
    expect(saveButton).toBeDisabled();
  });

  it('5. Submits form correctly with trimmed payload', async () => {
    const handleSubmit = vi.fn();
    render(
      <CustomerCreateModal
        onClose={vi.fn()}
        onSubmit={handleSubmit}
        existingGroups={existingGroups}
      />
    );

    fireEvent.change(screen.getByPlaceholderText('Nhập họ và tên khách hàng...'), {
      target: { value: '  Công Ty Xây Dựng Bình An  ' }
    });
    fireEvent.change(screen.getByPlaceholderText('Số điện thoại di động...'), {
      target: { value: ' 0909123456 ' }
    });
    fireEvent.change(screen.getByPlaceholderText('email@example.com'), {
      target: { value: ' binhan@example.com ' }
    });
    fireEvent.change(screen.getByPlaceholderText('Số nhà, đường, phường xã, huyện...'), {
      target: { value: ' 123 Lê Lợi, P. Bến Nghé, Q.1 ' }
    });
    fireEvent.change(screen.getByPlaceholderText('Nhập ghi chú sở thích, thói quen thanh toán, người giới thiệu...'), {
      target: { value: ' Giao giờ hành chính ' }
    });

    const saveButton = screen.getByRole('button', { name: /^lưu$/i });
    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(handleSubmit).toHaveBeenCalledTimes(1);
    });

    expect(handleSubmit).toHaveBeenCalledWith({
      name: 'Công Ty Xây Dựng Bình An',
      code: undefined,
      phone: '0909123456',
      email: 'binhan@example.com',
      address: '123 Lê Lợi, P. Bến Nghé, Q.1',
      note: 'Giao giờ hành chính',
      group: 'Khách lẻ'
    });
  });

  it('6. Closes modal on clicking "Hủy" or pressing Escape', () => {
    const handleClose = vi.fn();
    render(
      <CustomerCreateModal
        onClose={handleClose}
        onSubmit={vi.fn()}
        existingGroups={existingGroups}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /hủy/i }));
    expect(handleClose).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(handleClose).toHaveBeenCalledTimes(2);
  });

  it('7. CustomerGroupCombobox displays dropdown suggestions when typing or focusing', () => {
    const handleChange = vi.fn();
    render(
      <CustomerGroupCombobox
        value=""
        onChange={handleChange}
        existingGroups={['Đại lý', 'Công trình', 'Thợ hồ']}
      />
    );

    const input = screen.getByRole('textbox', { name: /nhóm khách hàng/i });
    fireEvent.focus(input);

    expect(screen.getByText('Đại lý')).toBeInTheDocument();
    expect(screen.getByText('Công trình')).toBeInTheDocument();
    expect(screen.getByText('Thợ hồ')).toBeInTheDocument();

    fireEvent.mouseDown(screen.getByText('Công trình'));
    expect(handleChange).toHaveBeenCalledWith('Công trình');
  });
});
