import type { Meeting } from './calendar';

const KEY = 'two-clocks.meetings.v1';
const SHARED_KEY = 'two-clocks.shared.v1';
const PREFS_KEY = 'two-clocks.prefs.v1';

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

export interface Prefs { usZone: string; reversed: boolean }
export const loadPrefs = () => read<Prefs>(PREFS_KEY, { usZone: 'America/New_York', reversed: false });
export const savePrefs = (p: Prefs) => write(PREFS_KEY, p);
