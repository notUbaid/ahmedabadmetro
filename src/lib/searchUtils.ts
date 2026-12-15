import { stations, Station } from '@/data/metroData';
import { PopularPlace } from '@/data/popularPlaces';
import { getHaversineDistance } from '@/lib/utils';

export interface SearchIntent {
  isNearestIntent: boolean;
  cleanedQuery: string;
  tokens: string[];
}

export interface LocalPlaceItem {
  n: string;
  t: string;
  c: readonly [number, number] | number[];
}

export interface LocalPlaceMatch {
  place: LocalPlaceItem;
  score: number;
  nearestStationId: string;
  nearestStationName: string;
  nearestStationDist: number;
}

export interface CuratedPlaceMatch {
  place: PopularPlace;
  score: number;
  nearestStationId: string;
  nearestStationName: string;
  nearestStationDist: number;
}

interface PrecomputedNearest {
  id: string;
  name: string;
  distanceKm: number;
  station: Station;
  stationSearchHay: string;
}

interface QueryTokenMeta {
  raw: string;
  phonetic: string;
  maxDist: number;
}

// Cached flat array & station metadata to avoid Object.values(stations) allocations per call
const STATION_LIST: Station[] = Object.values(stations);
const STATION_SEARCH_HAY = new Map<string, string>(
  STATION_LIST.map((st) => [
    st.id,
    [st.name, st.nameGu, st.nameHi, ...(st.aliases || [])]
      .filter(Boolean)
      .join(' ')
      .toLowerCase(),
  ])
);

// Reusable DP scratch buffers for zero-GC bounded Damerau-Levenshtein
const MAX_EDIT_WORD_LEN = 64;
const dpPrevPrev = new Int32Array(MAX_EDIT_WORD_LEN + 1);
const dpPrev = new Int32Array(MAX_EDIT_WORD_LEN + 1);
const dpCurr = new Int32Array(MAX_EDIT_WORD_LEN + 1);

/**
 * Computes bounded Damerau-Levenshtein distance with adjacent transposition support.
 * Returns `maxDist + 1` immediately when distance provably exceeds `maxDist`.
 */
export function boundedEditDistance(a: string, b: string, maxDist: number): number {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > maxDist) return maxDist + 1;
  if (m === 0) return n <= maxDist ? n : maxDist + 1;
  if (n === 0) return m <= maxDist ? m : maxDist + 1;

  // Fallback safely for unusually long strings (> 64 chars)
  if (m > MAX_EDIT_WORD_LEN || n > MAX_EDIT_WORD_LEN) {
    return maxDist + 1;
  }

  for (let j = 0; j <= n; j++) dpPrev[j] = j;

  for (let i = 1; i <= m; i++) {
    dpCurr[0] = i;
    let rowMin = dpCurr[0];
    const ai = a.charCodeAt(i - 1);

    for (let j = 1; j <= n; j++) {
      const bj = b.charCodeAt(j - 1);
      const cost = ai === bj ? 0 : 1;
      let val = dpPrev[j] + 1; // deletion
      const ins = dpCurr[j - 1] + 1;
      if (ins < val) val = ins;
      const sub = dpPrev[j - 1] + cost;
      if (sub < val) val = sub;

      if (
        i > 1 &&
        j > 1 &&
        ai === b.charCodeAt(j - 2) &&
        a.charCodeAt(i - 2) === bj
      ) {
        const trans = dpPrevPrev[j - 2] + 1;
        if (trans < val) val = trans;
      }

      dpCurr[j] = val;
      if (val < rowMin) rowMin = val;
    }

    if (rowMin > maxDist) {
      return maxDist + 1;
    }

    dpPrevPrev.set(dpPrev.subarray(0, n + 1));
    dpPrev.set(dpCurr.subarray(0, n + 1));
  }

  return dpPrev[n] <= maxDist ? dpPrev[n] : maxDist + 1;
}

/**
 * Generates an Indian-English / Gujarati transliteration-aware phonetic skeleton
 * so misspellings & mispronunciations (e.g. "brudge"/"brij" -> "bridge",
 * "kafe" -> "cafe", "wadaj" -> "vadaj", "kankariya" -> "kankaria") match identically.
 */
export function toPhoneticKey(input: string): string {
  const clean = input.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!clean) return '';
  if (clean.length <= 2) return clean;

  const s = clean
    .replace(/dge?/g, 'j')
    .replace(/ph/g, 'f')
    .replace(/gh/g, 'g')
    .replace(/bh/g, 'b')
    .replace(/dh/g, 'd')
    .replace(/th/g, 't')
    .replace(/kh/g, 'k')
    .replace(/sh/g, 's')
    .replace(/ch/g, '_')
    .replace(/ck|q/g, 'k')
    .replace(/x/g, 'ks')
    .replace(/ow/g, 'o')
    .replace(/w/g, 'v')
    .replace(/c(?=[eiy])/g, 's')
    .replace(/c/g, 'k')
    .replace(/_/g, 'c')
    .replace(/ee|ea|ei|ie/g, 'i')
    .replace(/oo|ou|uu/g, 'u')
    .replace(/ai|ay/g, 'e')
    .replace(/(.)\1+/g, '$1');

  const first = s[0];
  const rest = s.slice(1).replace(/[aeiouyh]/g, '');
  const skeleton = (first + rest).replace(/(.)\1+/g, '$1');
  return skeleton.length >= 2 ? skeleton : s.slice(0, 3);
}

