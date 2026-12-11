import { stations, type Station, LINE_COLORS } from '@/data/metroData';
import { trainSchedules, type TrainSchedule, lineStations } from '@/data/timetable';
import { CORRIDOR_TIMINGS, REVERSE_CORRIDOR_TIMINGS, LINE_TIMINGS } from '@/data/segmentTimings';
import { getISTDate, getISTMinutes, getISTTimeComponents } from '@/lib/utils';
import { t, getStationName, type Language } from '@/lib/i18n';

export interface RouteStep {
  type: 'board' | 'interchange' | 'travel' | 'alight' | 'bus';
  station: Station;
  line?: keyof typeof LINE_COLORS;
  direction?: string;
  stationCount?: number;
  stations?: Station[];
  trainTime?: string; // When to board the train
  arrivalTime?: string; // When this leg arrives at the interchange/alight station
  trainId?: string; // Unique ID of the train
  allStations?: string[]; // ALL station IDs in this leg (from -> to)
  isDirect?: boolean; // Is this a direct train (no interchange needed)
  waitTime?: number; // Wait time for interchange in minutes
  busDestination?: string; // For bus step
  travelTime?: number; // In-transit duration for this travel leg in minutes
}

export interface PlannedRoute {
  origin: Station;
  destination: Station;
  steps: RouteStep[];
  totalStations: number;
  totalTime: number; // in minutes
  interchangeCount: number;
  fare: number; // in INR
  departureTime?: string;
  arrivalTime?: string;
  departureMinutes?: number;
  arrivalMinutes?: number;
  isDirect?: boolean;
  hasBusSegment?: boolean;

  // Trust/confidence for UI
  // - timetable: schedule matched for all legs (no estimated fallback)
  // - estimated: at least one leg fell back to estimated timings
  // - mixed: some legs matched, some estimated
  routeConfidence?: 'timetable' | 'estimated' | 'mixed';
  dayType?: string;
}

// Define station order for each line (terminal to terminal)
export const getDayType = (date: Date = new Date()): string => {
  const { dayOfWeek } = getISTTimeComponents(date);
  return dayOfWeek === 0 ? 'Sunday' : dayOfWeek === 6 ? 'Saturday' : 'Mon-Fri';
};

const LINE_STATIONS = lineStations;

// Terminal stations for direction names
const LINE_TERMINALS: Record<string, { start: string; end: string }> = {
  blue: { start: 'Thaltej Gam', end: 'Vastral Gam' },
  red: { start: 'APMC', end: 'Koteshwar Road' },
  green: { start: 'Koteshwar Road', end: 'Mahatma Mandir' },
  purple: { start: 'GNLU', end: 'GIFT City' }
};

const MAX_WAIT_FOR_DIRECT = 20; // Max minutes to wait for a direct train
const BUS_TIME_GNLU_TO_PDPU = 8; // Bus takes ~8 mins from GNLU to PDPU
const BUS_TIME_GNLU_TO_GIFT = 15; // Bus takes ~15 mins from GNLU to GIFT City
export const getTransferBufferMinutes = (stationId?: string): number => {
  if (stationId === 'old_high_court') return 3; // Bi-level interchange requires walking across stairs/concourse
  if (stationId === 'gnlu' || stationId === 'motera_stadium' || stationId === 'koteshwar_road') return 2;
  return 2;
};
export const MIN_TRANSFER_TIME = 2; // Minimum minutes required to change trains

import { 
  ALL_STATIONS_INDEX,
  NETWORK_FARE_MATRIX,
  BLUE_LINE_STATION_INDEX, 
  BLUE_LINE_FARE_MATRIX, 
  RED_LINE_STATION_INDEX, 
  BLUE_RED_FARE_MATRIX, 
  RED_LINE_FARE_MATRIX 
} from '@/data/fareData';

// Fare calculation (based on exact GMRC network fare matrix, with fallbacks)
export const calculateFare = (originId: string, destId: string, stationCount?: number): number => {
  // 1. Check exact official GMRC network fare matrix across all 53 stations
  const origIdx = ALL_STATIONS_INDEX[originId];
  const destIdx = ALL_STATIONS_INDEX[destId];

  if (origIdx !== undefined && destIdx !== undefined) {
    return NETWORK_FARE_MATRIX[origIdx][destIdx];
  }

  // 2. Check Blue-Blue internal fare (fallback/legacy)
  const originBlueIdx = BLUE_LINE_STATION_INDEX[originId];
  const destBlueIdx = BLUE_LINE_STATION_INDEX[destId];

  if (originBlueIdx !== undefined && destBlueIdx !== undefined) {
    return BLUE_LINE_FARE_MATRIX[originBlueIdx][destBlueIdx];
  }

  // 3. Check Red-Red internal fare (fallback/legacy)
  const originRedIdx = RED_LINE_STATION_INDEX[originId];
  const destRedIdx = RED_LINE_STATION_INDEX[destId];

  if (originRedIdx !== undefined && destRedIdx !== undefined) {
    return RED_LINE_FARE_MATRIX[originRedIdx][destRedIdx];
  }

  // 4. Check Blue-Red inter-line fare (fallback/legacy)
  // Blue -> Red
  if (originBlueIdx !== undefined && destRedIdx !== undefined) {
    return BLUE_RED_FARE_MATRIX[originBlueIdx][destRedIdx];
  }
  // Red -> Blue
  if (originRedIdx !== undefined && destBlueIdx !== undefined) {
    return BLUE_RED_FARE_MATRIX[destBlueIdx][originRedIdx];
  }

  // Fallback distance-based fare for unlisted stations
  const count = stationCount ?? 0;
  if (count <= 3) return 5;
  if (count <= 6) return 10;
  if (count <= 10) return 15;
  if (count <= 15) return 20;
  if (count <= 20) return 25;
  if (count <= 25) return 30;
  if (count <= 30) return 35;
  return 40;
};

// Get current time in minutes from midnight
const getCurrentTimeMinutes = (): number => {
  return getISTMinutes();
};

// Parse time string to minutes
const parseTimeToMinutes = (time: string): number => {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
};

// Format minutes to time string
const formatMinutesToTime = (minutes: number): string => {
  const h = Math.floor(minutes / 60) % 24;
  const m = Math.floor(minutes % 60);
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
};

// Pre-compute accurate travel times between any two stations on corridor/line schedules
// This checks official train schedules first, then corridor/line segment timing data
const getAccurateTravelTime = (originId: string, destId: string): number | null => {
  // 1. Check official timetable trainSchedules for direct schedules (highest fidelity)
  for (const schedule of trainSchedules) {
    const originIdx = schedule.stations.indexOf(originId);
    const destIdx = schedule.stations.indexOf(destId);
    if (originIdx !== -1 && destIdx !== -1 && originIdx < destIdx) {
      return schedule.stationTimes[destIdx] - schedule.stationTimes[originIdx];
    }
  }

  // 2. Check corridor timings (most accurate for cross-line journeys)
  const corridors = [
    CORRIDOR_TIMINGS.apmcToMahatmaMandir,
    CORRIDOR_TIMINGS.apmcToSachivalaya,
    CORRIDOR_TIMINGS.apmcToGnlu,
    CORRIDOR_TIMINGS.apmcToGift,
    REVERSE_CORRIDOR_TIMINGS.mahatmaMandirToApmc,
    REVERSE_CORRIDOR_TIMINGS.sachivalayaToApmc,
    REVERSE_CORRIDOR_TIMINGS.gnluToApmc,
    REVERSE_CORRIDOR_TIMINGS.giftToApmc,
  ];

  for (const corridor of corridors) {
    const originIdx = corridor.stations.indexOf(originId);
    const destIdx = corridor.stations.indexOf(destId);
    if (originIdx !== -1 && destIdx !== -1 && originIdx < destIdx) {
      return corridor.arrivalMinutes[destIdx] - corridor.arrivalMinutes[originIdx];
    }
  }

  // Check individual line timings
  const lines = [
    LINE_TIMINGS.blue,
    LINE_TIMINGS.red,
    LINE_TIMINGS.green,
    LINE_TIMINGS.purple,
  ];

  for (const line of lines) {
    const originIdx = line.stations.indexOf(originId);
    const destIdx = line.stations.indexOf(destId);
    if (originIdx !== -1 && destIdx !== -1) {
      const timeDiff = Math.abs(line.arrivalMinutes[destIdx] - line.arrivalMinutes[originIdx]);
      return timeDiff;
    }
  }

  return null;
};

// Find next train at a station going towards destination
const findNextTrain = (
  stationId: string,
  afterMinutes: number,
  destStationId: string,
  preferredLine?: string
): { schedule: TrainSchedule; departureMinutes: number; arrivalMinutes: number; trainId: string } | null => {
  const candidates: { schedule: TrainSchedule; departureMinutes: number; arrivalMinutes: number; trainId: string }[] = [];

  for (const schedule of trainSchedules) {
    const stationIdx = schedule.stations.indexOf(stationId);
    const destIdx = schedule.stations.indexOf(destStationId);

    // Station must be on route, and destination must be after it
    if (stationIdx !== -1 && destIdx !== -1 && stationIdx < destIdx) {
      const startMinutes = parseTimeToMinutes(schedule.startTime);
      const departureMinutes = startMinutes + schedule.stationTimes[stationIdx];
      const arrivalMinutes = startMinutes + schedule.stationTimes[destIdx];

      // Train must depart after specified time
      if (departureMinutes > afterMinutes) {
        // Prefer specified line if given
        if (preferredLine && schedule.line !== preferredLine) continue;

        candidates.push({ schedule, departureMinutes, arrivalMinutes, trainId: schedule.id });
      }
    }
  }

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => a.departureMinutes - b.departureMinutes);
  return candidates[0];
};

// Find next train on a specific line at a station
const findNextTrainOnLine = (
  stationId: string,
  line: string,
  afterMinutes: number,
  direction: 'forward' | 'backward' | 'any' = 'any'
): { schedule: TrainSchedule; departureMinutes: number } | null => {
  const candidates: { schedule: TrainSchedule; departureMinutes: number }[] = [];

  for (const schedule of trainSchedules) {
    if (schedule.line !== line) continue;
    if (direction !== 'any' && schedule.direction !== direction) continue;

    const stationIdx = schedule.stations.indexOf(stationId);
    if (stationIdx === -1) continue;

    const startMinutes = parseTimeToMinutes(schedule.startTime);
    const departureMinutes = startMinutes + schedule.stationTimes[stationIdx];

    if (departureMinutes > afterMinutes) {
      candidates.push({ schedule, departureMinutes });
    }
  }

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => a.departureMinutes - b.departureMinutes);
  return candidates[0];
};

