import React from 'react';
import { EziSaleLogo } from './EziSaleLogo';

export type PageLoadingFallbackProps = {
  /**
   * Main status text (default: 'Đang tải trang...')
   */
  message?: string;
  /**
   * Subtitle / brand description (default: 'Hệ thống bán hàng EziSALE POS')
   */
  submessage?: string;
  /**
   * Whether to display the official EziSALE brand logo
   */
  showLogo?: boolean;
  /**
   * Whether the container occupies full screen (h-screen w-full)
   */
  fullScreen?: boolean;
  /**
   * Additional className for the wrapper container
   */
  className?: string;
  /**
   * Additional className for the floating card
   */
  cardClassName?: string;
  /**
   * Test identifier for automation / regression tests
   */
  'data-testid'?: string;
};

/**
 * Modern iOS / iPadOS 18-styled loading fallback component for EziSALE POS.
 * Replaces legacy generic spinner with brand-aligned Apple aesthetics,
 * smooth SVG activity indicator ring, elevated card, and Lexend typography.
 */
export const PageLoadingFallback: React.FC<PageLoadingFallbackProps> = ({
  message = 'Đang tải trang...',
  submessage = 'Hệ thống bán hàng EziSALE POS',
  showLogo = true,
  fullScreen = true,
  className = '',
  cardClassName = '',
  'data-testid': testId = 'page-loading-fallback'
}) => {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={message}
      data-testid={testId}
      className={`flex w-full items-center justify-center font-sans select-none antialiased ${
        fullScreen ? 'h-screen min-h-screen bg-[#F2F2F7]' : 'h-full min-h-[220px] py-8'
      } ${className}`}
    >
      {/* Elevated iOS / iPadOS Material Card */}
      <div
        className={`relative flex flex-col items-center justify-center bg-white/95 backdrop-blur-xl border border-black/[0.06] rounded-[24px] shadow-[0_12px_40px_-8px_rgba(0,0,0,0.08),0_2px_6px_rgba(0,0,0,0.02)] px-8 py-7 min-w-[260px] max-w-xs transition-all ${cardClassName}`}
      >
        {/* Brand Logo with squircle & subtle brand shadow */}
        {showLogo && (
          <div className="mb-3.5 shrink-0">
            <EziSaleLogo size={44} className="rounded-[13px] shadow-md shadow-blue-500/15" />
          </div>
        )}

        {/* Modern iOS Activity Spinner Ring ("thanh xoay") in Apple Blue #007AFF */}
        <div className="relative flex items-center justify-center w-8 h-8 mb-2.5 shrink-0">
          <svg
            className="w-8 h-8 animate-spin text-[#007AFF]"
            viewBox="0 0 32 32"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            {/* Subtle background track */}
            <circle
              cx="16"
              cy="16"
              r="13"
              stroke="currentColor"
              strokeWidth="3"
              strokeOpacity="0.15"
            />
            {/* Smooth rounded spinning indicator arc */}
            <path
              d="M16 3 A 13 13 0 0 1 29 16"
              stroke="currentColor"
              strokeWidth="3"
              strokeLinecap="round"
            />
          </svg>
        </div>

        {/* Text information */}
        <div className="flex flex-col items-center gap-1 text-center">
          <span className="text-[14.5px] font-semibold text-[#1C1C1E] tracking-tight">
            {message}
          </span>
          {submessage && (
            <span className="text-[12px] text-[#8E8E93] font-normal leading-tight">
              {submessage}
            </span>
          )}
        </div>

        {/* Tactile progress shimmer indicator */}
        <div className="w-24 h-1 bg-black/[0.05] rounded-full overflow-hidden mt-3">
          <div className="w-full h-full bg-gradient-to-r from-transparent via-[#007AFF]/60 to-transparent animate-pulse" />
        </div>
      </div>
    </div>
  );
};
