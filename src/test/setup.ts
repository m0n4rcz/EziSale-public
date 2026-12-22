import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { beforeEach, afterEach } from 'vitest';
import { __resetMockApi } from '../lib/api';

export const TEST_AUTH_USER = {
  id: 'staff-admin-test',
  code: 'NV001',
  fullName: 'Quản trị viên POS',
  role: 'admin',
  active: true,
  createdAt: '2026-03-01T08:00:00.000Z'
};

export function seedAuthenticatedUser(user: Record<string, unknown> = TEST_AUTH_USER): void {
  if (typeof window === 'undefined') return;
  const payload = JSON.stringify(user);
  sessionStorage.setItem('ezisale_auth_user', payload);
  localStorage.setItem('ezisale_auth_user', payload);
}

export function clearAuthenticatedUser(): void {
  if (typeof window === 'undefined') return;
  sessionStorage.removeItem('ezisale_auth_user');
  localStorage.removeItem('ezisale_auth_user');
}

beforeEach(() => {
  seedAuthenticatedUser();
  if (typeof window !== 'undefined') {
    sessionStorage.clear();
    localStorage.clear();
    window.location.hash = '';
  }
  __resetMockApi();
});

afterEach(() => {
  cleanup();
  clearAuthenticatedUser();
  if (typeof window !== 'undefined') {
    sessionStorage.clear();
    localStorage.clear();
    window.location.hash = '';
  }
});
