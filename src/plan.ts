import { DateTime } from 'luxon';
import { canonicalZone, searchZones, zoneById, zoneLabel } from './zones.js';

// ---------- places ----------

/** Turn "Tokyo", "vietnam", "America/New_York" or "Pacific Time" into a time zone id, or null. */
// Everyday names for the big zones that a city search would not find on its own.
const ALIASES: Record<string, string> = {
  'pacific': 'America/Los_Angeles', 'pacific time': 'America/Los_Angeles', 'pt': 'America/Los_Angeles', 'pst': 'America/Los_Angeles', 'pdt': 'America/Los_Angeles',
  'mountain': 'America/Denver', 'mountain time': 'America/Denver', 'mt': 'America/Denver', 'mst': 'America/Denver', 'mdt': 'America/Denver',
  'central': 'America/Chicago', 'central time': 'America/Chicago', 'ct': 'America/Chicago', 'cst': 'America/Chicago', 'cdt': 'America/Chicago',
  'eastern': 'America/New_York', 'eastern time': 'America/New_York', 'et': 'America/New_York', 'est': 'America/New_York', 'edt': 'America/New_York',
  'gmt': 'UTC', 'utc': 'UTC', 'z': 'UTC', 'bst': 'Europe/London', 'uk': 'Europe/London', 'cet': 'Europe/Paris', 'cest': 'Europe/Paris',
  'ist': 'Asia/Kolkata', 'jst': 'Asia/Tokyo', 'aest': 'Australia/Sydney', 'aedt': 'Australia/Sydney', 'usa': 'America/New_York', 'us': 'America/New_York',
};

export function resolvePlace(query: string): string | null {
  const q = String(query ?? '').trim().slice(0, 80);
  if (!q) return null;
  const alias = ALIASES[q.toLowerCase().replace(/\s+/g, ' ')];
  if (alias) return alias;
  const direct = canonicalZone(q);
  if (/\//.test(direct) || direct === 'UTC') {
    if (DateTime.now().setZone(direct).isValid) return direct;
  }
  return searchZones(q, 1)[0]?.id ?? null;
}

export const placeName = (id: string) => zoneLabel(zoneById(id));

// ---------- countdowns ----------

const unit = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** "2 days 5 hours left", "40 minutes left", "Due now", or "Passed 3 hours ago". */
export function timeLeftText(target: DateTime, now: DateTime = DateTime.now()): string {
  const ms = target.toMillis() - now.toMillis();
  const abs = Math.abs(ms);
  if (abs < 60_000) return 'Due now';
  const mins = Math.floor(abs / 60_000);
  const days = Math.floor(mins / 1440);
  const hours = Math.floor((mins % 1440) / 60);
  const minutes = mins % 60;
  const parts = days ? [unit(days, 'day'), hours ? unit(hours, 'hour') : '']
    : hours ? [unit(hours, 'hour'), minutes ? unit(minutes, 'minute') : '']
      : [unit(minutes, 'minute')];
  const span = parts.filter(Boolean).join(' ');
  return ms > 0 ? `${span} left` : `Passed ${span} ago`;
}

// ---------- how comfortable an hour is ----------

/**
 * How much a local time costs the person who has to be there:
 * 0 in work hours (9 to 5), rising through early mornings and evenings, highest at night.
 */
export function hourCost(localHour: number): number {
  const h = ((localHour % 24) + 24) % 24;
  if (h >= 9 && h < 17) return 0;
  if ((h >= 8 && h < 9) || (h >= 17 && h < 19)) return 1;
  if ((h >= 7 && h < 8) || (h >= 19 && h < 21)) return 2;
  if ((h >= 6 && h < 7) || (h >= 21 && h < 23)) return 3;
  return 6;
}

export type Comfort = 'work' | 'edge' | 'night';
export const comfortOf = (cost: number): Comfort => (cost === 0 ? 'work' : cost < 6 ? 'edge' : 'night');

/** The worst moment of a meeting for one person: its start or the last minute before it ends. */
export function meetingCost(start: DateTime, minutes: number, zone: string): number {
  const a = start.setZone(zone);
  const b = start.plus({ minutes: Math.max(minutes - 1, 0) }).setZone(zone);
  return Math.max(hourCost(a.hour + a.minute / 60), hourCost(b.hour + b.minute / 60));
}

export interface PlaceTime {
  zone: string;
  place: string;
  local: string; // "Tue Dec 8, 8:00 PM"
  date: string; // yyyy-MM-dd local
  time: string; // HH:mm local
  cost: number;
  comfort: Comfort;
}

