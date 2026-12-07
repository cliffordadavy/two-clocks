// Sun and moon for a city on a given day. Pure math (NOAA almanac method), no network.
import { DateTime } from 'luxon';
import { ZONE_COORDS } from './zoneCoords';
import { canonicalZone, chosenCoords } from './zones';

const R = Math.PI / 180;

export function coordsOf(zoneId: string): [number, number] | null {
  return chosenCoords(zoneId) ?? ZONE_COORDS[canonicalZone(zoneId)] ?? ZONE_COORDS[zoneId] ?? null;
}

/** Local clock hour (0–24) of sunrise or sunset, or 'up' / 'down' when the sun never sets or never rises. */
function sunEvent(y: number, m: number, d: number, lat: number, lon: number, offH: number, rise: boolean): number | 'up' | 'down' {
  const N = Math.floor((275 * m) / 9) - Math.floor((m + 9) / 12) * (1 + Math.floor((y - 4 * Math.floor(y / 4) + 2) / 3)) + d - 30;
  const lh = lon / 15;
  const t = N + ((rise ? 6 : 18) - lh) / 24;
  const M = 0.9856 * t - 3.289;
  const L = (M + 1.916 * Math.sin(M * R) + 0.02 * Math.sin(2 * M * R) + 282.634 + 720) % 360;
  let RA = (Math.atan(0.91764 * Math.tan(L * R)) / R + 360) % 360;
  RA = (RA + Math.floor(L / 90) * 90 - Math.floor(RA / 90) * 90) / 15;
  const sd = 0.39782 * Math.sin(L * R);
  const cd = Math.cos(Math.asin(sd));
  const cH = (Math.cos(90.833 * R) - sd * Math.sin(lat * R)) / (cd * Math.cos(lat * R));
  if (cH > 1) return 'down';
  if (cH < -1) return 'up';
  const H = (rise ? 360 - Math.acos(cH) / R : Math.acos(cH) / R) / 15;
  const T = H + RA - 0.06571 * t - 6.622;
  return (((T - lh) % 24) + 24 + offH + 48) % 24;
}

export interface SunDay {
  /** Minutes after local midnight, or null in polar day/night. */
  rise: number | null;
  set: number | null;
  /** 'normal', 'polar-day' (sun never sets) or 'polar-night' (never rises). */
  kind: 'normal' | 'polar-day' | 'polar-night';
}

export function sunDay(zoneId: string, date: string): SunDay | null {
  const c = coordsOf(zoneId);
  if (!c) return null;
  const day = DateTime.fromISO(date, { zone: zoneId }).set({ hour: 12 });
  if (!day.isValid) return null;
  const off = day.offset / 60;
  const r = sunEvent(day.year, day.month, day.day, c[0], c[1], off, true);
  const s = sunEvent(day.year, day.month, day.day, c[0], c[1], off, false);
  if (r === 'up' || s === 'up') return { rise: null, set: null, kind: 'polar-day' };
  if (r === 'down' || s === 'down') return { rise: null, set: null, kind: 'polar-night' };
  return { rise: Math.round(r * 60), set: Math.round(s * 60), kind: 'normal' };
}

/** How much daylight there is at a local minute: 0 = night, 1 = full day, with soft twilight around the horizon. */
export function daylight(sun: SunDay | null, minute: number): number {
  if (!sun) return minute >= 360 && minute < 1080 ? 1 : 0;
  if (sun.kind === 'polar-day') return 1;
  if (sun.kind === 'polar-night') return 0;
  const { rise, set } = sun as { rise: number; set: number };
  const ss = (x: number) => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k); };
  const up = rise < set ? minute >= rise && minute < set : minute >= rise || minute < set;
  const dist = Math.min(Math.abs(minute - rise), Math.abs(minute - set), 1440 - Math.abs(minute - rise), 1440 - Math.abs(minute - set));
  return up ? 0.5 + 0.5 * ss(dist / 50) : 0.5 - 0.5 * ss(dist / 50);
}

/** Moon age in days (0 = new, ~14.8 = full) at a moment. */
export function moonAge(ms: number): number {
  const days = ms / 86400000 + 2440587.5 - 2451550.1;
  const age = (days % 29.530588853) + 29.530588853;
  return age % 29.530588853;
}
