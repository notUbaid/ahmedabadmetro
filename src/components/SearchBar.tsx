import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { Search, X, Loader2, MapPin, Train, Building2, Landmark, Clock, SearchX, Navigation, Coffee, UtensilsCrossed, ShoppingBag, Film, Trees, Hospital } from 'lucide-react';
import { stations } from '@/data/metroData';
import { popularPlaces, getPlaceLabel } from '@/data/popularPlaces';
import { cn } from '@/lib/utils';
import { useLanguage } from '@/contexts/LanguageContext';
import { t, getStationName, Language } from '@/lib/i18n';
import { findNearestByWalking } from '@/lib/walkingRoute';
import { fetchNominatimSearch } from '@/hooks/useNominatimSearch';
import { parseSearchIntent, findNearestStationSync, scoreSearchMatch, matchLocalPlaces, matchCuratedPlaces, warmLocalPlacesSearchIndex, type LocalPlaceItem } from '@/lib/searchUtils';

let localPlacesPromise: Promise<readonly LocalPlaceItem[]> | null = null;
let cachedLocalPlaces: readonly LocalPlaceItem[] | null = null;

const getLocalPlaces = (): Promise<readonly LocalPlaceItem[]> => {
  if (cachedLocalPlaces) {
    return Promise.resolve(cachedLocalPlaces);
  }
  if (!localPlacesPromise) {
    localPlacesPromise = import('../data/localPlaces')
      .then((mod) => {
        const list = mod.localPlaces as readonly LocalPlaceItem[];
        cachedLocalPlaces = list;
        warmLocalPlacesSearchIndex(list);
        return list;
      })
      .catch((err) => {
        localPlacesPromise = null;
        throw err;
      });
  }
  return localPlacesPromise;
};

const RECENT_SEARCHES_KEY = 'metro_recent_searches';
const MAX_RECENT_SEARCHES = 3;

type SearchEntityType = 'station' | 'place' | 'landmark' | 'address' | 'cafe' | 'restaurant' | 'mall' | 'cinema' | 'park' | 'hospital';

interface RecentSearch {
  name: string;
  lat: number;
  lng: number;
  type: SearchEntityType;
}

const VALID_RECENT_TYPES = new Set(['station', 'place', 'landmark', 'address', 'cafe', 'restaurant', 'mall', 'cinema', 'park', 'hospital']);

const getRecentSearches = (): RecentSearch[] => {
  try {
    const stored = localStorage.getItem(RECENT_SEARCHES_KEY);
    if (!stored) return [];
    const parsed: unknown = JSON.parse(stored);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is RecentSearch =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as RecentSearch).name === 'string' &&
        typeof (item as RecentSearch).lat === 'number' &&
        Number.isFinite((item as RecentSearch).lat) &&
        typeof (item as RecentSearch).lng === 'number' &&
        Number.isFinite((item as RecentSearch).lng) &&
        typeof (item as RecentSearch).type === 'string' &&
        VALID_RECENT_TYPES.has((item as RecentSearch).type)
      )
      .slice(0, MAX_RECENT_SEARCHES)
      .map((item) => ({
        name: item.name,
        lat: item.lat,
        lng: item.lng,
        type: item.type,
      }));
  } catch {
    return [];
  }
};

const saveRecentSearch = (search: RecentSearch) => {
  try {
    const recent = getRecentSearches();
    const filtered = recent.filter(r => r.name.toLowerCase() !== search.name.toLowerCase());
    const updated = [search, ...filtered].slice(0, MAX_RECENT_SEARCHES);
    localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(updated));
  } catch {
    // Ignore localStorage errors
  }
};

interface SearchResult {
  id: string;
  name: string;
  description: string;
  lat: number;
  lng: number;
  type: SearchEntityType;
  importance?: number;
  nearestStationId?: string;
  nearestStationName?: string;
  nearestStationDist?: number;
  isNearestRecommendation?: boolean;
}

// Find nearest station helper using synchronous searchUtils
const findNearestStation = (lat: number, lng: number) => {
  const nearest = findNearestStationSync(lat, lng);
  return { id: nearest.id, name: nearest.name, distance: nearest.distanceKm };
};

interface SearchBarProps {
  onLocationSelect: (lat: number, lng: number, name: string) => void;
  onStationSelect?: (stationId: string) => void;
}

// Search cache to reduce API calls
const searchCache = new Map<string, { results: SearchResult[]; timestamp: number }>();
const CACHE_TTL = 5 * 60 * 1000; // 5 minutes

// Convert metro stations to search results
const getMetroStationResults = (language: Language): SearchResult[] => {
  return Object.values(stations).map(station => ({
    id: station.id,
    name: getStationName(station, language),
    description: `${t('search.metroStation', language)} • ${station.lines.map(l => l.charAt(0).toUpperCase() + l.slice(1)).join(', ')} ${t('route.line', language)}`,
    lat: station.coordinates[0],
    lng: station.coordinates[1],
    type: 'station' as const,
    importance: station.isInterchange ? 100 : 90
  }));
};

