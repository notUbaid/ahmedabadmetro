import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import {
  Route, ArrowRight, Clock, Train,
  ChevronDown, ChevronUp, MapPin, ArrowDownUp, X,
  CircleDot, Circle, Bus, Share2, Check, Info, Locate, Calendar, ArrowLeftRight
} from 'lucide-react';
import { stations, Station, LINE_COLORS } from '@/data/metroData';
import { popularPlaces } from '@/data/popularPlaces';
import { parseSearchIntent, scoreSearchMatch, matchCuratedPlaces } from '@/lib/searchUtils';
import { planRoute, planRouteWithDeparture, PlannedRoute, RouteStep, getStationOptions, getOrganizedStations, getAvailableDepartures, findCommonTrainRoute, analyzeSharedJourneyOverlap, getDayType } from '@/lib/routePlanner';
import {
  cn,
  formatMinutes12h,
  getISTDate,
  getISTTimeComponents,
  getStationExitMinutes,
  minutesUntil,
  parseTimeToMinutes,
} from '@/lib/utils';
import { useCurrentTime } from '@/hooks/useCurrentTime';
import { useMetroCard } from '@/contexts/MetroCardContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { t, getStationName } from '@/lib/i18n';
import { toast } from 'sonner';
import { track } from '@vercel/analytics';
import { trackAction, trackRouteSearch, trackShareClick } from '@/lib/analytics';

const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

export type StationWithLandmark = Station & { matchedLandmark?: string };

// Same trip (same trains and times)? Used to keep the route object stable on clock-driven re-plans.
const isSameJourney = (a: PlannedRoute | null, b: PlannedRoute | null): boolean =>
  a === b || (
    !!a && !!b &&
    a.origin.id === b.origin.id &&
    a.destination.id === b.destination.id &&
    a.departureMinutes === b.departureMinutes &&
    a.arrivalMinutes === b.arrivalMinutes &&
    a.departureTime === b.departureTime &&
    a.arrivalTime === b.arrivalTime &&
    a.dayType === b.dayType &&
    a.fare === b.fare &&
    a.steps.length === b.steps.length
  );

interface StationDropdownProps {
  isSearching: boolean;
  filteredStations: StationWithLandmark[];
  organizedStations: ReturnType<typeof getOrganizedStations>;
  selectedStationId?: string;
  onSelectStation: (id: string) => void;
  language: Parameters<typeof getStationName>[1];
}

const StationDropdown = React.memo(({
  isSearching,
  filteredStations,
  organizedStations,
  selectedStationId,
  onSelectStation,
  language,
}: StationDropdownProps) => {
  return (
    <div className="absolute top-full left-0 right-0 mt-1 bg-background border border-border rounded-lg shadow-lg max-h-72 overflow-y-auto z-10">
      {isSearching ? (
        filteredStations.map(s => (
          <button
            key={s.id}
            onClick={() => onSelectStation(s.id)}
            className={cn(
              "w-full px-3 py-2 text-left text-sm hover:bg-muted transition-colors flex items-center gap-2",
              selectedStationId === s.id && "bg-primary/10"
            )}
          >
            <Train className="w-3 h-3 text-muted-foreground flex-shrink-0" />
            <div className="flex items-center gap-1.5 flex-1 min-w-0">
              <span className="truncate">{getStationName(s, language)}</span>
              {s.matchedLandmark && (
                <span className="text-[11px] text-primary/80 font-normal truncate max-w-[130px] sm:max-w-[180px]">
                  ({s.matchedLandmark})
                </span>
              )}
            </div>
            <div className="flex gap-1 ml-auto flex-shrink-0">
              {s.lines.map(l => (
                <span
                  key={l}
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: LINE_COLORS[l as keyof typeof LINE_COLORS] }}
                />
              ))}
            </div>
          </button>
        ))
      ) : (
        <>
          {organizedStations.interchanges.length > 0 && (
            <>
              <div className="px-3 py-1.5 text-xs font-semibold text-muted-foreground bg-popover/75 backdrop-blur-sm sticky top-0 z-10 border-b border-border/50">
                {t('route.interchangeStations', language)}
              </div>
              {organizedStations.interchanges.map(s => (
                <button
                  key={s.id}
                  onClick={() => onSelectStation(s.id)}
                  className={cn(
                    "w-full px-3 py-2 text-left text-sm hover:bg-muted transition-colors flex items-center gap-2",
                    selectedStationId === s.id && "bg-primary/10"
                  )}
                >
                  <Train className="w-3 h-3 text-muted-foreground" />
                  <span>{getStationName(s, language)}</span>
                  <div className="flex gap-1 ml-auto">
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
            </>
          )}
          {organizedStations.byLine.map(group => (
            <div key={group.line}>
              <div 
                className="px-3 py-1.5 text-xs font-semibold text-muted-foreground bg-popover/75 backdrop-blur-sm sticky top-0 z-10 border-b border-border/50 flex items-center gap-2"
              >
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: LINE_COLORS[group.line as keyof typeof LINE_COLORS] }}
                />
                {t(('line.' + group.line) as Parameters<typeof t>[0], language) || group.lineName}
              </div>
              {group.stations.map(s => (
                <button
                  key={s.id}
                  onClick={() => onSelectStation(s.id)}
                  className={cn(
                    "w-full px-3 py-2 text-left text-sm hover:bg-muted transition-colors flex items-center gap-2",
                    selectedStationId === s.id && "bg-primary/10"
                  )}
                >
                  <Train className="w-3 h-3 text-muted-foreground" />
                  <span>{getStationName(s, language)}</span>
                </button>
              ))}
            </div>
          ))}
        </>
      )}
    </div>
  );
});
interface RoutePlannerProps {
  isOpen: boolean;
  onClose: () => void;
  initialOrigin?: string;
  initialDestination?: string;
  onRouteChange?: (route: PlannedRoute | null) => void;
  isCoordinating?: boolean;
  sharedSegments?: { trainId: string; stations: string[] }[];
  friendDepMins?: number; // Friend's departure time in minutes for coordination
  friendOrigin?: string;
  friendDestination?: string;
  friendArrivalTime?: string;
  friendDayType?: string;
  onOpenFriendsViewer?: () => void;
  nearestStation?: Station | null;
}

