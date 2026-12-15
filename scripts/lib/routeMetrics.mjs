import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stations } from '../../src/data/metroData.ts';
import { NETWORK_FARE_MATRIX, ALL_STATIONS_INDEX } from '../../src/data/fareData.ts';
import { LINE_TIMINGS, CORRIDOR_TIMINGS, REVERSE_CORRIDOR_TIMINGS } from '../../src/data/segmentTimings.ts';
import { stationToSlug, routeToSlug, METRO_LINES, getRoutePriorityRank, isPriorityTravelRoute } from '../../src/lib/seoRoutes.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
export const TIMETABLE_PATH = path.join(PROJECT_ROOT, 'src', 'data', 'timetableFromExcel.generated.json');

export const CORRIDORS = {
  blue: LINE_TIMINGS.blue.stations,
  red: LINE_TIMINGS.red.stations,
  green: LINE_TIMINGS.green.stations,
  purple: LINE_TIMINGS.purple.stations,
};

export const LINE_DISPLAY_NAMES = {
  en: {
    blue: METRO_LINES.blue.name,
    red: METRO_LINES.red.name,
    green: METRO_LINES.green.name,
    purple: METRO_LINES.purple.name,
  },
  gu: {
    blue: METRO_LINES.blue.nameGu,
    red: METRO_LINES.red.nameGu,
    green: METRO_LINES.green.nameGu,
    purple: METRO_LINES.purple.nameGu,
  },
  hi: {
    blue: METRO_LINES.blue.nameHi,
    red: METRO_LINES.red.nameHi,
    green: METRO_LINES.green.nameHi,
    purple: METRO_LINES.purple.nameHi,
  },
};

export const HIGH_DEMAND_HUBS = new Set([
  'thaltej_gam',
  'thaltej',
  'gujarat_university',
  'old_high_court',
  'kalupur',
  'kankaria_east',
  'vastral_gam',
  'apmc',
  'paldi',
  'ranip',
  'sabarmati_railway_station',
  'sabarmati',
  'motera_stadium',
  'koteshwar_road',
  'gnlu',
  'infocity',
  'sector_1',
  'sachivalaya',
  'akshardham',
  'mahatma_mandir',
  'pdpu',
  'gift_city',
]);

