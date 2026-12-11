import { stations, type Station } from '../data/metroData.ts';
import { popularPlaces, POPULAR_PLACE_LABELS, type PopularPlace } from '../data/popularPlaces.ts';

export interface NearestStationMatch {
  station: Station;
  distanceKm: number;
  lastMileMode: 'walk' | 'auto';
  lastMileMins: number;
}

export interface EnrichedLandmark {
  slug: string;
  place: PopularPlace;
  categoryLabel: string;
  primary: NearestStationMatch;
  secondary: NearestStationMatch | null;
}

const SLUG_OVERRIDES: Record<string, string> = {
  'Sardar Vallabhbhai Patel International Airport (SVPIA)': 'ahmedabad-airport-svpia',
  'Ahmedabad Junction Railway Station (Kalupur)': 'kalupur-railway-station',
  'Sabarmati Bullet Train Terminal (HSR)': 'sabarmati-bullet-train-terminal',
  'Gandhinagar Capital Railway Station (The Leela)': 'gandhinagar-capital-railway-station',
  'Geeta Mandir Bus Stand (GSRTC Central)': 'geeta-mandir-bus-stand',
  'Ranip Bus Terminal (GSRTC Sub-Terminal)': 'ranip-bus-terminal',
  'Narendra Modi Stadium (Motera)': 'narendra-modi-stadium',
  'Sardar Patel Stadium (Navrangpura)': 'sardar-patel-stadium-navrangpura',
  'Ahmedabad One Mall (Alpha One)': 'ahmedabad-one-mall',
  'IIM Ahmedabad (IIMA)': 'iim-ahmedabad',
  'IIT Gandhinagar (IITGN)': 'iit-gandhinagar',
  'DA-IICT (Dhirubhai Ambani Institute)': 'daiict-gandhinagar',
  'Pandit Deendayal Energy University (PDEU / PDPU)': 'pdeu-pdpu-gandhinagar',
  'Gujarat National Law University (GNLU)': 'gnlu-gandhinagar',
  'National Forensic Sciences University (NFSU)': 'nfsu-gandhinagar',
  'Physical Research Laboratory (PRL)': 'prl-ahmedabad',
  'Space Applications Centre (ISRO SAC)': 'isro-sac-ahmedabad',
  'Sindhu Bhavan Road (SBR)': 'sindhu-bhavan-road',
  'Akshardham Temple Gandhinagar': 'akshardham-temple-gandhinagar',
  'Adalaj Stepwell (Adalaj ni Vav)': 'adalaj-stepwell',
  'Civil Hospital Ahmedabad & BJ Medical': 'civil-hospital-ahmedabad',
  'Swarnim Sankul (CM Office & Cabinet)': 'swarnim-sankul-sachivalaya',
  'Gujarat Vidhan Sabha (Legislative Assembly)': 'gujarat-vidhan-sabha',
  'Gujarat Secretariat (Sachivalaya)': 'gujarat-secretariat-sachivalaya',
  'Ahmedabad Management Association (AMA) & ATIRA': 'ama-atira-vastrapur',
  'GIFT City (Fintech Hub)': 'gift-city-fintech-hub',
  'Indroda Nature Park (Dinosaur Park)': 'indroda-nature-park',
  'Sidi Bashir Mosque (Shaking Minarets)': 'shaking-minarets-sidi-bashir',
};

const SLUG_ALIASES: Record<string, string> = {
  'ahmedabad-airport': 'ahmedabad-airport-svpia',
  'svpia-airport': 'ahmedabad-airport-svpia',
  'kalupur-station': 'kalupur-railway-station',
  'kankaria-lake': 'kankaria-lakefront',
  'science-city': 'gujarat-science-city',
  'alpha-one-mall': 'ahmedabad-one-mall',
  'palladium-mall': 'palladium-mall-phoenix-marketcity',
  'akshardham': 'akshardham-temple-gandhinagar',
  'akshardham-temple': 'akshardham-temple-gandhinagar',
  'adalaj-ni-vav': 'adalaj-stepwell',
  'iima': 'iim-ahmedabad',
  'iitgn': 'iit-gandhinagar',
  'daiict': 'daiict-gandhinagar',
  'da-iict': 'daiict-gandhinagar',
  'pdpu': 'pdeu-pdpu-gandhinagar',
  'pdeu': 'pdeu-pdpu-gandhinagar',
  'nfsu': 'nfsu-gandhinagar',
  'isro': 'isro-sac-ahmedabad',
  'sbr': 'sindhu-bhavan-road',
  'civil-hospital': 'civil-hospital-ahmedabad',
  'geeta-mandir': 'geeta-mandir-bus-stand',
  'sabarmati-bullet-train': 'sabarmati-bullet-train-terminal',
};

