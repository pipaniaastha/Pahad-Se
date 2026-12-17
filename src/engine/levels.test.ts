import { describe, expect, it } from 'vitest';
import { asSnow, coldLevel, degrees, plainSnow, snowLevel, summary } from './levels';

describe('plain words for snow and cold', () => {
  it('snow steps', () => expect([0, 0.09, 0.1, 0.49, 0.5, 0.99, 1, 3].map(snowLevel)).toEqual(['none', 'none', 'light', 'light', 'steady', 'steady', 'heavy', 'heavy']));
  it('cold steps', () => expect([-3, -0.1, 0, 4, 4.1].map(coldLevel)).toEqual(['freezing', 'freezing', 'near', 'near', 'mild']));
  it('warm rain is not called snow', () => expect([asSnow({ tempC: 9, mm: 5 }), asSnow({ tempC: -1, mm: 5 })]).toEqual([0, 5]));
  it('turns melted mm into snow on the ground', () => {
    expect(plainSnow('too close to your drive home (21.6 mm).')).toBe('too close to your drive home (about 22 cm of snow).');
    expect(plainSnow('Light snow (0.6 mm).')).toBe('Light snow (under 1 cm of snow).');
    expect(plainSnow('No numbers here.')).toBe('No numbers here.');
  });
  it('never shows minus zero', () => expect([degrees(-0.3), degrees(-5.6), degrees(3.2)]).toEqual(['0°C', '−6°C', '3°C']));
  it('sums up a few hours by the worst sky and the coldest hour', () => {
    const h = (tempC: number, mm: number) => ({ time: '', tempC, mm });
    expect(summary([h(3, 0), h(-2, 0.2), h(0, 1.5)])).toEqual({ sky: 'heavy', tempC: -2 });
    expect(summary([h(9, 2), h(8, 0)])).toEqual({ sky: 'rain', tempC: 8 });
    expect(summary([h(1, 0), undefined])).toBeNull();
  });
});
