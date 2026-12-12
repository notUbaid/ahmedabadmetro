import { getISTDate, minutesUntil } from '@/lib/utils';
import { X, MapPin, Clock, Train, Navigation, Locate, Loader2, Route, AlertTriangle, Users, ChevronUp, ChevronDown } from 'lucide-react';
import { toast } from 'sonner';
import { Station, LINE_COLORS } from '@/data/metroData';
import type * as TimetableModule from '@/data/timetable';
import { getCrowdLevel } from '@/lib/crowding';
import { useLanguage } from '@/contexts/LanguageContext';
import { t, getStationName } from '@/lib/i18n';
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { getBestUserLocation } from '@/lib/geolocation';
import { useCurrentTime } from '@/hooks/useCurrentTime';

interface BottomPanelProps {
  selectedStation: Station | null;
  nearestStation: Station | null;
  distance: number | null; // in meters (real walking distance)
  walkingTime: number | null; // in seconds (real walking time)
  onClose: () => void;
  isExpanded: boolean;
  onToggleExpand: () => void;
  onLocate: (lat: number, lng: number) => void;
  onPlanRoute?: (stationId: string) => void;
  onOpenRoutePlanner?: () => void;
  userLocation: [number, number] | null;
  searchedLocation?: [number, number] | null;
}

const formatDistance = (meters: number): string => {
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
};

const formatWalkingTime = (seconds: number): string => {
  const minutes = Math.round(seconds / 60);
  if (minutes < 1) return '< 1 min';
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
};

let cachedTimetableMod: typeof TimetableModule | null = null;
let timetableModPromise: Promise<typeof TimetableModule> | null = null;
const loadTimetableMod = () =>
  (timetableModPromise ??= import('@/data/timetable').then((m) => (cachedTimetableMod = m)));

