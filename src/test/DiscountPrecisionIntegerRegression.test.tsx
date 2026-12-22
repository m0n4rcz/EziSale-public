import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { roundPercent } from '../lib/precision';
// @ts-ignore - JS file without declaration
import { roundPercent as serverRoundPercent } from '../server/store/precision.js';
import {
  clampPercent,
  createPosDocument,
  getLineDiscountSummary,
  recalculateLineItems,
  updateLinePricing
} from '../lib/pos';
import { LineItemRow } from '../components/sales/LineItemRow';
import { MobileLineItemCard } from '../components/mobile/MobileLineItemCard';
import { PosDocumentViewModal } from '../components/modals/PosDocumentViewModal';
import { formatLineDiscount } from '../lib/printEngine/renderers/salesInvoiceRenderer';
import { buildSalesInvoicePayload } from '../lib/printEngine/payloadBuilders';
import type { PosDocumentState, LineItem, Customer } from '../types/sales';

describe('Discount Precision Integer Regression', () => {
  describe('1. Precision arithmetic roundPercent & clampPercent', () => {
    it('heals 30.00000000300027 to exact integer 30 in client and server precision', () => {
      const floatVal = 30.00000000300027;
      expect(roundPercent(floatVal)).toBe(30);
      expect(serverRoundPercent(floatVal)).toBe(30);
      expect(Number.isInteger(roundPercent(floatVal))).toBe(true);
      expect(Number.isInteger(serverRoundPercent(floatVal))).toBe(true);
    });

    it('heals 29.999999999999996 to exact integer 30', () => {
      expect(roundPercent(29.999999999999996)).toBe(30);
      expect(serverRoundPercent(29.999999999999996)).toBe(30);
    });

    it('preserves clean decimal percentages like 12.5%', () => {
      expect(roundPercent(12.5)).toBe(12.5);
      expect(serverRoundPercent(12.5)).toBe(12.5);
      expect(roundPercent('12.5')).toBe(12.5);
    });

    it('clampPercent clamps and eliminates floating point artifacts', () => {
      expect(clampPercent(30.00000000300027)).toBe(30);
      expect(clampPercent(-10)).toBe(0);
      expect(clampPercent(110)).toBe(100);
      expect(clampPercent(25)).toBe(25);
    });
  });

  describe('2. POS Domain updateLinePricing & recalculateLineItems', () => {
    it('calculates 30% discount cleanly with large base prices without floating point noise', () => {
      const doc = createPosDocument({
        id: 'doc-large-price',
        kind: 'sales',
        customer: { id: 'c1', name: 'Khách lẻ', code: 'KL', debt: 0 } as Customer,
        items: [
          {
            id: 'line-large-1',
            index: 1,
            productId: 'p-1',
            code: 'SP000204',
            name: '5050 MH',
            unit: 'M',
            quantity: 1,
            price: 3333030303,
            basePrice: 3333030303,
            total: 3333030303
          }
        ]
      });

      const updated = updateLinePricing(doc, 'line-large-1', {
        basePrice: 3333030303,
        discountType: 'percent',
        discountValue: 30
      });

      const item = updated.items[0];
      expect(item.discountValue).toBe(30);
      expect(item.price).toBe(2333121212);
      expect(getLineDiscountSummary(item)).toBe('-30%');
    });

    it('when derived from salePrice 2333121212 and basePrice 3333030303, snaps cleanly to integer 30%', () => {
      const doc = createPosDocument({
        id: 'doc-large-price-2',
        kind: 'sales',
        customer: { id: 'c1', name: 'Khách lẻ', code: 'KL', debt: 0 } as Customer,
        items: [
          {
            id: 'line-large-2',
            index: 1,
            productId: 'p-1',
            code: 'SP000204',
            name: '5050 MH',
            unit: 'M',
            quantity: 1,
            price: 3333030303,
            basePrice: 3333030303,
            total: 3333030303
          }
        ]
      });

      // User enters salePrice directly
      const updated = updateLinePricing(doc, 'line-large-2', {
        basePrice: 3333030303,
        discountType: 'percent',
        salePrice: 2333121212
      });

      const item = updated.items[0];
      expect(item.discountValue).toBe(30);
      expect(getLineDiscountSummary(item)).toBe('-30%');
    });

    it('recalculateLineItems sanitizes existing items with 30.00000000300027 discountValue', () => {
      const items: LineItem[] = [
        {
          id: 'item-tainted',
          index: 1,
          code: 'SP000204',
          name: '5050 MH',
          unit: 'M',
          quantity: 1,
          price: 2333121212,
          basePrice: 3333030303,
          discountType: 'percent',
          discountValue: 30.00000000300027,
          total: 2333121212
        }
      ];

      const recalculated = recalculateLineItems(items);
      expect(recalculated[0].discountValue).toBe(30);
      expect(getLineDiscountSummary(recalculated[0])).toBe('-30%');
    });
  });

  describe('3. UI LineItemRow, MobileLineItemCard & PosDocumentViewModal', () => {
    it('LineItemRow displays clean integer 30% and input draft is "30" even if document had 30.00000000300027', () => {
      const item: LineItem = {
        id: 'item-row-1',
        index: 1,
        code: 'SP000204',
        name: '5050 MH',
        unit: 'M',
        quantity: 1,
        price: 2333121212,
        basePrice: 3333030303,
        discountType: 'percent',
        discountValue: 30.00000000300027,
        total: 2333121212
      };

      const onPricingChange = vi.fn();

      render(
        <LineItemRow
          item={item}
          onQuantityChange={vi.fn()}
          onPriceChange={vi.fn()}
          onPricingChange={onPricingChange}
          onNoteChange={vi.fn()}
          onDuplicate={vi.fn()}
          onRemove={vi.fn()}
        />
      );

      // Verify discount summary badge below price
      expect(screen.getByText('-30%')).toBeInTheDocument();
      expect(screen.queryByText(/30\.0000/)).not.toBeInTheDocument();

      // Open pricing popover
      const priceBtn = screen.getByRole('button', { name: /Mở giá bán 5050 MH/i });
      fireEvent.click(priceBtn);

      // Check input value is "30" (never 30.00000000300027)
      const discountInput = screen.getByLabelText('Giảm giá') as HTMLInputElement;
      expect(discountInput.value).toBe('30');
    });

    it('MobileLineItemCard displays clean "-30%" badge and input is "30"', () => {
      const item: LineItem = {
        id: 'item-mob-1',
        index: 1,
        code: 'SP000204',
        name: '5050 MH',
        unit: 'M',
        quantity: 1,
        price: 2333121212,
        basePrice: 3333030303,
        discountType: 'percent',
        discountValue: 30.00000000300027,
        total: 2333121212
      };

      render(
        <MobileLineItemCard
          item={item}
          onQuantityChange={vi.fn()}
          onPriceChange={vi.fn()}
          onNoteChange={vi.fn()}
          onRemove={vi.fn()}
        />
      );

      // Badge must show "-30%"
      expect(screen.getByText('-30%')).toBeInTheDocument();
      expect(screen.queryByText(/30\.0000/)).not.toBeInTheDocument();
    });

    it('PosDocumentViewModal renders discount column as "30%" without floating point noise', () => {
      const doc = {
        id: 'doc-view-modal',
        code: 'HD_VIEW_MODAL',
        kind: 'sales',
        status: 'completed',
        customer: { id: 'c1', name: 'Khách lẻ', code: 'KL', debt: 0 } as Customer,
        items: [
          {
            id: 'item-modal-1',
            index: 1,
            code: 'SP000204',
            name: '5050 MH',
            unit: 'M',
            quantity: 1,
            price: 2333121212,
            basePrice: 3333030303,
            discountType: 'percent',
            discountValue: 30.00000000300027,
            total: 2333121212
          }
        ],
        discount: 0,
        fee: 0,
        paidAmount: 2333121212,
        paymentMethod: 'cash',
        createdAt: '2026-10-30T12:00:00Z'
      } as unknown as PosDocumentState;

      render(
        <PosDocumentViewModal
          document={doc}
          onClose={vi.fn()}
        />
      );

      expect(screen.getByText('30%')).toBeInTheDocument();
      expect(screen.queryByText(/30\.0000/)).not.toBeInTheDocument();
    });
  });

  describe('4. Print Engine payload builders & renderers', () => {
    it('formatLineDiscount returns "30%" for 30.00000000300027', () => {
      const line = {
        discountType: 'percent',
        discountValue: 30.00000000300027,
        discountAmount: 999909091
      };
      expect(formatLineDiscount(line)).toBe('30%');
    });

    it('buildSalesInvoicePayload formats discountText as "30%"', () => {
      const doc = {
        id: 'doc-payload-test',
        code: 'HD_PAYLOAD_TEST',
        kind: 'sales',
        status: 'completed',
        customer: { id: 'c1', name: 'ĐẠI LÝ ABC', code: 'DL_ABC' } as Customer,
        items: [
          {
            index: 1,
            id: 'item-1',
            code: 'SP000204',
            name: '5050 MH',
            unit: 'M',
            quantity: 1,
            price: 2333121212,
            basePrice: 3333030303,
            discountType: 'percent',
            discountValue: 30.00000000300027,
            total: 2333121212
          }
        ],
        discount: 0,
        fee: 0,
        paidAmount: 2333121212,
        paymentMethod: 'cash',
        createdAt: '2026-10-30T12:00:00Z'
      } as unknown as PosDocumentState;

      const payload = buildSalesInvoicePayload(doc);
      expect(payload.lines[0].discountText).toBe('30%');
    });
  });
});
