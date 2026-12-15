import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'fs';
import path from 'path';
import { createHash } from 'crypto';
import { execSync } from 'child_process';
import { stations } from '../../data/metroData';
import { stationToSlug, routeToSlug, METRO_LINES } from '../seoRoutes';
import { getLandmarkBySlug, getLandmarksNearStation, buildLandmarkSeoMeta, getAllEnrichedLandmarks } from '../landmarkUtils';

const PROJECT_ROOT = process.cwd();
const DIST_DIR = path.join(PROJECT_ROOT, 'dist');
const PUBLIC_DIR = path.join(PROJECT_ROOT, 'public');

describe('Pillar 1 SSG & Deep Route Indexing Pipeline Verification', () => {
  beforeAll(() => {
    const hasDistRoute = fs.existsSync(path.join(DIST_DIR, 'route'));
    const hasPublicRoute = fs.existsSync(path.join(PUBLIC_DIR, 'route'));
    if (!hasDistRoute && !hasPublicRoute) {
      execSync('node --experimental-strip-types scripts/generateStaticPages.js', {
        cwd: PROJECT_ROOT,
        stdio: 'ignore',
      });
    }
  });

  // Gate 1: Route & Slug Resolution Engine
  describe('Gate 1: Slug Normalization & Bidirectional Mapping', () => {
    it('should map every station to a clean hyphenated slug without special chars', () => {
      for (const [id, st] of Object.entries(stations)) {
        const slug = stationToSlug(id);
        expect(slug).toBeDefined();
        expect(slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      }
    });
  });

  // Gate 2: Static Page Generator for 54 Stations
  describe('Gate 2: 54 Station Landing Pages', () => {
    it('should have pre-rendered static HTML files for all 54 stations in dist/ and public/', () => {
      let verifiedCount = 0;
      const hasDist = fs.existsSync(DIST_DIR);

      for (const [id, st] of Object.entries(stations)) {
        const slug = stationToSlug(id);
        const distFile = path.join(DIST_DIR, 'station', slug, 'index.html');
        const publicFile = path.join(PUBLIC_DIR, 'station', slug, 'index.html');

        expect(fs.existsSync(publicFile), `public file missing for station: ${slug}`).toBe(true);
        if (hasDist) {
          expect(fs.existsSync(distFile), `dist file missing for station: ${slug}`).toBe(true);
        }

        const targetFile = hasDist && fs.existsSync(distFile) ? distFile : publicFile;
        const html = fs.readFileSync(targetFile, 'utf8');
        expect(html.length).toBeGreaterThan(2000);
        expect(html).toContain(`<title>${st.name} Metro Station`);
        expect(html).toContain(`https://www.ahmedabadmetro.site/station/${slug}`);
        expect(html).toContain('TransitStop');
        expect(html).toContain('FAQPage');
        expect(html).toContain('BreadcrumbList');
        expect(html).toContain('Entry / Exit Gates');
        expect(html).toContain(`hreflang="gu-IN" href="https://www.ahmedabadmetro.site/gu/station/${slug}"`);
        expect(html).toContain(`hreflang="hi-IN" href="https://www.ahmedabadmetro.site/hi/station/${slug}"`);
        const fontOccurrences = (html.match(/fonts\.googleapis\.com\/css2/g) || []).length;
        expect(fontOccurrences).toBeLessThanOrEqual(1);
        expect(html).not.toContain('// TODO');
        expect(html).not.toContain('/* rest of code');

        verifiedCount++;
      }
      expect(verifiedCount).toBe(54);
      const srsHtml = fs.readFileSync(
        path.join(PUBLIC_DIR, 'station', 'sabarmati-railway-station', 'index.html'),
        'utf8'
      );
      expect(srsHtml).toContain('Sabarmati Railway Station Metro Station');
      expect(srsHtml).toContain('https://www.ahmedabadmetro.site/station/sabarmati-railway-station');
    });
  });

  // Gate 3: Static Page Generator for Commuter Routes
  describe('Gate 3: Commuter Route Landing Pages (High-Intent SEO)', () => {
    it('should have pre-rendered static HTML files for 70+ commuter routes in dist/ or public/', () => {
      const hasDistRoute = fs.existsSync(path.join(DIST_DIR, 'route'));
      const routeDir = hasDistRoute ? path.join(DIST_DIR, 'route') : path.join(PUBLIC_DIR, 'route');
      expect(fs.existsSync(routeDir)).toBe(true);

      const generatedRoutes = fs.readdirSync(routeDir, { withFileTypes: true })
        .filter(d => d.isDirectory())
        .map(d => d.name);

      expect(generatedRoutes.length).toBeGreaterThanOrEqual(70);

      // Verify sample high-volume commuter routes including Gandhinagar <-> Ahmedabad
      const sampleRoutes = [
        'thaltej-to-vastral-gam',
        'kalupur-to-motera-stadium',
        'thaltej-to-kalupur',
        'kalupur-to-gift-city',
        'gnlu-to-gift-city',
        'old-high-court-to-motera-stadium',
        'apmc-to-motera-stadium',
        'paldi-to-sabarmati-railway-station',
        'sector-1-to-thaltej',
        'sector-16-to-thaltej',
        'sector-24-to-tapovan-circle',
        'jivraj-park-to-infocity',
        'doordarshan-kendra-to-sp-stadium',
        'randesan-to-kalupur',
        'vishwakarma-college-to-randesan',
        'thaltej-to-rabari-colony',
        'tapovan-circle-to-kalupur',
        'akshardham-to-tapovan-circle',
        'vadaj-to-apparel-park',
        'sp-stadium-to-kalupur',
      ];

      for (const routeSlug of sampleRoutes) {
        expect(generatedRoutes).toContain(routeSlug);
        const routeFile = path.join(routeDir, routeSlug, 'index.html');
        expect(fs.existsSync(routeFile)).toBe(true);

        const html = fs.readFileSync(routeFile, 'utf8');
        expect(html.length).toBeGreaterThan(2000);
        expect(html).toContain('TrainTrip');
        expect(html).toContain('WebPage');
        expect(html).toContain('data-speakable="true"');
        expect(html).toContain('FAQPage');
        expect(html).toContain(`https://www.ahmedabadmetro.site/route/${routeSlug}`);
        expect(html).toContain('Paper Token Fare');
        expect(html).toContain('Smart Card Fare');

        // Verify query-matched non-truncated title format
        expect(html).toMatch(/<title>.* to .* Metro Time(?:, Fare & Route| & Fare) \| AhmMetro<\/title>/);

        // Verify stop-by-stop station timeline and related internal route links
        expect(html).toContain('timeline-dot');
        expect(html).toContain('timeline-content');
        expect(html).toContain('Related &amp; Popular Metro Routes');
      }
    });
  });

  // Gate 4: Metro Lines and Guide Pages
  describe('Gate 4: Metro Lines & High-Intent Search Guides', () => {
    it('should have pre-rendered static HTML for all 4 metro lines', () => {
      const hasDist = fs.existsSync(DIST_DIR);
      const lineKeys = ['blue-line', 'red-line', 'yellow-line', 'purple-line'];

      for (const lineSlug of lineKeys) {
        const lineDistFile = path.join(DIST_DIR, 'line', lineSlug, 'index.html');
        const linePublicFile = path.join(PUBLIC_DIR, 'line', lineSlug, 'index.html');

        expect(fs.existsSync(linePublicFile), `public file missing for line: ${lineSlug}`).toBe(true);
        if (hasDist) {
          expect(fs.existsSync(lineDistFile), `dist file missing for line: ${lineSlug}`).toBe(true);
        }

        const targetFile = hasDist && fs.existsSync(lineDistFile) ? lineDistFile : linePublicFile;
        const html = fs.readFileSync(targetFile, 'utf8');
        expect(html.length).toBeGreaterThan(2000);
        expect(html).toContain('TransitLine');
        expect(html).toContain(`https://www.ahmedabadmetro.site/line/${lineSlug}`);
      }
    });

    it('should have pre-rendered static HTML for high-intent queries: map, stations, routes, airport, parking, interchange, fare, timings', () => {
      const hasDist = fs.existsSync(DIST_DIR);
      const guidePages = [
        { path: 'map', titleKeyword: 'Ahmedabad Metro Map', canonical: '/map' },
        { path: 'stations', titleKeyword: 'Ahmedabad Metro Stations', canonical: '/stations' },
        { path: 'routes', titleKeyword: 'Ahmedabad Metro Route Planner', canonical: '/routes' },
        { path: 'airport', titleKeyword: 'Ahmedabad Metro to Airport', canonical: '/airport' },
        { path: 'parking', titleKeyword: 'Ahmedabad Metro Parking', canonical: '/parking' },
        { path: 'interchange', titleKeyword: 'Ahmedabad Metro Interchange', canonical: '/interchange' },
        { path: 'fare', titleKeyword: 'Ahmedabad Metro Fare', canonical: '/fare' },
        { path: 'fare-chart', titleKeyword: 'Ahmedabad Metro Fare', canonical: '/fare-chart' },
        { path: 'timings', titleKeyword: 'Ahmedabad Metro Timings', canonical: '/timings' },
        { path: 'stadium', titleKeyword: 'Narendra Modi Stadium', canonical: '/stadium' },
        { path: 'gift-city', titleKeyword: 'GIFT City', canonical: '/gift-city' },
        { path: 'live', titleKeyword: 'Ahmedabad Metro Live Tracking', canonical: '/live' },
        { path: 'gandhinagar', titleKeyword: 'Ahmedabad to Gandhinagar Metro', canonical: '/gandhinagar' },
      ];

      for (const page of guidePages) {
        const distFile = path.join(DIST_DIR, page.path, 'index.html');
        const publicFile = path.join(PUBLIC_DIR, page.path, 'index.html');

        expect(fs.existsSync(publicFile), `public file missing for: ${page.path}`).toBe(true);
        if (hasDist) {
          expect(fs.existsSync(distFile), `dist file missing for: ${page.path}`).toBe(true);
        }

        const targetFile = hasDist && fs.existsSync(distFile) ? distFile : publicFile;
        const html = fs.readFileSync(targetFile, 'utf8');
        expect(html.length).toBeGreaterThan(2000);
        expect(html).toContain(page.titleKeyword);
        expect(html).toContain(`https://www.ahmedabadmetro.site${page.canonical}`);
      }
      // Verify localized Gujarati and Hindi SSG pages in dist/
      if (hasDist) {
        const localizedChecks = [
          { rel: 'gu/station/kalupur/index.html', lang: 'gu', canonical: '/gu/station/kalupur' },
          { rel: 'hi/station/kalupur/index.html', lang: 'hi', canonical: '/hi/station/kalupur' },
          { rel: 'gu/stadium/index.html', lang: 'gu', canonical: '/gu/stadium' },
          { rel: 'hi/gift-city/index.html', lang: 'hi', canonical: '/hi/gift-city' },
          { rel: 'gu/line/yellow-line/index.html', lang: 'gu', canonical: '/gu/line/yellow-line' },
          { rel: 'hi/route/kalupur-to-motera-stadium/index.html', lang: 'hi', canonical: '/hi/route/kalupur-to-motera-stadium' },
          { rel: 'gu/live/index.html', lang: 'gu', canonical: '/gu/live' },
          { rel: 'hi/gandhinagar/index.html', lang: 'hi', canonical: '/hi/gandhinagar' },
        ];
        for (const item of localizedChecks) {
          const p = path.join(DIST_DIR, item.rel);
          expect(fs.existsSync(p), `localized dist file missing: ${item.rel}`).toBe(true);
          const content = fs.readFileSync(p, 'utf8');
          expect(content).toContain(`<html lang="${item.lang}">`);
          expect(content).toContain(`https://www.ahmedabadmetro.site${item.canonical}`);
          expect(content).toContain('hreflang="en-IN"');
          expect(content).toContain('hreflang="gu-IN"');
          expect(content).toContain('hreflang="hi-IN"');
        }
      }
    });
  });

  // Gate 6: XML Sitemap & Robots
  describe('Gate 6: XML Sitemap Clean Canonical URL Audit', () => {
    it('should contain clean canonical URLs for stations, routes, lines, and all high-intent guides', () => {
      const sitemapPath = path.join(PUBLIC_DIR, 'sitemap.xml');
      expect(fs.existsSync(sitemapPath)).toBe(true);

      const sitemapXml = fs.readFileSync(sitemapPath, 'utf8');
      expect(sitemapXml).toContain('<loc>https://www.ahmedabadmetro.site/station/kalupur</loc>');
      expect(sitemapXml).toContain('<loc>https://www.ahmedabadmetro.site/station/motera-stadium</loc>');
      expect(sitemapXml).toContain('<loc>https://www.ahmedabadmetro.site/route/kalupur-to-motera-stadium</loc>');
      expect(sitemapXml).toContain('<loc>https://www.ahmedabadmetro.site/route/sector-1-to-thaltej</loc>');
      expect(sitemapXml).toContain('<loc>https://www.ahmedabadmetro.site/route/sector-16-to-thaltej</loc>');
      expect(sitemapXml).toContain('<loc>https://www.ahmedabadmetro.site/gu/route/sector-16-to-thaltej</loc>');
      expect(sitemapXml).toContain('<loc>https://www.ahmedabadmetro.site/route/jivraj-park-to-infocity</loc>');
      expect(sitemapXml).toContain('<loc>https://www.ahmedabadmetro.site/gu/route/sector-1-to-thaltej</loc>');
      expect(sitemapXml).toContain('<loc>https://www.ahmedabadmetro.site/hi/route/sector-1-to-thaltej</loc>');
      expect(sitemapXml).toContain('<loc>https://www.ahmedabadmetro.site/line/blue-line</loc>');
      expect(sitemapXml).toContain('<loc>https://www.ahmedabadmetro.site/line/yellow-line</loc>');
      expect(sitemapXml).toContain('<loc>https://www.ahmedabadmetro.site/map</loc>');
      expect(sitemapXml).toContain('<loc>https://www.ahmedabadmetro.site/stations</loc>');
      expect(sitemapXml).toContain('<loc>https://www.ahmedabadmetro.site/routes</loc>');
      expect(sitemapXml).toContain('<loc>https://www.ahmedabadmetro.site/fare</loc>');
      expect(sitemapXml).toContain('<loc>https://www.ahmedabadmetro.site/fare-chart</loc>');
      expect(sitemapXml).toContain('<loc>https://www.ahmedabadmetro.site/timings</loc>');
      expect(sitemapXml).toContain('<loc>https://www.ahmedabadmetro.site/airport</loc>');
      expect(sitemapXml).toContain('<loc>https://www.ahmedabadmetro.site/parking</loc>');
      expect(sitemapXml).toContain('<loc>https://www.ahmedabadmetro.site/interchange</loc>');
      expect(sitemapXml).toContain('<loc>https://www.ahmedabadmetro.site/stadium</loc>');
      expect(sitemapXml).toContain('<loc>https://www.ahmedabadmetro.site/gift-city</loc>');
      expect(sitemapXml).toContain('<loc>https://www.ahmedabadmetro.site/live</loc>');
      expect(sitemapXml).toContain('<loc>https://www.ahmedabadmetro.site/gandhinagar</loc>');
      expect(sitemapXml).toContain('<loc>https://www.ahmedabadmetro.site/gu/station/kalupur</loc>');
      expect(sitemapXml).toContain('<loc>https://www.ahmedabadmetro.site/hi/station/kalupur</loc>');
      expect(sitemapXml).toContain('<loc>https://www.ahmedabadmetro.site/gu/stadium</loc>');
      expect(sitemapXml).toContain('<loc>https://www.ahmedabadmetro.site/hi/gift-city</loc>');

      // Verify no legacy query parameter canonicals in sitemap
      expect(sitemapXml).not.toContain('<loc>https://www.ahmedabadmetro.site/?station=');
      expect(sitemapXml).not.toContain('<loc>https://www.ahmedabadmetro.site/?from=');
    });

    it('should allow crawling of all pages in robots.txt', () => {
      const robotsPath = path.join(PUBLIC_DIR, 'robots.txt');
      expect(fs.existsSync(robotsPath)).toBe(true);

      const robotsTxt = fs.readFileSync(robotsPath, 'utf8');
      expect(robotsTxt).toContain('User-agent: Googlebot');
      expect(robotsTxt).toContain('User-agent: GPTBot');
      expect(robotsTxt).toContain('User-agent: PerplexityBot');
      expect(robotsTxt).toContain('Sitemap: https://www.ahmedabadmetro.site/sitemap.xml');
    });

    it('should serve valid llms.txt Markdown links, valid ARD manifest, and parity-accurate /timings content', () => {
      const llmsPath = path.join(PUBLIC_DIR, 'llms.txt');
      expect(fs.existsSync(llmsPath)).toBe(true);
      const llmsTxt = fs.readFileSync(llmsPath, 'utf8');
      expect(llmsTxt).toMatch(/^# AhmMetro/m);
      const mdLinks = llmsTxt.match(/\[[^\]]+\]\(https:\/\/[^)]+\)/g) || [];
      expect(mdLinks.length).toBeGreaterThanOrEqual(10);
      expect(llmsTxt).toContain('https://www.ahmedabadmetro.site/live');
      expect(llmsTxt).toContain('https://www.ahmedabadmetro.site/gandhinagar');

      const ardPath = path.join(PUBLIC_DIR, '.well-known', 'ard.json');
      expect(fs.existsSync(ardPath)).toBe(true);
      const ard = JSON.parse(fs.readFileSync(ardPath, 'utf8'));
      expect(Array.isArray(ard.entries)).toBe(true);
      expect(ard.entries.length).toBeGreaterThanOrEqual(3);

      // Verify index.html inline theme script hash matches vercel.json CSP script-src
      const rootHtml = fs.readFileSync(path.join(PROJECT_ROOT, 'index.html'), 'utf8');
      const themeMatch = rootHtml.match(/<script>(try\{var savedTheme=[\s\S]*?)<\/script>/);
      expect(themeMatch).toBeTruthy();
      const themeHash = createHash('sha256').update(themeMatch![1], 'utf8').digest('base64');
      const vercelCfg = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, 'vercel.json'), 'utf8'));
      const rootHeader = (vercelCfg.headers || []).find((h: { source: string }) => h.source === '/(.*)');
      const cspHeader = (rootHeader?.headers || []).find((h: { key: string; value: string }) => h.key === 'Content-Security-Policy')?.value || '';
      expect(cspHeader).toContain(`'sha256-${themeHash}'`);

      // Exercise landmarkUtils resolution, near-station ranking, and SEO meta formatting
      expect(getLandmarkBySlug('')).toBeNull();
      expect(getLandmarkBySlug('does-not-exist-xyz')).toBeNull();
      const kankaria = getLandmarkBySlug('kankaria-lakefront/');
      expect(kankaria).not.toBeNull();
      if (kankaria) {
        const meta = buildLandmarkSeoMeta(kankaria);
        expect(meta.title.length).toBeGreaterThan(10);
        expect(meta.description).toContain('Nearest metro station to');
      }
      const nearKalupur = getLandmarksNearStation('kalupur', 5);
      expect(nearKalupur.length).toBeGreaterThan(0);
      const autoLandmark = getAllEnrichedLandmarks().find((l) => l.primary.lastMileMode !== 'walk' || l.place.n.length > 35);
      if (autoLandmark) {
        expect(buildLandmarkSeoMeta(autoLandmark).h1).toContain('Nearest Metro Station');
      }

      const timingsPath = path.join(DIST_DIR, 'timings', 'index.html');
      if (fs.existsSync(timingsPath)) {
        const timingsHtml = fs.readFileSync(timingsPath, 'utf8');
        expect(timingsHtml).not.toContain('07:33 AM');
        expect(timingsHtml).toContain('06:56 AM');
        expect(timingsHtml).toContain('06:41 AM');
      }
    });
  });
});
