import { registerSW } from 'virtual:pwa-register';

export type UpdateStatus = 'updated' | 'already-latest' | 'offline' | 'error';

export interface CheckUpdateResult {
  status: UpdateStatus;
  message?: string;
}

type UpdateCallback = (hasUpdate: boolean) => void;

let updateSWFn: ((reloadPage?: boolean) => Promise<void>) | null = null;
let swRegistration: ServiceWorkerRegistration | null = null;
let isUpdateAvailableState = false;
let isInitialized = false;
let userInitiatedUpdate = false;
let hasReloaded = false;
let knownController: ServiceWorker | null = null;
let fallbackReloadTimer: ReturnType<typeof setTimeout> | null = null;
let updateCheckIntervalId: ReturnType<typeof setInterval> | null = null;
const listeners = new Set<UpdateCallback>();

function notifyListeners(hasUpdate: boolean) {
  isUpdateAvailableState = hasUpdate;
  listeners.forEach((callback) => {
    try {
      callback(hasUpdate);
    } catch (err) {
      console.error('Error in PWA update listener:', err);
    }
  });
}

function clearFallbackReloadTimer() {
  if (fallbackReloadTimer !== null) {
    clearTimeout(fallbackReloadTimer);
    fallbackReloadTimer = null;
  }
}

function triggerReloadOnce(forceBypassThrottle = false): void {
  if (typeof window === 'undefined' || hasReloaded) return;

  if (!forceBypassThrottle && typeof sessionStorage !== 'undefined') {
    try {
      const now = Date.now();
      const lastReload = Number(sessionStorage.getItem('ahm_pwa_reload_time') || '0');
      if (now - lastReload < 6000) {
        return;
      }
      sessionStorage.setItem('ahm_pwa_reload_time', String(now));
    } catch {
      // Ignore storage errors
    }
  } else if (typeof sessionStorage !== 'undefined') {
    try {
      sessionStorage.removeItem('ahm_pwa_reload_time');
    } catch {
      // Ignore storage errors
    }
  }

  clearFallbackReloadTimer();
  hasReloaded = true;
  notifyListeners(false);
  window.location.reload();
}

function activateWaitingWorker(worker: ServiceWorker): void {
  try {
    worker.addEventListener?.('statechange', () => {
      if (worker.state === 'activated' && userInitiatedUpdate) {
        triggerReloadOnce(true);
      }
    });
  } catch {
    // Ignore listener attachment errors in restricted environments
  }
  worker.postMessage({ type: 'SKIP_WAITING' });
}

/**
 * Resets module state between isolated unit tests.
 */
export function resetPwaUpdateForTests(): void {
  clearFallbackReloadTimer();
  if (updateCheckIntervalId !== null) {
    clearInterval(updateCheckIntervalId);
    updateCheckIntervalId = null;
  }
  updateSWFn = null;
  swRegistration = null;
  isUpdateAvailableState = false;
  isInitialized = false;
  userInitiatedUpdate = false;
  hasReloaded = false;
  knownController = null;
  listeners.clear();
}

/**
 * Subscribe to update state changes.
 * Calls callback immediately with current state.
 */
export function subscribeToUpdate(callback: UpdateCallback): () => void {
  listeners.add(callback);
  callback(isUpdateAvailableState);
  return () => {
    listeners.delete(callback);
  };
}

/**
 * Returns whether a service worker update is currently available/installed.
 */
export function isUpdateAvailable(): boolean {
  return isUpdateAvailableState;
}

/**
 * Immediately applies the waiting update and reloads the application.
 */
export function applyUpdate(targetRegistration?: ServiceWorkerRegistration | null): void {
  if (typeof window === 'undefined') return;

  userInitiatedUpdate = true;
  hasReloaded = false;

  const scheduleFallbackReload = (delayMs = 1500) => {
    clearFallbackReloadTimer();
    fallbackReloadTimer = setTimeout(() => {
      fallbackReloadTimer = null;
      triggerReloadOnce(true);
    }, delayMs);
  };

  const reg = targetRegistration || swRegistration;

  if (reg?.waiting) {
    activateWaitingWorker(reg.waiting);

    if (updateSWFn) {
      try {
        Promise.resolve(updateSWFn(true)).catch(() => {
          triggerReloadOnce(true);
        });
      } catch {
        triggerReloadOnce(true);
      }
    }

    if (!isInitialized && !updateSWFn) {
      triggerReloadOnce(true);
    } else {
      scheduleFallbackReload(1500);
    }
    return;
  }

  if (updateSWFn) {
    try {
      Promise.resolve(updateSWFn(true)).catch(() => {
        triggerReloadOnce(true);
      });
    } catch {
      triggerReloadOnce(true);
    }
  }

  if (
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    typeof navigator.serviceWorker.getRegistration === 'function'
  ) {
    scheduleFallbackReload(1500);
    navigator.serviceWorker
      .getRegistration()
      .then((activeReg) => {
        if (activeReg?.waiting) {
          swRegistration = activeReg;
          activateWaitingWorker(activeReg.waiting);
          return;
        }
        if (activeReg?.installing) {
          scheduleFallbackReload(4000);
          const installing = activeReg.installing;
          installing.addEventListener?.('statechange', () => {
            if (installing.state === 'installed' && activeReg.waiting) {
              activateWaitingWorker(activeReg.waiting);
            } else if (installing.state === 'activated') {
              triggerReloadOnce(true);
            }
          });
          return;
        }
        triggerReloadOnce(true);
      })
      .catch(() => {
        triggerReloadOnce(true);
      });
  } else {
    triggerReloadOnce(true);
  }
}

