import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';

const TEST_PORT = 3198;
const TEMP_DB_DIR = path.resolve(process.cwd(), '.runtime-data', 'tmp');
const TEMP_DB_FILE = path.join(TEMP_DB_DIR, `test-shutdown-${Date.now()}.sqlite`);

function waitForServer(port, maxAttempts = 150, proc = null) {
  return new Promise((resolve, reject) => {
    let attempts = 0;
    let stderrOutput = '';
    if (proc && proc.stderr) {
      proc.stderr.on('data', (c) => (stderrOutput += c.toString()));
    }
    if (proc) {
      proc.on('exit', (code, signal) => {
        reject(new Error(`Server process exited prematurely on port ${port} with code ${code} signal ${signal}. Stderr: ${stderrOutput}`));
      });
    }

    const check = () => {
      attempts++;
      const req = http.get(`http://127.0.0.1:${port}/api/system/status`, (res) => {
        if (res.statusCode === 200) {
          resolve(true);
        } else {
          retry();
        }
      });
      req.on('error', retry);
    };

    const retry = () => {
      if (attempts >= maxAttempts) {
        reject(new Error(`Server failed to start on port ${port} after ${maxAttempts} attempts (${maxAttempts * 100}ms). Stderr: ${stderrOutput}`));
      } else {
        setTimeout(check, 100);
      }
    };

    check();
  });
}

function getSystemStatus(port) {
  return new Promise((resolve, reject) => {
    http.get(`http://127.0.0.1:${port}/api/system/status`, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          reject(e);
        }
      });
    }).on('error', reject);
  });
}

function openRealSseConnection(port) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      `http://127.0.0.1:${port}/api/heartbeat`,
      {
        headers: {
          Accept: 'text/event-stream',
          Connection: 'keep-alive'
        }
      },
      (res) => {
        resolve({
          req,
          res,
          statusCode: res.statusCode,
          headers: res.headers,
          close: () => {
            req.destroy();
          }
        });
      }
    );
    req.on('error', reject);
    req.end();
  });
}

