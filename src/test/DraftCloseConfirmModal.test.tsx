import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { DraftCloseConfirmModal } from '../components/modals/DraftCloseConfirmModal';

describe('DraftCloseConfirmModal (iPadOS Confirmation Alert)', () => {
  it('renders confirmation modal with iPadOS design elements, code, and customer', () => {
    const handleClose = vi.fn();
    const handleConfirmDiscard = vi.fn();

    render(
      <DraftCloseConfirmModal
        invoiceCode="HD_TAM_842"
        customerName="A MÚP HEM SAU NHA"
        onClose={handleClose}
        onConfirmDiscard={handleConfirmDiscard}
      />
    );

    // Dialog role & accessibility
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Đóng phiếu bán chưa hoàn tất?')).toBeInTheDocument();
    expect(screen.getByText(/Phiếu bán này đang có dữ liệu chưa lưu/i)).toBeInTheDocument();
    expect(screen.getByText('Xác nhận đóng phiếu bán')).toBeInTheDocument(); // sr-only

    // Inset info capsule
    expect(screen.getByText('HD_TAM_842')).toBeInTheDocument();
    expect(screen.getByText('A MÚP HEM SAU NHA')).toBeInTheDocument();

    // Action buttons
    const discardBtn = screen.getByRole('button', { name: /hủy phiếu bán/i });
    const keepBtn = screen.getByRole('button', { name: /quay lại làm tiếp/i });
    expect(discardBtn).toBeInTheDocument();
    expect(keepBtn).toBeInTheDocument();

    // Click Discard
    fireEvent.click(discardBtn);
    expect(handleConfirmDiscard).toHaveBeenCalledTimes(1);

    // Click Keep
    fireEvent.click(keepBtn);
    expect(handleClose).toHaveBeenCalledTimes(1);
  });

  it('renders fallback values when invoiceCode and customerName are omitted', () => {
    render(
      <DraftCloseConfirmModal
        onClose={vi.fn()}
        onConfirmDiscard={vi.fn()}
      />
    );

    expect(screen.getByText('HD_TAM')).toBeInTheDocument();
    expect(screen.getByText('Khách lẻ')).toBeInTheDocument();
  });

  it('closes on Escape key press', () => {
    const handleClose = vi.fn();
    render(
      <DraftCloseConfirmModal
        invoiceCode="HD_001"
        customerName="Khách quen"
        onClose={handleClose}
        onConfirmDiscard={vi.fn()}
      />
    );

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(handleClose).toHaveBeenCalledTimes(1);
  });

  it('closes on backdrop click', () => {
    const handleClose = vi.fn();
    render(
      <DraftCloseConfirmModal
        invoiceCode="HD_001"
        customerName="Khách quen"
        onClose={handleClose}
        onConfirmDiscard={vi.fn()}
      />
    );

    const backdrop = screen.getByRole('presentation');
    fireEvent.click(backdrop);
    expect(handleClose).toHaveBeenCalledTimes(1);
  });
});
