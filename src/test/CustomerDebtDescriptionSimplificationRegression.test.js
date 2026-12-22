import { describe, it, expect } from 'vitest';
import {
  simplifyDebtDescription,
  getDebtEntryKindName
} from '../lib/customerFinancialDisplay';
import {
  simplifyDebtDescription as serverSimplifyDebtDescription
} from '../server/store/posDocuments.js';

describe('Customer Debt Description Simplification Suite', () => {
  it('simplifies technical reversal and adjustment descriptions', () => {
    const rawCases = [
      { input: 'Đảo công nợ trước khi điều chỉnh HD0001', expected: 'Điều chỉnh công nợ' },
      { input: 'Dao cong no tra hang truoc khi dieu chinh TH0001', expected: 'Điều chỉnh trả hàng' },
      { input: 'Dao cong no doi hang truoc khi dieu chinh DH0001', expected: 'Điều chỉnh đổi hàng' },
      { input: 'Khôi phục nợ do điều chỉnh hóa đơn HD_TAM_835', expected: 'Điều chỉnh công nợ' },
      { input: 'Hoàn lại dư có trước khi điều chỉnh HD0002', expected: 'Điều chỉnh dư có' },
      { input: 'Hủy nạp dư có do điều chỉnh hóa đơn HD0003', expected: 'Điều chỉnh dư có' },
      { input: 'Đảo giảm nợ cũ trước khi điều chỉnh HD0004', expected: 'Điều chỉnh công nợ' },
      { input: 'Điều chỉnh đảo HD0005', expected: 'Điều chỉnh công nợ' },
      { input: 'Ghi nhận tiền thu nợ đã hoàn khi điều chỉnh HD0006', expected: 'Điều chỉnh thu nợ' },
      { input: 'Hoàn tiền do điều chỉnh hóa đơn HD0007', expected: 'Hoàn tiền điều chỉnh' },
      { input: 'Hoan tien thu no du sau khi dieu chinh HD0008', expected: 'Hoàn tiền điều chỉnh' },
      { input: 'Điều chỉnh áp dụng HD0009', expected: 'Áp dụng điều chỉnh' }
    ];

    for (const { input, expected } of rawCases) {
      expect(simplifyDebtDescription(input)).toBe(expected);
      expect(serverSimplifyDebtDescription(input)).toBe(expected);
    }
  });

  it('simplifies verbose retail and offset descriptions into clean business terms', () => {
    const cases = [
      { input: 'Cấn trừ tiền thừa vào hóa đơn HD0010', expected: 'Trừ tiền thừa vào hóa đơn' },
      { input: 'Thu nợ từ tiền thừa hóa đơn HD0011', expected: 'Thu nợ từ tiền thừa' },
      { input: 'Nạp dư có / Tiền thanh toán dư', expected: 'Nạp dư có' },
      { input: 'Nạp dư có từ tiền thừa hóa đơn HD0012', expected: 'Nạp dư có' },
      { input: 'Công nợ phát sinh từ hóa đơn bán', expected: 'Bán hàng' },
      { input: 'Phát sinh nợ bán hàng', expected: 'Bán hàng' },
      { input: 'Bán hàng theo hóa đơn', expected: 'Bán hàng' },
      { input: 'Thanh toán ngay trên hóa đơn bán', expected: 'Thanh toán' },
      { input: 'Thanh toán tiền hàng', expected: 'Thanh toán' },
      { input: 'Giảm công nợ từ chứng từ trả hàng', expected: 'Trả hàng' },
      { input: 'Trả hàng (Giảm nợ)', expected: 'Trả hàng' },
      { input: 'Trả hàng (Hoàn tiền)', expected: 'Hoàn tiền trả hàng' },
      { input: 'Công nợ phát sinh từ đổi hàng', expected: 'Đổi hàng' },
      { input: 'Thu nợ khách hàng', expected: 'Thu nợ' },
      { input: 'Thu nợ khách hàng (Tiền mặt)', expected: 'Thu nợ (Tiền mặt)' },
      { input: 'Thu nợ khách hàng (Chuyển khoản VCB)', expected: 'Thu nợ (Chuyển khoản VCB)' },
      { input: 'Hoàn tiền HĐ hủy', expected: 'Hủy hóa đơn' }
    ];

    for (const { input, expected } of cases) {
      expect(simplifyDebtDescription(input)).toBe(expected);
      expect(serverSimplifyDebtDescription(input)).toBe(expected);
    }
  });

  it('preserves genuine customer custom notes without tampering', () => {
    const customNote = 'Khách hẹn thanh toán cuối tháng 10 qua tài khoản Vietcombank';
    expect(simplifyDebtDescription(customNote)).toBe(customNote);
    expect(serverSimplifyDebtDescription(customNote)).toBe(customNote);
  });

  it('determines clean business kind names for customer debt ledger table', () => {
    expect(getDebtEntryKindName({ entryType: 'sales_debt' })).toBe('Bán hàng');
    expect(getDebtEntryKindName({ entryType: 'sales_payment' })).toBe('Thanh toán');
    expect(getDebtEntryKindName({ entryType: 'debt_payment' })).toBe('Thu nợ');
    expect(getDebtEntryKindName({ entryType: 'return_reduction' })).toBe('Trả hàng');
    expect(getDebtEntryKindName({ entryType: 'customer_refund' })).toBe('Hoàn tiền trả hàng');
    expect(getDebtEntryKindName({ entryType: 'sales_payment_refund' })).toBe('Hủy hóa đơn');
    expect(getDebtEntryKindName({ entryType: 'credit_deposit' })).toBe('Nạp dư có');
    expect(getDebtEntryKindName({ entryType: 'credit_offset' })).toBe('Trừ tiền thừa');
    expect(getDebtEntryKindName({ entryType: 'credit_restore' })).toBe('Điều chỉnh dư có');

    // Technical reversals must identify as adjustments, NOT generic returns
    expect(
      getDebtEntryKindName({
        id: 'HD001-revision-1-debt-reversal',
        entryType: 'return_reduction',
        note: 'Đảo công nợ trước khi điều chỉnh HD001'
      })
    ).toBe('Điều chỉnh công nợ');

    expect(
      getDebtEntryKindName({
        id: 'TH001-revision-1-return-reversal',
        entryType: 'return_reduction',
        note: 'Dao cong no tra hang truoc khi dieu chinh TH001'
      })
    ).toBe('Điều chỉnh trả hàng');
  });
});
