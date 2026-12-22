import path from 'node:path';
import AdmZip from 'adm-zip';
import { roundQty, roundMoney, formatQty, multiplyQtyPrice, roundPercent } from '../store/precision.js';

const TEMPLATE_ROOT = path.resolve(process.cwd(), 'Template');
const SHEET_PATH = 'xl/worksheets/sheet1.xml';
const STYLES_PATH = 'xl/styles.xml';
const FIRST_LINE_ROW = 11;
const TEMPLATE_LINE_COUNT = 10;
const TEMPLATE_LAST_LINE_ROW = 20;
const TEMPLATE_TOTAL_ROW = 21;

function clampNumber(value) {
  return Math.max(0, Number(value) || 0);
}

function escapeXml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function formatDate(value) {
  if (!value) {
    return new Date().toLocaleDateString('vi-VN');
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString('vi-VN');
}

function getCellStyle(sheetXml, cellRef) {
  const match = sheetXml.match(new RegExp(`<c r="${cellRef}"([^>]*?)\\/>|<c r="${cellRef}"([^>]*)>[\\s\\S]*?<\\/c>`));
  const attributes = match?.[1] ?? match?.[2] ?? '';
  const style = attributes.match(/\ss="([^"]+)"/)?.[1];
  return style ? ` s="${style}"` : '';
}

function getCellStyleId(sheetXml, cellRef) {
  return getCellStyle(sheetXml, cellRef).match(/s="([^"]+)"/)?.[1];
}

function buildCell(sheetXml, cellRef, value, styleId) {
  const style = styleId !== undefined ? ` s="${styleId}"` : getCellStyle(sheetXml, cellRef);
  if (typeof value === 'number') {
    return `<c r="${cellRef}"${style}><v>${Number.isFinite(value) ? value : 0}</v></c>`;
  }

  return `<c r="${cellRef}"${style} t="inlineStr"><is><t>${escapeXml(value)}</t></is></c>`;
}

function ensureRow(sheetXml, rowNumber) {
  const rowPattern = new RegExp(`<row r="${rowNumber}"(?:[^>]*?\\/>|[^>]*?>[\\s\\S]*?<\\/row>)`);
  if (rowPattern.test(sheetXml)) {
    return sheetXml;
  }

  const rowXml = `<row r="${rowNumber}" spans="1:8" ht="19.95" customHeight="1"></row>`;
  const nextRow = sheetXml.match(new RegExp(`<row r="(${rowNumber + 1}|${rowNumber + 2}|${rowNumber + 3})"(?:[^>]*?\\/>|[^>]*?>[\\s\\S]*?<\\/row>)`));
  if (nextRow) {
    return sheetXml.replace(nextRow[0], `${rowXml}${nextRow[0]}`);
  }

  return sheetXml.replace('</sheetData>', `${rowXml}</sheetData>`);
}

function setCell(sheetXml, cellRef, value, options = {}) {
  const rowNumber = Number(cellRef.match(/\d+/)?.[0] ?? 0);
  let nextXml = ensureRow(sheetXml, rowNumber);
  const cellXml = buildCell(nextXml, cellRef, value, options.styleId);
  const cellPattern = new RegExp(`<c r="${cellRef}"(?:[^>]*?\\/>|[^>]*?>[\\s\\S]*?<\\/c>)`);

  if (cellPattern.test(nextXml)) {
    return nextXml.replace(cellPattern, cellXml);
  }

  const rowPattern = new RegExp(`(<row r="${rowNumber}"[^>]*?)(\\/?>)(?:([\\s\\S]*?)(<\\/row>))?`);
  return nextXml.replace(rowPattern, (match, open, slash, inner, close) => {
    if (slash === '/>') {
      return `${open}>${cellXml}</row>`;
    }
    return `${open}>${inner || ''}${cellXml}${close}`;
  });
}

function setRowHeight(sheetXml, rowNumber, height) {
  const rowPattern = new RegExp(`<row r="${rowNumber}"([^>]*?)(\\/?)>`);
  return sheetXml.replace(rowPattern, (match, attributes, slash) => {
    const cleanAttributes = attributes
      .replace(/\sht="[^"]*"/, '')
      .replace(/\scustomHeight="[^"]*"/, '');
    return `<row r="${rowNumber}"${cleanAttributes} ht="${height}" customHeight="1"${slash}>`;
  });
}

