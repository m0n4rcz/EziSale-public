import type { Config } from 'tailwindcss';

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          DEFAULT: '#0f766e',
          dark: '#115e59',
          muted: '#f0fdfa'
        }
      },
      spacing: {
        '4.5': '1.125rem',
        '9.5': '2.375rem'
      },
      boxShadow: {
        panel: '0 2px 4px rgba(0,0,0,0.05)',
        floating: '0 20px 50px rgba(15, 23, 42, 0.14)'
      },
      fontFamily: {
        sans: [
          'Lexend',
          '-apple-system',
          'BlinkMacSystemFont',
          '"SF Pro Text"',
          '"SF Pro Display"',
          '"SF Pro"',
          'Inter',
          '"Segoe UI"',
          'Roboto',
          '"Helvetica Neue"',
          'Arial',
          'sans-serif'
        ],
        mono: [
          'ui-monospace',
          'SFMono-Regular',
          'Menlo',
          'Monaco',
          'Consolas',
          'monospace'
        ]
      }
    }
  },
  plugins: []
} satisfies Config;
