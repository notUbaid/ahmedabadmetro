import type { VercelRequest, VercelResponse } from './_lib/cors.js';
import { applyCorsHeaders, checkRateLimit, firstQueryValue } from './_lib/cors.js';
import {
  classifyUserAgent,
  computeDailyVisitorHash,
  getISTDateKey,
  getUpstashConfig,
  isBotUserAgent,
  redisPipeline,
} from './_lib/upstash.js';

const MAX_BODY_CHARS = 8192;
const MAX_BATCH_EVENTS = 25;
const DAILY_KEY_TTL_SECONDS = 400 * 24 * 60 * 60; // 400 days retention for daily timeseries/rankings
const SAFE_ID_REGEX = /^[a-z0-9_-]{2,40}$/;

const VALID_SURFACES = new Set(['play_app', 'pwa', 'mobile_web', 'desktop_web']);
const VALID_LANGS = new Set(['en', 'gu', 'hi']);
const VALID_THEMES = new Set(['light', 'dark']);
const VALID_INSTALL_STATES = new Set(['in_play_app', 'has_play_app', 'has_pwa', 'not_installed', 'unsupported']);
const VALID_STATION_SOURCES = new Set(['map', 'search', 'near_me', 'guide', 'seo']);
const VALID_SHARE_CHANNELS = new Set(['whatsapp', 'native_share', 'copy_link', 'coordinate_share', 'seo_share']);
const VALID_ACTIONS = new Set([
  'gps_near_me',
  'walking_route',
  'smart_card_on',
  'smart_card_off',
  'coordinate_open',
  'coordinate_complete',
  'train_details_open',
  'live_track_click',
  'guide_open',
  'lang_switch',
  'theme_toggle',
  'pwa_update_accept',
  'pwa_installed',
  'play_store_click',
  'map_open_from_seo',
  'timings_open',
]);

interface RawTrackEvent {
  type?: unknown;
  path?: unknown;
  from?: unknown;
  to?: unknown;
  stationId?: unknown;
  source?: unknown;
  channel?: unknown;
  pair?: unknown;
  name?: unknown;
  lang?: unknown;
  theme?: unknown;
  surface?: unknown;
  installState?: unknown;
  state?: unknown;
  sourceTag?: unknown;
  referrer?: unknown;
  includeDims?: unknown;
}

function sanitizePath(rawPath: unknown): string | null {
  if (typeof rawPath !== 'string') return null;
  let trimmed = rawPath.trim().split('?')[0].split('#')[0].toLowerCase();
  if (!trimmed.startsWith('/')) trimmed = `/${trimmed}`;
  if (trimmed.length > 1) trimmed = trimmed.replace(/\/+$/, '');
  if (!trimmed || trimmed === '/stats' || trimmed.startsWith('/stats/') || trimmed.startsWith('/api/')) {
    return null;
  }
  if (!/^\/[a-z0-9/_-]{0,96}$/.test(trimmed)) return null;
  return trimmed;
}

const ANDROID_REFERRER_ALIASES: Record<string, string> = {
  'ahmedabadmetro.site': 'Play Store TWA',
  'com.google.android.googlequicksearchbox': 'Google App (Android)',
  'com.whatsapp': 'WhatsApp App',
  'com.whatsapp.w4b': 'WhatsApp App',
  'org.telegram.messenger': 'Telegram App',
  'com.instagram.android': 'Instagram App',
  'com.facebook.katana': 'Facebook App',
  'com.twitter.android': 'X / Twitter App',
};

function sanitizeReferrerHost(rawRef: unknown): string {
  if (typeof rawRef !== 'string') return 'direct';
  const trimmed = rawRef.trim();
  if (!trimmed) return 'direct';
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (parsed.protocol === 'android-app:') {
      if (host && host in ANDROID_REFERRER_ALIASES) {
        return ANDROID_REFERRER_ALIASES[host];
      }
      return host ? host.slice(0, 64) : 'direct';
    }
    if (!host || host.includes('ahmedabadmetro.site') || host === 'localhost' || host === '127.0.0.1') {
      return 'direct';
    }
    return host.slice(0, 64);
  } catch {
    return 'direct';
  }
}

