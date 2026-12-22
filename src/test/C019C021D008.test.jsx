import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { ReturnInvoiceModal } from '../components/modals/ReturnInvoiceModal';
import { CustomerInlinePanel } from '../components/sales/CustomerInlinePanel';
import { OrderInvoicesPage } from '../pages/OrderInvoicesPage';
import { PosDocumentsStore } from '../server/store/posDocuments.js';

const tempDirs = [];

afterEach(() => {
  tempDirs.splice(0).forEach((dir) => {
    rmSync(dir, { recursive: true, force: true });
  });
});

function createTempStore() {
  const dir = mkdtempSync(join(tmpdir(), 'banhang-pos-c019-'));
  tempDirs.push(dir);
  return new PosDocumentsStore({
    runtimeFilePath: join(dir, 'pos-runtime.json')
  });
}

describe('C019 — ReturnInvoiceModal and Returnable Invoices isFullyReturned', () => {
  test('PosDocumentsStore correctly calculates isFullyReturned for partial, full, and decimal returns', () => {
    const store = createTempStore();

    const product1 = store.createProduct({
      code: 'SP001',
      name: 'San Pham 1',
      price: 50000,
      unit: 'Cái'
    });

    // 1. Create and complete an invoice with 2 items
    const salesDoc = store.createDocument({
      kind: 'sales',
      customer: { id: 'cust-001', code: 'KH001', name: 'Khach Hang A' }
    });
    store.updateDocument(salesDoc.id, {
      items: [
        {
          id: 'line-1',
          productId: product1.id,
          code: product1.code,
          name: product1.name,
          quantity: 2,
          originQuantity: 2,
          price: 50000,
          unit: 'Cái',
          unitConversionRate: 1
        }
      ],
      paidAmount: 100000,
      receivedAmount: 100000
    });
    const completed = store.completeDocument(salesDoc.id);

    // Initially, no returns -> isFullyReturned should be false
    let returnables = store.getReturnableInvoices();
    let target = returnables.find((inv) => inv.id === completed.id);
    expect(target).toBeDefined();
    expect(target?.isFullyReturned).toBe(false);

    // Partial return: 1 of 2
    const returnDoc1 = store.createDocument({
      kind: 'return',
      referenceDocumentId: completed.id
    });
    store.updateDocument(returnDoc1.id, {
      items: [
        {
          ...returnDoc1.items[0],
          quantity: 1,
          price: 50000,
          lineKind: 'return',
          returnReason: 'Lỗi'
        }
      ]
    });
    store.completeDocument(returnDoc1.id);

    returnables = store.getReturnableInvoices();
    target = returnables.find((inv) => inv.id === completed.id);
    expect(target?.isFullyReturned).toBe(false);

    // Remaining return: 1 of 2 -> now fully returned
    const returnDoc2 = store.createDocument({
      kind: 'return',
      referenceDocumentId: completed.id
    });
    store.updateDocument(returnDoc2.id, {
      items: [
        {
          ...returnDoc2.items[0],
          quantity: 1,
          price: 50000,
          lineKind: 'return',
          returnReason: 'Lỗi'
        }
      ]
    });
    store.completeDocument(returnDoc2.id);

    returnables = store.getReturnableInvoices();
    target = returnables.find((inv) => inv.id === completed.id);
    expect(target?.isFullyReturned).toBe(true);

    // Decimal return test: 2.5 sold, 2.5 returned
    const product2 = store.createProduct({
      code: 'SP002',
      name: 'San Pham 2',
      price: 20000,
      unit: 'Kg'
    });
    const salesDocDec = store.createDocument({
      kind: 'sales',
      customer: completed.customer
    });
    store.updateDocument(salesDocDec.id, {
      items: [
        {
          id: 'line-dec',
          productId: product2.id,
          code: product2.code,
          name: product2.name,
          quantity: 2.5,
          originQuantity: 2.5,
          price: 20000,
          unit: 'Kg',
          unitConversionRate: 1
        }
      ],
      paidAmount: 50000,
      receivedAmount: 50000
    });
    const completedDec = store.completeDocument(salesDocDec.id);

    returnables = store.getReturnableInvoices();
    target = returnables.find((inv) => inv.id === completedDec.id);
    expect(target?.isFullyReturned).toBe(false);

    const returnDocDec = store.createDocument({
      kind: 'return',
      referenceDocumentId: completedDec.id
    });
    store.updateDocument(returnDocDec.id, {
      items: [
        {
          ...returnDocDec.items[0],
          quantity: 2.5,
          price: 20000,
          unit: 'Kg',
          lineKind: 'return',
          returnReason: 'Lỗi'
        }
      ]
    });
    store.completeDocument(returnDocDec.id);

    returnables = store.getReturnableInvoices();
    target = returnables.find((inv) => inv.id === completedDec.id);
    expect(target?.isFullyReturned).toBe(true);
  });

  test('ReturnInvoiceModal displays badge and disables button for fully returned invoices', async () => {
    const user = userEvent.setup();
    const handleSelect = vi.fn();
    const mockInvoices = [
      {
        id: 'inv-active',
        code: 'HD001',
        time: '2026-05-01 10:00',
        staff: 'Nhan vien 1',
        customer: 'Khach Hang A',
        total: 100000,
        isFullyReturned: false
      },
      {
        id: 'inv-finished',
        code: 'HD002',
        time: '2026-05-01 11:00',
        staff: 'Nhan vien 2',
        customer: 'Khach Hang B',
        total: 200000,
        isFullyReturned: true
      }
    ];

    render(
      <ReturnInvoiceModal
        invoices={mockInvoices}
        onClose={vi.fn()}
        onQuickReturn={vi.fn()}
        onSelectInvoice={handleSelect}
      />
    );

    // Active invoice has "Chọn" button and no "Đã trả hết" badge
    const selectButtons = screen.getAllByRole('button', { name: /chọn/i });
    expect(selectButtons).toHaveLength(1);
    expect(selectButtons[0]).not.toBeDisabled();

    // Fully returned invoice has "Đã trả hết" badge and disabled button
    const finishedBadges = screen.getAllByText('Đã trả hết');
    expect(finishedBadges.length).toBeGreaterThanOrEqual(2);

    const disabledBtn = screen.getByRole('button', { name: 'Đã trả hết' });
    expect(disabledBtn).toBeDisabled();

    // Click disabled button -> handleSelect should not be called
    await user.click(disabledBtn);
    expect(handleSelect).not.toHaveBeenCalled();

    // Click enabled button -> handleSelect should be called with active invoice
    await user.click(selectButtons[0]);
    expect(handleSelect).toHaveBeenCalledWith(mockInvoices[0]);
  });
});

