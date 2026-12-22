import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import {
  buildSalesInvoicePayload,
  buildReturnInvoicePayload,
  buildQuotePayload
} from '../lib/printEngine/payloadBuilders';
import {
  renderSalesInvoiceHtml,
  formatLineDiscount
} from '../lib/printEngine/renderers/salesInvoiceRenderer';
import { renderReturnHtml } from '../lib/printEngine/renderers/returnRenderer';
import { renderQuoteHtml } from '../lib/printEngine/renderers/quoteRenderer';
import { renderDebtStatementHtml } from '../lib/printEngine/renderers/debtStatementRenderer';
import { DEFAULT_SALES_INVOICE_TEMPLATE } from '../lib/printEngine/templates/salesInvoiceTemplate';
import { DEFAULT_RETURN_TEMPLATE } from '../lib/printEngine/templates/returnTemplate';
import { DEFAULT_QUOTE_TEMPLATE } from '../lib/printEngine/templates/quoteTemplate';
import { DEFAULT_DEBT_STATEMENT_TEMPLATE } from '../lib/printEngine/templates/debtStatementTemplate';
import { PaymentSidebar } from '../components/sales/PaymentSidebar';
import { selectedCustomer } from '../data/salesMock';
import type { PosDocumentState, Customer, PosDocumentTotals } from '../types/sales';

const mockCustomer: Customer = {
  ...selectedCustomer,
  id: 'cust-test-1',
  code: 'KH001',
  name: 'Nguyễn Văn A',
  phone: '0912345678',
  address: '123 Đường ABC, TP.HCM',
  debt: 1000000,
  credit: 0
};

