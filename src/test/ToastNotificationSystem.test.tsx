import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { ToastProvider, useToast, globalToast } from '../context/ToastContext';

// Helper component to trigger toasts inside the provider
const ToastTester: React.FC = () => {
  const toast = useToast();

  return (
    <div>
      <button
        type="button"
        onClick={() => toast.success('Đã lưu chỉnh sửa cho phiếu HD0001.')}
      >
        Trigger Success
      </button>
      <button
        type="button"
        onClick={() => toast.error('Lỗi kết nối máy chủ.')}
      >
        Trigger Error
      </button>
      <button
        type="button"
        onClick={() => toast.warning('Đang hiển thị dữ liệu ngoại tuyến.')}
      >
        Trigger Warning
      </button>
      <button
        type="button"
        onClick={() => toast.info('Đơn hàng không giữ tồn kho.')}
      >
        Trigger Info
      </button>
      <button
        type="button"
        onClick={() => {
          for (let i = 1; i <= 6; i++) {
            toast.info(`Thông báo thứ ${i}`);
          }
        }}
      >
        Trigger Batch 6 Toasts
      </button>
    </div>
  );
};

describe('EziSALE Impeccable Toast Notification System', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
  });

  it('1. Renders Success toast with correct emerald styling, icon, and message', () => {
    render(
      <ToastProvider>
        <ToastTester />
      </ToastProvider>
    );

    act(() => {
      fireEvent.click(screen.getByRole('button', { name: /Trigger Success/i }));
    });

    const toastElement = screen.getByRole('alert');
    expect(toastElement).toBeDefined();
    expect(toastElement.getAttribute('data-toast-type')).toBe('success');
    expect(toastElement.innerHTML).toContain('emerald-500');
    expect(screen.getByText('Đã lưu chỉnh sửa cho phiếu HD0001.')).toBeDefined();

    // Verify NOT red (regression prevention for reported bug)
    expect(toastElement.className).not.toContain('bg-red-600');
    expect(toastElement.innerHTML).not.toContain('rose-500');
  });

  it('2. Renders Error toast with rose styling and correct error message', () => {
    render(
      <ToastProvider>
        <ToastTester />
      </ToastProvider>
    );

    act(() => {
      fireEvent.click(screen.getByRole('button', { name: /Trigger Error/i }));
    });

    const toastElement = screen.getByRole('alert');
    expect(toastElement.getAttribute('data-toast-type')).toBe('error');
    expect(toastElement.innerHTML).toContain('rose-500');
    expect(screen.getByText('Lỗi kết nối máy chủ.')).toBeDefined();
  });

  it('3. Renders Warning toast with amber styling and Warning message', () => {
    render(
      <ToastProvider>
        <ToastTester />
      </ToastProvider>
    );

    act(() => {
      fireEvent.click(screen.getByRole('button', { name: /Trigger Warning/i }));
    });

    const toastElement = screen.getByRole('alert');
    expect(toastElement.getAttribute('data-toast-type')).toBe('warning');
    expect(toastElement.innerHTML).toContain('amber-500');
    expect(screen.getByText('Đang hiển thị dữ liệu ngoại tuyến.')).toBeDefined();
  });

  it('4. Renders Info toast with sky styling and Info message', () => {
    render(
      <ToastProvider>
        <ToastTester />
      </ToastProvider>
    );

    act(() => {
      fireEvent.click(screen.getByRole('button', { name: /Trigger Info/i }));
    });

    const toastElement = screen.getByRole('alert');
    expect(toastElement.getAttribute('data-toast-type')).toBe('info');
    expect(toastElement.innerHTML).toContain('sky-500');
    expect(screen.getByText('Đơn hàng không giữ tồn kho.')).toBeDefined();
  });

  it('5. Auto-dismisses toast after duration (6-7s) without lingering', () => {
    render(
      <ToastProvider>
        <ToastTester />
      </ToastProvider>
    );

    act(() => {
      fireEvent.click(screen.getByRole('button', { name: /Trigger Success/i }));
    });
    expect(screen.getByText('Đã lưu chỉnh sửa cho phiếu HD0001.')).toBeDefined();

    // At 3000ms: still visible (not closing too early)
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.queryByText('Đã lưu chỉnh sửa cho phiếu HD0001.')).not.toBeNull();

    // At 6100ms: automatically dismissed
    act(() => {
      vi.advanceTimersByTime(3100);
    });
    expect(screen.queryByText('Đã lưu chỉnh sửa cho phiếu HD0001.')).toBeNull();
  });

  it('6. Hover Pause: pauses countdown on mouseEnter and resumes on mouseLeave', () => {
    render(
      <ToastProvider>
        <ToastTester />
      </ToastProvider>
    );

    act(() => {
      fireEvent.click(screen.getByRole('button', { name: /Trigger Success/i }));
    });
    const toastElement = screen.getByRole('alert');

    // 2s elapsed
    act(() => {
      vi.advanceTimersByTime(2000);
    });

    // User hovers mouse over toast
    fireEvent.mouseEnter(toastElement);

    // 10 seconds pass while user is reading
    act(() => {
      vi.advanceTimersByTime(10000);
    });
    // Toast must still be visible because it is paused
    expect(screen.queryByText('Đã lưu chỉnh sửa cho phiếu HD0001.')).not.toBeNull();

    // User moves mouse away
    fireEvent.mouseLeave(toastElement);

    // Remaining duration (~4000ms) elapses
    act(() => {
      vi.advanceTimersByTime(4500);
    });
    // Now it disappears cleanly
    expect(screen.queryByText('Đã lưu chỉnh sửa cho phiếu HD0001.')).toBeNull();
  });

  it('7. Manual dismiss: closes immediately when clicking close button', () => {
    render(
      <ToastProvider>
        <ToastTester />
      </ToastProvider>
    );

    act(() => {
      fireEvent.click(screen.getByRole('button', { name: /Trigger Success/i }));
    });
    expect(screen.getByText('Đã lưu chỉnh sửa cho phiếu HD0001.')).toBeDefined();

    const closeBtn = screen.getByRole('button', { name: /Đóng thông báo/i });
    act(() => {
      fireEvent.click(closeBtn);
    });

    expect(screen.queryByText('Đã lưu chỉnh sửa cho phiếu HD0001.')).toBeNull();
  });

  it('8. Enforces max visible stack limit (max 4 toasts simultaneously)', () => {
    render(
      <ToastProvider>
        <ToastTester />
      </ToastProvider>
    );

    act(() => {
      fireEvent.click(screen.getByRole('button', { name: /Trigger Batch 6 Toasts/i }));
    });

    const alerts = screen.getAllByRole('alert');
    expect(alerts.length).toBe(4);

    // The oldest toasts (1 and 2) were dropped to make room for 3, 4, 5, 6
    expect(screen.queryByText('Thông báo thứ 1')).toBeNull();
    expect(screen.queryByText('Thông báo thứ 2')).toBeNull();
    expect(screen.getByText('Thông báo thứ 3')).toBeDefined();
    expect(screen.getByText('Thông báo thứ 4')).toBeDefined();
    expect(screen.getByText('Thông báo thứ 5')).toBeDefined();
    expect(screen.getByText('Thông báo thứ 6')).toBeDefined();
  });

  it('9. Global standalone dispatcher works seamlessly outside React tree', () => {
    render(
      <ToastProvider>
        <div id="app-root" />
      </ToastProvider>
    );

    act(() => {
      globalToast.success('Thao tác qua global dispatcher thành công!');
    });

    const alert = screen.getByRole('alert');
    expect(alert.getAttribute('data-toast-type')).toBe('success');
    expect(screen.getByText('Thao tác qua global dispatcher thành công!')).toBeDefined();
  });

  it('10. Prevents false success: strictly triggers error toast on failed operations', async () => {
    const FailingActionComponent: React.FC = () => {
      const toast = useToast();
      const handleSave = async () => {
        try {
          throw new Error('Mạng bị ngắt kết nối, không thể ghi vào database.');
          // toast.success will never be reached
          toast.success('Lưu thành công!');
        } catch (err: any) {
          toast.error(err.message);
        }
      };

      return (
        <button type="button" onClick={handleSave}>
          Lưu dữ liệu thất bại
        </button>
      );
    };

    render(
      <ToastProvider>
        <FailingActionComponent />
      </ToastProvider>
    );

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Lưu dữ liệu thất bại/i }));
    });

    // Verify Error toast is visible
    const alert = screen.getByRole('alert');
    expect(alert.getAttribute('data-toast-type')).toBe('error');
    expect(alert.innerHTML).toContain('rose-500');
    expect(screen.getByText('Mạng bị ngắt kết nối, không thể ghi vào database.')).toBeDefined();

    // Verify NO success toast exists
    expect(screen.queryByText('Lưu thành công!')).toBeNull();
  });

  it('11. Verifies exact timer durations: Success (6000ms), Warning (7000ms), Error (7500ms)', () => {
    render(
      <ToastProvider>
        <ToastTester />
      </ToastProvider>
    );

    // Trigger Warning (duration: 7000ms)
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: /Trigger Warning/i }));
    });
    expect(screen.getByText('Đang hiển thị dữ liệu ngoại tuyến.')).toBeDefined();

    // At 6500ms: Warning must still be visible
    act(() => {
      vi.advanceTimersByTime(6500);
    });
    expect(screen.queryByText('Đang hiển thị dữ liệu ngoại tuyến.')).not.toBeNull();

    // At 7100ms: Warning must now disappear
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(screen.queryByText('Đang hiển thị dữ liệu ngoại tuyến.')).toBeNull();

    // Trigger Error (duration: 7500ms)
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: /Trigger Error/i }));
    });
    expect(screen.getByText('Lỗi kết nối máy chủ.')).toBeDefined();

    // At 7200ms: Error must still be visible
    act(() => {
      vi.advanceTimersByTime(7200);
    });
    expect(screen.queryByText('Lỗi kết nối máy chủ.')).not.toBeNull();

    // At 7600ms: Error must disappear
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(screen.queryByText('Lỗi kết nối máy chủ.')).toBeNull();
  });
});
