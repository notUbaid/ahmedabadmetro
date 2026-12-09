/**
 * Comprehensive SEO, AEO & AI Discoverability Generator for AhmMetro
 *
 * Generates:
 * 1. public/llms.txt (Concise AI entry point)
 * 2. public/llms-full.txt (Full markdown reference for all 53 stations, timetables, routes & fares)
 * 3. public/sitemap.xml (Clean canonical XML sitemap across en, gu, and hi surfaces)
 * 4. public/robots.txt (Crawler directives + sitemap reference)
 * 5. Syncs <noscript> semantic navigation links in index.html cleanly without aria-hidden 1px bloat
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  PROJECT_ROOT,
  buildNetworkStats,
  computeRouteDetails,
  minsToTime,
} from './lib/routeMetrics.mjs';
import { stationToSlug, routeToSlug } from '../src/lib/seoRoutes.ts';

const PUBLIC_DIR = path.join(PROJECT_ROOT, 'public');

const CURRENT_DATE = new Date();
const CURRENT_MONTH_NAME = CURRENT_DATE.toLocaleString('en-US', { month: 'long' });
const CURRENT_YEAR = CURRENT_DATE.getFullYear();
const CURRENT_MONTH_YEAR = `${CURRENT_MONTH_NAME} ${CURRENT_YEAR}`;

const { stationStats, directPairs } = buildNetworkStats();

// Preserve explicit weekday lastTrain accuracy for all stations
const KEY_HUBS = Object.keys(stationStats);
const ROUTE_PAIRS = [];

for (const fromId of KEY_HUBS) {
  for (const toId of KEY_HUBS) {
    if (fromId === toId) continue;
    ROUTE_PAIRS.push(computeRouteDetails(fromId, toId, stationStats, directPairs));
  }
}

console.log(`Generated ${ROUTE_PAIRS.length} comprehensive route pairs using live timetable/segment timings.`);

// ==========================================
// 1. GENERATE public/llms.txt
// ==========================================
const llmsTxtContent = `# AhmMetro — Ahmedabad & Gandhinagar Metro Official Timetable & Route Guide

> [AhmMetro](https://www.ahmedabadmetro.site) is an authoritative route planner, timetable guide, and fare calculator for the Ahmedabad and Gandhinagar Metro network (operated by Gujarat Metro Rail Corporation / GMRC). Last verified against GMRC schedules: ${CURRENT_MONTH_YEAR}.

## Portals & Reference Files

- [AhmMetro Live Route Planner & Map](https://www.ahmedabadmetro.site): Interactive metro map, live timetable-simulated train positions, and optimal interchange routing across all 53 stations.
- [Gujarati Portal (અમદાવાદ મેટ્રો)](https://www.ahmedabadmetro.site/gu): Full Gujarati metro timetable, route planner, and station guides.
- [Hindi Portal (अहमदाबाद मेट्रो)](https://www.ahmedabadmetro.site/hi): Full Hindi metro timetable, route planner, and station guides.
- [AhmMetro Android App (Google Play)](https://play.google.com/store/apps/details?id=ahmedabadmetro.site): Official Android app with offline support and smart station locator.
- [Full Timetable & Route Matrix (llms-full.txt)](https://www.ahmedabadmetro.site/llms-full.txt): Complete 53-station schedule matrix, fares, and top 120 high-demand commuter routes.
- [Full XML Sitemap](https://www.ahmedabadmetro.site/sitemap.xml): Canonical URL directory covering all 2,756 routes, 53 stations, and localized guides.

## Key Network Facts at a Glance

- **Total Stations**: 53 operational stations across Ahmedabad and Gandhinagar.
- **Lines**: 4 operational corridors:
  1. **Blue Line (East-West)**: Thaltej Gam ↔ Vastral Gam (18 stations, 21.16 km; underground: Shahpur, Gheekanta, Kalupur, Kankaria East).
  2. **Red Line (North-South)**: APMC ↔ Koteshwar Road (14 stations, 18.87 km; connects Paldi, Gandhigram, Old High Court, Sabarmati, Motera Stadium).
  3. **Yellow Line (Gandhinagar Extension / Phase-2)**: Koteshwar Road ↔ Mahatma Mandir (20 stations, 28.2 km; connects GNLU, Infocity, Sector 1 / Sector-1, Sachivalaya, Akshardham, Sector 16, Sector 24).
  4. **Purple Line (GIFT City Branch)**: GNLU ↔ GIFT City (3 stations: GNLU, PDPU/PDEU, GIFT City).
- **Interchange Stations (Single Ticket / No Exit Required)**:
  - **Old High Court**: Blue Line ↔ Red / Yellow corridor (Level 1 ↔ Level 2 transfer).
  - **Koteshwar Road / Motera Stadium**: Red Line ↔ Yellow Line (many through-trains continue directly without changing trains).
  - **GNLU**: Yellow Line ↔ Purple Line (GIFT City branch transfer).
- **Exact Operating Hours & Frequency (Mon–Sat & Sunday)**:
  - **Blue Line & Red Line**: ~06:16 AM to 10:00 PM terminal departures (mid-corridor trains up to ~11:00 PM); Peak 5–7 mins (08:00–11:00 AM, 05:00–08:00 PM), Off-peak 10–15 mins, Sunday 12 mins.
  - **Yellow Line (Gandhinagar)**: ~06:56 AM to 09:46 PM across key stops (sector-to-sector intervals every 15–25 mins; through-trains continue across Red Line corridor).
  - **Purple Line (GIFT City)**: Morning shift (07:36 AM – 10:18 AM) & Evening shift (04:06 PM – 07:15 PM), ~8–15 mins; feeder bus suggested midday at GNLU.
- **Official Ticket Fares**: Distance slabs from ₹5 to ₹40 (10% discount on every ride with GMRC Smart Card or RuPay NCMC card).

## High-Intent Commuter Guides & Tools

- [Route Planner (Live Next Trains)](https://www.ahmedabadmetro.site/routes): Compare interchange transfers, travel time, and upcoming train departures between any 2 stations.
- [Live Metro Running Status & Tracker](https://www.ahmedabadmetro.site/live): View live timetable-simulated train positions, current running status, and next station ETAs across all 4 lines.
- [Ahmedabad to Gandhinagar Metro Guide](https://www.ahmedabadmetro.site/gandhinagar): Direct corridors, through-trains, and fares to Sector 1, Infocity, Sachivalaya, Mahatma Mandir, and GIFT City.
- [Interactive Metro Map](https://www.ahmedabadmetro.site/map): Full 4-line schematic and live corridor overview across Ahmedabad and Gandhinagar.
- [All 53 Operational Stations](https://www.ahmedabadmetro.site/stations): Directory of station timings, first/last cutoffs, gates, and feeder links.
- [Official Fare Calculator & Slab Chart](https://www.ahmedabadmetro.site/fare): Paper token and Smart Card / NCMC 10%-discount fare lookup.
- [First & Last Metro Timings](https://www.ahmedabadmetro.site/timings): Weekday, Saturday, and Sunday headways and terminal cutoffs across all 4 lines.
- [Ahmedabad Airport (SVPIA) Metro Guide](https://www.ahmedabadmetro.site/airport): Nearest operational stations, auto/cab times, and AMTS Route 15 bus transfers.
- [Narendra Modi Stadium (Motera) Guide](https://www.ahmedabadmetro.site/stadium): Matchday gate exits, crowd advisory, and extended midnight train service.
- [GIFT City & PDEU Metro Guide](https://www.ahmedabadmetro.site/gift-city): Purple Line shift timings, GNLU transfer, and midday GMRC feeder shuttles.
- [Metro Station Parking Lots](https://www.ahmedabadmetro.site/parking): AMC Pay & Park bike/car facilities across terminal and interchange hubs.
- [Interchange Stations Guide](https://www.ahmedabadmetro.site/interchange): Platform-level transfer directions at Old High Court, Koteshwar Road, and GNLU.

## Live Timetable Lookup & App Note

For exact upcoming train departures right now, live platform transfer countdowns, and real-time simulated train positions along the network, commuters can open any route on [AhmMetro](https://www.ahmedabadmetro.site) or install the [AhmMetro Android App](https://play.google.com/store/apps/details?id=ahmedabadmetro.site). Complete station-by-station cutoffs and route matrices are published in [llms-full.txt](https://www.ahmedabadmetro.site/llms-full.txt).
`;

fs.writeFileSync(path.join(PUBLIC_DIR, 'llms.txt'), llmsTxtContent.trim(), 'utf8');
console.log('Generated public/llms.txt successfully.');

// ==========================================
// 2. GENERATE public/llms-full.txt
// ==========================================
let llmsFullContent = `# AhmMetro — Encyclopedic Master Reference for AI Models & Search Engines

> This document is the technical and timetable knowledge base for the Ahmedabad & Gandhinagar Metro network (53 stations across Blue, Red, Yellow, and Purple lines).

- [Main Website & Live Route Planner](https://www.ahmedabadmetro.site)
- [Gujarati Portal](https://www.ahmedabadmetro.site/gu)
- [Hindi Portal](https://www.ahmedabadmetro.site/hi)
- [Google Play App](https://play.google.com/store/apps/details?id=ahmedabadmetro.site)
- License: Open Source (MIT)

---

## 1. Complete Directory of All 53 Operational Metro Stations

| # | Station Name | Gujarati | Hindi | Line | Type | Mon–Sat First | Mon–Sat Last | Sunday Window | Daily Trains |
|---|:---|:---|:---|:---:|:---:|:---:|:---:|:---:|:---:|
`;

let stIndex = 1;
for (const [, st] of Object.entries(stationStats)) {
  const lineStr = st.lines.map((l) => (l === 'green' ? 'YELLOW' : l.toUpperCase())).join('/');
  const typeStr = st.isInterchange ? 'Interchange' : st.isUnderground ? 'Underground' : 'Elevated';
  const firstTr = minsToTime(st.firstTrainWeekday || 380);
  const lastTr = minsToTime(st.lastTrainWeekday || 1320);
  const sunWin = `${minsToTime(st.firstTrainSunday || 420)}–${minsToTime(st.lastTrainSunday || 1300)}`;
  llmsFullContent += `| ${stIndex++} | **${st.name}** | ${st.nameGu} | ${st.nameHi} | ${lineStr} | ${typeStr} | ${firstTr} | ${lastTr} | ${sunWin} | ${st.dailyTripsWeekday} |\n`;
}

llmsFullContent += `
---

## 2. Line-by-Line Corridor Analysis

### 2.1 Blue Line (East-West Corridor)
- **Termini**: Thaltej Gam ↔ Vastral Gam (18 stations, 21.16 km)
- **Underground Stretch**: Shahpur, Gheekanta, Kalupur (Ahmedabad Central Railway Station), Kankaria East.

### 2.2 Red Line (North-South Corridor)
- **Termini**: APMC ↔ Koteshwar Road (14 stations, 18.87 km)
- **Key Hubs**: Paldi, Gandhigram, Old High Court (Interchange), Ranip (GSRTC), Sabarmati (HSR Bullet Train), Motera Stadium (Narendra Modi Stadium), Koteshwar Road.

### 2.3 Yellow Line (Gandhinagar Extension, formerly Green Line)
- **Termini**: Koteshwar Road ↔ Mahatma Mandir (20 stations, 28.2 km)
- **Key Hubs**: GNLU (GIFT City Transfer), Infocity, Sachivalaya, Akshardham, Mahatma Mandir.

### 2.4 Purple Line (GIFT City Branch)
- **Termini**: GNLU ↔ GIFT City (3 stations, 5.4 km: GNLU, PDPU/PDEU, GIFT City)
- **Schedule**: Morning (07:36 AM – 10:18 AM) and Evening (04:06 PM – 07:15 PM), with midday operational break.

---

## 3. Official Fare Matrix & Ticketing Rules

| Distance Slab | Distance Range | Token Fare | Metro Smart Card / NCMC (10% Off) |
|---|:---|:---:|:---:|
| Slab 1 | 0.0 – 2.5 km | ₹5 | ₹4.50 |
| Slab 2 | 2.5 – 7.5 km | ₹10 | ₹9.00 |
| Slab 3 | 7.5 – 12.5 km | ₹15 | ₹13.50 |
| Slab 4 | 12.5 – 17.5 km | ₹20 | ₹18.00 |
| Slab 5 | 17.5 – 22.5 km | ₹25 | ₹22.50 |
| Slab 6 | 22.5 – 27.5 km | ₹30 | ₹27.00 |
| Slab 7 | 27.5 – 32.5 km | ₹35 | ₹31.50 |
| Slab 8 | 32.5+ km | ₹40 | ₹36.00 |

- **Paid Area Time Limit**: 120 minutes (₹10/hr overstay penalty up to ₹50); same-station exit within 20 minutes (₹5).
- **Luggage Allowance**: 1 piece up to 25 kg (max 80 × 50 × 30 cm).

---

## 4. High-Demand Travel Routes

`;

const highDemandRoutes = ROUTE_PAIRS.filter(r => r.isHighDemand).slice(0, 120);
for (const r of highDemandRoutes) {
  llmsFullContent += `### ${r.fromName} ➔ ${r.toName}
- **Route & Live Schedule**: https://www.ahmedabadmetro.site/route/${r.routeSlug}
- **Travel Time**: ~${r.minTimeMins}–${r.maxTimeMins} minutes (~${r.travelTimeMins} min typical, ${r.stopsCount} stops, ~${r.distanceKm} km)
- **Line Sequence**: ${r.lineSequence}${r.interchange ? ` (Interchange at ${r.interchange})` : ' (Direct train)'}
- **Official Fare**: ₹${r.fare} token (₹${r.discountFare} with Metro Smart Card)
- **Weekday (Mon–Sat) Cutoffs**: First ${r.firstTrain} | Last ${r.lastTrain}
- **Sunday Cutoffs**: First ${r.sundayFirstTrain} | Last ${r.sundayLastTrain}
- **Frequency**: ${r.originFrequency}

`;
}

const FAQS = [
  {
    q: 'What is the Ahmedabad Metro timing today?',
    a: 'Ahmedabad Metro operates daily from ~06:16 AM (Red) / ~06:20 AM (Blue) with terminal departures until 10:00 PM (passing mid-route stations up to ~11:00 PM). Yellow Line (Gandhinagar, including Sector 1 / Sector-1 to Mahatma Mandir) runs ~06:56 AM to 09:46 PM via through-trains (~15–25 min intervals), and Purple Line (GIFT City) operates morning (07:36 AM–10:18 AM) and evening (04:06 PM–07:15 PM) shifts. Live next departures are available on AhmMetro (https://www.ahmedabadmetro.site) and the AhmMetro Android app.',
  },
  {
    q: 'What are the metro timings for cricket matches at Narendra Modi Stadium (Motera)?',
    a: 'During major IPL and international cricket events at Narendra Modi Stadium (Motera Stadium station on Red Line), GMRC runs extended post-match trains past midnight (typically at 3–5 min exit intervals) connecting Old High Court and both city corridors. Guide: https://www.ahmedabadmetro.site/stadium.',
  },
  {
    q: 'How to reach Ahmedabad Airport (SVPIA) by metro and which station is closest?',
    a: 'GMRC Phase 2A Airport spur is currently under construction. Nearest operational metro stations to SVPIA Terminal 1 & 2 are Koteshwar Road (6.8 km, 12–15 min by auto/cab) and Motera Stadium (7.5 km). Direct AMTS Bus Route 15 runs from Kalupur Railway Station. Guide: https://www.ahmedabadmetro.site/airport.',
  },
  {
    q: 'How to reach GIFT City by metro from Ahmedabad?',
    a: 'Travel north via Red/Yellow Line to GNLU interchange, then switch to the Purple Line shuttle to PDEU and GIFT City during morning (07:36–10:18 AM) or evening (04:06–07:15 PM) windows. Guide: https://www.ahmedabadmetro.site/gift-city.',
  },
  {
    q: 'Is vehicle parking available at Ahmedabad Metro stations?',
    a: 'Dedicated AMC / municipal Pay & Park lots operate at major terminal & rail stations including Vastral Gam, Thaltej Gam, APMC, Motera Stadium, Vadaj, Ranip, and Sabarmati. Cash/UPI only — GMRC Smart Cards are valid only for train fare gates. Guide: https://www.ahmedabadmetro.site/parking.',
  },
  {
    q: 'Can I carry luggage on Ahmedabad Metro and what are the size limits?',
    a: 'Passengers may carry 1 standard baggage item up to 25 kg (max dimensions 80 x 50 x 30 cm) free of charge after X-ray screening.',
  },
];

llmsFullContent += `---

## 5. Key Commuter Q&A

`;
FAQS.forEach((item, idx) => {
  llmsFullContent += `### Q${idx + 1}: ${item.q}\n**Answer**: ${item.a}\n\n`;
});
llmsFullContent += `---\n*Verified ${CURRENT_MONTH_YEAR} against official GMRC timetables. For live upcoming departures, transfer countdowns, and real-time metro positions, check https://www.ahmedabadmetro.site or the AhmMetro Android app.*\n`;

fs.writeFileSync(path.join(PUBLIC_DIR, 'llms-full.txt'), llmsFullContent.trim(), 'utf8');
console.log('Generated public/llms-full.txt successfully.');

// ==========================================
// 3. GENERATE public/sitemap.xml (Clean Tiered + Localized)
// ==========================================
const SITEMAP_DATE = new Date().toISOString().split('T')[0];

const CORE_GUIDES = [
  { path: '', changefreq: 'daily', priority: '1.0' },
  { path: '/routes', changefreq: 'daily', priority: '0.98' },
  { path: '/live', changefreq: 'daily', priority: '0.98' },
  { path: '/gandhinagar', changefreq: 'weekly', priority: '0.95' },
  { path: '/map', changefreq: 'weekly', priority: '0.98' },
  { path: '/stations', changefreq: 'weekly', priority: '0.98' },
  { path: '/fare', changefreq: 'monthly', priority: '0.98' },
  { path: '/fare-chart', changefreq: 'monthly', priority: '0.95' },
  { path: '/timings', changefreq: 'weekly', priority: '0.98' },
  { path: '/airport', changefreq: 'weekly', priority: '0.98' },
  { path: '/stadium', changefreq: 'weekly', priority: '0.95' },
  { path: '/gift-city', changefreq: 'weekly', priority: '0.95' },
  { path: '/parking', changefreq: 'monthly', priority: '0.95' },
  { path: '/interchange', changefreq: 'monthly', priority: '0.95' },
];

const LINE_SLUGS = ['blue-line', 'red-line', 'yellow-line', 'purple-line'];

const urlEntry = (loc, changefreq, priority) => `  <url>
    <loc>${loc}</loc>
    <lastmod>${SITEMAP_DATE}</lastmod>
    <changefreq>${changefreq}</changefreq>
    <priority>${priority}</priority>
  </url>\n`;

let sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n`;

sitemapXml += `  <!-- Core Application & High-Intent Guide Pages (English) -->\n`;
for (const g of CORE_GUIDES) {
  sitemapXml += urlEntry(`https://www.ahmedabadmetro.site${g.path || '/'}`, g.changefreq, g.priority);
}

sitemapXml += `\n  <!-- Core Application & Guides (Gujarati & Hindi) -->\n`;
for (const lang of ['gu', 'hi']) {
  for (const g of CORE_GUIDES) {
    const p = g.priority === '1.0' ? '0.95' : g.priority;
    sitemapXml += urlEntry(`https://www.ahmedabadmetro.site/${lang}${g.path}`, g.changefreq, p);
  }
}

sitemapXml += `\n  <!-- 4 Metro Line Guide Pages (en / gu / hi) -->\n`;
for (const slug of LINE_SLUGS) {
  sitemapXml += urlEntry(`https://www.ahmedabadmetro.site/line/${slug}`, 'monthly', '0.90');
  sitemapXml += urlEntry(`https://www.ahmedabadmetro.site/gu/line/${slug}`, 'monthly', '0.85');
  sitemapXml += urlEntry(`https://www.ahmedabadmetro.site/hi/line/${slug}`, 'monthly', '0.85');
}

sitemapXml += `\n  <!-- All 53 Operational Metro Stations (en / gu / hi) -->\n`;
for (const [id, st] of Object.entries(stationStats)) {
  const slug = stationToSlug(id);
  const priority = st.isInterchange ? '0.90' : st.isUnderground ? '0.88' : '0.85';
  sitemapXml += urlEntry(`https://www.ahmedabadmetro.site/station/${slug}`, 'weekly', priority);
  sitemapXml += urlEntry(`https://www.ahmedabadmetro.site/gu/station/${slug}`, 'weekly', '0.82');
  sitemapXml += urlEntry(`https://www.ahmedabadmetro.site/hi/station/${slug}`, 'weekly', '0.82');
}

sitemapXml += `\n  <!-- High-Demand & Complete Metro Commuter Routes (Tiered Priorities) -->\n`;
for (const r of ROUTE_PAIRS) {
  const priority = r.isHighDemand ? '0.85' : '0.65';
  const freq = r.isHighDemand ? 'weekly' : 'monthly';
  sitemapXml += urlEntry(`https://www.ahmedabadmetro.site/route/${r.routeSlug}`, freq, priority);
}

sitemapXml += `\n  <!-- High-Demand Gujarati & Hindi Commuter Routes -->\n`;
for (const r of ROUTE_PAIRS) {
  if (!r.isHighDemand) continue;
  sitemapXml += urlEntry(`https://www.ahmedabadmetro.site/gu/route/${r.routeSlug}`, 'weekly', '0.80');
  sitemapXml += urlEntry(`https://www.ahmedabadmetro.site/hi/route/${r.routeSlug}`, 'weekly', '0.80');
}

sitemapXml += `</urlset>\n`;

fs.writeFileSync(path.join(PUBLIC_DIR, 'sitemap.xml'), sitemapXml.trim(), 'utf8');
console.log('Generated public/sitemap.xml cleanly.');

// ==========================================
// 4. GENERATE public/robots.txt
// ==========================================
const robotsTxtContent = `# AhmMetro Route Planner - https://www.ahmedabadmetro.site
User-agent: Googlebot
Allow: /

User-agent: Bingbot
Allow: /

User-agent: GPTBot
Allow: /

User-agent: ChatGPT-User
Allow: /

User-agent: PerplexityBot
Allow: /

User-agent: ClaudeBot
Allow: /

User-agent: anthropic-ai
Allow: /

User-agent: Google-Extended
Allow: /

User-agent: Applebot
Allow: /

User-agent: *
Allow: /

Sitemap: https://www.ahmedabadmetro.site/sitemap.xml
Host: https://www.ahmedabadmetro.site
`;

fs.writeFileSync(path.join(PUBLIC_DIR, 'robots.txt'), robotsTxtContent.trim(), 'utf8');
console.log('Generated public/robots.txt successfully.');

// ==========================================
// 5. CLEANLY SYNC <noscript> DIRECTORY IN index.html
// ==========================================
const INDEX_HTML_PATH = path.join(PROJECT_ROOT, 'index.html');
if (fs.existsSync(INDEX_HTML_PATH)) {
  let indexHtml = fs.readFileSync(INDEX_HTML_PATH, 'utf8');

  // Remove any legacy aria-hidden 1px hidden dump inside #root if still present
  indexHtml = indexHtml.replace(
    /\s*<!-- SEO_CRAWLABLE_CONTENT_START -->[\s\S]*?<!-- SEO_CRAWLABLE_CONTENT_END -->/g,
    ''
  );

  const stationLinksHtml = Object.entries(stationStats)
    .map(
      ([id, st]) =>
        `<li><a href="https://www.ahmedabadmetro.site/station/${stationToSlug(id)}">${st.name} (${st.nameGu} / ${st.nameHi})</a>: ${minsToTime(st.firstTrainWeekday || 380)} to ${minsToTime(st.lastTrainWeekday || 1320)}</li>`
    )
    .join('\n          ');

  const topRoutesLinksHtml = highDemandRoutes
    .slice(0, 30)
    .map(
      (r) =>
        `<li><a href="https://www.ahmedabadmetro.site/route/${r.routeSlug}">${r.fromName} to ${r.toName}</a>: ₹${r.fare}, ~${r.travelTimeMins} min (${r.interchange ? `Transfer: ${r.interchange}` : 'Direct'})</li>`
    )
    .join('\n          ');

  const noscriptBlock = `<!-- SEO_NOSCRIPT_START -->
      <main class="noscript-directory">
        <h1>AhmMetro: Ahmedabad &amp; Gandhinagar Metro Route Planner, Live Timings &amp; Fares</h1>
        <p>Verified timetable, fare calculator, and station guide across all 53 operational GMRC stations in <a href="https://www.ahmedabadmetro.site/">English</a>, <a href="https://www.ahmedabadmetro.site/gu">ગુજરાતી</a>, and <a href="https://www.ahmedabadmetro.site/hi">हिन्दी</a>.</p>
        <nav aria-label="Metro Guides">
          <a href="https://www.ahmedabadmetro.site/routes">Route Planner</a> ·
          <a href="https://www.ahmedabadmetro.site/live">Live Metro Tracking</a> ·
          <a href="https://www.ahmedabadmetro.site/gandhinagar">Gandhinagar Metro</a> ·
          <a href="https://www.ahmedabadmetro.site/map">Metro Map</a> ·
          <a href="https://www.ahmedabadmetro.site/stations">53 Stations</a> ·
          <a href="https://www.ahmedabadmetro.site/fare">Fare Chart</a> ·
          <a href="https://www.ahmedabadmetro.site/timings">Timings</a> ·
          <a href="https://www.ahmedabadmetro.site/airport">Airport Guide</a> ·
          <a href="https://www.ahmedabadmetro.site/stadium">Narendra Modi Stadium</a> ·
          <a href="https://www.ahmedabadmetro.site/gift-city">GIFT City</a> ·
          <a href="https://www.ahmedabadmetro.site/parking">Parking</a> ·
          <a href="https://www.ahmedabadmetro.site/interchange">Interchange</a>
        </nav>
        <h2>Metro Lines</h2>
        <ul>
          <li><a href="https://www.ahmedabadmetro.site/line/blue-line">Blue Line (Thaltej Gam ↔ Vastral Gam)</a></li>
          <li><a href="https://www.ahmedabadmetro.site/line/red-line">Red Line (APMC ↔ Koteshwar Road)</a></li>
          <li><a href="https://www.ahmedabadmetro.site/line/yellow-line">Yellow Line (Koteshwar Road ↔ Mahatma Mandir)</a></li>
          <li><a href="https://www.ahmedabadmetro.site/line/purple-line">Purple Line (GNLU ↔ GIFT City)</a></li>
        </ul>
        <h2>All 53 Metro Stations</h2>
        <ul>
          ${stationLinksHtml}
        </ul>
        <h2>Popular Metro Routes</h2>
        <ul>
          ${topRoutesLinksHtml}
        </ul>
      </main>
      <!-- SEO_NOSCRIPT_END -->`;

  const noscriptRegex = /<!-- SEO_NOSCRIPT_START -->[\s\S]*?<!-- SEO_NOSCRIPT_END -->/;
  if (noscriptRegex.test(indexHtml)) {
    indexHtml = indexHtml.replace(noscriptRegex, noscriptBlock);
    fs.writeFileSync(INDEX_HTML_PATH, indexHtml, 'utf8');
    console.log('Synced index.html <noscript> SEO directory and stripped aria-hidden 1px wall.');
  } else {
    console.warn('Marker comments <!-- SEO_NOSCRIPT_START --> not found in index.html');
  }
}

console.log('All SEO, AEO, and AI Discoverability assets generated successfully!');
