import {
  type VercelRequest,
  type VercelResponse,
  AHMEDABAD_BOUNDS,
  applyCorsHeaders,
  checkRateLimit,
  firstQueryValue,
  mapUpstreamStatus,
  resetRateLimitsForTests,
} from './_lib/cors.js';

export { AHMEDABAD_BOUNDS };

interface GeocodeFeature {
  geometry?: {
    coordinates?: [number, number];
  };
  properties?: {
    id?: string | number;
    name?: string;
    label?: string;
    type?: string;
  };
}

interface GeocodeCollection {
  features?: GeocodeFeature[];
  [key: string]: unknown;
}

function formatAsNominatim(geo: unknown) {
  const collection = geo as GeocodeCollection | null | undefined;
  if (collection && Array.isArray(collection.features)) {
    return collection.features.map((f: GeocodeFeature, idx: number) => ({
      place_id: f.properties?.id ?? idx,
      osm_id: f.properties?.id ?? idx,
      osm_type: 'node',
      lat: String(Number.isFinite(f.geometry?.coordinates?.[1]) ? f.geometry?.coordinates?.[1] : 0),
      lon: String(Number.isFinite(f.geometry?.coordinates?.[0]) ? f.geometry?.coordinates?.[0] : 0),
      display_name: f.properties?.label || f.properties?.name || 'Ahmedabad',
      name: f.properties?.name || f.properties?.label || 'Ahmedabad',
      type: f.properties?.type || 'station',
    }));
  }
  return geo;
}

const MAX_CACHE_ENTRIES = 300;
const MAX_QUERY_LENGTH = 200;

// Curated local transit landmarks and stations dictionary for instant zero-latency lookup
interface LocalTransitPoint {
  id: string;
  name: string;
  aliases: string[];
  lat: number;
  lng: number;
  type: 'station' | 'landmark';
}

