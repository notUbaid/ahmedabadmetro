/**
 * SEO & SSG Route Normalization Engine
 * 
 * Provides bidirectional resolution between clean URL slugs and internal station IDs,
 * as well as route slug parsing and line mapping.
 */

import { stations, type Station } from '../data/metroData.ts';

// Custom slug overrides for stations whose ID doesn't directly map to standard hyphenation
const ID_TO_SLUG_OVERRIDES: Record<string, string> = {
  stadium: 'sp-stadium',
};

const SLUG_TO_ID_OVERRIDES: Record<string, string> = {
  'sp-stadium': 'stadium',
  's-p-stadium': 'stadium',
  'stadium': 'stadium',
  'sabarmati-station': 'sabarmati',
};

/**
 * Converts a station ID into a clean, SEO-friendly URL slug.
 * e.g. "motera_stadium" -> "motera-stadium", "stadium" -> "sp-stadium"
 */
export function stationToSlug(stationId: string): string {
  if (Object.prototype.hasOwnProperty.call(ID_TO_SLUG_OVERRIDES, stationId)) {
    return ID_TO_SLUG_OVERRIDES[stationId];
  }
  return stationId.toLowerCase().replace(/_/g, '-');
}

/**
 * Resolves a URL slug back to the canonical station ID.
 * Supports both hyphenated slugs ("motera-stadium") and direct IDs ("motera_stadium").
 */
export function slugToStationId(slug: string): string | null {
  if (!slug) return null;
  const normalized = slug.toLowerCase().trim();

  // Check explicit overrides first (own-property check blocks Object.prototype keys)
  if (Object.prototype.hasOwnProperty.call(SLUG_TO_ID_OVERRIDES, normalized)) {
    return SLUG_TO_ID_OVERRIDES[normalized];
  }

  // Check direct match in station registry
  if (Object.prototype.hasOwnProperty.call(stations, normalized)) {
    return normalized;
  }

  // Check underscore conversion
  const withUnderscore = normalized.replace(/-/g, '_');
  if (Object.prototype.hasOwnProperty.call(stations, withUnderscore)) {
    return withUnderscore;
  }

  // Search by station name match
  for (const [id, st] of Object.entries(stations)) {
    if (st.name.toLowerCase().replace(/[^a-z0-9]/g, '-') === normalized) {
      return id;
    }
    if (st.aliases?.some(a => a.toLowerCase().replace(/[^a-z0-9]/g, '-') === normalized)) {
      return id;
    }
  }

  return null;
}

/**
 * Resolves a station slug to the full Station object.
 */
export function getStationFromSlug(slug: string): Station | null {
  const id = slugToStationId(slug);
  return id && Object.prototype.hasOwnProperty.call(stations, id) ? stations[id] : null;
}

/**
 * Converts a pair of station IDs into a clean route slug.
 * e.g. ("kalupur", "motera_stadium") -> "kalupur-to-motera-stadium"
 */
export function routeToSlug(fromId: string, toId: string): string {
  return `${stationToSlug(fromId)}-to-${stationToSlug(toId)}`;
}

/**
 * Parses a route slug (e.g. "kalupur-to-motera-stadium") into origin and destination station IDs.
 */
export function parseRouteSlug(slug: string): { fromId: string; toId: string } | null {
  if (!slug) return null;
  const parts = slug.toLowerCase().trim().split('-to-');
  if (parts.length !== 2) return null;

  const fromId = slugToStationId(parts[0]);
  const toId = slugToStationId(parts[1]);

  if (!fromId || !toId || fromId === toId) {
    return null;
  }

  return { fromId, toId };
}

export type MetroLineKey = 'blue' | 'red' | 'green' | 'purple';

export interface MetroLineInfo {
  key: MetroLineKey;
  slug: string;
  name: string;
  nameGu: string;
  nameHi: string;
  color: string;
  terminalA: string;
  terminalB: string;
  stationCount: number;
  distanceKm: number;
  operatingHours: string;
  headway: string;
}

