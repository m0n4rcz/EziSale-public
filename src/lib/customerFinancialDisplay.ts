import type { Customer, CustomerLedger } from '../types/sales';

export type CustomerFinancialDisplay = {
  receivableDebt: number;
  availableCredit: number;
  netBalance: number;
};

function nonNegative(value: number | undefined): number {
  return Math.max(0, Number.isFinite(value) ? Number(value) : 0);
}

export function getCustomerFinancialDisplay(
  customer: Customer,
  ledger?: CustomerLedger
): CustomerFinancialDisplay {
  const receivableDebt = nonNegative(
    ledger?.debtSummary?.receivableDebt ?? ledger?.summary.outstandingDebt ?? customer.debt
  );
  const availableCredit = nonNegative(
    ledger?.debtSummary?.availableCredit ?? customer.credit
  );
  const suppliedNetBalance = ledger?.debtSummary?.netBalance ?? customer.netBalance;

  return {
    receivableDebt,
    availableCredit,
    netBalance: Number.isFinite(suppliedNetBalance)
      ? Number(suppliedNetBalance)
      : receivableDebt - availableCredit
  };
}

/**
 * Làm đơn giản các mô tả/ghi chú công nợ kỹ thuật (như "Đảo công nợ trước khi điều chỉnh...", "Khôi phục nợ...")
 * thành ngôn ngữ kinh doanh ngắn gọn, dễ hiểu cho người dùng và khách hàng.
 */
export function simplifyDebtDescription(desc: string | null | undefined, fallback = ''): string {
  if (!desc || typeof desc !== 'string') return fallback;
  const trimmed = desc.trim();
  const lower = trimmed.toLowerCase();

  // 1. Nhóm điều chỉnh / đảo công nợ kỹ thuật (ưu tiên các trường hợp cụ thể trước)
  if (
    lower.includes('dao hoan tien') ||
    lower.includes('dao cong no tra hang') ||
    ((lower.includes('đảo') || lower.includes('dao ') || lower.includes('điều chỉnh')) &&
      (lower.includes('trả hàng') || lower.includes('tra hang')))
  ) {
    return 'Điều chỉnh trả hàng';
  }
  if (
    lower.includes('dao thu tien') ||
    lower.includes('dao cong no doi hang') ||
    ((lower.includes('đảo') || lower.includes('dao ') || lower.includes('điều chỉnh')) &&
      (lower.includes('đổi hàng') || lower.includes('doi hang')))
  ) {
    return 'Điều chỉnh đổi hàng';
  }
  if (
    lower.startsWith('đảo') ||
    lower.startsWith('dao ') ||
    lower.includes('đảo công nợ') ||
    lower.includes('dao cong no') ||
    lower.includes('đảo nợ') ||
    lower.includes('dao no') ||
    lower.includes('đảo giảm nợ') ||
    lower.includes('điều chỉnh đảo') ||
    lower.includes('dao giao dich')
  ) {
    return 'Điều chỉnh công nợ';
  }
  if (lower.includes('khôi phục nợ') || lower.includes('khoi phuc no')) {
    return 'Điều chỉnh công nợ';
  }
  if (
    lower.includes('hoàn lại dư có') ||
    lower.includes('hủy nạp dư có') ||
    lower.includes('huy nap du co')
  ) {
    return 'Điều chỉnh dư có';
  }
  if (lower.includes('ghi nhận tiền thu nợ đã hoàn')) {
    return 'Điều chỉnh thu nợ';
  }
  if (
    lower.includes('hoàn tiền do điều chỉnh') ||
    lower.includes('hoan tien thu no du') ||
    lower.includes('hoan tien dieu chinh')
  ) {
    return 'Hoàn tiền điều chỉnh';
  }
  if (lower.includes('điều chỉnh áp dụng')) {
    return 'Áp dụng điều chỉnh';
  }

  // 2. Tiền thừa / cấn trừ
  if (lower.includes('cấn trừ tiền thừa') || lower.includes('trừ tiền thừa')) {
    return 'Trừ tiền thừa vào hóa đơn';
  }
  if (lower.includes('thu nợ từ tiền thừa')) {
    return 'Thu nợ từ tiền thừa';
  }
  if (lower.includes('nạp dư có / tiền thanh toán dư') || lower === 'nạp dư có / tiền thanh toán dư') {
    return 'Nạp dư có';
  }
  if (lower.includes('nạp dư có từ tiền thừa')) {
    return 'Nạp dư có';
  }

  // 3. Nghiệp vụ bán lẻ / thanh toán / trả hàng dài dòng
  if (
    lower === 'công nợ phát sinh từ hóa đơn bán' ||
    lower === 'phát sinh nợ bán hàng' ||
    lower === 'bán hàng theo hóa đơn'
  ) {
    return 'Bán hàng';
  }
  if (
    lower === 'thanh toán ngay trên hóa đơn bán' ||
    lower === 'thanh toán tiền hàng'
  ) {
    return 'Thanh toán';
  }
  if (
    lower === 'giảm công nợ từ chứng từ trả hàng' ||
    lower === 'trả hàng (giảm nợ)'
  ) {
    return 'Trả hàng';
  }
  if (lower === 'trả hàng (hoàn tiền)') {
    return 'Hoàn tiền trả hàng';
  }
  if (lower === 'công nợ phát sinh từ đổi hàng') {
    return 'Đổi hàng';
  }
  if (lower === 'thu nợ khách hàng') {
    return 'Thu nợ';
  }
  if (lower.startsWith('thu nợ khách hàng (')) {
    return trimmed.replace(/^thu nợ khách hàng/i, 'Thu nợ');
  }
  if (lower === 'hoàn tiền hđ hủy') {
    return 'Hủy hóa đơn';
  }

  return trimmed;
}

/**
 * Xác định tên loại nghiệp vụ công nợ chuẩn, ngắn gọn cho bảng chi tiết công nợ
 */
export function getDebtEntryKindName(entry: {
  id?: string;
  entryType?: string;
  note?: string;
}): string {
  const id = String(entry.id || '').toLowerCase();
  const note = String(entry.note || '').toLowerCase();

  // Các bút toán điều chỉnh / đảo nợ kỹ thuật
  if (
    id.includes('-reversal') ||
    id.includes('-adjustment') ||
    id.includes('-revision-') ||
    id.includes('-cancel-') ||
    note.includes('đảo') ||
    note.includes('dao ') ||
    note.includes('điều chỉnh') ||
    note.includes('dieu chinh')
  ) {
    if (note.includes('trả hàng') || note.includes('tra hang')) {
      return 'Điều chỉnh trả hàng';
    }
    if (note.includes('dư có') || note.includes('du co')) {
      return 'Điều chỉnh dư có';
    }
    return 'Điều chỉnh công nợ';
  }

  switch (entry.entryType) {
    case 'sales_debt':
      return 'Bán hàng';
    case 'sales_payment':
      return 'Thanh toán';
    case 'sales_payment_refund':
      return 'Hủy hóa đơn';
    case 'return_reduction':
      return 'Trả hàng';
    case 'customer_refund':
      return 'Hoàn tiền trả hàng';
    case 'debt_payment':
      return 'Thu nợ';
    case 'credit_deposit':
      return 'Nạp dư có';
    case 'credit_offset':
      return 'Trừ tiền thừa';
    case 'credit_restore':
      return 'Điều chỉnh dư có';
    case 'exchange_debt':
      return 'Đổi hàng';
    default:
      return entry.note ? simplifyDebtDescription(entry.note) : 'Khác';
  }
}