export const BottomPanel = React.memo(({
  selectedStation,
  nearestStation,
  distance,
  walkingTime,
  onClose,
  isExpanded,
  onToggleExpand,
  onLocate,
  onPlanRoute,
  onOpenRoutePlanner,
  userLocation,
  searchedLocation,
}: BottomPanelProps) => {
  const [isLocating, setIsLocating] = useState(false);
  const currentTime = useCurrentTime();
  const { language } = useLanguage();

  const station = selectedStation || nearestStation;
  const [timetableVersion, setTimetableVersion] = useState(() => (cachedTimetableMod ? 1 : 0));

  useEffect(() => {
    if (!station || cachedTimetableMod) return;
    let active = true;
    void loadTimetableMod().then(() => {
      if (active) setTimetableVersion((v) => v + 1);
    });
    return () => {
      active = false;
    };
  }, [station]);

  // Service day window at this station — stable across the day, so no time dep.
  const serviceWindow = useMemo(
    () => (station && cachedTimetableMod ? cachedTimetableMod.getServiceWindow(station.id) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [station, timetableVersion]
  );

  // Compute upcoming metros & warnings synchronously via useMemo to eliminate 1-frame empty-to-filled CLS.
  const refreshBucket = Math.floor(currentTime.getTime() / 10000);
  const upcomingMetros = useMemo(
    () => (station && cachedTimetableMod ? cachedTimetableMod.getUpcomingTrains(station.id, 3, language) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [station, language, refreshBucket, timetableVersion]
  );
  const lastTrainWarnings = useMemo(
    () => (station && cachedTimetableMod ? cachedTimetableMod.getLastTrainWarnings(station.id, language) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [station, language, refreshBucket, timetableVersion]
  );

  // Calculate live "minutes away" based on current time
  const getLiveMinutesAway = (arrivalTime: string): number => {
    const [h, m] = arrivalTime.split(':').map(Number);
    const arrivalMinutes = h * 60 + m;
    const currentMinutes = currentTime.getHours() * 60 + currentTime.getMinutes();
    const minutesAway = minutesUntil(arrivalMinutes, currentMinutes);
    const secondsIntoMinute = currentTime.getSeconds();
    return Math.max(0, minutesAway - (secondsIntoMinute > 30 ? 1 : 0));
  };

  const formatMinutesAway = (mins: number) => {
    if (mins === 0) return t('panel.now', language);
    if (mins >= 60) {
      const h = Math.floor(mins / 60);
      const m = mins % 60;
      return m > 0 ? `${h}h ${m}m` : `${h}h`;
    }
    return `${mins}m`;
  };


  const locatingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Clean up any pending locate timeout on unmount
  useEffect(() => {
    return () => {
      if (locatingTimeoutRef.current) {
        clearTimeout(locatingTimeoutRef.current);
      }
    };
  }, []);

  const handleLocate = () => {
    if (!('geolocation' in navigator)) {
      toast.error(t('panel.geoUnsupported', language));
      return;
    }

    // If we already have a location from watchPosition, use it immediately with zero delay
    if (userLocation) {
      onLocate(userLocation[0], userLocation[1]);
      return;
    }

    if (isLocating) return; // Prevent duplicate clicks
    setIsLocating(true);

    if (locatingTimeoutRef.current) {
      clearTimeout(locatingTimeoutRef.current);
      locatingTimeoutRef.current = null;
    }

    // Global safety timer so spinner never gets stuck
    locatingTimeoutRef.current = setTimeout(() => {
      setIsLocating(false);
      locatingTimeoutRef.current = null;
    }, 28000);

    getBestUserLocation(
      (coords) => {
        if (locatingTimeoutRef.current) {
          clearTimeout(locatingTimeoutRef.current);
          locatingTimeoutRef.current = null;
        }
        setIsLocating(false);
        onLocate(coords.latitude, coords.longitude);
      },
      (error) => {
        if (locatingTimeoutRef.current) {
          clearTimeout(locatingTimeoutRef.current);
          locatingTimeoutRef.current = null;
        }
        setIsLocating(false);

        if (error.code === 'PERMISSION_DENIED') {
          toast.error(t('panel.locationDenied', language));
        } else if (error.code === 'POSITION_UNAVAILABLE') {
          toast.error(t('panel.locationUnavailable', language));
        } else if (error.code === 'TIMEOUT') {
          toast.error(t('panel.locationTimeout', language));
        } else {
          toast.error(t('panel.locationFailed', language));
        }
      }
    );
  };


  const touchStartYRef = useRef<number | null>(null);

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartYRef.current = e.touches[0].clientY;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartYRef.current === null) return;
    const touchEndY = e.changedTouches[0].clientY;
    const deltaY = touchEndY - touchStartYRef.current;
    touchStartYRef.current = null;

    if (Math.abs(deltaY) > 35) {
      if (deltaY < 0 && !isExpanded) {
        onToggleExpand();
      } else if (deltaY > 0 && isExpanded) {
        onToggleExpand();
      }
    }
  };

  return (
    <div className="fixed bottom-0 left-0 right-0 z-[1000] pointer-events-none">
      {/* Floating Locate Button - right side GPS control */}
      <button
        onClick={handleLocate}
        disabled={isLocating}
        className="absolute -top-16 right-4 p-3.5 glass-panel rounded-2xl shadow-xl shadow-black/5 hover:bg-background/70 transition-all hover-scale disabled:opacity-50 pointer-events-auto"
        aria-label={t('panel.locateMe', language)}
      >
        {isLocating ? (
          <Loader2 className="w-5 h-5 animate-spin text-primary" />
        ) : (
          <Locate className="w-5 h-5 text-primary" />
        )}
      </button>

      {/* Panel container */}
      <div className="glass-panel rounded-t-3xl shadow-[0_-8px_30px_rgb(0,0,0,0.12)] border-t pointer-events-auto safe-p-bottom transition-transform duration-300 ease-out will-change-transform transform-gpu">
        {/* Always visible header - clickable to expand/collapse and swipeable */}
        <div
          className="px-4 pt-3 pb-3 cursor-pointer active:bg-muted/30 transition-colors select-none"
          onClick={() => onToggleExpand()}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
        >
          {/* Visual drag handle pill */}
          <div className="w-10 h-1 rounded-full bg-muted-foreground/30 mx-auto mb-3" />

          {station ? (
            <>
              {/* Station header */}
              <div className="flex items-start justify-between mb-2">
                <div className="flex-1">
                  {!selectedStation && nearestStation && distance !== null && !isNaN(distance) && (
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-1">
                      <Navigation className="w-3 h-3" />
                      <span>{t('panel.nearestStation', language)}</span>
                    </div>
                  )}
                  <h2 className="text-lg font-semibold">{getStationName(station, language)}</h2>
                  {language === 'en' && station.nameGu && (
                    <p className="text-sm text-muted-foreground">{station.nameGu}</p>
                  )}
                  {language === 'gu' && (
                    <p className="text-sm text-muted-foreground">{station.name}</p>
                  )}
                  {language === 'hi' && (
                    <p className="text-sm text-muted-foreground">{station.name}</p>
                  )}
                </div>
                <div className="flex items-center gap-1 flex-shrink-0">
                  {selectedStation && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onClose();
                      }}
                      className="p-1.5 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full hover:bg-muted transition-colors"
                      aria-label={t('common.close', language)}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Line badges */}
              <div className="flex flex-wrap gap-1.5 mb-2">
                {station.lines.map(line => (
                  <span
                    key={line}
                    className="px-2.5 py-0.5 rounded-full text-xs font-semibold text-white shadow-xs capitalize tracking-wide"
                    style={{ backgroundColor: LINE_COLORS[line as keyof typeof LINE_COLORS] || '#0066CC' }}
                  >
                    {t(`route.${line}Line` as Parameters<typeof t>[0], language)}
                  </span>
                ))}
                {station.isInterchange && (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-muted/80 text-foreground border border-border/60">
                    {t('panel.interchange', language)}
                  </span>
                )}
              </div>

              {/* Distance info */}
              {!selectedStation && distance !== null && !isNaN(distance) && (
                distance > 30000 ? (
                  <div className="flex items-center gap-1.5 text-xs text-amber-600 dark:text-amber-400 font-medium">
                    <MapPin className="w-3.5 h-3.5 flex-shrink-0" />
                    <span>{t('panel.outsideServiceArea', language)} ({formatDistance(distance)})</span>
                  </div>
                ) : (
                  walkingTime !== null && !isNaN(walkingTime) && (
                    <div className="flex items-center gap-4">
                      <div className="flex items-center gap-1.5">
                        <MapPin className="w-4 h-4 text-primary" />
                        <span className="text-sm font-medium">{formatDistance(distance)}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Clock className="w-4 h-4 text-primary" />
                        <span className="text-sm">{formatWalkingTime(walkingTime)} {t('panel.walk', language)}</span>
                      </div>
                    </div>
                  )
                )
              )}

              {/* In-Card Primary Station Actions */}
              <div className="flex items-center gap-2.5 mt-2.5 mb-1">
                {selectedStation ? (
                  <>
                    {onPlanRoute && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onPlanRoute(selectedStation.id);
                        }}
                        className="flex-1 py-2.5 px-3.5 bg-primary text-primary-foreground font-semibold text-xs sm:text-sm rounded-xl shadow-md hover:opacity-90 active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer min-h-[40px]"
                      >
                        <Route className="w-4 h-4" />
                        <span>{t('panel.planRoute', language)}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const [lat, lng] = selectedStation.coordinates;
                        const travelMode = (distance !== null && distance > 30000) ? 'driving' : 'walking';
                        let url = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=${travelMode}`;
                        const originLocation = searchedLocation || userLocation;
                        if (originLocation) {
                          url += `&origin=${originLocation[0]},${originLocation[1]}`;
                        }
                        window.open(url, '_blank', 'noopener,noreferrer');
                      }}
                      className="flex-1 py-2.5 px-3.5 bg-muted border border-border text-foreground font-medium text-xs sm:text-sm rounded-xl hover:bg-muted/80 active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer min-h-[40px]"
                    >
                      <Navigation className="w-4 h-4 fill-current text-blue-500" />
                      <span>{t('panel.directions', language)}</span>
                    </button>
                  </>
                ) : nearestStation ? (
                  <>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const [lat, lng] = nearestStation.coordinates;
                        const travelMode = (distance !== null && distance > 30000) ? 'driving' : 'walking';
                        let url = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=${travelMode}`;
                        const originLocation = searchedLocation || userLocation;
                        if (originLocation) {
                          url += `&origin=${originLocation[0]},${originLocation[1]}`;
                        }
                        window.open(url, '_blank', 'noopener,noreferrer');
                      }}
                      className="flex-1 py-2.5 px-3.5 bg-blue-600 text-white font-semibold text-xs sm:text-sm rounded-xl shadow-md shadow-blue-600/25 hover:bg-blue-700 active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer min-h-[40px]"
                    >
                      <Navigation className="w-4 h-4 fill-current" />
                      <span>{t('panel.directions', language)}</span>
                    </button>
                    {onPlanRoute && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onPlanRoute(nearestStation.id);
                        }}
                        className="flex-1 py-2.5 px-3.5 bg-muted border border-border text-foreground font-medium text-xs sm:text-sm rounded-xl hover:bg-muted/80 active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer min-h-[40px]"
                      >
                        <Route className="w-4 h-4 text-primary" />
                        <span>{t('panel.planRoute', language)}</span>
                      </button>
                    )}
                  </>
                ) : null}
              </div>
            </>
          ) : (
            <div className="text-center py-2.5">
              <div className="w-11 h-11 rounded-2xl bg-primary/10 flex items-center justify-center mx-auto mb-2 text-primary">
                <Train className="w-6 h-6" />
              </div>
              <h2 className="text-base font-bold mb-0.5">{t('panel.welcome', language)}</h2>
              <p className="text-xs text-muted-foreground mb-3">{t('panel.tapStation', language)}</p>

              {/* Mobile Quick Action Pills */}
              <div className="flex items-center justify-center gap-2 flex-wrap">
                {onOpenRoutePlanner && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenRoutePlanner();
                    }}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-primary text-primary-foreground font-semibold text-xs shadow-md hover:opacity-90 active:scale-95 transition-all cursor-pointer min-h-[40px]"
                  >
                    <Route className="w-4 h-4" />
                    <span>{t('panel.quickPlan', language)}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleLocate();
                  }}
                  disabled={isLocating}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-muted border border-border text-foreground font-medium text-xs hover:bg-muted/80 active:scale-95 transition-all cursor-pointer min-h-[40px]"
                >
                  {isLocating ? (
                    <Loader2 className="w-4 h-4 animate-spin text-primary" />
                  ) : (
                    <Locate className="w-4 h-4 text-primary" />
                  )}
                  <span>{t('panel.quickNearest', language)}</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Collapsible content - Upcoming Metros */}
        {station && (
          <div className={`transition-all duration-300 ease-out overflow-hidden ${isExpanded ? 'max-h-[60vh]' : 'max-h-0'}`}>
            <div className="px-4 pb-4 overflow-y-auto">
              {/* Last Metro warnings */}
              {lastTrainWarnings.length > 0 && (
                <div className="mb-3 space-y-2">
                  {lastTrainWarnings.map((warning, i) => (
                    <div
                      key={`${warning.destination}-${warning.lastTrainTime}`}
                      className="flex items-center gap-2 p-2.5 bg-amber-500/15 border border-amber-500/30 rounded-lg"
                    >
                      <AlertTriangle className="w-4 h-4 text-amber-500 flex-shrink-0" />
                      <span className="text-sm text-amber-700 dark:text-amber-400">
                        <span className="font-medium">{t('panel.lastMetro', language)}</span> {t('panel.to', language)} {warning.destination} {t('panel.departsIn', language)}{' '}
                        <span className="font-semibold">{warning.minutesRemaining} {t('commute.min', language)}</span>
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* Upcoming Metros */}
              <div>
                <h3 className="text-sm font-semibold mb-2 flex items-center gap-1.5">
                  <Train className="w-4 h-4" />
                  {t('panel.upcomingMetros', language)}
                  {upcomingMetros.length > 0 && new Set(upcomingMetros.map(t => t.line)).size === 1 && (
                    <>
                      {upcomingMetros[0].minutesAway <= 60 && (
                        <span className="text-xs text-muted-foreground font-normal">
                          · {t('panel.every', language)} {cachedTimetableMod ? cachedTimetableMod.getCurrentHeadway(upcomingMetros[0].line).label : ''}
                        </span>
                      )}
                      <span className="ml-auto text-xs text-muted-foreground font-normal flex items-center">
                        {t('panel.live', language)}
                        <span className="inline-block w-1.5 h-1.5 bg-green-500 rounded-full ml-1 animate-pulse" />
                      </span>
                    </>
                  )}
                </h3>
                {upcomingMetros.length > 0 ? (
                  <div className="space-y-2">
                    {upcomingMetros.map((train) => {
                      const liveMinutes = getLiveMinutesAway(train.arrivalTime);
                      const crowd = getCrowdLevel(train.line, train.trainId || '', {
                        stationIndex: train.stationIndex,
                        totalStations: train.stationList.length,
                        stationList: train.stationList,
                      });
                      return (
                        <div
                          key={`${train.arrivalTime}-${train.destination}`}
                          className="flex items-center justify-between p-2.5 bg-muted/30 hover:bg-muted/45 rounded-xl transition-colors border border-border/40"
                        >
                          {/* Destination & Direction */}
                          <div className="flex items-center gap-2.5 flex-1 min-w-0 mr-2">
                            <div
                              className="w-2.5 h-8 rounded-full flex-shrink-0 shadow-xs"
                              style={{ backgroundColor: LINE_COLORS[train.line as keyof typeof LINE_COLORS] }}
                            />
                            <div className="min-w-0 flex flex-col justify-center">
                              <div className="text-sm font-semibold truncate leading-snug">
                                {train.remainingStations.length === 0 ? t('panel.terminatesHere', language) : train.destination}
                              </div>
                              <div className="text-xs text-muted-foreground truncate leading-tight">
                                {train.remainingStations.length === 0 ? t('panel.arrivalOnly', language) : train.direction}
                              </div>
                            </div>
                          </div>

                          {/* Crowd Level Badge - Fixed Center Column */}
                          <div className="w-[72px] sm:w-[80px] flex justify-center flex-shrink-0">
                            <div className={`flex items-center justify-center gap-1 w-full py-0.5 px-1.5 rounded-full text-[11px] font-medium ${crowd.level === 'low'
                              ? 'bg-green-500/10 text-green-600 dark:text-green-400 border border-green-500/20'
                              : crowd.level === 'moderate'
                                ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20'
                                : 'bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20'
                              }`}>
                              <Users className="w-3 h-3 flex-shrink-0" />
                              <span className="truncate">{crowd.label}</span>
                            </div>
                          </div>

                          {/* Time & Duration - Fixed Right Column */}
                          <div className="w-[60px] flex flex-col items-end justify-center flex-shrink-0 ml-2">
                            <div className="text-sm font-bold tabular-nums leading-tight tracking-tight">
                              {train.arrivalTime}
                            </div>
                            <div className={`text-[11px] font-medium tabular-nums px-1.5 py-0.5 rounded-md mt-0.5 text-center leading-none ${
                              liveMinutes === 0
                                ? 'bg-green-500/20 text-green-700 dark:text-green-300 font-semibold'
                                : liveMinutes <= 2
                                  ? 'bg-green-500/15 text-green-700 dark:text-green-300 font-semibold'
                                  : liveMinutes <= 5
                                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                    : 'bg-muted text-muted-foreground'
                            }`}>
                              {formatMinutesAway(liveMinutes)}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="text-sm text-muted-foreground text-center py-3 bg-muted/30 rounded-lg">
                    {(() => {
                      const nowMinutes = currentTime.getHours() * 60 + currentTime.getMinutes();
                      if (serviceWindow) {
                        const firstMin = Number(serviceWindow.first.slice(0, 2)) * 60 + Number(serviceWindow.first.slice(3));
                        const lastMin = Number(serviceWindow.last.slice(0, 2)) * 60 + Number(serviceWindow.last.slice(3));
                        if (nowMinutes < firstMin) {
                          return `${t('panel.firstMetro', language)} ${serviceWindow.first}`;
                        }
                        if (nowMinutes > lastMin) {
                          return `${t('panel.serviceEnded', language)} · ${t('panel.firstMetroTomorrow', language)} ${serviceWindow.first}`;
                        }
                        return `${t('panel.noUpcomingMetros', language)} · ${t('panel.lastMetro', language)} ${serviceWindow.last}`;
                      }
                      return t('panel.noUpcomingMetros', language);
                    })()}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
});

export default BottomPanel;
