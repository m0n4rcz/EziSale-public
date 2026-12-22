/** @vitest-environment jsdom */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { LineItemRow } from '../components/sales/LineItemRow';
import { renderSalesInvoiceHtml } from '../lib/printEngine/renderers/salesInvoiceRenderer';
import { getTemplate } from '../lib/printEngine/templateStorage';
import { generateUniversalPrintDocument } from '../lib/printEngine/renderers/universalRenderer';
import type { LineItem } from '../types/sales';

describe('Visual Issues: Print Invoice & POS Note Layout Regression', () => {
  it('1. Print Invoice: decimal quantity 49.92 applies data-cell-qty and data-cell-dense-qty classes', () => {
    const template = getTemplate('sales');
    const payload = {
      lines: [
        {
          index: 1,
          productName: '4080',
          note: '4811510 NHẠT',
          unit: 'M',
          quantity: 49.92,
          unitPrice: 135000,
          discountAmount: 0,
          lineTotal: 6739200
        }
      ]
    };

    const html = renderSalesInvoiceHtml(template, payload, { isPreview: false });
    
    // Checks that quantity has the dense styling classes to prevent border collision
    expect(html).toContain('data-cell-qty');
    expect(html).toContain('data-cell-dense-qty');
    expect(html).toMatch(/49[.,]92/);
  });

  it('2. Print Invoice: note with code 4811510 NHẠT applies data-cell-dense-note class', () => {
    const template = getTemplate('sales');
    const payload = {
      lines: [
        {
          index: 1,
          productName: '4080',
          note: '4811510 NHẠT',
          unit: 'M',
          quantity: 49.92,
          unitPrice: 135000,
          discountAmount: 0,
          lineTotal: 6739200
        }
      ]
    };

    const html = renderSalesInvoiceHtml(template, payload, { isPreview: false });
    
    // Checks that note receives data-cell-dense-note class to prevent mid-number wrapping
    expect(html).toContain('data-cell-dense-note');
    expect(html).toContain('4811510 NHẠT');

    const fullDoc = generateUniversalPrintDocument(template, payload, { isPreview: false });
    // Verify CSS classes are present in head style
    expect(fullDoc).toContain('.data-cell-dense-note');
    expect(fullDoc).toContain('.data-cell-dense-qty');
  });

  it('3. POS Sales Tab: removes completely the "Tồn kho sẽ âm" warning badge from UI', () => {
    const mockItem: LineItem = {
      id: 'item-1',
      index: 1,
      code: 'SP000014',
      name: '4080',
      price: 135000,
      basePrice: 135000,
      quantity: 49.92,
      total: 6739200,
      unit: 'M',
      stockOnHand: 0,
      stockWarning: 'Tồn kho sẽ âm: còn 0, bán 49.92' // Even if legacy data has it
    };

    const { container } = render(
      <LineItemRow
        item={mockItem}
        onQuantityChange={vi.fn()}
        onPriceChange={vi.fn()}
        onPricingChange={vi.fn()}
        onNoteChange={vi.fn()}
        onDuplicate={vi.fn()}
        onRemove={vi.fn()}
      />
    );

    // Must NOT contain the text "Tồn kho sẽ âm" anywhere
    expect(screen.queryByText(/Tồn kho sẽ âm/i)).not.toBeInTheDocument();
    expect(container.textContent).not.toContain('Tồn kho sẽ âm');
  });

  it('4. POS Sales Tab: renders full note text without truncation or squashed width', () => {
    const mockItemWithNote: LineItem = {
      id: 'item-2',
      index: 1,
      code: 'SP000014',
      name: '4080',
      price: 135000,
      basePrice: 135000,
      quantity: 49.92,
      total: 6739200,
      unit: 'M',
      stockOnHand: 0,
      note: '4811510 NHẠT'
    };

    const handleNoteChange = vi.fn();
    render(
      <LineItemRow
        item={mockItemWithNote}
        onQuantityChange={vi.fn()}
        onPriceChange={vi.fn()}
        onPricingChange={vi.fn()}
        onNoteChange={handleNoteChange}
        onDuplicate={vi.fn()}
        onRemove={vi.fn()}
      />
    );

    // Note input must be present with the full intact value
    const input = screen.getByDisplayValue('4811510 NHẠT');
    expect(input).toBeInTheDocument();
    expect(input).toHaveValue('4811510 NHẠT');

    // Editing note should call onNoteChange with new text
    fireEvent.change(input, { target: { value: '4811510 NHẠT ĐÃ GIAO' } });
    expect(handleNoteChange).toHaveBeenCalledWith('item-2', '4811510 NHẠT ĐÃ GIAO');
  });
});
