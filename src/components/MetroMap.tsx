import { X, Route, Share2, ArrowRight, Train, Clock, MapPin, Check, Users } from 'lucide-react';
import React, { useEffect, useRef, useState, useCallback } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { stations, getStationById, LINE_COLORS, Station } from '@/data/metroData';

const escapeLeafletHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
import type { TrainPosition } from '@/data/timetable';
import { lineStations } from '@/data/segmentTimings';
import { findNearestByWalking, findClosestStations, getHaversineDistance, estimateWalkingTime } from '@/lib/walkingRoute';
import { LOCATION_REQUEST_EVENT, wasLocationRequested, hasLocationWorkedBefore, markLocationWorked } from '@/lib/geolocation';
import { addBaseTileLayer } from '@/lib/mapTiles';
import type { PlannedRoute } from '@/lib/routePlanner';
import { resolveSeoPathname, slugToLineKey, MetroLineKey } from '@/lib/seoRoutes';
import { getCrowdLevel } from '@/lib/crowding';
import { getCommuteSettings, shouldShowCommuteCard, markCommuteCardShown } from '@/lib/commuteStorage';
import { cn, formatMinutes12h, getStationExitMinutes, parseTimeToMinutes } from '@/lib/utils';
import SearchBar from './SearchBar';
import BottomPanel from './BottomPanel';
// Route planner UI is only needed once the user opens it: keep it out of the startup bundle.
const loadRoutePlanner = () => import('./RoutePlanner');
const RoutePlanner = React.lazy(loadRoutePlanner);
const FriendsJourneyViewer = React.lazy(() => import('./FriendsJourneyViewer').then(m => ({ default: m.FriendsJourneyViewer })));
const TransitGuideDrawer = React.lazy(() => import('./TransitGuideDrawer').then(m => ({ default: m.TransitGuideDrawer })));
import type { ActiveGuideTab } from './TransitGuideDrawer';
import SideMenu from './SideMenu';
const JoinRideDialog = React.lazy(() => import('./JoinRideDialog').then(m => ({ default: m.JoinRideDialog })));
const CommuteCard = React.lazy(() => import('./CommuteCard').then(m => ({ default: m.CommuteCard })));
const TrainDetailsDialog = React.lazy(() => import('./TrainDetailsDialog').then(m => ({ default: m.TrainDetailsDialog })));
const LiveTrainTrackingDialog = React.lazy(() => import('./LiveTrainTrackingDialog').then(m => ({ default: m.LiveTrainTrackingDialog })));
import { useLanguage } from '@/contexts/LanguageContext';
import { t, getStationName } from '@/lib/i18n';
import { track } from '@vercel/analytics';
import { trackAction, trackStationClick } from '@/lib/analytics';

const CENTER: [number, number] = [23.0700, 72.5900];
const DEFAULT_ZOOM = 12;

const getStationColor = (station: Station): string => {
  if (station.isInterchange) return '#FFFFFF';
  return LINE_COLORS[station.lines[0]];
};

const getStationBorderColor = (station: Station): string => {
  if (station.isInterchange) return '#1F2937';
  return LINE_COLORS[station.lines[0]];
};

const LINE_TRAIN_THEMES: Record<string, { lineColor: string; accentColor: string; badgeColor: string }> = {
  blue: {
    lineColor: '#2563EB',
    accentColor: '#93C5FD',
    badgeColor: '#1D4ED8',
  },
  red: {
    lineColor: '#DC2626',
    accentColor: '#FCA5A5',
    badgeColor: '#B91C1C',
  },
  green: {
    lineColor: '#EAB308',
    accentColor: '#FEF08A',
    badgeColor: '#A16207',
  },
  purple: {
    lineColor: '#9333EA',
    accentColor: '#D8B4FE',
    badgeColor: '#7E22CE',
  },
};

const DEFAULT_TRAIN_THEME = {
  lineColor: '#2563EB',
  accentColor: '#93C5FD',
  badgeColor: '#1D4ED8',
};

// Shared train artwork: one <symbol> per line in a single hidden sprite, so each train marker is a
// 2-node <use> instead of ~60 SVG nodes with its own gradient copies. The sprite SVG is sized 0x0
// rather than display:none, because gradients inside a display:none SVG don't render in Chrome.
const TRAIN_SPRITE_ID = 'ahm-train-sprite';
const trainSymbolId = (line: string) => `ahm-train-${LINE_TRAIN_THEMES[line] ? line : 'default'}`;

const buildTrainSymbol = (id: string, theme: { lineColor: string; accentColor: string; badgeColor: string }) => `
                <symbol id="${id}" viewBox="0 0 68 24" fill="none">
                  <g>
                    <!-- Car 3: Rear Driving Motor Car -->
                    <path d="M 6.5 4.5 L 21 4.5 L 21 16.5 L 6.5 16.5 C 5 16.5 4 15 4 13.5 L 4 7.5 C 4 6 5 4.5 6.5 4.5 Z" fill="url(#ahm-train-bodyGrad)" stroke="#0F172A" stroke-width="0.8" />
                    <rect x="5.5" y="4.5" width="15.5" height="2" fill="url(#ahm-train-roofGrad)" />
                    <!-- Windows & Door Posts -->
                    <rect x="7" y="7.5" width="13" height="4.5" rx="0.5" fill="#0F172A" />
                    <rect x="7.8" y="8" width="4.8" height="3.5" rx="0.4" fill="#334155" />
                    <rect x="14.2" y="8" width="4.8" height="3.5" rx="0.4" fill="#334155" />
                    <line x1="13.5" y1="7.5" x2="13.5" y2="16.5" stroke="#94A3B8" stroke-width="0.5" opacity="0.6" />
                    <!-- Livery Striping -->
                    <line x1="4.8" y1="13.2" x2="21" y2="13.2" stroke="${theme.lineColor}" stroke-width="1.6" />
                    <line x1="6.5" y1="6.5" x2="21" y2="6.5" stroke="${theme.accentColor}" stroke-width="0.6" />
                    <!-- Rear Red Marker Taillights -->
                    <circle cx="4.6" cy="7.8" r="0.85" fill="#EF4444" />
                    <circle cx="4.6" cy="13.2" r="0.85" fill="#EF4444" />

                    <!-- Coupler / Gangway Bellows 1 -->
                    <rect x="21" y="6" width="2.5" height="9" rx="0.3" fill="#0F172A" />
                    <line x1="22.2" y1="6" x2="22.2" y2="15" stroke="#334155" stroke-width="0.6" />

                    <!-- Car 2: Intermediate Motor Car (Pantograph + HVAC) -->
                    <rect x="23.5" y="4.5" width="18" height="12" rx="0.5" fill="url(#ahm-train-bodyGrad)" stroke="#0F172A" stroke-width="0.8" />
                    <rect x="23.5" y="4.5" width="18" height="2" fill="url(#ahm-train-roofGrad)" />
                    <!-- Rooftop HVAC Unit -->
                    <rect x="26.5" y="2.7" width="12" height="1.8" rx="0.4" fill="#475569" stroke="#334155" stroke-width="0.3" />
                    <line x1="28.5" y1="3.6" x2="36.5" y2="3.6" stroke="#94A3B8" stroke-width="0.5" stroke-dasharray="1.2,1" />
                    <!-- Pantograph Collector Arm -->
                    <line x1="31.5" y1="2.7" x2="33.5" y2="1.1" stroke="#64748B" stroke-width="0.75" />
                    <line x1="33.5" y1="1.1" x2="36.5" y2="1.1" stroke="#CBD5E1" stroke-width="0.8" />
                    <!-- Windows & Door Posts -->
                    <rect x="24.5" y="7.5" width="16" height="4.5" rx="0.5" fill="#0F172A" />
                    <rect x="25.2" y="8" width="4" height="3.5" rx="0.4" fill="#334155" />
                    <rect x="30.5" y="8" width="4" height="3.5" rx="0.4" fill="#334155" />
                    <rect x="35.8" y="8" width="4" height="3.5" rx="0.4" fill="#334155" />
                    <line x1="30" y1="7.5" x2="30" y2="16.5" stroke="#94A3B8" stroke-width="0.5" opacity="0.6" />
                    <line x1="35.3" y1="7.5" x2="35.3" y2="16.5" stroke="#94A3B8" stroke-width="0.5" opacity="0.6" />
                    <!-- Livery Striping -->
                    <line x1="23.5" y1="13.2" x2="41.5" y2="13.2" stroke="${theme.lineColor}" stroke-width="1.6" />
                    <line x1="23.5" y1="6.5" x2="41.5" y2="6.5" stroke="${theme.accentColor}" stroke-width="0.6" />

                    <!-- Coupler / Gangway Bellows 2 -->
                    <rect x="41.5" y="6" width="2.5" height="9" rx="0.3" fill="#0F172A" />
                    <line x1="42.7" y1="6" x2="42.7" y2="15" stroke="#334155" stroke-width="0.6" />

                    <!-- Car 1: Lead Driving Motor Car (Aerodynamic Bullet Cab) -->
                    <path d="M 44 4.5 L 54.5 4.5 Q 61.5 4.5 63.5 10.5 Q 61.5 16.5 54.5 16.5 L 44 16.5 Z" fill="url(#ahm-train-bodyGrad)" stroke="#0F172A" stroke-width="0.8" />
                    <path d="M 44 4.5 L 53.5 4.5 Q 57.5 4.5 59.5 6.5 L 44 6.5 Z" fill="url(#ahm-train-roofGrad)" />
                    <!-- Passenger Windows -->
                    <rect x="45" y="7.5" width="6.5" height="4.5" rx="0.5" fill="#0F172A" />
                    <rect x="45.6" y="8" width="5.2" height="3.5" rx="0.4" fill="#334155" />
                    <!-- Aerodynamic Windshield Mask & Glass -->
                    <path d="M 52.5 6.2 Q 59 6.8 61 10.5 Q 59 14.2 52.5 14.8 L 51.5 14.8 L 51.5 6.2 Z" fill="#0B132B" stroke="#0F172A" stroke-width="0.5" />
                    <path d="M 53 7.2 Q 57.5 7.8 59 10.5 L 57 10.5 Q 55.5 8.8 53 8 Z" fill="url(#ahm-train-glassGrad)" opacity="0.85" />
                    <!-- Destination Display Board -->
                    <path d="M 54.5 5.5 Q 58 5.7 59.5 6.8 L 58.5 7.1 Q 57 6.2 54.5 6 Z" fill="${theme.badgeColor}" />
                    <!-- Livery Striping along Nose Curve -->
                    <path d="M 44 13.2 L 53.5 13.2 Q 59 13.2 62 10.5" stroke="${theme.lineColor}" stroke-width="1.6" fill="none" />
                    <path d="M 44 6.5 L 53.5 6.5 Q 57 6.5 58.5 7.5" stroke="${theme.accentColor}" stroke-width="0.6" fill="none" />
                    <!-- High-Intensity Xenon LED Headlights with White Cores -->
                    <circle cx="61.8" cy="8.6" r="1.15" fill="#FEF08A" />
                    <circle cx="61.8" cy="12.4" r="1.15" fill="#FEF08A" />
                    <circle cx="61.8" cy="8.6" r="0.55" fill="#FFFFFF" />
                    <circle cx="61.8" cy="12.4" r="0.55" fill="#FFFFFF" />

                    <!-- Sleek Undercarriage Bogie Skirts -->
                    <line x1="7" y1="16.9" x2="20" y2="16.9" stroke="#0F172A" stroke-width="0.9" />
                    <line x1="24.5" y1="16.9" x2="40.5" y2="16.9" stroke="#0F172A" stroke-width="0.9" />
                    <line x1="45" y1="16.9" x2="56" y2="16.9" stroke="#0F172A" stroke-width="0.9" />
                  </g>
                </symbol>`;

