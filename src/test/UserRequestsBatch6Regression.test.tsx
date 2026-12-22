import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { PurchaseOrderDetailModal } from '../components/modals/PurchaseOrderDetailModal';
import { InvoiceDetailSheetModal } from '../components/modals/InvoiceDetailSheetModal';
import { ProductDetailSheetModal } from '../components/modals/ProductDetailSheetModal';
import { renderPaymentReceiptHtml } from '../lib/printEngine/renderers/paymentReceiptRenderer';
import { PurchaseDocumentState } from '../types/sales';

describe('User Requests Batch 6 Verification & Regression Suite', () => {
  it('1. renderPaymentReceiptHtml uses unified portrait styles and Lexend font family', () => {
    const template: any = {
      company: { name: 'EziSALE Test Store' }
    };
    const payload: any = {
      code: 'PT000001',
      date: '2026-11-04 10:00',
      customerName: 'Anh Bình',
      customerPhone: '0901234567',
      customerAddress: 'Hà Nội',
      paymentAmount: 1500000,
      paymentMethod: 'Tiền mặt',
      note: 'Thu nợ tiền hàng',
      creator: 'Admin'
    };
    const html = renderPaymentReceiptHtml(template, payload);

    // Check for unified font styling and portrait container query
    expect(html).toContain("font-family: 'Lexend'");
    expect(html).toContain('payment-receipt-portrait');
    expect(html).toContain('container-type: inline-size;');
    expect(html).toContain('1.500.000');
  });

  it('5. PurchaseOrderDetailModal renders "+Trả hàng" button and calls onReturnOrder', () => {
    const onReturnOrder = vi.fn();
    const onClose = vi.fn();

    const sampleOrder: PurchaseDocumentState = {
      id: 'po-101',
      code: 'PN000101',
      kind: 'purchase',
      status: 'completed',
      createdAt: '2026-11-04T10:00:00Z',
      supplier: {
        id: 'ncc-1',
        code: 'NCC001',
        name: 'Công ty Panasonic',
        phone: '0912345678',
        address: 'Hà Nội'
      },
      items: [
        {
          index: 1,
          id: 'item-1',
          code: 'SP001',
          name: 'Quạt trần Panasonic',
          unit: 'Cái',
          quantity: 5,
          price: 1000000,
          total: 5000000
        }
      ],
      total: 5000000,
      paidAmount: 5000000
    };

    render(
      <PurchaseOrderDetailModal
        isOpen={true}
        order={sampleOrder}
        onClose={onClose}
        onReturnOrder={onReturnOrder}
      />
    );

    // Verify "+Trả hàng" button exists
    const returnBtn = screen.getByRole('button', { name: /\+Trả hàng/i });
    expect(returnBtn).toBeInTheDocument();

    fireEvent.click(returnBtn);
    expect(onReturnOrder).toHaveBeenCalledWith(sampleOrder);
    expect(onClose).toHaveBeenCalled();
  });

  it('6. Modals retain header "✕" button with aria-label="Đóng" and do not render redundant footer "Đóng" button', () => {
    const onClose = vi.fn();

    const samplePurchase: PurchaseDocumentState = {
      id: 'po-101',
      code: 'PN000101',
      kind: 'purchase',
      status: 'completed',
      createdAt: '2026-11-04T10:00:00Z',
      supplier: { id: 'ncc-1', code: 'NCC001', name: 'Công ty Panasonic', phone: '0912345678' },
      items: [],
      total: 0,
      paidAmount: 0
    };

    const { unmount: unmountPurchase } = render(
      <PurchaseOrderDetailModal
        isOpen={true}
        order={samplePurchase}
        onClose={onClose}
      />
    );

    // Header close button exists with aria-label="Đóng"
    const headerClose = screen.getByRole('button', { name: 'Đóng' });
    expect(headerClose).toBeInTheDocument();
    // Footer button "Đóng" is removed (no element has text "Đóng")
    expect(screen.queryByText('Đóng')).not.toBeInTheDocument();
    unmountPurchase();

    // Test InvoiceDetailSheetModal
    const sampleInvoice: any = {
      id: 'inv-1',
      code: 'HD000001',
      status: 'completed',
      createdAt: '2026-11-04T10:00:00Z',
      items: [],
      total: 0
    };
    const { unmount: unmountInvoice } = render(
      <InvoiceDetailSheetModal
        onClose={onClose}
        invoice={sampleInvoice}
      />
    );
    expect(screen.getByRole('button', { name: 'Đóng' })).toBeInTheDocument();
    expect(screen.queryByText('Đóng')).not.toBeInTheDocument();
    unmountInvoice();

    // Test ProductDetailSheetModal
    const sampleProduct: any = {
      id: 'prod-1',
      code: 'SP001',
      name: 'Quạt trần Panasonic',
      unit: 'Cái',
      price: 1200000,
      costPrice: 900000,
      stock: 10
    };
    const { unmount: unmountProduct } = render(
      <ProductDetailSheetModal
        isOpen={true}
        product={sampleProduct}
        onClose={onClose}
      />
    );
    expect(screen.getByRole('button', { name: 'Đóng' })).toBeInTheDocument();
    expect(screen.queryByText('Đóng')).not.toBeInTheDocument();
    unmountProduct();
  });
});
