import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { InventoryCheckSheetPage } from '../pages/InventoryCheckSheetPage';
import type { InventoryCheckState, Product } from '../types/sales';

const testProducts: Product[] = [
  {
    id: 'prod-gach-con-sau',
    code: 'GCS_01',
    name: 'GẠCH CON SÂU',
    productType: 'goods',
    barcode: '893000000001',
    unit: 'Viên',
    basePrice: 5000,
    averageCost: 4000,
    category: 'Gạch',
    stockOnHand: 50
  }
];

const initialDraftCheck: InventoryCheckState = {
  id: 'check-rapid-test',
  code: 'KK_RAPID_001',
  status: 'draft',
  warehouseCode: 'KHO_CHUNG',
  items: [
    {
      id: 'check-line-gcs',
      index: 1,
      code: 'GCS_01',
      name: 'GẠCH CON SÂU',
      unit: 'Viên',
      quantity: 50,
      countedQuantity: 50,
      isCounted: true,
      systemQuantity: 50,
      deltaQuantity: 0,
      price: 4000,
      total: 0,
      productId: 'prod-gach-con-sau',
      productType: 'goods',
      warehouseCode: 'KHO_CHUNG'
    }
  ],
  createdAt: '2026-11-08T08:00:00.000Z'
};

const navHandlers = {
  onBackToPos: vi.fn(),
  onOpenDashboard: vi.fn(),
  onOpenInventoryPage: vi.fn(),
  onOpenInventoryAuditPage: vi.fn(),
  onOpenCustomersPage: vi.fn(),
  onOpenSuppliersPage: vi.fn(),
  onOpenPurchaseOrdersPage: vi.fn()
};

