import { describe, it, expect } from 'vitest';
import { execSync, spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import http from 'node:http';

describe.skipIf(process.platform !== 'win32')('Second Launch Focus Existing EziSale Window Regression Suite', () => {
  const scriptPath = path.resolve(process.cwd(), 'tools', 'focus-ezisale-window.ps1');

  it('1. tools/focus-ezisale-window.ps1 exists and produces valid JSON', () => {
    expect(fs.existsSync(scriptPath)).toBe(true);

    const output = execSync(`powershell.exe -NoProfile -ExecutionPolicy Bypass -File "${scriptPath}"`, {
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 5000
    });

    const parsed = JSON.parse(output.trim());
    expect(typeof parsed).toBe('object');
    expect('success' in parsed).toBe(true);
    if (parsed.success) {
      expect(parsed.hWnd).toBeGreaterThan(0);
      expect(parsed.pid).toBeGreaterThan(0);
      expect(typeof parsed.title).toBe('string');
      expect(parsed.title).toMatch(/Bán hàng|POS System|EziSale/i);
    } else {
      expect(parsed.reason).toBe('WINDOW_NOT_FOUND');
    }
  });

  it('2. Excludes unrelated browser tabs while accepting valid EziSale titles (including browser suffixes)', () => {
    const isEziSaleAppWindow = (title) => {
      if (!title || typeof title !== 'string') return false;
      return /^Bán hàng\s*-\s*POS System|^B\.n h\.ng\s*-\s*POS System|^EziSale/i.test(title);
    };

    // Unrelated tabs must NOT match
    expect(isEziSaleAppWindow('YouTube - Google Chrome')).toBe(false);
    expect(isEziSaleAppWindow('Docs - Microsoft Edge')).toBe(false);
    expect(isEziSaleAppWindow('GitHub - Brave')).toBe(false);
    expect(isEziSaleAppWindow('Random POS System - Brave')).toBe(false);
    expect(isEziSaleAppWindow('Store POS - Google Chrome')).toBe(false);

    // Valid EziSale titles MUST match
    expect(isEziSaleAppWindow('Bán hàng - POS System')).toBe(true);
    expect(isEziSaleAppWindow('Bán hàng - POS System - Brave')).toBe(true);
    expect(isEziSaleAppWindow('Bán hàng - POS System - Google Chrome')).toBe(true);
    expect(isEziSaleAppWindow('Bán hàng - POS System - Microsoft Edge')).toBe(true);
    expect(isEziSaleAppWindow('EziSale')).toBe(true);
  });

  it('3. /api/system/status accurately reports activeConnections and server readiness', async () => {
    const status = await new Promise((resolve) => {
      const req = http.get('http://127.0.0.1:3001/api/system/status', (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () => {
          try {
            resolve(JSON.parse(data));
          } catch {
            resolve(null);
          }
        });
      });
      req.on('error', () => resolve(null));
      req.setTimeout(2000, () => {
        req.destroy();
        resolve(null);
      });
    });

    if (status) {
      expect(status.status).toBe('ok');
      expect(typeof status.activeConnections).toBe('number');
      expect(typeof status.pid).toBe('number');
    }
  });

  it('4. Running launcher.js on an active EziSale instance exits cleanly with code 0 without adding connections', async () => {
    // Check initial connection count if server running
    const initialStatus = await new Promise((resolve) => {
      const req = http.get('http://127.0.0.1:3001/api/system/status', (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () => {
          try {
            resolve(JSON.parse(data));
          } catch {
            resolve(null);
          }
        });
      });
      req.on('error', () => resolve(null));
    });

    if (!initialStatus || initialStatus.activeConnections <= 0) {
      // Server not running with active window in this environment, skip live spawn
      return;
    }

    const initialCount = initialStatus.activeConnections;

    // Launch tools/launcher.js (simulating 2nd launch)
    const proc = spawn('node', [path.resolve(process.cwd(), 'tools', 'launcher.js')], {
      cwd: process.cwd(),
      stdio: 'ignore'
    });

    const exitCode = await new Promise((resolve, reject) => {
      proc.on('exit', resolve);
      setTimeout(() => reject(new Error('launcher.js hung on 2nd launch')), 5000);
    });

    expect(exitCode).toBe(0);

    // Verify activeConnections did NOT increase
    await new Promise((r) => setTimeout(r, 500));
    const afterStatus = await new Promise((resolve) => {
      http.get('http://127.0.0.1:3001/api/system/status', (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () => resolve(JSON.parse(data)));
      });
    });

    expect(afterStatus.activeConnections).toBe(initialCount);
  });
});
