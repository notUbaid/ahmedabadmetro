import { useState, useEffect, useMemo, useRef } from 'react';
import {
  X,
  Share2,
  ArrowRight,
  Train,
  Clock,
  MapPin,
  Check,
  ChevronDown,
  ChevronUp,
  CircleDot,
  Locate,
  Info,
  Users,
} from 'lucide-react';
import { stations, LINE_COLORS, Station } from '@/data/metroData';
import {
  calculateJourneyProgress,
  planRouteWithDeparture,
  planRoute,
  findCommonTrainRoute,
  analyzeSharedJourneyOverlap,
  getRouteStopTimes,
  getStationOptions,
  getDayType,
  PlannedRoute,
} from '@/lib/routePlanner';
import { parseSearchIntent, scoreSearchMatch } from '@/lib/searchUtils';
import {
  cn,
  formatMinutes12h,
  formatMinutes24h,
  getISTDate,
  getStationExitMinutes,
  minutesUntil,
  parseTimeToMinutes,
} from '@/lib/utils';
import { useLanguage } from '@/contexts/LanguageContext';
import { useMetroCard } from '@/contexts/MetroCardContext';
import { t, getStationName } from '@/lib/i18n';

interface FriendsJourneyViewerProps {
  isOpen: boolean;
  onClose: () => void;
  onMinimize?: () => void;
  data: {
    origin: string;
    dest: string;
    depMins: number;
    dayType?: string;
    segments?: { trainId: string; stations: string[] }[];
  } | null;
  nearestStation?: Station | null;
  onCoordinate: (customDest?: string, customOrigin?: string) => void;
}

const getLineShortLabel = (line: string | undefined, language: Parameters<typeof t>[1]): string => {
  if (!line) return '';
  const localizedLine = t(`route.${line}Line` as Parameters<typeof t>[0], language);
  return localizedLine ? localizedLine.split(' ')[0] : line;
};