const LOCAL_TRANSIT_POINTS: LocalTransitPoint[] = [
  // Stations
  { id: 'kalupur', name: 'Kalupur Railway Station', aliases: ['ahmedabad railway station', 'kalupur junction'], lat: 23.0274, lng: 72.6009, type: 'station' },
  { id: 'old_high_court', name: 'Old High Court', aliases: ['ohc', 'high court', 'ashram road interchange'], lat: 23.0375, lng: 72.5695, type: 'station' },
  { id: 'thaltej_gam', name: 'Thaltej Gam', aliases: ['thaltej west'], lat: 23.0569, lng: 72.5029, type: 'station' },
  { id: 'thaltej', name: 'Thaltej', aliases: ['sg highway', 'thaltej cross road'], lat: 23.0503, lng: 72.5165, type: 'station' },
  { id: 'vastral_gam', name: 'Vastral Gam', aliases: ['vastral east terminus'], lat: 23.0031, lng: 72.6685, type: 'station' },
  { id: 'vastral', name: 'Vastral', aliases: ['vastral cross roads'], lat: 23.0045, lng: 72.6565, type: 'station' },
  { id: 'motera_stadium', name: 'Motera Stadium', aliases: ['narendra modi stadium', 'motera cricket stadium'], lat: 23.0926, lng: 72.5975, type: 'station' },
  { id: 'apmc', name: 'APMC', aliases: ['vasna apmc', 'apmc market'], lat: 22.9965, lng: 72.5447, type: 'station' },
  { id: 'sabarmati_railway_station', name: 'Sabarmati Railway Station', aliases: ['sabarmati junction', 'sbt', 'sbib', 'sabarmati railway metro', 'chimnabai bridge'], lat: 23.0695, lng: 72.5863, type: 'station' },
  { id: 'sabarmati', name: 'Sabarmati', aliases: ['sabarmati metro', 'bullet train station', 'hsr', 'sabarmati power house'], lat: 23.0856, lng: 72.5922, type: 'station' },
  { id: 'ranip', name: 'Ranip', aliases: ['rto ranip', 'ranip gsrtc bus stand'], lat: 23.0768, lng: 72.5768, type: 'station' },
  { id: 'gnlu', name: 'GNLU', aliases: ['gujarat national law university', 'gnlu gandhinagar'], lat: 23.1608, lng: 72.6377, type: 'station' },
  { id: 'gift_city', name: 'GIFT City', aliases: ['gift city gandhinagar', 'gujarat international finance tec-city'], lat: 23.1593, lng: 72.6844, type: 'station' },
  { id: 'infocity', name: 'Infocity', aliases: ['infocity gandhinagar', 'tcs gandhinagar', 'da-iict'], lat: 23.1937, lng: 72.6318, type: 'station' },
  { id: 'sachivalaya', name: 'Sachivalaya', aliases: ['new sachivalaya', 'swarnim sankul', 'gandhinagar secretariat'], lat: 23.2151, lng: 72.6588, type: 'station' },
  { id: 'akshardham', name: 'Akshardham', aliases: ['akshardham temple gandhinagar', 'baps akshardham'], lat: 23.2237, lng: 72.6642, type: 'station' },
  { id: 'mahatma_mandir', name: 'Mahatma Mandir', aliases: ['mahatma mandir convention centre', 'gandhinagar railway station'], lat: 23.2339, lng: 72.6339, type: 'station' },
  { id: 'koteshwar_road', name: 'Koteshwar Road', aliases: ['koteshwar', 'motera koteshwar'], lat: 23.1031, lng: 72.6025, type: 'station' },
  { id: 'gujarat_university', name: 'Gujarat University', aliases: ['gu campus', 'ld engineering college'], lat: 23.0372, lng: 72.5458, type: 'station' },
  { id: 'paldi', name: 'Paldi', aliases: ['nid paldi', 'kocharab ashram', 'paldi bus station'], lat: 23.0134, lng: 72.5645, type: 'station' },
  { id: 'pdpu', name: 'PDPU (PDEU)', aliases: ['pandit deendayal energy university', 'pdpu gandhinagar'], lat: 23.1578, lng: 72.6612, type: 'station' },
  { id: 'sector_1', name: 'Sector-1', aliases: ['sector 1 gandhinagar'], lat: 23.2049, lng: 72.6432, type: 'station' },
  { id: 'sector_10a', name: 'Sector-10A', aliases: ['sector 10a gandhinagar'], lat: 23.2115, lng: 72.6502, type: 'station' },
  { id: 'sector_16', name: 'Sector 16', aliases: ['sector 16 gandhinagar'], lat: 23.2339, lng: 72.6502, type: 'station' },
  { id: 'sector_24', name: 'Sector 24', aliases: ['sector 24 gandhinagar'], lat: 23.2385, lng: 72.6415, type: 'station' },
  { id: 'kankaria_east', name: 'Kankaria East', aliases: ['kankaria lake', 'kankaria zoo', 'nagina wadi'], lat: 23.0084, lng: 72.6038, type: 'station' },

  // Prominent Gandhinagar & Ahmedabad Landmarks, Bridges & Dining
  { id: 'helipad_exhibition', name: 'Helipad Exhibition Centre', aliases: ['helipad ground', 'vibrant gujarat venue'], lat: 23.2378, lng: 72.6395, type: 'landmark' },
  { id: 'iit_gandhinagar', name: 'IIT Gandhinagar', aliases: ['iitgn', 'palaj campus'], lat: 23.2114, lng: 72.6841, type: 'landmark' },
  { id: 'svpia_airport', name: 'Sardar Vallabhbhai Patel International Airport', aliases: ['ahmedabad airport', 'svpia', 'terminal 1', 'terminal 2', 't1', 't2'], lat: 23.0780, lng: 72.6256, type: 'landmark' },
  { id: 'science_city', name: 'Gujarat Science City', aliases: ['science city ahmedabad', 'science city road'], lat: 23.0777, lng: 72.4944, type: 'landmark' },
  { id: 'law_garden', name: 'Law Garden', aliases: ['law garden night market', 'ellisbridge'], lat: 23.0256, lng: 72.5589, type: 'landmark' },
  { id: 'sabarmati_ashram', name: 'Sabarmati Ashram', aliases: ['gandhi ashram', 'satyagraha ashram'], lat: 23.0607, lng: 72.5809, type: 'landmark' },
  { id: 'atal_bridge', name: 'Atal Pedestrian Bridge', aliases: ['atal bridge', 'atal foot over bridge', 'flower park bridge'], lat: 23.0165, lng: 72.5754, type: 'landmark' },
  { id: 'ellis_bridge', name: 'Ellis Bridge', aliases: ['ellis bridge ahmedabad', 'swami vivekananda bridge'], lat: 23.0222, lng: 72.5758, type: 'landmark' },
  { id: 'nehru_bridge', name: 'Nehru Bridge', aliases: ['nehru bridge ashram road'], lat: 23.0267, lng: 72.5740, type: 'landmark' },
  { id: 'sardar_bridge', name: 'Sardar Bridge', aliases: ['sardar bridge jamalpur', 'sardar patel bridge'], lat: 23.0110, lng: 72.5750, type: 'landmark' },
  { id: 'manek_chowk', name: 'Manek Chowk', aliases: ['manek chowk night food market', 'khau gali old city'], lat: 23.0232, lng: 72.5890, type: 'landmark' },
  { id: 'palladium_mall', name: 'Palladium Mall Ahmedabad', aliases: ['palladium mall', 'phoenix marketcity'], lat: 23.0581, lng: 72.5209, type: 'landmark' },
  { id: 'acropolis_mall', name: 'Acropolis Mall', aliases: ['acropolis mall thaltej', 'pvr acropolis'], lat: 23.0491, lng: 72.5161, type: 'landmark' },
  { id: 'iscon_mall', name: 'Iscon Mega Mall', aliases: ['iscon circle', 'sg road iscon'], lat: 23.0305, lng: 72.5071, type: 'landmark' },
  { id: 'sindhu_bhavan', name: 'Sindhu Bhavan Road (SBR)', aliases: ['sbr', 'sindhu bhavan', 'cafes sindhu bhavan'], lat: 23.0405, lng: 72.5039, type: 'landmark' },
  { id: 'agashiye', name: 'Agashiye Restaurant', aliases: ['house of mg', 'agashiye thali'], lat: 23.0270, lng: 72.5816, type: 'landmark' },
  { id: 'swati_snacks', name: 'Swati Snacks', aliases: ['swati snacks law garden'], lat: 23.0244, lng: 72.5590, type: 'landmark' },
  { id: 'vaishnodevi_circle', name: 'Vaishnodevi Circle', aliases: ['sg highway vaishnodevi', 'nirma university'], lat: 23.1377, lng: 72.5438, type: 'landmark' },
  { id: 'swarnim_park', name: 'Swarnim Park Gandhinagar', aliases: ['central park gandhinagar', 'vidhan sabha park'], lat: 23.2246, lng: 72.6457, type: 'landmark' },
  { id: 'indroda_park', name: 'Indroda Nature Park', aliases: ['indroda park', 'dinosaur park gandhinagar', 'geer foundation'], lat: 23.1928, lng: 72.6505, type: 'landmark' },
  { id: 'udyog_bhavan', name: 'Udyog Bhavan Gandhinagar', aliases: ['udyog bhavan', 'karmayogi bhavan', 'sector 11 gandhinagar'], lat: 23.2224, lng: 72.6466, type: 'landmark' },
  { id: 'adani_shantigram', name: 'Adani Shantigram', aliases: ['shantigram township', 'shantigram sg highway'], lat: 23.1613, lng: 72.5343, type: 'landmark' },
  { id: 'sargasan', name: 'Sargasan Cross Road', aliases: ['sargasan', 'sargasan gandhinagar'], lat: 23.1929, lng: 72.6155, type: 'landmark' },
  { id: 'kudasan', name: 'Kudasan', aliases: ['kudasan gandhinagar', 'reliance cross road'], lat: 23.1704, lng: 72.6234, type: 'landmark' },
  { id: 'adalaj', name: 'Adalaj Stepwell (Ni Vav)', aliases: ['adalaj', 'adalaj ni vav', 'trimandir adalaj'], lat: 23.1653, lng: 72.5808, type: 'landmark' },
  { id: 'zundal', name: 'Zundal', aliases: ['zundal circle', 'zundal ring road'], lat: 23.1354, lng: 72.5821, type: 'landmark' },
  { id: 'bhat_ipr', name: 'Bhat (IPR & Apollo)', aliases: ['bhat circle', 'ipr bhat', 'agora mall bhat'], lat: 23.1027, lng: 72.6329, type: 'landmark' },
  { id: 'vavol', name: 'Vavol Gandhinagar', aliases: ['vavol', 'pethapur'], lat: 23.2270, lng: 72.6226, type: 'landmark' },
];

