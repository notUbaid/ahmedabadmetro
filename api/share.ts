import { createHash } from 'node:crypto';
import {
  type VercelRequest,
  type VercelResponse,
  applyCorsHeaders,
  firstQueryValue,
  resolveSafeAppHost,
} from './_lib/cors.js';
import { getISTDateKey, getUpstashConfig, redisPipeline } from './_lib/upstash.js';

const SHARE_DAILY_TTL_SECONDS = 400 * 24 * 60 * 60;

async function recordShareEventSafe(origSlug: string | null, destSlug: string | null, isBot: boolean): Promise<void> {
  if (!getUpstashConfig()) return;
  const dateKey = getISTDateKey();
  const dayKey = `stats:day:${dateKey}`;
  const cmds: Array<Array<string | number>> = isBot
    ? [['HINCRBY', 'stats:totals', 'share_bot_previews', 1]]
    : [
        ['HINCRBY', 'stats:totals', 'share_human_opens', 1],
        ['HINCRBY', dayKey, 'share_human_opens', 1],
        ['EXPIRE', dayKey, SHARE_DAILY_TTL_SECONDS],
      ];

  if (!isBot && origSlug && destSlug && origSlug !== destSlug) {
    cmds.push(['ZINCRBY', 'stats:shared_routes:all', 1, `${origSlug.replace(/-/g, '_')}->${destSlug.replace(/-/g, '_')}`]);
  }

  await Promise.race([
    redisPipeline(cmds, 350),
    new Promise<void>((resolve) => setTimeout(resolve, 300)),
  ]).catch(() => undefined);
}

const STATION_ACRONYMS: Record<string, string> = {
  apmc: 'APMC',
  aec: 'AEC',
  gnlu: 'GNLU',
  pdpu: 'PDPU',
  '10a': '10A',
};