// Cache phonetic keys for frequent short tokens
const phoneticCache = new Map<string, string>();
const getCachedPhonetic = (word: string): string => {
  let res = phoneticCache.get(word);
  if (res === undefined) {
    res = toPhoneticKey(word);
    if (phoneticCache.size > 4096) phoneticCache.clear();
    phoneticCache.set(word, res);
  }
  return res;
};

const splitWords = (text: string): string[] =>
  text
    .toLowerCase()
    .split(/[^a-z0-9\u0A80-\u0AFF\u0900-\u097F]+/)
    .filter((w) => w.length > 0);

const buildTokenMeta = (tokens: string[]): QueryTokenMeta[] =>
  tokens.map((raw) => ({
    raw,
    phonetic: raw.length >= 3 ? getCachedPhonetic(raw) : '',
    maxDist: raw.length >= 6 ? 2 : raw.length >= 4 ? 1 : 0,
  }));

// Robust intent patterns for nearest station queries across English, Gujarati, and Hindi
const INTENT_PATTERNS = [
  // English prefixes
  /^\s*nearest(?:\s+(?:metro|station))?(?:\s+(?:to|of|from|around))?\s+/i,
  /^\s*closest(?:\s+(?:metro|station))?(?:\s+(?:to|of|from|around))?\s+/i,
  /^\s*(?:metro|station)\s+near(?:est)?(?:\s+(?:to|of|from|around))?\s+/i,
  /^\s*near(?:est)?(?:\s+(?:metro|station))?(?:\s+(?:to|of|from|around))?\s+/i,
  /^\s*how\s+to\s+reach\s+/i,
  /^\s*route\s+to\s+/i,

  // English suffixes
  /\s+(?:nearest|closest)(?:\s+(?:metro|station))?\s*$/i,
  /\s+(?:metro|station)\s+near(?:by)?\s*$/i,
  /\s+near(?:by)?\s*$/i,

  // Gujarati prefixes / suffixes
  /^\s*(?:સૌથી\s+)?(?:નજીક(?:નું|ની|નો)?|પાસે(?:નું|ની|નો)?)(?:\s*(?:મેટ્રો|સ્ટેશન))?\s*/i,
  /\s*(?:સૌથી\s+)?(?:નજીક(?:નું|ની|નો)?|પાસે(?:નું|ની|નો)?)(?:\s*(?:મેટ્રો|સ્ટેશન))?\s*$/i,
  /\s*નજીક\s*$/i,
  /\s*પાસે\s*$/i,

  // Hindi prefixes / suffixes
  /^\s*(?:सबसे\s+)?(?:नजदीक|नज़दीक|पास)(?:\s*(?:का|की|કે))?(?:\s*(?:मेट्रो|स्टेशन))?\s*/i,
  /\s*(?:के\s+)?(?:पास|नजदीक|नज़दीक)(?:\s*(?:की|का|के))?(?:\s*(?:मेट्रो|स्टेशन))?\s*$/i,
  /\s*नजदीक\s*$/i,
  /\s*पास\s*$/i,
];

/**
 * Extracts natural language search intent, returning whether the user is searching for
 * the nearest station and the cleaned core entity name (e.g. "helipad exhibition").
 */
export function parseSearchIntent(rawQuery: string): SearchIntent {
  const trimmed = rawQuery.trim();
  if (!trimmed) {
    return { isNearestIntent: false, cleanedQuery: '', tokens: [] };
  }

  let cleaned = trimmed;
  let isNearestIntent = false;

  for (const pattern of INTENT_PATTERNS) {
    if (pattern.test(cleaned)) {
      isNearestIntent = true;
      cleaned = cleaned.replace(pattern, ' ').trim();
    }
  }

  cleaned = cleaned.replace(/\s+/g, ' ').trim().toLowerCase();

  if (!cleaned && isNearestIntent) {
    cleaned = trimmed.toLowerCase();
  }

  const tokens = cleaned
    .split(/[\s,.-]+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0);

  return {
    isNearestIntent,
    cleanedQuery: cleaned,
    tokens,
  };
}

/**
 * Compute Haversine distance in kilometers
 */
export function getDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  return getHaversineDistance(lat1, lon1, lat2, lon2) / 1000;
}

/**
 * Find nearest station to given coordinates synchronously and offline.
 * If designatedStationId is supplied (e.g. curated campus/hall), uses that station.
 */
