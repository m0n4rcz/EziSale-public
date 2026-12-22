import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { PaymentReceiptModal } from '../components/modals/PaymentReceiptModal';
import { SalesPage } from '../pages/SalesPage';
import type { Customer, PosDocumentTotals } from '../types/sales';

const mockTotals: PosDocumentTotals = {
  lineCount: 0,
  totalQuantity: 0,
  grossTotal: 0,
  discountTotal: 0,
  feeTotal: 0,
  netTotal: 0,
  paidAmount: 0,
  changeAmount: 0,
  remainingAmount: 0
};

const mockCustomer1: Customer = {
  id: 'cust-001',
  code: 'KH001',
  name: 'Công ty Cổ phần Xây dựng Nam Á',
  phone: '0901234567',
  address: '123 Đường ABC',
  debt: 15000000,
  active: true,
  creator: 'system',
  createdAt: '2026-09-01T00:00:00.000Z'
};

const mockCustomer2: Customer = {
  id: 'cust-002',
  code: 'KH002',
  name: 'Đại lý Minh Phát',
  phone: '0912345678',
  address: '456 Đường XYZ',
  debt: 5000000,
  active: true,
  creator: 'system',
  createdAt: '2026-09-01T00:00:00.000Z'
};

const mockCustomers: Customer[] = [mockCustomer1, mockCustomer2];

