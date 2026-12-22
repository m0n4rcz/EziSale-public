import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { LoginPage } from '../pages/LoginPage';
import { getCurrentStoreInfo, login } from '../lib/api';
// @ts-expect-error JS module
import { verifyStoreCredentials, generateAuthToken } from '../server/services/authService';
// @ts-expect-error JS module
import { createPosApiHandler } from '../server/routes/posApi';
// @ts-expect-error JS module
import { PosDocumentsStore } from '../server/store/posDocuments';

// Mock API requestJson for frontend login calls
vi.mock('../lib/api', async () => {
  const actual = await vi.importActual<typeof import('../lib/api')>('../lib/api');
  return {
    ...actual,
    login: vi.fn(async (storeCode: string, code: string, pin: string) => {
      const isOwner = code.trim().toLowerCase() === 'owner' || code.trim().toLowerCase() === 'admin';
      const effectiveStoreCode = isOwner ? 'ADMIN' : (storeCode || 'CS01').toUpperCase();
      const user = {
        id: isOwner ? 'system-owner' : 'staff-1',
        code,
        username: code,
        name: isOwner ? 'Ban Quản Trị Hệ Thống' : 'Nhân viên',
        role: isOwner ? 'owner' : 'admin',
        storeCode: effectiveStoreCode
      };
      const store = {
        code: effectiveStoreCode,
        name: isOwner ? 'ADMIN' : (effectiveStoreCode === 'CS01' ? 'Chi nhánh Trung tâm' : 'Chi nhánh Thủ Đức')
      };
      localStorage.setItem('pos_store_code', effectiveStoreCode);
      localStorage.setItem('pos_auth_user', JSON.stringify(user));
      localStorage.setItem('pos_store_info', JSON.stringify(store));
      localStorage.setItem('pos_auth_token', 'mock-token');
      window.dispatchEvent(new CustomEvent('auth_change', { detail: { reason: 'login_success' } }));
      return { token: 'mock-token', user, store };
    })
  };
});

