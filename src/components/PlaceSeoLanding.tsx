import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  ChevronRight,
  Clock,
  CreditCard,
  Footprints,
  Map as MapIcon,
  MapPin,
  Search,
  Share2,
  Train,
} from 'lucide-react';
import { stations, LINE_COLORS } from '@/data/metroData';
import { STATION_FACTS } from '@/data/stationFacts';
import { getServiceWindow } from '@/data/timetable';
import { getPlaceLabel, type PopularPlaceType } from '@/data/popularPlaces';
import {
  getAllEnrichedLandmarks,
  getLandmarkBySlug,
  getLandmarksNearStation,
  buildLandmarkSeoMeta,
} from '@/lib/landmarkUtils';
import {
  calculateFare,
  getAvailableDepartures,
  getDayType,
  planRepresentativeRoute,
  planRoute,
  planRouteWithDeparture,
} from '@/lib/routePlanner';
import { METRO_LINES, routeToSlug, stationToSlug } from '@/lib/seoRoutes';
import { useLanguage } from '@/contexts/LanguageContext';
import { trackShareClick } from '@/lib/analytics';
import { useMetroCard } from '@/contexts/MetroCardContext';
import { getStationName, type Language } from '@/lib/i18n';
import { cn, getISTDate, getISTMinutes } from '@/lib/utils';

interface PlaceSeoLandingProps {
  placeSlug: string | null;
  onOpenStationMap: (stationId?: string) => void;
}

const HUB_ORIGINS = [
  'kalupur',
  'old_high_court',
  'thaltej',
  'paldi',
  'apmc',
  'motera_stadium',
  'sabarmati_railway_station',
  'sabarmati',
  'sector_1',
] as const;

const COPY: Record<
  Language,
  {
    home: string;
    places: string;
    routes: string;
    stations: string;
    fares: string;
    timings: string;
    openMap: string;
    dirTitle: string;
    dirDesc: string;
    searchPlaceholder: string;
    allCategories: string;
    nearestStation: string;
    alternateStation: string;
    walkMode: string;
    autoMode: string;
    minShort: string;
    planFromLabel: string;
    viewRoute: string;
    openStationMap: string;
    shareGuide: string;
    copied: string;
    popularHubRoutes: string;
    smartCard: string;
    gatesAndParking: string;
    nearbyPlaces: string;
    faqTitle: string;
    notFoundTitle: string;
  }