// Check if a train goes directly between two stations
const findDirectTrain = (originId: string, destId: string): {
  schedule: TrainSchedule;
  departureTime: string;
  arrivalTime: string;
  minutesAway: number;
  departureMinutes: number;
  arrivalMinutes: number;
  trainId: string;
} | null => {
  const currentMinutes = getCurrentTimeMinutes();

  const directTrains: {
    schedule: TrainSchedule;
    departureMinutes: number;
    arrivalMinutes: number;
  }[] = [];

  for (const schedule of trainSchedules) {
    const originIdx = schedule.stations.indexOf(originId);
    const destIdx = schedule.stations.indexOf(destId);

    if (originIdx !== -1 && destIdx !== -1 && originIdx < destIdx) {
      const startMinutes = parseTimeToMinutes(schedule.startTime);
      const departureMinutes = startMinutes + schedule.stationTimes[originIdx];
      const arrivalMinutes = startMinutes + schedule.stationTimes[destIdx];

      if (departureMinutes > currentMinutes) {
        directTrains.push({ schedule, departureMinutes, arrivalMinutes });
      }
    }
  }

  if (directTrains.length === 0) return null;

  directTrains.sort((a, b) => a.departureMinutes - b.departureMinutes);
  const next = directTrains[0];

  return {
    schedule: next.schedule,
    departureTime: formatMinutesToTime(next.departureMinutes),
    arrivalTime: formatMinutesToTime(next.arrivalMinutes),
    minutesAway: next.departureMinutes - currentMinutes,
    departureMinutes: next.departureMinutes,
    arrivalMinutes: next.arrivalMinutes,
    trainId: next.schedule.id
  };
};

// Get direction name based on travel direction on a line
const getDirection = (line: string, fromIdx: number, toIdx: number): string => {
  const terminal = LINE_TERMINALS[line];
  if (!terminal) return '';
  return fromIdx < toIdx ? `towards ${terminal.end}` : `towards ${terminal.start}`;
};

// Get all stations between two stations from a schedule (exclusive of endpoints)
const getStationsBetweenFromSchedule = (schedule: TrainSchedule, fromId: string, toId: string): Station[] => {
  const fromIdx = schedule.stations.indexOf(fromId);
  const toIdx = schedule.stations.indexOf(toId);

  if (fromIdx === -1 || toIdx === -1) return [];

  const start = Math.min(fromIdx, toIdx);
  const end = Math.max(fromIdx, toIdx);

  const stationIds = schedule.stations.slice(start + 1, end);
  if (fromIdx > toIdx) {
    stationIds.reverse();
  }

  return stationIds.map(id => stations[id]).filter(Boolean);
};

// Get all stations between two stations on a line (exclusive of endpoints)
export const getStationsBetween = (line: string, fromId: string, toId: string): string[] => {
  // If the line is purple but the stations are not on the physical purple line,
  // we should find the correct physical line to get the intermediate stations.
  let targetLine = line;
  let lineStationsList = LINE_STATIONS[targetLine as keyof typeof LINE_STATIONS];
  
  if (!lineStationsList || lineStationsList.indexOf(fromId) === -1 || lineStationsList.indexOf(toId) === -1) {
    // Find the physical line that contains both stations
    for (const [l, stations] of Object.entries(LINE_STATIONS)) {
      if (stations.includes(fromId) && stations.includes(toId)) {
        targetLine = l;
        lineStationsList = stations as string[];
        break;
      }
    }
  }

  if (!lineStationsList) return [];

  const fromIndex = lineStationsList.indexOf(fromId);
  const toIndex = lineStationsList.indexOf(toId);

  if (fromIndex === -1 || toIndex === -1) return [];

  const start = Math.min(fromIndex, toIndex);
  const end = Math.max(fromIndex, toIndex);

  const stationIds = lineStationsList.slice(start + 1, end);
  if (fromIndex > toIndex) {
    stationIds.reverse();
  }

  return stationIds;
};

// Get station index on a line
const getStationIndex = (line: string, stationId: string): number => {
  return LINE_STATIONS[line]?.indexOf(stationId) ?? -1;
};

// Check if station is on line
const isStationOnLine = (stationId: string, line: string): boolean => {
  return LINE_STATIONS[line]?.includes(stationId) ?? false;
};

// Check if any train schedule can take you from station A to station B
const canReachDirectlyByTrain = (fromId: string, toId: string): boolean => {
  for (const schedule of trainSchedules) {
    const fromIdx = schedule.stations.indexOf(fromId);
    const toIdx = schedule.stations.indexOf(toId);
    if (fromIdx !== -1 && toIdx !== -1 && fromIdx < toIdx) {
      return true;
    }
  }
  return false;
};

// Get all lines for a station
const getStationLines = (stationId: string): string[] => {
  return stations[stationId]?.lines || [];
};

// BFS to find the shortest path (by number of interchanges)
interface BFSNode {
  stationId: string;
  line: string;
  path: { stationId: string; line: string }[];
}

const findShortestPath = (originId: string, destId: string): { stationId: string; line: string }[] | null => {
  const originLines = getStationLines(originId);
  const destLines = getStationLines(destId);

  if (originLines.length === 0 || destLines.length === 0) return null;

  // Check for direct route on same line first
  for (const line of originLines) {
    if (isStationOnLine(destId, line)) {
      return [
        { stationId: originId, line },
        { stationId: destId, line }
      ];
    }
  }

  // Check if any train schedule goes directly from origin to destination
  // This catches corridor trains that span multiple lines
  if (canReachDirectlyByTrain(originId, destId)) {
    // Find which schedule covers this route
    for (const schedule of trainSchedules) {
      const originIdx = schedule.stations.indexOf(originId);
      const destIdx = schedule.stations.indexOf(destId);
      if (originIdx !== -1 && destIdx !== -1 && originIdx < destIdx) {
        return [
          { stationId: originId, line: schedule.line },
          { stationId: destId, line: schedule.line }
        ];
      }
    }
  }

  // BFS for routes with interchanges
  const queue: BFSNode[] = [];
  const visited = new Set<string>();

  for (const line of originLines) {
    queue.push({
      stationId: originId,
      line,
      path: [{ stationId: originId, line }]
    });
    visited.add(`${originId}:${line}`);
  }

  while (queue.length > 0) {
    const current = queue.shift()!;
    const { stationId, line, path } = current;

    const lineStationsList = LINE_STATIONS[line] || [];

    for (const nextStationId of lineStationsList) {
      if (nextStationId === destId) {
        return [...path, { stationId: destId, line }];
      }

      const nextStation = stations[nextStationId];
      if (nextStation && nextStation.isInterchange) {
        // Check if any train from this interchange goes directly to destination
        if (canReachDirectlyByTrain(nextStationId, destId)) {
          // Find which line/schedule covers this
          for (const schedule of trainSchedules) {
            const fromIdx = schedule.stations.indexOf(nextStationId);
            const toIdx = schedule.stations.indexOf(destId);
            if (fromIdx !== -1 && toIdx !== -1 && fromIdx < toIdx) {
              return [
                ...path,
                { stationId: nextStationId, line },
                { stationId: nextStationId, line: schedule.line },
                { stationId: destId, line: schedule.line }
              ];
            }
          }
        }

        for (const nextLine of nextStation.lines) {
          const visitKey = `${nextStationId}:${nextLine}`;
          if (!visited.has(visitKey)) {
            visited.add(visitKey);

            if (isStationOnLine(destId, nextLine)) {
              return [
                ...path,
                { stationId: nextStationId, line },
                { stationId: nextStationId, line: nextLine },
                { stationId: destId, line: nextLine }
              ];
            }

            queue.push({
              stationId: nextStationId,
              line: nextLine,
              path: [
                ...path,
                { stationId: nextStationId, line },
                { stationId: nextStationId, line: nextLine }
              ]
            });
          }
        }
      }
    }
  }

  return null;
};