function findLocalMatches(query: string, limit = 6): LocalTransitPoint[] {
  const q = query.toLowerCase().trim();
  if (!q) return [];

  const exact: LocalTransitPoint[] = [];
  const partial: LocalTransitPoint[] = [];

  for (const pt of LOCAL_TRANSIT_POINTS) {
    const nameLower = pt.name.toLowerCase();
    if (nameLower === q || pt.aliases.some(a => a.toLowerCase() === q)) {
      exact.push(pt);
    } else if (
      nameLower.includes(q) ||
      q.includes(nameLower) ||
      pt.aliases.some(a => a.toLowerCase().includes(q) || q.includes(a.toLowerCase()))
    ) {
      partial.push(pt);
    }
  }

  return [...exact, ...partial].slice(0, limit);
}

// In-memory cache for warm instances
interface CacheEntry {
  timestamp: number;
  data: unknown;
}

const cache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

function setBoundedCache(key: string, data: unknown): void {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, { timestamp: Date.now(), data });
}

export function resetGeocodeStateForTests(): void {
  cache.clear();
  lastNominatimTimestamp = 0;
  resetRateLimitsForTests();
}

// Upstream rate limit throttling for OSM Nominatim fallback (~1 req/sec)
let lastNominatimTimestamp = 0;
const NOMINATIM_INTERVAL_MS = 1000;