function shiftCellReferenceRows(value, startRow, delta) {
  return value.replace(/(\$?[A-Z]{1,3}\$?)(\d+)/g, (match, column, rowText) => {
    const row = Number(rowText);
    return row >= startRow ? `${column}${row + delta}` : match;
  });
}

function shiftRows(sheetXml, startRow, delta) {
  return shiftCellReferenceRows(
    sheetXml.replace(/<row r="(\d+)"/g, (match, rowText) => {
      const row = Number(rowText);
      return row >= startRow ? `<row r="${row + delta}"` : match;
    }),
    startRow,
    delta
  );
}

function getRowXml(sheetXml, rowNumber) {
  return sheetXml.match(new RegExp(`<row r="${rowNumber}"(?:[^>]*?\\/>|[^>]*?>[\\s\\S]*?<\\/row>)`))?.[0] ?? '';
}

function moveRowXml(rowXml, sourceRow, targetRow) {
  return shiftCellReferenceRows(rowXml, sourceRow, targetRow - sourceRow).replace(new RegExp(`<row r="${sourceRow}"`), `<row r="${targetRow}"`);
}

function removeRows(sheetXml, firstRow, lastRow) {
  let nextXml = sheetXml;
  for (let row = firstRow; row <= lastRow; row += 1) {
    nextXml = nextXml.replace(new RegExp(`<row r="${row}"(?:[^>]*?\\/>|[^>]*?>[\\s\\S]*?<\\/row>)`), '');
  }

  return shiftRows(nextXml, lastRow + 1, -(lastRow - firstRow + 1));
}

function insertLineRows(sheetXml, extraRows) {
  const templateRow = getRowXml(sheetXml, TEMPLATE_LAST_LINE_ROW);
  if (!templateRow || extraRows <= 0) {
    return sheetXml;
  }

  let nextXml = shiftRows(sheetXml, TEMPLATE_TOTAL_ROW, extraRows);
  const insertedRows = Array.from({ length: extraRows }, (_, index) => {
    const targetRow = TEMPLATE_TOTAL_ROW + index;
    const displayIndex = TEMPLATE_LINE_COUNT + index + 1;
    return setCell(moveRowXml(templateRow, TEMPLATE_LAST_LINE_ROW, targetRow), `A${targetRow}`, displayIndex);
  }).join('');
  const shiftedTotalRow = getRowXml(nextXml, TEMPLATE_TOTAL_ROW + extraRows);

  return shiftedTotalRow ? nextXml.replace(shiftedTotalRow, `${insertedRows}${shiftedTotalRow}`) : nextXml.replace('</sheetData>', `${insertedRows}</sheetData>`);
}

function adjustTemplateRows(sheetXml, lineCount) {
  if (lineCount > TEMPLATE_LINE_COUNT) {
    return insertLineRows(sheetXml, lineCount - TEMPLATE_LINE_COUNT);
  }

  if (lineCount < TEMPLATE_LINE_COUNT) {
    return removeRows(sheetXml, FIRST_LINE_ROW + lineCount, TEMPLATE_LAST_LINE_ROW);
  }

  return sheetXml;
}

function totalFromItems(items) {
  return items.reduce((sum, item) => sum + (item.total !== undefined ? roundMoney(item.total) : multiplyQtyPrice(item.quantity, item.price)), 0);
}

function readThreeDigits(number) {
  const digits = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];
  const hundreds = Math.floor(number / 100);
  const tens = Math.floor((number % 100) / 10);
  const units = number % 10;
  const parts = [];

  if (hundreds > 0) {
    parts.push(digits[hundreds], 'trăm');
  }

  if (tens > 1) {
    parts.push(digits[tens], 'mươi');
    if (units === 1) {
      parts.push('mốt');
    } else if (units === 5) {
      parts.push('lăm');
    } else if (units > 0) {
      parts.push(digits[units]);
    }
  } else if (tens === 1) {
    parts.push('mười');
    if (units === 5) {
      parts.push('lăm');
    } else if (units > 0) {
      parts.push(digits[units]);
    }
  } else if (units > 0) {
    if (hundreds > 0) {
      parts.push('lẻ');
    }

    parts.push(units === 5 && hundreds > 0 ? 'năm' : digits[units]);
  }

  return parts.join(' ').trim();
}

