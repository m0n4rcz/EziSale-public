import React from 'react';

export type EziSaleLogoVariant = 'app-icon' | 'mark';

export type EziSaleLogoProps = {
  className?: string;
  size?: number;
  variant?: EziSaleLogoVariant;
  'data-testid'?: string;
};

export const EziSaleLogo: React.FC<EziSaleLogoProps> = ({
  className = '',
  size = 32,
  variant = 'app-icon',
  'data-testid': testId = 'ezisale-logo'
}) => {
  const isMarkOnly = variant === 'mark';

  return (
    <div
      data-testid={testId}
      className={`relative flex items-center justify-center shrink-0 select-none ${className}`}
      style={{
        width: size,
        height: size
      }}
      aria-label="EziSALE Logo"
    >
      <svg
        viewBox="0 0 512 512"
        width="100%"
        height="100%"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-full block"
        aria-hidden="true"
      >
        {!isMarkOnly && (
          <>
            {/* App Icon Squircle Container with continuous curvature */}
            <rect x="20" y="20" width="472" height="472" rx="112" ry="112" fill="#FFFFFF" />
            <rect x="21" y="21" width="470" height="470" rx="111" ry="111" fill="none" stroke="rgba(15,27,61,0.08)" strokeWidth="2" />
          </>
        )}

        {/* House / Price Tag Icon with Bricks */}
        <g transform={!isMarkOnly ? 'matrix(0.82 0 0 0.82 46 54)' : undefined}>
          {/* House body in Royal Blue #1F4FE0 */}
          <path
            d="M 244 65
               C 251 58 261 58 268 65
               L 431 213
               C 436 218 438 223 438 230
               L 438 416
               C 438 438 420 456 398 456
               L 114 456
               C 92 456 74 438 74 416
               L 74 230
               C 74 223 76 218 81 213
               Z"
            fill="#1F4FE0"
          />

          {/* Tag Hole (White circle at top under roof) */}
          <circle cx="256" cy="150" r="23" fill="#FFFFFF" />

          {/* Bricks (3 Rows with Mortar) */}
          {/* Row 1: Two wide white bricks */}
          <rect x="120" y="236" width="127" height="42" rx="10" ry="10" fill="#FFFFFF" />
          <rect x="265" y="236" width="127" height="42" rx="10" ry="10" fill="#FFFFFF" />

          {/* Row 2: Half brick, Full brick, Half brick */}
          <rect x="120" y="296" width="55" height="42" rx="10" ry="10" fill="#FFFFFF" />
          <rect x="193" y="296" width="126" height="42" rx="10" ry="10" fill="#FFFFFF" />
          <rect x="337" y="296" width="55" height="42" rx="10" ry="10" fill="#FFFFFF" />

          {/* Row 3: One white brick, One ORANGE brick #FF9F1C */}
          <rect x="120" y="356" width="127" height="42" rx="10" ry="10" fill="#FFFFFF" />
          <rect x="265" y="356" width="127" height="42" rx="10" ry="10" fill="#FF9F1C" />
        </g>
      </svg>
    </div>
  );
};
