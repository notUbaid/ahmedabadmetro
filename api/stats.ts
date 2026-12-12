import { createHash, timingSafeEqual } from 'node:crypto';
import type { VercelRequest, VercelResponse } from './_lib/cors.js';
import { applyCorsHeaders, firstQueryValue } from './_lib/cors.js';
import {
  getRecentISTDateKeys,
  getUpstashConfig,
  hashClientIp,
  parseHashNumberMap,
  parseZRangeWithScores,
  redisPipeline,
} from './_lib/upstash.js';

const IP_FAIL_WINDOW_MS = 15 * 60 * 1000;
const GLOBAL_FAIL_WINDOW_MS = 60 * 60 * 1000;
const MAX_IP_FAILS = 5;
const MAX_GLOBAL_FAILS = 40;
const LOCKOUT_SECONDS = 900;
const MAX_LOCAL_IP_ENTRIES = 1000;

const localIpFails = new Map<string, { count: number; resetAt: number }>();
let localGlobalFails = { count: 0, resetAt: 0 };

export function resetStatsAuthStateForTests(): void {
  localIpFails.clear();
  localGlobalFails = { count: 0, resetAt: 0 };
}

function sha256Buffer(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

function extractAdminSecretConfigured(): { ok: boolean; expectedHash: Buffer | null } {
  const rawSha = (process.env.STATS_ADMIN_KEY_SHA256 || '').trim().toLowerCase();
  if (/^[a-f0-9]{64}$/.test(rawSha)) {
    return { ok: true, expectedHash: Buffer.from(rawSha, 'hex') };
  }

  const rawPlain = (process.env.STATS_ADMIN_KEY || '').trim();
  if (rawPlain.length > 0) {
    return { ok: true, expectedHash: sha256Buffer(rawPlain) };
  }

  return { ok: false, expectedHash: null };
}

function parseRequestBody(req: VercelRequest): Record<string, unknown> | null {
  const raw: unknown = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : req.body;
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return null;
    }
  }
  return null;
}

function extractProvidedPasscode(req: VercelRequest): string {
  const authHeader = firstQueryValue(req.headers?.authorization).trim();
  if (/^bearer\s+/i.test(authHeader)) {
    return authHeader.replace(/^bearer\s+/i, '').trim();
  }

  const body = parseRequestBody(req);
  if (body && typeof body.passcode === 'string') {
    return body.passcode.trim();
  }

  return '';
}

function parseRangeDays(req: VercelRequest): { label: string; days: number } {
  let rawRange = '30d';
  const body = parseRequestBody(req);
  if (body && typeof body.range === 'string') {
    rawRange = body.range.trim().toLowerCase();
  }

  switch (rawRange) {
    case 'today':
    case '1d':
      return { label: 'today', days: 1 };
    case '7d':
      return { label: '7d', days: 7 };
    case '90d':
      return { label: '90d', days: 90 };
    case 'all':
      return { label: 'all', days: 30 };
    default:
      return { label: '30d', days: 30 };
  }
}

async function isAuthLockedOut(ipHash: string): Promise<boolean> {
  const now = Date.now();
  const localIp = localIpFails.get(ipHash);
  if (localIp && now < localIp.resetAt && localIp.count >= MAX_IP_FAILS) {
    return true;
  }
  if (now < localGlobalFails.resetAt && localGlobalFails.count >= MAX_GLOBAL_FAILS) {
    return true;
  }

  if (!getUpstashConfig()) return false;
  const counts = await redisPipeline([
    ['GET', `stats:auth:fail:ip:${ipHash}`],
    ['GET', 'stats:auth:fail:global'],
  ]);
  if (!counts) return false;
  const remoteIpFails = Number(counts[0] ?? 0);
  const remoteGlobalFails = Number(counts[1] ?? 0);
  return remoteIpFails >= MAX_IP_FAILS || remoteGlobalFails >= MAX_GLOBAL_FAILS;
}

