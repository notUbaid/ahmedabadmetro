import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  CheckCircle2,
  Database,
  Download,
  Eye,
  EyeOff,
  Lock,
  LogOut,
  Radio,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { getStationById, LINE_COLORS } from '@/data/metroData';

type RangeOption = 'today' | '7d' | '30d' | '90d';
type ChartSeriesMode = 'traffic' | 'unique' | 'shares';
type DemandTab = 'routes' | 'shares' | 'stations';
type AcquisitionTab = 'sources' | 'cities' | 'domains' | 'entries';
type ContentTab = 'pages' | 'actions';

interface RankedItem {
  key: string;
  count: number;
}

interface TimelinePoint {
  date: string;
  pageViews: number;
  uniqueVisitors: number;
  routeSearches: number;
  shareClicks: number;
  shareHumanOpens: number;
}

interface StatsResponse {
  configured: boolean;
  range: string;
  latencyMs?: number;
  region?: string;
  generatedAt?: string;
  overview: {
    totalPageViews: number;
    totalUniqueVisitors: number;
    totalRouteSearches: number;
    totalStationClicks: number;
    totalShareClicks: number;
    totalShareHumanOpens: number;
    totalShareBotPreviews: number;
    todayPageViews: number;
    todayUniqueVisitors: number;
    todayRouteSearches: number;
    todayShareClicks: number;
    todayShareHumanOpens: number;
  };
  timeline: TimelinePoint[];
  topRoutes: RankedItem[];
  topStations: RankedItem[];
  topPages: RankedItem[];
  topSharedRoutes: RankedItem[];
  topCities?: RankedItem[];
  topEntryPages?: RankedItem[];
  actions: Record<string, number>;
  dimensions: {
    surface: Record<string, number>;
    os: Record<string, number>;
    browser: Record<string, number>;
    lang: Record<string, number>;
    theme: Record<string, number>;
    referrer: Record<string, number>;
    source?: Record<string, number>;
    country?: Record<string, number>;
    appInstall?: Record<string, number>;
  };
}

const SESSION_KEY = 'ahm_stats_admin_token';

const SURFACE_LABELS: Record<string, { label: string; color: string }> = {
  play_app: { label: 'Play Store App', color: '#10b981' },
  pwa: { label: 'Installed PWA', color: '#8b5cf6' },
  mobile_web: { label: 'Phone Browser', color: '#2563eb' },
  desktop_web: { label: 'Desktop Browser', color: '#64748b' },
};

const OS_LABELS: Record<string, { label: string; color: string }> = {
  android: { label: 'Android', color: '#10b981' },
  ios: { label: 'iPhone / iPad', color: '#3b82f6' },
  desktop: { label: 'Desktop OS', color: '#64748b' },
  other: { label: 'Other', color: '#94a3b8' },
};

const BROWSER_LABELS: Record<string, { label: string; color: string }> = {
  chrome: { label: 'Chrome / WebView', color: '#2563eb' },
  safari: { label: 'Safari', color: '#0ea5e9' },
  samsung: { label: 'Samsung Internet', color: '#6366f1' },
  edge: { label: 'Edge', color: '#0284c7' },
  firefox: { label: 'Firefox', color: '#f97316' },
  other: { label: 'Other', color: '#94a3b8' },
};

const LANG_LABELS: Record<string, string> = {
  en: 'English',
  gu: 'ગુજરાતી',
  hi: 'हिन्दी',
};

const THEME_LABELS: Record<string, string> = {
  light: 'Light',
  dark: 'Dark',
};

const ACTION_LABELS: Record<string, string> = {
  route_search: 'Route Searches',
  station_click: 'Station Taps',
  fare_view: 'Fare Calculations',
  timetable_view: 'Timetable Views',
  share_click: 'Route Share Taps',
  'share:whatsapp': 'WhatsApp Share Taps',
  'share:native_share': 'Mobile System Share Sheet',
  'share:copy_link': 'Copy Route Link Taps',
  'share:coordinate_share': 'Coordinated Trip Shares',
  'share:seo_share': 'SEO Guide Shares',
  gps_near_me: 'GPS "Near Me" Locate',
  walking_route: 'Walking Routes Drawn',
  coordinate_open: 'Coordinate Viewer Opens',
  coordinate_complete: 'Coordinated Trips Synced',
  live_track_click: 'Live Train Map Opens',
  train_details_open: 'Train Schedule Dialogs',
  guide_open: 'Transit Guide Tabs',
  smart_card_on: 'Smart Card Enabled',
  smart_card_off: 'Smart Card Disabled',
  map_open_from_seo: 'SEO -> Live Map Transitions',
  lang_switch: 'Language Switches',
  language_switch: 'Language Switches',
  theme_toggle: 'Dark/Light Toggles',
  pwa_update_accept: 'PWA Updates Applied',
  pwa_installed: 'PWA Home Installs',
  play_store_click: 'Play Store CTA Taps',
  'station_source:map': 'Station Taps (Map Marker)',
  'station_source:search': 'Station Taps (Search)',
  'station_source:guide': 'Station Taps (Guide)',
  'station_source:seo': 'Station Taps (Deep Link)',
};

const SOURCE_LABELS: Record<string, { label: string; color: string }> = {
  google_search: { label: 'Google Search', color: '#2563eb' },
  shared_link: { label: 'Shared Links & WhatsApp', color: '#10b981' },
  direct: { label: 'Direct / Bookmarked', color: '#64748b' },
  play_store_app: { label: 'Play Store App', color: '#059669' },
  ai_search: { label: 'AI Search (ChatGPT / Perplexity)', color: '#8b5cf6' },
  social: { label: 'Social Media', color: '#ec4899' },
  other_search: { label: 'Bing / Other Search', color: '#0ea5e9' },
  referral: { label: 'External Referral Sites', color: '#f59e0b' },
};

const APP_INSTALL_LABELS: Record<string, { label: string; color: string }> = {
  in_play_app: { label: 'Using Play Store App (TWA)', color: '#10b981' },
  has_play_app: { label: 'Play Store App Installed (on Web)', color: '#06b6d4' },
  has_pwa: { label: 'Installed PWA (Home Screen)', color: '#8b5cf6' },
  not_installed: { label: 'Not Installed (Android Chrome)', color: '#f59e0b' },
  unsupported: { label: 'iOS / Uncheckable Browser', color: '#64748b' },
};