describe('Discount Print Display & Payment Simplification Regression', () => {
  describe('1. formatLineDiscount helper', () => {
    it('formats percentage discount as "20%" when discountType is percent', () => {
      const line = {
        discountType: 'percent',
        discountValue: 20,
        discountAmount: 4000
      };
      expect(formatLineDiscount(line)).toBe('20%');
    });

    it('formats percentage discount with decimal cleanly (e.g. 12.5%)', () => {
      const line = {
        discountType: 'percent',
        discountValue: 12.5,
        discountAmount: 2500
      };
      expect(formatLineDiscount(line)).toBe('12.5%');
    });

    it('formats VND discount as formatted currency (e.g. "4.000") when discountType is amount', () => {
      const line = {
        discountType: 'amount',
        discountValue: 4000,
        discountAmount: 4000
      };
      expect(formatLineDiscount(line)).toBe('4.000');
    });

    it('handles legacy invoice with only discountAmount as formatted currency', () => {
      const line = {
        discountAmount: 50000
      };
      expect(formatLineDiscount(line)).toBe('50.000');
    });

    it('handles line with discountText containing %', () => {
      const line = {
        discountText: '15%'
      };
      expect(formatLineDiscount(line)).toBe('15%');
    });

    it('returns empty string when there is no discount', () => {
      const line = {
        discountAmount: 0,
        discountValue: 0
      };
      expect(formatLineDiscount(line)).toBe('');
    });
  });

  describe('2. Sales Invoice Print Payload & HTML Rendering', () => {
    it('renders percent discount as "20%" and does NOT render converted amount "4.000" in CK column', () => {
      const doc: PosDocumentState = {
        id: 'sales-doc-percent',
        code: 'HD-001',
        kind: 'sales',
        status: 'draft',
        customer: mockCustomer,
        items: [
          {
            index: 1,
            id: 'item-1',
            productId: 'p-1',
            code: 'SP-01',
            name: 'Gạch Ceramic 60x60',
            unit: 'Thùng',
            quantity: 1,
            basePrice: 20000,
            price: 16000,
            discountType: 'percent',
            discountValue: 20,
            total: 16000
          }
        ],
        discount: 0,
        fee: 0,
        paidAmount: 16000,
        paymentMethod: 'cash',
        createdAt: '2026-10-12T10:00:00Z'
      };

      const payload = buildSalesInvoicePayload(doc);
      expect(payload.lines[0].discountType).toBe('percent');
      expect(payload.lines[0].discountValue).toBe(20);
      expect(payload.lines[0].discountText).toBe('20%');

      const html = renderSalesInvoiceHtml(DEFAULT_SALES_INVOICE_TEMPLATE, payload);

      // Cột CK hiển thị 20%
      expect(html).toContain('20%');
      // Không hiển thị "4.000" trong cột CK
      expect(html).not.toContain('>4.000<');
      // Tổng tiền và đơn giá hiển thị đúng
      expect(html).toContain('16.000');
    });

    it('renders VND discount as "4.000" in CK column when discountType is amount', () => {
      const doc: PosDocumentState = {
        id: 'sales-doc-amount',
        code: 'HD-002',
        kind: 'sales',
        status: 'draft',
        customer: mockCustomer,
        items: [
          {
            index: 1,
            id: 'item-2',
            productId: 'p-2',
            code: 'SP-02',
            name: 'Sơn nội thất 5L',
            unit: 'Thùng',
            quantity: 1,
            basePrice: 20000,
            price: 16000,
            discountType: 'amount',
            discountValue: 4000,
            total: 16000
          }
        ],
        discount: 0,
        fee: 0,
        paidAmount: 16000,
        paymentMethod: 'cash',
        createdAt: '2026-10-12T10:00:00Z'
      };

      const payload = buildSalesInvoicePayload(doc);
      expect(payload.lines[0].discountType).toBe('amount');
      expect(payload.lines[0].discountValue).toBe(4000);
      expect(payload.lines[0].discountText).toBe('4.000');

      const html = renderSalesInvoiceHtml(DEFAULT_SALES_INVOICE_TEMPLATE, payload);

      // Cột CK hiển thị 4.000
      expect(html).toContain('class="data-cell-number data-cell-discount">4.000</td>');
      expect(html).not.toContain('>4.000%<');
      expect(html).not.toContain('>20%<');
    });

    it('preserves legacy invoices that only have discountAmount', () => {
      const doc: any = {
        id: 'sales-doc-legacy',
        code: 'HD-LEGACY',
        kind: 'sales',
        status: 'completed',
        customer: mockCustomer,
        items: [
          {
            id: 'item-leg',
            productId: 'p-leg',
            code: 'SP-LEG',
            name: 'Xi măng Hà Tiên',
            unit: 'Bao',
            quantity: 2,
            basePrice: 100000,
            price: 95000,
            discountAmount: 10000,
            total: 190000
          }
        ],
        discount: 0,
        paidAmount: 190000,
        createdAt: '2026-09-01T10:00:00Z'
      };

      const payload = buildSalesInvoicePayload(doc);
      expect(payload.lines[0].discountAmount).toBe(10000);

      const html = renderSalesInvoiceHtml(DEFAULT_SALES_INVOICE_TEMPLATE, payload);
      expect(html).toContain('10.000');
    });
  });

  describe('3. Return Invoice & Quote Print Rendering', () => {
    it('renders percent discount in return invoice', () => {
      const doc: PosDocumentState = {
        id: 'return-doc-1',
        code: 'TH-001',
        kind: 'return',
        status: 'draft',
        customer: mockCustomer,
        items: [
          {
            index: 1,
            id: 'item-ret-1',
            productId: 'p-ret',
            code: 'SP-RET',
            name: 'Gạch lát nền 80x80',
            unit: 'Thùng',
            quantity: 2,
            basePrice: 50000,
            price: 45000,
            discountType: 'percent',
            discountValue: 10,
            total: 90000,
            lineKind: 'return'
          }
        ],
        discount: 0,
        fee: 0,
        paidAmount: 90000,
        paymentMethod: 'cash',
        createdAt: '2026-10-12T10:00:00Z'
      };

      const payload = buildReturnInvoicePayload(doc);
      const returnItem = payload.sections[0].lines[0];
      expect(returnItem.discountType).toBe('percent');
      expect(returnItem.discountValue).toBe(10);

      const html = renderReturnHtml(DEFAULT_RETURN_TEMPLATE, payload);
      expect(html).toContain('10%');
    });

    it('aligns columns correctly when return invoice has 0 discount (no column shift)', () => {
      const doc: PosDocumentState = {
        id: 'return-doc-zero-disc',
        code: 'TH-002',
        kind: 'return',
        status: 'draft',
        customer: mockCustomer,
        items: [
          {
            index: 1,
            id: 'item-ret-2',
            productId: 'p-ret-2',
            code: 'SP-RET-2',
            name: 'San pham test',
            unit: 'cái',
            quantity: 1,
            basePrice: 1500000,
            price: 1500000,
            discountType: 'amount',
            discountValue: 0,
            total: 1500000,
            lineKind: 'return'
          }
        ],
        discount: 0,
        fee: 0,
        paidAmount: 0,
        paymentMethod: 'cash',
        createdAt: '2026-11-11T10:00:00Z'
      };

      const payload = buildReturnInvoicePayload(doc);
      const html = renderReturnHtml(DEFAULT_RETURN_TEMPLATE, payload);

      // Verify header contains all 8 columns
      expect(html).toContain('th-index');
      expect(html).toContain('th-productName');
      expect(html).toContain('th-note');
      expect(html).toContain('th-unit');
      expect(html).toContain('th-quantity');
      expect(html).toContain('th-unitPrice');
      expect(html).toContain('th-discount');
      expect(html).toContain('th-lineTotal');

      // Verify data row contains empty data-cell-discount and separate data-cell-total
      expect(html).toContain('<td class="data-cell-number data-cell-discount"></td>');
      expect(html).toMatch(/<td class="data-cell-number data-cell-total[^"]*">1\.500\.000<\/td>/);

      // Verify CỘNG row spans 2 columns across CK and T.Tiền
      expect(html).toContain('<td colspan="2" class="data-cell-number total-value data-cell-total');
    });

    it('renders percent discount in quote document', () => {
      const doc: PosDocumentState = {
        id: 'quote-doc-1',
        code: 'BG-001',
        kind: 'sales',
        status: 'draft',
        customer: mockCustomer,
        items: [
          {
            index: 1,
            id: 'item-q-1',
            productId: 'p-q',
            code: 'SP-Q',
            name: 'Đèn LED chiếu sáng',
            unit: 'Cái',
            quantity: 5,
            basePrice: 100000,
            price: 85000,
            discountType: 'percent',
            discountValue: 15,
            total: 425000
          }
        ],
        discount: 0,
        fee: 0,
        paidAmount: 0,
        paymentMethod: 'cash',
        createdAt: '2026-10-12T10:00:00Z'
      };

      const payload = buildQuotePayload(doc);
      expect(payload.lines[0].discountType).toBe('percent');
      expect(payload.lines[0].discountValue).toBe(15);

      const html = renderQuoteHtml(DEFAULT_QUOTE_TEMPLATE, payload);
      expect(html).toContain('15%');
      expect(html).not.toContain('>15.000<');
    });

    it('renders percent discount in debt statement table', () => {
      const statementPayload = {
        customerName: 'Nguyễn Văn A',
        customerCode: 'KH001',
        rows: [
          {
            rowKind: 'transaction',
            date: '12/10/2026',
            documentCode: 'HD-001',
            description: 'Gạch Ceramic',
            unit: 'Thùng',
            quantity: 2,
            unitPrice: 16000,
            discountType: 'percent',
            discountValue: 20,
            finalPrice: 16000,
            lineTotal: 32000,
            debtIncrease: 32000,
            debtDecrease: 0
          }
        ],
        summary: {
          openingDebt: 0,
          totalDebtIncrease: 32000,
          totalDebtDecrease: 0,
          closingDebt: 32000
        }
      };

      const html = renderDebtStatementHtml(DEFAULT_DEBT_STATEMENT_TEMPLATE, statementPayload);
      expect(html).toContain('20%');
    });
  });

  describe('4. Payment Simplification (Removed 3 buttons: Đúng giá, Ghi nợ 100%, Xóa)', () => {
    const mockTotals: PosDocumentTotals = {
      lineCount: 1,
      totalQuantity: 2,
      grossTotal: 200000,
      discountTotal: 0,
      feeTotal: 0,
      netTotal: 200000,
      paidAmount: 200000,
      receivedAmount: 200000,
      remainingAmount: 0
    };

    it('verifies that Đúng giá, Ghi nợ 100%, and Xóa buttons are completely removed from UI', () => {
      render(
        <PaymentSidebar
          mode="sales"
          customer={mockCustomer}
          totals={mockTotals}
          paymentMethod="cash"
        />
      );

      // Asserts the 3 buttons are NOT rendered
      expect(screen.queryByRole('button', { name: 'Đúng giá' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Ghi nợ 100%' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Xóa' })).not.toBeInTheDocument();
      expect(screen.queryByTestId('reset-payment-button')).not.toBeInTheDocument();
    });

    it('allows user to enter full payment directly into Số tiền khách đưa', () => {
      const handlePaidChange = vi.fn();
      render(
        <PaymentSidebar
          mode="sales"
          customer={mockCustomer}
          totals={{
            ...mockTotals,
            paidAmount: 0,
            receivedAmount: 0,
            remainingAmount: 200000
          }}
          paymentMethod="cash"
          onPaidAmountChange={handlePaidChange}
        />
      );

      const paidInput = screen.getByLabelText('Khách đưa');
      fireEvent.change(paidInput, { target: { value: '200000' } });

      expect(handlePaidChange).toHaveBeenCalledWith(200000);
    });

    it('allows user to enter 0 into Số tiền khách đưa to record 100% credit (Ghi nợ)', () => {
      const handlePaidChange = vi.fn();
      render(
        <PaymentSidebar
          mode="sales"
          customer={mockCustomer}
          totals={mockTotals}
          paymentMethod="cash"
          onPaidAmountChange={handlePaidChange}
        />
      );

      const paidInput = screen.getByLabelText('Khách đưa');
      fireEvent.change(paidInput, { target: { value: '0' } });

      expect(handlePaidChange).toHaveBeenCalledWith(0);
    });

    it('displays change amount (Tiền thối) correctly when excess payment is entered', () => {
      const totalsWithExcess: PosDocumentTotals = {
        lineCount: 1,
        totalQuantity: 2,
        grossTotal: 200000,
        discountTotal: 0,
        feeTotal: 0,
        netTotal: 200000,
        paidAmount: 200000,
        receivedAmount: 300000,
        changeAmount: 100000,
        remainingAmount: 0,
        grossExcess: 100000
      };

      render(
        <PaymentSidebar
          mode="sales"
          customer={mockCustomer}
          totals={totalsWithExcess}
          paymentMethod="cash"
        />
      );

      expect(screen.getAllByText('Tiền thối').length).toBeGreaterThan(0);
      const changeInput = screen.getByTestId('change-amount-input');
      expect(changeInput).toHaveValue('100.000');
    });
  });
});