const ensureTrainSprite = () => {
  if (typeof document === 'undefined' || document.getElementById(TRAIN_SPRITE_ID)) return;
  const themes: Record<string, { lineColor: string; accentColor: string; badgeColor: string }> = {
    ...LINE_TRAIN_THEMES,
    default: DEFAULT_TRAIN_THEME,
  };
  const symbols = Object.entries(themes)
    .map(([line, theme]) => buildTrainSymbol(`ahm-train-${line}`, theme))
    .join('');
  const holder = document.createElement('div');
  holder.innerHTML = `<svg id="${TRAIN_SPRITE_ID}" xmlns="http://www.w3.org/2000/svg" width="0" height="0" aria-hidden="true" focusable="false" style="position:absolute;width:0;height:0;overflow:hidden">
                  <defs>
                    <linearGradient id="ahm-train-bodyGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stop-color="#FFFFFF" />
                      <stop offset="35%" stop-color="#F8FAFC" />
                      <stop offset="70%" stop-color="#E2E8F0" />
                      <stop offset="100%" stop-color="#CBD5E1" />
                    </linearGradient>
                    <linearGradient id="ahm-train-roofGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.95" />
                      <stop offset="100%" stop-color="#E2E8F0" stop-opacity="0.3" />
                    </linearGradient>
                    <linearGradient id="ahm-train-glassGrad" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stop-color="#0F172A" />
                      <stop offset="60%" stop-color="#1E293B" />
                      <stop offset="100%" stop-color="#38BDF8" stop-opacity="0.75" />
                    </linearGradient>
                  </defs>
                  ${symbols}
                </svg>`;
  const sprite = holder.firstElementChild;
  if (sprite) document.body.appendChild(sprite);
};

type RouteSegmentEntry = { geometry: [number, number][]; dists: number[]; totalDist: number };
let cachedTimetableMod: typeof import('@/data/timetable') | null = null;
let timetableLoadPromise: Promise<typeof import('@/data/timetable')> | null = null;
const loadTimetableModule = () =>
  (timetableLoadPromise ??= import('@/data/timetable').then((m) => (cachedTimetableMod = m)));

let cachedRouteSegmentsRaw: Record<string, RouteSegmentEntry> | null = null;
let routeSegmentsLoadPromise: Promise<Record<string, RouteSegmentEntry>> | null = null;
const loadRouteSegmentsData = () =>
  (routeSegmentsLoadPromise ??= import('@/data/routeSegments.generated.json').then((m) => {
    cachedRouteSegmentsRaw = (m.default || m) as unknown as Record<string, RouteSegmentEntry>;
    return cachedRouteSegmentsRaw;
  }));

let cachedRouteSegmentsMap: Map<string, RouteSegmentEntry> | null = null;
const getRouteSegmentsMap = () => {
  if (!cachedRouteSegmentsMap && cachedRouteSegmentsRaw) {
    cachedRouteSegmentsMap = new Map(Object.entries(cachedRouteSegmentsRaw));
  }
  return cachedRouteSegmentsMap;
};

