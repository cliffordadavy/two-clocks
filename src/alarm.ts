import { DateTime } from 'luxon';
import type { Meeting } from './calendar.js';
import { timeLeftText } from './plan.js';

// ---------- timer ----------
// All times are in milliseconds. A running timer keeps the moment it ends, so it stays right
// even when the browser slows the page down in the background.

export interface Timer { total: number; left: number; endsAt: number | null }

export const newTimer = (minutes: number): Timer => {
  const total = Math.round(Math.min(Math.max(minutes, 0.1), 24 * 60) * 60_000);
  return { total, left: total, endsAt: null };
};
export const running = (t: Timer) => t.endsAt !== null;
export const remaining = (t: Timer, now: number) => (t.endsAt === null ? t.left : Math.max(0, t.endsAt - now));
export const startTimer = (t: Timer, now: number): Timer =>
  running(t) ? t : { ...t, left: t.left || t.total, endsAt: now + (t.left || t.total) };
export const pauseTimer = (t: Timer, now: number): Timer => ({ ...t, left: remaining(t, now), endsAt: null });
export const resetTimer = (t: Timer): Timer => ({ ...t, left: t.total, endsAt: null });

/** "25:00", "4:05", or "1:05:00" for an hour or more. Rounds up, so it reads 0:00 only when done. */
export function clockText(ms: number): string {
  const s = Math.ceil(Math.max(ms, 0) / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

// ---------- what's next ----------

const startOf = (m: Meeting) => DateTime.fromISO(m.start);
const finishOf = (m: Meeting) => (m.kind === 'deadline' ? startOf(m) : startOf(m).plus({ minutes: m.minutes }));

/** The meeting happening now, or the next one coming, with a short line about when. */
export function nextUp(list: Meeting[], now: DateTime = DateTime.now()): { meeting: Meeting; when: string } | null {
  const live = list.filter((m) => finishOf(m) > now).sort((a, b) => a.start.localeCompare(b.start));
  const m = live[0];
  if (!m) return null;
  const start = startOf(m);
  if (m.kind !== 'deadline' && start <= now) {
    return { meeting: m, when: `Now · ends in ${timeLeftText(finishOf(m), now).replace(/ left$/, '')}` };
  }
  const left = timeLeftText(start, now);
  if (left === 'Due now') return { meeting: m, when: m.kind === 'deadline' ? 'Due now' : 'Starting now' };
  const span = left.replace(/ left$/, '');
  return { meeting: m, when: m.kind === 'deadline' ? `Due in ${span}` : `In ${span}` };
}

/** Meetings whose reminder time has come: from `lead` minutes before the start until the start. */
export function chimesDue(list: Meeting[], leadMinutes: number, done: Set<string>, now: DateTime = DateTime.now()): Meeting[] {
  if (leadMinutes <= 0) return [];
  return list.filter((m) => {
    const start = startOf(m);
    return !done.has(chimeKey(m)) && start > now && start.minus({ minutes: leadMinutes }) <= now;
  });
}
export const chimeKey = (m: Meeting) => `${m.id}@${m.start}`;
