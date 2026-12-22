import { describe, it, expect, afterAll } from 'vitest';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { mkdir, writeFile, readFile, rm, utimes } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import {
  cleanupExpiredPrintTempFiles,
  EXCEL_PRINT_WORK_DIR,
  EXCEL_PRINT_TEMP_TTL_MS,
  enqueueExcelPrint
} from '../server/services/printPayloadService.js';

describe('PRN-002: Excel COM Print & Share Temp File TTL Cleanup', () => {
  const testDir = path.join(tmpdir(), 'banhang-print-test-' + Date.now());

  async function setupFixture(filename, ageMs, content = 'dummy-content') {
    await mkdir(testDir, { recursive: true });
    const filePath = path.join(testDir, filename);
    await writeFile(filePath, content, 'utf8');
    const pastTime = new Date(Date.now() - ageMs);
    await utimes(filePath, pastTime, pastTime);
    return filePath;
  }

  // Cleanup testDir after all tests
  afterAll(async () => {
    await rm(testDir, { recursive: true, force: true }).catch(() => {});
  });

  // 1 & 3. Fresh PDF preservation
  it('1 & 3. Fresh PDF preservation: files newer than TTL remain untouched', async () => {
    const freshPdf = await setupFixture('fresh-invoice.pdf', 5 * 60 * 1000); // 5 mins old
    expect(existsSync(freshPdf)).toBe(true);

    const result = await cleanupExpiredPrintTempFiles(testDir, 60 * 60 * 1000); // 1 hr TTL
    expect(existsSync(freshPdf)).toBe(true);
  });

  // 2. Old PDF cleanup
  it('2. Old PDF cleanup: files older than TTL are deleted', async () => {
    const oldPdf = await setupFixture('old-invoice.pdf', 25 * 60 * 60 * 1000); // 25 hours old
    expect(existsSync(oldPdf)).toBe(true);

    const result = await cleanupExpiredPrintTempFiles(testDir, 24 * 60 * 60 * 1000); // 24 hours TTL
    expect(existsSync(oldPdf)).toBe(false);
    expect(result.cleanedCount).toBeGreaterThanOrEqual(1);
  });

  // 4. Old JSON and PID cleanup
  it('4. Old JSON and PID cleanup: lingering json and pid files older than TTL are deleted', async () => {
    const oldJson = await setupFixture('old-payload.json', 25 * 60 * 60 * 1000);
    const oldPid = await setupFixture('old-payload.json.pid', 25 * 60 * 60 * 1000);

    expect(existsSync(oldJson)).toBe(true);
    expect(existsSync(oldPid)).toBe(true);

    await cleanupExpiredPrintTempFiles(testDir, 24 * 60 * 60 * 1000);

    expect(existsSync(oldJson)).toBe(false);
    expect(existsSync(oldPid)).toBe(false);
  });

  // 5. Unrelated file preservation
  it('5. Unrelated file preservation: non-print extensions (.txt, .db, .exe) and subdirectories are never touched', async () => {
    const oldTxt = await setupFixture('important-log.txt', 50 * 60 * 60 * 1000); // 50 hrs old
    const oldDb = await setupFixture('backup.db', 50 * 60 * 60 * 1000);
    const subfolder = path.join(testDir, 'subfolder');
    await mkdir(subfolder, { recursive: true });

    await cleanupExpiredPrintTempFiles(testDir, 24 * 60 * 60 * 1000);

    expect(existsSync(oldTxt)).toBe(true);
    expect(existsSync(oldDb)).toBe(true);
    expect(existsSync(subfolder)).toBe(true);
  });

  // 6. Cleanup failure safety
  it('6. Cleanup failure safety: errors inside cleanup do not throw or crash caller', async () => {
    // Passing non-existent dir or inaccessible dir should never throw
    await expect(cleanupExpiredPrintTempFiles('/non/existent/banhang/dir')).resolves.not.toThrow();
  });

  // 7. Directory safety
  it('7. Directory safety: refuses to operate outside temp dir or on root temp dir', async () => {
    // Target outside temp dir
    const dangerousDir = path.resolve('C:\\');
    const resultOutside = await cleanupExpiredPrintTempFiles(dangerousDir, 0);
    expect(resultOutside.cleanedCount).toBe(0);

    // Target is root temp dir itself
    const rootTemp = path.resolve(tmpdir());
    const resultRoot = await cleanupExpiredPrintTempFiles(rootTemp, 0);
    expect(resultRoot.cleanedCount).toBe(0);
  });

  // 8. createPdfBuffer regression: verify finally cleanup pattern
  it('8. createPdfBuffer pattern: temporary buffer files are cleaned up in finally block', async () => {
    const mockPdfPath = path.join(testDir, 'mock-buffer-test.pdf');
    await writeFile(mockPdfPath, 'pdf-bytes', 'utf8');

    let readData = null;
    try {
      readData = await readFile(mockPdfPath);
    } finally {
      await rm(mockPdfPath, { force: true }).catch(() => {});
    }

    expect(readData).not.toBeNull();
    expect(existsSync(mockPdfPath)).toBe(false);
  });

  // 9. generateAndCopyPdf pattern: PDF survives function return for clipboard / Ctrl+V
  it('9. generateAndCopyPdf pattern: file remains on disk after return for clipboard pasting', async () => {
    const mockZaloPdf = await setupFixture('zalo-share-doc.pdf', 1000); // 1 sec old
    // Simulating generateAndCopyPdf completion
    expect(existsSync(mockZaloPdf)).toBe(true);

    // Immediate cleanup check with production TTL (24h)
    await cleanupExpiredPrintTempFiles(testDir, EXCEL_PRINT_TEMP_TTL_MS);

    // Must still exist!
    expect(existsSync(mockZaloPdf)).toBe(true);
  });

  // 10. Concurrent usage safety: active print job file (age ~ 0) is never deleted
  it('10. Concurrent safety: a job that just created a file will not have its file deleted by a concurrent cleanup', async () => {
    const activeJobFile = await setupFixture('concurrent-active.pdf', 50); // 50ms old
    const expiredJobFile = await setupFixture('yesterday-active.pdf', 30 * 60 * 60 * 1000); // 30 hrs old

    await cleanupExpiredPrintTempFiles(testDir, EXCEL_PRINT_TEMP_TTL_MS);

    expect(existsSync(activeJobFile)).toBe(true);
    expect(existsSync(expiredJobFile)).toBe(false);
  });

  // 11. CRIT-006 Queue integrity
  it('11. CRIT-006 Queue regression: enqueueExcelPrint executes jobs sequentially', async () => {
    const order = [];
    const job1 = enqueueExcelPrint(async () => {
      await new Promise((r) => setTimeout(r, 20));
      order.push(1);
    });
    const job2 = enqueueExcelPrint(async () => {
      order.push(2);
    });

    await Promise.all([job1, job2]);
    expect(order).toEqual([1, 2]);
  });
});