function formatStationName(id: string): string {
  if (!id) return '';
  return id
    .split(/[-_]/)
    .map((w) => STATION_ACRONYMS[w] ?? (w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');
}

function formatMinutes(mins: string): string {
  const num = parseInt(mins, 10);
  if (isNaN(num)) return '';
  const clamped = ((num % 1440) + 1440) % 1440;
  const h = Math.floor(clamped / 60) % 24;
  const m = clamped % 60;
  const period = h >= 12 ? 'PM' : 'AM';
  const displayH = h % 12 || 12;
  const displayM = m.toString().padStart(2, '0');
  return `${displayH}:${displayM} ${period}`;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

const VALID_STATION_SLUGS = new Set([
  'thaltej_gam', 'thaltej', 'doordarshan_kendra', 'gurukul_road', 'gujarat_university',
  'commerce_six_road', 'stadium', 'old_high_court', 'shahpur', 'gheekanta', 'kalupur',
  'kankaria_east', 'apparel_park', 'amraiwadi', 'rabari_colony', 'vastral',
  'nirant_cross_roads', 'vastral_gam',
  'apmc', 'jivraj_park', 'rajiv_nagar', 'shreyas', 'paldi', 'gandhigram',
  'usmanpura', 'vijay_nagar', 'vadaj', 'ranip', 'sabarmati_railway_station', 'aec', 'sabarmati',
  'motera_stadium', 'koteshwar_road', 'vishwakarma_college', 'tapovan_circle',
  'narmada_canal', 'koba_circle', 'juna_koba', 'koba_gam', 'gnlu', 'raysan',
  'randesan', 'dholakuva_circle', 'infocity', 'sector_1', 'sector_10a',
  'sachivalaya', 'akshardham', 'juna_sachivalaya', 'sector_16', 'sector_24',
  'mahatma_mandir', 'pdpu', 'gift_city'
]);

function normalizeStationSlug(input: string): string | null {
  if (!input || typeof input !== 'string') return null;
  const clean = input.toLowerCase().trim().replace(/-/g, '_');
  if (VALID_STATION_SLUGS.has(clean)) return clean;
  return null;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  applyCorsHeaders(req, res, 'GET, HEAD, OPTIONS');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }
  if (req.method && req.method !== 'GET' && req.method !== 'HEAD') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const query = req.query;
  const rawOrig = firstQueryValue(query.orig) || firstQueryValue(query.from);
  const rawDest = firstQueryValue(query.dest) || firstQueryValue(query.to);
  const rawStation = firstQueryValue(query.station) || firstQueryValue(query.st);
  const rawDepMins = firstQueryValue(query.depMins);
  const rawArrMins = firstQueryValue(query.arrMins);
  const rawJoinTrain = firstQueryValue(query.joinTrain);

  const origSlug = normalizeStationSlug(rawOrig);
  const destSlug = normalizeStationSlug(rawDest);
  const singleSlug = normalizeStationSlug(rawStation);

  const originStation = origSlug ? formatStationName(origSlug) : '';
  const destStation = destSlug ? formatStationName(destSlug) : '';
  const singleStation = singleSlug ? formatStationName(singleSlug) : '';

  const depMinsNum = parseInt(rawDepMins, 10);
  const validDepMins = !isNaN(depMinsNum) && depMinsNum >= 0 && depMinsNum < 1440 ? depMinsNum : null;
  const depTime = validDepMins !== null ? formatMinutes(validDepMins.toString()) : '';

  const arrMinsNum = parseInt(rawArrMins, 10);
  const validArrMins = !isNaN(arrMinsNum) && arrMinsNum >= 0 && arrMinsNum < 1440 ? arrMinsNum : null;
  const arrTime = validArrMins !== null ? formatMinutes(validArrMins.toString()) : '';
  const exitTime = validArrMins !== null ? formatMinutes(((validArrMins + 1) % 1440).toString()) : '';

  const validJoinTrain = /^[a-zA-Z0-9_-]{1,32}$/.test(rawJoinTrain) ? rawJoinTrain : '';

  let title = 'AhmMetro — Live Ahmedabad Metro Route & Tracking';
  let description = 'Real-time metro timetable, route planner, active train animation, and fares for all 54 stations of Ahmedabad Metro.';
  let jsonLd: Record<string, unknown> | null = null;

  if (originStation && destStation) {
    title = exitTime
      ? `📍 I'll be at ${destStation} around ${exitTime} | AhmMetro`
      : `📍 Heading to ${destStation} (${originStation} ➔ ${destStation}) | AhmMetro`;
    description = exitTime
      ? `Reaching ${destStation} around ${exitTime} (metro arrives ${arrTime} + 1 min exit · ${originStation} ➔ ${destStation}${depTime ? `, dep ${depTime}` : ''}). Track live on AhmMetro.`
      : depTime
        ? `Heading to ${destStation} (from ${originStation} departing ${depTime}). Check exact arrival time & track live metro.`
        : `Heading to ${destStation} from ${originStation}. Check exact arrival time, interchanges, and live metro tracking.`;
    
    jsonLd = {
      "@context": "https://schema.org",
      "@type": "TrainTrip",
      "departureStation": {
        "@type": "TransitStop",
        "name": `${originStation} Metro Station`
      },
      "arrivalStation": {
        "@type": "TransitStop",
        "name": `${destStation} Metro Station`
      },
      "provider": {
        "@type": "Organization",
        "name": "Gujarat Metro Rail Corporation (GMRC)",
        "url": "https://www.ahmedabadmetro.site"
      }
    };
  } else if (singleStation) {
    title = `🚆 ${singleStation} Metro Station — Timings, Lines & Next Metro | Ahmedabad Metro`;
    description = `First train, last train, interchange details, fare charts and real-time departure countdown for ${singleStation} Station on Ahmedabad Metro.`;
    
    jsonLd = {
      "@context": "https://schema.org",
      "@type": "TransitStop",
      "name": `${singleStation} Metro Station`,
      "description": `Ahmedabad and Gandhinagar Metro station operated by Gujarat Metro Rail Corporation (GMRC).`,
      "containedInPlace": {
        "@type": "City",
        "name": "Ahmedabad",
        "addressRegion": "Gujarat",
        "addressCountry": "IN"
      }
    };
  } else if (validJoinTrain) {
    title = `🚆 Track Metro Live | Ahmedabad Metro`;
    description = `Track live metro progress and coordinate your journey in real time on AhmMetro.`;
  }

  const host = resolveSafeAppHost(req.headers.host);
  const proto = host.startsWith('localhost') || host.startsWith('127.0.0.1') ? 'http' : 'https';
  const appUrl = new URL(`${proto}://${host}/`);

  // A shared journey (orig + dest + departure) must arrive as orig/dest/depMins — that is what
  // opens the friend's-journey viewer in the app. from/to alone only opens the route planner.
  const isSharedJourney = Boolean(origSlug && destSlug && validDepMins !== null);
  if (origSlug) appUrl.searchParams.set(isSharedJourney ? 'orig' : 'from', origSlug);
  if (destSlug) appUrl.searchParams.set(isSharedJourney ? 'dest' : 'to', destSlug);
  if (singleSlug && !origSlug && !destSlug) appUrl.searchParams.set('station', singleSlug);
  if (validDepMins !== null) appUrl.searchParams.set('depMins', validDepMins.toString());
  if (validArrMins !== null) appUrl.searchParams.set('arrMins', validArrMins.toString());
  if (validJoinTrain) appUrl.searchParams.set('joinTrain', validJoinTrain);

  const rawUserAgent = firstQueryValue(req.headers['user-agent']).toLowerCase();
  const isBot = /facebookexternalhit|twitterbot|whatsapp|telegrambot|slackbot|linkedinbot|discordbot|applebot|applebot-extended|bingbot|googlebot|gptbot|chatgpt-user|perplexitybot|claudebot|anthropic-ai|google-extended|bytespider|ccbot|diffbot|cohere-ai|youbot/i.test(rawUserAgent);
  const isExplicitPreview = Boolean(firstQueryValue(req.query.preview));

  // If a human visitor opens the share API link, redirect them directly into the app
  // Never allow a shared CDN cache to serve a UA-matched bot HTML stub over human redirects
  if (!isBot && !isExplicitPreview) {
    await recordShareEventSafe(origSlug, destSlug, false);
    res.writeHead(302, {
      Location: appUrl.toString(),
      'Cache-Control': 'private, no-store',
    });
    return res.end();
  }

  if (isBot) {
    await recordShareEventSafe(origSlug, destSlug, true);
  }

  const redirectScriptBody = `window.location.replace(${JSON.stringify(appUrl.toString())});`;
  const redirectScriptHash = createHash('sha256').update(redirectScriptBody, 'utf8').digest('base64');

  // Otherwise return full HTML with OpenGraph tags and JSON-LD for rich preview cards and AI engine parsing
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}" />
  
  <!-- OpenGraph / Facebook / WhatsApp -->
  <meta property="og:type" content="website" />
  <meta property="og:url" content="${escapeHtml(appUrl.toString())}" />
  <meta property="og:title" content="${escapeHtml(title)}" />
  <meta property="og:description" content="${escapeHtml(description)}" />
  <meta property="og:image" content="https://www.ahmedabadmetro.site/og-image.png" />
  <meta property="og:site_name" content="AhmMetro" />

  <!-- Twitter -->
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:url" content="${escapeHtml(appUrl.toString())}" />
  <meta name="twitter:title" content="${escapeHtml(title)}" />
  <meta name="twitter:description" content="${escapeHtml(description)}" />
  <meta name="twitter:image" content="https://www.ahmedabadmetro.site/og-image.png" />

  <!-- AI & Structured Data -->
  <link rel="help" type="text/plain" href="https://www.ahmedabadmetro.site/llms.txt" />
  <link rel="help" type="text/plain" href="https://www.ahmedabadmetro.site/llms-full.txt" />
  ${jsonLd ? `<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>` : ''}

  <!-- Instant fallback redirect for browsers that render HTML -->
  <meta http-equiv="refresh" content="0;url=${escapeHtml(appUrl.toString())}" />
  <script>${redirectScriptBody}</script>
</head>
<body style="font-family: system-ui, -apple-system, sans-serif; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; background: #0f172a; color: #f8fafc;">
  <div style="text-align: center; padding: 24px; max-width: 600px;">
    <h2>${escapeHtml(title)}</h2>
    <p style="color: #94a3b8; line-height: 1.6;">${escapeHtml(description)}</p>
    <p style="margin-top: 20px;"><a href="${escapeHtml(appUrl.toString())}" style="display: inline-block; background: #2563eb; color: #ffffff; padding: 10px 20px; border-radius: 8px; text-decoration: none; font-weight: bold;">Open in AhmMetro App</a></p>
  </div>
</body>
</html>`;

  res.setHeader(
    'Content-Security-Policy',
    `default-src 'none'; script-src 'sha256-${redirectScriptHash}'; style-src 'unsafe-inline'; img-src 'self' https://www.ahmedabadmetro.site; base-uri 'none'; frame-ancestors 'self'; form-action 'none'`
  );
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  if (isExplicitPreview) {
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800');
  } else {
    res.setHeader('Vary', 'Origin, User-Agent');
    res.setHeader('Cache-Control', 'private, no-store');
  }
  return res.status(200).send(html);
}
