// Place search with suggestions, the way bus booking sites do it.
export interface Place { name: string; detail: string; lat: number; lon: number }

const row = (name: string, detail: string, lat: number, lon: number): Place => ({ name, detail, lat, lon });

/** Snow places and the towns people start from. Shown at once, even if the live search is slow. */
export const KNOWN: Place[] = [
  row('Manali', 'Kullu, Himachal Pradesh', 32.2432, 77.1892), row('Sissu', 'Lahaul, Himachal Pradesh', 32.478, 77.125),
  row('Solang', 'near Manali, Himachal Pradesh', 32.316, 77.157), row('Keylong', 'Lahaul, Himachal Pradesh', 32.571, 77.032),
  row('Kaza', 'Spiti, Himachal Pradesh', 32.2276, 78.071), row('Shimla', 'Himachal Pradesh', 31.1048, 77.1734),
  row('Kufri', 'near Shimla, Himachal Pradesh', 31.098, 77.267), row('Narkanda', 'Shimla, Himachal Pradesh', 31.2576, 77.4603),
  row('Dharamshala', 'Kangra, Himachal Pradesh', 32.219, 76.3234), row('Gulmarg', 'Baramulla, Kashmir', 34.0484, 74.3805),
  row('Srinagar', 'Kashmir', 34.0837, 74.7973), row('Sonamarg', 'Ganderbal, Kashmir', 34.3032, 75.2931), row('Pahalgam', 'Anantnag, Kashmir', 34.0161, 75.315),
  row('Leh', 'Ladakh', 34.1526, 77.5771), row('Auli', 'Chamoli, Uttarakhand', 30.5285, 79.5667), row('Joshimath', 'Chamoli, Uttarakhand', 30.555, 79.564),
  row('Chopta', 'Rudraprayag, Uttarakhand', 30.4856, 79.2), row('Mussoorie', 'Dehradun, Uttarakhand', 30.4598, 78.0664),
  row('Nainital', 'Uttarakhand', 29.3919, 79.4542), row('Munsiyari', 'Pithoragarh, Uttarakhand', 30.0672, 80.2385), row('Dehradun', 'Uttarakhand', 30.3165, 78.0322),
  row('Gangtok', 'Sikkim', 27.3314, 88.6138), row('Lachung', 'North Sikkim', 27.689, 88.743), row('Tawang', 'Arunachal Pradesh', 27.586, 91.859),
  row('Delhi', 'city centre', 28.6139, 77.209), row('Delhi, Kashmere Gate ISBT', 'bus stand, Delhi', 28.6676, 77.2283),
  row('Chandigarh', 'city centre', 30.7333, 76.7794), row('Chandigarh, Sector 43 ISBT', 'bus stand, Chandigarh', 30.7224, 76.7511),
];
export const known = (name: string) => KNOWN.find((p) => p.name.toLowerCase() === name.trim().toLowerCase());
const START = ['Manali', 'Shimla', 'Srinagar', 'Delhi, Kashmere Gate ISBT', 'Chandigarh, Sector 43 ISBT', 'Dehradun'];
const SNOW = ['Sissu', 'Gulmarg', 'Auli', 'Narkanda', 'Sonamarg', 'Tawang'];
export const popular = (end: 'from' | 'to') => (end === 'from' ? START : SNOW).map((n) => known(n)!);

const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();

/** Every typed word must start some word of the place, so "kash gate" finds Kashmere Gate. */
export function quick(text: string): Place[] {
  const want = plain(text).split(' ').filter(Boolean);
  if (!want.length) return [];
  const fits = (s: string) => want.every((w) => plain(s).split(' ').some((x) => x.startsWith(w)));
  const starts = (p: Place) => (plain(p.name).startsWith(plain(text)) ? 0 : 1);
  return KNOWN.filter((p) => fits(`${p.name} ${p.detail}`)).sort((a, b) => starts(a) - starts(b));
}

interface Photon { features?: { geometry: { coordinates: [number, number] }; properties: Record<string, string | undefined> }[] }

export function fromPhoton(d: Photon): Place[] {
  return (d.features ?? []).flatMap((f) => {
    const p = f.properties;
    const name = p.name ?? p.street;
    if (!name || (p.countrycode && p.countrycode.toUpperCase() !== 'IN')) return [];
    const kind = { bus_station: 'bus stand', hotel: 'hotel', station: 'railway station', aerodrome: 'airport' }[p.osm_value ?? ''];
    const detail = [...new Set([kind, p.city, p.county, p.state])].filter((x) => x && x !== name).slice(-3).join(', ');
    const [lon, lat] = f.geometry.coordinates;
    return [{ name, detail, lat, lon }];
  });
}

const near = (a: Place, b: Place) => Math.abs(a.lat - b.lat) < 0.03 && Math.abs(a.lon - b.lon) < 0.03;

/** Our own list first, then live results, without repeats. */
export function merge(first: Place[], more: Place[], max = 7): Place[] {
  const out: Place[] = [];
  for (const p of [...first, ...more]) if (!out.some((o) => (plain(o.name) === plain(p.name) && near(o, p)) || `${o.name}|${o.detail}` === `${p.name}|${p.detail}`)) out.push(p);
  return out.slice(0, max);
}

// Public OpenStreetMap search for now. It can be swapped for Amazon Location Service in this one function.
export async function searchPlaces(text: string, signal: AbortSignal): Promise<Place[]> {
  const q = new URLSearchParams({ q: text, limit: '8', lang: 'en', bbox: '68,6,97.5,37.5', lat: '31.5', lon: '77.5' });
  const r = await fetch(`https://photon.komoot.io/api/?${q}`, { signal });
  if (!r.ok) throw new Error(`Place search answered ${r.status}`);
  return fromPhoton(await r.json());
}
