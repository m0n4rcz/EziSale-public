import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { mkdtempSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { render, screen, fireEvent } from '@testing-library/react';
import { PaymentSidebar } from '../components/sales/PaymentSidebar';
import { CustomerDetailsModal } from '../components/modals/CustomerDetailsModal';
import { OrderInvoicesPage } from '../pages/OrderInvoicesPage';
import { TopBar } from '../components/sales/TopBar';
import { SalesPage } from '../pages/SalesPage';
import { PosDocumentsStore } from '../server/store/posDocuments.js';

describe('POS Staff / Seller Integration Tests', () => {
  const dummyCustomer = {
    id: 'cust-1',
    code: 'KH001',
    name: 'Khách hàng thử nghiệm',
    phone: '0901234567',
    debt: 0
  };

  const dummyTotals = {
    grossTotal: 100000,
    discountTotal: 0,
    feeTotal: 0,
    netTotal: 100000,
    paidAmount: 100000,
    receivedAmount: 100000,
    changeAmount: 0
  };

  const dummyStaffList = [
    { id: 'staff-1', code: 'NV01', name: 'Nguyễn Văn A', phone: '0901111111', department: 'Bán hàng', status: 'active' },
    { id: 'staff-2', code: 'NV02', name: 'Trần Thị B', phone: '0902222222', department: 'Bán hàng', status: 'active' },
    { id: 'staff-3', code: 'NV03', name: 'Lê Văn C', phone: '0903333333', department: 'Kho', status: 'inactive' }
  ];

  it('1. POS displays dropdown "Người bán" with only active staff members', () => {
    render(
      <PaymentSidebar
        screenMode="sales"
        status="draft"
        customer={dummyCustomer}
        totals={dummyTotals}
        staffList={dummyStaffList}
        activeStaffId="staff-1"
        onSelectStaff={() => {}}
      />
    );

    const select = screen.getByLabelText('Người bán');
    expect(select).toBeInTheDocument();

    const options = screen.getAllByRole('option');
    // staff-1 and staff-2 should be present, staff-3 (inactive) should NOT be present
    const optionTexts = options.map((opt) => opt.textContent);
    expect(optionTexts).toContain('Nguyễn Văn A');
    expect(optionTexts).toContain('Trần Thị B');
    expect(optionTexts).not.toContain('Lê Văn C');
  });

  it('2. Fallback displays "Thu ngân" safely when staff list is empty without crashing', () => {
    render(
      <PaymentSidebar
        screenMode="sales"
        status="draft"
        customer={dummyCustomer}
        totals={dummyTotals}
        staffList={[]}
        activeStaffId=""
        onSelectStaff={() => {}}
      />
    );

    const select = screen.getByLabelText('Người bán');
    expect(select).toBeInTheDocument();
    expect(screen.getByText('Thu ngân')).toBeInTheDocument();
  });

  it('3. Selecting a different staff member fires onSelectStaff callback', () => {
    const handleSelectStaff = vi.fn();
    render(
      <PaymentSidebar
        screenMode="sales"
        status="draft"
        customer={dummyCustomer}
        totals={dummyTotals}
        staffList={dummyStaffList}
        activeStaffId="staff-1"
        onSelectStaff={handleSelectStaff}
      />
    );

    const select = screen.getByLabelText('Người bán');
    fireEvent.change(select, { target: { value: 'staff-2' } });
    expect(handleSelectStaff).toHaveBeenCalledWith('staff-2');
  });

  it('4. Completed document displays locked staff name and disables dropdown', () => {
    render(
      <PaymentSidebar
        screenMode="sales"
        status="completed"
        customer={dummyCustomer}
        totals={dummyTotals}
        staffList={dummyStaffList}
        activeStaffId="staff-1"
        documentStaff="Nguyễn Văn A"
        onSelectStaff={() => {}}
      />
    );

    // Dropdown select should NOT be rendered for completed document
    expect(screen.queryByLabelText('Người bán')).not.toBeInTheDocument();
    // Instead, static text showing the document's staff is rendered
    expect(screen.getByText('Nguyễn Văn A')).toBeInTheDocument();
  });

  it('5. CustomerDetailsModal displays document staff in purchase history table', () => {
    const mockLedger = {
      customer: dummyCustomer,
      summary: { totalSales: 100000, totalReturns: 0, outstandingDebt: 0, netRevenue: 100000 },
      history: [
        {
          id: 'doc-1',
          code: 'HD00001',
          status: 'completed',
          entryKind: 'sales',
          createdAt: '2026-09-07T10:00:00Z',
          total: 100000,
          staff: 'Trần Thị B'
        }
      ]
    };

    render(
      <CustomerDetailsModal
        customer={dummyCustomer}
        ledger={mockLedger}
        onClose={() => {}}
        onReceivePayment={async () => {}}
        onUpdateCustomer={async () => dummyCustomer}
        onPrintPaymentReceipt={async () => {}}
      />
    );

    // Click tab 'Lịch sử bán/trả hàng'
    const historyTabBtn = screen.getByRole('button', { name: 'Lịch sử bán/trả hàng' });
    fireEvent.click(historyTabBtn);

    // Historical invoice staff should be rendered in the table
    expect(screen.getByText('Trần Thị B')).toBeInTheDocument();
    // Hardcoded 'Chi nhánh Thủ Đức Ceramics' should NOT be present in history table
    expect(screen.queryByText('Chi nhánh Thủ Đức Ceramics')).not.toBeInTheDocument();
  });

  it('6. OrderInvoicesPage displays invoice.staff in invoice details instead of hardcode', () => {
    const mockInvoices = [
      {
        id: 'inv-1',
        code: 'HD0001',
        createdAt: '2026-09-07T10:00:00Z',
        customerCode: 'KH001',
        customerName: 'Khách 1',
        staff: 'Nguyễn Văn A',
        total: 100000,
        amountDue: 100000,
        paidAmount: 100000,
        receivedAmount: 100000,
        changeAmount: 0,
        items: [{ id: 'item-1', code: 'SP01', name: 'Sản phẩm 1', quantity: 1, price: 100000 }],
        rawStatus: 'completed',
        status: 'Hoàn thành'
      }
    ];

    render(
      <OrderInvoicesPage
        invoices={mockInvoices}
        onCreateSalesInvoice={() => {}}
        onEditInvoice={() => {}}
      />
    );

    // Expand invoice row to show details
    const expandBtn = screen.getByText('HD0001');
    fireEvent.click(expandBtn);

    // Creator should show 'Nguyễn Văn A'
    const elements = screen.getAllByText('Nguyễn Văn A');
    expect(elements.length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText('EZISALE SHOWROOM THỦ ĐỨC')).not.toBeInTheDocument();
  });

  it('7. Backend PosDocumentsStore creates documents with resolved staff and locks completed documents', () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'ezisale-staff-test-'));
    try {
      const store = new PosDocumentsStore({
        runtimeFilePath: join(tempDir, 'pos-runtime.json')
      });
      
      // Create draft document with staff
      const doc = store.createDocument({
        kind: 'sales',
        staff: 'Nguyễn Văn A',
        staffId: 'staff-1'
      });

      expect(doc.staff).toBe('Nguyễn Văn A');
      expect(doc.staffId).toBe('staff-1');

      // Update staff while in draft
      const updatedDraft = store.updateDocument(doc.id, {
        staff: 'Trần Thị B',
        staffId: 'staff-2'
      });
      expect(updatedDraft.staff).toBe('Trần Thị B');
      expect(updatedDraft.staffId).toBe('staff-2');

      // Add item and complete document
      store.updateDocument(doc.id, {
        items: [{ id: 'item-1', code: 'SP01', name: 'Sản phẩm 1', unit: 'Cái', quantity: 1, price: 50000 }],
        paidAmount: 50000,
        receivedAmount: 50000
      });
      const completed = store.completeDocument(doc.id);
      expect(completed.status).toBe('completed');
      expect(completed.staff).toBe('Trần Thị B');

      // Attempting to change staff on completed document must throw COMPLETED_DOCUMENT_IMMUTABLE
      expect(() => {
        store.updateDocument(doc.id, { staff: 'Lê Văn C' });
      }).toThrow('COMPLETED_DOCUMENT_IMMUTABLE');
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('8. TopBar displays phone number corresponding to active seller/staff', () => {
    render(
      <TopBar
        searchPlaceholder="Tìm hàng hóa"
        tabs={<div>Tabs</div>}
        menuOpen={false}
        staffPhone="0902222222"
        onToggleMenu={() => {}}
      />
    );

    const phoneLink = screen.getByRole('link', { name: '0902222222' });
    expect(phoneLink).toBeInTheDocument();
    expect(phoneLink).toHaveAttribute('href', 'tel:0902222222');
  });

  it('9. TopBar falls back to default phone number when staff phone is not available', () => {
    render(
      <TopBar
        searchPlaceholder="Tìm hàng hóa"
        tabs={<div>Tabs</div>}
        menuOpen={false}
        onToggleMenu={() => {}}
      />
    );

    const phoneLink = screen.getByRole('link', { name: '0901000101' });
    expect(phoneLink).toBeInTheDocument();
    expect(phoneLink).toHaveAttribute('href', 'tel:0901000101');
  });

  it('10. SalesPage passes active staff phone number to TopBar', () => {
    render(
      <SalesPage
        tabs={[{ id: 'tab-1', label: 'Hóa đơn 1', kind: 'sales' }]}
        activeTabId="tab-1"
        menuOpen={false}
        items={[]}
        customer={dummyCustomer}
        customers={[dummyCustomer]}
        products={[]}
        totals={dummyTotals}
        status="draft"
        paymentMethod="cash"
        staffList={dummyStaffList}
        activeStaffId="staff-2"
        onToggleMenu={() => {}}
        onOpenCustomerModal={() => {}}
        onOpenCustomerDetails={() => {}}
        onOpenReturnInvoiceModal={() => {}}
        onOpenInventoryPage={() => {}}
        onOpenPaymentReceiptModal={() => {}}
        onSearchProduct={() => {}}
        onAssignCustomer={() => {}}
        onDiscountChange={() => {}}
        onPaidAmountChange={() => {}}
        onPaymentMethodChange={() => {}}
        onCompleteDocument={() => {}}
        onSelectTab={() => {}}
        onAddTab={() => {}}
        onCloseTab={() => {}}
        onQuantityChange={() => {}}
        onPriceChange={() => {}}
        onPricingChange={() => {}}
        onNoteChange={() => {}}
        onDuplicateItem={() => {}}
        onRemoveItem={() => {}}
      />
    );

    const phoneLink = screen.getByRole('link', { name: '0902222222' });
    expect(phoneLink).toBeInTheDocument();
    expect(phoneLink).toHaveAttribute('href', 'tel:0902222222');
  });
});
