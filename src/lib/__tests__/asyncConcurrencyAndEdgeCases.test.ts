import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockUpdateSW = vi.fn().mockResolvedValue(undefined);
let capturedOpts: {
  onNeedRefresh?: () => void;
  onRegistered?: (reg: ServiceWorkerRegistration | undefined) => void;
  onRegisterError?: (err: unknown) => void;
} = {};

vi.mock('virtual:pwa-register', () => ({
  registerSW: vi.fn((opts: typeof capturedOpts) => {
    capturedOpts = opts;
    return mockUpdateSW;
  }),
}));

import { stations } from '@/data/metroData';
import { trainSchedules } from '@/data/timetable';
import {
  planRoute,
  planRouteWithDeparture,
  findCommonTrainRoute,
  getAvailableDepartures,
} from '../routePlanner';
import {
  getCurrentTrainPositions,
  getUpcomingTrains,
  getLastTrainWarnings,
  getServiceWindow,
  schedulesByStation,
} from '@/data/timetable';
import {
  fetchWalkingRoute,
  findNearestByWalking,
  createFallbackRoute,
  findClosestStations,
} from '../walkingRoute';
import { getBestUserLocation } from '../geolocation';
import {
  initPwaUpdate,
  checkForUpdates,
  applyUpdate,
  isUpdateAvailable,
  resetPwaUpdateForTests,
} from '../pwaUpdate';
import { registerSW } from 'virtual:pwa-register';
import { formatCrowdLevel, getCrowdAtStation, getCrowdLevel, isCorridorService } from '../crowding';

describe('Full 2,756-Pair Routing Matrix, Midnight & Boundary Torture', () => {
  const allIds = Object.keys(stations);

  it('resolves every single 53 x 52 directed station pair cleanly on Weekday & Sunday without null, NaN, or invalid fares', () => {
    expect(allIds).toHaveLength(53);

    // Find one active morning departure minute (~09:00 AM, when Blue/Red/Green/Purple all operate) per origin+day
    const getMorningDep = (stationId: string, dayType: string): number | null => {
      const list = schedulesByStation.get(stationId) || [];
      let bestDep = Infinity;
      for (const s of list) {
        if (s.dayType && s.dayType !== dayType) continue;
        const idx = s.stations.indexOf(stationId);
        if (idx === -1 || idx >= s.stations.length - 1) continue;
        const dep = (s._cachedStartMinutes ?? 0) + s.stationTimes[idx];
        if (dep >= 540 && dep < bestDep) bestDep = dep;
      }
      return Number.isFinite(bestDep) ? bestDep : null;
    };

    let pairCount = 0;
    for (const dayType of ['Mon-Fri', 'Sunday'] as const) {
      for (const fromId of allIds) {
        const sampleDep = getMorningDep(fromId, dayType);
        for (const toId of allIds) {
          if (fromId === toId) continue;
          pairCount++;
          const route =
            (sampleDep !== null ? planRouteWithDeparture(fromId, toId, sampleDep, dayType) : null) ||
            planRoute(fromId, toId, dayType, 540);
          expect(route, `Missing ${dayType} route ${fromId} -> ${toId}`).not.toBeNull();
          expect(route!.totalTime).toBeGreaterThan(0);
          expect(Number.isFinite(route!.totalTime)).toBe(true);
          expect(route!.fare).toBeGreaterThanOrEqual(5);
          expect(route!.fare).toBeLessThanOrEqual(40);
          expect(route!.steps.length).toBeGreaterThan(0);
          expect(route!.origin.id).toBe(fromId);
          expect(route!.destination.id).toBe(toId);
        }
      }
    }

    expect(pairCount).toBe(53 * 52 * 2);
  }, 60000);

  it('handles degenerate inputs, same-station requests, and out-of-hours midnight boundary timestamps gracefully', () => {
    expect(planRoute('', 'thaltej')).toBeNull();
    expect(planRoute('thaltej', 'thaltej')).toBeNull();
    expect(planRoute('nonexistent_station', 'kalupur')).toBeNull();
    expect(planRouteWithDeparture('kalupur', 'paldi', -15, 'Mon-Fri')).toBeNull();
    expect(planRouteWithDeparture('kalupur', 'paldi', 1439, 'Mon-Fri')).toBeNull();
    expect(getAvailableDepartures('unknown_1', 'unknown_2', 'Mon-Fri')).toEqual([]);

    // Midnight / early pre-service wraparound should never crash or produce negative minutes
    for (const testMins of [0, 359, 375, 1380, 1439]) {
      const route = planRoute('kalupur', 'old_high_court', 'Mon-Fri', testMins);
      if (route) {
        expect(route.totalTime).toBeGreaterThan(0);
      }
      const mockDate = new Date(2026, 11, 11, Math.floor(testMins / 60), testMins % 60, 0);
      const positions = getCurrentTrainPositions(mockDate);
      expect(Array.isArray(positions)).toBe(true);
      const upcoming = getUpcomingTrains('old_high_court', 3, 'en', mockDate);
      expect(Array.isArray(upcoming)).toBe(true);
      const warnings = getLastTrainWarnings('old_high_court', 'en', mockDate);
      expect(Array.isArray(warnings)).toBe(true);
      const win = getServiceWindow('old_high_court', mockDate);
      expect(win === null || Boolean(win.first && win.last)).toBe(true);
    }
  });

  it('handles edge cases in friend journey coordination (late night, identical endpoints, unknown IDs)', () => {
    const sampleBlue = trainSchedules.find(s => s.line === 'blue' && s.dayType === 'Mon-Fri');
    const shared = sampleBlue
      ? [{ trainId: sampleBlue.id, stations: sampleBlue.stations }]
      : [];

    expect(findCommonTrainRoute([], 'paldi', 'thaltej', 540, 'Mon-Fri')).toBeNull();
    expect(findCommonTrainRoute(shared, 'invalid', 'thaltej', 540, 'Mon-Fri')).toBeNull();
    expect(findCommonTrainRoute(shared, 'paldi', 'paldi', 540, 'Mon-Fri')).toBeNull();

    // Very late evening past last train should degrade cleanly without throwing or hanging
    const lateResult = findCommonTrainRoute(shared, 'paldi', 'gnlu', 1410, 'Mon-Fri');
    expect(lateResult === null || typeof lateResult === 'object').toBe(true);
  });
});

