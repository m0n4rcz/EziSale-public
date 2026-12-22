function looksLikeMojibake(value: string): boolean {
  return /[ÃÄÆÐáºá»]/.test(value);
}

export function repairMojibake(value: string): string {
  if (!value || !looksLikeMojibake(value)) {
    return value;
  }

  try {
    const bytes = Uint8Array.from([...value].map((character) => character.charCodeAt(0) & 0xff));
    const repaired = new TextDecoder('utf-8').decode(bytes);
    return repaired.includes('\uFFFD') ? value : repaired;
  } catch {
    return value;
  }
}

export function normalizeSearchText(value: string): string {
  if (!value) {
    return '';
  }

  // Fast path for pure ASCII (codes, barcodes, phone numbers, plain queries)
  if (!/[^\x00-\x7f]/.test(value)) {
    const trimmed = value.toLowerCase().trim();
    return /\s{2,}|\t|\r|\n/.test(trimmed) ? trimmed.replace(/\s+/g, ' ') : trimmed;
  }

  return repairMojibake(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

/**
 * Memoizes normalized search haystacks per object reference using a WeakMap so
 * filtering large lists does not repeat Unicode normalization on every keystroke.
 */
export function createWeakSearchIndex<T extends object>(
  buildRawText: (item: T) => string
): (item: T) => string {
  const cache = new WeakMap<T, string>();
  return (item: T): string => {
    const cached = cache.get(item);
    if (cached !== undefined) {
      return cached;
    }
    const normalized = normalizeSearchText(buildRawText(item));
    cache.set(item, normalized);
    return normalized;
  };
}