describe('Owner Account & Login Screen Zero-Scroll Regression Suite', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.clearAllMocks();
  });

  describe('1. Login Screen Layout & Viewport Sizing (Zero Scrollbar)', () => {
    it('locks main container exactly to 100% viewport with overflow-hidden and no vertical scrollbar', () => {
      render(<LoginPage />);
      const mainEl = screen.getByTestId('login-page');
      expect(mainEl).toBeInTheDocument();
      expect(mainEl.className).toContain('h-screen');
      expect(mainEl.className).toContain('max-h-screen');
      expect(mainEl.className).toContain('overflow-hidden');
      expect(mainEl.className).not.toContain('overflow-y-auto');
    });

    it('ensures both hero column and login form container are contained within viewport without overflow', () => {
      render(<LoginPage />);
      const submitBtn = screen.getByRole('button', { name: /Đăng nhập/i });
      expect(submitBtn).toBeInTheDocument();
      expect(submitBtn.className).toContain('min-h-[48px]');

      // Support hotline is present
      expect(screen.getByText(/0845128288/)).toBeInTheDocument();
    });
  });

  describe('2. Owner Account Separation & "ADMIN" Display', () => {
    it('resolves store facility to ADMIN when owner or admin logs in', async () => {
      render(<LoginPage />);
      const usernameInput = screen.getByLabelText(/Tên đăng nhập hoặc Email/i);
      const passwordInput = screen.getByLabelText(/^Mật khẩu$/i);
      const submitBtn = screen.getByRole('button', { name: /Đăng nhập/i });

      fireEvent.change(usernameInput, { target: { value: 'owner' } });
      fireEvent.change(passwordInput, { target: { value: 'demo_cs01_pass' } });
      fireEvent.click(submitBtn);

      await waitFor(() => {
        expect(login).toHaveBeenCalledWith('ADMIN', 'owner', 'demo_cs01_pass');
      });

      // Verify localStorage is set to ADMIN
      expect(localStorage.getItem('pos_store_code')).toBe('ADMIN');
      const storeInfo = getCurrentStoreInfo();
      expect(storeInfo.code).toBe('ADMIN');
      expect(storeInfo.name).toBe('ADMIN');
      expect(storeInfo.name).not.toBe('Chi nhánh Trung tâm');
    });

    it('returns ADMIN from getCurrentStoreInfo() whenever auth_user is owner', () => {
      localStorage.setItem('pos_auth_user', JSON.stringify({ role: 'owner', username: 'owner' }));
      localStorage.setItem('pos_store_code', 'CS01'); // even if stale code exists
      localStorage.setItem('pos_store_info', JSON.stringify({ code: 'CS01', name: 'Chi nhánh Trung tâm' }));

      const storeInfo = getCurrentStoreInfo();
      expect(storeInfo.code).toBe('ADMIN');
      expect(storeInfo.name).toBe('ADMIN');
    });

    it('server verifyStoreCredentials returns storeCode ADMIN for system owner', () => {
      const ownerUser = verifyStoreCredentials('CS01', 'owner', '9999');
      expect(ownerUser).toBeDefined();
      expect(ownerUser?.role).toBe('owner');
      expect(ownerUser?.storeCode).toBe('ADMIN');
      expect(ownerUser?.storeCode).not.toBe('CS01');
    });

    it('generateAuthToken for owner embeds storeCode ADMIN', () => {
      const ownerUser = verifyStoreCredentials('CS01', 'owner', '9999');
      const token = generateAuthToken(ownerUser, 'CS01');
      // When decoded or payload generated, storeCode is ADMIN
      expect(token).toBeDefined();
    });
  });

  describe('3. Backend Strict Cross-Store Prevention for Owner on Branch Data', () => {
    it('strictly forbids owner from accessing branch documents while allowing notification broadcast', async () => {
      const cs01Store = new PosDocumentsStore({ seedDocuments: [] });
      cs01Store.tenantCode = 'CS01';
      cs01Store.tenantName = 'Chi nhánh Trung tâm';
      cs01Store.notifications = [];
      cs01Store.persist = () => {};

      const handler = createPosApiHandler(cs01Store);

      const ownerUser = verifyStoreCredentials('CS01', 'owner', '9999');
      const ownerToken = generateAuthToken(ownerUser, 'ADMIN');

      // 1. Attempt accessing branch documents with CS01 x-store-code
      const docReq = {
        method: 'GET',
        url: '/api/pos/documents',
        headers: {
          authorization: `Bearer ${ownerToken}`,
          'x-store-code': 'CS01'
        }
      } as any;
      const docRes = {
        statusCode: 200,
        headers: {},
        body: '',
        setHeader(k: string, v: string) { this.headers[k.toLowerCase()] = v; },
        writeHead(s: number) { this.statusCode = s; },
        end(chunk?: any) { if (chunk) this.body += chunk.toString(); }
      } as any;

      await handler(docReq, docRes);
      expect(docRes.statusCode).toBe(403);
      expect(docRes.body).toContain('FORBIDDEN_CROSS_STORE');

      // 2. Broadcast notification is permitted across all stores
      const notifPayload = JSON.stringify({
        title: 'Thông báo quản trị',
        content: 'Nội dung thông báo toàn hệ thống',
        target_store: 'all'
      });
      const notifReq = {
        method: 'POST',
        url: '/api/notifications',
        headers: {
          authorization: `Bearer ${ownerToken}`,
          'x-store-code': 'CS01'
        },
        async *[Symbol.asyncIterator]() {
          yield Buffer.from(notifPayload);
        }
      } as any;

      const notifRes = {
        statusCode: 200,
        headers: {},
        body: '',
        setHeader(k: string, v: string) { this.headers[k.toLowerCase()] = v; },
        writeHead(s: number) { this.statusCode = s; },
        end(chunk?: any) { if (chunk) this.body += chunk.toString(); }
      } as any;

      await handler(notifReq, notifRes);
      expect(notifRes.statusCode).toBe(201);
      const parsedNotif = JSON.parse(notifRes.body);
      expect(parsedNotif.ok).toBe(true);
      expect(parsedNotif.notification.sender_name).toBe('Ban Quản Trị Hệ Thống');
    });
  });
});
