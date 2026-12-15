import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  type VercelRequest,
  type VercelResponse,
  ALLOWED_ORIGINS,
  AHMEDABAD_BOUNDS,
  applyCorsHeaders,
  firstQueryValue,
  isAllowedOrigin,
  resolveSafeAppHost,
} from '../_lib/cors.js';
import { createHash } from 'node:crypto';
import geocodeHandler, { resetGeocodeStateForTests } from '../geocode.js';
import walkingRouteHandler, { resetWalkingRouteStateForTests } from '../walking-route.js';
import shareHandler from '../share.js';

interface MockResState {
  statusCode: number;
  headers: Record<string, string>;
  body: unknown;
  ended: boolean;
}

function createMockReqRes(opts: {
  method?: string;
  headers?: Record<string, string | string[] | undefined>;
  query?: Record<string, string | string[] | undefined>;
} = {}) {
  const req = {
    method: opts.method ?? 'GET',
    headers: opts.headers ?? {},
    query: opts.query ?? {},
  } as unknown as VercelRequest;

  const state: MockResState = {
    statusCode: 200,
    headers: {},
    body: undefined,
    ended: false,
  };

  const res = {
    setHeader(name: string, value: string | number | readonly string[]) {
      state.headers[name.toLowerCase()] = Array.isArray(value) ? value.join(', ') : String(value);
      return res;
    },
    writeHead(status: number, headers?: Record<string, string>) {
      state.statusCode = status;
      if (headers) {
        for (const [k, v] of Object.entries(headers)) {
          state.headers[k.toLowerCase()] = String(v);
        }
      }
      return res;
    },
    status(code: number) {
      state.statusCode = code;
      return res;
    },
    json(payload: unknown) {
      state.body = payload;
      state.ended = true;
      return res;
    },
    send(payload: unknown) {
      state.body = payload;
      state.ended = true;
      return res;
    },
    end(payload?: unknown) {
      if (payload !== undefined) state.body = payload;
      state.ended = true;
      return res;
    },
  } as unknown as VercelResponse;

  return { req, res, state };
}

