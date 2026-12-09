import { lazy, Suspense, useEffect } from "react";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import OfflineIndicator from "@/components/OfflineIndicator";
import UpdateBanner from "@/components/UpdateBanner";
import { MetroCardProvider } from "@/contexts/MetroCardContext";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { WelcomeOverlay } from "@/components/WelcomeOverlay";
import { OutageApologyModal } from "@/components/OutageApologyModal";
import { Analytics } from "@vercel/analytics/react";
import { stationToSlug, extractLangFromPathname, STATIC_GUIDE_SLUGS, resolveSeoPathname, buildRouteSeoMeta } from "@/lib/seoRoutes";
import Index from "./pages/Index";

const upsertHeadLink = (rel: string, href: string, hreflang?: string) => {
  const selector = hreflang
    ? `link[rel="${rel}"][hreflang="${hreflang}"]`
    : `link[rel="${rel}"]`;
  let el = document.querySelector(selector) as HTMLLinkElement | null;
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', rel);
    if (hreflang) el.setAttribute('hreflang', hreflang);
    document.head.appendChild(el);
  }
  el.href = href;
};

const upsertMeta = (attr: 'name' | 'property', key: string, content: string) => {
  let el = document.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
};

const fmt12 = (hhmm?: string | null) => {
  if (!hhmm || !hhmm.includes(':')) return '06:20 AM';
  const [hRaw, mRaw] = hhmm.split(':').map(Number);
  const period = hRaw >= 12 ? 'PM' : 'AM';
  const h12 = hRaw % 12 || 12;
  return `${String(h12).padStart(2, '0')}:${String(mRaw).padStart(2, '0')} ${period}`;
};

/**
 * Dynamically synchronizes <link rel="canonical">, hreflang alternates, title,
 * and meta description to match sitemap.xml and pre-rendered HTML.
 */