export function findNearestStationSync(
  lat: number,
  lng: number,
  designatedStationId?: string
): {
  id: string;
  name: string;
  distanceKm: number;
  station: Station;
} {
  if (designatedStationId && stations[designatedStationId]) {
    const desStation = stations[designatedStationId];
    const dist = getDistanceKm(lat, lng, desStation.coordinates[0], desStation.coordinates[1]);
    return {
      id: desStation.id,
      name: desStation.name,
      distanceKm: dist,
      station: desStation,
    };
  }

  let nearestStation: Station = STATION_LIST[0];
  let minDistance = Infinity;

  for (let i = 0; i < STATION_LIST.length; i++) {
    const station = STATION_LIST[i];
    const dist = getDistanceKm(lat, lng, station.coordinates[0], station.coordinates[1]);
    if (dist < minDistance) {
      minDistance = dist;
      nearestStation = station;
    }
  }

  return {
    id: nearestStation.id,
    name: nearestStation.name,
    distanceKm: minDistance,
    station: nearestStation,
  };
}

const matchesWordFuzzy = (
  tokenMeta: QueryTokenMeta,
  targetWord: string,
  targetWordPhonetic: string
): boolean => {
  if (!tokenMeta.raw || !targetWord) return false;
  if (targetWord.includes(tokenMeta.raw)) return true;

  if (tokenMeta.phonetic && targetWordPhonetic && tokenMeta.phonetic === targetWordPhonetic) {
    return true;
  }

  if (
    tokenMeta.phonetic.length >= 4 &&
    targetWordPhonetic.length >= 4 &&
    tokenMeta.phonetic[0] === targetWordPhonetic[0] &&
    Math.abs(tokenMeta.phonetic.length - targetWordPhonetic.length) <= 1 &&
    boundedEditDistance(tokenMeta.phonetic, targetWordPhonetic, 1) <= 1
  ) {
    return true;
  }

  if (
    tokenMeta.maxDist > 0 &&
    targetWord.length >= 3 &&
    Math.abs(targetWord.length - tokenMeta.raw.length) <= tokenMeta.maxDist
  ) {
    // For single-typo short words (len 4-5), share first char or phonetic prefix to prevent noisy matches
    if (tokenMeta.maxDist === 1) {
      const sameLead =
        tokenMeta.raw[0] === targetWord[0] ||
        (tokenMeta.phonetic && targetWordPhonetic && tokenMeta.phonetic[0] === targetWordPhonetic[0]);
      if (!sameLead && boundedEditDistance(tokenMeta.raw, targetWord, 1) > 1) {
        return false;
      }
    }
    return boundedEditDistance(tokenMeta.raw, targetWord, tokenMeta.maxDist) <= tokenMeta.maxDist;
  }

  return false;
};

/**
 * Calculate multi-token, phonetic, and typo-tolerant matching score between query tokens
 * and target text + aliases. Returns score > 0 if matched, 0 if no match.
 */
