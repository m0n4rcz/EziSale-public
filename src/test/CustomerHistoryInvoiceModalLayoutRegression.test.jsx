import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { CustomersPage } from '../pages/CustomersPage';
import * as api from '../lib/api';

vi.mock('../lib/api', async () => {
  const actual = await vi.importActual('../lib/api');
  return {
    ...actual,
    printCustomerHistory: vi.fn().mockResolvedValue(undefined),
    getPosDocument: vi.fn(),
    printPosDocument: vi.fn().mockResolvedValue(undefined)
  };
});

const sampleCustomer = {
  id: 'cust-123',
  code: 'KH001',
  name: 'Nguyễn Văn A',
  phone: '0901234567',
  address: '123 Đường ABC',
  debt: 500000,
  creator: 'Admin',
  createdAt: '2026-09-01'
};

const sampleSalesDoc1Line = {
  id: 'sales-doc-1',
  code: 'HD000001',
  kind: 'sales',
  status: 'completed',
  createdAt: '2026-09-02T10:00:00.000Z',
  invoiceDate: '2026-09-02T10:00:00.000Z',
  staff: 'Thu ngân 1',
  customer: { id: 'cust-123', name: 'Nguyễn Văn A', phone: '0901234567' },
  note: 'Giao buổi sáng',
  paymentMethod: 'cash',
  items: [
    {
      id: 'item-1',
      code: 'SP001',
      name: 'Xi măng Hà Tiên',
      unit: 'Bao',
      quantity: 10,
      price: 90000,
      basePrice: 90000,
      discountValue: 0,
      total: 900000
    }
  ],
  total: 900000
};

const sampleSalesDocManyLines = {
  id: 'sales-doc-2',
  code: 'HD000002',
  kind: 'sales',
  status: 'completed',
  createdAt: '2026-09-03T10:00:00.000Z',
  invoiceDate: '2026-09-03T10:00:00.000Z',
  staff: 'Thu ngân 1',
  customer: { id: 'cust-123', name: 'Nguyễn Văn A', phone: '0901234567' },
  note: 'Hóa đơn công trình lớn',
  paymentMethod: 'bank',
  items: Array.from({ length: 30 }, (_, i) => ({
    id: `item-${i + 1}`,
    code: `SP${String(i + 1).padStart(3, '0')}`,
    name: `Sản phẩm mẫu dòng số ${i + 1}`,
    unit: 'Cái',
    quantity: i + 1,
    price: 50000,
    basePrice: 50000,
    discountValue: 0,
    total: (i + 1) * 50000
  })),
  total: 23250000
};

const sampleReturnDoc = {
  id: 'return-doc-1',
  code: 'TH000001',
  kind: 'return',
  status: 'completed',
  createdAt: '2026-09-04T10:00:00.000Z',
  invoiceDate: '2026-09-04T10:00:00.000Z',
  staff: 'Thu ngân 1',
  customer: { id: 'cust-123', name: 'Nguyễn Văn A', phone: '0901234567' },
  note: 'Khách trả hàng dư',
  paymentMethod: 'cash',
  items: [
    {
      id: 'ret-item-1',
      code: 'SP001',
      name: 'Xi măng Hà Tiên',
      unit: 'Bao',
      quantity: 2,
      price: 90000,
      basePrice: 90000,
      discountValue: 0,
      total: 180000
    }
  ],
  total: 180000
};

const sampleLedger = {
  summary: {
    totalSales: 1500000,
    totalReturns: 200000,
    netRevenue: 1300000,
    outstandingDebt: 500000
  },
  debtSummary: {
    receivableDebt: 500000,
    refundableCredit: 0,
    netBalance: 500000
  },
  history: [
    {
      id: 'sales-doc-1',
      code: 'HD000001',
      createdAt: '2026-09-02T10:00:00.000Z',
      invoiceDate: '2026-09-02T10:00:00.000Z',
      entryKind: 'sales',
      total: 900000,
      status: 'completed'
    },
    {
      id: 'sales-doc-2',
      code: 'HD000002',
      createdAt: '2026-09-03T10:00:00.000Z',
      invoiceDate: '2026-09-03T10:00:00.000Z',
      entryKind: 'sales',
      total: 23250000,
      status: 'completed'
    },
    {
      id: 'return-doc-1',
      code: 'TH000001',
      createdAt: '2026-09-04T10:00:00.000Z',
      invoiceDate: '2026-09-04T10:00:00.000Z',
      entryKind: 'return',
      total: 180000,
      status: 'completed'
    }
  ],
  debtLedger: []
};

const dummyNavigationHandlers = {
  onOpenSalesPage: vi.fn(),
  onOpenOrderInvoicesPage: vi.fn(),
  onOpenOrderReturnsPage: vi.fn(),
  onOpenInventoryPage: vi.fn(),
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
  onSelectReturnInvoice: vi.fn()
};

