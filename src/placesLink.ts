// A plain link that opens the converter with two places, and optionally a date and time, filled in:
//   https://two-clocks-gamma.vercel.app/?from=Hanoi&to=New+York&date=2026-12-09&time=09:30
// Other apps (an email app's "Open in Two Clocks" button, a doc, a chat) can build it without any code from us.
import { DateTime } from 'luxon';
import { resolvePlace } from './plan.js';
import { fold, plainZoneById, type PlaceName, type Zone } from './zones.js';

export interface PlacesLink {
  /** The place the time is in, as typed: a city, a country, a time zone id or an older name. */
  from?: string;
  /** The other place, as typed. */
  to?: string;
  /** Local date in the From place, YYYY-MM-DD. */
  date?: string;
  /** Local time in the From place, HH:mm, 24-hour. */
  time?: string;
  /** True when the link had a date or time that isn't real, so it was left out. */
  badWhen?: boolean;
}

const MAX = 80;

function one(q: URLSearchParams, key: string): string | undefined {
  const v = q.get(key)?.trim().slice(0, MAX);
  return v ? v : undefined;
}

/**
 * Read a places link from a query string such as "?from=Hanoi&to=New+York&time=09:30".
 * Returns null when it names neither place, so other links (meetings, the Share menu) are left alone.
 * Each of from and to is one place; a comma belongs to the name ("Portland, Maine").
 */
export function parsePlacesLink(search: string): PlacesLink | null {
  const q = new URLSearchParams(search);
  const from = one(q, 'from');
  const to = one(q, 'to');
  if (!from && !to) return null;
  const out: PlacesLink = { from, to };
  const date = one(q, 'date');
  const time = one(q, 'time');
  if (date) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(date) && DateTime.fromISO(date).isValid) out.date = date;
    else out.badWhen = true;
  }
  if (time) {
    const t = time.padStart(5, '0');
    if (/^\d{2}:\d{2}$/.test(t) && DateTime.fromFormat(t, 'HH:mm').isValid) out.time = t;
    else out.badWhen = true;
  }
  return out;
}

/** Make a places link. Leave from out to start from wherever the person opening it is. */
export function placesUrl(origin: string, link: { from?: string; to: string; date?: string; time?: string }): string {
  const q = new URLSearchParams();
  if (link.from) q.set('from', link.from);
  q.set('to', link.to);
  if (link.date) q.set('date', link.date);
  if (link.time) q.set('time', link.time);
  return `${origin.replace(/\/+$/, '')}/?${q.toString()}`;
}

export interface FoundPlace {
  /** The time zone, found the same way as the workflow links and the AI connector find it. */
  id: string;
  /**
   * The city to show for that zone: a city (Hanoi in the Ho Chi Minh zone), null to show the zone's own city,
   * or undefined to leave whatever city the person picked for that zone (the link named a country or a zone).
   */
  place: PlaceName | null | undefined;
}

/**
 * Find a typed place. The time zone comes from the same lookup the API uses: zone names, everyday names
 * ("Pacific time") and zone ids first, then the world cities. When the name is a city of its own,
 * such as Hanoi or "Portland, Maine", that city is kept so the clock says Hanoi and not Ho Chi Minh.
 */
export function findPlace(query: string, search: (q: string, limit: number) => Zone[]): FoundPlace | null {
  const text = String(query ?? '').trim().slice(0, MAX);
  if (!text) return null;
  const hits = search(text, 10);
  const id = resolvePlace(text) ?? hits[0]?.id ?? null;
  if (!id) return null;
  const want = fold(text).replace(/\s+/g, ' ');
  const names = (city: string) => { const c = fold(city); return want === c || want.startsWith(`${c},`); };
  // "Hanoi, Vietnam" can list the Ho Chi Minh zone before Hanoi itself, so look a little past the first result.
  const city = hits.find((z) => z.place && z.id === id && names(z.place.city));
  if (city?.place) return { id, place: city.place };
  if (names(plainZoneById(id).city)) return { id, place: null };
  return { id, place: undefined };
}