export function scoreSearchMatch(
  primaryText: string,
  secondaryTexts: (string | undefined)[],
  tokens: string[],
  cleanQuery: string
): number {
  const normPrimary = primaryText.toLowerCase();
  const normAliases: string[] = [];
  for (let i = 0; i < secondaryTexts.length; i++) {
    const s = secondaryTexts[i];
    if (s) normAliases.push(s.toLowerCase());
  }

  // 1. Exact match (primary / alias / joined space-agnostic e.g. "manekchowk")
  if (normPrimary === cleanQuery) return 1000;
  for (let i = 0; i < normAliases.length; i++) {
    if (normAliases[i] === cleanQuery) return 900;
  }

  const joinedQuery = cleanQuery.replace(/\s+/g, '');
  const joinedPrimary = normPrimary.replace(/\s+/g, '');
  if (joinedQuery.length >= 3 && joinedPrimary === joinedQuery) return 980;

  // 2. Starts with query
  if (normPrimary.startsWith(cleanQuery) || (joinedQuery.length >= 3 && joinedPrimary.startsWith(joinedQuery))) {
    return 800;
  }
  for (let i = 0; i < normAliases.length; i++) {
    if (normAliases[i].startsWith(cleanQuery)) return 750;
  }

  // 3. Full clean query is a contiguous substring
  if (normPrimary.includes(cleanQuery) || (joinedQuery.length >= 3 && joinedPrimary.includes(joinedQuery))) {
    return 650;
  }
  for (let i = 0; i < normAliases.length; i++) {
    const a = normAliases[i];
    if (a.includes(cleanQuery) || (joinedQuery.length >= 4 && a.replace(/\s+/g, '').includes(joinedQuery))) {
      return 600;
    }
  }

  const primaryWords = splitWords(normPrimary);
  const primaryWordPhonetics = primaryWords.map((w) => (w.length >= 3 ? getCachedPhonetic(w) : ''));

  // 4. Tokenized exact-substring matching
  if (tokens.length > 1) {
    const combinedAliases = normAliases.length > 0 ? normAliases.join(' ') : '';
    const combined = combinedAliases ? `${normPrimary} ${combinedAliases}` : normPrimary;
    let matchedTokenCount = 0;

    for (let i = 0; i < tokens.length; i++) {
      if (combined.includes(tokens[i])) {
        matchedTokenCount++;
      }
    }

    if (matchedTokenCount === tokens.length) {
      const allInPrimary = tokens.every((t) => normPrimary.includes(t));
      return allInPrimary ? 550 : 500;
    }

    // 4b. Phonetic / typo-tolerant multi-token matching (e.g. "ellis brudge", "kankariya lake")
    const tokenMeta = buildTokenMeta(tokens);
    const aliasWords = combinedAliases ? splitWords(combinedAliases) : [];
    const aliasPhonetics = aliasWords.map((w) => (w.length >= 3 ? getCachedPhonetic(w) : ''));

    // Whole joined phonetic skeleton check ("ellisbrudge" === "ellisbridge", "manekchok" === "manekchowk")
    if (joinedQuery.length >= 4) {
      const qp = getCachedPhonetic(joinedQuery);
      if (qp && joinedPrimary.length >= 4 && getCachedPhonetic(joinedPrimary) === qp) {
        return 540;
      }
    }

    let fuzzyPrimaryHits = 0;
    let fuzzyCombinedHits = 0;
    for (let i = 0; i < tokenMeta.length; i++) {
      const tm = tokenMeta[i];
      if (normPrimary.includes(tm.raw) || primaryWords.some((w, wi) => matchesWordFuzzy(tm, w, primaryWordPhonetics[wi]))) {
        fuzzyPrimaryHits++;
        fuzzyCombinedHits++;
      } else if (
        combinedAliases.includes(tm.raw) ||
        aliasWords.some((w, wi) => matchesWordFuzzy(tm, w, aliasPhonetics[wi]))
      ) {
        fuzzyCombinedHits++;
      }
    }

    if (fuzzyCombinedHits === tokenMeta.length) {
      return fuzzyPrimaryHits === tokenMeta.length ? 495 : 460;
    }

    if (fuzzyCombinedHits >= Math.ceil(tokens.length * 0.75) || matchedTokenCount >= Math.ceil(tokens.length * 0.75)) {
      const bestHits = Math.max(fuzzyCombinedHits, matchedTokenCount);
      return 300 + (bestHits / tokens.length) * 100;
    }
  }

  // 5. Single-token partial substring or phonetic / typo tolerance
  if (tokens.length === 1 && tokens[0].length >= 2) {
    const t = tokens[0];
    if (normPrimary.includes(t)) return 400;
    for (let i = 0; i < normAliases.length; i++) {
      if (normAliases[i].includes(t)) return 400;
    }

    if (t.length >= 3) {
      const tm = buildTokenMeta(tokens)[0];
      if (tm.phonetic) {
        if (joinedPrimary.length >= 4 && getCachedPhonetic(joinedPrimary) === tm.phonetic) {
          return 460;
        }
        for (let wi = 0; wi < primaryWords.length; wi++) {
          if (matchesWordFuzzy(tm, primaryWords[wi], primaryWordPhonetics[wi])) {
            return 420;
          }
        }
        for (let ai = 0; ai < normAliases.length; ai++) {
          const awords = splitWords(normAliases[ai]);
          for (let wi = 0; wi < awords.length; wi++) {
            const w = awords[wi];
            if (matchesWordFuzzy(tm, w, w.length >= 3 ? getCachedPhonetic(w) : '')) {
              return 380;
            }
          }
        }
      }
    }
  }

  return 0;
}

