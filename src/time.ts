import { DateTime } from 'luxon';

export type DayPart = 'Night' | 'Early morning' | 'Morning' | 'Afternoon' | 'Evening';
export type HourKind = 'work' | 'edge' | 'night';

export interface Conversion {
  from: DateTime;
  to: DateTime;
  /** -1, 0 or +1 calendar days between the two local dates */
  dayShift: number;
  /** hours the target zone is ahead of the source zone (negative = behind) */
  hoursAhead: number;
  part: DayPart;
}

/** Build a moment from a local date (yyyy-MM-dd) and time (HH:mm) in a zone. */
export function localMoment(date: string, time: string, zone: string): DateTime {
  return DateTime.fromISO(`${date}T${time}`, { zone });
}

export function convert(date: string, time: string, fromZone: string, toZone: string): Conversion | null {
  const from = localMoment(date, time, fromZone);
  if (!from.isValid) return null;
  const to = from.setZone(toZone);
  return {
    from,
    to,
    dayShift: dayDiff(from, to),
    hoursAhead: (to.offset - from.offset) / 60,
    part: dayPart(to.hour),
  };
}

export function dayDiff(a: DateTime, b: DateTime): number {
  const da = DateTime.fromObject({ year: a.year, month: a.month, day: a.day }, { zone: 'UTC' });
  const db = DateTime.fromObject({ year: b.year, month: b.month, day: b.day }, { zone: 'UTC' });
  return Math.round(db.diff(da, 'days').days);
}

export function dayPart(hour: number): DayPart {
  if (hour < 5) return 'Night';
  if (hour < 8) return 'Early morning';
  if (hour < 12) return 'Morning';
  if (hour < 17) return 'Afternoon';
  if (hour < 22) return 'Evening';
  return 'Night';
}

export function hourKind(hour: number): HourKind {
  if (hour >= 9 && hour < 17) return 'work';
  if (hour >= 6 && hour < 22) return 'edge';
  return 'night';
}

/**
 * 24 one-hour segments covering the local day of `anchorZone` that contains `moment`,
 * each coloured by the local hour in `zone`. Returns the kinds plus where the moment
 * falls (0..1) along that day, so every row lines up on the same timeline.
 */
export function dayBar(moment: DateTime, anchorZone: string, zone: string): { kinds: HourKind[]; marker: number; label: string } {
  const start = moment.setZone(anchorZone).startOf('day');
  const end = start.plus({ days: 1 });
  const total = end.toMillis() - start.toMillis(); // 23 or 25 hours on DST days
  const kinds: HourKind[] = [];
  for (let t = start; t < end; t = t.plus({ hours: 1 })) kinds.push(hourKind(t.setZone(zone).hour));
  const marker = (moment.toMillis() - start.toMillis()) / total;
  return { kinds, marker, label: moment.setZone(zone).toFormat('ccc') };
}

export function aheadText(hours: number): string {
  if (hours === 0) return 'Same clock time';
  const h = Math.abs(hours);
  const n = Number.isInteger(h) ? `${h}` : h.toFixed(1);
  return `${n} hour${h === 1 ? '' : 's'} ${hours > 0 ? 'ahead' : 'behind'}`;
}

export function shiftText(shift: number): string {
  if (shift === 1) return 'Next day';
  if (shift === -1) return 'Previous day';
  if (shift === 0) return 'Same day';
  return `${shift > 0 ? '+' : ''}${shift} days`;
}
