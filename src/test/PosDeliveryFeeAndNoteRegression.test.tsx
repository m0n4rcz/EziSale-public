import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ProductList } from '../components/sales/ProductList';
import { PaymentSidebar } from '../components/sales/PaymentSidebar';
import type { Customer, PosDocumentTotals } from '../types/sales';

describe('PosDeliveryFeeAndNoteRegression', () => {
  const dummyCustomer: Customer = {
    id: 'c-1',
    code: 'KH01',
    name: 'Nguyễn Văn A',
    debt: 1000000,
    creator: 'admin',
    createdAt: new Date().toISOString()
  };

  const dummyTotals: PosDocumentTotals = {
    lineCount: 1,
    totalQuantity: 1,
    grossTotal: 500000,
    discountTotal: 0,
    feeTotal: 0,
    netTotal: 500000,
    paidAmount: 500000,
    receivedAmount: 500000,
    changeAmount: 0,
    remainingAmount: 0
  };

  it('renders clean docked order note input in ProductList without cluttered presets', () => {
    const onDocumentNoteChange = vi.fn();

    const { rerender } = render(
      <ProductList
        items={[]}
        documentNote=""
        onDocumentNoteChange={onDocumentNoteChange}
        onQuantityChange={vi.fn()}
        onPriceChange={vi.fn()}
        onPricingChange={vi.fn()}
        onNoteChange={vi.fn()}
        onDuplicate={vi.fn()}
        onRemove={vi.fn()}
      />
    );

    // Verify absence of cluttered delivery presets (+ Xe ba gác, + Cẩu lên lầu, + Khách tự chở)
    expect(screen.queryByRole('button', { name: /\+ Xe ba gác/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /\+ Cẩu lên lầu/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /\+ Khách tự chở/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /\+ Giao chân công trình/i })).not.toBeInTheDocument();

    // Verify clean input is accessible and accepts typing
    const noteInput = screen.getByPlaceholderText('Nhập ghi chú đơn hàng...');
    expect(noteInput).toBeInTheDocument();

    fireEvent.change(noteInput, { target: { value: 'Giao buổi chiều sau 3h' } });
    expect(onDocumentNoteChange).toHaveBeenCalledWith('Giao buổi chiều sau 3h');

    // Rerender with note value: clear button should appear
    rerender(
      <ProductList
        items={[]}
        documentNote="Giao buổi chiều sau 3h"
        onDocumentNoteChange={onDocumentNoteChange}
        onQuantityChange={vi.fn()}
        onPriceChange={vi.fn()}
        onPricingChange={vi.fn()}
        onNoteChange={vi.fn()}
        onDuplicate={vi.fn()}
        onRemove={vi.fn()}
      />
    );

    const clearButton = screen.getByRole('button', { name: 'Xóa' });
    expect(clearButton).toBeInTheDocument();
    fireEvent.click(clearButton);
    expect(onDocumentNoteChange).toHaveBeenCalledWith('');
  });

  it('renders delivery note alert card in PaymentSidebar when documentNote is present', () => {
    const { rerender } = render(
      <PaymentSidebar
        mode="sales"
        customer={dummyCustomer}
        totals={dummyTotals}
        documentNote=""
      />
    );

    // Note alert should not be rendered when empty
    expect(screen.queryByTestId('pos-document-note-summary')).not.toBeInTheDocument();

    // Rerender with delivery note
    rerender(
      <PaymentSidebar
        mode="sales"
        customer={dummyCustomer}
        totals={dummyTotals}
        documentNote="Xe ba gác (+150k), Giao chân công trình"
      />
    );

    const alertCard = screen.getByTestId('pos-document-note-summary');
    expect(alertCard).toBeInTheDocument();
    expect(alertCard).toHaveTextContent('Xe ba gác (+150k), Giao chân công trình');
    expect(alertCard).toHaveTextContent('🚚 Giao hàng / Ghi chú:');
  });
});