// Query keyword -> matching OpenStreetMap / localPlaces categories
const CATEGORY_SYNONYM_GROUPS: { keywords: string[]; categories: string[] }[] = [
  { keywords: ['cafe', 'cafes', 'coffee', 'espresso', 'latte', 'cappuccino', 'chai', 'tea', 'bakery', 'kafe'], categories: ['cafe', 'bakery'] },
  { keywords: ['restaurant', 'restaurants', 'dining', 'dinner', 'lunch', 'food', 'thali', 'eat', 'bhojanalaya', 'dhaba', 'pizza', 'biryani', 'snacks', 'eatery'], categories: ['restaurant', 'food_court', 'fast_food'] },
  { keywords: ['dessert', 'sweets', 'icecream', 'ice', 'kulfi', 'cake', 'pastry'], categories: ['ice_cream', 'bakery'] },
  { keywords: ['mall', 'malls', 'shopping', 'plaza', 'supermarket'], categories: ['mall', 'supermarket', 'clothes'] },
  { keywords: ['cinema', 'movie', 'movies', 'multiplex', 'theatre', 'theater', 'pvr'], categories: ['cinema', 'theatre'] },
  { keywords: ['hospital', 'hospitals', 'clinic', 'medical', 'doctor', 'emergency'], categories: ['hospital', 'clinic'] },
  { keywords: ['temple', 'mandir', 'mosque', 'masjid', 'church', 'derasar', 'gurudwara'], categories: ['place_of_worship'] },
  { keywords: ['park', 'parks', 'garden', 'gardens', 'lake', 'zoo'], categories: ['park', 'garden', 'theme_park'] },
  { keywords: ['hotel', 'hotels', 'stay', 'resort', 'lodge', 'hostel'], categories: ['hotel', 'hostel'] },
  { keywords: ['museum', 'museums', 'heritage', 'monument', 'fort', 'stepwell', 'vav', 'art'], categories: ['museum', 'attraction', 'arts_centre'] },
  { keywords: ['college', 'colleges', 'university', 'campus', 'institute', 'school'], categories: ['college', 'university', 'school'] },
  { keywords: ['bank', 'atm'], categories: ['bank', 'atm'] },
  { keywords: ['petrol', 'fuel', 'cng', 'pump'], categories: ['fuel'] },
  { keywords: ['stadium', 'arena', 'sports'], categories: ['sports_centre', 'pitch', 'stadium'] },
  { keywords: ['library', 'books'], categories: ['library'] },
  { keywords: ['bridge'], categories: ['bridge', 'rail'] },
  { keywords: ['society', 'societies', 'flat', 'flats', 'apartment', 'apartments', 'residency', 'residential', 'bungalow', 'bungalows', 'tenament', 'tenaments', 'enclave', 'homes'], categories: ['apartments', 'residential', 'dormitory', 'bungalow', 'terrace', 'society'] },
  { keywords: ['office', 'offices', 'company', 'corporate', 'coworking', 'complex', 'commercial'], categories: ['office', 'commercial', 'company', 'it', 'coworking_space', 'retail'] },
  { keywords: ['locality', 'area', 'sector', 'nagar', 'colony', 'neighbourhood', 'suburb'], categories: ['suburb', 'neighbourhood', 'quarter', 'locality'] },
];

// Precomputed phonetic lookup for category keywords so typos like "resturant" or "hospitl" match category buckets
const CATEGORY_KEYWORD_INDEX: { kw: string; phonetic: string; categories: string[] }[] = CATEGORY_SYNONYM_GROUPS.flatMap(
  (g) =>
    g.keywords.map((kw) => ({
      kw,
      phonetic: kw.length >= 3 ? getCachedPhonetic(kw) : '',
      categories: g.categories,
    }))
);

function extractMatchedCategories(tokens: string[]): {
  matchedCats: Set<string>;
  nonCategoryTokens: QueryTokenMeta[];
} {
  const matchedCats = new Set<string>();
  const nonCatRaw: string[] = [];

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    const tokenPhon = token.length >= 3 ? getCachedPhonetic(token) : '';
    let tokenIsCat = false;

    for (let k = 0; k < CATEGORY_KEYWORD_INDEX.length; k++) {
      const entry = CATEGORY_KEYWORD_INDEX[k];
      if (
        entry.kw === token ||
        (tokenPhon && entry.phonetic && entry.phonetic === tokenPhon) ||
        (token.length >= 5 && entry.kw.length >= 5 && boundedEditDistance(token, entry.kw, 2) <= 2)
      ) {
        tokenIsCat = true;
        for (let c = 0; c < entry.categories.length; c++) {
          matchedCats.add(entry.categories[c]);
        }
      }
    }

    if (!tokenIsCat) {
      nonCatRaw.push(token);
    }
  }

  return { matchedCats, nonCategoryTokens: buildTokenMeta(nonCatRaw) };
}

const GENERIC_PLACE_NOISE = new Set([
  'site', 'yes', 'no', 'canteen', 'mess', 'hostel', 'park', 'garden',
  'road', 'street', 'circle', 'bus stop', 'stop', 'parking', 'atm',
]);

// ============================================================================
// PRE-BUILT INVERTED INDEX FOR LOCAL PLACES (~3,589 OSM POIs) — O(1) lookup!
// ============================================================================

interface IndexedLocalEntry {
  idx: number;
  place: LocalPlaceItem;
  lowerName: string;
  joinedName: string;
  joinedPhonetic: string;
  typeLower: string;
  words: string[];
  wordPhonetics: string[];
  isNoise: boolean;
  isStreetNoise: boolean;
  nearest: PrecomputedNearest;
}

interface LocalSearchIndex {
  entries: IndexedLocalEntry[];
  byCategory: Map<string, number[]>;
  byPrefix2: Map<string, number[]>;
  byPhonetic2: Map<string, number[]>;
  byFullPhonetic: Map<string, number[]>;
  byJoinedPhonetic: Map<string, number[]>;
}

