import type { ForecastHour } from '../engine/types';
import saved from './forecast-saved.json';

// Day-ahead forecasts from Open-Meteo (CC BY 4.0) for one point near the tunnel, 3,060 m.
// Each hour is what was predicted about a day before. Run `npm run forecast` to add more days.
export const SAVED_FORECAST = saved as ForecastHour[];
export const POINT = { lat: 32.3023, lon: 77.1273 };

export interface OpenMeteo { elevation?: number; hourly: { time: string[]; temperature_2m: (number | null)[]; precipitation: (number | null)[] } }

export function parseForecast(d: OpenMeteo): ForecastHour[] {
  // Drop empty hours, so a day with gaps counts as missing instead of dry.
  return d.hourly.time.flatMap((time, i) => {
    const tempC = d.hourly.temperature_2m[i];
    const mm = d.hourly.precipitation[i];
    return tempC == null || mm == null ? [] : [{ time, tempC, mm }];
  });
}
