import { MANALI_SISSU } from '../engine/rules';
import type { ForecastHour, Route } from '../engine/types';
import { POINT, parseForecast, type OpenMeteo } from './forecast';

export interface Spot { lat: number; lon: number }
export interface FoundRoute { route: Route; spots: Spot[]; km: number | null }
export class RouteError extends Error {}

// Common places, so they work at once and cannot be mixed up with a namesake. Other names are looked up.
const P: Record<string, [number, number]> = {
  Auli: [30.5285, 79.5667], Chandigarh: [30.7333, 76.7794], Chopta: [30.4856, 79.2], Dehradun: [30.3165, 78.0322], Delhi: [28.6139, 77.209],
  Dharamshala: [32.219, 76.3234], Gangtok: [27.3314, 88.6138], Gulmarg: [34.0484, 74.3805], Joshimath: [30.555, 79.564], Kaza: [32.2276, 78.071],
  Keylong: [32.571, 77.032], Kufri: [31.098, 77.267], Lachung: [27.689, 88.743], Leh: [34.1526, 77.5771], Manali: [32.2432, 77.1892],
  Munsiyari: [30.0672, 80.2385], Mussoorie: [30.4598, 78.0664], Nainital: [29.3919, 79.4542], Narkanda: [31.2576, 77.4603], Pahalgam: [34.0161, 75.315],
  Shimla: [31.1048, 77.1734], Sissu: [32.478, 77.125], Solang: [32.316, 77.157], Sonamarg: [34.3032, 75.2931], Srinagar: [34.0837, 74.7973], Tawang: [27.586, 91.859],
};
export const PLACES = Object.keys(P);
const MAX_HOURS = 14;
const HILL_FACTOR = 1.3; // map times are too quick for winter hill roads. Our own estimate.

const get = async (url: string) => {
  const r = await fetch(url, { signal: AbortSignal.timeout(12_000) });
  if (!r.ok) throw new Error(`${new URL(url).host} answered ${r.status}`);
  return r.json();
};

const tidy = (s: string) => s.trim().replace(/\s+/g, ' ');

async function locate(name: string): Promise<{ name: string } & Spot> {
  const known = PLACES.find((k) => k.toLowerCase() === name.toLowerCase());
  if (known) return { name: known, lat: P[known][0], lon: P[known][1] };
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
  ['Solang', 'Sissu'].every((k) => line.some((s) => km(s, { lat: P[k][0], lon: P[k][1] }) < 6));

export async function findRoute(fromText: string, toText: string): Promise<FoundRoute> {
  const [a, b] = [tidy(fromText), tidy(toText)];
  if (!a || !b) throw new RouteError('Type where you start and where you want to go.');
  if (a.toLowerCase() === 'manali' && b.toLowerCase() === 'sissu') return { route: MANALI_SISSU, spots: [POINT], km: null };
  const [from, to] = await Promise.all([locate(a), locate(b)]);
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

/** One forecast for the whole road: for each hour, the point with the most snow. An hour missing anywhere is missing. */
export function worstOf(points: ForecastHour[][], snowTempC: number): ForecastHour[] {
  const snow = (h: ForecastHour) => (h.tempC <= snowTempC ? h.mm : -1);
  const seen = new Map<string, { n: number; h: ForecastHour }>();
  for (const p of points) for (const h of p) {
    const old = seen.get(h.time);
    seen.set(h.time, { n: (old?.n ?? 0) + 1, h: !old || snow(h) > snow(old.h) ? h : old.h });
  }
  return [...seen.values()].filter((x) => x.n === points.length).map((x) => x.h);
}

export async function routeForecast(spots: Spot[], snowTempC: number): Promise<ForecastHour[]> {
  const q = new URLSearchParams({
    latitude: spots.map((s) => s.lat.toFixed(4)).join(','), longitude: spots.map((s) => s.lon.toFixed(4)).join(','),
    hourly: 'temperature_2m,precipitation', past_days: '3', forecast_days: '10', timezone: 'Asia/Kolkata',
  });
  if (spots.length === 1 && spots[0] === POINT) q.set('elevation', '3060');
  const d: OpenMeteo | OpenMeteo[] = await get(`https://api.open-meteo.com/v1/forecast?${q}`);
  const list = Array.isArray(d) ? d : [d];
  if (list.length !== spots.length) throw new Error('Forecast missing for part of the road');
  return worstOf(list.map(parseForecast), snowTempC);
}
