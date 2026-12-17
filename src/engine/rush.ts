// How busy will the road be? A level from the calendar and the snow, checked against real counts.
// It is an estimate, not a traffic feed, and it never changes the go or don't-go answer.
import { addDays, LIMITS } from './rules';
import type { ForecastHour } from './types';

export type RushLevel = 'quiet' | 'busy' | 'very';
export interface Rush { level: RushLevel; why: string[] }

/** Holidays that bring people to the hills. Add more as needed. */
const HOLIDAYS: Record<string, string> = {
  '2025-12-25': 'Christmas', '2026-01-01': 'New Year', '2026-01-26': 'Republic Day', '2026-10-02': 'Gandhi Jayanti',
  '2026-12-25': 'Christmas', '2027-01-01': 'New Year', '2027-01-26': 'Republic Day',
};
const weekday = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay();
const off = (d: string) => weekday(d) === 0 || weekday(d) === 6 || d in HOLIDAYS;

/** The run of days off around a date, such as Friday to Sunday when Friday is a holiday. */
function daysOff(date: string): string[] {
  if (!off(date)) return [];
  let a = date; let b = date;
  while (off(addDays(a, -1))) a = addDays(a, -1);
  while (off(addDays(b, 1))) b = addDays(b, 1);
  const run = [a]; while (run[run.length - 1] < b) run.push(addDays(run[run.length - 1], 1));
  return run;
}

export function rush(date: string, forecast: ForecastHour[]): Rush {
  const why: string[] = []; let score = 0;
  const md = date.slice(5);
  const run = daysOff(date);
  if ((md >= '12-24' && md <= '12-26') || md >= '12-30' || md === '01-01') { score += 3; why.push(md <= '12-26' && md >= '12-24' ? 'Christmas crowds' : 'New Year crowds'); }
  else if (md >= '12-20' || md === '01-02') { score += 2; why.push('the Christmas and New Year fortnight'); }
  if (run.length >= 3) { score += 2; const h = run.map((d) => HOLIDAYS[d]).find(Boolean); why.push(h ? `the ${h} long weekend` : 'a long weekend'); }
  else if (run.length) { score += 1; why.push('a weekend'); }
  const from = addDays(date, -2);
  const snow = forecast.filter((h) => h.time.slice(0, 10) >= from && h.time.slice(0, 10) <= date && h.tempC <= LIMITS.snowTempC).reduce((n, h) => n + h.mm, 0);
  if (snow >= LIMITS.lightMm) { score += 1; why.push('fresh snow, which draws people up'); }
  return { level: score >= 3 ? 'very' : score >= 1 ? 'busy' : 'quiet', why };
}

/** The quietest day near the chosen one, if it is really quieter. */
export function quieterDay(date: string, days: string[], forecast: ForecastHour[]): string | null {
  const rank = { quiet: 0, busy: 1, very: 2 };
  const now = rank[rush(date, forecast).level];
  const far = (d: string) => Math.abs(Date.parse(d) - Date.parse(date));
  return days.filter((d) => rank[rush(d, forecast).level] < now)
    .sort((a, b) => rank[rush(a, forecast).level] - rank[rush(b, forecast).level] || far(a) - far(b))[0] ?? null;
}

// ---------- real counts ----------
export interface Count { place: 'tunnel' | 'shimla'; date: string; vehicles: number; text: string; source: string; url: string }

/** Published counts, both directions unless the text says otherwise. Add a new one only with its source. */
export const COUNTS: Count[] = [
  { place: 'tunnel', date: '2020-12-27', vehicles: 5450, text: '5,450 vehicles used the Atal Tunnel on 27 Dec 2020, a record then', source: 'The Tribune', url: 'https://www.tribuneindia.com/news/himachal/record-5-450-vehicles-cross-atal-tunnel-on-sunday-15%c2%a0tourists-held-for-obstructing-traffic-190204' },
  { place: 'tunnel', date: '2023-12-24', vehicles: 28210, text: '28,210 vehicles used the Atal Tunnel on 24 Dec 2023, a record then', source: 'Business Standard', url: 'https://www.business-standard.com/industry/news/hotel-demand-surge-in-hp-record-28-210-vehicle-cross-atal-tunnel-in-a-day-123122500706_1.html' },
  { place: 'tunnel', date: '2025-12-23', vehicles: 8000, text: '8,000 vehicles used the Atal Tunnel on 23 Dec 2025', source: 'The Tribune', url: 'https://www.tribuneindia.com/news/himachal/kullu-manali-sees-sharp-rise-in-tourists-snowfall-expected/' },
  { place: 'tunnel', date: '2025-12-24', vehicles: 10000, text: '10,000 vehicles used the Atal Tunnel on 24 Dec 2025', source: 'The Tribune', url: 'https://www.tribuneindia.com/news/himachal/kullu-manali-sees-sharp-rise-in-tourists-snowfall-expected/' },
  { place: 'tunnel', date: '2025-12-25', vehicles: 13000, text: '13,000 vehicles used the Atal Tunnel on 25 Dec 2025', source: 'The Tribune', url: 'https://www.tribuneindia.com/news/himachal/kullu-manali-sees-sharp-rise-in-tourists-snowfall-expected/' },
  { place: 'shimla', date: '2026-10-02', vehicles: 16277, text: '16,277 vehicles entered Shimla at Shoghi on 2 Oct 2026, a holiday Friday', source: 'India TV', url: 'https://www.indiatvnews.com/news/india/16-000-vehicles-enter-shimla-7-000-in-manali-in-a-single-day-as-long-weekend-traffic-rush-nainital-kainchi-dham-2026-10-03-1055996' },
];
/** 25.76 lakh vehicles from January 2022 to December 2023, divided by 730 days. */
export const USUAL = { tunnel: 3500, text: 'The two-year average is about 3,500 a day', source: 'The Tribune', url: 'https://www.tribuneindia.com/news/himachal/pining-for-rohtang-get-a-pass-1-2k-available-daily-624633/amp' };

/** The published count from the closest time of year, within four days. Newer years win a tie. Never one from after `now`. */
export function pastCount(place: Count['place'] | null, date: string, now: string): Count | null {
  const day = (d: string) => Date.parse(`2001-${d.slice(5) === '02-29' ? '02-28' : d.slice(5)}`) / 86_400_000;
  const gap = (c: Count) => { const g = Math.abs(day(c.date) - day(date)); return Math.min(g, 365 - g); };
  return COUNTS.filter((c) => c.place === place && c.date < now.slice(0, 10) && gap(c) <= 4).sort((a, b) => gap(a) - gap(b) || b.date.localeCompare(a.date))[0] ?? null;
}