function classifyAcquisitionSource(
  referrerHost: string,
  surface: string,
  rawSourceTag: unknown
): string {
  const sourceTag = typeof rawSourceTag === 'string' ? rawSourceTag.trim().toLowerCase() : '';
  if (surface === 'play_app' || referrerHost === 'Play Store TWA' || referrerHost.includes('play.google.com')) {
    return 'play_store_app';
  }
  if (referrerHost === 'Google App (Android)' || /(^|\.)google\./i.test(referrerHost)) {
    return 'google_search';
  }
  if (
    referrerHost === 'WhatsApp App' ||
    referrerHost === 'Telegram App' ||
    referrerHost.includes('wa.me') ||
    (referrerHost === 'direct' && (sourceTag === 'shared_route' || sourceTag === 'utm:whatsapp'))
  ) {
    return 'shared_link';
  }
  if (/(chatgpt|openai|perplexity|gemini\.google|claude\.ai|copilot\.microsoft|you\.com|phind)/i.test(referrerHost)) {
    return 'ai_search';
  }
  if (
    /(instagram|facebook|fb\.com|t\.co|twitter|x\.com|reddit|linkedin|youtube|threads\.net)/i.test(referrerHost) ||
    referrerHost.includes('Instagram') ||
    referrerHost.includes('Facebook') ||
    referrerHost.includes('Twitter')
  ) {
    return 'social';
  }
  if (/(bing\.com|duckduckgo\.com|yahoo\.com|yandex|ecosia|search\.brave)/i.test(referrerHost)) {
    return 'other_search';
  }
  if (referrerHost === 'direct') {
    if (sourceTag === 'utm:playstore') return 'play_store_app';
    if (sourceTag.startsWith('utm:')) return 'referral';
    return 'direct';
  }
  return 'referral';
}

