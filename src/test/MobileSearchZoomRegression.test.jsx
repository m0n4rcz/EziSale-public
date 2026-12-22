import { describe, it, expect, beforeEach, vi } from 'vitest';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { ProductList } from '../components/sales/ProductList';
import { ReturnInvoiceModal } from '../components/modals/ReturnInvoiceModal';
import { ModalShell } from '../components/modals/ModalShell';
import { MobileCheckoutSheet } from '../components/mobile/MobileCheckoutSheet';
import { readFileSync } from 'fs';
import { resolve } from 'path';

describe('Mobile Product Search Auto-Zoom QoL Regression Suite', () => {
  const mockProducts = [
    {
      id: 'prod-1',
      code: 'SP001',
      name: 'Gạch ốp tường 30x60',
      unit: 'Hộp',
      basePrice: 150000,
      stockOnHand: 50,
      status: 'active'
    }
  ];

  it('1. Product search input includes text-base (16px) on mobile and md:text-sm on desktop to prevent iOS auto-zoom', () => {
    render(
      <ProductList
        items={[]}
        products={mockProducts}
        isReadOnly={false}
      />
    );

    const searchInput = screen.getByPlaceholderText('Tìm hàng hóa (F3)');
    expect(searchInput).toBeInTheDocument();

    // Verify Tailwind classes for mobile 16px threshold
    expect(searchInput.className).toContain('text-base');
    expect(searchInput.className).toContain('md:text-sm');
  });

  it('2. Search suggestions support both onTouchStart and onMouseDown to prevent blur race conditions on mobile', () => {
    const searchSubmitSpy = vi.fn();

    render(
      <ProductList
        items={[]}
        products={mockProducts}
        onSearchSubmit={searchSubmitSpy}
        isReadOnly={false}
      />
    );

    const searchInput = screen.getByPlaceholderText('Tìm hàng hóa (F3)');
    fireEvent.change(searchInput, { target: { value: 'SP001' } });
    fireEvent.focus(searchInput);

    // Verify suggestions appear
    const suggestionBtn = screen.getByText('Gạch ốp tường 30x60');
    expect(suggestionBtn).toBeInTheDocument();

    // Verify touch selection fires onSearchSubmit and clears search
    fireEvent.touchStart(suggestionBtn);
    expect(searchSubmitSpy).toHaveBeenCalledWith('SP001');
    expect(searchInput.value).toBe('');
  });

  it('3. index.css includes overscroll-behavior-y: contain and global mobile 16px input protection', () => {
    const cssPath = resolve(process.cwd(), 'src/index.css');
    const cssContent = readFileSync(cssPath, 'utf8');

    // Prevents accidental pull-to-refresh on mobile when scrolling / pinching
    expect(cssContent).toContain('overscroll-behavior-y: contain;');

    // Global protection for mobile inputs below 768px
    expect(cssContent).toContain('@media screen and (max-width: 767px)');
    expect(cssContent).toContain('font-size: 16px !important;');
  });

  it('4. index.html does NOT disable pinch-to-zoom (preserves accessibility)', () => {
    const htmlPath = resolve(process.cwd(), 'index.html');
    const htmlContent = readFileSync(htmlPath, 'utf8');

    // Accessibility check: must NOT contain user-scalable=no or maximum-scale=1
    expect(htmlContent).not.toContain('user-scalable=no');
    expect(htmlContent).not.toContain('user-scalable=0');
    expect(htmlContent).not.toContain('maximum-scale=1');
    expect(htmlContent).toContain('<meta name="viewport" content="width=device-width, initial-scale=1.0" />');
  });

  it('5. ReturnInvoiceModal has type="text", text-base md:text-sm, and suppresses mobile autoFocus', () => {
    // Set window width to mobile (375px)
    window.innerWidth = 375;

    const { unmount } = render(
      <ReturnInvoiceModal
        invoices={[]}
        onClose={() => {}}
        onSelectInvoice={() => {}}
        onQuickReturn={() => {}}
      />
    );

    const codeInput = screen.getByPlaceholderText('Theo mã hóa đơn');
    const customerInput = screen.getByPlaceholderText('Theo khách hàng hoặc ĐT');
    const productInput = screen.getByPlaceholderText('Theo mã/tên hàng');

    expect(codeInput).toHaveAttribute('type', 'text');
    expect(customerInput).toHaveAttribute('type', 'text');
    expect(productInput).toHaveAttribute('type', 'text');

    expect(codeInput.className).toContain('text-base');
    expect(codeInput.className).toContain('md:text-sm');

    // On mobile, autoFocus should not steal focus and trigger virtual keyboard jump
    expect(document.activeElement).not.toBe(codeInput);

    unmount();
  });

  it('6. ModalShell locks body overflow on mount and restores on unmount', () => {
    document.body.style.overflow = 'visible';
    const { unmount } = render(
      <ModalShell title="Test Modal" onClose={() => {}}>
        <div>Modal Content</div>
      </ModalShell>
    );

    expect(document.body.style.overflow).toBe('hidden');
    expect(document.body.style.overscrollBehaviorY).toBe('contain');

    unmount();
    expect(document.body.style.overflow).toBe('visible');
  });

  it('7. MobileCheckoutSheet locks body overflow while open and restores when closed', () => {
    document.body.style.overflow = 'auto';
    const mockCustomer = { id: 'c1', name: 'Khách lẻ', phone: '0901234567' };
    const mockTotals = { netTotal: 100000, paidAmount: 100000 };

    const { unmount, rerender } = render(
      <MobileCheckoutSheet
        isOpen={true}
        onClose={() => {}}
        customer={mockCustomer}
        totals={mockTotals}
        paymentMethod="cash"
        onPaymentMethodChange={() => {}}
        onComplete={() => {}}
      />
    );

    expect(document.body.style.overflow).toBe('hidden');

    rerender(
      <MobileCheckoutSheet
        isOpen={false}
        onClose={() => {}}
        customer={mockCustomer}
        totals={mockTotals}
        paymentMethod="cash"
        onPaymentMethodChange={() => {}}
        onComplete={() => {}}
      />
    );
    expect(document.body.style.overflow).toBe('auto');

    unmount();
  });

  it('8. index.css includes touch-action: manipulation and universal non-button input selector', () => {
    const cssPath = resolve(process.cwd(), 'src/index.css');
    const cssContent = readFileSync(cssPath, 'utf8');

    expect(cssContent).toContain('touch-action: manipulation;');
    expect(cssContent).toContain('input:not([type="checkbox"])');
  });

  it('9. main.tsx includes focusout visual viewport recalibration listener', () => {
    const mainPath = resolve(process.cwd(), 'src/main.tsx');
    const mainContent = readFileSync(mainPath, 'utf8');

    expect(mainContent).toContain("window.addEventListener('focusout'");
    expect(mainContent).toContain("window.scrollTo");
  });
});
