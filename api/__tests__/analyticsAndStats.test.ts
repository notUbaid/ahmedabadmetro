import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createHash } from 'node:crypto';
import type { VercelRequest, VercelResponse } from '../_lib/cors.js';
import {
  classifyUserAgent,
  computeDailyVisitorHash,
  getISTDateKey,
  getRecentISTDateKeys,
  getUpstashConfig,
  isBotUserAgent,
  parseHashNumberMap,
  parseZRangeWithScores,
  redisCommand,
} from '../_lib/upstash.js';
import trackHandler from '../track.js';
import statsHandler, { resetStatsAuthStateForTests } from '../stats.js';
import shareHandler from '../share.js';
import { resetRateLimitsForTests } from '../_lib/cors.js';

interface MockResState {
  statusCode: number;
  headers: Record<string, string>;
  body: unknown;
}

function createMockReqRes(opts: {
  method?: string;
  headers?: Record<string, string | string[] | undefined>;
  query?: Record<string, string | string[] | undefined>;
  body?: unknown;
} = {}) {
  const req = {
    method: opts.method ?? 'POST',
    headers: opts.headers ?? {},
    query: opts.query ?? {},
    body: opts.body,
  } as unknown as VercelRequest;

  const state: MockResState = {
    statusCode: 200,
    headers: {},
    body: undefined,
  };

  const res = {
    setHeader(name: string, value: string | number | readonly string[]) {
      state.headers[name.toLowerCase()] = Array.isArray(value) ? value.join(', ') : String(value);
      return res;
    },
    writeHead(status: number, headers?: Record<string, string>) {
      state.statusCode = status;
      if (headers) {
        for (const [k, v] of Object.entries(headers)) state.headers[k.toLowerCase()] = v;
      }
      return res;
    },
    status(code: number) {
      state.statusCode = code;
      return res;
    },
    json(data: unknown) {
      state.body = data;
      return res;
    },
    send(data: unknown) {
      state.body = data;
      return res;
    },
    end() {
      return res;
    },
  } as unknown as VercelResponse;

  return { req, res, state };
}

describe('Upstash Analytics Store Helpers', () => {
  const originalEnv = { ...process.env };
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  afterEach(() => {
    process.env = originalEnv;
    globalThis.fetch = originalFetch;
  });

  it('supports UPSTASH_REDIS_REST_* and KV_REST_API_* env aliases safely', async () => {
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.KV_REST_API_URL;
    expect(getUpstashConfig()).toBeNull();

    process.env.UPSTASH_REDIS_REST_URL = 'ftp://invalid-scheme';
    process.env.UPSTASH_REDIS_REST_TOKEN = 'tok';
    expect(getUpstashConfig()).toBeNull();

    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    process.env.KV_REST_API_URL = 'https://kv.example.upstash.io/';
    process.env.KV_REST_API_TOKEN = 'kv-secret';
    expect(getUpstashConfig()).toEqual({
      url: 'https://kv.example.upstash.io',
      token: 'kv-secret',
    });

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => ({ result: 42 }),
    } as Response);
    expect(await redisCommand(['GET', 'k'])).toBe(42);

    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('network error'));
    expect(await redisCommand(['GET', 'k'])).toBeNull();
  });

  it('computes IST date keys, coarse UA classification, HLL digests, and Redis parsers accurately', () => {
    // 2026-12-11T20:00:00Z == 2026-12-12T01:30:00+05:30 (IST next day)
    const utcNight = new Date('2026-12-11T20:00:00.000Z');
    expect(getISTDateKey(utcNight)).toBe('2026-12-12');
    expect(getRecentISTDateKeys(3, utcNight)).toEqual(['2026-12-10', '2026-12-11', '2026-12-12']);

    expect(classifyUserAgent('Mozilla/5.0 (Linux; Android 14) Chrome/120.0.0.0 Mobile Safari/537.36')).toEqual({
      os: 'android',
      browser: 'chrome',
      isMobile: true,
    });
    expect(classifyUserAgent('Mozilla/5.0 (Linux; Android 13; SM-A536E) SamsungBrowser/23.0')).toEqual({
      os: 'android',
      browser: 'samsung',
      isMobile: true,
    });
    expect(classifyUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Version/17.0 Mobile/15E148 Safari/604.1')).toEqual({
      os: 'ios',
      browser: 'safari',
      isMobile: true,
    });
    expect(classifyUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Edg/122.0')).toEqual({
      os: 'desktop',
      browser: 'edge',
      isMobile: false,
    });
    expect(classifyUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X) Gecko/20100101 Firefox/124.0')).toEqual({
      os: 'desktop',
      browser: 'firefox',
      isMobile: false,
    });

    expect(isBotUserAgent('WhatsApp/2.24.1')).toBe(true);
    expect(isBotUserAgent('Mozilla/5.0 Chrome/120.0')).toBe(false);

    const h1 = computeDailyVisitorHash(
      { headers: { 'x-real-ip': '203.0.113.10', 'user-agent': 'UA1' } } as unknown as VercelRequest,
      '2026-12-12'
    );
    const h2 = computeDailyVisitorHash(
      { headers: { 'x-real-ip': '203.0.113.10', 'user-agent': 'UA1' } } as unknown as VercelRequest,
      '2026-12-13'
    );
    expect(h1).toHaveLength(16);
    expect(h1).not.toBe(h2);
    expect(h1).not.toContain('203.0.113.10');

    expect(parseZRangeWithScores(['thaltej->paldi', '12', 'kalupur->apmc', '5'])).toEqual([
      { key: 'thaltej->paldi', count: 12 },
      { key: 'kalupur->apmc', count: 5 },
    ]);
    expect(parseHashNumberMap(['page_views', '99', 'route_searches', '15'])).toEqual({
      page_views: 99,
      route_searches: 15,
    });
    expect(parseHashNumberMap({ page_views: '7' })).toEqual({ page_views: 7 });
  });
});