function amountToVietnameseWords(amount) {
  const normalized = Math.round(clampNumber(amount));
  if (normalized === 0) {
    return 'Không đồng';
  }

  const groups = ['', ' nghìn', ' triệu', ' tỷ', ' nghìn tỷ', ' triệu tỷ'];
  const parts = [];
  let remaining = normalized;
  let groupIndex = 0;

  while (remaining > 0) {
    const groupValue = remaining % 1000;
    if (groupValue > 0) {
      parts.unshift(`${readThreeDigits(groupValue)}${groups[groupIndex]}`);
    }

    remaining = Math.floor(remaining / 1000);
    groupIndex += 1;
  }

  const result = parts.join(' ').trim();
  return `${result.charAt(0).toUpperCase()}${result.slice(1)} đồng`;
}

function findXfByIndex(content, targetIndex) {
  let pos = 0;
  let index = 0;

  while (pos < content.length) {
    const xfStart = content.indexOf('<xf', pos);
    if (xfStart === -1) break;

    const openTagEnd = content.indexOf('>', xfStart);
    if (openTagEnd === -1) break;

    let xfEnd;
    if (content[openTagEnd - 1] === '/') {
      // Self-closing: <xf .../>
      xfEnd = openTagEnd + 1;
    } else {
      // Non-self-closing: <xf ...>...</xf>
      const closeTagPos = content.indexOf('</xf>', openTagEnd);
      if (closeTagPos === -1) break;
      xfEnd = closeTagPos + 5;
    }

    if (index === targetIndex) {
      return content.slice(xfStart, xfEnd);
    }

    index++;
    pos = xfEnd;
  }

  return null;
}

function getWrappedStyle(stylesXml, baseStyleId) {
  const cellXfsMatch = stylesXml.match(/<cellXfs\b([^>]*)>([\s\S]*?)<\/cellXfs>/);
  if (!cellXfsMatch) {
    return { stylesXml, styleId: baseStyleId };
  }

  const countMatch = cellXfsMatch[1].match(/\bcount="(\d+)"/);
  if (!countMatch) {
    return { stylesXml, styleId: baseStyleId };
  }

  const currentCount = Number(countMatch[1]);
  const styleId = currentCount; // new style will be at position currentCount (appended at end)

  // Extract base XF element to inherit font/border/fill attributes
  const baseXf = findXfByIndex(cellXfsMatch[2], Number(baseStyleId ?? 0));
  let wrappedXf;

  if (baseXf) {
    const openTagEnd = baseXf.indexOf('>');
    const isSelfClosing = baseXf[openTagEnd - 1] === '/';
    const rawAttrs = (isSelfClosing ? baseXf.slice(4, openTagEnd - 1) : baseXf.slice(4, openTagEnd)).trim();
    const cleanAttrs = rawAttrs.replace(/\s*applyAlignment="[^"]*"/, '').trim();
    wrappedXf = `<xf ${cleanAttrs} applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>`;
  } else {
    wrappedXf = '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>';
  }

  const openTag = `<cellXfs${cellXfsMatch[1]}>`;
  const updatedOpenTag = openTag.replace(`count="${currentCount}"`, `count="${currentCount + 1}"`);

  const updatedStylesXml = stylesXml
    .replace(openTag, updatedOpenTag)
    .replace('</cellXfs>', `${wrappedXf}</cellXfs>`);

  return { stylesXml: updatedStylesXml, styleId };
}

