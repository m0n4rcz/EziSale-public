/**
 * EziSALE Document Code Standardization Engine (Phương án 1)
 *
 * Rules:
 * - Hóa đơn bán hoàn thành: HD0001, HD0002... (6 ký tự)
 * - Phiếu trả hàng hoàn thành: TH0001, TH0002... (6 ký tự)
 * - Đơn đặt hàng: DH0001, DH0002... (6 ký tự)
 * - Phiếu nhập hàng: PN0001, PN0002... (6 ký tự)
 * - Phiếu tạm: TAM01, TAM02...
 * - Phiếu điều chỉnh: HD0001.1, HD0001.2... (Không bao giờ nối chuỗi -DC1-DC2)
 */

export type DocumentKind = 'sales' | 'return' | 'order' | 'purchase';

export function getDocumentPrefix(kind: DocumentKind | string): string {
  switch (kind) {
    case 'return':
    case 'purchase_return':
      return 'TH';
    case 'order':
      return 'DH';
    case 'purchase':
      return 'PN';
    case 'sales':
    default:
      return 'HD';
  }
}

/**
 * Sinh mã chứng từ chính thức khi hoàn tất (Thanh toán / Nhập kho / Hoàn thành)
 */
export function formatOfficialDocumentCode(kind: DocumentKind | string, sequenceNumber: number): string {
  const prefix = getDocumentPrefix(kind);
  const num = Math.max(1, Math.floor(sequenceNumber) || 1);
  const padded = String(num).padStart(4, '0');
  return `${prefix}${padded}`;
}

/**
 * Sinh mã chứng từ tạm thời (khi tab đang ở trạng thái nháp / chưa thanh toán)
 */
export function formatDraftDocumentCode(sequenceNumber: number): string {
  const num = Math.max(1, Math.floor(sequenceNumber) || 1);
  const padded = String(num).padStart(2, '0');
  return `TAM${padded}`;
}

/**
 * Kiểm tra xem một mã số có phải là mã tạm thời hay không
 */
export function isTemporaryCode(code?: string | null): boolean {
  if (!code || typeof code !== 'string') return true;
  const s = code.trim().toUpperCase();
  return (
    s === '' ||
    s.startsWith('HD_TAM') ||
    s.startsWith('TH_TAM') ||
    s.startsWith('TAM') ||
    s.startsWith('DRAFT') ||
    s.startsWith('TEMP')
  );
}

export function deriveMaxOfficialSequence(
  documents: Map<string, any> | any[],
  kind: DocumentKind | string,
  extraCollections: any[] = []
): number {
  let max = 0;
  const prefix = getDocumentPrefix(kind);
  const prefixPattern = new RegExp(`^${prefix}(\\d+)`, 'i');

  const checkDoc = (doc: any) => {
    if (!doc) return;
    const code = doc.code || '';
    const match = code.match(prefixPattern);
    if (match && match[1]) {
      const num = parseInt(match[1], 10);
      if (Number.isSafeInteger(num) && num > max) {
        max = num;
      }
    }
  };

  const docList =
    documents instanceof Map
      ? Array.from(documents.values())
      : Array.isArray(documents)
        ? documents
        : [];

  docList.forEach(checkDoc);

  if (Array.isArray(extraCollections)) {
    extraCollections.forEach((col) => {
      const list = col instanceof Map ? Array.from(col.values()) : Array.isArray(col) ? col : [];
      list.forEach(checkDoc);
    });
  }

  return max;
}

export function promoteToOfficialCode(currentDocument: { kind?: string; code?: string | null }, nextSequence: number): string {
  if (!currentDocument) return formatOfficialDocumentCode('sales', nextSequence);
  const code = currentDocument.code;
  if (code && /^(HD|TH|DH|PN|THN)\d{4,}(\.\d+)?$/i.test(code)) {
    return code;
  }
  return formatOfficialDocumentCode(currentDocument.kind || 'sales', nextSequence);
}

