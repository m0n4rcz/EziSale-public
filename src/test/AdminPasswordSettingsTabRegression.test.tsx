import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { StaffPage } from '../pages/StaffPage';
import * as api from '../lib/api';

import type { StaffMember } from '../types/sales';

describe('Admin Password & Settings Tab Regression Tests', () => {
  const mockStaff: StaffMember[] = [
    { id: 'st-1', code: 'NV01', name: 'Nguyễn Văn A', phone: '0901234567', department: 'Bán hàng', status: 'active' },
    { id: 'st-2', code: 'NV02', name: 'Trần Thị B', phone: '0909876543', department: 'Kho', status: 'active' }
  ];

  const defaultProps = {
    staff: mockStaff,
    onCreateStaff: vi.fn(),
    onUpdateStaff: vi.fn(),
    staffName: 'Quản trị viên',
    onBackToPos: vi.fn(),
    onOpenDashboard: vi.fn(),
    onOpenInventoryPage: vi.fn(),
    onOpenInventoryAuditPage: vi.fn(),
    onOpenOrdersPage: vi.fn(),
    onOpenCustomersPage: vi.fn(),
    onOpenSuppliersPage: vi.fn(),
    onOpenPurchaseOrdersPage: vi.fn(),
    onOpenCashbookPage: vi.fn(),
    onOpenReportsPage: vi.fn(),
    onOpenStaffPage: vi.fn(),
    onOpenPrintTemplatesPage: vi.fn()
  };

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    localStorage.setItem('pos_store_code', 'CS01');
    localStorage.setItem(
      'pos_auth_user',
      JSON.stringify({
        id: 'cs01-admin',
        username: 'admin_cs01',
        name: 'Quản trị viên (Chi nhánh Trung tâm)',
        role: 'admin',
        storeCode: 'CS01'
      })
    );
  });

  it('1. Renders segmented tabs for Staff List and Account & Security', () => {
    render(<StaffPage {...defaultProps} />);

    expect(screen.getByRole('tab', { name: /Danh sách nhân sự/i })).toBeDefined();
    expect(screen.getByRole('tab', { name: /Tài khoản & Bảo mật/i })).toBeDefined();
    expect(screen.getByText('Mã nhân viên')).toBeDefined();
    expect(screen.getByText('NV01')).toBeDefined();
  });

  it('2. Switches to Account & Security tab and displays facility identity, accounts list, and password form', async () => {
    render(<StaffPage {...defaultProps} />);

    const settingsTab = screen.getByRole('tab', { name: /Tài khoản & Bảo mật/i });
    fireEvent.click(settingsTab);

    expect(screen.getByRole('tab', { name: /Quản trị viên/i })).toBeDefined();
    expect(screen.getByRole('tab', { name: /Thu ngân/i })).toBeDefined();
    expect(screen.getAllByText('Quản trị viên').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('admin_cs01')).toBeDefined();
    expect(screen.getByLabelText(/Mật khẩu hiện tại/i, { selector: '#current-password' })).toBeDefined();
    expect(screen.getByLabelText(/^Mật khẩu mới/i)).toBeDefined();
    expect(screen.getByLabelText(/Xác nhận mật khẩu mới/i)).toBeDefined();
    expect(screen.getByLabelText(/^Mã PIN đăng nhập nhanh$/i)).toBeDefined();
  });

  it('3. Shows validation checklist, real-time match status, and disables save button when invalid', async () => {
    render(<StaffPage {...defaultProps} />);

    fireEvent.click(screen.getByRole('tab', { name: /Tài khoản & Bảo mật/i }));

    const currentPassInput = screen.getByLabelText(/Mật khẩu hiện tại/i, { selector: '#current-password' });
    const newPassInput = screen.getByLabelText(/^Mật khẩu mới/i);
    const confirmPassInput = screen.getByLabelText(/Xác nhận mật khẩu mới/i);
    const submitBtn = screen.getByRole('button', { name: /Đổi mật khẩu/i });

    // Initial state: submit button should be disabled
    expect(submitBtn.hasAttribute('disabled')).toBe(true);

    // Too short password
    fireEvent.change(currentPassInput, { target: { value: 'demo_cs01_pass' } });
    fireEvent.change(newPassInput, { target: { value: '123' } });
    fireEvent.change(confirmPassInput, { target: { value: '123' } });

    // Submit button still disabled because < 8 chars and missing letters
    expect(submitBtn.hasAttribute('disabled')).toBe(true);
    expect(screen.getAllByText(/Tối thiểu 8 ký tự/i).length).toBeGreaterThanOrEqual(1);

    // Mismatched confirmation shows real-time message without clicking
    fireEvent.change(newPassInput, { target: { value: 'newSecurePassword123' } });
    fireEvent.change(confirmPassInput, { target: { value: 'differentConfirmPass' } });

    expect(screen.getByText(/Mật khẩu xác nhận chưa khớp/i)).toBeDefined();
    expect(submitBtn.hasAttribute('disabled')).toBe(true);
  });

  it('4. Successfully submits password change, clears form, and displays logout devices prompt', async () => {
    const changeSpy = vi.spyOn(api, 'changeAdminPassword').mockResolvedValueOnce({
      ok: true,
      message: 'Đổi mật khẩu Quản trị viên thành công!'
    });

    render(<StaffPage {...defaultProps} />);

    fireEvent.click(screen.getByRole('tab', { name: /Tài khoản & Bảo mật/i }));

    const currentPassInput = screen.getByLabelText(/Mật khẩu hiện tại/i, { selector: '#current-password' }) as HTMLInputElement;
    const newPassInput = screen.getByLabelText(/^Mật khẩu mới/i) as HTMLInputElement;
    const confirmPassInput = screen.getByLabelText(/Xác nhận mật khẩu mới/i) as HTMLInputElement;
    const submitBtn = screen.getByRole('button', { name: /Đổi mật khẩu/i });

    fireEvent.change(currentPassInput, { target: { value: 'demo_cs01_pass' } });
    fireEvent.change(newPassInput, { target: { value: 'brandNewSecretPass!2026' } });
    fireEvent.change(confirmPassInput, { target: { value: 'brandNewSecretPass!2026' } });

    expect(submitBtn.hasAttribute('disabled')).toBe(false);
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(changeSpy).toHaveBeenCalledWith({
        currentPassword: 'demo_cs01_pass',
        newPassword: 'brandNewSecretPass!2026',
        newPin: undefined
      });
      expect(screen.getByText(/Đổi mật khẩu Quản trị viên thành công!/i)).toBeDefined();
      expect(currentPassInput.value).toBe('');
      expect(newPassInput.value).toBe('');
      expect(confirmPassInput.value).toBe('');
      expect(screen.getByText(/Bạn có muốn đăng xuất khỏi các thiết bị khác để đảm bảo an toàn tuyệt đối không\?/i)).toBeDefined();
    });
  });

  it('5. "Hủy" button resets all inputs and error states', () => {
    render(<StaffPage {...defaultProps} />);

    fireEvent.click(screen.getByRole('tab', { name: /Tài khoản & Bảo mật/i }));

    const currentPassInput = screen.getByLabelText(/Mật khẩu hiện tại/i, { selector: '#current-password' }) as HTMLInputElement;
    const newPassInput = screen.getByLabelText(/^Mật khẩu mới/i) as HTMLInputElement;
    const resetBtns = screen.getAllByRole('button', { name: /Hủy|Nhập lại/i });
    const resetBtn = resetBtns[0];

    fireEvent.change(currentPassInput, { target: { value: 'something' } });
    fireEvent.change(newPassInput, { target: { value: 'testing123' } });

    expect(currentPassInput.value).toBe('something');
    expect(newPassInput.value).toBe('testing123');

    fireEvent.click(resetBtn);

    expect(currentPassInput.value).toBe('');
    expect(newPassInput.value).toBe('');
  });

  it('6. Can switch back and forth between tabs without losing data', () => {
    render(<StaffPage {...defaultProps} />);

    // Go to settings tab
    fireEvent.click(screen.getByRole('tab', { name: /Tài khoản & Bảo mật/i }));
    expect(screen.getAllByText('Quản trị viên').length).toBeGreaterThanOrEqual(1);

    // Go back to staff list tab
    fireEvent.click(screen.getByRole('tab', { name: /Danh sách nhân sự/i }));
    expect(screen.getByText('Mã nhân viên')).toBeDefined();
    expect(screen.getByText('NV01')).toBeDefined();
  });

  it('7. Switches to Cashier account and updates cashier password', async () => {
    const cashierChangeSpy = vi.spyOn(api, 'changeCashierPassword').mockResolvedValueOnce({
      ok: true,
      message: 'Cập nhật mật khẩu Thu ngân thành công!'
    });

    render(<StaffPage {...defaultProps} />);

    fireEvent.click(screen.getByRole('tab', { name: /Tài khoản & Bảo mật/i }));

    // Click account in list for Cashier
    const cashierAccountBtn = screen.getByRole('tab', { name: /Thu ngân/i });
    fireEvent.click(cashierAccountBtn);

    expect(screen.getAllByText('Thu ngân').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('cashier_cs01')).toBeDefined();

    const newPassInput = screen.getByLabelText(/^Mật khẩu mới cho Thu ngân/i) as HTMLInputElement;
    const confirmPassInput = screen.getByLabelText(/^Xác nhận mật khẩu mới cho Thu ngân/i) as HTMLInputElement;
    const submitBtn = screen.getByRole('button', { name: /Đổi mật khẩu Thu ngân/i });

    fireEvent.change(newPassInput, { target: { value: 'cashierPass2026!' } });
    fireEvent.change(confirmPassInput, { target: { value: 'cashierPass2026!' } });

    expect(submitBtn.hasAttribute('disabled')).toBe(false);
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(cashierChangeSpy).toHaveBeenCalledWith({
        newPassword: 'cashierPass2026!'
      });
      expect(screen.getAllByText(/Cập nhật mật khẩu Thu ngân thành công!/i).length).toBeGreaterThanOrEqual(1);
      expect(newPassInput.value).toBe('');
      expect(confirmPassInput.value).toBe('');
    });
  });

  it('8. Validates and submits separate PIN setup form', async () => {
    const adminPinSpy = vi.spyOn(api, 'changeAdminPassword').mockResolvedValueOnce({
      ok: true,
      message: 'Đã đặt mã PIN POS thành công!'
    });

    render(<StaffPage {...defaultProps} />);

    fireEvent.click(screen.getByRole('tab', { name: /Tài khoản & Bảo mật/i }));

    const pinAuthPassInput = screen.getByLabelText(/^Mật khẩu hiện tại/i, { selector: '#current-password' }) as HTMLInputElement;
    const newPinInput = screen.getByLabelText(/^Mã PIN đăng nhập nhanh$/i) as HTMLInputElement;
    const confirmPinInput = screen.getByLabelText(/^Xác nhận mã PIN đăng nhập nhanh$/i) as HTMLInputElement;
    const pinSubmitBtn = screen.getByRole('button', { name: /Đặt mã PIN/i });

    // Submit button is disabled initially
    expect(pinSubmitBtn.hasAttribute('disabled')).toBe(true);

    // Enter easily guessed PIN
    fireEvent.change(pinAuthPassInput, { target: { value: 'demo_cs01_pass' } });
    fireEvent.change(newPinInput, { target: { value: '1234' } });
    expect(screen.getByText(/Mã PIN quá dễ đoán/i)).toBeDefined();
    expect(pinSubmitBtn.hasAttribute('disabled')).toBe(true);

    // Enter valid secure PIN
    fireEvent.change(newPinInput, { target: { value: '258369' } });
    fireEvent.change(confirmPinInput, { target: { value: '258369' } });

    expect(pinSubmitBtn.hasAttribute('disabled')).toBe(false);
    fireEvent.click(pinSubmitBtn);

    await waitFor(() => {
      expect(adminPinSpy).toHaveBeenCalledWith({
        currentPassword: 'demo_cs01_pass',
        newPin: '258369'
      });
      expect(screen.getAllByText(/Đã đặt mã PIN POS thành công!/i).length).toBeGreaterThanOrEqual(1);
    });
  });

  it('9. Guarantees Admin always appears first in the staff table list', () => {
    const unorderedStaff: StaffMember[] = [
      { id: 'st-z', code: 'ZZZ99', name: 'Z Nhân viên kho', department: 'Kho', role: 'warehouse', status: 'active' },
      { id: 'st-c', code: 'cashier_cs01', name: 'Thu ngân CS01', department: 'Bán hàng', role: 'cashier', status: 'active' },
      { id: 'st-a', code: 'AAA01', name: 'A Bán hàng', department: 'Bán hàng', role: 'sales', status: 'active' },
      { id: 'st-admin', code: 'admin_cs01', name: 'Quản trị viên', department: 'Quản lý', role: 'admin', status: 'active' }
    ];

    render(<StaffPage {...defaultProps} staff={unorderedStaff} />);

    // Get all staff code elements in the rendered table
    const renderedCodes = screen.getAllByTitle(/admin_cs01|cashier_cs01|AAA01|ZZZ99/).map((el) => el.textContent);
    // The very first code MUST be admin_cs01 (Admin)
    expect(renderedCodes[0]).toBe('admin_cs01');
    // The second code MUST be cashier_cs01 (Cashier)
    expect(renderedCodes[1]).toBe('cashier_cs01');
  });

  it('10. Protects Admin and Cashier accounts with disabled shield icon and blocks deletion', () => {
    const staffWithProtected: StaffMember[] = [
      { id: 'admin-1', code: 'admin_cs01', name: 'Quản trị viên', role: 'admin', department: 'Quản lý', status: 'active' },
      { id: 'cashier-1', code: 'cashier_cs01', name: 'Thu ngân', role: 'cashier', department: 'Bán hàng', status: 'active' },
      { id: 'reg-1', code: 'NV01', name: 'Nhân viên A', role: 'sales', department: 'Bán hàng', status: 'active' }
    ];

    render(<StaffPage {...defaultProps} staff={staffWithProtected} />);

    // There should be 2 protected shield buttons (for Admin & Cashier)
    const protectedButtons = screen.getAllByLabelText(/Tài khoản hệ thống được bảo vệ/i);
    expect(protectedButtons.length).toBe(2);
    expect(protectedButtons[0].hasAttribute('disabled')).toBe(true);
    expect(protectedButtons[1].hasAttribute('disabled')).toBe(true);

    // There should be only 1 delete button for the regular staff
    const deleteButtons = screen.getAllByLabelText(/Xóa nhân viên Nhân viên A/i);
    expect(deleteButtons.length).toBe(1);
  });

  it('11. Opens confirmation modal for regular staff deletion, shows invoice preservation notice, and calls onDeleteStaff', async () => {
    const onDeleteStaff = vi.fn().mockResolvedValue(undefined);
    const staffList: StaffMember[] = [
      { id: 'admin-1', code: 'admin_cs01', name: 'Quản trị viên', role: 'admin', department: 'Quản lý', status: 'active' },
      { id: 'reg-1', code: 'NV_DEL', name: 'Nhân viên Sắp Xóa', role: 'sales', department: 'Bán hàng', status: 'active' }
    ];

    render(<StaffPage {...defaultProps} staff={staffList} onDeleteStaff={onDeleteStaff} />);

    const deleteBtn = screen.getByLabelText(/Xóa nhân viên Nhân viên Sắp Xóa/i);
    fireEvent.click(deleteBtn);

    // Confirmation modal should be visible
    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeDefined();
    expect(screen.getByText(/Xác nhận xóa nhân viên/i)).toBeDefined();
    expect(dialog.textContent).toContain('Nhân viên Sắp Xóa');
    expect(screen.getByText(/Bảo toàn dữ liệu:/i)).toBeDefined();
    expect(screen.getByText(/Toàn bộ hóa đơn bán hàng, phiếu trả hàng và sổ quỹ liên quan đến nhân viên này vẫn được giữ nguyên vẹn/i)).toBeDefined();

    // Click confirm delete
    const confirmBtn = screen.getByRole('button', { name: /Xóa vĩnh viễn/i });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(onDeleteStaff).toHaveBeenCalledWith('reg-1');
      expect(screen.getByText(/Đã xóa vĩnh viễn nhân viên Nhân viên Sắp Xóa \(NV_DEL\)/i)).toBeDefined();
    });
  });
});