> = {
  en: {
    home: 'Home',
    places: 'Places Near Metro',
    routes: 'Routes',
    stations: 'Stations',
    fares: 'Fares',
    timings: 'Timings',
    openMap: 'Open Live Map',
    dirTitle: 'Ahmedabad & Gandhinagar Places Near Metro (140+ Landmarks)',
    dirDesc:
      'Find the exact nearest operational metro station, walking or auto distance, exit gates, and live fares to malls, hospitals, colleges, temples, and transport hubs.',
    searchPlaceholder: 'Search landmarks (e.g. Kankaria, IIMA, Civil Hospital, Airport)...',
    allCategories: 'All Places',
    nearestStation: 'Nearest Operational Metro Station',
    alternateStation: 'Second Nearest Option',
    walkMode: 'Walkable',
    autoMode: 'Auto / Cab / Feeder',
    minShort: 'min',
    planFromLabel: 'Calculate Route From Your Boarding Station',
    viewRoute: 'View Full Route',
    openStationMap: 'View Station on Live Map',
    shareGuide: 'Share Guide',
    copied: 'Copied!',
    popularHubRoutes: 'Metro Fares & Timings From Major Hubs',
    smartCard: 'Smart Card (-10%)',
    gatesAndParking: 'Station Gates, Landmarks & Parking',
    nearbyPlaces: 'More Destinations Near',
    faqTitle: 'Frequently Asked Questions',
    notFoundTitle: 'Destination Not Found — Browse All Places Near Metro',
  },
  gu: {
    home: 'હોમ',
    places: 'મેટ્રો નજીકના સ્થળો',
    routes: 'રૂટ્સ',
    stations: 'સ્ટેશનો',
    fares: 'ભાડું',
    timings: 'સમયપત્રક',
    openMap: 'લાઇવ મેપ ખોલો',
    dirTitle: 'અમદાવાદ અને ગાંધીનગર મેટ્રો નજીકના મુખ્ય સ્થળો',
    dirDesc:
      'દરેક મુખ્ય મોલ, હોસ્પિટલ, કોલેજ, મંદિર અને બસ/રેલવે હબ માટે નજીકનું મેટ્રો સ્ટેશન, અંતર અને ભાડું શોધો.',
    searchPlaceholder: 'સ્થળ શોધો (દા.ત. કાંકરિયા, IIMA, સિવિલ હોસ્પિટલ)...',
    allCategories: 'તમામ સ્થળો',
    nearestStation: 'સૌથી નજીકનું મેટ્રો સ્ટેશન',
    alternateStation: 'બીજું નજીકનું સ્ટેશન',
    walkMode: 'ચાલીને',
    autoMode: 'ઓટો / કેબ',
    minShort: 'મિનિટ',
    planFromLabel: 'તમારા બોર્ડિંગ સ્ટેશનથી રૂટ ગણતરી કરો',
    viewRoute: 'રૂટ જુઓ',
    openStationMap: 'લાઇવ મેપ પર સ્ટેશન જુઓ',
    shareGuide: 'શેર કરો',
    copied: 'કોપી થયું!',
    popularHubRoutes: 'મુખ્ય હબ પરથી મેટ્રો ભાડું અને સમય',
    smartCard: 'સ્માર્ટ કાર્ડ (-10%)',
    gatesAndParking: 'સ્ટેશન ગેટ્સ અને પાર્કિંગ',
    nearbyPlaces: 'નજીકના અન્ય સ્થળો —',
    faqTitle: 'વારંવાર પૂછાતા પ્રશ્નો',
    notFoundTitle: 'સ્થળ મળ્યું નથી — તમામ સ્થળો જુઓ',
  },
  hi: {
    home: 'होम',
    places: 'मेट्रो के पास प्रमुख स्थान',
    routes: 'रूट्स',
    stations: 'स्टेशन',
    fares: 'किराया',
    timings: 'समय-सारणी',
    openMap: 'लाइव मैप खोलें',
    dirTitle: 'अहमदाबाद और गांधीनगर मेट्रो के नजदीकी प्रमुख स्थान',
    dirDesc:
      'हर प्रमुख मॉल, अस्पताल, कॉलेज, मंदिर और रेलवे/बस हब के लिए सबसे नजदीकी मेट्रो स्टेशन, दूरी और किराया जानें।',
    searchPlaceholder: 'स्थान खोजें (जैसे कांकरिया, IIMA, सिविल हॉस्पिटल)...',
    allCategories: 'सभी स्थान',
    nearestStation: 'सबसे नजदीकी मेट्रो स्टेशन',
    alternateStation: 'दूसरा नजदीकी स्टेशन',
    walkMode: 'पैदल दूरी',
    autoMode: 'ऑटो / कैब',
    minShort: 'मिनट',
    planFromLabel: 'अपने बोर्डिंग स्टेशन से रूट और किराया देखें',
    viewRoute: 'पूरा रूट देखें',
    openStationMap: 'लाइव मैप पर स्टेशन देखें',
    shareGuide: 'शेयर करें',
    copied: 'कॉपी हुआ!',
    popularHubRoutes: 'प्रमुख स्टेशनों से मेट्रो किराया और समय',
    smartCard: 'स्मार्ट कार्ड (-10%)',
    gatesAndParking: 'स्टेशन गेट और पार्किंग',
    nearbyPlaces: 'के पास अन्य प्रमुख स्थान',
    faqTitle: 'अक्सर पूछे जाने वाले प्रश्न',
    notFoundTitle: 'स्थान नहीं मिला — सभी प्रमुख स्थान देखें',
  },
};

function fmt24To12(hhmm?: string | null): string {
  if (!hhmm || !hhmm.includes(':')) return '06:20 AM';
  const [hRaw, mRaw] = hhmm.split(':').map(Number);
  const period = hRaw >= 12 ? 'PM' : 'AM';
  const h12 = hRaw % 12 || 12;
  return `${String(h12).padStart(2, '0')}:${String(mRaw).padStart(2, '0')} ${period}`;
}