describe('/api/track First-Party Event Ingestion', () => {
  const originalEnv = { ...process.env };
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      UPSTASH_REDIS_REST_URL: 'https://test.upstash.io',
      UPSTASH_REDIS_REST_TOKEN: 'upstash-test-token',
    };
    resetRateLimitsForTests();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    process.env = originalEnv;
    globalThis.fetch = originalFetch;
  });

  it('enforces CORS, POST-only, bot skip, and payload bounds safely', async () => {
    const badOrigin = createMockReqRes({
      method: 'POST',
      headers: { origin: 'https://evil.example' },
      body: { events: [] },
    });
    await trackHandler(badOrigin.req, badOrigin.res);
    expect(badOrigin.state.statusCode).toBe(403);

    const getReq = createMockReqRes({ method: 'GET' });
    await trackHandler(getReq.req, getReq.res);
    expect(getReq.state.statusCode).toBe(405);

    const botReq = createMockReqRes({
      method: 'POST',
      headers: { 'user-agent': 'Googlebot/2.1' },
      body: { events: [{ type: 'page_view', path: '/' }] },
    });
    await trackHandler(botReq.req, botReq.res);
    expect(botReq.state.statusCode).toBe(202);
    expect((botReq.state.body as { skipped?: string }).skipped).toBe('bot');

    const hugeReq = createMockReqRes({
      method: 'POST',
      body: 'x'.repeat(9000),
    });
    await trackHandler(hugeReq.req, hugeReq.res);
    expect(hugeReq.state.statusCode).toBe(400);
  });

  it('ingests valid page_view, route_search, station_click, share_click, and action events via Redis pipeline while filtering /stats', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => Array.from({ length: 40 }, () => ({ result: 1 })),
    } as Response);

    const payload = JSON.stringify({
      events: [
        {
          type: 'page_view',
          path: '/route/thaltej-to-vastral-gam?utm=x',
          lang: 'gu',
          theme: 'dark',
          surface: 'play_app',
          referrer: 'https://www.google.com/search?q=ahmedabad+metro',
        },
        { type: 'page_view', path: '/stats', lang: 'en', theme: 'light', surface: 'desktop_web' },
        { type: 'route_search', from: 'thaltej', to: 'vastral_gam' },
        { type: 'station_click', stationId: 'kalupur', source: 'map' },
        { type: 'share_click', channel: 'whatsapp', pair: 'thaltej->vastral_gam' },
        { type: 'action', name: 'gps_near_me' },
        { type: 'action', name: 'invalid_action_name' },
      ],
    });

    const reqRes = createMockReqRes({
      method: 'POST',
      headers: {
        origin: 'https://www.ahmedabadmetro.site',
        'user-agent': 'Mozilla/5.0 (Linux; Android 14) Chrome/120.0.0.0 Mobile Safari/537.36',
        'x-real-ip': '198.51.100.77',
      },
      body: payload,
    });

    await trackHandler(reqRes.req, reqRes.res);
    expect(reqRes.state.statusCode).toBe(202);
    expect(reqRes.state.body).toEqual({ ok: true, accepted: 5, persisted: true });
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    const [url, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://test.upstash.io/pipeline');
    const serialized = String(init.body);
    expect(serialized).toContain('"/route/thaltej-to-vastral-gam"');
    expect(serialized).not.toContain('"/stats"');
    expect(serialized).toContain('"google.com"');
    expect(serialized).toContain('"play_app"');
    expect(serialized).toContain('"thaltej->vastral_gam"');
    expect(serialized).toContain('"kalupur"');
    expect(serialized).toContain('"share:whatsapp"');
    expect(serialized).toContain('"gps_near_me"');
    expect(serialized).not.toContain('invalid_action_name');
  });

  it('logs /api/share human opens when Upstash Redis is configured', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => [{ result: 1 }, { result: 1 }, { result: 1 }, { result: 1 }],
    } as Response);

    const humanShare = createMockReqRes({
      method: 'GET',
      headers: { host: 'www.ahmedabadmetro.site', 'user-agent': 'Mozilla/5.0' },
      query: { orig: 'paldi', dest: 'thaltej', depMins: '540' },
    });
    await shareHandler(humanShare.req, humanShare.res);
    expect(humanShare.state.statusCode).toBe(302);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(String((fetchSpy.mock.calls[0][1] as RequestInit).body)).toContain('share_human_opens');
  });
});