// Build time-aware route with actual wait times from timetable
const buildTimeAwareRoute = (
  path: { stationId: string; line: string }[],
  startTimeMinutes: number
): PlannedRoute | null => {
  if (!path || path.length < 2) return null;

  const origin = stations[path[0].stationId];
  const destination = stations[path[path.length - 1].stationId];

  if (!origin || !destination) return null;

  // Process path into segments
  const segments: { from: string; to: string; line: string }[] = [];
  let currentLine = path[0].line;
  let segmentStart = path[0].stationId;

  for (let i = 1; i < path.length; i++) {
    const node = path[i];

    if (node.line !== currentLine && node.stationId === path[i - 1].stationId) {
      segments.push({ from: segmentStart, to: node.stationId, line: currentLine });
      currentLine = node.line;
      segmentStart = node.stationId;
    } else if (node.line === currentLine && i === path.length - 1) {
      segments.push({ from: segmentStart, to: node.stationId, line: currentLine });
    }
  }

  const steps: RouteStep[] = [];
  let totalStationsCount = 0;
  let interchangeCount = 0;
  let hasTimetable = false;
  let hasEstimated = false;
  let currentTimeMinutes = startTimeMinutes;
  let firstDepartureTime: string | undefined;
  let firstDepartureMinutes: number | undefined;
  let lastArrivalTime: string | undefined;

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const fromStation = stations[seg.from];
    const toStation = stations[seg.to];

    // Find next train for this segment - don't force a specific line to allow corridor trains
    const nextTrain = findNextTrain(seg.from, currentTimeMinutes, seg.to);

    if (!nextTrain) {
      // No train found, fall back to estimated times using LINE_STATIONS
      hasEstimated = true;
      const stationsBetween = getStationsBetween(seg.line, seg.from, seg.to);
      const stationCount = Math.max(1, stationsBetween.length + 1);
      const fromIdx = getStationIndex(seg.line, seg.from);
      const toIdx = getStationIndex(seg.line, seg.to);
      const direction = getDirection(seg.line, fromIdx, toIdx);

      if (i === 0) {
        // No timetable match: treat the journey as starting now (estimate-only fallback)
        firstDepartureMinutes = startTimeMinutes;
        firstDepartureTime = formatMinutesToTime(startTimeMinutes);

        steps.push({
          type: 'board',
          station: fromStation,
          line: seg.line as keyof typeof LINE_COLORS,
          direction
        });
      }

      const accurateSegmentDuration = getAccurateTravelTime(seg.from, seg.to) ?? (stationCount * 2.5);

      steps.push({
        type: 'travel',
        station: toStation,
        line: seg.line as keyof typeof LINE_COLORS,
        stationCount,
        stations: stationsBetween.map(id => stations[id]).filter(Boolean),
        travelTime: Math.round(accurateSegmentDuration)
      });

      // Advance clock by accurate segment travel duration
      currentTimeMinutes += accurateSegmentDuration;
    } else {
      hasTimetable = true;
      // Use the actual schedule to get stations between
      const stationsBetween = getStationsBetweenFromSchedule(nextTrain.schedule, seg.from, seg.to);
      const stationCount = stationsBetween.length + 1;

      // Get direction from the schedule's final station
      const finalStation = nextTrain.schedule.stations[nextTrain.schedule.stations.length - 1];
      const finalStationName = stations[finalStation]?.name || finalStation.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
      const direction = `towards ${finalStationName}`;

      const trainTime = formatMinutesToTime(nextTrain.departureMinutes);
      const arrivalTime = formatMinutesToTime(nextTrain.arrivalMinutes);
      const displayLine = nextTrain.schedule.line as keyof typeof LINE_COLORS;

      // Get all station IDs for this segment from the schedule
      const fromIdx = nextTrain.schedule.stations.indexOf(seg.from);
      const toIdx = nextTrain.schedule.stations.indexOf(seg.to);
      const allStationsInSegment = fromIdx !== -1 && toIdx !== -1 && toIdx > fromIdx
        ? nextTrain.schedule.stations.slice(fromIdx, toIdx + 1).filter((st, i, arr) => i === 0 || st !== arr[i - 1])
        : [seg.from, seg.to];

      if (i === 0) {
        firstDepartureTime = trainTime;
        firstDepartureMinutes = nextTrain.departureMinutes;

        steps.push({
          type: 'board',
          station: fromStation,
          line: displayLine,
          direction,
          trainTime,
          trainId: nextTrain.trainId,
          allStations: allStationsInSegment
        });
      }

      const legDuration = nextTrain.arrivalMinutes - nextTrain.departureMinutes;
      steps.push({
        type: 'travel',
        station: toStation,
        line: displayLine,
        stationCount,
        stations: stationsBetween,
        trainId: nextTrain.trainId,
        allStations: allStationsInSegment,
        travelTime: Math.round(legDuration)
      });

      currentTimeMinutes = nextTrain.arrivalMinutes;
      lastArrivalTime = arrivalTime;
      totalStationsCount += stationCount;
    }

    // Interchange with actual wait time
    if (i < segments.length - 1) {
      const nextSeg = segments[i + 1];

      // Find next connecting train - allowing MIN_TRANSFER_TIME for walking between platforms
      const transferBuffer = getTransferBufferMinutes(nextSeg.from);
      const connectingTrain = findNextTrain(nextSeg.from, currentTimeMinutes + transferBuffer, nextSeg.to);

      let waitTime = 5; // Default
      let nextTrainTime: string | undefined;
      let nextDirection = '';
      let nextDisplayLine = nextSeg.line as keyof typeof LINE_COLORS;

      // Compute interchange times/direction/line based on the actual connecting train when possible.
      if (connectingTrain) {
        // connectingTrain departs at `connectingTrain.departureMinutes` (from nextSeg.from)
        // and we currently are at the arrival time of the previous segment at `currentTimeMinutes`.
        waitTime = Math.max(0, connectingTrain.departureMinutes - currentTimeMinutes);
        nextTrainTime = formatMinutesToTime(connectingTrain.departureMinutes);
        nextDirection = (() => {
          const finalStation = connectingTrain.schedule.stations[connectingTrain.schedule.stations.length - 1];
          const finalStationName = stations[finalStation]?.name || finalStation.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
          return `towards ${finalStationName}`;
        })();
        nextDisplayLine = connectingTrain.schedule.line as keyof typeof LINE_COLORS;
        currentTimeMinutes = connectingTrain.departureMinutes;
      } else {
        // Estimated fallback: keep waitTime default.
        const nextFromIdx = getStationIndex(nextSeg.line, nextSeg.from);
        const nextToIdx = getStationIndex(nextSeg.line, nextSeg.to);
        nextDirection = getDirection(nextSeg.line, nextFromIdx, nextToIdx);
      }

      // Get allStations for the connecting train segment if available
      let interchangeAllStations: string[] | undefined;
      if (connectingTrain) {
        const cFromIdx = connectingTrain.schedule.stations.indexOf(nextSeg.from);
        const cToIdx = connectingTrain.schedule.stations.indexOf(nextSeg.to);
        if (cFromIdx !== -1 && cToIdx !== -1 && cToIdx > cFromIdx) {
          interchangeAllStations = connectingTrain.schedule.stations.slice(cFromIdx, cToIdx + 1);
        }
      }

      steps.push({
        type: 'interchange',
        station: toStation,
        line: nextDisplayLine,
        direction: nextDirection,
        waitTime,
        trainTime: nextTrainTime,
        trainId: connectingTrain?.trainId,
        allStations: interchangeAllStations
      });

      interchangeCount++;
    }
  }

  // Alight
  steps.push({
    type: 'alight',
    station: destination
  });

  const journeyStartMinutes = firstDepartureMinutes ?? startTimeMinutes;
  const totalTime = currentTimeMinutes - journeyStartMinutes;

  return {
    origin,
    destination,
    steps,
    totalStations: totalStationsCount,
    // Show journey duration from the selected/actual first departure (not from "now")
    totalTime: Math.round(totalTime),
    interchangeCount,
    fare: calculateFare(origin.id, destination.id, totalStationsCount),
    departureTime: firstDepartureTime ?? formatMinutesToTime(journeyStartMinutes),
    arrivalTime: lastArrivalTime,
    departureMinutes: firstDepartureMinutes ?? journeyStartMinutes,
    arrivalMinutes: currentTimeMinutes,
    routeConfidence: (hasTimetable && hasEstimated) ? 'mixed' : (hasEstimated ? 'estimated' : 'timetable')
  };
};

// Build route with bus from GNLU to PDPU/GIFT City
const buildBusRoute = (
  originId: string,
  destId: string,
  startTimeMinutes: number
): PlannedRoute | null => {
  const origin = stations[originId];
  const destination = stations[destId];
  const gnluStation = stations['gnlu'];

  if (!origin || !destination || !gnluStation) return null;

  let stepsWithBus: RouteStep[] = [];
  let arrivalAtGnlu = startTimeMinutes;
  let totalFare = 0;
  let totalStations = 0;
  let interchangeCount = 0;
  let departureTime = formatMinutesToTime(startTimeMinutes);
  let departureMinutes = startTimeMinutes;
  let totalTime = 0;
  let routeConfidence: 'timetable' | 'mixed' | 'estimated' = 'timetable';

  if (originId !== 'gnlu') {
    // First, build route from origin to GNLU
    const pathToGnlu = findShortestPath(originId, 'gnlu');
    if (!pathToGnlu) return null;

    const routeToGnlu = buildTimeAwareRoute(pathToGnlu, startTimeMinutes);
    if (!routeToGnlu) return null;

    arrivalAtGnlu = routeToGnlu.arrivalMinutes ?? startTimeMinutes;
    totalFare = calculateFare(originId, destId);
    totalStations = routeToGnlu.totalStations;
    interchangeCount = routeToGnlu.interchangeCount;
    departureTime = routeToGnlu.departureTime;
    departureMinutes = routeToGnlu.departureMinutes;
    totalTime = routeToGnlu.totalTime;
    routeConfidence = routeToGnlu.routeConfidence ?? 'timetable';
    
    stepsWithBus = [...routeToGnlu.steps];

    const alightIdx = stepsWithBus.findIndex(
      (s) => s.type === 'alight' && s.station?.id === 'gnlu'
    );

    if (alightIdx === -1) return null;
    stepsWithBus.splice(alightIdx);
  }

  // Determine bus time
  const busTime = destId === 'pdpu' ? BUS_TIME_GNLU_TO_PDPU : BUS_TIME_GNLU_TO_GIFT;
  const busDestName = destId === 'pdpu' ? 'PDEU' : 'GIFT City';

  stepsWithBus.push({
    type: 'bus',
    station: gnluStation,
    busDestination: busDestName
  });

  // Add alight at destination
  stepsWithBus.push({
    type: 'alight',
    station: destination
  });

  totalTime += busTime;
  const busArrivalMinutes = arrivalAtGnlu + busTime;

  return {
    origin,
    destination,
    steps: stepsWithBus,
    totalStations: totalStations,
    totalTime,
    interchangeCount: interchangeCount,
    fare: totalFare,
    departureTime: departureTime,
    arrivalTime: formatMinutesToTime(busArrivalMinutes),
    departureMinutes: departureMinutes,
    arrivalMinutes: busArrivalMinutes,
    hasBusSegment: true,
    routeConfidence
  };
};

// Build a direct route (no interchange needed)
const buildDirectRoute = (
  originId: string,
  destId: string,
  directTrain: { schedule: TrainSchedule; departureTime: string; arrivalTime: string; minutesAway: number; departureMinutes: number; arrivalMinutes: number }
): PlannedRoute | null => {
  const origin = stations[originId];
  const destination = stations[destId];

  if (!origin || !destination) return null;

  const schedule = directTrain.schedule;
  const originIdx = schedule.stations.indexOf(originId);
  const destIdx = schedule.stations.indexOf(destId);

  const stationIds = schedule.stations.slice(originIdx + 1, destIdx);
  const stationsBetween = stationIds.map(id => stations[id]).filter(Boolean);
  const stationCount = stationIds.length + 1;

  const finalStation = schedule.stations[schedule.stations.length - 1];
  const finalStationName = stations[finalStation]?.name || finalStation.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
  const direction = `towards ${finalStationName}`;

  const displayLine = schedule.line as keyof typeof LINE_COLORS;

  const steps: RouteStep[] = [
    {
      type: 'board',
      station: origin,
      line: displayLine,
      direction,
      trainTime: directTrain.departureTime,
      trainId: (directTrain as { trainId?: string }).trainId || directTrain.schedule.id,
      isDirect: true
    },
    {
      type: 'travel',
      station: destination,
      line: displayLine,
      stationCount,
      stations: stationsBetween,
      isDirect: true
    },
    {
      type: 'alight',
      station: destination
    }
  ];

  const travelTime = schedule.stationTimes[destIdx] - schedule.stationTimes[originIdx];

  return {
    origin,
    destination,
    steps,
    totalStations: stationCount,
    totalTime: Math.round(travelTime),
    interchangeCount: 0,
    fare: calculateFare(originId, destId, stationCount),
    departureTime: directTrain.departureTime,
    arrivalTime: directTrain.arrivalTime,
    departureMinutes: directTrain.departureMinutes,
    arrivalMinutes: directTrain.arrivalMinutes,
    isDirect: true,
    routeConfidence: 'timetable'
  };
};

