import React, { useEffect, useState, useCallback, useRef } from 'react';

interface AppSplashProps {
  isSuspenseFallback?: boolean;
}

export const AppSplash: React.FC<AppSplashProps> = ({ isSuspenseFallback = false }) => {
  const isInstalledTwa = typeof window !== 'undefined' && (
    window.matchMedia('(display-mode: standalone)').matches ||
    (typeof document !== 'undefined' && document.referrer.includes('android-app://'))
  );

  const [phase, setPhase] = useState<'animating' | 'exiting' | 'finished'>('animating');
  const [statusText, setStatusText] = useState('Connecting Network...');
  const startTimeRef = useRef<number>(Date.now());
  const minDurationMs = 0; // Exit as soon as the map is ready — no artificial wait before users can act
  const maxTimeoutMs = 2500; // Hard timeout safety net

  const triggerExit = useCallback(() => {
    setPhase((prev) => {
      if (prev === 'finished' || prev === 'exiting') return prev;
      setStatusText('Network Ready');
      return 'exiting';
    });

    // After the exit morph animation finishes (380ms), completely unmount
    setTimeout(() => {
      setPhase('finished');
    }, 400);
  }, []);

  const handleMapReady = useCallback(() => {
    const elapsed = Date.now() - startTimeRef.current;
    const remaining = Math.max(0, minDurationMs - elapsed);
    setTimeout(triggerExit, remaining);
  }, [triggerExit]);

  useEffect(() => {
    if (isSuspenseFallback || isInstalledTwa) return;

    // Listen for custom event from MetroMap or timetable readiness
    const onMapReady = () => handleMapReady();
    window.addEventListener('ahm-map-ready', onMapReady);

    // Dynamic status text transition
    const t1 = setTimeout(() => {
      setStatusText('Loading Live Metros...');
    }, 400);

    // Hard fallback timer in case tile network is slow
    const fallbackTimer = setTimeout(() => {
      handleMapReady();
    }, maxTimeoutMs);

    return () => {
      window.removeEventListener('ahm-map-ready', onMapReady);
      clearTimeout(t1);
      clearTimeout(fallbackTimer);
    };
  }, [handleMapReady, isSuspenseFallback, isInstalledTwa]);

  // If installed as TWA, unmounted, or finished, render nothing
  if (isInstalledTwa || phase === 'finished') {
    return null;
  }

  const isExiting = phase === 'exiting';

  return (
    <div
      role="status"
      aria-label="Starting AhmMetro"
      onClick={triggerExit}
      className={`fixed inset-0 z-[9999] bg-background text-foreground flex flex-col items-center justify-center select-none overflow-hidden cursor-pointer transition-opacity duration-150 ${
        isExiting ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Central Content Box */}
      <div
        className={`relative z-10 flex flex-col items-center text-center px-6 transition-opacity duration-150 ${
          isExiting ? 'opacity-0' : 'opacity-100'
        }`}
      >
        {/* Crisp Train Emblem Badge */}
        <div className="mb-6 w-24 h-24 sm:w-28 sm:h-28 rounded-3xl border border-border bg-slate-900 shadow-2xl flex items-center justify-center p-3.5 sm:p-4">
          <svg
            viewBox="0 0 120 120"
            className="w-full h-full"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <path
              d="M20 74L30 38C32.5 29 40.5 22 50.5 22H69.5C79.5 22 87.5 29 90 38L100 74C102 81 97 88 89.5 88H30.5C23 88 18 81 20 74Z"
              fill="#1E3A8A"
              stroke="#3B82F6"
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            <path
              d="M32 46L36 34C38 30 43 28 48 28H72C77 28 82 30 84 34L88 46C89.5 50 86.5 54 82 54H38C33.5 54 30.5 50 32 46Z"
              fill="#0B132B"
              stroke="#60A5FA"
              strokeWidth="2"
            />
            <path
              d="M40 32L36 44"
              stroke="rgba(255,255,255,0.6)"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <path
              d="M28 64H92"
              stroke="#1D4ED8"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <circle cx="38" cy="74" r="5" fill="#F8FAFC" />
            <circle cx="82" cy="74" r="5" fill="#F8FAFC" />
            <circle cx="60" cy="74" r="3.5" fill="#3B82F6" />
            <path
              d="M44 88L40 96M76 88L80 96"
              stroke="#64748B"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
          </svg>
        </div>

        {/* Brand Name Typography */}
        <div className="flex flex-col items-center gap-1">
          <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-foreground font-sans">
            Ahm<span className="text-blue-600 dark:text-blue-500">Metro</span>
          </h1>
          <p className="text-[11px] sm:text-xs font-semibold tracking-[0.16em] uppercase text-muted-foreground">
            Ahmedabad &amp; Gandhinagar
          </p>
        </div>

        {/* Calm Rail Progress Indicator */}
        <div className="w-48 sm:w-56 h-1 mt-7 rounded-full bg-muted overflow-hidden">
          <div className="h-full w-2/5 rounded-full bg-blue-500 motion-safe:animate-pulse" />
        </div>

        {/* Subtle Readiness Label */}
        <div className="flex items-center gap-2 mt-3.5 text-[11px] font-medium text-muted-foreground font-sans">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
          <span>{statusText}</span>
        </div>
      </div>
    </div>
  );
};

export default AppSplash;
