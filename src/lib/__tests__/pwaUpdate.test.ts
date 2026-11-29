import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockUpdateSW = vi.fn().mockResolvedValue(undefined);
let registeredCallbacks: {
  onNeedRefresh?: () => void;
  onRegistered?: (reg: ServiceWorkerRegistration | undefined) => void;
  onRegisterError?: (err: unknown) => void;
} = {};

vi.mock('virtual:pwa-register', () => ({
  registerSW: vi.fn((opts: typeof registeredCallbacks) => {
    registeredCallbacks = opts;
    return mockUpdateSW;
  }),
}));

import {
  subscribeToUpdate,
  isUpdateAvailable,
  checkForUpdates,
  applyUpdate,
  initPwaUpdate,
  resetPwaUpdateForTests,
} from '../pwaUpdate';

describe('pwaUpdate module', () => {
  const originalNavigator = globalThis.navigator;
  const originalWindow = (globalThis as unknown as { window?: unknown }).window;
  let mockReload: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.restoreAllMocks();
    resetPwaUpdateForTests();
    mockReload = vi.fn();

    // Define window on globalThis for node test environment
    Object.defineProperty(globalThis, 'window', {
      value: {
        location: { reload: mockReload },
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      },
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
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
  });

  it('subscribes to updates and returns initial false state', () => {
    let updateState: boolean | null = null;
    const unsubscribe = subscribeToUpdate((hasUpdate) => {
      updateState = hasUpdate;
    });

    expect(updateState).toBe(false);
    expect(isUpdateAvailable()).toBe(false);

    unsubscribe();
  });

  it('handles offline state during checkForUpdates without throwing', async () => {
    Object.defineProperty(globalThis, 'navigator', {
      value: { onLine: false },
      configurable: true,
      writable: true,
    });

    const res = await checkForUpdates();
    expect(res.status).toBe('offline');
  });

  it('handles missing service worker support safely', async () => {
    Object.defineProperty(globalThis, 'navigator', {
      value: { onLine: true },
      configurable: true,
      writable: true,
    });

    const res = await checkForUpdates();
    expect(res.status).toBe('already-latest');
  });

  it('checkForUpdates detects already waiting worker and triggers update', async () => {
    const postMessageMock = vi.fn();

    const mockRegistration = {
      waiting: {
        postMessage: postMessageMock,
      },
      update: vi.fn().mockResolvedValue(undefined),
    };

    Object.defineProperty(globalThis, 'navigator', {
      value: {
        onLine: true,
        serviceWorker: {
          getRegistration: vi.fn().mockResolvedValue(mockRegistration),
          addEventListener: vi.fn(),
        },
      },
      configurable: true,
      writable: true,
    });

    const res = await checkForUpdates();
    expect(res.status).toBe('updated');
    expect(postMessageMock).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    expect(mockReload).toHaveBeenCalled();
  });

  it('checkForUpdates returns already-latest when no waiting or installing worker exists', async () => {
    const mockRegistration = {
      waiting: null,
      installing: null,
      update: vi.fn().mockResolvedValue(undefined),
    };

    Object.defineProperty(globalThis, 'navigator', {
      value: {
        onLine: true,
        serviceWorker: {
          getRegistration: vi.fn().mockResolvedValue(mockRegistration),
          addEventListener: vi.fn(),
        },
      },
      configurable: true,
      writable: true,
    });

    const res = await checkForUpdates();
    expect(res.status).toBe('already-latest');
    expect(mockRegistration.update).toHaveBeenCalled();
  });

  it('applyUpdate reloads the page', () => {
    applyUpdate();
    expect(mockReload).toHaveBeenCalled();
  });

  describe('initPwaUpdate & applyUpdate real-world edge cases (bugs repro)', () => {
    const originalDocument = (globalThis as unknown as { document?: unknown }).document;
    const originalSessionStorage = (globalThis as unknown as { sessionStorage?: unknown }).sessionStorage;

    function createSwEnv(initialController: object | null = {}) {
      const swListeners = new Map<string, Set<() => void>>();
      const regListeners = new Map<string, Set<() => void>>();
      const workerListeners = new Map<string, Set<() => void>>();
      const waitingPostMessage = vi.fn();

      const waitingWorker = {
        state: 'installed',
        postMessage: waitingPostMessage,
        addEventListener: (ev: string, cb: () => void) => {
          if (!workerListeners.has(ev)) workerListeners.set(ev, new Set());
          workerListeners.get(ev)!.add(cb);
        },
      };

      const mockReg = {
        waiting: waitingWorker as unknown as ServiceWorker | null,
        installing: null as ServiceWorker | null,
        update: vi.fn().mockResolvedValue(undefined),
        addEventListener: (ev: string, cb: () => void) => {
          if (!regListeners.has(ev)) regListeners.set(ev, new Set());
          regListeners.get(ev)!.add(cb);
        },
      } as unknown as ServiceWorkerRegistration;

      const swContainer = {
        controller: initialController,
        getRegistration: vi.fn().mockResolvedValue(mockReg),
        addEventListener: (ev: string, cb: () => void) => {
          if (!swListeners.has(ev)) swListeners.set(ev, new Set());
          swListeners.get(ev)!.add(cb);
        },
        dispatchControllerChange: (newController: object = {}) => {
          swContainer.controller = newController;
          swListeners.get('controllerchange')?.forEach((cb) => cb());
        },
      };

      Object.defineProperty(globalThis, 'navigator', {
        value: {
          onLine: true,
          serviceWorker: swContainer,
        },
        configurable: true,
        writable: true,
      });

      Object.defineProperty(globalThis, 'document', {
        value: {
          visibilityState: 'visible',
          addEventListener: vi.fn(),
        },
        configurable: true,
        writable: true,
      });

      const store: Record<string, string> = {};
      Object.defineProperty(globalThis, 'sessionStorage', {
        value: {
          getItem: (k: string) => store[k] ?? null,
          setItem: (k: string, v: string) => { store[k] = v; },
          removeItem: (k: string) => { delete store[k]; },
        },
        configurable: true,
        writable: true,
      });

      return { swContainer, mockReg, waitingPostMessage, workerListeners, store };
    }

    beforeEach(() => {
      vi.useFakeTimers();
      mockUpdateSW.mockReset();
      mockUpdateSW.mockResolvedValue(undefined);
      registeredCallbacks = {};
    });

    afterEach(() => {
      vi.useRealTimers();
      if (originalDocument !== undefined) {
        Object.defineProperty(globalThis, 'document', {
          value: originalDocument,
          configurable: true,
          writable: true,
        });
      }
      if (originalSessionStorage !== undefined) {
        Object.defineProperty(globalThis, 'sessionStorage', {
          value: originalSessionStorage,
          configurable: true,
          writable: true,
        });
      }
    });

    it('reloads when user applies update even if initial controller was null (claimed after load)', () => {
      const env = createSwEnv(null);
      initPwaUpdate();

      // Workbox registration completes with waiting null first, then claims page via clientsClaim
      (env.mockReg as unknown as { waiting: ServiceWorker | null }).waiting = null;
      registeredCallbacks.onRegistered?.(env.mockReg);

      // Initial claim: should NOT reload
      env.swContainer.dispatchControllerChange({ id: 'v1' });
      expect(mockReload).not.toHaveBeenCalled();

      // Later update arrives and user clicks Update Now
      registeredCallbacks.onNeedRefresh?.();
      expect(isUpdateAvailable()).toBe(true);

      applyUpdate();
      env.swContainer.dispatchControllerChange({ id: 'v2' });
      expect(mockReload).toHaveBeenCalledTimes(1);
    });

    it('posts SKIP_WAITING directly and forces fallback reload if controllerchange never fires', async () => {
      const env = createSwEnv({ id: 'v1' });
      // Simulate recent reload 1s ago which previously caused controllerchange to swallow reload
      env.store['ahm_pwa_reload_time'] = String(Date.now() - 1000);

      initPwaUpdate();
      registeredCallbacks.onRegistered?.(env.mockReg);

      applyUpdate();
      expect(env.waitingPostMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });

      // controllerchange never fires -> fallback timer must reload
      await vi.advanceTimersByTimeAsync(2000);
      expect(mockReload).toHaveBeenCalled();
    });

    it('reloads immediately via getRegistration when waiting worker already activated/cleared', async () => {
      const env = createSwEnv({ id: 'v1' });
      (env.mockReg as unknown as { waiting: ServiceWorker | null }).waiting = null;

      initPwaUpdate();
      registeredCallbacks.onRegistered?.(env.mockReg);

      applyUpdate();
      await Promise.resolve();
      await Promise.resolve();
      expect(mockReload).toHaveBeenCalledTimes(1);
    });

    it('reloads immediately when waiting worker transitions directly to activated', () => {
      const env = createSwEnv({ id: 'v1' });
      initPwaUpdate();
      registeredCallbacks.onRegistered?.(env.mockReg);

      applyUpdate();
      expect(mockReload).not.toHaveBeenCalled();

      (env.mockReg.waiting as unknown as { state: string }).state = 'activated';
      env.workerListeners.get('statechange')?.forEach((cb) => cb());

      expect(mockReload).toHaveBeenCalledTimes(1);
    });

    it('activates and reloads if worker is still installing when Update Now is clicked', async () => {
      const env = createSwEnv({ id: 'v1' });
      const instListeners = new Map<string, Set<() => void>>();
      const instPostMessage = vi.fn();
      const installingWorker = {
        state: 'installing',
        postMessage: instPostMessage,
        addEventListener: (ev: string, cb: () => void) => {
          if (!instListeners.has(ev)) instListeners.set(ev, new Set());
          instListeners.get(ev)!.add(cb);
        },
      };

      (env.mockReg as unknown as { waiting: ServiceWorker | null }).waiting = null;
      (env.mockReg as unknown as { installing: ServiceWorker | null }).installing =
        installingWorker as unknown as ServiceWorker;

      initPwaUpdate();
      registeredCallbacks.onRegistered?.(env.mockReg);

      applyUpdate();
      await Promise.resolve();

      // Finish installation -> moves to waiting
      installingWorker.state = 'installed';
      (env.mockReg as unknown as { installing: ServiceWorker | null }).installing = null;
      (env.mockReg as unknown as { waiting: ServiceWorker | null }).waiting =
        installingWorker as unknown as ServiceWorker;
      instListeners.get('statechange')?.forEach((cb) => cb());

      expect(instPostMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
      env.swContainer.dispatchControllerChange({ id: 'v2' });
      expect(mockReload).toHaveBeenCalledTimes(1);
    });
  });
});
