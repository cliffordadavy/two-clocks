// The tools behind the AI connector (api/mcp.ts) and the workflow links (api/*.ts).
// Pure functions: no storage, no network.
import { DateTime } from 'luxon';
import { embedCode, embedUrl, googleCalendarUrl, icsFile, shareUrl, DEADLINE_MINUTES, type Meeting } from './calendar.js';
import { searchPlaces } from './cities.js';
import { fairRotation, findMeetingTimes, placeName, placeTimes, resolvePlace, timeLeftText } from './plan.js';
import { aheadText, dayDiff, dayPart, shiftText } from './time.js';

export const SITE = 'https://two-clocks-gamma.vercel.app';
export const SUPPORTED = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const MAX_PLACES = 8;

export type Json = Record<string, unknown>;
export type RpcRequest = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Json };

export class ToolError extends Error {}

const str = { type: 'string' } as const;
const places = { type: 'array', items: str, minItems: 1, maxItems: MAX_PLACES, description: 'Places as a city ("Tokyo"), a country ("Vietnam") or a time zone id ("America/New_York").' } as const;
const dateField = { type: 'string', description: 'Local date as YYYY-MM-DD.' } as const;
const timeField = { type: 'string', description: 'Local time as HH:mm, 24-hour.' } as const;

export const TOOLS = [
  {
    name: 'convert_time',
    title: 'Convert a time between places',
    description: 'Convert a date and time in one place to the local time and day in other places. Leave date and time out to get the time right now. Shows whether each time falls in work hours, early or evening, or night.',
    inputSchema: { type: 'object', properties: { from: { ...str, description: 'The place the time is in. A city, country or time zone id.' }, to: places, date: dateField, time: timeField }, required: ['from', 'to'] },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'find_meeting_time',
    title: 'Find a good meeting time',
    description: 'Suggest up to three start times on a day that are kindest to everyone, avoiding night hours where possible. The day is the local day of the first place.',
    inputSchema: { type: 'object', properties: { places: { ...places, minItems: 2 }, date: dateField, minutes: { type: 'integer', minimum: 15, maximum: 480, description: 'Length in minutes. Default 60.' } }, required: ['places', 'date'] },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'plan_fair_rotation',
    title: 'Share out awkward hours for a weekly meeting',
    description: 'Plan a weekly meeting over several weeks so the early, late and night hours rotate between places instead of always landing on the same people. The meeting repeats on the same weekday in the first place, and daylight saving changes are handled.',
    inputSchema: { type: 'object', properties: { places: { ...places, minItems: 2 }, first_date: { ...dateField, description: 'Date of the first meeting, YYYY-MM-DD, in the first place.' }, weeks: { type: 'integer', minimum: 1, maximum: 26, description: 'How many weeks. Default 8.' }, minutes: { type: 'integer', minimum: 15, maximum: 480, description: 'Length in minutes. Default 60.' } }, required: ['places', 'first_date'] },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'make_share_link',
    title: 'Make a Two Clocks link for a meeting or deadline',
    description: 'Make a link that shows a meeting or deadline to each person in their own time zone, plus an "add to Google Calendar" link and code to embed it on a website or Notion page. Deadlines show a live countdown. Nothing is stored: the details travel inside the link, so only people who get the link can see them.',
    inputSchema: {
      type: 'object',
      properties: {
        title: { ...str, description: 'What it is, up to 120 characters.' },
        place: { ...str, description: 'The place the date and time are in.' },
        date: dateField,
        time: timeField,
        minutes: { type: 'integer', minimum: 1, maximum: 1440, description: 'Meeting length in minutes. Default 60. Ignored for deadlines.' },
        notes: { ...str, description: 'Optional notes, such as an agenda or call link, up to 1000 characters.' },
        deadline: { type: 'boolean', description: 'True for a deadline (a moment to be done by) instead of a meeting.' },
      },
      required: ['title', 'place', 'date', 'time'],
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
];

function place(q: unknown, what = 'place'): string {
  // Time zones and their own cities first, then the world cities list (Hanoi, Pittsburgh, Da Lat).
  const id = resolvePlace(String(q ?? '')) ?? searchPlaces(String(q ?? '').slice(0, 80), 1)[0]?.id ?? null;
  if (!id) throw new ToolError(`I couldn't find the ${what} "${String(q ?? '').slice(0, 80)}". Try a city name, a country, or a time zone id such as America/New_York.`);
  return id;
}

function placeList(v: unknown, min: number): string[] {
  const arr = (Array.isArray(v) ? v : typeof v === 'string' ? [v] : []).slice(0, MAX_PLACES);
  if (arr.length < min) throw new ToolError(`Please give at least ${min} place${min === 1 ? '' : 's'}.`);
  return arr.map((p) => place(p)).filter((id, i, a) => a.indexOf(id) === i);
}

function dateArg(v: unknown, name = 'date'): string {
  const s = String(v ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || !DateTime.fromISO(s).isValid) throw new ToolError(`The ${name} must look like 2026-12-08.`);
  return s;
}

function timeArg(v: unknown): string {
  const s = String(v ?? '');
  if (!/^\d{1,2}:\d{2}$/.test(s) || !DateTime.fromFormat(s.padStart(5, '0'), 'HH:mm').isValid) throw new ToolError('The time must look like 09:30 or 18:00.');
  return s.padStart(5, '0');
}

function intArg(v: unknown, fallback: number, min: number, max: number): number {
  if (v === undefined || v === null || v === '') return fallback;
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(n, min), max);
}

const comfortWord = { work: 'work hours', edge: 'early or evening', night: 'night' } as const;

function convertTime(a: Json) {
  const from = place(a.from, 'starting place');
  const to = placeList(a.to, 1);
  const now = a.date === undefined && a.time === undefined;
  const start = now
    ? DateTime.now().setZone(from).startOf('minute')
    : DateTime.fromISO(`${dateArg(a.date)}T${timeArg(a.time)}`, { zone: from });
  if (!start.isValid) throw new ToolError('That date and time does not exist in that place (for example, a time skipped by daylight saving).');
  const rows = [from, ...to.filter((z) => z !== from)].map((zone) => {
    const t = start.setZone(zone);
    const pt = placeTimes(start, 1, [zone])[0];
    return {
      place: placeName(zone), zone, date: t.toISODate(), time: t.toFormat('HH:mm'), weekday: t.toFormat('cccc'),
      text: t.toFormat('cccc, LLL d, h:mm a'), abbreviation: t.toFormat('ZZZZ'), utc_offset: t.toFormat('ZZ'),
      day_shift: shiftText(dayDiff(start, t)), hours_ahead: aheadText((t.offset - start.offset) / 60),
      part_of_day: dayPart(t.hour), comfort: comfortWord[pt.comfort],
    };
  });
  const lines = rows.map((r, i) => `${r.place}: ${r.text} (${r.abbreviation})${i ? ` · ${r.day_shift}, ${r.hours_ahead} · ${r.comfort}` : ''}`);
  return { text: `${now ? 'Right now' : 'Converted'}:\n${lines.join('\n')}`, data: { utc: start.toUTC().toISO(), places: rows } };
}

function slotText(p: { place: string; local: string; comfort: 'work' | 'edge' | 'night' }[]) {
  return p.map((x) => `${x.place} ${x.local} (${comfortWord[x.comfort]})`).join(' · ');
}

function findTime(a: Json) {
  const zones = placeList(a.places, 2);
  if (zones.length < 2) throw new ToolError('Please give at least two different places.');
  const date = dateArg(a.date);
  const minutes = intArg(a.minutes, 60, 15, 480);
  const slots = findMeetingTimes(zones, date, minutes, 3);
  const text = slots.map((s, i) => `${i + 1}. ${slotText(s.places)}${s.worst === 0 ? ' — inside everyone\'s work hours' : ''}`).join('\n');
  return { text: `Best start times for a ${minutes}-minute meeting:\n${text}`, data: { minutes, slots: slots.map((s) => ({ utc: s.start, everyone_in_work_hours: s.worst === 0, places: s.places })) } };
}

function rotation(a: Json) {
  const zones = placeList(a.places, 2);
  if (zones.length < 2) throw new ToolError('Please give at least two different places.');
  const first = dateArg(a.first_date, 'first date');
  const weeks = intArg(a.weeks, 8, 1, 26);
  const minutes = intArg(a.minutes, 60, 15, 480);
  const r = fairRotation(zones, first, weeks, minutes);
  const head = r.easy
    ? 'One time sits inside everyone\'s work hours, so nothing needs to rotate.'
    : `How the awkward hours are shared: ${r.load.map((l) => `${l.place} ${l.outside} of ${r.weeks.length} outside work hours${l.night ? `, ${l.night} at night` : ''}`).join('; ')}.`;
  const lines = r.weeks.map((w) => `Week ${w.week}: ${slotText(w.places)}`);
  return { text: `${head}\n${lines.join('\n')}`, data: { minutes, everyone_in_work_hours: r.easy, load: r.load, weeks: r.weeks.map((w) => ({ week: w.week, utc: w.start, places: w.places })) } };
}

export function meetingFrom(a: Json): Meeting {
  const zone = place(a.place);
  const start = DateTime.fromISO(`${dateArg(a.date)}T${timeArg(a.time)}`, { zone });
  if (!start.isValid) throw new ToolError('That date and time does not exist in that place.');
  const deadline = a.deadline === true || a.deadline === 'true' || a.deadline === '1';
  const m: Meeting = {
    id: `ai-${start.toMillis()}`,
    title: String(a.title ?? 'Meeting').trim().slice(0, 120) || 'Meeting',
    start: start.toUTC().toISO()!,
    minutes: deadline ? DEADLINE_MINUTES : intArg(a.minutes, 60, 1, 1440),
    zone,
    notes: a.notes ? String(a.notes).slice(0, 1000) : undefined,
    kind: deadline ? 'deadline' : undefined,
  };
  return m;
}

/** A calendar invite file for a meeting or deadline, carrying the link that shows everyone their own time. */
export function inviteFile(a: Json): { name: string; body: string } {
  const m = meetingFrom(a);
  const slug = m.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'meeting';
  return { name: `${slug}.ics`, body: icsFile(m, shareUrl(m, SITE)) };
}

/** A link that downloads the calendar invite, for workflows that attach it to an email. */
function inviteLink(m: Meeting): string {
  const start = DateTime.fromISO(m.start).setZone(m.zone);
  const q = new URLSearchParams({ title: m.title, place: m.zone, date: start.toISODate()!, time: start.toFormat('HH:mm') });
  if (m.kind === 'deadline') q.set('deadline', 'true'); else q.set('minutes', String(m.minutes));
  if (m.notes) q.set('notes', m.notes);
  return `${SITE}/api/invite?${q.toString()}`;
}

function shareLink(a: Json) {
  const m = meetingFrom(a);
  const zone = m.zone;
  const start = DateTime.fromISO(m.start).setZone(zone);
  const deadline = m.kind === 'deadline';
  const link = shareUrl(m, SITE);
  const data = {
    share_link: link,
    google_calendar_link: googleCalendarUrl(m, link),
    invite_file_link: inviteLink(m),
    embed_link: embedUrl(m, SITE),
    embed_code: embedCode(m, SITE),
    when: `${start.toFormat('cccc, LLL d, h:mm a')} ${placeName(zone)}`,
    ...(deadline ? { time_left: timeLeftText(start) } : {}),
  };
  const text = [
    `${deadline ? 'Deadline' : 'Meeting'}: ${m.title}, ${data.when}${deadline ? ` (${data.time_left})` : ''}.`,
    `Share link (each person sees it in their own time${deadline ? ', with a countdown' : ''}): ${link}`,
    `Add to Google Calendar: ${data.google_calendar_link}`,
    `Calendar invite file (.ics) for Apple Calendar or Outlook: ${data.invite_file_link}`,
    `Embed on a website: ${data.embed_code}`,
    'For Notion, paste the embed link into an Embed block: ' + data.embed_link,
  ].join('\n');
  return { text, data };
}

export const HANDLERS: Record<string, (a: Json) => { text: string; data: Json }> = {
  convert_time: convertTime,
  find_meeting_time: findTime,
  plan_fair_rotation: rotation,
  make_share_link: shareLink,
};


/** Run a tool by name; errors a person can fix come back as ToolError. */
export function runTool(name: string, args: Json): { text: string; data: Json } {
  const run = HANDLERS[name];
  if (!run) throw new ToolError(`Unknown tool: ${name}`);
  return run(args);
}
