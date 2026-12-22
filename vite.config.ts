import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3001',
        changeOrigin: true
      }
    }
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('preload-helper') || id.includes('commonjsHelpers')) {
            return 'vendor-react';
          }
          if (id.includes('node_modules/react-dom') || id.includes('node_modules/react/') || id.includes('node_modules\\react-dom') || id.includes('node_modules\\react\\')) {
            return 'vendor-react';
          }
          if (id.includes('node_modules/react-icons') || id.includes('node_modules\\react-icons')) {
            return 'vendor-icons';
          }
          if (
            id.includes('node_modules/jspdf') ||
            id.includes('node_modules\\jspdf') ||
            id.includes('node_modules/html2canvas') ||
            id.includes('node_modules\\html2canvas')
          ) {
            return 'vendor-pdf';
          }
        }
      }
    }
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/test/setup.ts'
  }
});
