import type { CSSProperties } from 'react';
import { asSnow } from './engine/levels';
import type { Result, Route, Trip } from './engine/types';
import { clockAt, niceDate, nightsOf, toHours, town } from './format';
import type { PlaceWeather } from './TripParts';

/** Where the travellers would be at this hour. The picture and the words always agree. */
export function whereAt(trip: Trip, route: Route, hour: number, r: Result | null): string {
  const go = toHours(trip.leaveManali); const back = toHours(trip.leaveSissu);
  const sameDay = trip.oneWay || nightsOf(trip) === 0;
  if (sameDay && hour < go) return 'Before you leave';
  if (sameDay && r?.up.status === 'DONT_GO') return 'You may be stopped here';
  if (sameDay && hour < go + route.hours) return 'On the way up';
  if (trip.oneWay || hour < back) return `In ${town(route.to)}`;
  if (r?.back.status === 'DONT_GO') return 'You may be stuck here';
  return hour < back + route.hours ? 'On the way home' : 'Back home';
}

/** Snow in centimetres for three hours, as a whole number. null: part of the forecast is missing. */
export function snowCm(place: PlaceWeather | undefined, day: string, from: number): number | null {
  const hours = [0, 1, 2].map((n) => place?.at(day, from + n));
  if (hours.some((h) => !h)) return null;
  return hours.reduce((sum, h) => sum + asSnow(h!), 0); // 1 mm of melted snow is roughly 1 cm
}

/** One simple slider: drag the sun through the day. It only changes the picture, never the trip. */
export function DaySlider({ hour, setHour, day, place }: { hour: number; setHour: (h: number) => void; day: string; place?: PlaceWeather }) {
  const blocks = Array.from({ length: 8 }, (_, i) => snowCm(place, day, i * 3));
  const top = Math.max(6, ...blocks.map((b) => b ?? 0));
  const known = blocks.every((b) => b !== null);
  const any = blocks.some((b) => b !== null && b >= 0.1);
  const night = hour < 7 || hour >= 17.5;
  return (
    <div className="dayslider">
      <p>{!place ? ' ' : !known ? 'No forecast' : any ? 'Snow in cm' : 'No snow this day'}</p>
      <div className="snowbars" role="img" aria-label={any ? `Snow on ${niceDate(day)}: ${blocks.map((b, i) => (b && b >= 0.1 ? `about ${Math.max(1, Math.round(b))} cm from ${clockAt(i * 3)}` : '')).filter(Boolean).join(', ')}` : 'No snow forecast'}>
        {blocks.map((b, i) => <span key={i}>{b !== null && b >= 0.1 && <><b>{b < 0.5 ? '<1' : Math.round(b)}</b><i style={{ height: `${Math.max(3, (b / top) * 26)}px` }} /></>}</span>)}
      </div>
      <input type="range" className={night ? 'moon' : 'sun'} min={0} max={24} step={0.5} value={hour} style={{ '--at': hour } as CSSProperties}
        aria-label="Time of day" aria-valuetext={clockAt(hour)} onChange={(e) => setHour(Number(e.target.value))} />
      <div className="ticks" aria-hidden="true">{['12 AM', '6 AM', '12 PM', '6 PM', '12 AM'].map((t, i) => <span key={i}>{t}</span>)}</div>
    </div>
  );
}
