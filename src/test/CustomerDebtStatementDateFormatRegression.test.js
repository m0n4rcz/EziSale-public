import { describe, it, expect } from 'vitest';
import {
  parseDateComponents,
  formatVietnameseSignDate,
  buildCustomerDebtStatementPayload
} from '../server/services/printPayloadService.js';

describe('Customer Debt Statement Date Formatting & Signature Regression', () => {
  const testCases = [
    {
      viDate: '11/09/2026',
      isoDate: '2026-09-11',
      expectedDay: 11,
      expectedMonth: 9,
      expectedYear: 2026,
      expectedText: 'Ngày 11 tháng 9 năm 2026'
    },
    {
      viDate: '01/09/2026',
      isoDate: '2026-09-01',
      expectedDay: 1,
      expectedMonth: 9,
      expectedYear: 2026,
      expectedText: 'Ngày 1 tháng 9 năm 2026'
    },
    {
      viDate: '09/11/2026',
      isoDate: '2026-11-09',
      expectedDay: 9,
      expectedMonth: 11,
      expectedYear: 2026,
      expectedText: 'Ngày 9 tháng 11 năm 2026'
    },
    {
      viDate: '31/12/2026',
      isoDate: '2026-12-31',
      expectedDay: 31,
      expectedMonth: 12,
      expectedYear: 2026,
      expectedText: 'Ngày 31 tháng 12 năm 2026'
    },
    {
      viDate: '05/01/2027',
      isoDate: '2027-01-05',
      expectedDay: 5,
      expectedMonth: 1,
      expectedYear: 2027,
      expectedText: 'Ngày 5 tháng 1 năm 2027'
    }
  ];

  describe('parseDateComponents & formatVietnameseSignDate for the 5 specified dates', () => {
    for (const tc of testCases) {
      it(`parses Vietnamese format ${tc.viDate} correctly as day=${tc.expectedDay}, month=${tc.expectedMonth}, year=${tc.expectedYear}`, () => {
        const parts = parseDateComponents(tc.viDate);
        expect(parts.day).toBe(tc.expectedDay);
        expect(parts.month).toBe(tc.expectedMonth);
        expect(parts.year).toBe(tc.expectedYear);

        const text = formatVietnameseSignDate(tc.viDate);
        expect(text).toBe(tc.expectedText);
      });

      it(`parses ISO format ${tc.isoDate} correctly as day=${tc.expectedDay}, month=${tc.expectedMonth}, year=${tc.expectedYear}`, () => {
        const parts = parseDateComponents(tc.isoDate);
        expect(parts.day).toBe(tc.expectedDay);
        expect(parts.month).toBe(tc.expectedMonth);
        expect(parts.year).toBe(tc.expectedYear);

        const text = formatVietnameseSignDate(tc.isoDate);
        expect(text).toBe(tc.expectedText);
      });
    }
  });

  describe('buildCustomerDebtStatementPayload date properties', () => {
    for (const tc of testCases) {
      it(`includes signDateText "${tc.expectedText}" in payload when toDate is ${tc.isoDate}`, () => {
        const statement = {
          customer: { id: 'CUST1', code: 'KH01', name: 'Nguyễn Văn A' },
          fromDate: '2026-01-01',
          toDate: tc.isoDate,
          openingBalance: 1000000,
          closingBalance: 2000000,
          rows: []
        };
        const payload = buildCustomerDebtStatementPayload(statement);
        expect(payload.signDateText).toBe(tc.expectedText);
        expect(payload.signDate).toEqual({
          day: tc.expectedDay,
          month: tc.expectedMonth,
          year: tc.expectedYear
        });
        expect(payload.toDateRaw).toBe(tc.isoDate);
      });

      it(`includes signDateText "${tc.expectedText}" in payload when toDate is ${tc.viDate}`, () => {
        const statement = {
          customer: { id: 'CUST1', code: 'KH01', name: 'Nguyễn Văn A' },
          fromDate: '01/01/2026',
          toDate: tc.viDate,
          openingBalance: 1000000,
          closingBalance: 2000000,
          rows: []
        };
        const payload = buildCustomerDebtStatementPayload(statement);
        expect(payload.signDateText).toBe(tc.expectedText);
        expect(payload.signDate).toEqual({
          day: tc.expectedDay,
          month: tc.expectedMonth,
          year: tc.expectedYear
        });
        expect(payload.toDateRaw).toBe(tc.viDate);
      });
    }
  });
});
