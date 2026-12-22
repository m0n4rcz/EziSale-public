import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';

describe('Static Serving & Robots.txt Regression Tests', () => {
  let serverProcess;
  const testPort = 3091;
  const baseUrl = `http://127.0.0.1:${testPort}`;

  beforeAll(async () => {
    const serverPath = resolve(process.cwd(), 'src/server/index.js');
    serverProcess = spawn(process.execPath, [serverPath], {
      env: {
        ...process.env,
        POS_API_PORT: String(testPort),
        PORT: String(testPort),
        HOST: '127.0.0.1'
      },
      stdio: ['ignore', 'pipe', 'pipe']
    });

    // Wait until server is listening
    await new Promise((resolve, reject) => {
      let stderrOutput = '';
      if (serverProcess.stderr) {
        serverProcess.stderr.on('data', (chunk) => {
          stderrOutput += chunk.toString();
        });
      }

      serverProcess.on('exit', (code, signal) => {
        clearTimeout(timer);
        reject(new Error(`Test server exited prematurely with code ${code} signal ${signal}. Stderr: ${stderrOutput}`));
      });

      const timer = setTimeout(() => {
        reject(new Error(`Test server failed to start within 20s. Stderr: ${stderrOutput}`));
      }, 20000);

      serverProcess.stdout.on('data', (chunk) => {
        if (chunk.toString().includes('POS API listening')) {
          clearTimeout(timer);
          resolve();
        }
      });

      serverProcess.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });
  }, 25000);

  afterAll(async () => {
    if (serverProcess) {
      serverProcess.kill('SIGTERM');
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
  });

  it('1. GET /robots.txt returns 200 OK with text/plain content and correct crawler rules', async () => {
    const res = await fetch(`${baseUrl}/robots.txt`);
    expect(res.status).toBe(200);
    const contentType = res.headers.get('content-type') || '';
    expect(contentType).toContain('text/plain');

    const body = await res.text();
    expect(body).toContain('User-agent: *');
    expect(body).toContain('Disallow: /api/');
    expect(body).not.toContain('<!doctype html>');
  });

  it('2. GET /llms.txt returns 404 NOT FOUND and does not return HTML index', async () => {
    const res = await fetch(`${baseUrl}/llms.txt`);
    expect(res.status).toBe(404);
    const contentType = res.headers.get('content-type') || '';
    expect(contentType).not.toContain('text/html');

    const data = await res.json();
    expect(data.error).toBe('NOT_FOUND');
  });

  it('3. GET /ai-catalog.json returns 404 NOT FOUND and does not return HTML index', async () => {
    const res = await fetch(`${baseUrl}/ai-catalog.json`);
    expect(res.status).toBe(404);
    const contentType = res.headers.get('content-type') || '';
    expect(contentType).not.toContain('text/html');

    const data = await res.json();
    expect(data.error).toBe('NOT_FOUND');
  });

  it('4. GET SPA client routes (without file extensions) still return index.html', async () => {
    const res = await fetch(`${baseUrl}/sales`);
    expect(res.status).toBe(200);
    const contentType = res.headers.get('content-type') || '';
    expect(contentType).toContain('text/html');

    const body = await res.text();
    expect(body).toContain('<!doctype html>');
    expect(body).toContain('id="root"');
  });

  it('5. GET /api/system/status remains functional', async () => {
    const res = await fetch(`${baseUrl}/api/system/status`);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.status).toBe('ok');
  });

  it('6. Responses include all required security headers (CSP, COOP, X-Frame-Options, X-Content-Type-Options, Referrer-Policy)', async () => {
    const res = await fetch(`${baseUrl}/sales`);
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
    expect(res.headers.get('x-frame-options')).toBe('SAMEORIGIN');
    expect(res.headers.get('cross-origin-opener-policy')).toBe('same-origin-allow-popups');

    const csp = res.headers.get('content-security-policy') || '';
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-src 'self' data: blob:");
    expect(csp).toContain("frame-ancestors 'self'");
    expect(csp).toContain("img-src 'self' data: blob: https:");
  });

  it('7. HSTS header is sent when request is over HTTPS via x-forwarded-proto', async () => {
    const res = await fetch(`${baseUrl}/sales`, {
      headers: {
        'x-forwarded-proto': 'https'
      }
    });
    expect(res.headers.get('strict-transport-security')).toContain('max-age=31536000; includeSubDomains');
  });

  it('8. Served index.html contains meta description tag for SEO', async () => {
    const res = await fetch(`${baseUrl}/`);
    const body = await res.text();
    expect(body).toContain('<meta name="description"');
    expect(body).toContain('content="EziSALE');
  });
});
