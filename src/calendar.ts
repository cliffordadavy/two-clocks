import { DateTime } from 'luxon';
import { createEvent } from 'ics';
import { canonicalZone } from './zones';

export interface Meeting {
  id: string;
  title: string;
  /** start as an ISO instant in UTC */
  start: string;
  minutes: number;
  /** the zone it was entered in, e.g. America/New_York */
  zone: string;
  notes?: string;
}

const gcalStamp = (d: DateTime) => d.toUTC().toFormat("yyyyMMdd'T'HHmmss'Z'");

export function endOf(m: Meeting): DateTime {
  return DateTime.fromISO(m.start, { zone: 'utc' }).plus({ minutes: m.minutes });
}

export function googleCalendarUrl(m: Meeting, shareUrl?: string): string {
  const start = DateTime.fromISO(m.start, { zone: 'utc' });
  const details = [m.notes, shareUrl ? `Times for everyone: ${shareUrl}` : ''].filter(Boolean).join('\n\n');
  const p = new URLSearchParams({
    action: 'TEMPLATE',
    text: m.title,
    dates: `${gcalStamp(start)}/${gcalStamp(endOf(m))}`,
  });
  if (details) p.set('details', details);
  return `https://calendar.google.com/calendar/render?${p.toString()}`;
}

export function icsFile(m: Meeting, shareUrl?: string): string {
  const start = DateTime.fromISO(m.start, { zone: 'utc' });
  const { error, value } = createEvent({
    productId: 'two-clocks',
    uid: `${m.id}@two-clocks`,
    title: m.title,
    start: start.toMillis(),
    startInputType: 'utc',
    startOutputType: 'utc',
    end: endOf(m).toMillis(),
    endInputType: 'utc',
    endOutputType: 'utc',
    description: m.notes || undefined,
    url: shareUrl,
  });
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

export function shareUrl(m: Meeting, origin: string): string {
  const payload = { t: m.title, s: m.start, d: m.minutes, z: m.zone, n: m.notes || undefined };
  return `${origin}/#m=${toBase64Url(JSON.stringify(payload))}`;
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
      id: `shared-${start.toMillis()}-${String(p.t).slice(0, 20)}`,
      title: String(p.t || 'Meeting').slice(0, 120),
      start: start.toISO()!,
      minutes,
      zone: canonicalZone(String(p.z || 'UTC')),
      notes: p.n ? String(p.n).slice(0, 1000) : undefined,
    };
  } catch {
    return null;
  }
}
