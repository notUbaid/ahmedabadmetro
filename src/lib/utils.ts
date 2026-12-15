import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Extract time components in Indian Standard Time (Asia/Kolkata) using Intl.DateTimeFormat.
 * Guaranteed to produce true IST wall-clock values regardless of system/runner timezone.
 */
export const getISTTimeComponents = (baseDate: Date = new Date()): {
  hours: number;
  minutes: number;
  seconds: number;
  dayOfWeek: number;
  timeString: string;
} => {
  // IST is fixed UTC+05:30 (330 minutes = 19,800,000 ms) with no daylight saving.
  // Using direct UTC millisecond projection avoids costly new Intl.DateTimeFormat instantiation 5x/sec.
  const istMs = baseDate.getTime() + 19800000;
  const istDate = new Date(istMs);
  const hours = istDate.getUTCHours();
  const minutes = istDate.getUTCMinutes();
  const seconds = istDate.getUTCSeconds();
  const dayOfWeek = istDate.getUTCDay();
  const timeString = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;

  return { hours, minutes, seconds, dayOfWeek, timeString };
};

/**
 * Returns total minutes since midnight in Indian Standard Time (0..1439).
 */
export const getISTMinutes = (baseDate: Date = new Date()): number => {
  const { hours, minutes } = getISTTimeComponents(baseDate);
  return hours * 60 + minutes;
};

/**
 * Returns a Date object artificially aligned so that local getHours(), getMinutes(),
 * and getDay() return true Indian Standard Time (IST) values across all platforms.
 */
export const getISTDate = (baseDate?: Date): Date => {
  const now = baseDate || new Date();
  const localOffsetMinutes = -now.getTimezoneOffset();
  const istOffsetMinutes = 330; // UTC+5:30
  const shift = istOffsetMinutes - localOffsetMinutes;
  return new Date(now.getTime() + shift * 60000);
};

/**
 * Minutes from `nowMinutes` until `targetMinutes`, service-day aware.
 * Times in the 00:00–04:59 window belong to the tail of the current service
 * day, so when "now" is already past them they refer to tomorrow's first
 * services — not a time ~24h in the past.
 */
export const minutesUntil = (targetMinutes: number, nowMinutes: number): number => {
  if (targetMinutes <= 300 && targetMinutes < nowMinutes) {
    return targetMinutes + 24 * 60 - nowMinutes;
  }
  return targetMinutes - nowMinutes;
};

export const STATION_EXIT_BUFFER_MINS = 1;

/**
 * Adds a walking/exit buffer (default 1 min to alight & exit the station gate)
 * and normalizes within a 24h day (0..1439).
 */
export const getStationExitMinutes = (
  arrivalMinutes: number,
  bufferMins: number = STATION_EXIT_BUFFER_MINS
): number => {
  return (((Math.round(arrivalMinutes) + bufferMins) % 1440) + 1440) % 1440;
};

/**
 * Parses an "HH:MM" clock string into total minutes since midnight.
 */
export const parseTimeToMinutes = (time: string): number => {
  const parts = String(time || '').split(':');
  if (parts.length !== 2) return 0;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return (((h * 60 + m) % 1440) + 1440) % 1440;
};

/**
 * Formats minutes since midnight cleanly in 24-hour HH:MM notation.
 */
export const formatMinutes24h = (totalMinutes: number): string => {
  const clamped = ((Math.floor(totalMinutes) % 1440) + 1440) % 1440;
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};

/**
 * Formats minutes since midnight into friendly 12-hour commuter display (e.g. "9:08 AM").
 */
export const formatMinutes12h = (totalMinutes: number): string => {
  const clamped = ((Math.floor(totalMinutes) % 1440) + 1440) % 1440;
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  const period = h >= 12 ? 'PM' : 'AM';
  const displayH = h % 12 || 12;
  return `${displayH}:${String(m).padStart(2, '0')} ${period}`;
};

/**
 * Great-circle distance between two coordinates in meters using the Haversine formula.
 */
export const getHaversineDistance = (lat1: number, lon1: number, lat2: number, lon2: number): number => {
  const R = 6371000; // Earth's radius in meters
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
};