describe('Auto-Shutdown & Heartbeat Lifecycle Real HTTP Integration Suite', () => {
  beforeAll(() => {
    if (!fs.existsSync(TEMP_DB_DIR)) {
      fs.mkdirSync(TEMP_DB_DIR, { recursive: true });
    }
  });

  afterAll(() => {
    try {
      if (fs.existsSync(TEMP_DB_FILE)) {
        fs.rmSync(TEMP_DB_FILE, { force: true });
      }
    } catch {}
  });

  it('1. Real HTTP Server tracks activeConnections accurately across multi-client connect/disconnect', async () => {
    const serverProc = spawn('node', ['./src/server/index.js'], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        POS_API_PORT: String(TEST_PORT),
        POS_DATA_FILE: TEMP_DB_FILE, // Strict Requirement 14: Use temp DB
        FORCE_AUTO_SHUTDOWN: 'true',
        AUTO_SHUTDOWN_GRACE_MS: '500'
      },
      stdio: 'pipe'
    });

    try {
      await waitForServer(TEST_PORT, 150, serverProc);

      // Baseline status
      let status = await getSystemStatus(TEST_PORT);
      expect(status.status).toBe('ok');
      expect(status.activeConnections).toBe(0);

      // Connect Client 1
      const client1 = await openRealSseConnection(TEST_PORT);
      expect(client1.statusCode).toBe(200);
      expect(client1.headers['content-type']).toContain('text/event-stream');

      await new Promise((r) => setTimeout(r, 100));
      status = await getSystemStatus(TEST_PORT);
      expect(status.activeConnections).toBe(1);

      // Connect Client 2 (duplicate/secondary tab)
      const client2 = await openRealSseConnection(TEST_PORT);
      await new Promise((r) => setTimeout(r, 100));
      status = await getSystemStatus(TEST_PORT);
      expect(status.activeConnections).toBe(2);

      // Disconnect Client 1 (Requirement 1 & 7: Closing 1 tab while another remains must not shutdown)
      client1.close();
      await new Promise((r) => setTimeout(r, 200));

      status = await getSystemStatus(TEST_PORT);
      expect(status.activeConnections).toBe(1);
      expect(status.gracePeriodActive).toBe(false);

      // Disconnect Client 2 (All tabs now closed)
      client2.close();
      await new Promise((r) => setTimeout(r, 200));

      status = await getSystemStatus(TEST_PORT);
      expect(status.activeConnections).toBe(0);
      expect(status.gracePeriodActive).toBe(true);

      // Reconnect Client 3 within grace period (Requirement 4 & 5: Tab refresh / navigation)
      const client3 = await openRealSseConnection(TEST_PORT);
      await new Promise((r) => setTimeout(r, 200));

      status = await getSystemStatus(TEST_PORT);
      expect(status.activeConnections).toBe(1);
      expect(status.gracePeriodActive).toBe(false); // Grace period was cancelled!

      // Disconnect Client 3 and wait for graceful auto-shutdown
      client3.close();

      // Production waits 5s; the test uses a short configurable grace period.
      const exitPromise = new Promise((resolve) => {
        serverProc.on('exit', (code, signal) => {
          resolve({ code, signal });
        });
      });

      const exitResult = await Promise.race([
        exitPromise,
        new Promise((_, reject) => setTimeout(() => reject(new Error('Server did not exit within timeout')), 9000))
      ]);

      expect(exitResult.code).toBe(0);
    } finally {
      try {
        serverProc.kill();
      } catch {}
    }
  }, 25000);

  it('2. POST /api/shutdown initiates graceful shutdown on localhost and returns 200', async () => {
    const shutdownPort = 3197;
    const serverProc = spawn('node', ['./src/server/index.js'], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        POS_API_PORT: String(shutdownPort),
        POS_DATA_FILE: TEMP_DB_FILE,
        FORCE_AUTO_SHUTDOWN: 'true'
      },
      stdio: 'pipe'
    });

    try {
      await waitForServer(shutdownPort, 150, serverProc);

      const postData = await new Promise((resolve, reject) => {
        const req = http.request(
          `http://127.0.0.1:${shutdownPort}/api/shutdown`,
          {
            method: 'POST'
          },
          (res) => {
            let data = '';
            res.on('data', (c) => (data += c));
            res.on('end', () => resolve({ statusCode: res.statusCode, body: JSON.parse(data) }));
          }
        );
        req.on('error', reject);
        req.end();
      });

      expect(postData.statusCode).toBe(200);
      expect(postData.body.success).toBe(true);

      const exitPromise = new Promise((resolve) => {
        serverProc.on('exit', (code) => resolve(code));
      });

      const exitCode = await Promise.race([
        exitPromise,
        new Promise((_, reject) => setTimeout(() => reject(new Error('Server failed to exit after /api/shutdown')), 5000))
      ]);

      expect(exitCode).toBe(0);
    } finally {
      try {
        serverProc.kill();
      } catch {}
    }
  }, 25000);

  it('3. cleanupExpiredPreviewFiles(0) safely cleans temporary preview files during shutdown', async () => {
    const { cleanupExpiredPreviewFiles, EXCEL_PREVIEW_WORK_DIR } = await import('../server/services/printPayloadService.js');
    if (!fs.existsSync(EXCEL_PREVIEW_WORK_DIR)) {
      fs.mkdirSync(EXCEL_PREVIEW_WORK_DIR, { recursive: true });
    }

    const testFile = path.join(EXCEL_PREVIEW_WORK_DIR, `test-preview-${Date.now()}.pdf`);
    fs.writeFileSync(testFile, 'dummy preview content');
    expect(fs.existsSync(testFile)).toBe(true);

    await new Promise((r) => setTimeout(r, 50));
    const result = await cleanupExpiredPreviewFiles(0);
    expect(result.cleanedCount).toBeGreaterThanOrEqual(1);
    expect(fs.existsSync(testFile)).toBe(false);
  });
});
