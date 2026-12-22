import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  POS_PRINT_TEMPLATES,
  buildPosPrintPayload,
  buildPaymentReceiptPayload,
  buildCustomerHistoryPrintPayload,
  buildCustomerDebtStatementPayload,
  buildCustomerDebtSummaryPayload
} from '../server/services/printPayloadService.js';

describe('3-Layer Paper Size Protection Regression', () => {
  const scriptPath = resolve(process.cwd(), 'src', 'server', 'scripts', 'printExcelTemplate.ps1');

  it('verifies script file exists and has UTF-8 BOM', () => {
    expect(existsSync(scriptPath)).toBe(true);
    const buf = readFileSync(scriptPath);
    expect(buf[0]).toBe(0xef);
    expect(buf[1]).toBe(0xbb);
    expect(buf[2]).toBe(0xbf);
  });

  it('verifies Layer 1: MapPaperSize is disabled after Excel COM initialization', () => {
    const text = readFileSync(scriptPath, 'utf8');
    expect(text).toMatch(/\$excel\.MapPaperSize\s*=\s*\$false/i);
  });

  it('verifies Layer 2: Explicit PaperSize and Orientation in Apply-SafePrintPagination for A4 reports', () => {
    const text = readFileSync(scriptPath, 'utf8');

    // lichsu.xlsx: PaperSize = 9 (xlPaperA4), Orientation = 1 (xlPortrait)
    expect(text).toMatch(/lichsu\.xlsx[\s\S]*?\$Worksheet\.PageSetup\.PaperSize\s*=\s*9/);
    expect(text).toMatch(/lichsu\.xlsx[\s\S]*?\$Worksheet\.PageSetup\.Orientation\s*=\s*1/);

    // bangkecongnonew.xlsx: PaperSize = 9 (xlPaperA4), Orientation = 2 (xlLandscape)
    expect(text).toMatch(/bangkecongnonew\.xlsx[\s\S]*?\$Worksheet\.PageSetup\.PaperSize\s*=\s*9/);
    expect(text).toMatch(/bangkecongnonew\.xlsx[\s\S]*?\$Worksheet\.PageSetup\.Orientation\s*=\s*2/);

    // baocaocongno.xlsx: PaperSize = 9 (xlPaperA4), Orientation = 2 (xlLandscape)
    expect(text).toMatch(/baocaocongno\.xlsx[\s\S]*?\$Worksheet\.PageSetup\.PaperSize\s*=\s*9/);
    expect(text).toMatch(/baocaocongno\.xlsx[\s\S]*?\$Worksheet\.PageSetup\.Orientation\s*=\s*2/);
  });

  it('verifies Layer 2: Explicit PaperSize and Orientation in Apply-SafePrintPagination for POS vouchers', () => {
    const text = readFileSync(scriptPath, 'utf8');

    // Receipts: PaperSize = 11 (xlPaperA5), Orientation = 1 (xlPortrait)
    expect(text).toMatch(/if\s*\(\$isReceipt\)[\s\S]*?\$Worksheet\.PageSetup\.PaperSize\s*=\s*11/);
    expect(text).toMatch(/if\s*\(\$isReceipt\)[\s\S]*?\$Worksheet\.PageSetup\.Orientation\s*=\s*1/);

    // Sales and Return POS vouchers: PaperSize = 11 (xlPaperA5), Orientation = 1 (xlPortrait)
    expect(text).toMatch(/phieugiaohang\.xlsx[\s\S]*?\$Worksheet\.PageSetup\.PaperSize\s*=\s*11/);
    expect(text).toMatch(/Phieu_Tra_Hang\.xlsx[\s\S]*?\$Worksheet\.PageSetup\.PaperSize\s*=\s*11/);
  });

  it('verifies document template mapping integrity in printPayloadService', () => {
    expect(POS_PRINT_TEMPLATES.sales).toBe('phieugiaohang.xlsx');
    expect(POS_PRINT_TEMPLATES.return).toBe('Phieu_Tra_Hang.xlsx');
    expect(POS_PRINT_TEMPLATES.receipt).toBe('phieuthu.xlsx');
    expect(POS_PRINT_TEMPLATES.history).toBe('lichsu.xlsx');
    expect(POS_PRINT_TEMPLATES.debtStatement).toBe('bangkecongnonew.xlsx');
    expect(POS_PRINT_TEMPLATES.debtSummary).toBe('baocaocongno.xlsx');

    // Customer history payload
    const histPayload = buildCustomerHistoryPrintPayload({ name: 'Test' }, [{ code: 'HD01', total: 1000 }]);
    expect(histPayload.templateName).toBe('lichsu.xlsx');

    // Debt statement payload
    const stmtPayload = buildCustomerDebtStatementPayload({
      customer: { name: 'Test' },
      rows: []
    });
    expect(stmtPayload.templateName).toBe('bangkecongnonew.xlsx');

    // Debt summary payload
    const summaryPayload = buildCustomerDebtSummaryPayload({
      customers: [],
      summary: {}
    });
    expect(summaryPayload.templateName).toBe('baocaocongno.xlsx');
  });

  it('verifies PowerShell AST parsing of printExcelTemplate.ps1 succeeds with zero errors', () => {
    const psScript = `
      $errs = $null
      $tokens = $null
      [System.Management.Automation.Language.Parser]::ParseFile('${scriptPath.replace(/\\/g, '\\\\')}', [ref]$tokens, [ref]$errs)
      if ($errs.Count -gt 0) {
        $errs | ForEach-Object { Write-Error $_ }
        exit 1
      }
      exit 0
    `;

    expect(() => {
      execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', psScript]);
    }).not.toThrow();
  });
});
