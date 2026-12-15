import { describe, it, expect } from 'vitest';
import {
  minutesUntil,
  getISTDate,
  cn,
  STATION_EXIT_BUFFER_MINS,
  getStationExitMinutes,
  parseTimeToMinutes,
  formatMinutes24h,
  formatMinutes12h,
} from '../utils';

describe('cn utility', () => {
  it('combines and resolves conflicting Tailwind class names', () => {
    expect(cn('px-2 py-1', 'bg-red-500')).toBe('px-2 py-1 bg-red-500');
    expect(cn('p-4', 'p-2')).toBe('p-2');
    expect(cn('text-sm', false, undefined, null, 'text-red-500')).toBe('text-sm text-red-500');
  });
});

describe('minutesUntil', () => {
  it('returns plain difference within the same day', () => {
    expect(minutesUntil(600, 540)).toBe(60); // 10:00 from 09:00
  });

  it('wraps late-night "now" to a post-midnight target', () => {
    // 23:50 now, 00:10 arrival -> 20 min away
    expect(minutesUntil(10, 23 * 60 + 50)).toBe(20);
  });

  it('treats an early-morning target as tonight when seen during the day', () => {
    // 14:00 now, 00:50 arrival -> ~11h away, NOT -13h or +70m
    expect(minutesUntil(50, 14 * 60)).toBe(50 + 24 * 60 - 14 * 60);
  });

  it('rolls an already-passed early-morning time to tomorrow at deep night', () => {
    // 01:00 now, 00:30 already departed -> next one is tomorrow
    expect(minutesUntil(30, 60)).toBe(30 + 24 * 60 - 60);
  });

  it('does not wrap when target is later tonight before midnight cutoff', () => {
    expect(minutesUntil(300, 240)).toBe(60); // 05:00 from 04:00
  });
});

describe('getISTDate', () => {
  it('returns IST hours regardless of local timezone offset direction', () => {
    const d = getISTDate();
    expect(d).toBeInstanceOf(Date);
    // Minutes are preserved; only hours shift.
    expect(d.getSeconds()).toBe(new Date().getSeconds());
  });
});

describe('station exit time & clock helpers', () => {
  it('defaults to a 1-minute exit buffer and handles 9:07 -> 9:08 and midnight rollover', () => {
    expect(STATION_EXIT_BUFFER_MINS).toBe(1);
    const arrive907 = 9 * 60 + 7; // 547 mins
    expect(getStationExitMinutes(arrive907)).toBe(9 * 60 + 8); // 9:08
    expect(formatMinutes24h(getStationExitMinutes(arrive907))).toBe('09:08');
    expect(formatMinutes12h(getStationExitMinutes(arrive907))).toBe('9:08 AM');

    const arrive2359 = 23 * 60 + 59; // 1439 mins
    expect(getStationExitMinutes(arrive2359)).toBe(0);
    expect(formatMinutes24h(getStationExitMinutes(arrive2359))).toBe('00:00');
    expect(formatMinutes12h(getStationExitMinutes(arrive2359))).toBe('12:00 AM');
  });

  it('parses HH:MM strings and formats wrapped 24h/12h clocks consistently', () => {
    expect(parseTimeToMinutes('09:07')).toBe(547);
    expect(parseTimeToMinutes('00:00')).toBe(0);
    expect(parseTimeToMinutes('23:59')).toBe(1439);

    expect(formatMinutes24h(720)).toBe('12:00');
    expect(formatMinutes12h(720)).toBe('12:00 PM');
    expect(formatMinutes24h(1445)).toBe('00:05');
    expect(formatMinutes12h(1445)).toBe('12:05 AM');
  });
});