const countryDisplay =
  typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function'
    ? new Intl.DisplayNames(['en'], { type: 'region' })
    : null;

function formatCountryLabel(code: string): string {
  const upper = code.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(upper)) return code;
  try {
    return countryDisplay?.of(upper) || upper;
  } catch {
    return upper;
  }
}

function classifyLegacyReferrer(host: string): string {
  const lower = host.toLowerCase();
  if (lower === 'direct') return 'direct';
  if (lower.includes('google') || lower.includes('play.google')) return lower.includes('play.google') ? 'play_store_app' : 'google_search';
  if (lower.includes('whatsapp') || lower.includes('wa.me') || lower.includes('telegram')) return 'shared_link';
  if (/(chatgpt|openai|perplexity|claude|copilot|gemini)/.test(lower)) return 'ai_search';
  if (/(instagram|facebook|t\.co|twitter|x\.com|reddit|linkedin|youtube)/.test(lower)) return 'social';
  if (/(bing\.com|duckduckgo|yahoo)/.test(lower)) return 'other_search';
  return 'referral';
}

const REFERRER_LABELS: Record<string, string> = {
  direct: 'Direct / No Referrer',
  search_google: 'Google Search',
  share_link: 'Shared Route Link',
  social: 'Social Referral',
  referral: 'External Site',
};