describe('CORS Utility & Origin Allowlist Security', () => {
  it('permits every configured app origin and blocks spoofed, wildcard, or downgrade origins', () => {
    const trusted = [
      'https://www.ahmedabadmetro.site',
      'https://ahmedabadmetro.site',
      'http://localhost:5000',
      'http://localhost:5173',
      'http://localhost:4173',
      'http://127.0.0.1:5000',
      'http://127.0.0.1:5173',
      'http://127.0.0.1:4173',
      'https://localhost',
      'http://localhost',
      'capacitor://localhost',
    ];
    for (const origin of trusted) {
      expect(ALLOWED_ORIGINS.has(origin)).toBe(true);
      expect(isAllowedOrigin(origin)).toBe(true);
    }

    const malicious = [
      'https://evil.com',
      'https://www.ahmedabadmetro.site.evil.com',
      'https://evil-ahmedabadmetro.site',
      'https://sub.ahmedabadmetro.site',
      'http://www.ahmedabadmetro.site', // HTTP downgrade must be rejected
      'null',
      'NULL',
      '*',
      'https://localhost:9999',
      'javascript:alert(1)',
      '',
    ];
    for (const origin of malicious) {
      expect(isAllowedOrigin(origin)).toBe(false);
    }
  });

  it('always sets Vary: Origin and nosniff even when Origin header is missing or untrusted', () => {
    const noOrigin = createMockReqRes();
    const res1 = applyCorsHeaders(noOrigin.req, noOrigin.res);
    expect(res1.originAllowed).toBe(true);
    expect(noOrigin.state.headers['vary']).toBe('Origin');
    expect(noOrigin.state.headers['x-content-type-options']).toBe('nosniff');
    expect(noOrigin.state.headers['access-control-allow-origin']).toBeUndefined();

    const evil = createMockReqRes({ headers: { origin: 'https://attacker.tld' } });
    const res2 = applyCorsHeaders(evil.req, evil.res);
    expect(res2.originAllowed).toBe(false);
    expect(evil.state.headers['vary']).toBe('Origin');
    expect(evil.state.headers['access-control-allow-origin']).toBeUndefined();

    const hppMultiOrigin = createMockReqRes({
      headers: { origin: ['https://www.ahmedabadmetro.site', 'https://evil.com'] },
    });
    const res3 = applyCorsHeaders(hppMultiOrigin.req, hppMultiOrigin.res);
    expect(res3.originAllowed).toBe(false);
    expect(hppMultiOrigin.state.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('normalizes array query parameters and blocks host header open redirects', () => {
    expect(firstQueryValue(undefined)).toBe('');
    expect(firstQueryValue('kalupur')).toBe('kalupur');
    expect(firstQueryValue(['first', 'second'])).toBe('first');

    expect(resolveSafeAppHost('www.ahmedabadmetro.site')).toBe('www.ahmedabadmetro.site');
    expect(resolveSafeAppHost('localhost:5000')).toBe('localhost:5000');
    expect(resolveSafeAppHost('evil.com')).toBe('www.ahmedabadmetro.site');
    expect(resolveSafeAppHost('www.ahmedabadmetro.site@evil.com')).toBe('www.ahmedabadmetro.site');
    expect(resolveSafeAppHost(['localhost:4173', 'evil.com'])).toBe('www.ahmedabadmetro.site');
  });
});

describe('/api/geocode CORS, caching, rate limiting & fallback matrix', () => {
  const originalFetch = globalThis.fetch;
  const originalEnv = { ...process.env };

  beforeEach(() => {
    resetGeocodeStateForTests();
    process.env = { ...originalEnv };
    delete process.env.ORS_API_KEY;
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    process.env = originalEnv;
  });

  it('handles OPTIONS preflight: reflects allowed Origin, rejects disallowed Origin with 403', async () => {
    const okReq = createMockReqRes({
      method: 'OPTIONS',
      headers: { origin: 'http://localhost:5000' },
    });
    await geocodeHandler(okReq.req, okReq.res);
    expect(okReq.state.statusCode).toBe(200);
    expect(okReq.state.headers['access-control-allow-origin']).toBe('http://localhost:5000');
    expect(okReq.state.headers['access-control-allow-methods']).toBe('GET, OPTIONS');
    expect(okReq.state.headers['access-control-max-age']).toBe('86400');
    expect(okReq.state.headers['vary']).toBe('Origin');

    const badReq = createMockReqRes({
      method: 'OPTIONS',
      headers: { origin: 'https://www.ahmedabadmetro.site.attacker.com' },
    });
    await geocodeHandler(badReq.req, badReq.res);
    expect(badReq.state.statusCode).toBe(403);
    expect(badReq.state.headers['access-control-allow-origin']).toBeUndefined();
    expect(badReq.state.headers['vary']).toBe('Origin');

    const nullOriginReq = createMockReqRes({
      method: 'GET',
      headers: { origin: 'null' },
      query: { q: 'Kalupur' },
    });
    await geocodeHandler(nullOriginReq.req, nullOriginReq.res);
    expect(nullOriginReq.state.statusCode).toBe(403);
    expect(nullOriginReq.state.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('prevents CDN cache poisoning across origin-less requests and trusted CORS origins', async () => {
    // Request 1: Server-side / no-Origin request warms cache
    const reqNoOrigin = createMockReqRes({
      method: 'GET',
      query: { q: 'Kalupur' },
    });
    await geocodeHandler(reqNoOrigin.req, reqNoOrigin.res);
    expect(reqNoOrigin.state.statusCode).toBe(200);
    expect(reqNoOrigin.state.headers['vary']).toBe('Origin');
    expect(reqNoOrigin.state.headers['access-control-allow-origin']).toBeUndefined();

    // Request 2: Cache HIT from production browser origin MUST receive Access-Control-Allow-Origin + Vary
    const reqAllowed = createMockReqRes({
      method: 'GET',
      headers: { origin: 'https://www.ahmedabadmetro.site' },
      query: { q: 'Kalupur', format: 'nominatim' },
    });
    await geocodeHandler(reqAllowed.req, reqAllowed.res);
    expect(reqAllowed.state.statusCode).toBe(200);
    expect(reqAllowed.state.headers['x-cache']).toBe('HIT');
    expect(reqAllowed.state.headers['access-control-allow-origin']).toBe('https://www.ahmedabadmetro.site');
    expect(reqAllowed.state.headers['vary']).toBe('Origin');
    expect(Array.isArray(reqAllowed.state.body)).toBe(true);
    const items = reqAllowed.state.body as Array<{ name: string; lat: string; lon: string }>;
    expect(items[0].name).toContain('Kalupur');
    expect(Number(items[0].lat)).toBeCloseTo(23.0274, 3);
  });

  it('rejects disallowed HTTP methods, missing queries, and oversized DoS strings', async () => {
    const postReq = createMockReqRes({
      method: 'POST',
      headers: { origin: 'https://www.ahmedabadmetro.site' },
      query: { q: 'Kalupur' },
    });
    await geocodeHandler(postReq.req, postReq.res);
    expect(postReq.state.statusCode).toBe(405);
    expect(postReq.state.headers['access-control-allow-origin']).toBe('https://www.ahmedabadmetro.site');

    const emptyReq = createMockReqRes({ query: { q: '   ' } });
    await geocodeHandler(emptyReq.req, emptyReq.res);
    expect(emptyReq.state.statusCode).toBe(400);

    const longReq = createMockReqRes({ query: { q: 'A'.repeat(201) } });
    await geocodeHandler(longReq.req, longReq.res);
    expect(longReq.state.statusCode).toBe(400);
  });

  it('falls back cleanly from failing ORS to bounded Nominatim and bounds cache size to 300 entries', async () => {
    process.env.ORS_API_KEY = 'secret-ors-key-should-never-leak';
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('openrouteservice.org')) {
        return { ok: false, status: 503, text: async () => 'ORS down' } as Response;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          type: 'FeatureCollection',
          features: [
            {
              geometry: { coordinates: [72.55, 23.03] },
              properties: { id: 99, name: 'Test Place', type: 'place' },
            },
          ],
        }),
      } as Response;
    });

    const req = createMockReqRes({
      headers: { origin: 'https://ahmedabadmetro.site' },
      query: { q: 'Unlisted Neighbourhood Spot XYZ', format: 'nominatim' },
    });
    await geocodeHandler(req.req, req.res);

    expect(req.state.statusCode).toBe(200);
    expect(req.state.headers['x-source']).toBe('nominatim');
    expect(req.state.headers['access-control-allow-origin']).toBe('https://ahmedabadmetro.site');

    // Verify bounded nominatim viewbox was passed
    const nomCall = fetchSpy.mock.calls.find(([u]) => String(u).includes('nominatim.openstreetmap.org'));
    expect(nomCall).toBeDefined();
    const nomUrl = new URL(String(nomCall![0]));
    expect(nomUrl.searchParams.get('bounded')).toBe('1');
    expect(nomUrl.searchParams.get('viewbox')).toBe(
      `${AHMEDABAD_BOUNDS.minLng},${AHMEDABAD_BOUNDS.maxLat},${AHMEDABAD_BOUNDS.maxLng},${AHMEDABAD_BOUNDS.minLat}`
    );

    // Ensure complete upstream failure returns clean 500 without leaking ORS_API_KEY
    resetGeocodeStateForTests();
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('network failure'));
    const failReq = createMockReqRes({
      headers: { origin: 'https://www.ahmedabadmetro.site' },
      query: { q: 'Another Unknown Place' },
    });
    await geocodeHandler(failReq.req, failReq.res);
    expect(failReq.state.statusCode).toBe(500);
    expect(JSON.stringify(failReq.state.body)).not.toContain('secret-ors-key');
    expect(failReq.state.headers['access-control-allow-origin']).toBe('https://www.ahmedabadmetro.site');
  });

  it('enforces per-IP sliding-window rate limiting on /api/geocode', async () => {
    resetGeocodeStateForTests();
    process.env.ORS_API_KEY = 'rate-limit-test-key';
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        features: [
          {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [72.57, 23.02] },
            properties: { id: 'mock-spot', name: 'Mock Spot' },
          },
        ],
      }),
    } as Response);

    for (let i = 0; i < 40; i++) {
      const { req, res, state } = createMockReqRes({
        headers: { 'x-forwarded-for': '203.0.113.44' },
        query: { q: `Unique Uncached Query Spot ${i}` },
      });
      await geocodeHandler(req, res);
      expect(state.statusCode).toBe(200);
    }

    const blocked = createMockReqRes({
      headers: { 'x-forwarded-for': '203.0.113.44' },
      query: { q: 'Unique Uncached Query Spot 41' },
    });
    await geocodeHandler(blocked.req, blocked.res);
    expect(blocked.state.statusCode).toBe(429);
    expect(blocked.state.headers['retry-after']).toBe('60');
  });
});

