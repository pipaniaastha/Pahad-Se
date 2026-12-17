import { describe, expect, it } from 'vitest';
import { MANALI_SISSU, tripProblem } from './engine/rules';
import type { Trip } from './engine/types';
import { canMove, clockAt, fiveDays, moveTo, setTime } from './format';

const now = '2026-12-17T12:55';
const trip = (o: Partial<Trip> = {}): Trip => ({ car: 'small', date: '2026-12-19', returnDate: '2026-12-19', leaveManali: '09:00', leaveSissu: '14:00', hasRoom: false, ...o });

describe('the days on top', () => {
  it('start at the planned day', () => expect(fiveDays('2026-12-19', trip(), now)).toEqual(['2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23']));
  it('never run past the forecast, even with nights away', () => {
    expect(fiveDays('2026-12-26', trip({ date: '2026-12-26', returnDate: '2026-12-26' }), now)[4]).toBe('2026-12-26');
    const two = trip({ date: '2026-12-24', returnDate: '2026-12-26' });
    expect(fiveDays('2026-12-24', two, now).every((d) => canMove(two, d, now))).toBe(true);
  });
  it('keep the number of nights when the day changes', () => expect(moveTo(trip({ returnDate: '2026-12-21' }), '2026-12-22').returnDate).toBe('2026-12-24'));
});

describe('the 24-hour slider', () => {
  const r = MANALI_SISSU;
  it('cannot start back before arriving', () => expect(setTime(trip(), 'back', 3, r, now).leaveSissu).toBe('11:00'));
  it('a later start pushes the way back along', () => expect(setTime(trip(), 'up', 15, r, now)).toMatchObject({ leaveManali: '15:00', leaveSissu: '17:00' }));
  it('every position on a day trip is a trip we can check', () => {
    for (const d of ['2026-12-17', '2026-12-19']) for (const which of ['up', 'back'] as const) for (let h = 0; h <= 24; h += 0.5) {
      const start = d === '2026-12-17' ? setTime(trip({ date: d, returnDate: d }), 'up', 13, r, now) : trip();
      expect(tripProblem(setTime(start, which, h, r, now), now, r)).toBeNull();
    }
  });
  it('works when the night is very short', () => expect(tripProblem(setTime(trip({ returnDate: '2026-12-20', leaveManali: '23:30' }), 'back', 0, r, now), now, r)).toBeNull());
  it('with a night away, any hour works for the way back', () => expect(setTime(trip({ returnDate: '2026-12-20' }), 'back', 3, r, now).leaveSissu).toBe('03:00'));
  it('reads hours past midnight', () => expect([clockAt(26.5), clockAt(24), clockAt(13)]).toEqual(['2:30 AM', '12 AM', '1 PM']));
});
