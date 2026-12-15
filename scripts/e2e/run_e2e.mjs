import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import process from 'node:process';

const require = createRequire(import.meta.url);
const { chromium } = require('@playwright/test');

const PORT = 4179;
const HOST = '127.0.0.1';
const BASE_URL = `http://${HOST}:${PORT}`;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForServer(url, timeoutMs = 20000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Server not ready yet
    }
    await sleep(250);
  }
  throw new Error(`Preview server at ${url} did not become ready within ${timeoutMs}ms`);
}

async function launchBrowser() {
  const args = ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'];
  try {
    return await chromium.launch({ headless: true, args });
  } catch (err) {
    // Fallback for Windows machines with Edge installed instead of downloaded Playwright Chromium
    if (process.platform === 'win32') {
      return await chromium.launch({ headless: true, channel: 'msedge', args });
    }
    throw err;
  }
}

function attachStrictListeners(page, label, errors, options = {}) {
  const ignoreHttpPatterns = options.ignoreHttpPatterns ?? [];
  const allowConsolePatterns = options.allowConsolePatterns ?? [];
  page.on('pageerror', (err) => {
    errors.push(`[${label}] Uncaught pageerror: ${err.message}`);
  });
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    const locUrl = msg.location?.()?.url || '';
    if (text.includes('_vercel/insights') || locUrl.includes('_vercel/insights')) return;
    if (ignoreHttpPatterns.some((re) => re.test(text) || re.test(locUrl))) return;
    if (allowConsolePatterns.some((re) => re.test(text))) return;
    errors.push(`[${label}] console.error (${locUrl || 'page'}): ${text}`);
  });
  page.on('response', (res) => {
    const status = res.status();
    const url = res.url();
    if (status < 400) return;
    if (url.includes('_vercel/insights')) return;
    if (ignoreHttpPatterns.some((re) => re.test(url))) return;
    errors.push(`[${label}] Unexpected HTTP ${status} for ${url}`);
  });
}

function assert(cond, message, errors) {
  if (!cond) {
    errors.push(`ASSERTION FAILED: ${message}`);
    console.error(`  ❌ ${message}`);
  } else {
    console.log(`  ✅ ${message}`);
  }
}

async function checkNoHorizontalOverflow(page, label, errors) {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  assert(
    overflow.scrollWidth <= overflow.innerWidth + 1,
    `${label}: zero horizontal overflow (${overflow.scrollWidth} <= ${overflow.innerWidth})`,
    errors
  );
}

