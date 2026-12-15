import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Route,
  CreditCard,
  Clock,
  Plane,
  Car,
  ArrowLeftRight,
  Trophy,
  Building2,
  MapPin,
  Search,
  AlertTriangle,
} from 'lucide-react';
import { stations, LINE_COLORS } from '@/data/metroData';
import { lineStations, getServiceWindow } from '@/data/timetable';
import { calculateFare } from '@/lib/routePlanner';
import { GuideRouteKey, METRO_LINES, MetroLineKey } from '@/lib/seoRoutes';
import { useLanguage } from '@/contexts/LanguageContext';
import { t, getStationName } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export type ActiveGuideTab = Exclude<GuideRouteKey, 'map' | 'routes'>;

interface TransitGuideDrawerProps {
  activeGuide: ActiveGuideTab | null;
  activeLineKey: MetroLineKey | null;
  onSelectGuide: (guide: ActiveGuideTab) => void;
  onSelectLine: (line: MetroLineKey | null) => void;
  onSelectStation: (stationId: string) => void;
  onPlanRoute: (originId?: string, destId?: string) => void;
  onClose: () => void;
}

const FARE_SLABS = [
  { range: '0 – 2.5 km', token: 5, card: '4.50', example: 'Thaltej ↔ Doordarshan' },
  { range: '2.5 – 7.5 km', token: 10, card: '9.00', example: 'Kalupur ↔ Old High Court' },
  { range: '7.5 – 12.5 km', token: 15, card: '13.50', example: 'Thaltej ↔ Kalupur' },
  { range: '12.5 – 17.5 km', token: 20, card: '18.00', example: 'Kalupur ↔ Motera Stadium' },
  { range: '17.5+ km (City Cap)', token: 25, card: '22.50', example: 'Thaltej Gam ↔ Vastral Gam' },
  { range: 'Gandhinagar / GIFT Inter-City', token: 40, card: '36.00', example: 'Thaltej → Mahatma Mandir (max ₹40)' },
] as const;

const PARKING_HUBS = [
  { id: 'vastral_gam', name: 'Vastral Gam', line: 'blue' as const, type: 'AMC Surface Plot (High Capacity)' },
  { id: 'thaltej_gam', name: 'Thaltej Gam', line: 'blue' as const, type: 'AMC Plot & Service Bays' },
  { id: 'apmc', name: 'APMC (Vasna)', line: 'red' as const, type: 'Dedicated Surface Parking' },
  { id: 'motera_stadium', name: 'Motera Stadium', line: 'red' as const, type: 'Stadium Plot (Match Restrictions)' },
  { id: 'sabarmati_railway_station', name: 'Sabarmati Railway Station', line: 'red' as const, type: 'Western Railway 24h Complex' },
  { id: 'sabarmati', name: 'Sabarmati', line: 'red' as const, type: 'Power House & HSR North Approach' },
  { id: 'ranip', name: 'Ranip', line: 'red' as const, type: 'GSRTC Bus Port Pay & Park' },
  { id: 'vadaj', name: 'Vadaj', line: 'red' as const, type: 'AMC Plot (Two-Wheelers & Autos)' },
] as const;

const AIRPORT_STATIONS = [
  { id: 'koteshwar_road', dist: '6.8 km', drive: '12–15 min', note: 'Closest operational stop · Red & Yellow Lines' },
  { id: 'motera_stadium', dist: '7.5 km', drive: '15–18 min', note: 'High cab & auto-rickshaw availability' },
  { id: 'ranip', dist: '8.5 km', drive: '18–20 min', note: 'GSRTC Bus Terminal + auto feeder' },
  { id: 'sabarmati_railway_station', dist: '8.8 km', drive: '18–22 min', note: 'Direct Western Railway Junction (SBT) & HSR hub' },
  { id: 'sabarmati', dist: '9.0 km', drive: '20–22 min', note: 'Ramnagar / HSR Bullet Train North approach' },
  { id: 'kalupur', dist: '9.2 km', drive: '22–25 min', note: 'AMTS Bus Route 15 direct airport link' },
] as const;

