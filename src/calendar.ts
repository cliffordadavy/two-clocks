import { DateTime } from 'luxon';
import { createEvent, createEvents, type EventAttributes } from 'ics';
import { canonicalZone } from './zones.js';

export interface Meeting {
  id: string;
  title: string;
  /** start as an ISO instant in UTC */
  start: string;
  minutes: number;
  /** the zone it was entered in, e.g. America/New_York */
  zone: string;
  /** the city it was entered for, when that isn't the zone's own city (Hanoi in the Ho Chi Minh zone) */
  place?: string;
  notes?: string;
  /** 'deadline' is a moment to be done by; a meeting has a length */
  kind?: 'meeting' | 'deadline';
}

/** Length of the calendar block that ends at a deadline. */
export const DEADLINE_MINUTES = 15;

const gcalStamp = (d: DateTime) => d.toUTC().toFormat("yyyyMMdd'T'HHmmss'Z'");

export function endOf(m: Meeting): DateTime {
  return DateTime.fromISO(m.start, { zone: 'utc' }).plus({ minutes: m.minutes });
}

/**
 * What goes into a calendar. A meeting runs from its start for its length. A deadline is
 * entered as a short block that ends right at the deadline, so the reminder comes before it.
 */
export function calendarSpan(m: Meeting): { start: DateTime; end: DateTime } {
  const at = DateTime.fromISO(m.start, { zone: 'utc' });
  return m.kind === 'deadline'
    ? { start: at.minus({ minutes: DEADLINE_MINUTES }), end: at }
    : { start: at, end: endOf(m) };
}

export function googleCalendarUrl(m: Meeting, shareUrl?: string): string {
  const { start, end } = calendarSpan(m);
  const details = [m.notes, shareUrl ? `${m.kind === 'deadline' ? 'Deadline for everyone' : 'Times for everyone'}: ${shareUrl}` : ''].filter(Boolean).join('\n\n');
  const p = new URLSearchParams({
    action: 'TEMPLATE',
    text: m.title,
    dates: `${gcalStamp(start)}/${gcalStamp(end)}`,
  });
  if (details) p.set('details', details);
  return `https://calendar.google.com/calendar/render?${p.toString()}`;
}

/** Minutes before the start that the calendar alerts the phone, and with it any paired smartwatch. */
export const reminderMinutes = (m: Meeting) => (m.kind === 'deadline' ? 60 : 10);

function icsEvent(m: Meeting, shareUrl?: string): EventAttributes {
  const { start, end } = calendarSpan(m);
  return {
    productId: 'two-clocks',
    uid: `${m.id}@two-clocks`,
    title: m.title,
    start: start.toMillis(),
    startInputType: 'utc',
    startOutputType: 'utc',
    end: end.toMillis(),
    endInputType: 'utc',
    endOutputType: 'utc',
    description: m.notes || undefined,
    url: shareUrl,
    alarms: [{ action: 'display', description: m.title, trigger: { minutes: reminderMinutes(m), before: true } }],
  };
}

export function icsFile(m: Meeting, shareUrl?: string): string {
  const { error, value } = createEvent(icsEvent(m, shareUrl));
  if (error || !value) throw error ?? new Error('Could not make the calendar file');
  return value;
}

/** One calendar file holding several meetings, for example every week of a repeating meeting. */
export function icsFileMany(list: { meeting: Meeting; shareUrl?: string }[]): string {
  const { error, value } = createEvents(list.map((x) => icsEvent(x.meeting, x.shareUrl)));
  if (error || !value) throw error ?? new Error('Could not make the calendar file');
  return value;
}

export function icsFileName(m: Meeting): string {
  const slug = m.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'meeting';
  return `${slug}.ics`;
}

// ---- share links: the whole meeting lives in the link, nothing is stored on a server ----

function toBase64Url(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(s: string): string {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

function payload(m: Meeting): string {
  const p = { t: m.title, s: m.start, d: m.minutes, z: m.zone, c: m.place || undefined, n: m.notes || undefined, k: m.kind === 'deadline' ? 'd' : undefined };
  return toBase64Url(JSON.stringify(p));
}

export function shareUrl(m: Meeting, origin: string): string {
  return `${origin}/#m=${payload(m)}`;
}

/** A small page made to sit inside another website, Notion page or doc. */
export function embedUrl(m: Meeting, origin: string): string {
  return `${origin}/embed.html#m=${payload(m)}`;
}

export function embedCode(m: Meeting, origin: string): string {
  const title = m.title.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
  return `<iframe src="${embedUrl(m, origin)}" title="${title} (Two Clocks)" width="100%" height="200" style="border:0;max-width:480px" loading="lazy"></iframe>`;
}

export function parseShared(hash: string): Meeting | null {
  const match = /[#&]m=([A-Za-z0-9_-]+)/.exec(hash);
  if (!match) return null;
  try {
    const p = JSON.parse(fromBase64Url(match[1]));
    const start = DateTime.fromISO(String(p.s), { zone: 'utc' });
    const minutes = Number(p.d);
    if (!start.isValid || !Number.isFinite(minutes) || minutes <= 0 || minutes > 24 * 60) return null;
    return {
      id: `shared-${start.toMillis()}-${String(p.t).slice(0, 20)}${p.k === 'd' ? '-d' : ''}`,
      title: String(p.t || 'Meeting').slice(0, 120),
      start: start.toISO()!,
      minutes,
      zone: canonicalZone(String(p.z || 'UTC')),
      place: p.c ? String(p.c).slice(0, 80) : undefined,
      notes: p.n ? String(p.n).slice(0, 1000) : undefined,
      kind: p.k === 'd' ? 'deadline' : undefined,
    };
  } catch {
    return null;
  }
}