export const FriendsJourneyViewer = ({
  isOpen,
  onClose,
  onMinimize,
  data,
  nearestStation,
  onCoordinate,
}: FriendsJourneyViewerProps) => {
  const { language } = useLanguage();
  const { getDiscountedFare } = useMetroCard();

  const [nowDate, setNowDate] = useState<Date>(() => getISTDate());
  const [showAllStops, setShowAllStops] = useState(false);
  const [isCoordinateOpen, setIsCoordinateOpen] = useState(false);

  // Coordination inputs (your origin & destination)
  const [userOrigin, setUserOrigin] = useState<string>('');
  const [originSearch, setOriginSearch] = useState<string>('');
  const [showOriginDropdown, setShowOriginDropdown] = useState(false);

  const [customDest, setCustomDest] = useState<string>('');
  const [destSearch, setDestSearch] = useState<string>('');
  const [showDestDropdown, setShowDestDropdown] = useState(false);

  const lastDataKeyRef = useRef<string | null>(null);
  const hasAutoPrefilledOriginRef = useRef(false);

  const stationOptions = useMemo(() => getStationOptions(), []);

  const filterStations = (queryStr: string): Station[] => {
    const trimmed = queryStr.trim();
    if (!trimmed) return stationOptions;
    const { cleanedQuery, tokens } = parseSearchIntent(trimmed);
    if (!cleanedQuery && tokens.length === 0) return stationOptions;

    return stationOptions
      .map(s => {
        const aliases = [s.nameGu, s.nameHi, ...(s.aliases || []), s.id];
        return {
          station: s,
          score: scoreSearchMatch(s.name, aliases, tokens, cleanedQuery),
        };
      })
      .filter(item => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .map(item => item.station);
  };

  const filteredOriginStations = useMemo(
    () => filterStations(originSearch),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [originSearch, stationOptions]
  );

  const filteredDestStations = useMemo(
    () => filterStations(destSearch),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [destSearch, stationOptions]
  );

  // Resolve friend's planned route
  const effectiveDayType = data?.dayType || getDayType();
  const route: PlannedRoute | null = useMemo(() => {
    if (!data) return null;
    return planRouteWithDeparture(data.origin, data.dest, data.depMins, effectiveDayType);
  }, [data, effectiveDayType]);

  // Initialize destination once per shared journey, and prefill nearestStation once if available
  useEffect(() => {
    if (!data) {
      lastDataKeyRef.current = null;
      hasAutoPrefilledOriginRef.current = false;
      return;
    }
    const dataKey = `${data.origin}|${data.dest}|${data.depMins}|${data.dayType || ''}`;
    if (lastDataKeyRef.current !== dataKey) {
      lastDataKeyRef.current = dataKey;
      hasAutoPrefilledOriginRef.current = false;
      setIsCoordinateOpen(false);
      setCustomDest(data.dest);
      const destSt = stations[data.dest];
      setDestSearch(destSt ? getStationName(destSt, language) : '');
      setShowDestDropdown(false);
    }

    if (nearestStation && !hasAutoPrefilledOriginRef.current && !userOrigin) {
      hasAutoPrefilledOriginRef.current = true;
      setUserOrigin(nearestStation.id);
      setOriginSearch(getStationName(nearestStation, language));
    }
  }, [data, nearestStation, language, userOrigin]);

  // Keep search input text synced with current language when a station ID is selected
  useEffect(() => {
    if (userOrigin && stations[userOrigin] && !showOriginDropdown) {
      setOriginSearch(getStationName(stations[userOrigin], language));
    }
  }, [language, userOrigin, showOriginDropdown]);

  useEffect(() => {
    if (customDest && stations[customDest] && !showDestDropdown) {
      setDestSearch(getStationName(stations[customDest], language));
    }
  }, [language, customDest, showDestDropdown]);

  // Tick every second while visible for live progress & countdown
  useEffect(() => {
    if (!isOpen || !route) return;
    setNowDate(getISTDate());
    const interval = setInterval(() => {
      setNowDate(getISTDate());
    }, 1000);
    return () => clearInterval(interval);
  }, [isOpen, route]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showOriginDropdown || showDestDropdown) {
          setShowOriginDropdown(false);
          setShowDestDropdown(false);
        } else if (onMinimize) {
          onMinimize();
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, onMinimize, showOriginDropdown, showDestDropdown]);

  const currentMinsWhole = nowDate.getHours() * 60 + nowDate.getMinutes();
  const currentMinsExact = currentMinsWhole + nowDate.getSeconds() / 60;

  const journeyProgress = useMemo(() => {
    if (!route) return null;
    return calculateJourneyProgress(route, currentMinsExact, language);
  }, [route, currentMinsExact, language]);

  const stopTimes = useMemo(() => getRouteStopTimes(route), [route]);

  const sharedSegments = useMemo(() => {
    if (data?.segments && data.segments.length > 0) return data.segments;
    if (!route) return [];
    return route.steps
      .filter(s => !!s.trainId)
      .map(s => ({ trainId: s.trainId!, stations: s.allStations || [] }));
  }, [data?.segments, route]);

  // Live instant coordination preview for the selected origin & destination (computed only while expanded)
  const coordinationPreview = useMemo(() => {
    if (!isCoordinateOpen) {
      return { status: 'collapsed' as const };
    }
    if (!data || !route || !userOrigin || !customDest) {
      return { status: 'need_origin' as const };
    }
    if (userOrigin === customDest) {
      return { status: 'same_stations' as const };
    }

    const commonRoute = sharedSegments.length > 0
      ? findCommonTrainRoute(sharedSegments, userOrigin, customDest, currentMinsWhole, effectiveDayType)
      : null;

    if (commonRoute) {
      const overlap = analyzeSharedJourneyOverlap(commonRoute, sharedSegments);
      if (overlap) {
        const departsInMins = commonRoute.departureMinutes !== undefined
          ? Math.max(0, Math.round(minutesUntil(commonRoute.departureMinutes, currentMinsWhole)))
          : undefined;
        return {
          status: 'synced' as const,
          route: commonRoute,
          overlap,
          departsInMins,
        };
      }
    }

    const friendArrMins = route.arrivalMinutes ?? (route.arrivalTime ? parseTimeToMinutes(route.arrivalTime) : undefined);
    const friendCompleted = friendArrMins !== undefined && currentMinsWhole >= friendArrMins;
    const fallbackRoute = planRoute(userOrigin, customDest, effectiveDayType);

    return {
      status: friendCompleted ? ('friend_completed' as const) : ('no_overlap' as const),
      fallbackRoute,
    };
  }, [isCoordinateOpen, data, route, userOrigin, customDest, sharedSegments, currentMinsWhole, effectiveDayType]);

  if (!isOpen || !data) return null;

  const activeStepLine = route?.steps.find(s => s.line)?.line || stations[data.origin]?.lines[0] || 'blue';
  const accentColor = LINE_COLORS[activeStepLine as keyof typeof LINE_COLORS] || '#0066CC';
  const totalStopsCount = route?.totalStations ?? 0;

  const timeDeltaBadge = (() => {
    if (!journeyProgress || !route) return null;
    if (journeyProgress.status === 'upcoming') {
      const minsLeft = Math.max(1, Math.ceil((route.departureMinutes ?? data.depMins) - currentMinsExact));
      return t('friendsJourney.startsIn', language).replace('{mins}', String(minsLeft));
    }
    if (journeyProgress.status === 'ongoing' && route.arrivalMinutes !== undefined) {
      const minsLeft = Math.max(1, Math.ceil(route.arrivalMinutes - currentMinsExact));
      return t('friendsJourney.remaining', language).replace('{mins}', String(minsLeft));
    }
    return t('friendsJourney.completed', language);
  })();

  const isDifferentDayType = Boolean(data.dayType && data.dayType !== getDayType());
  const destName = getStationName(stations[data.dest], language);
  const originName = getStationName(stations[data.origin], language);
  const rawArrivalMins = route?.arrivalMinutes ?? (route?.arrivalTime ? parseTimeToMinutes(route.arrivalTime) : null);
  const exitArrivalMins = rawArrivalMins !== null ? getStationExitMinutes(rawArrivalMins) : null;
  const exitTime12h = exitArrivalMins !== null ? formatMinutes12h(exitArrivalMins) : null;
  const rawArrTime12h = rawArrivalMins !== null ? formatMinutes12h(rawArrivalMins) : null;
  const exitTime24h = exitArrivalMins !== null ? formatMinutes24h(exitArrivalMins) : null;

  const handleSelectOrigin = (id: string) => {
    setUserOrigin(id);
    setOriginSearch(getStationName(stations[id], language));
    setShowOriginDropdown(false);
  };

  const handleSelectDest = (id: string) => {
    setCustomDest(id);
    setDestSearch(getStationName(stations[id], language));
    setShowDestDropdown(false);
  };

  return (
    <div
      className="fixed inset-0 z-[2000] flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-md"
      onClick={() => (onMinimize ? onMinimize() : onClose())}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="friends-journey-title"
        className="relative w-full max-w-lg max-h-[90vh] glass-panel rounded-t-3xl sm:rounded-3xl shadow-[0_8px_30px_rgb(0,0,0,0.16)] overflow-hidden flex flex-col safe-p-bottom animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile Drag Pill */}
        <div className="w-10 h-1 rounded-full bg-muted-foreground/30 mx-auto mt-2.5 sm:hidden flex-shrink-0" />

        {/* Header */}
        <div className="px-4 py-3.5 border-b border-border flex items-center justify-between gap-2 flex-shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-10 h-10 rounded-xl text-white flex items-center justify-center shadow-sm flex-shrink-0"
              style={{ backgroundColor: accentColor }}
            >
              <Share2 className="w-5 h-5" />
            </div>
              <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 id="friends-journey-title" className="text-base sm:text-lg font-bold leading-tight truncate">
                  {destName}
                </h2>
                {exitTime12h && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20 tabular-nums">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    {exitTime12h}
                  </span>
                )}
                {isDifferentDayType && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/25">
                    {data.dayType}
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground truncate">
                {t('friendsJourney.title', language)} · {originName} → {destName}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 flex-shrink-0">
            {onMinimize && (
              <button
                type="button"
                onClick={onMinimize}
                aria-label={t('friendsJourney.minimize', language)}
                title={t('friendsJourney.minimize', language)}
                className="p-2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
              >
                <ChevronDown className="w-5 h-5" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={t('common.close', language)}
              className="p-2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Live Status & Progress Card */}
          {journeyProgress && (
            <div className="bg-muted/35 border border-border/80 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className="w-2 h-2 rounded-full flex-shrink-0"
                    style={{ backgroundColor: accentColor }}
                  />
                  <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    {journeyProgress.status === 'completed'
                      ? t('friendsJourney.completed', language)
                      : journeyProgress.status === 'upcoming'
                        ? t('friendsJourney.scheduled', language)
                        : t('friendsJourney.onSchedule', language)}
                  </span>
                </div>
                {timeDeltaBadge && (
                  <span
                    className="text-[11px] font-bold px-2.5 py-0.5 rounded-full tabular-nums"
                    style={{
                      backgroundColor: `${accentColor}18`,
                      color: accentColor,
                    }}
                  >
                    {timeDeltaBadge}
                  </span>
                )}
              </div>

              {exitTime12h && rawArrTime12h && (
                <div className="rounded-xl border border-border/80 bg-background/70 px-3.5 py-2.5 flex items-center justify-between gap-2 flex-wrap">
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-bold text-foreground truncate">
                      {t('friendsJourney.atDestAt', language)
                        .replace('{dest}', destName)
                        .replace('{time}', exitTime12h)}
                    </p>
                    <p className="text-[11px] text-muted-foreground tabular-nums">
                      {t('friendsJourney.reachesBuffer', language).replace('{arrTime}', rawArrTime12h)}
                    </p>
                  </div>
                  <MapPin className="w-4 h-4 flex-shrink-0" style={{ color: accentColor }} />
                </div>
              )}

              <div>
                <p className="text-base font-bold text-foreground leading-snug">
                  {journeyProgress.statusText}
                </p>
                {journeyProgress.subStatusText && (
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {journeyProgress.subStatusText}
                  </p>
                )}
              </div>

              {/* Track Progress Bar */}
              <div className="space-y-1.5">
                <div className="h-2.5 w-full bg-muted rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-700 ease-out"
                    style={{
                      width: `${Math.max(4, Math.round(journeyProgress.progress * 100))}%`,
                      backgroundColor: accentColor,
                    }}
                  />
                </div>
                <div className="flex items-center justify-between text-xs font-semibold tabular-nums">
                  <span className="text-foreground">
                    {formatMinutes24h(data.depMins)}
                    <span className="text-[10px] font-medium text-muted-foreground ml-1 uppercase">
                      {t('friendsJourney.depart', language)}
                    </span>
                  </span>
                  <span className="text-[11px] font-bold" style={{ color: accentColor }}>
                    {Math.round(journeyProgress.progress * 100)}%
                  </span>
                  <span className="text-foreground">
                    <span className="text-[10px] font-medium text-muted-foreground mr-1 uppercase">
                      {t('friendsJourney.arrive', language)}
                    </span>
                    {exitTime24h || route?.arrivalTime || '--:--'}
                  </span>
                </div>
              </div>

              {/* Compact Route Metrics Strip */}
              <div className="pt-2.5 border-t border-border/60 flex items-center justify-between gap-2 text-xs text-muted-foreground flex-wrap">
                <div className="flex items-center gap-3 tabular-nums">
                  <span className="flex items-center gap-1 font-medium text-foreground">
                    <Train className="w-3.5 h-3.5 text-primary" />
                    {totalStopsCount || '--'} {t('route.stops', language)}
                  </span>
                  <span className="flex items-center gap-1 font-medium text-foreground">
                    <Clock className="w-3.5 h-3.5 text-primary" />
                    {route?.totalTime ?? '--'} min
                  </span>
                </div>
                {route?.interchangeCount === 0 ? (
                  <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                    {t('route.directTrain', language)}
                  </span>
                ) : route && route.interchangeCount > 0 ? (
                  <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                    {route.interchangeCount} {t(route.interchangeCount === 1 ? 'commute.change' : 'commute.changes', language)}
                  </span>
                ) : null}
              </div>
            </div>
          )}

          {/* Friend's Leg Summary + Collapsible Stop-by-Stop Timetable */}
          {route && route.steps.length > 0 && (
            <div className="bg-muted/25 border border-border/70 rounded-2xl overflow-hidden">
              <div className="p-3.5 space-y-2.5">
                {route.steps
                  .filter(step => step.type !== 'travel')
                  .map((step, idx) => {
                    const lineColor = step.line ? LINE_COLORS[step.line] : accentColor;
                    const lineWord = getLineShortLabel(step.line, language);
                    return (
                      <div key={idx} className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                            style={{
                              backgroundColor:
                                step.type === 'alight' ? '#EF4444' : lineColor,
                            }}
                          />
                          <div className="min-w-0">
                            <p className="font-semibold text-foreground truncate">
                              {step.type === 'board'
                                ? t('friendsJourney.boardAt', language)
                                    .replace('{line}', lineWord)
                                    .replace('{station}', getStationName(step.station, language))
                                : step.type === 'interchange'
                                  ? t('friendsJourney.interchangeAt', language)
                                      .replace('{line}', lineWord)
                                      .replace('{station}', getStationName(step.station, language))
                                  : step.type === 'alight'
                                    ? t('friendsJourney.arriveAtStation', language).replace(
                                        '{station}',
                                        getStationName(step.station, language)
                                      )
                                    : getStationName(step.station, language)}
                            </p>
                            {step.direction && (
                              <p className="text-[11px] text-muted-foreground truncate">
                                {step.direction}
                              </p>
                            )}
                          </div>
                        </div>
                        {(step.trainTime || step.arrivalTime) && (
                          <span className="font-bold text-foreground bg-background/80 border border-border/60 px-2 py-0.5 rounded-md tabular-nums flex-shrink-0">
                            {step.type === 'interchange' && step.arrivalTime && step.trainTime
                              ? `${step.arrivalTime} → ${step.trainTime}`
                              : step.trainTime || step.arrivalTime}
                          </span>
                        )}
                      </div>
                    );
                  })}
              </div>

              {totalStopsCount > 0 && (
                <button
                  type="button"
                  onClick={() => setShowAllStops(prev => !prev)}
                  className="w-full px-3.5 py-2.5 border-t border-border/60 flex items-center justify-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted/40 transition-colors"
                >
                  {showAllStops ? (
                    <>
                      <span>{t('friendsJourney.hideStopsTimes', language)}</span>
                      <ChevronUp className="w-3.5 h-3.5" />
                    </>
                  ) : (
                    <>
                      <span>
                        {t('friendsJourney.showStopsTimes', language).replace(
                          '{count}',
                          String(totalStopsCount + 1)
                        )}
                      </span>
                      <ChevronDown className="w-3.5 h-3.5" />
                    </>
                  )}
                </button>
              )}

              {showAllStops && (
                <div className="px-4 pb-3.5 pt-2 border-t border-border/50 space-y-2 max-h-60 overflow-y-auto">
                  {route.steps
                    .filter(s => s.type === 'travel' && s.allStations && s.allStations.length > 0)
                    .map((step, legIdx) => {
                      const legColor = step.line ? LINE_COLORS[step.line] : accentColor;
                      return (
                        <div key={legIdx} className="relative pl-4 space-y-2">
                          <div
                            className="absolute top-2 bottom-2 left-[5px] w-0.5 rounded-full opacity-40"
                            style={{ backgroundColor: legColor }}
                          />
                          {step.allStations!.map(stationId => {
                            const stationInfo = stations[stationId];
                            const isPassed = journeyProgress?.passedStationIds?.includes(stationId);
                            const isCurrent =
                              journeyProgress?.currentStationId === stationId &&
                              (journeyProgress.isAtStation || journeyProgress.status === 'upcoming');
                            const isNext = journeyProgress?.nextStationId === stationId && !isCurrent;
                            const clockTime = stopTimes[stationId];

                            return (
                              <div key={stationId} className="relative flex items-center justify-between gap-2 text-xs">
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <span
                                    className={cn(
                                      'w-2.5 h-2.5 rounded-full -ml-[15px] z-10 border-2 bg-background flex-shrink-0 transition-colors',
                                      isPassed && 'bg-emerald-500 border-emerald-500',
                                      isCurrent && 'w-3 h-3 -ml-[16px] ring-4 ring-primary/20',
                                      isNext && 'border-primary bg-primary/20'
                                    )}
                                    style={
                                      isCurrent
                                        ? { backgroundColor: legColor, borderColor: legColor }
                                        : !isPassed && !isNext
                                          ? { borderColor: 'hsl(var(--muted-foreground) / 0.4)' }
                                          : undefined
                                    }
                                  />
                                  <span
                                    className={cn(
                                      'truncate',
                                      isCurrent
                                        ? 'font-bold text-foreground'
                                        : isNext
                                          ? 'font-semibold text-foreground'
                                          : isPassed
                                            ? 'text-muted-foreground/70'
                                            : 'text-muted-foreground'
                                    )}
                                  >
                                    {stationInfo ? getStationName(stationInfo, language) : stationId}
                                  </span>
                                  {isCurrent && (
                                    <span
                                      className="text-[10px] text-white px-1.5 py-0.5 rounded-full font-bold flex-shrink-0"
                                      style={{ backgroundColor: legColor }}
                                    >
                                      {t('friendsJourney.here', language)}
                                    </span>
                                  )}
                                  {isNext && (
                                    <span className="text-[10px] bg-primary/10 text-primary px-1.5 py-0.5 rounded-full font-semibold flex-shrink-0">
                                      {t('dialog.nextStop', language)}
                                    </span>
                                  )}
                                  {isPassed && !isCurrent && !isNext && (
                                    <Check className="w-3 h-3 text-emerald-500 flex-shrink-0" />
                                  )}
                                </div>
                                {clockTime && (
                                  <span
                                    className={cn(
                                      'tabular-nums font-medium flex-shrink-0',
                                      isCurrent ? 'text-foreground font-bold' : 'text-muted-foreground'
                                    )}
                                  >
                                    {clockTime}
                                  </span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      );
                    })}
                </div>
              )}
            </div>
          )}

          {/* Optional Coordinate Your Ride Disclosure */}
          {!isCoordinateOpen ? (
            <button
              type="button"
              onClick={() => setIsCoordinateOpen(true)}
              aria-expanded="false"
              className="w-full px-3.5 py-2.5 rounded-2xl border border-border/70 bg-muted/20 hover:bg-muted/45 transition-colors flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <span className="flex items-center gap-2 min-w-0">
                <Users className="w-3.5 h-3.5 text-muted-foreground flex-shrink-0" />
                <span className="truncate">{t('friendsJourney.coordinateCta', language)}</span>
              </span>
              <ChevronDown className="w-4 h-4 flex-shrink-0" />
            </button>
          ) : (
            <div className="bg-muted/30 border border-border/80 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setIsCoordinateOpen(false)}
                  aria-expanded="true"
                  className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                >
                  <span>{t('friendsJourney.coordinateTitle', language)}</span>
                  <ChevronUp className="w-3.5 h-3.5" />
                </button>
                {customDest === data.dest && (
                  <span className="text-[10px] font-semibold text-primary bg-primary/10 px-2 py-0.5 rounded-full">
                    {t('friendsJourney.sameAsFriend', language)}
                  </span>
                )}
              </div>

            {/* Your Starting Station */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold text-muted-foreground block">
                {t('friendsJourney.yourOrigin', language)}
              </label>
              <div className="flex items-center gap-2 p-2.5 bg-background/80 rounded-xl border border-border focus-within:border-primary transition-colors">
                <CircleDot className="w-4 h-4 text-emerald-500 flex-shrink-0" />
                <input
                  type="text"
                  className="bg-transparent border-none outline-none text-sm font-medium flex-1 min-w-0"
                  placeholder={t('friendsJourney.whereStarting', language)}
                  value={originSearch}
                  onChange={(e) => {
                    setOriginSearch(e.target.value);
                    setShowOriginDropdown(true);
                    setShowDestDropdown(false);
                  }}
                  onFocus={() => {
                    setShowOriginDropdown(true);
                    setShowDestDropdown(false);
                  }}
                />
                {originSearch && (
                  <button
                    type="button"
                    aria-label="Clear starting station"
                    onClick={() => {
                      setUserOrigin('');
                      setOriginSearch('');
                      setShowOriginDropdown(true);
                    }}
                    className="p-1 rounded-full hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {showOriginDropdown && (
                <div className="bg-background border border-border rounded-xl shadow-lg max-h-44 overflow-y-auto">
                  {filteredOriginStations.slice(0, 12).map(s => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => handleSelectOrigin(s.id)}
                      className={cn(
                        'w-full px-3 py-2.5 text-left text-sm hover:bg-muted transition-colors flex items-center justify-between border-b border-border/40 last:border-0',
                        userOrigin === s.id && 'bg-primary/10 font-semibold'
                      )}
                    >
                      <span className="truncate">{getStationName(s, language)}</span>
                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        {s.lines.map(l => (
                          <span
                            key={l}
                            className="w-2 h-2 rounded-full"
                            style={{ backgroundColor: LINE_COLORS[l as keyof typeof LINE_COLORS] }}
                          />
                        ))}
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {nearestStation && userOrigin !== nearestStation.id && (
                <button
                  type="button"
                  onClick={() => handleSelectOrigin(nearestStation.id)}
                  className="flex items-center gap-1.5 text-xs text-primary font-medium bg-primary/10 hover:bg-primary/15 px-2.5 py-1.5 rounded-lg border border-primary/20 transition-colors"
                >
                  <Locate className="w-3.5 h-3.5 flex-shrink-0" />
                  <span>
                    {t('route.useNearest', language)}:{' '}
                    <strong>{getStationName(nearestStation, language)}</strong>
                  </span>
                </button>
              )}

              {!userOrigin && !showOriginDropdown && (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {['kalupur', 'old_high_court', 'thaltej', 'apmc', 'infocity'].map(hubId => {
                    const st = stations[hubId];
                    if (!st) return null;
                    return (
                      <button
                        key={hubId}
                        type="button"
                        onClick={() => handleSelectOrigin(hubId)}
                        className="text-xs bg-background/80 hover:bg-muted border border-border px-2.5 py-1 rounded-lg flex items-center gap-1.5 transition-colors"
                      >
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: LINE_COLORS[st.lines[0]] }}
                        />
                        <span>{getStationName(st, language)}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Your Destination */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold text-muted-foreground block">
                {t('friendsJourney.yourDestination', language)}
              </label>
              <div className="flex items-center gap-2 p-2.5 bg-background/80 rounded-xl border border-border focus-within:border-primary transition-colors">
                <MapPin className="w-4 h-4 text-red-500 flex-shrink-0" />
                <input
                  type="text"
                  className="bg-transparent border-none outline-none text-sm font-medium flex-1 min-w-0"
                  placeholder={t('friendsJourney.whereGoing', language)}
                  value={destSearch}
                  onChange={(e) => {
                    setDestSearch(e.target.value);
                    setShowDestDropdown(true);
                    setShowOriginDropdown(false);
                  }}
                  onFocus={() => {
                    setShowDestDropdown(true);
                    setShowOriginDropdown(false);
                  }}
                />
                {customDest !== data.dest && (
                  <button
                    type="button"
                    onClick={() => handleSelectDest(data.dest)}
                    className="text-xs font-semibold text-primary hover:underline px-2 py-1"
                  >
                    {t('friendsJourney.reset', language)}
                  </button>
                )}
              </div>

              {showDestDropdown && (
                <div className="bg-background border border-border rounded-xl shadow-lg max-h-44 overflow-y-auto">
                  {filteredDestStations.slice(0, 12).map(s => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => handleSelectDest(s.id)}
                      className={cn(
                        'w-full px-3 py-2.5 text-left text-sm hover:bg-muted transition-colors flex items-center justify-between border-b border-border/40 last:border-0',
                        customDest === s.id && 'bg-primary/10 font-semibold'
                      )}
                    >
                      <span className="truncate">{getStationName(s, language)}</span>
                      {customDest === s.id && <Check className="w-4 h-4 text-primary flex-shrink-0" />}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Live Instant Coordination Preview */}
            {coordinationPreview.status === 'need_origin' && (
              <div className="bg-background/70 border border-border/70 rounded-xl p-3 flex items-center gap-2.5 text-xs text-muted-foreground">
                <Info className="w-4 h-4 text-primary flex-shrink-0" />
                <span>{t('friendsJourney.selectOriginPrompt', language)}</span>
              </div>
            )}

            {coordinationPreview.status === 'same_stations' && (
              <div className="bg-amber-500/10 border border-amber-500/25 rounded-xl p-3 text-xs text-foreground">
                {t('route.sameStationError', language)}
              </div>
            )}

            {coordinationPreview.status === 'synced' && (
              <div className="bg-emerald-500/10 border border-emerald-500/25 rounded-xl p-3 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-foreground">
                    {(coordinationPreview.overlap.isSameOriginAsMeetup
                      ? t('friendsJourney.boardTogetherAt', language)
                      : t('friendsJourney.meetAt', language)
                    ).replace(
                      '{station}',
                      getStationName(stations[coordinationPreview.overlap.meetupStationId], language)
                    )}
                  </span>
                  <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                    ₹{getDiscountedFare(coordinationPreview.route.fare)}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground tabular-nums">
                  {t(
                    coordinationPreview.overlap.sharedStopsCount === 1
                      ? 'friendsJourney.rideTogetherStop'
                      : 'friendsJourney.rideTogetherStops',
                    language
                  ).replace(
                    '{count}',
                    String(coordinationPreview.overlap.sharedStopsCount)
                  )}
                  {coordinationPreview.route.departureTime && (
                    <>
                      {' · '}
                      {t('friendsJourney.leaveAtIn', language).replace(
                        '{time}',
                        coordinationPreview.route.departureTime
                      )}
                      {coordinationPreview.departsInMins !== undefined &&
                        ` (${t('friendsJourney.inMins', language).replace(
                          '{mins}',
                          String(coordinationPreview.departsInMins)
                        )})`}
                    </>
                  )}
                </p>
              </div>
            )}

            {(coordinationPreview.status === 'no_overlap' ||
              coordinationPreview.status === 'friend_completed') && (
              <div className="bg-amber-500/10 border border-amber-500/25 rounded-xl p-3 space-y-1 text-xs">
                <div className="flex items-start gap-2">
                  <Info className="w-4 h-4 text-amber-600 dark:text-amber-400 mt-0.5 flex-shrink-0" />
                  <span className="text-foreground font-medium">
                    {coordinationPreview.status === 'friend_completed'
                      ? t('friendsJourney.journeyEnded', language)
                      : t('friendsJourney.noSharedTrain', language)}
                  </span>
                </div>
                {(route?.arrivalTime || coordinationPreview.fallbackRoute?.arrivalTime) && (
                  <div className="flex items-center gap-3 pl-6 text-[11px] text-muted-foreground tabular-nums flex-wrap">
                    {route?.arrivalTime && (
                      <span>
                        {t('friendsJourney.friendArrivesAt', language).replace('{time}', route.arrivalTime)}
                      </span>
                    )}
                    {coordinationPreview.fallbackRoute?.arrivalTime && (
                      <span className="font-semibold text-foreground">
                        {t('friendsJourney.youArriveAt', language).replace(
                          '{time}',
                          coordinationPreview.fallbackRoute.arrivalTime
                        )}
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Primary Action */}
            <button
              type="button"
              disabled={userOrigin !== '' && userOrigin === customDest}
              onClick={() => onCoordinate(customDest, userOrigin || undefined)}
              className="w-full py-3.5 px-4 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-sm shadow-md transition-all active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none flex items-center justify-center gap-2 min-h-[44px]"
            >
              <Train className="w-4 h-4" />
              <span>
                {coordinationPreview.status === 'no_overlap' ||
                coordinationPreview.status === 'friend_completed'
                  ? t('friendsJourney.planMeetAtDest', language)
                  : t('friendsJourney.openCoordinatedRoute', language)}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
          )}
        </div>
      </div>
    </div>
  );
};
