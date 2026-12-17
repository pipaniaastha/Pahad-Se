import { describe, expect, it } from 'vitest';
import { activeOrders, evaluate, newsEffect, tripProblem, whatWouldChange } from './rules';
import type { ForecastHour, Inputs, NewsReport, Order, Trip } from './types';
import { REPLAYS, replayInputs } from '../data/replays';
import { ORDERS } from '../data/orders';
import { parseForecast } from '../data/forecast';

const D = '2026-12-16'; // a plain Wednesday
const trip = (o: Partial<Trip> = {}): Trip => ({ car: '4x4', date: D, returnDate: o.date ?? D, leaveManali: '09:00', leaveSissu: '14:00', hasRoom: false, ...o });

/** 10 to 20 December, dry at -5°C, with snow (mm) added for chosen dates and hours. */
function weather(snow: Record<string, (hour: number) => number> = {}): ForecastHour[] {
  return Array.from({ length: 11 }, (_, i) => `2026-12-${10 + i}`).flatMap((d) =>
    Array.from({ length: 24 }, (_, h) => ({ time: `${d}T${String(h).padStart(2, '0')}:00`, tempC: -5, mm: snow[d]?.(h) ?? 0 })));
}
const inputs = (o: Partial<Inputs> = {}): Inputs => ({
  now: '2026-12-15T21:00', orders: [], ordersCheckedAt: '2026-12-15T21:00', forecast: weather(), forecastCheckedAt: '2026-12-15T21:00', news: [], ...o,
});
const order = (o: Partial<Order> = {}): Order => ({
  id: 'x', office: 'Kullu', road: 'tunnel', issuedAt: '2026-12-15T10:00', starts: '2026-12-15', ends: '2026-12-18', access: '4x4', openFrom: null,
  openUntil: null, leaveSissuBefore: null, roomNeeded: false, lifted: false, sourceKind: 'official', sourceName: 'Test order', url: 'https://example.com', ...o,
});
const jam = (reportedAt: string | null): NewsReport => ({ id: 'n', reportedAt, summary: 'A jam near Solang.', sourceName: 'Test', url: 'https://example.com' });
const dec = (id: string) => REPLAYS.find((r) => r.id === id)!;
const codes = (r: ReturnType<typeof evaluate>) => [...r.up.reasons, ...r.back.reasons].map((x) => x.code);

