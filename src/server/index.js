import './loadEnv.js';
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { createPosApiHandler } from './routes/posApi.js';

const port = Number(process.env.POS_API_PORT ?? process.env.PORT ?? 3001);
const host = process.env.HOST || '127.0.0.1';
const handleApi = createPosApiHandler();
const publicRoot = resolve(process.cwd(), 'dist');
const indexHtmlPath = join(publicRoot, 'index.html');

const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.webp': 'image/webp'
};

function getStaticFilePath(pathname) {
  let decodedPath;
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  const normalizedPath = normalize(decodedPath).replace(/^(\.\.[/\\])+/, '');
  const relativePath = normalizedPath === sep ? 'index.html' : normalizedPath.replace(/^[/\\]/, '');
  const filePath = resolve(publicRoot, relativePath);

  return (filePath === publicRoot || filePath.startsWith(publicRoot + sep)) ? filePath : null;
}

async function tryServeStatic(request, response) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return false;
  }

  const url = new URL(request.url ?? '/', 'http://127.0.0.1');
  if (url.pathname.startsWith('/api/')) {
    return false;
  }

  if (!existsSync(indexHtmlPath)) {
    return false;
  }

  const requestedPath = getStaticFilePath(url.pathname);
  const requestedExt = extname(url.pathname).toLowerCase();

  // If a specific file extension was requested (e.g. .txt, .json, .ico, .png, etc.)
  // and the file does not exist, do not fall back to index.html; return false to yield 404.
  if (requestedExt) {
    if (!requestedPath || !existsSync(requestedPath)) {
      return false;
    }
  }

  const filePath = requestedPath && existsSync(requestedPath) ? requestedPath : indexHtmlPath;
  const extension = extname(filePath).toLowerCase();
  const contentType = contentTypes[extension] ?? 'application/octet-stream';

  try {
    const body = await readFile(filePath);
    if (response.destroyed || response.writableEnded) {
      return true;
    }
    response.statusCode = 200;
    response.setHeader('Content-Type', contentType);
    if (filePath === indexHtmlPath || filePath.endsWith('.html')) {
      response.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      response.setHeader('Pragma', 'no-cache');
      response.setHeader('Expires', '0');
    } else if (filePath.includes(`${sep}assets${sep}`)) {
      response.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    }
    response.end(request.method === 'HEAD' ? undefined : body);
    return true;
  } catch (err) {
    if (err?.code !== 'ENOENT') {
      console.warn('[Static] Error serving static file:', filePath, err?.message);
    }
    return false;
  }
}

const activeHeartbeatConnections = new Map();
let nextConnectionId = 1;
let shutdownTimer = null;
let startupGraceTimer = null;
let isShuttingDown = false;
const parsedShutdownGraceMs = Number(process.env.AUTO_SHUTDOWN_GRACE_MS ?? 5000);
const shutdownGraceMs = Number.isFinite(parsedShutdownGraceMs) && parsedShutdownGraceMs >= 0
  ? parsedShutdownGraceMs
  : 5000;

function isAutoShutdownEnabled() {
  return process.env.FORCE_AUTO_SHUTDOWN === 'true';
}

function isLoopbackAddress(remoteAddress) {
  if (!remoteAddress) return false;
  return (
    remoteAddress === '127.0.0.1' ||
    remoteAddress === '::1' ||
    remoteAddress === '::ffff:127.0.0.1'
  );
}

export async function gracefulShutdown(reason = 'UNKNOWN') {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;
  console.log(`[Shutdown] Initiating graceful shutdown (Reason: ${reason})...`);

  if (shutdownTimer) {
    clearTimeout(shutdownTimer);
    shutdownTimer = null;
  }
  if (startupGraceTimer) {
    clearTimeout(startupGraceTimer);
    startupGraceTimer = null;
  }

  for (const [id, conn] of activeHeartbeatConnections.entries()) {
    try {
      clearInterval(conn.interval);
      conn.response.end();
    } catch {}
  }
  activeHeartbeatConnections.clear();

  try {
    const { waitForPendingWrites } = await import('./store/tenantStoreManager.js');
    await waitForPendingWrites(10000);
  } catch (err) {
    console.warn('[Shutdown] Error flushing pending writes (safely ignored):', err?.message);
  }

  try {
    const { cleanupExpiredPreviewFiles } = await import('./services/printPayloadService.js');
    const result = await cleanupExpiredPreviewFiles(0);
    if (result && typeof result.cleanedCount === 'number') {
      console.log(`[Shutdown] Cleaned ${result.cleanedCount} temporary preview files.`);
    }
  } catch (err) {
    console.warn('[Shutdown] Temporary preview cleanup error (safely ignored):', err?.message);
  }

  const hardTimeout = setTimeout(() => {
    console.warn('[Shutdown] Drain timeout reached (15s). Forcing process exit.');
    process.exit(0);
  }, 15000);
  if (typeof hardTimeout.unref === 'function') {
    hardTimeout.unref();
  }

  try {
    if (typeof server.closeIdleConnections === 'function') {
      server.closeIdleConnections();
    }
    server.close((err) => {
      clearTimeout(hardTimeout);
      if (err) {
        console.error('[Shutdown] Error while closing HTTP server:', err);
      } else {
        console.log('[Shutdown] HTTP server closed successfully.');
      }
      process.exit(0);
    });
  } catch (err) {
    clearTimeout(hardTimeout);
    console.error('[Shutdown] Immediate failure closing server:', err);
    process.exit(0);
  }
}

