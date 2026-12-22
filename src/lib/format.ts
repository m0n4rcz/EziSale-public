export {
  roundQty,
  roundQuantity,
  roundPercent,
  roundMoney,
  formatQty,
  formatQuantity,
  formatMoney,
  formatCurrency,
  toScaledQty,
  fromScaledQty,
  addQty,
  subQty,
  sumQty,
  multiplyQtyPrice,
  parseQuantityInput
} from './precision';
export type { FormatQtyOptions } from './precision';

const viDateTimeFormatter = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false
});

const vnDateInputFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });

export function formatDateTime(value?: string | number | Date | null, fallback = '--'): string {
  if (!value) {
    return fallback;
  }

  const ts = parseDateTimestamp(value);
  if (Number.isNaN(ts)) {
    return String(value);
  }

  return viDateTimeFormatter.format(new Date(ts));
}

export function formatSplitDateTimeParts(
  value?: string | number | Date | null,
  emptyTime = '--',
  emptyDate = ''
): { time: string; date: string } {
  if (!value) {
    return { time: emptyTime, date: emptyDate };
  }

  const ts = parseDateTimestamp(value);
  if (Number.isNaN(ts)) {
    return { time: String(value), date: emptyDate };
  }

  const d = new Date(ts);
  const hh = d.getHours();
  const mm = d.getMinutes();
  const dd = d.getDate();
  const mo = d.getMonth() + 1;
  return {
    time: `${hh < 10 ? '0' : ''}${hh}:${mm < 10 ? '0' : ''}${mm}`,
    date: `${dd < 10 ? '0' : ''}${dd}/${mo < 10 ? '0' : ''}${mo}/${d.getFullYear()}`
  };
}

export function parseDateTimestamp(value?: string | number | Date | null): number {
  if (!value) return NaN;
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'number') return value;
  
  const str = String(value);
  // parse DD/MM/YYYY or DD/MM/YYYY HH:MM
  const parts = str.match(/^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2}))?/);
  if (parts) {
    const [_, d, m, y, h, min] = parts;
    return new Date(Number(y), Number(m) - 1, Number(d), Number(h || 0), Number(min || 0)).getTime();
  }
  
  return new Date(value).getTime();
}

export function parseLocalDateBoundary(dateStr: string, isEndOfDay: boolean): number | null {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const parts = dateStr.trim().split('-');
  if (parts.length !== 3) return null;
  const [year, month, day] = parts.map(Number);
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  const d = isEndOfDay
    ? new Date(year, month - 1, day, 23, 59, 59, 999)
    : new Date(year, month - 1, day, 0, 0, 0, 0);
  const time = d.getTime();
  return Number.isNaN(time) ? null : time;
}

/**
 * Formats an optional date/ISO string (or today) as YYYY-MM-DD in Asia/Ho_Chi_Minh timezone for date inputs.
 */
export function formatDateInputValueVN(value?: string | null): string {
  if (!value) {
    return vnDateInputFormatter.format(new Date());
  }
  const trimmed = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed;
  }
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return vnDateInputFormatter.format(parsed);
  }
  return trimmed.substring(0, 10);
}