const localIndexCache = new WeakMap<readonly LocalPlaceItem[], LocalSearchIndex>();

const pushBucket = (map: Map<string, number[]>, key: string, idx: number) => {
  if (!key) return;
  let arr = map.get(key);
  if (!arr) {
    arr = [idx];
    map.set(key, arr);
  } else if (arr[arr.length - 1] !== idx) {
    arr.push(idx);
  }
};

function getOrBuildLocalIndex(placesList: readonly LocalPlaceItem[]): LocalSearchIndex {
  const cached = localIndexCache.get(placesList);
  if (cached) return cached;

  const entries: IndexedLocalEntry[] = [];
  const byCategory = new Map<string, number[]>();
  const byPrefix2 = new Map<string, number[]>();
  const byPhonetic2 = new Map<string, number[]>();
  const byFullPhonetic = new Map<string, number[]>();
  const byJoinedPhonetic = new Map<string, number[]>();

  for (let i = 0; i < placesList.length; i++) {
    const p = placesList[i];
    if (!p || !p.n) continue;
    const rawName = p.n.trim();
    if (rawName.length < 3) continue;

    const lowerName = rawName.toLowerCase();
    const joinedName = lowerName.replace(/\s+/g, '');
    const joinedPhonetic = joinedName.length >= 4 ? getCachedPhonetic(joinedName) : '';
    const words = splitWords(lowerName);
    const wordPhonetics = words.map((w) => (w.length >= 3 ? getCachedPhonetic(w) : ''));

    const rawNearest = findNearestStationSync(p.c[0], p.c[1]);
    const nearest: PrecomputedNearest = {
      id: rawNearest.id,
      name: rawNearest.name,
      distanceKm: rawNearest.distanceKm,
      station: rawNearest.station,
      stationSearchHay: STATION_SEARCH_HAY.get(rawNearest.id) || rawNearest.name.toLowerCase(),
    };

    const idx = entries.length;
    entries.push({
      idx,
      place: p,
      lowerName,
      joinedName,
      joinedPhonetic,
      typeLower: (p.t || 'place').replace(/_/g, ' ').toLowerCase(),
      words,
      wordPhonetics,
      isNoise: GENERIC_PLACE_NOISE.has(lowerName),
      isStreetNoise: /street|road|circle|chowk|canteen|hostel/i.test(lowerName),
      nearest,
    });

    pushBucket(byCategory, p.t, idx);
    if (joinedPhonetic) {
      pushBucket(byJoinedPhonetic, joinedPhonetic, idx);
      pushBucket(byPhonetic2, joinedPhonetic.slice(0, 2), idx);
    }

    for (let wi = 0; wi < words.length; wi++) {
      const w = words[wi];
      if (w.length >= 2) {
        pushBucket(byPrefix2, w.slice(0, 2), idx);
      }
      const wp = wordPhonetics[wi];
      if (wp) {
        pushBucket(byFullPhonetic, wp, idx);
        pushBucket(byPhonetic2, wp.slice(0, 2), idx);
      }
    }
  }

  const index: LocalSearchIndex = {
    entries,
    byCategory,
    byPrefix2,
    byPhonetic2,
    byFullPhonetic,
    byJoinedPhonetic,
  };
  localIndexCache.set(placesList, index);
  return index;
}

/**
 * Eagerly precomputes the localPlaces inverted & nearest-station search index once in idle time
 * so the user's first keystroke runs in < 1 ms.
 */
export function warmLocalPlacesSearchIndex(placesList: readonly LocalPlaceItem[]): void {
  getOrBuildLocalIndex(placesList);
}

// ============================================================================
// PRE-COMPUTED CURATED POPULAR PLACES INDEX (170+ landmarks, cafes, restaurants)
// ============================================================================

interface IndexedCuratedEntry {
  place: PopularPlace;
  lowerName: string;
  aliases: (string | undefined)[];
  areaText: string;
  nearest: {
    id: string;
    name: string;
    distanceKm: number;
    station: Station;
  };
}

const curatedIndexCache = new WeakMap<readonly PopularPlace[], IndexedCuratedEntry[]>();

function getOrBuildCuratedIndex(placesList: readonly PopularPlace[]): IndexedCuratedEntry[] {
  const cached = curatedIndexCache.get(placesList);
  if (cached) return cached;

  const built: IndexedCuratedEntry[] = placesList.map((p) => {
    const nearest = findNearestStationSync(p.c[0], p.c[1], p.s);
    const typeLabel = p.t.replace(/_/g, ' ');
    const aliases = [p.k, typeLabel, p.t === 'food' ? 'restaurant cafe street food' : undefined];
    return {
      place: p,
      lowerName: p.n.toLowerCase(),
      aliases,
      areaText: `${p.n} ${p.k || ''} ${nearest.name} ${nearest.station.nameGu || ''} ${nearest.station.nameHi || ''}`.toLowerCase(),
      nearest,
    };
  });

  curatedIndexCache.set(placesList, built);
  return built;
}