describe('InventoryCheck Rapid Input Regression Suite (Anti-Lag & No Dropped Keystrokes)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
  });

  it('1. Rapidly typing "1", "2", "3" into "Số lượng thực tế" preserves ALL digits "123" without dropping characters', async () => {
    let currentCheckState = { ...initialDraftCheck };
    const patchCalls: any[] = [];

    const mockPatch = vi.fn(async (_id: string, payload: Partial<InventoryCheckState>) => {
      // Simulate 50ms network delay
      await new Promise((resolve) => setTimeout(resolve, 50));
      currentCheckState = {
        ...currentCheckState,
        ...payload,
        items: payload.items ? [...payload.items] : currentCheckState.items
      };
      patchCalls.push(payload);
      return currentCheckState;
    });

    render(
      <InventoryCheckSheetPage
        products={testProducts}
        activeCheck={currentCheckState}
        onCreateInventoryCheck={vi.fn()}
        onPatchInventoryCheck={mockPatch}
        onCompleteInventoryCheck={vi.fn()}
        onBackToInventoryAuditPage={vi.fn()}
        {...navHandlers}
      />
    );

    const input = screen.getByLabelText(/số lượng thực tế gạch con sâu/i) as HTMLInputElement;
    expect(input).toBeInTheDocument();
    expect(input.value).toBe('50');

    // Focus input (selects existing text)
    fireEvent.focus(input);

    // Rapidly type "1", then "2", then "3" without waiting for async patches
    act(() => {
      fireEvent.change(input, { target: { value: '1' } });
    });
    expect(input.value).toBe('1');

    act(() => {
      fireEvent.change(input, { target: { value: '12' } });
    });
    expect(input.value).toBe('12');

    act(() => {
      fireEvent.change(input, { target: { value: '123' } });
    });
    expect(input.value).toBe('123');

    // Chênh lệch (diff = 123 - 50 = +73) updates immediately in both table row and summary panel
    expect(screen.getAllByText('+73').length).toBeGreaterThanOrEqual(2);

    // Advance debounce timer (400ms)
    await act(async () => {
      vi.advanceTimersByTime(450);
    });

    // Should have debounced: only 1 patch request sent for "123", not 3
    expect(mockPatch).toHaveBeenCalledTimes(1);
    const callPayload = mockPatch.mock.calls[0]?.[1] as any;
    expect(callPayload?.items?.[0]?.countedQuantity).toBe(123);
    expect(callPayload?.items?.[0]?.quantity).toBe(123);
    expect(callPayload?.items?.[0]?.deltaQuantity).toBe(73);

    // Input must still be exactly "123" (never reset to "1" or "3")
    expect(input.value).toBe('123');
  });

  it('2. In-flight network patch responses do NOT overwrite or swallow input while user is actively focused', async () => {
    let resolveFirstPatch!: (val: any) => void;
    const firstPatchPromise = new Promise((resolve) => {
      resolveFirstPatch = resolve;
    });

    const mockPatch = vi.fn().mockImplementationOnce(async (_id, payload) => {
      await firstPatchPromise;
      return {
        ...initialDraftCheck,
        ...payload,
        items: payload.items
      };
    });

    const { rerender } = render(
      <InventoryCheckSheetPage
        products={testProducts}
        activeCheck={initialDraftCheck}
        onCreateInventoryCheck={vi.fn()}
        onPatchInventoryCheck={mockPatch}
        onCompleteInventoryCheck={vi.fn()}
        onBackToInventoryAuditPage={vi.fn()}
        {...navHandlers}
      />
    );

    const input = screen.getByLabelText(/số lượng thực tế gạch con sâu/i) as HTMLInputElement;
    fireEvent.focus(input);

    // User types '1'
    act(() => {
      fireEvent.change(input, { target: { value: '1' } });
    });
    expect(input.value).toBe('1');

    // Advance 400ms to trigger first patch
    await act(async () => {
      vi.advanceTimersByTime(400);
    });
    expect(mockPatch).toHaveBeenCalledTimes(1);

    // While first patch is still in flight on network, user types '2' and '3'
    act(() => {
      fireEvent.change(input, { target: { value: '12' } });
      fireEvent.change(input, { target: { value: '123' } });
    });
    expect(input.value).toBe('123');

    // First patch now finishes and parent re-renders with the stale '1' quantity
    const staleCheckWith1: InventoryCheckState = {
      ...initialDraftCheck,
      items: [
        {
          ...initialDraftCheck.items[0],
          quantity: 1,
          countedQuantity: 1
        }
      ]
    };

    act(() => {
      resolveFirstPatch(staleCheckWith1);
    });

    // Re-render component with stale check from resolved promise
    rerender(
      <InventoryCheckSheetPage
        products={testProducts}
        activeCheck={staleCheckWith1}
        onCreateInventoryCheck={vi.fn()}
        onPatchInventoryCheck={mockPatch}
        onCompleteInventoryCheck={vi.fn()}
        onBackToInventoryAuditPage={vi.fn()}
        {...navHandlers}
      />
    );

    // User is still focused! The input MUST NOT be overwritten back to '1'!
    expect(input.value).toBe('123');
  });

  it('3. Stepping with "+" and "-" buttons increments and decrements quantity immediately', async () => {
    const mockPatch = vi.fn(async (_id, payload) => ({
      ...initialDraftCheck,
      ...payload,
      items: payload.items
    }));

    render(
      <InventoryCheckSheetPage
        products={testProducts}
        activeCheck={initialDraftCheck}
        onCreateInventoryCheck={vi.fn()}
        onPatchInventoryCheck={mockPatch}
        onCompleteInventoryCheck={vi.fn()}
        onBackToInventoryAuditPage={vi.fn()}
        {...navHandlers}
      />
    );

    const input = screen.getByLabelText(/số lượng thực tế gạch con sâu/i) as HTMLInputElement;
    expect(input.value).toBe('50');

    const plusBtn = screen.getByTitle('Tăng 1');
    const minusBtn = screen.getByTitle('Giảm 1');

    act(() => {
      fireEvent.click(plusBtn);
    });
    expect(input.value).toBe('51');

    act(() => {
      fireEvent.click(minusBtn);
      fireEvent.click(minusBtn);
    });
    expect(input.value).toBe('49');

    // Advance timers to trigger debounced persist
    await act(async () => {
      vi.advanceTimersByTime(450);
    });

    expect(mockPatch).toHaveBeenCalled();
    const lastCall = mockPatch.mock.calls[mockPatch.mock.calls.length - 1];
    expect(lastCall[1].items[0].countedQuantity).toBe(49);
  });

  it('4. Clearing input (backspace) sets line to "Chưa kiểm" and blur formats cleanly', async () => {
    const mockPatch = vi.fn(async (_id, payload) => ({
      ...initialDraftCheck,
      ...payload,
      items: payload.items
    }));

    render(
      <InventoryCheckSheetPage
        products={testProducts}
        activeCheck={initialDraftCheck}
        onCreateInventoryCheck={vi.fn()}
        onPatchInventoryCheck={mockPatch}
        onCompleteInventoryCheck={vi.fn()}
        onBackToInventoryAuditPage={vi.fn()}
        {...navHandlers}
      />
    );

    const input = screen.getByLabelText(/số lượng thực tế gạch con sâu/i) as HTMLInputElement;
    fireEvent.focus(input);

    act(() => {
      fireEvent.change(input, { target: { value: '' } });
    });
    expect(input.value).toBe('');
    expect(screen.getByText('Chưa kiểm')).toBeInTheDocument();

    act(() => {
      fireEvent.blur(input);
    });
    expect(input.value).toBe('');

    await act(async () => {
      vi.advanceTimersByTime(450);
    });
    expect(mockPatch).toHaveBeenCalled();
    const lastCall = mockPatch.mock.calls[mockPatch.mock.calls.length - 1];
    expect(lastCall[1].items[0].isCounted).toBe(false);
  });
});