async function recordAuthFailure(ipHash: string): Promise<void> {
  const now = Date.now();
  const existingIp = localIpFails.get(ipHash);
  if (!existingIp || now >= existingIp.resetAt) {
    if (localIpFails.size >= MAX_LOCAL_IP_ENTRIES) {
      const oldest = localIpFails.keys().next().value;
      if (oldest !== undefined) localIpFails.delete(oldest);
    }
    localIpFails.set(ipHash, { count: 1, resetAt: now + IP_FAIL_WINDOW_MS });
  } else {
    existingIp.count += 1;
  }

  if (now >= localGlobalFails.resetAt) {
    localGlobalFails = { count: 1, resetAt: now + GLOBAL_FAIL_WINDOW_MS };
  } else {
    localGlobalFails.count += 1;
  }

  if (getUpstashConfig()) {
    const ipKey = `stats:auth:fail:ip:${ipHash}`;
    await redisPipeline([
      ['INCR', ipKey],
      ['EXPIRE', ipKey, Math.floor(IP_FAIL_WINDOW_MS / 1000)],
      ['INCR', 'stats:auth:fail:global'],
      ['EXPIRE', 'stats:auth:fail:global', Math.floor(GLOBAL_FAIL_WINDOW_MS / 1000)],
    ]);
  }
}

