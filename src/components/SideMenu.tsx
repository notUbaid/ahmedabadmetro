import { useState, useEffect, useRef, lazy, Suspense } from 'react';
import { Menu, X, Route, Moon, Sun, Lightbulb, Coffee, CreditCard, Check, ArrowLeftRight, Download, Compass } from 'lucide-react';
const TipsDialog = lazy(() => import('./TipsDialog').then(m => ({ default: m.TipsDialog })));
const CommuteSetup = lazy(() => import('./CommuteSetup').then(m => ({ default: m.CommuteSetup })));
import { useMetroCard } from '@/contexts/MetroCardContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { getCommuteSettings } from '@/lib/commuteStorage';

import { toast } from 'sonner';
import { Languages } from 'lucide-react';
import { t, type Language } from '@/lib/i18n';
import { trackAction } from '@/lib/analytics';

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: 'accepted' | 'dismissed';
    platform: string;
  }>;
  prompt(): Promise<void>;
}

interface SideMenuProps {
  onOpenRoutePlanner: (origin?: string, destination?: string) => void;
  onOpenGuide?: (guideKey: 'fare' | 'timings' | 'airport' | 'parking' | 'interchange' | 'stadium' | 'gift-city' | 'stations') => void;
}

const INSTALL_NUDGE_KEY = 'ahm_install_nudge_dismissed_at';
const INSTALL_NUDGE_COOLDOWN_MS = 14 * 24 * 60 * 60 * 1000; // 14 days

const shouldShowInstallNudge = (): boolean => {
  try {
    const dismissedAt = Number(localStorage.getItem(INSTALL_NUDGE_KEY) || 0);
    return Date.now() - dismissedAt > INSTALL_NUDGE_COOLDOWN_MS;
  } catch {
    return false; // Can't remember a dismissal, so don't risk nagging every launch
  }
};

const rememberInstallNudgeDismissed = () => {
  try {
    localStorage.setItem(INSTALL_NUDGE_KEY, String(Date.now()));
  } catch {
    // Ignore storage errors
  }
};

const GooglePlayIcon = ({ className = "w-5 h-5" }: { className?: string }) => (
  <svg className={className} viewBox="0 0 512 512" fill="none">
    <path d="M325.3 234.3L104.6 13l280.8 161.2-60.1 59.9z" fill="#00E676"/>
    <path d="M47 38.6c-5.7 6.4-9 15.3-9 25.8v383.2c0 10.5 3.3 19.4 9 25.8l219.7-219.7L47 38.6z" fill="#00B0FF"/>
    <path d="M325.3 277.7l60.1 60.1-280.8 161.2 220.7-221.3z" fill="#FF3D00"/>
    <path d="M465 238.4l-79.6-45.7-60.1 59.9 60.1 60.1 79.6-45.7c15.2-8.7 15.2-22.9 0-31.6z" fill="#FFC107"/>
  </svg>
);