describe('POS PaymentReceiptModal Requirements Regression Suite', () => {
  describe('Yêu cầu 1: Mở Modal từ nút "+Thu nợ" (isCustomerFixed = true)', () => {
    it('Cố định thông tin khách hàng và ẨN/XÓA nút "Đổi khách" khi isCustomerFixed = true', () => {
      render(
        <PaymentReceiptModal
          customers={mockCustomers}
          initialCustomer={mockCustomer1}
          isCustomerFixed={true}
          onClose={vi.fn()}
          onSubmit={vi.fn()}
        />
      );

      // Thông tin khách hàng được hiển thị cố định
      expect(screen.getByText('Công ty Cổ phần Xây dựng Nam Á')).toBeInTheDocument();
      expect(screen.getByText(/KH001/)).toBeInTheDocument();
      expect(screen.getByText('15.000.000 ₫')).toBeInTheDocument();

      // Nút (Đổi khách) bị ẩn/xóa hoàn toàn
      expect(screen.queryByText('(Đổi khách)')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /đổi khách/i })).not.toBeInTheDocument();
    });

    it('Nút (Đổi khách) vẫn xuất hiện bình thường khi isCustomerFixed = false hoặc không truyền', () => {
      render(
        <PaymentReceiptModal
          customers={mockCustomers}
          initialCustomer={mockCustomer1}
          isCustomerFixed={false}
          onClose={vi.fn()}
          onSubmit={vi.fn()}
        />
      );

      expect(screen.getByText('Công ty Cổ phần Xây dựng Nam Á')).toBeInTheDocument();
      expect(screen.getByText('(Đổi khách)')).toBeInTheDocument();
    });
  });

  describe('Yêu cầu 2: Mở Modal từ Icon Dollar ($) trên thanh công cụ', () => {
    it('Khi mở lên không truyền initialCustomer, Modal ở trạng thái trống hoàn toàn (chưa chọn khách hàng nào)', () => {
      render(
        <PaymentReceiptModal
          customers={mockCustomers}
          initialCustomer={undefined}
          isCustomerFixed={false}
          onClose={vi.fn()}
          onSubmit={vi.fn()}
        />
      );

      // Chưa chọn khách hàng nào: không hiển thị thẻ khách hàng
      expect(screen.queryByText('Công ty Cổ phần Xây dựng Nam Á')).not.toBeInTheDocument();
      expect(screen.queryByText('(Đổi khách)')).not.toBeInTheDocument();

      // Ô tìm kiếm khách hàng hiển thị trống
      const searchInput = screen.getByPlaceholderText('Tìm theo tên, mã khách hoặc số điện thoại') as HTMLInputElement;
      expect(searchInput).toBeInTheDocument();
      expect(searchInput.value).toBe('');

      // Ô số tiền trống
      const amountInput = screen.getByLabelText(/SỐ TIỀN THU/i) as HTMLInputElement;
      expect(amountInput.value).toBe('');
    });
  });

  describe('Yêu cầu 3: Xử lý sự kiện Click ra ngoài (Click outside / onBlur) khi đang tìm/đổi khách', () => {
    it('Trường hợp 1 (Đang có khách cũ và bấm "Đổi khách"): Click ra ngoài đóng dropdown gợi ý và khôi phục (revert) lại khách hàng cũ', async () => {
      render(
        <PaymentReceiptModal
          customers={mockCustomers}
          initialCustomer={mockCustomer1}
          isCustomerFixed={false}
          onClose={vi.fn()}
          onSubmit={vi.fn()}
        />
      );

      // Ban đầu hiển thị khách 1
      expect(screen.getByText('Công ty Cổ phần Xây dựng Nam Á')).toBeInTheDocument();

      // Bấm (Đổi khách)
      const changeCustBtn = screen.getByText('(Đổi khách)');
      fireEvent.click(changeCustBtn);

      // Bây giờ ô tìm kiếm hiển thị
      const searchInput = screen.getByPlaceholderText('Tìm theo tên, mã khách hoặc số điện thoại') as HTMLInputElement;
      expect(searchInput).toBeInTheDocument();

      // Gõ dở từ khóa tìm kiếm
      fireEvent.change(searchInput, { target: { value: 'Minh' } });
      expect(searchInput.value).toBe('Minh');

      // Dropdown gợi ý hiển thị khách 2
      expect(screen.getByText('Đại lý Minh Phát')).toBeInTheDocument();

      // Click ra vùng trống bên ngoài search container (ví dụ click vào label GHI CHÚ THU NỢ)
      const noteLabel = screen.getByText('GHI CHÚ THU NỢ');
      fireEvent.mouseDown(noteLabel);

      // Đã khôi phục lại khách 1 ban đầu!
      expect(screen.getByText('Công ty Cổ phần Xây dựng Nam Á')).toBeInTheDocument();
      expect(screen.getByText('(Đổi khách)')).toBeInTheDocument();
      // Dropdown gợi ý đã đóng
      expect(screen.queryByText('Đại lý Minh Phát')).not.toBeInTheDocument();
    });

    it('Trường hợp 2 (Phiếu thu ban đầu chưa chọn khách nào): Click ra ngoài đóng dropdown gợi ý và xóa từ khóa đang gõ dở, trả về trống', () => {
      render(
        <PaymentReceiptModal
          customers={mockCustomers}
          initialCustomer={undefined}
          isCustomerFixed={false}
          onClose={vi.fn()}
          onSubmit={vi.fn()}
        />
      );

      const searchInput = screen.getByPlaceholderText('Tìm theo tên, mã khách hoặc số điện thoại') as HTMLInputElement;
      expect(searchInput.value).toBe('');

      // Người dùng focus và gõ từ khóa
      fireEvent.focus(searchInput);
      fireEvent.change(searchInput, { target: { value: 'Công ty' } });
      expect(searchInput.value).toBe('Công ty');

      // Dropdown gợi ý xuất hiện
      expect(screen.getByText('Công ty Cổ phần Xây dựng Nam Á')).toBeInTheDocument();

      // Người dùng đổi ý, click ra ngoài ô tìm kiếm (click vào label hoặc vùng trống)
      const noteLabel = screen.getByText('GHI CHÚ THU NỢ');
      fireEvent.mouseDown(noteLabel);

      // Dropdown gợi ý đã đóng
      expect(screen.queryByText('Công ty Cổ phần Xây dựng Nam Á')).not.toBeInTheDocument();

      // Từ khóa đang gõ dở bị xóa, ô tìm kiếm trở về trạng thái trống ban đầu
      expect(searchInput.value).toBe('');
    });
  });

  describe('Luồng kích hoạt từ POS SalesPage', () => {
    function renderTestSalesPage(overrides: Partial<React.ComponentProps<typeof SalesPage>> = {}) {
      return render(
        <SalesPage
          tabs={[{ id: 'tab-1', label: 'Hóa đơn 1', kind: 'sales' }]}
          activeTabId="tab-1"
          menuOpen={false}
          items={[]}
          customer={mockCustomer1}
          customers={mockCustomers}
          products={[]}
          totals={mockTotals}
          status="draft"
          paymentMethod="cash"
          staffList={[]}
          activeStaffId="s1"
          documentStaff="Thu ngân"
          onToggleMenu={vi.fn()}
          onOpenCustomerModal={vi.fn()}
          onOpenCustomerDetails={vi.fn()}
          onOpenReturnInvoiceModal={vi.fn()}
          onOpenInventoryPage={vi.fn()}
          onOpenPaymentReceiptModal={vi.fn()}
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
    }

    it('Bấm nút "+ Thu nợ" bên dưới tên khách hàng gọi onOpenPaymentReceiptModal với đúng khách hàng và { isCustomerFixed: true }', () => {
      const handleOpenPaymentReceiptModal = vi.fn();
      renderTestSalesPage({ onOpenPaymentReceiptModal: handleOpenPaymentReceiptModal });

      // Tìm nút "+ Thu nợ"
      const collectDebtBtn = screen.getByRole('button', { name: /\+ Thu nợ/i });
      expect(collectDebtBtn).toBeInTheDocument();

      fireEvent.click(collectDebtBtn);

      expect(handleOpenPaymentReceiptModal).toHaveBeenCalledTimes(1);
      expect(handleOpenPaymentReceiptModal).toHaveBeenCalledWith(mockCustomer1, { isCustomerFixed: true });
    });

    it('Bấm Icon Dollar ($) trên thanh công cụ gọi onOpenPaymentReceiptModal với undefined và { isCustomerFixed: false }', () => {
      const handleOpenPaymentReceiptModal = vi.fn();
      renderTestSalesPage({ onOpenPaymentReceiptModal: handleOpenPaymentReceiptModal });

      const dollarBtn = screen.getByRole('button', { name: 'Tạo phiếu thu' });
      expect(dollarBtn).toBeInTheDocument();

      fireEvent.click(dollarBtn);

      expect(handleOpenPaymentReceiptModal).toHaveBeenCalledTimes(1);
      expect(handleOpenPaymentReceiptModal).toHaveBeenCalledWith(undefined, { isCustomerFixed: false });
    });
  });
});