export const planRoute = (
  originId: string,
  destinationId: string,
  targetDayType: string = getDayType(),
  targetMinutes?: number
): PlannedRoute | null => {
  const origin = stations[originId];
  const destination = stations[destinationId];

  if (!origin || !destination) return null;
  if (originId === destinationId) return null;

  const currentMinutes = targetMinutes !== undefined ? targetMinutes : getCurrentTimeMinutes();
  const currentDayType = getDayType();
  const isTargetingCurrentDay = targetDayType === currentDayType && targetMinutes === undefined;
  const departures = getAvailableDepartures(originId, destinationId, targetDayType);

  const isPurpleDestination = destinationId === 'pdpu' || destinationId === 'gift_city';

  if (departures.length === 0) {
    if (isPurpleDestination && originId !== 'gnlu') {
      const busRoute = buildBusRoute(originId, destinationId, currentMinutes);
      if (busRoute) return busRoute;
    }
    return null;
  }

  let possible = departures;
  let isTomorrow = false;

  if (isTargetingCurrentDay) {
    // We strictly show trains that are departing from the current minute onwards
    const GRACE_PERIOD = 0;
    possible = departures.filter(d => d.departureMinutes >= currentMinutes - GRACE_PERIOD);

    if (possible.length === 0) {
      // If no more departures today, show the first available departure for tomorrow morning
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      const tomorrowDayType = getDayType(tomorrow);
      
      const tomorrowDepartures = getAvailableDepartures(originId, destinationId, tomorrowDayType);
      // Metro service begins from ~06:15 (375 min). Filter for morning service starts.
      possible = tomorrowDepartures.filter(d => d.departureMinutes >= 360);
      isTomorrow = true;
      
      if (possible.length === 0) {
        // Fallback: take any available departure tomorrow
        possible = tomorrowDepartures;
        if (possible.length === 0) {
          return null;
        }
      }
    }
  } else if (targetMinutes !== undefined) {
    possible = departures.filter(d => d.departureMinutes >= targetMinutes);
    if (possible.length === 0) {
      possible = departures;
    }
  }

  // Find the absolute best departure:
  // 1. Minimum arrival time (earliest to reach destination)
  // 2. Maximum departure time (shortest journey for that arrival)
  // 3. Minimum interchanges
  const sorted = [...possible].sort((a, b) => {
    if (a.arrivalMinutes !== b.arrivalMinutes) {
      return a.arrivalMinutes - b.arrivalMinutes;
    }
    if (a.departureMinutes !== b.departureMinutes) {
      return b.departureMinutes - a.departureMinutes; // Later departure is better for same arrival
    }
    return a.interchangeCount - b.interchangeCount;
  });

  const best = sorted[0];

  const resolvedDayType = isTomorrow 
    ? (() => { const d = new Date(); d.setDate(d.getDate() + 1); return getDayType(d); })() 
    : targetDayType;
  const route = planRouteWithDeparture(originId, destinationId, best.departureMinutes, resolvedDayType);
  if (!route) return null;

  // Special handling for PDPU and GIFT City: suggest bus even if a direct train exists but is infrequent
  if (isPurpleDestination && originId !== 'gnlu') {
    const gnluStepIdx = route.steps.findIndex(s => s.station.id === 'gnlu');
    if (gnluStepIdx !== -1) {
      const busRoute = buildBusRoute(originId, destinationId, currentMinutes);
      if (busRoute && route.arrivalMinutes) {
        const busArrivalMins = busRoute.arrivalMinutes ?? 0;
        if (busArrivalMins < route.arrivalMinutes + 10) {
          return busRoute;
        }
      }
    }
  }

  return route;
};

// Get all stations as options for selection
export const getStationOptions = (): Station[] => {
  return Object.values(stations)
    .filter(s => !s.isWIP)
    .sort((a, b) => a.name.localeCompare(b.name));
};

// Get stations organized by category: interchanges first, then by line
export const getOrganizedStations = (): {
  interchanges: Station[];
  byLine: { line: string; lineName: string; stations: Station[] }[];
} => {
  const allStations = Object.values(stations).filter(s => !s.isWIP);
  
  // Get interchange stations
  const interchanges = allStations
    .filter(s => s.isInterchange)
    .sort((a, b) => a.name.localeCompare(b.name));
  
  // Define line order and names
  const lineOrder = [
    { line: 'blue', name: 'Blue Line (Thaltej ↔ Vastral)' },
    { line: 'red', name: 'Red Line (APMC ↔ Koteshwar)' },
    { line: 'green', name: 'Yellow Line (Koteshwar ↔ Mahatma Mandir)' },
    { line: 'purple', name: 'Purple Line (APMC ↔ GIFT City)' },
  ];
  
  // Get stations by line (excluding ones already in interchanges)
  const interchangeIds = new Set(interchanges.map(s => s.id));
  
  const byLine = lineOrder.map(({ line, name }) => {
    const lineStations = allStations
      .filter((s: typeof allStations[number]) => (s.lines as string[]).includes(line as string) && !interchangeIds.has(s.id))
      .sort((a, b) => a.name.localeCompare(b.name));
    
    return { line, lineName: name, stations: lineStations };
  }).filter(group => group.stations.length > 0);
  
  return { interchanges, byLine };
};

// Bounded cache across dayTypes to avoid wiping Weekday cache on Sunday lookups / after-hours checks.
const MAX_DEPARTURE_CACHE_ENTRIES = 800;
type AvailableDeparture = {
  departureTime: string;
  arrivalTime: string;
  departureMinutes: number;
  arrivalMinutes: number;
  isDirect: boolean;
  interchangeCount: number;
  line?: 'blue' | 'red' | 'green' | 'purple';
};
const departureCache = new Map<string, AvailableDeparture[]>();

const cacheDepartures = (key: string, value: AvailableDeparture[]) => {
  if (departureCache.has(key)) departureCache.delete(key);
  while (departureCache.size >= MAX_DEPARTURE_CACHE_ENTRIES) {
    const oldestKey = departureCache.keys().next().value;
    if (oldestKey === undefined) break;
    departureCache.delete(oldestKey);
  }
  departureCache.set(key, value);
};

// Get all available departure times for a route from origin to destination
export const getAvailableDepartures = (originId: string, destId: string, dayType: string = getDayType()): AvailableDeparture[] => {
  const cacheKey = `${originId}-${destId}-${dayType}`;
  const cached = departureCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  ensureScheduleIndices();
  const originEntries = schedulesByStationIndex.get(originId) || [];

  // 1. Direct Train Fast Path & origin departure collection in one indexed pass (~0.05ms)
  const directResults: AvailableDeparture[] = [];
  const seenDirectDepMins = new Set<number>();
  const departureMinutesList: number[] = [];
  let lastSeenDepMin = -1;

  for (const { schedule, fromIdx, startMinutes, departMin } of originEntries) {
    if (schedule.dayType && schedule.dayType !== dayType) continue;

    if (departMin !== lastSeenDepMin) {
      departureMinutesList.push(departMin);
      lastSeenDepMin = departMin;
    }

    const destIdx = schedule.stations.indexOf(destId, fromIdx + 1);
    if (destIdx !== -1 && !seenDirectDepMins.has(departMin)) {
      const arrMin = startMinutes + schedule.stationTimes[destIdx];
      seenDirectDepMins.add(departMin);
      directResults.push({
        departureTime: formatMinutesToTime(departMin),
        arrivalTime: formatMinutesToTime(arrMin),
        departureMinutes: departMin,
        arrivalMinutes: arrMin,
        isDirect: true,
        interchangeCount: 0,
        line: schedule.line,
      });
    }
  }

  if (directResults.length > 0) {
    // originEntries are already ascending by departMin; iterate backwards for domination pruning
    const pruned: AvailableDeparture[] = [];
    let bestArrival = Infinity;
    for (let i = directResults.length - 1; i >= 0; i--) {
      const r = directResults[i];
      if (r.arrivalMinutes < bestArrival) {
        pruned.push(r);
        bestArrival = r.arrivalMinutes;
      }
    }
    pruned.reverse();
    cacheDepartures(cacheKey, pruned);
    return pruned;
  }

  // Ensure strictly sorted unique departure minutes (handles sub-minute ties cleanly)
  departureMinutesList.sort((a, b) => a - b);

  // Iterate latest departure -> earliest so each earliest-known arrival prunes dominated earlier searches immediately.
  const pruned: AvailableDeparture[] = [];
  let bestArrival = Infinity;

  for (let i = departureMinutesList.length - 1; i >= 0; i--) {
    const depMin = departureMinutesList[i];
    const cutoff = Number.isFinite(bestArrival) && hasMonotonicStationTimes ? bestArrival : undefined;
    const route = planRouteWithDepartureInternal(originId, destId, depMin, dayType, cutoff);
    if (!route?.departureTime || !route.arrivalTime) continue;

    const arrMin = route.arrivalMinutes ?? parseTimeToMinutes(route.arrivalTime);
    if (arrMin < bestArrival) {
      bestArrival = arrMin;
      const trainLine = (route.steps[0]?.line || stations[originId]?.lines[0]) as 'blue' | 'red' | 'green' | 'purple';
      pruned.push({
        departureTime: route.departureTime,
        arrivalTime: route.arrivalTime,
        departureMinutes: depMin,
        arrivalMinutes: arrMin,
        isDirect: !!route.isDirect,
        interchangeCount: route.interchangeCount,
        line: trainLine,
      });
    }
  }

  // Reverse back to chronological order (earliest first)
  pruned.reverse();

  cacheDepartures(cacheKey, pruned);
  return pruned;
};

type PrevEdge = {
  prevStationId: string;
  scheduleId: string;
  fromIdx: number;
  toIdx: number;
  departMinutes: number;
  arriveMinutes: number;
};

const getSchedulesDepartingExactlyAt = (stationId: string, departureMinutes: number, dayType: string): { schedule: TrainSchedule; stationIdx: number; departMinutes: number }[] => {
  ensureScheduleIndices();
  const entries = schedulesByStationIndex.get(stationId) || [];
  const exact: { schedule: TrainSchedule; stationIdx: number; departMinutes: number }[] = [];
  const within1: { schedule: TrainSchedule; stationIdx: number; departMinutes: number }[] = [];
  const within15: { schedule: TrainSchedule; stationIdx: number; departMinutes: number }[] = [];

  // Station schedules are sorted ascending by departMin; binary search the +/-1.5m window
  let i = findFirstScheduleIndexAtOrAfter(entries, departureMinutes - 1.5);
  for (; i < entries.length; i++) {
    const entry = entries[i];
    if (entry.departMin > departureMinutes + 1.5) break;
    if (entry.schedule.dayType && entry.schedule.dayType !== dayType) continue;

    const diff = Math.abs(entry.departMin - departureMinutes);
    if (diff < 0.01) {
      exact.push({ schedule: entry.schedule, stationIdx: entry.fromIdx, departMinutes: entry.departMin });
    } else if (diff <= 1.0 && exact.length === 0) {
      within1.push({ schedule: entry.schedule, stationIdx: entry.fromIdx, departMinutes: entry.departMin });
    } else if (diff <= 1.5 && exact.length === 0 && within1.length === 0) {
      within15.push({ schedule: entry.schedule, stationIdx: entry.fromIdx, departMinutes: entry.departMin });
    }
  }

  if (exact.length > 0) return exact;
  if (within1.length > 0) return within1;
  return within15;
};

const getStationsSlice = (schedule: TrainSchedule, fromIdx: number, toIdx: number) => {
  const slice = fromIdx <= toIdx 
    ? schedule.stations.slice(fromIdx, toIdx + 1)
    : schedule.stations.slice(toIdx, fromIdx + 1).reverse();
  return slice.filter((station, i) => i === 0 || station !== slice[i - 1]);
};

const getBetweenStationsSlice = (schedule: TrainSchedule, fromIdx: number, toIdx: number) => {
  const slice = fromIdx <= toIdx 
    ? schedule.stations.slice(fromIdx + 1, toIdx)
    : schedule.stations.slice(toIdx + 1, fromIdx).reverse();
  return slice.filter((station, i) => i === 0 || station !== slice[i - 1]);
};

