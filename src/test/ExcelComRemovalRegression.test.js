import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { printPosDocument } from '../server/services/printPayloadService.js';

describe('Excel COM runtime removal', () => {
  it('removes the PowerShell Excel automation script', () => {
    expect(existsSync(resolve(process.cwd(), 'src/server/scripts/printExcelTemplate.ps1'))).toBe(false);
  });

  it('keeps the production server free of Excel COM automation', () => {
    const productionFiles = [
      'src/server/index.js',
      'src/server/routes/posApi.js',
      'src/server/services/printPayloadService.js'
    ];
    const source = productionFiles
      .map((file) => readFileSync(resolve(process.cwd(), file), 'utf8'))
      .join('\n');

    expect(source).not.toMatch(/Excel\.Application/i);
    expect(source).not.toMatch(/-ComObject/i);
    expect(source).not.toContain('excelComPrintService');
    expect(source).not.toContain('printExcelTemplate.ps1');
  });

  it('reports every remaining legacy print call as HTTP 410 compatible instead of a server failure', async () => {
    await expect(printPosDocument({
      id: 'legacy-print-call',
      code: 'HD_LEGACY_PRINT',
      kind: 'sales',
      customer: { id: 'customer-legacy', name: 'Khách legacy' },
      items: [{ id: 'line-1', name: 'Sản phẩm', unit: 'Cái', quantity: 1, price: 100000, total: 100000 }]
    })).rejects.toMatchObject({
      code: 'LEGACY_PRINT_REMOVED',
      statusCode: 410
    });
  });
});
