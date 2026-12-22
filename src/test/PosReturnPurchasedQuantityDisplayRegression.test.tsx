import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { ReturnPage } from '../pages/ReturnPage';
import { LineItemRow } from '../components/sales/LineItemRow';
import { MobileLineItemCard } from '../components/mobile/MobileLineItemCard';
import type { LineItem, Customer, Product, PosDocumentTotals } from '../types/sales';

describe('POS Return Purchased Quantity Display Regression Tests', () => {
  const mockCustomer: Customer = {
    id: 'c1',
    code: 'KH001',
    name: 'Khách lẻ',
    phone: '0901234567',
    debt: 0,
    creator: 'admin',
    createdAt: new Date().toISOString()
  };

  const mockProduct: Product = {
    id: 'p1',
    code: 'SP001',
    name: 'Gạch Ceramic 60x60',
    category: 'VLXD',
    unit: 'Thùng',
    basePrice: 150000,
    stockOnHand: 100
  };

  const mockTotals: PosDocumentTotals = {
    lineCount: 3,
    totalQuantity: 4,
    grossTotal: 390000,
    returnValue: 390000,
    exchangeValue: 0,
    discountTotal: 0,
    feeTotal: 0,
    netTotal: 390000,
    paidAmount: 0,
    remainingAmount: 0,
    returnBalance: 390000
  };

  const mockReturnItemWithOriginQty: LineItem = {
    id: 'item-1',
    index: 1,
    code: 'SP001',
    name: 'Gạch Ceramic 60x60',
    unit: 'Thùng',
    quantity: 1,
    price: 150000,
    total: 150000,
    lineKind: 'return',
    originQuantity: 3 // Customer originally bought 3 items
  };

  const mockReturnItemWithHint: LineItem = {
    id: 'item-2',
    index: 2,
    code: 'SP002',
    name: 'Keo dán gạch',
    unit: 'Bao',
    quantity: 2,
    price: 75000,
    total: 150000,
    lineKind: 'return',
    quantityHint: '/ 5'
  };

  const mockNormalItem: LineItem = {
    id: 'item-3',
    index: 3,
    code: 'SP003',
    name: 'Xi măng',
    unit: 'Bao',
    quantity: 1,
    price: 90000,
    total: 90000
  };

  it('1. ReturnPage renders purchased quantity /3 under quantity stepper when item has originQuantity=3', () => {
    render(
      <ReturnPage
        tabs={[{ id: 't1', label: 'TH 1', kind: 'return' }]}
        activeTabId="t1"
        menuOpen={false}
        items={[mockReturnItemWithOriginQty, mockReturnItemWithHint, mockNormalItem]}
        customer={mockCustomer}
        customers={[mockCustomer]}
        products={[mockProduct]}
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
        onOpenCustomerDetails={vi.fn()}
        onOpenReturnInvoiceModal={vi.fn()}
        onOpenInventoryPage={vi.fn()}
        onOpenPaymentReceiptModal={vi.fn()}
        onToggleMenu={vi.fn()}
      />
    );

    const purchasedQuantities = screen.getAllByTestId('return-purchased-quantity');
    expect(purchasedQuantities).toHaveLength(2);
    expect(purchasedQuantities[0]).toHaveTextContent('/3');
    expect(purchasedQuantities[1]).toHaveTextContent('/5');
  });

  it('2. LineItemRow renders purchased quantity /3 under stepper when item has originQuantity=3', () => {
    render(
      <LineItemRow
        item={mockReturnItemWithOriginQty}
        onQuantityChange={vi.fn()}
        onPriceChange={vi.fn()}
        onPricingChange={vi.fn()}
        onNoteChange={vi.fn()}
        onDuplicate={vi.fn()}
        onRemove={vi.fn()}
      />
    );

    const badge = screen.getByTestId('return-purchased-quantity');
    expect(badge).toBeInTheDocument();
    expect(badge).toHaveTextContent('/3');
  });

  it('3. MobileLineItemCard renders purchased quantity /3 under stepper when item has originQuantity=3', () => {
    render(
      <MobileLineItemCard
        item={mockReturnItemWithOriginQty}
        onQuantityChange={vi.fn()}
        onPriceChange={vi.fn()}
        onPricingChange={vi.fn()}
        onNoteChange={vi.fn()}
        onRemove={vi.fn()}
      />
    );

    const badge = screen.getByTestId('return-purchased-quantity');
    expect(badge).toBeInTheDocument();
    expect(badge).toHaveTextContent('/3');
  });

  it('4. LineItemRow does NOT render purchased quantity when originQuantity and quantityHint are undefined', () => {
    render(
      <LineItemRow
        item={mockNormalItem}
        onQuantityChange={vi.fn()}
        onPriceChange={vi.fn()}
        onPricingChange={vi.fn()}
        onNoteChange={vi.fn()}
        onDuplicate={vi.fn()}
        onRemove={vi.fn()}
      />
    );

    expect(screen.queryByTestId('return-purchased-quantity')).not.toBeInTheDocument();
  });
});