const buildRouteFromLegs = (
  originId: string,
  destId: string,
  departureMinutes: number,
  legs: {
    schedule: TrainSchedule;
    fromId: string;
    toId: string;
    fromIdx: number;
    toIdx: number;
    departMinutes: number;
    arriveMinutes: number;
  }[],
  dayType: string = getDayType()
): PlannedRoute | null => {
  const origin = stations[originId];
  const destination = stations[destId];
  if (!origin || !destination) return null;

  // Merge adjacent legs that use the same train schedule
  const mergedLegs: typeof legs = [];
  for (const leg of legs) {
    if (mergedLegs.length > 0 && mergedLegs[mergedLegs.length - 1].schedule.id === leg.schedule.id) {
      const last = mergedLegs[mergedLegs.length - 1];
      last.toId = leg.toId;
      last.toIdx = leg.toIdx;
      last.arriveMinutes = leg.arriveMinutes;
    } else {
      mergedLegs.push({ ...leg });
    }
  }

  const steps: RouteStep[] = [];
  let totalStationsCount = 0;
  let interchangeCount = 0;

  const firstLeg = mergedLegs[0];
  const firstSchedule = firstLeg.schedule;
  const firstFinalStation = firstSchedule.stations[firstSchedule.stations.length - 1];
  const firstFinalName = stations[firstFinalStation]?.name || firstFinalStation.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());

  steps.push({
    type: 'board',
    station: origin,
    line: firstSchedule.line as keyof typeof LINE_COLORS,
    direction: `towards ${firstFinalName}`,
    trainTime: formatMinutesToTime(firstLeg.departMinutes),
    isDirect: mergedLegs.length === 1,
    trainId: firstSchedule.id,
    allStations: getStationsSlice(firstSchedule, firstLeg.fromIdx, firstLeg.toIdx)
  });

  for (let i = 0; i < mergedLegs.length; i++) {
    const leg = mergedLegs[i];

    const currentStation = (i === 0) ? originId : mergedLegs[i-1].toId;
    const betweenIds = getBetweenStationsSlice(leg.schedule, leg.fromIdx, leg.toIdx);
    const stationCount = betweenIds.length + 1;

    let physicalLine = leg.schedule.line;
    const lineStationsList = LINE_STATIONS[physicalLine as keyof typeof LINE_STATIONS];
    if (!lineStationsList || lineStationsList.indexOf(currentStation) === -1 || lineStationsList.indexOf(leg.toId) === -1) {
      for (const [l, stations] of Object.entries(LINE_STATIONS)) {
        if (stations.includes(currentStation) && stations.includes(leg.toId)) {
          physicalLine = l as "blue" | "red" | "green" | "purple";
          break;
        }
      }
    }

    steps.push({
      type: 'travel',
      station: stations[leg.toId],
      line: physicalLine as keyof typeof LINE_COLORS,
      stationCount,
      stations: betweenIds.map(id => stations[id]).filter(Boolean),
      isDirect: mergedLegs.length === 1,
      trainId: leg.schedule.id,
      allStations: getStationsSlice(leg.schedule, leg.fromIdx, leg.toIdx)
    });

    totalStationsCount += stationCount;

    if (i < mergedLegs.length - 1) {
      const nextLeg = mergedLegs[i + 1];
      const waitTime = Math.max(0, nextLeg.departMinutes - leg.arriveMinutes);

      const nextFinalStation = nextLeg.schedule.stations[nextLeg.schedule.stations.length - 1];
      const nextFinalName = stations[nextFinalStation]?.name || nextFinalStation.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());

      steps.push({
        type: 'interchange',
        station: stations[leg.toId],
        line: nextLeg.schedule.line as keyof typeof LINE_COLORS,
        direction: `towards ${nextFinalName}`,
        waitTime,
        trainTime: formatMinutesToTime(nextLeg.departMinutes),
        arrivalTime: formatMinutesToTime(leg.arriveMinutes),
        trainId: nextLeg.schedule.id,
        allStations: getStationsSlice(nextLeg.schedule, nextLeg.fromIdx, nextLeg.toIdx)
      });

      interchangeCount++;
    }
  }

  steps.push({ 
    type: 'alight', 
    station: destination,
    arrivalTime: formatMinutesToTime(mergedLegs[mergedLegs.length - 1].arriveMinutes)
  });

  const lastArrivalMinutes = mergedLegs[mergedLegs.length - 1].arriveMinutes;

  const routeConfidence: PlannedRoute['routeConfidence'] = 'timetable';

  return {
    origin,
    destination,
    steps,
    totalStations: totalStationsCount,
    totalTime: Math.round(lastArrivalMinutes - departureMinutes),
    interchangeCount,
    fare: calculateFare(originId, destId, totalStationsCount),
    departureTime: formatMinutesToTime(departureMinutes),
    arrivalTime: formatMinutesToTime(lastArrivalMinutes),
    departureMinutes,
    arrivalMinutes: lastArrivalMinutes,
    isDirect: legs.length === 1,
    routeConfidence,
    dayType,
  };
};

type IndexedScheduleEntry = {
  schedule: TrainSchedule;
  fromIdx: number;
  startMinutes: number;
  departMin: number;
  suffixId: number;
};

const scheduleById = new Map<string, TrainSchedule>();
const schedulesByStationIndex = new Map<string, IndexedScheduleEntry[]>();
const isUniformSpeedBySuffixId: boolean[] = [];
let hasMonotonicStationTimes = true;

function findFirstScheduleIndexAtOrAfter(entries: IndexedScheduleEntry[], minDepart: number): number {
  let lo = 0;
  let hi = entries.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (entries[mid].departMin < minDepart) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  return lo;
}

function ensureScheduleIndices() {
  if (scheduleById.size === 0) {
    const suffixIdMap = new Map<string, number>();
    const suffixOffsetSignature = new Map<number, string>();
    hasMonotonicStationTimes = true;

    for (const s of trainSchedules) {
      const startMin = s._cachedStartMinutes ?? parseTimeToMinutes(s.startTime);
      s._cachedStartMinutes = startMin;
      scheduleById.set(s.id, s);

      for (let t = 1; t < s.stationTimes.length; t++) {
        if (s.stationTimes[t] < s.stationTimes[t - 1]) {
          hasMonotonicStationTimes = false;
        }
      }

      // Build canonical downstream stop-sequence + offset signature backwards in O(L)
      let tail = s.stations[s.stations.length - 1];
      let relSig = '0';
      for (let i = s.stations.length - 2; i >= 0; i--) {
        const st = s.stations[i];
        tail = `${st}|${tail}`;
        const segDelta = s.stationTimes[i + 1] - s.stationTimes[i];
        relSig = `${segDelta}|${relSig}`;

        let suffixId = suffixIdMap.get(tail);
        if (suffixId === undefined) {
          suffixId = isUniformSpeedBySuffixId.length;
          suffixIdMap.set(tail, suffixId);
          isUniformSpeedBySuffixId.push(true);
          suffixOffsetSignature.set(suffixId, relSig);
        } else if (isUniformSpeedBySuffixId[suffixId] && suffixOffsetSignature.get(suffixId) !== relSig) {
          isUniformSpeedBySuffixId[suffixId] = false;
        }

        let list = schedulesByStationIndex.get(st);
        if (!list) {
          list = [];
          schedulesByStationIndex.set(st, list);
        }
        list.push({
          schedule: s,
          fromIdx: i,
          startMinutes: startMin,
          departMin: startMin + s.stationTimes[i],
          suffixId,
        });
      }
    }

    // Sort each station's departures chronologically once at startup (Timsort is stable on equal departMin)
    for (const list of schedulesByStationIndex.values()) {
      list.sort((a, b) => a.departMin - b.departMin);
    }
  }
}

// Plan route with specific (exact) departure time.
// This MUST honor the chosen departure minute (i.e., start on a train leaving at exactly that time from origin).
const planRouteWithDepartureInternal = (
  originId: string,
  destinationId: string,
  departureMinutes: number,
  dayType: string,
  cutoffArrival?: number
): PlannedRoute | null => {
  ensureScheduleIndices();
  if (cutoffArrival !== undefined && departureMinutes >= cutoffArrival) return null;
  const origin = stations[originId];
  const destination = stations[destinationId];
  if (!origin || !destination) return null;
  if (originId === destinationId) return null;

  // Seed candidates: all trains that depart origin at exactly departureMinutes
  const startingTrains = getSchedulesDepartingExactlyAt(originId, departureMinutes, dayType);
  if (startingTrains.length === 0) return null;

  // Dijkstra / earliest-arrival search, seeded by the chosen departure (no waiting at origin)
  const costMap = new Map<string, number>();
  const prev = new Map<string, PrevEdge & { transfers: number; nonOfficialTransfers: number }>();

  const pq: { stationId: string; cost: number; time: number }[] = [];

  const push = (stationId: string, cost: number, time: number) => {
    pq.push({ stationId, cost, time });
  };

  // Seed from origin using all possible starting trains
  for (const { schedule, stationIdx, departMinutes } of startingTrains) {
    const startMinutes = schedule._cachedStartMinutes ?? parseTimeToMinutes(schedule.startTime);

    for (let toIdx = stationIdx + 1; toIdx < schedule.stations.length; toIdx++) {
      const toId = schedule.stations[toIdx];
      const arriveMinutes = startMinutes + schedule.stationTimes[toIdx];
      if (cutoffArrival !== undefined && arriveMinutes >= cutoffArrival) {
        if (hasMonotonicStationTimes) break;
        continue;
      }
      const cost = arriveMinutes; // initial route, no transfers

      const best = costMap.get(toId) ?? Number.POSITIVE_INFINITY;
      if (cost < best) {
        costMap.set(toId, cost);
        prev.set(toId, {
          prevStationId: originId,
          scheduleId: schedule.id,
          fromIdx: stationIdx,
          toIdx,
          departMinutes,
          arriveMinutes,
          transfers: 0,
          nonOfficialTransfers: 0
        });
        push(toId, cost, arriveMinutes);
      }
    }
  }

  const seenTransferSuffixes = new Set<number>();

  // Search (O(N) min-scan with swap-pop avoids Array.sort + Array.shift allocations on small priority queues)
  while (pq.length > 0) {
    let minIdx = 0;
    for (let i = 1; i < pq.length; i++) {
      if (pq[i].cost < pq[minIdx].cost) minIdx = i;
    }
    const current = pq[minIdx];
    const lastIdx = pq.length - 1;
    if (minIdx !== lastIdx) pq[minIdx] = pq[lastIdx];
    pq.pop();

    const currentBest = costMap.get(current.stationId) ?? Number.POSITIVE_INFINITY;
    if (current.cost !== currentBest) continue;

    if (current.stationId === destinationId) break;
    if (cutoffArrival !== undefined && current.time >= cutoffArrival) continue;

    const stationSchedules = schedulesByStationIndex.get(current.stationId);
    if (!stationSchedules || stationSchedules.length === 0) continue;

    const edgeToCurrent = prev.get(current.stationId);
    const arrivedOnTrainId = edgeToCurrent?.scheduleId;
    const prevLine = arrivedOnTrainId ? scheduleById.get(arrivedOnTrainId)?.line : undefined;
    const defaultBuffer = getTransferBufferMinutes(current.stationId);
    const currentTransfers = edgeToCurrent?.transfers ?? 0;
    const currentNonOfficial = edgeToCurrent?.nonOfficialTransfers ?? 0;
    const nonOfficialAtCurrent = !stations[current.stationId].isInterchange ? 1 : 0;

    let bestDestCost = costMap.get(destinationId) ?? Number.POSITIVE_INFINITY;
    const upperBoundArrival =
      cutoffArrival !== undefined
        ? Math.min(cutoffArrival, Number.isFinite(bestDestCost) ? Math.ceil(bestDestCost) : Infinity)
        : (Number.isFinite(bestDestCost) ? Math.ceil(bestDestCost) : Infinity);

    let i = findFirstScheduleIndexAtOrAfter(stationSchedules, current.time);
    seenTransferSuffixes.clear();

    for (; i < stationSchedules.length; i++) {
      const { schedule, fromIdx, startMinutes, departMin, suffixId } = stationSchedules[i];

      // Upper-bound cutoff: later departures cannot beat an already-found arrival when stationTimes are monotonic
      if (hasMonotonicStationTimes && Number.isFinite(upperBoundArrival) && departMin >= upperBoundArrival) {
        break;
      }

      if (schedule.dayType && schedule.dayType !== dayType) continue;

      // Boarding constraint: must depart at/after arrival time.
      // If boarding a different train, require MIN_TRANSFER_TIME (reduced for same-platform transfers).
      const isTransfer = !!arrivedOnTrainId && arrivedOnTrainId !== schedule.id;
      const isRedGreenPair =
        isTransfer &&
        ((prevLine === 'red' && schedule.line === 'green') || (prevLine === 'green' && schedule.line === 'red'));
      const transferBuffer = !isTransfer ? 0 : isRedGreenPair ? 1 : defaultBuffer;

      if (departMin < current.time + transferBuffer) {
        continue;
      }

      // Dominance pruning: for uniform-speed suffix patterns, the earliest valid catchable transfer
      // on that (suffix, transferClass) dominates all subsequent departures with equal transfer penalty.
      if (isTransfer && isUniformSpeedBySuffixId[suffixId]) {
        const suffixClassKey = (suffixId << 1) | (isRedGreenPair ? 1 : 0);
        if (seenTransferSuffixes.has(suffixClassKey)) {
          continue;
        }
        seenTransferSuffixes.add(suffixClassKey);
      }

      const newTransfers = currentTransfers + (isTransfer ? 1 : 0);
      const newNonOfficial = currentNonOfficial + (isTransfer ? nonOfficialAtCurrent : 0);
      const penalty = (newNonOfficial * 0.01) + (newTransfers * 0.001);

      for (let toIdx = fromIdx + 1; toIdx < schedule.stations.length; toIdx++) {
        const toId = schedule.stations[toIdx];
        const arriveMin = startMinutes + schedule.stationTimes[toIdx];
        if (cutoffArrival !== undefined && arriveMin >= cutoffArrival) {
          if (hasMonotonicStationTimes) break;
          continue;
        }
        const cost = arriveMin + penalty;

        if (hasMonotonicStationTimes && cost >= bestDestCost) {
          break;
        }

        const best = costMap.get(toId) ?? Number.POSITIVE_INFINITY;
        if (cost < best) {
          costMap.set(toId, cost);
          if (toId === destinationId) {
            bestDestCost = cost;
          }
          prev.set(toId, {
            prevStationId: current.stationId,
            scheduleId: schedule.id,
            fromIdx,
            toIdx,
            departMinutes: departMin,
            arriveMinutes: arriveMin,
            transfers: newTransfers,
            nonOfficialTransfers: newNonOfficial
          });
          push(toId, cost, arriveMin);
        }
      }
    }
  }

  const arrivalAtDest = costMap.get(destinationId) ?? Number.POSITIVE_INFINITY;
  if (!Number.isFinite(arrivalAtDest)) return null;

  // Reconstruct legs from prev map
  const legsReversed: {
    schedule: TrainSchedule;
    fromId: string;
    toId: string;
    fromIdx: number;
    toIdx: number;
    departMinutes: number;
    arriveMinutes: number;
  }[] = [];

  let cursor = destinationId;
  while (cursor !== originId) {
    const edge = prev.get(cursor);
    if (!edge) return null;

    const schedule = scheduleById.get(edge.scheduleId);
    if (!schedule) return null;

    legsReversed.push({
      schedule,
      fromId: edge.prevStationId,
      toId: cursor,
      fromIdx: edge.fromIdx,
      toIdx: edge.toIdx,
      departMinutes: edge.departMinutes,
      arriveMinutes: edge.arriveMinutes,
    });

    cursor = edge.prevStationId;
  }

  const legs = legsReversed.reverse();
  if (legs.length === 0) return null;

  return buildRouteFromLegs(originId, destinationId, departureMinutes, legs, dayType);
};

