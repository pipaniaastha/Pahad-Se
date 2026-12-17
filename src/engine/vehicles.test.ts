import { describe, expect, it } from 'vitest';
import { evaluate, whatWouldChange } from './rules';
import type { Car, ForecastHour, Inputs, Order, Trip } from './types';

const D = '2026-12-16'; const now = '2026-12-15T21:00';
const trip = (car: Car, o: Partial<Trip> = {}): Trip => ({ car, date: D, returnDate: D, leaveManali: '09:00', leaveSissu: '14:00', hasRoom: false, ...o });
const days = (mm = 0): ForecastHour[] => Array.from({ length: 6 }, (_, i) => `2026-12-${12 + i}`).flatMap((d) => Array.from({ length: 24 }, (_, h) => ({ time: `${d}T${String(h).padStart(2, '0')}:00`, tempC: -2, mm: d === D ? mm : 0 })));
const inputs = (access: Order['access'] | null, mm = 0): Inputs => ({
  now, ordersCheckedAt: now, forecast: days(mm), forecastCheckedAt: now, news: [],
  orders: access ? [{ id: 'x', office: 'Kullu', road: 'tunnel', issuedAt: '2026-12-15T10:00', starts: '2026-12-15', ends: '2026-12-18', access, openFrom: null, openUntil: null, leaveSissuBefore: null, roomNeeded: false, lifted: false, sourceKind: 'official', sourceName: 'Test', url: 'https://example.com' }] : [],
});

describe('vehicles', () => {
  it('a 4x4-only order stops everything else, even with chains', () => {
    for (const car of ['small', 'bike', 'bus'] as Car[]) expect(evaluate(trip(car), inputs('4x4')).answer).toBe('DONT_GO');
    expect(evaluate(trip('small', { chains: true }), inputs('4x4')).answer).toBe('DONT_GO');
    expect(evaluate(trip('4x4'), inputs('4x4')).answer).toBe('NO_CONFLICT');
  });
  it('a “4x4 or chains” order lets a car with chains through, and suggests them', () => {
    expect(evaluate(trip('small', { chains: true }), inputs('4x4-or-chains')).answer).toBe('NO_CONFLICT');
    expect(evaluate(trip('bus', { chains: true }), inputs('4x4-or-chains')).answer).toBe('DONT_GO');
    expect(whatWouldChange(trip('small'), inputs('4x4-or-chains')).map((c) => c.label)).toContain('Fit snow chains');
  });
  it('light snow stops a bike, but only means a call for a car', () => {
    expect(evaluate(trip('bike'), inputs(null, 0.2)).answer).toBe('DONT_GO');
    expect(evaluate(trip('small'), inputs(null, 0.2)).answer).toBe('CALL_FIRST');
    expect(evaluate(trip('bike'), inputs(null)).answer).toBe('NO_CONFLICT');
  });
  it('a closed road is closed to everyone', () => {
    for (const car of ['small', '4x4', 'bike', 'bus'] as Car[]) expect(evaluate(trip(car), inputs('closed')).answer).toBe('DONT_GO');
  });
});