function normalizeDocument(document, kind) {
  const partner = document.customer ?? document.supplier ?? {};
  const items = (document.items ?? []).map((item, index) => {
    const quantity = roundQty(clampNumber(item.quantity));
    const basePrice = clampNumber(item.basePrice && item.basePrice > 0 ? item.basePrice : item.price);
    const salePrice = clampNumber(item.price ?? basePrice);
    const discountType = item.discountType ?? 'amount';
    const discountValue = clampNumber(item.discountValue);

    let discountDisplay = 0;
    if (discountType === 'percent' && discountValue > 0) {
      const cleanDiscountValue = roundPercent(discountValue);
      const formatted = Number.isInteger(cleanDiscountValue)
        ? String(cleanDiscountValue)
        : formatQty(cleanDiscountValue, { useDot: true });
      discountDisplay = `${formatted}%`;
    } else if (discountType === 'amount' && discountValue > 0) {
      discountDisplay = discountValue;
    } else if (item.discountAmount && clampNumber(item.discountAmount) > 0) {
      discountDisplay = clampNumber(item.discountAmount);
    } else if (basePrice > salePrice) {
      discountDisplay = basePrice - salePrice;
    }

    return {
      index: index + 1,
      name: item.name ?? item.code ?? '',
      note: item.note ?? '',
      unit: item.unit ?? '',
      quantity,
      price: basePrice,
      discount: discountDisplay,
      total: item.total !== undefined ? roundMoney(item.total) : multiplyQtyPrice(quantity, salePrice)
    };
  });
  const grossTotal = totalFromItems(items);
  const discount = clampNumber(document.discount);
  const grandTotal = Math.max(0, grossTotal - discount - clampNumber(document.fee));

  const previousBalance = clampNumber(
    document.previousNetBalance ??
    (document.previousCredit ? (document.previousDebt ?? document.previousBalance ?? 0) - document.previousCredit : undefined) ??
    document.previousBalance ??
    (partner.netBalance !== undefined ? partner.netBalance : (partner.debt ? partner.debt - (partner.credit || partner.availableCredit || 0) : 0))
  );
  const paidAmount = clampNumber(document.paidAmount ?? document.amount);
  const remainingAmount = clampNumber(
    document.netBalanceAfter ??
    document.remainingAmount ??
    (previousBalance + grandTotal - paidAmount)
  );
  const debtBefore = Math.max(0, clampNumber(
    document.debtBefore ?? document.previousBalance ?? partner.receivableDebt ?? partner.debt ?? 0
  ));
  const paymentAmount = clampNumber(document.paymentAmount ?? document.paidAmount ?? document.amount);
  const debtAfter = Math.max(0, clampNumber(
    document.debtAfter ?? document.remainingAmount ?? document.netBalanceAfter ?? (debtBefore - paymentAmount)
  ));
  const creditBefore = Math.max(0, clampNumber(
    document.creditBefore ?? document.previousCredit ?? partner.availableCredit ?? partner.credit ?? 0
  ));
  const creditDeposited = Math.max(0, clampNumber(
    document.creditDeposited ?? (paymentAmount - debtBefore)
  ));
  const creditAfter = Math.max(0, clampNumber(
    document.creditAfter ?? (creditBefore + creditDeposited)
  ));

  return {
    code: document.code ?? document.id,
    kind,
    date: formatDate(document.completedAt ?? document.createdAt),
    partnerName: partner.name ?? '',
    partnerAddress: partner.address ?? '',
    partnerPhone: partner.phone ?? '',
    previousBalance,
    debtBefore,
    creditBefore,
    paymentAmount,
    debtAfter,
    creditDeposited,
    creditAfter,
    items,
    grossTotal,
    discount,
    grandTotal,
    paidAmount,
    remainingAmount
  };
}

function fillStandardDocument(sheetXml, document) {
  const lineCount = Math.max(1, document.items.length);
  let nextXml = adjustTemplateRows(sheetXml, lineCount);
  const totalRow = FIRST_LINE_ROW + lineCount;

  nextXml = setCell(nextXml, 'G3', document.date);
  nextXml = setCell(nextXml, 'C6', document.partnerName);
  nextXml = setCell(nextXml, 'C7', document.partnerAddress);
  nextXml = setCell(nextXml, 'C8', document.partnerPhone);

  const templateRowHt = sheetXml.match(/<row r="11"[^>]*?\sht="([^"]+)"/)?.[1];

  for (let index = 0; index < lineCount; index += 1) {
    const row = FIRST_LINE_ROW + index;
    const item = document.items[index];
    if (templateRowHt) {
      nextXml = setRowHeight(nextXml, row, templateRowHt);
    }
    nextXml = setCell(nextXml, `A${row}`, index + 1);
    nextXml = setCell(nextXml, `B${row}`, item?.name ?? '', { styleId: document.wrappedTextStyleId });
    nextXml = setCell(nextXml, `C${row}`, item?.note ?? '', { styleId: document.wrappedTextStyleId });
    nextXml = setCell(nextXml, `D${row}`, item?.unit ?? '');
    nextXml = setCell(nextXml, `E${row}`, item?.quantity ?? '');
    nextXml = setCell(nextXml, `F${row}`, item?.price ?? '');
    nextXml = setCell(nextXml, `G${row}`, item?.discount ?? '');
    nextXml = setCell(nextXml, `H${row}`, item?.total ?? '');
  }

  const shift = lineCount - TEMPLATE_LINE_COUNT;
  nextXml = setCell(nextXml, `B${totalRow}`, 'CỘNG');
  nextXml = setCell(nextXml, `H${totalRow}`, document.grossTotal);
  if (document.previousBalance < 0) {
    nextXml = setCell(nextXml, `F${25 + shift}`, 'Dư có:');
    nextXml = setCell(nextXml, `G${25 + shift}`, Math.abs(document.previousBalance));
  } else {
    nextXml = setCell(nextXml, `F${25 + shift}`, 'Nợ cũ:');
    nextXml = setCell(nextXml, `G${25 + shift}`, document.previousBalance);
  }
  nextXml = setCell(nextXml, `G${26 + shift}`, document.discount);
  nextXml = setCell(nextXml, `G${27 + shift}`, document.grandTotal);
  nextXml = setCell(nextXml, `G${28 + shift}`, document.paidAmount);
  if (document.remainingAmount < 0) {
    nextXml = setCell(nextXml, `F${29 + shift}`, 'Dư có:');
    nextXml = setCell(nextXml, `G${29 + shift}`, Math.abs(document.remainingAmount));
  } else {
    nextXml = setCell(nextXml, `F${29 + shift}`, 'Còn nợ:');
    nextXml = setCell(nextXml, `G${29 + shift}`, document.remainingAmount);
  }
  nextXml = setCell(nextXml, `A${31 + shift}`, `Viết bằng chữ: ${amountToVietnameseWords(document.grandTotal)}`);

  return nextXml;
}

