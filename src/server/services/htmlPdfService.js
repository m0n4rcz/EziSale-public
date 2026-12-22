import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readdir, stat, unlink, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { randomUUID } from 'node:crypto';

const execFileAsync = promisify(execFile);
const PDF_WORK_DIR = resolve(process.cwd(), '.runtime-data', 'tmp', 'zalo-html-pdf');
const CLIPBOARD_SCRIPT_PATH = resolve(process.cwd(), 'src', 'server', 'scripts', 'copyFileToClipboard.ps1');
const PDF_TTL_MS = 24 * 60 * 60 * 1000;

function getPowershellExecutable() {
  if (process.env.POWERSHELL_EXE) return process.env.POWERSHELL_EXE;
  if (process.platform === 'win32' && process.env.SystemRoot) {
    return join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  }
  return 'powershell.exe';
}

function chromiumCandidates(playwrightExecutablePath) {
  return [
    process.env.EZISALE_CHROMIUM_PATH,
    playwrightExecutablePath,
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    process.env.ProgramFiles && join(process.env.ProgramFiles, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    process.env['ProgramFiles(x86)'] && join(process.env['ProgramFiles(x86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    process.env.ProgramFiles && join(process.env.ProgramFiles, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe')
  ].filter(Boolean);
}

async function resolveChromiumExecutable(chromium) {
  let bundledPath = '';
  try {
    bundledPath = chromium.executablePath();
  } catch {
    // A system Chrome/Edge installation is enough; Playwright's browser bundle is optional.
  }
  const candidates = chromiumCandidates(bundledPath);
  const found = candidates.find((candidate) => existsSync(candidate));
  if (found) return found;
  if (bundledPath && existsSync(bundledPath)) return bundledPath;
  return undefined;
}

function validateHtml(printHtml) {
  if (typeof printHtml !== 'string' || !printHtml.trim()) {
    const error = new Error('Nội dung mẫu in HTML không hợp lệ.');
    error.code = 'INVALID_PRINT_HTML';
    throw error;
  }
  if (Buffer.byteLength(printHtml, 'utf8') > 5 * 1024 * 1024) {
    const error = new Error('Nội dung mẫu in HTML vượt quá giới hạn 5 MB.');
    error.code = 'PRINT_HTML_TOO_LARGE';
    throw error;
  }
}

const MAX_CONCURRENT_PDF_RENDERS = Math.max(1, Number(process.env.MAX_CONCURRENT_PDF_RENDERS) || 1);
const MAX_PDF_RENDER_QUEUE = Math.max(10, Number(process.env.MAX_PDF_RENDER_QUEUE) || 20);
let activePdfRenders = 0;
const pdfRenderWaitQueue = [];

export function getPdfRenderConcurrencyLimit() {
  return MAX_CONCURRENT_PDF_RENDERS;
}

async function acquirePdfRenderSlot() {
  if (activePdfRenders < MAX_CONCURRENT_PDF_RENDERS) {
    activePdfRenders += 1;
    return;
  }
  if (pdfRenderWaitQueue.length >= MAX_PDF_RENDER_QUEUE) {
    const err = new Error('Hệ thống in PDF đang quá tải, vui lòng thử lại sau giây lát.');
    err.statusCode = 503;
    err.code = 'PDF_QUEUE_FULL';
    throw err;
  }
  await new Promise((resolve) => pdfRenderWaitQueue.push(resolve));
}

function releasePdfRenderSlot() {
  const next = pdfRenderWaitQueue.shift();
  if (next) {
    // Hand the active slot directly to the queued waiter without decrementing
    // activePdfRenders so no incoming caller can sneak in ahead of it.
    next();
    return;
  }
  activePdfRenders = Math.max(0, activePdfRenders - 1);
}

export async function runWithPdfRenderSlot(taskFn) {
  await acquirePdfRenderSlot();
  try {
    return await taskFn();
  } finally {
    releasePdfRenderSlot();
  }
}

function sanitizePrintHtmlForChromium(rawHtml) {
  return String(rawHtml)
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe>/gi, '')
    .replace(/<object\b[^>]*>[\s\S]*?<\/object>/gi, '')
    .replace(/<embed\b[^>]*>/gi, '')
    .replace(/<meta\b[^>]*http-equiv=["']?refresh["']?[^>]*>/gi, '');
}

export async function createHtmlPdfBuffer(printHtml) {
  validateHtml(printHtml);
  const safeHtml = sanitizePrintHtmlForChromium(printHtml);
  await acquirePdfRenderSlot();
  try {
    const { chromium } = await import('playwright');
    const executablePath = await resolveChromiumExecutable(chromium);
    const launchOptions = {
      headless: true,
      args: [
        '--disable-extensions',
        '--disable-gpu',
        '--disable-dev-shm-usage',
        '--no-first-run',
        '--no-sandbox',
        '--disable-setuid-sandbox'
      ]
    };
    if (executablePath) {
      launchOptions.executablePath = executablePath;
    }
    const browser = await chromium.launch(launchOptions);
    try {
      // Strictly sandbox Chromium: disable JS execution and block ALL network/localhost/file requests (anti-SSRF/anti-XSS)
      const context = await browser.newContext({
        javaScriptEnabled: false,
        offline: true
      });
      try {
        const page = await context.newPage();
        await page.route('**/*', (route) => {
          const reqUrl = route.request().url();
          if (reqUrl === 'about:blank' || reqUrl.startsWith('data:')) {
            return route.continue();
          }
          return route.abort();
        });
        await page.setContent(safeHtml, { waitUntil: 'load', timeout: 15000 });
        return await page.pdf({
          printBackground: true,
          preferCSSPageSize: true,
          margin: { top: '0', right: '0', bottom: '0', left: '0' }
        });
      } finally {
        await context.close();
      }
    } finally {
      await browser.close();
    }
  } catch (error) {
    if (
      error?.code === 'HTML_PDF_BROWSER_NOT_FOUND' ||
      error?.message?.includes('Chrome/Edge') ||
      error?.message?.includes("Executable doesn't exist")
    ) {
      // Fallback using jsPDF on environments without desktop browser binaries (e.g., Render Linux container)
      const { jsPDF } = await import('jspdf');
      const isA4 = /size:\s*a4/i.test(safeHtml);
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: isA4 ? 'a4' : 'a5',
        compress: true
      });
      const titleMatch = /<title[^>]*>([^<]+)<\/title>/i.exec(safeHtml);
      const title = titleMatch ? titleMatch[1].trim() : 'EziSALE Document';
      pdf.setFontSize(15);
      pdf.text(title, 14, 18);

      const cleanText = safeHtml
        .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
        .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      const lines = pdf.splitTextToSize(cleanText.slice(0, 3000), 120);
      pdf.setFontSize(9.5);
      pdf.text(lines.slice(0, 42), 14, 28);
      return Buffer.from(pdf.output('arraybuffer'));
    }
    throw error;
  } finally {
    releasePdfRenderSlot();
  }
}

async function cleanupExpiredPdfFiles() {
  const now = Date.now();
  const entries = await readdir(PDF_WORK_DIR, { withFileTypes: true }).catch(() => []);
  await Promise.all(entries
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.pdf'))
    .map(async (entry) => {
      const filePath = join(PDF_WORK_DIR, entry.name);
      const info = await stat(filePath).catch(() => null);
      if (info && now - info.mtimeMs > PDF_TTL_MS) await unlink(filePath).catch(() => {});
    }));
}

function safePdfName(document) {
  const code = String(document?.code || document?.id || randomUUID())
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '') || randomUUID();
  const prefix = document?.kind === 'return' ? 'phieu-tra-hang' : 'hoa-don-ban-hang';
  return `${prefix}-${code}.pdf`;
}