describe('the 17 rule tests from the plan', () => {
  it('1. 4 December: up needs a call, back is blocked, for any car', () => {
    for (const car of ['small', '4x4'] as const) {
      const r = evaluate({ ...dec('dec4').trip, car }, replayInputs(dec('dec4').now));
      expect([r.answer, r.up.status, r.back.status]).toEqual(['DONT_GO', 'CALL_FIRST', 'DONT_GO']);
      expect(whatWouldChange({ ...dec('dec4').trip, car }, replayInputs(dec('dec4').now))).toEqual([]);
    }
  });
  it('2. 9 December, small car: no, and a 4x4 changes it', () => {
    const { trip: t, now } = dec('dec9');
    expect(evaluate(t, replayInputs(now)).answer).toBe('DONT_GO');
    expect(whatWouldChange(t, replayInputs(now))).toEqual([{ label: 'Go in a 4x4', answer: 'CALL_FIRST' }]);
  });
  it('3. 9 December, 4x4, leaving Sissu at 2 PM: call first', () => {
    const r = evaluate({ ...dec('dec9').trip, car: '4x4' }, replayInputs(dec('dec9').now));
    expect(r.answer).toBe('CALL_FIRST');
    expect(codes(r)).toEqual(expect.arrayContaining(['ice', 'no-end']));
  });
  it('4. 9 December, 4x4, leaving at 4 PM or 5 PM: too late, but 3:59 is not', () => {
    const at = (leaveSissu: string) => evaluate({ ...dec('dec9').trip, car: '4x4', leaveSissu }, replayInputs(dec('dec9').now));
    expect(at('16:00').back.status).toBe('DONT_GO');
    expect(at('17:00').back.status).toBe('DONT_GO');
    expect(at('15:59').answer).toBe('CALL_FIRST');
  });
  it('5. dry week, no orders: no conflict found', () => expect(evaluate(trip(), inputs()).answer).toBe('NO_CONFLICT'));
  it('6. last checked 2 days ago: call first', () => expect(evaluate(trip(), inputs({ ordersCheckedAt: '2026-12-13T21:00' })).answer).toBe('CALL_FIRST'));
  it('7. 3 mm an hour from 2 to 6 AM: both gates blocked', () => {
    const r = evaluate(trip(), inputs({ forecast: weather({ [D]: (h) => (h >= 2 && h <= 6 ? 3 : 0) }) }));
    expect([r.up.status, r.back.status]).toEqual(['DONT_GO', 'DONT_GO']);
  });
  it('8. 0.4 mm every hour, 9.6 mm in all: call first', () => expect(evaluate(trip(), inputs({ forecast: weather({ [D]: () => 0.4 }) })).answer).toBe('CALL_FIRST'));
  it('9. 1 mm at 10 PM only: no conflict found', () => expect(evaluate(trip(), inputs({ forecast: weather({ [D]: (h) => (h === 22 ? 1 : 0) }) })).answer).toBe('NO_CONFLICT'));
  it('10. 3 December, leaving at 2 PM: call first, heavy snow later', () => {
    const r = evaluate({ ...dec('dec3').trip, leaveSissu: '14:00' }, replayInputs(dec('dec3').now));
    expect(r.answer).toBe('CALL_FIRST');
    expect(codes(r)).toContain('heavy-later');
  });
  it('11. fresh jam report on the day: don’t leave yet', () => {
    const r = evaluate(trip({ leaveManali: '10:00' }), inputs({ now: `${D}T08:00`, ordersCheckedAt: `${D}T08:00`, forecastCheckedAt: `${D}T08:00`, news: [jam(`${D}T07:00`)] }));
    expect(r.answer).toBe('CALL_FIRST');
    expect(r.up.reasons[0].text).toContain('Don’t leave yet');
  });
  it('12. room needed: a room changes the answer', () => {
    const i = inputs({ orders: [order({ roomNeeded: true })] });
    expect(evaluate(trip(), i).answer).toBe('DONT_GO');
    expect(whatWouldChange(trip(), i)).toEqual([{ label: 'Book a room in Lahaul', answer: 'NO_CONFLICT' }]);
    expect(whatWouldChange(trip({ car: 'small' }), i)).toEqual([{ label: 'Go in a 4x4 and book a room in Lahaul', answer: 'NO_CONFLICT' }]);
  });
  it('13. overnight, heavy snow on the return day: way back blocked', () => {
    const r = evaluate(trip({ returnDate: '2026-12-17' }), inputs({ forecast: weather({ '2026-12-17': () => 1 }) }));
    expect([r.up.status, r.back.status]).toEqual(['NO_CONFLICT', 'DONT_GO']);
  });
  it('14. arriving before the tunnel opens: leave later', () => {
    const i = inputs({ orders: [order({ openFrom: '10:00', openUntil: '16:00' })] });
    expect(evaluate(trip({ leaveManali: '07:00' }), i).up.status).toBe('DONT_GO');
    expect(whatWouldChange(trip({ leaveManali: '07:00' }), i)).toEqual([{ label: 'Leave Manali at 8 AM', answer: 'NO_CONFLICT' }]);
  });
  it('15. 3 December, leaving at 6 PM: no, and leaving by 2 PM changes it', () => {
    const { trip: t, now } = dec('dec3');
    expect(evaluate(t, replayInputs(now)).answer).toBe('DONT_GO');
    expect(whatWouldChange(t, replayInputs(now))).toEqual([{ label: 'Leave Sissu by 2 PM', answer: 'CALL_FIRST' }]);
  });
  it('16. a Rohtang order does not replace the tunnel order', () => {
    const list = [order({ id: 'tunnel' }), order({ id: 'rohtang', road: 'rohtang', access: 'closed', issuedAt: '2026-12-15T20:00' })];
    expect(activeOrders(list, '2026-12-15T21:00', D).map((o) => o.id)).toEqual(['tunnel']);
  });
  it('17. last January’s jam, or one with no date: ignored', () => {
    expect(newsEffect(jam('2026-01-24T08:00'), `${D}T09:00`, D)).toBe('ignore');
    expect(newsEffect(jam(null), `${D}T09:00`, D)).toBe('ignore');
  });
});

