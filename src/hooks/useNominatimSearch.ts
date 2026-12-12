import { useState, useCallback, useRef, useEffect } from 'react';

export interface NominatimItem {
  name?: string;
  display_name: string;
  osm_id?: number;
  address?: Record<string, string>;
  lat?: string;
  lon?: string;
  importance?: number;
}

const nominatimCache = new Map<string, NominatimItem[]>();
const MAX_NOMINATIM_CACHE = 200;

export function resetNominatimCacheForTests(): void {
  nominatimCache.clear();
}

/**
 * Executes a geocoding search via the server-side proxy endpoint (/api/nominatim)
 * with in-memory & sessionStorage caching and AbortSignal support.
 */
export const fetchNominatimSearch = async (
  query: string,
  signal?: AbortSignal
): Promise<NominatimItem[]> => {
  const trimmed = query?.trim();
  if (!trimmed || signal?.aborted) {
    return [];
  }

  const cacheKey = trimmed.toLowerCase();
  if (nominatimCache.has(cacheKey)) {
    return nominatimCache.get(cacheKey)!;
  }

  // Check sessionStorage cache
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      const stored = sessionStorage.getItem(`nom_${cacheKey}`);
      if (stored) {
        const parsed: unknown = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          const safeItems: NominatimItem[] = parsed
            .filter((item): item is NominatimItem =>
              typeof item === 'object' &&
              item !== null &&
              !Array.isArray(item) &&
              typeof (item as NominatimItem).display_name === 'string'
            )
            .slice(0, 10)
            .map((item) => ({
              display_name: item.display_name,
              ...(typeof item.name === 'string' ? { name: item.name } : {}),
              ...(typeof item.osm_id === 'number' && Number.isFinite(item.osm_id) ? { osm_id: item.osm_id } : {}),
              ...(typeof item.lat === 'string' ? { lat: item.lat } : {}),
              ...(typeof item.lon === 'string' ? { lon: item.lon } : {}),
              ...(typeof item.importance === 'number' && Number.isFinite(item.importance) ? { importance: item.importance } : {}),
              ...(item.address && typeof item.address === 'object' && !Array.isArray(item.address) ? { address: item.address } : {}),
            }));
          nominatimCache.set(cacheKey, safeItems);
          return safeItems;
        }
      }
    }
  } catch {
    // Ignore storage read / JSON parse failures
  }

  try {
    const q = cacheKey.includes('ahmedabad') ? trimmed : `${trimmed} Ahmedabad`;
    const proxyUrl = `/api/nominatim?q=${encodeURIComponent(q)}`;

    const response = signal ? await fetch(proxyUrl, { signal }) : await fetch(proxyUrl);

    if (signal?.aborted) {
      return [];
    }

    if (response.status === 429) {
      console.warn('Nominatim rate limit exceeded');
      return [];
    }

    if (!response.ok) {
      console.error(`Nominatim API error: ${response.status}`);
      return [];
    }

    const contentType = response.headers?.get?.('content-type');
    if (contentType && !contentType.includes('application/json')) {
      return [];
    }

    const data = await response.json();
    if (!Array.isArray(data) || signal?.aborted) {
      return [];
    }

    if (nominatimCache.size >= MAX_NOMINATIM_CACHE) {
      const oldest = nominatimCache.keys().next().value;
      if (oldest !== undefined) nominatimCache.delete(oldest);
    }
    nominatimCache.set(cacheKey, data);
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        sessionStorage.setItem(`nom_${cacheKey}`, JSON.stringify(data));
      }
    } catch {
      // Ignore storage write failures
    }

    return data;
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      return [];
    }
    console.error('Nominatim search failed:', error);
    return [];
  }
};

/**
 * Custom React hook for performing Nominatim searches with cancellation of in-flight requests
 * and stale-response / loading-state race protection.
 */
export const useNominatimSearch = () => {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef(0);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const search = useCallback(async (query: string): Promise<NominatimItem[]> => {
    // Abort previous in-flight request if user is still typing
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const reqId = ++requestIdRef.current;

    setIsLoading(true);
    setError(null);
    try {
      const results = await fetchNominatimSearch(query, controller.signal);
      if (requestIdRef.current !== reqId || controller.signal.aborted) {
        return [];
      }
      return results;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return [];
      }
      if (requestIdRef.current === reqId) {
        const message = err instanceof Error ? err.message : 'Nominatim search failed';
        setError(message);
      }
      return [];
    } finally {
      // Only clear loading when this is still the latest active request
      if (requestIdRef.current === reqId) {
        setIsLoading(false);
      }
    }
  }, []);

  return {
    search,
    isLoading,
    error,
  };
};