function scoreIndexedLocalText(
  entry: IndexedLocalEntry,
  cleanQuery: string,
  joinedQuery: string,
  joinedQueryPhonetic: string,
  tokenMeta: QueryTokenMeta[]
): number {
  if (entry.lowerName === cleanQuery) return 1000;
  if (entry.typeLower === cleanQuery) return 900;
  if (joinedQuery.length >= 3 && entry.joinedName === joinedQuery) return 980;
  if (entry.lowerName.startsWith(cleanQuery) || (joinedQuery.length >= 3 && entry.joinedName.startsWith(joinedQuery))) {
    return 800;
  }
  if (entry.typeLower.startsWith(cleanQuery)) return 750;
  if (entry.lowerName.includes(cleanQuery) || (joinedQuery.length >= 3 && entry.joinedName.includes(joinedQuery))) {
    return 650;
  }
  if (entry.typeLower.includes(cleanQuery)) return 600;

  if (joinedQueryPhonetic && entry.joinedPhonetic === joinedQueryPhonetic) {
    return 540;
  }

  if (tokenMeta.length > 1) {
    let subHits = 0;
    let fuzzyHits = 0;
    for (let i = 0; i < tokenMeta.length; i++) {
      const tm = tokenMeta[i];
      if (entry.lowerName.includes(tm.raw) || entry.typeLower.includes(tm.raw)) {
        subHits++;
        fuzzyHits++;
      } else if (
        entry.nearest.stationSearchHay.includes(tm.raw) ||
        entry.words.some((w, wi) => matchesWordFuzzy(tm, w, entry.wordPhonetics[wi]))
      ) {
        fuzzyHits++;
      }
    }

    if (subHits === tokenMeta.length) return 550;
    if (fuzzyHits === tokenMeta.length) return 495;
    const bestHits = Math.max(subHits, fuzzyHits);
    if (bestHits >= Math.ceil(tokenMeta.length * 0.75)) {
      return 300 + (bestHits / tokenMeta.length) * 100;
    }
    return 0;
  }

  if (tokenMeta.length === 1 && tokenMeta[0].raw.length >= 3) {
    const tm = tokenMeta[0];
    for (let wi = 0; wi < entry.words.length; wi++) {
      if (matchesWordFuzzy(tm, entry.words[wi], entry.wordPhonetics[wi])) {
        return 420;
      }
    }
  }

  return 0;
}

/**
 * High-speed search across the offline 3,589+ OSM POI dataset (`localPlaces`) using
 * pre-built category/prefix/phonetic buckets, zero-runtime-Haversine nearest stations,
 * Indian-English phonetic skeletons, typo tolerance, and spatial deduplication.
 */