const MAX_HEARTBEAT_CONNECTIONS = Number(process.env.MAX_HEARTBEAT_CONNECTIONS ?? 50);
const configuredAllowedOrigins = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

function resolveCorsOrigin(request) {
  const origin = request.headers.origin;
  if (!origin) return null;
  if (configuredAllowedOrigins.length > 0) {
    return configuredAllowedOrigins.includes(origin) ? origin : null;
  }
  // In local dev / desktop mode, allow localhost/127.0.0.1 origins; in production without ALLOWED_ORIGINS, rely on same-origin
  if (process.env.NODE_ENV !== 'production') {
    return origin;
  }
  return null;
}

const server = createServer(async (request, response) => {
  const corsOrigin = resolveCorsOrigin(request);
  if (corsOrigin) {
    response.setHeader('Access-Control-Allow-Origin', corsOrigin);
    response.setHeader('Vary', 'Origin');
  }
  response.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
  response.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-store-code, X-Store-Code, If-None-Match');
  response.setHeader('Access-Control-Expose-Headers', 'Content-Disposition, ETag');

  // Security Headers
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.setHeader('X-Frame-Options', 'SAMEORIGIN');
  response.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');

  const isHttps = request.headers['x-forwarded-proto'] === 'https' ||
    (process.env.NODE_ENV === 'production' && !isLoopbackAddress(request.socket.remoteAddress));
  if (isHttps) {
    response.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  const csp = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data: https://fonts.gstatic.com",
    "connect-src 'self' https:",
    "frame-src 'self' data: blob:",
    "frame-ancestors 'self'",
    "object-src 'none'",
    "base-uri 'self'"
  ].join('; ');
  response.setHeader('Content-Security-Policy', csp);

  try {
    if (request.method === 'OPTIONS') {
      response.statusCode = 204;
      response.end();
      return;
    }

    const url = new URL(request.url ?? '/', 'http://127.0.0.1');

    if (url.pathname === '/api/heartbeat') {
      if (request.method !== 'GET') {
        response.statusCode = 405;
        response.end();
        return;
      }

      if (activeHeartbeatConnections.size >= MAX_HEARTBEAT_CONNECTIONS) {
        response.statusCode = 503;
        response.setHeader('Content-Type', 'application/json; charset=utf-8');
        response.end(JSON.stringify({ error: 'TOO_MANY_CONNECTIONS', message: 'Heartbeat connection limit reached.' }));
        return;
      }

      const sseHeaders = {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        'Connection': 'keep-alive',
        'X-Accel-Buffering': 'no'
      };
      if (corsOrigin) {
        sseHeaders['Access-Control-Allow-Origin'] = corsOrigin;
      }
      response.writeHead(200, sseHeaders);

      const connId = `conn_${nextConnectionId++}_${Date.now()}`;
      let isClosed = false;

      if (shutdownTimer) {
        clearTimeout(shutdownTimer);
        shutdownTimer = null;
        console.log(`[Heartbeat] New connection ${connId} arrived during grace period. Shutdown cancelled.`);
      }
      if (startupGraceTimer) {
        clearTimeout(startupGraceTimer);
        startupGraceTimer = null;
      }

      const interval = setInterval(() => {
        try {
          response.write(`data: ${JSON.stringify({ type: 'ping', timestamp: Date.now() })}\n\n`);
        } catch {
          // write failure will trigger close handler
        }
      }, 5000);

      activeHeartbeatConnections.set(connId, { request, response, interval });
      console.log(`[Heartbeat] Connection ${connId} ACTIVE. Total active: ${activeHeartbeatConnections.size}`);

      response.write(`data: ${JSON.stringify({ type: 'connected', connId, activeConnections: activeHeartbeatConnections.size })}\n\n`);

      const handleClose = () => {
        if (isClosed) return;
        isClosed = true;
        clearInterval(interval);
        activeHeartbeatConnections.delete(connId);
        console.log(`[Heartbeat] Connection ${connId} CLOSED. Active remaining: ${activeHeartbeatConnections.size}`);

        if (activeHeartbeatConnections.size === 0 && isAutoShutdownEnabled()) {
          if (shutdownTimer) clearTimeout(shutdownTimer);
          console.log(`[Heartbeat] All active heartbeats closed. Starting ${shutdownGraceMs}ms grace period before shutdown...`);
          shutdownTimer = setTimeout(() => {
            gracefulShutdown('ALL_HEARTBEATS_CLOSED');
          }, shutdownGraceMs);
        }
      };

      request.on('close', handleClose);
      response.on('close', handleClose);
      request.on('error', handleClose);
      response.on('error', handleClose);
      return;
    }

    if (url.pathname === '/api/system/status' && request.method === 'GET') {
      const isLocal = isLoopbackAddress(request.socket.remoteAddress);
      response.statusCode = 200;
      response.setHeader('Content-Type', 'application/json; charset=utf-8');
      response.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      response.end(JSON.stringify(
        process.env.NODE_ENV !== 'production' && isLocal
          ? {
              status: 'ok',
              pid: process.pid,
              uptime: process.uptime(),
              activeConnections: activeHeartbeatConnections.size,
              gracePeriodActive: Boolean(shutdownTimer),
              shutdownGraceMs,
              autoShutdownEnabled: isAutoShutdownEnabled()
            }
          : { status: 'ok' }
      ));
      return;
    }

    if (url.pathname === '/api/shutdown' && request.method === 'POST') {
      if (
        process.env.NODE_ENV === 'production' ||
        !isAutoShutdownEnabled() ||
        !isLoopbackAddress(request.socket.remoteAddress)
      ) {
        response.statusCode = 403;
        response.setHeader('Content-Type', 'application/json; charset=utf-8');
        response.end(JSON.stringify({
          error: 'FORBIDDEN',
          message: 'Shutdown endpoint is disabled in this environment.'
        }));
        return;
      }

      response.statusCode = 200;
      response.setHeader('Content-Type', 'application/json; charset=utf-8');
      response.end(JSON.stringify({
        success: true,
        message: 'Graceful shutdown initiated.'
      }));

      setImmediate(() => {
        gracefulShutdown('API_SHUTDOWN');
      });
      return;
    }

    if (await handleApi(request, response)) {
      return;
    }

    if (await tryServeStatic(request, response)) {
      return;
    }

    if (!response.destroyed && !response.writableEnded) {
      response.statusCode = 404;
      response.setHeader('Content-Type', 'application/json; charset=utf-8');
      try {
        response.end(
          JSON.stringify({
            error: 'NOT_FOUND',
            message: 'Route was not found.'
          })
        );
      } catch {}
    }
  } catch (error) {
    console.error(error);
    if (!response.headersSent && !response.destroyed && !response.writableEnded) {
      response.statusCode = 500;
      response.setHeader('Content-Type', 'application/json; charset=utf-8');
    }
    if (!response.destroyed && !response.writableEnded) {
      try {
        response.end(
          JSON.stringify({
            error: 'INTERNAL_SERVER_ERROR',
            message: process.env.NODE_ENV === 'production'
              ? 'Internal server error.'
              : (error instanceof Error ? error.message : 'Internal server error.')
          })
        );
      } catch {}
    }
  }
});

