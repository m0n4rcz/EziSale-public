/** @vitest-environment jsdom */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ReturnPage } from '../pages/ReturnPage';
import { renderSalesInvoiceHtml } from '../lib/printEngine/renderers/salesInvoiceRenderer';
import { renderReturnHtml } from '../lib/printEngine/renderers/returnRenderer';
import { buildSalesInvoicePayload, buildReturnInvoicePayload } from '../lib/printEngine/payloadBuilders';
import { getTemplate } from '../lib/printEngine/templateStorage';
import type { Customer, LineItem, PosDocumentTotals, PosDocumentState } from '../types/sales';

describe('ReturnPage UI & Print Order Note Regression Tests', () => {
  const mockCustomer: Customer = {
    id: 'c1',
    code: 'KH001',
    name: 'Anh Hùng (Vĩnh Lộc)',
    phone: '0918331143',
    address: 'Ấp 4, Xã Vĩnh Lộc B',
    debt: 5000000,
    creator: 'admin',
    createdAt: new Date().toISOString()
  };

  const mockItem: LineItem = {
    id: 'item-1',
    index: 1,
    code: 'SP0099',
    name: 'Gạch Ceramic 60x60 Mờ',
    unit: 'Thùng',
    quantity: 2,
    price: 180000,
    total: 360000,
    lineKind: 'return',
    stockOnHand: 45,
    note: ''
  };

  const mockTotals: PosDocumentTotals = {
    lineCount: 1,
    totalQuantity: 2,
    grossTotal: 360000,
    returnValue: 360000,
    exchangeValue: 0,
    discountTotal: 0,
    feeTotal: 0,
    netTotal: 360000,
    paidAmount: 0,
    remainingAmount: 0,
    returnBalance: 360000
  };

  describe('1. ReturnPage Desktop Table UI Requirements', () => {
    it('does NOT render item code or stock on hand in desktop table', () => {
      render(
        <ReturnPage
          tabs={[{ id: 't1', label: 'TH 1', kind: 'return' }]}
          activeTabId="t1"
          menuOpen={false}
          items={[mockItem]}
          customer={mockCustomer}
          customers={[mockCustomer]}
          products={[]}
          totals={mockTotals}
          status="draft"
          paymentMethod="cash"
          onSearchReturnProduct={vi.fn()}
          onSearchExchangeProduct={vi.fn()}
          onOpenCustomerModal={vi.fn()}
          onAssignCustomer={vi.fn()}
          onDiscountChange={vi.fn()}
          onFeeChange={vi.fn()}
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
          onOpenReturnInvoiceModal={vi.fn()}
          onOpenInventoryPage={vi.fn()}
          onOpenCustomerDetails={vi.fn()}
          onToggleMenu={vi.fn()}
        />
      );

      // Verify item name is rendered
      expect(screen.getByText('Gạch Ceramic 60x60 Mờ')).toBeInTheDocument();

      // Product code 'SP0099' and stock 'Tồn: 45' should NOT be displayed
      expect(screen.queryByText('SP0099')).not.toBeInTheDocument();
      expect(screen.queryByText(/Tồn:\s*45/i)).not.toBeInTheDocument();

      // Unit price is displayed as clickable button to open pricing popover (matching SalesPage)
      const priceButton = screen.getByRole('button', { name: /Mở giá bán/i });
      expect(priceButton).toBeInTheDocument();
      expect(priceButton).toHaveTextContent('180.000');

      // Note input is present with class for hover visibility when empty
      const noteInput = screen.getByPlaceholderText('Ghi chú mặt hàng...');
      expect(noteInput).toBeInTheDocument();
      const noteContainer = noteInput.parentElement;
      expect(noteContainer?.className).toContain('group-hover/line-item:flex');
    });

    it('displays note input container as flex when note is already present', () => {
      const itemWithNote: LineItem = { ...mockItem, note: 'Gạch vỡ viền nhẹ' };
      render(
        <ReturnPage
          tabs={[{ id: 't1', label: 'TH 1', kind: 'return' }]}
          activeTabId="t1"
          menuOpen={false}
          items={[itemWithNote]}
          customer={mockCustomer}
          customers={[mockCustomer]}
          products={[]}
          totals={mockTotals}
          status="draft"
          paymentMethod="cash"
          onSearchReturnProduct={vi.fn()}
          onSearchExchangeProduct={vi.fn()}
          onOpenCustomerModal={vi.fn()}
          onAssignCustomer={vi.fn()}
          onDiscountChange={vi.fn()}
          onFeeChange={vi.fn()}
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
          onOpenReturnInvoiceModal={vi.fn()}
          onOpenInventoryPage={vi.fn()}
          onOpenCustomerDetails={vi.fn()}
          onToggleMenu={vi.fn()}
        />
      );

      const noteInput = screen.getByDisplayValue('Gạch vỡ viền nhẹ');
      expect(noteInput).toBeInTheDocument();
      const noteContainer = noteInput.parentElement;
      expect(noteContainer?.className).toContain('flex');
    });
  });

  describe('2. Print Engine: Order Note Below Customer Phone', () => {
    it('Sales Invoice printout renders "Ghi chú:" below customer phone number inheriting POS note', () => {
      const docState: PosDocumentState = {
        id: 'doc-1',
        code: 'HD001',
        kind: 'sales',
        status: 'draft',
        customer: mockCustomer,
        items: [mockItem],
        discount: 0,
        fee: 0,
        paidAmount: 0,
        note: 'Giao hàng sau 17h, gọi trước khi đến',
        paymentMethod: 'cash'
      };

      const payload = buildSalesInvoicePayload(docState);
      expect(payload.documentNote).toBe('Giao hàng sau 17h, gọi trước khi đến');
      expect(payload.header.documentNote).toBe('Giao hàng sau 17h, gọi trước khi đến');

      const template = getTemplate('sales');
      const html = renderSalesInvoiceHtml(template, payload);

      // Verify customer info includes phone
      expect(html).toContain('0918331143');
      expect(html).toContain('Ghi chú:');
      expect(html).toContain('Giao hàng sau 17h, gọi trước khi đến');

      // Verify "Ghi chú:" appears after "Số điện thoại:"
      const phoneIndex = html.indexOf('Số điện thoại:');
      const noteIndex = html.indexOf('Ghi chú:');
      expect(phoneIndex).toBeGreaterThan(-1);
      expect(noteIndex).toBeGreaterThan(-1);
      expect(noteIndex).toBeGreaterThan(phoneIndex);
    });

    it('Return Invoice printout renders "Ghi chú:" below customer phone number inheriting POS note', () => {
      const returnDocState: PosDocumentState = {
        id: 'ret-1',
        code: 'TH001',
        kind: 'return',
        status: 'draft',
        customer: mockCustomer,
        items: [mockItem],
        discount: 0,
        fee: 0,
        paidAmount: 0,
        note: 'Thu hồi hàng dư công trình, trừ tiền cước 100k',
        paymentMethod: 'cash'
      };

      const payload = buildReturnInvoicePayload(returnDocState);
      expect(payload.documentNote).toBe('Thu hồi hàng dư công trình, trừ tiền cước 100k');
      expect(payload.header.documentNote).toBe('Thu hồi hàng dư công trình, trừ tiền cước 100k');

      const template = getTemplate('return');
      const html = renderReturnHtml(template, payload);

      // Verify phone and note are rendered
      expect(html).toContain('0918331143');
      expect(html).toContain('Ghi chú:');
      expect(html).toContain('Thu hồi hàng dư công trình, trừ tiền cước 100k');

      // Verify "Ghi chú:" appears after "Số điện thoại:"
      const phoneIndex = html.indexOf('Số điện thoại:');
      const noteIndex = html.indexOf('Ghi chú:');
      expect(phoneIndex).toBeGreaterThan(-1);
      expect(noteIndex).toBeGreaterThan(-1);
      expect(noteIndex).toBeGreaterThan(phoneIndex);
    });
  });
});
