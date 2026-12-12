import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  detectAppSurface,
  enqueueTelemetry,
  flushTelemetry,
  getActiveTheme,
  probeInstalledRelatedApps,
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

  it('ignores /stats page views, flushes page_view immediately once per path with single-session dims, and batches interaction events', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    trackPageView('/stats', 'en');
    flushTelemetry();
    expect(fetchMock).not.toHaveBeenCalled();

    trackPageView('/route/paldi-to-thaltej/', 'gu');
    trackPageView('/route/paldi-to-thaltej', 'gu'); // duplicate within 3s window
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const firstBody = JSON.parse(String((fetchMock.mock.calls[0][1] as RequestInit).body)) as {
      events: Array<{ type: string; path?: string; includeDims?: boolean }>;
    };
    expect(firstBody.events).toHaveLength(1);
    expect(firstBody.events[0].path).toBe('/route/paldi-to-thaltej');
    expect(firstBody.events[0].includeDims).toBe(true);

    trackPageView('/places', 'en');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const secondBody = JSON.parse(String((fetchMock.mock.calls[1][1] as RequestInit).body)) as {
      events: Array<{ includeDims?: boolean }>;
    };
    expect(secondBody.events[0].includeDims).toBe(false);

    trackRouteSearch('paldi', 'thaltej');
    trackStationClick('paldi', 'map');
    trackAction('gps_near_me');
    expect(fetchMock).toHaveBeenCalledTimes(2);

    vi.advanceTimersByTime(900);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const batchBody = JSON.parse(String((fetchMock.mock.calls[2][1] as RequestInit).body)) as {
      events: Array<{ type: string }>;
    };
    expect(batchBody.events.map((e) => e.type)).toEqual(['route_search', 'station_click', 'action']);
  });

  it('flushes share_click immediately via fetch and uses sendBeacon on visibility hidden unload', () => {
    const sendBeaconMock = vi.fn(() => true);
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    Object.defineProperty(globalThis, 'navigator', {
      value: { webdriver: false, sendBeacon: sendBeaconMock },
      configurable: true,
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    trackShareClick('whatsapp', 'kalupur', 'thaltej');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/track');
    expect(init.keepalive).toBe(true);

    // Visibility hidden unload flush uses sendBeacon cleanly
    enqueueTelemetry({ type: 'action', name: 'theme_toggle' });
    visibilityStateValue = 'hidden';
    (listeners['visibilitychange'] || []).forEach((fn) => fn());
    expect(sendBeaconMock).toHaveBeenCalledTimes(1);
  });

  it('probes Play Store and PWA install status via getInstalledRelatedApps without breaking unsupported browsers', async () => {
    expect(await probeInstalledRelatedApps()).toBe('unsupported');

    Object.defineProperty(globalThis, 'navigator', {
      value: {
        webdriver: false,
        sendBeacon: vi.fn(() => true),
        getInstalledRelatedApps: vi.fn(async () => [{ platform: 'play', id: 'ahmedabadmetro.site' }]),
      },
      configurable: true,
    });
    expect(await probeInstalledRelatedApps()).toBe('has_play_app');

    Object.defineProperty(globalThis, 'navigator', {
      value: {
        webdriver: false,
        sendBeacon: vi.fn(() => true),
        getInstalledRelatedApps: vi.fn(async () => [{ platform: 'webapp', url: 'https://www.ahmedabadmetro.site/manifest.webmanifest' }]),
      },
      configurable: true,
    });
    expect(await probeInstalledRelatedApps()).toBe('has_pwa');

    Object.defineProperty(globalThis, 'navigator', {
      value: {
        webdriver: false,
        sendBeacon: vi.fn(() => true),
        getInstalledRelatedApps: vi.fn(async () => []),
      },
      configurable: true,
    });
    expect(await probeInstalledRelatedApps()).toBe('not_installed');

    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    trackPageView('/airport', 'en');
    await Promise.resolve();
    await Promise.resolve();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const secondPayload = JSON.parse(String((fetchMock.mock.calls[1][1] as RequestInit).body)) as {
      events: Array<{ type: string; state?: string }>;
    };
    expect(secondPayload.events[0]).toEqual({ type: 'install_state', state: 'not_installed' });
  });
});