describe('Async Concurrency, Race Conditions & Hardware Fallback Edge Cases', () => {
  const originalFetch = globalThis.fetch;
  const originalNavigator = globalThis.navigator;
  const originalWindow = (globalThis as unknown as { window?: unknown }).window;
  const originalDocument = (globalThis as unknown as { document?: unknown }).document;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
    globalThis.fetch = originalFetch;
    Object.defineProperty(globalThis, 'navigator', {
      value: originalNavigator,
      configurable: true,
      writable: true,
    });
    if (originalWindow !== undefined) {
      Object.defineProperty(globalThis, 'window', {
        value: originalWindow,
        configurable: true,
        writable: true,
      });
    } else {
      delete (globalThis as unknown as { window?: unknown }).window;
    }
    if (originalDocument !== undefined) {
      Object.defineProperty(globalThis, 'document', {
        value: originalDocument,
        configurable: true,
        writable: true,
      });
    } else {
      delete (globalThis as unknown as { document?: unknown }).document;
    }
  });

  it('handles concurrent walking route failures, 0m same-point route, and Sabarmati proximity guard cleanly', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('All routing endpoints offline'));

    const closest = findClosestStations(23.049748, 72.5160152, 3);
    expect(closest[0].id).toBe('thaltej');

    const [r1, r2, r3] = await Promise.all([
      findNearestByWalking(23.049748, 72.5160152),
      findNearestByWalking(23.0375, 72.5695),
      fetchWalkingRoute(23.049748, 72.5160152, stations.thaltej),
    ]);

    expect(r1).not.toBeNull();
    expect(r1!.station.id).toBe('thaltej');
    expect(r2!.station.id).toBe('old_high_court');
    expect(r3).toBeNull(); // upstream offline returns null so findNearestByWalking picks fallback

    // Same exact coordinates fallback produces 0 distance & valid start/end geometry
    const zeroFallback = createFallbackRoute(
      stations.kalupur.coordinates[0],
      stations.kalupur.coordinates[1],
      stations.kalupur
    );
    expect(zeroFallback.distance).toBe(0);
    expect(zeroFallback.duration).toBe(0);
    expect(zeroFallback.geometry.length).toBeGreaterThanOrEqual(2);
  });

  it('prevents GPS watch leaks when cancelled synchronously, ignores stale coarse fixes after high accuracy, and fires terminal error at most once', () => {
    vi.useFakeTimers();
    const clearWatch = vi.fn();
    let watchCb: ((p: GeolocationPosition) => void) | undefined;
    let watchErrCb: ((e: GeolocationPositionError) => void) | undefined;
    let fastCb: ((p: GeolocationPosition) => void) | undefined;

    Object.defineProperty(globalThis, 'navigator', {
      value: {
        geolocation: {
          getCurrentPosition: vi.fn((ok) => {
            fastCb = ok;
          }),
          watchPosition: vi.fn((ok, err) => {
            watchCb = ok;
            watchErrCb = err;
            return 77;
          }),
          clearWatch,
        },
      },
      configurable: true,
      writable: true,
    });

    const onSuccess = vi.fn();
    const onError = vi.fn();

    // Case 1: Fine accuracy arrives first; late coarse fix MUST be ignored; terminal errors ignored after fix
    const stop1 = getBestUserLocation(onSuccess, onError, { timeout: 10000 });
    watchCb?.({
      coords: { latitude: 23.05, longitude: 72.52, accuracy: 18 },
    } as GeolocationPosition);
    expect(onSuccess).toHaveBeenCalledTimes(1);
    expect(clearWatch).toHaveBeenCalledWith(77);

    // Late coarse fix & late error after high-accuracy cleanup must NOT fire callbacks
    fastCb?.({
      coords: { latitude: 23.01, longitude: 72.56, accuracy: 450 },
    } as GeolocationPosition);
    watchErrCb?.({ code: 1, PERMISSION_DENIED: 1, message: 'denied' } as GeolocationPositionError);
    expect(onSuccess).toHaveBeenCalledTimes(1);
    expect(onError).not.toHaveBeenCalled();
    stop1();

    // Case 2: Cancel right away before any position fires — must clear watch & suppress timeout error
    clearWatch.mockClear();
    onSuccess.mockClear();
    onError.mockClear();
    const stop2 = getBestUserLocation(onSuccess, onError, { timeout: 5000 });
    stop2();
    expect(clearWatch).toHaveBeenCalledWith(77);
    vi.advanceTimersByTime(6000);
    expect(onError).not.toHaveBeenCalled();

    // Case 3: Terminal PERMISSION_DENIED fires onError strictly once and stops timers
    onError.mockClear();
    getBestUserLocation(onSuccess, onError, { timeout: 5000 });
    watchErrCb?.({ code: 1, PERMISSION_DENIED: 1, message: 'denied' } as GeolocationPositionError);
    watchErrCb?.({ code: 2, POSITION_UNAVAILABLE: 2, message: 'unavail' } as GeolocationPositionError);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0][0].code).toBe('PERMISSION_DENIED');
  });

  it('guards PWA update registration against duplicate init, initial-install reloads, and multi-controllerchange races', async () => {
    resetPwaUpdateForTests();
    vi.mocked(registerSW).mockClear();

    const reload = vi.fn();
    let controllerChangeCb: (() => void) | undefined;

    Object.defineProperty(globalThis, 'window', {
      value: {
        location: { reload },
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      },
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, 'document', {
      value: {
        visibilityState: 'visible',
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      },
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, 'navigator', {
      value: {
        onLine: true,
        serviceWorker: {
          controller: null,
          addEventListener: vi.fn((evt: string, cb: () => void) => {
            if (evt === 'controllerchange') controllerChangeCb = cb;
          }),
          getRegistration: vi.fn().mockResolvedValue(null),
        },
      },
      configurable: true,
      writable: true,
    });

    // Double init registers SW only once
    initPwaUpdate();
    initPwaUpdate();
    expect(registerSW).toHaveBeenCalledTimes(1);

    // First install clientsClaim (`controller` null -> non-null without waiting update) must NOT reload page
    controllerChangeCb?.();
    expect(reload).not.toHaveBeenCalled();
    expect(isUpdateAvailable()).toBe(false);

    // Trigger genuine available update + rapid controllerchanges -> reloads at most once
    capturedOpts.onNeedRefresh?.();
    expect(isUpdateAvailable()).toBe(true);
    applyUpdate();
    controllerChangeCb?.();
    controllerChangeCb?.();
    expect(reload).toHaveBeenCalledTimes(1);

    // checkForUpdates when registration.update() rejects must return 'error' cleanly
    capturedOpts.onRegistered?.({
      waiting: null,
      installing: null,
      addEventListener: vi.fn(),
      update: vi.fn().mockRejectedValue(new Error('SW update failed')),
    } as unknown as ServiceWorkerRegistration);
    const res = await checkForUpdates();
    expect(res.status).toBe('error');
  });

  it('validates crowding edge cases including zero/negative totals, corridor prefixes, and formatting helpers', () => {
    expect(isCorridorService('L3-NB-001')).toBe(true);
    expect(isCorridorService('L2-NB-001')).toBe(false);
    expect(isCorridorService('L4-SB-002')).toBe(false);
    expect(isCorridorService('B-EB-001')).toBe(false);

    const formatted = formatCrowdLevel('heavy');
    expect(formatted.level).toBe('heavy');
    expect(formatted.label).toBeTruthy();

    // Terminal station crowding should never produce NaN even at boundaries
    const edgeCrowd = getCrowdLevel('blue', 'B-EB-001', {
      stationIndex: 0,
      totalStations: 1,
      date: new Date('2026-12-11T09:00:00+05:30'),
    });
    expect(['low', 'moderate', 'heavy']).toContain(edgeCrowd.level);

    const stCrowd = getCrowdAtStation('red', 'L2-NB-001', 1, 5, [
      'apmc',
      'paldi',
      'old_high_court',
      'sabarmati',
      'motera_stadium',
    ]);
    expect(['low', 'moderate', 'heavy']).toContain(stCrowd.level);

    // Defensive check on degenerate empty stationList
    const emptyCrowd = getCrowdAtStation('blue', 'B-EB-001', 0, 0, []);
    expect(['low', 'moderate', 'heavy']).toContain(emptyCrowd.level);
  });
});