export const METRO_LINES: Record<MetroLineKey, MetroLineInfo> = {
  blue: {
    key: 'blue',
    slug: 'blue-line',
    name: 'Blue Line (East-West Corridor)',
    nameGu: 'બ્લૂ લાઇન (પૂર્વ-પશ્ચિમ કોરિડોર)',
    nameHi: 'ब्लू लाइन (पूर्व-पश्चिम कॉरिडोर)',
    color: '#0066CC',
    terminalA: 'Thaltej Gam',
    terminalB: 'Vastral Gam',
    stationCount: 18,
    distanceKm: 21.16,
    operatingHours: '06:20 AM – 10:00 PM',
    headway: 'Peak: 5–7 mins | Off-Peak: 10–15 mins | Sunday: 12 mins',
  },
  red: {
    key: 'red',
    slug: 'red-line',
    name: 'Red Line (North-South Corridor)',
    nameGu: 'રેડ લાઇન (ઉત્તર-દક્ષિણ કોરિડોર)',
    nameHi: 'रेड लाइन (उत्तर-दक्षिण कॉरिडोर)',
    color: '#DC2626',
    terminalA: 'APMC (Vasna)',
    terminalB: 'Koteshwar Road',
    stationCount: 16,
    distanceKm: 20.2,
    operatingHours: '06:16 AM – 10:00 PM',
    headway: 'Peak & Off-Peak: Every 12 mins | Late Night: Every 20 mins',
  },
  green: {
    key: 'green',
    slug: 'yellow-line',
    name: 'Yellow Line (Gandhinagar Extension)',
    nameGu: 'યેલો લાઇન (ગાંધીનગર લાઈન)',
    nameHi: 'येलो लाइन (गांधीनगर लाइन)',
    color: '#EAB308',
    terminalA: 'Motera Stadium / Koteshwar Road',
    terminalB: 'Mahatma Mandir',
    stationCount: 20,
    distanceKm: 28.2,
    operatingHours: '06:40 AM – 10:03 PM (Sector 1: 06:56 AM – 09:46 PM)',
    headway: 'Every 15–25 mins (Gandhinagar corridor)',
  },
  purple: {
    key: 'purple',
    slug: 'purple-line',
    name: 'Purple Line (GIFT City Branch)',
    nameGu: 'પર્પલ લાઇન (ગિફ્ટ સિટી શાખા)',
    nameHi: 'पर्पल लाइन (गिफ्ट सिटी शाखा)',
    color: '#9333EA',
    terminalA: 'GNLU',
    terminalB: 'GIFT City',
    stationCount: 3,
    distanceKm: 5.4,
    operatingHours: 'Morning: 07:36 AM – 10:18 AM | Evening: 04:06 PM – 07:15 PM',
    headway: 'Every 8–15 minutes during operating shifts',
  },
};

export type SeoLanguage = 'en' | 'gu' | 'hi';

export const SEO_LANGUAGES: readonly SeoLanguage[] = ['en', 'gu', 'hi'];

export type GuideRouteKey =
  | 'map'
  | 'stations'
  | 'routes'
  | 'fare'
  | 'timings'
  | 'airport'
  | 'parking'
  | 'interchange'
  | 'stadium'
  | 'gift-city';

export const STATIC_GUIDE_SLUGS = [
  'map',
  'stations',
  'routes',
  'route',
  'live',
  'gandhinagar',
  'places',
  'place',
  'fare',
  'fare-chart',
  'timings',
  'airport',
  'parking',
  'interchange',
  'stadium',
  'gift-city',
] as const;

/**
 * Strips optional /gu or /hi language prefix from a pathname.
 */
export function extractLangFromPathname(pathname: string): {
  lang: SeoLanguage;
  cleanPath: string;
} {
  const raw = (pathname || '/').trim();
  const normalized = raw.startsWith('/') ? raw : `/${raw}`;
  const lower = normalized.toLowerCase();

  for (const code of ['gu', 'hi'] as const) {
    if (lower === `/${code}` || lower === `/${code}/`) {
      return { lang: code, cleanPath: '/' };
    }
    if (lower.startsWith(`/${code}/`)) {
      const rest = normalized.slice(code.length + 1) || '/';
      return { lang: code, cleanPath: rest.startsWith('/') ? rest : `/${rest}` };
    }
  }

  return { lang: 'en', cleanPath: normalized };
}

/**
 * Resolves high-intent SEO paths to localized language, guide sheet, line key,
 * station ID, or route origin/destination pair.
 */