async function clearIpAuthFailures(ipHash: string): Promise<void> {
  localIpFails.delete(ipHash);
  if (getUpstashConfig()) {
    await redisPipeline([['DEL', `stats:auth:fail:ip:${ipHash}`]]);
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const { originAllowed } = applyCorsHeaders(req, res, 'POST, OPTIONS');
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');

  if (!originAllowed) {
    return res.status(403).json({ error: 'Origin not allowed' });
  }

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed. Use POST.' });
  }

  const forbiddenQueryKeys = ['password', 'pass', 'passcode', 'key', 'token', 'secret'];
  if (forbiddenQueryKeys.some((k) => req.query?.[k] !== undefined)) {
    return res.status(400).json({ error: 'Credentials must not be sent in query parameters' });
  }

  const secretCfg = extractAdminSecretConfigured();
  if (!secretCfg.ok || !secretCfg.expectedHash) {
    return res.status(503).json({
      error: 'Analytics passcode is not configured on the server (set STATS_ADMIN_KEY in Vercel env).',
      code: 'ADMIN_KEY_NOT_CONFIGURED',
    });
  }

  const ipHash = hashClientIp(req);
  if (await isAuthLockedOut(ipHash)) {
    res.setHeader('Retry-After', String(LOCKOUT_SECONDS));
    return res.status(429).json({
      error: 'Too many failed passcode attempts. Try again in 15 minutes.',
      retryAfterSeconds: LOCKOUT_SECONDS,
    });
  }

  const providedPasscode = extractProvidedPasscode(req);
  const providedHash = sha256Buffer(providedPasscode);
  const isValid =
    providedPasscode.length > 0 && timingSafeEqual(providedHash, secretCfg.expectedHash);

  if (!isValid) {
    await recordAuthFailure(ipHash);
    if (!process.env.VITEST) {
      await new Promise((resolve) => setTimeout(resolve, 350));
    }
    return res.status(401).json({ error: 'Invalid passcode' });
  }

  await clearIpAuthFailures(ipHash);

  const rangeInfo = parseRangeDays(req);
  const dateKeys = getRecentISTDateKeys(rangeInfo.days);
  const todayKey = dateKeys[dateKeys.length - 1];

  if (!getUpstashConfig()) {
    return res.status(200).json({
      configured: false,
      range: rangeInfo.label,
      overview: {
        totalPageViews: 0,
        totalUniqueVisitors: 0,
        totalRouteSearches: 0,
        totalStationClicks: 0,
        totalShareClicks: 0,
        totalShareHumanOpens: 0,
        totalShareBotPreviews: 0,
        todayPageViews: 0,
        todayUniqueVisitors: 0,
        todayRouteSearches: 0,
        todayShareClicks: 0,
        todayShareHumanOpens: 0,
      },
      timeline: dateKeys.map((date) => ({
        date,
        pageViews: 0,
        uniqueVisitors: 0,
        routeSearches: 0,
        shareClicks: 0,
        shareHumanOpens: 0,
      })),
      topRoutes: [],
      topStations: [],
      topPages: [],
      topSharedRoutes: [],
      topCities: [],
      topEntryPages: [],
      actions: {},
      dimensions: {
        surface: {},
        os: {},
        browser: {},
        lang: {},
        theme: {},
        referrer: {},
        source: {},
        country: {},
        appInstall: {},
      },
    });
  }

  const commands: Array<Array<string | number>> = [
    ['HGETALL', 'stats:totals'], // 0
    ['PFCOUNT', 'stats:uv:all'], // 1
    ['ZREVRANGE', 'stats:routes:all', 0, 24, 'WITHSCORES'], // 2
    ['ZREVRANGE', 'stats:stations:all', 0, 24, 'WITHSCORES'], // 3
    ['ZREVRANGE', 'stats:pages:all', 0, 24, 'WITHSCORES'], // 4
    ['ZREVRANGE', 'stats:shared_routes:all', 0, 19, 'WITHSCORES'], // 5
    ['HGETALL', 'stats:actions:all'], // 6
    ['HGETALL', 'stats:dim:surface'], // 7
    ['HGETALL', 'stats:dim:os'], // 8
    ['HGETALL', 'stats:dim:browser'], // 9
    ['HGETALL', 'stats:dim:lang'], // 10
    ['HGETALL', 'stats:dim:theme'], // 11
    ['HGETALL', 'stats:dim:referrer'], // 12
    ['ZREVRANGE', 'stats:geo:cities', 0, 24, 'WITHSCORES'], // 13
    ['ZREVRANGE', 'stats:entries:all', 0, 24, 'WITHSCORES'], // 14
    ['HGETALL', 'stats:dim:source'], // 15
    ['HGETALL', 'stats:dim:country'], // 16
    ['HGETALL', 'stats:dim:app_install'], // 17
  ];

  const baseCount = commands.length;
  for (const d of dateKeys) {
    commands.push(['HGETALL', `stats:day:${d}`]);
    commands.push(['PFCOUNT', `stats:day:${d}:uv`]);
  }

  const t0 = Date.now();
  const results = await redisPipeline(commands);
  const latencyMs = Date.now() - t0;
  if (!results) {
    return res.status(502).json({ error: 'Unable to query Upstash Redis analytics store' });
  }

  const totals = parseHashNumberMap(results[0]);
  const totalUniqueVisitors = Number(results[1] ?? 0);

  const timeline = dateKeys.map((date, idx) => {
    const dayMap = parseHashNumberMap(results[baseCount + idx * 2]);
    const uv = Number(results[baseCount + idx * 2 + 1] ?? 0);
    return {
      date,
      pageViews: dayMap.page_views || 0,
      uniqueVisitors: Number.isFinite(uv) ? uv : 0,
      routeSearches: dayMap.route_searches || 0,
      shareClicks: dayMap.share_clicks || 0,
      shareHumanOpens: dayMap.share_human_opens || 0,
    };
  });

  const todayPoint = timeline.find((p) => p.date === todayKey) ?? {
    date: todayKey,
    pageViews: 0,
    uniqueVisitors: 0,
    routeSearches: 0,
    shareClicks: 0,
    shareHumanOpens: 0,
  };

  return res.status(200).json({
    configured: true,
    range: rangeInfo.label,
    latencyMs,
    region: process.env.VERCEL_REGION || 'local',
    generatedAt: new Date().toISOString(),
    overview: {
      totalPageViews: totals.page_views || 0,
      totalUniqueVisitors: Number.isFinite(totalUniqueVisitors) ? totalUniqueVisitors : 0,
      totalRouteSearches: totals.route_searches || 0,
      totalStationClicks: totals.station_clicks || 0,
      totalShareClicks: totals.share_clicks || 0,
      totalShareHumanOpens: totals.share_human_opens || 0,
      totalShareBotPreviews: totals.share_bot_previews || 0,
      todayPageViews: todayPoint.pageViews,
      todayUniqueVisitors: todayPoint.uniqueVisitors,
      todayRouteSearches: todayPoint.routeSearches,
      todayShareClicks: todayPoint.shareClicks,
      todayShareHumanOpens: todayPoint.shareHumanOpens,
    },
    timeline,
    topRoutes: parseZRangeWithScores(results[2]),
    topStations: parseZRangeWithScores(results[3]),
    topPages: parseZRangeWithScores(results[4]),
    topSharedRoutes: parseZRangeWithScores(results[5]),
    topCities: parseZRangeWithScores(results[13]),
    topEntryPages: parseZRangeWithScores(results[14]),
    actions: parseHashNumberMap(results[6]),
    dimensions: {
      surface: parseHashNumberMap(results[7]),
      os: parseHashNumberMap(results[8]),
      browser: parseHashNumberMap(results[9]),
      lang: parseHashNumberMap(results[10]),
      theme: parseHashNumberMap(results[11]),
      referrer: parseHashNumberMap(results[12]),
      source: parseHashNumberMap(results[15]),
      country: parseHashNumberMap(results[16]),
      appInstall: parseHashNumberMap(results[17]),
    },
  });
}
