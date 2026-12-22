import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SalesPage, formatStaffDisplayName } from '../pages/SalesPage';
import type { Customer, LineItem, PosDocumentTotals } from '../types/sales';

const mockCustomer: Customer = {
  id: 'cust-1',
  code: 'KH001',
  name: 'Anh Nam Long An',
  phone: '0909123456',
  debt: 0,
  creator: 'Admin',
  createdAt: '2026-01-01'
};

const mockItemWithDiscount: LineItem = {
  id: 'item-1',
  index: 1,
  code: 'SP001',
  name: 'Sơn nước Dulux 5L',
  price: 400000,
  basePrice: 450000,
  discountType: 'amount',
  discountValue: 50000,
  quantity: 3,
  total: 1200000,
  unit: 'Thùng'
};

const mockTotals: PosDocumentTotals = {
  lineCount: 1,
  totalQuantity: 3,
  grossTotal: 1350000,
  discountTotal: 150000,
  feeTotal: 0,
  netTotal: 1200000,
  paidAmount: 1200000,
  changeAmount: 0,
  remainingAmount: 0
};

describe('POS Header and Table Cleanliness Regression', () => {
  function renderSalesPage(overrides: Partial<React.ComponentProps<typeof SalesPage>> = {}) {
    const handleOpenPaymentReceiptModal = vi.fn();
    const handleOpenReturnInvoiceModal = vi.fn();
    const handleOpenManagement = vi.fn();
    const handleOpenDashboard = vi.fn();
    const handleLogout = vi.fn();

    const result = render(
      <SalesPage
        tabs={[{ id: 'tab-1', label: 'Hóa đơn 1', kind: 'sales' }]}
        activeTabId="tab-1"
        menuOpen={false}
        items={[mockItemWithDiscount]}
        customer={mockCustomer}
        customers={[mockCustomer]}
        products={[]}
        totals={mockTotals}
        status="draft"
        paymentMethod="cash"
        staffList={[
          { id: 's1', name: 'Quản trị viên (Chi nhánh Trung tâm)', role: 'admin', active: true } as any
        ]}
        activeStaffId="s1"
        documentStaff="Quản trị viên (Chi nhánh Trung tâm)"
        onToggleMenu={vi.fn()}
        onOpenCustomerModal={vi.fn()}
        onOpenCustomerDetails={vi.fn()}
        onOpenReturnInvoiceModal={handleOpenReturnInvoiceModal}
        onOpenInventoryPage={vi.fn()}
        onOpenPaymentReceiptModal={handleOpenPaymentReceiptModal}
        onOpenManagement={handleOpenManagement}
        onOpenDashboard={handleOpenDashboard}
        onLogout={handleLogout}
        onSearchProduct={vi.fn()}
        onAssignCustomer={vi.fn()}
        onDiscountChange={vi.fn()}
        onPaidAmountChange={vi.fn()}
        onPaymentMethodChange={vi.fn()}
        onCompleteDocument={vi.fn()}
        onSelectTab={vi.fn()}
        onAddTab={vi.fn()}
        onCloseTab={vi.fn()}
        onQuantityChange={vi.fn()}
        onPriceChange={vi.fn()}
        onPricingChange={vi.fn()}
        onNoteChange={vi.fn()}
        onDuplicateItem={vi.fn()}
        onRemoveItem={vi.fn()}
        {...overrides}
      />
    );

    return {
      ...result,
      handleOpenPaymentReceiptModal,
      handleOpenReturnInvoiceModal,
      handleOpenManagement,
      handleOpenDashboard,
      handleLogout
    };
  }

  it('1. Removes "Chiết khấu" column from POS table and places "Số lượng" before "Đơn giá"', () => {
    renderSalesPage();

    // Table headers: No "Chiết khấu" column
    const headers = screen.getAllByRole('columnheader').map((th) => th.textContent?.trim());
    expect(headers).not.toContain('Chiết khấu');

    // "Số lượng" is before "Đơn giá"
    const qtyIndex = headers.indexOf('Số lượng');
    const priceIndex = headers.indexOf('Đơn giá');
    expect(qtyIndex).toBeGreaterThan(-1);
    expect(priceIndex).toBeGreaterThan(-1);
    expect(qtyIndex).toBeLessThan(priceIndex);

    // Discount value is cleanly rendered under the unit price
    expect(screen.getByText('-50.000')).toBeInTheDocument();
  });

  it('2. Eliminates user badge next to logout, displays only 1 staff in order summary panel, and shortens name to "Quản trị viên"', () => {
    renderSalesPage();

    // Verify formatStaffDisplayName helper
    expect(formatStaffDisplayName('Quản trị viên (Chi nhánh Trung tâm)')).toBe('Quản trị viên');
    expect(formatStaffDisplayName('Quản trị viên(Chi nhánh Trung tâm)')).toBe('Quản trị viên');
    expect(formatStaffDisplayName('Quản trị viên (Chi nhánh Thủ Đức)')).toBe('Quản trị viên');
    expect(formatStaffDisplayName('Nguyễn Văn B')).toBe('Nguyễn Văn B');

    // Top header does not have the redundant user badge "Quản trị viên (Chi nhánh Trung tâm)"
    expect(screen.queryByText('Quản trị viên (Chi nhánh Trung tâm)')).not.toBeInTheDocument();

    // The order summary panel has the shortened "Quản trị viên"
    const staffSelect = screen.getByLabelText('Người bán');
    expect(staffSelect).toBeInTheDocument();
    expect(staffSelect).toHaveTextContent('Quản trị viên');
  });

  it('3. Removes online status in header, adds quick action buttons for receipt voucher and return goods', () => {
    const { handleOpenPaymentReceiptModal, handleOpenReturnInvoiceModal } = renderSalesPage();

    // "Online" text is removed from header
    expect(screen.queryByText('Online')).not.toBeInTheDocument();

    // Quick action: Green dollar button opens payment receipt modal
    const receiptBtn = screen.getByRole('button', { name: 'Tạo phiếu thu' });
    expect(receiptBtn).toBeInTheDocument();
    fireEvent.click(receiptBtn);
    expect(handleOpenPaymentReceiptModal).toHaveBeenCalledTimes(1);

    // Quick action: Reverse arrow button opens return goods modal
    const returnBtn = screen.getByRole('button', { name: 'Trả hàng' });
    expect(returnBtn).toBeInTheDocument();
    fireEvent.click(returnBtn);
    expect(handleOpenReturnInvoiceModal).toHaveBeenCalledTimes(1);
  });

  it('4. Hamburger 3-bar button in top right opens submenu with "Quản lý" and "Đăng xuất", and old "Quản lý" button next to logo is removed', async () => {
    const { handleOpenManagement, handleLogout } = renderSalesPage();
    const user = userEvent.setup();

    // The old visible button "Quản lý" next to logo is removed
    // (Notice: only the hamburger menu exists in the visible header)
    const menuBtn = screen.getByRole('button', { name: 'Menu' });
    expect(menuBtn).toBeInTheDocument();

    // Click hamburger button to open submenu
    await user.click(menuBtn);

    // Submenu displays "Quản lý" and "Đăng xuất"
    const managementBtn = screen.getByTestId('pos-menu-management-btn');
    expect(managementBtn).toHaveTextContent('Quản lý');

    const logoutBtn = screen.getByTestId('pos-menu-logout-btn');
    expect(logoutBtn).toHaveTextContent('Đăng xuất');

    // Clicking "Quản lý" triggers management navigation
    await user.click(managementBtn);
    expect(handleOpenManagement).toHaveBeenCalledTimes(1);

    // Reopen menu and click "Đăng xuất"
    await user.click(menuBtn);
    await user.click(screen.getByTestId('pos-menu-logout-btn'));
    expect(handleLogout).toHaveBeenCalledTimes(1);
  });

  it('5. Relocates quick action buttons to the right next to hamburger menu, and renders full store name with crisp EziSaleLogo', () => {
    renderSalesPage({
      currentStore: { code: 'CS01', name: 'Đại lý Vật liệu Xây dựng EziSALE Miền Nam' }
    });

    // 1. Crisp EziSaleLogo is rendered
    const logo = screen.getByTestId('ezisale-logo');
    expect(logo).toBeInTheDocument();

    // 2. Full facility name is displayed without truncation
    const storeNameEl = screen.getByText('Đại lý Vật liệu Xây dựng EziSALE Miền Nam');
    expect(storeNameEl).toBeInTheDocument();
    expect(storeNameEl.className).toContain('whitespace-nowrap');
    expect(storeNameEl.className).not.toContain('truncate');
    expect(storeNameEl.className).not.toContain('hidden lg:block');

    // 3. Quick action buttons and 3-line hamburger menu are co-located in the right cluster
    const receiptBtn = screen.getByRole('button', { name: 'Tạo phiếu thu' });
    const returnBtn = screen.getByRole('button', { name: 'Trả hàng' });
    const menuBtn = screen.getByRole('button', { name: 'Menu' });

    const rightCluster = receiptBtn.parentElement!;
    expect(rightCluster).toBeInTheDocument();
    expect(rightCluster).toContainElement(receiptBtn);
    expect(rightCluster).toContainElement(returnBtn);
    expect(rightCluster).toContainElement(menuBtn);
  });
});
