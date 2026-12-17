import { afterEach, describe, expect, it, vi } from 'vitest';
import { evaluate, MANALI_SISSU, tripProblem, whatWouldChange } from '../engine/rules';
import type { ForecastHour, Inputs, Order, Route, Trip } from '../engine/types';
import { findRoute, km, routeForecast, sample, usesTunnel, worstOf } from './route';

const D = '2026-12-16';
const trip = (o: Partial<Trip> = {}): Trip => ({ car: 'small', date: D, returnDate: o.date ?? D, leaveManali: '09:00', leaveSissu: '14:00', hasRoom: false, ...o });
const hours = (mm: (d: string, h: number) => number = () => 0): ForecastHour[] =>
  Array.from({ length: 9 }, (_, i) => `2026-12-${12 + i}`).flatMap((d) => Array.from({ length: 24 }, (_, h) => ({ time: `${d}T${String(h).padStart(2, '0')}:00`, tempC: -2, mm: mm(d, h) })));
const now = '2026-12-15T21:00';
const inputs = (o: Partial<Inputs> = {}): Inputs => ({ now, orders: [], ordersCheckedAt: now, forecast: hours(), forecastCheckedAt: now, news: [], ...o });
const order = (o: Partial<Order> = {}): Order => ({ id: 'x', office: 'Kullu', road: 'tunnel', issuedAt: '2026-12-15T10:00', starts: '2026-12-15', ends: null, access: '4x4', openFrom: '10:00', openUntil: '16:00', leaveSissuBefore: null, roomNeeded: false, lifted: false, sourceKind: 'news', sourceName: 'Test', url: 'https://example.com', ...o });
const other: Route = { from: 'Shimla', to: 'Narkanda', hours: 2.5, orders: 'none' };
const codes = (r: ReturnType<typeof evaluate>) => [...r.up.reasons, ...r.back.reasons].map((x) => x.code);

describe('other roads', () => {
  it('a dry day on an untracked road is never “no conflict”', () => {
    expect(evaluate(trip(), inputs(), other).answer).toBe('CALL_FIRST');
    expect(evaluate(trip(), inputs()).answer).toBe('NO_CONFLICT');
  });
  it('a tunnel order does not affect a road elsewhere', () => {
    const r = evaluate(trip(), inputs({ orders: [order({ access: 'closed' })] }), other);
    expect(r.answer).toBe('CALL_FIRST');
    expect(r.officials[0]).toContain('Not checked');
  });
  it('heavy snow still says don’t go, and names the right place', () => {
    const r = evaluate(trip(), inputs({ forecast: hours((d, h) => (d === D && h < 12 ? 2 : 0)) }), other);
    expect(r.answer).toBe('DONT_GO');
    expect(JSON.stringify(r)).not.toMatch(/Sissu|tunnel|Solang/);
  });
  it('a longer road through the tunnel obeys a 4x4 order, but only shows the hours', () => {
    const keylong: Route = { from: 'Manali', to: 'Keylong', hours: 3.5, orders: 'passes' };
    expect(evaluate(trip(), inputs({ orders: [order()] }), keylong).answer).toBe('DONT_GO');
    const r = evaluate(trip({ car: '4x4' }), inputs({ orders: [order()] }), keylong);
    expect(r.answer).toBe('CALL_FIRST');
    expect(codes(r)).toContain('tunnel-hours');
  });
  it('suggestions use the place name', () => {
    const snowy = inputs({ forecast: hours((d, h) => (d === D && h >= 19 ? 4 : 0)) });
    expect(whatWouldChange(trip({ leaveSissu: '18:00' }), snowy, other)).toEqual([{ label: 'Leave Narkanda by 2 PM', answer: 'CALL_FIRST' }]);
  });
  it('a drive home past midnight counts the next day’s snow', () => {
    const far: Route = { from: 'Delhi', to: 'Shimla', hours: 9, orders: 'none' };
    const r = evaluate(trip({ date: '2026-12-16', returnDate: '2026-12-17', leaveSissu: '18:00' }), inputs({ forecast: hours((d, h) => (d === '2026-12-18' && h < 5 ? 3 : 0)) }), far);
    expect(r.back.status).toBe('DONT_GO');
    expect(r.back.reasons[0].text).toContain('the next day');
  });
  it('checks there is time to get there', () => expect(tripProblem(trip({ leaveSissu: '10:00' }), now, other)).toContain('leaving Narkanda'));
});