export const planRouteWithDeparture = (
  originId: string,
  destinationId: string,
  departureMinutes: number,
  dayType: string = getDayType()
): PlannedRoute | null => planRouteWithDepartureInternal(originId, destinationId, departureMinutes, dayType);

/**
 * Resolves one representative route at or shortly after `minDepartMinutes` in O(1-3) Dijkstra calls
 * instead of scanning all daily departures (~150 calls), falling back to `planRoute` if needed.
 */
export const planRepresentativeRoute = (
  originId: string,
  destinationId: string,
  dayType: string = 'Mon-Fri',
  minDepartMinutes: number = 540
): PlannedRoute | null => {
  ensureScheduleIndices();
  const entries = schedulesByStationIndex.get(originId);
  if (entries && entries.length > 0) {
    let tried = 0;
    let lastDep = -1;
    for (let i = findFirstScheduleIndexAtOrAfter(entries, minDepartMinutes); i < entries.length && tried < 3; i++) {
      const e = entries[i];
      if (e.schedule.dayType && e.schedule.dayType !== dayType) continue;
      if (e.departMin === lastDep) continue;
      lastDep = e.departMin;
      tried++;
      const route = planRouteWithDepartureInternal(originId, destinationId, e.departMin, dayType);
      if (route) return route;
    }
  }
  return planRoute(originId, destinationId, dayType, minDepartMinutes);
};

export interface SharedSegment {
  trainId: string;
  stations: string[];
}

export interface SharedJourneyOverlap {
  meetupStationId: string;
  lastSharedStationId: string;
  sharedStations: string[];
  sharedStopsCount: number;
  sharedTrainIds: string[];
  isSameOriginAsMeetup: boolean;
  endsTogether: boolean;
  userArriveAtMeetupTime?: string;
  sharedDepartureTime?: string;
  meetupWaitMinutes?: number;
}

/**
 * Analyzes how a user's planned route overlaps with a friend's shared train segments.
 */
export const analyzeSharedJourneyOverlap = (
  route: PlannedRoute | null,
  sharedSegments: SharedSegment[] | null | undefined
): SharedJourneyOverlap | null => {
  if (!route || !sharedSegments || sharedSegments.length === 0) return null;

  const sharedTrainIds = sharedSegments.map(s => s.trainId);
  const commonMetros = route.steps
    .filter(step => step.trainId && sharedTrainIds.includes(step.trainId))
    .map(step => step.trainId as string);

  if (commonMetros.length === 0) return null;

  const sharedStations: string[] = [];
  let meetupStepIndex = -1;

  route.steps.forEach((step, idx) => {
    if (step.trainId) {
      const seg = sharedSegments.find(s => s.trainId === step.trainId);
      if (seg && step.allStations) {
        let addedFromStep = false;
        step.allStations.forEach(stationId => {
          if (seg.stations.includes(stationId) && !sharedStations.includes(stationId)) {
            sharedStations.push(stationId);
            addedFromStep = true;
          }
        });
        if (addedFromStep && meetupStepIndex === -1) {
          meetupStepIndex = idx;
        }
      }
    }
  });

  if (sharedStations.length < 2) return null;

  const meetupStationId = sharedStations[0];
  const lastSharedStationId = sharedStations[sharedStations.length - 1];
  const boardingStep = route.steps.find(
    s => (s.type === 'board' || s.type === 'interchange') && s.station?.id === meetupStationId && s.trainId && sharedTrainIds.includes(s.trainId)
  ) || (meetupStepIndex >= 0 ? route.steps[meetupStepIndex] : undefined);

  return {
    meetupStationId,
    lastSharedStationId,
    sharedStations,
    sharedStopsCount: sharedStations.length - 1,
    sharedTrainIds: Array.from(new Set(commonMetros)),
    isSameOriginAsMeetup: route.origin.id === meetupStationId,
    endsTogether: route.destination.id === lastSharedStationId,
    userArriveAtMeetupTime: boardingStep?.type === 'interchange' ? boardingStep.arrivalTime : undefined,
    sharedDepartureTime: boardingStep?.trainTime || (route.origin.id === meetupStationId ? route.departureTime : undefined),
    meetupWaitMinutes: boardingStep?.type === 'interchange' ? boardingStep.waitTime : undefined,
  };
};

/**
 * Returns scheduled HH:MM times per station ID across all scheduled legs of a route.
 */
export const getRouteStopTimes = (route: PlannedRoute | null): Record<string, string> => {
  if (!route) return {};
  const times: Record<string, string> = {};

  for (const step of route.steps) {
    if (!step.trainId || !step.allStations || step.allStations.length === 0) continue;
    const schedule = trainSchedules.find(s => s.id === step.trainId);
    if (!schedule) continue;

    const startMin = schedule._cachedStartMinutes ?? parseTimeToMinutes(schedule.startTime);
    for (const stationId of step.allStations) {
      const idx = schedule.stations.indexOf(stationId);
      if (idx !== -1 && times[stationId] === undefined) {
        times[stationId] = formatMinutesToTime(startMin + schedule.stationTimes[idx]);
      }
    }
  }

  return times;
};

/**
 * SOPHISTICATED JOURNEY COORDINATION ALGORITHM
 * 
 * Problem: User 1 shares a journey (e.g., Paldi → GNLU on a corridor train).
 * User 2 wants to travel from a different origin (e.g., Thaltej) to possibly the same or different destination.
 * Goal: Find a route for User 2 that maximizes the time they travel TOGETHER with User 1 on the SAME train.
 * 
 * Algorithm:
 * 1. Get the shared train's FULL schedule (not just the segment User 1 travels)
 * 2. Find ALL stations on this train's route that come BEFORE or AT User 2's destination
 * 3. For each candidate interchange station, calculate when the shared train arrives there
 * 4. Find the earliest route for User 2 to reach each interchange
 * 5. Select the interchange that:
 *    a) User 2 can reach BEFORE the shared train arrives
 *    b) Maximizes the number of stops User 2 travels WITH User 1
 * 6. Build the complete route: User 2's connecting journey + shared train segment
 */

