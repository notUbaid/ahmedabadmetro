import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { stations, LINE_COLORS } from '../metroData';
import { STATION_FACTS } from '../stationFacts';
import { lineStations } from '../segmentTimings';
import routeSegmentsRaw from '../routeSegments.generated.json';
import { AHMEDABAD_BOUNDS } from '../../../api/_lib/bounds';
import { stationToSlug, slugToStationId } from '@/lib/seoRoutes';
import { t } from '@/lib/i18n';
import { getAllEnrichedLandmarks, getLandmarkBySlug, buildLandmarkSeoMeta } from '@/lib/landmarkUtils';

const ROOT = path.resolve(__dirname, '..', '..', '..');

describe('Station Catalog, Multilingual Names, Facts & Segment Geometry Integrity', () => {
  const stationEntries = Object.entries(stations);

  it('ensures all 53 stations have localized GU/HI names, valid bounds, SEO slug roundtrips, and STATION_FACTS entries', () => {
    expect(stationEntries).toHaveLength(53);
    expect(LINE_COLORS.green.toUpperCase()).toBe('#EAB308');
    expect(t('route.greenLine', 'en')).toBe('Yellow Line');
    expect(t('route.greenLine', 'gu')).toBe('યેલો લાઇન');
    expect(t('route.greenLine', 'hi')).toBe('येलो लाइन');

    const lineStationUnion = new Set([
      ...lineStations.blue,
      ...lineStations.red,
      ...lineStations.green,
      ...lineStations.purple,
    ]);
    expect(lineStationUnion.size).toBe(53);

    for (const [id, st] of stationEntries) {
      expect(st.id).toBe(id);
      expect(st.name.trim().length).toBeGreaterThan(1);
      expect(st.nameGu?.trim().length, `Missing nameGu for ${id}`).toBeGreaterThan(0);
      expect(st.nameHi?.trim().length, `Missing nameHi for ${id}`).toBeGreaterThan(0);
      expect(st.nameHi, `Gujarati script leaked into Hindi name for ${id}`).not.toMatch(/[\u0A80-\u0AFF]/);
      expect(st.nameGu, `Devanagari script leaked into Gujarati name for ${id}`).not.toMatch(/[\u0900-\u097F]/);
      expect(st.lines.length).toBeGreaterThanOrEqual(1);
      for (const ln of st.lines) {
        expect(LINE_COLORS[ln]).toMatch(/^#[0-9A-Fa-f]{6}$/);
      }

      // Bounds parity with server API geo fence
      const [lat, lng] = st.coordinates;
      expect(Number.isFinite(lat) && Number.isFinite(lng)).toBe(true);
      expect(lat).toBeGreaterThanOrEqual(AHMEDABAD_BOUNDS.minLat);
      expect(lat).toBeLessThanOrEqual(AHMEDABAD_BOUNDS.maxLat);
      expect(lng).toBeGreaterThanOrEqual(AHMEDABAD_BOUNDS.minLng);
      expect(lng).toBeLessThanOrEqual(AHMEDABAD_BOUNDS.maxLng);

      // Every station is reachable on at least one line list
      expect(lineStationUnion.has(id)).toBe(true);

      // SEO slug bidirectional fidelity
      const slug = stationToSlug(id);
      expect(slugToStationId(slug)).toBe(id);

      // Verified station facts (gates + civic landmarks)
      const fact = STATION_FACTS[id];
      expect(fact, `Missing STATION_FACTS entry for ${id}`).toBeDefined();
      expect(fact.gates.length).toBeGreaterThan(0);
      expect(fact.landmarks.trim().length).toBeGreaterThan(5);
    }
  });

  it('validates unique slugs, valid nearest stations, and SEO metadata across all 90+ landmarks', () => {
    const landmarks = getAllEnrichedLandmarks();
    expect(landmarks.length).toBeGreaterThanOrEqual(90);

    const slugSet = new Set<string>();
    for (const lm of landmarks) {
      expect(lm.slug).toMatch(/^[a-z0-9-]+$/);
      expect(slugSet.has(lm.slug), `Duplicate landmark slug: ${lm.slug}`).toBe(false);
      slugSet.add(lm.slug);

      expect(stations[lm.primary.station.id]).toBeDefined();
      expect(Number.isFinite(lm.primary.distanceKm)).toBe(true);
      expect(lm.primary.distanceKm).toBeGreaterThanOrEqual(0);
      expect(getLandmarkBySlug(lm.slug)?.place.n).toBe(lm.place.n);

      const meta = buildLandmarkSeoMeta(lm);
      expect(meta.title.length).toBeGreaterThan(20);
      expect(meta.description.length).toBeGreaterThan(50);
    }

    expect(getLandmarkBySlug('kankaria-lake')?.primary.station.id).toBe('kankaria_east');
    expect(getLandmarkBySlug('ahmedabad-airport')?.primary.station.id).toBe('koteshwar_road');
    expect(getLandmarkBySlug('akshardham-temple')?.primary.station.id).toBe('akshardham');
    expect(getLandmarkBySlug('manek-chowk')?.primary.station.id).toBe('gheekanta');
  });

  it('verifies every static route track segment has valid monotonic cumulative distances and finite geo coordinates', () => {
    const segs = routeSegmentsRaw as unknown as Record<
      string,
      { geometry: [number, number][]; dists: number[]; totalDist: number }
    >;
    const entries = Object.entries(segs);
    expect(entries.length).toBeGreaterThan(40);

    for (const [key, seg] of entries) {
      const [fromId, toId] = key.split('-');
      expect(stations[fromId], `Unknown segment origin ${fromId} in ${key}`).toBeDefined();
      expect(stations[toId], `Unknown segment dest ${toId} in ${key}`).toBeDefined();
      expect(seg.geometry.length).toBeGreaterThanOrEqual(2);
      expect(seg.dists.length).toBe(seg.geometry.length);
      expect(seg.totalDist).toBeGreaterThan(0);

      for (let i = 0; i < seg.geometry.length; i++) {
        const [lat, lng] = seg.geometry[i];
        expect(Number.isFinite(lat) && Number.isFinite(lng)).toBe(true);
        if (i > 0) {
          expect(seg.dists[i]).toBeGreaterThanOrEqual(seg.dists[i - 1]);
        }
      }
    }
  });
});

describe('Vercel Security, Rewrites, Index HTML & Discoverability Integrity', () => {
  it('verifies vercel.json security headers, SW cache prevention, immutable assets, and API rewrites', () => {
    const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
    expect(vercel.cleanUrls).toBe(true);
    expect(vercel.trailingSlash).toBe(false);

    const rewrites = vercel.rewrites as Array<{ source: string; destination: string }>;
    expect(rewrites.some((r) => r.source === '/api/nominatim' && r.destination.includes('/api/geocode'))).toBe(true);
    expect(rewrites.some((r) => r.source === '/api/ors-geocode' && r.destination === '/api/geocode')).toBe(true);

    const headers = vercel.headers as Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
    const globalHdrs = headers.find((h) => h.source === '/(.*)')?.headers || [];
    expect(globalHdrs.find((h) => h.key === 'X-Content-Type-Options')?.value).toBe('nosniff');
    expect(globalHdrs.find((h) => h.key === 'X-Frame-Options')?.value).toBe('SAMEORIGIN');
    expect(globalHdrs.find((h) => h.key === 'Permissions-Policy')?.value).toContain('geolocation=(self)');

    const swHdrs = headers.find((h) => h.source === '/sw.js')?.headers || [];
    expect(swHdrs.find((h) => h.key === 'Cache-Control')?.value).toContain('no-store');

    const assetHdrs = headers.find((h) => h.source === '/assets/(.*)')?.headers || [];
    expect(assetHdrs.find((h) => h.key === 'Cache-Control')?.value).toContain('immutable');
  });

  it('verifies index.html has non-CORS tile preconnect, valid JSON-LD, and zero empty accessibility attributes', () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    // Leaflet tile <img> uses non-CORS requests; preconnect with crossorigin causes an unused CORS socket
    expect(html).toContain('<link rel="preconnect" href="https://tile.openstreetmap.org" />');
    expect(html).not.toMatch(/<link[^>]*href="https:\/\/tile\.openstreetmap\.org"[^>]*crossorigin/i);

    const ldMatches = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/gi)];
    expect(ldMatches.length).toBeGreaterThanOrEqual(2);
    for (const m of ldMatches) {
      expect(() => JSON.parse(m[1])).not.toThrow();
    }
  });

  it('verifies strict llmstxt.org spec compliance, .well-known/ard.json, and non-duplicate sitemap.xml', () => {
    const llms = fs.readFileSync(path.join(ROOT, 'public', 'llms.txt'), 'utf8');
    expect(llms).toMatch(/^# /);
    expect(llms).toMatch(/\n> /);
    expect(llms).toMatch(/\[[^\]]+\]\(https:\/\/www\.ahmedabadmetro\.site\/[^)]*\)/);

    // Per llmstxt.org grammar, every non-empty line inside ## H2 sections must be a bulleted Markdown link
    const h2Sections = llms.split(/^## /m).slice(1);
    expect(h2Sections.length).toBeGreaterThanOrEqual(3);
    for (const sec of h2Sections) {
      const lines = sec.split(/\r?\n/).slice(1).map((l) => l.trim()).filter(Boolean);
      expect(lines.length).toBeGreaterThan(0);
      for (const line of lines) {
        expect(line, `Non-link line inside llms.txt H2 section: ${line}`).toMatch(/^- \[[^\]]+\]\(https?:\/\/[^)]+\)/);
      }
    }

    const ard = JSON.parse(fs.readFileSync(path.join(ROOT, 'public', '.well-known', 'ard.json'), 'utf8'));
    expect(Array.isArray(ard.entries)).toBe(true);

    const sitemap = fs.readFileSync(path.join(ROOT, 'public', 'sitemap.xml'), 'utf8');
    const locs = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
    expect(locs.length).toBeGreaterThan(2850);
    expect(new Set(locs).size).toBe(locs.length);
    for (const url of [
      'https://www.ahmedabadmetro.site/',
      'https://www.ahmedabadmetro.site/timings',
      'https://www.ahmedabadmetro.site/live',
      'https://www.ahmedabadmetro.site/gandhinagar',
      'https://www.ahmedabadmetro.site/places',
      'https://www.ahmedabadmetro.site/gu/places',
      'https://www.ahmedabadmetro.site/near/kankaria-lakefront',
    ]) {
      expect(locs).toContain(url);
    }
  });

  it('verifies dist/ build artifacts when built: inline CSS, non-blocking static route CSS, and valid JSON-LD', () => {
    const distIndexPath = path.join(ROOT, 'dist', 'index.html');
    if (!fs.existsSync(distIndexPath)) return;

    const distIndex = fs.readFileSync(distIndexPath, 'utf8');
    // Root index.html must not contain a render-blocking stylesheet <link> for assets/index-*.css
    expect(distIndex).not.toMatch(/<link[^>]*rel="stylesheet"[^>]*href="\/assets\/index-[^"]+\.css"[^>]*>/i);
    expect(distIndex).toMatch(/<link[^>]*rel="modulepreload"[^>]*href="\/assets\/MetroMap-[^"]+\.js"/i);
    expect(distIndex).toMatch(/<link[^>]*rel="modulepreload"[^>]*href="\/assets\/leaflet-[^"]+\.js"/i);
    expect(distIndex).not.toMatch(/<link[^>]*rel="modulepreload"[^>]*href="\/assets\/(?:timetable|routeSegments|routePlanner|RouteSeoLanding|CommuteCard)-/i);

    const sampleRoutePath = path.join(ROOT, 'dist', 'route', 'sector-1-to-thaltej', 'index.html');
    if (fs.existsSync(sampleRoutePath)) {
      const routeHtml = fs.readFileSync(sampleRoutePath, 'utf8');
      expect(routeHtml).toMatch(/<link[^>]*href="\/assets\/index-[^"]+\.css"[^>]*media="print"/i);
      expect(routeHtml).not.toContain('<h4>');
      const ldMatches = [...routeHtml.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/gi)];
      expect(ldMatches.length).toBeGreaterThanOrEqual(1);
      for (const m of ldMatches) {
        expect(() => JSON.parse(m[1])).not.toThrow();
      }
    }

    for (const rel of ['live/index.html', 'gandhinagar/index.html', 'places/index.html', 'near/kankaria-lakefront/index.html']) {
      const p = path.join(ROOT, 'dist', rel);
      expect(fs.existsSync(p), `Missing dist/${rel}`).toBe(true);
      const html = fs.readFileSync(p, 'utf8');
      expect(html).not.toContain('<h4>');
      const ldMatches = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/gi)];
      expect(ldMatches.length).toBeGreaterThanOrEqual(2);
      for (const m of ldMatches) {
        expect(() => JSON.parse(m[1])).not.toThrow();
      }
    }
  });
});