function haversineKm(c1, c2) {
  const R = 6371;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(c2[0] - c1[0]);
  const dLon = toRad(c2[1] - c1[1]);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(c1[0])) * Math.cos(toRad(c2[0])) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function timeToMins(hhmm) {
  if (!hhmm) return 0;
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function minsToTime(mins) {
  if (mins === null || mins === undefined) return '06:20 AM';
  const h = Math.floor(mins / 60) % 24;
  const m = mins % 60;
  const period = h >= 12 ? 'PM' : 'AM';
  const displayH = h % 12 || 12;
  const displayM = String(m).padStart(2, '0');
  return `${String(displayH).padStart(2, '0')}:${displayM} ${period}`;
}

export function loadTimetable() {
  return JSON.parse(fs.readFileSync(TIMETABLE_PATH, 'utf8'));
}

/**
 * Aggregates weekday/Sunday first/last train & trip counts for all 54 stations,
 * and pre-indexes direct scheduled segments from timetableFromExcel.generated.json.
 */
export function buildNetworkStats(timetable = loadTimetable()) {
  const stationStats = {};
  for (const [id, st] of Object.entries(stations)) {
    stationStats[id] = {
      id,
      slug: stationToSlug(id),
      name: st.name,
      nameGu: st.nameGu || st.name,
      nameHi: st.nameHi || st.name,
      lines: st.lines,
      isUnderground: Boolean(st.isUnderground),
      isInterchange: Boolean(st.isInterchange),
      coordinates: st.coordinates,
      firstTrainWeekday: null,
      lastTrainWeekday: null,
      firstTrainSunday: null,
      lastTrainSunday: null,
      dailyTripsWeekday: 0,
      dailyTripsSunday: 0,
    };
  }

  // Track scheduled direct pairs (captures through-running Red<->Yellow/Purple trains)
  const directPairs = new Map();

  for (const trip of timetable.trainSchedules) {
    const startMins = timeToMins(trip.startTime);
    const isMonFri = !trip.dayType || trip.dayType === 'Mon-Fri';
    const isMonSat = trip.dayType !== 'Sunday';
    // Red, Yellow (green), and Purple lines operate their same schedule on Sundays as well (matches timetable.ts)
    const runsSunday = trip.dayType === 'Sunday' || (trip.line !== 'blue' && isMonFri);

    for (let idx = 0; idx < trip.stations.length; idx++) {
      const stId = trip.stations[idx];
      const stat = stationStats[stId];
      if (!stat) continue;

      const depMins = startMins + trip.stationTimes[idx];
      // Count only boardable departures (exclude arrival at terminal station, matching getServiceWindow in timetable.ts)
      if (idx < trip.stations.length - 1) {
        if (runsSunday) {
          stat.dailyTripsSunday++;
          if (stat.firstTrainSunday === null || depMins < stat.firstTrainSunday) {
            stat.firstTrainSunday = depMins;
          }
          if (stat.lastTrainSunday === null || depMins > stat.lastTrainSunday) {
            stat.lastTrainSunday = depMins;
          }
        }
        if (isMonFri) {
          stat.dailyTripsWeekday++;
        }
        if (isMonSat) {
          if (stat.firstTrainWeekday === null || depMins < stat.firstTrainWeekday) {
            stat.firstTrainWeekday = depMins;
          }
          if (stat.lastTrainWeekday === null || depMins > stat.lastTrainWeekday) {
            stat.lastTrainWeekday = depMins;
          }
        }
      }
      if (isMonSat) {

        for (let j = idx + 1; j < trip.stations.length; j++) {
          const toId = trip.stations[j];
          const key = `${stId}->${toId}`;
          const dur = Math.max(1, trip.stationTimes[j] - trip.stationTimes[idx]);
          const existing = directPairs.get(key);
          if (!existing) {
            directPairs.set(key, {
              line: trip.line,
              travelMins: dur,
              stations: trip.stations.slice(idx, j + 1),
              tripCount: 1,
            });
          } else {
            existing.tripCount++;
            if (dur < existing.travelMins) {
              existing.travelMins = dur;
              existing.stations = trip.stations.slice(idx, j + 1);
            }
          }
        }
      }
    }
  }

  return { stationStats, directPairs };
}

const TIMING_SEQUENCES = [
  LINE_TIMINGS.blue,
  LINE_TIMINGS.red,
  LINE_TIMINGS.green,
  LINE_TIMINGS.purple,
  CORRIDOR_TIMINGS.apmcToGnlu,
  CORRIDOR_TIMINGS.apmcToSachivalaya,
  CORRIDOR_TIMINGS.apmcToMahatmaMandir,
  CORRIDOR_TIMINGS.apmcToGift,
  REVERSE_CORRIDOR_TIMINGS.gnluToApmc,
  REVERSE_CORRIDOR_TIMINGS.sachivalayaToApmc,
  REVERSE_CORRIDOR_TIMINGS.mahatmaMandirToApmc,
  REVERSE_CORRIDOR_TIMINGS.giftToApmc,
];

function getSegmentTiming(fromId, toId) {
  for (const seq of TIMING_SEQUENCES) {
    const i = seq.stations.indexOf(fromId);
    const j = seq.stations.indexOf(toId);
    if (i !== -1 && j !== -1 && i !== j) {
      if (i < j) {
        return {
          minutes: Math.max(1, seq.arrivalMinutes[j] - seq.arrivalMinutes[i]),
          stations: seq.stations.slice(i, j + 1),
        };
      }
      // Reverse along same line sequence
      const total = seq.arrivalMinutes[i] - seq.arrivalMinutes[j];
      return {
        minutes: Math.max(1, total),
        stations: seq.stations.slice(j, i + 1).reverse(),
      };
    }
  }
  return null;
}

function getLineDirection(fromId, toId) {
  for (const [line, list] of Object.entries(CORRIDORS)) {
    const i = list.indexOf(fromId);
    const j = list.indexOf(toId);
    if (i !== -1 && j !== -1) {
      const terminalId = i < j ? list[list.length - 1] : list[0];
      return {
        line,
        lineName: METRO_LINES[line]?.name || line,
        terminalName: stations[terminalId]?.name || terminalId,
      };
    }
  }
  // Fallback for Red <-> Yellow direct corridor
  const redOrGreen = getSegmentTiming(fromId, toId);
  if (redOrGreen) {
    const fromIsGreen = CORRIDORS.green.includes(fromId) && fromId !== 'koteshwar_road';
    const toNorth = (LINE_TIMINGS.red.stations.indexOf(fromId) !== -1 && CORRIDORS.green.includes(toId));
    return {
      line: fromIsGreen ? 'green' : 'red',
      lineName: fromIsGreen ? METRO_LINES.green.name : METRO_LINES.red.name,
      terminalName: toNorth ? 'Mahatma Mandir' : 'APMC',
    };
  }
  return { line: 'blue', lineName: 'Ahmedabad Metro', terminalName: 'Terminal' };
}

/**
 * Computes exact stops, real timetable/segment travel time, and interchange protocol
 * for any origin/destination pair in O(1) after buildNetworkStats().
 */
export function computeRouteDetails(fromId, toId, stationStats, directPairs) {
  const fromSt = stationStats[fromId];
  const toSt = stationStats[toId];
  const fromIdx = ALL_STATIONS_INDEX[fromId];
  const toIdx = ALL_STATIONS_INDEX[toId];

  const fare = fromIdx !== undefined && toIdx !== undefined ? NETWORK_FARE_MATRIX[fromIdx][toIdx] || 20 : 20;
  const discountFare = (Math.round(fare * 0.9 * 10) / 10).toFixed(2);
  const firstTrain = minsToTime(fromSt.firstTrainWeekday || 380);
  const lastTrain = minsToTime(fromSt.lastTrainWeekday || 1320);
  const destFirstTrain = minsToTime(toSt.firstTrainWeekday || 380);
  const destLastTrain = minsToTime(toSt.lastTrainWeekday || 1320);

  const direct = directPairs.get(`${fromId}->${toId}`);
  const sameLineSeq = getSegmentTiming(fromId, toId);

  let isDirect = false;
  let interchange = null;
  let interchanges = [];
  let pathStationIds = [];
  let travelTimeMins = 0;

  if (direct && direct.tripCount > 0) {
    isDirect = true;
    pathStationIds = direct.stations;
    travelTimeMins = direct.travelMins;
  } else if (sameLineSeq && (CORRIDORS.blue.includes(fromId) && CORRIDORS.blue.includes(toId) ||
    CORRIDORS.red.includes(fromId) && CORRIDORS.red.includes(toId) ||
    CORRIDORS.green.includes(fromId) && CORRIDORS.green.includes(toId) ||
    CORRIDORS.purple.includes(fromId) && CORRIDORS.purple.includes(toId))) {
    isDirect = true;
    pathStationIds = sameLineSeq.stations;
    travelTimeMins = sameLineSeq.minutes;
  } else {
    const fromBlue = CORRIDORS.blue.includes(fromId);
    const toBlue = CORRIDORS.blue.includes(toId);
    const fromRed = CORRIDORS.red.includes(fromId);
    const toRed = CORRIDORS.red.includes(toId);
    const fromGreen = CORRIDORS.green.includes(fromId);
    const toGreen = CORRIDORS.green.includes(toId);
    const fromPurple = CORRIDORS.purple.includes(fromId) && fromId !== 'gnlu';
    const toPurple = CORRIDORS.purple.includes(toId) && toId !== 'gnlu';

    if ((fromBlue && toRed) || (fromRed && toBlue)) {
      const l1 = getSegmentTiming(fromId, 'old_high_court');
      const l2 = getSegmentTiming('old_high_court', toId);
      interchange = 'Old High Court';
      interchanges = ['Old High Court'];
      pathStationIds = [...(l1?.stations || [fromId, 'old_high_court']), ...(l2?.stations?.slice(1) || [toId])];
      travelTimeMins = (l1?.minutes || 10) + (l2?.minutes || 10) + 3;
    } else if (fromBlue && toGreen) {
      const l1 = getSegmentTiming(fromId, 'old_high_court');
      const l2 = directPairs.get(`old_high_court->${toId}`) || getSegmentTiming('old_high_court', toId);
      if (l2) {
        interchange = 'Old High Court';
        interchanges = ['Old High Court'];
        const l2Stations = l2.stations || [];
        const l2Mins = l2.travelMins ?? l2.minutes ?? 25;
        pathStationIds = [...(l1?.stations || [fromId, 'old_high_court']), ...l2Stations.slice(1)];
        travelTimeMins = (l1?.minutes || 10) + l2Mins + 3;
      } else {
        const legRed = getSegmentTiming('old_high_court', 'koteshwar_road');
        const legGreen = getSegmentTiming('koteshwar_road', toId);
        interchange = 'Old High Court & Koteshwar Road';
        interchanges = ['Old High Court', 'Koteshwar Road'];
        pathStationIds = [
          ...(l1?.stations || [fromId, 'old_high_court']),
          ...(legRed?.stations?.slice(1) || ['koteshwar_road']),
          ...(legGreen?.stations?.slice(1) || [toId]),
        ];
        travelTimeMins = (l1?.minutes || 10) + (legRed?.minutes || 19) + (legGreen?.minutes || 15) + 6;
      }
    } else if (fromGreen && toBlue) {
      const l1 = directPairs.get(`${fromId}->old_high_court`) || getSegmentTiming(fromId, 'old_high_court');
      const l2 = getSegmentTiming('old_high_court', toId);
      if (l1) {
        interchange = 'Old High Court';
        interchanges = ['Old High Court'];
        const l1Stations = l1.stations || [];
        const l1Mins = l1.travelMins ?? l1.minutes ?? 25;
        pathStationIds = [...l1Stations, ...(l2?.stations?.slice(1) || [toId])];
        travelTimeMins = l1Mins + (l2?.minutes || 10) + 3;
      } else {
        const legGreen = getSegmentTiming(fromId, 'koteshwar_road');
        const legRed = getSegmentTiming('koteshwar_road', 'old_high_court');
        interchange = 'Koteshwar Road & Old High Court';
        interchanges = ['Koteshwar Road', 'Old High Court'];
        pathStationIds = [
          ...(legGreen?.stations || [fromId, 'koteshwar_road']),
          ...(legRed?.stations?.slice(1) || ['old_high_court']),
          ...(l2?.stations?.slice(1) || [toId]),
        ];
        travelTimeMins = (legGreen?.minutes || 15) + (legRed?.minutes || 19) + (l2?.minutes || 10) + 6;
      }
    } else if ((fromRed && toGreen) || (fromGreen && toRed)) {
      const l1 = getSegmentTiming(fromId, 'koteshwar_road');
      const l2 = getSegmentTiming('koteshwar_road', toId);
      interchange = 'Koteshwar Road';
      interchanges = ['Koteshwar Road'];
      pathStationIds = [...(l1?.stations || [fromId, 'koteshwar_road']), ...(l2?.stations?.slice(1) || [toId])];
      travelTimeMins = (l1?.minutes || 12) + (l2?.minutes || 15) + 3;
    } else if (toPurple || fromPurple) {
      if (toPurple && (fromGreen || fromRed)) {
        const l1 = directPairs.get(`${fromId}->gnlu`) || getSegmentTiming(fromId, 'gnlu');
        const l2 = getSegmentTiming('gnlu', toId);
        interchange = 'GNLU';
        interchanges = ['GNLU'];
        pathStationIds = [...(l1?.stations || [fromId, 'gnlu']), ...(l2?.stations?.slice(1) || [toId])];
        travelTimeMins = (l1?.travelMins ?? l1?.minutes ?? 18) + (l2?.minutes || 6) + 5;
      } else if (fromPurple && (toGreen || toRed)) {
        const l1 = getSegmentTiming(fromId, 'gnlu');
        const l2 = directPairs.get(`gnlu->${toId}`) || getSegmentTiming('gnlu', toId);
        interchange = 'GNLU';
        interchanges = ['GNLU'];
        pathStationIds = [...(l1?.stations || [fromId, 'gnlu']), ...(l2?.stations?.slice(1) || [toId])];
        travelTimeMins = (l1?.minutes || 6) + (l2?.travelMins ?? l2?.minutes ?? 18) + 5;
      } else if (fromBlue && toPurple) {
        const l1 = getSegmentTiming(fromId, 'old_high_court');
        const l2 = directPairs.get('old_high_court->gnlu') || getSegmentTiming('old_high_court', 'gnlu');
        const l3 = getSegmentTiming('gnlu', toId);
        interchange = 'Old High Court & GNLU';
        interchanges = ['Old High Court', 'GNLU'];
        pathStationIds = [
          ...(l1?.stations || [fromId, 'old_high_court']),
          ...(l2?.stations?.slice(1) || ['gnlu']),
          ...(l3?.stations?.slice(1) || [toId]),
        ];
        travelTimeMins = (l1?.minutes || 12) + (l2?.travelMins ?? l2?.minutes ?? 37) + (l3?.minutes || 6) + 8;
      } else {
        const l1 = getSegmentTiming(fromId, 'gnlu');
        const l2 = directPairs.get('gnlu->old_high_court') || getSegmentTiming('gnlu', 'old_high_court');
        const l3 = getSegmentTiming('old_high_court', toId);
        interchange = 'GNLU & Old High Court';
        interchanges = ['GNLU', 'Old High Court'];
        pathStationIds = [
          ...(l1?.stations || [fromId, 'gnlu']),
          ...(l2?.stations?.slice(1) || ['old_high_court']),
          ...(l3?.stations?.slice(1) || [toId]),
        ];
        travelTimeMins = (l1?.minutes || 6) + (l2?.travelMins ?? l2?.minutes ?? 37) + (l3?.minutes || 12) + 8;
      }
    } else {
      pathStationIds = [fromId, toId];
      travelTimeMins = 20;
    }
  }

  // Deduplicate adjacent identical IDs in case of junction overlap
  const cleanPath = [];
  for (const id of pathStationIds) {
    if (cleanPath[cleanPath.length - 1] !== id) cleanPath.push(id);
  }
  pathStationIds = cleanPath;

  const stopsCount = Math.max(1, pathStationIds.length - 1);
  let coordKm = 0;
  for (let i = 0; i < pathStationIds.length - 1; i++) {
    const a = stations[pathStationIds[i]]?.coordinates;
    const b = stations[pathStationIds[i + 1]]?.coordinates;
    if (a && b) coordKm += haversineKm(a, b);
  }
  const distanceKm = (coordKm > 0 ? coordKm * 1.05 : stopsCount * 1.1).toFixed(1);

  const sundayFirstTrain = minsToTime(fromSt.firstTrainSunday || 420);
  const sundayLastTrain = minsToTime(fromSt.lastTrainSunday || 1300);
  const destSundayFirstTrain = minsToTime(toSt.firstTrainSunday || 420);
  const destSundayLastTrain = minsToTime(toSt.lastTrainSunday || 1300);

  const getCorridorFrequencyText = (lines) => {
    if (lines.includes('purple') && lines.length === 1) {
      return 'Morning (07:36–10:18 AM) & Evening (04:06–07:15 PM), ~8–15 mins';
    }
    if (lines.includes('green') && !lines.includes('blue') && !lines.includes('red')) {
      return 'Every 15–25 mins (Gandhinagar corridor)';
    }
    return 'Peak: 5–7 mins | Off-Peak: 10–15 mins | Sunday: 12 mins';
  };

  const originFrequency = getCorridorFrequencyText(fromSt.lines);
  const destFrequency = getCorridorFrequencyText(toSt.lines);
  const minTimeMins =
    interchanges.length > 0
      ? Math.max(3, travelTimeMins - interchanges.length * 4)
      : Math.max(2, travelTimeMins - 2);
  const maxTimeMins = travelTimeMins + (interchanges.length > 0 ? 4 : 2);

  const lineNamesInOrder = [];
  for (const stId of pathStationIds) {
    const st = stations[stId];
    if (!st || st.lines.length === 0) continue;
    const primary = st.lines[0];
    const label =
      primary === 'blue'
        ? 'Blue Line'
        : primary === 'red'
          ? 'Red Line'
          : primary === 'green'
            ? 'Yellow Line'
            : 'Purple Line';
    if (lineNamesInOrder[lineNamesInOrder.length - 1] !== label) {
      lineNamesInOrder.push(label);
    }
  }
  const lineSequence = lineNamesInOrder.join(' → ') || 'Ahmedabad Metro';

  let boardingGuideHtml = '';
  if (isDirect) {
    const dir = getLineDirection(fromId, toId);
    boardingGuideHtml = `At <strong>${fromSt.name}</strong>, board the <strong>${dir.lineName}</strong> train heading towards <strong>${dir.terminalName}</strong>. Stay on board for ${stopsCount} stops and alight at <strong>${toSt.name}</strong> (no transfer required).`;
  } else if (interchanges.length === 1 && interchanges[0] === 'Old High Court') {
    const dir1 = getLineDirection(fromId, 'old_high_court');
    const dir2 = getLineDirection('old_high_court', toId);
    boardingGuideHtml = `1. At <strong>${fromSt.name}</strong>, board the <strong>${dir1.lineName}</strong> train towards <strong>${dir1.terminalName}</strong>.<br>2. Alight at <strong>Old High Court Interchange</strong> and follow overhead signs between Level 1 (Blue Line) and Level 2 (Red/Yellow corridor) without exiting fare gates.<br>3. Board towards <strong>${dir2.terminalName}</strong> and alight at <strong>${toSt.name}</strong>.`;
  } else if (interchanges.length === 1 && interchanges[0] === 'Koteshwar Road') {
    const dir1 = getLineDirection(fromId, 'koteshwar_road');
    const dir2 = getLineDirection('koteshwar_road', toId);
    boardingGuideHtml = `1. At <strong>${fromSt.name}</strong>, board the <strong>${dir1.lineName}</strong> train towards <strong>${dir1.terminalName}</strong>.<br>2. Transfer at <strong>Koteshwar Road Interchange</strong> (note: check platform screens as several peak trains run directly through without changing trains).<br>3. Continue towards <strong>${dir2.terminalName}</strong> and alight at <strong>${toSt.name}</strong>.`;
  } else if (interchanges.length === 1 && interchanges[0] === 'GNLU') {
    const dir1 = getLineDirection(fromId, 'gnlu');
    const dir2 = getLineDirection('gnlu', toId);
    boardingGuideHtml = `1. At <strong>${fromSt.name}</strong>, board towards <strong>${dir1.terminalName}</strong>.<br>2. Alight at <strong>GNLU Interchange</strong> and transfer to the Purple Line GIFT City shuttle platform (check morning/evening shift timings).<br>3. Ride towards <strong>${dir2.terminalName}</strong> to reach <strong>${toSt.name}</strong>.`;
  } else {
    boardingGuideHtml = `Follow the interchange sequence (${interchanges.join(' → ')}) from <strong>${fromSt.name}</strong> to reach <strong>${toSt.name}</strong> on a single GMRC token or Smart Card.`;
  }

  const priorityRank = getRoutePriorityRank(fromId, toId);
  const isFeaturedPriority = isPriorityTravelRoute(fromId, toId);

  return {
    fromId,
    fromName: fromSt.name,
    fromNameGu: fromSt.nameGu,
    fromNameHi: fromSt.nameHi,
    fromSlug: stationToSlug(fromId),
    toId,
    toName: toSt.name,
    toNameGu: toSt.nameGu,
    toNameHi: toSt.nameHi,
    toSlug: stationToSlug(toId),
    routeSlug: routeToSlug(fromId, toId),
    fare,
    discountFare,
    stopsCount,
    travelTimeMins,
    minTimeMins,
    maxTimeMins,
    distanceKm,
    isDirect,
    interchange,
    interchanges,
    lineSequence,
    firstTrain,
    lastTrain,
    sundayFirstTrain,
    sundayLastTrain,
    destFirstTrain,
    destLastTrain,
    destSundayFirstTrain,
    destSundayLastTrain,
    originFrequency,
    destFrequency,
    fromLines: fromSt.lines,
    toLines: toSt.lines,
    pathStationIds,
    boardingGuideHtml,
    priorityRank,
    isFeaturedPriority,
    isHighDemand: isFeaturedPriority || (HIGH_DEMAND_HUBS.has(fromId) && HIGH_DEMAND_HUBS.has(toId)),
  };
}
