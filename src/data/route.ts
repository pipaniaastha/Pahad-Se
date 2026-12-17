import { MANALI_SISSU } from '../engine/rules';
import type { ForecastHour, Route } from '../engine/types';
import { known, type Place } from './places';
import { POINT, parseForecast, type OpenMeteo } from './forecast';

export interface Spot { lat: number; lon: number; height?: number }
export interface FoundRoute { route: Route; spots: Spot[]; km: number | null }
export class RouteError extends Error {}

const spot = (n: string) => known(n)!;
/** Both ends and the tunnel, with heights in metres, so the forecast is for the road and not the hilltops. */
export const MANALI_SISSU_SPOTS: Spot[] = [{ lat: spot('Manali').lat, lon: spot('Manali').lon, height: 2050 }, { ...POINT, height: 3060 }, { lat: spot('Sissu').lat, lon: spot('Sissu').lon, height: 3120 }];
const MAX_HOURS = 14;
const HILL_FACTOR = 1.3; // map times are too quick for winter hill roads. Our own estimate.

const get = async (url: string) => {
  const r = await fetch(url, { signal: AbortSignal.timeout(12_000) });
  if (!r.ok) throw new Error(`${new URL(url).host} answered ${r.status}`);
  return r.json();
};

const tidy = (s: string) => s.trim().replace(/\s+/g, ' ');

async function locate(name: string): Promise<{ name: string } & Spot> {
  const here = known(name);
  if (here) return here;
  const q = new URLSearchParams({ name, count: '1', language: 'en', format: 'json', countryCode: 'IN' });
  const hit = (await get(`https://geocoding-api.open-meteo.com/v1/search?${q}`)).results?.[0];
  if (!hit) throw new RouteError(`We could not find “${name}” in India. Check the spelling.`);
  return { name: hit.admin1 ? `${hit.name}, ${hit.admin1}` : hit.name, lat: hit.latitude, lon: hit.longitude };
}

export function km(a: Spot, b: Spot): number {
  const r = Math.PI / 180;
  const h = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lon - a.lon) * r / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

/** Evenly spaced points along the road, always including both ends. */
export function sample(line: Spot[], count: number): Spot[] {
  const run = [0];
  for (let i = 1; i < line.length; i++) run.push(run[i - 1] + km(line[i - 1], line[i]));
  const total = run[run.length - 1];
  return Array.from({ length: count }, (_, n) => {
    const want = (total * n) / (count - 1);
    const i = run.findIndex((d) => d >= want - 1e-9);
    return line[i < 0 ? line.length - 1 : i];
  });
}

/** The Atal Tunnel road runs past Solang and Sissu, so a route near both uses it. */
export const usesTunnel = (line: Spot[]) =>
  ['Solang', 'Sissu'].every((k) => line.some((s) => km(s, spot(k)) < 6));

export async function findRoute(start: string | Place, end: string | Place): Promise<FoundRoute> {
  const find = async (x: string | Place) => {
    if (typeof x !== 'string') return x;
    if (!tidy(x)) throw new RouteError('Choose where you start and where you want to go.');
    return locate(tidy(x));
  };
  const [from, to] = await Promise.all([find(start), find(end)]);
  // There is a Manali in Chennai too, so compare the place and not only the name.
  if (km(from, spot('Manali')) < 3 && km(to, spot('Sissu')) < 3) return { route: MANALI_SISSU, spots: MANALI_SISSU_SPOTS, km: null };
  if (km(from, to) < 1) throw new RouteError('Those two places are the same.');

  const found = await get(`https://router.project-osrm.org/route/v1/driving/${from.lon},${from.lat};${to.lon},${to.lat}?overview=full&geometries=geojson`);
  const road = found.routes?.[0];
  if (!road || found.waypoints?.some((w: { distance: number }) => w.distance > 10_000)) throw new RouteError('We could not find a road between those places.');
  const line: Spot[] = road.geometry.coordinates.map(([lon, lat]: [number, number]) => ({ lat, lon }));
  const hours = Math.max(0.5, Math.ceil((road.duration / 3600) * HILL_FACTOR * 2) / 2);
  if (hours > MAX_HOURS) throw new RouteError(`That is about ${hours} hours of driving. Choose a closer starting point.`);
  return {
    route: { from: from.name, to: to.name, hours, orders: usesTunnel(line) ? 'passes' : 'none' },
    spots: sample(line, Math.min(15, Math.max(5, Math.ceil(road.distance / 20_000)))), km: Math.round(road.distance / 1000),
  };
}

/** One forecast for the whole road: for each hour, the point with the most snow, or the coldest one when snow is equal. An hour missing anywhere is missing. */
export function worstOf(points: ForecastHour[][], snowTempC: number): ForecastHour[] {
  const snow = (h: ForecastHour) => (h.tempC <= snowTempC ? h.mm : -1);
  const seen = new Map<string, { n: number; h: ForecastHour }>();
  for (const p of points) for (const h of p) {
    const old = seen.get(h.time);
    seen.set(h.time, { n: (old?.n ?? 0) + 1, h: !old || snow(h) > snow(old.h) || (snow(h) === snow(old.h) && h.tempC < old.h.tempC) ? h : old.h });
  }
  return [...seen.values()].filter((x) => x.n === points.length).map((x) => x.h);
}

export async function routeForecast(spots: Spot[], snowTempC: number): Promise<{ hours: ForecastHour[]; each: ForecastHour[][]; topM: number }> {
  const q = new URLSearchParams({
    latitude: spots.map((s) => s.lat.toFixed(4)).join(','), longitude: spots.map((s) => s.lon.toFixed(4)).join(','),
    hourly: 'temperature_2m,precipitation', past_days: '3', forecast_days: '10', timezone: 'Asia/Kolkata',
  });
  if (spots.every((s) => s.height)) q.set('elevation', spots.map((s) => s.height).join(','));
  const d: OpenMeteo | OpenMeteo[] = await get(`https://api.open-meteo.com/v1/forecast?${q}`);
  const list = Array.isArray(d) ? d : [d];
  if (list.length !== spots.length) throw new Error('Forecast missing for part of the road');
  const each = list.map(parseForecast);
  return { hours: worstOf(each, snowTempC), each, topM: Math.max(...list.map((x) => x.elevation ?? 9999)) };
}
