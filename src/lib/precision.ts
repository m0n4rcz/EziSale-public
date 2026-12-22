/**
 * Precision arithmetic and formatting module for EziSALE.
 * Uses integer scaling (factor 100 for quantity, integer for VND money)
 * to eliminate binary floating point representation errors (IEEE-754).
 */

export function toScaledQty(value: number | string | null | undefined): number {
  if (value === null || value === undefined || value === '') return 0;
  const num = typeof value === 'string' ? parseFloat(value.replace(',', '.')) : Number(value);
  if (!Number.isFinite(num)) return 0;
  const sign = num < 0 ? -1 : 1;
  const abs = Math.abs(num);
  return sign * Math.round(Number(abs + 'e2'));
}

export function fromScaledQty(scaled: number): number {
  const num = Number(scaled) || 0;
  const sign = num < 0 ? -1 : 1;
  const abs = Math.abs(num);
  const res = sign * Number(abs + 'e-2');
  return Object.is(res, -0) ? 0 : res;
}

/**
 * Rounds quantity to exactly 2 decimal places using half-up rounding.
 */
export function roundQty(value: number | string | null | undefined): number {
  return fromScaledQty(toScaledQty(value));
}

// Backward-compatible alias
export const roundQuantity = roundQty;

/**
 * Rounds percentage to eliminate floating point artifacts (e.g. 30.00000000300027 -> 30).
 * Rounds to integer when within 1e-5 of an integer, or to 2 decimal places otherwise.
 */
export function roundPercent(value: number | string | null | undefined): number {
  if (value === null || value === undefined || value === '') return 0;
  const num = typeof value === 'string' ? parseFloat(value.replace(',', '.')) : Number(value);
  if (!Number.isFinite(num)) return 0;
  const sign = num < 0 ? -1 : 1;
  const abs = Math.abs(num);
  if (Math.abs(abs - Math.round(abs)) < 1e-5) {
    const res = sign * Math.round(abs);
    return Object.is(res, -0) ? 0 : res;
  }
  return roundQty(num);
}

/**
 * Rounds money (VND) to integer using half-up rounding.
 */
export function roundMoney(value: number | string | null | undefined): number {
  if (value === null || value === undefined || value === '') return 0;
  const num = typeof value === 'string' ? parseFloat(value.replace(/\./g, '').replace(',', '.')) : Number(value);
  if (!Number.isFinite(num)) return 0;
  const sign = num < 0 ? -1 : 1;
  const abs = Math.abs(num);
  const rounded = Math.round(abs);
  const res = sign * rounded;
  return Object.is(res, -0) ? 0 : res;
}

/**
 * Adds two quantities without floating point precision errors.
 */
export function addQty(a: number | string | null | undefined, b: number | string | null | undefined): number {
  return fromScaledQty(toScaledQty(a) + toScaledQty(b));
}

/**
 * Subtracts two quantities without floating point precision errors.
 */
export function subQty(a: number | string | null | undefined, b: number | string | null | undefined): number {
  return fromScaledQty(toScaledQty(a) - toScaledQty(b));
}

/**
 * Sums an array of quantities or objects with .quantity without floating point drift.
 */
export function sumQty(list: Array<number | string | { quantity?: number | string | null } | null | undefined>): number {
  if (!Array.isArray(list)) return 0;
  let scaled = 0;
  for (const item of list) {
    if (item === null || item === undefined) continue;
    const val = typeof item === 'object' ? item.quantity : item;
    scaled += toScaledQty(val);
  }
  return fromScaledQty(scaled);
}

/**
 * Calculates line total: quantity (2 decimal places) * price (integer VND),
 * rounded to integer VND without floating point residue.
 */
export function multiplyQtyPrice(
  quantity: number | string | null | undefined,
  price: number | string | null | undefined
): number {
  const scaled = toScaledQty(quantity);
  const intPrice = roundMoney(price);
  return roundMoney(Math.round((scaled * intPrice) / 100));
}

export interface FormatQtyOptions {
  useDot?: boolean;
  raw?: boolean;
  useGrouping?: boolean;
}

const viQtyUngroupedFormatter = new Intl.NumberFormat('vi-VN', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
  useGrouping: false
});

const viQtyGroupedFormatter = new Intl.NumberFormat('vi-VN', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
  useGrouping: true
});

const viMoneyFormatter = new Intl.NumberFormat('vi-VN', {
  maximumFractionDigits: 0,
  useGrouping: true
});

/**
 * Formats quantity for display:
 * - Up to 2 decimal places
 * - Drops trailing zeros (36.50 -> 36.5 / 36,5)
 * - By default formats with Vietnamese comma decimal separator
 * - If options.useDot is true, uses dot decimal separator
 */
export function formatQty(value: number | string | null | undefined, options: FormatQtyOptions = {}): string {
  const rounded = roundQty(value);
  if (options.useDot || options.raw) {
    return String(rounded);
  }
  return (options.useGrouping ? viQtyGroupedFormatter : viQtyUngroupedFormatter).format(rounded);
}

// Backward-compatible alias
export function formatQuantity(value: number | string | null | undefined, options: FormatQtyOptions = {}): string {
  if (options.useDot === false) {
    return formatQty(value);
  }
  return formatQty(value, { useDot: true, ...options });
}

/**
 * Formats VND money as an integer with thousand separators.
 * Never outputs scientific notation.
 */
export function formatMoney(value: number | string | null | undefined): string {
  const rounded = roundMoney(value);
  return viMoneyFormatter.format(rounded);
}

// Backward-compatible alias
export const formatCurrency = formatMoney;

/**
 * Parses user input into a clean 2-decimal rounded quantity.
 */
export function parseQuantityInput(value: string | number | null | undefined): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0 ? roundQty(value) : 0;
  }

  const str = String(value ?? '').trim();
  if (!str) return 0;
  const sanitized = str.replace(/[^\d.,]/g, '');
  if (!sanitized) return 0;

  let cleaned = sanitized;
  const hasDot = cleaned.includes('.');
  const hasComma = cleaned.includes(',');

  if (hasDot && hasComma) {
    const lastDot = cleaned.lastIndexOf('.');
    const lastComma = cleaned.lastIndexOf(',');
    if (lastDot > lastComma) {
      cleaned = cleaned.replace(/,/g, '');
    } else {
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    }
  } else if (hasComma) {
    const commaCount = (cleaned.match(/,/g) || []).length;
    if (commaCount === 1) {
      cleaned = cleaned.replace(',', '.');
    } else {
      const lastIndex = cleaned.lastIndexOf(',');
      cleaned = cleaned.slice(0, lastIndex).replace(/,/g, '') + '.' + cleaned.slice(lastIndex + 1);
    }
  } else if (hasDot) {
    const dotCount = (cleaned.match(/\./g) || []).length;
    if (dotCount > 1) {
      const lastIndex = cleaned.lastIndexOf('.');
      cleaned = cleaned.slice(0, lastIndex).replace(/\./g, '') + '.' + cleaned.slice(lastIndex + 1);
    }
  }

  const num = Number(cleaned);
  return Number.isFinite(num) && num > 0 ? roundQty(num) : 0;
}
