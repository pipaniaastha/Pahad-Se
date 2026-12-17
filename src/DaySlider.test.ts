import { describe, expect, it } from 'vitest';
import { snowCm, whereAt } from './DaySlider';
import { evaluate, MANALI_SISSU } from './engine/rules';
import { REPLAYS, replayInputs } from './data/replays';

const dec = (id: string) => REPLAYS.find((x) => x.id === id)!;

describe('the day slider', () => {
  it('says where they are, hour by hour', () => {
    const { trip, now } = dec('dec2'); const r = evaluate(trip, replayInputs(now));
    expect([8, 9, 10.5, 11, 13.5, 14, 15.5, 16, 24].map((h) => whereAt(trip, MANALI_SISSU, h, r))).toEqual(
      ['Before you leave', 'On the way up', 'On the way up', 'In Sissu', 'In Sissu', 'On the way home', 'On the way home', 'Back home', 'Back home']);
  });
  it('4 December: after 2 PM they may be stuck', () => {
    const { trip, now } = dec('dec4'); const r = evaluate(trip, replayInputs(now));
    expect([13, 14, 20].map((h) => whereAt(trip, MANALI_SISSU, h, r))).toEqual(['In Sissu', 'You may be stuck here', 'You may be stuck here']);
  });
  it('on the day they come back, the morning is spent up there', () => {
    const t = { ...dec('dec2').trip, returnDate: '2026-12-04' };
    expect(whereAt(t, MANALI_SISSU, 3, null)).toBe('In Sissu');
  });
  it('adds three hours of snow, and says nothing when an hour is missing', () => {
    const at = (_: string, h: number) => (h < 5 ? { time: '', tempC: -1, mm: 1.2 } : undefined);
    expect(snowCm({ name: 'x', at }, '2026-12-04', 0)).toBeCloseTo(3.6);
    expect(snowCm({ name: 'x', at }, '2026-12-04', 3)).toBeNull();
  });
});
