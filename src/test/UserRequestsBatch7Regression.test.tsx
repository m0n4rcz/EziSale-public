import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { ReturnDetailSheetModal } from '../components/modals/ReturnDetailSheetModal';
import { InvoiceDetailSheetModal } from '../components/modals/InvoiceDetailSheetModal';
import { OrderDetailSheetModal } from '../components/modals/OrderDetailSheetModal';
import { InventoryCheckDetailModal } from '../components/modals/InventoryCheckDetailModal';
import { CustomerDetailsModal } from '../components/modals/CustomerDetailsModal';
import { CustomerDebtStatementModal } from '../components/modals/CustomerDebtStatementModal';
import { SupplierDetailModal } from '../components/modals/SupplierDetailModal';
import { SuppliersPage } from '../pages/SuppliersPage';
import type { Customer, Supplier } from '../types/sales';

describe('User Requests Batch 7 Verification & Regression Suite', () => {
  it('1. ReturnDetailSheetModal: removes bottom-left In button and provides functioning Chi tiết header button', () => {
    const onClose = vi.fn();
    const onPrint = vi.fn();
    const onOpenViewTab = vi.fn();

    const sampleReturn: any = {
      id: 'ret-001',
      code: 'TH000001',
      status: 'Đã trả hàng',
      rawStatus: 'completed',
      customerName: 'Anh Tuấn',
      customerCode: 'KH001',
      staff: 'Thu ngân',
      total: 500000,
      paidAmount: 500000,
      items: []
    };

    render(
      <ReturnDetailSheetModal
        returnDoc={sampleReturn}
        onClose={onClose}
        onPrint={onPrint}
        onOpenViewTab={onOpenViewTab}
      />
    );

    // Verify exactly ONE "In" button in total (in header, none in footer)
    const inButtons = screen.getAllByRole('button', { name: 'In' });
    expect(inButtons.length).toBe(1);

    // Verify "Chi tiết" button in header works
    const chiTietBtn = screen.getByRole('button', { name: 'Chi tiết' });
    expect(chiTietBtn).toBeInTheDocument();
    fireEvent.click(chiTietBtn);
    expect(onOpenViewTab).toHaveBeenCalledWith(sampleReturn);
    expect(onClose).toHaveBeenCalled();
  });

  it('2. InvoiceDetailSheetModal: contains functioning Chi tiết button in header identical to ReturnDetailSheetModal', () => {
    const onClose = vi.fn();
    const onPrint = vi.fn();
    const onOpenPos = vi.fn();

    const sampleInvoice: any = {
      id: 'inv-001',
      code: 'HD000001',
      status: 'Hoàn thành',
      customerName: 'Chị Mai',
      customerCode: 'KH002',
      staff: 'Thu ngân',
      total: 1200000,
      items: []
    };

    render(
      <InvoiceDetailSheetModal
        invoice={sampleInvoice}
        onClose={onClose}
        onPrint={onPrint}
        onOpenPos={onOpenPos}
      />
    );

    const chiTietBtn = screen.getByRole('button', { name: 'Chi tiết' });
    expect(chiTietBtn).toBeInTheDocument();
    fireEvent.click(chiTietBtn);
    expect(onOpenPos).toHaveBeenCalledWith(sampleInvoice);
    expect(onClose).toHaveBeenCalled();
  });

  it('3. Click outside backdrop closes OrderDetailSheetModal and InventoryCheckDetailModal', () => {
    const onCloseOrder = vi.fn();
    const sampleOrder: any = {
      id: 'ord-001',
      code: 'DH000001',
      status: 'pending',
      customer: { id: 'c1', name: 'Khách A', phone: '0901' },
      items: [],
      total: 300000,
      paidAmount: 0
    };

    const { unmount: unmountOrder, container: orderContainer } = render(
      <OrderDetailSheetModal
        order={sampleOrder}
        onClose={onCloseOrder}
      />
    );

    const orderBackdrop = orderContainer.querySelector('.fixed.inset-0');
    expect(orderBackdrop).not.toBeNull();
    fireEvent.click(orderBackdrop!);
    expect(onCloseOrder).toHaveBeenCalled();
    unmountOrder();

    // Inventory check modal
    const onCloseCheck = vi.fn();
    const sampleCheck: any = {
      id: 'chk-001',
      code: 'KK000001',
      status: 'draft',
      createdAt: new Date().toISOString(),
      items: []
    };

    const { unmount: unmountCheck } = render(
      <InventoryCheckDetailModal
        check={sampleCheck}
        isOpen={true}
        onClose={onCloseCheck}
      />
    );

    const checkBackdrop = document.querySelector('.fixed.inset-0');
    expect(checkBackdrop).not.toBeNull();
    fireEvent.click(checkBackdrop!);
    expect(onCloseCheck).toHaveBeenCalled();
    unmountCheck();
  });

  it('4. CustomerDetailsModal: removes old notice, provides file input for avatar upload and renders image', () => {
    const sampleCustomer: Customer = {
      id: 'cust-1',
      code: 'KH001',
      name: 'Nguyễn Văn A',
      phone: '0901234567',
      debt: 0,
      creator: 'Admin',
      createdAt: '2026-11-04',
      avatar: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
    };

    render(
      <CustomerDetailsModal
        customer={sampleCustomer}
        onClose={vi.fn()}
      />
    );

    // Old notice should NOT exist
    expect(screen.queryByText(/chưa được lưu file riêng/i)).not.toBeInTheDocument();

    // Avatar image should be rendered
    const avatarImg = screen.getByRole('img', { name: 'Nguyễn Văn A' });
    expect(avatarImg).toBeInTheDocument();
    expect(avatarImg).toHaveAttribute('src', sampleCustomer.avatar);

    // File input should exist
    const fileInput = document.querySelector('input[type="file"]');
    expect(fileInput).not.toBeNull();
    expect(fileInput).toHaveAttribute('accept', 'image/*');
  });

  it('5. CustomerDebtStatementModal: fixes customer and completely removes "Đổi khách" button', () => {
    const sampleCustomer: Customer = {
      id: 'cust-1',
      code: 'KH001',
      name: 'Nguyễn Văn A',
      debt: 1000000,
      creator: 'Admin',
      createdAt: '2026-11-04'
    };

    render(
      <CustomerDebtStatementModal
        onClose={vi.fn()}
        customerId={sampleCustomer.id}
        customerName={sampleCustomer.name}
        customers={[sampleCustomer]}
      />
    );

    expect(screen.queryByRole('button', { name: /đổi khách/i })).not.toBeInTheDocument();
    expect(screen.queryByText('Đổi khách')).not.toBeInTheDocument();
  });

  it('6. NCC Area: removes 🏢 and 💵 from SupplierDetailModal and letter avatar from SuppliersPage table', () => {
    const sampleSupplier: Supplier = {
      id: 'sup-1',
      code: 'NCC001',
      name: 'Công ty Panasonic',
      phone: '0912345678',
      debt: 5000000
    };

    const { unmount: unmountSupplierModal } = render(
      <SupplierDetailModal
        isOpen={true}
        supplier={sampleSupplier}
        onClose={vi.fn()}
        onUpdateSupplier={vi.fn()}
        onDeleteSupplier={vi.fn()}
        onCreateSupplierPayment={vi.fn()}
      />
    );

    // 🏢 and 💵 icons should NOT exist in SupplierDetailModal
    expect(screen.queryByText('🏢')).not.toBeInTheDocument();
    expect(screen.queryByText('💵')).not.toBeInTheDocument();
    unmountSupplierModal();

    // SuppliersPage table: letter avatar initials should NOT be rendered
    const dummyNavigationHandlers = {
      onBackToPos: vi.fn(),
      onOpenDashboard: vi.fn(),
      onOpenInventoryPage: vi.fn(),
      onOpenInventoryAuditPage: vi.fn(),
      onOpenInventoryChecksPage: vi.fn(),
      onOpenCustomersPage: vi.fn(),
      onOpenSuppliersPage: vi.fn(),
      onOpenPurchasesPage: vi.fn(),
      onOpenPurchaseReturnsPage: vi.fn(),
      onOpenPurchaseOrdersPage: vi.fn(),
      onOpenOrdersPage: vi.fn(),
      onOpenStaffPage: vi.fn(),
      onOpenCashbookPage: vi.fn(),
      onOpenReportsPage: vi.fn(),
      onOpenOrderInvoicesPage: vi.fn(),
      onOpenOrderReturnsPage: vi.fn(),
      onOpenSalesPage: vi.fn(),
      onOpenPrintTemplatesPage: vi.fn()
    };

    render(
      <SuppliersPage
        {...dummyNavigationHandlers}
        suppliers={[sampleSupplier]}
        onCreateSupplier={vi.fn()}
        onImportSuppliers={vi.fn()}
        onUpdateSupplier={vi.fn()}
        onDeleteSupplier={vi.fn()}
        onCreateSupplierPayment={vi.fn()}
      />
    );

    const nameCell = screen.getByTitle('Công ty Panasonic');
    expect(nameCell).toBeInTheDocument();
    // Verify no separate avatar initial element with "C" inside the name cell
    expect(nameCell.parentElement?.querySelector('.bg-cyan-500\\/10')).toBeNull();
  });
});