function extractCoarseGeo(req: VercelRequest): { country: string | null; cityLabel: string | null } {
  const rawCountry = firstQueryValue(req.headers?.['x-vercel-ip-country']).trim().toUpperCase();
  const country = /^[A-Z]{2}$/.test(rawCountry) && rawCountry !== 'XX' && rawCountry !== 'T1' ? rawCountry : null;

  const rawRegion = firstQueryValue(req.headers?.['x-vercel-ip-country-region']).trim().toUpperCase();
  const region = /^[A-Z0-9]{1,8}$/.test(rawRegion) ? rawRegion : null;

  let city = '';
  const rawCity = firstQueryValue(req.headers?.['x-vercel-ip-city']).trim();
  if (rawCity) {
    try {
      city = decodeURIComponent(rawCity);
    } catch {
      city = rawCity;
    }
    city = city.replace(/[^a-zA-Z0-9 .'-]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 48);
  }

  if (!city || !/^[a-zA-Z0-9 .'-]{2,48}$/.test(city)) {
    return { country, cityLabel: null };
  }

  const suffix = region || country;
  const cityLabel = suffix ? `${city}, ${suffix}` : city;
  return { country, cityLabel };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const { originAllowed } = applyCorsHeaders(req, res, 'POST, OPTIONS');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');

  if (!originAllowed) {
    return res.status(403).json({ error: 'Origin not allowed' });
  }

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (isBotUserAgent(req.headers?.['user-agent'])) {
    return res.status(202).json({ ok: true, skipped: 'bot' });
  }

  if (!checkRateLimit(req, 'track', 120)) {
    res.setHeader('Retry-After', '60');
    return res.status(429).json({ error: 'Rate limit exceeded' });
  }

  const rawInputBody: unknown = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : req.body;
  let parsedBody: unknown = rawInputBody;
  if (typeof rawInputBody === 'string') {
    if (rawInputBody.length > MAX_BODY_CHARS) {
      return res.status(400).json({ error: 'Payload too large' });
    }
    try {
      parsedBody = JSON.parse(rawInputBody);
    } catch {
      return res.status(400).json({ error: 'Invalid JSON body' });
    }
  } else if (rawInputBody && typeof rawInputBody === 'object') {
    const serialized = JSON.stringify(rawInputBody);
    if (serialized.length > MAX_BODY_CHARS) {
      return res.status(400).json({ error: 'Payload too large' });
    }
  } else {
    return res.status(400).json({ error: 'Missing request body' });
  }

  if (!parsedBody || typeof parsedBody !== 'object') {
    return res.status(400).json({ error: 'Invalid payload structure' });
  }

  const rawEvents = Array.isArray((parsedBody as { events?: unknown }).events)
    ? ((parsedBody as { events: unknown[] }).events).slice(0, MAX_BATCH_EVENTS)
    : [parsedBody];

  if (rawEvents.length === 0) {
    return res.status(202).json({ ok: true, accepted: 0 });
  }

  const dateKey = getISTDateKey();
  const dayKey = `stats:day:${dateKey}`;
  const dayPagesKey = `${dayKey}:pages`;
  const dayRoutesKey = `${dayKey}:routes`;
  const dayUvKey = `${dayKey}:uv`;
  const uaInfo = classifyUserAgent(req.headers?.['user-agent']);
  const geoInfo = extractCoarseGeo(req);
  const visitorHash = computeDailyVisitorHash(req, dateKey);

  const commands: Array<Array<string | number>> = [];
  let touchedDayKey = false;
  let touchedDayPages = false;
  let touchedDayRoutes = false;
  let touchedDayUv = false;
  let accepted = 0;

  for (const candidate of rawEvents) {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) continue;
    const ev = candidate as RawTrackEvent;

    if (ev.type === 'page_view') {
      const cleanPath = sanitizePath(ev.path);
      if (!cleanPath) continue;

      const lang = typeof ev.lang === 'string' && VALID_LANGS.has(ev.lang) ? ev.lang : 'en';
      const theme = typeof ev.theme === 'string' && VALID_THEMES.has(ev.theme) ? ev.theme : 'light';
      const defaultSurface = uaInfo.isMobile ? 'mobile_web' : 'desktop_web';
      const surface = typeof ev.surface === 'string' && VALID_SURFACES.has(ev.surface) ? ev.surface : defaultSurface;
      const referrer = sanitizeReferrerHost(ev.referrer);
      const sourceChannel = classifyAcquisitionSource(referrer, surface, ev.sourceTag);

      commands.push(
        ['HINCRBY', 'stats:totals', 'page_views', 1],
        ['HINCRBY', dayKey, 'page_views', 1],
        ['PFADD', 'stats:uv:all', visitorHash],
        ['PFADD', dayUvKey, visitorHash],
        ['ZINCRBY', 'stats:pages:all', 1, cleanPath],
        ['ZINCRBY', dayPagesKey, 1, cleanPath]
      );
      if (ev.includeDims !== false) {
        commands.push(
          ['HINCRBY', 'stats:dim:surface', surface, 1],
          ['HINCRBY', 'stats:dim:os', uaInfo.os, 1],
          ['HINCRBY', 'stats:dim:browser', uaInfo.browser, 1],
          ['HINCRBY', 'stats:dim:lang', lang, 1],
          ['HINCRBY', 'stats:dim:theme', theme, 1],
          ['HINCRBY', 'stats:dim:referrer', referrer, 1],
          ['HINCRBY', 'stats:dim:source', sourceChannel, 1],
          ['ZINCRBY', 'stats:entries:all', 1, cleanPath]
        );
        if (typeof ev.installState === 'string' && VALID_INSTALL_STATES.has(ev.installState)) {
          commands.push(['HINCRBY', 'stats:dim:app_install', ev.installState, 1]);
        }
        if (geoInfo.country) {
          commands.push(['HINCRBY', 'stats:dim:country', geoInfo.country, 1]);
        }
        if (geoInfo.cityLabel) {
          commands.push(['ZINCRBY', 'stats:geo:cities', 1, geoInfo.cityLabel]);
        }
      }
      touchedDayKey = true;
      touchedDayPages = true;
      touchedDayUv = true;
      accepted++;
      continue;
    }

    if (ev.type === 'install_state') {
      const installState = typeof ev.state === 'string' ? ev.state.trim() : '';
      if (!VALID_INSTALL_STATES.has(installState)) continue;
      commands.push(['HINCRBY', 'stats:dim:app_install', installState, 1]);
      accepted++;
      continue;
    }

    if (ev.type === 'route_search') {
      const from = typeof ev.from === 'string' ? ev.from.trim().toLowerCase() : '';
      const to = typeof ev.to === 'string' ? ev.to.trim().toLowerCase() : '';
      if (!SAFE_ID_REGEX.test(from) || !SAFE_ID_REGEX.test(to) || from === to) continue;

      const pair = `${from}->${to}`;
      commands.push(
        ['HINCRBY', 'stats:totals', 'route_searches', 1],
        ['HINCRBY', dayKey, 'route_searches', 1],
        ['ZINCRBY', 'stats:routes:all', 1, pair],
        ['ZINCRBY', dayRoutesKey, 1, pair]
      );
      touchedDayKey = true;
      touchedDayRoutes = true;
      accepted++;
      continue;
    }

    if (ev.type === 'station_click') {
      const stationId = typeof ev.stationId === 'string' ? ev.stationId.trim().toLowerCase() : '';
      if (!SAFE_ID_REGEX.test(stationId)) continue;
      const source = typeof ev.source === 'string' && VALID_STATION_SOURCES.has(ev.source) ? ev.source : 'map';

      commands.push(
        ['HINCRBY', 'stats:totals', 'station_clicks', 1],
        ['HINCRBY', dayKey, 'station_clicks', 1],
        ['ZINCRBY', 'stats:stations:all', 1, stationId],
        ['HINCRBY', 'stats:actions:all', `station_source:${source}`, 1]
      );
      touchedDayKey = true;
      accepted++;
      continue;
    }

    if (ev.type === 'share_click') {
      const channel = typeof ev.channel === 'string' && VALID_SHARE_CHANNELS.has(ev.channel) ? ev.channel : 'copy_link';
      commands.push(
        ['HINCRBY', 'stats:totals', 'share_clicks', 1],
        ['HINCRBY', dayKey, 'share_clicks', 1],
        ['HINCRBY', 'stats:actions:all', `share:${channel}`, 1]
      );
      if (typeof ev.pair === 'string' && /^[a-z0-9_-]{2,40}->[a-z0-9_-]{2,40}$/.test(ev.pair.trim().toLowerCase())) {
        commands.push(['ZINCRBY', 'stats:shared_routes:all', 1, ev.pair.trim().toLowerCase()]);
      }
      touchedDayKey = true;
      accepted++;
      continue;
    }

    if (ev.type === 'action') {
      const actionName = typeof ev.name === 'string' ? ev.name.trim() : '';
      if (!VALID_ACTIONS.has(actionName)) continue;

      commands.push(
        ['HINCRBY', 'stats:actions:all', actionName, 1],
        ['HINCRBY', dayKey, `action:${actionName}`, 1]
      );
      touchedDayKey = true;
      accepted++;
    }
  }

  if (commands.length === 0) {
    return res.status(202).json({ ok: true, accepted: 0 });
  }

  if (touchedDayKey) commands.push(['EXPIRE', dayKey, DAILY_KEY_TTL_SECONDS]);
  if (touchedDayPages) commands.push(['EXPIRE', dayPagesKey, DAILY_KEY_TTL_SECONDS]);
  if (touchedDayRoutes) commands.push(['EXPIRE', dayRoutesKey, DAILY_KEY_TTL_SECONDS]);
  if (touchedDayUv) commands.push(['EXPIRE', dayUvKey, DAILY_KEY_TTL_SECONDS]);

  if (!getUpstashConfig()) {
    return res.status(202).json({ ok: true, accepted, persisted: false });
  }

  const pipelineRes = await redisPipeline(commands);
  return res.status(202).json({
    ok: true,
    accepted,
    persisted: pipelineRes !== null,
  });
}
