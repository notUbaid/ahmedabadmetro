import React from 'react';
import { AlertTriangle, RotateCw, Trash2 } from 'lucide-react';
import { track } from '@vercel/analytics';
import { useLanguage } from '@/contexts/LanguageContext';
import { t } from '@/lib/i18n';
import { applyUpdate, isUpdateAvailable } from '@/lib/pwaUpdate';

const reloadApp = () => {
  // A crash is often fixed by the newer build that is already downloaded and waiting.
  if (isUpdateAvailable()) {
    applyUpdate();
  } else {
    window.location.reload();
  }
};

const clearCacheAndReload = async () => {
  // Offline, wiping the service worker cache would leave nothing to load the app from.
  if (navigator.onLine !== false) {
    try {
      if ('serviceWorker' in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        await Promise.all(registrations.map((r) => r.unregister()));
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
    } catch {
      // Reload anyway
    }
  }
  window.location.reload();
};

const ErrorFallback = () => {
  const { language } = useLanguage();

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="app-error-title"
      aria-describedby="app-error-message"
      className="fixed inset-0 z-[3000] flex items-center justify-center bg-background p-6"
    >
      <div className="max-w-sm w-full text-center space-y-4">
        <div className="mx-auto w-14 h-14 rounded-2xl bg-amber-500/15 flex items-center justify-center">
          <AlertTriangle className="w-7 h-7 text-amber-500" />
        </div>
        <h1 id="app-error-title" className="text-xl font-bold text-foreground">
          {t('error.title', language)}
        </h1>
        <p id="app-error-message" className="text-sm text-muted-foreground leading-relaxed">
          {t('error.message', language)}
        </p>
        <div className="space-y-2 pt-2">
          <button
            onClick={reloadApp}
            className="w-full min-h-[44px] py-3 px-4 rounded-xl font-semibold text-primary-foreground bg-primary flex items-center justify-center gap-2 active:scale-[0.98] transition-transform"
          >
            <RotateCw className="w-4 h-4" />
            {t('error.reload', language)}
          </button>
          <button
            onClick={clearCacheAndReload}
            className="w-full min-h-[44px] py-3 px-4 rounded-xl font-medium border border-border bg-muted/40 text-foreground flex items-center justify-center gap-2 active:scale-[0.98] transition-transform"
          >
            <Trash2 className="w-4 h-4" />
            {t('error.clearCache', language)}
          </button>
        </div>
      </div>
    </div>
  );
};

interface ErrorBoundaryState {
  hasError: boolean;
}

/** Catches render errors (including failed lazy-chunk loads) so users get a recovery screen, not a blank page. */
export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('AhmMetro render error:', error, info.componentStack);
    try {
      track('app_crash', { message: String(error?.message || error).slice(0, 200) });
    } catch {
      // Analytics unavailable (dev/offline)
    }
  }

  render() {
    return this.state.hasError ? <ErrorFallback /> : this.props.children;
  }
}

export default ErrorBoundary;
