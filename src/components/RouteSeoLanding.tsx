import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeftRight,
  ArrowRight,
  Check,
  ChevronRight,
  Clock,
  CreditCard,
  Info,
  Map as MapIcon,
  MapPin,
  Share2,
  Train,
} from 'lucide-react';
import { stations, LINE_COLORS } from '@/data/metroData';
import { getServiceWindow } from '@/data/timetable';
import { getLandmarksNearStation } from '@/lib/landmarkUtils';
import {
  calculateFare,
  getAvailableDepartures,
  getDayType,
  planRoute,
  planRouteWithDeparture,
} from '@/lib/routePlanner';
import {
  buildRouteSeoMeta,
  formatSeoStationName,
  METRO_LINES,
  routeToSlug,
  stationToSlug,
} from '@/lib/seoRoutes';
import { useLanguage } from '@/contexts/LanguageContext';
import { useMetroCard } from '@/contexts/MetroCardContext';
import { getStationName, Language } from '@/lib/i18n';
import { trackShareClick } from '@/lib/analytics';
import { cn, getISTDate, getISTMinutes } from '@/lib/utils';

interface RouteSeoLandingProps {
  fromId: string;
  toId: string;
  onOpenLiveMap: () => void;
}

const HUB_LINKS = [
  'kalupur',
  'old_high_court',
  'thaltej',
  'motera_stadium',
  'apmc',
  'gift_city',
  'paldi',
  'sector_1',
  'infocity',
  'sabarmati',
] as const;

const DAY_OPTIONS = [
  { key: 'Mon-Fri', label: { en: 'Mon – Fri', gu: 'સોમ – શુક્ર', hi: 'सोम – शुक्र' } },
  { key: 'Saturday', label: { en: 'Saturday', gu: 'શનિવાર', hi: 'शनिवार' } },
  { key: 'Sunday', label: { en: 'Sunday', gu: 'રવિવાર', hi: 'रविवार' } },
] as const;

const COPY: Record<
  Language,
  {
    home: string;
    routes: string;
    map: string;
    stations: string;
    fares: string;
    timings: string;
    openMap: string;
    trackOnMap: string;
    reverseRoute: string;
    upcomingTitle: string;
    tomorrowTitle: string;
    firstLastNote: string;
    tokenFare: string;
    smartCardFare: string;
    smartCardActive: string;
    travelTimeDistance: string;
    interchange: string;
    directNoTransfer: string;
    singleTrain: string;
    platformTransfer: string;
    nextTrainsEmpty: string;
    departs: string;
    arrives: string;
    direct: string;
    change: string;
    changes: string;
    boardingTitle: string;
    stopsTitle: string;
    timingsTitle: string;
    stationCol: string;
    firstMetroCol: string;
    lastMetroCol: string;
    peakCol: string;
    faqTitle: string;
    relatedFrom: string;
    relatedTo: string;
    stopsUnit: string;
    minsUnit: string;
    applySmartCard: string;
  }