export const SideMenu = ({ onOpenRoutePlanner, onOpenGuide }: SideMenuProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const [isTipsOpen, setIsTipsOpen] = useState(false);
  const [isCommuteOpen, setIsCommuteOpen] = useState(false);
  const [isDark, setIsDark] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstallable, setIsInstallable] = useState(false);
  const [isAndroidWebUser, setIsAndroidWebUser] = useState(false);
  const [isStandaloneApp, setIsStandaloneApp] = useState(false);
  const { hasMetroCard, setHasMetroCard } = useMetroCard();
  const { language, setLanguage } = useLanguage();
  const languageRef = useRef(language);
  languageRef.current = language;
  const commuteSettings = getCommuteSettings();

  useEffect(() => {
    // Detect Android web users (exclude iOS, desktop, and already-installed PWA/Play Store TWA)
    if (typeof window !== 'undefined' && typeof navigator !== 'undefined') {
      const ua = navigator.userAgent || '';
      const isAndroid = /android/i.test(ua);
      const isIOS = /iphone|ipad|ipod/i.test(ua);

      const isStandalone = 
        window.matchMedia('(display-mode: standalone)').matches ||
        window.matchMedia('(display-mode: fullscreen)').matches ||
        window.matchMedia('(display-mode: minimal-ui)').matches ||
        ('standalone' in navigator && Boolean((navigator as unknown as { standalone?: boolean }).standalone)) ||
        document.referrer.startsWith('android-app://') ||
        ua.includes('wv');

      if (isStandalone) {
        setIsStandaloneApp(true);
      }
      if (isAndroid && !isIOS && !isStandalone) {
        setIsAndroidWebUser(true);
      }
    }

    // index.html applies the stored/system theme before first paint; mirror it into state here.
    const root = document.documentElement;
    let stored: string | null = null;
    try {
      stored = localStorage.getItem('theme');
    } catch {
      // Storage blocked: fall back to system preference
    }
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;

    if (stored === 'dark' || (!stored && prefersDark)) {
      root.classList.add('dark');
      setIsDark(true);
    }

    let promptTimeout: ReturnType<typeof setTimeout> | undefined;

    const handleBeforeInstallPrompt = (e: Event) => {
      const event = e as BeforeInstallPromptEvent;
      event.preventDefault();
      setDeferredPrompt(event);
      setIsInstallable(true);

      // After 30s of use, offer install as a dismissible toast — never by hijacking the user's next tap.
      if (promptTimeout || !shouldShowInstallNudge()) return;
      promptTimeout = setTimeout(() => {
        let installed = false;
        toast(t('install.nudge', languageRef.current), {
          duration: 12000,
          action: {
            label: t('menu.installApp', languageRef.current),
            onClick: async () => {
              try {
                await event.prompt();
                const { outcome } = await event.userChoice;
                if (outcome === 'accepted') {
                  installed = true;
                  setIsInstallable(false);
                }
                setDeferredPrompt(null);
              } catch (err) {
                console.debug('Install prompt unavailable', err);
              }
            },
          },
          onDismiss: () => { if (!installed) rememberInstallNudgeDismissed(); },
          onAutoClose: () => { if (!installed) rememberInstallNudgeDismissed(); },
        });
      }, 30000);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      clearTimeout(promptTimeout);
    };
  }, []);

  const handleInstallClick = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstallable(false);
    }
    setDeferredPrompt(null);
  };

  const toggleTheme = () => {
    const root = document.documentElement;
    const newIsDark = !isDark;

    if (newIsDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('theme', newIsDark ? 'dark' : 'light');
    } catch {
      // Storage blocked: theme still applies for this session
    }

    setIsDark(newIsDark);
    trackAction('theme_toggle');
  };

  const handleSelectLanguage = (nextLang: Language) => {
    if (nextLang !== language) trackAction('lang_switch');
    setLanguage(nextLang);
  };

  const handleRoutePlanner = () => {
    setIsOpen(false);
    onOpenRoutePlanner();
  };

  const menuItems = [
    {
      icon: Route,
      label: t('menu.planRoute', language),
      onClick: handleRoutePlanner,
      description: t('menu.planRouteDesc', language)
    },
    {
      icon: ArrowLeftRight,
      label: t('menu.dailyCommute', language),
      onClick: () => {
        setIsOpen(false);
        setIsCommuteOpen(true);
      },
      description: commuteSettings ? t('menu.commuteConfigured', language) : t('menu.dailyCommuteDesc', language),
      customIconColor: commuteSettings ? 'text-purple-600 dark:text-purple-400' : 'text-muted-foreground',
      customBgColor: commuteSettings ? 'bg-purple-500/15' : 'bg-muted',
      isToggle: commuteSettings !== null,
      isActive: commuteSettings !== null
    },
    {
      icon: CreditCard,
      label: t('menu.metroCard', language),
      onClick: () => setHasMetroCard(!hasMetroCard),
      description: hasMetroCard ? t('menu.metroCardApplied', language) : t('menu.metroCardDesc', language),
      customIconColor: hasMetroCard ? 'text-green-600 dark:text-green-400' : 'text-muted-foreground',
      customBgColor: hasMetroCard ? 'bg-green-500/15' : 'bg-muted',
      isToggle: true,
      isActive: hasMetroCard
    },
    {
      icon: isDark ? Sun : Moon,
      label: isDark ? t('menu.lightMode', language) : t('menu.darkMode', language),
      onClick: toggleTheme,
      description: t('menu.themeDesc', language)
    },
    {
      icon: Coffee,
      label: t('menu.buyCoffee', language),
      onClick: () => window.open('https://buymeacoffee.com/notUbaid', '_blank', 'noopener,noreferrer'),
      description: t('menu.buyCoffeeDesc', language),
      customIconColor: 'text-yellow-600 dark:text-yellow-400',
      customBgColor: 'bg-yellow-500/15'
    },
    ...(onOpenGuide ? [{
      icon: Compass,
      label: t('menu.guides', language),
      onClick: () => {
        setIsOpen(false);
        onOpenGuide('fare');
      },
      description: t('menu.guidesDesc', language),
      customIconColor: 'text-sky-600 dark:text-sky-400',
      customBgColor: 'bg-sky-500/15'
    }] : []),
    {
      icon: Lightbulb,
      label: t('menu.tips', language),
      onClick: () => {
        setIsOpen(false);
        setIsTipsOpen(true);
      },
      description: t('menu.tipsDesc', language),
      disabled: false
    },
    ...(isAndroidWebUser ? [{
      icon: GooglePlayIcon,
      label: t('menu.playStore', language),
      onClick: () => {
        trackAction('play_store_click');
        setIsOpen(false);
        window.open('https://play.google.com/store/apps/details?id=ahmedabadmetro.site', '_blank', 'noopener,noreferrer');
      },
      description: t('menu.playStoreDesc', language),
      customIconColor: '',
      customBgColor: 'bg-emerald-500/15'
    }] : (isInstallable ? [{
      icon: Download,
      label: t('menu.installApp', language),
      onClick: handleInstallClick,
      description: t('menu.installAppDesc', language),
      customIconColor: 'text-blue-600 dark:text-blue-400',
      customBgColor: 'bg-blue-500/15'
    }] : [])),
  ];

  return (
    <>
      {/* Menu Button */}
      <button
        onClick={() => setIsOpen(true)}
        aria-label="Open menu"
        className="fixed top-4 right-4 z-[1001] p-3 glass-panel rounded-xl shadow-lg border border-border hover:bg-muted transition-colors pointer-events-auto safe-m-top hover-scale"
      >
        <Menu className="w-5 h-5" />
      </button>

      {/* Backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 z-[1002] bg-black/50 backdrop-blur-sm animate-fade-in"
          onClick={() => setIsOpen(false)}
        />
      )}

      {/* Side Panel */}
      <div
        className={`fixed top-0 right-0 h-full w-72 z-[1003] glass-panel border-l shadow-2xl transition-transform duration-300 ease-out will-change-transform transform-gpu flex flex-col ${isOpen ? 'translate-x-0' : 'translate-x-full'
          }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-border flex-shrink-0">
          <h2 className="font-semibold text-lg">{t('menu.title', language)}</h2>
          <button
            onClick={() => setIsOpen(false)}
            aria-label="Close menu"
            className="p-2 rounded-lg hover:bg-muted transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Menu Items */}
        <div className="p-2 space-y-1 flex-1 overflow-y-auto">
          {menuItems.map((item, index) => (
            <button
              key={index}
              onClick={item.onClick}
              disabled={item.disabled}
              className={`w-full flex items-center gap-3 p-3 rounded-lg transition-colors text-left ${item.disabled
                ? 'opacity-50 cursor-not-allowed'
                : 'hover:bg-muted'
                }`}
            >
              <div className={`p-2 rounded-lg ${item.disabled ? 'bg-muted/50' : (item.customBgColor || 'bg-primary/10')}`}>
                <item.icon className={`w-5 h-5 ${item.disabled ? 'text-muted-foreground' : (item.customIconColor || 'text-primary')}`} />
              </div>
              <div className="flex-1">
                <p className="font-medium text-sm">{item.label}</p>
                <p className="text-xs text-muted-foreground">{item.description}</p>
              </div>
              {item.isToggle && (
                <div className={`w-5 h-5 rounded-md flex items-center justify-center transition-colors ${
                  item.isActive ? 'bg-green-500 text-white' : 'bg-muted border border-border'
                }`}>
                  {item.isActive && <Check size={14} />}
                </div>
              )}
            </button>
          ))}

          {/* Language Selector */}
          <div className="p-3 rounded-xl bg-muted/40 border border-border/50 space-y-2 mt-2">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-md bg-blue-500/15 text-blue-600 dark:text-blue-400">
                <Languages className="w-4 h-4" />
              </div>
              <span className="font-medium text-sm">{t('menu.language', language)}</span>
            </div>
            <div className="grid grid-cols-3 gap-1 p-1 bg-background/80 rounded-lg border border-border/40">
              <button
                onClick={() => handleSelectLanguage('en')}
                className={`py-1.5 px-2 rounded-md text-xs font-semibold transition-all ${
                  language === 'en'
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground hover:bg-muted/50'
                }`}
              >
                English
              </button>
              <button
                onClick={() => handleSelectLanguage('gu')}
                className={`py-1.5 px-2 rounded-md text-xs font-semibold transition-all ${
                  language === 'gu'
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground hover:bg-muted/50'
                }`}
              >
                ગુજરાતી
              </button>
              <button
                onClick={() => handleSelectLanguage('hi')}
                className={`py-1.5 px-2 rounded-md text-xs font-semibold transition-all ${
                  language === 'hi'
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground hover:bg-muted/50'
                }`}
              >
                हिंदी
              </button>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex-shrink-0 p-4 border-t border-border/50 bg-background/50 safe-p-bottom">
          <div className="flex flex-col items-center text-center gap-2">
            <div className="bg-muted/50 p-2 rounded-lg text-[10px] text-muted-foreground leading-relaxed w-full border border-border/50">
              <span className="font-semibold block mb-1">{t('menu.disclaimer', language)}</span>
              {t('menu.disclaimerGovt', language)} {t('menu.disclaimerSource', language)} <a href="https://www.gujaratmetrorail.com/" target="_blank" rel="noopener noreferrer" className="text-blue-500 hover:underline">{t('menu.gmrc', language)}</a>.
            </div>
            
            <div className="flex items-center justify-between w-full px-1 mt-1">
              <p className="text-xs text-muted-foreground font-medium">
                v1.2.1 • {new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(new Date())}
              </p>
              <p className="text-xs text-muted-foreground/70">
                by{' '}
                <a
                  href="https://www.linkedin.com/in/notubaid/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-primary transition-colors font-medium"
                >
                  Ubaid
                </a>
              </p>
            </div>
          </div>
        </div>
      </div>

      <Suspense fallback={null}>
        {isTipsOpen && <TipsDialog isOpen={isTipsOpen} onOpenChange={setIsTipsOpen} />}
        {isCommuteOpen && <CommuteSetup isOpen={isCommuteOpen} onClose={() => setIsCommuteOpen(false)} />}
      </Suspense>
    </>
  );
};

export default SideMenu;
