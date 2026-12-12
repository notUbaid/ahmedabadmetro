import { useState, useEffect } from 'react';
import { X, Train, Clock, Search, Map } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { t } from '@/lib/i18n';
import { requestLocationAccess } from '@/lib/geolocation';
import { resolveSeoPathname } from '@/lib/seoRoutes';

export const WelcomeOverlay = () => {
  const [isOpen, setIsOpen] = useState(false);
  const { language } = useLanguage();

  useEffect(() => {
    if (window.location.pathname === '/stats' || window.location.pathname.startsWith('/stats/')) {
      return;
    }
    let hasSeenWelcome: string | null = null;
    try {
      hasSeenWelcome = localStorage.getItem('hasSeenWelcome');
    } catch {
      // Storage blocked (some WebViews / private modes): treat as seen rather than nag every launch
      return;
    }
    if (hasSeenWelcome) return;

    // Suppress welcome modal if user entered via any deep-link, shared journey, or SEO guide route
    const { isDeepLinkPath } = resolveSeoPathname(window.location.pathname);
    const searchParams = new URLSearchParams(window.location.search);
    const isDeepLink = 
      isDeepLinkPath ||
      searchParams.has('orig') || 
      searchParams.has('from') || 
      searchParams.has('dest') || 
      searchParams.has('to') || 
      searchParams.has('station') || 
      searchParams.has('st') || 
      searchParams.has('line') ||
      searchParams.has('joinTrain');

    if (!isDeepLink) {
      setIsOpen(true);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  const handleClose = () => {
    try {
      localStorage.setItem('hasSeenWelcome', 'true');
    } catch {
      // Ignore storage write errors
    }
    setIsOpen(false);
  };

  // "Let's go" is the moment the location prompt makes sense: the user has just read what it's for.
  const handleGetStarted = () => {
    handleClose();
    requestLocationAccess();
  };

  if (!isOpen) return null;

  return (
    <div 
      className="fixed inset-0 z-[3000] flex items-center justify-center bg-black/65 p-4 animate-in fade-in duration-300"
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-title"
    >
      <div className="bg-background rounded-2xl shadow-2xl w-full max-w-md overflow-hidden relative animate-in zoom-in-95 duration-300">
        <button 
          onClick={handleClose} 
          aria-label={t('common.close', language)}
          className="absolute top-4 right-4 p-2 bg-muted/50 hover:bg-muted rounded-full transition-colors z-10"
        >
          <X className="w-5 h-5" />
        </button>
        
        <div className="bg-muted/30 p-6 text-center border-b border-border">
          <div className="w-14 h-14 bg-primary rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-sm">
            <Train className="w-7 h-7 text-primary-foreground" />
          </div>
          <h2 id="welcome-title" className="text-2xl font-bold text-foreground">{t('welcome.title', language)}</h2>
          <p className="text-muted-foreground mt-1.5 text-sm leading-relaxed">{t('welcome.subtitle', language)}</p>
        </div>

        <div className="p-6 space-y-4">
          <div className="flex gap-4 items-start">
            <div className="p-2 bg-blue-100 dark:bg-blue-900/30 rounded-lg shrink-0">
              <Search className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            </div>
            <div>
              <h3 className="font-semibold text-sm">{t('welcome.feature1Title', language)}</h3>
              <p className="text-xs text-muted-foreground mt-1">{t('welcome.feature1Desc', language)}</p>
            </div>
          </div>
          
          <div className="flex gap-4 items-start">
            <div className="p-2 bg-emerald-100 dark:bg-emerald-900/30 rounded-lg shrink-0">
              <Map className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div>
              <h3 className="font-semibold text-sm">{t('welcome.feature2Title', language)}</h3>
              <p className="text-xs text-muted-foreground mt-1">{t('welcome.feature2Desc', language)}</p>
            </div>
          </div>

          <div className="flex gap-4 items-start">
            <div className="p-2 bg-purple-100 dark:bg-purple-900/30 rounded-lg shrink-0">
              <Clock className="w-5 h-5 text-purple-600 dark:text-purple-400" />
            </div>
            <div>
              <h3 className="font-semibold text-sm">{t('welcome.feature3Title', language)}</h3>
              <p className="text-xs text-muted-foreground mt-1">{t('welcome.feature3Desc', language)}</p>
            </div>
          </div>
        </div>

        <div className="p-4 bg-muted/30 border-t border-border flex justify-center">
          <button
            onClick={handleGetStarted}
            className="w-full flex items-center justify-center gap-2 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold py-3 px-4 rounded-xl shadow-sm transition-colors"
          >
            <span>{t('welcome.letsGo', language)}</span>
            <Train className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
