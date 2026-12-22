/**
 * EziSALE Document Code Standardization Engine (Node.js runtime)
 *
 * Rules:
 * - Hóa đơn bán hoàn thành: HD0001, HD0002... (6 ký tự)
 * - Phiếu trả hàng hoàn thành: TH0001, TH0002... (6 ký tự)
 * - Đơn đặt hàng: DH0001, DH0002... (6 ký tự)
 * - Phiếu nhập hàng: PN0001, PN0002... (6 ký tự)
 * - Phiếu tạm: TAM01, TAM02...
 * - Phiếu điều chỉnh: HD0001.1, HD0001.2... (Không bao giờ nối chuỗi -DC1-DC2)
 */

export function getDocumentPrefix(kind) {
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

export function formatOfficialDocumentCode(kind, sequenceNumber) {
  const prefix = getDocumentPrefix(kind);
  const num = Math.max(1, Math.floor(sequenceNumber) || 1);
  const padded = String(num).padStart(4, '0');
  return `${prefix}${padded}`;
}

export function formatDraftDocumentCode(sequenceNumber) {
  const num = Math.max(1, Math.floor(sequenceNumber) || 1);
  const padded = String(num).padStart(2, '0');
  return `TAM${padded}`;
}

export function isTemporaryCode(code) {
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

export function deriveMaxOfficialSequence(documents, kind, extraCollections = []) {
  let max = 0;
  const prefix = getDocumentPrefix(kind);
  const prefixPattern = new RegExp(`^${prefix}(\\d+)`, 'i');

  const checkDoc = (doc) => {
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

export function promoteToOfficialCode(currentDocument, nextSequence) {
  if (!currentDocument) return formatOfficialDocumentCode('sales', nextSequence);
  const code = currentDocument.code;
  if (code && /^(HD|TH|DH|PN|THN)\d{4,}(\.\d+)?$/i.test(code)) {
    return code;
  }
  return formatOfficialDocumentCode(currentDocument.kind || 'sales', nextSequence);
}

export function formatAdjustedDocumentCode(currentCode, revisionNumber, kind = 'sales', fallbackSeq = 1) {
  if (!currentCode) return `${formatOfficialDocumentCode(kind, fallbackSeq)}.${revisionNumber}`;
  // Bóc tách sạch sẽ mọi đuôi điều chỉnh cũ: .1, .2, -DC1, _DC1, -DC2, -DC01...
  const cleanBase = currentCode.replace(/(\.\d+|-DC\d+|_DC\d+)+$/gi, '');
  const normalized = normalizeLegacyCode(cleanBase, kind, fallbackSeq, 'completed').code;
  return `${normalized}.${revisionNumber}`;
}

export function normalizeLegacyCode(rawCode, kind, sequenceFallback, status = 'completed') {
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
    const revMatches = Array.from(s.matchAll(/-DC(\d+)|_DC(\d+)|\.(\d+)/gi));
    const lastRev = revMatches.length > 0 ? (revMatches[revMatches.length - 1][1] || revMatches[revMatches.length - 1][2] || revMatches[revMatches.length - 1][3]) : '1';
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

  return { code: s || formatOfficialDocumentCode(kind, sequenceFallback) };
}

export function migrateLegacyDocumentCodes(storeOrSnapshot) {
  const documents =
    storeOrSnapshot.documents instanceof Map
      ? Array.from(storeOrSnapshot.documents.values())
      : Array.isArray(storeOrSnapshot.documents)
        ? storeOrSnapshot.documents
        : [];

  let migratedCount = 0;
  const codeMap = new Map();

  const rootSales = [];
  const rootReturns = [];
  const revisions = [];

  documents.forEach((doc) => {
    if (!doc) return;
    if (doc.revisionOfId) {
      revisions.push(doc);
    } else if (doc.kind === 'sales' || doc.kind === 'sale') {
      rootSales.push(doc);
    } else if (doc.kind === 'return' || doc.kind === 'sales_return') {
      rootReturns.push(doc);
    }
  });

  const sortByDate = (list) =>
    [...list].sort((a, b) => {
      const timeA = new Date(a.completedAt || a.invoiceDate || a.createdAt || 0).getTime();
      const timeB = new Date(b.completedAt || b.invoiceDate || b.createdAt || 0).getTime();
      return timeA - timeB;
    });

  const sortedSales = sortByDate(rootSales);
  const sortedReturns = sortByDate(rootReturns);

  // 1. Sales documents migration
  const usedSalesCodes = new Set();
  sortedSales.forEach((doc) => {
    if (doc.status !== 'completed' && doc.status !== 'cancelled') return;
    const currentCode = (doc.code || '').trim();
    if (/^HD\d{4}$/i.test(currentCode)) {
      usedSalesCodes.add(currentCode.toUpperCase());
    }
  });

  let nextVacantSalesSeq = 1;
  const getNextVacantSalesCode = () => {
    while (usedSalesCodes.has(formatOfficialDocumentCode('sales', nextVacantSalesSeq))) {
      nextVacantSalesSeq += 1;
    }
    const code = formatOfficialDocumentCode('sales', nextVacantSalesSeq);
    usedSalesCodes.add(code);
    return code;
  };

  sortedSales.forEach((doc, index) => {
    if (doc.status !== 'completed' && doc.status !== 'cancelled') return;
    const currentCode = (doc.code || '').trim();
    let newCode;

    if (/^HD\d{4}$/i.test(currentCode)) {
      newCode = currentCode.toUpperCase();
      codeMap.set(doc.id, newCode);
      return;
    }

    const legacyNumMatch = currentCode.match(/^HD(\d+)$/i) || currentCode.match(/^HD_TAM_(\d+)$/i);
    if (legacyNumMatch) {
      const candidateNum = parseInt(legacyNumMatch[1], 10);
      const candidateCode = formatOfficialDocumentCode('sales', candidateNum);
      if (!usedSalesCodes.has(candidateCode)) {
        newCode = candidateCode;
        usedSalesCodes.add(newCode);
      } else {
        newCode = getNextVacantSalesCode();
      }
    } else {
      const idMatch = (doc.id || '').match(/sales-(\d+)/i);
      if (idMatch) {
        const candidateCode = formatOfficialDocumentCode('sales', parseInt(idMatch[1], 10));
        if (!usedSalesCodes.has(candidateCode)) {
          newCode = candidateCode;
          usedSalesCodes.add(newCode);
        } else {
          newCode = getNextVacantSalesCode();
        }
      } else {
        newCode = getNextVacantSalesCode();
      }
    }

    if (newCode !== doc.code) {
      if (!doc.originalCode) doc.originalCode = doc.code;
      doc.code = newCode;
      codeMap.set(doc.id, newCode);
      migratedCount++;
    } else {
      codeMap.set(doc.id, doc.code);
    }
  });

  // 2. Returns migration
  const usedReturnCodes = new Set();
  sortedReturns.forEach((doc) => {
    if (doc.status !== 'completed' && doc.status !== 'cancelled') return;
    const currentCode = (doc.code || '').trim();
    if (/^TH\d{4}$/i.test(currentCode)) {
      usedReturnCodes.add(currentCode.toUpperCase());
    }
  });

  let nextVacantReturnSeq = 1;
  const getNextVacantReturnCode = () => {
    while (usedReturnCodes.has(formatOfficialDocumentCode('return', nextVacantReturnSeq))) {
      nextVacantReturnSeq += 1;
    }
    const code = formatOfficialDocumentCode('return', nextVacantReturnSeq);
    usedReturnCodes.add(code);
    return code;
  };

  sortedReturns.forEach((doc, index) => {
    if (doc.status !== 'completed' && doc.status !== 'cancelled') return;
    const currentCode = (doc.code || '').trim();
    let newCode;

    if (/^TH\d{4}$/i.test(currentCode)) {
      newCode = currentCode.toUpperCase();
      codeMap.set(doc.id, newCode);
      return;
    }

    const legacyNumMatch = currentCode.match(/^TH(\d+)$/i) || currentCode.match(/^TH_TAM_(\d+)$/i);
    if (legacyNumMatch) {
      const candidateNum = parseInt(legacyNumMatch[1], 10);
      const candidateCode = formatOfficialDocumentCode('return', candidateNum);
      if (!usedReturnCodes.has(candidateCode)) {
        newCode = candidateCode;
        usedReturnCodes.add(newCode);
      } else {
        newCode = getNextVacantReturnCode();
      }
    } else {
      const idMatch = (doc.id || '').match(/return-(\d+)/i);
      if (idMatch) {
        const candidateCode = formatOfficialDocumentCode('return', parseInt(idMatch[1], 10));
        if (!usedReturnCodes.has(candidateCode)) {
          newCode = candidateCode;
          usedReturnCodes.add(newCode);
        } else {
          newCode = getNextVacantReturnCode();
        }
      } else {
        newCode = getNextVacantReturnCode();
      }
    }

    if (newCode !== doc.code) {
      if (!doc.originalCode) doc.originalCode = doc.code;
      doc.code = newCode;
      codeMap.set(doc.id, newCode);
      migratedCount++;
    } else {
      codeMap.set(doc.id, doc.code);
    }
  });

  // 3. Revisions migration
  revisions.forEach((rev) => {
    const rootCode = codeMap.get(rev.revisionOfId);
    const revMatches = Array.from((rev.code || '').matchAll(/-DC(\d+)|_DC(\d+)|\.(\d+)/gi));
    const lastRev = revMatches.length > 0 ? (revMatches[revMatches.length - 1][1] || revMatches[revMatches.length - 1][2] || revMatches[revMatches.length - 1][3]) : '1';
    
    let base = rootCode;
    if (!base) {
      const cleanBase = (rev.code || '').replace(/(\.\d+|-DC\d+|_DC\d+)+$/gi, '');
      base = cleanBase;
    }
    const newCode = `${base}.${lastRev}`;
    if (newCode !== rev.code) {
      if (!rev.originalCode) rev.originalCode = rev.code;
      rev.code = newCode;
      codeMap.set(rev.id, newCode);
      migratedCount++;
    }
  });

  // 4. Update return documents referencing sales invoices
  documents.forEach((doc) => {
    if (doc.kind === 'return' && doc.referenceDocumentId) {
      const refNewCode = codeMap.get(doc.referenceDocumentId);
      if (refNewCode && doc.referenceDocumentCode !== refNewCode) {
        doc.referenceDocumentCode = refNewCode;
      }
    }
  });

  // 5. Purchase documents migration
  const purchaseDocs =
    storeOrSnapshot.purchaseDocuments instanceof Map
      ? Array.from(storeOrSnapshot.purchaseDocuments.values())
      : Array.isArray(storeOrSnapshot.purchaseDocuments)
        ? storeOrSnapshot.purchaseDocuments
        : [];

  const usedPurchaseCodes = new Set();
  purchaseDocs.forEach((doc) => {
    const currentCode = (doc.code || '').trim();
    if (/^PN\d{4}$/i.test(currentCode)) {
      usedPurchaseCodes.add(currentCode.toUpperCase());
    }
  });

  let nextVacantPurchaseSeq = 1;
  const getNextVacantPurchaseCode = () => {
    while (usedPurchaseCodes.has(formatOfficialDocumentCode('purchase', nextVacantPurchaseSeq))) {
      nextVacantPurchaseSeq += 1;
    }
    const code = formatOfficialDocumentCode('purchase', nextVacantPurchaseSeq);
    usedPurchaseCodes.add(code);
    return code;
  };

  purchaseDocs.forEach((doc) => {
    const currentCode = (doc.code || '').trim();
    if (!currentCode) return;
    if (/^PN\d{4}$/i.test(currentCode)) {
      codeMap.set(doc.id, currentCode.toUpperCase());
      return;
    }

    let newCode;
    const numMatch = currentCode.match(/^PN(\d+)$/i);
    if (numMatch) {
      const candidateNum = parseInt(numMatch[1], 10);
      const candidateCode = formatOfficialDocumentCode('purchase', candidateNum);
      if (!usedPurchaseCodes.has(candidateCode)) {
        newCode = candidateCode;
        usedPurchaseCodes.add(newCode);
      } else {
        newCode = getNextVacantPurchaseCode();
      }
    } else {
      newCode = getNextVacantPurchaseCode();
    }

    if (newCode !== doc.code) {
      if (!doc.originalCode) doc.originalCode = doc.code;
      doc.code = newCode;
      codeMap.set(doc.id, newCode);
      migratedCount++;
    } else {
      codeMap.set(doc.id, doc.code);
    }
  });

  // 6. Purchase return orders migration
  const purchaseReturns =
    storeOrSnapshot.purchaseReturnOrders instanceof Map
      ? Array.from(storeOrSnapshot.purchaseReturnOrders.values())
      : Array.isArray(storeOrSnapshot.purchaseReturnOrders)
        ? storeOrSnapshot.purchaseReturnOrders
        : [];

  const usedPurchaseReturnCodes = new Set();
  purchaseReturns.forEach((doc) => {
    const currentCode = (doc.code || '').trim();
    if (/^THN\d{4}$/i.test(currentCode)) {
      usedPurchaseReturnCodes.add(currentCode.toUpperCase());
    }
  });

  let nextVacantPurchaseReturnSeq = 1;
  const getNextVacantPurchaseReturnCode = () => {
    while (usedPurchaseReturnCodes.has(`THN${String(nextVacantPurchaseReturnSeq).padStart(4, '0')}`)) {
      nextVacantPurchaseReturnSeq += 1;
    }
    const code = `THN${String(nextVacantPurchaseReturnSeq).padStart(4, '0')}`;
    usedPurchaseReturnCodes.add(code);
    return code;
  };

  purchaseReturns.forEach((doc) => {
    const currentCode = (doc.code || '').trim();
    if (!currentCode) return;
    if (/^THN\d{4}$/i.test(currentCode)) {
      codeMap.set(doc.id, currentCode.toUpperCase());
      return;
    }

    let newCode;
    const numMatch = currentCode.match(/^THN(\d+)$/i);
    if (numMatch) {
      const candidateNum = parseInt(numMatch[1], 10);
      const candidateCode = `THN${String(candidateNum).padStart(4, '0')}`;
      if (!usedPurchaseReturnCodes.has(candidateCode)) {
        newCode = candidateCode;
        usedPurchaseReturnCodes.add(newCode);
      } else {
        newCode = getNextVacantPurchaseReturnCode();
      }
    } else {
      newCode = getNextVacantPurchaseReturnCode();
    }

    if (newCode !== doc.code) {
      if (!doc.originalCode) doc.originalCode = doc.code;
      doc.code = newCode;
      codeMap.set(doc.id, newCode);
      migratedCount++;
    } else {
      codeMap.set(doc.id, doc.code);
    }
  });

  // 7. Business orders migration
  const businessOrders =
    storeOrSnapshot.businessOrders instanceof Map
      ? Array.from(storeOrSnapshot.businessOrders.values())
      : Array.isArray(storeOrSnapshot.businessOrders)
        ? storeOrSnapshot.businessOrders
        : [];

  const usedOrderCodes = new Set();
  businessOrders.forEach((doc) => {
    const currentCode = (doc.code || '').trim();
    if (/^DH\d{4}$/i.test(currentCode)) {
      usedOrderCodes.add(currentCode.toUpperCase());
    }
  });

  let nextVacantOrderSeq = 1;
  const getNextVacantOrderCode = () => {
    while (usedOrderCodes.has(formatOfficialDocumentCode('order', nextVacantOrderSeq))) {
      nextVacantOrderSeq += 1;
    }
    const code = formatOfficialDocumentCode('order', nextVacantOrderSeq);
    usedOrderCodes.add(code);
    return code;
  };

  businessOrders.forEach((doc) => {
    const currentCode = (doc.code || '').trim();
    if (!currentCode) return;
    if (/^DH\d{4}$/i.test(currentCode)) {
      codeMap.set(doc.id, currentCode.toUpperCase());
      return;
    }

    let newCode;
    const numMatch = currentCode.match(/^DH(\d+)$/i);
    if (numMatch) {
      const candidateNum = parseInt(numMatch[1], 10);
      const candidateCode = formatOfficialDocumentCode('order', candidateNum);
      if (!usedOrderCodes.has(candidateCode)) {
        newCode = candidateCode;
        usedOrderCodes.add(newCode);
      } else {
        newCode = getNextVacantOrderCode();
      }
    } else {
      newCode = getNextVacantOrderCode();
    }

    if (newCode !== doc.code) {
      if (!doc.originalCode) doc.originalCode = doc.code;
      doc.code = newCode;
      codeMap.set(doc.id, newCode);
      migratedCount++;
    } else {
      codeMap.set(doc.id, doc.code);
    }
  });

  // 8. Update returnableInvoices if present
  if (Array.isArray(storeOrSnapshot.returnableInvoices)) {
    storeOrSnapshot.returnableInvoices.forEach((inv) => {
      const newCode = codeMap.get(inv.id);
      if (newCode && inv.code !== newCode) {
        if (!inv.originalCode) inv.originalCode = inv.code;
        inv.code = newCode;
      }
    });
  }

  // 9. Update completedSalesInvoices if present
  if (Array.isArray(storeOrSnapshot.completedSalesInvoices)) {
    storeOrSnapshot.completedSalesInvoices.forEach((inv) => {
      const newCode = codeMap.get(inv.id);
      if (newCode && inv.code !== newCode) {
        if (!inv.originalCode) inv.originalCode = inv.code;
        inv.code = newCode;
      }
    });
  }

  // 10. Update customerDebtEntries if present
  if (Array.isArray(storeOrSnapshot.customerDebtEntries)) {
    storeOrSnapshot.customerDebtEntries.forEach((entry) => {
      const newCode = codeMap.get(entry.documentId);
      if (newCode && entry.documentCode !== newCode) {
        entry.documentCode = newCode;
      }
    });
  }

  // 11. Update supplierDebtEntries if present
  if (Array.isArray(storeOrSnapshot.supplierDebtEntries)) {
    storeOrSnapshot.supplierDebtEntries.forEach((entry) => {
      const newCode = codeMap.get(entry.documentId);
      if (newCode && entry.documentCode !== newCode) {
        entry.documentCode = newCode;
      }
    });
  }

  // 12. Update purchaseReturnOrders purchaseDocumentCode reference
  purchaseReturns.forEach((doc) => {
    if (doc.purchaseDocumentId) {
      const refNewCode = codeMap.get(doc.purchaseDocumentId);
      if (refNewCode && doc.purchaseDocumentCode !== refNewCode) {
        doc.purchaseDocumentCode = refNewCode;
      }
    }
  });

  return { migratedCount, codeMap };
}