export const MetroMap = () => {
  const mapRef = useRef<L.Map | null>(null);
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const userMarkerRef = useRef<L.CircleMarker | null>(null);
  const nearestLineRef = useRef<L.Polyline | null>(null);
  const walkingRouteRef = useRef<L.Polyline | null>(null);
  const trainMarkersRef = useRef<Map<string, L.Marker>>(new Map());
  const routeLayersRef = useRef<L.Layer[]>([]);
  const lastFittedRouteKeyRef = useRef<string | null>(null);
  const latestPositionsRef = useRef<Map<string, TrainPosition>>(new Map());
  const stationLabelsRef = useRef<Map<string, L.Marker>>(new Map());
  const stationMarkersRef = useRef<Map<string, L.Marker>>(new Map());
  const lineLayersRef = useRef<Map<MetroLineKey, L.GeoJSON>>(new Map());
  const trainBearingsRef = useRef<Map<string, number>>(new Map());
  const trainRotatorsRef = useRef<Map<string, HTMLElement>>(new Map());
  const selectedTrainIdRef = useRef<string | null>(null);

  const { language } = useLanguage();
  const languageRef = useRef(language);
  languageRef.current = language;
  const [userLocation, setUserLocation] = useState<[number, number] | null>(null);
  const [searchedLocation, setSearchedLocation] = useState<[number, number] | null>(null);
  const [selectedStation, setSelectedStation] = useState<Station | null>(null);
  const [nearestStation, setNearestStation] = useState<Station | null>(null);
  const [nearestDistance, setNearestDistance] = useState<number | null>(null);
  const [nearestWalkingTime, setNearestWalkingTime] = useState<number | null>(null);
  const searchedLocationMarkerRef = useRef<L.Marker | null>(null);
  const [isPanelExpanded, setIsPanelExpanded] = useState(true);
  const stationClickedRef = useRef(false);
  const [isRoutePlannerOpen, setIsRoutePlannerOpen] = useState(false);
  const [hasOpenedRoutePlanner, setHasOpenedRoutePlanner] = useState(false);
  const [activeGuide, setActiveGuide] = useState<ActiveGuideTab | null>(null);
  const [activeLineKey, setActiveLineKey] = useState<MetroLineKey | null>(null);
  const activeLineKeyRef = useRef<MetroLineKey | null>(null);
  activeLineKeyRef.current = activeLineKey;

  useEffect(() => {
    if (isRoutePlannerOpen) setHasOpenedRoutePlanner(true);
  }, [isRoutePlannerOpen]);

  // Warm the lazy route-planner chunk well after initial interaction budget (~10s idle), so startup stays lightweight.
  useEffect(() => {
    const prefetch = () => { loadRoutePlanner().catch(() => {}); };
    let idleId: number | undefined;
    let fallbackTimer: ReturnType<typeof setTimeout> | undefined;
    const arm = () => {
      if (typeof window.requestIdleCallback === 'function') {
        idleId = window.requestIdleCallback(prefetch, { timeout: 12000 });
      } else {
        fallbackTimer = setTimeout(prefetch, 8000);
      }
    };
    const delayTimer = setTimeout(arm, 4000);
    return () => {
      clearTimeout(delayTimer);
      if (idleId !== undefined && typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(idleId);
      }
      if (fallbackTimer !== undefined) clearTimeout(fallbackTimer);
    };
  }, []);
  const [routePlannerDestination, setRoutePlannerDestination] = useState<string | undefined>(undefined);
  const [plannedRoute, setPlannedRoute] = useState<PlannedRoute | null>(null);
  const [activeTrainCount, setActiveTrainCount] = useState(0);
  const userPulseRef = useRef<L.CircleMarker | null>(null);
  const geoWatchIdRef = useRef<number | null>(null);
  const [friendsJourneyData, setFriendsJourneyData] = useState<{ origin: string; dest: string; depMins: number; dayType?: string; arrivalTime?: string; segments: { trainId: string; stations: string[] }[] } | null>(null);
  const [isFriendsViewerOpen, setIsFriendsViewerOpen] = useState(false);
  const [isCoordinating, setIsCoordinating] = useState(false);
  const [routePlannerOrigin, setRoutePlannerOrigin] = useState<string | undefined>(undefined);

  // Join Ride Logic
  const [joinRide, setJoinRide] = useState<{ isOpen: boolean; trainId: string; destination?: string }>({
    isOpen: false,
    trainId: '',
  });

  // Train share popup state
  const [selectedTrain, setSelectedTrain] = useState<{
    id: string;
    line: string;
    destination: string;
    fromStationId: string;
    toStationId: string;
  } | null>(null);

  // Train dialogs state
  const [trainDetailsDialogOpen, setTrainDetailsDialogOpen] = useState(false);
  const [liveTrackingDialogOpen, setLiveTrackingDialogOpen] = useState(false);

  useEffect(() => {
    selectedTrainIdRef.current = selectedTrain?.id ?? null;
  }, [selectedTrain]);

  // Highlight selected metro line on the map when inspecting /line/:slug or via Quick Guide
  useEffect(() => {
    const layers = lineLayersRef.current;
    if (layers.size === 0) return;

    layers.forEach((layer, key) => {
      if (activeLineKey) {
        layer.setStyle(
          key === activeLineKey
            ? { weight: 6.5, opacity: 1 }
            : { weight: 4, opacity: 0.22 }
        );
        if (key === activeLineKey) {
          layer.bringToFront();
        }
      } else {
        layer.setStyle({ weight: 5, opacity: 0.85 });
      }
    });

    if (activeLineKey && mapRef.current && lineStations[activeLineKey]?.length) {
      const coords = lineStations[activeLineKey]
        .map(id => stations[id]?.coordinates)
        .filter((c): c is [number, number] => Boolean(c));
      if (coords.length > 0) {
        mapRef.current.fitBounds(L.latLngBounds(coords), { padding: [55, 55], animate: true });
      }
    }
  }, [activeLineKey]);

  // Commute card state
  const [commuteCard, setCommuteCard] = useState<{
    show: boolean;
    direction: 'homeToWork' | 'workToHome';
    fromStation: Station;
    toStation: Station;
    walkingTime: number | null;
  } | null>(null);
  const commuteCardShownRef = useRef(false);
  const updateIdRef = useRef(0);

  useEffect(() => {
    let urlEffectActive = true;
    const params = new URLSearchParams(window.location.search);
    const joinTrainId = params.get('joinTrain');
    const dest = params.get('dest');

    // Shared Journey params
    const sharedOrig = params.get('orig');
    const sharedDest = params.get('dest');
    const depMinsStr = params.get('depMins');

    if (joinTrainId) {
      setJoinRide({
        isOpen: true,
        trainId: joinTrainId,
        destination: getStationById(dest)?.id
      });
      // Clean URL (handled below)
    }

    if (sharedOrig && sharedDest && depMinsStr) {
      const depMins = parseFloat(depMinsStr);
      void import('@/lib/routePlanner').then(({ planRouteWithDeparture, getDayType }) => {
        if (!urlEffectActive) return;
        const todayType = getDayType();
        const dayCandidates = Array.from(new Set([todayType, 'Mon-Fri', 'Saturday', 'Sunday']));
        let resolvedRoute: PlannedRoute | null = null;
        let resolvedDayType = todayType;
        for (const candidateDay of dayCandidates) {
          const candidateRoute = planRouteWithDeparture(sharedOrig, sharedDest, depMins, candidateDay);
          if (candidateRoute) {
            resolvedRoute = candidateRoute;
            resolvedDayType = candidateDay;
            break;
          }
        }

        if (resolvedRoute) {
          const segments = resolvedRoute.steps
            .filter(s => !!s.trainId)
            .map(s => ({
              trainId: s.trainId!,
              stations: s.allStations || []
            }));

          setFriendsJourneyData({
            origin: sharedOrig,
            dest: sharedDest,
            depMins,
            dayType: resolvedDayType,
            arrivalTime: resolvedRoute.arrivalTime,
            segments
          });
          setPlannedRoute(resolvedRoute);
          setIsFriendsViewerOpen(true);
          setIsPanelExpanded(false);
        }
      });
    }

    // Support clean SEO paths (/station/:slug, /route/:slug, /line/:slug, guides & /gu|/hi prefixes) and query params
    const seoResolved = resolveSeoPathname(window.location.pathname);
    const lineFromQuery = slugToLineKey(params.get('line') || '');
    const effectiveLineKey = seoResolved.lineKey || lineFromQuery;

    if (seoResolved.guideKey === 'routes') {
      setIsRoutePlannerOpen(true);
      setIsPanelExpanded(false);
    } else if (seoResolved.guideKey && seoResolved.guideKey !== 'map') {
      setActiveGuide(seoResolved.guideKey);
      setIsPanelExpanded(false);
    }

    if (effectiveLineKey) {
      setActiveLineKey(effectiveLineKey);
      setIsPanelExpanded(false);
    }

    const routeFrom = seoResolved.routePair
      ? seoResolved.routePair.fromId
      : (params.get('from') || params.get('origin'));
    const routeTo = seoResolved.routePair
      ? seoResolved.routePair.toId
      : (params.get('to') || params.get('destination'));
    const validatedOrigin = getStationById(routeFrom);
    const validatedDest = getStationById(routeTo);
    const resolvedSeoStation = getStationById(seoResolved.stationId);
    if (validatedOrigin && validatedDest) {
      setRoutePlannerOrigin(validatedOrigin.id);
      setRoutePlannerDestination(validatedDest.id);
      setIsRoutePlannerOpen(true);
      setIsPanelExpanded(false);
    } else if (resolvedSeoStation) {
      setSelectedStation(resolvedSeoStation);
      if (!seoResolved.guideKey && !effectiveLineKey) {
        setIsPanelExpanded(true);
      }
    } else {
      const stationParam = params.get('station') || params.get('st');
      const validatedStation = getStationById(stationParam);
      if (validatedStation) {
        setSelectedStation(validatedStation);
        setIsPanelExpanded(true);
      }
    }

    if (joinTrainId || (sharedOrig && sharedDest && depMinsStr)) {
      window.history.replaceState({}, '', window.location.pathname);
    }
    return () => {
      urlEffectActive = false;
    };
  }, []);

  useEffect(() => {
    if (!selectedTrain) {
      setTrainDetailsDialogOpen(false);
      setLiveTrackingDialogOpen(false);
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setTrainDetailsDialogOpen(false);
        setLiveTrackingDialogOpen(false);
        setSelectedTrain(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedTrain]);

  // Check if user is near commute stations and show card
  const checkCommuteCard = useCallback((lat: number, lng: number, walkingTime: number | null) => {
    if (commuteCardShownRef.current) return;
    
    const settings = getCommuteSettings();
    if (!settings || !settings.homeStation || !settings.workStation) return;

    const homeStation = stations[settings.homeStation];
    const workStation = stations[settings.workStation];
    if (!homeStation || !workStation) return;

    const userLoc = L.latLng(lat, lng);
    const homeLoc = L.latLng(homeStation.coordinates[0], homeStation.coordinates[1]);
    const workLoc = L.latLng(workStation.coordinates[0], workStation.coordinates[1]);

    const distToHome = userLoc.distanceTo(homeLoc);
    const distToWork = userLoc.distanceTo(workLoc);

    const nearestStations = findClosestStations(lat, lng, 1);
    const nearestId = nearestStations.length > 0 ? nearestStations[0].id : null;

    // Trigger threshold: 3.5 km from station (allows comfortable vicinity coverage)
    const MAX_COMMUTE_TRIGGER_DIST = 3500;  

    if (distToHome < distToWork && distToHome <= MAX_COMMUTE_TRIGGER_DIST) {
      if (shouldShowCommuteCard('homeToWork')) {
        markCommuteCardShown('homeToWork');
        commuteCardShownRef.current = true;
        const walkSeconds = walkingTime !== null && nearestId === settings.homeStation
          ? walkingTime
          : Math.round(distToHome / 1.2);

        setCommuteCard({
          show: true,
          direction: 'homeToWork',
          fromStation: homeStation,
          toStation: workStation,
          walkingTime: walkSeconds
        });
      }
    } else if (distToWork < distToHome && distToWork <= MAX_COMMUTE_TRIGGER_DIST) {
      if (shouldShowCommuteCard('workToHome')) {
        markCommuteCardShown('workToHome');
        commuteCardShownRef.current = true;
        const walkSeconds = walkingTime !== null && nearestId === settings.workStation
          ? walkingTime
          : Math.round(distToWork / 1.2);

        setCommuteCard({
          show: true,
          direction: 'workToHome',
          fromStation: workStation,
          toStation: homeStation,
          walkingTime: walkSeconds
        });
      }
    }
  }, []);

  // Update station labels and accessible names when language changes
  useEffect(() => {
    stationLabelsRef.current.forEach((marker, stationId) => {
      const station = stations[stationId];
      if (station) {
        const isHub = station.isInterchange || ['apmc', 'thaltej_gam', 'vastral_gam', 'mahatma_mandir', 'gift_city', 'kalupur'].includes(station.id);
        const labelIcon = L.divIcon({
          className: `station-label ${isHub ? 'hub-label' : ''}`,
          html: `<div aria-hidden="true" class="station-name ${station.isUnderground ? 'underground' : ''} ${station.isInterchange ? 'interchange' : ''}">${escapeLeafletHtml(getStationName(station, language))}</div>`,
          iconSize: [100, 20],
          iconAnchor: [50, -10],
        });
        marker.setIcon(labelIcon);
      }
    });
    stationMarkersRef.current.forEach((marker, stationId) => {
      const station = stations[stationId];
      if (station) {
        marker.getElement()?.setAttribute('aria-label', `${getStationName(station, language)} Metro Station`);
      }
    });
  }, [language]);

  // Update nearest station with real walking route
  const updateNearestStation = useCallback(async (lat: number, lng: number) => {
    const currentUpdateId = ++updateIdRef.current;

    // Clear old walking route
    if (walkingRouteRef.current) {
      walkingRouteRef.current.remove();
      walkingRouteRef.current = null;
    }
    if (nearestLineRef.current) {
      nearestLineRef.current.remove();
      nearestLineRef.current = null;
    }

    // 1. Instant zero-latency nearest station calculation (straight-line)
    const closestStations = findClosestStations(lat, lng, 3);
    const primaryStation = closestStations[0];
    if (primaryStation) {
      const straightDist = getHaversineDistance(lat, lng, primaryStation.coordinates[0], primaryStation.coordinates[1]);
      const estimatedWalkingDist = straightDist * 1.6;
      setNearestStation(primaryStation);
      setNearestDistance(estimatedWalkingDist);
      setNearestWalkingTime(estimateWalkingTime(estimatedWalkingDist));
      setIsPanelExpanded(true);
    }

    // 2. Asynchronous walking route refinement
    const walkingRoute = await findNearestByWalking(lat, lng);

    // If a new update was triggered while we were waiting, ignore this one
    if (currentUpdateId !== updateIdRef.current) return;

    if (walkingRoute && mapRef.current) {
      setNearestStation(walkingRoute.station);
      setNearestDistance(walkingRoute.distance);
      setNearestWalkingTime(walkingRoute.duration);

      // Draw the walking route on the map only if user is within service area (<= 30km)
      if (walkingRoute.distance <= 30000) {
        trackAction('walking_route');
        walkingRouteRef.current = L.polyline(walkingRoute.geometry, {
          color: '#3B82F6',
          weight: 4.5,
          dashArray: '6, 8',
          opacity: 0.9,
          lineCap: 'round',
          lineJoin: 'round'
        }).addTo(mapRef.current);

        // Check for commute card
        checkCommuteCard(lat, lng, walkingRoute.duration);
      }
    }
  }, [checkCommuteCard]);

  // Handle location update (from locate button)
  const handleLocationUpdate = useCallback((lat: number, lng: number) => {
    markLocationWorked();
    trackAction('gps_near_me');
    if (mapRef.current) {
      const isInsideServiceArea = lat >= 22.8 && lat <= 23.3 && lng >= 72.4 && lng <= 72.75;
      if (isInsideServiceArea) {
        mapRef.current.setView([lat, lng], 15);
      } else {
        // Outside Ahmedabad/Gandhinagar: preserve network view
        const allCoords = Object.values(stations).map(s => s.coordinates);
        if (allCoords.length > 0) {
          mapRef.current.fitBounds(L.latLngBounds(allCoords), { padding: [50, 50] });
        }
      }

      // Clear searched location if any
      if (searchedLocationMarkerRef.current) {
        searchedLocationMarkerRef.current.remove();
        searchedLocationMarkerRef.current = null;
      }
      setSearchedLocation(null);
      setUserLocation([lat, lng]);

      // Ensure user marker and pulse effect exist on map if in service area
      if (isInsideServiceArea) {
        if (userMarkerRef.current) {
          userMarkerRef.current.setLatLng([lat, lng]);
          if (userPulseRef.current) {
            userPulseRef.current.setLatLng([lat, lng]);
          }
        } else if (mapRef.current) {
          userMarkerRef.current = L.circleMarker([lat, lng], {
            radius: 8,
            fillColor: '#2563EB',
            color: '#FFFFFF',
            weight: 3,
            fillOpacity: 1,
          }).addTo(mapRef.current);

          userPulseRef.current = L.circleMarker([lat, lng], {
            radius: 22,
            fillColor: '#3B82F6',
            color: '#60A5FA',
            weight: 1,
            fillOpacity: 0.15,
            opacity: 0.35,
          }).addTo(mapRef.current);
        }
      }

      updateNearestStation(lat, lng);
      setSelectedStation(null);
      setIsPanelExpanded(true); // Show panel when located
    }
  }, [updateNearestStation]);

  // Handle location search result
  const handleLocationSelect = useCallback((lat: number, lng: number, _name: string) => {
    if (mapRef.current) {
      mapRef.current.setView([lat, lng], 15);

      if (searchedLocationMarkerRef.current) {
        searchedLocationMarkerRef.current.setLatLng([lat, lng]);
      } else {
        const icon = L.divIcon({
          className: 'custom-div-icon',
          html: `<div style="background-color: #EF4444; width: 14px; height: 14px; border-radius: 50%; border: 3px solid white; box-shadow: 0 2px 4px rgba(0,0,0,0.3);"></div>`,
          iconSize: [14, 14],
          iconAnchor: [7, 7]
        });
        searchedLocationMarkerRef.current = L.marker([lat, lng], {
          icon,
          interactive: false,
          keyboard: false,
        }).addTo(mapRef.current);
      }

      setActiveGuide(null);
      setActiveLineKey(null);
      setSearchedLocation([lat, lng]);
      updateNearestStation(lat, lng);
      setSelectedStation(null);
      setIsPanelExpanded(true);
    }
  }, [updateNearestStation]);

    // Handle station selection from search
  const handleStationSelect = useCallback((stationId: string) => {
    const station = stations[stationId];
    if (station && mapRef.current) {
      React.startTransition(() => {
        setActiveGuide(null);
        setActiveLineKey(null);
        setSelectedStation(station);
        setIsPanelExpanded(true);
      });
      requestAnimationFrame(() => {
        mapRef.current?.setView(station.coordinates, 15);
        try {
          track('station_tap', { stationId: station.id, stationName: station.name, source: 'search' });
          trackStationClick(station.id, 'search');
        } catch {
          // Ignore analytics in dev/offline
        }
      });
    }
  }, []);

  // Draw route on map when plannedRoute changes
  const drawRouteOnMap = useCallback((route: PlannedRoute | null) => {
    // Clear existing route layers
    routeLayersRef.current.forEach(layer => layer.remove());
    routeLayersRef.current = [];

    if (!route) {
      lastFittedRouteKeyRef.current = null;
      return;
    }
    if (!mapRef.current) return;
    if (!getRouteSegmentsMap()) {
      void loadRouteSegmentsData().then(() => {
        if (mapRef.current) drawRouteOnMap(route);
      });
      return;
    }

    const map = mapRef.current;

    // Create a pane for route highlight if it doesn't exist
    if (!map.getPane('routeHighlight')) {
      map.createPane('routeHighlight');
      map.getPane('routeHighlight')!.style.zIndex = '445';
    }

    // Collect all coordinates for this route
    const allStationsInRoute: Station[] = [];

    // Extract stations from steps
    route.steps.forEach(step => {
      if (step.type === 'board' || step.type === 'interchange') {
        allStationsInRoute.push(step.station);
      }
      if (step.type === 'travel' && step.stations) {
        allStationsInRoute.push(...step.stations);
      }
      if (step.type === 'travel' || step.type === 'interchange' || step.type === 'alight' || step.type === 'bus') {
        allStationsInRoute.push(step.station);
      }
    });

    // Remove duplicates
    const seenStations = new Set<string>();
    const uniqueStations = allStationsInRoute.filter(s => {
      if (seenStations.has(s.id)) return false;
      seenStations.add(s.id);
      return true;
    });

    // Helper to get detailed curved track coordinates between two adjacent stations
    const getTrackCoordsBetween = (s1: Station, s2: Station): [number, number][] => {
      const segKey = `${s1.id}-${s2.id}`;
      const revKey = `${s2.id}-${s1.id}`;
      const routeSegments = getRouteSegmentsMap();
      const segEntry = routeSegments?.get(segKey);
      const revEntry = routeSegments?.get(revKey);

      if (segEntry && segEntry.geometry.length > 0) {
        return segEntry.geometry;
      }
      if (revEntry && revEntry.geometry.length > 0) {
        return [...revEntry.geometry].reverse();
      }
      return [s1.coordinates, s2.coordinates];
    };

    // Draw segments with line colors
    let currentLine: keyof typeof LINE_COLORS | undefined;
    let currentBoardingStation: Station | null = null;
    let segmentCoords: [number, number][] = [];

    const appendTrackSection = (s1: Station, s2: Station) => {
      const trackPoints = getTrackCoordsBetween(s1, s2);
      trackPoints.forEach((pt, pIdx) => {
        if (pIdx === 0 && segmentCoords.length > 0) {
          const lastPt = segmentCoords[segmentCoords.length - 1];
          if (Math.abs(lastPt[0] - pt[0]) < 0.00001 && Math.abs(lastPt[1] - pt[1]) < 0.00001) {
            return;
          }
        }
        segmentCoords.push(pt);
      });
    };

    const flushSegment = () => {
      if (segmentCoords.length >= 2 && currentLine) {
        const lineColor = LINE_COLORS[currentLine] || '#DC2626';

        // Draw glow/outline
        const glow = L.polyline(segmentCoords, {
          pane: 'routeHighlight',
          color: '#FFFFFF',
          weight: 12,
          opacity: 0.6,
          lineCap: 'round',
          lineJoin: 'round',
        }).addTo(map);
        routeLayersRef.current.push(glow);

        // Draw main line
        const line = L.polyline(segmentCoords, {
          pane: 'routeHighlight',
          color: lineColor,
          weight: 7,
          opacity: 1,
          lineCap: 'round',
          lineJoin: 'round',
        }).addTo(map);
        routeLayersRef.current.push(line);
      }
      segmentCoords = [];
    };

    // Build segments from steps
    route.steps.forEach((step) => {
      if (step.type === 'board') {
        currentLine = step.line;
        currentBoardingStation = step.station;
      } else if (step.type === 'travel') {
        const travelStationList = [
          ...(currentBoardingStation ? [currentBoardingStation] : []),
          ...(step.stations || []),
          step.station
        ];
        for (let i = 0; i < travelStationList.length - 1; i++) {
          appendTrackSection(travelStationList[i], travelStationList[i + 1]);
        }
        currentBoardingStation = step.station;
      } else if (step.type === 'interchange') {
        flushSegment();
        currentLine = step.line;
        currentBoardingStation = step.station;
      } else if (step.type === 'bus') {
        flushSegment();
        if (currentBoardingStation) {
          const busCoords = [currentBoardingStation.coordinates, step.station.coordinates];
          const busLine = L.polyline(busCoords, {
            pane: 'routeHighlight',
            color: '#10B981',
            weight: 5,
            dashArray: '8, 12',
            opacity: 1,
            lineCap: 'round',
            lineJoin: 'round',
          }).addTo(map);
          routeLayersRef.current.push(busLine);
        }
        currentBoardingStation = step.station;
      } else if (step.type === 'alight') {
        flushSegment();
      }
    });

    // Draw origin marker
    const originIcon = L.divIcon({
      className: 'station-marker-container',
      html: `
        <div class="station-marker-rect" style="background-color: #22C55E; border-color: #166534; width: 20px; height: 20px; border-width: 2px;">
          <div class="w-full h-full flex items-center justify-center">
            <div class="w-2 h-2 bg-white rounded-sm"></div>
          </div>
        </div>
      `,
      iconSize: [44, 44],
      iconAnchor: [22, 22],
    });
    const originMarker = L.marker(route.origin.coordinates, {
      pane: 'routeHighlight',
      icon: originIcon,
      interactive: false,
      keyboard: false,
      zIndexOffset: 100
    }).addTo(map);
    routeLayersRef.current.push(originMarker);

    // Draw destination marker
    const destIcon = L.divIcon({
      className: 'station-marker-container',
      html: `
        <div class="station-marker-rect" style="background-color: #EF4444; border-color: #991B1B; width: 20px; height: 20px; border-width: 2px;">
          <div class="w-full h-full flex items-center justify-center">
            <div class="w-2 h-2 bg-white rounded-sm"></div>
          </div>
        </div>
      `,
      iconSize: [44, 44],
      iconAnchor: [22, 22],
    });
    const destMarker = L.marker(route.destination.coordinates, {
      pane: 'routeHighlight',
      icon: destIcon,
      interactive: false,
      keyboard: false,
      zIndexOffset: 100
    }).addTo(map);
    routeLayersRef.current.push(destMarker);

    // Draw interchange markers
    route.steps.forEach(step => {
      if (step.type === 'interchange') {
        const intIcon = L.divIcon({
          className: 'station-marker-container',
          html: `
            <div class="station-marker-rect interchange" style="width: 22px; height: 22px;">
              <div class="interchange-inner" style="background-color: #F59E0B; width: 14px; height: 14px;"></div>
            </div>
          `,
          iconSize: [44, 44],
          iconAnchor: [22, 22],
        });
        const interchangeMarker = L.marker(step.station.coordinates, {
          pane: 'routeHighlight',
          icon: intIcon,
          interactive: false,
          keyboard: false,
          zIndexOffset: 90
        }).addTo(map);
        routeLayersRef.current.push(interchangeMarker);
      }
    });

    // Fit map to show the route — only for a new origin/destination. The planner re-plans the
    // same journey as time passes (next train), and that must not yank a map the user has panned.
    const odKey = `${route.origin.id}->${route.destination.id}`;
    if (odKey !== lastFittedRouteKeyRef.current) {
      lastFittedRouteKeyRef.current = odKey;
      const bounds = L.latLngBounds(uniqueStations.map(s => s.coordinates));
      map.fitBounds(bounds, { padding: [80, 80] });
    }
  }, []);

  // Update route visualization when plannedRoute changes
  useEffect(() => {
    drawRouteOnMap(plannedRoute);
  }, [plannedRoute, drawRouteOnMap]);

  // Handle route change from RoutePlanner
  const handleRouteChange = useCallback((route: PlannedRoute | null) => {
    setPlannedRoute(route);
  }, []);

  // Clear route when route planner is closed
  const handleCloseRoutePlanner = useCallback(() => {
    setIsRoutePlannerOpen(false);
    setPlannedRoute(null);
    setRoutePlannerDestination(undefined);
    setRoutePlannerOrigin(undefined);
    setIsCoordinating(false);
  }, []);

  // Handle plan route from station panel
  const handlePlanRouteFromStation = useCallback((stationId: string) => {
    if (nearestStation) {
      setRoutePlannerOrigin(nearestStation.id);
    }
    setRoutePlannerDestination(stationId);
    setIsRoutePlannerOpen(true);
  }, [nearestStation]);

  // Train animation - smooth real-time movement
  useEffect(() => {
    ensureTrainSprite();
    let animationFrameId = 0;
    let tickTimerId: ReturnType<typeof setTimeout> | undefined;
    let lastTrainCount = -1;

    // ~5 Hz: trains move <0.5% of a segment per frame, so a timetable scan at 60-144 Hz is wasted.
    // A timer lets the CPU idle between ticks (a bare rAF loop wakes every frame just to skip it);
    // the rAF hop aligns DOM writes with a frame and is paused by the browser while hidden.
    const scheduleNextTick = () => {
      tickTimerId = setTimeout(() => {
        animationFrameId = requestAnimationFrame(animateTrains);
      }, 200);
    };

    const animateTrains = () => {
      const tt = cachedTimetableMod;
      const routeSegments = getRouteSegmentsMap();
      if (!tt || !routeSegments || document.hidden || !mapRef.current) {
        scheduleNextTick();
        return;
      }

      const positions = tt.getCurrentTrainPositions();
      const existingIds = new Set(trainMarkersRef.current.keys());

      // Update latest positions ref
      latestPositionsRef.current.clear();
      positions.forEach(p => latestPositionsRef.current.set(p.id, p));

      // Update active train count and line counts only when count changes
      if (positions.length !== lastTrainCount) {
        lastTrainCount = positions.length;
        setActiveTrainCount(positions.length);
      }

      // Precalculate frame constants outside of the positions loop
      const currentZoom = mapRef.current?.getZoom() ?? DEFAULT_ZOOM;
      const zoomScale = currentZoom <= 12 ? 0.68 : currentZoom <= 14 ? 0.85 : 1.0;
      const activeSelectedId = selectedTrainIdRef.current;

      const sampleTrackPoint = (geom: [number, number][], dists: number[], totalDist: number, d: number): [number, number] => {
        if (d <= 0) return geom[0];
        if (d >= totalDist) return geom[geom.length - 1];
        let idx = 0;
        for (; idx < dists.length - 1; idx++) {
          if (d <= dists[idx + 1]) break;
        }
        const segLen = dists[idx + 1] - dists[idx] || 1e-9;
        const t = (d - dists[idx]) / segLen;
        return [
          geom[idx][0] + (geom[idx + 1][0] - geom[idx][0]) * t,
          geom[idx][1] + (geom[idx + 1][1] - geom[idx][1]) * t,
        ];
      };

      positions.forEach(pos => {
        // Calculate precise position using cached geometry
        let lat = 0, lng = 0;

        const segmentKey = `${pos.fromStationId}-${pos.toStationId}`;
        const reverseKey = `${pos.toStationId}-${pos.fromStationId}`;
        const isReversed = !routeSegments.has(segmentKey) && routeSegments.has(reverseKey);
        const entry = routeSegments.get(segmentKey) || routeSegments.get(reverseKey);
        const fromStation = stations[pos.fromStationId];
        const toStation = stations[pos.toStationId];

        if (pos.status === 'stopped') {
          // If stopped at station, anchor directly to the viaduct track coordinate at that station
          if (entry && entry.geometry && entry.geometry.length > 0) {
            const geom = entry.geometry;
            if (pos.progress === 1) {
              const pt = isReversed ? geom[0] : geom[geom.length - 1];
              lat = pt[0];
              lng = pt[1];
            } else {
              const pt = isReversed ? geom[geom.length - 1] : geom[0];
              lat = pt[0];
              lng = pt[1];
            }
          } else {
            const station = stations[pos.progress === 1 ? pos.toStationId : pos.fromStationId];
            if (station) {
              lat = station.coordinates[0];
              lng = station.coordinates[1];
            }
          }
        } else {
          // Moving Logic - use cached geometry entries (geometry + precomputed dists)
          const progress = pos.progress;

          if (entry && entry.geometry && entry.geometry.length > 1) {
            const geometry = entry.geometry;
            const dists = entry.dists;
            const totalDist = entry.totalDist;

            // Quick sanity: ensure endpoints are near actual stations (respecting reversed segment geometry)
            const expectedStartStation = isReversed ? toStation : fromStation;
            const expectedEndStation = isReversed ? fromStation : toStation;
            const startDist = expectedStartStation ? Math.hypot(geometry[0][0] - expectedStartStation.coordinates[0], geometry[0][1] - expectedStartStation.coordinates[1]) : Infinity;
            const endDist = expectedEndStation ? Math.hypot(geometry[geometry.length - 1][0] - expectedEndStation.coordinates[0], geometry[geometry.length - 1][1] - expectedEndStation.coordinates[1]) : Infinity;
            if (startDist <= 0.01 && endDist <= 0.01 && totalDist > 0) {
              // If we are using the reverse geometry, progress should be flipped!
              const targetDist = totalDist * (isReversed ? (1 - progress) : progress);

              // Find segment index
              let i = 0;
              for (; i < dists.length - 1; i++) {
                if (targetDist <= dists[i + 1]) break;
              }

              const segLen = dists[i + 1] - dists[i] || 0;
              const segProgress = segLen > 0 ? (targetDist - dists[i]) / segLen : 0;

              lat = geometry[i][0] + (geometry[i + 1][0] - geometry[i][0]) * segProgress;
              lng = geometry[i][1] + (geometry[i + 1][1] - geometry[i][1]) * segProgress;

            } else {
              // Geometry unreliable; fallback to straight line
              lat = fromStation.coordinates[0] + (toStation.coordinates[0] - fromStation.coordinates[0]) * pos.progress;
              lng = fromStation.coordinates[1] + (toStation.coordinates[1] - fromStation.coordinates[1]) * pos.progress;
              pos._isGeometryUnreliable = true; // Flag for bearing calculation
            }
          } else if (fromStation && toStation) {
            // Fallback to straight line between stations
            lat = fromStation.coordinates[0] + (toStation.coordinates[0] - fromStation.coordinates[0]) * pos.progress;
            lng = fromStation.coordinates[1] + (toStation.coordinates[1] - fromStation.coordinates[1]) * pos.progress;
            pos._isGeometryUnreliable = true;
          }
        }

        if (lat === 0 && lng === 0) return; // Skip if invalid

        // Calculate bearing for train direction based on actual track tangent
        let bearing = 0;
        
        if (entry && entry.geometry.length >= 2 && !pos._isGeometryUnreliable) {
          const geom = entry.geometry;
          const dists = entry.dists;
          const totalDist = entry.totalDist;
          const targetDist = totalDist * (isReversed ? (1 - pos.progress) : pos.progress);
          const LOOK_WINDOW = 0.0003; // ~30 meters sampling window

          let p1: [number, number], p2: [number, number];
          if (!isReversed) {
            if (targetDist < LOOK_WINDOW) {
              p1 = sampleTrackPoint(geom, dists, totalDist, 0);
              p2 = sampleTrackPoint(geom, dists, totalDist, Math.min(totalDist, LOOK_WINDOW * 2));
            } else if (targetDist > totalDist - LOOK_WINDOW) {
              p1 = sampleTrackPoint(geom, dists, totalDist, Math.max(0, totalDist - LOOK_WINDOW * 2));
              p2 = sampleTrackPoint(geom, dists, totalDist, totalDist);
            } else {
              p1 = sampleTrackPoint(geom, dists, totalDist, Math.max(0, targetDist - LOOK_WINDOW));
              p2 = sampleTrackPoint(geom, dists, totalDist, Math.min(totalDist, targetDist + LOOK_WINDOW));
            }
          } else {
            // Reverse direction: travel is from totalDist -> 0
            if (targetDist > totalDist - LOOK_WINDOW) {
              p1 = sampleTrackPoint(geom, dists, totalDist, totalDist);
              p2 = sampleTrackPoint(geom, dists, totalDist, Math.max(0, totalDist - LOOK_WINDOW * 2));
            } else if (targetDist < LOOK_WINDOW) {
              p1 = sampleTrackPoint(geom, dists, totalDist, Math.min(totalDist, LOOK_WINDOW * 2));
              p2 = sampleTrackPoint(geom, dists, totalDist, 0);
            } else {
              p1 = sampleTrackPoint(geom, dists, totalDist, Math.min(totalDist, targetDist + LOOK_WINDOW));
              p2 = sampleTrackPoint(geom, dists, totalDist, Math.max(0, targetDist - LOOK_WINDOW));
            }
          }

          const dLng = (p2[1] - p1[1]) * Math.PI / 180;
          const lat1 = p1[0] * Math.PI / 180;
          const lat2 = p2[0] * Math.PI / 180;
          const y = Math.sin(dLng) * Math.cos(lat2);
          const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
          bearing = Math.atan2(y, x) * 180 / Math.PI;
        } else {
          // Fallback to station-to-station bearing
          if (fromStation && toStation) {
            const [fromLat, fromLng] = fromStation.coordinates;
            const [toLat, toLng] = toStation.coordinates;
            const dLng = (toLng - fromLng) * Math.PI / 180;
            const lat1 = fromLat * Math.PI / 180;
            const lat2 = toLat * Math.PI / 180;
            const y = Math.sin(dLng) * Math.cos(lat2);
            const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
            bearing = Math.atan2(y, x) * 180 / Math.PI;
          }
        }

        // Shortest-arc angular smoothing with exponential moving average (prevents 360-degree reverse spin & angular snaps)
        const prevBearing = trainBearingsRef.current.get(pos.id) ?? bearing;
        const diff = ((bearing - prevBearing + 540) % 360) - 180;
        const smoothBearing = prevBearing + diff * 0.25;
        trainBearingsRef.current.set(pos.id, smoothBearing);

        // Check if marker already exists for fast path
        if (trainMarkersRef.current.has(pos.id)) {
          // FAST PATH: Marker already exists! Update coordinates & rotation without rebuilding DOM
          const marker = trainMarkersRef.current.get(pos.id)!;
          marker.setLatLng([lat, lng]);

          // Direct rotator transform update without querySelector
          const rotator = trainRotatorsRef.current.get(pos.id);
          if (rotator) {
            rotator.style.transform = `rotate(${smoothBearing - 90}deg) scale(${zoomScale})`;
          }

          // Direct marker element opacity/filter updates for selection
          const markerEl = marker.getElement();
          if (markerEl) {
            if (activeSelectedId === pos.id) {
              markerEl.classList.add('selected-train');
            } else {
              markerEl.classList.remove('selected-train');
            }
          }

          existingIds.delete(pos.id);
        } else {
          // SLOW PATH: First time this train appears (artwork comes from the shared sprite)
          const trainIconHtml = `
            <div class="train-marker-inner" style="position: relative; width: 68px; height: 24px; pointer-events: auto;">
              <div class="train-icon-wrapper" style="width: 68px; height: 24px; transform: rotate(${smoothBearing - 90}deg) scale(${zoomScale}); will-change: transform;">
                <svg width="68" height="24" viewBox="0 0 68 24" fill="none" aria-hidden="true" focusable="false"><use href="#${trainSymbolId(pos.line)}" xlink:href="#${trainSymbolId(pos.line)}"></use></svg>
              </div>
            </div>
          `;

          const trainIcon = L.divIcon({
            className: 'train-marker-icon',
            html: trainIconHtml,
            iconSize: [68, 24],
            iconAnchor: [34, 12],
          });

          const marker = L.marker([lat, lng], {
            pane: 'Metros',
            icon: trainIcon,
            zIndexOffset: 100,
            interactive: true,
            bubblingMouseEvents: false
          }).addTo(mapRef.current!);

          // Create click handler that uses latest position
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const handleClick = (e?: any) => {
            if (e) {
              if (e.stopPropagation) e.stopPropagation();
              if (e.preventDefault) e.preventDefault();
              try { L.DomEvent.stopPropagation(e); } catch { /* ignore */ }
              try { L.DomEvent.preventDefault(e); } catch { /* ignore */ }
            }
            const currentPos = latestPositionsRef.current.get(pos.id);
            if (currentPos) {
              React.startTransition(() => {
                setSelectedTrain({
                  id: currentPos.id,
                  line: currentPos.line,
                  destination: currentPos.destination,
                  fromStationId: currentPos.fromStationId,
                  toStationId: currentPos.toStationId
                });
              });
            }
          };

          // Add tooltip showing train direction via text node to avoid raw HTML string interpretation
          marker.bindTooltip(() => {
            const span = document.createElement('span');
            span.textContent = pos.destination;
            return span;
          }, {
            permanent: false,
            direction: 'top',
            offset: [0, -8],
            className: 'train-tooltip'
          });

          // Add click handler to show share popup
          marker.on('click', handleClick);

          // Attach DOM click listener and accessible label after marker is added to DOM
          requestAnimationFrame(() => {
            const el = marker.getElement();
            if (el) {
              el.style.cursor = 'pointer';
              el.style.pointerEvents = 'auto';
              const lineName = t(`route.${pos.line}Line` as Parameters<typeof t>[0], languageRef.current);
              el.setAttribute('aria-label', `${lineName} train towards ${pos.destination}`);

              const wrapper = el.querySelector('.train-icon-wrapper') as HTMLElement | null;
              if (wrapper) {
                wrapper.style.transform = `rotate(${smoothBearing - 90}deg) scale(${zoomScale})`;
                trainRotatorsRef.current.set(pos.id, wrapper);
              }

              if (activeSelectedId === pos.id) {
                el.classList.add('selected-train');
              }

              el.onclick = handleClick;
            }
          });

          trainMarkersRef.current.set(pos.id, marker);
        }
      });

      // Remove Metros that are no longer active
      existingIds.forEach(id => {
        trainMarkersRef.current.get(id)?.remove();
        trainMarkersRef.current.delete(id);
        trainBearingsRef.current.delete(id);
        trainRotatorsRef.current.delete(id);
      });
      
      // Keep loop running
      scheduleNextTick();
    };

    // Defer first train sweep briefly so initial map tiles and controls paint cleanly first
    let trainAnimCancelled = false;
    const startTimerId = setTimeout(() => {
      void Promise.all([loadTimetableModule(), loadRouteSegmentsData()]).then(() => {
        if (!trainAnimCancelled) {
          animationFrameId = requestAnimationFrame(animateTrains);
        }
      });
    }, 250);

    return () => {
      trainAnimCancelled = true;
      clearTimeout(startTimerId);
      clearTimeout(tickTimerId);
      cancelAnimationFrame(animationFrameId);
    };
  }, []);

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    // Ahmedabad & Gandhinagar bounds - restrict panning to this specific region to prevent loading unnecessary black chunks
    const ahmedabadBounds = L.latLngBounds(
      [22.8, 72.4],   // Southwest corner (South of APMC/Ahmedabad)
      [23.3, 72.75]   // Northeast corner (North of GIFT City/Gandhinagar)
    );

    const map = L.map(mapContainerRef.current, {
      zoomControl: false,
      scrollWheelZoom: true,
      minZoom: 11,
      maxBounds: ahmedabadBounds,
      maxBoundsViscosity: 1.0
    });

    // Apply target station/line/route or whole-network overview BEFORE controls and base tile layer attach,
    // computing initial bounds ONCE to avoid double _resetView/getSize reflows and discarded Zoom-12 tiles.
    const urlParams = new URLSearchParams(window.location.search);
    const seoInitial = resolveSeoPathname(window.location.pathname);
    const targetStationId = urlParams.get('station') || urlParams.get('st') || seoInitial.stationId;
    const targetLineKey = slugToLineKey(urlParams.get('line') || '') || seoInitial.lineKey;

    let initialNetworkFitted = false;
    let initialViewApplied = false;
    if (targetLineKey && lineStations[targetLineKey]?.length) {
      const lineCoords = lineStations[targetLineKey]
        .map(id => stations[id]?.coordinates)
        .filter((c): c is [number, number] => Boolean(c));
      if (lineCoords.length > 0) {
        map.fitBounds(L.latLngBounds(lineCoords), { padding: [55, 55], animate: false });
        initialViewApplied = true;
      }
    } else if (targetStationId && stations[targetStationId]) {
      map.setView(stations[targetStationId].coordinates, 15, { animate: false });
      initialViewApplied = true;
    } else if (seoInitial.routePair) {
      const parsed = seoInitial.routePair;
      if (stations[parsed.fromId] && stations[parsed.toId]) {
        const bounds = L.latLngBounds([
          stations[parsed.fromId].coordinates,
          stations[parsed.toId].coordinates,
        ]);
        map.fitBounds(bounds, { padding: [50, 50], animate: false });
        initialViewApplied = true;
      }
    } else if (!wasLocationRequested() && !hasLocationWorkedBefore()) {
      const allCoords = Object.values(stations).map(s => s.coordinates);
      if (allCoords.length > 0) {
        map.fitBounds(L.latLngBounds(allCoords), { padding: [50, 50], animate: false });
        initialNetworkFitted = true;
        initialViewApplied = true;
      }
    }
    if (!initialViewApplied) {
      map.setView(CENTER, DEFAULT_ZOOM, { animate: false });
    }

    // Dynamic zoom state for decluttering station labels and sizing trains.
    // Non-hub labels are deferred until zoom >= 13 so startup avoids mounting 40 invisible DOM markers.
    const nonHubLabelsLayer = L.layerGroup();
    const pendingNonHubLabels: L.Marker[] = [];
    let nonHubLabelsAttached = false;
    let activeZoomTier = '';
    const updateZoomState = () => {
      const currentZoom = map.getZoom();
      const el = mapContainerRef.current;
      if (!el) return;
      const nextTier = currentZoom <= 12 ? 'low' : currentZoom <= 14 ? 'mid' : 'high';
      if (nextTier !== activeZoomTier) {
        activeZoomTier = nextTier;
        el.classList.toggle('map-zoom-low', nextTier === 'low');
        el.classList.toggle('map-zoom-mid', nextTier === 'mid');
        el.classList.toggle('map-zoom-high', nextTier === 'high');
      }
      if (currentZoom > 12 && !nonHubLabelsAttached && pendingNonHubLabels.length > 0) {
        nonHubLabelsAttached = true;
        pendingNonHubLabels.forEach((lbl) => nonHubLabelsLayer.addLayer(lbl));
        nonHubLabelsLayer.addTo(map);
      }
    };
    map.on('zoomend', updateZoomState);
    updateZoomState();

    // Collapse panel only on direct map background click (not on station markers, drag, or zoom)
    map.on('click', () => {
      // Only collapse if we didn't just click a station marker
      setTimeout(() => {
        if (!stationClickedRef.current) {
          setIsPanelExpanded(false);
          setSelectedStation(null);
        }
        stationClickedRef.current = false;
      }, 10);
    });

    // Right-click (contextmenu) for desktop
    map.on('contextmenu', (e: L.LeafletMouseEvent) => {
      e.originalEvent.preventDefault();
      handleLocationSelect(e.latlng.lat, e.latlng.lng, 'Dropped Pin');
    });

    // Long press for mobile
    let longPressTimer: ReturnType<typeof setTimeout> | null = null;
    let longPressTriggered = false;

    const mapContainer = map.getContainer();
    
    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      longPressTriggered = false;
      const touch = e.touches[0];
      
longPressTimer = setTimeout(() => {
         longPressTriggered = true;
         const point = map.containerPointToLatLng([touch.clientX - mapContainer.getBoundingClientRect().left, touch.clientY - mapContainer.getBoundingClientRect().top]);
         handleLocationSelect(point.lat, point.lng, 'Dropped Pin');
         // Vibrate feedback if available
         if (navigator.vibrate) navigator.vibrate(50);
       }, 500);
    };

    const onTouchEnd = () => {
      if (longPressTimer) {
        clearTimeout(longPressTimer);
        longPressTimer = null;
      }
    };

    const onTouchMove = () => {
      if (longPressTimer) {
        clearTimeout(longPressTimer);
        longPressTimer = null;
      }
    };

    mapContainer.addEventListener('touchstart', onTouchStart, { passive: true });
    mapContainer.addEventListener('touchend', onTouchEnd);
    mapContainer.addEventListener('touchmove', onTouchMove, { passive: true });

    mapRef.current = map;

    // Create custom panes for layering
    map.createPane('routes');
    map.createPane('stations');
    map.createPane('Metros');
    map.createPane('labels');
    map.getPane('routes')!.style.zIndex = '400';
    map.getPane('stations')!.style.zIndex = '450';
    map.getPane('Metros')!.style.zIndex = '650'; // Ensure Metros are above everything
    map.getPane('Metros')!.style.pointerEvents = 'auto';
    map.getPane('labels')!.style.zIndex = '460';
    map.getPane('labels')!.style.pointerEvents = 'none'; // Labels shouldn't block clicks

    // OSM tiles (single host); failed tiles fall back to the keyless HOT style.
    addBaseTileLayer(map, {
      updateWhenIdle: true, // Loads tiles when pan settles rather than thrashing on every touch subpixel
      keepBuffer: 3 // Keeps 49 tiles in memory instead of 625 tiles, saving massive RAM and GPU memory
    });

    // Mount zoom control before first map frame so bottom-right attribution does not reflow later (CLS 0).
    L.control.zoom({ position: 'bottomright' }).addTo(map);

    // Defer vector routes and station markers into small tasks so tile HTTP fetches
    // start immediately and mounting 107 SVG paths + 69 markers stays under the 50ms TBT ceiling.
    let overlaysDisposed = false;
    let markersTimerId: ReturnType<typeof setTimeout> | undefined;
    const overlaySubTimers: ReturnType<typeof setTimeout>[] = [];
    const scheduleOverlayStep = (fn: () => void) => {
      const id = setTimeout(() => {
        if (!overlaysDisposed && mapRef.current) fn();
      }, 0);
      overlaySubTimers.push(id);
    };
    const overlaysTimerId = setTimeout(() => {
      void loadRouteSegmentsData().then((staticRouteSegments) => {
        if (overlaysDisposed || !mapRef.current) return;

      // Render metro routes directly from staticRouteSegments (zero network latency, single source of track geometry)
    const blueFeatures: GeoJSON.Feature[] = [];
    const redFeatures: GeoJSON.Feature[] = [];
    const greenFeatures: GeoJSON.Feature[] = [];
    const purpleFeatures: GeoJSON.Feature[] = [];

    for (const [key, seg] of Object.entries(staticRouteSegments)) {
      const [fromId, toId] = key.split('-');
      if (!fromId || !toId || !seg?.geometry?.length) continue;

      const coords = (seg.geometry as [number, number][]).map(([lat, lng]) => [lng, lat]);
      const feature: GeoJSON.Feature = {
        type: 'Feature',
        properties: { segment: key },
        geometry: {
          type: 'LineString',
          coordinates: coords as unknown as GeoJSON.Position[],
        },
      };

      if (lineStations.blue.includes(fromId) && lineStations.blue.includes(toId)) {
        blueFeatures.push(feature);
      } else if (lineStations.purple.includes(fromId) && lineStations.purple.includes(toId)) {
        purpleFeatures.push(feature);
      } else if (lineStations.green.includes(fromId) && lineStations.green.includes(toId)) {
        greenFeatures.push(feature);
      } else if (lineStations.red.includes(fromId) && lineStations.red.includes(toId)) {
        redFeatures.push(feature);
      }
    }

    const addRouteLayer = (features: GeoJSON.Feature[], color: string) => {
      if (!features.length) return null;
      return L.geoJSON({ type: 'FeatureCollection', features } as GeoJSON.FeatureCollection, {
        pane: 'routes',
        style: {
          color,
          weight: 5,
          opacity: 0.85,
          lineCap: 'round',
          lineJoin: 'round',
        },
      }).addTo(map);
    };

    const blueLayer = addRouteLayer(blueFeatures, LINE_COLORS.blue);
    if (blueLayer) lineLayersRef.current.set('blue', blueLayer);
    const purpleLayer = addRouteLayer(purpleFeatures, LINE_COLORS.purple);
    if (purpleLayer) lineLayersRef.current.set('purple', purpleLayer);

    // Yield between GeoJSON batches so mobile main thread stays under LongTask ceiling and tile fetches/input interleave
    scheduleOverlayStep(() => {
      const redLayer = addRouteLayer(redFeatures, LINE_COLORS.red);
      if (redLayer) lineLayersRef.current.set('red', redLayer);
      const greenLayer = addRouteLayer(greenFeatures, LINE_COLORS.green);
      if (greenLayer) lineLayersRef.current.set('green', greenLayer);

      // Apply initial active line highlight once all 4 route layers are mounted
      const initialActiveLine = activeLineKeyRef.current;
      if (initialActiveLine && lineLayersRef.current.size > 0) {
        lineLayersRef.current.forEach((layer, key) => {
          layer.setStyle(
            key === initialActiveLine
              ? { weight: 6.5, opacity: 1 }
              : { weight: 4, opacity: 0.22 }
          );
          if (key === initialActiveLine) {
            layer.bringToFront();
          }
        });
      }

      // Yield after GeoJSON vector layers before mounting 54 station + hub label DOM markers
      markersTimerId = setTimeout(() => {
      if (overlaysDisposed || !mapRef.current) return;

      // Draw station markers in one batched LayerGroup to avoid repeated layout passes during mount
      const stationsGroup = L.layerGroup();
    const hubLabelsGroup = L.layerGroup();
    const createdStationNodes: { marker: L.Marker; station: Station }[] = [];

    Object.values(stations).forEach(station => {
      const color = getStationColor(station);
      const isInterchange = station.isInterchange;
      const isUnderground = station.isUnderground;

      const isHub = station.isInterchange || ['apmc', 'thaltej_gam', 'vastral_gam', 'mahatma_mandir', 'gift_city', 'kalupur'].includes(station.id);
      const stationIcon = L.divIcon({
        className: 'station-marker-container',
        html: `
          <div class="station-marker-rect ${isInterchange ? 'interchange' : ''} ${isUnderground ? 'underground' : ''}" 
               style="background-color: ${color}">
            ${isInterchange ? `<div class="interchange-inner" style="background-color: ${LINE_COLORS[station.lines[0]]}"></div>` : ''}
          </div>
        `,
        iconSize: [44, 44],
        iconAnchor: [22, 22],
      });

      const marker = L.marker(station.coordinates, {
        pane: 'stations',
        icon: stationIcon,
        alt: `${station.name} Metro Station`,
        zIndexOffset: station.isInterchange ? 50 : 0
      });
      stationsGroup.addLayer(marker);
      stationMarkersRef.current.set(station.id, marker);
      createdStationNodes.push({ marker, station });

      // Station label (visual overlay only; interactive button is the station marker above)
      const labelIcon = L.divIcon({
        className: `station-label ${isHub ? 'hub-label' : ''}`,
        html: `<div aria-hidden="true" class="station-name ${station.isUnderground ? 'underground' : ''} ${station.isInterchange ? 'interchange' : ''}">${getStationName(station, language)}</div>`,
        iconSize: [100, 20],
        iconAnchor: [50, -8],
      });

      const labelMarker = L.marker(station.coordinates, {
        pane: 'labels',
        icon: labelIcon,
        interactive: false,
        keyboard: false,
      });

      if (isHub || map.getZoom() > 12) {
        hubLabelsGroup.addLayer(labelMarker);
      } else {
        pendingNonHubLabels.push(labelMarker);
      }

      stationLabelsRef.current.set(station.id, labelMarker);

      // Click handler — immediate visual state + deferred map pan for low INP
      marker.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        if ('vibrate' in navigator) {
          navigator.vibrate(30);
        }
        stationClickedRef.current = true;
        React.startTransition(() => {
          setSelectedStation(station);
          setIsPanelExpanded(true);
        });
        requestAnimationFrame(() => {
          map.setView(station.coordinates, 15);
          if (window.innerWidth <= 768) {
            map.panBy([0, 95], { animate: true });
          }
          try {
            track('station_tap', { stationId: station.id, stationName: station.name, source: 'map_marker' });
            trackStationClick(station.id, 'map');
          } catch {
            // Ignore analytics in dev/offline
          }
        });
      });
    });

    stationsGroup.addTo(map);
    hubLabelsGroup.addTo(map);
    createdStationNodes.forEach(({ marker, station }) => {
      marker.getElement()?.setAttribute('aria-label', `${getStationName(station, languageRef.current)} Metro Station`);
    });

    // Notify startup splash that map and stations are mounted and ready
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('ahm-map-ready'));
    }
    }, 0);
    });
      });
    }, 0);

    // User location: started only when permission is already granted, when location worked on a
    // previous visit, or when the user asks (welcome CTA / Locate button) — never as a cold
    // permission prompt on first load. The watch is paused while the app is in the background.
    let geoCleanup: (() => void) | null = null;
    if ('geolocation' in navigator) {
      let isFirstPosition = true;
      let hasPosition = false;
      let networkFitDone = initialNetworkFitted;
      let geoStarted = false;
      let geoDisposed = false;
      let lastStatePushAt = 0;
      let lastPushedLat = 0;
      let lastPushedLng = 0;

      // Without a user position, show the whole network instead of the default city-centre view.
      const fitNetworkIfNoTarget = () => {
        if (networkFitDone || hasPosition || targetStationId || targetLineKey || seoInitial.routePair) return;
        networkFitDone = true;
        const allCoords = Object.values(stations).map(s => s.coordinates);
        if (allCoords.length > 0) {
          map.fitBounds(L.latLngBounds(allCoords), { padding: [50, 50] });
        }
      };

      const onPositionAcquired = (position: GeolocationPosition) => {
        hasPosition = true;
        markLocationWorked();
        const { latitude, longitude } = position.coords;
        if (!targetStationId) {
          handleLocationUpdate(latitude, longitude);
        } else {
          setUserLocation([latitude, longitude]);
          updateNearestStation(latitude, longitude);
        }
      };

      const onWatchPosition = (position: GeolocationPosition) => {
        const { latitude, longitude } = position.coords;

        if (isFirstPosition) {
          isFirstPosition = false;
          onPositionAcquired(position);
          return;
        }

        if (position.coords.accuracy > 30) {
          const farMoved =
            Math.abs(latitude - lastPushedLat) > 0.0005 ||
            Math.abs(longitude - lastPushedLng) > 0.0005;
          if (!farMoved) return;
        }

        const now = Date.now();
        const movedEnough =
          Math.abs(latitude - lastPushedLat) > 0.0001 ||
          Math.abs(longitude - lastPushedLng) > 0.0001;
        if (now - lastStatePushAt > 2000 && movedEnough) {
          lastStatePushAt = now;
          lastPushedLat = latitude;
          lastPushedLng = longitude;
          setUserLocation([latitude, longitude]);
          if (userMarkerRef.current) {
            userMarkerRef.current.setLatLng([latitude, longitude]);
          }
          if (userPulseRef.current) {
            userPulseRef.current.setLatLng([latitude, longitude]);
          }
        }
      };

      const onWatchError = (error: GeolocationPositionError) => {
        console.debug('Geolocation watch unavailable:', error.message);
        fitNetworkIfNoTarget();
      };

      const startWatch = () => {
        if (geoWatchIdRef.current !== null || geoDisposed) return;
        geoWatchIdRef.current = navigator.geolocation.watchPosition(onWatchPosition, onWatchError, {
          enableHighAccuracy: false,
          timeout: 12000,
          maximumAge: 300000
        });
      };

      const stopWatch = () => {
        if (geoWatchIdRef.current !== null) {
          navigator.geolocation.clearWatch(geoWatchIdRef.current);
          geoWatchIdRef.current = null;
        }
      };

      const startGeolocation = () => {
        if (geoStarted || geoDisposed) return;
        geoStarted = true;

        // 1. Quick initial fix for instant nearest-station display
        navigator.geolocation.getCurrentPosition(
          onPositionAcquired,
          (err) => {
            console.debug('Initial getCurrentPosition unavailable:', err.message);
          },
          {
            enableHighAccuracy: true,
            timeout: 10000,
            maximumAge: 180000,
          }
        );

        // 2. Continuous tracking while the app is visible
        if (!document.hidden) startWatch();
      };

      const onVisibilityChange = () => {
        if (!geoStarted) return;
        if (document.hidden) stopWatch();
        else startWatch();
      };

      let permissionStatus: PermissionStatus | null = null;
      const onPermissionChange = () => {
        if (permissionStatus?.state === 'granted') startGeolocation();
      };

      document.addEventListener('visibilitychange', onVisibilityChange);
      window.addEventListener(LOCATION_REQUEST_EVENT, startGeolocation);

      if (wasLocationRequested() || hasLocationWorkedBefore() || !navigator.permissions?.query) {
        // User already asked, location worked before (e.g. Android app with delegated permission),
        // or no Permissions API to check — start as before.
        startGeolocation();
      } else {
        navigator.permissions.query({ name: 'geolocation' as PermissionName })
          .then((status) => {
            if (geoDisposed) return;
            permissionStatus = status;
            if (status.state === 'granted') {
              startGeolocation();
            } else {
              fitNetworkIfNoTarget();
              status.addEventListener('change', onPermissionChange);
            }
          })
          .catch(() => startGeolocation());
      }

      geoCleanup = () => {
        geoDisposed = true;
        stopWatch();
        document.removeEventListener('visibilitychange', onVisibilityChange);
        window.removeEventListener(LOCATION_REQUEST_EVENT, startGeolocation);
        permissionStatus?.removeEventListener('change', onPermissionChange);
      };
    }

    return () => {
      overlaysDisposed = true;
      clearTimeout(overlaysTimerId);
      clearTimeout(markersTimerId);
      overlaySubTimers.forEach(clearTimeout);
      geoCleanup?.();
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
      userMarkerRef.current = null;
      userPulseRef.current = null;
    };
    // `language` intentionally omitted: including it tears down and rebuilds the
    // whole map on every language switch. The label-swap effect above (~line 200)
    // already updates station labels in place.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handleLocationUpdate, handleLocationSelect, updateNearestStation]);

  const handleClosePanel = useCallback(() => {
    setSelectedStation(null);
    setIsPanelExpanded(false);
  }, []);

  const handleToggleExpand = useCallback(() => {
    setIsPanelExpanded(prev => !prev);
  }, []);

  const handleOpenRoutePlanner = useCallback(() => {
    setActiveGuide(null);
    setActiveLineKey(null);
    setIsRoutePlannerOpen(true);
    setIsPanelExpanded(false);
  }, []);

  return (
    <main className="w-full h-full absolute inset-0" aria-label="Ahmedabad Metro live map and route planner">
      <h1 className="sr-only">AhmMetro — Ahmedabad Metro Live Map, Route Planner, Timings &amp; Fares</h1>
      <style>{`
        .station-label {
          background: transparent;
          border: none;
          pointer-events: none;
          transition: opacity 0.25s ease;
        }
        .map-zoom-low .station-label:not(.hub-label) {
          opacity: 0;
          pointer-events: none;
        }
        .map-zoom-low .station-label.hub-label {
          opacity: 0.95;
        }
        .station-name {
          font-size: 10px;
          font-weight: 500;
          color: hsl(var(--foreground));
          text-align: center;
          white-space: nowrap;
          text-shadow: 
            1px 1px 0 hsl(var(--background)),
            -1px 1px 0 hsl(var(--background)),
            1px -1px 0 hsl(var(--background)),
            -1px -1px 0 hsl(var(--background)),
            0 1px 0 hsl(var(--background)),
            0 -1px 0 hsl(var(--background)),
            1px 0 0 hsl(var(--background)),
            -1px 0 0 hsl(var(--background));
        }
        .station-name.underground {
          font-style: italic;
        }
        .station-name.interchange {
          font-weight: 700;
          font-size: 11px;
        }
        /* Dark map = inverted OSM tiles. A real dark tile set would be cheaper on the GPU, but the
           free keyless option (CARTO) now serves "API KEY REQUIRED" watermarks. */
        .dark .leaflet-tile-pane {
          filter: invert(1) hue-rotate(180deg) brightness(0.95) contrast(0.9);
        }
        .dark .leaflet-container {
          background: hsl(222.2 84% 4.9%);
        }
        .train-tooltip {
          background: hsl(var(--background) / 0.95);
          border: 1px solid hsl(var(--border));
          border-radius: 4px;
          padding: 2px 6px;
          font-size: 10px;
          font-weight: 500;
          color: hsl(var(--foreground));
          box-shadow: 0 2px 4px rgba(0,0,0,0.1);
        }
        .train-tooltip::before {
          display: none;
        }
        .train-marker-icon {
          background: transparent !important;
          border: none !important;
          cursor: pointer !important;
          pointer-events: auto !important;
          z-index: 1000 !important;
          display: flex !important;
          align-items: center !important;
          justify-content: center !important;
          overflow: visible !important;
          transition: opacity 0.25s ease, filter 0.25s ease;
        }
        .train-marker-inner {
          position: relative;
          width: 68px;
          height: 24px;
          overflow: visible;
        }
        .train-marker-icon.selected-train .train-icon-wrapper {
          filter: drop-shadow(0 0 10px rgba(59, 130, 246, 0.95)) drop-shadow(0 3px 7px rgba(0, 0, 0, 0.6)) !important;
          z-index: 1050;
        }
        .train-marker-icon svg,
        .train-marker-icon svg * {
          pointer-events: none !important;
        }
        .train-icon-wrapper {
          filter: drop-shadow(0 2px 5px rgba(0, 0, 0, 0.45));
          cursor: pointer !important;
          pointer-events: auto !important;
          will-change: transform;
          transform-origin: center center;
          transition: filter 0.2s ease;
        }
        .train-icon-wrapper:hover {
          filter: drop-shadow(0 3px 8px rgba(0, 0, 0, 0.65));
        }
        .train-icon-wrapper svg {
          display: block;
          pointer-events: auto !important;
          cursor: pointer !important;
        }
        .leaflet-pane.leaflet-Metros-pane {
          pointer-events: auto !important;
        }
        .leaflet-pane.leaflet-Metros-pane .leaflet-marker-icon {
          pointer-events: auto !important;
        }
        
        /* Ensure map is always clickable */
        .leaflet-container {
          pointer-events: auto !important;
        }
        
        /* Ensure markers are clickable */
        .leaflet-marker-pane,
        .leaflet-pane {
          pointer-events: auto !important;
        }
      `}</style>

      <div ref={mapContainerRef} className="w-full h-full" style={{ pointerEvents: 'auto', contain: 'layout style' }} />

      <SearchBar onLocationSelect={handleLocationSelect} onStationSelect={handleStationSelect} />
      <SideMenu
        onOpenRoutePlanner={(origin, destination) => {
          setActiveGuide(null);
          setActiveLineKey(null);
          if (origin && destination) {
            setRoutePlannerOrigin(origin);
            setRoutePlannerDestination(destination);
          } else {
            // Default the journey start to the user's nearest station.
            setRoutePlannerOrigin(nearestStation?.id);
            setRoutePlannerDestination(undefined);
          }
          setIsRoutePlannerOpen(true);
        }}
        onOpenGuide={(guide) => {
          trackAction('guide_open');
          setIsRoutePlannerOpen(false);
          setIsFriendsViewerOpen(false);
          setActiveLineKey(null);
          setActiveGuide(guide);
          setIsPanelExpanded(false);
        }}
      />

      {/* Active Metros indicator */}
      {activeTrainCount > 0 && (
        <div className="fixed top-20 left-4 z-[1000] bg-background/70 backdrop-blur-md rounded-lg px-3 py-2 shadow-lg border border-border flex items-center gap-2 animate-fade-in pointer-events-none">
          <div className="relative">
            <div className="w-3 h-3 bg-green-500 rounded-full" />
            <div className="absolute inset-0 w-3 h-3 bg-green-500 rounded-full animate-ping opacity-75" />
          </div>
          <span className="text-sm font-medium">
            {t('map.metrosRunning', language).replace('{count}', String(activeTrainCount))}
          </span>
        </div>
      )}

      {/* Minimized Friend's Ride Re-open Pill */}
      {friendsJourneyData && !isFriendsViewerOpen && !isRoutePlannerOpen && (
        <div
          className={cn(
            'fixed left-4 z-[1000] max-w-[calc(100vw-2rem)] glass-panel rounded-xl shadow-lg border border-primary/30 flex items-center gap-2 pl-3 pr-1.5 py-1.5 pointer-events-auto animate-in fade-in duration-200',
            activeTrainCount > 0 ? 'top-[126px]' : 'top-20'
          )}
        >
          <button
            type="button"
            onClick={async () => {
              const { planRouteWithDeparture, getDayType } = await import('@/lib/routePlanner');
              const restored = planRouteWithDeparture(
                friendsJourneyData.origin,
                friendsJourneyData.dest,
                friendsJourneyData.depMins,
                friendsJourneyData.dayType || getDayType()
              );
              if (restored) setPlannedRoute(restored);
              setIsFriendsViewerOpen(true);
            }}
            className="flex items-center gap-2 min-w-0 text-left hover:opacity-85 transition-opacity"
          >
            <Share2 className="w-4 h-4 text-primary flex-shrink-0" />
            <span className="text-xs font-bold text-foreground truncate">
              {t('friendsJourney.viewFriendPill', language)}:{' '}
              {getStationName(stations[friendsJourneyData.dest], language)}
              {friendsJourneyData.arrivalTime
                ? ` · ~${formatMinutes12h(getStationExitMinutes(parseTimeToMinutes(friendsJourneyData.arrivalTime)))}`
                : ''}
            </span>
          </button>
          <button
            type="button"
            aria-label={t('common.close', language)}
            onClick={() => {
              setFriendsJourneyData(null);
              setPlannedRoute(null);
            }}
            className="p-1 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground transition-colors flex-shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {(friendsJourneyData || isFriendsViewerOpen) && (
        <React.Suspense fallback={null}><FriendsJourneyViewer
          isOpen={isFriendsViewerOpen}
          onMinimize={() => setIsFriendsViewerOpen(false)}
          onClose={() => {
            setIsFriendsViewerOpen(false);
            setFriendsJourneyData(null);
            setPlannedRoute(null);
          }}
          data={friendsJourneyData}
          nearestStation={nearestStation}
          onCoordinate={(customDest, customOrigin) => {
            trackAction('coordinate_open');
            setIsFriendsViewerOpen(false);
            setIsCoordinating(true);
            setRoutePlannerDestination(customDest || friendsJourneyData?.dest);
            if (customOrigin) {
              setRoutePlannerOrigin(customOrigin);
            } else if (nearestStation) {
              setRoutePlannerOrigin(nearestStation.id);
            }
            setIsRoutePlannerOpen(true);
          }}
        /></React.Suspense>
      )}

      {/* Mounted on first open, then kept mounted so its state survives close/reopen as before */}
      {(isRoutePlannerOpen || hasOpenedRoutePlanner) && (
        <React.Suspense fallback={null}>
          <RoutePlanner
            isOpen={isRoutePlannerOpen}
            onClose={handleCloseRoutePlanner}
            onRouteChange={handleRouteChange}
            initialOrigin={routePlannerOrigin}
            initialDestination={routePlannerDestination}
            isCoordinating={isCoordinating}
            sharedSegments={friendsJourneyData?.segments}
            friendDepMins={friendsJourneyData?.depMins}
            friendOrigin={friendsJourneyData?.origin}
            friendDestination={friendsJourneyData?.dest}
            friendArrivalTime={friendsJourneyData?.arrivalTime}
            friendDayType={friendsJourneyData?.dayType}
            onOpenFriendsViewer={friendsJourneyData ? async () => {
              setIsRoutePlannerOpen(false);
              setIsCoordinating(false);
              const { planRouteWithDeparture, getDayType } = await import('@/lib/routePlanner');
              const restored = planRouteWithDeparture(
                friendsJourneyData.origin,
                friendsJourneyData.dest,
                friendsJourneyData.depMins,
                friendsJourneyData.dayType || getDayType()
              );
              if (restored) setPlannedRoute(restored);
              setIsFriendsViewerOpen(true);
            } : undefined}
            nearestStation={nearestStation}
          />
        </React.Suspense>
      )}

      {!(activeGuide || activeLineKey) && (
        <BottomPanel
          selectedStation={selectedStation}
          nearestStation={nearestStation}
          distance={selectedStation ? null : nearestDistance}
          walkingTime={selectedStation ? null : nearestWalkingTime}
          onClose={handleClosePanel}
          isExpanded={isPanelExpanded}
          onToggleExpand={handleToggleExpand}
          onLocate={handleLocationUpdate}
          onPlanRoute={handlePlanRouteFromStation}
          onOpenRoutePlanner={handleOpenRoutePlanner}
          userLocation={userLocation}
          searchedLocation={searchedLocation}
        />
      )}

      {(activeGuide || activeLineKey) && (
        <React.Suspense fallback={null}>
          <TransitGuideDrawer
            activeGuide={activeGuide}
            activeLineKey={activeLineKey}
            onSelectGuide={(guide) => {
              if (guide) trackAction('guide_open');
              setActiveLineKey(null);
              setActiveGuide(guide);
            }}
            onSelectLine={(line) => {
              if (line) trackAction('guide_open');
              setActiveLineKey(line);
              if (line) setActiveGuide(null);
            }}
            onSelectStation={(stationId) => {
              const st = stations[stationId];
              if (!st) return;
              trackStationClick(st.id, 'guide');
              setActiveGuide(null);
              setActiveLineKey(null);
              setSelectedStation(st);
              setIsPanelExpanded(true);
              if (mapRef.current) {
                mapRef.current.setView(st.coordinates, 15, { animate: true });
              }
            }}
            onPlanRoute={(originId, destId) => {
              setActiveGuide(null);
              setActiveLineKey(null);
              setRoutePlannerOrigin(originId || nearestStation?.id);
              setRoutePlannerDestination(destId);
              setIsRoutePlannerOpen(true);
              setIsPanelExpanded(false);
            }}
            onClose={() => {
              setActiveGuide(null);
              setActiveLineKey(null);
            }}
          />
        </React.Suspense>
      )}

      {joinRide.isOpen && (
        <React.Suspense fallback={null}><JoinRideDialog
          isOpen={joinRide.isOpen}
          onClose={() => setJoinRide(prev => ({ ...prev, isOpen: false }))}
          trainId={joinRide.trainId}
          initialDestination={joinRide.destination}
          onNavigate={() => {
            setJoinRide(prev => ({ ...prev, isOpen: false }));
          }}
        /></React.Suspense>
      )}

      {/* Commute Card */}
      {commuteCard?.show && (
        <React.Suspense fallback={null}><CommuteCard
          fromStation={commuteCard.fromStation}
          toStation={commuteCard.toStation}
          walkingTime={commuteCard.walkingTime}
          onDismiss={() => {
            commuteCardShownRef.current = false;
            markCommuteCardShown(commuteCard.direction);
            setCommuteCard(null);
          }}
          onPlanRoute={() => {
            commuteCardShownRef.current = false;
            markCommuteCardShown(commuteCard.direction);
            setRoutePlannerOrigin(commuteCard.fromStation.id);
            setRoutePlannerDestination(commuteCard.toStation.id);
            setIsRoutePlannerOpen(true);
            setCommuteCard(null);
          }}
        /></React.Suspense>
      )}

      {/* Train Share Popup */}
      {selectedTrain && (() => {
        const livePos = latestPositionsRef.current.get(selectedTrain.id);
        const isMoving = livePos ? livePos.status === 'moving' : true;
        const progressPercent = livePos ? Math.max(5, Math.min(95, Math.round(livePos.progress * 100))) : 50;
        const fromStation = stations[selectedTrain.fromStationId];
        const toStation = stations[selectedTrain.toStationId];
        const lineColor = LINE_COLORS[selectedTrain.line as keyof typeof LINE_COLORS] || '#2563EB';
        const selectedSchedule = cachedTimetableMod?.trainSchedules.find(s => s.id === selectedTrain.id);

        return (
          <div className="fixed inset-0 z-[2000] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/40 backdrop-blur-sm" onClick={() => setSelectedTrain(null)}>
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="train-popup-title"
              className="bg-background rounded-t-3xl sm:rounded-2xl shadow-2xl border border-border max-w-sm w-full overflow-hidden animate-in slide-in-from-bottom-5 sm:zoom-in-95 duration-200 safe-p-bottom"
              onClick={e => e.stopPropagation()}
            >
              {/* Header with aerodynamic train theme */}
              <div 
                className="p-4 text-white relative overflow-hidden"
                style={{ backgroundColor: lineColor }}
              >
                <div className="absolute right-0 bottom-0 opacity-10 pointer-events-none translate-x-4 translate-y-2">
                  <Train size={110} />
                </div>
                <div className="flex items-center justify-between relative z-10">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 bg-white/20 backdrop-blur-sm rounded-xl flex items-center justify-center">
                      <Train size={22} className="text-white" />
                    </div>
                    <div>
                      <h3 id="train-popup-title" className="font-bold text-lg leading-tight">
                        {(() => {
                          if (selectedSchedule && selectedSchedule.stations.length > 1) {
                            const originSt = stations[selectedSchedule.stations[0]];
                            const destSt = stations[selectedSchedule.stations[selectedSchedule.stations.length - 1]];
                            const lineBase = t(`route.${selectedTrain.line}Line` as Parameters<typeof t>[0], language);
                            if (originSt && destSt) {
                              return `${lineBase} (${getStationName(originSt, language)} ↔ ${getStationName(destSt, language)})`;
                            }
                          }
                          return t(`line.${selectedTrain.line}` as Parameters<typeof t>[0], language);
                        })()}
                      </h3>
                      <p className="text-xs text-white/85 font-medium mt-0.5">
                        {t('map.towards', language)}{' '}
                        {(() => {
                          const destSt = selectedSchedule ? stations[selectedSchedule.stations[selectedSchedule.stations.length - 1]] : null;
                          return destSt ? getStationName(destSt, language) : selectedTrain.destination;
                        })()}
                      </p>
                    </div>
                  </div>
                  <button 
                    onClick={() => setSelectedTrain(null)}
                    className="p-2 min-w-[44px] min-h-[44px] flex items-center justify-center hover:bg-white/20 rounded-full transition-colors cursor-pointer"
                    aria-label={t('common.close', language)}
                  >
                    <X size={20} />
                  </button>
                </div>
              </div>
              
              <div className="p-4 space-y-3.5">
                {/* Live Real-Time Segment & Progress Card */}
                <div className="bg-muted/40 p-3 rounded-2xl border border-border/70 space-y-2.5">
                  <div className="flex items-center text-xs">
                    <span className="font-semibold text-foreground flex items-center gap-1.5">
                      <span className={cn("w-2 h-2 rounded-full", isMoving ? "bg-emerald-500" : "bg-amber-500")} />
                      {isMoving ? t('map.liveTrainEnRoute', language) : t('map.liveTrainBoarding', language)} {toStation ? getStationName(toStation, language) : ''}
                    </span>
                  </div>

                  {/* Animated Visual Track Progress Bar */}
                  <div className="space-y-1">
                    <div className="relative h-2 bg-muted/80 rounded-full overflow-hidden">
                      <div 
                        className="absolute top-0 bottom-0 left-0 rounded-full transition-all duration-300"
                        style={{ 
                          width: `${progressPercent}%`,
                          backgroundColor: lineColor
                        }}
                      />
                    </div>
                    <div className="flex justify-between text-[11px] text-muted-foreground font-medium pt-0.5">
                      <span className="truncate max-w-[48%] flex items-center gap-1">
                        <MapPin size={10} className="text-muted-foreground flex-shrink-0" />
                        {fromStation ? getStationName(fromStation, language) : 'Unknown'}
                      </span>
                      <span className="truncate max-w-[48%] text-right font-semibold text-foreground">
                        {toStation ? getStationName(toStation, language) : 'Unknown'}
                      </span>
                    </div>
                  </div>
                </div>
                
                {(() => {
                  const schedule = selectedSchedule;
                  if (schedule) {
                    const currentStationIndex = schedule.stations.indexOf(selectedTrain.fromStationId);
                    const crowd = getCrowdLevel(selectedTrain.line, selectedTrain.id, {
                      stationIndex: currentStationIndex >= 0 ? currentStationIndex : 0,
                      totalStations: schedule.stations.length,
                      stationList: schedule.stations,
                      originStationId: schedule.stations[0],
                      destinationStationId: schedule.stations[schedule.stations.length - 1]
                    });
                    return (
                      <div className="flex items-center justify-between p-2.5 bg-muted/20 rounded-xl border border-border/40 text-xs">
                        <span className="flex items-center gap-1.5 text-muted-foreground font-medium">
                          <Users size={14} className="text-muted-foreground" />
                          {t('map.crowding', language)}
                        </span>
                        <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${crowd.bgClass} ${crowd.textClass}`}>
                          {crowd.label}
                        </span>
                      </div>
                    );
                  }
                  return null;
                })()}

                <p className="text-[11px] text-muted-foreground leading-snug">
                  {t('map.scheduleBased', language)}
                </p>

                <div className="space-y-2 pt-1">
                  <button
                    onClick={() => {
                      trackAction('live_track_click');
                      setLiveTrackingDialogOpen(true);
                    }}
                    className="w-full py-3 px-4 rounded-xl font-semibold text-white flex items-center justify-center gap-2 transition-all hover:opacity-90 active:scale-[0.98] shadow-sm cursor-pointer min-h-[44px]"
                    style={{ backgroundColor: lineColor }}
                  >
                    <Share2 size={18} />
                    {t('map.shareJourney', language)}
                  </button>
                  
                  <button
                    onClick={() => {
                      trackAction('train_details_open');
                      setTrainDetailsDialogOpen(true);
                    }}
                    className="w-full py-3 px-4 rounded-xl font-medium border border-border bg-muted/40 hover:bg-muted text-foreground flex items-center justify-center gap-2 transition-all active:scale-[0.98] cursor-pointer min-h-[44px]"
                  >
                    <Train size={18} />
                    {t('map.viewMetroDetails', language)}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Metro Details Dialog */}
      {selectedTrain && trainDetailsDialogOpen && (
        <React.Suspense fallback={null}>
          <TrainDetailsDialog
            isOpen={trainDetailsDialogOpen}
            onClose={() => {
              setTrainDetailsDialogOpen(false);
              setSelectedTrain(null);
            }}
            trainId={selectedTrain.id}
            line={selectedTrain.line as 'blue' | 'red' | 'green' | 'purple'}
          />
        </React.Suspense>
      )}

      {/* Live Metro Tracking Dialog */}
      {selectedTrain && liveTrackingDialogOpen && (
        <React.Suspense fallback={null}>
          <LiveTrainTrackingDialog
            isOpen={liveTrackingDialogOpen}
            onClose={() => {
              setLiveTrackingDialogOpen(false);
              setSelectedTrain(null);
            }}
            trainId={selectedTrain.id}
            line={selectedTrain.line as 'blue' | 'red' | 'green' | 'purple'}
          />
        </React.Suspense>
      )}
    </main>
  );
};

export default React.memo(MetroMap);