const mapRawCategoryToSearchType = (rawType: string): SearchEntityType => {
  const tNorm = rawType.toLowerCase();
  if (tNorm === 'cafe' || tNorm === 'bakery' || tNorm === 'ice_cream') return 'cafe';
  if (tNorm === 'restaurant' || tNorm === 'food_court' || tNorm === 'fast_food' || tNorm === 'food') return 'restaurant';
  if (tNorm === 'mall' || tNorm === 'supermarket' || tNorm === 'market') return 'mall';
  if (tNorm === 'cinema' || tNorm === 'theatre') return 'cinema';
  if (tNorm === 'park' || tNorm === 'garden' || tNorm === 'lake' || tNorm === 'theme_park') return 'park';
  if (tNorm === 'hospital' || tNorm === 'clinic') return 'hospital';
  if (['monument', 'temple', 'mosque', 'museum', 'science', 'college', 'university', 'bridge', 'stadium', 'attraction', 'place_of_worship'].includes(tNorm)) {
    return 'landmark';
  }
  return 'place';
};

// Curated popular places — with synchronous nearest station resolution pre-calculated
const getPopularPlaceResults = (language: string): SearchResult[] => {
  return popularPlaces.map((p, i) => {
    const searchType = mapRawCategoryToSearchType(p.t);
    const nearest = findNearestStationSync(p.c[0], p.c[1], p.s);
    return {
      id: `pop_${i}`,
      name: p.n,
      description: getPlaceLabel(p.t, language === 'gu' || language === 'hi' ? language : 'en'),
      lat: p.c[0],
      lng: p.c[1],
      type: searchType,
      importance: searchType === 'cafe' || searchType === 'restaurant' ? 66 : 64,
      nearestStationId: nearest.id,
      nearestStationName: nearest.name,
      nearestStationDist: nearest.distanceKm,
    };
  });
};

// Curated place category synonyms, typo tolerance, and phonetic matching live in searchUtils.ts (matchCuratedPlaces)

// ORS Pelias API search (via serverless proxy — key stays server-side)
const searchPelias = async (query: string, signal?: AbortSignal): Promise<SearchResult[]> => {
  try {
    const params = new URLSearchParams({ text: query });
    const response = await fetch(`/api/geocode?${params}`, {
      signal: signal ?? AbortSignal.timeout(8000)
    });

    if (!response.ok) {
      throw new Error(`Pelias API error: ${response.status}`);
    }

    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return [];
    }

    const data = await response.json();

    return (data.features || []).map((f: { properties?: Record<string, string | number | boolean | undefined>; geometry?: { coordinates: [number, number] } }, i: number) => {
      const props = f.properties || {};
      const name = (props.name || props.label || 'Unknown') as string;

      const parts = [props.locality, props.neighbourhood, props.county].filter(Boolean);
      const description = parts.length > 0 ? parts.join(', ') : ((props.region as string) || 'Ahmedabad');

      let type: SearchResult['type'] = 'place';
      const layer = (props.layer || '') as string;
      if (['venue', 'address', 'street'].includes(layer)) {
        type = layer === 'address' || layer === 'street' ? 'address' : 'landmark';
      }

      const confidence = (props.confidence as number) || 0.5;
      const layerScore = layer === 'venue' ? 10 : layer === 'locality' ? 8 : layer === 'neighbourhood' ? 6 : 4;
      const importance = Math.round(confidence * 10 + layerScore);

      const lat = f.geometry?.coordinates[1] || 0;
      const lng = f.geometry?.coordinates[0] || 0;
      const nearest = findNearestStation(lat, lng);

      return {
        id: `pelias_${i}_${props.id || ''}`,
        name,
        description,
        lat,
        lng,
        type,
        importance,
        nearestStationId: nearest?.id,
        nearestStationName: nearest?.name,
        nearestStationDist: nearest?.distance
      };
    });
  } catch (error) {
    if (signal?.aborted || (error instanceof Error && error.name === 'AbortError')) {
      return [];
    }
    console.error('Pelias search failed:', error);
    return [];
  }
};

// Nominatim fallback search
const searchNominatim = async (query: string, signal?: AbortSignal): Promise<SearchResult[]> => {
  try {
    const data = await fetchNominatimSearch(query, signal);

    return data.map((item, i: number) => {
      const name = item.name || item.display_name.split(',')[0];
      const address = item.address || {};
      const parts = [address.suburb, address.city_district, address.city].filter(Boolean);
      const description = parts.length > 0 ? parts.join(', ') : 'Ahmedabad';

      const lat = item.lat ? parseFloat(item.lat) : 0;
      const lng = item.lon ? parseFloat(item.lon) : 0;
      const nearest = findNearestStation(lat, lng);

      return {
        id: `nominatim_${i}_${item.osm_id || ''}`,
        name,
        description,
        lat,
        lng,
        type: 'place' as const,
        importance: Math.round(((item.importance || 0.3) as number) * 10),
        nearestStationId: nearest.id,
        nearestStationName: nearest.name,
        nearestStationDist: nearest.distance
      };
    });
  } catch (error) {
    if (signal?.aborted || (error instanceof Error && error.name === 'AbortError')) {
      return [];
    }
    console.error('Nominatim search failed:', error);
    return [];
  }
};

