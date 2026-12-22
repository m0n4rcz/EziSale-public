/**
 * Server Heartbeat Client
 * 
 * Maintains an active EventSource connection to /api/heartbeat on the Node.js backend.
 * Runs across all open tabs (primary and duplicate/standby), ensuring the backend
 * stays alive while at least one tab is open, and safely shuts down when all tabs close.
 */

let eventSource: EventSource | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let isStarted = false;
let retryCount = 0;
let pageHideHandler: ((event: PageTransitionEvent) => void) | null = null;

export function startServerHeartbeat(): () => void {
  if (typeof window === 'undefined' || typeof EventSource === 'undefined') {
    return () => {};
  }

  if (isStarted) {
    return stopServerHeartbeat;
  }
  isStarted = true;
  retryCount = 0;

  function connect() {
    if (!isStarted) return;

    try {
      const sseUrl = '/api/heartbeat';
      eventSource = new EventSource(sseUrl);

      eventSource.onopen = () => {
        retryCount = 0;
      };

      eventSource.onmessage = (_event) => {
        // Incoming heartbeat or connected payload
      };

      eventSource.onerror = () => {
        if (eventSource) {
          try {
            eventSource.close();
          } catch {
            // ignore
          }
          eventSource = null;
        }
        if (isStarted && !reconnectTimer) {
          // Exponential backoff up to 5s
          retryCount++;
          const delay = Math.min(1000 * Math.pow(1.5, retryCount), 5000);
          reconnectTimer = setTimeout(() => {
            reconnectTimer = null;
            connect();
          }, delay);
        }
      };
    } catch (e) {
      console.warn('[Heartbeat] Failed to initialize EventSource:', e);
    }
  }

  connect();

  // `beforeunload` also fires for cancelled external-protocol navigation (for
  // example zalo://), so it must not own the heartbeat lifecycle. `pagehide`
  // is emitted when this document really leaves the browser window.
  pageHideHandler = (event: PageTransitionEvent) => {
    if (!event.persisted) {
      stopServerHeartbeat();
    }
  };
  window.addEventListener('pagehide', pageHideHandler);

  return stopServerHeartbeat;
}

export function stopServerHeartbeat(): void {
  isStarted = false;
  if (pageHideHandler && typeof window !== 'undefined') {
    window.removeEventListener('pagehide', pageHideHandler);
    pageHideHandler = null;
  }
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (eventSource) {
    try {
      eventSource.close();
    } catch {
      // ignore
    }
    eventSource = null;
  }
}

export function isHeartbeatActive(): boolean {
  return isStarted && eventSource !== null && eventSource.readyState === EventSource.OPEN;
}
