import { describe, it, expect } from 'vitest';
import { buildSalesInvoicePayload, buildReturnInvoicePayload } from '../lib/printEngine/payloadBuilders';
import { renderSalesInvoiceHtml } from '../lib/printEngine/renderers/salesInvoiceRenderer';
import { DEFAULT_SALES_INVOICE_TEMPLATE } from '../lib/printEngine/templates/salesInvoiceTemplate';
import type { PosDocumentState, Customer } from '../types/sales';

describe('Audit: Debt, Print Engine and Document Lifecycle', () => {
  const mockCustomerWithDebt: Customer = {
    id: 'cust-1',
    code: 'KH001',
    name: 'Nguyễn Văn A',
    phone: '0901234567',
    address: '123 Phố Huế, Hà Nội',
    debt: 5000000,
    credit: 0,
    creator: 'admin',
    createdAt: '2026-01-01T00:00:00Z'
  };

  describe('Bug 1: Chống rò rỉ công nợ hiện tại vào Phiếu trả hàng lịch sử', () => {
    it('phiếu trả hàng đã hoàn thành (completed) không có snapshot nợ cũ phải trả về 0, KHÔNG lấy nợ hiện tại của khách', () => {
      const historicalReturnDoc: PosDocumentState = {
        id: 'ret-100',
        code: 'TH000100',
        kind: 'return',
        status: 'completed',
        customer: mockCustomerWithDebt,
        discount: 0,
        fee: 0,
        paidAmount: 0,
        paymentMethod: 'cash',
        items: [
          {
            index: 1,
            code: 'SP001',
            id: 'line-1',
            productId: 'p-1',
            name: 'Gạch Men 60x60',
            quantity: 2,
            price: 150000,
            basePrice: 150000,
            unit: 'Thùng',
            total: 300000,
            lineKind: 'return'
          }
        ],
        // No snapshot fields preserved
        previousDebt: undefined,
        previousBalance: undefined,
        previousNetBalance: undefined
      };

      const payload = buildReturnInvoicePayload(historicalReturnDoc, mockCustomerWithDebt);
      // Nợ cũ phải là 0, không được rò rỉ 5.000.000 của khách vào chứng từ lịch sử
      expect(payload.summary.previousBalance).toBe(0);
      expect(payload.summary.previousDebt).toBe(0);
    });

    it('phiếu trả hàng nháp (draft) ĐƯỢC PHÉP lấy nợ hiện tại của khách làm nợ trước giao dịch', () => {
      const draftReturnDoc: PosDocumentState = {
        id: 'ret-draft',
        code: 'TH_DRAFT',
        kind: 'return',
        status: 'draft',
        customer: mockCustomerWithDebt,
        discount: 0,
        fee: 0,
        paidAmount: 0,
        paymentMethod: 'cash',
        items: [
          {
            index: 1,
            code: 'SP001',
            id: 'line-1',
            productId: 'p-1',
            name: 'Gạch Men 60x60',
            quantity: 1,
            price: 150000,
            basePrice: 150000,
            unit: 'Thùng',
            total: 150000,
            lineKind: 'return'
          }
        ]
      };

      const payload = buildReturnInvoicePayload(draftReturnDoc, mockCustomerWithDebt);
      expect(payload.summary.previousBalance).toBe(5000000);
    });
  });

  describe('Bug 2: Hiển thị tiền cọc orderDepositAmount trên Mẫu in Hóa đơn bán lẻ', () => {
    it('hóa đơn chuyển từ đơn đặt hàng có tiền cọc phải hiển thị dòng Trừ tiền cọc và tính đúng nợ còn lại', () => {
      const invoiceFromOrder: PosDocumentState = {
        id: 'inv-from-order',
        code: 'HD000500',
        kind: 'sales',
        status: 'completed',
        customer: {
          id: 'cust-2',
          code: 'KH002',
          name: 'Trần Thị B',
          phone: '0988776655',
          address: '456 Lê Lợi, TP.HCM',
          debt: 0,
          credit: 0,
          creator: 'admin',
          createdAt: '2026-01-01T00:00:00Z'
        },
        items: [
          {
            index: 1,
            code: 'SP002',
            id: 'item-1',
            productId: 'prod-1',
            name: 'Sơn nội thất cao cấp',
            quantity: 10,
            price: 200000,
            basePrice: 200000,
            unit: 'Thùng',
            total: 2000000
          }
        ],
        discount: 0,
        fee: 0,
        paymentMethod: 'cash',
        orderDepositAmount: 500000, // Đã đặt cọc 500k
        paidAmount: 1500000,        // Thanh toán nốt 1.500k khi nhận hàng
        previousDebt: 0,
        previousBalance: 0,
        netBalanceAfter: 0,
        debtAfter: 0
      };

      const payload = buildSalesInvoicePayload(invoiceFromOrder);
      expect(payload.summary.grandTotal).toBe(2000000);
      expect(payload.summary.orderDepositAmount).toBe(500000);
      expect(payload.summary.paidAmount).toBe(1500000);
      expect(payload.summary.remainingBalance).toBe(0);

      // Render HTML và kiểm tra dòng "Trừ tiền cọc:"
      const html = renderSalesInvoiceHtml(DEFAULT_SALES_INVOICE_TEMPLATE, payload);
      expect(html).toContain('Trừ tiền cọc:');
      expect(html).toContain('500.000');
    });

    it('hóa đơn có tiền cọc nhưng khách chưa trả nốt số còn lại, nợ sau phải đúng bằng Tổng tiền - Cọc', () => {
      const invoiceWithPartialDeposit: PosDocumentState = {
        id: 'inv-partial-dep',
        code: 'HD000501',
        kind: 'sales',
        status: 'completed',
        customer: {
          id: 'cust-2',
          code: 'KH002',
          name: 'Trần Thị B',
          phone: '0988776655',
          address: '456 Lê Lợi, TP.HCM',
          debt: 1500000,
          credit: 0,
          creator: 'admin',
          createdAt: '2026-01-01T00:00:00Z'
        },
        items: [
          {
            index: 1,
            code: 'SP002',
            id: 'item-1',
            productId: 'prod-1',
            name: 'Sơn nội thất cao cấp',
            quantity: 10,
            price: 200000,
            basePrice: 200000,
            unit: 'Thùng',
            total: 2000000
          }
        ],
        discount: 0,
        fee: 0,
        paymentMethod: 'cash',
        orderDepositAmount: 500000, // Đã cọc 500k
        paidAmount: 0,              // Chưa trả thêm tiền mặt
        previousDebt: 0,
        previousBalance: 0,
        netBalanceAfter: 1500000,
        debtAfter: 1500000
      };

      const payload = buildSalesInvoicePayload(invoiceWithPartialDeposit);
      // Ending balance phải giữ đúng 1.500.000, không bị công thức cũ đè thành 2.000.000
      expect(payload.summary.remainingBalance).toBe(1500000);

      const html = renderSalesInvoiceHtml(DEFAULT_SALES_INVOICE_TEMPLATE, payload);
      expect(html).toContain('Trừ tiền cọc:');
      expect(html).toContain('500.000');
      expect(html).toContain('Còn nợ:');
      expect(html).toContain('1.500.000');
    });
  });
});
