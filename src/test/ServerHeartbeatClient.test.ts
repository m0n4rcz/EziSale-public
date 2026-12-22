import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { startServerHeartbeat, stopServerHeartbeat, isHeartbeatActive } from '../lib/serverHeartbeat';

describe('ServerHeartbeatClient Unit Tests', () => {
  let mockEventSourceInstances: any[] = [];

  class MockEventSource {
    public url: string;
    public readyState: number = 0; // CONNECTING
    public onopen: (() => void) | null = null;
    public onmessage: ((e: any) => void) | null = null;
    public onerror: ((e: any) => void) | null = null;
    public closed: boolean = false;

    constructor(url: string) {
      this.url = url;
      mockEventSourceInstances.push(this);
      setTimeout(() => {
        if (!this.closed) {
          this.readyState = 1; // OPEN
          if (this.onopen) this.onopen();
        }
      }, 10);
    }

    public close() {
      this.closed = true;
      this.readyState = 2; // CLOSED
    }
  }

  beforeEach(() => {
    mockEventSourceInstances = [];
    stopServerHeartbeat();
    (globalThis as any).EventSource = MockEventSource;
    (MockEventSource as any).OPEN = 1;
    (MockEventSource as any).CLOSED = 2;
  });

  afterEach(() => {
    stopServerHeartbeat();
    vi.restoreAllMocks();
  });

  it('1. Connects to /api/heartbeat when started', async () => {
    const stop = startServerHeartbeat();
    expect(mockEventSourceInstances.length).toBe(1);
    expect(mockEventSourceInstances[0].url).toBe('/api/heartbeat');

    await new Promise((r) => setTimeout(r, 20));
    expect(isHeartbeatActive()).toBe(true);

    stop();
    expect(isHeartbeatActive()).toBe(false);
    expect(mockEventSourceInstances[0].closed).toBe(true);
  });

  it('2. Does not create duplicate instances if called multiple times', () => {
    startServerHeartbeat();
    startServerHeartbeat();
    expect(mockEventSourceInstances.length).toBe(1);
  });

  it('3. Keeps EventSource alive when an external protocol triggers a cancelled beforeunload', () => {
    startServerHeartbeat();
    expect(mockEventSourceInstances.length).toBe(1);

    window.dispatchEvent(new Event('beforeunload'));
    expect(mockEventSourceInstances[0].closed).toBe(false);

    mockEventSourceInstances[0].readyState = 1;
    expect(isHeartbeatActive()).toBe(true);
  });

  it('4. Closes EventSource when the document really leaves via pagehide', () => {
    startServerHeartbeat();
    expect(mockEventSourceInstances.length).toBe(1);

    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false }));

    expect(mockEventSourceInstances[0].closed).toBe(true);
    expect(isHeartbeatActive()).toBe(false);
  });
});