describe('Customer History Invoice Modal Layout & Actions Regression Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const setupPage = (customProps = {}) => {
    return render(
      <CustomersPage
        customers={[sampleCustomer]}
        ledgerByCustomerId={{ [sampleCustomer.id]: sampleLedger }}
        netRevenueByCustomerId={{ [sampleCustomer.id]: 1300000 }}
        onCreateCustomer={vi.fn()}
        onLoadCustomerLedger={vi.fn()}
        {...dummyNavigationHandlers}
        {...customProps}
      />
    );
  };

  const openHistoryTab = () => {
    const customerRowBtn = screen.getByText('Nguyễn Văn A').closest('button');
    expect(customerRowBtn).not.toBeNull();
    fireEvent.click(customerRowBtn);

    const historyTabBtn = screen.getByRole('button', { name: 'Lịch sử bán/trả hàng' });
    fireEvent.click(historyTabBtn);
  };

  it('1. Modal invoice history mở được khi bấm vào mã chứng từ trong lịch sử', async () => {
    vi.mocked(api.getPosDocument).mockResolvedValue(sampleSalesDoc1Line);
    setupPage();
    openHistoryTab();

    const invoiceLink = screen.getByText('HD000001');
    expect(invoiceLink).toBeInTheDocument();
    fireEvent.click(invoiceLink);

    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(screen.getByText(/Hóa đơn HD000001/i)).toBeInTheDocument();
    });
  });

  const getModalFooter = (dialog) => dialog.querySelector(':scope > .border-t') || dialog.lastElementChild;
  const getModalHeader = (dialog) => dialog.querySelector(':scope > .border-b') || dialog.firstElementChild;

  it('2. Invoice ít dòng render đầy đủ footer và các nút hành động', async () => {
    vi.mocked(api.getPosDocument).mockResolvedValue(sampleSalesDoc1Line);
    setupPage();
    openHistoryTab();

    fireEvent.click(screen.getByText('HD000001'));

    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    // Content should show item details
    expect(screen.getByText('Xi măng Hà Tiên')).toBeInTheDocument();

    const dialog = screen.getByRole('dialog');
    const footer = getModalFooter(dialog);
    expect(footer).not.toBeNull();

    // Footer actions are present according to restored spec ([Chỉnh sửa] restored alongside other actions)
    expect(within(footer).getByRole('button', { name: 'Đóng' })).toBeInTheDocument();
    expect(within(footer).getByRole('button', { name: 'In' })).toBeInTheDocument();
    expect(within(footer).getByRole('button', { name: 'Tạo trả hàng' })).toBeInTheDocument();
    expect(within(footer).getByRole('button', { name: 'Chỉnh sửa' })).toBeInTheDocument();
  });

  it('3. Invoice nhiều dòng render content container với flex-1 min-h-0 overflow-y-auto và bảng có overflow-x-auto', async () => {
    vi.mocked(api.getPosDocument).mockResolvedValue(sampleSalesDocManyLines);
    setupPage();
    openHistoryTab();

    fireEvent.click(screen.getByText('HD000002'));

    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(screen.getByText('Sản phẩm mẫu dòng số 30')).toBeInTheDocument();
    });

    const dialog = screen.getByRole('dialog');
    // Content area inside ModalShell
    const contentArea = dialog.querySelector('.overflow-y-auto');
    expect(contentArea).not.toBeNull();
    expect(contentArea?.className).toContain('flex-1');
    expect(contentArea?.className).toContain('min-h-0');
    expect(contentArea?.className).toContain('overflow-y-auto');

    // Line items table container has overflow-x-auto
    const tableContainer = contentArea?.querySelector('.overflow-x-auto');
    expect(tableContainer).not.toBeNull();
    expect(tableContainer?.querySelector('table')).not.toBeNull();
  });

  it('4. ModalShell Header và Footer có class shrink-0 để không bị co ép trong flex column', async () => {
    vi.mocked(api.getPosDocument).mockResolvedValue(sampleSalesDocManyLines);
    setupPage();
    openHistoryTab();

    fireEvent.click(screen.getByText('HD000002'));

    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    const dialog = screen.getByRole('dialog');

    // Header container (direct child with border-b)
    const headerContainer = getModalHeader(dialog);
    expect(headerContainer?.className).toContain('shrink-0');

    // Footer container (direct child with border-t)
    const footerContainer = getModalFooter(dialog);
    expect(footerContainer?.className).toContain('shrink-0');
  });

  it('5. Nút "In" vẫn gọi đúng callback onPrintInvoice hoặc printPosDocument', async () => {
    const mockPrintInvoice = vi.fn().mockResolvedValue(undefined);
    vi.mocked(api.getPosDocument).mockResolvedValue(sampleSalesDoc1Line);

    setupPage({ onPrintInvoice: mockPrintInvoice });
    openHistoryTab();

    fireEvent.click(screen.getByText('HD000001'));

    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    const dialog = screen.getByRole('dialog');
    const footer = getModalFooter(dialog);
    const printBtn = within(footer).getByRole('button', { name: 'In' });
    fireEvent.click(printBtn);

    await waitFor(() => {
      expect(mockPrintInvoice).toHaveBeenCalledWith('sales-doc-1');
    });
  });

  it('6. Nút "Tạo trả hàng" gọi onSelectReturnInvoice và đóng modal đối với sales invoice', async () => {
    const mockSelectReturnInvoice = vi.fn().mockResolvedValue(undefined);
    vi.mocked(api.getPosDocument).mockResolvedValue(sampleSalesDoc1Line);

    setupPage({ onSelectReturnInvoice: mockSelectReturnInvoice });
    openHistoryTab();

    fireEvent.click(screen.getByText('HD000001'));

    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    const dialog = screen.getByRole('dialog');
    const footer = getModalFooter(dialog);
    const returnBtn = within(footer).getByRole('button', { name: 'Tạo trả hàng' });
    fireEvent.click(returnBtn);

    await waitFor(() => {
      expect(mockSelectReturnInvoice).toHaveBeenCalledWith('sales-doc-1');
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('7. Completed return document không có nút "Tạo trả hàng", không có nút "Chỉnh sửa", có nút "In" và "Đóng"', async () => {
    vi.mocked(api.getPosDocument).mockResolvedValue(sampleReturnDoc);
    setupPage();
    openHistoryTab();

    fireEvent.click(screen.getByText('TH000001'));

    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(screen.getByText(/Phiếu trả hàng TH000001/i)).toBeInTheDocument();
    });

    const dialog = screen.getByRole('dialog');
    const footer = getModalFooter(dialog);

    // "Tạo trả hàng" should NOT be present in footer for return documents
    expect(within(footer).queryByRole('button', { name: 'Tạo trả hàng' })).not.toBeInTheDocument();

    // "Chỉnh sửa" should NOT be present in footer for completed return documents
    expect(within(footer).queryByRole('button', { name: 'Chỉnh sửa' })).not.toBeInTheDocument();

    // "In" and "Đóng" should be present in footer
    expect(within(footer).getByRole('button', { name: 'In' })).toBeInTheDocument();
    expect(within(footer).getByRole('button', { name: 'Đóng' })).toBeInTheDocument();
  });

  it('8. Nút "Chỉnh sửa" gọi đúng onOpenEditInvoice cho sales và onOpenEditReturn cho draft return', async () => {
    const mockEditInvoice = vi.fn().mockResolvedValue(undefined);
    const mockEditReturn = vi.fn().mockResolvedValue(undefined);
    const draftSalesDoc = { ...sampleSalesDoc1Line, status: 'draft' };
    vi.mocked(api.getPosDocument).mockResolvedValue(draftSalesDoc);

    setupPage({
      onOpenEditInvoice: mockEditInvoice,
      onOpenEditReturn: mockEditReturn
    });
    openHistoryTab();

    // Test sales invoice edit (draft)
    fireEvent.click(screen.getByText('HD000001'));
    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    const salesDialog = screen.getByRole('dialog');
    const salesFooter = getModalFooter(salesDialog);
    const editBtn = within(salesFooter).getByRole('button', { name: 'Chỉnh sửa' });
    fireEvent.click(editBtn);

    await waitFor(() => {
      expect(mockEditInvoice).toHaveBeenCalledWith(draftSalesDoc);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    // Test draft return invoice edit
    const draftReturnDoc = { ...sampleReturnDoc, status: 'draft' };
    vi.mocked(api.getPosDocument).mockResolvedValue(draftReturnDoc);
    fireEvent.click(screen.getByText('TH000001'));
    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    const returnDialog = screen.getByRole('dialog');
    const returnFooter = getModalFooter(returnDialog);
    const editReturnBtn = within(returnFooter).getByRole('button', { name: 'Chỉnh sửa' });
    fireEvent.click(editReturnBtn);

    await waitFor(() => {
      expect(mockEditReturn).toHaveBeenCalledWith(draftReturnDoc);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('9. Nút "Đóng" và nút "×" đóng modal an toàn', async () => {
    vi.mocked(api.getPosDocument).mockResolvedValue(sampleSalesDoc1Line);
    setupPage();
    openHistoryTab();

    fireEvent.click(screen.getByText('HD000001'));
    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    const dialog1 = screen.getByRole('dialog');
    const footer1 = getModalFooter(dialog1);

    // Click footer "Đóng" button
    const closeBtn = within(footer1).getByRole('button', { name: 'Đóng' });
    fireEvent.click(closeBtn);

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    // Reopen and click "×" button in header
    fireEvent.click(screen.getByText('HD000001'));
    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    const dialog2 = screen.getByRole('dialog');
    const header2 = getModalHeader(dialog2);
    const xBtn = within(header2).getByRole('button', { name: 'Đóng' }); // Aria-label is "Đóng" on × button
    fireEvent.click(xBtn);

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('10. Nhấn phím Escape đóng ModalShell nhanh chóng', async () => {
    vi.mocked(api.getPosDocument).mockResolvedValue(sampleSalesDoc1Line);
    setupPage();
    openHistoryTab();

    fireEvent.click(screen.getByText('HD000001'));
    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    // Press Escape
    fireEvent.keyDown(window, { key: 'Escape' });

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });
});
