import { addDays, clock } from './engine/rules';
import type { Answer, Route, Trip } from './engine/types';

export const SHORT: Record<Answer, string> = { DONT_GO: 'Don’t go', CALL_FIRST: 'Call first', NO_CONFLICT: 'No conflict' };
export const GATE: Record<Answer, string> = { DONT_GO: 'Blocked', CALL_FIRST: 'Call first', NO_CONFLICT: 'No conflict' };

export const niceDate = (d: string) =>
  new Date(`${d.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
export const stamp = (t: string | null) => (t ? `${niceDate(t)}, ${clock(t)}` : 'not checked');
export const town = (name: string) => name.split(',')[0];

export const toHours = (t: string) => Number(t.slice(0, 2)) + Number(t.slice(3)) / 60;
export const toTime = (h: number) => `${String(Math.floor(h)).padStart(2, '0')}:${h % 1 ? '30' : '00'}`;
/** 26.5 hours after midnight is 2:30 AM. */
export const clockAt = (h: number) => clock(toTime(((h % 24) + 24) % 24));
export const nightsOf = (t: Trip) => Math.round((Date.parse(t.returnDate) - Date.parse(t.date)) / 86_400_000);

/** The forecast reaches today and nine more days. Both days of the trip must be inside it. */
export const LAST_DAY = 9;
export const canMove = (t: Trip, d: string, now: string) =>
  (d > now.slice(0, 10) || (d === now.slice(0, 10) && t.leaveManali > now.slice(11, 16))) && addDays(d, nightsOf(t)) <= addDays(now.slice(0, 10), LAST_DAY);
export const moveTo = (t: Trip, d: string): Trip => ({ ...t, date: d, returnDate: addDays(d, nightsOf(t)) });
/** Five days: the planned one and the next four, or the last five the forecast can cover. */
export const fiveDays = (planned: string, t: Trip, now: string) => {
  const today = now.slice(0, 10);
  const latest = addDays(today, Math.max(0, LAST_DAY - nightsOf(t) - 4));
  const first = [planned, latest].sort()[0] < today ? today : [planned, latest].sort()[0];
  return Array.from({ length: 5 }, (_, i) => addDays(first, i));
};

/** Move one end of the trip. The other end makes room, so the two can never cross. */
export function setTime(t: Trip, which: 'up' | 'back', value: number, route: Route, now: string): Trip {
  const gap = t.oneWay ? 0 : Math.ceil(route.hours * 2) / 2;
  const later = t.oneWay ? 24 : nightsOf(t) * 24;
  const first = t.date === now.slice(0, 10) ? Math.floor(toHours(now.slice(11, 16)) * 2) / 2 + 0.5 : 0;
  const backFrom = (go: number, back: number) => toTime(Math.min(23.5, Math.max(back, go + gap - later)));
  if (which === 'back') return { ...t, leaveSissu: backFrom(toHours(t.leaveManali), value) };
  const go = Math.min(Math.max(value, first), later ? 23.5 : 23.5 - gap);
  return { ...t, leaveManali: toTime(go), leaveSissu: backFrom(go, toHours(t.leaveSissu)) };
}
