import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  detectAppSurface,
  enqueueTelemetry,
  flushTelemetry,
  getActiveTheme,
  resetAnalyticsForTests,
  trackAction,
  trackPageView,
  trackRouteSearch,
  trackShareClick,
  trackStationClick,
} from '../analytics';

describe('First-Party Telemetry Client (analytics.ts)', () => {
  const originalNavigator = globalThis.navigator;
  const originalWindow = globalThis.window;
  const originalDocument = globalThis.document;
  const originalFetch = globalThis.fetch;

  let storage: Record<string, string> = {};
  let visibilityStateValue = 'visible';
  let listeners: Record<string, Array<() => void>> = {};

  beforeEach(() => {
    resetAnalyticsForTests();
    storage = {};
    visibilityStateValue = 'visible';
    listeners = {};
    vi.restoreAllMocks();

    const mockSessionStorage = {
      getItem: (k: string) => (k in storage ? storage[k] : null),
      setItem: (k: string, v: string) => {
        storage[k] = String(v);
      },
      removeItem: (k: string) => {
        delete storage[k];
      },
    };

    const classSet = new Set<string>();
    const mockDoc = {
      referrer: 'https://www.google.com/',
      get visibilityState() {
        return visibilityStateValue;
      },
      documentElement: {
        classList: {
          contains: (c: string) => classSet.has(c),
          add: (c: string) => classSet.add(c),
        },
      },
      addEventListener: (ev: string, fn: () => void) => {
        listeners[ev] = listeners[ev] || [];
        listeners[ev].push(fn);
      },
    };

    const mockWin = {
      innerWidth: 390,
      matchMedia: vi.fn((q: string) => ({
        matches: q.includes('pointer: coarse'),
      })),
      sessionStorage: mockSessionStorage,
      addEventListener: (ev: string, fn: () => void) => {
        listeners[ev] = listeners[ev] || [];
        listeners[ev].push(fn);
      },
    };

    Object.defineProperty(globalThis, 'window', { value: mockWin, configurable: true });
    Object.defineProperty(globalThis, 'sessionStorage', { value: mockSessionStorage, configurable: true });
    Object.defineProperty(globalThis, 'document', { value: mockDoc, configurable: true });
    Object.defineProperty(globalThis, 'navigator', {
      value: {
        webdriver: false,
        sendBeacon: vi.fn(() => true),
      },
      configurable: true,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    Object.defineProperty(globalThis, 'navigator', { value: originalNavigator, configurable: true });
    Object.defineProperty(globalThis, 'window', { value: originalWindow, configurable: true });
    Object.defineProperty(globalThis, 'document', { value: originalDocument, configurable: true });
    globalThis.fetch = originalFetch;
  });

  it('skips automated browser sessions when navigator.webdriver is true', () => {
    Object.defineProperty(globalThis, 'navigator', {
      value: { webdriver: true, sendBeacon: vi.fn(() => true) },
      configurable: true,
    });
    trackPageView('/fare', 'en');
    flushTelemetry();
    expect(navigator.sendBeacon).not.toHaveBeenCalled();
  });

  it('detects Play Store TWA, standalone PWA, mobile web, desktop web, and theme cleanly', () => {
    expect(getActiveTheme()).toBe('light');
    document.documentElement.classList.add('dark');
    expect(getActiveTheme()).toBe('dark');

    expect(detectAppSurface()).toBe('mobile_web');

    Object.defineProperty(globalThis, 'window', {
      value: { ...globalThis.window, innerWidth: 1280, matchMedia: vi.fn(() => ({ matches: false })) },
      configurable: true,
    });
    expect(detectAppSurface()).toBe('desktop_web');

    Object.defineProperty(globalThis, 'window', {
      value: {
        ...globalThis.window,
        matchMedia: vi.fn((q: string) => ({ matches: q.includes('standalone') })),
      },
      configurable: true,
    });
    expect(detectAppSurface()).toBe('pwa');

    storage = {};
    Object.defineProperty(globalThis, 'document', {
      value: { ...globalThis.document, referrer: 'android-app://ahmedabadmetro.site/' },
      configurable: true,
    });
    expect(detectAppSurface()).toBe('play_app');
  });

  it('ignores /stats page views, deduplicates rapid identical views, and batches non-share events cleanly', async () => {
    vi.useFakeTimers();

    trackPageView('/stats', 'en');
    flushTelemetry();
    expect(navigator.sendBeacon).not.toHaveBeenCalled();

    trackPageView('/route/paldi-to-thaltej/', 'gu');
    trackPageView('/route/paldi-to-thaltej', 'gu'); // duplicate within 3s window
    trackRouteSearch('paldi', 'thaltej');
    trackStationClick('paldi', 'map');
    trackAction('gps_near_me');

    expect(navigator.sendBeacon).not.toHaveBeenCalled();
    vi.advanceTimersByTime(3600);
    expect(navigator.sendBeacon).toHaveBeenCalledTimes(1);

    const [, blobArg] = (navigator.sendBeacon as ReturnType<typeof vi.fn>).mock.calls[0] as [string, Blob];
    const parsed = JSON.parse(await blobArg.text()) as { events: Array<{ type: string; path?: string }> };
    expect(parsed.events.map((e) => e.type)).toEqual(['page_view', 'route_search', 'station_click', 'action']);
    expect(parsed.events[0].path).toBe('/route/paldi-to-thaltej');
  });

  it('flushes share_click immediately and falls back to keepalive fetch when sendBeacon fails', () => {
    const sendBeaconMock = vi.fn(() => false);
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    Object.defineProperty(globalThis, 'navigator', {
      value: { webdriver: false, sendBeacon: sendBeaconMock },
      configurable: true,
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    trackShareClick('whatsapp', 'kalupur', 'thaltej');
    expect(sendBeaconMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/track');
    expect(init.keepalive).toBe(true);

    // Visibility hidden flush check
    enqueueTelemetry({ type: 'action', name: 'theme_toggle' });
    visibilityStateValue = 'hidden';
    (listeners['visibilitychange'] || []).forEach((fn) => fn());
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
