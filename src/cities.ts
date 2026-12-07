// More than 7,000 cities around the world, each tied to its time zone, and a search over them
// and the zones together. The app loads this only when someone searches for a place.
import { CITY_ROWS, CITY_ZONES } from './cityData.js';
import { ALL_ZONES, MORE_CITIES, canonicalZone, countryName, fold, haystack, longName, type Zone } from './zones.js';

// Other names people type for a city.
const OTHER_NAMES: Record<string, string> = {
  'Ho Chi Minh City': 'Saigon HCMC',
  Bengaluru: 'Bangalore',
  Mumbai: 'Bombay',
  Chennai: 'Madras',
  Kolkata: 'Calcutta',
  Beijing: 'Peking',
  'Da Lat': 'Dalat',
  Rangoon: 'Yangon',
  Kyiv: 'Kiev',
  'New York': 'NYC Manhattan Brooklyn',
  'Los Angeles': 'LA',
  'Washington, D.C.': 'Washington DC',
  'Mexico City': 'CDMX',
};

interface City { zone: Zone; text: string; name: string; alt: string; rank: number }

let cities: City[] | null = null;
const zoneRank = new Map<string, number>();

function buildCities(): City[] {
  if (cities) return cities;
  const zoneCity = new Map(ALL_ZONES.map((z) => [z.id, fold(z.city)]));
  const out: City[] = [];
  CITY_ROWS.forEach(([city, cc, region, zi, lat, lng], i) => {
    const id = canonicalZone(CITY_ZONES[zi]);
    const name = fold(city);
    const own = zoneCity.get(id);
    const alt = fold(OTHER_NAMES[city] ?? '');
    // A city that is its zone's own city (Tokyo, Ho Chi Minh City, Rangoon for Yangon) is already listed as the zone.
    if (own && (name === own || name === `${own} city` || alt.split(' ').includes(own))) {
      if (!zoneRank.has(id)) zoneRank.set(id, i);
      return;
    }
    const country = countryName(cc);
    out.push({
      zone: { id, city, country, note: region, place: { city, country, lat, lng } },
      text: `${name} ${name.replace(/[\s'-]/g, '')} ${alt} ${fold(`${country} ${region}`)}`,
      name,
      alt,
      rank: i,
    });
  });
  cities = out;
  return out;
}

/** How many cities there are, not counting each zone's own city. */
export const cityCount = () => buildCities().length;

/**
 * Cities and time zones whose names contain every typed word: the city, its country, its state,
 * or the zone's name ("Pacific Time"). Exact names come first, then names that start with the
 * query, then the rest; within each, bigger cities first.
 */
export function searchPlaces(query: string, limit = 30): Zone[] {
  const list = buildCities();
  const words = fold(query).split(/[\s,]+/).filter(Boolean);
  if (!words.length) return ALL_ZONES.slice(0, limit);
  const q = words.join(' ');
  const scored: { z: Zone; tier: number; rank: number }[] = [];
  for (const z of ALL_ZONES) {
    if (!words.every((w) => haystack(z).includes(w))) continue;
    const city = fold(z.city);
    const tier = city === q || fold(z.country) === q ? -1
      : city.startsWith(q) ? 0
      : ` ${fold(MORE_CITIES[z.id] ?? '')}`.includes(` ${q}`) ? 0.5
      : fold(z.country).startsWith(q) ? 1
      : fold(`${z.note} ${longName(z.id)}`).includes(q) ? 2 : 3;
    scored.push({ z, tier, rank: zoneRank.get(z.id) ?? 4000 });
  }
  for (const c of list) {
    if (!words.every((w) => c.text.includes(w))) continue;
    const country = fold(c.zone.country);
    const tier = c.name === q || country === q || ` ${c.alt} `.includes(` ${q} `) ? -1
      : c.name.startsWith(q) || ` ${c.alt}`.includes(` ${q}`) ? 0
      : country.startsWith(q) ? 1
      : fold(c.zone.note).startsWith(q) ? 1.5 : 3;
    scored.push({ z: c.zone, tier, rank: c.rank });
  }
  return scored.sort((a, b) => a.tier - b.tier || a.rank - b.rank).slice(0, limit).map((s) => s.z);
}