describe('extra checks', () => {
  it('2 December gives a yes-type answer', () => expect(evaluate(dec('dec2').trip, replayInputs(dec('dec2').now)).answer).toBe('NO_CONFLICT'));
  it('a replay never sees orders issued later', () => {
    for (const r of REPLAYS) for (const o of activeOrders(ORDERS, r.now, r.trip.date)) expect(o.issuedAt <= r.now).toBe(true);
  });
  it('a newer order replaces the same office’s closure', () => {
    const list = [order({ id: 'old', access: 'closed', ends: null }), order({ id: 'new', issuedAt: '2026-12-15T12:00' })];
    expect(activeOrders(list, '2026-12-15T21:00', D).map((o) => o.id)).toEqual(['new']);
  });
  it('an expired order does not bring an older one back', () => {
    const list = [order({ id: 'old', access: 'closed', ends: null }), order({ id: 'new', issuedAt: '2026-12-15T12:00', ends: '2026-12-15' })];
    expect(activeOrders(list, '2026-12-15T21:00', D)).toEqual([]);
  });
  it('an order that starts later does not cancel today’s', () => {
    const list = [order({ id: 'today', access: 'closed' }), order({ id: 'later', issuedAt: '2026-12-15T12:00', starts: '2026-12-18' })];
    expect(activeOrders(list, '2026-12-15T21:00', D).map((o) => o.id)).toEqual(['today']);
  });
  it('the last day of an order still counts', () => expect(activeOrders([order({ ends: D })], '2026-12-15T21:00', D)).toHaveLength(1));
  it('a missing forecast is never treated as dry', () => expect(evaluate(trip(), inputs({ forecast: [] })).answer).toBe('CALL_FIRST'));
  it('a failed check says so', () => {
    const r = evaluate(trip(), inputs({ forecast: [], forecastCheckedAt: null }));
    expect(r.up.reasons.map((x) => x.text).join(' ')).toContain('could not check');
  });
  it('a gap in the forecast makes that day incomplete', () => {
    expect(parseForecast({ hourly: { time: ['a', 'b'], temperature_2m: [1, null], precipitation: [0, 0] } })).toHaveLength(1);
  });
  it('exactly 10.0 mm is heavy, even with decimal rounding', () => {
    const r = evaluate(trip(), inputs({ forecast: weather({ [D]: (h) => (h < 10 ? 1.0 : 0) }) }));
    expect(r.back.status).toBe('DONT_GO');
  });
  it('rain above 4°C is not snow', () => {
    const warm = weather({ [D]: () => 3 }).map((h) => ({ ...h, tempC: 8 }));
    expect(evaluate(trip(), inputs({ forecast: warm })).answer).toBe('NO_CONFLICT');
  });
  it('a bad form is caught', () => {
    expect(tripProblem(trip({ leaveSissu: '10:00' }), '2026-12-15T21:00')).toContain('at least 2 hours');
    expect(tripProblem(trip({ date: '2026-12-01' }), '2026-12-15T21:00')).toContain('passed');
  });
  it('never uses the word “safe”', () => {
    for (const r of REPLAYS) for (const car of ['small', '4x4'] as const) {
      expect(JSON.stringify(evaluate({ ...r.trip, car }, replayInputs(r.now)))).not.toMatch(/\bsafe/i);
    }
  });
});

describe('an order with no end date', () => {
  const small = (date: string) => evaluate(trip({ car: 'small', date }), inputs({ orders: [order({ ends: null, issuedAt: '2026-12-12T10:00', starts: '2026-12-12' })] }));
  it('is a firm no for three days', () => expect(small('2026-12-15').answer).toBe('DONT_GO'));
  it('after that, asks people to call instead', () => {
    const r = small('2026-12-16');
    expect(r.answer).toBe('CALL_FIRST');
    expect(r.up.reasons.map((x) => x.text)).toContain('On 12 Dec, Kullu police allowed only 4x4s. That may have changed, so call before you go.');
  });
  it('a closed road also turns into a call, never a yes', () => {
    const r = evaluate(trip({ date: '2026-12-17' }), inputs({ orders: [order({ ends: null, access: 'closed', issuedAt: '2026-12-12T10:00', starts: '2026-12-12' })] }));
    expect(r.answer).toBe('CALL_FIRST');
  });
  it('an order that states its end date stays firm until then', () => {
    const r = evaluate(trip({ car: 'small', date: '2026-12-17' }), inputs({ orders: [order({ ends: '2026-12-18', issuedAt: '2026-12-10T10:00', starts: '2026-12-10' })] }));
    expect(r.answer).toBe('DONT_GO');
  });
});