/**
 * Sinh mã điều chỉnh rút gọn: HD0001.1, HD0001.2 (Loại bỏ triệt để -DC1, -DC2 cũ)
 */
export function formatAdjustedDocumentCode(
  currentCode: string,
  revisionNumber: number,
  kind: DocumentKind | string = 'sales',
  fallbackSeq = 1
): string {
  if (!currentCode) return `${formatOfficialDocumentCode(kind, fallbackSeq)}.${revisionNumber}`;
  // Bóc tách sạch sẽ mọi đuôi điều chỉnh cũ: .1, .2, -DC1, _DC1, -DC2, -DC01...
  const cleanBase = currentCode.replace(/(\.\d+|-DC\d+|_DC\d+)+$/gi, '');
  const normalized = normalizeLegacyCode(cleanBase, kind, fallbackSeq, 'completed').code;
  return `${normalized}.${revisionNumber}`;
}

/**
 * Chuẩn hóa một mã chứng từ cũ về chuẩn Phương án 1
 */
export function normalizeLegacyCode(
  rawCode: string | undefined | null,
  kind: DocumentKind | string,
  sequenceFallback: number,
  status: 'draft' | 'completed' | 'cancelled' | string = 'completed'
): { code: string; originalCode?: string } {
  const s = (rawCode || '').trim();

  // 1. Nếu là phiếu tạm
  if (status === 'draft') {
    if (s && !isTemporaryCode(s)) return { code: s };
    const numMatch = s.match(/\d+$/);
    const seq = numMatch ? parseInt(numMatch[0], 10) : sequenceFallback;
    return { code: formatDraftDocumentCode(seq) };
  }

  // 2. Nếu đã hoàn thành nhưng mang mã HD_TAM_xxx hoặc TH_TAM_xxx
  if (isTemporaryCode(s)) {
    const numMatch = s.match(/\d+$/);
    const seq = numMatch ? parseInt(numMatch[0], 10) : sequenceFallback;
    const newCode = formatOfficialDocumentCode(kind, seq);
    return { code: newCode, originalCode: s };
  }

  // 3. Nếu là mã chứa đuôi -DC1, -DC2, dọn dẹp về dạng .1, .2
  if (/-DC\d+|_DC\d+/i.test(s)) {
    // Trích xuất số điều chỉnh cuối cùng
    const revMatches = Array.from(s.matchAll(/-DC(\d+)|_DC(\d+)|\.(\d+)/gi));
    const lastRev = revMatches.length > 0 ? revMatches[revMatches.length - 1][1] || revMatches[revMatches.length - 1][2] || revMatches[revMatches.length - 1][3] : '1';
    const cleanBase = s.replace(/(\.\d+|-DC\d+|_DC\d+)+$/gi, '');
    let normalizedBase = cleanBase;
    if (cleanBase.startsWith('INV-') || cleanBase.startsWith('RT-')) {
      normalizedBase = formatOfficialDocumentCode(kind, sequenceFallback);
    } else if (cleanBase.startsWith('HD_TAM') || cleanBase.startsWith('TH_TAM')) {
      const numMatch = cleanBase.match(/\d+$/);
      const seq = numMatch ? parseInt(numMatch[0], 10) : sequenceFallback;
      normalizedBase = formatOfficialDocumentCode(kind, seq);
    }
    const newCode = `${normalizedBase}.${lastRev}`;
    return { code: newCode, originalCode: s };
  }

  // 4. Nếu là mã dạng INV-2026... hoặc RT-2026...
  if (s.startsWith('INV-') || s.startsWith('RT-')) {
    const newCode = formatOfficialDocumentCode(kind, sequenceFallback);
    return { code: newCode, originalCode: s };
  }

  // 5. Nếu đã là mã chuẩn (HD0001, TH0001...)
  return { code: s || formatOfficialDocumentCode(kind, sequenceFallback) };
}