export function resolveSeoPathname(pathname: string): {
  lang: SeoLanguage;
  cleanPath: string;
  guideKey: GuideRouteKey | null;
  lineKey: MetroLineKey | null;
  stationId: string | null;
  routePair: { fromId: string; toId: string } | null;
  placeSlug: string | null;
  isPlacesDirectory: boolean;
  isDeepLinkPath: boolean;
} {
  const { lang, cleanPath } = extractLangFromPathname(pathname);
  const pathLow = cleanPath.toLowerCase().replace(/\/+$/, '') || '/';

  let guideKey: GuideRouteKey | null = null;
  let lineKey: MetroLineKey | null = null;
  let stationId: string | null = null;
  let routePair: { fromId: string; toId: string } | null = null;
  let placeSlug: string | null = null;
  let isPlacesDirectory = false;

  if (pathLow.startsWith('/station/')) {
    const slug = pathLow.slice('/station/'.length);
    stationId = slugToStationId(slug);
  } else if (pathLow.startsWith('/route/')) {
    const slug = pathLow.slice('/route/'.length);
    routePair = parseRouteSlug(slug);
  } else if (pathLow.startsWith('/near/')) {
    placeSlug = pathLow.slice('/near/'.length) || null;
  } else if (pathLow.startsWith('/line/')) {
    const slug = pathLow.slice('/line/'.length);
    lineKey = slugToLineKey(slug);
  } else if (pathLow === '/places' || pathLow === '/place') {
    isPlacesDirectory = true;
  } else if (pathLow === '/routes' || pathLow === '/route') {
    guideKey = 'routes';
  } else if (pathLow === '/stations') {
    guideKey = 'stations';
  } else if (pathLow === '/map') {
    guideKey = 'map';
  } else if (pathLow === '/fare' || pathLow === '/fare-chart') {
    guideKey = 'fare';
  } else if (pathLow === '/timings') {
    guideKey = 'timings';
  } else if (pathLow === '/airport') {
    guideKey = 'airport';
    stationId = 'koteshwar_road';
  } else if (pathLow === '/parking') {
    guideKey = 'parking';
  } else if (pathLow === '/interchange') {
    guideKey = 'interchange';
    stationId = 'old_high_court';
  } else if (pathLow === '/stadium') {
    guideKey = 'stadium';
    stationId = 'motera_stadium';
  } else if (pathLow === '/gift-city') {
    guideKey = 'gift-city';
    stationId = 'gift_city';
    lineKey = 'purple';
  } else if (pathLow === '/live' || pathLow === '/live-tracking' || pathLow === '/running-status') {
    guideKey = 'map';
  } else if (pathLow === '/gandhinagar') {
    lineKey = 'green';
  }

  const isDeepLinkPath =
    pathLow !== '/' &&
    (pathLow.startsWith('/station/') ||
      pathLow.startsWith('/route/') ||
      pathLow.startsWith('/near/') ||
      pathLow.startsWith('/line/') ||
      isPlacesDirectory ||
      (STATIC_GUIDE_SLUGS as readonly string[]).includes(pathLow.slice(1)));

  return {
    lang,
    cleanPath,
    guideKey,
    lineKey,
    stationId,
    routePair,
    placeSlug,
    isPlacesDirectory,
    isDeepLinkPath,
  };
}

export function slugToLineKey(slug: string): MetroLineKey | null {
  const norm = slug.toLowerCase().replace(/-line$/, '');
  if (norm === 'yellow' || norm === 'green') {
    return 'green';
  }
  if (norm === 'blue' || norm === 'red' || norm === 'purple') {
    return norm as MetroLineKey;
  }
  return null;
}

const SEO_DISPLAY_NAME_OVERRIDES: Record<string, string> = {
  'Sector-1': 'Sector 1',
  'Sector-10A': 'Sector 10A',
  'Sector-16': 'Sector 16',
  'Sector-24': 'Sector 24',
  'S P Stadium': 'SP Stadium',
};

/**
 * Curated priority commuter, campus, airport, stadium, and live high-search corridors.
 * Drives sitemap weighting, llms.txt/llms-full.txt ordering, /routes showcase, and cross-linking.
 */
