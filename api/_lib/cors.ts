import type { IncomingMessage, ServerResponse } from 'node:http';

export interface VercelRequest extends IncomingMessage {
  query: { [key: string]: string | string[] };
  cookies: { [key: string]: string };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: any;
}

export interface VercelResponse extends ServerResponse {
  send: (body: unknown) => VercelResponse;
  json: (jsonBody: unknown) => VercelResponse;
  status: (statusCode: number) => VercelResponse;
  redirect: (statusOrUrl: string | number, url?: string) => VercelResponse;
}

export const ALLOWED_ORIGINS = new Set<string>([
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
]);

export const ALLOWED_HOSTS = new Set<string>([
  'www.ahmedabadmetro.site',
  'ahmedabadmetro.site',
  'localhost:5000',
  'localhost:5173',
  'localhost:4173',
  '127.0.0.1:5000',
  '127.0.0.1:5173',
  '127.0.0.1:4173',
]);

// Ahmedabad–Gandhinagar Transit Bounding Box (re-exported from pure bounds module)
import { AHMEDABAD_BOUNDS } from './bounds.js';
export { AHMEDABAD_BOUNDS };

export function firstQueryValue(value: string | string[] | undefined): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value) && typeof value[0] === 'string') return value[0];
  return '';
}

export function isAllowedOrigin(origin: string | null): origin is string {
  return Boolean(origin && ALLOWED_ORIGINS.has(origin));
}

export function resolveSafeAppHost(rawHost: string | string[] | undefined): string {
  if (Array.isArray(rawHost) && rawHost.length !== 1) {
    return 'www.ahmedabadmetro.site';
  }
  const host = firstQueryValue(rawHost).trim().toLowerCase();
  return ALLOWED_HOSTS.has(host) ? host : 'www.ahmedabadmetro.site';
}

export interface CorsCheckResult {
  origin: string | null;
  hasOrigin: boolean;
  originAllowed: boolean;
}

/**
 * Applies strict origin-allowlist CORS headers and unconditionally sets `Vary: Origin`
 * so edge CDNs never poison cached responses across trusted/untrusted origins.
 */
export function applyCorsHeaders(
  req: VercelRequest,
  res: VercelResponse,
  methods = 'GET, OPTIONS'
): CorsCheckResult {
  const rawOriginHeader = req.headers?.origin;
  const hasMultipleOrigins = Array.isArray(rawOriginHeader) && rawOriginHeader.length > 1;
  const trimmedOrigin = firstQueryValue(rawOriginHeader).trim();
  const hasOrigin = hasMultipleOrigins || trimmedOrigin !== '';
  const validSingleOrigin =
    !hasMultipleOrigins && trimmedOrigin !== '' && trimmedOrigin.toLowerCase() !== 'null'
      ? trimmedOrigin
      : null;
  const originAllowed = !hasOrigin || isAllowedOrigin(validSingleOrigin);

  res.setHeader('Vary', 'Origin');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Access-Control-Allow-Methods', methods);
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Max-Age', '86400');

  if (validSingleOrigin && isAllowedOrigin(validSingleOrigin)) {
    res.setHeader('Access-Control-Allow-Origin', validSingleOrigin);
  }

  return {
    origin: validSingleOrigin,
    hasOrigin,
    originAllowed,
  };
}

const RATE_WINDOW_MS = 60_000;
const MAX_RATE_BUCKETS = 1000;
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function extractClientIp(req: VercelRequest): string {
  const realIp = firstQueryValue(req.headers?.['x-real-ip']).trim();
  if (realIp) return realIp;
  const xff = firstQueryValue(req.headers?.['x-forwarded-for']).trim();
  if (xff) {
    const parts = xff.split(',').map((p) => p.trim()).filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }
  return req.socket?.remoteAddress || 'unknown';
}

export function checkRateLimit(req: VercelRequest, scope: string, maxRequestsPerMin = 40): boolean {
  const now = Date.now();
  const key = `${scope}:${extractClientIp(req)}`;
  const entry = rateBuckets.get(key);

  if (!entry || now >= entry.resetAt) {
    if (rateBuckets.size >= MAX_RATE_BUCKETS) {
      for (const [k, v] of rateBuckets) {
        if (now >= v.resetAt) rateBuckets.delete(k);
      }
      if (rateBuckets.size >= MAX_RATE_BUCKETS) {
        const oldest = rateBuckets.keys().next().value;
        if (oldest !== undefined) rateBuckets.delete(oldest);
      }
    }
    rateBuckets.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return true;
  }

  if (entry.count >= maxRequestsPerMin) {
    return false;
  }

  entry.count += 1;
  return true;
}

export function resetRateLimitsForTests(): void {
  rateBuckets.clear();
}

export function mapUpstreamStatus(status: number): number {
  if (status === 429) return 429;
  if (status >= 500 && status <= 599) return status;
  return 502;
}