const extractLegsFromRoute = (route: PlannedRoute): {
  schedule: TrainSchedule;
  fromId: string;
  toId: string;
  fromIdx: number;
  toIdx: number;
  departMinutes: number;
  arriveMinutes: number;
}[] => {
  const extractedLegs: {
    schedule: TrainSchedule;
    fromId: string;
    toId: string;
    fromIdx: number;
    toIdx: number;
    departMinutes: number;
    arriveMinutes: number;
  }[] = [];
  let legFromId: string = '';
  let legFromIdx: number = -1;
  let legDepartMin: number = 0;
  let currentSchedule: TrainSchedule | null = null;
  
  for (const step of route.steps) {
    if (step.type === 'board' && step.trainId && step.station) {
      currentSchedule = trainSchedules.find(s => s.id === step.trainId) || null;
      if (currentSchedule) {
        legFromId = step.station.id;
        legFromIdx = currentSchedule.stations.indexOf(legFromId);
        const schedStart = parseTimeToMinutes(currentSchedule.startTime);
        legDepartMin = schedStart + (legFromIdx >= 0 ? currentSchedule.stationTimes[legFromIdx] : 0);
      }
    } else if (step.type === 'interchange' && step.station && currentSchedule) {
      const legToId = step.station.id;
      const legToIdx = currentSchedule.stations.indexOf(legToId);
      const schedStart = parseTimeToMinutes(currentSchedule.startTime);
      const legArriveMin = schedStart + (legToIdx >= 0 ? currentSchedule.stationTimes[legToIdx] : 0);
      
      if (legFromIdx >= 0 && legToIdx >= 0 && legToIdx !== legFromIdx) {
        extractedLegs.push({
          schedule: currentSchedule,
          fromId: legFromId,
          toId: legToId,
          fromIdx: legFromIdx,
          toIdx: legToIdx,
          departMinutes: legDepartMin,
          arriveMinutes: legArriveMin
        });
      }
      
      currentSchedule = trainSchedules.find(s => s.id === step.trainId) || null;
      if (currentSchedule) {
        legFromId = step.station.id;
        legFromIdx = currentSchedule.stations.indexOf(legFromId);
        const newSchedStart = parseTimeToMinutes(currentSchedule.startTime);
        legDepartMin = newSchedStart + (legFromIdx >= 0 ? currentSchedule.stationTimes[legFromIdx] : 0);
      }
    } else if (step.type === 'alight' && step.station && currentSchedule) {
      const legToId = step.station.id;
      const legToIdx = currentSchedule.stations.indexOf(legToId);
      const schedStart = parseTimeToMinutes(currentSchedule.startTime);
      const legArriveMin = schedStart + (legToIdx >= 0 ? currentSchedule.stationTimes[legToIdx] : 0);
      
      if (legFromIdx >= 0 && legToIdx >= 0 && legToIdx !== legFromIdx) {
        extractedLegs.push({
          schedule: currentSchedule,
          fromId: legFromId,
          toId: legToId,
          fromIdx: legFromIdx,
          toIdx: legToIdx,
          departMinutes: legDepartMin,
          arriveMinutes: legArriveMin
        });
      }
      currentSchedule = null;
    }
  }
  return extractedLegs;
};

export const findCommonTrainRoute = (
  sharedSegments: SharedSegment[],
  userOriginId: string,
  userDestId: string,
  currentTimeMins: number = getCurrentTimeMinutes(),
  dayType: string = getDayType()
): PlannedRoute | null => {
  const origin = stations[userOriginId];
  const dest = stations[userDestId];
  if (!origin || !dest || userOriginId === userDestId || !sharedSegments?.length) return null;

  interface InterchangeCandidate {
    stationId: string;
    stationIdx: number;
    trainArrivalMin: number;
    sharedStopsWithUser1: number;
    totalStopsOnSharedTrain: number;
  }

  interface ViableOption {
    segmentIdx: number;
    candidate: InterchangeCandidate;
    latestDepartureMinutes: number | null;
    travelTime: number;
    waitAtMeetup: number;
    arrivalAtInterchange: number;
    sharedSchedule: TrainSchedule;
    user1LastIdx: number;
    user2DestIdx: number;
  }

  const viableOptions: ViableOption[] = [];

  for (let segmentIdx = 0; segmentIdx < sharedSegments.length; segmentIdx++) {
    const segment = sharedSegments[segmentIdx];
    const sharedSchedule = trainSchedules.find(s => s.id === segment.trainId);
    if (!sharedSchedule) continue;

    const scheduleStartMin = sharedSchedule._cachedStartMinutes ?? parseTimeToMinutes(sharedSchedule.startTime);
    const user2DestIdx = sharedSchedule.stations.indexOf(userDestId);

    const user1Stations = new Set(segment.stations);
    let user1FirstIdx = -1;
    let user1LastIdx = -1;
    for (let i = 0; i < sharedSchedule.stations.length; i++) {
      if (user1Stations.has(sharedSchedule.stations[i])) {
        if (user1FirstIdx === -1) user1FirstIdx = i;
        user1LastIdx = i;
      }
    }
    if (user1FirstIdx === -1) continue;

    const candidates: InterchangeCandidate[] = [];
    for (let i = 0; i <= user1LastIdx; i++) {
      const stationId = sharedSchedule.stations[i];
      const trainArrivalMin = scheduleStartMin + sharedSchedule.stationTimes[i];

      let endIdx: number;
      if (user2DestIdx !== -1 && user2DestIdx <= user1LastIdx) {
        endIdx = user2DestIdx;
      } else {
        endIdx = user1LastIdx;
      }

      const overlapStart = Math.max(i, user1FirstIdx);
      const overlapEnd = Math.min(endIdx, user1LastIdx);
      const sharedStopsWithUser1 = Math.max(0, overlapEnd - overlapStart);
      const totalStopsOnSharedTrain = endIdx > i ? endIdx - i : 0;

      if (sharedStopsWithUser1 > 0 && totalStopsOnSharedTrain > 0) {
        candidates.push({
          stationId,
          stationIdx: i,
          trainArrivalMin,
          sharedStopsWithUser1,
          totalStopsOnSharedTrain
        });
      }
    }

    for (const candidate of candidates) {
      if (candidate.stationId === userOriginId) {
        if (currentTimeMins <= candidate.trainArrivalMin) {
          viableOptions.push({
            segmentIdx,
            candidate,
            latestDepartureMinutes: null,
            travelTime: 0,
            waitAtMeetup: Math.max(0, candidate.trainArrivalMin - currentTimeMins),
            arrivalAtInterchange: currentTimeMins,
            sharedSchedule,
            user1LastIdx,
            user2DestIdx
          });
        }
        continue;
      }

      const baseTransferBuffer = getTransferBufferMinutes(candidate.stationId);
      const departures = getAvailableDepartures(userOriginId, candidate.stationId, dayType);
      const possibleDepartures = departures.filter(d => {
        const sameCorridor = (d.line === 'red' && sharedSchedule.line === 'green') ||
          (d.line === 'green' && sharedSchedule.line === 'red');
        const requiredBuffer = sameCorridor ? 1 : baseTransferBuffer;
        return d.departureMinutes >= currentTimeMins && d.arrivalMinutes + requiredBuffer <= candidate.trainArrivalMin;
      });

      if (possibleDepartures.length > 0) {
        // Pick the latest departure that still makes the meetup transfer so waiting at the station is minimized
        const bestDep = possibleDepartures.reduce((best, cur) =>
          cur.departureMinutes > best.departureMinutes ? cur : best
        );
        viableOptions.push({
          segmentIdx,
          candidate,
          latestDepartureMinutes: bestDep.departureMinutes,
          travelTime: Math.max(1, bestDep.arrivalMinutes - bestDep.departureMinutes),
          waitAtMeetup: Math.max(0, candidate.trainArrivalMin - bestDep.arrivalMinutes),
          arrivalAtInterchange: bestDep.arrivalMinutes,
          sharedSchedule,
          user1LastIdx,
          user2DestIdx
        });
      }
    }
  }

  if (viableOptions.length === 0) return null;

  // Select the best meetup option: shortest connecting travel first, then most shared stops, then minimal platform wait
  viableOptions.sort((a, b) => {
    if (a.travelTime !== b.travelTime) {
      return a.travelTime - b.travelTime;
    }

    if (b.candidate.sharedStopsWithUser1 !== a.candidate.sharedStopsWithUser1) {
      return b.candidate.sharedStopsWithUser1 - a.candidate.sharedStopsWithUser1;
    }

    if (a.waitAtMeetup !== b.waitAtMeetup) {
      return a.waitAtMeetup - b.waitAtMeetup;
    }

    if (a.segmentIdx !== b.segmentIdx) {
      return a.segmentIdx - b.segmentIdx;
    }

    return a.arrivalAtInterchange - b.arrivalAtInterchange;
  });

  const bestOption = viableOptions[0];
  const bestCandidate = bestOption.candidate;
  const sharedSchedule = bestOption.sharedSchedule;
  const user1LastIdx = bestOption.user1LastIdx;
  const user2DestIdx = bestOption.user2DestIdx;

  let bestRouteToInterchange: PlannedRoute | null = null;
  if (bestOption.latestDepartureMinutes !== null) {
    bestRouteToInterchange = planRouteWithDeparture(
      userOriginId,
      bestCandidate.stationId,
      bestOption.latestDepartureMinutes,
      dayType
    );
    if (!bestRouteToInterchange) return null;
  }

  const scheduleStartMin = sharedSchedule._cachedStartMinutes ?? parseTimeToMinutes(sharedSchedule.startTime);

  // Determine where User 2 should alight from the shared train
  let alightIdx: number;
  let alightStationId: string;

  if (user2DestIdx !== -1 && user2DestIdx > bestCandidate.stationIdx) {
    // User 2's destination is on the shared train
    alightIdx = user2DestIdx;
    alightStationId = userDestId;
  } else {
    // User 2's destination is NOT on the shared train, or is before the interchange
    // Ride together as far as possible, then transfer
    alightIdx = user1LastIdx;
    alightStationId = sharedSchedule.stations[user1LastIdx];
  }

  const departFromInterchange = scheduleStartMin + sharedSchedule.stationTimes[bestCandidate.stationIdx];
  const arriveAtAlight = scheduleStartMin + sharedSchedule.stationTimes[alightIdx];

  const legs: {
    schedule: TrainSchedule;
    fromId: string;
    toId: string;
    fromIdx: number;
    toIdx: number;
    departMinutes: number;
    arriveMinutes: number;
  }[] = [];

  if (bestRouteToInterchange) {
    legs.push(...extractLegsFromRoute(bestRouteToInterchange));
  }

  legs.push({
    schedule: sharedSchedule,
    fromId: bestCandidate.stationId,
    toId: alightStationId,
    fromIdx: bestCandidate.stationIdx,
    toIdx: alightIdx,
    departMinutes: departFromInterchange,
    arriveMinutes: arriveAtAlight
  });

  if (alightStationId !== userDestId) {
    const baseContinueBuffer = getTransferBufferMinutes(alightStationId);
    const departures = getAvailableDepartures(alightStationId, userDestId, dayType);
    const validDepartures = departures.filter(d => {
      const sameCorridor = (d.line === 'red' && sharedSchedule.line === 'green') ||
        (d.line === 'green' && sharedSchedule.line === 'red');
      const requiredBuffer = sameCorridor ? 1 : baseContinueBuffer;
      return d.departureMinutes >= arriveAtAlight + requiredBuffer;
    });

    let continueRoute: PlannedRoute | null = null;
    if (validDepartures.length > 0) {
      validDepartures.sort((a, b) => a.departureMinutes - b.departureMinutes);
      continueRoute = planRouteWithDeparture(alightStationId, userDestId, validDepartures[0].departureMinutes, dayType);
    }

    if (continueRoute) {
      legs.push(...extractLegsFromRoute(continueRoute));
    } else {
      return null;
    }
  }

  if (legs.length === 0) {
    return null;
  }

  const firstDepart = legs[0].departMinutes;
  const result = buildRouteFromLegs(userOriginId, userDestId, firstDepart, legs, dayType);

  if (result && !result.arrivalMinutes) {
    result.arrivalMinutes = legs[legs.length - 1].arriveMinutes;
  }

  return result;
};

export interface JourneyProgress {
  progress: number; // 0 to 1
  status: 'upcoming' | 'ongoing' | 'completed';
  currentStationId?: string;
  nextStationId?: string;
  isAtStation: boolean;
  statusText: string;
  subStatusText?: string;
  passedStationIds: string[];
}