export function matchLocalPlaces(
  placesList: readonly LocalPlaceItem[],
  cleanQuery: string,
  tokens: string[],
  limit: number = 12
): LocalPlaceMatch[] {
  if (!cleanQuery && tokens.length === 0) return [];

  const index = getOrBuildLocalIndex(placesList);
  const { matchedCats, nonCategoryTokens } = extractMatchedCategories(tokens);
  const tokenMeta = buildTokenMeta(tokens);
  const joinedQuery = cleanQuery.replace(/\s+/g, '');
  const joinedQueryPhonetic = joinedQuery.length >= 4 ? getCachedPhonetic(joinedQuery) : '';
  const isCategoryBrowse = matchedCats.size > 0;

  // Gather candidate indices from O(1) inverted buckets instead of full 3,589-entry scans
  const candidateSet = new Set<number>();

  if (isCategoryBrowse) {
    for (const cat of matchedCats) {
      const catList = index.byCategory.get(cat);
      if (catList) {
        for (let i = 0; i < catList.length; i++) candidateSet.add(catList[i]);
      }
    }
  }

  if (joinedQueryPhonetic) {
    const jp = index.byJoinedPhonetic.get(joinedQueryPhonetic);
    if (jp) for (let i = 0; i < jp.length; i++) candidateSet.add(jp[i]);
    const jp2 = index.byPhonetic2.get(joinedQueryPhonetic.slice(0, 2));
    if (jp2) for (let i = 0; i < jp2.length; i++) candidateSet.add(jp2[i]);
  }

  for (let i = 0; i < tokenMeta.length; i++) {
    const tm = tokenMeta[i];
    if (tm.raw.length >= 2) {
      const p2 = index.byPrefix2.get(tm.raw.slice(0, 2));
      if (p2) for (let k = 0; k < p2.length; k++) candidateSet.add(p2[k]);
    }
    if (tm.phonetic) {
      const fp = index.byFullPhonetic.get(tm.phonetic);
      if (fp) for (let k = 0; k < fp.length; k++) candidateSet.add(fp[k]);
      const ph2 = index.byPhonetic2.get(tm.phonetic.slice(0, 2));
      if (ph2) for (let k = 0; k < ph2.length; k++) candidateSet.add(ph2[k]);
    }
  }

  // Fallback sweep only when very few prefix/phonetic candidates surfaced on a >= 4-char query
  // (e.g. typo on the very first 2 chars like "eklis brudge")
  const evalList: IndexedLocalEntry[] =
    candidateSet.size >= 15 || cleanQuery.length < 4
      ? Array.from(candidateSet, (idx) => index.entries[idx])
      : index.entries;

  const rawMatches: LocalPlaceMatch[] = [];

  for (let i = 0; i < evalList.length; i++) {
    const entry = evalList[i];
    let textScore = scoreIndexedLocalText(entry, cleanQuery, joinedQuery, joinedQueryPhonetic, tokenMeta);

    if (isCategoryBrowse && matchedCats.has(entry.place.t)) {
      if (entry.isNoise && !tokens.includes(entry.lowerName)) {
        continue;
      }

      let catScore = 380;
      const pt = entry.place.t;
      if (pt === 'cafe' || pt === 'restaurant' || pt === 'mall' || pt === 'museum') {
        catScore += 35;
      }
      if (entry.isStreetNoise && nonCategoryTokens.length === 0) {
        catScore -= 30;
      }

      if (nonCategoryTokens.length > 0) {
        let hits = 0;
        for (let ti = 0; ti < nonCategoryTokens.length; ti++) {
          const ntm = nonCategoryTokens[ti];
          if (
            entry.lowerName.includes(ntm.raw) ||
            entry.nearest.stationSearchHay.includes(ntm.raw) ||
            entry.words.some((w, wi) => matchesWordFuzzy(ntm, w, entry.wordPhonetics[wi]))
          ) {
            hits++;
          }
        }
        if (hits === 0) {
          continue;
        }
        catScore += Math.min(70, hits * 35);
      }

      rawMatches.push({
        place: entry.place,
        score: Math.max(textScore, catScore),
        nearestStationId: entry.nearest.id,
        nearestStationName: entry.nearest.name,
        nearestStationDist: entry.nearest.distanceKm,
      });
      continue;
    }

    if (textScore > 0) {
      if (entry.isNoise && entry.lowerName !== cleanQuery) {
        textScore = Math.max(100, textScore - 250);
      }
      rawMatches.push({
        place: entry.place,
        score: textScore,
        nearestStationId: entry.nearest.id,
        nearestStationName: entry.nearest.name,
        nearestStationDist: entry.nearest.distanceKm,
      });
    }
  }

  rawMatches.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.nearestStationDist - b.nearestStationDist;
  });

  const deduped: LocalPlaceMatch[] = [];
  const seenSpatial = new Set<string>();
  for (let i = 0; i < rawMatches.length; i++) {
    const m = rawMatches[i];
    const key = `${m.place.n.trim().toLowerCase()}|${Math.round(m.place.c[0] * 400)}|${Math.round(m.place.c[1] * 400)}`;
    if (!seenSpatial.has(key)) {
      seenSpatial.add(key);
      deduped.push(m);
      if (deduped.length >= limit) break;
    }
  }

  return deduped;
}

/**
 * Match curated places against search query tokens with precomputed stations,
 * category synonyms, phonetic/typo matching, and instant nearest-station resolution.
 */
export function matchCuratedPlaces(
  placesList: PopularPlace[],
  cleanQuery: string,
  tokens: string[]
): CuratedPlaceMatch[] {
  if (!cleanQuery && tokens.length === 0) return [];

  const entries = getOrBuildCuratedIndex(placesList);
  const { matchedCats, nonCategoryTokens } = extractMatchedCategories(tokens);
  const matches: CuratedPlaceMatch[] = [];

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const p = entry.place;
    let score = scoreSearchMatch(p.n, entry.aliases, tokens, cleanQuery);

    if (score === 0 && matchedCats.size > 0 && (matchedCats.has(p.t) || (p.t === 'food' && matchedCats.has('restaurant')))) {
      if (nonCategoryTokens.length === 0) {
        score = 380;
      } else {
        const allAreaMatched = nonCategoryTokens.every((ntm) => {
          if (entry.areaText.includes(ntm.raw)) return true;
          if (ntm.phonetic || ntm.maxDist > 0) {
            return splitWords(entry.areaText).some((w) =>
              matchesWordFuzzy(ntm, w, w.length >= 3 ? getCachedPhonetic(w) : '')
            );
          }
          return false;
        });
        if (allAreaMatched) {
          score = 430;
        }
      }
    }

    if (score > 0) {
      matches.push({
        place: p,
        score,
        nearestStationId: entry.nearest.id,
        nearestStationName: entry.nearest.name,
        nearestStationDist: entry.nearest.distanceKm,
      });
    }
  }

  return matches.sort((a, b) => b.score - a.score);
}
