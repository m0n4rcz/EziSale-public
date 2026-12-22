import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { PosDocumentsStore } from '../server/store/posDocuments.js';

describe('backend POS dataset seed', () => {
  test('loads draft documents from the canonical dataset', () => {
    const dir = mkdtempSync(join(tmpdir(), 'banhang-pos-seed-'));
    const store = new PosDocumentsStore({
      runtimeFilePath: join(dir, 'pos-runtime.json')
    });
    const documents = store.list();

    expect(documents.length).toBeGreaterThanOrEqual(1);
    expect(documents.some((document) => document.id === 'draft-1')).toBe(true);
    rmSync(dir, { recursive: true, force: true });
  });

  test('loads custom seeded documents when provided', () => {
    const dir = mkdtempSync(join(tmpdir(), 'banhang-pos-seed-'));
    const store = new PosDocumentsStore({
      runtimeFilePath: join(dir, 'pos-runtime.json'),
      seedDocuments: [
        { id: 'invoice-1', kind: 'sales', status: 'draft', customer: { code: 'KH01', name: 'Khach 1' }, items: [] },
        { id: 'invoice-2', kind: 'sales', status: 'draft', customer: { code: 'KH02', name: 'Khach 2' }, items: [] },
        { id: 'return-1', kind: 'return', status: 'draft', customer: { code: 'KH03', name: 'Khach 3' }, items: [] }
      ]
    });
    const documents = store.list();

    expect(documents.length).toBeGreaterThanOrEqual(3);
    expect(documents.some((document) => document.id === 'invoice-1')).toBe(true);
    expect(documents.some((document) => document.id === 'invoice-2')).toBe(true);
    expect(documents.some((document) => document.kind === 'return')).toBe(true);
    rmSync(dir, { recursive: true, force: true });
  });
});
