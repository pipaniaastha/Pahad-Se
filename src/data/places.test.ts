import { describe, expect, it, vi, afterEach } from 'vitest';
import { evaluate, tripProblem, whatWouldChange } from '../engine/rules';
import type { ForecastHour, Inputs, Order, Route, Trip } from '../engine/types';
import { fromPhoton, known, KNOWN, merge, quick } from './places';
import { findRoute } from './route';

describe('place suggestions', () => {
  it('finds places by any word, in any order', () => {
    expect(quick('del').map((p) => p.name)).toContain('Delhi, Kashmere Gate ISBT');
    expect(quick('gate kash')[0].name).toBe('Delhi, Kashmere Gate ISBT');
    expect(quick('himachal').length).toBeGreaterThan(5);
    expect(quick('  ')).toEqual([]);
  });
  it('puts names that start with the text first', () => expect(quick('man')[0].name).toBe('Manali'));
  it('reads live results, and drops places outside India or without a name', () => {
    const f = (p: object) => ({ geometry: { coordinates: [77.2, 28.6] as [number, number] }, properties: p as Record<string, string> });
    expect(fromPhoton({ features: [f({ name: 'ISBT', osm_value: 'bus_station', city: 'Delhi', state: 'Delhi', countrycode: 'IN' }), f({ name: 'Lahore', countrycode: 'PK' }), f({ countrycode: 'IN' })] }))
      .toEqual([{ name: 'ISBT', detail: 'bus stand, Delhi', lat: 28.6, lon: 77.2 }]);
    expect(fromPhoton({})).toEqual([]);
  });
  it('keeps two places with the same name apart, but not the same place twice', () => {
    const chennai = { name: 'Manali', detail: 'Chennai, Tamil Nadu', lat: 13.166, lon: 80.26 };
    expect(merge([known('Manali')!], [{ ...known('Manali')!, detail: 'Himachal' }, chennai])).toEqual([known('Manali'), chennai]);
  });
  it('has every place inside India', () => { for (const p of KNOWN) expect(p.lat > 6 && p.lat < 37.5 && p.lon > 68 && p.lon < 97.5, p.name).toBe(true); });
});

describe('the other Manali', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('Manali in Chennai does not get the Atal Tunnel rules', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ routes: [] }) })));
    await expect(findRoute({ name: 'Manali', detail: 'Chennai', lat: 13.166, lon: 80.26 }, known('Sissu')!)).rejects.toThrow('could not find a road');
  });
});

describe('return trips', () => {
  const now = '2026-12-15T21:00';
  const trip = (o: Partial<Trip> = {}): Trip => ({ car: '4x4', date: '2026-12-16', returnDate: '2026-12-16', leaveManali: '09:00', leaveSissu: '14:00', hasRoom: false, ...o });
  const snow = (f: (d: string, h: number) => number = () => 0): ForecastHour[] => Array.from({ length: 10 }, (_, i) => `2026-12-${12 + i}`).flatMap((d) => Array.from({ length: 24 }, (_, h) => ({ time: `${d}T${String(h).padStart(2, '0')}:00`, tempC: -2, mm: f(d, h) })));
  const inputs = (forecast = snow(), orders: Order[] = []): Inputs => ({ now, orders, ordersCheckedAt: now, forecast, forecastCheckedAt: now, news: [] });
  const far: Route = { from: 'Delhi', to: 'Shimla', hours: 9, orders: 'none' };

  it('one way checks only the way there', () => {
    const back = snow((d) => (d === '2026-12-18' ? 2 : 0));
    expect(evaluate(trip({ returnDate: '2026-12-18' }), inputs(back)).back.status).toBe('DONT_GO');
    const r = evaluate(trip({ oneWay: true }), inputs(back));
    expect([r.answer, r.back.reasons.length]).toEqual(['NO_CONFLICT', 0]);
  });
  it('one way still stops for heavy snow on the way, with spare time', () => {
    expect(evaluate(trip({ oneWay: true }), inputs(snow((d, h) => (d === '2026-12-16' && h >= 9 && h <= 13 ? 3 : 0)))).answer).toBe('DONT_GO');
    expect(evaluate(trip({ oneWay: true }), inputs(snow((d, h) => (d === '2026-12-16' && h >= 18 ? 3 : 0)))).answer).toBe('CALL_FIRST');
  });
  it('one way never asks them to leave the far end earlier', () => expect(whatWouldChange(trip({ oneWay: true, leaveSissu: '18:00' }), inputs(snow((d, h) => (d === '2026-12-16' && h < 12 ? 2 : 0))))).toEqual([]));
  it('staying three nights uses the snow on the day they come back', () => {
    const r = evaluate(trip({ returnDate: '2026-12-19' }), inputs(snow((d) => (d === '2026-12-19' ? 1 : 0))));
    expect([r.up.status, r.back.status]).toEqual(['NO_CONFLICT', 'DONT_GO']);
  });
  it('a nine-hour drive cannot be a quick day trip', () => {
    expect(tripProblem(trip(), now, far)).toContain('stay a night');
    expect(tripProblem(trip({ returnDate: '2026-12-17' }), now, far)).toBeNull();
    expect(tripProblem(trip({ oneWay: true }), now, far)).toBeNull();
  });
  it('warns about driving home in the dark, and about having no room', () => {
    expect(evaluate(trip({ leaveSissu: '17:00' }), inputs()).advice.join()).toContain('after dark');
    expect(evaluate(trip(), inputs()).advice.join()).not.toContain('after dark');
    expect(evaluate(trip({ returnDate: '2026-12-17' }), inputs()).advice.join()).toContain('book a room');
  });
});
