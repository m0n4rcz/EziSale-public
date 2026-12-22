import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { CustomerDebtStatementModal } from '../components/modals/CustomerDebtStatementModal';
import { PosDocumentsStore } from '../server/store/posDocuments.js';
import { buildPosPrintPayload } from '../server/services/printPayloadService.js';
import * as apiModule from '../lib/api';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

describe('Customer Debt Statement & Print UI E2E Regression Verification', () => {
  let store;
  let tempDir;
  let customer;
  let product;
  let docs09;
  let docs10;
  let hd11;
  let hd00;
  let cancelledHd3;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'ezisale-ui-e2e-'));
    const runtimeFilePath = join(tempDir, 'test-ui.sqlite');
    store = new PosDocumentsStore({ runtimeFilePath });

    // Thiết lập dữ liệu test chuẩn 4 bước
    customer = store.createCustomer({ name: 'Khách Hàng Test Giao Diện', phone: '0988776655' });
    product = store.createProduct({
      code: 'SP-UI',
      name: 'Sản phẩm UI Test',
      unit: 'cái',
      basePrice: 100000,
      stockOnHand: 1000
    });

    // Bước 1: 5 hóa đơn ngày 09/10 (100k) và 5 hóa đơn ngày 10/10 (200k)
    docs09 = [];
    for (let i = 1; i <= 5; i += 1) {
      const draft = store.createDocument({
        kind: 'sales',
        customer,
        invoiceDate: '2026-10-09',
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 1, price: 100000, total: 100000 }],
        paidAmount: 0
      });
      docs09.push(store.completeDocument(draft.id));
    }

    docs10 = [];
    for (let i = 1; i <= 5; i += 1) {
      const draft = store.createDocument({
        kind: 'sales',
        customer,
        invoiceDate: '2026-10-10',
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 2, price: 100000, total: 200000 }],
        paidAmount: 0
      });
      docs10.push(store.completeDocument(draft.id));
    }

    // Bước 2: Thêm 1 HĐ ngày 09/10 (HD11: 150k)
    const draft11 = store.createDocument({
      kind: 'sales',
      customer,
      invoiceDate: '2026-10-09',
      items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 1.5, price: 100000, total: 150000 }],
      paidAmount: 0
    });
    hd11 = store.completeDocument(draft11.id);

    // Bước 3: Thêm 1 HĐ ngày 08/10 (HD00: 300k)
    const draft00 = store.createDocument({
      kind: 'sales',
      customer,
      invoiceDate: '2026-10-08',
      items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 3, price: 100000, total: 300000 }],
      paidAmount: 0
    });
    hd00 = store.completeDocument(draft00.id);

    // Bước 4: Hủy HD3 ngày 09/10 (docs09[2]: 100k)
    cancelledHd3 = docs09[2];
    store.cancelPosDocument(cancelledHd3.id);

    return () => {
      try {
        rmSync(tempDir, { recursive: true, force: true });
      } catch {}
    };
  });

  it('1. Verifies UI Print Payload on invoices reflects chronological balances correctly', () => {
    // HD00 (08/10, 300k): nợ cũ 0đ, còn nợ 300k
    const printHd00 = buildPosPrintPayload(store.getPrintablePosDocumentById(hd00.id));
    expect(printHd00.summary.previousBalance).toBe(0);
    expect(printHd00.summary.remainingBalance).toBe(300000);

    // HD4 (09/10, 100k, sau HD3 đã hủy): nợ cũ 500k, còn nợ 600k (không còn bị tính HD3!)
    const printHd4 = buildPosPrintPayload(store.getPrintablePosDocumentById(docs09[3].id));
    expect(printHd4.summary.previousBalance).toBe(500000);
    expect(printHd4.summary.remainingBalance).toBe(600000);

    // HD11 (09/10, 150k): nợ cũ 700k, còn nợ 850k
    const printHd11 = buildPosPrintPayload(store.getPrintablePosDocumentById(hd11.id));
    expect(printHd11.summary.previousBalance).toBe(700000);
    expect(printHd11.summary.remainingBalance).toBe(850000);

    // HD10 (10/10, 200k, hóa đơn cuối cùng): nợ cũ 1.650.000đ, còn nợ 1.850.000đ (đúng tổng nợ!)
    const printHd10 = buildPosPrintPayload(store.getPrintablePosDocumentById(docs10[4].id));
    expect(printHd10.summary.previousBalance).toBe(1650000);
    expect(printHd10.summary.remainingBalance).toBe(1850000);

    // Hóa đơn đã hủy HD3 khi mở lại: status = cancelled, không làm nhảy nợ bất thường
    const openedHd3 = store.getPosDocumentById(cancelledHd3.id);
    expect(openedHd3.status).toBe('cancelled');
    expect(openedHd3.debtAfter).toBe(openedHd3.previousDebt);
  });

  it('2. Verifies CustomerDebtStatementModal UI renders accurate table rows, uninterrupted balance, and matched footer', async () => {
    // Lấy dữ liệu bảng kê từ store thực tế
    const statement = store.getCustomerDebtStatement({ customerId: customer.id });
    expect(statement).toBeTruthy();

    // Mock API fetchCustomerDebtStatement trả về dữ liệu statement từ store
    const fetchSpy = vi.spyOn(apiModule, 'fetchCustomerDebtStatement').mockResolvedValue(statement);

    render(
      <CustomerDebtStatementModal
        customerId={customer.id}
        customerName={customer.name}
        customers={[customer]}
        onClose={vi.fn()}
      />
    );

    // Đợi modal tải xong dữ liệu
    await waitFor(() => {
      expect(screen.getByText(/Bảng kê chi tiết công nợ/i)).toBeInTheDocument();
    });

    // 1. Kiểm tra hóa đơn đã hủy HD3 không hiển thị trong bảng kê
    expect(screen.queryByText(cancelledHd3.code)).toBeNull();

    // 2. Kiểm tra các hóa đơn hợp lệ hiển thị đầy đủ
    expect(screen.getAllByText(hd00.code).length).toBeGreaterThan(0);
    expect(screen.getAllByText(docs09[0].code).length).toBeGreaterThan(0);
    expect(screen.getAllByText(docs09[1].code).length).toBeGreaterThan(0);
    expect(screen.getAllByText(docs09[3].code).length).toBeGreaterThan(0); // HD4
    expect(screen.getAllByText(docs09[4].code).length).toBeGreaterThan(0); // HD5
    expect(screen.getAllByText(hd11.code).length).toBeGreaterThan(0);
    expect(screen.getAllByText(docs10[4].code).length).toBeGreaterThan(0); // HD10

    // 3. Kiểm tra số dư cuối kỳ và tổng nợ khách hàng trên UI
    // Số dư cuối kỳ hiển thị 1.850.000đ (khớp đúng 1.850.000đ)
    const closingBalanceTexts = screen.getAllByText(/1\.850\.000/);
    expect(closingBalanceTexts.length).toBeGreaterThan(0);

    // 4. Kiểm tra tổng phát sinh tăng trên UI:
    // HD00 (300k) + HD1,2,4,5 (400k) + HD11 (150k) + HD6..10 (1.000k) = 1.850.000đ
    const totalIncreaseTexts = screen.getAllByText(/1\.850\.000/);
    expect(totalIncreaseTexts.length).toBeGreaterThan(0);

    fetchSpy.mockRestore();
  });
});
