// Adds day-ahead forecasts to src/data/forecast-saved.json.
// Usage: npm run forecast -- 2026-12-07 2026-12-16
import { readFile, writeFile } from 'node:fs/promises';

const [start, end] = process.argv.slice(2);
if (!/^\d{4}-\d{2}-\d{2}$/.test(start ?? '') || !/^\d{4}-\d{2}-\d{2}$/.test(end ?? '')) {
  console.error('Usage: npm run forecast -- 2026-12-07 2026-12-16');
  process.exit(1);
}
const q = new URLSearchParams({
  latitude: '32.302284', longitude: '77.12727', timezone: 'Asia/Kolkata', start_date: start, end_date: end,
  hourly: 'temperature_2m_previous_day1,precipitation_previous_day1',
});
const r = await fetch(`https://previous-runs-api.open-meteo.com/v1/forecast?${q}`);
if (!r.ok) throw new Error(`Open-Meteo answered ${r.status}: ${await r.text()}`);
const { hourly: h } = await r.json();

const file = new URL('../src/data/forecast-saved.json', import.meta.url);
const rows = new Map(JSON.parse(await readFile(file, 'utf8')).map((x) => [x.time, x]));
let added = 0;
h.time.forEach((time, i) => {
  const tempC = h.temperature_2m_previous_day1[i];
  const mm = h.precipitation_previous_day1[i];
  if (tempC == null || mm == null || rows.has(time)) return; // never overwrite a saved hour
  rows.set(time, { time, tempC, mm });
  added++;
});
const sorted = [...rows.values()].sort((a, b) => a.time.localeCompare(b.time));
await writeFile(file, `[\n${sorted.map((x) => JSON.stringify(x)).join(',\n')}\n]\n`);
console.log(`Added ${added} hours.`);