export const SearchBar = ({ onLocationSelect, onStationSelect }: SearchBarProps) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [showResults, setShowResults] = useState(false);
  const [showRecent, setShowRecent] = useState(false);
  const [recentSearches, setRecentSearches] = useState<RecentSearch[]>([]);
  const [selectedIndex, setSelectedIndex] = useState<number>(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const isSelectedRef = useRef(false);
  const skipNextDebounceRef = useRef(false);
  const activeSearchIdRef = useRef(0);
  const remoteDebounceRef = useRef<number | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const abortTimerRef = useRef<number | null>(null);
  const [isOfflineExpanded, setIsOfflineExpanded] = useState(!navigator.onLine);
  const { language } = useLanguage();

  const cancelActiveSearch = useCallback(() => {
    activeSearchIdRef.current++;
    if (remoteDebounceRef.current !== null) {
      window.clearTimeout(remoteDebounceRef.current);
      remoteDebounceRef.current = null;
    }
    if (abortTimerRef.current !== null) {
      window.clearTimeout(abortTimerRef.current);
      abortTimerRef.current = null;
    }
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setIsLoading(false);
  }, []);

  useEffect(() => {
    setSelectedIndex(-1);
  }, [results, showResults, showRecent]);

  useEffect(() => {
    let timeout: number | undefined;
    const handleOffline = () => {
      setIsOfflineExpanded(true);
      if (timeout) window.clearTimeout(timeout);
      timeout = window.setTimeout(() => setIsOfflineExpanded(false), 3000);
    };
    const handleOnline = () => {
      setIsOfflineExpanded(true);
      if (timeout) window.clearTimeout(timeout);
      timeout = window.setTimeout(() => setIsOfflineExpanded(false), 3000);
    };

    if (!navigator.onLine) {
      timeout = window.setTimeout(() => setIsOfflineExpanded(false), 3000);
    }

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      if (timeout !== undefined) window.clearTimeout(timeout);
    };
  }, []);

  const metroStations = useMemo(() => getMetroStationResults(language), [language]);
  const popularResults = useMemo(() => getPopularPlaceResults(language), [language]);

  const stationsWithAliases = useMemo(() => (
    metroStations.map((station) => {
      const origStation = stations[station.id];
      return {
        result: station,
        aliases: [
          origStation?.nameGu,
          origStation?.nameHi,
          ...(origStation?.aliases || []),
          origStation?.id,
        ],
      };
    })
  ), [metroStations]);

  const popularByRef = useMemo(() => {
    const map = new Map<(typeof popularPlaces)[number], SearchResult>();
    for (let i = 0; i < popularPlaces.length; i++) {
      if (popularResults[i]) {
        map.set(popularPlaces[i], popularResults[i]);
      }
    }
    return map;
  }, [popularResults]);

  // Pre-warm the code-split 3,500+ offline POI index shortly after mount so keystrokes stay < 5 ms.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void getLocalPlaces().catch(() => undefined);
    }, 1200);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    setRecentSearches(getRecentSearches());
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setShowResults(false);
        setShowRecent(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const computeLocalSnapshot = useCallback((
    searchQuery: string,
    localData: readonly LocalPlaceItem[] | null
  ) => {
    const { isNearestIntent, cleanedQuery, tokens } = parseSearchIntent(searchQuery);
    if (cleanedQuery.length < 2 && tokens.length === 0) {
      return null;
    }

    const cacheKey = `${language}:${isNearestIntent ? 'nearest:' : ''}${cleanedQuery}`;
    const cached = searchCache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
      return {
        isNearestIntent,
        cleanedQuery,
        tokens,
        cacheKey,
        cachedResults: cached.results,
        instantList: cached.results,
        matchingStations: [] as SearchResult[],
        matchingPopular: [] as SearchResult[],
        localPoiResults: [] as SearchResult[],
        recommendationResult: null as SearchResult | null,
        hasStrongLocalCoverage: true,
      };
    }

    // 1. Matching metro stations using pre-cached alias tuples and phonetic/typo scoring
    const scoredStations: { result: SearchResult; score: number }[] = [];
    for (let i = 0; i < stationsWithAliases.length; i++) {
      const entry = stationsWithAliases[i];
      const score = scoreSearchMatch(entry.result.name, entry.aliases, tokens, cleanedQuery);
      if (score > 0) {
        scoredStations.push({
          result: entry.result,
          score: score + (entry.result.importance || 0),
        });
      }
    }
    scoredStations.sort((a, b) => b.score - a.score);
    const matchingStations = scoredStations.map((s) => s.result);

    // 2. Curated popular places via unified phonetic + Damerau-Levenshtein matcher
    const curatedMatches = matchCuratedPlaces(popularPlaces, cleanedQuery, tokens);
    const scoredPopular: { result: SearchResult; score: number }[] = [];
    for (let i = 0; i < curatedMatches.length; i++) {
      const m = curatedMatches[i];
      const mapped = popularByRef.get(m.place);
      if (mapped) {
        scoredPopular.push({ result: mapped, score: m.score });
      }
    }
    const matchingPopular = scoredPopular.map((s) => s.result);

    // 3. Offline 3,500+ OSM POIs via O(1) bucketed inverted index & precomputed nearest stations
    let localPoiResults: SearchResult[] = [];
    if (localData) {
      const matchedLocal = matchLocalPlaces(localData, cleanedQuery, tokens, 12);
      localPoiResults = matchedLocal.map((m, i) => {
        const searchType = mapRawCategoryToSearchType(m.place.t);
        const typeWord = m.place.t.replace(/_/g, ' ');
        const prettyCat = typeWord.charAt(0).toUpperCase() + typeWord.slice(1);
        const nearArea = m.nearestStationName ? `Near ${m.nearestStationName}` : 'Ahmedabad';
        return {
          id: `local_${i}_${m.place.n.replace(/\s+/g, '')}`,
          name: m.place.n,
          description: `${prettyCat} • ${nearArea}`,
          lat: m.place.c[0],
          lng: m.place.c[1],
          type: searchType,
          importance: Math.min(58, Math.round(m.score / 15)),
          nearestStationId: m.nearestStationId,
          nearestStationName: m.nearestStationName,
          nearestStationDist: m.nearestStationDist,
        };
      });
    }

    // 4. Nearest-station intent recommendation when querying e.g. "nearest metro to kankaria"
    let recommendationResult: SearchResult | null = null;
    const topNearestCandidate = matchingPopular[0] || localPoiResults[0];
    if (isNearestIntent && topNearestCandidate) {
      if (topNearestCandidate.nearestStationId && stations[topNearestCandidate.nearestStationId]) {
        const stn = stations[topNearestCandidate.nearestStationId];
        const stnName = getStationName(stn, language);
        const distStr = topNearestCandidate.nearestStationDist !== undefined
          ? ` (${topNearestCandidate.nearestStationDist.toFixed(1)} km)`
          : '';
        recommendationResult = {
          id: `rec_station_${stn.id}`,
          name: stnName,
          description: `${t('search.nearestMetroFor', language)} ${topNearestCandidate.name}${distStr}`,
          lat: stn.coordinates[0],
          lng: stn.coordinates[1],
          type: 'station',
          importance: 250,
          nearestStationId: stn.id,
          nearestStationName: stnName,
          nearestStationDist: topNearestCandidate.nearestStationDist,
          isNearestRecommendation: true,
        };
      }
    }

    // Merge local instant candidates without duplicating identical place names in the same station area
    const instantSeen = new Set<string>();
    const instantList: SearchResult[] = [];
    const addInstant = (item: SearchResult) => {
      const key = `${item.name.toLowerCase()}|${item.nearestStationId || item.type}`;
      if (!instantSeen.has(key) && instantList.length < 10) {
        instantSeen.add(key);
        instantList.push(item);
      }
    };

    if (recommendationResult) addInstant(recommendationResult);
    matchingStations.slice(0, 3).forEach(addInstant);
    matchingPopular.slice(0, 6).forEach(addInstant);
    localPoiResults.forEach(addInstant);

    const topCuratedScore = scoredPopular[0]?.score ?? 0;
    const hasStrongLocalCoverage =
      instantList.length >= 6 ||
      (matchingStations.length > 0 && topCuratedScore >= 600) ||
      topCuratedScore >= 900;

    return {
      isNearestIntent,
      cleanedQuery,
      tokens,
      cacheKey,
      cachedResults: null as SearchResult[] | null,
      instantList,
      matchingStations,
      matchingPopular,
      localPoiResults,
      recommendationResult,
      hasStrongLocalCoverage,
    };
  }, [language, stationsWithAliases, popularByRef]);

  const executeSearch = useCallback(async (searchQuery: string, immediateRemote = false) => {
    if (isSelectedRef.current) {
      isSelectedRef.current = false;
      cancelActiveSearch();
      return;
    }

    if (searchQuery.trim().length < 2) {
      cancelActiveSearch();
      setResults((prev) => (prev.length === 0 ? prev : []));
      return;
    }

    cancelActiveSearch();
    const searchId = activeSearchIdRef.current;

    const initialSnap = computeLocalSnapshot(searchQuery, cachedLocalPlaces);
    if (!initialSnap) {
      setResults((prev) => (prev.length === 0 ? prev : []));
      return;
    }

    if (initialSnap.cachedResults) {
      setResults(initialSnap.cachedResults);
      setShowResults(true);
      setIsLoading(false);
      return;
    }

    if (initialSnap.instantList.length > 0) {
      setResults(initialSnap.instantList);
      setShowResults(true);
    } else {
      setResults((prev) => (prev.length === 0 ? prev : []));
      setShowResults(false);
    }

    const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;

    // Kick off code-split localPlaces chunk load immediately if not yet warmed in memory
    let localLoadPromise: Promise<readonly LocalPlaceItem[]> | null = null;
    if (!cachedLocalPlaces) {
      localLoadPromise = getLocalPlaces();
      localLoadPromise
        .then((loaded) => {
          if (searchId !== activeSearchIdRef.current) return;
          const refreshed = computeLocalSnapshot(searchQuery, loaded);
          if (!refreshed) return;
          if (refreshed.instantList.length > 0) {
            setResults(refreshed.instantList);
            setShowResults(true);
          }
          if (refreshed.hasStrongLocalCoverage && remoteDebounceRef.current !== null) {
            window.clearTimeout(remoteDebounceRef.current);
            remoteDebounceRef.current = null;
            searchCache.set(refreshed.cacheKey, {
              results: refreshed.instantList,
              timestamp: Date.now(),
            });
            setIsLoading(false);
          }
        })
        .catch((e) => {
          console.error('Failed to load offline places dataset', e);
        });
    }

    const runNetworkOrFinalize = async () => {
      let latestSnap = initialSnap;
      if (localLoadPromise) {
        try {
          const loaded = await localLoadPromise;
          if (searchId !== activeSearchIdRef.current) return;
          latestSnap = computeLocalSnapshot(searchQuery, loaded) || initialSnap;
        } catch {
          if (searchId !== activeSearchIdRef.current) return;
        }
      }

      if (searchId !== activeSearchIdRef.current) return;

      if (!isOnline || latestSnap.hasStrongLocalCoverage) {
        if (latestSnap.instantList.length > 0 || !isOnline) {
          setResults(latestSnap.instantList);
          setShowResults(true);
          searchCache.set(latestSnap.cacheKey, {
            results: latestSnap.instantList,
            timestamp: Date.now(),
          });
        }
        setIsLoading(false);
        return;
      }

      const abortController = new AbortController();
      abortControllerRef.current = abortController;
      abortTimerRef.current = window.setTimeout(() => abortController.abort(), 4500);
      setIsLoading(true);
      setShowResults(true);

      try {
        // Query Pelias / local matcher API for unindexed streets & addresses
        const peliasResults = await searchPelias(latestSnap.cleanedQuery, abortController.signal);
        if (searchId !== activeSearchIdRef.current) return;

        // Fallback to Nominatim only if neither local index nor Pelias supplied enough results
        let nominatimResults: SearchResult[] = [];
        if (peliasResults.length === 0 && latestSnap.instantList.length < 3) {
          nominatimResults = await searchNominatim(latestSnap.cleanedQuery, abortController.signal);
        }
        if (searchId !== activeSearchIdRef.current) return;

        // Merge and deduplicate final results
        const mergedResults: SearchResult[] = [];
        const seenKeys = new Set<string>();
        const pushUnique = (item: SearchResult) => {
          const spatialBucket = `${Math.round(item.lat * 400)},${Math.round(item.lng * 400)}`;
          const key = item.type === 'station'
            ? `${item.name.toLowerCase()}|station`
            : `${item.name.toLowerCase()}|${spatialBucket}`;
          if (!seenKeys.has(key) && mergedResults.length < 12) {
            seenKeys.add(key);
            mergedResults.push(item);
          }
        };

        if (latestSnap.recommendationResult) pushUnique(latestSnap.recommendationResult);
        latestSnap.matchingStations.slice(0, 3).forEach(pushUnique);
        latestSnap.matchingPopular.slice(0, 6).forEach(pushUnique);
        latestSnap.localPoiResults.forEach(pushUnique);
        peliasResults.forEach(pushUnique);
        nominatimResults.forEach(pushUnique);

        const stationsList = mergedResults.filter((r) => r.type === 'station');
        const others = mergedResults
          .filter((r) => r.type !== 'station')
          .sort((a, b) => (b.importance || 0) - (a.importance || 0));

        const finalResults = [...stationsList, ...others].slice(0, 10);
        if (searchId !== activeSearchIdRef.current) return;

        // Stop loading spinner as soon as selectable results are ready
        setResults(finalResults);
        setShowResults(true);
        setIsLoading(false);

        if (finalResults.length === 0) {
          searchCache.set(latestSnap.cacheKey, { results: finalResults, timestamp: Date.now() });
          return;
        }

        // Refine walking distance silently for up to 3 un-curated remote API results
        let apiCallCount = 0;
        const resultsWithRealNearest = await Promise.all(finalResults.map(async (result) => {
          if (result.type === 'station') return result;
          if (result.id.startsWith('pop_') || result.id.startsWith('local_')) return result;
          if (apiCallCount >= 3) return result;
          apiCallCount++;

          try {
            const walkingRoute = await findNearestByWalking(result.lat, result.lng);
            if (walkingRoute) {
              return {
                ...result,
                nearestStationId: walkingRoute.station.id,
                nearestStationName: walkingRoute.station.name,
                nearestStationDist: walkingRoute.distance / 1000,
              };
            }
          } catch (e) {
            console.error('Failed to fetch real nearest station for search result', e);
          }
          return result;
        }));

        searchCache.set(latestSnap.cacheKey, {
          results: resultsWithRealNearest,
          timestamp: Date.now(),
        });

        if (searchId !== activeSearchIdRef.current) return;

        const changed = resultsWithRealNearest.some((r, i) => r !== finalResults[i]);
        if (changed) {
          setResults(resultsWithRealNearest);
        }
      } catch (error) {
        if (abortController.signal.aborted || (error instanceof DOMException && error.name === 'AbortError')) {
          return;
        }
        console.error('Search failed:', error);
        if (searchId !== activeSearchIdRef.current) return;
        setResults(latestSnap.instantList);
        setShowResults(true);
      } finally {
        if (abortTimerRef.current !== null) {
          window.clearTimeout(abortTimerRef.current);
          abortTimerRef.current = null;
        }
        if (abortControllerRef.current === abortController) {
          abortControllerRef.current = null;
        }
        if (searchId === activeSearchIdRef.current) {
          setIsLoading(false);
        }
      }
    };

    if (immediateRemote || !isOnline || (cachedLocalPlaces && initialSnap.hasStrongLocalCoverage)) {
      void runNetworkOrFinalize();
    } else {
      remoteDebounceRef.current = window.setTimeout(() => {
        remoteDebounceRef.current = null;
        void runNetworkOrFinalize();
      }, 220);
    }
  }, [cancelActiveSearch, computeLocalSnapshot]);

  // Abort any in-flight geocoding when the search bar unmounts.
  useEffect(() => () => cancelActiveSearch(), [cancelActiveSearch]);

  useEffect(() => {
    if (skipNextDebounceRef.current) {
      skipNextDebounceRef.current = false;
      return;
    }
    void executeSearch(query, false);
  }, [query, executeSearch]);

  const handleSelect = (result: SearchResult) => {
    cancelActiveSearch();

    saveRecentSearch({
      name: result.name,
      lat: result.lat,
      lng: result.lng,
      type: result.type
    });
    setRecentSearches(getRecentSearches());

    if (result.type === 'station' && onStationSelect) {
      const targetStationId = result.nearestStationId || (result.id.startsWith('rec_station_') ? result.id.replace('rec_station_', '') : result.id);
      onStationSelect(targetStationId);
    } else {
      onLocationSelect(result.lat, result.lng, result.name);
    }

    isSelectedRef.current = true;
    setQuery(result.name);
    setShowResults(false);
    setShowRecent(false);
    inputRef.current?.blur();
  };

  const handleRecentSelect = (recent: RecentSearch) => {
    cancelActiveSearch();

    if (recent.type === 'station' && onStationSelect) {
      const stationEntry = Object.entries(stations).find(
        ([_, s]) => getStationName(s, language).toLowerCase() === recent.name.toLowerCase() || s.name.toLowerCase() === recent.name.toLowerCase()
      );
      if (stationEntry) {
        onStationSelect(stationEntry[0]);
        isSelectedRef.current = true;
        setQuery(recent.name);
        setShowRecent(false);
        inputRef.current?.blur();
        return;
      }
    }

    onLocationSelect(recent.lat, recent.lng, recent.name);
    isSelectedRef.current = true;
    setQuery(recent.name);
    setShowRecent(false);
    inputRef.current?.blur();
  };

  const clearSearch = () => {
    cancelActiveSearch();
    isSelectedRef.current = false;
    setQuery('');
    setResults([]);
    setShowResults(false);
    setShowRecent(true);
    inputRef.current?.focus();
  };

  const handleFocus = () => {
    void getLocalPlaces().catch(() => undefined);
    if (results.length > 0 && query.trim().length >= 2) {
      setShowResults(true);
    } else if (query.length === 0) {
      setShowRecent(true);
    }
  };

  const handleCategoryQuickSearch = (searchTerm: string) => {
    isSelectedRef.current = false;
    skipNextDebounceRef.current = true;
    setShowRecent(false);
    setQuery(searchTerm);
    inputRef.current?.focus();
    void executeSearch(searchTerm, true);
  };

  const renderTypeIcon = (type: SearchEntityType, isRecommended = false) => {
    if (isRecommended) {
      return <Navigation className="w-4 h-4 text-primary" />;
    }
    switch (type) {
      case 'station':
        return <Train className="w-4 h-4 text-primary" />;
      case 'cafe':
        return <Coffee className="w-4 h-4 text-amber-600" />;
      case 'restaurant':
        return <UtensilsCrossed className="w-4 h-4 text-orange-500" />;
      case 'mall':
        return <ShoppingBag className="w-4 h-4 text-purple-500" />;
      case 'cinema':
        return <Film className="w-4 h-4 text-pink-500" />;
      case 'park':
        return <Trees className="w-4 h-4 text-emerald-500" />;
      case 'hospital':
        return <Hospital className="w-4 h-4 text-rose-500" />;
      case 'landmark':
        return <Landmark className="w-4 h-4 text-amber-500" />;
      case 'address':
        return <Building2 className="w-4 h-4 text-muted-foreground" />;
      default:
        return <MapPin className="w-4 h-4 text-muted-foreground" />;
    }
  };

  const getTypeLabel = (result: SearchResult) => {
    if (result.isNearestRecommendation) {
      return t('search.recommendedStation', language);
    }
    switch (result.type) {
      case 'station':
        return t('search.metroStation', language);
      case 'cafe':
        return t('search.cafe', language);
      case 'restaurant':
        return t('search.restaurant', language);
      case 'mall':
        return t('search.mall', language);
      case 'cinema':
        return t('search.cinema', language);
      case 'park':
        return t('search.park', language);
      case 'hospital':
        return t('search.hospital', language);
      case 'landmark':
        return t('search.landmark', language);
      case 'address':
        return t('search.address', language);
      default:
        return t('search.place', language);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setShowResults(false);
      setShowRecent(false);
      inputRef.current?.blur();
      return;
    }

    const currentListLength = showResults ? results.length : (showRecent ? recentSearches.length : 0);
    if (currentListLength === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % currentListLength);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev <= 0 ? currentListLength - 1 : prev - 1));
    } else if (e.key === 'Enter') {
      if (selectedIndex >= 0 && selectedIndex < currentListLength) {
        e.preventDefault();
        if (showResults) {
          handleSelect(results[selectedIndex]);
        } else if (showRecent) {
          handleRecentSelect(recentSearches[selectedIndex]);
        }
      }
    }
  };

  return (
    <div ref={containerRef} className={cn(
      "fixed left-4 right-16 sm:right-4 z-[1001] max-w-md sm:mx-auto pointer-events-none safe-m-top transition-all duration-300",
      isOfflineExpanded ? "top-12" : "top-4"
    )}>
      <div className="relative pointer-events-auto">
        <div className="flex items-center bg-background/70 backdrop-blur-md rounded-xl shadow-lg border border-border overflow-hidden">
          <Search className="w-5 h-5 text-muted-foreground ml-3 flex-shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              isSelectedRef.current = false;
              const nextVal = e.target.value;
              setQuery(nextVal);
              if (!nextVal) {
                setResults([]);
                setShowResults(false);
                setShowRecent(true);
              } else {
                setShowRecent(false);
              }
            }}
            onKeyDown={handleKeyDown}
            onFocus={handleFocus}
            placeholder={t('search.placeholder', language)}
            enterKeyHint="search"
            role="combobox"
            aria-label={t('search.placeholder', language)}
            aria-expanded={Boolean((showResults && results.length > 0) || (showRecent && !query))}
            aria-autocomplete="list"
            aria-controls="search-results-list"
            aria-activedescendant={selectedIndex >= 0 ? `search-item-${selectedIndex}` : undefined}
            className="flex-1 px-3 py-3 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
          {isLoading && <Loader2 className="w-4 h-4 text-primary/70 mr-1 animate-spin flex-shrink-0" aria-hidden="true" />}
          {query && (
            <button
              type="button"
              onClick={clearSearch}
              aria-label={t('common.close', language)}
              className="p-2 mr-1 min-w-[44px] min-h-[44px] flex items-center justify-center hover:bg-muted rounded-lg transition-colors"
            >
              <X className="w-4 h-4 text-muted-foreground" />
            </button>
          )}
        </div>

        {/* Explore Categories & Recent searches dropdown */}
        {showRecent && !query && (
          <div
            id="search-results-list"
            role="listbox"
            className="absolute top-full left-0 right-0 mt-2 bg-background/90 backdrop-blur-md rounded-xl shadow-lg border border-border overflow-hidden"
          >
            <div className="px-4 pt-3 pb-2.5 border-b border-border/70">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground mb-2">
                {t('search.quickExplore', language)}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: t('search.cat.cafes', language), q: 'cafe', icon: <Coffee className="w-3 h-3 text-amber-600" /> },
                  { label: t('search.cat.restaurants', language), q: 'restaurant', icon: <UtensilsCrossed className="w-3 h-3 text-orange-500" /> },
                  { label: t('search.cat.malls', language), q: 'mall', icon: <ShoppingBag className="w-3 h-3 text-purple-500" /> },
                  { label: t('search.cat.parks', language), q: 'park', icon: <Trees className="w-3 h-3 text-emerald-500" /> },
                  { label: t('search.cat.monuments', language), q: 'monument', icon: <Landmark className="w-3 h-3 text-amber-500" /> },
                  { label: t('search.cat.hospitals', language), q: 'hospital', icon: <Hospital className="w-3 h-3 text-rose-500" /> },
                ].map((chip) => (
                  <button
                    key={chip.q}
                    type="button"
                    onClick={() => handleCategoryQuickSearch(chip.q)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-muted/80 hover:bg-primary/10 hover:text-primary border border-border/60 transition-colors"
                  >
                    {chip.icon}
                    <span>{chip.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {recentSearches.length > 0 && (
              <>
                <div className="px-4 py-2 text-xs text-muted-foreground font-medium border-b border-border">
                  {t('search.recentSearches', language)}
                </div>
                {recentSearches.map((recent, index) => (
                  <button
                    key={`${recent.name}-${index}`}
                    id={`search-item-${index}`}
                    role="option"
                    aria-selected={selectedIndex === index}
                    onClick={() => handleRecentSelect(recent)}
                    className={cn(
                      "w-full px-4 py-3 text-left transition-colors border-b border-border last:border-0 flex items-center gap-3",
                      selectedIndex === index ? "bg-primary/10 text-foreground" : "hover:bg-muted"
                    )}
                  >
                    <Clock className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">{recent.name}</p>
                    </div>
                    {renderTypeIcon(recent.type)}
                  </button>
                ))}
              </>
            )}
          </div>
        )}

        {/* Results dropdown */}
        {showResults && (results.length > 0 || isLoading) && (
          <div
            id="search-results-list"
            role="listbox"
            className="absolute top-full left-0 right-0 mt-2 bg-background/90 backdrop-blur-md rounded-xl shadow-lg border border-border overflow-hidden max-h-80 overflow-y-auto"
          >
            {results.map((result, index) => (
              <button
                key={result.id}
                id={`search-item-${index}`}
                role="option"
                aria-selected={selectedIndex === index}
                onClick={() => handleSelect(result)}
                className={cn(
                  "w-full px-4 py-3 text-left transition-colors border-b border-border last:border-0 flex items-start gap-3",
                  selectedIndex === index ? "bg-primary/10 text-foreground" : "hover:bg-muted",
                  result.isNearestRecommendation && "bg-primary/5 hover:bg-primary/10 border-primary/20"
                )}
              >
                <div className="mt-0.5 flex-shrink-0">
                  {renderTypeIcon(result.type, result.isNearestRecommendation)}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <p className={cn(
                      "text-sm font-medium truncate",
                      result.isNearestRecommendation && "font-semibold text-primary"
                    )}>
                      {result.name}
                    </p>
                    <span className={cn(
                      "text-[10px] px-1.5 py-0.5 rounded flex-shrink-0",
                      result.isNearestRecommendation
                        ? "bg-primary/20 text-primary font-semibold"
                        : "bg-muted text-muted-foreground"
                    )}>
                      {getTypeLabel(result)}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground truncate">{result.description}</p>
                  {result.nearestStationName && !result.isNearestRecommendation && (
                    <p className="text-[10px] text-primary font-bold mt-1 flex items-center gap-1.5 bg-primary/5 w-max px-1.5 py-0.5 rounded border border-primary/10">
                      <Train className="w-3 h-3" /> {t('search.nearestMetro', language)}: {result.nearestStationName} ({(result.nearestStationDist || 0).toFixed(1)} km)
                    </p>
                  )}
                </div>
              </button>
            ))}

            {/* Full skeleton cards only when no instant results exist yet */}
            {isLoading && results.length === 0 && (
              <div className="p-2">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="flex items-start gap-3 px-2 py-3 border-b border-border/50 last:border-0">
                    <div className="w-8 h-8 rounded-full bg-muted animate-pulse flex-shrink-0" />
                    <div className="flex-1 space-y-2 py-1">
                      <div className="h-4 bg-muted rounded animate-pulse w-3/4" />
                      <div className="h-3 bg-muted rounded animate-pulse w-1/2" />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {isLoading && results.length > 0 && (
              <div className="px-4 py-2 text-[11px] text-muted-foreground flex items-center gap-2 border-t border-border/50 bg-muted/20">
                <Loader2 className="w-3 h-3 animate-spin" />
                <span>{t('search.searchingMore', language)}</span>
              </div>
            )}
          </div>
        )}

        {/* Empty State */}
        {showResults && query.length >= 2 && results.length === 0 && !isLoading && (
          <div className="absolute top-full left-0 right-0 mt-2 bg-background/70 backdrop-blur-md rounded-xl shadow-lg border border-border p-8 text-center flex flex-col items-center gap-3">
            <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center">
              <SearchX className="w-6 h-6 text-muted-foreground" />
            </div>
            <div>
              <p className="text-sm font-semibold text-foreground">{t('search.noPlacesFound', language)}</p>
              <p className="text-xs text-muted-foreground mt-1">{t('search.tryDifferent', language)}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default SearchBar;