/**
 * Calculates current progress along a route based on current time (minutes since midnight)
 * with precise timetable synchronisation and station-level dwell awareness.
 */
export const calculateJourneyProgress = (
  route: PlannedRoute,
  currentTimeMins: number,
  language: Language = 'en'
): JourneyProgress => {
  const depTime = route.departureMinutes ?? parseTimeToMinutes(route.departureTime || '00:00');
  const arrTime = route.arrivalMinutes ?? parseTimeToMinutes(route.arrivalTime || '00:00');

  // Localized station label; falls back to the raw id for unknown ids
  const sName = (id: string): string => (stations[id] ? getStationName(stations[id], language) : id);

  // Collect all unique station IDs in the entire journey
  const allRouteStationIds: string[] = [];
  route.steps.forEach(step => {
    if (step.allStations) {
      step.allStations.forEach(id => {
        if (!allRouteStationIds.includes(id)) allRouteStationIds.push(id);
      });
    } else if (step.station && !allRouteStationIds.includes(step.station.id)) {
      allRouteStationIds.push(step.station.id);
    }
  });

  if (currentTimeMins < depTime) {
    const minsUntil = Math.max(0, Math.ceil(depTime - currentTimeMins));
    const firstTravel = route.steps.find(s => s.type === 'travel');
    const firstNext = firstTravel?.allStations?.[1] || firstTravel?.station?.id || route.destination.id;

    return {
      progress: 0,
      status: 'upcoming',
      isAtStation: true,
      currentStationId: route.origin.id,
      nextStationId: firstNext,
      statusText: minsUntil <= 0
        ? t('journey.departingFrom', language).replace('{station}', getStationName(route.origin, language))
        : t('journey.startingIn', language).replace('{station}', getStationName(route.origin, language)).replace('{mins}', String(minsUntil)),
      subStatusText: t('journey.scheduledDep', language).replace('{time}', route.departureTime || formatMinutesToTime(depTime)),
      passedStationIds: []
    };
  }

  if (currentTimeMins >= arrTime) {
    return {
      progress: 1,
      status: 'completed',
      isAtStation: true,
      currentStationId: route.destination.id,
      statusText: t('journey.arrivedAt', language).replace('{station}', getStationName(route.destination, language)),
      subStatusText: `Trip completed at ${route.arrivalTime || formatMinutesToTime(arrTime)}`,
      passedStationIds: allRouteStationIds
    };
  }

  const duration = Math.max(1, arrTime - depTime);
  const elapsed = Math.max(0, currentTimeMins - depTime);
  const overallProgress = Math.min(1, elapsed / duration);

  const passedStationIds: string[] = [];
  let found = false;
  let resultPos: Partial<JourneyProgress> = {};

  let currentAccumulatedTime = depTime;

  for (let i = 0; i < route.steps.length; i++) {
    if (found) break;
    const step = route.steps[i];

    if (step.type === 'board') {
      const trainDepartureTime = route.departureMinutes ?? parseTimeToMinutes(step.trainTime || route.departureTime || '00:00');
      currentAccumulatedTime = trainDepartureTime;
      continue;
    }

    if (step.type === 'travel') {
      const schedule = step.trainId ? trainSchedules.find(s => s.id === step.trainId) : null;
      const stationsInLeg = (step.allStations && step.allStations.length > 0)
        ? step.allStations
        : (() => {
            const prevStation = (() => {
              for (let j = i - 1; j >= 0; j--) {
                const s = route.steps[j];
                if (s.type === 'travel') return s.station;
                if (s.type === 'board') return route.origin;
              }
              return route.origin;
            })();
            return [prevStation.id, ...(step.stations?.map(s => s.id) || []), step.station.id].filter((v, idx, arr) => arr.indexOf(v) === idx);
          })();

      if (schedule && stationsInLeg.length >= 2) {
        const startMinutes = parseTimeToMinutes(schedule.startTime);

        for (let j = 0; j < stationsInLeg.length; j++) {
          const sId = stationsInLeg[j];
          const sIdx = schedule.stations.indexOf(sId);
          if (sIdx === -1) continue;

          const arrJ = startMinutes + schedule.stationTimes[sIdx];
          const dwellJ = (sIdx === 0 ? 0 : (stations[sId]?.isInterchange ? 0.75 : 0.5));
          const depJ = arrJ + dwellJ;

          if (j < stationsInLeg.length - 1) {
            const nextSId = stationsInLeg[j + 1];
            const nextIdx = schedule.stations.indexOf(nextSId);
            const arrNext = nextIdx !== -1 ? startMinutes + schedule.stationTimes[nextIdx] : depJ + 2.5;

            // 1. Train stopped / dwelling at station j
            if (currentTimeMins >= arrJ && currentTimeMins < depJ) {
              resultPos = {
                currentStationId: sId,
                nextStationId: nextSId,
                isAtStation: true,
                statusText: j === 0
                  ? t('journey.boardingAt', language).replace('{station}', sName(sId))
                  : t('journey.atStation', language).replace('{station}', sName(sId)),
                subStatusText: t('journey.nextStop', language).replace('{station}', sName(nextSId))
              };
              for (let k = 0; k < j; k++) {
                if (!passedStationIds.includes(stationsInLeg[k])) passedStationIds.push(stationsInLeg[k]);
              }
              found = true;
              break;
            }

            // 2. Train moving between station j and next station
            if (currentTimeMins >= depJ && currentTimeMins < arrNext) {
              const minsToNext = Math.max(0, Math.ceil(arrNext - currentTimeMins));
              resultPos = {
                currentStationId: sId,
                nextStationId: nextSId,
                isAtStation: false,
                statusText: t('journey.enRouteTo', language).replace('{station}', sName(nextSId)),
                subStatusText: minsToNext <= 1
                  ? t('journey.approaching', language).replace('{station}', sName(nextSId))
                  : t('journey.departed', language).replace('{station}', sName(sId)).replace('{mins}', String(minsToNext))
              };
              for (let k = 0; k <= j; k++) {
                if (!passedStationIds.includes(stationsInLeg[k])) passedStationIds.push(stationsInLeg[k]);
              }
              found = true;
              break;
            }
          } else {
            // Reached final station of this leg
            if (currentTimeMins >= arrJ) {
              for (let k = 0; k <= j; k++) {
                if (!passedStationIds.includes(stationsInLeg[k])) passedStationIds.push(stationsInLeg[k]);
              }
            }
          }
        }

        // Set accumulated time to the end of this schedule leg
        const lastIdx = schedule.stations.indexOf(stationsInLeg[stationsInLeg.length - 1]);
        if (lastIdx !== -1) {
          currentAccumulatedTime = startMinutes + schedule.stationTimes[lastIdx];
        }
      } else {
        // Fallback for non-scheduled or walking steps
        const prevStation = (() => {
          for (let j = i - 1; j >= 0; j--) {
            const s = route.steps[j];
            if (s.type === 'travel') return s.station;
            if (s.type === 'board') return route.origin;
          }
          return route.origin;
        })();

        const accurateTime = getAccurateTravelTime(prevStation.id, step.station.id);
        const stepDuration = accurateTime || (step.stationCount || 1) * 2.5;
        const stepEndTime = currentAccumulatedTime + stepDuration;

        if (currentTimeMins >= currentAccumulatedTime && currentTimeMins < stepEndTime) {
          const stepProgress = (currentTimeMins - currentAccumulatedTime) / stepDuration;
          const segmentCount = Math.max(1, stationsInLeg.length - 1);
          const segmentIdx = Math.max(0, Math.min(segmentCount - 1, Math.floor(stepProgress * segmentCount)));
          const progressInSegment = (stepProgress * segmentCount) % 1;

          const s1 = stationsInLeg[segmentIdx];
          const s2 = stationsInLeg[segmentIdx + 1] || s1;

          const atStation = progressInSegment < 0.15;
          const activeStation = atStation ? s1 : (progressInSegment > 0.85 ? s2 : s1);

          resultPos = {
            currentStationId: activeStation,
            nextStationId: s2,
            isAtStation: atStation,
            statusText: atStation
              ? t('journey.atStation', language).replace('{station}', sName(activeStation))
              : t('journey.enRouteTo', language).replace('{station}', sName(s2)),
            subStatusText: atStation
              ? t('journey.nextShort', language).replace('{station}', sName(s2))
              : t('journey.departed', language).replace('{station}', sName(s1)).replace('{mins}', '')
          };

          for (let k = 0; k <= segmentIdx; k++) {
            if (!passedStationIds.includes(stationsInLeg[k])) passedStationIds.push(stationsInLeg[k]);
          }
          found = true;
          break;
        } else if (currentTimeMins >= stepEndTime) {
          for (const sId of stationsInLeg) {
            if (!passedStationIds.includes(sId)) passedStationIds.push(sId);
          }
        }
        currentAccumulatedTime = stepEndTime;
      }
    } else if (step.type === 'interchange') {
      const waitTime = step.waitTime || 5;
      const stepEndTime = currentAccumulatedTime + waitTime;
      const nextStep = route.steps[i + 1];
      const nextDest = nextStep?.allStations?.[1] || nextStep?.station?.id;

      if (currentTimeMins >= currentAccumulatedTime && currentTimeMins < stepEndTime) {
        const waitRemaining = Math.max(0, Math.ceil(stepEndTime - currentTimeMins));
        resultPos = {
          currentStationId: step.station.id,
          nextStationId: nextDest,
          isAtStation: true,
          statusText: t('journey.interchangingAt', language).replace('{station}', getStationName(step.station, language)),
          subStatusText: step.trainTime
            ? t('journey.nextTrainAt', language).replace('{time}', step.trainTime).replace('{mins}', String(waitRemaining))
            : t('journey.connectingTo', language).replace('{line}', String(step.line))
        };
        if (!passedStationIds.includes(step.station.id)) passedStationIds.push(step.station.id);
        found = true;
        break;
      }
      currentAccumulatedTime = stepEndTime;
    } else if (step.type === 'bus') {
      const busDuration = step.busDestination === 'PDEU' || step.busDestination === 'PDPU' ? BUS_TIME_GNLU_TO_PDPU : BUS_TIME_GNLU_TO_GIFT;
      const stepEndTime = currentAccumulatedTime + busDuration;
      if (currentTimeMins >= currentAccumulatedTime && currentTimeMins < stepEndTime) {
        resultPos = {
          currentStationId: step.station.id,
          isAtStation: false,
          statusText: t('journey.busTo', language).replace('{destination}', String(step.busDestination)),
          subStatusText: t('journey.feederBus', language)
        };
        found = true;
        break;
      }
      currentAccumulatedTime = stepEndTime;
    }
  }

  return {
    progress: overallProgress,
    status: 'ongoing',
    isAtStation: resultPos.isAtStation ?? false,
    currentStationId: resultPos.currentStationId ?? route.origin.id,
    nextStationId: resultPos.nextStationId,
    statusText: resultPos.statusText ?? t('journey.enRouteTo', language).replace('{station}', getStationName(route.destination, language)),
    subStatusText: resultPos.subStatusText,
    passedStationIds
  };
};