server.on('clientError', (err, socket) => {
  if (err?.code === 'ECONNRESET' || !socket.writable) {
    return;
  }
  try {
    socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
  } catch {}
});

process.on('uncaughtException', (err) => {
  if (err?.code === 'ECONNRESET' || err?.code === 'EPIPE' || err?.code === 'ERR_STREAM_WRITE_AFTER_END') {
    console.warn('[Process] Client connection reset or pipe closed prematurely:', err.message);
    return;
  }
  console.error('[Process] Uncaught Exception:', err);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('[Process] Unhandled Rejection at:', promise, 'reason:', reason);
});

process.on('SIGINT', () => {
  console.log('[Process] SIGINT received.');
  gracefulShutdown('SIGINT');
});

process.on('SIGTERM', () => {
  console.log('[Process] SIGTERM received.');
  gracefulShutdown('SIGTERM');
});

server.listen(port, host, () => {
  console.log(`POS API listening on http://127.0.0.1:${port}`);
  if (isAutoShutdownEnabled()) {
    startupGraceTimer = setTimeout(() => {
      if (activeHeartbeatConnections.size === 0) {
        console.log('[Server] Startup grace period expired (60s) with no active heartbeat connection. Shutting down...');
        gracefulShutdown('STARTUP_TIMEOUT_NO_CLIENT');
      }
    }, 60000);
    if (typeof startupGraceTimer.unref === 'function') {
      startupGraceTimer.unref();
    }
  }
});

export { server };