async function throttleNominatim(): Promise<void> {
  const now = Date.now();
  const timeSinceLast = now - lastNominatimTimestamp;
  lastNominatimTimestamp = now;
  if (timeSinceLast < NOMINATIM_INTERVAL_MS) {
    await new Promise(resolve => setTimeout(resolve, NOMINATIM_INTERVAL_MS - timeSinceLast));
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const { originAllowed } = applyCorsHeaders(req, res, 'GET, OPTIONS');

  if (!originAllowed) {
    return res.status(403).json({ error: 'Origin not allowed' });
  }

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (Array.isArray(req.query.q) || Array.isArray(req.query.text) || Array.isArray(req.query.format)) {
    return res.status(400).json({ error: 'Invalid duplicate query parameters' });
  }

  const queryRaw = firstQueryValue(req.query.q) || firstQueryValue(req.query.text);
  const formatParam = firstQueryValue(req.query.format);
  if (!queryRaw.trim()) {
    return res.status(400).json({ error: 'Missing required query parameter: q or text' });
  }

  const queryStr = queryRaw.trim();
  if (queryStr.length > MAX_QUERY_LENGTH) {
    return res.status(400).json({ error: 'Query parameter exceeds maximum length' });
  }
  const cacheKey = queryStr.toLowerCase();

  // Edge cache headers for all successful responses
  const edgeCacheHeader = 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800';

  // 1. Check in-memory cache
  const cached = cache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    res.setHeader('Cache-Control', edgeCacheHeader);
    res.setHeader('X-Cache', 'HIT');
    const outData = formatParam === 'nominatim' ? formatAsNominatim(cached.data) : cached.data;
    return res.status(200).json(outData);
  }

  // 2. High-confidence local station and landmark matching (Instant, 0 upstream cost)
  const localMatches = findLocalMatches(queryStr);
  if (localMatches.length > 0) {
    const localResult = {
      type: 'FeatureCollection',
      features: localMatches.map((m) => ({
        type: 'Feature',
        geometry: {
          type: 'Point',
          coordinates: [m.lng, m.lat],
        },
        properties: {
          id: m.id,
          label: m.name,
          name: m.name,
          source: 'local_transit_matcher',
          confidence: 1.0,
          type: m.type,
        },
      })),
    };

    setBoundedCache(cacheKey, localResult);
    res.setHeader('Cache-Control', edgeCacheHeader);
    res.setHeader('X-Source', 'local_matcher');
    const outData = formatParam === 'nominatim' ? formatAsNominatim(localResult) : localResult;
    return res.status(200).json(outData);
  }

  if (!checkRateLimit(req, 'geocode', 40)) {
    res.setHeader('Retry-After', '60');
    return res.status(429).json({ error: 'Rate limit exceeded. Please try again shortly.' });
  }

  // 3. OpenRouteService geocoding bounded to Ahmedabad/Gandhinagar region
  const apiKey = process.env.ORS_API_KEY;
  if (apiKey) {
    try {
      const peliasUrl = new URL('https://api.openrouteservice.org/geocode/search');
      peliasUrl.searchParams.set('text', queryStr);
      peliasUrl.searchParams.set('boundary.circle.lat', '23.0225');
      peliasUrl.searchParams.set('boundary.circle.lon', '72.5714');
      peliasUrl.searchParams.set('boundary.circle.radius', '25'); // 25 km covers Ahmedabad & Gandhinagar
      peliasUrl.searchParams.set('size', '8');

      const response = await fetch(peliasUrl.toString(), {
        headers: {
          Authorization: apiKey,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(5000),
      });

      if (response.ok) {
        const data = await response.json();
        setBoundedCache(cacheKey, data);
        res.setHeader('Cache-Control', edgeCacheHeader);
        res.setHeader('X-Source', 'openrouteservice');
        const outData = formatParam === 'nominatim' ? formatAsNominatim(data) : data;
        return res.status(200).json(outData);
      }
    } catch (err) {
      console.warn('ORS Geocode failed, falling back to OSM Nominatim:', err);
    }
  }

  // 4. Rate-limited Nominatim fallback bounded to Ahmedabad–Gandhinagar coordinates
  try {
    await throttleNominatim();
    const nominatimUrl = new URL('https://nominatim.openstreetmap.org/search');
    nominatimUrl.searchParams.set('q', queryStr);
    nominatimUrl.searchParams.set('format', 'geojson');
    nominatimUrl.searchParams.set('viewbox', `${AHMEDABAD_BOUNDS.minLng},${AHMEDABAD_BOUNDS.maxLat},${AHMEDABAD_BOUNDS.maxLng},${AHMEDABAD_BOUNDS.minLat}`);
    nominatimUrl.searchParams.set('bounded', '1');
    nominatimUrl.searchParams.set('addressdetails', '1');
    nominatimUrl.searchParams.set('limit', '5');
    nominatimUrl.searchParams.set('email', 'contact@ahmedabadmetro.site');

    const userAgent = process.env.NOMINATIM_USER_AGENT || 'AhmedabadMetroApp/1.0 (contact@ahmedabadmetro.site)';
    const response = await fetch(nominatimUrl.toString(), {
      headers: {
        'User-Agent': userAgent,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(5000),
    });

    if (response.ok) {
      const data = await response.json();
      setBoundedCache(cacheKey, data);
      res.setHeader('Cache-Control', edgeCacheHeader);
      res.setHeader('X-Source', 'nominatim');
      const outData = formatParam === 'nominatim' ? formatAsNominatim(data) : data;
      return res.status(200).json(outData);
    }

    return res.status(mapUpstreamStatus(response.status)).json({ error: 'Geocoding upstream service unavailable' });
  } catch (error) {
    console.error('All geocoding providers failed:', error);
    return res.status(500).json({ error: 'Failed to geocode query' });
  }
}
