// Live weather from Open-Meteo (free, no key). Only the city's map position and the date are sent.
// Fails quietly: no network, a date too far ahead, or a slow answer just means no weather is shown.
import { DateTime } from 'luxon';
import { coordsOf } from './sky';

export type Sky = 'clear' | 'partly' | 'cloudy' | 'fog' | 'rain' | 'snow' | 'storm';
export interface Weather { temp: number; sky: Sky; label: string }

/** WMO weather code → our sky kinds. */
export function skyOf(code: number): Sky {
  if (code <= 1) return 'clear';
  if (code === 2) return 'partly';
  if (code === 3) return 'cloudy';
  if (code === 45 || code === 48) return 'fog';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (code >= 95) return 'storm';
  if (code >= 51) return 'rain';
  return 'cloudy';
}

const LABEL: Record<Sky, string> = {
  clear: 'Clear', partly: 'Partly cloudy', cloudy: 'Cloudy', fog: 'Fog', rain: 'Rain', snow: 'Snow', storm: 'Thunderstorm',
};
export function labelOf(code: number, day: boolean): string {
  const s = skyOf(code);
  if (s === 'clear') return day ? 'Sunny' : 'Clear';
  if (code >= 51 && code <= 57) return 'Drizzle';
  if (code === 61 || code === 80) return 'Light rain';
  if (code === 65 || code === 82) return 'Heavy rain';
  return LABEL[s];
}

const MAX_DAYS_AHEAD = 15;
const cache = new Map<string, Promise<{ time: string[]; temp: number[]; code: number[] } | null>>();

function fetchDay(lat: number, lon: number, date: string) {
  const key = `${lat},${lon},${date}`;
  let p = cache.get(key);
  if (!p) {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      `&hourly=temperature_2m,weather_code&timezone=UTC&start_date=${date}&end_date=${date}`;
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctl ? setTimeout(() => ctl.abort(), 6000) : null;
    p = fetch(url, { signal: ctl?.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => (j?.hourly ? { time: j.hourly.time, temp: j.hourly.temperature_2m, code: j.hourly.weather_code } : null))
      .catch(() => null)
      .finally(() => timer && clearTimeout(timer));
    cache.set(key, p);
    p.then((v) => { if (!v) cache.delete(key); });
  }
  return p;
}

/** Weather at a moment in a city, or null when there is none to show. */
export async function weatherAt(zoneId: string, when: DateTime, isDay: boolean): Promise<Weather | null> {
  const c = coordsOf(zoneId);
  if (!c || !when.isValid) return null;
  const utc = when.toUTC().startOf('hour');
  const today = DateTime.utc().startOf('day');
  const ahead = utc.startOf('day').diff(today, 'days').days;
  if (ahead < 0 || ahead > MAX_DAYS_AHEAD) return null;
  const data = await fetchDay(c[0], c[1], utc.toISODate()!);
  if (!data) return null;
  const i = data.time.indexOf(utc.toFormat("yyyy-MM-dd'T'HH:mm"));
  if (i < 0 || data.temp[i] == null || data.code[i] == null) return null;
  return { temp: Math.round(data.temp[i]), sky: skyOf(data.code[i]), label: labelOf(data.code[i], isDay) };
}