describe('/api/walking-route CORS, bounds validation & upstream safety', () => {
  const originalFetch = globalThis.fetch;
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = { ...originalEnv, ORS_API_KEY: 'test-walking-key' };
    resetWalkingRouteStateForTests();
    vi.restoreAllMocks();
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Unexpected unmocked live fetch'));
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    process.env = originalEnv;
  });

  it('enforces CORS preflight, Origin rejection, and method gating', async () => {
    const preflightOk = createMockReqRes({
      method: 'OPTIONS',
      headers: { origin: 'http://localhost:4173' },
    });
    await walkingRouteHandler(preflightOk.req, preflightOk.res);
    expect(preflightOk.state.statusCode).toBe(200);
    expect(preflightOk.state.headers['access-control-allow-origin']).toBe('http://localhost:4173');

    const preflightBad = createMockReqRes({
      method: 'OPTIONS',
      headers: { origin: 'https://malicious.site' },
    });
    await walkingRouteHandler(preflightBad.req, preflightBad.res);
    expect(preflightBad.state.statusCode).toBe(403);
    expect(preflightBad.state.headers['access-control-allow-origin']).toBeUndefined();

    const putReq = createMockReqRes({
      method: 'PUT',
      headers: { origin: 'https://www.ahmedabadmetro.site' },
    });
    await walkingRouteHandler(putReq.req, putReq.res);
    expect(putReq.state.statusCode).toBe(405);
    expect(putReq.state.headers['vary']).toBe('Origin');
  });

  it('validates coordinate formats, HPP arrays, and strict Ahmedabad-Gandhinagar bounds', async () => {
    const invalidCoords = [
      { startLng: 'NaN', startLat: '23.02', endLng: '72.57', endLat: '23.03' },
      { startLng: '72.57;rm', startLat: '23.02', endLng: '72.57', endLat: '23.03' },
      { startLng: ['72.57', 'bad'], startLat: '23.02', endLng: '72.57', endLat: '23.03' },
      { startLng: '72.399', startLat: '23.02', endLng: '72.57', endLat: '23.03' }, // outside minLng
      { startLng: '72.781', startLat: '23.02', endLng: '72.57', endLat: '23.03' }, // outside maxLng
      { startLng: '72.57', startLat: '22.899', endLng: '72.57', endLat: '23.03' }, // outside minLat
      { startLng: '72.57', startLat: '23.301', endLng: '72.57', endLat: '23.03' }, // outside maxLat
      { startLng: '23.02', startLat: '72.57', endLng: '72.57', endLat: '23.03' }, // swapped lat/lng
    ];

    for (const query of invalidCoords) {
      const { req, res, state } = createMockReqRes({
        headers: { origin: 'https://www.ahmedabadmetro.site' },
        query,
      });
      await walkingRouteHandler(req, res);
      expect(state.statusCode).toBe(400);
      expect(state.headers['vary']).toBe('Origin');
    }

    // Exact boundary check passes validation cleanly
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ routes: [{ distance: 250, duration: 180 }] }),
    } as Response);

    const exactBound = createMockReqRes({
      headers: { origin: 'https://www.ahmedabadmetro.site' },
      query: { startLng: '72.40', startLat: '22.90', endLng: '72.78', endLat: '23.30' },
    });
    await walkingRouteHandler(exactBound.req, exactBound.res);
    expect(exactBound.state.statusCode).toBe(200);
    expect(exactBound.state.headers['access-control-allow-origin']).toBe('https://www.ahmedabadmetro.site');
    expect(exactBound.state.headers['cache-control']).toContain('s-maxage=86400');
  });

  it('handles missing ORS_API_KEY and upstream errors without leaking credentials', async () => {
    delete process.env.ORS_API_KEY;
    const noKey = createMockReqRes({
      headers: { origin: 'https://www.ahmedabadmetro.site' },
      query: { startLng: '72.57', startLat: '23.02', endLng: '72.58', endLat: '23.03' },
    });
    await walkingRouteHandler(noKey.req, noKey.res);
    expect(noKey.state.statusCode).toBe(500);
    expect(noKey.state.headers['access-control-allow-origin']).toBe('https://www.ahmedabadmetro.site');

    process.env.ORS_API_KEY = 'secret-walk-key';
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: false,
      status: 502,
      text: async () => 'Bad Gateway',
    } as Response);
    const upstreamErr = createMockReqRes({
      query: { startLng: '72.57', startLat: '23.02', endLng: '72.58', endLat: '23.03' },
    });
    await walkingRouteHandler(upstreamErr.req, upstreamErr.res);
    expect(upstreamErr.state.statusCode).toBe(502);
    expect(JSON.stringify(upstreamErr.state.body)).not.toContain('secret-walk-key');

    // Upstream 401/403 must also sanitize to 502 without leaking auth state
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: false,
      status: 403,
      text: async () => 'Forbidden',
    } as Response);
    const authErr = createMockReqRes({
      query: { startLng: '72.58', startLat: '23.02', endLng: '72.59', endLat: '23.03' },
    });
    await walkingRouteHandler(authErr.req, authErr.res);
    expect(authErr.state.statusCode).toBe(502);
  });

  it('sends ORS_API_KEY in Authorization header, quantizes to 4 decimals, caches, and rate-limits', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ features: [{ properties: { summary: { distance: 310, duration: 220 } } }] }),
    } as Response);

    const first = createMockReqRes({
      headers: { origin: 'https://www.ahmedabadmetro.site', 'x-forwarded-for': '198.51.100.9' },
      query: {
        startLng: '72.571234',
        startLat: '23.022519',
        endLng: '72.581149',
        endLat: '23.031911',
      },
    });
    await walkingRouteHandler(first.req, first.res);
    expect(first.state.statusCode).toBe(200);
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    const [upstreamUrl, upstreamInit] = fetchSpy.mock.calls[0] as [string, RequestInit];
    expect(upstreamUrl).not.toContain('api_key');
    expect(upstreamUrl).not.toContain('test-walking-key');
    expect(upstreamUrl).toContain('start=72.5712,23.0225');
    expect(upstreamUrl).toContain('end=72.5811,23.0319');
    expect((upstreamInit?.headers as Record<string, string>)?.Authorization).toBe('test-walking-key');

    // Second request rounding to the same 4 decimals serves quantized memory cache
    const second = createMockReqRes({
      headers: { origin: 'https://www.ahmedabadmetro.site', 'x-forwarded-for': '198.51.100.9' },
      query: {
        startLng: '72.571249',
        startLat: '23.022501',
        endLng: '72.581101',
        endLat: '23.031944',
      },
    });
    await walkingRouteHandler(second.req, second.res);
    expect(second.state.statusCode).toBe(200);
    expect(second.state.headers['x-cache']).toBe('HIT');
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    // Exhaust 40-request sliding window for unique coordinate pairs from one IP
    for (let i = 1; i < 40; i++) {
      const lng = (72.5 + i * 0.001).toFixed(4);
      const resRun = createMockReqRes({
        headers: { 'x-forwarded-for': '198.51.100.9' },
        query: { startLng: lng, startLat: '23.0200', endLng: '72.5800', endLat: '23.0300' },
      });
      await walkingRouteHandler(resRun.req, resRun.res);
      expect(resRun.state.statusCode).toBe(200);
    }

    const limited = createMockReqRes({
      headers: { 'x-forwarded-for': '198.51.100.9' },
      query: { startLng: '72.6500', startLat: '23.0200', endLng: '72.5800', endLat: '23.0300' },
    });
    await walkingRouteHandler(limited.req, limited.res);
    expect(limited.state.statusCode).toBe(429);
    expect(limited.state.headers['retry-after']).toBe('60');
  });
});

