/** @vitest-environment node */
import { describe, expect, it } from 'vitest';
import { readFileSync, copyFileSync, unlinkSync, existsSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';

describe('Return Print Date Formatting Regression (BUG A)', () => {
  const scriptPath = resolve(process.cwd(), 'src/server/scripts/printExcelTemplate.ps1');
  const templatePath = resolve(process.cwd(), 'Template/Phieu_Tra_Hang.xlsx');

  it('LEVEL 1: Set-DateTextValue in printExcelTemplate.ps1 forces NumberFormat to "@" before assigning date', () => {
    const scriptContent = readFileSync(scriptPath, 'utf8');

    // Verify Set-DateTextValue definition
    const funcMatch = scriptContent.match(/function\s+Set-DateTextValue\s*\{([\s\S]*?)\n\}/);
    expect(funcMatch, 'Set-DateTextValue function must exist').toBeTruthy();

    const funcBody = funcMatch[1];
    // Must contain unconditional target.NumberFormat = "@"
    expect(funcBody).toContain('$target.NumberFormat = "@"');
    // Must NOT contain the old conditional General check that skipped '#,##0'
    expect(funcBody).not.toContain('$currentFmt -eq "General"');
    // Must call Set-ExcelValue after setting format
    const formatIndex = funcBody.indexOf('$target.NumberFormat = "@"');
    const setValIndex = funcBody.indexOf('Set-ExcelValue');
    expect(formatIndex).toBeGreaterThan(-1);
    expect(setValIndex).toBeGreaterThan(formatIndex);
  });

  it('LEVEL 2 (LIVE EXCEL COM): G3:H3 in Phieu_Tra_Hang.xlsx with NumberFormat "#,##0" outputs "08/09/2026" not 46243 / "46,243"', () => {
    expect(existsSync(templatePath), 'Template/Phieu_Tra_Hang.xlsx must exist').toBe(true);

    const tempTemplatePath = join(tmpdir(), `test_template_phieu_tra_hang_${Date.now()}.xlsx`);
    const tempOutputPath = join(tmpdir(), `test_output_phieu_tra_hang_${Date.now()}.xlsx`);
    const tempPayloadPath = join(tmpdir(), `test_payload_phieu_tra_hang_${Date.now()}.json`);

    copyFileSync(templatePath, tempTemplatePath);

    const payload = {
      templatePath: tempTemplatePath,
      outputPath: tempOutputPath,
      templateName: 'Phieu_Tra_Hang.xlsx',
      businessKind: 'return',
      date: '08/09/2026',
      header: {
        date: '08/09/2026',
        customerName: 'A THANH HAI AU - CHI CÂM',
        address: 'Bến Lức, Long An',
        phone: '0901234567'
      },
      sections: [
        {
          key: 'return',
          title: 'TRẢ HÀNG',
          lines: [
            {
              index: 1,
              productName: 'Gạch Catalan 60x60 bóng kiếng',
              unit: 'hộp',
              quantity: 1,
              unitPrice: 120000,
              discountAmount: 0,
              lineTotal: 120000
            }
          ],
          totalAmount: 120000
        }
      ],
      summary: {
        returnTotal: 120000,
        exchangeTotal: 0,
        balanceAmount: 120000,
        paymentMethod: 'Tiền mặt',
        paidAmount: 120000
      }
    };

    writeFileSync(tempPayloadPath, JSON.stringify(payload), 'utf8');

    try {
      execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath, '-PayloadPath', tempPayloadPath], {
        encoding: 'utf8',
        timeout: 30000
      });

      expect(existsSync(tempOutputPath), 'Output workbook must be created').toBe(true);

      // Verify cell G3 directly via PowerShell COM
      const checkScript = `
        $excel = New-Object -ComObject Excel.Application
        $excel.Visible = $false
        $excel.DisplayAlerts = $false
        try {
          $wb = $excel.Workbooks.Open('${tempOutputPath.replace(/\\/g, '\\\\')}')
          $ws = $wb.Worksheets.Item(1)
          $cellG3 = $ws.Range("G3")
          $result = [PSCustomObject]@{
            Format = [string]$cellG3.NumberFormat
            Value2 = [string]$cellG3.Value2
            Text = [string]$cellG3.Text
          }
          $wb.Close($false)
          Write-Output ($result | ConvertTo-Json -Compress)
        } finally {
          $excel.Quit()
          [System.Runtime.Interopservices.Marshal]::ReleaseComObject($excel) | Out-Null
          [System.GC]::Collect()
          [System.GC]::WaitForPendingFinalizers()
        }
      `;

      const output = execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', checkScript], {
        encoding: 'utf8',
        timeout: 30000
      }).trim();

      const parsed = JSON.parse(output);
      expect(parsed.Format).toBe('@');
      expect(parsed.Value2).toBe('08/09/2026');
      expect(parsed.Text).toBe('08/09/2026');
      // Proves historical bug is eliminated:
      expect(parsed.Value2).not.toBe('46243');
      expect(parsed.Text).not.toBe('46,243');
    } finally {
      [tempTemplatePath, tempOutputPath, tempPayloadPath, `${tempPayloadPath}.pid`].forEach((f) => {
        if (existsSync(f)) {
          try { unlinkSync(f); } catch { }
        }
      });
    }
  }, 25000);
});
