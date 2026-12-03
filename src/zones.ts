export interface Zone {
  id: string; // IANA name
  name: string; // short label for chips
  city: string;
}

export const VIETNAM: Zone = { id: 'Asia/Ho_Chi_Minh', name: 'Vietnam', city: 'Ho Chi Minh City' };

// Chips show the first six; Arizona is in the full list only.
export const US_ZONES: Zone[] = [
  { id: 'America/New_York', name: 'Eastern', city: 'New York' },
  { id: 'America/Chicago', name: 'Central', city: 'Chicago' },
  { id: 'America/Denver', name: 'Mountain', city: 'Denver' },
  { id: 'America/Los_Angeles', name: 'Pacific', city: 'Los Angeles' },
  { id: 'America/Anchorage', name: 'Alaska', city: 'Anchorage' },
  { id: 'Pacific/Honolulu', name: 'Hawaii', city: 'Honolulu' },
  { id: 'America/Phoenix', name: 'Arizona', city: 'Phoenix (no daylight saving)' },
];

export const CHIP_ZONES = US_ZONES.slice(0, 6);

export function zoneById(id: string): Zone {
  if (id === VIETNAM.id) return VIETNAM;
  return US_ZONES.find((z) => z.id === id) ?? { id, name: id.split('/').pop()!.replace(/_/g, ' '), city: '' };
}

// Old names some devices still report, mapped to the names used here.
const ALIASES: Record<string, string> = {
  'Asia/Saigon': VIETNAM.id,
  'US/Eastern': 'America/New_York', 'US/Central': 'America/Chicago', 'US/Mountain': 'America/Denver',
  'US/Pacific': 'America/Los_Angeles', 'US/Alaska': 'America/Anchorage', 'US/Hawaii': 'Pacific/Honolulu', 'US/Arizona': 'America/Phoenix',
};
export const canonicalZone = (id: string) => ALIASES[id] ?? id;