function fillReceipt(sheetXml, document) {
  let nextXml = sheetXml;
  nextXml = setCell(nextXml, 'G3', document.date);
  nextXml = setCell(nextXml, 'C5', document.partnerName);
  nextXml = setCell(nextXml, 'C6', document.partnerAddress);
  nextXml = setCell(nextXml, 'C7', document.partnerPhone);
  nextXml = setCell(nextXml, 'A8', 'Nợ');
  nextXml = setCell(nextXml, 'C8', document.debtBefore ?? document.previousBalance ?? 0);
  nextXml = setCell(nextXml, 'C9', 'Thu tiền');
  nextXml = setCell(nextXml, 'A10', 'Thu');
  const paymentAmount = document.paymentAmount ?? document.paidAmount ?? document.grandTotal ?? 0;
  nextXml = setCell(nextXml, 'C10', paymentAmount);
  nextXml = setCell(nextXml, 'C11', amountToVietnameseWords(paymentAmount));
  const creditAfter = Math.max(0, clampNumber(document.creditAfter));
  nextXml = setCell(nextXml, 'A13', creditAfter > 0 ? 'Dư có' : 'Còn nợ');
  nextXml = setCell(nextXml, 'C13', creditAfter > 0 ? creditAfter : (document.debtAfter ?? document.remainingAmount ?? 0));
  return nextXml;
}

export function createExcelTemplateBuffer({ document, templateName, exportKind = 'standard' }) {
  const templatePath = path.join(TEMPLATE_ROOT, templateName);
  const zip = new AdmZip(templatePath);
  const sheetEntry = zip.getEntry(SHEET_PATH);

  if (!sheetEntry) {
    throw new Error('EXCEL_TEMPLATE_SHEET_NOT_FOUND');
  }

  const normalizedDocument = normalizeDocument(document, exportKind);
  const sheetXml = sheetEntry.getData().toString('utf8');
  const stylesEntry = zip.getEntry(STYLES_PATH);

  if (stylesEntry && exportKind !== 'receipt') {
    const wrappedStyle = getWrappedStyle(stylesEntry.getData().toString('utf8'), getCellStyleId(sheetXml, 'B11') ?? '0');
    normalizedDocument.wrappedTextStyleId = wrappedStyle.styleId;
    zip.updateFile(STYLES_PATH, Buffer.from(wrappedStyle.stylesXml, 'utf8'));
  }

  const updatedSheetXml = exportKind === 'receipt' ? fillReceipt(sheetXml, normalizedDocument) : fillStandardDocument(sheetXml, normalizedDocument);

  zip.updateFile(SHEET_PATH, Buffer.from(updatedSheetXml, 'utf8'));

  // Remove the stale formula calculation cache. The template's calcChain.xml references
  // formula cells (H11:H20, G27, G29, etc.) that no longer exist after we replace all
  // formula cells with plain values and restructure rows. Excel detects the mismatch
  // and warns. Deleting this file is safe — Excel rebuilds it automatically on open.
  const calcChainEntry = zip.getEntry('xl/calcChain.xml');
  if (calcChainEntry) {
    zip.deleteFile('xl/calcChain.xml');
  }

  return zip.toBuffer();
}