function haversineKm(c1: [number, number], c2: [number, number]): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(c2[0] - c1[0]);
  const dLon = toRad(c2[1] - c1[1]);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(c1[0])) * Math.cos(toRad(c2[0])) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function placeToSlug(name: string): string {
  if (SLUG_OVERRIDES[name]) return SLUG_OVERRIDES[name];
  return name
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function estimateLastMile(distKm: number): { mode: 'walk' | 'auto'; mins: number } {
  const roadKm = distKm * 1.25;
  if (roadKm <= 1.0) {
    return { mode: 'walk', mins: Math.max(2, Math.round(roadKm * 12)) };
  }
  return { mode: 'auto', mins: Math.max(4, Math.round(roadKm * 2.8)) };
}

let cachedLandmarks: EnrichedLandmark[] | null = null;
let cachedBySlug: Map<string, EnrichedLandmark> | null = null;

export function getAllEnrichedLandmarks(): EnrichedLandmark[] {
  if (cachedLandmarks) return cachedLandmarks;

  const operationalStations = Object.values(stations).filter((s) => !s.isWIP);
  const usedSlugs = new Set<string>();
  const list: EnrichedLandmark[] = [];
  const bySlug = new Map<string, EnrichedLandmark>();

  for (const place of popularPlaces) {
    const rawSlug = placeToSlug(place.n);
    const slug = usedSlugs.has(rawSlug) ? `${rawSlug}-${place.t}` : rawSlug;
    usedSlugs.add(slug);

    const ranked = operationalStations
      .map((st) => ({
        station: st,
        distanceKm: Math.round(haversineKm(place.c, st.coordinates) * 10) / 10,
      }))
      .sort((a, b) => a.distanceKm - b.distanceKm);

    let primaryItem = ranked[0];
    if (place.s && stations[place.s]) {
      const designated = ranked.find((item) => item.station.id === place.s);
      if (designated) primaryItem = designated;
    }

    const secondaryItem = ranked.find((item) => item.station.id !== primaryItem.station.id) || null;
    const primaryLastMile = estimateLastMile(primaryItem.distanceKm);

    const entry: EnrichedLandmark = {
      slug,
      place,
      categoryLabel: POPULAR_PLACE_LABELS[place.t],
      primary: {
        station: primaryItem.station,
        distanceKm: primaryItem.distanceKm,
        lastMileMode: primaryLastMile.mode,
        lastMileMins: primaryLastMile.mins,
      },
      secondary: secondaryItem
        ? (() => {
            const secLastMile = estimateLastMile(secondaryItem.distanceKm);
            return {
              station: secondaryItem.station,
              distanceKm: secondaryItem.distanceKm,
              lastMileMode: secLastMile.mode,
              lastMileMins: secLastMile.mins,
            };
          })()
        : null,
    };

    list.push(entry);
    bySlug.set(slug, entry);
  }

  cachedLandmarks = list;
  cachedBySlug = bySlug;
  return list;
}

export function getLandmarkBySlug(slug: string): EnrichedLandmark | null {
  if (!slug) return null;
  getAllEnrichedLandmarks();
  const normalized = slug.toLowerCase().trim().replace(/\/+$/, '');
  const resolved = SLUG_ALIASES[normalized] || normalized;
  return cachedBySlug?.get(resolved) || null;
}

export function getLandmarksNearStation(stationId: string, limit = 6): EnrichedLandmark[] {
  return getAllEnrichedLandmarks()
    .filter((item) => item.primary.station.id === stationId || item.secondary?.station.id === stationId)
    .sort((a, b) => {
      const distA = a.primary.station.id === stationId ? a.primary.distanceKm : (a.secondary?.distanceKm ?? 99);
      const distB = b.primary.station.id === stationId ? b.primary.distanceKm : (b.secondary?.distanceKm ?? 99);
      return distA - distB;
    })
    .slice(0, limit);
}

export function buildLandmarkSeoMeta(landmark: EnrichedLandmark): {
  title: string;
  description: string;
  h1: string;
} {
  const shortPlace = landmark.place.n.replace(/\s*\([^)]*\)\s*$/, '').trim() || landmark.place.n;
  const stName = landmark.primary.station.name;
  const distStr = `${landmark.primary.distanceKm} km`;

  const candidateLong = `Nearest Metro Station to ${shortPlace} (${stName} · ${distStr}) | AhmMetro`;
  const title =
    candidateLong.length <= 68
      ? candidateLong
      : `Nearest Metro to ${shortPlace} (${stName}) | AhmMetro`;

  const modeNote =
    landmark.primary.lastMileMode === 'walk'
      ? `~${landmark.primary.lastMileMins} min walk`
      : `~${landmark.primary.lastMileMins} min auto/cab`;

  const description = `Nearest metro station to ${landmark.place.n} is ${stName} (${distStr}, ${modeNote}). Check ticket fares from Kalupur, Thaltej & Paldi, timings, gates, and live trains.`;
  const h1 = `Nearest Metro Station to ${landmark.place.n}`;

  return { title, description, h1 };
}