function formatHumanKey(raw: string): string {
  return raw
    .replace(/[:_]+/g, ' ')
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function fmtNum(n: number | undefined): string {
  return new Intl.NumberFormat('en-IN').format(n || 0);
}

function fmtShortDate(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [, m, d] = isoDate.split('-');
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[Math.max(0, Number(m) - 1)] || m} ${Number(d)}`;
}

function getLineDotColor(stationId: string): string {
  const st = getStationById(stationId);
  const firstLine = st?.lines?.[0];
  return firstLine ? LINE_COLORS[firstLine] : '#64748b';
}

function formatPairLabel(pairKey: string): string {
  const parts = pairKey.split('->');
  if (parts.length !== 2) return pairKey;
  const fromSt = getStationById(parts[0]);
  const toSt = getStationById(parts[1]);
  return `${fromSt?.name || parts[0]} -> ${toSt?.name || parts[1]}`;
}

function formatPageBadge(path: string): string {
  if (path === '/') return 'App';
  if (path.startsWith('/route/')) return 'Route';
  if (path.startsWith('/station/')) return 'Station';
  if (path.startsWith('/near/') || path === '/places') return 'Place';
  if (path.startsWith('/gu') || path.startsWith('/hi')) return 'i18n';
  return 'Guide';
}

function normalizeDimension(
  map: Record<string, number> | undefined,
  meta?: Record<string, { label: string; color: string }>
): Array<{ key: string; label: string; count: number; pct: number; color: string }> {
  if (!map) return [];
  const entries = Object.entries(map).filter(([, c]) => Number(c) > 0);
  const total = entries.reduce((acc, [, c]) => acc + Number(c), 0) || 1;
  return entries
    .sort((a, b) => Number(b[1]) - Number(a[1]))
    .map(([key, count]) => ({
      key,
      label: meta?.[key]?.label || key,
      count: Number(count),
      pct: Math.round((Number(count) / total) * 100),
      color: meta?.[key]?.color || '#3b82f6',
    }));
}

function TrafficChart({
  timeline,
  mode,
  onModeChange,
}: {
  timeline: TimelinePoint[];
  mode: ChartSeriesMode;
  onModeChange: (m: ChartSeriesMode) => void;
}) {
  const gradId = useId().replace(/:/g, '');
  const containerRef = useRef<HTMLDivElement>(null);
  const [chartWidth, setChartWidth] = useState(860);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const syncWidth = () => {
      const next = Math.round(el.clientWidth);
      if (next >= 240) setChartWidth(next);
    };
    syncWidth();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(syncWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const seriesMeta = useMemo(() => {
    if (mode === 'unique') {
      return {
        primaryLabel: 'Unique Visitors',
        primaryColor: '#10b981',
        secondaryLabel: 'Total Views',
        secondaryColor: '#64748b',
        getPrimary: (p: TimelinePoint) => p.uniqueVisitors,
        getSecondary: (p: TimelinePoint) => p.pageViews,
      };
    }
    if (mode === 'shares') {
      return {
        primaryLabel: 'Share Link Opens',
        primaryColor: '#eab308',
        secondaryLabel: 'Share Clicks',
        secondaryColor: '#3b82f6',
        getPrimary: (p: TimelinePoint) => p.shareHumanOpens,
        getSecondary: (p: TimelinePoint) => p.shareClicks,
      };
    }
    return {
      primaryLabel: 'Page Views',
      primaryColor: '#2563eb',
      secondaryLabel: 'Route Searches',
      secondaryColor: '#f59e0b',
      getPrimary: (p: TimelinePoint) => p.pageViews,
      getSecondary: (p: TimelinePoint) => p.routeSearches,
    };
  }, [mode]);

  const points = timeline.length > 0 ? timeline : [{ date: '', pageViews: 0, uniqueVisitors: 0, routeSearches: 0, shareClicks: 0, shareHumanOpens: 0 }];
  const maxVal = Math.max(
    1,
    ...points.map((p) => Math.max(seriesMeta.getPrimary(p), seriesMeta.getSecondary(p)))
  );
  const hasAnySignal = points.some((p) => seriesMeta.getPrimary(p) > 0 || seriesMeta.getSecondary(p) > 0);

  const width = chartWidth;
  const height = chartWidth < 480 ? 154 : 182;
  const padL = 8;
  const padR = 44;
  const padT = 14;
  const padB = 22;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const getX = (i: number) =>
    points.length <= 1 ? padL + plotW / 2 : padL + (i / (points.length - 1)) * plotW;
  const getY = (val: number) => padT + plotH - (Math.max(0, val) / maxVal) * plotH;

  const primaryCoords = points.map((p, i) => ({ x: getX(i), y: getY(seriesMeta.getPrimary(p)) }));
  const secondaryCoords = points.map((p, i) => ({ x: getX(i), y: getY(seriesMeta.getSecondary(p)) }));

  const primaryLine = primaryCoords.map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' ');
  const secondaryLine = secondaryCoords.map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' ');
  const areaPath =
    primaryCoords.length > 0
      ? `${primaryLine} L${primaryCoords[primaryCoords.length - 1].x.toFixed(1)},${(padT + plotH).toFixed(1)} L${primaryCoords[0].x.toFixed(1)},${(padT + plotH).toFixed(1)} Z`
      : '';

  const activeIdx = hoveredIdx !== null && hoveredIdx < points.length ? hoveredIdx : points.length - 1;
  const activePoint = points[activeIdx];
  const tickIndices =
    points.length <= 2
      ? points.map((_, i) => i)
      : [0, Math.floor((points.length - 1) / 2), points.length - 1];

  return (
    <section className="bg-card border border-border rounded-2xl p-4 sm:p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-sm font-bold text-foreground">Activity Trend</h2>
            <span className="inline-flex items-center gap-2 text-[11px] text-muted-foreground tabular-nums">
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: seriesMeta.primaryColor }} />
                {seriesMeta.primaryLabel}:{' '}
                <strong className="text-foreground font-semibold">{fmtNum(seriesMeta.getPrimary(activePoint))}</strong>
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: seriesMeta.secondaryColor }} />
                {seriesMeta.secondaryLabel}:{' '}
                <strong className="text-foreground font-semibold">{fmtNum(seriesMeta.getSecondary(activePoint))}</strong>
              </span>
              {activePoint.date && (
                <span className="text-muted-foreground/80">({fmtShortDate(activePoint.date)})</span>
              )}
            </span>
          </div>
        </div>

        <div className="inline-flex rounded-xl border border-border bg-muted/40 p-0.5">
          {(
            [
              { id: 'traffic', label: 'Views' },
              { id: 'unique', label: 'Unique' },
              { id: 'shares', label: 'Shares' },
            ] as Array<{ id: ChartSeriesMode; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onModeChange(tab.id)}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                mode === tab.id
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div ref={containerRef} className="relative w-full">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto block overflow-visible select-none touch-pan-y"
          role="img"
          aria-label="Daily telemetry trend chart"
          onMouseLeave={() => setHoveredIdx(null)}
        >
          <defs>
            <linearGradient id={`area-${gradId}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={seriesMeta.primaryColor} stopOpacity="0.24" />
              <stop offset="100%" stopColor={seriesMeta.primaryColor} stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {[0, 0.5, 1].map((frac) => {
            const y = padT + plotH * (1 - frac);
            const labelVal = hasAnySignal ? Math.round(maxVal * frac) : Math.round(frac * 10);
            return (
              <g key={frac}>
                <line
                  x1={padL}
                  y1={y}
                  x2={padL + plotW}
                  y2={y}
                  stroke="currentColor"
                  className="text-border"
                  strokeDasharray={frac === 0 ? undefined : '3 3'}
                  strokeWidth="1"
                />
                <text
                  x={padL + plotW + 6}
                  y={y + 3.5}
                  fontSize="10"
                  fill="currentColor"
                  className="text-muted-foreground tabular-nums"
                >
                  {fmtNum(labelVal)}
                </text>
              </g>
            );
          })}

          {hasAnySignal && areaPath && (
            <path d={areaPath} fill={`url(#area-${gradId})`} />
          )}

          {hasAnySignal && points.length > 1 && (
            <>
              <path
                d={secondaryLine}
                fill="none"
                stroke={seriesMeta.secondaryColor}
                strokeWidth="1.75"
                strokeDasharray="4 3"
                strokeLinejoin="round"
              />
              <path
                d={primaryLine}
                fill="none"
                stroke={seriesMeta.primaryColor}
                strokeWidth="2.25"
                strokeLinejoin="round"
              />
            </>
          )}

          {hasAnySignal && points.length === 1 && (
            <circle
              cx={primaryCoords[0].x}
              cy={primaryCoords[0].y}
              r="5"
              fill={seriesMeta.primaryColor}
            />
          )}

          {hoveredIdx !== null && primaryCoords[hoveredIdx] && (
            <g>
              <line
                x1={primaryCoords[hoveredIdx].x}
                y1={padT}
                x2={primaryCoords[hoveredIdx].x}
                y2={padT + plotH}
                stroke="currentColor"
                className="text-muted-foreground/40"
                strokeWidth="1"
              />
              <circle
                cx={primaryCoords[hoveredIdx].x}
                cy={primaryCoords[hoveredIdx].y}
                r="4"
                fill={seriesMeta.primaryColor}
                stroke="hsl(var(--card))"
                strokeWidth="2"
              />
              <circle
                cx={secondaryCoords[hoveredIdx].x}
                cy={secondaryCoords[hoveredIdx].y}
                r="3.5"
                fill={seriesMeta.secondaryColor}
                stroke="hsl(var(--card))"
                strokeWidth="1.5"
              />
            </g>
          )}

          {tickIndices.map((idx) => (
            <text
              key={idx}
              x={getX(idx)}
              y={height - 4}
              textAnchor={idx === 0 ? 'start' : idx === points.length - 1 ? 'end' : 'middle'}
              fontSize="10"
              fill="currentColor"
              className="text-muted-foreground tabular-nums"
            >
              {fmtShortDate(points[idx]?.date || '')}
            </text>
          ))}

          {points.length > 0 && (
            <rect
              x={padL}
              y={padT}
              width={plotW}
              height={plotH}
              fill="transparent"
              onPointerMove={(e) => {
                if (points.length <= 1) {
                  setHoveredIdx(0);
                  return;
                }
                const svgRect = e.currentTarget.ownerSVGElement?.getBoundingClientRect();
                if (!svgRect || svgRect.width <= 0) return;
                const localX = ((e.clientX - svgRect.left) / svgRect.width) * width;
                const ratio = Math.min(1, Math.max(0, (localX - padL) / Math.max(1, plotW)));
                setHoveredIdx(Math.round(ratio * (points.length - 1)));
              }}
              onClick={(e) => {
                if (points.length <= 1) {
                  setHoveredIdx(0);
                  return;
                }
                const svgRect = e.currentTarget.ownerSVGElement?.getBoundingClientRect();
                if (!svgRect || svgRect.width <= 0) return;
                const localX = ((e.clientX - svgRect.left) / svgRect.width) * width;
                const ratio = Math.min(1, Math.max(0, (localX - padL) / Math.max(1, plotW)));
                setHoveredIdx(Math.round(ratio * (points.length - 1)));
              }}
            />
          )}
        </svg>

        {!hasAnySignal && (
          <div className="pointer-events-none absolute inset-x-0 top-10 flex justify-center">
            <span className="px-3 py-1 rounded-full border border-border bg-card/95 text-[11px] text-muted-foreground shadow-sm">
              No {seriesMeta.primaryLabel.toLowerCase()} recorded in this window yet
            </span>
          </div>
        )}
      </div>
    </section>
  );
}