export const TransitGuideDrawer: React.FC<TransitGuideDrawerProps> = ({
  activeGuide,
  activeLineKey,
  onSelectGuide,
  onSelectLine,
  onSelectStation,
  onPlanRoute,
  onClose,
}) => {
  const { language } = useLanguage();
  const [fareOrigin, setFareOrigin] = useState('kalupur');
  const [fareDest, setFareDest] = useState('thaltej');
  const [stationSearch, setStationSearch] = useState('');
  const [stationLineFilter, setStationLineFilter] = useState<MetroLineKey | 'all'>('all');

  useEffect(() => {
    if (!activeGuide && !activeLineKey) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeGuide, activeLineKey, onClose]);

  const sortedStations = useMemo(
    () => Object.values(stations).filter(s => !s.isWIP).sort((a, b) => a.name.localeCompare(b.name)),
    []
  );

  const computedFare = useMemo(() => {
    if (!fareOrigin || !fareDest || fareOrigin === fareDest) return null;
    const token = calculateFare(fareOrigin, fareDest);
    const smartCard = (Math.round(token * 0.9 * 10) / 10).toFixed(2);
    return { token, smartCard };
  }, [fareOrigin, fareDest]);

  const filteredDirectoryStations = useMemo(() => {
    const q = stationSearch.trim().toLowerCase();
    return sortedStations.filter((st) => {
      if (stationLineFilter !== 'all' && !st.lines.includes(stationLineFilter)) {
        return false;
      }
      if (!q) return true;
      return (
        st.name.toLowerCase().includes(q) ||
        st.nameGu?.toLowerCase().includes(q) ||
        st.nameHi?.toLowerCase().includes(q) ||
        st.aliases?.some(a => a.toLowerCase().includes(q))
      );
    });
  }, [sortedStations, stationSearch, stationLineFilter]);

  if (!activeGuide && !activeLineKey) return null;

  const tabs: { key: ActiveGuideTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { key: 'fare', label: t('guide.fareTab', language), icon: CreditCard },
    { key: 'timings', label: t('guide.timingsTab', language), icon: Clock },
    { key: 'airport', label: t('guide.airportTab', language), icon: Plane },
    { key: 'stadium', label: t('guide.stadiumTab', language), icon: Trophy },
    { key: 'gift-city', label: t('guide.giftCityTab', language), icon: Building2 },
    { key: 'parking', label: t('guide.parkingTab', language), icon: Car },
    { key: 'interchange', label: t('guide.interchangeTab', language), icon: ArrowLeftRight },
    { key: 'stations', label: t('guide.stationsTab', language), icon: MapPin },
  ];

  const activeLineInfo = activeLineKey ? METRO_LINES[activeLineKey] : null;
  const activeLineTitle = activeLineInfo
    ? language === 'gu'
      ? activeLineInfo.nameGu
      : language === 'hi'
        ? activeLineInfo.nameHi
        : activeLineInfo.name
    : '';

  const guideTitle = activeLineInfo
    ? activeLineTitle
    : activeGuide === 'fare'
      ? t('guide.checkFare', language)
      : activeGuide === 'timings'
        ? 'Ahmedabad Metro Schedule'
        : activeGuide === 'airport'
          ? 'Airport (SVPIA) Metro Guide'
          : activeGuide === 'stadium'
            ? 'Narendra Modi Stadium Guide'
            : activeGuide === 'gift-city'
              ? 'GIFT City & PDEU Guide'
              : activeGuide === 'parking'
                ? 'Park & Ride Locations'
                : activeGuide === 'interchange'
                  ? 'Interchange Transfer Guide'
                  : 'All 54 Metro Stations';

  const activeLineColor = activeLineKey ? LINE_COLORS[activeLineKey] : '#0066CC';
  const activeLineStations = activeLineKey ? (lineStations[activeLineKey] || []).map(id => stations[id]).filter(Boolean) : [];

  return (
    <aside
      aria-label={guideTitle}
      className={cn(
        'fixed z-[1001] bg-background/95 backdrop-blur-md border border-border rounded-2xl shadow-2xl flex flex-col overflow-hidden pointer-events-auto',
        'inset-x-3 bottom-3 max-h-[68dvh]',
        'sm:inset-x-auto sm:top-20 sm:right-4 sm:bottom-4 sm:w-[400px] sm:max-h-[calc(100dvh-6rem)]'
      )}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-border flex-shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className="w-3 h-3 rounded-full flex-shrink-0"
            style={{ backgroundColor: activeLineColor }}
          />
          <h2 className="font-bold text-base tracking-tight text-foreground truncate">
            {guideTitle}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('common.close', language)}
          className="p-2 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Mode Switcher Bar */}
      <div className="flex items-center gap-1.5 px-3 py-2 border-b border-border/70 overflow-x-auto flex-shrink-0 no-scrollbar">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isSelected = !activeLineKey && activeGuide === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => {
                onSelectLine(null);
                onSelectGuide(tab.key);
              }}
              className={cn(
                'flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer flex-shrink-0',
                isSelected
                  ? 'bg-primary text-primary-foreground shadow-xs'
                  : 'bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground'
              )}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 text-sm">
        {/* LINE VIEW */}
        {activeLineInfo && (
          <div className="space-y-3">
            <div className="p-3 rounded-xl border border-border bg-muted/30 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>{activeLineInfo.stationCount} stations · {activeLineInfo.distanceKm} km</span>
                <span className="font-medium text-foreground tabular-nums">{activeLineInfo.operatingHours}</span>
              </div>
              <p className="text-xs text-muted-foreground">{activeLineInfo.headway}</p>
            </div>

            {activeLineKey === 'purple' && (
              <div className="flex items-start gap-2 p-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs text-amber-800 dark:text-amber-300">
                <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                <span>{t('guide.middayBreakAlert', language)}</span>
              </div>
            )}

            <div className="flex items-center gap-1.5 flex-wrap">
              {(['blue', 'red', 'green', 'purple'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => onSelectLine(k)}
                  className={cn(
                    'px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer flex items-center gap-1.5',
                    activeLineKey === k
                      ? 'border-foreground/40 bg-muted text-foreground'
                      : 'border-border/70 text-muted-foreground hover:bg-muted/50'
                  )}
                >
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: LINE_COLORS[k] }} />
                  <span>{k === 'green' ? 'Yellow' : k.charAt(0).toUpperCase() + k.slice(1)}</span>
                </button>
              ))}
            </div>

            <div className="divide-y divide-border/60 rounded-xl border border-border overflow-hidden">
              {activeLineStations.map((st, idx) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => onSelectStation(st.id)}
                  className="w-full px-3 py-2.5 flex items-center justify-between text-left hover:bg-muted/60 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="text-xs text-muted-foreground tabular-nums w-5">{idx + 1}.</span>
                    <span className="font-medium text-foreground truncate">{getStationName(st, language)}</span>
                  </div>
                  {st.isInterchange && (
                    <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-primary/10 text-primary">
                      Interchange
                    </span>
                  )}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => onPlanRoute(activeLineStations[0]?.id, activeLineStations[activeLineStations.length - 1]?.id)}
              className="w-full py-2.5 px-4 rounded-xl bg-primary text-primary-foreground font-semibold text-sm flex items-center justify-center gap-2 hover:opacity-90 transition-opacity cursor-pointer"
            >
              <Route className="w-4 h-4" />
              <span>{t('guide.planRouteCta', language)}</span>
            </button>
          </div>
        )}

        {/* FARE GUIDE */}
        {!activeLineInfo && activeGuide === 'fare' && (
          <div className="space-y-4">
            <div className="p-3 rounded-xl border border-border bg-muted/25 space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-[11px] font-medium text-muted-foreground">{t('guide.selectOrigin', language)}</span>
                  <select
                    value={fareOrigin}
                    onChange={(e) => setFareOrigin(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg bg-background border border-border text-xs font-medium text-foreground"
                  >
                    {sortedStations.map((st) => (
                      <option key={st.id} value={st.id}>
                        {getStationName(st, language)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] font-medium text-muted-foreground">{t('guide.selectDest', language)}</span>
                  <select
                    value={fareDest}
                    onChange={(e) => setFareDest(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg bg-background border border-border text-xs font-medium text-foreground"
                  >
                    {sortedStations.map((st) => (
                      <option key={st.id} value={st.id}>
                        {getStationName(st, language)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {computedFare && (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div className="p-2.5 rounded-lg bg-background border border-border">
                    <div className="text-[11px] text-muted-foreground">{t('guide.tokenFare', language)}</div>
                    <div className="text-lg font-bold tabular-nums text-foreground">₹{computedFare.token}</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30">
                    <div className="text-[11px] text-emerald-700 dark:text-emerald-300">{t('guide.smartCardFare', language)}</div>
                    <div className="text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-300">₹{computedFare.smartCard}</div>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => onPlanRoute(fareOrigin, fareDest)}
                className="w-full py-2.5 px-4 rounded-xl bg-primary text-primary-foreground font-semibold text-xs flex items-center justify-center gap-2 hover:opacity-90 transition-opacity cursor-pointer"
              >
                <Route className="w-4 h-4" />
                <span>{t('guide.planRouteCta', language)}</span>
              </button>
            </div>

            <div className="space-y-1.5">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Official Distance Slabs</h3>
              <div className="rounded-xl border border-border divide-y divide-border/60 overflow-hidden">
                {FARE_SLABS.map((slab) => (
                  <div key={slab.range} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-medium text-foreground">{slab.range}</div>
                      <div className="text-[11px] text-muted-foreground truncate">{slab.example}</div>
                    </div>
                    <div className="text-right tabular-nums flex-shrink-0">
                      <div className="font-bold text-foreground">₹{slab.token}</div>
                      <div className="text-[11px] text-emerald-600 dark:text-emerald-400">Card ₹{slab.card}</div>
                    </div>
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-muted-foreground">
                Up to 2 children under 90 cm (3 ft) ride free. Max stay inside fare gates: 120 mins (₹10/hr overstay fee, ₹50 cap).
              </p>
            </div>
          </div>
        )}

        {/* TIMINGS GUIDE */}
        {!activeLineInfo && activeGuide === 'timings' && (
          <div className="space-y-3">
            <div className="rounded-xl border border-border divide-y divide-border/60 overflow-hidden">
              {(['blue', 'red', 'green', 'purple'] as const).map((k) => {
                const info = METRO_LINES[k];
                const localizedLineName =
                  language === 'gu' ? info.nameGu : language === 'hi' ? info.nameHi : info.name;
                const firstStationId = lineStations[k]?.[0];
                const liveWin = firstStationId ? getServiceWindow(firstStationId) : null;
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => onSelectLine(k)}
                    className="w-full p-3 text-left hover:bg-muted/50 transition-colors space-y-1 cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-foreground flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: LINE_COLORS[k] }} />
                        {localizedLineName}
                      </span>
                      <span className="text-xs font-medium text-primary tabular-nums">
                        {liveWin ? `${liveWin.first} – ${liveWin.last}` : info.operatingHours}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">{info.headway}</p>
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-muted-foreground">
              Peak office hours: 08:00–11:00 AM &amp; 05:00–08:00 PM (5–7 min on Blue &amp; Red). Sundays start at 07:00 AM (10–12 min headway).
            </p>
            <button
              type="button"
              onClick={() => onPlanRoute()}
              className="w-full py-2.5 px-4 rounded-xl bg-primary text-primary-foreground font-semibold text-xs flex items-center justify-center gap-2 hover:opacity-90 transition-opacity cursor-pointer"
            >
              <Route className="w-4 h-4" />
              <span>{t('guide.planRouteCta', language)}</span>
            </button>
          </div>
        )}

        {/* AIRPORT GUIDE */}
        {!activeLineInfo && activeGuide === 'airport' && (
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground leading-relaxed">
              GMRC Phase 2A Airport spur is under construction. Board to <strong className="text-foreground">Koteshwar Road (6.8 km)</strong> or <strong className="text-foreground">Motera Stadium (7.5 km)</strong> for a 12–18 min auto/cab transfer to SVPIA Terminals 1 &amp; 2. 1 bag up to 25 kg allowed free.
            </p>
            <div className="rounded-xl border border-border divide-y divide-border/60 overflow-hidden">
              {AIRPORT_STATIONS.map((hub) => {
                const st = stations[hub.id];
                return (
                  <button
                    key={hub.id}
                    type="button"
                    onClick={() => onSelectStation(hub.id)}
                    className="w-full px-3 py-2.5 text-left hover:bg-muted/60 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-foreground">{st ? getStationName(st, language) : hub.id}</span>
                      <span className="font-semibold text-primary tabular-nums">{hub.dist} · {hub.drive}</span>
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-0.5">{hub.note}</p>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => onPlanRoute(undefined, 'koteshwar_road')}
              className="w-full py-2.5 px-4 rounded-xl bg-primary text-primary-foreground font-semibold text-xs flex items-center justify-center gap-2 hover:opacity-90 transition-opacity cursor-pointer"
            >
              <Route className="w-4 h-4" />
              <span>Plan Route to Koteshwar Road (Nearest Airport Stop)</span>
            </button>
          </div>
        )}

        {/* STADIUM MATCH-DAY GUIDE */}
        {!activeLineInfo && activeGuide === 'stadium' && (
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground leading-relaxed">
              <strong className="text-foreground">Motera Stadium Metro Station (Red Line)</strong> serves Narendra Modi Stadium directly via Gate 1 &amp; Gate 2 within short walking distance.
            </p>
            <div className="rounded-xl border border-border p-3 bg-muted/25 space-y-2 text-xs">
              <div className="font-semibold text-foreground">Key Match &amp; Concert Tips</div>
              <ul className="space-y-1.5 text-muted-foreground list-disc pl-4">
                <li><strong className="text-foreground">From Kalupur Railway / Old City:</strong> Blue Line → interchange at Old High Court (single ticket) → Red Line northbound to Motera Stadium (~26 mins, ₹20 / ₹18 Card).</li>
                <li><strong className="text-foreground">From Gandhinagar / GIFT City:</strong> Take Yellow Line southbound directly past Koteshwar Road to Motera Stadium.</li>
                <li><strong className="text-foreground">Extended Post-Match Service:</strong> For IPL &amp; international fixtures, GMRC typically announces extended trains past midnight with 3–5 min exit headway.</li>
              </ul>
            </div>
            <button
              type="button"
              onClick={() => onPlanRoute(undefined, 'motera_stadium')}
              className="w-full py-2.5 px-4 rounded-xl bg-primary text-primary-foreground font-semibold text-xs flex items-center justify-center gap-2 hover:opacity-90 transition-opacity cursor-pointer"
            >
              <Route className="w-4 h-4" />
              <span>Plan Route to Motera Stadium</span>
            </button>
          </div>
        )}

        {/* GIFT CITY GUIDE */}
        {!activeLineInfo && activeGuide === 'gift-city' && (
          <div className="space-y-3">
            <div className="flex items-start gap-2 p-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs text-amber-800 dark:text-amber-300">
              <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span>{t('guide.middayBreakAlert', language)}</span>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Reach <strong className="text-foreground">GIFT City</strong> and <strong className="text-foreground">PDPU (PDEU)</strong> by riding Yellow Line to <strong className="text-foreground">GNLU</strong> and switching to the Purple Line shuttle. During the midday break, AhmMetro automatically suggests connecting feeder bus options in Plan Route.
            </p>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <button
                type="button"
                onClick={() => onSelectStation('gnlu')}
                className="p-2.5 rounded-xl border border-border bg-muted/25 text-left hover:bg-muted/60 transition-colors cursor-pointer"
              >
                <div className="font-semibold text-foreground">GNLU Interchange</div>
                <div className="text-[11px] text-muted-foreground">Tap for live departures</div>
              </button>
              <button
                type="button"
                onClick={() => onSelectStation('gift_city')}
                className="p-2.5 rounded-xl border border-border bg-muted/25 text-left hover:bg-muted/60 transition-colors cursor-pointer"
              >
                <div className="font-semibold text-foreground">GIFT City Terminal</div>
                <div className="text-[11px] text-muted-foreground">IFSC Towers &amp; Club</div>
              </button>
            </div>
            <button
              type="button"
              onClick={() => onPlanRoute(undefined, 'gift_city')}
              className="w-full py-2.5 px-4 rounded-xl bg-primary text-primary-foreground font-semibold text-xs flex items-center justify-center gap-2 hover:opacity-90 transition-opacity cursor-pointer"
            >
              <Route className="w-4 h-4" />
              <span>Plan Route to GIFT City</span>
            </button>
          </div>
        )}

        {/* PARKING GUIDE */}
        {!activeLineInfo && activeGuide === 'parking' && (
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground leading-relaxed">
              Dedicated parking sits at major terminals and rail hubs via <strong className="text-foreground">AMC &amp; municipal Pay &amp; Park lots</strong> (cash/UPI only; Metro Smart Cards are valid only for train fare gates). Avoid overnight parking outside 24h railway complexes.
            </p>
            <div className="rounded-xl border border-border divide-y divide-border/60 overflow-hidden">
              {PARKING_HUBS.map((hub) => {
                const st = stations[hub.id];
                return (
                  <button
                    key={hub.id}
                    type="button"
                    onClick={() => onSelectStation(hub.id)}
                    className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-muted/60 transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-xs text-foreground flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: LINE_COLORS[hub.line] }} />
                        {st ? getStationName(st, language) : hub.name}
                      </div>
                      <div className="text-[11px] text-muted-foreground">{hub.type}</div>
                    </div>
                    <span className="text-[11px] font-medium text-primary flex-shrink-0">View →</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* INTERCHANGE GUIDE */}
        {!activeLineInfo && activeGuide === 'interchange' && (
          <div className="space-y-3">
            <div className="space-y-2">
              {[
                {
                  id: 'old_high_court',
                  title: 'Old High Court (Blue ↔ Red)',
                  detail: 'Level 1 Blue Line ↔ Level 2 Red Line. Single ticket/Smart Card works across both lines without exiting fare gates.',
                },
                {
                  id: 'koteshwar_road',
                  title: 'Koteshwar Road / Motera (Red ↔ Yellow)',
                  detail: 'North-South Red Line meets Gandhinagar Yellow Line. Many through-trains continue directly across corridors.',
                },
                {
                  id: 'gnlu',
                  title: 'GNLU (Yellow ↔ Purple)',
                  detail: 'Transfer platform for PDEU & GIFT City shuttle branch (check 10:18 AM–04:06 PM midday break).',
                },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectStation(item.id)}
                  className="w-full p-3 rounded-xl border border-border bg-muted/25 hover:bg-muted/60 text-left transition-colors cursor-pointer space-y-1"
                >
                  <div className="font-semibold text-xs text-foreground">{item.title}</div>
                  <p className="text-[11px] text-muted-foreground leading-relaxed">{item.detail}</p>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* STATIONS DIRECTORY */}
        {!activeLineInfo && activeGuide === 'stations' && (
          <div className="space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={stationSearch}
                onChange={(e) => setStationSearch(e.target.value)}
                placeholder={t('guide.stationSearch', language)}
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-muted/40 border border-border text-xs text-foreground placeholder:text-muted-foreground"
              />
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {(['all', 'blue', 'red', 'green', 'purple'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setStationLineFilter(f)}
                  className={cn(
                    'px-2 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer flex items-center gap-1',
                    stationLineFilter === f
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'border-border/70 text-muted-foreground hover:bg-muted/50'
                  )}
                >
                  {f !== 'all' && <span className="w-2 h-2 rounded-full" style={{ backgroundColor: LINE_COLORS[f] }} />}
                  <span>
                    {f === 'all'
                      ? t('guide.allLines', language)
                      : f === 'green'
                        ? 'Yellow'
                        : f.charAt(0).toUpperCase() + f.slice(1)}
                  </span>
                </button>
              ))}
            </div>

            <div className="rounded-xl border border-border divide-y divide-border/60 overflow-hidden max-h-[38vh] overflow-y-auto">
              {filteredDirectoryStations.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => onSelectStation(st.id)}
                  className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-muted/60 transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-xs text-foreground truncate">{getStationName(st, language)}</div>
                    <div className="text-[11px] text-muted-foreground">
                      {st.isInterchange ? 'Interchange · ' : st.isUnderground ? 'Underground · ' : ''}
                      {st.lines.map(l => (l === 'green' ? 'Yellow' : l.charAt(0).toUpperCase() + l.slice(1))).join(' + ')}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    {st.lines.map(l => (
                      <span
                        key={l}
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: LINE_COLORS[l] }}
                      />
                    ))}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
