import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PageLoadingFallback } from '../components/common/PageLoadingFallback';

describe('PageLoadingFallback (POS UI Modern Loading Screen)', () => {
  it('1. Renders default "Đang tải trang..." message and EziSALE POS subtitle', () => {
    render(<PageLoadingFallback />);

    expect(screen.getByText('Đang tải trang...')).toBeInTheDocument();
    expect(screen.getByText('Hệ thống bán hàng EziSALE POS')).toBeInTheDocument();
    expect(screen.getByTestId('page-loading-fallback')).toBeInTheDocument();
  });

  it('2. Renders EziSALE logo by default with squircle and brand styling', () => {
    const { container } = render(<PageLoadingFallback />);

    const logo = screen.getByTestId('ezisale-logo');
    expect(logo).toBeInTheDocument();
    expect(logo).toHaveAttribute('aria-label', 'EziSALE Logo');

    // Brand Royal Blue #1F4FE0 house shape exists inside logo
    expect(container.querySelector('path[fill="#1F4FE0"]')).toBeInTheDocument();
  });

  it('3. Renders modern Apple-style SVG activity spinner ring with #007AFF and animate-spin', () => {
    const { container } = render(<PageLoadingFallback />);

    const spinnerSvg = container.querySelector('svg.animate-spin');
    expect(spinnerSvg).toBeInTheDocument();
    expect(spinnerSvg).toHaveClass('text-[#007AFF]');

    // Contains background circular track with strokeOpacity 0.15
    const circle = spinnerSvg?.querySelector('circle');
    expect(circle).toBeInTheDocument();
    expect(circle).toHaveAttribute('stroke-opacity', '0.15');

    // Contains rounded cap arc path
    const arcPath = spinnerSvg?.querySelector('path');
    expect(arcPath).toBeInTheDocument();
    expect(arcPath).toHaveAttribute('stroke-linecap', 'round');
  });

  it('4. Uses POS Apple iOS #F2F2F7 background and elevated card in fullScreen mode', () => {
    render(<PageLoadingFallback fullScreen={true} />);

    const fallbackRoot = screen.getByTestId('page-loading-fallback');
    expect(fallbackRoot).toHaveClass('bg-[#F2F2F7]');
    expect(fallbackRoot).toHaveClass('h-screen');
    expect(fallbackRoot).toHaveAttribute('role', 'status');
    expect(fallbackRoot).toHaveAttribute('aria-live', 'polite');
  });

  it('5. Allows customizing message and submessage for specialized loading contexts', () => {
    render(
      <PageLoadingFallback
        message="Đang đồng bộ dữ liệu..."
        submessage="Vui lòng không tắt trình duyệt"
      />
    );

    expect(screen.getByText('Đang đồng bộ dữ liệu...')).toBeInTheDocument();
    expect(screen.getByText('Vui lòng không tắt trình duyệt')).toBeInTheDocument();
  });

  it('6. Supports showLogo=false for compact or minimal loading views', () => {
    render(<PageLoadingFallback showLogo={false} />);

    expect(screen.queryByTestId('ezisale-logo')).not.toBeInTheDocument();
    expect(screen.getByText('Đang tải trang...')).toBeInTheDocument();
  });

  it('7. Supports embedded mode (fullScreen=false)', () => {
    render(<PageLoadingFallback fullScreen={false} />);

    const fallbackRoot = screen.getByTestId('page-loading-fallback');
    expect(fallbackRoot).not.toHaveClass('h-screen');
    expect(fallbackRoot).toHaveClass('min-h-[220px]');
  });
});
