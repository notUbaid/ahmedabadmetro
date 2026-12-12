import type { Language } from '@/lib/i18n';

export type AppSurface = 'play_app' | 'pwa' | 'mobile_web' | 'desktop_web';
export type StationClickSource = 'map' | 'search' | 'near_me' | 'guide' | 'seo';
export type ShareChannel = 'whatsapp' | 'native_share' | 'copy_link' | 'coordinate_share' | 'seo_share';
export type TelemetryActionName =
  | 'gps_near_me'
  | 'walking_route'
  | 'smart_card_on'
  | 'smart_card_off'
  | 'coordinate_open'
  | 'coordinate_complete'
  | 'train_details_open'
  | 'live_track_click'
  | 'guide_open'
  | 'lang_switch'
  | 'theme_toggle'
  | 'pwa_update_accept'
  | 'map_open_from_seo'
  | 'timings_open';

export type TelemetryEvent =
  | {
      type: 'page_view';
      path: string;
      lang: Language;
      theme: 'light' | 'dark';
      surface: AppSurface;
      referrer?: string;
      includeDims?: boolean;
    }
  | { type: 'route_search'; from: string; to: string }
  | { type: 'station_click'; stationId: string; source: StationClickSource }
  | { type: 'share_click'; channel: ShareChannel; pair?: string }
  | { type: 'action'; name: TelemetryActionName };

const ENDPOINT = '/api/track';
const SURFACE_SESSION_KEY = 'ahm_app_surface';
const DIMS_SENT_SESSION_KEY = 'ahm_dims_sent';
const MAX_QUEUE_SIZE = 25;
const FLUSH_INTERVAL_MS = 800;

let queue: TelemetryEvent[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let listenersAttached = false;
let lastTrackedPath = '';
let lastTrackedAt = 0;

function isTestOrServerEnv(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return true;
  if (typeof navigator !== 'undefined' && navigator.webdriver) return true;
  return false;
}

export function detectAppSurface(): AppSurface {
  if (typeof window === 'undefined') return 'desktop_web';

  try {
    const cached = sessionStorage.getItem(SURFACE_SESSION_KEY);
    if (cached === 'play_app' || cached === 'pwa') return cached;
  } catch {
    // Ignore storage restrictions
  }

  try {
    if (typeof document !== 'undefined' && document.referrer.startsWith('android-app://')) {
      try {
        sessionStorage.setItem(SURFACE_SESSION_KEY, 'play_app');
      } catch {
        // ignore
      }
      return 'play_app';
    }
  } catch {
    // ignore
  }

  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)')?.matches ||
    (navigator as { standalone?: boolean }).standalone === true;
  if (isStandalone) {
    try {
      sessionStorage.setItem(SURFACE_SESSION_KEY, 'pwa');
    } catch {
      // ignore
    }
    return 'pwa';
  }

  const isMobile =
    window.matchMedia?.('(pointer: coarse)')?.matches || window.innerWidth <= 768;
  return isMobile ? 'mobile_web' : 'desktop_web';
}

export function getActiveTheme(): 'light' | 'dark' {
  if (typeof document !== 'undefined' && document.documentElement.classList.contains('dark')) {
    return 'dark';
  }
  return 'light';
}

function consumeSessionDimensionFlag(): boolean {
  try {
    if (sessionStorage.getItem(DIMS_SENT_SESSION_KEY) === '1') {
      return false;
    }
    sessionStorage.setItem(DIMS_SENT_SESSION_KEY, '1');
    return true;
  } catch {
    return true;
  }
}

function sendPayload(events: TelemetryEvent[], useBeacon = false): void {
  if (events.length === 0) return;
  const payload = JSON.stringify({ events });

  if (useBeacon) {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
        const blob = new Blob([payload], { type: 'application/json' });
        if (navigator.sendBeacon(ENDPOINT, blob)) return;
      }
    } catch {
      // Fall back to keepalive fetch
    }
  }

  try {
    if (typeof fetch === 'function') {
      void fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: true,
        credentials: 'same-origin',
      }).catch(() => undefined);
      return;
    }
  } catch {
    // Fall back to sendBeacon if fetch throws
  }

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([payload], { type: 'application/json' });
      navigator.sendBeacon(ENDPOINT, blob);
    }
  } catch {
    // Never interrupt UX on telemetry failures
  }
}

export function flushTelemetry(useBeacon = false): void {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (queue.length === 0) return;
  const batch = queue.splice(0, MAX_QUEUE_SIZE);
  sendPayload(batch, useBeacon);
}

function ensureLifecycleFlush(): void {
  if (listenersAttached || typeof window === 'undefined' || typeof document === 'undefined') return;
  listenersAttached = true;

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      flushTelemetry(true);
    }
  });
  window.addEventListener('pagehide', () => flushTelemetry(true));
}

export function enqueueTelemetry(event: TelemetryEvent, immediate = false): void {
  if (isTestOrServerEnv()) return;

  ensureLifecycleFlush();
  if (queue.length >= MAX_QUEUE_SIZE) {
    flushTelemetry(false);
  }
  queue.push(event);

  if (immediate || queue.length >= MAX_QUEUE_SIZE) {
    flushTelemetry(false);
    return;
  }

  if (!flushTimer) {
    flushTimer = setTimeout(() => {
      flushTimer = null;
      flushTelemetry(false);
    }, FLUSH_INTERVAL_MS);
  }
}

export function trackPageView(pathname: string, lang: Language): void {
  if (!pathname || pathname === '/stats' || pathname.startsWith('/stats/')) return;
  const now = Date.now();
  const normalizedPath = pathname.length > 1 ? pathname.replace(/\/+$/, '').toLowerCase() : '/';
  if (normalizedPath === lastTrackedPath && now - lastTrackedAt < 3000) return;

  lastTrackedPath = normalizedPath;
  lastTrackedAt = now;

  // Flush page views immediately so fast sessions and external deep-link redirects are never lost.
  enqueueTelemetry(
    {
      type: 'page_view',
      path: normalizedPath,
      lang,
      theme: getActiveTheme(),
      surface: detectAppSurface(),
      referrer: typeof document !== 'undefined' ? document.referrer : undefined,
      includeDims: consumeSessionDimensionFlag(),
    },
    true
  );
}

export function trackRouteSearch(from: string, to: string): void {
  if (!from || !to || from === to) return;
  enqueueTelemetry({ type: 'route_search', from, to });
}

export function trackStationClick(stationId: string, source: StationClickSource): void {
  if (!stationId) return;
  enqueueTelemetry({ type: 'station_click', stationId, source });
}

export function trackShareClick(channel: ShareChannel, from?: string, to?: string): void {
  const pair = from && to && from !== to ? `${from}->${to}` : undefined;
  enqueueTelemetry({ type: 'share_click', channel, pair }, true);
}

export function trackAction(name: TelemetryActionName): void {
  enqueueTelemetry({ type: 'action', name });
}

export function resetAnalyticsForTests(): void {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  queue = [];
  lastTrackedPath = '';
  lastTrackedAt = 0;
  listenersAttached = false;
}