describe('finding the road', () => {
  afterEach(() => vi.unstubAllGlobals());
  const reply = (f: (u: string) => unknown) => vi.stubGlobal('fetch', vi.fn(async (u: string) => ({ ok: true, json: async () => f(u) })));
  const line = [[77.1734, 31.1048], [77.3, 31.2], [77.4603, 31.2576]];

  it('Manali to Sissu needs no lookup', async () => { reply(() => { throw new Error('no'); }); expect((await findRoute(' manali', 'Sissu ')).route).toEqual(MANALI_SISSU); });
  it('builds a route from the map', async () => {
    reply(() => ({ routes: [{ duration: 7200, distance: 62000, geometry: { coordinates: line } }], waypoints: [{ distance: 5 }, { distance: 9 }] }));
    const f = await findRoute('shimla', 'narkanda');
    expect(f.route).toEqual({ from: 'Shimla', to: 'Narkanda', hours: 3, orders: 'none' });
    expect(f.spots).toHaveLength(5);
  });
  it('explains an unknown place, no road, and a very long drive', async () => {
    reply(() => ({})); await expect(findRoute('Xyzzy', 'Manali')).rejects.toThrow('could not find “Xyzzy”');
    reply(() => ({ routes: [] })); await expect(findRoute('Shimla', 'Leh')).rejects.toThrow('could not find a road');
    reply(() => ({ routes: [{ duration: 60000, distance: 900000, geometry: { coordinates: line } }] })); await expect(findRoute('Delhi', 'Leh')).rejects.toThrow('Choose a closer');
  });
  it('knows which roads use the tunnel', () => {
    expect(usesTunnel([{ lat: 32.2432, lon: 77.1892 }, { lat: 32.316, lon: 77.157 }, { lat: 32.478, lon: 77.125 }, { lat: 32.571, lon: 77.032 }])).toBe(true);
    expect(usesTunnel([{ lat: 32.2432, lon: 77.1892 }, { lat: 32.316, lon: 77.157 }])).toBe(false);
  });
  it('samples both ends of the road', () => {
    const l = line.map(([lon, lat]) => ({ lat, lon })); const s = sample(l, 5);
    expect(s[0]).toEqual(l[0]); expect(s[4]).toEqual(l[2]); expect(km(l[0], l[2])).toBeGreaterThan(25);
  });
  it('uses the coldest point when no place has more snow', () => {
    const at = (tempC: number) => [{ time: '2026-12-19T03:00', tempC, mm: 0 }];
    expect(worstOf([at(3), at(-8), at(1)], 4)[0].tempC).toBe(-8);
  });
  it('keeps the snowiest point each hour, and drops hours missing anywhere', () => {
    const t = 'T01:00'; const w = worstOf([[{ time: t, tempC: 12, mm: 9 }, { time: 'b', tempC: 0, mm: 0 }], [{ time: t, tempC: -1, mm: 2 }]], 4);
    expect(w).toEqual([{ time: t, tempC: -1, mm: 2 }]);
  });
  it('rejects a forecast that covers only part of the road', async () => {
    reply(() => ({ hourly: { time: [], temperature_2m: [], precipitation: [] } }));
    await expect(routeForecast([{ lat: 1, lon: 1 }, { lat: 2, lon: 2 }], 4)).rejects.toThrow('part of the road');
  });
});