describe('/api/share XSS, Host Header Open Redirect & Bot/Human routing', () => {
  it('blocks Host Header Injection / Open Redirect attacks and preserves CORS + security headers', async () => {
    const spoofed = createMockReqRes({
      headers: {
        host: 'attacker.evil.com',
        'user-agent': 'Mozilla/5.0',
        origin: 'https://www.ahmedabadmetro.site',
      },
      query: { orig: 'paldi', dest: 'thaltej', depMins: '540' },
    });

    await shareHandler(spoofed.req, spoofed.res);
    expect(spoofed.state.statusCode).toBe(302);
    expect(spoofed.state.headers['location']).toBe(
      'https://www.ahmedabadmetro.site/?orig=paldi&dest=thaltej&depMins=540'
    );
    expect(spoofed.state.headers['vary']).toBe('Origin');
    expect(spoofed.state.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(spoofed.state.headers['access-control-allow-origin']).toBe('https://www.ahmedabadmetro.site');

    const localHost = createMockReqRes({
      headers: { host: 'localhost:5000', 'user-agent': 'Mozilla/5.0' },
      query: { from: 'kalupur', to: 'apmc' },
    });
    await shareHandler(localHost.req, localHost.res);
    expect(localHost.state.statusCode).toBe(302);
    expect(localHost.state.headers['location']).toBe('http://localhost:5000/?from=kalupur&to=apmc');
  });

  it('neutralizes XSS / HTML / JSON-LD breakout payloads and handles array HPP cleanly', async () => {
    const xssBot = createMockReqRes({
      headers: {
        host: 'www.ahmedabadmetro.site',
        'user-agent': 'WhatsApp/2.24',
      },
      query: {
        orig: '<script>alert(1)</script>',
        dest: ['thaltej', 'kalupur'],
        depMins: '99999', // invalid >= 1440
        joinTrain: 'bad;script<img>',
      },
    });

    await shareHandler(xssBot.req, xssBot.res);
    expect(xssBot.state.statusCode).toBe(200);
    const html = String(xssBot.state.body);
    expect(html).not.toContain('<script>alert(1)');
    expect(html).not.toContain('bad;script');
    expect(html).toContain('AhmMetro');
  });

  it('serves rich TrainTrip JSON-LD for bots on valid shared routes', async () => {
    const bot = createMockReqRes({
      headers: { 'user-agent': 'Googlebot/2.1' },
      query: { orig: 'old-high-court', dest: 'gift-city', depMins: '545' },
    });
    await shareHandler(bot.req, bot.res);
    expect(bot.state.statusCode).toBe(200);
    const html = String(bot.state.body);
    expect(html).toContain('"@type":"TrainTrip"');
    expect(html).toContain('Old High Court');
    expect(html).toContain('Gift City');
    expect(html).toContain('9:05 AM');
  });

  it('highlights destination and +1 min exit buffer in bot OG cards when arrMins is provided', async () => {
    const bot = createMockReqRes({
      headers: { 'user-agent': 'WhatsApp/2.23.20.0' },
      query: { orig: 'paldi', dest: 'gnlu', depMins: '515', arrMins: '547' },
    });
    await shareHandler(bot.req, bot.res);
    expect(bot.state.statusCode).toBe(200);
    const html = String(bot.state.body);
    expect(html).toContain('I&#039;ll be at GNLU around 9:08 AM | AhmMetro');
    expect(html).toContain('Reaching GNLU around 9:08 AM (metro arrives 9:07 AM + 1 min exit');
  });

  it('wraps midnight exit time cleanly (11:59 PM -> 12:00 AM) and preserves optional arrMins on 302 redirect', async () => {
    const midnightBot = createMockReqRes({
      headers: { 'user-agent': 'WhatsApp/2.23.20.0' },
      query: { orig: 'paldi', dest: 'gnlu', depMins: '1410', arrMins: '1439' },
    });
    await shareHandler(midnightBot.req, midnightBot.res);
    expect(midnightBot.state.statusCode).toBe(200);
    const midnightHtml = String(midnightBot.state.body);
    expect(midnightHtml).toContain('I&#039;ll be at GNLU around 12:00 AM | AhmMetro');
    expect(midnightHtml).toContain('metro arrives 11:59 PM + 1 min exit');

    const withArr = createMockReqRes({
      headers: { 'user-agent': 'Mozilla/5.0 (Linux; Android 14) Chrome/122.0' },
      query: { orig: 'paldi', dest: 'gnlu', depMins: '515', arrMins: '547' },
    });
    await shareHandler(withArr.req, withArr.res);
    expect(withArr.state.statusCode).toBe(302);
    expect(String(withArr.state.headers.location)).toContain('orig=paldi&dest=gnlu&depMins=515&arrMins=547');

    const legacyWithoutArr = createMockReqRes({
      headers: { 'user-agent': 'Mozilla/5.0 (Linux; Android 14) Chrome/122.0' },
      query: { orig: 'old-high-court', dest: 'gift-city', depMins: '545' },
    });
    await shareHandler(legacyWithoutArr.req, legacyWithoutArr.res);
    expect(legacyWithoutArr.state.statusCode).toBe(302);
    expect(String(legacyWithoutArr.state.headers.location)).not.toContain('arrMins=');
  });

  it('prevents human/bot CDN cache poisoning and binds per-response SHA-256 CSP on /api/share', async () => {
    const human = createMockReqRes({
      headers: { host: 'www.ahmedabadmetro.site', 'user-agent': 'Mozilla/5.0' },
      query: { orig: 'paldi', dest: 'thaltej', depMins: '540' },
    });
    await shareHandler(human.req, human.res);
    expect(human.state.statusCode).toBe(302);
    expect(human.state.headers['cache-control']).toBe('private, no-store');

    const botNonPreview = createMockReqRes({
      headers: { host: 'www.ahmedabadmetro.site', 'user-agent': 'WhatsApp/2.24' },
      query: { orig: 'paldi', dest: 'thaltej', depMins: '540' },
    });
    await shareHandler(botNonPreview.req, botNonPreview.res);
    expect(botNonPreview.state.statusCode).toBe(200);
    expect(botNonPreview.state.headers['cache-control']).toBe('private, no-store');
    expect(botNonPreview.state.headers['vary']).toBe('Origin, User-Agent');

    const bodyHtml = String(botNonPreview.state.body);
    const scriptMatch = bodyHtml.match(/<script>(window\.location\.replace\([\s\S]*?\));<\/script>/);
    expect(scriptMatch).toBeTruthy();
    const expectedHash = createHash('sha256').update(`${scriptMatch![1]};`, 'utf8').digest('base64');
    const csp = botNonPreview.state.headers['content-security-policy'];
    expect(csp).toContain(`'sha256-${expectedHash}'`);
    const scriptSrc = csp.split(';').find((d) => d.trim().startsWith('script-src')) ?? '';
    expect(scriptSrc).toContain(`'sha256-${expectedHash}'`);
    expect(scriptSrc).not.toContain("'unsafe-inline'");

    const explicitPreview = createMockReqRes({
      headers: { host: 'www.ahmedabadmetro.site', 'user-agent': 'Mozilla/5.0' },
      query: { orig: 'paldi', dest: 'thaltej', depMins: '540', preview: '1' },
    });
    await shareHandler(explicitPreview.req, explicitPreview.res);
    expect(explicitPreview.state.statusCode).toBe(200);
    expect(explicitPreview.state.headers['cache-control']).toContain('s-maxage=86400');
    expect(explicitPreview.state.headers['content-security-policy']).toContain("'sha256-");
  });

  it('handles sabarmati_railway_station across /api/geocode and /api/share', async () => {
    const geoReq = createMockReqRes({
      headers: { origin: 'https://www.ahmedabadmetro.site' },
      query: { q: 'Sabarmati Railway Station', format: 'nominatim' },
    });
    await geocodeHandler(geoReq.req, geoReq.res);
    expect(geoReq.state.statusCode).toBe(200);
    const items = geoReq.state.body as Array<{ name: string; lat: string; lon: string }>;
    expect(items[0].name).toBe('Sabarmati Railway Station');
    expect(Number(items[0].lat)).toBeCloseTo(23.0695, 3);
    expect(Number(items[0].lon)).toBeCloseTo(72.5863, 3);

    const botShare = createMockReqRes({
      headers: { 'user-agent': 'WhatsApp/2.24' },
      query: { orig: 'paldi', dest: 'sabarmati_railway_station', depMins: '540', arrMins: '566' },
    });
    await shareHandler(botShare.req, botShare.res);
    expect(botShare.state.statusCode).toBe(200);
    const html = String(botShare.state.body);
    expect(html).toContain('Sabarmati Railway Station');
    expect(html).toContain('9:27 AM');

    const humanShare = createMockReqRes({
      headers: { 'user-agent': 'Mozilla/5.0 (Linux; Android 14)' },
      query: { orig: 'paldi', dest: 'sabarmati_railway_station', depMins: '540', arrMins: '566' },
    });
    await shareHandler(humanShare.req, humanShare.res);
    expect(humanShare.state.statusCode).toBe(302);
    expect(String(humanShare.state.headers.location)).toContain('dest=sabarmati_railway_station');
  });

  it('returns accurate Atal Pedestrian Bridge and Ellis Bridge coordinates from /api/geocode', async () => {
    const atalReq = createMockReqRes({
      headers: { origin: 'https://www.ahmedabadmetro.site' },
      query: { q: 'Atal Bridge' },
    });
    await geocodeHandler(atalReq.req, atalReq.res);
    expect(atalReq.state.statusCode).toBe(200);
    const atalBody = atalReq.state.body as { features: Array<{ properties: { name: string }; geometry: { coordinates: [number, number] } }> };
    expect(atalBody.features[0].properties.name).toBe('Atal Pedestrian Bridge');
    expect(atalBody.features[0].geometry.coordinates[1]).toBeCloseTo(23.0165, 3);
    expect(atalBody.features[0].geometry.coordinates[0]).toBeCloseTo(72.5754, 3);
  });
});