describe('C021 — CustomerInlinePanel allows printing sales_payment receipt', () => {
  test('renders print button for both debt_payment and sales_payment, but not sales_debt', async () => {
    const user = userEvent.setup();
    const handlePrintReceipt = vi.fn();

    const mockCustomer = {
      id: 'cust-01',
      code: 'KH01',
      name: 'Nguyen Van A',
      phone: '0901234567',
      debt: 100000
    };

    const mockDebtEntries = [
      {
        id: 'entry-sales-debt',
        customerId: 'cust-01',
        documentId: 'doc-01',
        documentCode: 'HD001',
        entryType: 'sales_debt',
        amount: 200000,
        direction: 'increase',
        createdAt: '2026-05-01T10:00:00Z',
        note: 'Bán nợ'
      },
      {
        id: 'entry-sales-pay',
        customerId: 'cust-01',
        documentId: 'doc-01',
        documentCode: 'HD001',
        entryType: 'sales_payment',
        amount: 50000,
        direction: 'decrease',
        createdAt: '2026-05-01T10:05:00Z',
        note: 'Thanh toán ngay'
      },
      {
        id: 'entry-debt-pay',
        customerId: 'cust-01',
        documentId: 'pay-01',
        documentCode: 'PAY01',
        entryType: 'debt_payment',
        amount: 50000,
        direction: 'decrease',
        createdAt: '2026-05-02T10:00:00Z',
        note: 'Thu nợ'
      }
    ];

    const mockLedger = {
      customer: mockCustomer,
      salesInvoices: [],
      returnInvoices: [],
      payments: [],
      history: [],
      debtLedger: mockDebtEntries,
      summary: {
        totalSales: 200000,
        totalReturns: 0,
        totalPaid: 100000,
        outstandingDebt: 100000
      }
    };

    render(
      <CustomerInlinePanel
        customer={mockCustomer}
        ledger={mockLedger}
        onPrintPaymentReceipt={handlePrintReceipt}
      />
    );

    // Switch to 'Nợ cần thu từ khách' tab
    const debtTab = screen.getByRole('button', { name: /nợ cần thu từ khách/i });
    await user.click(debtTab);

    // Should have exactly 2 "In" buttons (one for sales_payment, one for debt_payment)
    const printButtons = screen.getAllByRole('button', { name: 'In' });
    expect(printButtons).toHaveLength(2);

    // Click the first print button (for sales_payment)
    await user.click(printButtons[0]);
    expect(handlePrintReceipt).toHaveBeenCalledWith('entry-sales-pay');

    // Click the second print button (for debt_payment)
    await user.click(printButtons[1]);
    expect(handlePrintReceipt).toHaveBeenCalledWith('entry-debt-pay');
  });
});

describe('D008 — OrderInvoicesPage displays invoice discount correctly', () => {
  test('displays actual invoice discount instead of literal 0', async () => {
    const user = userEvent.setup();

    const mockInvoices = [
      {
        id: 'inv-discount-1',
        code: 'HD-KM-01',
        createdAt: '2026-05-01T10:00:00Z',
        customerCode: 'KH01',
        customerName: 'Khach Khuyen Mai',
        staff: 'Nhan vien',
        total: 200000,
        amountDue: 150000,
        paidAmount: 150000,
        discount: 50000,
        items: [
          {
            id: 'line-1',
            productId: 'prod-1',
            code: 'SP01',
            name: 'San Pham A',
            quantity: 2,
            originQuantity: 2,
            price: 100000,
            unit: 'Cái'
          }
        ],
        rawStatus: 'completed',
        status: 'Hoàn thành'
      }
    ];

    render(
      <OrderInvoicesPage
        invoices={mockInvoices}
        onCreateSalesTab={vi.fn()}
        onBackToPos={vi.fn()}
        onOpenDashboard={vi.fn()}
        onOpenInventoryPage={vi.fn()}
        onOpenInventoryAuditPage={vi.fn()}
        onOpenCustomersPage={vi.fn()}
        onOpenSuppliersPage={vi.fn()}
        onOpenPurchaseOrdersPage={vi.fn()}
      />
    );

    // Click the row to expand details
    const rowButton = screen.getByRole('button', { name: /hd-km-01/i });
    await user.click(rowButton);

    // Check discount line
    expect(screen.getByText('Giảm giá hóa đơn')).toBeInTheDocument();
    // 50,000 formatted in Vietnamese locale is 50.000
    expect(screen.getByText('50.000')).toBeInTheDocument();
  });
});