function CanonicalHead() {
  const location = useLocation();

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const from = params.get('from') || params.get('orig');
    const to = params.get('to') || params.get('dest');
    const station = params.get('station') || params.get('st');

    const { lang, cleanPath } = extractLangFromPathname(location.pathname);
    const trimmedClean = cleanPath.replace(/\/+$/, '') || '/';
    const BASE = 'https://www.ahmedabadmetro.site';

    let canonicalSuffix = '/';
    if (from && to) {
      canonicalSuffix = `/route/${stationToSlug(from)}-to-${stationToSlug(to)}`;
    } else if (station && !from && !to) {
      canonicalSuffix = `/station/${stationToSlug(station)}`;
    } else if (trimmedClean.startsWith('/route/')) {
      canonicalSuffix = `/route/${trimmedClean.slice('/route/'.length)}`;
    } else if (trimmedClean.startsWith('/station/')) {
      canonicalSuffix = `/station/${trimmedClean.slice('/station/'.length)}`;
    } else if (trimmedClean.startsWith('/line/')) {
      const slug = trimmedClean.slice('/line/'.length);
      const canonicalSlug = slug === 'green-line' ? 'yellow-line' : slug;
      canonicalSuffix = `/line/${canonicalSlug}`;
    } else if ((STATIC_GUIDE_SLUGS as readonly string[]).includes(trimmedClean.slice(1))) {
      canonicalSuffix = trimmedClean;
    }

    const langPrefix = lang === 'en' ? '' : `/${lang}`;
    const canonicalHref =
      canonicalSuffix === '/'
        ? `${BASE}${langPrefix || '/'}`
        : `${BASE}${langPrefix}${canonicalSuffix}`;

    upsertHeadLink('canonical', canonicalHref);

    const enHref = `${BASE}${canonicalSuffix}`;
    upsertHeadLink('alternate', enHref, 'en-IN');
    upsertHeadLink('alternate', enHref, 'x-default');

    if (lang !== 'en' || canonicalSuffix === '/' || !canonicalSuffix.startsWith('/route/')) {
      upsertHeadLink('alternate', `${BASE}/gu${canonicalSuffix === '/' ? '' : canonicalSuffix}`, 'gu-IN');
      upsertHeadLink('alternate', `${BASE}/hi${canonicalSuffix === '/' ? '' : canonicalSuffix}`, 'hi-IN');
    }

    if (!from && !to && canonicalSuffix === '/') {
      const defaultTitle = 'AhmMetro — Ahmedabad Metro Live Tracking, Route Planner, Timings & Fare';
      const defaultDesc =
        'Track Ahmedabad Metro trains live with official GMRC timetables, route planner, real-time station arrivals, interactive metro map, and fare calculator across all 53 stations.';
      document.title = defaultTitle;
      upsertMeta('name', 'title', defaultTitle);
      upsertMeta('name', 'description', defaultDesc);
      upsertMeta('property', 'og:title', defaultTitle);
      upsertMeta('property', 'og:description', defaultDesc);
      upsertMeta('property', 'og:url', canonicalHref);
      return;
    }

    // Route-slug pages compute and sync their own metadata inside RouteSeoLanding without duplicate work.
    // Only legacy query-param route deep links (?from=...&to=...) lazily resolve route metadata here.
    let cancelled = false;
    const resolved = resolveSeoPathname(location.pathname);
    if (from && to && resolved.routePair) {
      const { fromId, toId } = resolved.routePair;
      void (async () => {
        const [{ stations }, { calculateFare, planRoute, planRouteWithDeparture, getDayType }, { getServiceWindow }, { getISTDate }] =
          await Promise.all([
            import('@/data/metroData'),
            import('@/lib/routePlanner'),
            import('@/data/timetable'),
            import('@/lib/utils'),
          ]);
        if (cancelled) return;
        const fromSt = stations[fromId];
        const toSt = stations[toId];
        if (!fromSt || !toSt) return;
        const dayType = getDayType(getISTDate());
        const r = planRouteWithDeparture(fromId, toId, 480, dayType) || planRoute(fromId, toId);
        const stopsCount = Math.max(1, (r?.totalStations || 2) - 1);
        const fare = r?.fare || calculateFare(fromId, toId, stopsCount + 1);
        const win = getServiceWindow(fromId, getISTDate());
        const meta = buildRouteSeoMeta(fromSt.name, toSt.name, {
          travelTimeMins: r?.totalTime || Math.max(3, stopsCount * 2),
          stopsCount,
          distanceKm: (stopsCount * 1.15).toFixed(1),
          fare,
          discountFare: (Math.round(fare * 0.9 * 10) / 10).toFixed(2),
          firstTrain: fmt12(win?.first),
          lastTrain: fmt12(win?.last),
        });
        const title =
          lang === 'gu'
            ? `${fromSt.nameGu || fromSt.name} થી ${toSt.nameGu || toSt.name} મેટ્રો સમય, રૂટ અને ભાડું | AhmMetro`
            : lang === 'hi'
              ? `${fromSt.nameHi || fromSt.name} से ${toSt.nameHi || toSt.name} मेट्रो समय, रूट और किराया | AhmMetro`
              : meta.title;
        document.title = title;
        upsertMeta('name', 'title', title);
        upsertMeta('name', 'description', meta.description);
        upsertMeta('property', 'og:title', title);
        upsertMeta('property', 'og:description', meta.description);
        upsertMeta('property', 'og:url', canonicalHref);
      })();
    }

    return () => {
      cancelled = true;
    };
  }, [location.pathname, location.search]);

  return null;
}

// Lazy load NotFound; Index is imported directly so / and /route/* avoid a 2-step waterfall.
const NotFound = lazy(() => import("./pages/NotFound"));

const ROUTE_SUFFIXES = [
  '',
  '/map',
  '/stations',
  '/routes',
  '/route',
  '/fare',
  '/fare-chart',
  '/timings',
  '/airport',
  '/parking',
  '/interchange',
  '/stadium',
  '/gift-city',
  '/live',
  '/live-tracking',
  '/running-status',
  '/gandhinagar',
  '/station/:stationSlug',
  '/route/:routeSlug',
  '/line/:lineSlug',
];

const APP_ROUTE_PATHS = ['', '/gu', '/hi'].flatMap((prefix) =>
  ROUTE_SUFFIXES.map((suffix) => `${prefix}${suffix}` || '/')
);

const App = () => (
  <LanguageProvider>
    <MetroCardProvider>
      {/* Outside the boundary so a crash screen can still offer a waiting update / show toasts */}
      <UpdateBanner />
      <Sonner position="top-center" richColors />
      <ErrorBoundary>
        <WelcomeOverlay />
        <OutageApologyModal />
        <OfflineIndicator />
        <BrowserRouter>
          <CanonicalHead />
          <Suspense fallback={null}>
            <Routes>
              {APP_ROUTE_PATHS.map((routePath) => (
                <Route key={routePath} path={routePath} element={<Index />} />
              ))}
              {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </ErrorBoundary>
      <Analytics />
    </MetroCardProvider>
  </LanguageProvider>
);

export default App;
