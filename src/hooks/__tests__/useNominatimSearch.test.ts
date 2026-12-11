import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fetchNominatimSearch, resetNominatimCacheForTests } from '../useNominatimSearch';

describe('fetchNominatimSearch', () => {
  const originalFetch = global.fetch;
  const originalWindow = (globalThis as unknown as { window?: unknown }).window;

  beforeEach(() => {
    resetNominatimCacheForTests();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    if (originalWindow !== undefined) {
      Object.defineProperty(globalThis, 'window', {
        value: originalWindow,
        configurable: true,
        writable: true,
      });
    } else {
      delete (globalThis as unknown as { window?: unknown }).window;
    }
  });

  it('returns empty array for empty query', async () => {
    const results = await fetchNominatimSearch('');
    expect(results).toEqual([]);
  });

  it('fetches from /api/nominatim with encoded query containing Ahmedabad', async () => {
    const mockData = [
      { display_name: 'Paldi, Ahmedabad', lat: '23.01', lon: '72.56' },
    ];

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => mockData,
    } as Response);

    const results = await fetchNominatimSearch('Paldi');

    expect(global.fetch).toHaveBeenCalledWith('/api/nominatim?q=Paldi%20Ahmedabad');
    expect(results).toEqual(mockData);
  });

  it('does not duplicate Ahmedabad if already present in query', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => [],
    } as Response);

    await fetchNominatimSearch('Kalupur Ahmedabad');

    expect(global.fetch).toHaveBeenCalledWith('/api/nominatim?q=Kalupur%20Ahmedabad');
  });

  it('handles 429 rate limit gracefully', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      status: 429,
      ok: false,
    } as Response);

    const results = await fetchNominatimSearch('Thaltej');
    expect(results).toEqual([]);
  });

  it('handles network failure gracefully', async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error('Network error'));

    const results = await fetchNominatimSearch('Thaltej');
    expect(results).toEqual([]);
  });

  it('returns empty array when response is not ok (e.g. 500 error)', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      status: 500,
      ok: false,
    } as Response);

    const results = await fetchNominatimSearch('Old High Court');
    expect(results).toEqual([]);
  });

  it('returns empty array when content-type is non-JSON (e.g. HTML error page)', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: {
        get: (name: string) => name.toLowerCase() === 'content-type' ? 'text/html; charset=utf-8' : null,
      },
      json: async () => '<html>Error</html>',
    } as unknown as Response);

    const results = await fetchNominatimSearch('Vastral');
    expect(results).toEqual([]);
  });

  it('returns empty array when returned JSON data is not an array', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: {
        get: (name: string) => name.toLowerCase() === 'content-type' ? 'application/json' : null,
      },
      json: async () => ({ error: 'unexpected format' }),
    } as unknown as Response);

    const results = await fetchNominatimSearch('Sabarmati');
    expect(results).toEqual([]);
  });

  it('short-circuits immediately when passed an already-aborted AbortSignal and does not cache aborted requests', async () => {
    const fetchSpy = vi.fn();
    global.fetch = fetchSpy;

    const ac = new AbortController();
    ac.abort();

    const res = await fetchNominatimSearch('Riverfront Park', ac.signal);
    expect(res).toEqual([]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('drops late response if signal is aborted while HTTP request is in flight', async () => {
    const ac = new AbortController();
    global.fetch = vi.fn().mockImplementation(async () => {
      ac.abort();
      return {
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => [{ display_name: 'Stale Location', lat: '23.02', lon: '72.57' }],
      } as unknown as Response;
    });

    const stale = await fetchNominatimSearch('Raced Query', ac.signal);
    expect(stale).toEqual([]);

    // Next non-aborted request for the same query must hit network cleanly (stale aborted response was NOT cached)
    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => [{ display_name: 'Fresh Location', lat: '23.05', lon: '72.52' }],
    } as unknown as Response);

    const fresh = await fetchNominatimSearch('Raced Query');
    expect(fresh).toHaveLength(1);
    expect(fresh[0].display_name).toBe('Fresh Location');
  });

  it('recovers cleanly when sessionStorage is corrupted or throws SecurityError/QuotaExceededError', async () => {
    const store = new Map<string, string>([
      ['nom_broken', '{not-valid-json'],
      ['nom_nonarray', '{"unexpected":true}'],
    ]);

    Object.defineProperty(globalThis, 'window', {
      value: {
        sessionStorage: {
          getItem: (k: string) => store.get(k) ?? null,
          setItem: () => {
            throw new DOMException('Quota exceeded', 'QuotaExceededError');
          },
        },
      },
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, 'sessionStorage', {
      value: (globalThis as unknown as { window: { sessionStorage: Storage } }).window.sessionStorage,
      configurable: true,
      writable: true,
    });

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => [{ display_name: 'Recovered Item', lat: '23.01', lon: '72.56' }],
    } as unknown as Response);

    const res1 = await fetchNominatimSearch('broken');
    const res2 = await fetchNominatimSearch('nonarray');
    expect(res1[0].display_name).toBe('Recovered Item');
    expect(res2[0].display_name).toBe('Recovered Item');
  });
});