export function placeTimes(start: DateTime, minutes: number, zones: string[]): PlaceTime[] {
  return zones.map((zone) => {
    const t = start.setZone(zone);
    const cost = meetingCost(start, minutes, zone);
    return { zone, place: placeName(zone), local: t.toFormat('ccc LLL d, h:mm a'), date: t.toISODate()!, time: t.toFormat('HH:mm'), cost, comfort: comfortOf(cost) };
  });
}

/** How many of the places it falls on a Saturday or Sunday for. */
const weekendCount = (start: DateTime, zones: string[]) => zones.filter((z) => start.setZone(z).weekday >= 6).length;

/** Every half-hour start across the organiser's local day (the first place). */
function candidates(date: string, zones: string[]): DateTime[] {
  const day = DateTime.fromISO(date, { zone: zones[0] }).startOf('day');
  if (!day.isValid) return [];
  const end = day.plus({ days: 1 });
  const out: DateTime[] = [];
  for (let t = day; t < end; t = t.plus({ minutes: 30 })) out.push(t.toUTC());
  return out;
}

export interface Slot {
  start: string; // UTC ISO
  places: PlaceTime[];
  /** sum of everyone's cost; 0 means inside everyone's work hours */
  total: number;
  worst: number;
}

/** The best start times on a day, fairest first: nobody far outside their day, then least total strain. */
export function findMeetingTimes(zones: string[], date: string, minutes = 60, limit = 3): Slot[] {
  const slots = candidates(date, zones).map((t) => {
    const places = placeTimes(t, minutes, zones);
    const costs = places.map((p) => p.cost);
    return { start: t.toISO()!, places, total: costs.reduce((a, b) => a + b, 0), worst: Math.max(...costs), weekend: weekendCount(t, zones) };
  });
  slots.sort((a, b) => a.weekend - b.weekend || a.worst - b.worst || a.total - b.total || a.start.localeCompare(b.start));
  const picked: Slot[] = [];
  for (const s of slots) {
    // Skip starts within an hour of one already picked, so the choices are real alternatives.
    if (picked.some((p) => Math.abs(DateTime.fromISO(p.start).diff(DateTime.fromISO(s.start), 'minutes').minutes) < 60)) continue;
    const { weekend: _w, ...slot } = s;
    picked.push(slot);
    if (picked.length >= limit) break;
  }
  return picked;
}

// ---------- fair rotation for a repeating meeting ----------

/** Compare two lists number by number, like words in a dictionary. */
function lessThan(a: number[], b: number[]): boolean {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i];
  return false;
}

export interface RotationWeek {
  week: number;
  start: string; // UTC ISO
  places: PlaceTime[];
}

export interface Rotation {
  weeks: RotationWeek[];
  /** per place: how many of the meetings fall outside their work hours, and how many at night */
  load: { zone: string; place: string; outside: number; night: number }[];
  /** true when one time is inside everyone's work hours, so nothing needs to rotate */
  easy: boolean;
}

/**
 * Plan a weekly meeting over several weeks so the awkward hours are shared out.
 * Each week takes the time that keeps the most-burdened person's running total lowest,
 * so if one week is late for Tokyo, a later week is late for London instead.
 * The day repeats every 7 days in the first place's local calendar, so daylight saving is handled.
 */
export function fairRotation(zones: string[], firstDate: string, weeks: number, minutes = 60): Rotation {
  const n = Math.min(Math.max(Math.round(weeks), 1), 26);
  const totals = zones.map(() => 0);
  const out: RotationWeek[] = [];
  const first = DateTime.fromISO(firstDate, { zone: zones[0] });
  let easy = true;
  for (let w = 0; w < n; w++) {
    const date = first.plus({ weeks: w }).toISODate();
    if (!date) break;
    let best: { t: DateTime; costs: number[]; key: number[] } | null = null;
    for (const t of candidates(date, zones)) {
      const costs = zones.map((z) => meetingCost(t, minutes, z));
      const after = costs.map((c, i) => totals[i] + c);
      // Nobody on their weekend or at night if it can be helped, then the lowest running total for the worst-off person,
      // then the worst single hour this week, then the least total strain.
      const key = [weekendCount(t, zones), costs.filter((c) => c >= 6).length, Math.max(...after), Math.max(...costs), costs.reduce((a, b) => a + b, 0)];
      if (!best || lessThan(key, best.key)) best = { t, costs, key };
    }
    if (!best) break;
    best.costs.forEach((c, i) => (totals[i] += c));
    if (best.costs.some((c) => c > 0)) easy = false;
    out.push({ week: w + 1, start: best.t.toISO()!, places: placeTimes(best.t, minutes, zones) });
  }
  const load = zones.map((zone, i) => ({
    zone,
    place: placeName(zone),
    outside: out.filter((w) => w.places[i].cost > 0).length,
    night: out.filter((w) => w.places[i].comfort === 'night').length,
  }));
  return { weeks: out, load, easy };
}
