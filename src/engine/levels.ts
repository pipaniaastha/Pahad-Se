// Plain words for snow and cold. These only describe the forecast. They never change the answer.
import { LIMITS } from './rules';
import type { ForecastHour } from './types';

export type SnowLevel = 'none' | 'light' | 'steady' | 'heavy';
export type ColdLevel = 'mild' | 'near' | 'freezing';

/** Melted mm in one hour. The steps are the ones Yr uses for rain, sleet and snow. */
export const SNOW_STEPS = { light: 0.1, steady: 0.5, heavy: 1 } as const;
/** Air temperature in °C. The UK Met Office warns of frost from 0 to 4 °C, and more strongly below 0. */
export const COLD_STEPS = { freezing: 0, near: 4 } as const;

export const snowLevel = (mm: number): SnowLevel =>
  mm >= SNOW_STEPS.heavy ? 'heavy' : mm >= SNOW_STEPS.steady ? 'steady' : mm >= SNOW_STEPS.light ? 'light' : 'none';
export const coldLevel = (tempC: number): ColdLevel =>
  tempC < COLD_STEPS.freezing ? 'freezing' : tempC <= COLD_STEPS.near ? 'near' : 'mild';

export const SNOW_WORDS: Record<SnowLevel, string> = { none: 'No snow', light: 'Light snow', steady: 'Steady snow', heavy: 'Heavy snow' };
export const SNOW_MEANS: Record<SnowLevel, string> = { none: 'Normal', light: 'Go slow', steady: 'Risky', heavy: 'Hazardous' };
export const COLD_MEANS: Record<ColdLevel, string> = { mild: 'Ice unlikely', near: 'Ice can form', freezing: 'Ice more likely' };

/** "21.6 mm" of melted snow is roughly 22 cm on the ground. Ten to one is the usual rule of thumb. */
export const plainSnow = (text: string) => text.replace(/(\d+(?:\.\d+)?) mm\b/g, (_, n: string) => (Number(n) < 1 ? 'under 1 cm of snow' : `about ${Math.round(Number(n))} cm of snow`));
export const degrees = (t: number) => `${Math.round(t) < 0 ? '−' : ''}${Math.abs(Math.round(t))}°C`;
/** Rain is not snow: above the limit the amount does not count. */
export const asSnow = (h: { tempC: number; mm: number }) => (h.tempC <= LIMITS.snowTempC ? h.mm : 0);

export type Sky = 'dry' | 'rain' | 'light' | 'steady' | 'heavy';
export const SKY_WORDS: Record<Sky, string> = { dry: 'Dry', rain: 'Rain', light: 'Light snow', steady: 'Steady snow', heavy: 'Heavy snow' };
const ORDER: Sky[] = ['dry', 'rain', 'light', 'steady', 'heavy'];
const skyOf = (h: ForecastHour): Sky => {
  const s = snowLevel(asSnow(h));
  return s !== 'none' ? s : h.mm >= SNOW_STEPS.light && h.tempC > LIMITS.snowTempC ? 'rain' : 'dry';
};
/** The worst sky and the coldest hour in a few hours. If one hour is missing, we say nothing. */
export function summary(hours: (ForecastHour | undefined)[]): { sky: Sky; tempC: number } | null {
  if (!hours.length || hours.some((h) => !h)) return null;
  const all = hours as ForecastHour[];
  return { sky: ORDER[Math.max(...all.map((h) => ORDER.indexOf(skyOf(h))))], tempC: Math.min(...all.map((h) => h.tempC)) };
}