async function run() {
  console.log(`\n🚀 Starting production preview server on ${BASE_URL} ...`);
  const preview =
    process.platform === 'win32'
      ? spawn('cmd.exe', ['/c', 'npx', 'vite', 'preview', '--host', HOST, '--port', String(PORT), '--strictPort'], {
          cwd: process.cwd(),
          stdio: 'ignore',
          detached: false,
        })
      : spawn('npx', ['vite', 'preview', '--host', HOST, '--port', String(PORT), '--strictPort'], {
          cwd: process.cwd(),
          stdio: 'ignore',
          detached: true,
        });

  const errors = [];
  let browser;

  try {
    await waitForServer(`${BASE_URL}/`);
    browser = await launchBrowser();

    // =========================================================================
    // SUITE A: First-Visit Welcome Persistence & SearchBar Race Protection
    // =========================================================================
    console.log('\n[Suite A] Welcome Overlay Persistence + SearchBar Abort Race');
    const mobileCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
    });
    const pageA = await mobileCtx.newPage();
    attachStrictListeners(pageA, 'SuiteA', errors, {
      ignoreHttpPatterns: [/tile\.openstreetmap\./, /openstreetmap\.fr/, /\/api\/nominatim/, /\/api\/geocode/],
    });

    await pageA.route('**/api/geocode*', async (route) => {
      await sleep(1800);
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ features: [] }),
      });
    });

    // Mock /api/nominatim with intentional out-of-order latency so delayed query #1 settles after query #2
    await pageA.route('**/api/nominatim*', async (route) => {
      const reqUrl = route.request().url();
      if (reqUrl.includes('RacedOldQuery')) {
        await sleep(300);
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify([{ display_name: 'Stale Old Place, Ahmedabad', lat: '23.01', lon: '72.55' }]),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([{ display_name: 'Sabarmati Ashram, Ahmedabad', lat: '23.0605', lon: '72.5802' }]),
      });
    });

    await pageA.goto(`${BASE_URL}/`, { waitUntil: 'domcontentloaded' });
    await pageA.waitForSelector('#welcome-title', { timeout: 12000 });
    assert(await pageA.locator('#welcome-title').isVisible(), 'WelcomeOverlay renders on clean first visit', errors);
    await pageA.locator('button:has-text("Let\'s Go!")').click();
    await sleep(300);
    assert(!(await pageA.locator('#welcome-title').isVisible().catch(() => false)), 'WelcomeOverlay dismisses on click', errors);

    // Reload: WelcomeOverlay must stay suppressed via localStorage
    await pageA.reload({ waitUntil: 'domcontentloaded' });
    await pageA.waitForSelector('.station-marker-container', { timeout: 12000 });
    assert(!(await pageA.locator('#welcome-title').isVisible().catch(() => false)), 'WelcomeOverlay stays suppressed after reload', errors);
    await checkNoHorizontalOverflow(pageA, 'Mobile Home', errors);

    // SearchBar race test + Station selection
    const searchInput = pageA.locator('[role="combobox"]').first();
    await searchInput.fill('RacedOldQuery');
    await sleep(40);
    await searchInput.fill('Kalupur');
    await sleep(450);
    const kalupurResult = pageA.locator('[role="option"]:has-text("Kalupur")').first();
    assert(await kalupurResult.isVisible(), 'SearchBar shows Kalupur result after aborting earlier raced query', errors);
    await kalupurResult.click();
    await sleep(400);
    assert(await pageA.locator('text=/Upcoming Metros|પેસેન્જર|आने वाली/i').first().isVisible(), 'BottomPanel displays upcoming metros on station selection', errors);

    // Spinner regression & category search test:
    // 1) Selecting Atal Pedestrian Bridge opens card with zero spinner left behind
    await searchInput.click();
    await searchInput.fill('Atal Pedestrian');
    await sleep(320);
    const atalResult = pageA.locator('[role="option"]:has-text("Atal Pedestrian Bridge")').first();
    assert(await atalResult.isVisible(), 'SearchBar resolves Atal Pedestrian Bridge instantaneously', errors);
    await atalResult.click();
    await sleep(150);
    const stuckSpinners = await pageA.locator('[role="combobox"]').locator('..').locator('.animate-spin').count();
    assert(stuckSpinners === 0, `SearchBar stops loading spinner immediately after selecting result (spinners=${stuckSpinners})`, errors);
    const clearBtn = pageA.locator('[role="combobox"]').locator('..').locator('button');
    assert(await clearBtn.isVisible(), 'Clear (X) button remains available after selecting a place', errors);

    // 2) While an unlisted online query keeps /api/geocode pending, Clear (X) must still be visible and clicking it must stop the spinner
    await clearBtn.click();
    await sleep(100);
    await searchInput.fill('SlowUnlistedCoffeeShop99');
    await sleep(320); // Debounce fires, /api/geocode is now pending for 1800ms
    assert(await clearBtn.isVisible(), 'Clear (X) button stays visible even while remote geocode is loading', errors);
    await clearBtn.click();
    await sleep(120);
    const spinnersAfterClear = await pageA.locator('[role="combobox"]').locator('..').locator('.animate-spin').count();
    assert(spinnersAfterClear === 0, `Clicking Clear (X) during pending search cancels spinner immediately (${spinnersAfterClear})`, errors);

    // 3) Quick-category search via chip or typing "cafe" returns rich local cafes
    await searchInput.fill('cafe');
    await sleep(350);
    const cafeOptionsCount = await pageA.locator('[role="option"]').count();
    assert(cafeOptionsCount >= 4, `Searching "cafe" returns multiple cafe results (${cafeOptionsCount})`, errors);

    // 4) Typo / mispronunciation tolerance ("ellis brudge" -> Ellis Bridge) with instant local resolution
    await clearBtn.click();
    await sleep(80);
    assert(!(await pageA.locator('text=/Explore Nearby/i').isVisible().catch(() => false)), 'SearchBar hides Explore Nearby category segmentation when empty', errors);
    await searchInput.fill('ellis brudge');
    await sleep(140);
    const ellisFuzzy = pageA.locator('[role="option"]:has-text("Ellis Bridge")').first();
    assert(await ellisFuzzy.isVisible(), 'SearchBar resolves misspelled "ellis brudge" to Ellis Bridge instantaneously', errors);

    // 5) Residential societies / apartments / flats resolve from offline localPlaces database
    await clearBtn.click();
    await sleep(60);
    await searchInput.fill('Orchid Elegance');
    await sleep(140);
    const orchidRes = pageA.locator('[role="option"]:has-text("Orchid Elegance")').first();
    assert(await orchidRes.isVisible(), 'SearchBar resolves residential apartment complex "Orchid Elegance" from offline index', errors);

    // 6) Gandhinagar & Ahmedabad-Gandhinagar corridor hubs & flats resolve instantaneously
    await clearBtn.click();
    await sleep(60);
    await searchInput.fill('Swagat Rainforest');
    await sleep(140);
    const gndFlat = pageA.locator('[role="option"]:has-text("Swagat Rainforest")').first();
    assert(await gndFlat.isVisible(), 'SearchBar resolves Gandhinagar residential society "Swagat Rainforest" offline', errors);
    await mobileCtx.close();

    // =========================================================================
    // SUITE B: Daytime Live Trains, 54 Station Markers, Vector Layers & Tile Fallback
    // =========================================================================
    console.log('\n[Suite B] Daytime Live Trains, 107+ Vector Paths & OSM Tile Fallback');
    const daytimeCtx = await browser.newContext({ viewport: { width: 412, height: 915 } });
    const pageB = await daytimeCtx.newPage();
    let fallbackTileHit = false;
    attachStrictListeners(pageB, 'SuiteB', errors, {
      ignoreHttpPatterns: [/tile\.openstreetmap\.org/, /openstreetmap\.fr/, /status of 503/],
    });

    await pageB.route('https://tile.openstreetmap.org/**', async (route) => {
      await route.fulfill({ status: 503, contentType: 'text/plain', body: 'Mocked OSM outage' });
    });
    await pageB.route('https://a.tile.openstreetmap.fr/hot/**', async (route) => {
      fallbackTileHit = true;
      await route.fulfill({
        status: 200,
        contentType: 'image/png',
        body: Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
          'base64'
        ),
      });
    });

    await pageB.clock.install({ time: new Date('2026-12-11T09:15:00+05:30') });
    await pageB.addInitScript(() => {
      localStorage.setItem('hasSeenWelcome', 'true');
      localStorage.setItem('ahm_outage_apology_dismissed_nov2026', 'true');
    });

    await pageB.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
    await pageB.clock.runFor(600);
    await pageB.waitForSelector('.station-marker-container', { timeout: 12000 });
    await pageB.waitForSelector('.train-marker-icon[aria-label]', { timeout: 12000 });

    const domStats = await pageB.evaluate(() => ({
      mainCount: document.querySelectorAll('main').length,
      stationCount: document.querySelectorAll('.station-marker-container').length,
      namedStations: Array.from(document.querySelectorAll('.station-marker-container')).filter(
        (el) => Boolean(el.getAttribute('aria-label')?.trim())
      ).length,
      vectorLayers: document.querySelectorAll('path.leaflet-interactive').length,
      trainCount: document.querySelectorAll('.train-marker-icon').length,
    }));

    assert(domStats.mainCount === 1, 'Exactly one <main> landmark present', errors);
    assert(domStats.stationCount === 54 && domStats.namedStations === 54, `All 54 stations mounted with aria-label (${domStats.namedStations}/54)`, errors);
    assert(domStats.vectorLayers >= 100, `Leaflet SVG vector route paths intact (${domStats.vectorLayers})`, errors);
    assert(domStats.trainCount >= 10, `Daytime active live trains rendered (${domStats.trainCount})`, errors);
    assert(fallbackTileHit, 'OSM 503 failed tiles switched cleanly to HOT provider fallback', errors);

    // Click active train -> popup -> View Metro Details -> Escape closes cleanly
    await pageB.evaluate(() => {
      const train = document.querySelector('.train-marker-icon');
      if (train) train.click();
    });
    await pageB.clock.runFor(400);
    const trainPopupVisible = await pageB.locator('[role="dialog"][aria-labelledby="train-popup-title"]').isVisible().catch(() => false);
    assert(trainPopupVisible, 'Live train popup opens cleanly on click', errors);
    await pageB.locator('button:has-text("View Metro Details")').click();
    await pageB.clock.runFor(400);
    assert((await pageB.locator('[role="dialog"]').count()) >= 2, 'Train schedule details modal opens cleanly', errors);
    await pageB.keyboard.press('Escape');
    await pageB.clock.runFor(300);
    if ((await pageB.locator('[role="dialog"]').count()) > 0) {
      await pageB.keyboard.press('Escape');
      await pageB.clock.runFor(300);
    }
    assert((await pageB.locator('[role="dialog"]').count()) === 0, 'Escape dismisses active train modals cleanly', errors);
    await daytimeCtx.close();

    // =========================================================================
    // SUITE C: Route Planner (Direct, Interchange, 2-Transfer, Swap, No Re-Swipe)
    // =========================================================================
    console.log('\n[Suite C] Route Planner Journeys, Swap & Single Auto-Scroll');
    const plannerCtx = await browser.newContext({ viewport: { width: 412, height: 915 } });
    const pageC = await plannerCtx.newPage();
    attachStrictListeners(pageC, 'SuiteC', errors, {
      ignoreHttpPatterns: [/tile\.openstreetmap\./, /openstreetmap\.fr/],
    });
    await pageC.clock.install({ time: new Date('2026-12-11T09:15:00+05:30') });
    await pageC.addInitScript(() => {
      localStorage.setItem('hasSeenWelcome', 'true');
      localStorage.setItem('ahm_outage_apology_dismissed_nov2026', 'true');
      window.__scrollCount = 0;
      const origScrollIntoView = Element.prototype.scrollIntoView;
      Element.prototype.scrollIntoView = function (...args) {
        window.__scrollCount += 1;
        return origScrollIntoView.apply(this, args);
      };
    });

    await pageC.goto(`${BASE_URL}/routes`, { waitUntil: 'networkidle' });
    await pageC.clock.runFor(500);
    await pageC.waitForSelector('text=Plan Your Journey', { timeout: 12000 });

    const originInput = pageC.locator('.glass-panel input[type="text"]').nth(0);
    const destInput = pageC.locator('.glass-panel input[type="text"]').nth(1);

    // 2-Transfer Sector-1 -> Thaltej route
    await originInput.click();
    await originInput.fill('Sector-1');
    await pageC.clock.runFor(250);
    await pageC.locator('.glass-panel .z-10 button:has(span:text-is("Sector-1"))').first().click();

    await destInput.click();
    await destInput.fill('Thaltej');
    await pageC.clock.runFor(250);
    await pageC.locator('.glass-panel .z-10 button:has(span:text-is("Thaltej"))').first().click();
    await pageC.clock.runFor(600);

    assert(await pageC.locator('text=/₹\\d+/').first().isVisible(), 'Route card calculated Sector-1 -> Thaltej with fare', errors);

    // Check that clicking another departure chip does NOT replay scrollIntoView animation repeatedly
    const initialScrolls = await pageC.evaluate(() => window.__scrollCount);
    const chipButtons = pageC.locator('.scrollbar-hide button');
    const chipCount = await chipButtons.count();
    assert(chipCount >= 3, `Multiple departure chips rendered (${chipCount})`, errors);
    if (chipCount >= 3) {
      await chipButtons.nth(2).click();
      await pageC.clock.runFor(400);
      await chipButtons.nth(1).click();
      await pageC.clock.runFor(400);
    }
    const postChipScrolls = await pageC.evaluate(() => window.__scrollCount);
    assert(postChipScrolls === initialScrolls, `Selecting different departure times does not re-trigger scrollIntoView (${initialScrolls} === ${postChipScrolls})`, errors);

    // Swap origin and destination
    await pageC.locator('button[aria-label="Swap origin and destination"]').click();
    await pageC.clock.runFor(500);
    const swappedOrigin = await originInput.inputValue();
    const swappedDest = await destInput.inputValue();
    assert(swappedOrigin.includes('Thaltej') && swappedDest.includes('Sector-1'), `Swap reversed route cleanly (${swappedOrigin} -> ${swappedDest})`, errors);

    // Plan route to newly operational Sabarmati Railway Station
    await originInput.click();
    await originInput.fill('Paldi');
    await pageC.clock.runFor(250);
    await pageC.locator('.glass-panel .z-10 button:has(span:text-is("Paldi"))').first().click();

    await destInput.click();
    await destInput.fill('Sabarmati Railway');
    await pageC.clock.runFor(250);
    await pageC.locator('.glass-panel .z-10 button:has(span:text-is("Sabarmati Railway Station"))').first().click();
    await pageC.clock.runFor(600);
    assert(await pageC.locator('text=/₹15/').first().isVisible(), 'Route planner resolves Paldi -> Sabarmati Railway Station with ₹15 fare', errors);
    await plannerCtx.close();

    // =========================================================================
    // SUITE D: Friend Journey Viewer & Coordinate Your Ride
    // =========================================================================
    console.log('\n[Suite D] Friend Journey Sharing & Coordination Flow');
    const friendCtx = await browser.newContext({
      viewport: { width: 412, height: 915 },
      geolocation: { latitude: 23.0225, longitude: 72.5714 },
      permissions: ['geolocation'],
    });
    const pageD = await friendCtx.newPage();
    attachStrictListeners(pageD, 'SuiteD', errors, {
      ignoreHttpPatterns: [/tile\.openstreetmap\./, /openstreetmap\.fr/, /\/api\/walking-route/],
    });
    await pageD.clock.install({ time: new Date('2026-12-11T09:08:00+05:30') });

    await pageD.goto(`${BASE_URL}/?orig=kalupur&dest=paldi&depMins=540`, { waitUntil: 'networkidle' });
    await pageD.clock.runFor(900);

    assert(!(await pageD.locator('#welcome-title').isVisible().catch(() => false)), 'WelcomeOverlay suppressed on shared friend URL', errors);
    const coordToggle = pageD.locator('button[aria-expanded="false"]:has-text("Coordinate & Travel Together")');
    assert(await coordToggle.isVisible(), 'Coordinate panel starts collapsed (low-noise default)', errors);
    await coordToggle.click();
    await pageD.clock.runFor(400);
    assert(await pageD.locator('input[placeholder*="boarding" i]').isVisible(), 'Coordinate boarding input appears when expanded', errors);
    await pageD.locator('button:has-text("Open Coordinated Route on Map")').click();
    await pageD.waitForSelector('#route-planner-title', { timeout: 10000 });
    const coordPlannerHeading = await pageD.locator('#route-planner-title').textContent();
    assert(Boolean(coordPlannerHeading && coordPlannerHeading.includes('Coordinate with Friend')), `Open Coordinated Route transitions into RoutePlanner (${coordPlannerHeading})`, errors);
    await friendCtx.close();

    // =========================================================================
    // SUITE E: Side Menu, Language Switch (EN/GU/HI), Metro Card Persistence & Walking Fallback
    // =========================================================================
    console.log('\n[Suite E] SideMenu, Metro Card Persistence, Multilingual & Walking 500 Fallback');
    const menuCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const pageE = await menuCtx.newPage();
    attachStrictListeners(pageE, 'SuiteE', errors, {
      ignoreHttpPatterns: [/tile\.openstreetmap\./, /openstreetmap\.fr/, /\/api\/walking-route/, /router\.project-osrm\.org/, /status of 500/],
    });
    await pageE.route('**/api/walking-route*', (route) =>
      route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'Mocked ORS failure' }) })
    );
    await pageE.route('https://router.project-osrm.org/**', (route) => route.abort('failed'));
    await pageE.addInitScript(() => {
      localStorage.setItem('hasSeenWelcome', 'true');
      localStorage.setItem('ahm_outage_apology_dismissed_nov2026', 'true');
    });

    await pageE.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
    await pageE.waitForSelector('.leaflet-container', { timeout: 12000 });
    await checkNoHorizontalOverflow(pageE, 'Desktop Home', errors);

    await pageE.locator('button[aria-label="Open menu"]').click();
    await sleep(350);

    // Toggle Metro Card 10% discount and verify localStorage persistence across reload
    await pageE.locator('button:has-text("Metro Card")').first().click();
    await sleep(250);
    assert(
      (await pageE.evaluate(() => localStorage.getItem('hasMetroCard'))) === 'true',
      'Metro Card preference saves to localStorage immediately',
      errors
    );

    // Language switch cycle EN -> GU -> HI -> EN
    await pageE.locator('button:text-is("ગુજરાતી")').click();
    await sleep(250);
    assert((await pageE.evaluate(() => document.documentElement.lang)) === 'gu', '<html lang="gu"> updates live on Gujarati switch', errors);
    await pageE.locator('button:text-is("हिंदी")').click();
    await sleep(250);
    assert((await pageE.evaluate(() => document.documentElement.lang)) === 'hi', '<html lang="hi"> updates live on Hindi switch', errors);
    await pageE.locator('button:text-is("English")').click();
    await sleep(250);
    await pageE.locator('button[aria-label="Close menu"]').click();
    await sleep(250);

    // Right-click open area on map to drop pin when walking-route API returns 500 -> street-grid fallback displays nearest station
    await pageE.locator('.leaflet-container').click({ button: 'right', position: { x: 250, y: 350 } });
    await sleep(700);
    assert(await pageE.locator('text=/Nearest Station|closest/i').first().isVisible(), 'Walking route 500 degrades smoothly to street-grid fallback', errors);

    await pageE.reload({ waitUntil: 'networkidle' });
    assert(
      (await pageE.evaluate(() => localStorage.getItem('hasMetroCard'))) === 'true',
      'Metro Card discount persists across page reload',
      errors
    );
    await menuCtx.close();

    // =========================================================================
    // SUITE F: SEO Static/Clean Paths, Live & Gandhinagar Views, 404 & Canonical Integrity
    // =========================================================================
    console.log('\n[Suite F] SEO Routes, Localized Paths, /timings, /live, /gandhinagar & 404');
    const seoCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const pageF = await seoCtx.newPage();
    attachStrictListeners(pageF, 'SuiteF', errors, {
      ignoreHttpPatterns: [/tile\.openstreetmap\./, /openstreetmap\.fr/],
      allowConsolePatterns: [/404 Error: User attempted to access non-existent route: \/nonexistent-e2e-route/],
    });

    const routeChecks = [
      { path: '/fare', canonical: 'https://www.ahmedabadmetro.site/fare', selector: 'aside h2:has-text("Fare Calculator")' },
      { path: '/timings', canonical: 'https://www.ahmedabadmetro.site/timings', selector: 'aside h2:has-text("Ahmedabad Metro Schedule")' },
      { path: '/stadium', canonical: 'https://www.ahmedabadmetro.site/stadium', selector: 'aside h2:has-text("Narendra Modi Stadium")' },
      { path: '/gift-city', canonical: 'https://www.ahmedabadmetro.site/gift-city', selector: 'aside:has-text("07:36–10:18 AM")' },
      { path: '/line/yellow-line', canonical: 'https://www.ahmedabadmetro.site/line/yellow-line', selector: 'aside h2:has-text("Yellow Line")' },
      { path: '/station/kalupur', canonical: 'https://www.ahmedabadmetro.site/station/kalupur', selector: 'text=/Kalupur/i' },
      { path: '/station/sabarmati-railway-station', canonical: 'https://www.ahmedabadmetro.site/station/sabarmati-railway-station', selector: 'text=/Sabarmati Railway Station/i' },
      { path: '/gu/stadium', canonical: 'https://www.ahmedabadmetro.site/gu/stadium', selector: 'aside button:has-text("સ્ટેડિયમ")' },
      { path: '/hi/gift-city', canonical: 'https://www.ahmedabadmetro.site/hi/gift-city', selector: 'aside button:has-text("GIFT सिटी")' },
      { path: '/live', canonical: 'https://www.ahmedabadmetro.site/live', selector: '.leaflet-container' },
      { path: '/gandhinagar', canonical: 'https://www.ahmedabadmetro.site/gandhinagar', selector: '.leaflet-container' },
    ];

    for (const check of routeChecks) {
      await pageF.goto(`${BASE_URL}${check.path}`, { waitUntil: 'networkidle' });
      await sleep(500);
      const canon = await pageF.evaluate(() => document.querySelector('link[rel="canonical"]')?.getAttribute('href'));
      assert(canon === check.canonical, `${check.path} canonical === ${check.canonical} (got ${canon})`, errors);
      assert(await pageF.locator(check.selector).first().isVisible(), `${check.path} expected content visible`, errors);
      if (check.path === '/line/yellow-line') {
        const yellowDotBg = await pageF.evaluate(() => {
          const btn = [...document.querySelectorAll('aside button')].find((b) => b.textContent?.includes('Yellow'));
          const dot = btn?.querySelector('span');
          return dot ? getComputedStyle(dot).backgroundColor : '';
        });
        assert(yellowDotBg === 'rgb(234, 179, 8)', `/line/yellow-line drawer dot is visually Yellow (${yellowDotBg})`, errors);
      }
      await checkNoHorizontalOverflow(pageF, `Mobile ${check.path}`, errors);
    }

    // /route/sector-1-to-thaltej -> hydrated landing + accessibility heading check + switcher + Track on Live Map transition
    await pageF.goto(`${BASE_URL}/route/sector-1-to-thaltej`, { waitUntil: 'networkidle' });
    await sleep(600);
    const routeH1 = await pageF.locator('h1').first().textContent();
    assert(Boolean(routeH1 && routeH1.includes('Sector 1 to Thaltej')), '/route/sector-1-to-thaltej renders hydrated H1', errors);
    const routeA11y = await pageF.evaluate(() => {
      const mains = document.querySelectorAll('main').length;
      const h1s = document.querySelectorAll('h1').length;
      const headings = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].map((h) => Number(h.tagName.slice(1)));
      const skipped = headings.some((lvl, idx) => idx > 0 && lvl - headings[idx - 1] > 1);
      return { mains, h1s, skipped };
    });
    assert(routeA11y.mains === 1 && routeA11y.h1s === 1 && !routeA11y.skipped, `/route/* well-formed accessibility tree (${JSON.stringify(routeA11y)})`, errors);
    assert(await pageF.locator('#seo-switch-to').isVisible(), 'Inline Route Switcher renders on /route/*', errors);
    assert(await pageF.locator('button:has-text("Share Route")').isVisible(), 'Share Route button renders on /route/*', errors);
    await checkNoHorizontalOverflow(pageF, 'Mobile /route/sector-1-to-thaltej', errors);
    await pageF.locator('button:has-text("Track on Live Map")').click();
    await pageF.waitForSelector('.leaflet-container', { timeout: 10000 });
    assert(await pageF.locator('.leaflet-container').isVisible(), 'Track on Live Map transitions from SEO route page to Leaflet map', errors);

    // /places directory + search filter + localized /gu/places + /near/kankaria-lakefront landmark landing
    await pageF.goto(`${BASE_URL}/places`, { waitUntil: 'networkidle' });
    await sleep(500);
    const placesCanon = await pageF.evaluate(() => document.querySelector('link[rel="canonical"]')?.getAttribute('href'));
    assert(placesCanon === 'https://www.ahmedabadmetro.site/places', `/places canonical === https://www.ahmedabadmetro.site/places (got ${placesCanon})`, errors);
    await pageF.locator('input[type="search"]').fill('Kankaria');
    await sleep(200);
    assert(await pageF.locator('a[href*="/near/kankaria-lakefront"]').first().isVisible(), '/places search filters cleanly to Kankaria Lakefront', errors);
    await checkNoHorizontalOverflow(pageF, 'Mobile /places', errors);

    await pageF.goto(`${BASE_URL}/gu/places`, { waitUntil: 'networkidle' });
    await sleep(400);
    const guPlacesCanon = await pageF.evaluate(() => document.querySelector('link[rel="canonical"]')?.getAttribute('href'));
    assert(guPlacesCanon === 'https://www.ahmedabadmetro.site/gu/places', `/gu/places canonical === https://www.ahmedabadmetro.site/gu/places (got ${guPlacesCanon})`, errors);

    await pageF.goto(`${BASE_URL}/near/kankaria-lakefront`, { waitUntil: 'networkidle' });
    await sleep(500);
    const nearCanon = await pageF.evaluate(() => document.querySelector('link[rel="canonical"]')?.getAttribute('href'));
    assert(nearCanon === 'https://www.ahmedabadmetro.site/near/kankaria-lakefront', `/near/kankaria-lakefront canonical === https://www.ahmedabadmetro.site/near/kankaria-lakefront (got ${nearCanon})`, errors);
    const nearH1 = await pageF.locator('h1').first().textContent();
    assert(Boolean(nearH1 && nearH1.includes('Kankaria Lakefront')), '/near/kankaria-lakefront renders landmark H1', errors);
    assert(await pageF.locator('text=Kankaria East').first().isVisible(), '/near/kankaria-lakefront identifies Kankaria East nearest station', errors);
    assert(await pageF.locator('#place-origin-select').isVisible(), '/near/* interactive origin fare calculator renders', errors);
    await checkNoHorizontalOverflow(pageF, 'Mobile /near/kankaria-lakefront', errors);

    // 404 NotFound
    await pageF.goto(`${BASE_URL}/nonexistent-e2e-route`, { waitUntil: 'networkidle' });
    await sleep(400);
    assert(await pageF.locator('text=/404/').isVisible(), 'Unknown path renders 404 NotFound cleanly', errors);
    await seoCtx.close();

    // =========================================================================
    // SUITE G: Security Hardening, Prototype Lookup Safety & Strict Vercel CSP
    // =========================================================================
    console.log('\n[Suite G] Prototype Query Safety & Live Strict Vercel CSP Enforcement');
    const vercelConfig = JSON.parse(readFileSync(path.join(process.cwd(), 'vercel.json'), 'utf8'));
    const rootHeadersRule = (vercelConfig.headers || []).find((h) => h.source === '/(.*)');
    const vercelSecurityHeaders = Object.fromEntries(
      (rootHeadersRule?.headers || []).map((entry) => [entry.key, entry.value])
    );
    assert(
      Boolean(vercelSecurityHeaders['Content-Security-Policy']) &&
        vercelSecurityHeaders['Cross-Origin-Opener-Policy'] === 'same-origin-allow-popups',
      'vercel.json exports strict Content-Security-Policy and COOP headers',
      errors
    );

    const statsHeaderRule = (vercelConfig.headers || []).find((h) => h.source === '/stats');
    const statsRobotsHdr = (statsHeaderRule?.headers || []).find((entry) => entry.key === 'X-Robots-Tag')?.value;
    const statsRewrite = (vercelConfig.rewrites || []).find((r) => r.source === '/stats');
    assert(
      statsRobotsHdr === 'noindex, nofollow' && statsRewrite?.destination === '/index.html',
      'vercel.json configures /stats SPA rewrite and X-Robots-Tag: noindex, nofollow',
      errors
    );

    const secCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const pageG = await secCtx.newPage();
    await pageG.addInitScript(() => {
      window.__cspViolations = [];
      document.addEventListener('securitypolicyviolation', (e) => {
        window.__cspViolations.push({
          directive: e.violatedDirective,
          effective: e.effectiveDirective,
          blockedURI: e.blockedURI,
          sourceFile: e.sourceFile,
          lineNumber: e.lineNumber,
        });
      });
    });
    await pageG.route(`${BASE_URL}/**/*`, async (route) => {
      const reqUrl = route.request().url();
      if (reqUrl.endsWith('/api/track') && route.request().method() === 'POST') {
        await route.fulfill({
          status: 202,
          contentType: 'application/json',
          body: JSON.stringify({ ok: true, accepted: 0 }),
        });
        return;
      }

      if (reqUrl.endsWith('/api/stats') && route.request().method() === 'POST') {
        const auth = route.request().headers()['authorization'] || '';
        if (auth === 'Bearer e2e-pass') {
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            headers: { 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex, nofollow' },
            body: JSON.stringify({
              configured: true,
              range: '30d',
              latencyMs: 18,
              region: 'bom1',
              generatedAt: '2026-12-12T01:00:00.000Z',
              overview: {
                totalPageViews: 4210,
                totalUniqueVisitors: 1850,
                totalRouteSearches: 920,
                totalStationClicks: 640,
                totalShareClicks: 112,
                totalShareHumanOpens: 84,
                totalShareBotPreviews: 43,
                todayPageViews: 210,
                todayUniqueVisitors: 115,
                todayRouteSearches: 48,
                todayShareClicks: 7,
                todayShareHumanOpens: 5,
              },
              timeline: [
                { date: '2026-12-11', pageViews: 190, uniqueVisitors: 95, routeSearches: 40, shareClicks: 5, shareHumanOpens: 4 },
                { date: '2026-12-12', pageViews: 210, uniqueVisitors: 115, routeSearches: 48, shareClicks: 7, shareHumanOpens: 5 },
              ],
              topRoutes: [{ key: 'thaltej->vastral_gam', count: 312 }],
              topStations: [{ key: 'old_high_court', count: 290 }],
              topPages: [{ key: '/', count: 2500 }],
              topSharedRoutes: [{ key: 'paldi->thaltej', count: 34 }],
              topCities: [{ key: 'Ahmedabad, GJ', count: 2840 }, { key: 'Gandhinagar, GJ', count: 720 }],
              topEntryPages: [{ key: '/', count: 1850 }, { key: '/route/thaltej-to-vastral-gam', count: 620 }],
              actions: { 'share:whatsapp': 62, gps_near_me: 180, play_store_click: 45, pwa_installed: 28 },
              dimensions: {
                surface: { mobile_web: 2900, play_app: 810, desktop_web: 500 },
                os: { android: 2800, ios: 910, desktop: 500 },
                browser: { chrome: 2700, safari: 900 },
                lang: { en: 3600, gu: 410, hi: 200 },
                theme: { light: 2900, dark: 1310 },
                referrer: { 'google.com': 2200, direct: 2010 },
                source: { google_search: 2200, direct: 1410, shared_link: 600 },
                country: { IN: 4050, US: 160 },
                appInstall: { in_play_app: 810, has_play_app: 420, not_installed: 1570, unsupported: 910 },
              },
            }),
          });
          return;
        }
      }

      const response = await route.fetch();
      const mergedHeaders = { ...response.headers() };
      for (const [key, val] of Object.entries(vercelSecurityHeaders)) {
        if (key.toLowerCase() === 'cache-control' && reqUrl.includes('/assets/')) continue;
        mergedHeaders[key.toLowerCase()] = val;
      }
      await route.fulfill({ response, headers: mergedHeaders });
    });
    attachStrictListeners(pageG, 'SuiteG', errors, {
      ignoreHttpPatterns: [/tile\.openstreetmap\./, /openstreetmap\.fr/],
    });

    const secRoutes = ['/', '/?station=toString', '/?from=toString&to=valueOf', '/places', '/route/sector-1-to-thaltej'];
    for (const secPath of secRoutes) {
      await pageG.goto(`${BASE_URL}${secPath}`, { waitUntil: 'networkidle' });
      await sleep(500);
      const hasErrorBoundary = await pageG.locator('#app-error-title').count();
      assert(hasErrorBoundary === 0, `${secPath}: zero ErrorBoundary crashes under prototype/CSP checks`, errors);
      const violations = await pageG.evaluate(() => window.__cspViolations || []);
      assert(
        violations.length === 0,
        `${secPath}: zero Content-Security-Policy violations (${JSON.stringify(violations)})`,
        errors
      );
      if (secPath === '/' || secPath.startsWith('/?')) {
        await pageG.waitForSelector('.leaflet-container', { timeout: 10000 });
        assert(await pageG.locator('.leaflet-container').isVisible(), `${secPath}: Leaflet map mounts cleanly under strict CSP`, errors);
      }
    }

    // /stats protected telemetry dashboard under strict CSP
    await pageG.goto(`${BASE_URL}/stats`, { waitUntil: 'networkidle' });
    await sleep(400);
    const statsRobotsMeta = await pageG.evaluate(() => document.querySelector('meta[name="robots"]')?.getAttribute('content') || '');
    assert(statsRobotsMeta.includes('noindex'), `/stats sets robots noindex (${statsRobotsMeta})`, errors);
    assert(await pageG.locator('#stats-passcode').isVisible(), '/stats renders passcode lock screen', errors);
    await pageG.locator('#stats-passcode').fill('e2e-pass');
    await pageG.locator('button:has-text("Unlock Analytics")').click();
    await pageG.waitForSelector('text=Where Users Come From', { timeout: 5000 });
    assert(await pageG.locator('text=4,210').isVisible(), '/stats displays aggregated KPI views after unlock', errors);
    assert(await pageG.locator('text=Where Users Come From').isVisible(), '/stats displays Where Users Come From panel', errors);
    assert(await pageG.locator('text=Play Store App Install Status').isVisible(), '/stats displays Play Store App Install Status panel', errors);
    assert(await pageG.locator('text=Google Search').isVisible(), '/stats displays acquisition source channel', errors);
    await pageG.locator('button:has-text("Cities (2)")').click();
    assert(await pageG.locator('text=Ahmedabad, GJ').isVisible(), '/stats Cities tab displays top cities cleanly', errors);
    assert(await pageG.locator('text=Play Store App').first().isVisible(), '/stats displays Play Store / Phone surface breakdown', errors);
    await pageG.locator('button:has-text("Unique")').click();
    await pageG.locator('button:has-text("Stations")').click();
    assert(await pageG.locator('text=Old High Court').isVisible(), '/stats Stations tab displays station rankings cleanly', errors);
    await pageG.locator('button:has-text("Verify /api/track")').click();
    await pageG.waitForSelector('text=Endpoint OK (202', { timeout: 3000 });
    await checkNoHorizontalOverflow(pageG, 'Mobile /stats', errors);
    const statsViolations = await pageG.evaluate(() => window.__cspViolations || []);
    assert(statsViolations.length === 0, `/stats: zero Content-Security-Policy violations (${JSON.stringify(statsViolations)})`, errors);
    await pageG.locator('button:has-text("Lock")').click();
    await pageG.waitForSelector('#stats-passcode', { timeout: 5000 });
    assert(await pageG.locator('#stats-passcode').isVisible(), '/stats Lock wipes session and restores lock screen', errors);
    await secCtx.close();

    console.log(`\n=== E2E SUMMARY: ${errors.length} error(s) ===`);
    if (errors.length > 0) {
      console.error(errors.join('\n'));
      process.exitCode = 1;
    } else {
      console.log('ALL E2E BROWSER SUITES PASSED WITH ZERO ERRORS!');
    }
  } finally {
    if (browser) await browser.close();
    try {
      if (process.platform === 'win32') {
        spawn('taskkill', ['/pid', String(preview.pid), '/f', '/t'], { stdio: 'ignore' });
      } else if (preview.pid) {
        process.kill(-preview.pid, 'SIGKILL');
      }
    } catch {
      // Ignore cleanup errors
    }
  }
}

run().catch((err) => {
  console.error('Fatal E2E runner failure:', err);
  process.exit(1);
});