export const PlaceSeoLanding: React.FC<PlaceSeoLandingProps> = ({
  placeSlug,
  onOpenStationMap,
}) => {
  const { language, setLanguage } = useLanguage();
  const { hasMetroCard, setHasMetroCard } = useMetroCard();
  const copy = COPY[language];
  const langPrefix = language === 'en' ? '' : `/${language}`;

  const allLandmarks = useMemo(() => getAllEnrichedLandmarks(), []);
  const landmark = useMemo(
    () => (placeSlug ? getLandmarkBySlug(placeSlug) : null),
    [placeSlug]
  );

  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<PopularPlaceType | 'all'>('all');
  const [selectedOrigin, setSelectedOrigin] = useState('kalupur');
  const [shareCopied, setShareCopied] = useState(false);

  const currentIst = useMemo(() => getISTDate(), []);
  const currentDayType = useMemo(() => getDayType(currentIst), [currentIst]);
  const currentMins = useMemo(() => getISTMinutes(), []);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [placeSlug]);

  // Keep origin valid and not equal to target station
  useEffect(() => {
    if (!landmark) return;
    if (selectedOrigin === landmark.primary.station.id) {
      setSelectedOrigin(landmark.primary.station.id === 'kalupur' ? 'thaltej' : 'kalupur');
    }
  }, [landmark, selectedOrigin]);

  const categories = useMemo(() => {
    const present = new Set<PopularPlaceType>();
    for (const item of allLandmarks) present.add(item.place.t);
    return Array.from(present);
  }, [allLandmarks]);

  const filteredDirectory = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allLandmarks.filter((item) => {
      if (selectedCategory !== 'all' && item.place.t !== selectedCategory) return false;
      if (!q) return true;
      return (
        item.place.n.toLowerCase().includes(q) ||
        item.place.k?.toLowerCase().includes(q) ||
        item.primary.station.name.toLowerCase().includes(q) ||
        item.categoryLabel.toLowerCase().includes(q)
      );
    });
  }, [allLandmarks, query, selectedCategory]);

  const allStationsSorted = useMemo(
    () =>
      Object.values(stations)
        .filter((s) => !s.isWIP)
        .sort((a, b) => a.name.localeCompare(b.name)),
    []
  );

  const primaryId = landmark?.primary.station.id ?? null;

  const hubRoutes = useMemo(() => {
    if (!primaryId) return [];
    return HUB_ORIGINS.filter((origId) => origId !== primaryId).map((origId) => {
      const originSt = stations[origId];
      const planned = planRepresentativeRoute(origId, primaryId, 'Mon-Fri', 540);
      const stops = Math.max(1, (planned?.totalStations || 2) - 1);
      const fare = planned?.fare || calculateFare(origId, primaryId, stops + 1);
      const cardFare = (Math.round(fare * 0.9 * 10) / 10).toFixed(2);
      const mins = planned?.totalTime || Math.max(4, stops * 2);
      const interchangeNames = planned
        ? planned.steps.filter((s) => s.type === 'interchange').map((s) => getStationName(s.station, language))
        : [];
      return {
        origId,
        originName: originSt ? getStationName(originSt, language) : origId,
        routeSlug: routeToSlug(origId, primaryId),
        mins,
        stops,
        fare,
        cardFare,
        interchange: interchangeNames.join(' & '),
      };
    });
  }, [primaryId, language]);

  const customCalculation = useMemo(() => {
    if (!primaryId || !selectedOrigin || selectedOrigin === primaryId) return null;
    const departures = getAvailableDepartures(selectedOrigin, primaryId, currentDayType);
    const upcoming = departures.filter((d) => d.departureMinutes >= currentMins).slice(0, 3);
    const planned =
      planRouteWithDeparture(selectedOrigin, primaryId, upcoming[0]?.departureMinutes ?? 540, currentDayType) ||
      planRoute(selectedOrigin, primaryId);
    const stops = Math.max(1, (planned?.totalStations || 2) - 1);
    const tokenFare = planned?.fare || calculateFare(selectedOrigin, primaryId, stops + 1);
    const smartCardFare = (Math.round(tokenFare * 0.9 * 10) / 10).toFixed(2);
    const interchangeNames = planned
      ? planned.steps.filter((s) => s.type === 'interchange').map((s) => getStationName(s.station, language))
      : [];
    return {
      mins: planned?.totalTime || Math.max(4, stops * 2),
      stops,
      tokenFare,
      smartCardFare,
      interchange: interchangeNames.join(' & '),
      upcoming,
      routeSlug: routeToSlug(selectedOrigin, primaryId),
    };
  }, [primaryId, selectedOrigin, currentDayType, currentMins, language]);

  const stationWin = useMemo(() => {
    if (!primaryId) return null;
    const wk = getServiceWindow(primaryId, new Date('2026-12-09T09:00:00+05:30'));
    const sun = getServiceWindow(primaryId, new Date('2026-12-13T09:00:00+05:30'));
    return {
      firstWk: fmt24To12(wk?.first),
      lastWk: fmt24To12(wk?.last),
      firstSun: fmt24To12(sun?.first),
      lastSun: fmt24To12(sun?.last),
    };
  }, [primaryId]);

  const siblingLandmarks = useMemo(() => {
    if (!primaryId || !landmark) return [];
    return getLandmarksNearStation(primaryId, 6).filter((item) => item.slug !== landmark.slug);
  }, [primaryId, landmark]);

  const handleShare = async () => {
    if (!landmark) return;
    const stName = landmark.primary.station.name;
    trackShareClick('seo_share');
    const shareUrl = `https://www.ahmedabadmetro.site/near/${landmark.slug}`;
    const text = `Nearest Metro Station to ${landmark.place.n}: ${stName} (${landmark.primary.distanceKm} km · ${landmark.primary.lastMileMode === 'walk' ? `${landmark.primary.lastMileMins} min walk` : `${landmark.primary.lastMileMins} min auto`}). Routes & Fares: ${shareUrl}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: `${landmark.place.n} Metro Guide`, text, url: shareUrl });
        return;
      } catch {
        // Fallback to clipboard if share dismissed or unsupported
      }
    }
    try {
      await navigator.clipboard?.writeText(text);
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 2200);
    } catch {
      // Ignore clipboard failures in restricted frames
    }
  };

  const currentRelPath = placeSlug ? `/near/${placeSlug}` : '/places';
  const showDirectory = !placeSlug || !landmark;

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <header className="sticky top-0 z-40 border-b border-border bg-card/90 backdrop-blur-md">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <Link
            to={langPrefix || '/'}
            className="flex items-center gap-2 font-extrabold text-base sm:text-lg tracking-tight text-foreground hover:opacity-90"
          >
            <span className="w-8 h-8 rounded-lg bg-primary text-primary-foreground flex items-center justify-center">
              <Train className="w-4 h-4" />
            </span>
            <span>AhmMetro</span>
          </Link>

          <nav aria-label="Primary" className="hidden md:flex items-center gap-5 text-sm font-medium text-muted-foreground">
            <Link to={`${langPrefix}/routes`} className="hover:text-foreground transition-colors">{copy.routes}</Link>
            <Link to={`${langPrefix}/places`} className="text-foreground font-semibold">{copy.places}</Link>
            <Link to={`${langPrefix}/stations`} className="hover:text-foreground transition-colors">{copy.stations}</Link>
            <Link to={`${langPrefix}/fare`} className="hover:text-foreground transition-colors">{copy.fares}</Link>
            <Link to={`${langPrefix}/timings`} className="hover:text-foreground transition-colors">{copy.timings}</Link>
          </nav>

          <div className="flex items-center gap-2">
            <div className="hidden sm:flex items-center rounded-lg border border-border bg-muted/40 p-0.5 text-xs">
              <Link
                to={currentRelPath}
                onClick={() => setLanguage('en')}
                className={cn(
                  'px-2 py-1 rounded-md font-medium transition-colors',
                  language === 'en' ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
                )}
              >
                EN
              </Link>
              <Link
                to={`/gu${currentRelPath}`}
                onClick={() => setLanguage('gu')}
                className={cn(
                  'px-2 py-1 rounded-md font-medium transition-colors',
                  language === 'gu' ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
                )}
              >
                ગુજ
              </Link>
              <Link
                to={`/hi${currentRelPath}`}
                onClick={() => setLanguage('hi')}
                className={cn(
                  'px-2 py-1 rounded-md font-medium transition-colors',
                  language === 'hi' ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
                )}
              >
                हिं
              </Link>
            </div>

            <button
              type="button"
              onClick={() => onOpenStationMap(landmark?.primary.station.id)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl bg-primary text-primary-foreground text-xs sm:text-sm font-semibold hover:bg-primary/90 transition-colors cursor-pointer"
            >
              <MapIcon className="w-4 h-4" />
              <span>{copy.openMap}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 py-6 sm:py-8 space-y-6">
        {showDirectory ? (
          <>
            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs sm:text-sm text-muted-foreground">
              <Link to={langPrefix || '/'} className="hover:text-foreground transition-colors">{copy.home}</Link>
              <ChevronRight className="w-3.5 h-3.5" />
              <span className="text-foreground font-medium">{copy.places}</span>
            </nav>

            <section className="rounded-2xl border border-border bg-card p-5 sm:p-7 space-y-4">
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
                {placeSlug && !landmark ? copy.notFoundTitle : copy.dirTitle}
              </h1>
              <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">{copy.dirDesc}</p>

              <div className="relative">
                <Search className="w-4 h-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={copy.searchPlaceholder}
                  aria-label={copy.searchPlaceholder}
                  className="w-full pl-10 pr-4 py-2.5 min-h-[44px] rounded-xl border border-border bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedCategory('all')}
                  className={cn(
                    'px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer',
                    selectedCategory === 'all'
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-background border-border text-muted-foreground hover:text-foreground'
                  )}
                >
                  {copy.allCategories} ({allLandmarks.length})
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={cn(
                      'px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer',
                      selectedCategory === cat
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-background border-border text-muted-foreground hover:text-foreground'
                    )}
                  >
                    {getPlaceLabel(cat, language)}
                  </button>
                ))}
              </div>
            </section>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredDirectory.map((item) => (
                <Link
                  key={item.slug}
                  to={`${langPrefix}/near/${item.slug}`}
                  className="rounded-xl border border-border bg-card p-4 hover:border-primary/50 transition-colors flex flex-col justify-between gap-2.5"
                >
                  <div className="space-y-1">
                    <span className="inline-block text-[11px] font-semibold px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                      {getPlaceLabel(item.place.t, language)}
                    </span>
                    <h2 className="font-bold text-base text-foreground leading-snug">{item.place.n}</h2>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/60 text-xs">
                    <span className="font-semibold text-primary inline-flex items-center gap-1 truncate">
                      <MapPin className="w-3.5 h-3.5 flex-shrink-0" />
                      {getStationName(item.primary.station, language)} ({item.primary.distanceKm} km)
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-muted-foreground flex-shrink-0" />
                  </div>
                </Link>
              ))}
            </div>
          </>
        ) : (
          (() => {
            const seoMeta = buildLandmarkSeoMeta(landmark);
            const st = landmark.primary.station;
            const stDisplay = getStationName(st, language);
            const sec = landmark.secondary;
            const facts = STATION_FACTS[st.id];
            const modeText =
              landmark.primary.lastMileMode === 'walk'
                ? `${copy.walkMode} (~${landmark.primary.lastMileMins} ${copy.minShort})`
                : `${copy.autoMode} (~${landmark.primary.lastMileMins} ${copy.minShort})`;

            return (
              <>
                <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs sm:text-sm text-muted-foreground flex-wrap">
                  <Link to={langPrefix || '/'} className="hover:text-foreground transition-colors">{copy.home}</Link>
                  <ChevronRight className="w-3.5 h-3.5" />
                  <Link to={`${langPrefix}/places`} className="hover:text-foreground transition-colors">{copy.places}</Link>
                  <ChevronRight className="w-3.5 h-3.5" />
                  <span className="text-foreground font-medium">{landmark.place.n}</span>
                </nav>

                <section className="rounded-2xl border border-border bg-card p-5 sm:p-7 space-y-4">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-primary/10 text-primary">
                      {getPlaceLabel(landmark.place.t, language)}
                    </span>
                    {st.lines.map((line) => (
                      <span
                        key={line}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border border-border bg-muted/40"
                      >
                        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: LINE_COLORS[line] }} />
                        <span>{METRO_LINES[line]?.name.split('(')[0].trim()}</span>
                      </span>
                    ))}
                    <span className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                      <Footprints className="w-3.5 h-3.5" />
                      {modeText}
                    </span>
                  </div>

                  <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground leading-tight">
                    {seoMeta.h1}
                  </h1>

                  <p data-speakable="true" className="text-sm sm:text-base text-muted-foreground leading-relaxed">
                    The closest operational metro station to <strong className="text-foreground">{landmark.place.n}</strong> is{' '}
                    <strong className="text-foreground">{st.name} Metro Station</strong> (approximately{' '}
                    <strong className="text-foreground">{landmark.primary.distanceKm} km</strong> away,{' '}
                    {landmark.primary.lastMileMode === 'walk'
                      ? `about a ${landmark.primary.lastMileMins}-minute walk`
                      : `about ${landmark.primary.lastMileMins} minutes by auto-rickshaw or cab`}
                    ).
                    {sec
                      ? ` The next closest alternative stop is ${sec.station.name} (${sec.distanceKm} km).`
                      : ''}
                    {stationWin
                      ? ` First train departs at ${stationWin.firstWk} and last at ${stationWin.lastWk} (Mon–Sat).`
                      : ''}
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <Link
                      to={`${langPrefix}/station/${stationToSlug(st.id)}`}
                      className="rounded-xl border border-primary/40 bg-primary/5 p-4 hover:bg-primary/10 transition-colors"
                    >
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-primary">
                        {copy.nearestStation}
                      </div>
                      <div className="text-lg font-bold text-foreground mt-0.5">{stDisplay}</div>
                      <div className="text-xs text-muted-foreground mt-1">
                        {landmark.primary.distanceKm} km · {modeText}
                      </div>
                    </Link>

                    {sec && (
                      <Link
                        to={`${langPrefix}/station/${stationToSlug(sec.station.id)}`}
                        className="rounded-xl border border-border bg-muted/30 p-4 hover:border-primary/40 transition-colors"
                      >
                        <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                          {copy.alternateStation}
                        </div>
                        <div className="text-lg font-bold text-foreground mt-0.5">
                          {getStationName(sec.station, language)}
                        </div>
                        <div className="text-xs text-muted-foreground mt-1">
                          {sec.distanceKm} km · ~{sec.lastMileMins} {copy.minShort}
                        </div>
                      </Link>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => onOpenStationMap(st.id)}
                      className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-primary text-primary-foreground font-semibold text-sm hover:bg-primary/90 transition-colors cursor-pointer"
                    >
                      <MapIcon className="w-4 h-4" />
                      <span>{copy.openStationMap}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleShare}
                      className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl border border-border bg-muted/40 hover:bg-muted text-foreground font-semibold text-sm transition-colors cursor-pointer"
                    >
                      {shareCopied ? <Check className="w-4 h-4 text-emerald-500" /> : <Share2 className="w-4 h-4" />}
                      <span>{shareCopied ? copy.copied : copy.shareGuide}</span>
                    </button>
                  </div>
                </section>

                {/* Interactive Boarding Station -> Landmark Route Calculator */}
                <section className="rounded-2xl border border-border bg-card p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
                      <Clock className="w-5 h-5 text-primary" />
                      <span>{copy.planFromLabel}</span>
                    </h2>
                    <button
                      type="button"
                      onClick={() => setHasMetroCard(!hasMetroCard)}
                      className={cn(
                        'px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-semibold border transition-colors cursor-pointer inline-flex items-center gap-1.5 self-start sm:self-auto',
                        hasMetroCard
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-background border-border text-muted-foreground hover:text-foreground'
                      )}
                    >
                      <CreditCard className="w-3.5 h-3.5" />
                      <span>{copy.smartCard}</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                    <div>
                      <label htmlFor="place-origin-select" className="block text-xs font-medium text-muted-foreground mb-1">
                        Boarding Metro Station
                      </label>
                      <select
                        id="place-origin-select"
                        value={selectedOrigin}
                        onChange={(e) => setSelectedOrigin(e.target.value)}
                        className="w-full px-3 py-2.5 min-h-[44px] rounded-xl border border-border bg-background text-sm font-medium text-foreground"
                      >
                        {allStationsSorted
                          .filter((item) => item.id !== st.id)
                          .map((item) => (
                            <option key={item.id} value={item.id}>
                              {getStationName(item, language)}
                            </option>
                          ))}
                      </select>
                    </div>

                    {customCalculation && (
                      <div className="rounded-xl border border-border bg-muted/30 p-3.5 flex items-center justify-between gap-3">
                        <div className="space-y-0.5 text-xs sm:text-sm">
                          <div className="font-bold text-foreground tabular-nums">
                            ₹{hasMetroCard ? customCalculation.smartCardFare : customCalculation.tokenFare} · ~{customCalculation.mins} {copy.minShort} ({customCalculation.stops} stops)
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {customCalculation.interchange
                              ? `Transfer: ${customCalculation.interchange}`
                              : 'Direct train'}
                            {customCalculation.upcoming[0] ? ` · Next: ${customCalculation.upcoming[0].departureTime}` : ''}
                          </div>
                        </div>
                        <Link
                          to={`${langPrefix}/route/${customCalculation.routeSlug}`}
                          className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold flex-shrink-0 hover:bg-primary/90"
                        >
                          <span>{copy.viewRoute}</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                      </div>
                    )}
                  </div>
                </section>

                {/* Exit Gates & Parking */}
                {facts && (
                  <section className="rounded-2xl border border-border bg-card p-5 space-y-2.5">
                    <h2 className="text-lg font-bold text-foreground">{copy.gatesAndParking}</h2>
                    <div className="text-xs sm:text-sm text-foreground space-y-1">
                      <p>{facts.gates.join(' · ')}</p>
                      <p className="text-muted-foreground">
                        <strong>Landmarks:</strong> {facts.landmarks}
                        {facts.parking ? ` · Parking: ${facts.parking}` : ''}
                      </p>
                    </div>
                  </section>
                )}

                {/* Major Hub Fare Table */}
                <section className="space-y-3">
                  <h2 className="text-lg font-bold text-foreground">{copy.popularHubRoutes}</h2>
                  <div className="rounded-xl border border-border bg-card overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <thead>
                        <tr className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
                          <th className="py-3 px-4 font-semibold">Origin → {stDisplay}</th>
                          <th className="py-3 px-4 font-semibold">Metro Ride</th>
                          <th className="py-3 px-4 font-semibold">Transfer</th>
                          <th className="py-3 px-4 font-semibold">Token / Smart Card</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/60 tabular-nums">
                        {hubRoutes.map((r) => (
                          <tr key={r.origId}>
                            <td className="py-3 px-4 font-semibold">
                              <Link to={`${langPrefix}/route/${r.routeSlug}`} className="text-primary hover:underline">
                                {r.originName} → {stDisplay}
                              </Link>
                            </td>
                            <td className="py-3 px-4">~{r.mins} mins ({r.stops} stops)</td>
                            <td className="py-3 px-4 text-muted-foreground">{r.interchange || 'Direct'}</td>
                            <td className="py-3 px-4 font-semibold">₹{r.fare} (₹{r.cardFare})</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>

                {/* Related Landmarks */}
                {siblingLandmarks.length > 0 && (
                  <section className="space-y-3">
                    <h2 className="text-lg font-bold text-foreground">
                      {copy.nearbyPlaces} {stDisplay}
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {siblingLandmarks.map((item) => (
                        <Link
                          key={item.slug}
                          to={`${langPrefix}/near/${item.slug}`}
                          className="p-3 rounded-xl border border-border bg-card hover:border-primary/50 transition-colors flex items-center justify-between gap-2 text-sm font-medium text-foreground"
                        >
                          <span className="truncate">{item.place.n}</span>
                          <ArrowRight className="w-4 h-4 text-primary flex-shrink-0" />
                        </Link>
                      ))}
                    </div>
                  </section>
                )}

                {/* FAQ Section */}
                <section className="space-y-3">
                  <h2 className="text-lg font-bold text-foreground">{copy.faqTitle}</h2>
                  <div className="space-y-2.5">
                    <details open className="rounded-xl border border-border bg-card p-4">
                      <summary className="font-semibold text-sm text-foreground cursor-pointer">
                        Which is the nearest metro station to {landmark.place.n}?
                      </summary>
                      <p className="text-xs sm:text-sm text-muted-foreground mt-2 leading-relaxed">
                        The nearest metro station to {landmark.place.n} is {st.name} Metro Station, located approximately {landmark.primary.distanceKm} km away ({landmark.primary.lastMileMode === 'walk' ? `~${landmark.primary.lastMileMins} minutes walk` : `~${landmark.primary.lastMileMins} minutes by auto/cab`}).
                      </p>
                    </details>
                    {sec && (
                      <details className="rounded-xl border border-border bg-card p-4">
                        <summary className="font-semibold text-sm text-foreground cursor-pointer">
                          Is there another nearby metro station for {landmark.place.n}?
                        </summary>
                        <p className="text-xs sm:text-sm text-muted-foreground mt-2 leading-relaxed">
                          Yes, {sec.station.name} Metro Station is also close at approximately {sec.distanceKm} km away (~{sec.lastMileMins} minutes travel time).
                        </p>
                      </details>
                    )}
                  </div>
                </section>
              </>
            );
          })()
        )}
      </main>
    </div>
  );
};

export default PlaceSeoLanding;