const Stats = () => {
  const [passcode, setPasscode] = useState<string>(() => {
    try {
      return sessionStorage.getItem(SESSION_KEY) || '';
    } catch {
      return '';
    }
  });
  const [inputCode, setInputCode] = useState('');
  const [showInputCode, setShowInputCode] = useState(false);
  const [range, setRange] = useState<RangeOption>('30d');
  const [chartMode, setChartMode] = useState<ChartSeriesMode>('traffic');
  const [demandTab, setDemandTab] = useState<DemandTab>('routes');
  const [acqTab, setAcqTab] = useState<AcquisitionTab>('sources');
  const [contentTab, setContentTab] = useState<ContentTab>('pages');
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [data, setData] = useState<StatsResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSetupMissing, setIsSetupMissing] = useState(false);
  const [trackPingStatus, setTrackPingStatus] = useState<string | null>(null);

  const loadStats = useCallback(async (secret: string, selectedRange: RangeOption, silent = false) => {
    if (!secret.trim()) return;
    if (!silent) {
      setIsLoading(true);
      setErrorMsg(null);
    }
    setIsSetupMissing(false);

    try {
      const res = await fetch('/api/stats', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${secret.trim()}`,
        },
        body: JSON.stringify({ range: selectedRange }),
        credentials: 'same-origin',
      });

      const body = (await res.json().catch(() => ({}))) as Partial<StatsResponse> & {
        error?: string;
        code?: string;
      };

      if (res.status === 503 && body.code === 'ADMIN_KEY_NOT_CONFIGURED') {
        setIsSetupMissing(true);
        setErrorMsg(body.error || 'Server passcode env variable is not configured yet.');
        return;
      }

      if (res.status === 401 || res.status === 429) {
        try {
          sessionStorage.removeItem(SESSION_KEY);
        } catch {
          // ignore
        }
        setPasscode('');
        setData(null);
        setErrorMsg(body.error || 'Incorrect passcode.');
        return;
      }

      if (!res.ok) {
        if (!silent) setErrorMsg(body.error || `Request failed (${res.status})`);
        return;
      }

      try {
        sessionStorage.setItem(SESSION_KEY, secret.trim());
      } catch {
        // ignore
      }
      setPasscode(secret.trim());
      setData(body as StatsResponse);
    } catch {
      if (!silent) setErrorMsg('Unable to reach /api/stats right now.');
    } finally {
      if (!silent) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (passcode) {
      void loadStats(passcode, range);
    }
  }, [passcode, range, loadStats]);

  useEffect(() => {
    if (!passcode || !data || !autoRefresh) return;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadStats(passcode, range, true);
      }
    }, 15000);
    return () => clearInterval(timer);
  }, [passcode, data, autoRefresh, range, loadStats]);

  const handleUnlock = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputCode.trim()) return;
    void loadStats(inputCode.trim(), range);
  };

  const handleLockOut = () => {
    try {
      sessionStorage.removeItem(SESSION_KEY);
    } catch {
      // ignore
    }
    setPasscode('');
    setInputCode('');
    setData(null);
    setErrorMsg(null);
    setTrackPingStatus(null);
  };

  const handlePingTrack = async () => {
    setTrackPingStatus('Checking…');
    const started = performance.now();
    try {
      const res = await fetch('/api/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ events: [] }),
        credentials: 'same-origin',
      });
      const elapsed = Math.round(performance.now() - started);
      setTrackPingStatus(res.ok ? `Endpoint OK (${res.status} · ${elapsed}ms)` : `HTTP ${res.status}`);
    } catch {
      setTrackPingStatus('Unreachable');
    }
  };

  const handleExportJson = () => {
    if (!data) return;
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ahmmetro-stats-${data.range}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const activeDemandRows = useMemo(() => {
    if (!data) return [];
    if (demandTab === 'shares') {
      return data.topSharedRoutes.map((item) => {
        const [fromId] = item.key.split('->');
        return { ...item, label: formatPairLabel(item.key), dot: getLineDotColor(fromId) };
      });
    }
    if (demandTab === 'stations') {
      return data.topStations.map((item) => ({
        ...item,
        label: getStationById(item.key)?.name || item.key,
        dot: getLineDotColor(item.key),
      }));
    }
    return data.topRoutes.map((item) => {
      const [fromId] = item.key.split('->');
      return { ...item, label: formatPairLabel(item.key), dot: getLineDotColor(fromId) };
    });
  }, [data, demandTab]);

  const activeContentRows = useMemo(() => {
    if (!data) return [];
    if (contentTab === 'actions') {
      return Object.entries(data.actions || {})
        .filter(([, count]) => count > 0)
        .sort((a, b) => b[1] - a[1])
        .map(([key, count]) => ({
          key,
          label: ACTION_LABELS[key] || formatHumanKey(key),
          badge: key.startsWith('share:') ? 'Share' : key.includes('play') || key.includes('pwa') ? 'App' : 'Action',
          count,
        }));
    }
    return data.topPages.map((item) => ({
      key: item.key,
      label: item.key,
      badge: formatPageBadge(item.key),
      count: item.count,
    }));
  }, [data, contentTab]);

  const effectiveSourceMap = useMemo(() => {
    if (!data) return {};
    const native = data.dimensions?.source || {};
    if (Object.keys(native).length > 0) return native;
    const derived: Record<string, number> = {};
    for (const [host, count] of Object.entries(data.dimensions?.referrer || {})) {
      if (count <= 0) continue;
      const bucket = classifyLegacyReferrer(host);
      derived[bucket] = (derived[bucket] || 0) + count;
    }
    return derived;
  }, [data]);

  const acquisitionSources = useMemo(() => normalizeDimension(effectiveSourceMap, SOURCE_LABELS), [effectiveSourceMap]);
  const appInstalls = useMemo(() => normalizeDimension(data?.dimensions?.appInstall, APP_INSTALL_LABELS), [data]);
  const countries = useMemo(() => {
    if (!data?.dimensions?.country) return [];
    const entries = Object.entries(data.dimensions.country).filter(([, c]) => c > 0);
    const total = entries.reduce((acc, [, c]) => acc + c, 0) || 1;
    return entries
      .sort((a, b) => b[1] - a[1])
      .map(([code, count]) => ({
        code,
        label: formatCountryLabel(code),
        count,
        pct: Math.round((count / total) * 100),
      }));
  }, [data]);
  const referrerDomains = useMemo(() => {
    if (!data?.dimensions?.referrer) return [];
    const entries = Object.entries(data.dimensions.referrer).filter(([, c]) => c > 0);
    const total = entries.reduce((acc, [, c]) => acc + c, 0) || 1;
    return entries
      .sort((a, b) => b[1] - a[1])
      .map(([key, count]) => ({
        key,
        label: REFERRER_LABELS[key] || key,
        count,
        pct: Math.round((count / total) * 100),
      }));
  }, [data]);

  const playAdoptionSummary = useMemo(() => {
    const raw = data?.dimensions?.appInstall || {};
    const inApp = raw.in_play_app || 0;
    const onWebInstalled = raw.has_play_app || 0;
    const pwa = raw.has_pwa || 0;
    const notInstalled = raw.not_installed || 0;
    const measurable = inApp + onWebInstalled + pwa + notInstalled;
    const totalPlay = inApp + onWebInstalled;
    const pct = measurable > 0 ? Math.round((totalPlay / measurable) * 100) : null;
    return { inApp, onWebInstalled, totalPlay, pwa, notInstalled, measurable, pct };
  }, [data]);

  const surfaces = useMemo(() => normalizeDimension(data?.dimensions.surface, SURFACE_LABELS), [data]);
  const osList = useMemo(() => normalizeDimension(data?.dimensions.os, OS_LABELS), [data]);
  const browsers = useMemo(() => normalizeDimension(data?.dimensions.browser, BROWSER_LABELS), [data]);
  const langs = useMemo(() => {
    if (!data) return [];
    return Object.entries(data.dimensions.lang || {})
      .filter(([, c]) => c > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([k, c]) => ({ key: k, label: LANG_LABELS[k] || k, count: c }));
  }, [data]);
  const themes = useMemo(() => {
    if (!data) return [];
    return Object.entries(data.dimensions.theme || {})
      .filter(([, c]) => c > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([k, c]) => ({ key: k, label: THEME_LABELS[k] || k, count: c }));
  }, [data]);

  if (!data) {
    return (
      <main className="min-h-screen bg-background text-foreground flex flex-col items-center justify-center p-4">
        <div className="w-full max-w-sm bg-card border border-border rounded-2xl p-6 shadow-md space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-blue-600/10 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                <Lock className="w-4 h-4" />
              </div>
              <div>
                <h1 className="text-base font-bold tracking-tight">AhmMetro Telemetry</h1>
                <p className="text-xs text-muted-foreground">Owner analytics access</p>
              </div>
            </div>
            <Link
              to="/"
              className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground px-2 py-1.5 rounded-lg hover:bg-muted transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Map</span>
            </Link>
          </div>

          <form onSubmit={handleUnlock} className="space-y-3">
            <div className="space-y-1.5">
              <label htmlFor="stats-passcode" className="block text-xs font-medium text-foreground">
                Passcode
              </label>
              <div className="relative">
                <input
                  id="stats-passcode"
                  type={showInputCode ? 'text' : 'password'}
                  inputMode="numeric"
                  autoComplete="current-password"
                  value={inputCode}
                  onChange={(e) => setInputCode(e.target.value)}
                  placeholder="Enter passcode"
                  autoFocus
                  className="w-full h-10 px-3 pr-10 rounded-xl border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-blue-600/40"
                />
                <button
                  type="button"
                  onClick={() => setShowInputCode((v) => !v)}
                  aria-label={showInputCode ? 'Hide passcode' : 'Show passcode'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-muted-foreground hover:text-foreground rounded-lg"
                >
                  {showInputCode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300"
              >
                {errorMsg}
              </div>
            )}

            {isSetupMissing && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-xs space-y-1 text-amber-800 dark:text-amber-300">
                <p className="font-semibold">Missing Vercel Env Variables</p>
                <p className="font-mono text-[11px]">STATS_ADMIN_KEY · KV_REST_API_URL · KV_REST_API_TOKEN</p>
              </div>
            )}

            <button
              type="submit"
              disabled={isLoading || !inputCode.trim()}
              className="w-full h-10 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm transition-colors disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
            >
              {isLoading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
              <span>{isLoading ? 'Verifying…' : 'Unlock Analytics'}</span>
            </button>
          </form>
        </div>
      </main>
    );
  }

  const demandMax = activeDemandRows[0]?.count || 1;
  const demandSum = activeDemandRows.reduce((a, b) => a + b.count, 0) || 1;
  const contentMax = activeContentRows[0]?.count || 1;
  const contentSum = activeContentRows.reduce((a, b) => a + b.count, 0) || 1;
  const langSum = langs.reduce((a, b) => a + b.count, 0) || 1;
  const themeSum = themes.reduce((a, b) => a + b.count, 0) || 1;

  return (
    <main className="min-h-screen bg-background text-foreground pb-10">
      <header className="md:sticky md:top-0 z-30 border-b border-border bg-background/95 backdrop-blur-sm">
        <div className="max-w-6xl mx-auto px-3 sm:px-4 py-2.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
          <div className="flex items-center justify-between gap-2.5 min-w-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <Link
                to="/"
                className="p-2 rounded-lg border border-border bg-card hover:bg-muted transition-colors shrink-0"
                aria-label="Back to AhmMetro Map"
              >
                <ArrowLeft className="w-4 h-4" />
              </Link>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="text-base font-bold tracking-tight truncate">AhmMetro Telemetry</h1>
                  {data.configured && (
                    <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      Redis {data.region || 'bom1'} {data.latencyMs !== undefined ? `· ${data.latencyMs}ms` : ''}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-muted-foreground truncate">
                  Cookie-less transit analytics · IST timezone
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between lg:justify-end gap-1.5 w-full lg:w-auto">
            <div className="flex items-center gap-1 sm:gap-1.5">
              <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5">
                {(['today', '7d', '30d', '90d'] as RangeOption[]).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setRange(opt)}
                    className={`px-2 sm:px-2.5 py-1 rounded-md text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer ${
                      range === opt
                        ? 'bg-card text-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {opt === 'today' ? 'Today' : opt.toUpperCase()}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setAutoRefresh((v) => !v)}
                aria-pressed={autoRefresh}
                className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-lg border text-[11px] sm:text-xs font-medium transition-colors cursor-pointer ${
                  autoRefresh
                    ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-border bg-card text-muted-foreground hover:text-foreground'
                }`}
                title="Auto-refresh every 15s"
              >
                <Radio className="w-3.5 h-3.5" />
                <span>Live</span>
              </button>
            </div>

            <div className="flex items-center gap-1 sm:gap-1.5">
              <button
                type="button"
                onClick={() => void loadStats(passcode, range)}
                disabled={isLoading}
                aria-label="Refresh statistics"
                className="p-1.5 sm:p-2 rounded-lg border border-border bg-card hover:bg-muted transition-colors disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              </button>

              <button
                type="button"
                onClick={handleExportJson}
                aria-label="Export JSON snapshot"
                className="p-1.5 sm:p-2 rounded-lg border border-border bg-card hover:bg-muted transition-colors cursor-pointer"
                title="Export JSON"
              >
                <Download className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={handleLockOut}
                className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-lg border border-border bg-card hover:bg-muted text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Lock</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      <div className="max-w-6xl mx-auto px-3 sm:px-4 pt-4 space-y-4">
        {!data.configured && (
          <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 flex items-start gap-2.5 text-xs">
            <Database className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-semibold text-foreground">Upstash Redis env variables missing</p>
              <p className="text-muted-foreground">
                Add <code className="font-mono">KV_REST_API_URL</code> and <code className="font-mono">KV_REST_API_TOKEN</code> in Vercel and redeploy.
              </p>
            </div>
          </div>
        )}

        {/* Unified KPI Ledger (crisp 1px hairlines on 2x2 mobile & 4x1 desktop) */}
        <section className="bg-border border border-border rounded-2xl grid grid-cols-2 lg:grid-cols-4 gap-px overflow-hidden">
          {[
            {
              label: 'Page Visits',
              val: fmtNum(data.overview.totalPageViews),
              sub: `+${fmtNum(data.overview.todayPageViews)} today`,
            },
            {
              label: 'Unique Visitors',
              val: fmtNum(data.overview.totalUniqueVisitors),
              sub: `+${fmtNum(data.overview.todayUniqueVisitors)} today`,
            },
            {
              label: 'Route Plans & Stations',
              val: fmtNum(data.overview.totalRouteSearches),
              sub: `${fmtNum(data.overview.totalStationClicks)} station taps · +${fmtNum(data.overview.todayRouteSearches)} today`,
            },
            {
              label: 'Shares & Link Opens',
              val: fmtNum(data.overview.totalShareClicks + data.overview.totalShareHumanOpens),
              sub: `${fmtNum(data.overview.totalShareHumanOpens)} opened · ${fmtNum(data.overview.totalShareBotPreviews)} previews`,
            },
          ].map((kpi) => (
            <div key={kpi.label} className="bg-card p-4 sm:px-5 sm:py-4 space-y-1">
              <p className="text-xs font-medium text-muted-foreground">{kpi.label}</p>
              <p className="text-2xl sm:text-3xl font-extrabold tracking-tight tabular-nums text-foreground">
                {kpi.val}
              </p>
              <p className="text-[11px] text-muted-foreground tabular-nums truncate">{kpi.sub}</p>
            </div>
          ))}
        </section>

        {/* Interactive Activity Chart */}
        <TrafficChart timeline={data.timeline} mode={chartMode} onModeChange={setChartMode} />

        {/* Acquisition Origin & Play Store Install Status */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Where Users Come From Panel */}
          <div className="bg-card border border-border rounded-2xl p-4 sm:p-5 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-foreground">Where Users Come From</h2>
                <p className="text-[11px] text-muted-foreground truncate">
                  Traffic channels, referral hosts, cities, and entry pages
                </p>
              </div>
              <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5">
                {(
                  [
                    { id: 'sources', label: 'Sources' },
                    { id: 'cities', label: `Cities (${data.topCities?.length || 0})` },
                    { id: 'domains', label: `Domains (${referrerDomains.length})` },
                    { id: 'entries', label: 'Entry' },
                  ] as Array<{ id: AcquisitionTab; label: string }>
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setAcqTab(t.id)}
                    className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                      acqTab === t.id
                        ? 'bg-background text-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {acqTab === 'sources' && (
              <>
                {acquisitionSources.length === 0 ? (
                  <p className="text-xs text-muted-foreground py-8 text-center">
                    Google Search, Shared Route Links, Direct visits, and AI Search arrivals appear here.
                  </p>
                ) : (
                  <ul className="space-y-2.5">
                    {acquisitionSources.map((src) => (
                      <li key={src.key} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-foreground truncate">{src.label}</span>
                          <span className="tabular-nums text-muted-foreground shrink-0">
                            <strong className="text-foreground font-semibold">{fmtNum(src.count)}</strong>{' '}
                            <span className="text-[10px]">({src.pct}%)</span>
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{ width: `${Math.max(4, src.pct)}%`, backgroundColor: src.color }}
                          />
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
                {(countries.length > 0 || (data.topCities && data.topCities.length > 0)) && (
                  <div className="pt-2 border-t border-border/60 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                    {data.topCities?.[0] && (
                      <span className="px-2 py-0.5 rounded-md bg-muted/60 text-foreground font-medium">
                        Top City: {data.topCities[0].key} ({fmtNum(data.topCities[0].count)})
                      </span>
                    )}
                    {countries.slice(0, 3).map((c) => (
                      <span key={c.code} className="px-2 py-0.5 rounded-md bg-muted/60 tabular-nums">
                        {c.label} <strong className="text-foreground">{c.pct}%</strong>
                      </span>
                    ))}
                  </div>
                )}
              </>
            )}

            {acqTab === 'cities' && (
              <div className="space-y-3">
                {countries.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {countries.map((c) => (
                      <span
                        key={c.code}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-muted/60 text-[11px] tabular-nums"
                      >
                        <span className="text-muted-foreground">{c.label}</span>
                        <strong className="text-foreground">{fmtNum(c.count)}</strong>
                        <span className="text-muted-foreground">({c.pct}%)</span>
                      </span>
                    ))}
                  </div>
                )}
                {!data.topCities || data.topCities.length === 0 ? (
                  <p className="text-xs text-muted-foreground py-6 text-center">
                    Vercel Edge city distribution (Ahmedabad, Gandhinagar, Surat, etc.) records cleanly on live visits.
                  </p>
                ) : (
                  <ul className="divide-y divide-border/60">
                    {(() => {
                      const cityMax = data.topCities[0]?.count || 1;
                      const citySum = data.topCities.reduce((a, b) => a + b.count, 0) || 1;
                      return data.topCities.slice(0, 10).map((city, idx) => (
                        <li key={city.key} className="py-1.5 first:pt-0 last:pb-0 space-y-1">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="flex items-center gap-2 min-w-0 font-medium text-foreground">
                              <span className="text-[11px] text-muted-foreground w-4 tabular-nums shrink-0">{idx + 1}.</span>
                              <span className="truncate">{city.key}</span>
                            </span>
                            <span className="tabular-nums text-muted-foreground shrink-0">
                              <strong className="text-foreground font-semibold">{fmtNum(city.count)}</strong>{' '}
                              <span className="text-[10px]">({Math.round((city.count / citySum) * 100)}%)</span>
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                            <div
                              className="h-full rounded-full bg-blue-600 dark:bg-blue-500 transition-all duration-300"
                              style={{ width: `${Math.max(4, Math.round((city.count / cityMax) * 100))}%` }}
                            />
                          </div>
                        </li>
                      ));
                    })()}
                  </ul>
                )}
              </div>
            )}

            {acqTab === 'domains' && (
              referrerDomains.length === 0 ? (
                <p className="text-xs text-muted-foreground py-8 text-center">No referring hosts recorded yet.</p>
              ) : (
                <ul className="divide-y divide-border/60">
                  {referrerDomains.slice(0, 10).map((dom) => (
                    <li key={dom.key} className="py-2 first:pt-0 last:pb-0 space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-foreground truncate">{dom.label}</span>
                        <span className="tabular-nums text-muted-foreground shrink-0">
                          <strong className="text-foreground font-semibold">{fmtNum(dom.count)}</strong>{' '}
                          <span className="text-[10px]">({dom.pct}%)</span>
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                        <div
                          className="h-full rounded-full bg-indigo-500 transition-all duration-300"
                          style={{ width: `${Math.max(4, dom.pct)}%` }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              )
            )}

            {acqTab === 'entries' && (
              !data.topEntryPages || data.topEntryPages.length === 0 ? (
                <p className="text-xs text-muted-foreground py-8 text-center">
                  First landing page of each session appears here once new visits arrive.
                </p>
              ) : (
                <ul className="divide-y divide-border/60">
                  {(() => {
                    const entryMax = data.topEntryPages[0]?.count || 1;
                    const entrySum = data.topEntryPages.reduce((a, b) => a + b.count, 0) || 1;
                    return data.topEntryPages.slice(0, 10).map((entry) => (
                      <li key={entry.key} className="py-1.5 first:pt-0 last:pb-0 space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="flex items-center gap-2 min-w-0">
                            <span className="px-1.5 py-0.5 rounded bg-muted text-[10px] font-semibold text-muted-foreground shrink-0">
                              {formatPageBadge(entry.key)}
                            </span>
                            <span className="font-medium text-foreground truncate">{entry.key}</span>
                          </span>
                          <span className="tabular-nums text-muted-foreground shrink-0">
                            <strong className="text-foreground font-semibold">{fmtNum(entry.count)}</strong>{' '}
                            <span className="text-[10px]">({Math.round((entry.count / entrySum) * 100)}%)</span>
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                          <div
                            className="h-full rounded-full bg-emerald-600 dark:bg-emerald-500 transition-all duration-300"
                            style={{ width: `${Math.max(4, Math.round((entry.count / entryMax) * 100))}%` }}
                          />
                        </div>
                      </li>
                    ));
                  })()}
                </ul>
              )
            )}
          </div>

          {/* Play Store App Install Status Panel */}
          <div className="bg-card border border-border rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3">
            <div className="space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-foreground">Play Store App Install Status</h2>
                  <p className="text-[11px] text-muted-foreground">
                    Verified via Android TWA launch &amp; Chrome installed-app API
                  </p>
                </div>
                {playAdoptionSummary.pct !== null && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold tabular-nums bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 shrink-0">
                    {playAdoptionSummary.pct}% Play Store Rate
                  </span>
                )}
              </div>

              {appInstalls.length === 0 ? (
                <p className="text-xs text-muted-foreground py-6 text-center">
                  Chrome &amp; Play Store TWA install detection starts recording automatically on new sessions (meanwhile Play App sessions also appear in App Surface below).
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {appInstalls.map((item) => (
                    <li key={item.key} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-foreground truncate">{item.label}</span>
                        <span className="tabular-nums text-muted-foreground shrink-0">
                          <strong className="text-foreground font-semibold">{fmtNum(item.count)}</strong>{' '}
                          <span className="text-[10px]">({item.pct}%)</span>
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{ width: `${Math.max(4, item.pct)}%`, backgroundColor: item.color }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="pt-2.5 border-t border-border/60 grid grid-cols-3 gap-2 text-xs">
              <div>
                <p className="text-[11px] text-muted-foreground">Play App Confirmed</p>
                <p className="font-bold tabular-nums text-foreground">
                  {fmtNum(playAdoptionSummary.totalPlay)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-muted-foreground">Play Store CTA Taps</p>
                <p className="font-bold tabular-nums text-foreground">
                  {fmtNum(data.actions.play_store_click || 0)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-muted-foreground">PWA Home Installs</p>
                <p className="font-bold tabular-nums text-foreground">
                  {fmtNum(data.actions.pwa_installed || 0)}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Dual Tabbed Data Workbench */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Metro Demand Panel */}
          <div className="bg-card border border-border rounded-2xl p-4 sm:p-5 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-foreground">Metro Demand</h2>
              <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5">
                {(
                  [
                    { id: 'routes', label: `Routes (${data.topRoutes.length})` },
                    { id: 'shares', label: `Shared (${data.topSharedRoutes.length})` },
                    { id: 'stations', label: `Stations (${data.topStations.length})` },
                  ] as Array<{ id: DemandTab; label: string }>
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setDemandTab(t.id)}
                    className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                      demandTab === t.id
                        ? 'bg-background text-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {activeDemandRows.length === 0 ? (
              <p className="text-xs text-muted-foreground py-8 text-center">
                {demandTab === 'routes'
                  ? 'Route plans from RoutePlanner and shared links appear here.'
                  : demandTab === 'shares'
                    ? 'Opened /api/share links and share taps appear here.'
                    : 'Tapped map stations and search selections appear here.'}
              </p>
            ) : (
              <ul className="divide-y divide-border/60">
                {activeDemandRows.slice(0, 12).map((row, idx) => {
                  const pctBar = Math.max(4, Math.round((row.count / demandMax) * 100));
                  const pctShare = Math.round((row.count / demandSum) * 100);
                  return (
                    <li key={row.key} className="py-2 first:pt-0 last:pb-0 space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="flex items-center gap-2 min-w-0 font-medium text-foreground">
                          <span className="text-[11px] text-muted-foreground w-4 tabular-nums shrink-0">{idx + 1}.</span>
                          <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: row.dot }} />
                          <span className="truncate">{row.label}</span>
                        </span>
                        <span className="tabular-nums text-muted-foreground shrink-0">
                          <strong className="text-foreground font-semibold">{fmtNum(row.count)}</strong>{' '}
                          <span className="text-[10px]">({pctShare}%)</span>
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                        <div
                          className="h-full rounded-full bg-blue-600 dark:bg-blue-500 transition-all duration-300"
                          style={{ width: `${pctBar}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Content & Actions Panel */}
          <div className="bg-card border border-border rounded-2xl p-4 sm:p-5 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-foreground">Pages & Interactions</h2>
              <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5">
                {(
                  [
                    { id: 'pages', label: `Pages (${data.topPages.length})` },
                    { id: 'actions', label: 'Actions' },
                  ] as Array<{ id: ContentTab; label: string }>
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setContentTab(t.id)}
                    className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                      contentTab === t.id
                        ? 'bg-background text-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {activeContentRows.length === 0 ? (
              <p className="text-xs text-muted-foreground py-8 text-center">
                {contentTab === 'pages'
                  ? 'Visited pages across /, /route/*, /station/*, and guides appear here.'
                  : 'GPS taps, walking routes, WhatsApp shares, Play Store taps, and Smart Card toggles appear here.'}
              </p>
            ) : (
              <ul className="divide-y divide-border/60">
                {activeContentRows.slice(0, 12).map((row) => {
                  const pctBar = Math.max(4, Math.round((row.count / contentMax) * 100));
                  const pctShare = Math.round((row.count / contentSum) * 100);
                  return (
                    <li key={row.key} className="py-2 first:pt-0 last:pb-0 space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="flex items-center gap-2 min-w-0">
                          <span className="px-1.5 py-0.5 rounded bg-muted text-[10px] font-semibold text-muted-foreground shrink-0">
                            {row.badge}
                          </span>
                          <span className="font-medium text-foreground truncate">{row.label}</span>
                        </span>
                        <span className="tabular-nums text-muted-foreground shrink-0">
                          <strong className="text-foreground font-semibold">{fmtNum(row.count)}</strong>{' '}
                          <span className="text-[10px]">({pctShare}%)</span>
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                        <div
                          className="h-full rounded-full bg-emerald-600 dark:bg-emerald-500 transition-all duration-300"
                          style={{ width: `${pctBar}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>

        {/* Audience & Environment Breakdown — cleanly separated per dimension */}
        <section className="bg-border border border-border rounded-2xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-px overflow-hidden">
          {[
            { title: 'App Surface', rows: surfaces, empty: 'No surface sessions yet.' },
            { title: 'Operating System', rows: osList, empty: 'No OS sessions yet.' },
            { title: 'Phone & Web Browsers', rows: browsers, empty: 'No browser sessions yet.' },
          ].map((col) => (
            <div key={col.title} className="bg-card p-4 sm:p-5 space-y-3">
              <h2 className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{col.title}</h2>
              {col.rows.length === 0 ? (
                <p className="text-xs text-muted-foreground py-2">{col.empty}</p>
              ) : (
                <ul className="space-y-2.5">
                  {col.rows.map((item) => (
                    <li key={item.key} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-foreground truncate">{item.label}</span>
                        <span className="tabular-nums text-muted-foreground shrink-0">
                          <strong className="text-foreground font-semibold">{fmtNum(item.count)}</strong> · {item.pct}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{ width: `${Math.max(4, item.pct)}%`, backgroundColor: item.color }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}

          {/* Language & Theme Ratio Column */}
          <div className="bg-card p-4 sm:p-5 space-y-4">
            <div className="space-y-2">
              <h2 className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Language</h2>
              {langs.length === 0 ? (
                <p className="text-xs text-muted-foreground">No locale data yet.</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {langs.map((l) => (
                    <span
                      key={l.key}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-muted/60 text-xs font-medium tabular-nums"
                    >
                      <span>{l.label}</span>
                      <strong className="text-foreground">{Math.round((l.count / langSum) * 100)}%</strong>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <h2 className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Theme</h2>
              {themes.length === 0 ? (
                <p className="text-xs text-muted-foreground">No theme data yet.</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {themes.map((th) => (
                    <span
                      key={th.key}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-muted/60 text-xs font-medium tabular-nums"
                    >
                      <span>{th.label}</span>
                      <strong className="text-foreground">{Math.round((th.count / themeSum) * 100)}%</strong>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Footer Diagnostics */}
        <footer className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePingTrack}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-border bg-card hover:bg-muted text-foreground font-medium transition-colors cursor-pointer"
            >
              <Activity className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Verify /api/track</span>
            </button>
            {trackPingStatus && (
              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {trackPingStatus}
              </span>
            )}
          </div>
          {data.generatedAt && (
            <span className="text-[11px] tabular-nums">
              Zero PII stored · Synced {new Date(data.generatedAt).toLocaleTimeString()}
            </span>
          )}
        </footer>
      </div>
    </main>
  );
};

export default Stats;