/**
 * Manually forces a check for service worker updates.
 * Used by the "Check for Updates" button in SideMenu.
 */
export async function checkForUpdates(): Promise<CheckUpdateResult> {
  if (typeof window === 'undefined') {
    return { status: 'already-latest', message: 'Window not defined' };
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { status: 'offline', message: 'Currently offline' };
  }

  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return { status: 'already-latest', message: 'Service Worker not supported' };
  }

  try {
    const reg = swRegistration || (await navigator.serviceWorker.getRegistration());
    if (!reg) {
      return { status: 'already-latest', message: 'No service worker registered' };
    }

    // If an update is already downloaded and waiting, activate it immediately
    if (reg.waiting) {
      notifyListeners(true);
      applyUpdate(reg);
      return { status: 'updated', message: 'Update ready! Applying...' };
    }

    // Force browser to check server for byte differences in sw.js
    await reg.update();

    if (reg.waiting || reg.installing) {
      notifyListeners(true);
      if (reg.waiting) {
        applyUpdate(reg);
      }
      return { status: 'updated', message: 'New version found! Installing...' };
    }

    return { status: 'already-latest', message: 'Up to date' };
  } catch (err) {
    console.error('Failed to check for updates:', err);
    return { status: 'error', message: 'Update check failed' };
  }
}

/**
 * Initializes PWA update lifecycle listeners, periodic background checks,
 * and visibilitychange listeners.
 */
export function initPwaUpdate(): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }

  if (isInitialized) return;
  isInitialized = true;

  try {
    knownController = navigator.serviceWorker.controller ?? null;

    updateSWFn = registerSW({
      immediate: true,
      onNeedRefresh() {
        notifyListeners(true);
      },
      onRegistered(registration) {
        if (!registration) return;
        swRegistration = registration;

        // If an update is already waiting, flag it immediately
        if (registration.waiting) {
          notifyListeners(true);
        }

        // Listen for new worker installation
        registration.addEventListener('updatefound', () => {
          const installingWorker = registration.installing;
          if (!installingWorker) return;

          installingWorker.addEventListener('statechange', () => {
            if (installingWorker.state === 'installed') {
              // If there's an existing active controller, this is an update
              if (navigator.serviceWorker.controller || knownController) {
                notifyListeners(true);
              }
            }
          });
        });

        // Returning to the app fires both visibilitychange and focus; at most one check a minute.
        let lastUpdateCheckAt = 0;
        const checkForUpdateThrottled = () => {
          if (!navigator.onLine || !swRegistration) return;
          const now = Date.now();
          if (now - lastUpdateCheckAt < 60 * 1000) return;
          lastUpdateCheckAt = now;
          swRegistration.update().catch(() => {});
        };

        // 1. Initial check for updates immediately on load
        checkForUpdateThrottled();

        // 2. Periodic background update check every 15 minutes
        if (updateCheckIntervalId !== null) clearInterval(updateCheckIntervalId);
        updateCheckIntervalId = setInterval(checkForUpdateThrottled, 15 * 60 * 1000);

        // 3. Check for updates whenever user returns to the app / tab
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') checkForUpdateThrottled();
        });

        // 4. Check on window focus
        window.addEventListener('focus', checkForUpdateThrottled);
      },
      onRegisterError(error) {
        console.error('Service Worker registration error:', error);
      },
    });

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      const prevController = knownController;
      knownController = navigator.serviceWorker.controller ?? null;

      // Initial install via clientsClaim transitions null -> SW without an update.
      if (!prevController && !userInitiatedUpdate && !isUpdateAvailableState) {
        return;
      }

      triggerReloadOnce(userInitiatedUpdate);
    });
  } catch (err) {
    console.error('Failed to initialize PWA updater:', err);
  }
}