export const PRIORITY_TRAVEL_CORRIDORS: ReadonlyArray<readonly [string, string]> = [
  // Live production highest-searched commuter pairs & reverses
  ['sector_16', 'thaltej'],
  ['sector_24', 'tapovan_circle'],
  ['jivraj_park', 'infocity'],
  ['doordarshan_kendra', 'stadium'],
  ['stadium', 'doordarshan_kendra'],
  ['randesan', 'kalupur'],
  ['vishwakarma_college', 'randesan'],
  ['thaltej', 'rabari_colony'],
  ['tapovan_circle', 'kalupur'],
  ['akshardham', 'tapovan_circle'],
  ['vadaj', 'apparel_park'],
  ['stadium', 'kalupur'],
  ['thaltej', 'sector_16'],
  ['tapovan_circle', 'sector_24'],
  ['infocity', 'jivraj_park'],
  ['kalupur', 'randesan'],
  ['kalupur', 'tapovan_circle'],
  ['apparel_park', 'vadaj'],

  // Major Rail, Airport, Stadium, IT & Secretariat travel corridors
  ['kalupur', 'thaltej'],
  ['kalupur', 'thaltej_gam'],
  ['kalupur', 'vastral_gam'],
  ['kalupur', 'motera_stadium'],
  ['kalupur', 'gift_city'],
  ['kalupur', 'old_high_court'],
  ['kalupur', 'paldi'],
  ['kalupur', 'ranip'],
  ['kalupur', 'sabarmati_railway_station'],
  ['kalupur', 'sabarmati'],
  ['kalupur', 'koteshwar_road'],
  ['kalupur', 'gnlu'],
  ['kalupur', 'infocity'],
  ['kalupur', 'sector_1'],
  ['kalupur', 'sachivalaya'],
  ['kalupur', 'akshardham'],
  ['kalupur', 'mahatma_mandir'],
  ['kalupur', 'apmc'],
  ['kalupur', 'gujarat_university'],
  ['kalupur', 'commerce_six_road'],
  ['kalupur', 'gandhigram'],
  ['kalupur', 'kankaria_east'],
  ['kalupur', 'pdpu'],
  ['kalupur', 'apparel_park'],
  ['kalupur', 'shahpur'],

  // East-West & West-Gandhinagar daily commuter backbone
  ['thaltej', 'vastral_gam'],
  ['thaltej_gam', 'vastral_gam'],
  ['thaltej', 'old_high_court'],
  ['thaltej', 'motera_stadium'],
  ['thaltej', 'gift_city'],
  ['thaltej', 'sector_1'],
  ['thaltej', 'infocity'],
  ['thaltej', 'gnlu'],
  ['thaltej', 'mahatma_mandir'],
  ['thaltej', 'paldi'],
  ['thaltej', 'apmc'],
  ['thaltej', 'kankaria_east'],
  ['thaltej', 'koteshwar_road'],
  ['thaltej', 'sabarmati_railway_station'],
  ['thaltej', 'sabarmati'],
  ['thaltej', 'ranip'],
  ['thaltej', 'vadaj'],

  // North-South Red Line & Central Interchange connectors
  ['apmc', 'motera_stadium'],
  ['apmc', 'koteshwar_road'],
  ['apmc', 'mahatma_mandir'],
  ['apmc', 'old_high_court'],
  ['apmc', 'sabarmati_railway_station'],
  ['apmc', 'sabarmati'],
  ['apmc', 'ranip'],
  ['apmc', 'gift_city'],
  ['apmc', 'gnlu'],
  ['apmc', 'vastral_gam'],
  ['old_high_court', 'motera_stadium'],
  ['old_high_court', 'gift_city'],
  ['old_high_court', 'sector_1'],
  ['old_high_court', 'infocity'],
  ['old_high_court', 'gnlu'],
  ['old_high_court', 'mahatma_mandir'],
  ['old_high_court', 'vastral_gam'],
  ['old_high_court', 'kankaria_east'],
  ['old_high_court', 'sabarmati_railway_station'],
  ['old_high_court', 'sabarmati'],
  ['old_high_court', 'ranip'],
  ['old_high_court', 'koteshwar_road'],

  // University, GIFT City, Sabarmati HSR & Airport corridors
  ['paldi', 'gnlu'],
  ['paldi', 'gift_city'],
  ['paldi', 'motera_stadium'],
  ['paldi', 'sector_1'],
  ['paldi', 'infocity'],
  ['paldi', 'mahatma_mandir'],
  ['paldi', 'vastral_gam'],
  ['gnlu', 'gift_city'],
  ['gnlu', 'pdpu'],
  ['gnlu', 'motera_stadium'],
  ['gnlu', 'sector_1'],
  ['gnlu', 'infocity'],
  ['gnlu', 'mahatma_mandir'],
  ['gujarat_university', 'infocity'],
  ['gujarat_university', 'gnlu'],
  ['gujarat_university', 'gift_city'],
  ['gujarat_university', 'motera_stadium'],
  ['gujarat_university', 'vastral_gam'],
  ['sabarmati_railway_station', 'motera_stadium'],
  ['sabarmati_railway_station', 'sector_1'],
  ['sabarmati_railway_station', 'gift_city'],
  ['sabarmati_railway_station', 'koteshwar_road'],
  ['sabarmati_railway_station', 'gnlu'],
  ['paldi', 'sabarmati_railway_station'],
  ['sabarmati', 'motera_stadium'],
  ['sabarmati', 'sector_1'],
  ['sabarmati', 'gift_city'],
  ['sabarmati', 'koteshwar_road'],
  ['ranip', 'motera_stadium'],
  ['ranip', 'mahatma_mandir'],
  ['ranip', 'sector_1'],
  ['ranip', 'gift_city'],
  ['koteshwar_road', 'gift_city'],
  ['koteshwar_road', 'motera_stadium'],
  ['koteshwar_road', 'sector_1'],
  ['koteshwar_road', 'mahatma_mandir'],
  ['kankaria_east', 'motera_stadium'],
  ['kankaria_east', 'gift_city'],
  ['kankaria_east', 'apmc'],
  ['jivraj_park', 'kalupur'],
  ['jivraj_park', 'old_high_court'],
  ['vadaj', 'kalupur'],
  ['rabari_colony', 'kalupur'],
  ['infocity', 'mahatma_mandir'],
  ['infocity', 'gift_city'],
  ['sachivalaya', 'mahatma_mandir'],
  ['sachivalaya', 'old_high_court'],
];

