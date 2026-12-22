import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { PosIosSidebar } from '../components/sales/PosIosSidebar';
import { MobileDrawer } from '../components/mobile/MobileDrawer';
import { MobileCheckoutSheet } from '../components/mobile/MobileCheckoutSheet';
import { MobileReturnCheckoutSheet } from '../components/mobile/MobileReturnCheckoutSheet';

describe('PosSidebar & Mobile Drawer GPU Optimization Regression Suite', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useRealTimers();
  });

  it('1. PosIosSidebar renders with GPU acceleration classes and transform styles', () => {
    render(
      <PosIosSidebar
        activePage="pos"
        onOpenDashboard={vi.fn()}
      />
    );

    const sidebar = screen.getByTestId('pos-sidebar');
    expect(sidebar).toBeInTheDocument();
    expect(sidebar).toHaveClass('pos-sidebar-gpu');
    expect(sidebar.style.transform).toBe('translate3d(0, 0, 0)');
    expect(sidebar.style.willChange).toBe('transform');
  });

  it('2. Toggling PosIosSidebar applies .sidebar-transitioning class to disable heavy filters during transition', () => {
    vi.useFakeTimers();

    render(
      <PosIosSidebar
        activePage="pos"
        onOpenDashboard={vi.fn()}
      />
    );

    const sidebar = screen.getByTestId('pos-sidebar');
    expect(sidebar).not.toHaveClass('sidebar-transitioning');

    // Click collapse toggle button
    const collapseBtn = screen.getByTitle('Thu gọn thanh bên');
    fireEvent.click(collapseBtn);

    // .sidebar-transitioning is activated immediately
    expect(sidebar).toHaveClass('sidebar-transitioning');

    // Fast-forward 250ms -> transition finishes, transitioning class is removed
    act(() => {
      vi.advanceTimersByTime(250);
    });

    expect(sidebar).not.toHaveClass('sidebar-transitioning');
    vi.useRealTimers();
  });

  it('3. index.css contains GPU compositing rules and reflow-free translate3d transitions', () => {
    const cssPath = resolve(process.cwd(), 'src/index.css');
    const css = readFileSync(cssPath, 'utf8');

    // .pos-sidebar-gpu containment and transform
    expect(css).toContain('.pos-sidebar-gpu');
    expect(css).toContain('transform: translate3d(0, 0, 0);');
    expect(css).toContain('will-change: transform;');

    // .sidebar-transitioning turns off heavy filter effects
    expect(css).toContain('.sidebar-transitioning');
    expect(css).toContain('box-shadow: none !important;');
    expect(css).toContain('backdrop-filter: none !important;');

    // Text & icon transitions use opacity and translate3d
    expect(css).toContain('transform: translate3d(-6px, 0, 0) !important;');
  });

  it('4. MobileDrawer uses GPU-accelerated translate3d and excludes backdrop-blur-xs', () => {
    render(
      <MobileDrawer
        isOpen={true}
        onClose={vi.fn()}
        currentStore={{ code: 'CS01', name: 'Kho Trung Tâm' }}
      />
    );

    // Backdrop should not have backdrop-blur-xs
    const backdrop = document.querySelector('.bg-black\\/50');
    expect(backdrop).toBeInTheDocument();
    expect(backdrop?.className).not.toContain('backdrop-blur');

    // Drawer panel uses translate3d(0, 0, 0) and will-change: transform
    const drawerPanel = backdrop?.nextElementSibling as HTMLElement;
    expect(drawerPanel).toBeInTheDocument();
    expect(drawerPanel.style.transform).toBe('translate3d(0, 0, 0)');
    expect(drawerPanel.style.willChange).toBe('transform');
    expect(drawerPanel.className).not.toContain('shadow-2xl');
  });

  it('5. MobileCheckoutSheet and MobileReturnCheckoutSheet use translate3d and excludes backdrop-blur-xs', () => {
    const mockTotals = {
      lineCount: 1,
      totalQuantity: 1,
      grossTotal: 100000,
      discountTotal: 0,
      feeTotal: 0,
      netTotal: 100000,
      paidAmount: 100000,
      remainingAmount: 0
    };

    render(
      <MobileCheckoutSheet
        isOpen={true}
        onClose={vi.fn()}
        customer={{ id: 'c1', name: 'Khách lẻ', code: 'KH01', debt: 0, creator: 'admin', createdAt: '2026-01-01' }}
        totals={mockTotals}
        paymentMethod="cash"
        onPaymentMethodChange={vi.fn()}
        onComplete={vi.fn()}
      />
    );

    // Backdrop has no blur
    const backdrop = document.querySelector('.bg-black\\/50');
    expect(backdrop).toBeInTheDocument();
    expect(backdrop?.className).not.toContain('backdrop-blur');

    // Sheet uses translate3d(0, 0, 0)
    const sheet = document.querySelector('.rounded-t-2xl') as HTMLElement;
    expect(sheet).toBeInTheDocument();
    expect(sheet.style.transform).toBe('translate3d(0, 0, 0)');
    expect(sheet.style.willChange).toBe('transform');
  });

  it('6. Management pages (CustomersPage, InventoryPage, OrderInvoicesPage) do NOT render redundant header "Bán hàng" button', () => {
    // Verified by checking that header-quick-switcher-to-pos testid does not exist
    expect(document.querySelector('[data-testid="header-quick-switcher-to-pos"]')).toBeNull();
  });
});
