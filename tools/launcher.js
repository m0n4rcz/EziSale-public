import '../src/server/loadEnv.js';
import { spawn, exec, execSync } from 'child_process';
import net from 'net';
import os from 'os';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');
const PORT = Number(process.env.PORT || process.env.POS_API_PORT || 3002);

function checkServerStatus(timeoutMs = 1500) {
  return new Promise((resolve) => {
    const req = http.get(`http://127.0.0.1:${PORT}/api/system/status`, { timeout: timeoutMs }, (res) => {
      if (res.statusCode !== 200) {
        resolve(null);
        return;
      }
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch {
          resolve(null);
        }
      });
    });
    req.on('error', () => resolve(null));
    req.on('timeout', () => {
      req.destroy();
      resolve(null);
    });
  });
}

function focusExistingWindow() {
  if (os.platform() !== 'win32') return false;
  try {
    const scriptPath = path.resolve(__dirname, 'focus-ezisale-window.ps1');
    if (!fs.existsSync(scriptPath)) return false;
    const output = execSync(`powershell.exe -NoProfile -ExecutionPolicy Bypass -File "${scriptPath}"`, {
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 4000
    });
    const parsed = JSON.parse(output.trim());
    return Boolean(parsed && parsed.success === true && parsed.activated === true);
  } catch {
    return false;
  }
}