> = {
  en: {
    home: 'Home',
    routes: 'Routes',
    map: 'Metro Map',
    stations: 'Stations',
    fares: 'Fares',
    timings: 'Timings',
    openMap: 'Open Live Map',
    trackOnMap: 'Track on Live Map',
    reverseRoute: 'Reverse',
    upcomingTitle: 'Next Scheduled Trains',
    tomorrowTitle: 'Tomorrow Morning First Trains',
    firstLastNote: 'Scheduled departures computed from official GMRC timetables',
    tokenFare: 'Paper Token Fare',
    smartCardFare: 'Smart Card Fare (10% Off)',
    smartCardActive: '10% Smart Card applied',
    travelTimeDistance: 'Travel Time & Distance',
    interchange: 'Interchange',
    directNoTransfer: 'None (Direct)',
    singleTrain: 'Single train journey',
    platformTransfer: 'Platform transfer',
    nextTrainsEmpty: 'First morning departures shown for planning',
    departs: 'Departs',
    arrives: 'Arrives',
    direct: 'Direct',
    change: 'change',
    changes: 'changes',
    boardingTitle: 'Platform & Boarding Steps',
    stopsTitle: 'Stations on This Route',
    timingsTitle: 'First & Last Metro Timings',
    stationCol: 'Station',
    firstMetroCol: 'First Metro',
    lastMetroCol: 'Last Metro',
    peakCol: 'Peak Frequency',
    faqTitle: 'Frequently Asked Questions',
    relatedFrom: 'More Routes from',
    relatedTo: 'Popular Routes to',
    stopsUnit: 'stops',
    minsUnit: 'min',
    applySmartCard: 'Smart Card (-10%)',
  },
  gu: {
    home: 'હોમ',
    routes: 'રૂટ્સ',
    map: 'મેટ્રો મેપ',
    stations: 'સ્ટેશનો',
    fares: 'ભાડું',
    timings: 'સમયપત્રક',
    openMap: 'લાઇવ મેપ ખોલો',
    trackOnMap: 'લાઇવ મેપ પર જુઓ',
    reverseRoute: 'વળતો રૂટ',
    upcomingTitle: 'આગળની નિર્ધારિત મેટ્રો',
    tomorrowTitle: 'આવતીકાલ સવારની પ્રથમ મેટ્રો',
    firstLastNote: 'સત્તાવાર GMRC સમયપત્રક પર આધારિત સમય',
    tokenFare: 'પેપર ટોકન ભાડું',
    smartCardFare: 'સ્માર્ટ કાર્ડ ભાડું (10% છૂટ)',
    smartCardActive: '10% સ્માર્ટ કાર્ડ લાગુ',
    travelTimeDistance: 'મુસાફરી સમય અને અંતર',
    interchange: 'ઇન્ટરચેન્જ',
    directNoTransfer: 'સીધી ટ્રેન',
    singleTrain: 'ટ્રેન બદલવાની જરૂર નથી',
    platformTransfer: 'પ્લેટફોર્મ બદલાવ',
    nextTrainsEmpty: 'સવારની પ્રથમ મેટ્રો ટ્રેનો',
    departs: 'પ્રસ્થાન',
    arrives: 'આગમન',
    direct: 'સીધી',
    change: 'બદલાવ',
    changes: 'બદલાવ',
    boardingTitle: 'પ્લેટફોર્મ અને બોર્ડિંગ વિગતો',
    stopsTitle: 'આ રૂટના તમામ સ્ટેશનો',
    timingsTitle: 'પહેલી અને છેલ્લી મેટ્રો સમય',
    stationCol: 'સ્ટેશન',
    firstMetroCol: 'પહેલી મેટ્રો',
    lastMetroCol: 'છેલ્લી મેટ્રો',
    peakCol: 'પીક આવૃત્તિ',
    faqTitle: 'વારંવાર પૂછાતા પ્રશ્નો',
    relatedFrom: 'થી વધુ રૂટ્સ',
    relatedTo: 'સુધીના મુખ્ય રૂટ્સ',
    stopsUnit: 'સ્ટોપ',
    minsUnit: 'મિનિટ',
    applySmartCard: 'સ્માર્ટ કાર્ડ (-10%)',
  },
  hi: {
    home: 'होम',
    routes: 'रूट्स',
    map: 'मेट्रो मैप',
    stations: 'स्टेशन',
    fares: 'किराया',
    timings: 'समय-सारणी',
    openMap: 'लाइव मैप खोलें',
    trackOnMap: 'लाइव मैप पर देखें',
    reverseRoute: 'वापसी रूट',
    upcomingTitle: 'आगामी निर्धारित मेट्रो',
    tomorrowTitle: 'कल सुबह की पहली मेट्रो',
    firstLastNote: 'आधिकारिक GMRC समय-सारणी पर आधारित समय',
    tokenFare: 'पेपर टोकन किराया',
    smartCardFare: 'स्मार्ट कार्ड किराया (10% छूट)',
    smartCardActive: '10% स्मार्ट कार्ड लागू',
    travelTimeDistance: 'यात्रा समय और दूरी',
    interchange: 'इंटरचेंज',
    directNoTransfer: 'सीधी ट्रेन',
    singleTrain: 'बिना ट्रेन बदले यात्रा',
    platformTransfer: 'प्लेटफ़ॉर्म बदलें',
    nextTrainsEmpty: 'सुबह की पहली निर्धारित मेट्रो',
    departs: 'प्रस्थान',
    arrives: 'आगमन',
    direct: 'सीधी',
    change: 'बदलाव',
    changes: 'बदलाव',
    boardingTitle: 'प्लेटफ़ॉर्म और बोर्डिंग निर्देश',
    stopsTitle: 'इस रूट के सभी स्टेशन',
    timingsTitle: 'पहली और आखिरी मेट्रो समय',
    stationCol: 'स्टेशन',
    firstMetroCol: 'पहली मेट्रो',
    lastMetroCol: 'आखिरी मेट्रो',
    peakCol: 'पीक आवृत्ति',
    faqTitle: 'अक्सर पूछे जाने वाले प्रश्न',
    relatedFrom: 'से अन्य प्रमुख रूट',
    relatedTo: 'तक के प्रमुख रूट',
    stopsUnit: 'स्टॉप',
    minsUnit: 'मिनट',
    applySmartCard: 'स्मार्ट कार्ड (-10%)',
  },
};

function haversineKm(c1: [number, number], c2: [number, number]): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(c2[0] - c1[0]);
  const dLon = toRad(c2[1] - c1[1]);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(c1[0])) * Math.cos(toRad(c2[0])) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function fmt24To12(hhmm?: string | null): string {
  if (!hhmm || !hhmm.includes(':')) return '06:20 AM';
  const [hRaw, mRaw] = hhmm.split(':').map(Number);
  const period = hRaw >= 12 ? 'PM' : 'AM';
  const h12 = hRaw % 12 || 12;
  return `${String(h12).padStart(2, '0')}:${String(mRaw).padStart(2, '0')} ${period}`;
}

function getCorridorFrequencyLabel(lines: ('blue' | 'red' | 'green' | 'purple')[]): string {
  if (lines.includes('purple') && lines.length === 1) {
    return 'Morning 07:36–10:18 AM & Evening 04:06–07:15 PM (~8–15 min)';
  }
  if (lines.includes('green') && !lines.includes('blue') && !lines.includes('red')) {
    return 'Every 15–25 min (Gandhinagar corridor)';
  }
  return 'Peak 5–7 min | Off-Peak 10–15 min | Sun 12 min';
}

const WEEKDAY_REF_DATE = new Date('2026-12-09T10:00:00+05:30');
const SUNDAY_REF_DATE = new Date('2026-12-06T10:00:00+05:30');