const PRIORITY_CORRIDOR_RANK: Map<string, number> = (() => {
  const rankMap = new Map<string, number>();
  let idx = 0;
  for (const [a, b] of PRIORITY_TRAVEL_CORRIDORS) {
    const fwd = `${a}->${b}`;
    if (!rankMap.has(fwd)) rankMap.set(fwd, idx++);
    const rev = `${b}->${a}`;
    if (!rankMap.has(rev)) rankMap.set(rev, idx + 500);
  }
  return rankMap;
})();

const DEFAULT_FALLBACK_HUBS = [
  'kalupur',
  'old_high_court',
  'thaltej',
  'motera_stadium',
  'gift_city',
  'sector_1',
  'infocity',
  'gnlu',
  'sabarmati_railway_station',
  'sabarmati',
  'paldi',
  'apmc',
  'vastral_gam',
] as const;

export function getRoutePriorityRank(fromId: string, toId: string): number {
  return PRIORITY_CORRIDOR_RANK.get(`${fromId}->${toId}`) ?? 9999;
}

export function isPriorityTravelRoute(fromId: string, toId: string): boolean {
  return PRIORITY_CORRIDOR_RANK.has(`${fromId}->${toId}`);
}

export function getPriorityRouteDestinations(originId: string, limit = 10): string[] {
  const out: string[] = [];
  const seen = new Set<string>([originId]);

  for (const [a, b] of PRIORITY_TRAVEL_CORRIDORS) {
    const candidate = a === originId ? b : b === originId ? a : null;
    if (candidate && !seen.has(candidate) && Object.prototype.hasOwnProperty.call(stations, candidate)) {
      seen.add(candidate);
      out.push(candidate);
      if (out.length >= limit) return out;
    }
  }

  for (const hub of DEFAULT_FALLBACK_HUBS) {
    if (!seen.has(hub) && Object.prototype.hasOwnProperty.call(stations, hub)) {
      seen.add(hub);
      out.push(hub);
      if (out.length >= limit) return out;
    }
  }

  return out;
}

/**
 * Formats station names to match natural commuter search queries (e.g. "Sector-1" -> "Sector 1").
 */
export function formatSeoStationName(name: string): string {
  return SEO_DISPLAY_NAME_OVERRIDES[name] || name;
}

/**
 * Shared title, meta description, and H1 builder used identically across static HTML (SSG)
 * and hydrated React (CanonicalHead / RouteSeoLanding) so Googlebot sees 1:1 parity.
 */
export function buildRouteSeoMeta(
  fromName: string,
  toName: string,
  info: {
    travelTimeMins: number;
    stopsCount: number;
    distanceKm: string;
    fare: number;
    discountFare: string;
    firstTrain: string;
    lastTrain: string;
    interchange?: string | null;
  }
): {
  fromSeo: string;
  toSeo: string;
  title: string;
  description: string;
  h1: string;
} {
  const fromSeo = formatSeoStationName(fromName);
  const toSeo = formatSeoStationName(toName);

  const fullTitle = `${fromSeo} to ${toSeo} Metro Time, Fare & Route | AhmMetro`;
  const title =
    fullTitle.length <= 63
      ? fullTitle
      : `${fromSeo} to ${toSeo} Metro Time & Fare | AhmMetro`;

  const hopNote = info.interchange ? `Change at ${info.interchange}` : 'Direct train';
  const description = `${fromSeo} to ${toSeo} Metro takes ~${info.travelTimeMins} mins (${info.stopsCount} stops, ${hopNote}). Fare ₹${info.fare}, Card ₹${info.discountFare}. First ${info.firstTrain}, last ${info.lastTrain}, route map & live trains.`;
  const h1 = `${fromSeo} to ${toSeo} Metro Time, Route & Fare`;

  return { fromSeo, toSeo, title, description, h1 };
}
