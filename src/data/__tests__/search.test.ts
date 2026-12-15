import { describe, it, expect } from 'vitest';
import {
  parseSearchIntent,
  scoreSearchMatch,
  matchCuratedPlaces,
  matchLocalPlaces,
  findNearestStationSync,
  warmLocalPlacesSearchIndex,
  toPhoneticKey,
  boundedEditDistance,
} from '@/lib/searchUtils';
import { popularPlaces } from '@/data/popularPlaces';
import { localPlaces } from '@/data/localPlaces';
import { stations } from '@/data/metroData';

describe('Search Intent & Landmark Matching Suite', () => {
  describe('parseSearchIntent', () => {
    it('detects conversational nearest prefixes in English', () => {
      const cases = [
        { input: 'nearest of helipad exhibition', expectedClean: 'helipad exhibition' },
        { input: 'nearest to iit gandhinagar', expectedClean: 'iit gandhinagar' },
        { input: 'nearest station to helipad exhibition', expectedClean: 'helipad exhibition' },
        { input: 'nearest metro of dandi kutir', expectedClean: 'dandi kutir' },
        { input: 'closest station to infocity', expectedClean: 'infocity' },
        { input: 'closest metro to da-iict', expectedClean: 'da-iict' },
        { input: 'metro near swarnim sankul', expectedClean: 'swarnim sankul' },
        { input: 'station near nift gandhinagar', expectedClean: 'nift gandhinagar' },
        { input: 'near iit gandhinagar', expectedClean: 'iit gandhinagar' },
        { input: 'how to reach mahatma mandir', expectedClean: 'mahatma mandir' },
      ];

      for (const c of cases) {
        const intent = parseSearchIntent(c.input);
        expect(intent.isNearestIntent).toBe(true);
        expect(intent.cleanedQuery).toBe(c.expectedClean);
      }
    });

    it('detects conversational nearest suffixes in English', () => {
      const cases = [
        { input: 'helipad exhibition nearest', expectedClean: 'helipad exhibition' },
        { input: 'iit gandhinagar nearest metro', expectedClean: 'iit gandhinagar' },
        { input: 'dandi kutir closest station', expectedClean: 'dandi kutir' },
        { input: 'swarnim sankul near', expectedClean: 'swarnim sankul' },
      ];

      for (const c of cases) {
        const intent = parseSearchIntent(c.input);
        expect(intent.isNearestIntent).toBe(true);
        expect(intent.cleanedQuery).toBe(c.expectedClean);
      }
    });

    it('detects Gujarati and Hindi nearest intent', () => {
      const gu = parseSearchIntent('હેલિપેડ એક્ઝિબિશન પાસેનું સ્ટેશન');
      expect(gu.isNearestIntent).toBe(true);
      expect(gu.cleanedQuery).toBe('હેલિપેડ એક્ઝિબિશન');

      const hi = parseSearchIntent('आईआईटी गांधीनगर के पास की मेट्रो');
      expect(hi.isNearestIntent).toBe(true);
      expect(hi.cleanedQuery).toBe('आईआईटी गांधीनगर');
    });

    it('preserves clean search terms when no nearest intent is present', () => {
      const res = parseSearchIntent('helipad exhibition');
      expect(res.isNearestIntent).toBe(false);
      expect(res.cleanedQuery).toBe('helipad exhibition');
      expect(res.tokens).toEqual(['helipad', 'exhibition']);
    });
  });

  describe('Curated Landmark & Institute Matching', () => {
    it('matches The Helipad Exhibition Centre and resolves nearest metro to Mahatma Mandir', () => {
      const intent = parseSearchIntent('nearest of helipad exhibition');
      const matches = matchCuratedPlaces(popularPlaces, intent.cleanedQuery, intent.tokens);

      expect(matches.length).toBeGreaterThan(0);
      expect(matches[0].place.n).toContain('Helipad Exhibition');
      expect(matches[0].nearestStationId).toBe('mahatma_mandir');
      expect(matches[0].nearestStationDist).toBeLessThan(2.0); // ~1.8 km
    });

    it('matches IIT Gandhinagar and resolves nearest metro to GNLU', () => {
      const intent = parseSearchIntent('nearest to iit gandhinagar');
      const matches = matchCuratedPlaces(popularPlaces, intent.cleanedQuery, intent.tokens);

      expect(matches.length).toBeGreaterThan(0);
      expect(matches[0].place.n).toContain('IIT Gandhinagar');
      expect(matches[0].nearestStationId).toBe('gnlu');
    });

    it('matches DA-IICT and TCS Garima Park to Infocity', () => {
      const daiict = parseSearchIntent('daiict');
      const m1 = matchCuratedPlaces(popularPlaces, daiict.cleanedQuery, daiict.tokens);
      expect(m1.length).toBeGreaterThan(0);
      expect(m1[0].place.n).toContain('DA-IICT');
      expect(m1[0].nearestStationId).toBe('infocity');

      const tcs = parseSearchIntent('tcs garima park');
      const m2 = matchCuratedPlaces(popularPlaces, tcs.cleanedQuery, tcs.tokens);
      expect(m2.length).toBeGreaterThan(0);
      expect(m2[0].place.n).toContain('TCS Garima Park');
      expect(m2[0].nearestStationId).toBe('infocity');
    });

    it('matches out-of-order search tokens seamlessly', () => {
      const intent = parseSearchIntent('exhibition helipad');
      const matches = matchCuratedPlaces(popularPlaces, intent.cleanedQuery, intent.tokens);

      expect(matches.length).toBeGreaterThan(0);
      expect(matches[0].place.n).toContain('Helipad Exhibition');
    });
  });

  describe('scoreSearchMatch Multi-Token Scoring', () => {
    it('ranks exact matches higher than prefix or substring matches', () => {
      const exactScore = scoreSearchMatch('Mahatma Mandir', [], ['mahatma', 'mandir'], 'mahatma mandir');
      const prefixScore = scoreSearchMatch('Mahatma Mandir', [], ['mahatma'], 'mahatma');
      const partialScore = scoreSearchMatch('Mahatma Mandir', [], ['mandir'], 'mandir');

      expect(exactScore).toBeGreaterThan(prefixScore);
      expect(prefixScore).toBeGreaterThan(partialScore);
    });

    it('matches across station aliases seamlessly', () => {
      const score = scoreSearchMatch(
        'Mahatma Mandir',
        ['Dandi Kutir', 'Helipad Exhibition Centre'],
        ['helipad', 'exhibition'],
        'helipad exhibition'
      );
      expect(score).toBeGreaterThan(0);
    });
  });

  describe('Offline Nearest Station Resolution', () => {
    it('computes nearest station accurately for Gandhinagar landmarks', () => {
      // Swarnim Sankul (CM Office) with designated station
      const swarnim = findNearestStationSync(23.2240, 72.6570, 'sachivalaya');
      expect(swarnim.id).toBe('sachivalaya');

      // GIFT Diamond Tower -> GIFT City
      const gift = findNearestStationSync(23.1590, 72.6860);
      expect(gift.id).toBe('gift_city');

      // Narendra Modi Stadium -> Motera Stadium
      const motera = findNearestStationSync(23.0920, 72.5975);
      expect(motera.id).toBe('motera_stadium');
    });

    it('keeps Atal Pedestrian Bridge south of Ellis Bridge and distinct from Ellis Bridge', () => {
      const atal = popularPlaces.find((p) => p.n === 'Atal Pedestrian Bridge');
      const ellis = popularPlaces.find((p) => p.n === 'Ellis Bridge');
      const nehru = popularPlaces.find((p) => p.n === 'Nehru Bridge');
      const sardar = popularPlaces.find((p) => p.n === 'Sardar Bridge');

      expect(atal).toBeDefined();
      expect(ellis).toBeDefined();
      expect(nehru).toBeDefined();
      expect(sardar).toBeDefined();

      // Sabarmati River bridge latitude ordering South -> North: Sardar < Atal < Ellis < Nehru
      expect(sardar!.c[0]).toBeLessThan(atal!.c[0]);
      expect(atal!.c[0]).toBeLessThan(ellis!.c[0]);
      expect(ellis!.c[0]).toBeLessThan(nehru!.c[0]);
      expect(atal!.c[0]).toBeCloseTo(23.0165, 3);
      expect(atal!.c[1]).toBeCloseTo(72.5754, 3);
      expect(atal!.s).toBe('paldi');

      // Palladium and Acropolis sit near Thaltej (north of 23.04), Manek Chowk in East Bank Old City (> 72.58)
      const manek = popularPlaces.find((p) => p.n === 'Manek Chowk');
      const acropolis = popularPlaces.find((p) => p.n === 'Acropolis Mall');
      expect(manek!.c[1]).toBeGreaterThan(72.585);
      expect(acropolis!.c[0]).toBeGreaterThan(23.045);
    });
  });

  describe('Offline Cafe, Restaurant & Category POI Search (localPlaces + popularPlaces)', () => {
    it('matches cafes and restaurants by category keyword and venue name', () => {
      const cafeIntent = parseSearchIntent('cafe');
      const curatedCafes = matchCuratedPlaces(popularPlaces, cafeIntent.cleanedQuery, cafeIntent.tokens);
      const localCafes = matchLocalPlaces(localPlaces, cafeIntent.cleanedQuery, cafeIntent.tokens, 12);

      expect(curatedCafes.length).toBeGreaterThanOrEqual(5);
      expect(curatedCafes.some((m) => m.place.n.includes('Zen Cafe'))).toBe(true);
      expect(localCafes.length).toBeGreaterThanOrEqual(5);
      expect(localCafes.every((m) => m.nearestStationName.length > 0)).toBe(true);

      const restIntent = parseSearchIntent('restaurant');
      const curatedRestaurants = matchCuratedPlaces(popularPlaces, restIntent.cleanedQuery, restIntent.tokens);
      const localRestaurants = matchLocalPlaces(localPlaces, restIntent.cleanedQuery, restIntent.tokens, 12);
      expect(curatedRestaurants.some((m) => m.place.n.includes('Agashiye'))).toBe(true);
      expect(localRestaurants.length).toBeGreaterThanOrEqual(5);
    });

    it('supports combined category + area queries like "cafe navrangpura" and "starbucks"', () => {
      const areaCafe = parseSearchIntent('cafe navrangpura');
      const localMatches = matchLocalPlaces(localPlaces, areaCafe.cleanedQuery, areaCafe.tokens, 10);
      expect(localMatches.length).toBeGreaterThan(0);

      const sbux = parseSearchIntent('starbucks');
      const sbuxMatches = matchLocalPlaces(localPlaces, sbux.cleanedQuery, sbux.tokens, 10);
      expect(sbuxMatches.length).toBeGreaterThanOrEqual(2);
    });
  });

  describe('Phonetic, Spelling Mistake & Speed Optimization Suite', () => {
    it('computes bounded Damerau-Levenshtein distance with transposition support', () => {
      expect(boundedEditDistance('bridge', 'brudge', 1)).toBe(1);
      expect(boundedEditDistance('hospital', 'hosptial', 1)).toBe(1); // adjacent transposition
      expect(boundedEditDistance('ahmedabad', 'gandhinagar', 2)).toBe(3); // early abort returns maxDist + 1
    });

    it('normalizes Indian-English & Gujarati phonetic equivalents identically', () => {
      expect(toPhoneticKey('brudge')).toBe(toPhoneticKey('bridge'));
      expect(toPhoneticKey('brij')).toBe(toPhoneticKey('bridge'));
      expect(toPhoneticKey('wadaj')).toBe(toPhoneticKey('vadaj'));
      expect(toPhoneticKey('kafe')).toBe(toPhoneticKey('cafe'));
      expect(toPhoneticKey('kankariya')).toBe(toPhoneticKey('kankaria'));
      expect(toPhoneticKey('resturant')).toBe(toPhoneticKey('restaurant'));
      expect(toPhoneticKey('sabrmti')).toBe(toPhoneticKey('sabarmati'));
    });

    it('resolves common misspellings and joined words across stations, curated landmarks, and OSM POIs', () => {
      const stationTypos: Array<{ query: string; expectedId: string }> = [
        { query: 'kalupr', expectedId: 'kalupur' },
        { query: 'wadaj', expectedId: 'vadaj' },
        { query: 'thalte', expectedId: 'thaltej' },
        { query: 'sabrmti', expectedId: 'sabarmati' },
      ];

      for (const tc of stationTypos) {
        const intent = parseSearchIntent(tc.query);
        const stn = stations[tc.expectedId];
        const score = scoreSearchMatch(
          stn.name,
          [stn.nameGu, stn.nameHi, ...(stn.aliases || []), stn.id],
          intent.tokens,
          intent.cleanedQuery
        );
        expect(score).toBeGreaterThan(0);
      }

      const landmarkTypos: Array<{ query: string; expectedNamePart: string }> = [
        { query: 'ellis brudge', expectedNamePart: 'Ellis Bridge' },
        { query: 'kankariya', expectedNamePart: 'Kankaria' },
        { query: 'manekchok', expectedNamePart: 'Manek Chowk' },
        { query: 'paladium', expectedNamePart: 'Palladium' },
        { query: 'agashie', expectedNamePart: 'Agashiye' },
      ];

      for (const tc of landmarkTypos) {
        const intent = parseSearchIntent(tc.query);
        const matches = matchCuratedPlaces(popularPlaces, intent.cleanedQuery, intent.tokens);
        expect(matches.length).toBeGreaterThan(0);
        expect(matches[0].place.n).toContain(tc.expectedNamePart);
      }

      // Fuzzy category & brand lookups in 3,500+ offline OSM POIs
      const kafeIntent = parseSearchIntent('kafe');
      expect(matchLocalPlaces(localPlaces, kafeIntent.cleanedQuery, kafeIntent.tokens, 10).length).toBeGreaterThanOrEqual(5);

      const restIntent = parseSearchIntent('resturant');
      expect(matchLocalPlaces(localPlaces, restIntent.cleanedQuery, restIntent.tokens, 10).length).toBeGreaterThanOrEqual(5);

      const sbuxTypo = parseSearchIntent('sturbcks');
      const sbuxHits = matchLocalPlaces(localPlaces, sbuxTypo.cleanedQuery, sbuxTypo.tokens, 8);
      expect(sbuxHits.some((m) => m.place.n.toLowerCase().includes('starbucks'))).toBe(true);
    });

    it('ranks exact matches strictly above fuzzy matches and runs indexed queries in under 15ms', () => {
      warmLocalPlacesSearchIndex(localPlaces);

      const ellisExact = parseSearchIntent('ellis bridge');
      const exactCurated = matchCuratedPlaces(popularPlaces, ellisExact.cleanedQuery, ellisExact.tokens);
      expect(exactCurated[0].place.n).toBe('Ellis Bridge');
      expect(exactCurated[0].score).toBe(1000);

      const queries = ['cafe', 'hospital', 'ellis brudge', 'sturbcks', 'kankariya', 'resturant'];
      const t0 = performance.now();
      for (const q of queries) {
        const intent = parseSearchIntent(q);
        matchCuratedPlaces(popularPlaces, intent.cleanedQuery, intent.tokens);
        matchLocalPlaces(localPlaces, intent.cleanedQuery, intent.tokens, 12);
      }
      const elapsedMs = performance.now() - t0;
      expect(elapsedMs).toBeLessThan(90); // 6 full queries combined < 90ms (avg < 15ms/query)
    });

    it('supports residential societies, apartments, flats, townships & commercial complexes cleanly', () => {
      warmLocalPlacesSearchIndex(localPlaces);
      expect(localPlaces.length).toBeGreaterThanOrEqual(4500);

      for (const exactQuery of ['Adhikar Society', 'Amardeep Flats', 'Orchid Elegance', 'Godrej Garden City', 'Shivalik']) {
        const intent = parseSearchIntent(exactQuery);
        const matches = matchLocalPlaces(localPlaces, intent.cleanedQuery, intent.tokens, 8);
        expect(matches.length).toBeGreaterThan(0);
        expect(matches.some((m) => m.place.n.toLowerCase().includes(exactQuery.toLowerCase()))).toBe(true);
      }

      // Phonetic typo match for apartment complex name
      const typoApt = parseSearchIntent('orkid elegance');
      const typoMatches = matchLocalPlaces(localPlaces, typoApt.cleanedQuery, typoApt.tokens, 8);
      expect(typoMatches.some((m) => m.place.n === 'Orchid Elegance')).toBe(true);

      // Category search across societies, flats, and commercial offices
      const socIntent = parseSearchIntent('society');
      expect(matchLocalPlaces(localPlaces, socIntent.cleanedQuery, socIntent.tokens, 12).length).toBeGreaterThanOrEqual(10);

      const flatsIntent = parseSearchIntent('flats');
      expect(matchLocalPlaces(localPlaces, flatsIntent.cleanedQuery, flatsIntent.tokens, 12).length).toBeGreaterThanOrEqual(10);
    });

    it('covers Gandhinagar sectors, government bhavans, corridor townships & societies', () => {
      warmLocalPlacesSearchIndex(localPlaces);

      const gandhinagarLocalCount = localPlaces.filter((p) => p.c[0] >= 23.09).length;
      expect(gandhinagarLocalCount).toBeGreaterThanOrEqual(1400);

      for (const q of [
        'Kudasan',
        'Sargasan Cross Road',
        'Adani Shantigram',
        'Indroda Nature Park',
        'Udyog Bhavan',
        'Zundal',
        'Vavol',
        'Pethapur',
      ]) {
        const intent = parseSearchIntent(q);
        const curated = matchCuratedPlaces(popularPlaces, intent.cleanedQuery, intent.tokens);
        const local = matchLocalPlaces(localPlaces, intent.cleanedQuery, intent.tokens, 8);
        expect(curated.length + local.length).toBeGreaterThan(0);
      }

      // Specific Gandhinagar society / flat entries from OSM corridor download
      for (const localQuery of ['Swagat Rainforest', 'Shukan Villas', 'Urjanagar', 'Karmayogi Bhavan']) {
        const intent = parseSearchIntent(localQuery);
        const hits = matchLocalPlaces(localPlaces, intent.cleanedQuery, intent.tokens, 8);
        expect(hits.length).toBeGreaterThan(0);
      }
    });
  });
});