describe('/api/stats Passcode Auth, Brute-Force Lockout & Aggregation', () => {
  const originalEnv = { ...process.env };
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      STATS_ADMIN_KEY: 'test-passcode-xyz',
      UPSTASH_REDIS_REST_URL: 'https://test.upstash.io',
      UPSTASH_REDIS_REST_TOKEN: 'upstash-test-token',
    };
    resetStatsAuthStateForTests();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    process.env = originalEnv;
    globalThis.fetch = originalFetch;
  });

  it('fails closed when STATS_ADMIN_KEY is missing, rejects query credentials and GET, and sets noindex headers', async () => {
    delete process.env.STATS_ADMIN_KEY;
    delete process.env.STATS_ADMIN_KEY_SHA256;

    const noCfg = createMockReqRes({
      method: 'POST',
      headers: { origin: 'https://www.ahmedabadmetro.site' },
      body: { passcode: '0000' },
    });
    await statsHandler(noCfg.req, noCfg.res);
    expect(noCfg.state.statusCode).toBe(503);
    expect(noCfg.state.headers['cache-control']).toBe('private, no-store, max-age=0');
    expect(noCfg.state.headers['x-robots-tag']).toBe('noindex, nofollow');

    process.env.STATS_ADMIN_KEY = 'test-passcode-xyz';
    const getReq = createMockReqRes({ method: 'GET' });
    await statsHandler(getReq.req, getReq.res);
    expect(getReq.state.statusCode).toBe(405);

    const queryLeak = createMockReqRes({
      method: 'POST',
      query: { password: 'test-passcode-xyz' },
    });
    await statsHandler(queryLeak.req, queryLeak.res);
    expect(queryLeak.state.statusCode).toBe(400);
  });

  it('enforces 5-attempt per-IP brute-force lockout and supports SHA-256 env verification', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => [{ result: '0' }, { result: '0' }, { result: 1 }, { result: 1 }],
    } as Response);

    for (let i = 0; i < 5; i++) {
      const attempt = createMockReqRes({
        method: 'POST',
        headers: { 'x-real-ip': '198.51.100.12' },
        body: { passcode: `wrong-${i}` },
      });
      await statsHandler(attempt.req, attempt.res);
      expect(attempt.state.statusCode).toBe(401);
    }

    // 6th attempt must lock out with 429 even if passcode is valid
    const locked = createMockReqRes({
      method: 'POST',
      headers: { 'x-real-ip': '198.51.100.12' },
      body: { passcode: 'test-passcode-xyz' },
    });
    await statsHandler(locked.req, locked.res);
    expect(locked.state.statusCode).toBe(429);
    expect(locked.state.headers['retry-after']).toBe('900');

    // Verify STATS_ADMIN_KEY_SHA256 works cleanly from a fresh IP
    delete process.env.STATS_ADMIN_KEY;
    process.env.STATS_ADMIN_KEY_SHA256 = createHash('sha256').update('custom-pin-check').digest('hex');
    delete process.env.UPSTASH_REDIS_REST_URL;
    const shaOk = createMockReqRes({
      method: 'POST',
      headers: {
        'x-real-ip': '198.51.100.88',
        authorization: 'Bearer custom-pin-check',
      },
      body: { range: '7d' },
    });
    await statsHandler(shaOk.req, shaOk.res);
    expect(shaOk.state.statusCode).toBe(200);
    expect((shaOk.state.body as { configured: boolean }).configured).toBe(false);
  });

  it('returns aggregated KPIs, timeline, top routes/stations/pages, and client breakdown when Redis is configured', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      const cmds = JSON.parse(String(init?.body || '[]')) as Array<unknown[]>;
      // First call: isAuthLockedOut check (2 GETs)
      if (cmds.length === 2 && cmds[0][0] === 'GET') {
        return { ok: true, json: async () => [{ result: null }, { result: null }] } as Response;
      }
      // Second call: clearIpAuthFailures DEL
      if (cmds.length === 1 && cmds[0][0] === 'DEL') {
        return { ok: true, json: async () => [{ result: 1 }] } as Response;
      }
      // Third call: full stats pipeline (18 fixed + 7*2 day entries = 32)
      const results = [
        { result: ['page_views', '1240', 'route_searches', '410', 'station_clicks', '320', 'share_clicks', '45', 'share_human_opens', '28', 'share_bot_previews', '19'] },
        { result: 512 },
        { result: ['thaltej->vastral_gam', '140', 'kalupur->motera_stadium', '90'] },
        { result: ['old_high_court', '120', 'kalupur', '88'] },
        { result: ['/', '700', '/route/thaltej-to-vastral-gam', '210'] },
        { result: ['paldi->thaltej', '22'] },
        { result: ['share:whatsapp', '31', 'gps_near_me', '95'] },
        { result: ['mobile_web', '800', 'play_app', '220', 'desktop_web', '220'] },
        { result: ['android', '780', 'ios', '240', 'desktop', '220'] },
        { result: ['chrome', '760', 'safari', '240'] },
        { result: ['en', '1000', 'gu', '180', 'hi', '60'] },
        { result: ['light', '850', 'dark', '390'] },
        { result: ['google.com', '620', 'direct', '620'] },
        { result: ['Ahmedabad, GJ', '610', 'Gandhinagar, GJ', '190'] },
        { result: ['/route/thaltej-to-vastral-gam', '310', '/', '280'] },
        { result: ['google_search', '710', 'direct', '320', 'shared_link', '210'] },
        { result: ['IN', '1180', 'US', '60'] },
        { result: ['in_play_app', '220', 'has_play_app', '180', 'not_installed', '400'] },
      ];
      for (let i = 0; i < 7; i++) {
        results.push({ result: ['page_views', '50', 'route_searches', '18', 'share_clicks', '3', 'share_human_opens', '2'] });
        results.push({ result: 30 });
      }
      return { ok: true, json: async () => results } as Response;
    });

    const okReq = createMockReqRes({
      method: 'POST',
      headers: {
        origin: 'https://www.ahmedabadmetro.site',
        authorization: 'Bearer test-passcode-xyz',
      },
      body: { range: '7d' },
    });
    await statsHandler(okReq.req, okReq.res);
    expect(okReq.state.statusCode).toBe(200);

    const data = okReq.state.body as {
      configured: boolean;
      range: string;
      overview: { totalPageViews: number; totalUniqueVisitors: number; totalShareHumanOpens: number };
      timeline: Array<{ date: string; pageViews: number }>;
      topRoutes: Array<{ key: string; count: number }>;
      topStations: Array<{ key: string; count: number }>;
      topCities: Array<{ key: string; count: number }>;
      topEntryPages: Array<{ key: string; count: number }>;
      dimensions: {
        surface: Record<string, number>;
        source: Record<string, number>;
        country: Record<string, number>;
        appInstall: Record<string, number>;
      };
    };
    expect(data.configured).toBe(true);
    expect(data.range).toBe('7d');
    expect(data.overview.totalPageViews).toBe(1240);
    expect(data.overview.totalUniqueVisitors).toBe(512);
    expect(data.overview.totalShareHumanOpens).toBe(28);
    expect(data.timeline).toHaveLength(7);
    expect(data.topRoutes[0]).toEqual({ key: 'thaltej->vastral_gam', count: 140 });
    expect(data.topStations[0]).toEqual({ key: 'old_high_court', count: 120 });
    expect(data.topCities[0]).toEqual({ key: 'Ahmedabad, GJ', count: 610 });
    expect(data.topEntryPages[0]).toEqual({ key: '/route/thaltej-to-vastral-gam', count: 310 });
    expect(data.dimensions.surface.play_app).toBe(220);
    expect(data.dimensions.source.google_search).toBe(710);
    expect(data.dimensions.country.IN).toBe(1180);
    expect(data.dimensions.appInstall.has_play_app).toBe(180);
  });

  it('covers CORS preflight, disallowed origins, range options, remote IP lockouts, 502 upstream errors, and /api/track edge cases', async () => {
    const statsOptions = createMockReqRes({ method: 'OPTIONS', headers: { origin: 'https://www.ahmedabadmetro.site' } });
    await statsHandler(statsOptions.req, statsOptions.res);
    expect(statsOptions.state.statusCode).toBe(200);

    const statsBadOrigin = createMockReqRes({ method: 'POST', headers: { origin: 'https://bad.origin' } });
    await statsHandler(statsBadOrigin.req, statsBadOrigin.res);
    expect(statsBadOrigin.state.statusCode).toBe(403);

    const trackOptions = createMockReqRes({ method: 'OPTIONS', headers: { origin: 'https://www.ahmedabadmetro.site' } });
    await trackHandler(trackOptions.req, trackOptions.res);
    expect(trackOptions.state.statusCode).toBe(200);

    const trackMalformed = createMockReqRes({ method: 'POST', body: '{not-valid-json' });
    await trackHandler(trackMalformed.req, trackMalformed.res);
    expect(trackMalformed.state.statusCode).toBe(400);

    const trackEmptyBody = createMockReqRes({ method: 'POST', body: undefined });
    await trackHandler(trackEmptyBody.req, trackEmptyBody.res);
    expect(trackEmptyBody.state.statusCode).toBe(400);

    // /api/track without Redis falls back gracefully with persisted: false
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.KV_REST_API_URL;
    const noDbTrack = createMockReqRes({
      method: 'POST',
      body: { events: [{ type: 'route_search', from: 'paldi', to: 'thaltej' }] },
    });
    await trackHandler(noDbTrack.req, noDbTrack.res);
    expect(noDbTrack.state.statusCode).toBe(202);
    expect((noDbTrack.state.body as { persisted: boolean }).persisted).toBe(false);

    // /api/track rate limit (120 per IP / 60s)
    resetRateLimitsForTests();
    for (let i = 0; i < 120; i++) {
      const r = createMockReqRes({
        method: 'POST',
        headers: { 'x-real-ip': '203.0.113.250' },
        body: { events: [] },
      });
      await trackHandler(r.req, r.res);
      expect(r.state.statusCode).toBe(202);
    }
    const trackBlocked = createMockReqRes({
      method: 'POST',
      headers: { 'x-real-ip': '203.0.113.250' },
      body: { events: [{ type: 'action', name: 'theme_toggle' }] },
    });
    await trackHandler(trackBlocked.req, trackBlocked.res);
    expect(trackBlocked.state.statusCode).toBe(429);

    // Remote Redis IP lockout + string body range variants + 502 pipeline error
    process.env.UPSTASH_REDIS_REST_URL = 'https://test.upstash.io';
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => [{ result: '6' }, { result: '0' }],
    } as Response);
    const remoteLocked = createMockReqRes({
      method: 'POST',
      headers: { 'x-real-ip': '198.51.100.199' },
      body: JSON.stringify({ passcode: 'test-passcode-xyz', range: 'today' }),
    });
    await statsHandler(remoteLocked.req, remoteLocked.res);
    expect(remoteLocked.state.statusCode).toBe(429);

    resetStatsAuthStateForTests();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_u, init) => {
      const cmds = JSON.parse(String(init?.body || '[]')) as Array<unknown[]>;
      if (cmds.length <= 2) return { ok: true, json: async () => [{ result: '0' }, { result: '0' }] } as Response;
      return { ok: false, status: 500, json: async () => ({ error: 'boom' }) } as Response;
    });
    const upstreamFail = createMockReqRes({
      method: 'POST',
      headers: { 'x-real-ip': '198.51.100.200' },
      body: JSON.stringify({ passcode: 'test-passcode-xyz', range: '90d' }),
    });
    await statsHandler(upstreamFail.req, upstreamFail.res);
    expect(upstreamFail.state.statusCode).toBe(502);

    // Verify raw Buffer request body parsing on both /api/track and /api/stats + includeDims: false savings
    vi.restoreAllMocks();
    resetRateLimitsForTests();
    const bufferFetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => [{ result: 1 }, { result: 1 }, { result: 1 }, { result: 1 }, { result: 1 }, { result: 1 }],
    } as Response);
    const bufferTrack = createMockReqRes({
      method: 'POST',
      body: Buffer.from(JSON.stringify({ events: [{ type: 'page_view', path: '/fare', includeDims: false }] }), 'utf8'),
    });
    await trackHandler(bufferTrack.req, bufferTrack.res);
    expect(bufferTrack.state.statusCode).toBe(202);
    expect(bufferTrack.state.body).toEqual({ ok: true, accepted: 1, persisted: true });
    expect(String((bufferFetchSpy.mock.calls[0][1] as RequestInit).body)).not.toContain('stats:dim:');

    delete process.env.UPSTASH_REDIS_REST_URL;
    const bufferStats = createMockReqRes({
      method: 'POST',
      headers: { 'x-real-ip': '198.51.100.201' },
      body: Buffer.from(JSON.stringify({ passcode: 'test-passcode-xyz', range: '30d' }), 'utf8'),
    });
    await statsHandler(bufferStats.req, bufferStats.res);
    expect(bufferStats.state.statusCode).toBe(200);

    // Verify Vercel Edge Geo + Android package referrer aliasing + Play Store install_state ingestion
    vi.restoreAllMocks();
    process.env.UPSTASH_REDIS_REST_URL = 'https://test.upstash.io';
    resetRateLimitsForTests();
    const geoSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => new Array(16).fill({ result: 1 }),
    } as Response);
    const geoTrack = createMockReqRes({
      method: 'POST',
      headers: {
        'x-vercel-ip-country': 'IN',
        'x-vercel-ip-country-region': 'GJ',
        'x-vercel-ip-city': 'Ahmedabad%20City',
      },
      body: {
        events: [
          {
            type: 'page_view',
            path: '/route/paldi-to-gnlu',
            referrer: 'android-app://com.google.android.googlequicksearchbox/',
            includeDims: true,
          },
          { type: 'install_state', state: 'has_play_app' },
        ],
      },
    });
    await trackHandler(geoTrack.req, geoTrack.res);
    expect(geoTrack.state.statusCode).toBe(202);
    expect(geoTrack.state.body).toEqual({ ok: true, accepted: 2, persisted: true });
    const geoCmds = JSON.parse(String((geoSpy.mock.calls[0][1] as RequestInit).body)) as Array<unknown[]>;
    expect(geoCmds).toContainEqual(['HINCRBY', 'stats:dim:referrer', 'Google App (Android)', 1]);
    expect(geoCmds).toContainEqual(['HINCRBY', 'stats:dim:source', 'google_search', 1]);
    expect(geoCmds).toContainEqual(['HINCRBY', 'stats:dim:country', 'IN', 1]);
    expect(geoCmds).toContainEqual(['ZINCRBY', 'stats:geo:cities', 1, 'Ahmedabad City, GJ']);
    expect(geoCmds).toContainEqual(['ZINCRBY', 'stats:entries:all', 1, '/route/paldi-to-gnlu']);
    expect(geoCmds).toContainEqual(['HINCRBY', 'stats:dim:app_install', 'has_play_app', 1]);
  });
});