export const RouteSeoLanding: React.FC<RouteSeoLandingProps> = ({
  fromId,
  toId,
  onOpenLiveMap,
}) => {
  const { language, setLanguage } = useLanguage();
  const { hasMetroCard, setHasMetroCard } = useMetroCard();
  const navigate = useNavigate();
  const copy = COPY[language];
  const langPrefix = language === 'en' ? '' : `/${language}`;

  const [selectedDayType, setSelectedDayType] = useState<string>(() => getDayType(getISTDate()));
  const [selectedDepartureTime, setSelectedDepartureTime] = useState<string | null>(null);
  const [switchOrigin, setSwitchOrigin] = useState(fromId);
  const [switchDest, setSwitchDest] = useState(toId);
  const [shareCopied, setShareCopied] = useState(false);

  useEffect(() => {
    setSwitchOrigin(fromId);
    setSwitchDest(toId);
    setSelectedDepartureTime(null);
  }, [fromId, toId]);

  const sortedStationsList = useMemo(
    () =>
      Object.values(stations)
        .filter((s) => !s.isWIP)
        .sort((a, b) => a.name.localeCompare(b.name)),
    []
  );

  const destNearbyLandmarks = useMemo(() => getLandmarksNearStation(toId, 6), [toId]);

  const fromStation = stations[fromId];
  const toStation = stations[toId];

  const baseRoute = useMemo(() => {
    return planRoute(fromId, toId, selectedDayType, 480) || planRoute(fromId, toId);
  }, [fromId, toId, selectedDayType]);

  const departures = useMemo(
    () => getAvailableDepartures(fromId, toId, selectedDayType),
    [fromId, toId, selectedDayType]
  );

  const currentIstMins = useMemo(() => getISTMinutes(getISTDate()), []);
  const currentDayType = useMemo(() => getDayType(getISTDate()), []);

  const visibleDepartures = useMemo(() => {
    if (selectedDayType === currentDayType) {
      const upcoming = departures.filter((d) => d.departureMinutes >= currentIstMins);
      if (upcoming.length > 0) {
        return { list: upcoming.slice(0, 8), isTomorrowPreview: false };
      }
    }
    return { list: departures.slice(0, 8), isTomorrowPreview: selectedDayType === currentDayType };
  }, [departures, selectedDayType, currentDayType, currentIstMins]);

  const activeDeparture = useMemo(() => {
    if (!visibleDepartures.list.length) return null;
    if (selectedDepartureTime) {
      const found = visibleDepartures.list.find((d) => d.departureTime === selectedDepartureTime);
      if (found) return found;
    }
    return visibleDepartures.list[0];
  }, [visibleDepartures, selectedDepartureTime]);

  const activePlannedRoute = useMemo(() => {
    if (activeDeparture) {
      const detailed = planRouteWithDeparture(
        fromId,
        toId,
        activeDeparture.departureMinutes,
        selectedDayType
      );
      if (detailed) return detailed;
    }
    return baseRoute;
  }, [activeDeparture, baseRoute, fromId, toId, selectedDayType]);

  const originWindow = useMemo(() => getServiceWindow(fromId, WEEKDAY_REF_DATE), [fromId]);
  const destWindow = useMemo(() => getServiceWindow(toId, WEEKDAY_REF_DATE), [toId]);
  const originSundayWindow = useMemo(() => getServiceWindow(fromId, SUNDAY_REF_DATE), [fromId]);
  const destSundayWindow = useMemo(() => getServiceWindow(toId, SUNDAY_REF_DATE), [toId]);

  const metrics = useMemo(() => {
    const pathIds: string[] = [];
    const routeRef = baseRoute || activePlannedRoute;
    if (routeRef) {
      for (const s of routeRef.steps) {
        if (s.type === 'travel' && s.allStations) {
          for (const stId of s.allStations) {
            if (pathIds[pathIds.length - 1] !== stId) pathIds.push(stId);
          }
        }
      }
    }
    if (pathIds.length < 2) {
      pathIds.splice(0, pathIds.length, fromId, toId);
    }

    const stopsCount = Math.max(1, pathIds.length - 1);
    let coordKm = 0;
    for (let i = 0; i < pathIds.length - 1; i++) {
      const a = stations[pathIds[i]]?.coordinates;
      const b = stations[pathIds[i + 1]]?.coordinates;
      if (a && b) coordKm += haversineKm(a, b);
    }
    const distanceKm = (coordKm > 0 ? coordKm * 1.05 : stopsCount * 1.1).toFixed(1);
    const fare = routeRef?.fare || calculateFare(fromId, toId, pathIds.length);
    const discountFare = (Math.round(fare * 0.9 * 10) / 10).toFixed(2);
    const travelTimeMins = routeRef?.totalTime || Math.max(3, stopsCount * 2);
    const interchanges = routeRef
      ? routeRef.steps.filter((s) => s.type === 'interchange').map((s) => s.station.name)
      : [];
    const interchange = interchanges.length > 0 ? interchanges.join(' & ') : null;
    const minTimeMins =
      interchanges.length > 0
        ? Math.max(3, travelTimeMins - interchanges.length * 4)
        : Math.max(2, travelTimeMins - 2);
    const maxTimeMins = travelTimeMins + (interchanges.length > 0 ? 4 : 2);
    const lineNamesInOrder: string[] = [];
    for (const stId of pathIds) {
      const st = stations[stId];
      if (!st || st.lines.length === 0) continue;
      const p = st.lines[0];
      const lbl =
        p === 'blue' ? 'Blue Line' : p === 'red' ? 'Red Line' : p === 'green' ? 'Yellow Line' : 'Purple Line';
      if (lineNamesInOrder[lineNamesInOrder.length - 1] !== lbl) lineNamesInOrder.push(lbl);
    }
    const lineSequence = lineNamesInOrder.join(' → ') || 'Ahmedabad Metro';
    const firstTrain = fmt24To12(originWindow?.first);
    const lastTrain = fmt24To12(originWindow?.last);
    const destFirstTrain = fmt24To12(destWindow?.first);
    const destLastTrain = fmt24To12(destWindow?.last);
    const sundayFirstTrain = fmt24To12(originSundayWindow?.first);
    const sundayLastTrain = fmt24To12(originSundayWindow?.last);
    const destSundayFirstTrain = fmt24To12(destSundayWindow?.first);
    const destSundayLastTrain = fmt24To12(destSundayWindow?.last);
    const originFrequency = getCorridorFrequencyLabel(fromStation?.lines || []);
    const destFrequency = getCorridorFrequencyLabel(toStation?.lines || []);

    return {
      pathIds,
      stopsCount,
      distanceKm,
      fare,
      discountFare,
      travelTimeMins,
      minTimeMins,
      maxTimeMins,
      interchange,
      lineSequence,
      firstTrain,
      lastTrain,
      destFirstTrain,
      destLastTrain,
      sundayFirstTrain,
      sundayLastTrain,
      destSundayFirstTrain,
      destSundayLastTrain,
      originFrequency,
      destFrequency,
    };
  }, [activePlannedRoute, baseRoute, fromId, toId, originWindow, destWindow, originSundayWindow, destSundayWindow, fromStation, toStation]);

  const localizedFrom = fromStation ? getStationName(fromStation, language) : fromId;
  const localizedTo = toStation ? getStationName(toStation, language) : toId;
  const displayFrom = fromStation ? (language === 'en' ? formatSeoStationName(fromStation.name) : localizedFrom) : fromId;
  const displayTo = toStation ? (language === 'en' ? formatSeoStationName(toStation.name) : localizedTo) : toId;

  const seoMeta = useMemo(() => {
    if (!fromStation || !toStation) return null;
    return buildRouteSeoMeta(fromStation.name, toStation.name, {
      travelTimeMins: metrics.travelTimeMins,
      stopsCount: metrics.stopsCount,
      distanceKm: metrics.distanceKm,
      fare: metrics.fare,
      discountFare: metrics.discountFare,
      firstTrain: metrics.firstTrain,
      lastTrain: metrics.lastTrain,
      interchange: metrics.interchange,
    });
  }, [fromStation, toStation, metrics]);

  // Synchronize document title & meta from already-computed route metrics without re-running planner in App.tsx.
  useEffect(() => {
    if (!fromStation || !toStation || !seoMeta) return;
    const title =
      language === 'gu'
        ? `${fromStation.nameGu || fromStation.name} થી ${toStation.nameGu || toStation.name} મેટ્રો સમય, રૂટ અને ભાડું | AhmMetro`
        : language === 'hi'
          ? `${fromStation.nameHi || fromStation.name} से ${toStation.nameHi || toStation.name} मेट्रो समय, रूट और किराया | AhmMetro`
          : seoMeta.title;
    document.title = title;
    const setMeta = (attr: 'name' | 'property', key: string, val: string) => {
      const el = document.querySelector(`meta[${attr}="${key}"]`);
      if (el) el.setAttribute('content', val);
    };
    setMeta('name', 'title', title);
    setMeta('name', 'description', seoMeta.description);
    setMeta('property', 'og:title', title);
    setMeta('property', 'og:description', seoMeta.description);
  }, [fromStation, toStation, seoMeta, language]);

  if (!fromStation || !toStation || !seoMeta) return null;

  const reverseSlug = routeToSlug(toId, fromId);
  const routePath = `/route/${routeToSlug(fromId, toId)}`;

  const relatedFromTargets = HUB_LINKS.filter((id) => id !== fromId && id !== toId).slice(0, 6);
  const relatedToOrigins = HUB_LINKS.filter((id) => id !== fromId && id !== toId).slice(0, 4);

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      {/* Sticky Navigation Header */}
      <header className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur-md">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <Link
            to={langPrefix || '/'}
            className="flex items-center gap-2 font-extrabold text-lg text-foreground tracking-tight"
          >
            <span className="w-8 h-8 rounded-lg bg-primary text-primary-foreground flex items-center justify-center">
              <Train className="w-4 h-4" />
            </span>
            <span>AhmMetro</span>
          </Link>

          <nav aria-label="Primary" className="hidden md:flex items-center gap-5 text-sm font-medium text-muted-foreground">
            <Link to={`${langPrefix}/routes`} className="hover:text-foreground transition-colors">{copy.routes}</Link>
            <Link to={`${langPrefix}/places`} className="hover:text-foreground transition-colors">Places</Link>
            <Link to={`${langPrefix}/map`} className="hover:text-foreground transition-colors">{copy.map}</Link>
            <Link to={`${langPrefix}/stations`} className="hover:text-foreground transition-colors">{copy.stations}</Link>
            <Link to={`${langPrefix}/fare`} className="hover:text-foreground transition-colors">{copy.fares}</Link>
            <Link to={`${langPrefix}/timings`} className="hover:text-foreground transition-colors">{copy.timings}</Link>
          </nav>

          <div className="flex items-center gap-2">
            <div className="hidden sm:flex items-center rounded-lg border border-border bg-muted/40 p-0.5 text-xs">
              <Link
                to={routePath}
                onClick={() => setLanguage('en')}
                className={cn(
                  'px-2 py-1 rounded-md font-medium transition-colors',
                  language === 'en' ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
                )}
              >
                EN
              </Link>
              <Link
                to={`/gu${routePath}`}
                onClick={() => setLanguage('gu')}
                className={cn(
                  'px-2 py-1 rounded-md font-medium transition-colors',
                  language === 'gu' ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
                )}
              >
                ગુજ
              </Link>
              <Link
                to={`/hi${routePath}`}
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
              onClick={onOpenLiveMap}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl bg-primary text-primary-foreground text-xs sm:text-sm font-semibold hover:bg-primary/90 transition-colors cursor-pointer"
            >
              <MapIcon className="w-4 h-4" />
              <span>{copy.openMap}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 py-6 sm:py-8 space-y-6">
        {/* Breadcrumb */}
        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs sm:text-sm text-muted-foreground flex-wrap">
          <Link to={langPrefix || '/'} className="hover:text-foreground transition-colors">{copy.home}</Link>
          <ChevronRight className="w-3.5 h-3.5" />
          <Link to={`${langPrefix}/routes`} className="hover:text-foreground transition-colors">{copy.routes}</Link>
          <ChevronRight className="w-3.5 h-3.5" />
          <span className="text-foreground font-medium">{displayFrom} to {displayTo}</span>
        </nav>

        {/* Answer-First Hero Card */}
        <section className="rounded-2xl border border-border bg-card p-5 sm:p-7 space-y-4">
          <div className="flex items-center gap-2 flex-wrap">
            {fromStation.lines.map((line) => (
              <span
                key={`orig-${line}`}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border border-border bg-muted/40 text-foreground"
              >
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: LINE_COLORS[line] }} />
                <span>{METRO_LINES[line]?.name.split('(')[0].trim()}</span>
              </span>
            ))}
            <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-primary/10 text-primary">
              {metrics.interchange ? `${copy.interchange}: ${metrics.interchange}` : copy.directNoTransfer}
            </span>
            <span className="text-xs font-medium px-2.5 py-1 rounded-full border border-border text-muted-foreground">
              Verified GMRC Timetable
            </span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground leading-tight">
            {language === 'en' ? seoMeta.h1 : `${displayFrom} → ${displayTo}`}
          </h1>

          {/* Direct Featured-Snippet Answer Copy */}
          <p data-speakable="true" className="text-sm sm:text-base text-muted-foreground leading-relaxed">
            {language === 'en' ? (
              <>
                The metro from <strong className="text-foreground">{displayFrom}</strong>
                {fromStation.name !== displayFrom ? ` (${fromStation.name})` : ''} to{' '}
                <strong className="text-foreground">{displayTo}</strong> takes approximately{' '}
                <strong className="text-foreground">{metrics.minTimeMins}–{metrics.maxTimeMins} minutes</strong> (around{' '}
                {metrics.travelTimeMins} min typical) across{' '}
                <strong className="text-foreground">{metrics.stopsCount} stops</strong> (~{metrics.distanceKm} km, {metrics.lineSequence})
                {metrics.interchange ? (
                  <>
                    {' '}with interchange at <strong className="text-foreground">{metrics.interchange}</strong>
                  </>
                ) : (
                  ' on a direct train'
                )}
                . The ticket fare is <strong className="text-foreground">₹{metrics.fare}</strong> (₹{metrics.discountFare} with Smart Card). Weekday first/last trains depart at{' '}
                <strong className="text-foreground">{metrics.firstTrain}</strong> /{' '}
                <strong className="text-foreground">{metrics.lastTrain}</strong> (Sunday: {metrics.sundayFirstTrain} – {metrics.sundayLastTrain}).
              </>
            ) : (
              seoMeta.description
            )}
          </p>

          {/* AI-Scannable Key Facts List */}
          {language === 'en' && (
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 pt-2 border-t border-border/70 text-xs sm:text-sm">
              <div className="flex justify-between gap-2 py-1 border-b border-border/40">
                <dt className="text-muted-foreground font-medium">Travel time</dt>
                <dd className="font-semibold text-foreground tabular-nums text-right">~{metrics.minTimeMins}–{metrics.maxTimeMins} mins ({metrics.stopsCount} stops)</dd>
              </div>
              <div className="flex justify-between gap-2 py-1 border-b border-border/40">
                <dt className="text-muted-foreground font-medium">Ticket fare</dt>
                <dd className="font-semibold text-foreground tabular-nums text-right">₹{metrics.fare} token · ₹{metrics.discountFare} Smart Card</dd>
              </div>
              <div className="flex justify-between gap-2 py-1 border-b border-border/40">
                <dt className="text-muted-foreground font-medium">First &amp; last (Mon–Sat)</dt>
                <dd className="font-semibold text-foreground tabular-nums text-right">{metrics.firstTrain} – {metrics.lastTrain}</dd>
              </div>
              <div className="flex justify-between gap-2 py-1 border-b border-border/40">
                <dt className="text-muted-foreground font-medium">First &amp; last (Sunday)</dt>
                <dd className="font-semibold text-foreground tabular-nums text-right">{metrics.sundayFirstTrain} – {metrics.sundayLastTrain}</dd>
              </div>
              <div className="flex justify-between gap-2 py-1 border-b border-border/40 sm:border-b-0">
                <dt className="text-muted-foreground font-medium">Line sequence</dt>
                <dd className="font-semibold text-foreground text-right">{metrics.lineSequence}</dd>
              </div>
              <div className="flex justify-between gap-2 py-1">
                <dt className="text-muted-foreground font-medium">Origin frequency</dt>
                <dd className="font-semibold text-foreground text-right">{metrics.originFrequency}</dd>
              </div>
            </dl>
          )}

          <div className="flex flex-wrap gap-2.5 pt-1">
            <button
              type="button"
              onClick={onOpenLiveMap}
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-primary text-primary-foreground font-semibold text-sm hover:bg-primary/90 transition-colors cursor-pointer"
            >
              <MapIcon className="w-4 h-4" />
              <span>{copy.trackOnMap}</span>
            </button>
            <Link
              to={`${langPrefix}/route/${reverseSlug}`}
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl border border-border bg-muted/40 hover:bg-muted text-foreground font-semibold text-sm transition-colors"
            >
              <ArrowLeftRight className="w-4 h-4" />
              <span>{copy.reverseRoute}: {displayTo} → {displayFrom}</span>
            </Link>
            <button
              type="button"
              onClick={async () => {
                trackShareClick('seo_share', fromId, toId);
                const url = `https://www.ahmedabadmetro.site${routePath}`;
                const summary = `${displayFrom} → ${displayTo} Metro: ~${metrics.travelTimeMins} min (${metrics.stopsCount} stops) · Fare ₹${metrics.fare} (Smart Card ₹${metrics.discountFare})${metrics.interchange ? ` · Transfer at ${metrics.interchange}` : ''}. Live trains: ${url}`;
                if (navigator.share) {
                  try {
                    await navigator.share({ title: seoMeta.title, text: summary, url });
                    return;
                  } catch {
                    // Fallback to clipboard when share sheet is dismissed
                  }
                }
                try {
                  await navigator.clipboard?.writeText(summary);
                  setShareCopied(true);
                  setTimeout(() => setShareCopied(false), 2200);
                } catch {
                  // Ignore clipboard restrictions
                }
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl border border-border bg-muted/40 hover:bg-muted text-foreground font-semibold text-sm transition-colors cursor-pointer"
            >
              {shareCopied ? <Check className="w-4 h-4 text-emerald-500" /> : <Share2 className="w-4 h-4" />}
              <span>{shareCopied ? 'Copied!' : 'Share Route'}</span>
            </button>
          </div>

          {/* Inline Route Switcher — cuts bounce rate by letting commuters explore next trips instantly */}
          <div className="pt-3 border-t border-border/60 grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2 items-end">
            <div>
              <label htmlFor="seo-switch-from" className="block text-[11px] font-medium text-muted-foreground mb-1">
                Switch Origin
              </label>
              <select
                id="seo-switch-from"
                value={switchOrigin}
                onChange={(e) => setSwitchOrigin(e.target.value)}
                className="w-full px-3 py-2 min-h-[40px] rounded-xl border border-border bg-background text-xs sm:text-sm font-medium text-foreground"
              >
                {sortedStationsList.map((st) => (
                  <option key={`o-${st.id}`} value={st.id}>{getStationName(st, language)}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="seo-switch-to" className="block text-[11px] font-medium text-muted-foreground mb-1">
                Switch Destination
              </label>
              <select
                id="seo-switch-to"
                value={switchDest}
                onChange={(e) => setSwitchDest(e.target.value)}
                className="w-full px-3 py-2 min-h-[40px] rounded-xl border border-border bg-background text-xs sm:text-sm font-medium text-foreground"
              >
                {sortedStationsList.map((st) => (
                  <option key={`d-${st.id}`} value={st.id}>{getStationName(st, language)}</option>
                ))}
              </select>
            </div>
            <button
              type="button"
              disabled={!switchOrigin || !switchDest || switchOrigin === switchDest}
              onClick={() => navigate(`${langPrefix}/route/${routeToSlug(switchOrigin, switchDest)}`)}
              className="px-4 py-2 min-h-[40px] rounded-xl bg-secondary text-secondary-foreground font-semibold text-xs sm:text-sm hover:bg-secondary/80 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap"
            >
              Check Route →
            </button>
          </div>
        </section>

        {/* Live Interactive Departures Module */}
        <section className="rounded-2xl border border-border bg-card p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-foreground flex items-center gap-2 flex-wrap">
                <Clock className="w-5 h-5 text-primary" />
                <span>
                  {visibleDepartures.isTomorrowPreview ? copy.tomorrowTitle : copy.upcomingTitle}
                </span>
                {!visibleDepartures.isTomorrowPreview &&
                  selectedDayType === currentDayType &&
                  visibleDepartures.list[0] && (
                    <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 tabular-nums">
                      Next train in {Math.max(1, visibleDepartures.list[0].departureMinutes - currentIstMins)} {copy.minsUnit}
                    </span>
                  )}
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">{copy.firstLastNote}</p>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {DAY_OPTIONS.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => {
                    setSelectedDayType(opt.key);
                    setSelectedDepartureTime(null);
                  }}
                  className={cn(
                    'px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-semibold border transition-colors cursor-pointer',
                    selectedDayType === opt.key
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-background border-border text-muted-foreground hover:text-foreground hover:bg-muted/50'
                  )}
                >
                  {opt.label[language]}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setHasMetroCard(!hasMetroCard)}
                className={cn(
                  'px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-semibold border transition-colors cursor-pointer inline-flex items-center gap-1.5',
                  hasMetroCard
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-background border-border text-muted-foreground hover:text-foreground hover:bg-muted/50'
                )}
              >
                <CreditCard className="w-3.5 h-3.5" />
                <span>{copy.applySmartCard}</span>
              </button>
            </div>
          </div>

          {visibleDepartures.list.length > 0 ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {visibleDepartures.list.map((dep) => {
                const isSelected = activeDeparture?.departureTime === dep.departureTime;
                const durationMins = Math.max(1, dep.arrivalMinutes - dep.departureMinutes);
                return (
                  <button
                    key={dep.departureTime}
                    type="button"
                    onClick={() => setSelectedDepartureTime(dep.departureTime)}
                    className={cn(
                      'p-3 rounded-xl border text-left transition-colors cursor-pointer min-h-[44px]',
                      isSelected
                        ? 'bg-primary text-primary-foreground border-primary shadow-xs'
                        : 'bg-background border-border hover:border-primary/50 hover:bg-muted/40'
                    )}
                  >
                    <div className="flex items-baseline justify-between gap-2 tabular-nums">
                      <span className="text-base font-bold">{dep.departureTime}</span>
                      <span
                        className={cn(
                          'text-xs font-medium',
                          isSelected ? 'text-primary-foreground/85' : 'text-muted-foreground'
                        )}
                      >
                        {durationMins} {copy.minsUnit}
                      </span>
                    </div>
                    <div
                      className={cn(
                        'text-xs mt-1 tabular-nums',
                        isSelected ? 'text-primary-foreground/90' : 'text-muted-foreground'
                      )}
                    >
                      {copy.arrives} {dep.arrivalTime}
                    </div>
                    <div className="mt-1.5 text-[11px] font-semibold">
                      {dep.interchangeCount === 0
                        ? copy.direct
                        : `${dep.interchangeCount} ${dep.interchangeCount === 1 ? copy.change : copy.changes}`}
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="p-3 rounded-xl bg-muted/40 border border-border text-xs text-muted-foreground flex items-center gap-2">
              <Info className="w-4 h-4 flex-shrink-0" />
              <span>{copy.nextTrainsEmpty}</span>
            </div>
          )}
        </section>

        {/* Key Stats Grid */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-border bg-card p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{copy.tokenFare}</div>
            <div className="text-2xl font-bold text-foreground mt-1 tabular-nums">₹{metrics.fare}</div>
            <div className="text-xs text-muted-foreground mt-0.5">Standard token</div>
          </div>
          <div className="rounded-xl border border-border bg-card p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{copy.smartCardFare}</div>
            <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
              ₹{metrics.discountFare}
            </div>
            <div className="text-xs text-muted-foreground mt-0.5">{copy.smartCardActive}</div>
          </div>
          <div className="rounded-xl border border-border bg-card p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{copy.travelTimeDistance}</div>
            <div className="text-2xl font-bold text-foreground mt-1 tabular-nums">~{metrics.travelTimeMins} {copy.minsUnit}</div>
            <div className="text-xs text-muted-foreground mt-0.5 tabular-nums">{metrics.stopsCount} {copy.stopsUnit} · ~{metrics.distanceKm} km</div>
          </div>
          <div className="rounded-xl border border-border bg-card p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{copy.interchange}</div>
            <div className="text-lg font-bold text-foreground mt-1 leading-snug">
              {metrics.interchange || copy.directNoTransfer}
            </div>
            <div className="text-xs text-muted-foreground mt-0.5">
              {metrics.interchange ? copy.platformTransfer : copy.singleTrain}
            </div>
          </div>
        </section>

        {/* Platform & Boarding Directions */}
        {(activePlannedRoute || baseRoute) && (
          <section className="rounded-2xl border border-border bg-card p-5 space-y-3">
            <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
              <Train className="w-5 h-5 text-primary" />
              <span>{copy.boardingTitle}</span>
            </h2>
            <div className="space-y-2.5">
              {(activePlannedRoute || baseRoute)!.steps
                .filter((step) => step.type !== 'travel')
                .map((step, idx) => (
                  <div key={idx} className="flex items-start justify-between gap-3 p-3 rounded-xl bg-muted/30 border border-border/60 text-sm">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full mt-1.5 flex-shrink-0"
                        style={{
                          backgroundColor:
                            step.line && LINE_COLORS[step.line]
                              ? LINE_COLORS[step.line]
                              : step.type === 'alight'
                                ? '#EF4444'
                                : '#0066CC',
                        }}
                      />
                      <div className="min-w-0">
                        <div className="font-semibold text-foreground">
                          {getStationName(step.station, language)}
                          {step.type === 'interchange' ? ` (${copy.interchange})` : ''}
                        </div>
                        {step.direction && (
                          <div className="text-xs text-muted-foreground mt-0.5">{step.direction}</div>
                        )}
                      </div>
                    </div>
                    {(step.trainTime || step.arrivalTime) && (
                      <span className="text-xs font-bold tabular-nums px-2 py-1 rounded-md bg-background border border-border flex-shrink-0">
                        {step.trainTime || step.arrivalTime}
                      </span>
                    )}
                  </div>
                ))}
            </div>
          </section>
        )}

        {/* First & Last Metro Schedule Table */}
        <section className="space-y-3">
          <h2 className="text-lg font-bold text-foreground">{copy.timingsTitle}</h2>
          <div className="rounded-xl border border-border bg-card overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
                  <th className="py-3 px-4 font-semibold">{copy.stationCol}</th>
                  <th className="py-3 px-4 font-semibold">{copy.firstMetroCol} (Mon–Sat)</th>
                  <th className="py-3 px-4 font-semibold">{copy.lastMetroCol} (Mon–Sat)</th>
                  <th className="py-3 px-4 font-semibold">Sunday Window</th>
                  <th className="py-3 px-4 font-semibold">{copy.peakCol}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60 tabular-nums">
                <tr>
                  <td className="py-3 px-4 font-semibold text-foreground">{displayFrom}</td>
                  <td className="py-3 px-4">{metrics.firstTrain}</td>
                  <td className="py-3 px-4">{metrics.lastTrain}</td>
                  <td className="py-3 px-4 text-muted-foreground">{metrics.sundayFirstTrain} – {metrics.sundayLastTrain}</td>
                  <td className="py-3 px-4 text-muted-foreground">{metrics.originFrequency}</td>
                </tr>
                <tr>
                  <td className="py-3 px-4 font-semibold text-foreground">{displayTo}</td>
                  <td className="py-3 px-4">{metrics.destFirstTrain}</td>
                  <td className="py-3 px-4">{metrics.destLastTrain}</td>
                  <td className="py-3 px-4 text-muted-foreground">{metrics.destSundayFirstTrain} – {metrics.destSundayLastTrain}</td>
                  <td className="py-3 px-4 text-muted-foreground">{metrics.destFrequency}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        {/* Stop-by-Stop Stations Timeline */}
        <section className="space-y-3">
          <h2 className="text-lg font-bold text-foreground">
            {copy.stopsTitle} ({metrics.stopsCount} {copy.stopsUnit})
          </h2>
          <div className="rounded-2xl border border-border bg-card divide-y divide-border/60 overflow-hidden">
            {metrics.pathIds.map((stId, idx) => {
              const st = stations[stId];
              if (!st) return null;
              const isOrigin = idx === 0;
              const isDest = idx === metrics.pathIds.length - 1;
              return (
                <Link
                  key={`${stId}-${idx}`}
                  to={`${langPrefix}/station/${stationToSlug(stId)}`}
                  className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-muted/40 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-6 h-6 rounded-full bg-muted text-foreground text-xs font-bold flex items-center justify-center flex-shrink-0 tabular-nums">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-foreground truncate">
                        {getStationName(st, language)}
                      </div>
                      <div className="text-xs text-muted-foreground truncate">
                        {st.nameGu} · {st.nameHi}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    {isOrigin && (
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-600 dark:text-blue-400">
                        Board
                      </span>
                    )}
                    {isDest && (
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1">
                        <Check className="w-3 h-3" />
                        Exit
                      </span>
                    )}
                    <MapPin className="w-3.5 h-3.5 text-muted-foreground" />
                  </div>
                </Link>
              );
            })}
          </div>
        </section>

        {/* Nearby Places & Landmarks at Destination */}
        {destNearbyLandmarks.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-foreground">
                Popular Places Near {displayTo}
              </h2>
            <Link to={`${langPrefix}/places`} className="text-xs font-semibold text-primary hover:underline">
              View All Places →
            </Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {destNearbyLandmarks.map((item) => (
                <Link
                  key={item.slug}
                  to={`${langPrefix}/near/${item.slug}`}
                  className="p-3 rounded-xl border border-border bg-card hover:border-primary/50 transition-colors flex items-center justify-between gap-2 text-sm font-medium text-foreground"
                >
                  <span className="truncate">{item.place.n}</span>
                  <span className="text-xs text-muted-foreground flex-shrink-0">{item.primary.distanceKm} km →</span>
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* FAQs Matching Schema.org FAQPage */}
        <section className="space-y-3">
          <h2 className="text-lg font-bold text-foreground">{copy.faqTitle}</h2>
          <div className="space-y-2.5">
            <details open className="rounded-xl border border-border bg-card p-4">
              <summary className="font-semibold text-sm text-foreground cursor-pointer">
                What is the metro time and ticket fare from {displayFrom} to {displayTo}?
              </summary>
              <p className="text-xs sm:text-sm text-muted-foreground mt-2 leading-relaxed">
                The metro from {displayFrom} to {displayTo} takes approximately {metrics.travelTimeMins} minutes across {metrics.stopsCount} stations. Token fare is ₹{metrics.fare}, and GMRC Smart Card / NCMC fare is ₹{metrics.discountFare} (10% off).
              </p>
            </details>
            <details className="rounded-xl border border-border bg-card p-4">
              <summary className="font-semibold text-sm text-foreground cursor-pointer">
                What is the first and last metro from {displayFrom} to {displayTo}?
              </summary>
              <p className="text-xs sm:text-sm text-muted-foreground mt-2 leading-relaxed">
                On Monday to Saturday, the first metro departs from {displayFrom} at {metrics.firstTrain} and the last train departs at {metrics.lastTrain}. On Sundays, service runs from {metrics.sundayFirstTrain} to {metrics.sundayLastTrain}. Headway is {metrics.originFrequency}. Check live next train departures, transfer wait times, and real-time tracking in the AhmMetro web app or mobile app.
              </p>
            </details>
            <details className="rounded-xl border border-border bg-card p-4">
              <summary className="font-semibold text-sm text-foreground cursor-pointer">
                Is there a metro interchange between {displayFrom} and {displayTo}?
              </summary>
              <p className="text-xs sm:text-sm text-muted-foreground mt-2 leading-relaxed">
                {metrics.interchange
                  ? `Yes, transfer trains at ${metrics.interchange}. Single token/Smart Card remains valid without exiting the fare gates.`
                  : `No interchange is required. Direct trains operate between ${displayFrom} and ${displayTo}.`}
              </p>
            </details>
          </div>
        </section>

        {/* Related Route Links for Strong Internal PageRank Flow */}
        <section className="space-y-3">
          <h2 className="text-lg font-bold text-foreground">
            {language === 'en' ? `${copy.relatedFrom} ${displayFrom}` : `${displayFrom} ${copy.relatedFrom}`}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {relatedFromTargets.map((targetId) => {
              const target = stations[targetId];
              if (!target) return null;
              return (
                <Link
                  key={`rf-${targetId}`}
                  to={`${langPrefix}/route/${routeToSlug(fromId, targetId)}`}
                  className="p-3 rounded-xl border border-border bg-card hover:border-primary/50 transition-colors flex items-center justify-between gap-2 text-sm font-medium text-foreground"
                >
                  <span className="truncate">
                    {displayFrom} → {language === 'en' ? formatSeoStationName(target.name) : getStationName(target, language)}
                  </span>
                  <ArrowRight className="w-4 h-4 text-primary flex-shrink-0" />
                </Link>
              );
            })}
            {relatedToOrigins.map((origId) => {
              const orig = stations[origId];
              if (!orig) return null;
              return (
                <Link
                  key={`rt-${origId}`}
                  to={`${langPrefix}/route/${routeToSlug(origId, toId)}`}
                  className="p-3 rounded-xl border border-border bg-card hover:border-primary/50 transition-colors flex items-center justify-between gap-2 text-sm font-medium text-foreground"
                >
                  <span className="truncate">
                    {language === 'en' ? formatSeoStationName(orig.name) : getStationName(orig, language)} → {displayTo}
                  </span>
                  <ArrowRight className="w-4 h-4 text-primary flex-shrink-0" />
                </Link>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="border-t border-border bg-muted/20 mt-8">
        <div className="max-w-5xl mx-auto px-4 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-muted-foreground">
          <div>© 2026 AhmMetro. Community transit guide for Ahmedabad &amp; Gandhinagar Metro (GMRC).</div>
          <div className="flex flex-wrap gap-4">
            <Link to={`${langPrefix}/fare`} className="hover:text-foreground transition-colors">{copy.fares}</Link>
            <Link to={`${langPrefix}/timings`} className="hover:text-foreground transition-colors">{copy.timings}</Link>
            <Link to={`${langPrefix}/airport`} className="hover:text-foreground transition-colors">Airport</Link>
            <Link to={`${langPrefix}/stadium`} className="hover:text-foreground transition-colors">Stadium</Link>
            <Link to={`${langPrefix}/gift-city`} className="hover:text-foreground transition-colors">GIFT City</Link>
            <a href="/sitemap.xml" className="hover:text-foreground transition-colors">Sitemap</a>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default RouteSeoLanding;
