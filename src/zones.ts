import { ZONE_LINKS, ZONE_ROWS } from './zoneData.js';

export interface Zone {
  id: string; // IANA name
  city: string; // short label for chips and lists
  country: string; // country name in English ('' for UTC)
  note: string; // which part of the country, when it has several zones
}

const regionNames = (() => {
  try { return new Intl.DisplayNames(['en'], { type: 'region' }); } catch { return null; }
})();

const cityOf = (id: string) => id.split('/').pop()!.replace(/_/g, ' ');

function countryName(cc: string): string {
  if (!cc) return '';
  try { return regionNames?.of(cc) ?? cc; } catch { return cc; }
}

export const ALL_ZONES: Zone[] = [
  ...ZONE_ROWS.map(([id, cc, note]) => ({ id, city: cityOf(id), country: countryName(cc), note })),
  { id: 'UTC', city: 'UTC', country: '', note: 'Coordinated Universal Time' },
].sort((a, b) => a.country.localeCompare(b.country) || a.city.localeCompare(b.city));

const byId = new Map(ALL_ZONES.map((z) => [z.id, z]));

export const canonicalZone = (id: string) => ZONE_LINKS[id] ?? id;

export function zoneById(id: string): Zone {
  return byId.get(canonicalZone(id)) ?? { id, city: cityOf(id), country: '', note: '' };
}

/** "Ho Chi Minh, Vietnam" or "New York, United States". */
export function zoneLabel(z: Zone): string {
  return z.country && z.country !== z.city ? `${z.city}, ${z.country}` : z.city;
}

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function longName(id: string): string {
  try {
    return new Intl.DateTimeFormat('en', { timeZone: id, timeZoneName: 'long' })
      .formatToParts(new Date()).find((p) => p.type === 'timeZoneName')?.value ?? '';
  } catch { return ''; }
}

const haystacks = new Map<string, string>();
const haystack = (z: Zone) => {
  let h = haystacks.get(z.id);
  if (!h) { h = fold(`${z.city} ${z.country} ${z.note} ${z.id} ${longName(z.id)}`); haystacks.set(z.id, h); }
  return h;
};

/** Zones whose city, country, region note or zone name contain every typed word. */
export function searchZones(query: string, limit = 40): Zone[] {
  const words = fold(query).split(/[\s,]+/).filter(Boolean);
  if (!words.length) return ALL_ZONES.slice(0, limit);
  const hits = ALL_ZONES.filter((z) => words.every((w) => haystack(z).includes(w)));
  // Cities that start with the query come first, then countries, then zone names ("Pacific Time"), then the rest.
  const q = words.join(' ');
  const rank = (z: Zone) =>
    fold(z.city).startsWith(q) ? 0
      : fold(z.country).startsWith(q) ? 1
        : fold(`${z.note} ${longName(z.id)}`).includes(q) ? 2 : 3;
  return hits.sort((a, b) => rank(a) - rank(b)).slice(0, limit);
}

export const DEFAULT_FROM = 'America/New_York';
export const FALLBACK_TO = 'Asia/Ho_Chi_Minh';
