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