export const RoutePlanner = React.memo(({
  isOpen,
  onClose,
  initialOrigin,
  initialDestination,
  onRouteChange,
  isCoordinating = false,
  sharedSegments,
  friendDepMins,
  friendOrigin,
  friendDestination,
  friendArrivalTime,
  friendDayType,
  onOpenFriendsViewer,
  nearestStation
}: RoutePlannerProps) => {
  const { getDiscountedFare, hasMetroCard } = useMetroCard();
  const { language } = useLanguage();
  const [origin, setOrigin] = useState(initialOrigin || '');
  const [destination, setDestination] = useState(initialDestination || '');
  const [originSearch, setOriginSearch] = useState(() => initialOrigin ? (getStationName(stations[initialOrigin], language) || '') : '');
  const [destSearch, setDestSearch] = useState(() => initialDestination ? (getStationName(stations[initialDestination], language) || '') : '');
  const [internalIsCoordinating, setInternalIsCoordinating] = useState(isCoordinating);
  const activeTrainRef = useRef<HTMLButtonElement>(null);
  const scheduleDropdownRef = useRef<HTMLDivElement>(null);
  const shouldScrollActiveChipRef = useRef(true);
  const wasOpenRef = useRef(isOpen);

  type DaySelection = 'today' | 'tomorrow' | 'mon-fri' | 'saturday' | 'sunday';
  const [selectedDay, setSelectedDay] = useState<DaySelection>('today');
  const [showScheduleDropdown, setShowScheduleDropdown] = useState(false);

  // Minute clock while open (hourly when closed) so "next train" and "today" don't go stale.
  const plannerNow = useCurrentTime(isOpen ? 60000 : 3600000);
  const [todayDayOfWeek, setTodayDayOfWeek] = useState(() => getISTTimeComponents().dayOfWeek);
  useEffect(() => {
    // Only roll the day over while visible: a re-plan while closed would redraw a route on the map.
    if (!isOpen) return;
    const { dayOfWeek } = getISTTimeComponents();
    setTodayDayOfWeek(prev => (prev === dayOfWeek ? prev : dayOfWeek));
  }, [isOpen, plannerNow]);
  const tomorrowDayOfWeek = (todayDayOfWeek + 1) % 7;

  const getDayShortName = (dayIdx: number, lang: string) => {
    const shortEn = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const shortGu = ['રવિ', 'સોમ', 'મંગળ', 'બુધ', 'ગુરુ', 'શુક્ર', 'શનિ'];
    const shortHi = ['रवि', 'सोम', 'मंगल', 'बुध', 'गुरु', 'शुक्र', 'शनि'];
    if (lang === 'gu') return shortGu[dayIdx];
    if (lang === 'hi') return shortHi[dayIdx];
    return shortEn[dayIdx];
  };

  const todayDayShort = getDayShortName(todayDayOfWeek, language);
  const tomorrowDayShort = getDayShortName(tomorrowDayOfWeek, language);

  const targetDayType = useMemo(() => {
    switch (selectedDay) {
      case 'today':
        return todayDayOfWeek === 0 ? 'Sunday' : todayDayOfWeek === 6 ? 'Saturday' : 'Mon-Fri';
      case 'tomorrow':
        return tomorrowDayOfWeek === 0 ? 'Sunday' : tomorrowDayOfWeek === 6 ? 'Saturday' : 'Mon-Fri';
      case 'mon-fri':
        return 'Mon-Fri';
      case 'saturday':
        return 'Saturday';
      case 'sunday':
        return 'Sunday';
      default:
        return 'Mon-Fri';
    }
  }, [selectedDay, todayDayOfWeek, tomorrowDayOfWeek]);

  const customScheduleLabel = useMemo(() => {
    switch (selectedDay) {
      case 'mon-fri':
        return t('route.weekday', language);
      case 'saturday':
        return t('route.saturday', language);
      case 'sunday':
        return t('route.sunday', language);
      default:
        return t('route.schedule', language);
    }
  }, [selectedDay, language]);

  const scheduleIndicatorText = useMemo(() => {
    if (targetDayType === 'Sunday') {
      return t('route.sundayService', language) + ' (12m)';
    }
    if (targetDayType === 'Saturday') {
      return t('route.saturdayService', language) + ' (10-12m)';
    }
    return t('route.weekdayService', language) + ' (7-10m)';
  }, [targetDayType, language]);

  useEffect(() => {
    const handleClickOutsideSchedule = (e: MouseEvent) => {
      if (scheduleDropdownRef.current && !scheduleDropdownRef.current.contains(e.target as Node)) {
        setShowScheduleDropdown(false);
      }
    };
    if (showScheduleDropdown) {
      document.addEventListener('mousedown', handleClickOutsideSchedule);
    }
    return () => document.removeEventListener('mousedown', handleClickOutsideSchedule);
  }, [showScheduleDropdown]);


  useEffect(() => {
    if (initialOrigin) {
      setOrigin(initialOrigin);
      setOriginSearch(getStationName(stations[initialOrigin], language) || '');
    }
  }, [initialOrigin, language]);

  useEffect(() => {
    if (initialDestination) {
      setDestination(initialDestination);
      setDestSearch(getStationName(stations[initialDestination], language) || '');
    }
  }, [initialDestination, language]);

  const [showOriginDropdown, setShowOriginDropdown] = useState(false);
  const [showDestDropdown, setShowDestDropdown] = useState(false);
  const [selectedDepartureIdx, setSelectedDepartureIdx] = useState<number | null>(null);
  const [showDepartDropdown, setShowDepartDropdown] = useState(false);
  const [showArriveDropdown, setShowArriveDropdown] = useState(false);
  const [showDetails, setShowDetails] = useState(true);
  const [isCopied, setIsCopied] = useState(false);
  const [isSwapped, setIsSwapped] = useState(false);

  useEffect(() => {
    setInternalIsCoordinating(isCoordinating);
  }, [isCoordinating]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showOriginDropdown || showDestDropdown || showDepartDropdown || showArriveDropdown) {
          setShowOriginDropdown(false);
          setShowDestDropdown(false);
          setShowDepartDropdown(false);
          setShowArriveDropdown(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, showOriginDropdown, showDestDropdown, showDepartDropdown, showArriveDropdown]);

  const stationOptions = useMemo(() => getStationOptions(), []);
  const organizedStations = useMemo(() => getOrganizedStations(), []);

  // Start in calculating state when opened with a full O/D pair so the result
  // area never paints "No route found" before the first computation runs.
  const [isCalculating, setIsCalculating] = useState(
    () => !!(initialOrigin && initialDestination && initialOrigin !== initialDestination)
  );
  const [availableDepartures, setAvailableDepartures] = useState<ReturnType<typeof getAvailableDepartures>>([]);
  const [route, setRoute] = useState<PlannedRoute | null>(null);

  // "Today, next train" depends on the clock: re-plan each minute while open so a departed train
  // isn't shown as the next one. Pinned departures and other days don't depend on the clock.
  const liveMinuteKey = isOpen && (internalIsCoordinating || (selectedDay === 'today' && selectedDepartureIdx === null))
    ? Math.floor(plannerNow.getTime() / 60000)
    : 0;
  const lastRouteContextRef = useRef<unknown[] | null>(null);
  const lastSelectedDepIdxRef = useRef<number | null>(null);
  const [coordinationStatus, setCoordinationStatus] = useState<'synced' | 'friend_completed' | 'no_overlap' | null>(null);

  // Trigger one-shot smooth scroll to the active chip when RoutePlanner opens fresh
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      shouldScrollActiveChipRef.current = true;
    }
    wasOpenRef.current = isOpen;
  }, [isOpen]);

  // Get all available departures for this route and compute the route based on target day/schedule
  useEffect(() => {
    if (!origin || !destination || origin === destination) {
      lastRouteContextRef.current = null;
      lastSelectedDepIdxRef.current = null;
      setAvailableDepartures([]);
      setRoute(null);
      setCoordinationStatus(null);
      return;
    }

    const effectiveDayType = internalIsCoordinating ? (friendDayType || getDayType()) : targetDayType;
    const routeContextInputs = [
      origin,
      destination,
      internalIsCoordinating,
      sharedSegments,
      friendDepMins,
      friendDayType,
      targetDayType,
      selectedDay,
    ];
    const previousContext = lastRouteContextRef.current;
    const isSameContext = !!previousContext && routeContextInputs.every((value, i) => value === previousContext[i]);
    const isDepartureSelectionChange = isSameContext && lastSelectedDepIdxRef.current !== selectedDepartureIdx;
    const isClockRefresh = isSameContext && lastSelectedDepIdxRef.current === selectedDepartureIdx;

    lastRouteContextRef.current = routeContextInputs;
    lastSelectedDepIdxRef.current = selectedDepartureIdx;

    // Selecting another departure chip in the already-mounted strip updates immediately in-place:
    // never flash the loading skeleton (which would unmount the strip and reset scrollLeft to 0),
    // and never re-trigger the first-load horizontal scroll animation.
    if (isDepartureSelectionChange) {
      shouldScrollActiveChipRef.current = false;
      try {
        const departures = getAvailableDepartures(origin, destination, effectiveDayType);
        if (selectedDepartureIdx !== null && departures[selectedDepartureIdx]) {
          const dep = departures[selectedDepartureIdx];
          const updatedRoute = planRouteWithDeparture(origin, destination, dep.departureMinutes, effectiveDayType);
          setRoute(updatedRoute);
        }
      } catch (e) {
        console.error("Error selecting departure:", e);
      }
      return;
    }

    if (!isClockRefresh) {
      shouldScrollActiveChipRef.current = true;
      setIsCalculating(true);
    }

    const timeoutId = setTimeout(() => {
      try {
        const departures = getAvailableDepartures(origin, destination, effectiveDayType);
        setAvailableDepartures(departures);

        let newRoute: PlannedRoute | null = null;
        let nextCoordStatus: 'synced' | 'friend_completed' | 'no_overlap' | null = null;

        if (internalIsCoordinating && sharedSegments && sharedSegments.length > 0) {
          const istNow = getISTDate();
          const nowMins = istNow.getHours() * 60 + istNow.getMinutes();
          newRoute = findCommonTrainRoute(sharedSegments, origin, destination, nowMins, effectiveDayType);

          if (newRoute) {
            nextCoordStatus = 'synced';
          } else {
            const friendArrMins = friendArrivalTime ? parseTimeToMinutes(friendArrivalTime) : undefined;
            nextCoordStatus = friendArrMins !== undefined && nowMins >= friendArrMins ? 'friend_completed' : 'no_overlap';
            if (selectedDepartureIdx !== null && departures[selectedDepartureIdx]) {
              newRoute = planRouteWithDeparture(origin, destination, departures[selectedDepartureIdx].departureMinutes, effectiveDayType);
            } else {
              newRoute = planRoute(origin, destination, effectiveDayType);
            }
          }
        } else if (selectedDepartureIdx !== null && departures[selectedDepartureIdx]) {
          const dep = departures[selectedDepartureIdx];
          newRoute = planRouteWithDeparture(origin, destination, dep.departureMinutes, effectiveDayType);
        } else {
          newRoute = planRoute(
            origin,
            destination,
            effectiveDayType,
            selectedDay === 'today' ? undefined : (departures[0]?.departureMinutes ?? 360)
          );
        }

        setCoordinationStatus(nextCoordStatus);

        if (isClockRefresh) {
          setRoute(prevRoute => (isSameJourney(prevRoute, newRoute) ? prevRoute : newRoute));
        } else {
          setRoute(newRoute);
          if (newRoute) {
            setTimeout(() => {
              try {
                track('route_search', { origin, destination, dayType: effectiveDayType });
                trackRouteSearch(origin, destination);
                if (internalIsCoordinating && nextCoordStatus === 'synced') {
                  trackAction('coordinate_complete');
                }
              } catch {
                // Ignore analytics error in dev/offline
              }
            }, 0);
          }
        }
      } catch (e) {
        console.error("Error calculating route:", e);
        setAvailableDepartures([]);
        setRoute(null);
      } finally {
        setIsCalculating(false);
      }
    }, 0);

    return () => clearTimeout(timeoutId);
  }, [origin, destination, selectedDepartureIdx, internalIsCoordinating, sharedSegments, friendDepMins, friendArrivalTime, friendDayType, targetDayType, selectedDay, liveMinuteKey]);

  // Create unique departure times list
  const uniqueDepartureTimes = useMemo(() => {
    const seen = new Set<string>();
    return availableDepartures.filter(dep => {
      if (seen.has(dep.departureTime)) return false;
      seen.add(dep.departureTime);
      return true;
    });
  }, [availableDepartures]);

  // Create unique arrival times list - for each arrival, keep the one with latest departure (shortest journey)
  const uniqueArrivalTimes = useMemo(() => {
    const arrivalMap = new Map<string, typeof availableDepartures[0]>();
    for (const dep of availableDepartures) {
      const existing = arrivalMap.get(dep.arrivalTime);
      // Keep the one with the latest departure (shortest travel time)
      if (!existing || dep.departureMinutes > existing.departureMinutes) {
        arrivalMap.set(dep.arrivalTime, dep);
      }
    }
    return Array.from(arrivalMap.values()).sort((a, b) => a.arrivalMinutes - b.arrivalMinutes);
  }, [availableDepartures]);

  // Check if user is searching
  const isOriginSearching = originSearch.trim().length > 0;
  const isDestSearching = destSearch.trim().length > 0;

  const filterStationsWithSearch = useCallback((searchStr: string): StationWithLandmark[] => {
    if (!searchStr.trim()) return stationOptions;
    const { cleanedQuery, tokens } = parseSearchIntent(searchStr);
    if (!cleanedQuery && tokens.length === 0) return stationOptions;

    const scoredMap = new Map<string, { station: Station; score: number; landmark?: string }>();

    // 1. Direct station matching using scoreSearchMatch
    for (const s of stationOptions) {
      const aliases = [
        s.nameGu,
        s.nameHi,
        ...(s.aliases || []),
        s.id,
      ];
      const score = scoreSearchMatch(s.name, aliases, tokens, cleanedQuery);
      if (score > 0) {
        scoredMap.set(s.id, {
          station: s,
          score: score + (s.isInterchange ? 50 : 0),
        });
      }
    }

    // 2. Curated landmark matching (e.g. Helipad Exhibition -> Mahatma Mandir, IIT -> GNLU)
    const landmarkMatches = matchCuratedPlaces(popularPlaces, cleanedQuery, tokens);
    for (const match of landmarkMatches) {
      const stn = stations[match.nearestStationId];
      if (stn && !stn.isWIP) {
        const existing = scoredMap.get(stn.id);
        const landmarkScore = match.score * 0.9;
        if (!existing || existing.score < landmarkScore) {
          scoredMap.set(stn.id, {
            station: stn,
            score: Math.max(existing?.score || 0, landmarkScore),
            landmark: match.place.n,
          });
        }
      }
    }

    return Array.from(scoredMap.values())
      .sort((a, b) => b.score - a.score)
      .map(item => ({
        ...item.station,
        matchedLandmark: item.landmark,
      }));
  }, [stationOptions]);

  const filteredOriginStations = useMemo(() => {
    return filterStationsWithSearch(originSearch);
  }, [filterStationsWithSearch, originSearch]);

  const filteredDestStations = useMemo(() => {
    return filterStationsWithSearch(destSearch);
  }, [filterStationsWithSearch, destSearch]);

  // Auto-scroll smoothly once when opening or when route context changes (never re-swipe on chip click)
  useEffect(() => {
    if (!isOpen || isCalculating || !shouldScrollActiveChipRef.current || !activeTrainRef.current) return;
    const timer = setTimeout(() => {
      if (!activeTrainRef.current) return;
      shouldScrollActiveChipRef.current = false;
      activeTrainRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    }, 100);
    return () => clearTimeout(timer);
  }, [isOpen, isCalculating, route?.departureTime]);

  // Calculate structured overlap with friend's journey when coordinating
  const overlapInfo = useMemo(() => {
    try {
      if (!internalIsCoordinating || !sharedSegments || !route) return null;
      const overlap = analyzeSharedJourneyOverlap(route, sharedSegments);
      if (!overlap) return null;

      const firstStationName = getStationName(stations[overlap.meetupStationId], language);
      const lastStationName = getStationName(stations[overlap.lastSharedStationId], language);
      if (!firstStationName || !lastStationName) return null;

      const nowMins = plannerNow.getHours() * 60 + plannerNow.getMinutes();
      const departsInMins = route.departureMinutes !== undefined
        ? Math.max(0, Math.round(minutesUntil(route.departureMinutes, nowMins)))
        : undefined;

      return {
        ...overlap,
        first: firstStationName,
        last: lastStationName,
        count: overlap.sharedStopsCount,
        Metros: overlap.sharedTrainIds,
        departsInMins,
      };
    } catch (e) {
      console.error("Error calculating overlap info:", e);
      return null;
    }
  }, [internalIsCoordinating, sharedSegments, route, language, plannerNow]);

  // Notify parent when route changes
  useEffect(() => {
    onRouteChange?.(route);
  }, [route, onRouteChange]);

  // Reset selected departure when stations change
  useEffect(() => {
    setSelectedDepartureIdx(null);
  }, [origin, destination]);

  const swapStations = () => {
    if (origin && destination && origin !== destination) setIsCalculating(true);
    setOrigin(destination);
    setDestination(origin);
    setOriginSearch(getStationName(stations[destination], language) || '');
    setDestSearch(getStationName(stations[origin], language) || '');
    setSelectedDepartureIdx(null);
    setIsSwapped(prev => !prev);
  };

  const handleSelectDeparture = (departureTime: string) => {
    // Find the index in availableDepartures that matches this departure time
    const idx = availableDepartures.findIndex(d => d.departureTime === departureTime);
    if (idx !== -1) {
      setSelectedDepartureIdx(idx);
    }
    setShowDepartDropdown(false);
    setShowArriveDropdown(false);
  };

  const handleSelectArrival = (arrivalTime: string) => {
    // Find the departure with latest departure time for this arrival (shortest journey)
    const matchingDeps = availableDepartures.filter(d => d.arrivalTime === arrivalTime);
    if (matchingDeps.length > 0) {
      // Pick the one with latest departure (shortest journey)
      const best = matchingDeps.reduce((a, b) =>
        a.departureMinutes > b.departureMinutes ? a : b
      );
      const idx = availableDepartures.findIndex(d =>
        d.departureMinutes === best.departureMinutes && d.arrivalMinutes === best.arrivalMinutes
      );
      if (idx !== -1) {
        setSelectedDepartureIdx(idx);
      }
    }
    setShowDepartDropdown(false);
    setShowArriveDropdown(false);
  };

  const selectOrigin = (id: string) => {
    // Flip to skeleton synchronously — the calc effect runs post-paint, and
    // without this the "No route found" state flashes for a frame.
    if (destination && id !== destination) setIsCalculating(true);
    setSelectedDepartureIdx(null);
    setOrigin(id);
    setOriginSearch(getStationName(stations[id], language) || '');
    setShowOriginDropdown(false);
  };

  const selectDestination = (id: string) => {
    if (origin && id !== origin) setIsCalculating(true);
    setSelectedDepartureIdx(null);
    setDestination(id);
    setDestSearch(getStationName(stations[id], language) || '');
    setShowDestDropdown(false);
  };

  // Link through /api/share so chat apps get a rich preview; it redirects people into the app.
  const getJourneyShareUrl = (depMins: number, arrMins: number) =>
    `${window.location.origin}/api/share?orig=${encodeURIComponent(origin)}&dest=${encodeURIComponent(destination)}&depMins=${encodeURIComponent(depMins.toString())}&arrMins=${encodeURIComponent(arrMins.toString())}`;

  const getJourneyShareTimes = () => {
    const depMins = route?.departureMinutes ?? (route?.departureTime ? parseTimeToMinutes(route.departureTime) : 0);
    const arrMins = route?.arrivalMinutes ?? (route?.arrivalTime ? parseTimeToMinutes(route.arrivalTime) : depMins);
    const exitMins = getStationExitMinutes(arrMins);
    return {
      depMins,
      arrMins,
      exitMins,
      originName: getStationName(stations[origin], language) || origin,
      destName: getStationName(stations[destination], language) || destination,
      dep12h: formatMinutes12h(depMins),
      arr12h: formatMinutes12h(arrMins),
      exit12h: formatMinutes12h(exitMins),
    };
  };

  const formatShareTemplate = (template: string) => {
    const info = getJourneyShareTimes();
    return template
      .replace(/\{origin\}/g, info.originName)
      .replace(/\{destination\}/g, info.destName)
      .replace(/\{time\}/g, info.dep12h)
      .replace(/\{arrTime\}/g, info.arr12h)
      .replace(/\{exitTime\}/g, info.exit12h);
  };

  const handleShareRide = async () => {
    if (!route || !route.departureTime) return;

    const { depMins, arrMins } = getJourneyShareTimes();
    const shareUrl = getJourneyShareUrl(depMins, arrMins);

    // Native share sheet first (WhatsApp, Telegram, SMS…); copy the link only where it isn't available.
    if (canNativeShare) {
      try {
        await navigator.share({
          title: formatShareTemplate(t('share.journeyTitle', language)),
          text: formatShareTemplate(t('share.journeyText', language)),
          url: shareUrl,
        });
        trackShareClick(internalIsCoordinating ? 'coordinate_share' : 'native_share', origin, destination);
        return;
      } catch (err) {
        if ((err as DOMException)?.name === 'AbortError') return; // User closed the sheet
        // Any other failure: fall back to copying the link below
      }
    }

    try {
      let copied = false;
      if (navigator.clipboard && window.isSecureContext) {
        try {
          await navigator.clipboard.writeText(shareUrl);
          copied = true;
        } catch {
          // fallback below
        }
      }

      if (!copied) {
        const textArea = document.createElement("textarea");
        textArea.value = shareUrl;
        textArea.style.position = "fixed";
        textArea.style.opacity = "0";
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        try {
          document.execCommand('copy');
          copied = true;
        } catch (e) {
          console.error('Fallback copy failed', e);
        }
        document.body.removeChild(textArea);
      }

      if (copied) {
        trackShareClick(internalIsCoordinating ? 'coordinate_share' : 'copy_link', origin, destination);
        setIsCopied(true);
        toast.success(t('dialog.copied', language));
        setTimeout(() => setIsCopied(false), 2000);
      } else {
        toast.error(t('common.copyFailed', language));
      }
    } catch (err) {
      console.error('Failed to copy link', err);
    }
  };

  const handleWhatsAppShare = () => {
    if (!route || !route.departureTime) return;
    const { depMins, arrMins } = getJourneyShareTimes();
    trackShareClick('whatsapp', origin, destination);
    const text = `${formatShareTemplate(t('share.journeyText', language))}\n${getJourneyShareUrl(depMins, arrMins)}`;
    window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  };

  const getLineColor = (line?: keyof typeof LINE_COLORS) => {
    return line ? LINE_COLORS[line] : '#6B7280';
  };

  const renderStepIcon = (step: RouteStep, index: number, total: number) => {
    const isFirst = index === 0;
    const isLast = index === total - 1;

    if (step.type === 'board' || isFirst) {
      return <CircleDot className="w-5 h-5" style={{ color: getLineColor(step.line) }} />;
    }
    if (step.type === 'alight' || isLast) {
      return <MapPin className="w-5 h-5 text-red-500" />;
    }
    if (step.type === 'interchange') {
      return <ArrowDownUp className="w-5 h-5 text-amber-500" />;
    }
    if (step.type === 'bus') {
      return <Bus className="w-5 h-5 text-emerald-500" />;
    }
    return <Circle className="w-4 h-4" style={{ color: getLineColor(step.line) }} />;
  };

  const renderStep = (step: RouteStep, index: number, steps: RouteStep[]) => {
    const isSharedLegStart = Boolean(
      internalIsCoordinating &&
      overlapInfo &&
      step.trainId &&
      overlapInfo.sharedTrainIds.includes(step.trainId)
    );

    switch (step.type) {
      case 'board':
        return (
          <div className="flex items-start gap-3">
            <div className="flex flex-col items-center">
              {renderStepIcon(step, index, steps.length)}
              <div
                className="w-1 h-12 mt-1 rounded-full"
                style={{ backgroundColor: getLineColor(step.line) }}
              />
            </div>
            <div className="flex-1 pb-4">
              <p className="font-semibold">{getStationName(step.station, language)}</p>
              <div className="flex items-center gap-2 flex-wrap">
                <p className="text-sm text-muted-foreground">
                  {t('route.board', language)}{' '}
                  <span
                    className="font-medium px-1.5 py-0.5 rounded text-white text-xs"
                    style={{ backgroundColor: getLineColor(step.line) }}
                  >
                    {step.line?.toUpperCase()} {t('route.line', language)}
                  </span>
                </p>
                {isSharedLegStart && overlapInfo && (
                  <span className="text-[11px] bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 px-2 py-0.5 rounded-full font-semibold">
                    {t('friendsJourney.ridingWithFriend', language).replace('{count}', String(overlapInfo.count))}
                  </span>
                )}
                {step.station.id === 'gnlu' && (
                  <span className="text-[11px] bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300 px-2 py-0.5 rounded-full font-medium inline-flex items-center gap-1">
                    <Train className="w-3 h-3" />
                    {t('route.gnluShuttle', language)}
                  </span>
                )}
                {(step.station.id === 'koteshwar_road' || step.station.id === 'motera_stadium') && (
                  <span className="text-[11px] bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 px-2 py-0.5 rounded-full font-medium inline-flex items-center gap-1">
                    <ArrowLeftRight className="w-3 h-3" />
                    {t('route.platformTransfer', language)}
                  </span>
                )}
                {step.trainTime && (
                  <span className="text-xs bg-primary/10 text-primary px-2 py-0.5 rounded-full font-medium inline-flex items-center gap-1 tabular-nums">
                    <Clock className="w-3 h-3" />
                    {step.trainTime}
                  </span>
                )}
                {step.isDirect && (
                  <span className="text-xs bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 px-2 py-0.5 rounded-full font-medium inline-flex items-center gap-1">
                    <Check className="w-3 h-3" />
                    {t('route.directMetro', language)}
                  </span>
                )}
              </div>
              {step.direction && (
                <p className="text-xs text-muted-foreground mt-1">{step.direction}</p>
              )}
            </div>
          </div>
        );

      case 'travel':
        return (
          <div className="flex items-start gap-3">
            <div className="flex flex-col items-center">
              <div
                className="w-1 flex-1 rounded-full"
                style={{ backgroundColor: getLineColor(step.line) }}
              />
            </div>
            <div className="flex-1 py-2">
              {showDetails && step.stations && step.stations.length > 0 && (
                <div className="space-y-1.5 mb-2">
                  {step.stations.map((s, i) => (
                    <div key={i} className="flex items-center gap-2 text-sm text-muted-foreground">
                      <Circle className="w-2 h-2" style={{ color: getLineColor(step.line) }} />
                      <span>{getStationName(s, language)}</span>
                    </div>
                  ))}
                </div>
              )}
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Train className="w-3 h-3" />
                <span>{step.stationCount} {t(step.stationCount === 1 ? 'route.station' : 'route.stations', language)}</span>
                <span>•</span>
                <span>~{Math.round((step.stationCount || 1) * 2.5)} min</span>
              </div>
            </div>
          </div>
        );

      case 'interchange':
        return (
          <div className="flex items-start gap-3">
            <div className="flex flex-col items-center">
              {renderStepIcon(step, index, steps.length)}
              <div
                className="w-1 h-12 mt-1 rounded-full"
                style={{ backgroundColor: getLineColor(step.line) }}
              />
            </div>
            <div className="flex-1 pb-4">
              <p className="font-semibold">{getStationName(step.station, language)}</p>
              <div className="flex items-center gap-2 flex-wrap">
                <p className="text-sm text-amber-600 dark:text-amber-400 font-medium inline-flex items-center gap-1.5 flex-wrap">
                  <ArrowLeftRight className="w-3.5 h-3.5 flex-shrink-0" />
                  <span>{t('route.changeTo', language)}</span>
                  <span
                    className="px-1.5 py-0.5 rounded text-white text-xs"
                    style={{ backgroundColor: getLineColor(step.line) }}
                  >
                    {step.line?.toUpperCase()} {t('route.line', language)}
                  </span>
                </p>
                {isSharedLegStart && overlapInfo && (
                  <span className="text-[11px] bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 px-2 py-0.5 rounded-full font-semibold">
                    {t('friendsJourney.ridingWithFriend', language).replace('{count}', String(overlapInfo.count))}
                  </span>
                )}
                {internalIsCoordinating && overlapInfo && !overlapInfo.endsTogether && step.station.id === overlapInfo.lastSharedStationId && !isSharedLegStart && (
                  <span className="text-[11px] bg-muted text-muted-foreground px-2 py-0.5 rounded-full font-medium">
                    {t('friendsJourney.partWaysHere', language)}
                  </span>
                )}
                {step.station.id === 'gnlu' && (
                  <span className="text-[11px] bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300 px-2 py-0.5 rounded-full font-medium inline-flex items-center gap-1">
                    <Train className="w-3 h-3" />
                    {t('route.gnluShuttle', language)}
                  </span>
                )}
                {(step.station.id === 'koteshwar_road' || step.station.id === 'motera_stadium') && (
                  <span className="text-[11px] bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 px-2 py-0.5 rounded-full font-medium inline-flex items-center gap-1">
                    <ArrowLeftRight className="w-3 h-3" />
                    {t('route.platformTransfer', language)}
                  </span>
                )}
                {step.trainTime && (
                  <span className="text-xs bg-primary/10 text-primary px-2 py-0.5 rounded-full font-medium inline-flex items-center gap-1 tabular-nums">
                    <Clock className="w-3 h-3" />
                    {step.trainTime}
                  </span>
                )}
              </div>
              {step.arrivalTime && (
                <p className="text-xs text-muted-foreground mt-1">
                  {t('route.arriveAt', language)} {step.arrivalTime}
                </p>
              )}
              {step.direction && (
                <p className="text-xs text-muted-foreground mt-1">{step.direction}</p>
              )}
              {step.waitTime !== undefined && (
                <p className={cn(
                  "text-xs mt-1 flex items-center gap-1",
                  step.waitTime <= 3
                    ? "text-red-600 dark:text-red-400 font-semibold"
                    : step.waitTime > 15
                      ? "text-amber-600 dark:text-amber-400 font-medium"
                      : "text-muted-foreground"
                )}>
                  <Clock className="w-3 h-3" />
                  {step.waitTime} min {t('route.wait', language)}
                  {step.waitTime <= 3 && (
                    <span className="ml-1 bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300 px-1.5 py-0.5 rounded text-[10px] uppercase font-bold">
                      {t('route.hurry', language)}
                    </span>
                  )}
                </p>
              )}
            </div>
          </div>
        );

      case 'bus':
        return (
          <div className="flex items-start gap-3">
            <div className="flex flex-col items-center">
              <div className="w-8 h-8 rounded-full bg-emerald-500 flex items-center justify-center">
                <Bus className="w-4 h-4 text-white" />
              </div>
              <div className="w-1 h-12 mt-1 rounded-full bg-emerald-500" style={{ backgroundImage: 'repeating-linear-gradient(0deg, transparent, transparent 4px, hsl(var(--background)) 4px, hsl(var(--background)) 8px)' }} />
            </div>
            <div className="flex-1 pb-4">
              <p className="font-semibold">{getStationName(step.station, language)}</p>
              <div className="bg-emerald-50 dark:bg-emerald-900/30 border border-emerald-200 dark:border-emerald-800 rounded-lg p-3 mt-2">
                <p className="text-sm text-emerald-700 dark:text-emerald-400 font-medium">
                  🚌 {t('route.takeBus', language)} {step.busDestination}
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  {t('route.busDesc', language)}
                </p>
                <p className="text-xs text-emerald-600 dark:text-emerald-400 mt-1">
                  ~{step.busDestination === 'PDEU' || step.busDestination === 'PDPU' ? '8' : '15'} min • {t('route.fasterThanMetro', language)}
                </p>
              </div>
            </div>
          </div>
        );

      case 'alight':
        return (
          <div className="flex items-start gap-3">
            <div className="flex flex-col items-center">
              {renderStepIcon(step, index, steps.length)}
            </div>
            <div className="flex-1">
              <p className="font-semibold">{getStationName(step.station, language)}</p>
              <p className="text-sm text-green-600 dark:text-green-400 font-medium">
                🎯 {t('route.exitHere', language)}
              </p>
              {internalIsCoordinating && overlapInfo?.endsTogether && (
                <p className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold mt-0.5">
                  {t('friendsJourney.arriveTogether', language)}
                </p>
              )}
              {step.arrivalTime && (
                <p className="text-xs text-muted-foreground mt-1">
                  {t('route.arriveAt', language)} {step.arrivalTime}
                </p>
              )}
            </div>
          </div>
        );

      default:
        return null;
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[2000] flex items-end sm:items-center justify-center">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/40 backdrop-blur-md"
        onClick={onClose}
      />

      {/* Panel */}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="route-planner-title"
        className="relative w-full max-w-md max-h-[90vh] glass-panel rounded-t-3xl sm:rounded-3xl shadow-[0_8px_30px_rgb(0,0,0,0.12)] overflow-hidden flex flex-col safe-p-bottom"
      >
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-border">
          <div className="flex items-center gap-2">
            <Route className="w-5 h-5 text-primary" />
            <h2 id="route-planner-title" className="font-semibold text-lg">
              {internalIsCoordinating ? t('route.coordinateFriend', language) : t('route.planJourney', language)}
            </h2>
          </div>
          <button
            onClick={onClose}
            aria-label={t('common.close', language)}
            className="p-1.5 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full hover:bg-muted transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Coordination Status */}
        {internalIsCoordinating && (
          <div className="bg-primary/5 border-b border-border flex flex-col">
            <div className="px-4 py-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className={cn(
                  "w-2 h-2 rounded-full flex-shrink-0",
                  overlapInfo ? "bg-emerald-500" : "bg-amber-500"
                )} />
                <span className="text-[11px] font-bold text-primary truncate">
                  {t('route.syncing', language)}
                </span>
              </div>
              <div className="flex items-center gap-1.5 flex-shrink-0">
                {onOpenFriendsViewer && (
                  <button
                    type="button"
                    onClick={onOpenFriendsViewer}
                    className="text-[11px] font-semibold text-foreground hover:bg-muted px-2 py-1 rounded-lg border border-border/70 transition-colors whitespace-nowrap"
                  >
                    ← {t('friendsJourney.backToFriend', language)}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setInternalIsCoordinating(false);
                    setSelectedDepartureIdx(null);
                  }}
                  className="text-[11px] font-semibold text-primary hover:bg-primary/10 px-2 py-1 rounded-lg transition-colors whitespace-nowrap"
                >
                  {t('route.exitSync', language)}
                </button>
              </div>
            </div>

            {(!origin || !destination) ? (
              <div className="px-4 pb-3">
                <div className="bg-background/70 rounded-xl p-3 border border-border/70 flex items-center gap-2.5">
                  <Info className="w-4 h-4 text-primary flex-shrink-0" />
                  <p className="text-xs text-muted-foreground leading-snug">
                    {t('route.selectOriginForSync', language)}
                  </p>
                </div>
              </div>
            ) : origin === destination ? null : overlapInfo ? (
              <div className="px-4 pb-3 space-y-2">
                <div className="bg-background/80 rounded-xl p-3 border border-emerald-500/30 shadow-xs flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-emerald-500/15 flex items-center justify-center flex-shrink-0">
                      <Train className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-foreground truncate">
                        {(overlapInfo.isSameOriginAsMeetup
                          ? t('friendsJourney.boardTogetherAt', language)
                          : t('friendsJourney.meetAt', language)
                        ).replace('{station}', overlapInfo.first)}
                      </p>
                      <p className="text-[11px] text-muted-foreground leading-snug">
                        {t('friendsJourney.rideTogetherStops', language).replace('{count}', String(overlapInfo.count))} · {overlapInfo.first} → {overlapInfo.last}
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] font-bold bg-emerald-600 text-white px-2 py-0.5 rounded-md uppercase flex-shrink-0">
                    {t('route.synced', language)}
                  </span>
                </div>

                {route?.departureTime && (
                  <div className="bg-background/60 rounded-xl px-3 py-2 border border-border/60 flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <Clock className="w-3.5 h-3.5 text-primary flex-shrink-0" />
                      <div className="min-w-0">
                        <p className="font-semibold text-foreground truncate tabular-nums">
                          {t('route.departAt', language)} {getStationName(stations[route.origin.id], language)} · {route.departureTime}
                          {overlapInfo.departsInMins !== undefined && (
                            <span className="ml-1.5 text-primary font-bold">
                              ({t('friendsJourney.inMins', language).replace('{mins}', String(overlapInfo.departsInMins))})
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] text-muted-foreground truncate tabular-nums">
                          {overlapInfo.isSameOriginAsMeetup
                            ? t('route.boardTogetherHint', language)
                            : overlapInfo.userArriveAtMeetupTime && overlapInfo.sharedDepartureTime
                              ? `${overlapInfo.userArriveAtMeetupTime} → ${overlapInfo.sharedDepartureTime}${overlapInfo.meetupWaitMinutes !== undefined ? ` (${t('friendsJourney.transferBuffer', language).replace('{mins}', String(overlapInfo.meetupWaitMinutes))})` : ''}`
                              : t('route.reachInterchangeOnTime', language)}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleShareRide}
                      className="text-[11px] font-semibold text-primary hover:bg-primary/10 px-2.5 py-1.5 rounded-lg flex items-center gap-1 flex-shrink-0 transition-colors"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">{t('friendsJourney.shareMeetup', language)}</span>
                    </button>
                  </div>
                )}
              </div>
            ) : !isCalculating ? (
              <div className="px-4 pb-3">
                <div className="bg-amber-500/10 rounded-xl p-3 border border-amber-500/25 space-y-1.5">
                  <div className="flex items-start gap-2">
                    <Info className="w-4 h-4 text-amber-600 dark:text-amber-400 mt-0.5 flex-shrink-0" />
                    <p className="text-xs text-foreground font-medium leading-snug">
                      {coordinationStatus === 'friend_completed'
                        ? t('friendsJourney.journeyEnded', language)
                        : t('friendsJourney.noSharedTrain', language)}
                    </p>
                  </div>
                  {(friendArrivalTime || route?.arrivalTime) && (
                    <div className="flex items-center gap-3 text-[11px] text-muted-foreground pl-6 tabular-nums flex-wrap">
                      {friendArrivalTime && (
                        <span>{t('friendsJourney.friendArrivesAt', language).replace('{time}', friendArrivalTime)}</span>
                      )}
                      {route?.arrivalTime && (
                        <span className="font-semibold text-foreground">{t('friendsJourney.youArriveAt', language).replace('{time}', route.arrivalTime)}</span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ) : null}
          </div>
        )}

        {/* Station Selection */}
        <div className="p-4 space-y-3">
          {/* Origin */}
          <div className="relative">
            <div className="flex items-center gap-2 p-3 bg-muted/50 rounded-lg border border-border focus-within:border-primary transition-colors">
              <CircleDot className="w-4 h-4 text-green-500 flex-shrink-0" />
              <input
                type="text"
                placeholder={t('common.from', language)}
                value={originSearch}
                onChange={(e) => {
                  setOriginSearch(e.target.value);
                  setShowOriginDropdown(true);
                }}
                onFocus={() => setShowOriginDropdown(true)}
                className="flex-1 bg-transparent outline-none text-sm"
              />
              {originSearch && (
                <button
                  type="button"
                  onClick={() => {
                    setOrigin('');
                    setOriginSearch('');
                    setShowOriginDropdown(true);
                  }}
                  className="p-1 min-w-[28px] min-h-[28px] flex items-center justify-center rounded-full hover:bg-muted/80 text-muted-foreground hover:text-foreground transition-colors"
                  aria-label="Clear origin"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            {showOriginDropdown && (
              <StationDropdown
                isSearching={isOriginSearching}
                filteredStations={filteredOriginStations}
                organizedStations={organizedStations}
                selectedStationId={origin}
                onSelectStation={selectOrigin}
                language={language}
              />
            )}
            {nearestStation && origin !== nearestStation.id && (
              <button
                type="button"
                onClick={() => selectOrigin(nearestStation.id)}
                className="mt-1.5 flex items-center gap-1.5 text-xs text-primary font-medium hover:underline bg-primary/10 hover:bg-primary/15 px-2.5 py-1.5 rounded-lg border border-primary/20 transition-all min-h-[36px]"
              >
                <Locate className="w-3.5 h-3.5 text-primary flex-shrink-0" />
                <span>{t('route.useNearest', language)}: <span className="font-bold">{getStationName(nearestStation, language)}</span></span>
              </button>
            )}
          </div>

          {/* Swap button */}
          <div className="flex justify-center">
            <button
              onClick={swapStations}
              aria-label="Swap origin and destination"
              className="p-2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full hover:bg-muted transition-colors"
              disabled={!origin && !destination}
            >
              <ArrowDownUp className={cn("w-4 h-4 text-muted-foreground transition-transform duration-300", isSwapped && "rotate-180")} />
            </button>
          </div>

          {/* Destination */}
          <div className="relative">
            <div className="flex items-center gap-2 p-3 bg-muted/50 rounded-lg border border-border focus-within:border-primary transition-colors">
              <MapPin className="w-4 h-4 text-red-500 flex-shrink-0" />
              <input
                type="text"
                placeholder={t('common.to', language)}
                value={destSearch}
                onChange={(e) => {
                  setDestSearch(e.target.value);
                  setShowDestDropdown(true);
                }}
                onFocus={() => setShowDestDropdown(true)}
                className="flex-1 bg-transparent outline-none text-sm"
              />
              {destSearch && (
                <button
                  type="button"
                  onClick={() => {
                    setDestination('');
                    setDestSearch('');
                    setShowDestDropdown(true);
                  }}
                  className="p-1 min-w-[28px] min-h-[28px] flex items-center justify-center rounded-full hover:bg-muted/80 text-muted-foreground hover:text-foreground transition-colors"
                  aria-label="Clear destination"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            {showDestDropdown && (
              <StationDropdown
                isSearching={isDestSearching}
                filteredStations={filteredDestStations}
                organizedStations={organizedStations}
                selectedStationId={destination}
                onSelectStation={selectDestination}
                language={language}
              />
            )}
          </div>

          {/* Quick Hub Station Chips */}
          {(!origin || !destination) && (
            <div className="pt-1">
              <p className="text-[11px] font-semibold text-muted-foreground mb-1.5">
                {t('route.quickHubs', language)}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: 'kalupur' },
                  { id: 'old_high_court' },
                  { id: 'thaltej' },
                  { id: 'apmc' },
                  { id: 'infocity' },
                  { id: 'gift_city' },
                ].map(hub => {
                  const st = stations[hub.id];
                  if (!st) return null;
                  const isSelected = origin === hub.id || destination === hub.id;
                  if (isSelected) return null;
                  return (
                    <button
                      key={hub.id}
                      type="button"
                      onClick={() => {
                        if (!origin) {
                          selectOrigin(hub.id);
                        } else if (!destination && destination !== hub.id) {
                          selectDestination(hub.id);
                        }
                      }}
                      className="text-xs bg-muted/60 hover:bg-muted border border-border/80 text-foreground px-2.5 py-1.5 rounded-lg transition-all flex items-center gap-1.5 hover:border-primary/50 min-h-[36px]"
                    >
                      <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: LINE_COLORS[st.lines[0]] }} />
                      <span className="font-medium">{getStationName(st, language)}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Travel Day & Service Schedule Selector */}
          <div className="pt-2 border-t border-border/50">
            {internalIsCoordinating ? (
              <div className="flex items-center justify-between text-xs text-muted-foreground px-1 py-1">
                <div className="flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-primary" />
                  <span>{t('route.syncedToLiveRide', language)}</span>
                </div>
                <span className="font-medium text-foreground">
                  {friendOrigin && friendDestination && stations[friendOrigin] && stations[friendDestination]
                    ? `${getStationName(stations[friendOrigin], language)} → ${getStationName(stations[friendDestination], language)}`
                    : scheduleIndicatorText}
                </span>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-1.5 flex-wrap">
              <div className="flex items-center gap-1.5 bg-muted/50 p-1 rounded-xl border border-border/60">
                <button
                  type="button"
                  onClick={() => { setSelectedDay('today'); setSelectedDepartureIdx(null); }}
                  className={cn(
                    "px-2.5 py-1 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 min-h-[32px]",
                    selectedDay === 'today'
                      ? "bg-background text-foreground shadow-xs border border-border/60"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <Calendar className="w-3.5 h-3.5 text-primary" />
                  <span>{t('route.today', language)}</span>
                  <span className={cn(
                    "text-[10px] px-1 py-0.5 rounded font-medium",
                    selectedDay === 'today' ? "bg-primary/10 text-primary" : "text-muted-foreground"
                  )}>
                    {todayDayShort}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => { setSelectedDay('tomorrow'); setSelectedDepartureIdx(null); }}
                  className={cn(
                    "px-2.5 py-1 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 min-h-[32px]",
                    selectedDay === 'tomorrow'
                      ? "bg-background text-foreground shadow-xs border border-border/60"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <span>{t('route.tomorrow', language)}</span>
                  <span className={cn(
                    "text-[10px] px-1 py-0.5 rounded font-medium",
                    selectedDay === 'tomorrow' ? "bg-primary/10 text-primary" : "text-muted-foreground"
                  )}>
                    {tomorrowDayShort}
                  </span>
                </button>

                {/* Custom Schedule Dropdown */}
                <div className="relative" ref={scheduleDropdownRef}>
                  <button
                    type="button"
                    onClick={() => setShowScheduleDropdown(!showScheduleDropdown)}
                    className={cn(
                      "px-2.5 py-1 rounded-lg text-xs font-semibold transition-all flex items-center gap-1 min-h-[32px]",
                      ['mon-fri', 'saturday', 'sunday'].includes(selectedDay)
                        ? "bg-background text-primary shadow-xs border border-primary/30"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <span>{customScheduleLabel}</span>
                    <ChevronDown className="w-3 h-3 ml-0.5 opacity-70" />
                  </button>

                  {showScheduleDropdown && (
                    <div className="absolute right-0 top-full mt-1.5 w-60 bg-background/95 backdrop-blur-md rounded-2xl border border-border shadow-2xl p-1 z-30">
                      <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground border-b border-border/50">
                        {t('route.serviceSchedules', language)}
                      </div>
                      
                      <button
                        onClick={() => { setSelectedDay('mon-fri'); setSelectedDepartureIdx(null); setShowScheduleDropdown(false); }}
                        className={cn(
                          "w-full px-3 py-2 text-left text-xs rounded-xl flex items-center justify-between transition-colors",
                          selectedDay === 'mon-fri' ? "bg-primary/10 text-primary font-bold" : "hover:bg-muted text-foreground"
                        )}
                      >
                        <div>
                          <p className="font-semibold">{t('route.weekday', language)}</p>
                          <p className="text-[10px] text-muted-foreground">{t('route.weekdayDesc', language)}</p>
                        </div>
                        {selectedDay === 'mon-fri' && <Check className="w-3.5 h-3.5 text-primary" />}
                      </button>

                      <button
                        onClick={() => { setSelectedDay('saturday'); setSelectedDepartureIdx(null); setShowScheduleDropdown(false); }}
                        className={cn(
                          "w-full px-3 py-2 text-left text-xs rounded-xl flex items-center justify-between transition-colors",
                          selectedDay === 'saturday' ? "bg-primary/10 text-primary font-bold" : "hover:bg-muted text-foreground"
                        )}
                      >
                        <div>
                          <p className="font-semibold">{t('route.saturday', language)}</p>
                          <p className="text-[10px] text-muted-foreground">{t('route.saturdayDesc', language)}</p>
                        </div>
                        {selectedDay === 'saturday' && <Check className="w-3.5 h-3.5 text-primary" />}
                      </button>

                      <button
                        onClick={() => { setSelectedDay('sunday'); setSelectedDepartureIdx(null); setShowScheduleDropdown(false); }}
                        className={cn(
                          "w-full px-3 py-2 text-left text-xs rounded-xl flex items-center justify-between transition-colors",
                          selectedDay === 'sunday' ? "bg-primary/10 text-primary font-bold" : "hover:bg-muted text-foreground"
                        )}
                      >
                        <div>
                          <p className="font-semibold">{t('route.sunday', language)}</p>
                          <p className="text-[10px] text-muted-foreground">{t('route.sundayDesc', language)}</p>
                        </div>
                        {selectedDay === 'sunday' && <Check className="w-3.5 h-3.5 text-primary" />}
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Active Service Badge */}
              <div className="flex items-center text-[11px] text-muted-foreground px-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 mr-1.5" />
                <span>{scheduleIndicatorText}</span>
              </div>
            </div>
            )}
          </div>
        </div>

        {/* Route Result Loading Skeleton */}
        {isCalculating && (
          <div className="flex-1 overflow-y-auto border-t border-border p-6 space-y-8 animate-in fade-in duration-300">
            <div className="flex items-center gap-4 justify-between">
              <div className="w-1/3 h-8 bg-muted animate-pulse rounded-lg"></div>
              <div className="w-6 h-6 bg-muted animate-pulse rounded-full"></div>
              <div className="w-1/3 h-8 bg-muted animate-pulse rounded-lg"></div>
            </div>
            
            <div>
              <div className="w-32 h-4 bg-muted animate-pulse rounded-full mb-3"></div>
              <div className="flex gap-3 overflow-hidden">
                <div className="w-20 h-24 bg-muted animate-pulse rounded-2xl flex-shrink-0"></div>
                <div className="w-20 h-24 bg-muted animate-pulse rounded-2xl flex-shrink-0"></div>
                <div className="w-20 h-24 bg-muted animate-pulse rounded-2xl flex-shrink-0"></div>
                <div className="w-20 h-24 bg-muted animate-pulse rounded-2xl flex-shrink-0"></div>
              </div>
            </div>

            <div className="space-y-4">
              <div className="w-24 h-4 bg-muted animate-pulse rounded-full mb-2"></div>
              <div className="w-full h-16 bg-muted animate-pulse rounded-2xl"></div>
              <div className="w-full h-16 bg-muted animate-pulse rounded-2xl"></div>
              <div className="w-full h-16 bg-muted animate-pulse rounded-2xl"></div>
            </div>
          </div>
        )}

        {/* Route Result */}
        {!isCalculating && route && (
          <div className="flex-1 overflow-y-auto border-t border-border">
            {/* Summary */}
            <div className="p-4 bg-muted/30">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-medium">{getStationName(route.origin, language)}</span>
                  <ArrowRight className="w-4 h-4 text-muted-foreground" />
                  <span className="text-sm font-medium">{getStationName(route.destination, language)}</span>
                  {route.isDirect ? (
                    <span className="text-xs bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 px-2 py-0.5 rounded-full font-medium inline-flex items-center gap-1">
                      <Check className="w-3 h-3" />
                      {t('route.directTrain', language)}
                    </span>
                  ) : route.interchangeCount > 0 ? (
                    <span className="text-xs bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 px-2 py-0.5 rounded-full font-medium inline-flex items-center gap-1">
                      <ArrowLeftRight className="w-3 h-3" />
                      {t('route.platformTransfer', language)}
                    </span>
                  ) : null}
                  {route.hasBusSegment && (
                    <span className="text-xs bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400 px-2 py-0.5 rounded-full font-medium inline-flex items-center gap-1">
                      <Bus className="w-3 h-3" />
                      {t('route.includesBus', language)}
                    </span>
                  )}
                </div>
              </div>

              {/* Available Departures (Modern Chips) */}
              {route.departureTime && route.arrivalTime && availableDepartures.length > 0 && !internalIsCoordinating && (
                <div className="mb-4">
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{t('route.availableMetros', language)}</p>
                  </div>
                  <div className="flex overflow-x-auto gap-2 pb-2 scrollbar-hide">
                    {uniqueDepartureTimes.map((dep) => {
                      const isSelected = route.departureTime === dep.departureTime;
                      return (
                        <button
                          key={dep.departureTime}
                          ref={isSelected ? activeTrainRef : null}
                          onClick={() => handleSelectDeparture(dep.departureTime)}
                          className={cn(
                            "flex-shrink-0 flex flex-col items-center justify-center min-w-[88px] min-h-[44px] p-2.5 rounded-2xl border transition-colors",
                            isSelected 
                              ? "bg-primary text-primary-foreground border-primary shadow-sm" 
                              : "bg-background border-border hover:border-primary/50 hover:bg-muted/50"
                          )}
                        >
                          <span className="font-bold text-base leading-none mb-1 tabular-nums">{dep.departureTime}</span>
                          <span className={cn("text-[10px] font-medium mb-1.5 tabular-nums", isSelected ? "text-primary-foreground/90" : "text-muted-foreground")}>
                            {t('route.arrShort', language)} {dep.arrivalTime}
                          </span>
                          <div className={cn(
                            "text-[10px] font-semibold px-2 py-0.5 rounded-full", 
                            isSelected 
                              ? "bg-primary-foreground/20 text-primary-foreground" 
                              : dep.interchangeCount === 0 
                                ? "bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400" 
                                : "bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400"
                          )}>
                            {dep.interchangeCount === 0 
                              ? t('commute.direct', language) 
                              : `${dep.interchangeCount} ${t(dep.interchangeCount === 1 ? 'commute.change' : 'commute.changes', language)}`}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex items-center gap-3 text-sm flex-wrap tabular-nums">
                <div className="flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-primary" />
                  <span className="font-semibold">{route.totalTime} min</span>
                </div>

                <div className="flex items-center gap-1.5">
                  <Train className="w-4 h-4 text-primary" />
                  <span>{route.totalStations} {t(route.totalStations === 1 ? 'route.station' : 'route.stations', language)}</span>
                </div>
                {route.interchangeCount > 0 && (
                  <div className="flex items-center gap-1.5">
                    <ArrowDownUp className="w-4 h-4 text-amber-500" />
                    <span>{route.interchangeCount} {t(route.interchangeCount === 1 ? 'commute.change' : 'commute.changes', language)}</span>
                  </div>
                )}
                {route.hasBusSegment && (
                  <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                    <Bus className="w-4 h-4" />
                    <span>{t('route.plusBus', language)}</span>
                  </div>
                )}
                {route.routeConfidence && (
                  <span
                    className={cn(
                      'text-[11px] font-semibold px-2 py-0.5 rounded-full',
                      route.routeConfidence === 'timetable'
                        ? 'bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400'
                        : route.routeConfidence === 'mixed'
                          ? 'bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400'
                          : 'bg-rose-100 dark:bg-rose-900/30 text-rose-700 dark:text-rose-400'
                    )}
                  >
                    {route.routeConfidence === 'timetable'
                      ? t('route.confTimetable', language)
                      : route.routeConfidence === 'mixed'
                        ? t('route.confMixed', language)
                        : t('common.estimated', language)
                    }
                  </span>
                )}
                <div className="flex items-center gap-1.5 text-primary font-bold sm:border-l sm:border-border sm:pl-3 ml-auto">
                  <span className="text-sm flex items-center gap-1">
                    ₹{getDiscountedFare(route.fare)}
                    {hasMetroCard && (
                      <span className="text-[10px] bg-green-500/15 text-green-600 dark:text-green-400 px-1.5 py-0.5 rounded-md font-semibold">
                        {t('route.cardDiscount', language)}
                      </span>
                    )}
                  </span>
                </div>
              </div>

              <p className="text-xs text-muted-foreground mt-2.5 flex items-start gap-1.5 leading-relaxed">
                <Info className="w-3.5 h-3.5 mt-0.5 flex-shrink-0 text-muted-foreground" />
                <span>
                  {route.routeConfidence === 'timetable'
                    ? t('route.noteTimetable', language)
                    : route.routeConfidence === 'mixed'
                      ? t('route.noteMixed', language)
                      : t('route.noteEstimates', language)}
                </span>
              </p>

              {(getISTDate().getHours() >= 23 || getISTDate().getHours() < 6) && (
                <div className="mt-2.5 bg-amber-500/10 border border-amber-500/20 rounded-xl px-3 py-2 flex items-start gap-2 text-xs">
                  <Clock className="w-3.5 h-3.5 text-amber-500 mt-0.5 flex-shrink-0" />
                  <span className="text-amber-700 dark:text-amber-400">
                    <strong className="font-semibold">{t('route.outsideHours', language)}:</strong>{' '}
                    {t('route.outsideHoursDesc', language)}
                  </span>
                </div>
              )}

              {/* Share Buttons */}
              {route.steps[0].trainId && (
                <div className="mt-3 flex items-center justify-end gap-2">
                  <button
                    onClick={handleWhatsAppShare}
                    className="flex items-center gap-1.5 text-xs font-semibold text-white bg-[#25D366] hover:bg-[#20ba59] px-2.5 py-1.5 rounded-lg transition-colors shadow-xs"
                  >
                    <svg className="w-3.5 h-3.5 fill-current" viewBox="0 0 24 24">
                      <path d="M12.031 6.172c-3.181 0-5.767 2.586-5.768 5.766-.001 1.298.38 2.27 1.019 3.287l-.711 2.598 2.669-.699c.969.586 1.761.88 2.79.88 3.182 0 5.768-2.587 5.768-5.766.001-3.187-2.575-5.766-5.767-5.766zm9.969 5.766c0 5.517-4.483 10-10 10-1.812 0-3.513-.485-4.981-1.328l-5.019 1.39 1.416-4.891c-.961-1.536-1.516-3.344-1.516-5.171 0-5.517 4.483-10 10-10 5.517 0 10 4.483 10 10z"/>
                    </svg>
                    WhatsApp
                  </button>
                  <button
                    onClick={handleShareRide}
                    className="flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/20 hover:bg-blue-100 dark:hover:bg-blue-900/30 px-2.5 py-1.5 rounded-lg transition-colors"
                  >
                    {isCopied ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        {t('dialog.copied', language)}
                      </>
                    ) : (
                      <>
                        <Share2 className="w-3.5 h-3.5" />
                        {canNativeShare ? t('common.share', language) : t('dialog.copyLink', language)}
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>

            {/* Toggle details */}
            <button
              onClick={() => setShowDetails(!showDetails)}
              className="w-full px-4 py-3 flex items-center justify-center gap-2 text-sm text-muted-foreground hover:bg-muted/50 transition-colors border-b border-border"
            >
              {showDetails ? (
                <>{t('route.hideStops', language)} <ChevronUp className="w-4 h-4" /></>
              ) : (
                <>{t('route.showStops', language)} <ChevronDown className="w-4 h-4" /></>
              )}
            </button>

            {/* Journey Steps */}
            <div className="p-4">
              {route.steps.map((step, index) => (
                <div key={index}>
                  {renderStep(step, index, route.steps)}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* No route state */}
        {origin && destination && origin !== destination && !isCalculating && !route && (
          <div className="p-8 text-center text-muted-foreground">
            <Route className="w-12 h-12 mx-auto mb-3 opacity-50" />
            <p>{t('route.noRouteFound', language)}</p>
          </div>
        )}

        {/* Same station state */}
        {origin && destination && origin === destination && !isCalculating && (
          <div className="p-8 text-center text-muted-foreground animate-in fade-in duration-200">
            <div className="w-12 h-12 mx-auto mb-3 rounded-full bg-amber-500/10 flex items-center justify-center text-amber-500">
              <ArrowDownUp className="w-6 h-6" />
            </div>
            <p className="font-semibold text-foreground mb-1">{t('route.sameStationError', language)}</p>
          </div>
        )}

        {/* Empty state */}
        {(!origin || !destination) && (
          <div className="p-8 text-center text-muted-foreground">
            <Train className="w-12 h-12 mx-auto mb-3 opacity-50" />
            <p>{t('route.selectStations', language)}</p>
          </div>
        )}
      </div>
    </div >
  );
});

export default RoutePlanner;