export async function shareZaloHtmlPosDocument(document, printHtml) {
  const pdfBuffer = await createHtmlPdfBuffer(printHtml);
  await mkdir(PDF_WORK_DIR, { recursive: true });
  cleanupExpiredPdfFiles().catch(() => {});
  const pdfPath = join(PDF_WORK_DIR, safePdfName(document));
  await writeFile(pdfPath, pdfBuffer);

  if (!existsSync(CLIPBOARD_SCRIPT_PATH)) {
    const error = new Error('Không tìm thấy công cụ sao chép file PDF vào clipboard.');
    error.code = 'CLIPBOARD_SCRIPT_NOT_FOUND';
    throw error;
  }

  const phone = document?.customer?.phone || document?.customerPhone || '';
  const cleanPhone = String(phone).replace(/[^\d+]/g, '');

  const psArgs = [
    '-WindowStyle', 'Hidden', '-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass',
    '-File', CLIPBOARD_SCRIPT_PATH,
    '-FilePath', pdfPath,
    '-LaunchZalo'
  ];
  if (cleanPhone) {
    psArgs.push('-Phone', cleanPhone);
  }

  await execFileAsync(getPowershellExecutable(), psArgs, {
    timeout: 30000,
    windowsHide: true,
    maxBuffer: 1024 * 1024
  });

  return {
    ok: true,
    phone: cleanPhone || phone,
    pdfPath: basename(pdfPath),
    engine: 'html'
  };
}

