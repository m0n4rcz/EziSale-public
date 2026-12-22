import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ProductList } from '../components/sales/ProductList';
import { applyPriceBookToDocument } from '../lib/pos';
import type { LineItem, PosDocumentState } from '../types/sales';

describe('PosBulkPriceBookSelectorRegression', () => {
  const sampleItems: LineItem[] = [
    {
      id: 'item-1',
      index: 1,
      code: 'XM01',
      productId: 'p-1',
      name: 'Xi măng Holcim PCB40',
      quantity: 10,
      price: 90000,
      basePrice: 90000,
      total: 900000,
      unit: 'Bao',
      priceBookId: 'pb-retail',
      priceBookOptions: [
        { id: 'pb-retail', name: 'Giá lẻ', price: 90000 },
        { id: 'pb-wholesale', name: 'Giá sỉ', price: 85000 }
      ]
    },
    {
      id: 'item-2',
      index: 2,
      code: 'CV01',
      productId: 'p-2',
      name: 'Cát vàng xây tô',
      quantity: 2,
      price: 350000,
      basePrice: 350000,
      total: 700000,
      unit: 'Khối',
      priceBookId: 'pb-retail',
      priceBookOptions: [
        { id: 'pb-retail', name: 'Giá lẻ', price: 350000 },
        { id: 'pb-wholesale', name: 'Giá sỉ', price: 320000 }
      ]
    }
  ];

  it('does not render bulk pricebook selector in cart top bar (removed from UI as requested)', () => {
    const onApplyPriceBookToAll = vi.fn();

    render(
      <ProductList
        items={sampleItems}
        onQuantityChange={vi.fn()}
        onPriceChange={vi.fn()}
        onPricingChange={vi.fn()}
        onNoteChange={vi.fn()}
        onDuplicate={vi.fn()}
        onRemove={vi.fn()}
        onApplyPriceBookToAll={onApplyPriceBookToAll}
      />
    );

    expect(screen.queryByLabelText('Áp dụng bảng giá toàn đơn')).not.toBeInTheDocument();
  });

  it('correctly updates prices and recalculates items via applyPriceBookToDocument in pos.ts', () => {
    const doc: PosDocumentState = {
      id: 'doc-test',
      code: 'HD-001',
      kind: 'sales',
      status: 'draft',
      createdAt: new Date().toISOString(),
      customer: {
        id: 'c-1',
        code: 'KH01',
        name: 'Khách Lẻ',
        debt: 0,
        creator: 'admin',
        createdAt: new Date().toISOString()
      },
      discount: 0,
      fee: 0,
      paymentMethod: 'cash',
      paidAmount: 0,
      items: [
        {
          id: 'item-1',
          index: 1,
          code: 'XM01',
          productId: 'p-1',
          name: 'Xi măng Holcim PCB40',
          quantity: 10,
          price: 90000,
          basePrice: 90000,
          total: 900000,
          unit: 'Bao',
          priceBookId: 'pb-retail',
          priceBookOptions: [
            { id: 'pb-retail', name: 'Giá lẻ', price: 90000 },
            { id: 'pb-wholesale', name: 'Giá sỉ', price: 85000 }
          ]
        },
        {
          id: 'item-2',
          index: 2,
          code: 'CV01',
          productId: 'p-2',
          name: 'Cát vàng xây tô',
          quantity: 2,
          price: 350000,
          basePrice: 350000,
          total: 700000,
          unit: 'Khối',
          priceBookId: 'pb-retail',
          priceBookOptions: [
            { id: 'pb-retail', name: 'Giá lẻ', price: 350000 },
            { id: 'pb-wholesale', name: 'Giá sỉ', price: 320000 }
          ]
        }
      ]
    };

    const updatedDoc = applyPriceBookToDocument(doc, 'pb-wholesale');
    expect(updatedDoc.items[0].price).toBe(85000);
    expect(updatedDoc.items[0].priceBookId).toBe('pb-wholesale');
    expect(updatedDoc.items[1].price).toBe(320000);
    expect(updatedDoc.items[1].priceBookId).toBe('pb-wholesale');
  });
});
