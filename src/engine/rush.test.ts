import { describe, expect, it } from 'vitest';
import { COUNTS, pastCount, quieterDay, rush, USUAL } from './rush';
import type { ForecastHour } from './types';

const snowOn = (...days: string[]): ForecastHour[] => days.map((d) => ({ time: `${d}T10:00`, tempC: -2, mm: 5 }));

describe('rush estimate', () => {
  // These days helped set the rules, so this shows they fit. It is not proof for other days.
  it('fits the busy days that were reported', () => {
    expect(rush('2020-12-27', []).level).toBe('very');
    expect(rush('2022-12-29', snowOn('2022-12-29')).level).toBe('very');
    expect(rush('2023-12-24', snowOn('2023-12-23')).level).toBe('very');
    expect(rush('2025-12-25', []).level).toBe('very');
    expect(rush('2026-01-24', snowOn('2026-01-23')).level).toBe('very');
    expect(rush('2025-12-23', []).level).toBe('busy');
    expect(rush('2026-10-02', []).level).toBe('busy');
    expect(rush('2026-12-13', snowOn('2026-12-12')).level).toBe('busy');
  });
  it('a plain weekday without snow is quieter', () => expect(rush('2026-12-16', [])).toEqual({ level: 'quiet', why: [] }));
  it('explains itself', () => expect(rush('2026-12-26', snowOn('2026-12-25')).why).toEqual(['Christmas crowds', 'the Christmas long weekend', 'fresh snow, which draws people up']));
  it('suggests the nearest quieter day, and nothing when the day is already quiet', () => {
    const days = ['2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21'];
    expect(quieterDay('2026-12-19', days, [])).toBe('2026-12-18');
    expect(quieterDay('2026-12-18', days, [])).toBeNull();
  });
  it('shows a real count from the same time of year, never from the future', () => {
    expect(pastCount('tunnel', '2026-12-25', '2026-12-17T12:00')?.vehicles).toBe(13000);
    expect(pastCount('tunnel', '2025-12-24', '2025-12-23T21:00')?.vehicles).toBe(28210);
    expect(pastCount('tunnel', '2026-12-10', '2026-12-09T21:00')).toBeNull();
    expect(pastCount(null, '2026-12-25', '2026-12-17T12:00')).toBeNull();
  });
  it('every count has a source, and the average is worked out correctly', () => {
    for (const c of COUNTS) expect(c.url.startsWith('https://') && c.source.length > 0 && c.text.includes(c.vehicles.toLocaleString('en-IN'))).toBe(true);
    expect(Math.round(2_576_000 / 730 / 100) * 100).toBe(USUAL.tunnel);
  });
});
