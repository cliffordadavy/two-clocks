import type { Meeting } from './calendar';
import type { PlaceName } from './zones';

const KEY = 'two-clocks.meetings.v1';
const SHARED_KEY = 'two-clocks.shared.v1';
const PREFS_KEY = 'two-clocks.prefs.v1';
const PLACES_KEY = 'two-clocks.places.v1';

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage can be full or blocked; the app still works for this visit */
  }
}

const byStart = (a: Meeting, b: Meeting) => a.start.localeCompare(b.start);

export const loadMeetings = () => read<Meeting[]>(KEY, []).sort(byStart);
export const saveMeetings = (list: Meeting[]) => write(KEY, list);
export const loadShared = () => read<Meeting[]>(SHARED_KEY, []).sort(byStart);
export const saveShared = (list: Meeting[]) => write(SHARED_KEY, list);

const PREFS2_KEY = 'two-clocks.prefs.v2';

/**
 * from/to are the two places on the converter; recent are places picked lately, newest first.
 * here is where the person said they are right now; without it, the device's own time zone is used.
 */
export interface Prefs { from: string; to: string; recent: string[]; here?: string }

export function loadPrefs(defaults: Prefs): Prefs {
  const p = read<Partial<Prefs> | null>(PREFS2_KEY, null);
  if (p?.from && p.to) return { from: p.from, to: p.to, recent: Array.isArray(p.recent) ? p.recent : [], ...(typeof p.here === 'string' ? { here: p.here } : {}) };
  // First version stored one US zone plus Vietnam.
  const old = read<{ usZone?: string; reversed?: boolean } | null>(PREFS_KEY, null);
  if (old?.usZone) {
    const vn = 'Asia/Ho_Chi_Minh';
    return old.reversed ? { from: vn, to: old.usZone, recent: [old.usZone] } : { from: old.usZone, to: vn, recent: [old.usZone] };
  }
  return defaults;
}
export const savePrefs = (p: Prefs) => write(PREFS2_KEY, p);

/** The city picked for each time zone, such as Hanoi for the Ho Chi Minh zone. */
export const loadPlaceNames = () => read<Record<string, PlaceName>>(PLACES_KEY, {});
export const savePlaceNames = (names: Record<string, PlaceName>) => write(PLACES_KEY, names);
