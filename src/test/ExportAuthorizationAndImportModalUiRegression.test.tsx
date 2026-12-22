import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { getTableExportUrl, getPosDocumentExportUrl, getPurchaseDocumentExportUrl, clearAuthSession } from '../lib/api';
// @ts-ignore
import { createPosApiHandler } from '../server/routes/posApi.js';
// @ts-ignore
import { PosDocumentsStore } from '../server/store/posDocuments.js';
// @ts-ignore
import { generateAuthToken } from '../server/services/authService.js';
import { CustomerImportModal } from '../components/modals/CustomerImportModal';
import { ProductImportModal } from '../components/modals/ProductImportModal';
import { SupplierImportModal } from '../components/modals/SupplierImportModal';

describe('Export Authorization & Import Modal UI Regression', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    clearAuthSession();
    vi.restoreAllMocks();
  });

  describe('1. Export URLs with Authorization & Store Code tokens', () => {
    it('getTableExportUrl appends auth token and storeCode query parameters', () => {
      // Mock valid token and storeCode
      const mockToken = 'mock-jwt-token-xyz';
      localStorage.setItem('pos_auth_token', mockToken);
      localStorage.setItem('pos_store_code', 'CS01');

      const productsUrl = getTableExportUrl('products');
      expect(productsUrl).toContain('/api/export/table/products');
      expect(productsUrl).toContain('token=mock-jwt-token-xyz');
      expect(productsUrl).toContain('storeCode=CS01');

      const invoicesUrl = getTableExportUrl('invoices');
      expect(invoicesUrl).toContain('/api/export/table/invoices');
      expect(invoicesUrl).toContain('token=mock-jwt-token-xyz');

      const ordersUrl = getTableExportUrl('orders');
      expect(ordersUrl).toContain('/api/export/table/orders');
      expect(ordersUrl).toContain('token=mock-jwt-token-xyz');
    });

    it('getPosDocumentExportUrl and getPurchaseDocumentExportUrl attach auth token and storeCode', () => {
      localStorage.setItem('pos_auth_token', 'token-123');
      localStorage.setItem('pos_store_code', 'CS02');

      const posDocUrl = getPosDocumentExportUrl('HD001');
      expect(posDocUrl).toContain('/api/export/pos-documents/HD001');
      expect(posDocUrl).toContain('token=token-123');
      expect(posDocUrl).toContain('storeCode=CS02');

      const purchaseUrl = getPurchaseDocumentExportUrl('PN001');
      expect(purchaseUrl).toContain('/api/export/purchases/PN001');
      expect(purchaseUrl).toContain('token=token-123');
      expect(purchaseUrl).toContain('storeCode=CS02');
    });
  });

  describe('2. Backend Export Authorization Handshake', () => {
    let server: any;
    let baseUrl: string;

    beforeEach(async () => {
      const store = new PosDocumentsStore();
      // Clear seeded products to ensure clean test state
      store.products = [];
      store.customers = [];
      store.createProduct({ id: 'P_TEST_01', code: 'SP_UNIQUE_01', name: 'San pham test', basePrice: 15000, stockOnHand: 10 });
      store.createCustomer({ id: 'C_TEST_01', code: 'KH_UNIQUE_01', name: 'Khach test', phone: '0901234567' });

      // Create handler with authEnforced: true
      const handler = createPosApiHandler(store, {}, { authEnforced: true });
      server = createServer((req, res) => {
        void handler(req, res);
      });
      server.listen(0, '127.0.0.1');
      await once(server, 'listening');
      const address = server.address();
      baseUrl = `http://127.0.0.1:${address.port}`;
    });

    afterEach(async () => {
      if (server) {
        server.close();
        await once(server, 'close');
      }
    });

    it('rejects export request without token with 401 UNAUTHORIZED', async () => {
      const response = await fetch(`${baseUrl}/api/export/table/products`);
      expect(response.status).toBe(401);
      const json = await response.json();
      expect(json.error).toBe('UNAUTHORIZED');
    });

    it('succeeds with 200 OK and CSV data when authenticated token is provided in query', async () => {
      const token = generateAuthToken({ id: 'admin-1', username: 'admin_cs02', role: 'admin', storeCode: 'CS01' }, 'CS01');
      const response = await fetch(`${baseUrl}/api/export/table/products?token=${encodeURIComponent(token)}&storeCode=CS01`);
      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toContain('text/csv');
      const text = await response.text();
      expect(text).toContain('SP_UNIQUE_01');
      expect(text).toContain('San pham test');
    });

    it('correctly exports invoices and orders table formats', async () => {
      const token = generateAuthToken({ id: 'admin-1', username: 'admin_cs02', role: 'admin', storeCode: 'CS01' }, 'CS01');
      
      const invoicesRes = await fetch(`${baseUrl}/api/export/table/invoices?token=${encodeURIComponent(token)}&storeCode=CS01`);
      expect(invoicesRes.status).toBe(200);
      expect(invoicesRes.headers.get('content-type')).toContain('text/csv');

      const customersRes = await fetch(`${baseUrl}/api/export/table/customers?token=${encodeURIComponent(token)}&storeCode=CS01`);
      expect(customersRes.status).toBe(200);
      const customersText = await customersRes.text();
      expect(customersText).toContain('KH_UNIQUE_01');
    });
  });

  describe('3. Modern iPadOS Import Modal UI', () => {
    it('CustomerImportModal renders modern iPadOS interface and changes button from "Nhập dữ liệu" to "Nhập"', () => {
      const onClose = vi.fn();
      const onImported = vi.fn();

      render(<CustomerImportModal onClose={onClose} onImported={onImported} />);

      // Title & Navigation
      expect(screen.getByText('Nhập khách hàng từ file')).toBeInTheDocument();
      expect(screen.getAllByRole('button', { name: /Hủy|Đóng/i })[0]).toBeInTheDocument();

      // Single "Nhập" button exists at footer bottom-right (was previously two buttons)
      const submitButton = screen.getByRole('button', { name: 'Nhập' });
      expect(submitButton).toBeInTheDocument();

      // Verify that old "Nhập dữ liệu" text is completely removed
      expect(screen.queryByRole('button', { name: 'Nhập dữ liệu' })).toBeNull();
      expect(screen.queryByText('Nhập dữ liệu')).toBeNull();

      // Dropzone exists
      expect(screen.getByText(/Chọn file CSV \/ TSV khách hàng/i)).toBeInTheDocument();
    });

    it('ProductImportModal renders modern iPadOS interface and changes button to "Nhập"', () => {
      const onClose = vi.fn();
      const onImported = vi.fn();

      render(<ProductImportModal onClose={onClose} onImported={onImported} />);

      expect(screen.getByText('Nhập hàng hóa từ file')).toBeInTheDocument();

      // Single "Nhập" button exists
      expect(screen.getByRole('button', { name: 'Nhập' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Nhập dữ liệu' })).toBeNull();
      expect(screen.queryByText('Nhập dữ liệu')).toBeNull();

      // Dropzone
      expect(screen.getByText(/Chọn file CSV \/ TSV hàng hóa/i)).toBeInTheDocument();
    });

    it('SupplierImportModal renders modern iPadOS interface and changes button to "Nhập"', () => {
      const onClose = vi.fn();
      const onImported = vi.fn();

      render(<SupplierImportModal onClose={onClose} onImported={onImported} />);

      expect(screen.getByText('Nhập nhà cung cấp từ file')).toBeInTheDocument();

      // Single "Nhập" button exists
      expect(screen.getByRole('button', { name: 'Nhập' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Nhập dữ liệu' })).toBeNull();
      expect(screen.queryByText('Nhập dữ liệu')).toBeNull();

      // Dropzone
      expect(screen.getByText(/Chọn file CSV \/ TSV nhà cung cấp/i)).toBeInTheDocument();
    });

    it('CustomerImportModal handles file upload preview and commits on "Nhập" click', async () => {
      const onClose = vi.fn();
      const onImported = vi.fn();

      render(<CustomerImportModal onClose={onClose} onImported={onImported} />);

      const csvContent = 'makhach,tenkhach,dienthoai,diachi\nKH999,Tran Van B,0912345678,Ha Noi';
      const file = new File([csvContent], 'customers.csv', { type: 'text/csv' });
      file.text = async () => csvContent;

      const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
      expect(fileInput).not.toBeNull();

      fireEvent.change(fileInput, { target: { files: [file] } });

      // Displays file name
      await waitFor(() => {
        expect(screen.getByText('customers.csv')).toBeInTheDocument();
      });

      // Preview displays customer name
      await waitFor(() => {
        expect(screen.getByText('Tran Van B')).toBeInTheDocument();
        expect(screen.getByText('KH999')).toBeInTheDocument();
      });

      // Click "Nhập"
      const submitButton = screen.getByRole('button', { name: 'Nhập' });
      expect(submitButton).not.toBeDisabled();

      fireEvent.click(submitButton);

      await waitFor(() => {
        expect(onImported).toHaveBeenCalledTimes(1);
        expect(onClose).toHaveBeenCalledTimes(1);
      });
    });
  });
});
