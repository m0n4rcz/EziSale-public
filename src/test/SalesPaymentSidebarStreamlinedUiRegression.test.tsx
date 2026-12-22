import React, { useState } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PaymentSidebar } from '../components/sales/PaymentSidebar';
import { calculateDocumentTotals, setDocumentChangeAmount, setPaidAmount } from '../lib/pos';
import type { Customer, PosDocumentState } from '../types/sales';

describe('SalesPaymentSidebarStreamlinedUiRegression', () => {
  const customerAccount: Customer = {
    id: 'cust-streamline-1',
    code: 'KH_VIP01',
    name: 'Anh Hoàng (Khách quen)',
    phone: '0901234567',
    debt: 0,
    credit: 0,
    creator: 'Admin',
    createdAt: '2026-01-01'
  };

  const guestCustomer: Customer = {
    id: 'guest-new',
    code: 'KH_MOI',
    name: 'Khách lẻ',
    phone: '',
    debt: 0,
    credit: 0,
    creator: 'Admin',
    createdAt: '2026-01-01'
  };

  function SalesSidebarHarness({ initialDoc }: { initialDoc: PosDocumentState }) {
    const [doc, setDoc] = useState(initialDoc);
    const totals = calculateDocumentTotals(doc);

    return (
      <PaymentSidebar
        mode="sales"
        customer={doc.customer}
        totals={totals}
        status="draft"
        paymentMethod={doc.paymentMethod || 'cash'}
        onPaidAmountChange={(val) => setDoc((prev) => setPaidAmount(prev, val))}
        onChangeAmountChange={(val) => setDoc((prev) => setDocumentChangeAmount(prev, val))}
      />
    );
  }

  function createSalesDraft(customer: Customer, total: number, received: number, change?: number): PosDocumentState {
    return {
      id: 'doc-test-streamlined',
      kind: 'sales',
      status: 'draft',
      customer,
      items: [
        {
          id: 'item-1',
          code: 'SP01',
          index: 1,
          name: 'Sản phẩm A',
          unit: 'Cái',
          quantity: 1,
          price: total,
          total: total
        }
      ],
      discount: 0,
      fee: 0,
      paymentMethod: 'cash',
      receivedAmount: received,
      paidAmount: received,
      changeAmount: change,
      createdAt: new Date().toISOString()
    };
  }

  it('1. Hides "Chi tiết đối soát" and "Còn phải thu" from visual display in sales mode', () => {
    const draft = createSalesDraft(customerAccount, 100_000, 100_000);
    const { container } = render(<SalesSidebarHarness initialDoc={draft} />);

    // "Chi tiết đối soát" should be wrapped with sr-only class
    const previewWrapper = container.querySelector('div.sr-only [data-testid="settlement-preview"]');
    expect(previewWrapper).toBeInTheDocument();

    // "Còn phải thu" card should have sr-only class in sales mode
    const remainingCard = screen.getByTestId('remaining-amount').closest('div[class*="sr-only"]');
    expect(remainingCard).toBeInTheDocument();
  });

  it('2. Shows "Tiền thối: 0 ₫" cleanly when customer pays exact amount', () => {
    const draft = createSalesDraft(customerAccount, 100_000, 100_000);
    render(<SalesSidebarHarness initialDoc={draft} />);

    expect(screen.getByText('Tiền thối:')).toBeInTheDocument();
    expect(screen.getByText('0 ₫')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Thối (hết|tất cả)/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/Dư có:/i)).not.toBeInTheDocument();
  });

  it('3. When customer overpays: renders "Tiền thối" row with "Thối hết" button and allows direct input', async () => {
    const user = userEvent.setup();
    // Khách mua 100.000, đưa 150.000 (dư 50.000)
    const draft = createSalesDraft(customerAccount, 100_000, 150_000);
    render(<SalesSidebarHarness initialDoc={draft} />);

    // Dòng Tiền thối xuất hiện
    expect(screen.getByLabelText('Tiền thối')).toBeInTheDocument();

    // Nút Thối hết xuất hiện
    const thoiHetBtn = screen.getByRole('button', { name: /Thối (hết|tất cả)/i });
    expect(thoiHetBtn).toBeInTheDocument();

    // Input tiền thối
    const changeInput = screen.getByTestId('change-amount-input');
    expect(changeInput).toBeInTheDocument();

    // Bấm nút "Thối hết" -> tự động tính và điền toàn bộ 50.000
    await user.click(thoiHetBtn);
    expect(changeInput).toHaveValue('50.000');

    // Khi đã thối hết, không có dòng Dư có
    expect(screen.queryByText(/Dư có:/i)).not.toBeInTheDocument();
  });

  it('4. If customer overpays but not fully refunded, excess amount is calculated as "Dư có"', async () => {
    const user = userEvent.setup();
    // Khách mua 100.000, đưa 150.000 (dư 50.000), ban đầu chưa thối gì (change = 0)
    const draft = createSalesDraft(customerAccount, 100_000, 150_000, 0);
    render(<SalesSidebarHarness initialDoc={draft} />);

    const changeInput = screen.getByTestId('change-amount-input');
    expect(changeInput).toHaveValue('0');

    // Chưa thối gì -> toàn bộ 50.000 được tính là Dư có
    expect(screen.getByText('Dư có:')).toBeInTheDocument();
    expect(screen.getByText('+50.000')).toBeInTheDocument();

    // Nhập tiền thối là 20.000 trực tiếp
    await user.clear(changeInput);
    await user.type(changeInput, '20000');

    // Sau khi thối 20.000, phần tiền dư còn lại là 30.000 được tính là Dư có
    expect(changeInput).toHaveValue('20.000');
    expect(screen.getByText('Dư có:')).toBeInTheDocument();
    expect(screen.getByText('+30.000')).toBeInTheDocument();
  });

  it('5. Guest customer allows clicking "Thối hết" and direct change input', async () => {
    const user = userEvent.setup();
    const draft = createSalesDraft(guestCustomer, 80_000, 100_000);
    render(<SalesSidebarHarness initialDoc={draft} />);

    expect(screen.getByLabelText('Tiền thối')).toBeInTheDocument();
    const changeInput = screen.getByTestId('change-amount-input');
    expect(changeInput).toBeInTheDocument();

    // Guest auto fills 20.000 change, thối hết button is disabled when already max
    expect(changeInput).toHaveValue('20.000');
  });
});
