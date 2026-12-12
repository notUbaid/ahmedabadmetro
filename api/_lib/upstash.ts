import { createHash, createHmac } from 'node:crypto';
import type { VercelRequest } from './cors.js';
import { extractClientIp, firstQueryValue } from './cors.js';

export interface UpstashConfig {
  url: string;
  token: string;
}

export interface ClassifiedClient {
  os: 'android' | 'ios' | 'desktop' | 'other';
  browser: 'samsung' | 'edge' | 'chrome' | 'firefox' | 'safari' | 'other';
  isMobile: boolean;
}

export const BOT_USER_AGENT_REGEX =
  /facebookexternalhit|twitterbot|whatsapp|telegrambot|slackbot|linkedinbot|discordbot|applebot|applebot-extended|bingbot|googlebot|gptbot|chatgpt-user|perplexitybot|claudebot|anthropic-ai|google-extended|bytespider|ccbot|diffbot|cohere-ai|youbot|headlesschrome|lighthouse|pagespeed|crawler|spider|slurp/i;

export function getUpstashConfig(): UpstashConfig | null {
  const rawUrl = (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '').trim();
  const rawToken = (process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '').trim();
  if (!rawUrl || !rawToken) return null;

  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return {
      url: rawUrl.replace(/\/+$/, ''),
      token: rawToken,
    };
  } catch {
    return null;
  }
}

export async function redisCommand<T = unknown>(
  command: Array<string | number>,
  timeoutMs = 4000
): Promise<T | null> {
  const cfg = getUpstashConfig();
  if (!cfg) return null;

  try {
    const res = await fetch(cfg.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(command),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!res.ok) return null;
    const data = (await res.json()) as { result?: T; error?: string };
    if (data.error) return null;
    return data.result ?? null;
  } catch {
    return null;
  }
}

export async function redisPipeline(
  commands: Array<Array<string | number>>,
  timeoutMs = 4000
): Promise<unknown[] | null> {
  if (commands.length === 0) return [];
  const cfg = getUpstashConfig();
  if (!cfg) return null;

  try {
    const res = await fetch(`${cfg.url}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(commands),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!res.ok) return null;
    const items = (await res.json()) as Array<{ result?: unknown; error?: string }>;
    if (!Array.isArray(items)) return null;
    return items.map((item) => (item && !item.error ? item.result : null));
  } catch {
    return null;
  }
}

/** Returns YYYY-MM-DD in IST (Asia/Kolkata, UTC+05:30) regardless of host OS timezone. */
export function getISTDateKey(date: Date = new Date()): string {
  const istTime = new Date(date.getTime() + 19_800_000);
  return istTime.toISOString().slice(0, 10);
}

/** Returns oldest-to-newest YYYY-MM-DD IST keys covering `days` inclusive of `fromDate`. */
export function getRecentISTDateKeys(days: number, fromDate: Date = new Date()): string[] {
  const clamped = Math.max(1, Math.min(90, Math.floor(days)));
  const keys: string[] = [];
  for (let offset = clamped - 1; offset >= 0; offset--) {
    const d = new Date(fromDate.getTime() - offset * 86_400_000);
    keys.push(getISTDateKey(d));
  }
  return keys;
}

export function isBotUserAgent(rawUa: string | string[] | undefined): boolean {
  const ua = firstQueryValue(rawUa);
  if (!ua.trim()) return false;
  return BOT_USER_AGENT_REGEX.test(ua);
}

/**
 * Classifies coarse OS & browser buckets without persisting raw User-Agent strings.
 */
export function classifyUserAgent(rawUa: string | string[] | undefined): ClassifiedClient {
  const ua = firstQueryValue(rawUa).toLowerCase();

  let os: ClassifiedClient['os'] = 'other';
  if (/android/.test(ua)) {
    os = 'android';
  } else if (/iphone|ipad|ipod|cpu os/.test(ua)) {
    os = 'ios';
  } else if (/windows nt|macintosh|mac os x|linux x86_64|cros/.test(ua)) {
    os = 'desktop';
  }

  let browser: ClassifiedClient['browser'] = 'other';
  if (/samsungbrowser/.test(ua)) {
    browser = 'samsung';
  } else if (/edg\/|edga\/|edgios\//.test(ua)) {
    browser = 'edge';
  } else if (/firefox|fxios/.test(ua)) {
    browser = 'firefox';
  } else if (/chrome|crios/.test(ua) && !/opr\/|opera/.test(ua)) {
    browser = 'chrome';
  } else if (/safari/.test(ua) && !/chrome|crios|android/.test(ua)) {
    browser = 'safari';
  }

  const isMobile = os === 'android' || os === 'ios' || /mobile|mobi/.test(ua);
  return { os, browser, isMobile };
}

function getVisitorHashSecret(): string {
  return (
    process.env.STATS_HASH_SECRET ||
    process.env.STATS_ADMIN_KEY ||
    process.env.UPSTASH_REDIS_REST_TOKEN ||
    process.env.KV_REST_API_TOKEN ||
    'ahm-metro-ephemeral-salt'
  );
}

/**
 * Daily rotating cookie-less visitor digest for HyperLogLog cardinality only.
 * Never persists raw IPs or User-Agents.
 */
export function computeDailyVisitorHash(req: VercelRequest, dateKey: string): string {
  const ip = extractClientIp(req);
  const ua = firstQueryValue(req.headers?.['user-agent']).slice(0, 200);
  return createHmac('sha256', getVisitorHashSecret())
    .update(`${dateKey}|${ip}|${ua}`)
    .digest('hex')
    .slice(0, 16);
}

export function hashClientIp(req: VercelRequest): string {
  const ip = extractClientIp(req);
  return createHash('sha256').update(`ip:${ip}`).digest('hex').slice(0, 16);
}

/** Converts Redis ZREVRANGE ... WITHSCORES flat array `[member, score, ...]` into typed rows. */
export function parseZRangeWithScores(raw: unknown): Array<{ key: string; count: number }> {
  if (!Array.isArray(raw)) return [];
  const items: Array<{ key: string; count: number }> = [];
  for (let i = 0; i + 1 < raw.length; i += 2) {
    const member = String(raw[i] ?? '');
    const count = Number(raw[i + 1] ?? 0);
    if (member && Number.isFinite(count) && count > 0) {
      items.push({ key: member, count });
    }
  }
  return items;
}

/** Converts Redis HGETALL flat array `[field, value, ...]` or object map into numeric dictionary. */
export function parseHashNumberMap(raw: unknown): Record<string, number> {
  const out: Record<string, number> = Object.create(null) as Record<string, number>;
  if (!raw) return out;

  if (Array.isArray(raw)) {
    for (let i = 0; i + 1 < raw.length; i += 2) {
      const k = String(raw[i] ?? '');
      const v = Number(raw[i + 1] ?? 0);
      if (k && Number.isFinite(v)) out[k] = v;
    }
    return out;
  }

  if (typeof raw === 'object') {
    for (const [k, rawVal] of Object.entries(raw as Record<string, unknown>)) {
      const v = Number(rawVal ?? 0);
      if (k && Number.isFinite(v)) out[k] = v;
    }
  }

  return out;
}