function getDefaultBrowserExe() {
  try {
    const stdout = execSync('reg query "HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\http\\UserChoice" /v ProgId', { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'] });
    const match = stdout.match(/ProgId\s+REG_SZ\s+(\S+)/);
    if (!match) return null;
    const progId = match[1];

    const cmdOut = execSync(`reg query "HKCR\\${progId}\\shell\\open\\command" /ve`, { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'] });
    const cmdMatch = cmdOut.match(/REG_SZ\s+"([^"]+)"/);
    if (cmdMatch && fs.existsSync(cmdMatch[1])) {
      return cmdMatch[1];
    }
  } catch {
    // ignore
  }
  return null;
}

function findChromiumBrowser() {
  if (os.platform() !== 'win32') return null;

  // 1. Prefer default browser if it is Chromium-based
  const defaultExe = getDefaultBrowserExe();
  if (defaultExe) {
    const lower = defaultExe.toLowerCase();
    if (lower.includes('chrome.exe') || lower.includes('msedge.exe') || lower.includes('brave.exe') || lower.includes('vivaldi.exe') || lower.includes('opera.exe')) {
      return defaultExe;
    }
  }

  const progFiles = process.env['PROGRAMFILES'] || 'C:\\Program Files';
  const progFilesX86 = process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)';
  const localAppData = process.env['LOCALAPPDATA'] || '';

  const candidates = [
    // Brave
    `${progFiles}\\BraveSoftware\\Brave-Browser\\Application\\brave.exe`,
    `${localAppData}\\BraveSoftware\\Brave-Browser\\Application\\brave.exe`,
    // Google Chrome
    `${progFiles}\\Google\\Chrome\\Application\\chrome.exe`,
    `${progFilesX86}\\Google\\Chrome\\Application\\chrome.exe`,
    `${localAppData}\\Google\\Chrome\\Application\\chrome.exe`,
    // Microsoft Edge
    `${progFilesX86}\\Microsoft\\Edge\\Application\\msedge.exe`,
    `${progFiles}\\Microsoft\\Edge\\Application\\msedge.exe`
  ];

  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function log(msg) {
  const line = `[${new Date().toISOString()}] [PID:${process.pid}] ${msg}\n`;
  try {
    fs.appendFileSync(path.resolve(projectRoot, 'launcher.log'), line);
  } catch {}
  console.log(msg);
}

function openBrowser(reason = 'unknown') {
  const url = `http://localhost:${PORT}`;
  const platform = os.platform();
  log(`[Launcher] openBrowser called, reason = ${reason}, url = ${url}`);
  
  if (platform === 'win32') {
    const browserExe = findChromiumBrowser();
    if (browserExe) {
      log(`[Launcher] Launching browser app mode: "${browserExe}" --app="${url}"`);
      try {
        const child = spawn(browserExe, [`--app=${url}`], {
          detached: true,
          stdio: 'ignore'
        });
        child.unref();

        let fallbackTriggered = false;
        const triggerFallback = (detail) => {
          if (fallbackTriggered) return;
          fallbackTriggered = true;
          log(`[Launcher] Browser app mode failed (${detail}). Falling back to default shell open.`);
          exec(`start "" "${url}"`);
        };

        child.on('error', (err) => triggerFallback(err.message));
        child.on('exit', (code) => {
          if (code !== 0) triggerFallback(`exit code ${code}`);
        });
        return;
      } catch (err) {
        log(`[Launcher] Browser spawn error: ${err.message}. Falling back to default shell open.`);
      }
    }
    log(`[Launcher] Executing default browser: start "" "${url}"`);
    exec(`start "" "${url}"`);
  } else if (platform === 'darwin') {
    exec(`open "${url}"`);
  } else {
    exec(`xdg-open "${url}"`);
  }
}

async function waitForServerReady(maxWaitMs = 5000) {
  const startTime = Date.now();
  while (Date.now() - startTime < maxWaitMs) {
    const status = await checkServerStatus(500);
    if (status && status.status === 'ok') {
      return true;
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  return false;
}

async function handleExistingInstance(status) {
  log(`[Launcher] Handling existing instance (activeConnections: ${status.activeConnections})...`);
  if (status.activeConnections > 0) {
    log('[Launcher] activeConnections > 0, attempting to focus existing window...');
    const focused = focusExistingWindow();
    log(`[Launcher] focus result = ${focused}`);
    if (focused) {
      log('[Launcher] Existing window focused successfully. Exiting launcher.');
      process.exit(0);
    } else {
      log('[Launcher] activeConnections > 0 but focus failed. Opening browser fallback...');
      openBrowser('ACTIVE_FOCUS_FAILED');
      setTimeout(() => process.exit(0), 1000);
    }
  } else {
    // activeConnections === 0 (startup grace, reconnect, or 5s shutdown grace)
    log('[Launcher] activeConnections is 0, checking for existing window before opening browser...');
    const focused = focusExistingWindow();
    log(`[Launcher] focus result = ${focused}`);
    if (focused) {
      log('[Launcher] Existing window found and focused. Exiting launcher.');
      process.exit(0);
    } else {
      log('[Launcher] activeConnections is 0 and no window found. Opening browser...');
      openBrowser('ZERO_CONN_NO_WINDOW');
      setTimeout(() => process.exit(0), 1000);
    }
  }
}

function probePortAndStart() {
  const probeServer = net.createServer();

  probeServer.once('error', async (err) => {
    log(`[Launcher] Port probe error on 127.0.0.1:${PORT}: ${err.code}`);
    if (err.code === 'EADDRINUSE') {
      log(`[Launcher] Port 127.0.0.1:${PORT} in use. Re-checking /api/system/status...`);
      const retryStatus = await checkServerStatus(1500);
      if (retryStatus && retryStatus.status === 'ok') {
        await handleExistingInstance(retryStatus);
        return;
      }
      // Port in use but status API did not return ok
      const focused = focusExistingWindow();
      if (focused) {
        log('[Launcher] Existing window focused on EADDRINUSE fallback. Exiting.');
        process.exit(0);
      }
      log('[Launcher] Port in use and window not found. Opening browser...');
      openBrowser('PORT_IN_USE_FALLBACK');
      setTimeout(() => process.exit(0), 1000);
    } else {
      log(`[Launcher] Unexpected probe error: ${err.message}`);
      process.exit(1);
    }
  });

  probeServer.once('listening', () => {
    log(`[Launcher] Port 127.0.0.1:${PORT} is free. Starting backend...`);
    probeServer.close(() => {
      startBackendAndOpenBrowser();
    });
  });

  probeServer.listen(PORT, '127.0.0.1');
}

function startBackendAndOpenBrowser() {
  let backendPid = null;
  const serverPath = path.resolve(projectRoot, 'src', 'server', 'index.js');

  if (os.platform() === 'win32') {
    try {
      const cmd = `powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$p = Start-Process -FilePath 'node.exe' -ArgumentList '${serverPath}' -WorkingDirectory '${projectRoot}' -WindowStyle Hidden -PassThru; $p.Id"`;
      const out = execSync(cmd, { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'] });
      backendPid = parseInt(out.trim(), 10) || null;
      log(`[Launcher] Spawned backend node via Start-Process with PID: ${backendPid}`);
    } catch (e) {
      log(`[Launcher] Start-Process spawn failed: ${e.message}, falling back to spawn`);
    }
  }

  if (!backendPid) {
    const backend = spawn('node', [serverPath], {
      cwd: projectRoot,
      detached: true,
      stdio: 'ignore',
      windowsHide: true
    });
    backendPid = backend.pid;
    log(`[Launcher] Spawned backend node with PID: ${backendPid}`);
    backend.unref();
  }

  waitForServerReady(5000).then((ready) => {
    log(`[Launcher] Server ready state: ${ready}. Opening browser...`);
    openBrowser('INITIAL_LAUNCH');
    setTimeout(() => process.exit(0), 1000);
  });
}

export function needsRebuild() {
  const distIndex = path.resolve(projectRoot, 'dist', 'index.html');
  if (!fs.existsSync(distIndex)) return true;

  const distMtime = fs.statSync(distIndex).mtimeMs;

  const rootFiles = ['index.html', 'package.json', 'vite.config.ts', 'tsconfig.json'];
  for (const rf of rootFiles) {
    const p = path.resolve(projectRoot, rf);
    if (fs.existsSync(p) && fs.statSync(p).mtimeMs > distMtime) {
      return true;
    }
  }

  function checkDir(dir) {
    try {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const e of entries) {
        if (
          e.name === 'test' ||
          e.name === '__tests__' ||
          e.name.endsWith('.test.ts') ||
          e.name.endsWith('.test.tsx') ||
          e.name.endsWith('.test.js') ||
          e.name.endsWith('.test.jsx')
        ) {
          continue;
        }
        const full = path.join(dir, e.name);
        if (e.isDirectory()) {
          if (checkDir(full)) return true;
        } else {
          const stat = fs.statSync(full);
          if (stat.mtimeMs > distMtime) return true;
        }
      }
    } catch {}
    return false;
  }

  return checkDir(path.resolve(projectRoot, 'src'));
}

export function ensureBuildIfNeeded() {
  if (needsRebuild()) {
    log('[Launcher] Phat hien ma nguon moi hon ban build dist. Dang tu dong build lai ung dung...');
    const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    try {
      execSync(`${npmCmd} run build`, { cwd: projectRoot, stdio: 'inherit' });
      log('[Launcher] Build hoan tat thanh cong!');
      return true;
    } catch (err) {
      log(`[Launcher] Loi trong qua trinh build: ${err?.message || err}`);
      const distIndex = path.resolve(projectRoot, 'dist', 'index.html');
      if (fs.existsSync(distIndex)) {
        log('[Launcher] Canh bao: Build that bai nhung da co ban build dist san co, tiep tuc khoi dong...');
        return false;
      }
      throw err;
    }
  }
  return false;
}

async function main() {
  log(`[Launcher] ENTER - pid: ${process.pid}, checking EziSale status on port ${PORT}`);

  // 0. Auto-build if source files are newer than dist
  const wasRebuilt = ensureBuildIfNeeded();

  // 1. FAST PATH: Check HTTP status probe first (timeout 1500ms)
  const status = await checkServerStatus(1500);
  if (status && status.status === 'ok') {
    if (wasRebuilt && status.pid) {
      log(`[Launcher] Ban build vua duoc cap nhat, khoi dong lai backend (PID: ${status.pid})...`);
      try {
        if (os.platform() === 'win32') {
          execSync(`taskkill /F /PID ${status.pid} /T`, { stdio: 'ignore' });
        } else {
          process.kill(status.pid, 'SIGKILL');
        }
      } catch {}
      await new Promise((r) => setTimeout(r, 600));
      probePortAndStart();
      return;
    }

    log(`[Launcher] Fast Path: Server is healthy (PID: ${status.pid}, activeConnections: ${status.activeConnections})`);
    await handleExistingInstance(status);
    return;
  }

  // 2. Probe IPv4 port 127.0.0.1:${PORT} and start backend if free
  probePortAndStart();
}

const isDirectRun = Boolean(process.argv[1] && path.resolve(process.argv[1]) === __filename);
if (isDirectRun) {
  main().catch((err) => {
    log(`[Launcher] Fatal error in launcher main: ${err?.stack || err}`);
    process.exit(1);
  });
}
