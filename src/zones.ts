import { ZONE_LINKS, ZONE_ROWS } from './zoneData.js';

export interface Zone {
  id: string; // IANA name
  city: string; // short label for chips and lists
  country: string; // country name in English ('' for UTC)
  note: string; // which part of the country, when it has several zones
  /** Set when this is a city in the zone, such as Hanoi in the Ho Chi Minh zone. */
  place?: PlaceName;
}

/** A city someone picked, shown in place of the zone's own city name. */
export interface PlaceName {
  city: string;
  country: string;
  lat?: number;
  lng?: number;
}

const regionNames = (() => {
  try { return new Intl.DisplayNames(['en'], { type: 'region' }); } catch { return null; }
})();

const cityOf = (id: string) => id.split('/').pop()!.replace(/_/g, ' ');

export function countryName(cc: string): string {
  if (!cc) return '';
  try { return regionNames?.of(cc) ?? cc; } catch { return cc; }
}

export const ALL_ZONES: Zone[] = [
  ...ZONE_ROWS.map(([id, cc, note]) => ({ id, city: cityOf(id), country: countryName(cc), note })),
  { id: 'UTC', city: 'UTC', country: '', note: 'Coordinated Universal Time' },
].sort((a, b) => a.country.localeCompare(b.country) || a.city.localeCompare(b.city));

const byId = new Map(ALL_ZONES.map((z) => [z.id, z]));

export const canonicalZone = (id: string) => ZONE_LINKS[id] ?? id;

// The city picked for each zone, so choosing Hanoi shows "Hanoi" wherever that zone appears.
const chosen = new Map<string, PlaceName>();

export function setPlaceNames(names: Record<string, PlaceName> | null | undefined): void {
  chosen.clear();
  for (const [id, p] of Object.entries(names ?? {})) {
    if (p && typeof p.city === 'string' && p.city) chosen.set(canonicalZone(id), { city: p.city.slice(0, 80), country: String(p.country ?? '').slice(0, 80), ...(Number.isFinite(p.lat) && Number.isFinite(p.lng) ? { lat: p.lat, lng: p.lng } : {}) });
  }
}

/** Remember the city picked for a zone, or forget it (null) so the zone's own city shows again. */
export function choosePlace(id: string, place: PlaceName | null): void {
  if (place) chosen.set(canonicalZone(id), place);
  else chosen.delete(canonicalZone(id));
}

export const placeNames = (): Record<string, PlaceName> => Object.fromEntries(chosen);

/** Map position of the city picked for a zone, if one was picked. */
export function chosenCoords(id: string): [number, number] | null {
  const p = chosen.get(canonicalZone(id));
  return p && p.lat !== undefined && p.lng !== undefined ? [p.lat, p.lng] : null;
}

/** The zone as the time zone database names it, ignoring any city picked for it. */
export function plainZoneById(id: string): Zone {
  return byId.get(canonicalZone(id)) ?? { id, city: cityOf(id), country: '', note: '' };
}

export function zoneById(id: string): Zone {
  const z = plainZoneById(id);
  const p = chosen.get(z.id);
  return p ? { ...z, city: p.city, country: p.country || z.country, note: '', place: p } : z;
}

/** "Ho Chi Minh, Vietnam" or "New York, United States". */
export function zoneLabel(z: Zone): string {
  return z.country && z.country !== z.city ? `${z.city}, ${z.country}` : z.city;
}

export const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function longName(id: string): string {
  try {
    return new Intl.DateTimeFormat('en', { timeZone: id, timeZoneName: 'long' })
      .formatToParts(new Date()).find((p) => p.type === 'timeZoneName')?.value ?? '';
  } catch { return ''; }
}

// Big cities that share a time zone named after another city, so typing them still finds it.
export const MORE_CITIES: Record<string, string> = {
  'Asia/Kolkata': 'Bangalore Bengaluru Mumbai Bombay Delhi New Delhi Chennai Hyderabad Pune Ahmedabad',
  'America/New_York': 'Boston Washington Atlanta Miami Philadelphia',
  'America/Chicago': 'Dallas Houston Austin Minneapolis',
  'America/Toronto': 'Montreal Ottawa',
  'America/Sao_Paulo': 'Rio de Janeiro Brasilia',
  'America/Phoenix': 'Scottsdale Tucson',
  'Europe/London': 'Manchester Edinburgh',
  'Europe/Berlin': 'Munich Frankfurt Hamburg',
  'Europe/Paris': 'Lyon Marseille',
  'Europe/Madrid': 'Barcelona',
  'Europe/Rome': 'Milan',
  'Europe/Zurich': 'Geneva',
  'Europe/Istanbul': 'Ankara',
  'Asia/Dubai': 'Abu Dhabi',
  'Asia/Riyadh': 'Jeddah',
  'Asia/Jerusalem': 'Tel Aviv',
  'Asia/Karachi': 'Lahore Islamabad',
  'Asia/Shanghai': 'Beijing Shenzhen Guangzhou',
  'Asia/Tokyo': 'Osaka Kyoto',
  'Asia/Seoul': 'Busan',
  'Asia/Ho_Chi_Minh': 'Hanoi Saigon Da Nang',
  'Africa/Lagos': 'Abuja',
  'Africa/Johannesburg': 'Cape Town Pretoria',
  'Australia/Sydney': 'Canberra',
  'Europe/Kyiv': 'Kiev',
  'Asia/Yangon': 'Rangoon',
  'America/Los_Angeles': 'San Francisco Seattle San Diego San Jose Portland Las Vegas California',
};

const haystacks = new Map<string, string>();
export const haystack = (z: Zone) => {
  let h = haystacks.get(z.id);
  if (!h) { h = fold(`${z.city} ${z.country} ${z.note} ${z.id} ${longName(z.id)} ${MORE_CITIES[z.id] ?? ''}`); haystacks.set(z.id, h); }
  return h;
};

/** Zones whose city, country, region note or zone name contain every typed word. */
export function searchZones(query: string, limit = 40): Zone[] {
  const words = fold(query).split(/[\s,]+/).filter(Boolean);
  if (!words.length) return ALL_ZONES.slice(0, limit);
  const hits = ALL_ZONES.filter((z) => words.every((w) => haystack(z).includes(w)));
  // An exact city or country name comes first ("India" before Indianapolis), then cities that start with the query,
  // then big cities in that zone ("Bangalore"), then countries, then zone names ("Pacific Time"), then the rest.
  const q = words.join(' ');
  const rank = (z: Zone) =>
    fold(z.city) === q || fold(z.country) === q ? -1
      : fold(z.city).startsWith(q) ? 0
      : ` ${fold(MORE_CITIES[z.id] ?? '')}`.includes(` ${q}`) ? 0.5
      : fold(z.country).startsWith(q) ? 1
        : fold(`${z.note} ${longName(z.id)}`).includes(q) ? 2 : 3;
  return hits.sort((a, b) => rank(a) - rank(b)).slice(0, limit);
}

export const DEFAULT_FROM = 'America/New_York';
export const FALLBACK_TO = 'Asia/Ho_Chi_Minh';
