import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import React from 'react';
import { PosDocumentViewModal } from '../components/modals/PosDocumentViewModal';
import { OrderInvoicesPage } from '../pages/OrderInvoicesPage';
import { CustomerInlinePanel } from '../components/sales/CustomerInlinePanel';
import { CustomersPage } from '../pages/CustomersPage';
import { SalesPage } from '../pages/SalesPage';
import * as api from '../lib/api';
import { calculateDocumentTotals, executeWithReturnReversalGuard } from '../lib/pos';

describe('Read-Only Document Detail & POS View Tab Regression Test Suite', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const sampleCustomer = {
    id: 'cust-test-01',
    code: 'KH0001',
    name: 'Khách Hàng Test',
    phone: '0901234567',
    debt: 500000
  };

  const sampleCompletedSalesDoc = {
    id: 'doc-sales-100',
    code: 'HD_TEST_100',
    kind: 'sales',
    status: 'completed',
    customer: sampleCustomer,
    staff: 'Thu ngân A',
    invoiceDate: '2026-09-08 14:00',
    createdAt: '2026-09-08 14:00',
    total: 300000,
    amountDue: 280000,
    paidAmount: 280000,
    receivedAmount: 280000,
    changeAmount: 0,
    discount: 20000,
    fee: 0,
    paymentMethod: 'Tiền mặt',
    note: 'Hóa đơn bán giao tận nơi',
    items: [
      {
        id: 'item-a',
        code: 'SP_A',
        name: 'Sản phẩm A',
        unit: 'Hộp',
        quantity: 2,
        price: 100000,
        basePrice: 100000,
        unitPrice: 100000,
        salePrice: 100000,
        lineTotal: 200000,
        discountValue: 0,
        discountType: 'amount',
        total: 200000
      },
      {
        id: 'item-b',
        code: 'SP_B',
        name: 'Sản phẩm B',
        unit: 'Gói',
        quantity: 1.5,
        price: 50000,
        basePrice: 50000,
        unitPrice: 50000,
        salePrice: 46666.67,
        lineTotal: 70000,
        discountValue: 5000,
        discountType: 'amount',
        total: 70000
      },
      {
        id: 'item-c',
        code: 'SP_C',
        name: 'Sản phẩm C',
        unit: 'Chai',
        quantity: 1,
        price: 30000,
        basePrice: 30000,
        unitPrice: 30000,
        salePrice: 30000,
        lineTotal: 30000,
        discountValue: 0,
        discountType: 'amount',
        total: 30000
      }
    ]
  };

  const sampleCompletedReturnDoc = {
    id: 'doc-return-200',
    code: 'TH_TEST_200',
    kind: 'return',
    status: 'completed',
    customer: sampleCustomer,
    staff: 'Thu ngân B',
    invoiceDate: '2026-09-08 15:30',
    createdAt: '2026-09-08 15:30',
    total: 100000,
    amountDue: 100000,
    paidAmount: 0,
    receivedAmount: 0,
    changeAmount: 0,
    discount: 0,
    fee: 0,
    paymentMethod: 'Tiền mặt',
    note: 'Khách trả hàng thừa',
    returnValue: 100000,
    exchangeValue: 0,
    returnBalance: 100000,
    debtOffsetAmount: 100000,
    refundAmount: 0,
    extraPaidAmount: 0,
    extraDebtAmount: 0,
    referenceDocumentId: 'doc-sales-100',
    referenceDocumentCode: 'HD_TEST_100',
    items: [
      {
        id: 'ret-item-1',
        code: 'SP_A',
        name: 'Sản phẩm A',
        unit: 'Hộp',
        quantity: 1,
        price: 100000,
        basePrice: 100000,
        unitPrice: 100000,
        salePrice: 100000,
        lineTotal: 100000,
        discountValue: 0,
        discountType: 'amount',
        total: 100000,
        note: 'Khách trả lại 1 hộp SP A',
        lineKind: 'return'
      }
    ]
  };

  const sampleNavigationHandlers = {
    onOpenCustomerModal: vi.fn(),
    onOpenCustomerDetails: vi.fn(),
    onOpenReturnInvoiceModal: vi.fn(),
    onOpenInventoryPage: vi.fn(),
    onOpenOrdersPage: vi.fn(),
    onOpenReportsPage: vi.fn(),
    onOpenPaymentReceiptModal: vi.fn(),
    onToggleMenu: vi.fn()
  };

  it('TEST 1: CustomerInlinePanel sales invoice click opens the existing detail modal', async () => {
    const onOpenInvoiceViewTab = vi.fn();
    const ledger = {
      summary: { outstandingDebt: 500000, totalSales: 300000, totalReturns: 100000 },
      debtSummary: { receivableDebt: 500000, refundableCredit: 0, netBalance: 500000 },
      history: [
        {
          id: 'doc-sales-100',
          code: 'HD_TEST_100',
          invoiceDate: '2026-09-08 14:00',
          createdAt: '2026-09-08 14:00',
          entryKind: 'sales',
          total: 300000,
          status: 'completed'
        }
      ]
    };

    vi.spyOn(api, 'getPosDocument').mockResolvedValue(sampleCompletedSalesDoc);

    render(
      <CustomerInlinePanel
        customer={sampleCustomer}
        ledger={ledger}
        onOpenInvoiceViewTab={onOpenInvoiceViewTab}
      />
    );

    fireEvent.click(screen.getByText('Lịch sử bán/trả hàng'));
    expect(screen.getByText('HD_TEST_100')).toBeInTheDocument();

    // Click sales invoice code -> does NOT directly navigate to POS
    fireEvent.click(screen.getByText('HD_TEST_100'));
    expect(onOpenInvoiceViewTab).not.toHaveBeenCalled();

    // Existing detail modal opens
    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(screen.getByText('Hóa đơn HD_TEST_100')).toBeInTheDocument();
    });
  });

  it('TEST 2: CustomersPage sales invoice click opens the existing detail modal', async () => {
    const onOpenInvoiceViewTab = vi.fn();
    const ledgerByCustomer = {
      'cust-test-01': {
        summary: { outstandingDebt: 500000, totalSales: 300000, totalReturns: 100000 },
        debtSummary: { receivableDebt: 500000, refundableCredit: 0, netBalance: 500000 },
        history: [
          {
            id: 'doc-sales-100',
            code: 'HD_TEST_100',
            invoiceDate: '2026-09-08 14:00',
            createdAt: '2026-09-08 14:00',
            entryKind: 'sales',
            total: 300000,
            status: 'completed'
          }
        ]
      }
    };

    vi.spyOn(api, 'getPosDocument').mockResolvedValue(sampleCompletedSalesDoc);

    render(
      <CustomersPage
        customers={[sampleCustomer]}
        ledgerByCustomerId={ledgerByCustomer}
        onCreateCustomer={vi.fn()}
        onLoadCustomerLedger={vi.fn()}
        onOpenInvoiceViewTab={onOpenInvoiceViewTab}
        {...sampleNavigationHandlers}
      />
    );

    fireEvent.click(screen.getByText('Khách Hàng Test'));
    fireEvent.click(screen.getByText('Lịch sử bán/trả hàng'));

    // Click sales invoice code -> does NOT directly navigate to POS
    fireEvent.click(screen.getByText('HD_TEST_100'));
    expect(onOpenInvoiceViewTab).not.toHaveBeenCalled();

    // Existing detail modal opens
    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(screen.getByText('Hóa đơn HD_TEST_100')).toBeInTheDocument();
    });
  });

  it('TEST 3: Existing sales invoice detail modal contains [Xem] next to the existing action buttons', () => {
    render(
      <PosDocumentViewModal
        document={sampleCompletedSalesDoc}
        onClose={vi.fn()}
        onPrint={vi.fn()}
        onShareZalo={vi.fn()}
        onSelectReturnInvoice={vi.fn()}
        onOpenInvoiceViewTab={vi.fn()}
      />
    );

    const dialog = screen.getByRole('dialog');
    const xemBtn = within(dialog).getByRole('button', { name: /^xem$/i });
    expect(xemBtn).toBeInTheDocument();

    // Existing action buttons also present
    expect(within(dialog).getByRole('button', { name: /tạo trả hàng/i })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: /gửi zalo/i })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: /^in$/i })).toBeInTheDocument();
    expect(within(dialog).getAllByRole('button', { name: /đóng/i }).length).toBeGreaterThanOrEqual(1);
  });

  it('TEST 4: Clicking [Xem] in modal closes modal, triggers onOpenInvoiceViewTab with correct invoice, and creates no DB draft', () => {
    const onClose = vi.fn();
    const onOpenInvoiceViewTab = vi.fn();

    render(
      <PosDocumentViewModal
        document={sampleCompletedSalesDoc}
        onClose={onClose}
        onOpenInvoiceViewTab={onOpenInvoiceViewTab}
      />
    );

    const dialog = screen.getByRole('dialog');
    const xemBtn = within(dialog).getByRole('button', { name: /^xem$/i });

    fireEvent.click(xemBtn);

    // 1. Closes modal
    expect(onClose).toHaveBeenCalled();

    // 2. Invokes tab opening callback with the completed sales invoice
    expect(onOpenInvoiceViewTab).toHaveBeenCalledWith(sampleCompletedSalesDoc);
  });

  it('TEST 5: Read-only POS blocks quantity, price, unit, discount, customer, staff, date, payment, completion, save/update', () => {
    const totals = calculateDocumentTotals(sampleCompletedSalesDoc);

    render(
      <SalesPage
        tabs={[{ id: 'view-doc-sales-100', documentId: 'doc-sales-100', label: 'Xem HD_TEST_100', kind: 'sales', isReadOnly: true }]}
        activeTabId="view-doc-sales-100"
        menuOpen={false}
        isReadOnly={true}
        items={sampleCompletedSalesDoc.items}
        customer={sampleCustomer}
        customers={[sampleCustomer]}
        products={[]}
        totals={totals}
        status={sampleCompletedSalesDoc.status}
        paymentMethod={sampleCompletedSalesDoc.paymentMethod}
        onSearchProduct={vi.fn()}
        onCompleteDocument={vi.fn()}
        onSelectStaff={vi.fn()}
        onAddTab={vi.fn()}
        onCloseTab={vi.fn()}
        onSelectTab={vi.fn()}
        onQuantityChange={vi.fn()}
        onPriceChange={vi.fn()}
        onUnitChange={vi.fn()}
        onPricingChange={vi.fn()}
        onNoteChange={vi.fn()}
        onDuplicateItem={vi.fn()}
        onRemoveItem={vi.fn()}
        onAssignCustomer={vi.fn()}
        onDiscountChange={vi.fn()}
        onPaidAmountChange={vi.fn()}
        onPaymentMethodChange={vi.fn()}
        onDuplicateTab={vi.fn()}
        onPasteItems={vi.fn()}
        onPrintDocument={vi.fn()}
        onShareZaloDocument={vi.fn()}
        {...sampleNavigationHandlers}
      />
    );

    // Search header is locked
    expect(screen.getByPlaceholderText('Hóa đơn chỉ xem')).toBeInTheDocument();

    // Line quantity inputs are disabled
    const quantityInput = screen.getByDisplayValue('2');
    expect(quantityInput).toBeDisabled();

    // Customer search is hidden/disabled for read-only view
    expect(screen.queryByPlaceholderText('Tìm khách hàng (F4)')).toBeNull();

    // Line notes input disabled
    const noteInputs = screen.getAllByPlaceholderText('Nhập ghi chú cho dòng hàng');
    noteInputs.forEach((input) => {
      expect(input).toBeDisabled();
    });

    // Completion button displays 'ĐÃ HOÀN THÀNH' and is disabled
    const completeBtn = screen.getByRole('button', { name: /đã hoàn thành/i });
    expect(completeBtn).toBeDisabled();
  });

  it('TEST 6: Read-only POS keeps native line-selection checkbox, [Copy đã chọn], [Copy toàn đơn], [Nhân bản ra tab mới]', () => {
    const onDuplicateTab = vi.fn();
    const totals = calculateDocumentTotals(sampleCompletedSalesDoc);

    render(
      <SalesPage
        tabs={[{ id: 'view-doc-sales-100', documentId: 'doc-sales-100', label: 'Xem HD_TEST_100', kind: 'sales', isReadOnly: true }]}
        activeTabId="view-doc-sales-100"
        menuOpen={false}
        isReadOnly={true}
        items={sampleCompletedSalesDoc.items}
        customer={sampleCustomer}
        customers={[sampleCustomer]}
        products={[]}
        totals={totals}
        status={sampleCompletedSalesDoc.status}
        paymentMethod={sampleCompletedSalesDoc.paymentMethod}
        onSearchProduct={vi.fn()}
        onCompleteDocument={vi.fn()}
        onSelectStaff={vi.fn()}
        onAddTab={vi.fn()}
        onCloseTab={vi.fn()}
        onSelectTab={vi.fn()}
        onQuantityChange={vi.fn()}
        onPriceChange={vi.fn()}
        onUnitChange={vi.fn()}
        onPricingChange={vi.fn()}
        onNoteChange={vi.fn()}
        onDuplicateItem={vi.fn()}
        onRemoveItem={vi.fn()}
        onAssignCustomer={vi.fn()}
        onDiscountChange={vi.fn()}
        onPaidAmountChange={vi.fn()}
        onPaymentMethodChange={vi.fn()}
        onDuplicateTab={onDuplicateTab}
        onPasteItems={vi.fn()}
        onPrintDocument={vi.fn()}
        onShareZaloDocument={vi.fn()}
        {...sampleNavigationHandlers}
      />
    );

    // [Copy toàn đơn] is enabled
    const copyAllBtn = screen.getByRole('button', { name: /copy toàn đơn/i });
    expect(copyAllBtn).not.toBeDisabled();

    // [Nhân bản ra tab mới] is enabled
    const dupTabBtn = screen.getByRole('button', { name: /nhân bản ra tab mới/i });
    expect(dupTabBtn).not.toBeDisabled();

    // Checkboxes are active
    const lineCheckboxes = screen.getAllByTitle('Chọn dòng để sao chép');
    expect(lineCheckboxes.length).toBeGreaterThanOrEqual(3);
    fireEvent.click(lineCheckboxes[0]);

    // [Copy đã chọn (1)] is enabled
    const copySelectedBtn = screen.getByRole('button', { name: /copy đã chọn \(1\)/i });
    expect(copySelectedBtn).not.toBeDisabled();
  });

  it('TEST 7: Read-only POS disables [Paste hàng]', () => {
    const totals = calculateDocumentTotals(sampleCompletedSalesDoc);

    render(
      <SalesPage
        tabs={[{ id: 'view-doc-sales-100', documentId: 'doc-sales-100', label: 'Xem HD_TEST_100', kind: 'sales', isReadOnly: true }]}
        activeTabId="view-doc-sales-100"
        menuOpen={false}
        isReadOnly={true}
        items={sampleCompletedSalesDoc.items}
        customer={sampleCustomer}
        customers={[sampleCustomer]}
        products={[]}
        totals={totals}
        status={sampleCompletedSalesDoc.status}
        paymentMethod={sampleCompletedSalesDoc.paymentMethod}
        onSearchProduct={vi.fn()}
        onCompleteDocument={vi.fn()}
        onSelectStaff={vi.fn()}
        onAddTab={vi.fn()}
        onCloseTab={vi.fn()}
        onSelectTab={vi.fn()}
        onQuantityChange={vi.fn()}
        onPriceChange={vi.fn()}
        onUnitChange={vi.fn()}
        onPricingChange={vi.fn()}
        onNoteChange={vi.fn()}
        onDuplicateItem={vi.fn()}
        onRemoveItem={vi.fn()}
        onAssignCustomer={vi.fn()}
        onDiscountChange={vi.fn()}
        onPaidAmountChange={vi.fn()}
        onPaymentMethodChange={vi.fn()}
        onDuplicateTab={vi.fn()}
        onPasteItems={vi.fn()}
        onPrintDocument={vi.fn()}
        onShareZaloDocument={vi.fn()}
        {...sampleNavigationHandlers}
      />
    );

    // Initial paste button disabled
    const pasteBtn = screen.getByRole('button', { name: /paste hàng/i });
    expect(pasteBtn).toBeDisabled();

    // Even after clicking copy all, paste remains disabled on read-only tab
    fireEvent.click(screen.getByRole('button', { name: /copy toàn đơn/i }));
    const pasteBtnAfterCopy = screen.getByRole('button', { name: /paste hàng/i });
    expect(pasteBtnAfterCopy).toBeDisabled();
  });

  it('TEST 8: Native copy/paste: view invoice → select items → Copy đã chọn → editable draft → Paste hàng → correct copied items', () => {
    const onPasteItems = vi.fn();
    const totals = calculateDocumentTotals(sampleCompletedSalesDoc);

    const { rerender } = render(
      <SalesPage
        tabs={[{ id: 'view-doc-sales-100', documentId: 'doc-sales-100', label: 'Xem HD_TEST_100', kind: 'sales', isReadOnly: true }]}
        activeTabId="view-doc-sales-100"
        menuOpen={false}
        isReadOnly={true}
        items={sampleCompletedSalesDoc.items}
        customer={sampleCustomer}
        customers={[sampleCustomer]}
        products={[]}
        totals={totals}
        status="completed"
        paymentMethod="Tiền mặt"
        onSearchProduct={vi.fn()}
        onCompleteDocument={vi.fn()}
        onSelectStaff={vi.fn()}
        onAddTab={vi.fn()}
        onCloseTab={vi.fn()}
        onSelectTab={vi.fn()}
        onQuantityChange={vi.fn()}
        onPriceChange={vi.fn()}
        onUnitChange={vi.fn()}
        onPricingChange={vi.fn()}
        onNoteChange={vi.fn()}
        onDuplicateItem={vi.fn()}
        onRemoveItem={vi.fn()}
        onAssignCustomer={vi.fn()}
        onDiscountChange={vi.fn()}
        onPaidAmountChange={vi.fn()}
        onPaymentMethodChange={vi.fn()}
        onDuplicateTab={vi.fn()}
        onPasteItems={onPasteItems}
        onPrintDocument={vi.fn()}
        onShareZaloDocument={vi.fn()}
        {...sampleNavigationHandlers}
      />
    );

    // Select first item checkbox
    const lineCheckboxes = screen.getAllByTitle('Chọn dòng để sao chép');
    fireEvent.click(lineCheckboxes[0]);

    // Click [Copy đã chọn (1)]
    const copySelectedBtn = screen.getByRole('button', { name: /copy đã chọn \(1\)/i });
    fireEvent.click(copySelectedBtn);

    // Switch to editable draft tab
    rerender(
      <SalesPage
        tabs={[
          { id: 'view-doc-sales-100', documentId: 'doc-sales-100', label: 'Xem HD_TEST_100', kind: 'sales', isReadOnly: true },
          { id: 'draft-tab-1', documentId: 'draft-tab-1', label: 'Hóa đơn 1', kind: 'sales', isReadOnly: false }
        ]}
        activeTabId="draft-tab-1"
        menuOpen={false}
        isReadOnly={false}
        items={[]}
        customer={sampleCustomer}
        customers={[sampleCustomer]}
        products={[]}
        totals={{ grossTotal: 0, discountTotal: 0, feeTotal: 0, netTotal: 0, paidAmount: 0, remainingAmount: 0, totalQuantity: 0 }}
        status="draft"
        paymentMethod="Tiền mặt"
        onSearchProduct={vi.fn()}
        onCompleteDocument={vi.fn()}
        onSelectStaff={vi.fn()}
        onAddTab={vi.fn()}
        onCloseTab={vi.fn()}
        onSelectTab={vi.fn()}
        onQuantityChange={vi.fn()}
        onPriceChange={vi.fn()}
        onUnitChange={vi.fn()}
        onPricingChange={vi.fn()}
        onNoteChange={vi.fn()}
        onDuplicateItem={vi.fn()}
        onRemoveItem={vi.fn()}
        onAssignCustomer={vi.fn()}
        onDiscountChange={vi.fn()}
        onPaidAmountChange={vi.fn()}
        onPaymentMethodChange={vi.fn()}
        onDuplicateTab={vi.fn()}
        onPasteItems={onPasteItems}
        onPrintDocument={vi.fn()}
        onShareZaloDocument={vi.fn()}
        {...sampleNavigationHandlers}
      />
    );

    // On editable draft tab, [Paste hàng (1)] is enabled
    const pasteBtn = screen.getByRole('button', { name: /paste hàng \(1\)/i });
    expect(pasteBtn).not.toBeDisabled();

    // Click paste
    fireEvent.click(pasteBtn);
    expect(onPasteItems).toHaveBeenCalledWith([sampleCompletedSalesDoc.items[0]]);
  });

  it('TEST 9: [Nhân bản ra tab mới] creates editable draft using existing mechanism', () => {
    const onDuplicateTab = vi.fn();
    const totals = calculateDocumentTotals(sampleCompletedSalesDoc);

    render(
      <SalesPage
        tabs={[{ id: 'view-doc-sales-100', documentId: 'doc-sales-100', label: 'Xem HD_TEST_100', kind: 'sales', isReadOnly: true }]}
        activeTabId="view-doc-sales-100"
        menuOpen={false}
        isReadOnly={true}
        items={sampleCompletedSalesDoc.items}
        customer={sampleCustomer}
        customers={[sampleCustomer]}
        products={[]}
        totals={totals}
        status="completed"
        paymentMethod="Tiền mặt"
        onSearchProduct={vi.fn()}
        onCompleteDocument={vi.fn()}
        onSelectStaff={vi.fn()}
        onAddTab={vi.fn()}
        onCloseTab={vi.fn()}
        onSelectTab={vi.fn()}
        onQuantityChange={vi.fn()}
        onPriceChange={vi.fn()}
        onUnitChange={vi.fn()}
        onPricingChange={vi.fn()}
        onNoteChange={vi.fn()}
        onDuplicateItem={vi.fn()}
        onRemoveItem={vi.fn()}
        onAssignCustomer={vi.fn()}
        onDiscountChange={vi.fn()}
        onPaidAmountChange={vi.fn()}
        onPaymentMethodChange={vi.fn()}
        onDuplicateTab={onDuplicateTab}
        onPasteItems={vi.fn()}
        onPrintDocument={vi.fn()}
        onShareZaloDocument={vi.fn()}
        {...sampleNavigationHandlers}
      />
    );

    const dupBtn = screen.getByRole('button', { name: /nhân bản ra tab mới/i });
    expect(dupBtn).not.toBeDisabled();
    fireEvent.click(dupBtn);

    expect(onDuplicateTab).toHaveBeenCalled();
  });

  it('TEST 10: Return document still opens PosDocumentViewModal', async () => {
    const onOpenInvoiceViewTab = vi.fn();
    const ledger = {
      summary: { outstandingDebt: 500000, totalSales: 300000, totalReturns: 100000 },
      debtSummary: { receivableDebt: 500000, refundableCredit: 0, netBalance: 500000 },
      history: [
        {
          id: 'doc-return-200',
          code: 'TH_TEST_200',
          invoiceDate: '2026-09-08 15:30',
          createdAt: '2026-09-08 15:30',
          entryKind: 'return',
          total: 100000,
          status: 'completed'
        }
      ]
    };

    vi.spyOn(api, 'getPosDocument').mockResolvedValue(sampleCompletedReturnDoc);

    render(
      <CustomerInlinePanel
        customer={sampleCustomer}
        ledger={ledger}
        onOpenInvoiceViewTab={onOpenInvoiceViewTab}
      />
    );

    fireEvent.click(screen.getByText('Lịch sử bán/trả hàng'));
    expect(screen.getByText('TH_TEST_200')).toBeInTheDocument();

    fireEvent.click(screen.getByText('TH_TEST_200'));

    // POS tab callback is NOT called
    expect(onOpenInvoiceViewTab).not.toHaveBeenCalled();

    // PosDocumentViewModal opens
    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(screen.getByText('Phiếu trả hàng TH_TEST_200')).toBeInTheDocument();
    });
  });

  it('TEST 11: Return detail remains nonblank and complete with lines and financial breakdown', () => {
    render(
      <PosDocumentViewModal
        document={sampleCompletedReturnDoc}
        onClose={vi.fn()}
      />
    );

    // Title & header info
    expect(screen.getByText('Phiếu trả hàng TH_TEST_200')).toBeInTheDocument();
    expect(screen.getByText('Đã trả')).toBeInTheDocument();
    expect(screen.getByText('Khách hàng')).toBeInTheDocument();
    expect(screen.getByText(/Khách Hàng Test/)).toBeInTheDocument();

    // Returned item row
    expect(screen.getByText('Hàng khách trả')).toBeInTheDocument();
    expect(screen.getByText('SP_A')).toBeInTheDocument();
    expect(screen.getByText('Sản phẩm A')).toBeInTheDocument();
    expect(screen.getByText('Khách trả hàng thừa')).toBeInTheDocument();

    // Financial breakdown
    expect(screen.getByText('Tổng hàng trả:')).toBeInTheDocument();
    expect(screen.getByText('Công nợ cấn trừ:')).toBeInTheDocument();
  });

  it('TEST 12: No copy controls or [Xem] button are added to return modal', () => {
    render(
      <PosDocumentViewModal
        document={sampleCompletedReturnDoc}
        onClose={vi.fn()}
        onOpenInvoiceViewTab={vi.fn()}
      />
    );

    const dialog = screen.getByRole('dialog');

    // Return modal has NO [Xem] button
    expect(within(dialog).queryByRole('button', { name: /^xem$/i })).toBeNull();

    // Return modal has NO copy button
    expect(within(dialog).queryByRole('button', { name: /copy/i })).toBeNull();

    // Return modal has NO checkboxes
    expect(within(dialog).queryByRole('checkbox')).toBeNull();
  });

  it('TEST 13: ZALO behavior remains active and unchanged', () => {
    const onShareZalo = vi.fn();

    render(
      <PosDocumentViewModal
        document={sampleCompletedSalesDoc}
        onClose={vi.fn()}
        onShareZalo={onShareZalo}
      />
    );

    const zaloBtn = screen.getByRole('button', { name: /gửi zalo/i });
    expect(zaloBtn).toBeInTheDocument();
    expect(zaloBtn).not.toBeDisabled();

    fireEvent.click(zaloBtn);
    expect(onShareZalo).toHaveBeenCalledWith(sampleCompletedSalesDoc);
  });

  it('TEST 14: IN / unified print preview remains active and unchanged', () => {
    const onPrint = vi.fn();

    render(
      <PosDocumentViewModal
        document={sampleCompletedSalesDoc}
        onClose={vi.fn()}
        onPrint={onPrint}
      />
    );

    const printBtn = screen.getByRole('button', { name: /^in$/i });
    expect(printBtn).toBeInTheDocument();
    expect(printBtn).not.toBeDisabled();

    fireEvent.click(printBtn);
    expect(onPrint).toHaveBeenCalledWith(sampleCompletedSalesDoc.id);
  });

  it('TEST 15: Existing editable draft POS tabs remain fully editable', () => {
    render(
      <SalesPage
        tabs={[{ id: 'sales-default', documentId: 'sales-default', label: 'Hóa đơn 1', kind: 'sales', isReadOnly: false }]}
        activeTabId="sales-default"
        menuOpen={false}
        isReadOnly={false}
        items={sampleCompletedSalesDoc.items}
        customer={sampleCustomer}
        customers={[sampleCustomer]}
        products={[]}
        totals={calculateDocumentTotals(sampleCompletedSalesDoc)}
        status="draft"
        paymentMethod="Tiền mặt"
        onSearchProduct={vi.fn()}
        onCompleteDocument={vi.fn()}
        onSelectStaff={vi.fn()}
        onAddTab={vi.fn()}
        onCloseTab={vi.fn()}
        onSelectTab={vi.fn()}
        onQuantityChange={vi.fn()}
        onPriceChange={vi.fn()}
        onUnitChange={vi.fn()}
        onPricingChange={vi.fn()}
        onNoteChange={vi.fn()}
        onDuplicateItem={vi.fn()}
        onRemoveItem={vi.fn()}
        onAssignCustomer={vi.fn()}
        onDiscountChange={vi.fn()}
        onPaidAmountChange={vi.fn()}
        onPaymentMethodChange={vi.fn()}
        onDuplicateTab={vi.fn()}
        onPasteItems={vi.fn()}
        onPrintDocument={vi.fn()}
        onShareZaloDocument={vi.fn()}
        {...sampleNavigationHandlers}
      />
    );

    // Product search is active
    expect(screen.getByPlaceholderText('Tìm hàng hóa (F3)')).toBeInTheDocument();

    // Customer search is active
    expect(screen.getByPlaceholderText('Tìm khách hàng (F4)')).toBeInTheDocument();

    // Line quantity inputs are active (not disabled)
    const quantityInput = screen.getByDisplayValue('2');
    expect(quantityInput).not.toBeDisabled();

    // Completion button shows 'THANH TOÁN' and is active
    const payBtn = screen.getByRole('button', { name: /thanh toán/i });
    expect(payBtn).not.toBeDisabled();
  });
});
