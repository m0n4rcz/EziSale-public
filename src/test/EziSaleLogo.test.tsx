import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { EziSaleLogo } from '../components/common/EziSaleLogo';

describe('EziSaleLogo Component Unit Tests', () => {
  it('1. Renders inline SVG element with correct default size and viewBox', () => {
    render(<EziSaleLogo />);

    const logo = screen.getByTestId('ezisale-logo');
    expect(logo).toBeInTheDocument();
    expect(logo).toHaveAttribute('aria-label', 'EziSALE Logo');
    expect(logo).toHaveStyle({ width: '32px', height: '32px' });

    const svg = logo.querySelector('svg');
    expect(svg).toBeInTheDocument();
    expect(svg?.tagName.toLowerCase()).toBe('svg');
    expect(svg).toHaveAttribute('viewBox', '0 0 512 512');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
  });

  it('2. Renders custom size and className when provided', () => {
    render(<EziSaleLogo size={48} className="custom-logo-class" />);

    const logo = screen.getByTestId('ezisale-logo');
    expect(logo).toHaveStyle({ width: '48px', height: '48px' });
    expect(logo).toHaveClass('custom-logo-class');
  });

  it('3. Renders the official house silhouette, tag hole, and bricks with iconic orange brick', () => {
    const { container } = render(<EziSaleLogo />);

    // House silhouette path with Royal Blue #1F4FE0
    const housePath = container.querySelector('path[fill="#1F4FE0"]');
    expect(housePath).toBeInTheDocument();

    // Circular tag hole
    const tagHole = container.querySelector('circle[fill="#FFFFFF"]');
    expect(tagHole).toBeInTheDocument();
    expect(tagHole).toHaveAttribute('cx', '256');
    expect(tagHole).toHaveAttribute('cy', '150');

    // Bricks: Row 1 (2 white), Row 2 (3 white), Row 3 (1 white, 1 orange #FF9F1C)
    const orangeBrick = container.querySelector('rect[fill="#FF9F1C"]');
    expect(orangeBrick).toBeInTheDocument();

    const whiteBricks = container.querySelectorAll('rect[fill="#FFFFFF"]');
    // 1 container background squircle + 6 white bricks = 7
    expect(whiteBricks.length).toBe(7);
  });

  it('4. Supports variant="mark" without outer squircle container', () => {
    const { container } = render(<EziSaleLogo variant="mark" />);

    // House path exists
    expect(container.querySelector('path[fill="#1F4FE0"]')).toBeInTheDocument();
    // Orange brick exists
    expect(container.querySelector('rect[fill="#FF9F1C"]')).toBeInTheDocument();

    // Only 6 white bricks, no outer squircle rect
    const whiteBricks = container.querySelectorAll('rect[fill="#FFFFFF"]');
    expect(whiteBricks.length).toBe(6);
  });
});
