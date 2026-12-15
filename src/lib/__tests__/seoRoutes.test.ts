import { describe, it, expect } from 'vitest';
import { stations, getStationById } from '../../data/metroData';
import {
  stationToSlug,
  slugToStationId,
  getStationFromSlug,
  routeToSlug,
  parseRouteSlug,
  METRO_LINES,
  slugToLineKey,
  extractLangFromPathname,
  resolveSeoPathname,
  formatSeoStationName,
  buildRouteSeoMeta,
  getPriorityRouteDestinations,
  isPriorityTravelRoute,
  PRIORITY_TRAVEL_CORRIDORS,
} from '../seoRoutes';

describe('SEO & SSG Route Engine (Gate 1)', () => {
  it('bidirectionally resolves all 54 stations to slugs and back', () => {
    const stationIds = Object.keys(stations);
    expect(stationIds.length).toBe(54);

    for (const id of stationIds) {
      const slug = stationToSlug(id);
      expect(slug).toBeTruthy();
      expect(slug).not.toContain('_');

      const resolvedId = slugToStationId(slug);
      expect(resolvedId).toBe(id);

      const st = getStationFromSlug(slug);
      expect(st).toBeDefined();
      expect(st?.id).toBe(id);
    }
  });

  it('handles custom overrides for stadium', () => {
    expect(stationToSlug('stadium')).toBe('sp-stadium');
    expect(slugToStationId('sp-stadium')).toBe('stadium');
    expect(slugToStationId('stadium')).toBe('stadium');
  });

  it('parses route slugs accurately', () => {
    const routeSlug = routeToSlug('kalupur', 'motera_stadium');
    expect(routeSlug).toBe('kalupur-to-motera-stadium');

    const parsed = parseRouteSlug(routeSlug);
    expect(parsed).toEqual({
      fromId: 'kalupur',
      toId: 'motera_stadium',
    });
  });

  it('returns null for invalid route slugs', () => {
    expect(parseRouteSlug('')).toBeNull();
    expect(parseRouteSlug('kalupur')).toBeNull();
    expect(parseRouteSlug('kalupur-to-kalupur')).toBeNull();
    expect(parseRouteSlug('unknown-to-motera-stadium')).toBeNull();
  });

  it('maps metro lines correctly', () => {
    expect(slugToLineKey('blue-line')).toBe('blue');
    expect(slugToLineKey('red')).toBe('red');
    expect(slugToLineKey('green-line')).toBe('green');
    expect(slugToLineKey('yellow-line')).toBe('green');
    expect(slugToLineKey('yellow')).toBe('green');
    expect(slugToLineKey('purple-line')).toBe('purple');
    expect(slugToLineKey('unknown')).toBeNull();

    expect(Object.keys(METRO_LINES).length).toBe(4);
    expect(METRO_LINES.blue.stationCount).toBe(18);
    expect(METRO_LINES.red.stationCount).toBe(16);
    expect(METRO_LINES.red.distanceKm).toBe(20.2);
    expect(METRO_LINES.green.stationCount).toBe(20);
    expect(METRO_LINES.purple.stationCount).toBe(3);
  });

  it('extracts language prefix cleanly from localized SEO paths', () => {
    expect(extractLangFromPathname('/')).toEqual({ lang: 'en', cleanPath: '/' });
    expect(extractLangFromPathname('/gu')).toEqual({ lang: 'gu', cleanPath: '/' });
    expect(extractLangFromPathname('/gu/')).toEqual({ lang: 'gu', cleanPath: '/' });
    expect(extractLangFromPathname('/hi/station/kalupur')).toEqual({ lang: 'hi', cleanPath: '/station/kalupur' });
    expect(extractLangFromPathname('/gu/route/kalupur-to-thaltej')).toEqual({
      lang: 'gu',
      cleanPath: '/route/kalupur-to-thaltej',
    });
  });

  it('resolves all high-intent guide, line, stadium, gift-city, station, and route URLs cleanly', () => {
    expect(resolveSeoPathname('/fare')).toMatchObject({ lang: 'en', guideKey: 'fare', isDeepLinkPath: true });
    expect(resolveSeoPathname('/fare-chart')).toMatchObject({ lang: 'en', guideKey: 'fare', isDeepLinkPath: true });
    expect(resolveSeoPathname('/timings')).toMatchObject({ lang: 'en', guideKey: 'timings', isDeepLinkPath: true });
    expect(resolveSeoPathname('/parking')).toMatchObject({ lang: 'en', guideKey: 'parking', isDeepLinkPath: true });
    expect(resolveSeoPathname('/airport')).toMatchObject({
      lang: 'en',
      guideKey: 'airport',
      stationId: 'koteshwar_road',
      isDeepLinkPath: true,
    });
    expect(resolveSeoPathname('/interchange')).toMatchObject({
      lang: 'en',
      guideKey: 'interchange',
      stationId: 'old_high_court',
      isDeepLinkPath: true,
    });
    expect(resolveSeoPathname('/gu/stadium')).toMatchObject({
      lang: 'gu',
      guideKey: 'stadium',
      stationId: 'motera_stadium',
      isDeepLinkPath: true,
    });
    expect(resolveSeoPathname('/hi/gift-city')).toMatchObject({
      lang: 'hi',
      guideKey: 'gift-city',
      stationId: 'gift_city',
      lineKey: 'purple',
      isDeepLinkPath: true,
    });
    expect(resolveSeoPathname('/line/yellow-line')).toMatchObject({
      lang: 'en',
      lineKey: 'green',
      isDeepLinkPath: true,
    });
    expect(resolveSeoPathname('/live')).toMatchObject({
      lang: 'en',
      guideKey: 'map',
      isDeepLinkPath: true,
    });
    expect(resolveSeoPathname('/gandhinagar')).toMatchObject({
      lang: 'en',
      lineKey: 'green',
      isDeepLinkPath: true,
    });
    expect(resolveSeoPathname('/places')).toMatchObject({
      lang: 'en',
      isPlacesDirectory: true,
      isDeepLinkPath: true,
    });
    expect(resolveSeoPathname('/gu/places')).toMatchObject({
      lang: 'gu',
      isPlacesDirectory: true,
      isDeepLinkPath: true,
    });
    expect(resolveSeoPathname('/near/kankaria-lakefront')).toMatchObject({
      lang: 'en',
      placeSlug: 'kankaria-lakefront',
      isDeepLinkPath: true,
    });
    expect(resolveSeoPathname('/hi/near/iim-ahmedabad')).toMatchObject({
      lang: 'hi',
      placeSlug: 'iim-ahmedabad',
      isDeepLinkPath: true,
    });
    expect(resolveSeoPathname('/random-nonexistent-path').isDeepLinkPath).toBe(false);
  });

  it('formats Sector-1 / Sector-10A naturally and builds under-60-char query-matched route titles', () => {
    expect(formatSeoStationName('Sector-1')).toBe('Sector 1');
    expect(formatSeoStationName('Sector-10A')).toBe('Sector 10A');
    expect(formatSeoStationName('S P Stadium')).toBe('SP Stadium');
    expect(formatSeoStationName('Thaltej')).toBe('Thaltej');

    const meta = buildRouteSeoMeta('Sector-1', 'Thaltej', {
      travelTimeMins: 65,
      stopsCount: 26,
      distanceKm: '30.1',
      fare: 30,
      discountFare: '27.00',
      firstTrain: '06:56 AM',
      lastTrain: '09:46 PM',
      interchange: 'Old High Court',
    });
    expect(meta.title).toBe('Sector 1 to Thaltej Metro Time, Fare & Route | AhmMetro');
    expect(meta.title.length).toBeLessThanOrEqual(63);
    expect(meta.h1).toBe('Sector 1 to Thaltej Metro Time, Route & Fare');
    expect(meta.description).toContain('Sector 1 to Thaltej Metro takes ~65 mins');
  });

  it('rejects Object.prototype property names in station lookups without crashing', () => {
    const prototypeKeys = ['toString', 'valueOf', 'constructor', '__proto__', 'hasOwnProperty'];
    for (const key of prototypeKeys) {
      expect(getStationById(key)).toBeUndefined();
      expect(slugToStationId(key)).toBeNull();
      expect(getStationFromSlug(key)).toBeNull();
      expect(stationToSlug(key)).toBe(key.toLowerCase().replace(/_/g, '-'));
    }
    expect(Object.getPrototypeOf(stations)).toBeNull();
  });

  it('prioritizes high-search commuter routes and popular hubs in travel route helpers', () => {
    expect(isPriorityTravelRoute('sector_16', 'thaltej')).toBe(true);
    expect(isPriorityTravelRoute('sector_24', 'tapovan_circle')).toBe(true);
    expect(isPriorityTravelRoute('jivraj_park', 'infocity')).toBe(true);
    expect(isPriorityTravelRoute('doordarshan_kendra', 'stadium')).toBe(true);
    expect(isPriorityTravelRoute('randesan', 'kalupur')).toBe(true);
    expect(isPriorityTravelRoute('vadaj', 'apparel_park')).toBe(true);
    expect(PRIORITY_TRAVEL_CORRIDORS.length).toBeGreaterThanOrEqual(80);
    expect(getPriorityRouteDestinations('sector_16', 5)).toContain('thaltej');
    expect(getPriorityRouteDestinations('doordarshan_kendra', 5)).toContain('stadium');
  });

  it('resolves sabarmati_railway_station distinctly from sabarmati across slugs and SEO paths', () => {
    expect(stationToSlug('sabarmati_railway_station')).toBe('sabarmati-railway-station');
    expect(slugToStationId('sabarmati-railway-station')).toBe('sabarmati_railway_station');
    expect(stationToSlug('sabarmati')).toBe('sabarmati');
    expect(slugToStationId('sabarmati')).toBe('sabarmati');

    expect(resolveSeoPathname('/station/sabarmati-railway-station')).toMatchObject({
      lang: 'en',
      stationId: 'sabarmati_railway_station',
      isDeepLinkPath: true,
    });
    expect(resolveSeoPathname('/gu/station/sabarmati-railway-station')).toMatchObject({
      lang: 'gu',
      stationId: 'sabarmati_railway_station',
      isDeepLinkPath: true,
    });
  });
});
