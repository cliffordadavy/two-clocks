import { describe, expect, it } from 'vitest';
import { googleCalendarUrl, icsFile, icsFileName, parseShared, shareUrl, type Meeting } from '../src/calendar';

const m: Meeting = {
  id: 'abc-123',
  title: 'Call with Florida team',
  start: '2026-12-09T01:00:00.000Z', // Tue Dec 8 8:00 PM Eastern = Wed Dec 9 8:00 AM Vietnam
  minutes: 60,
  zone: 'America/New_York',
  notes: 'Agenda: roof photos, lender update.\nDial-in: ask Cliff',
};

describe('calendar outputs', () => {
  it('Google Calendar link carries title, UTC times and notes', () => {
    const url = new URL(googleCalendarUrl(m, 'https://x.test/#m=1'));
    expect(url.origin + url.pathname).toBe('https://calendar.google.com/calendar/render');
    expect(url.searchParams.get('action')).toBe('TEMPLATE');
    expect(url.searchParams.get('text')).toBe('Call with Florida team');
    expect(url.searchParams.get('dates')).toBe('20261209T010000Z/20261209T020000Z');
    expect(url.searchParams.get('details')).toContain('roof photos');
    expect(url.searchParams.get('details')).toContain('https://x.test/#m=1');
  });

  it('.ics file has the right start, length and notes', () => {
    const ics = icsFile(m, 'https://x.test/#m=1');
    expect(ics).toContain('BEGIN:VEVENT');
    expect(ics).toContain('DTSTART:20261209T010000Z');
    expect(ics).toContain('DTEND:20261209T020000Z');
    expect(ics).toContain('SUMMARY:Call with Florida team');
    expect(ics.replace(/\r?\n /g, '')).toContain('DESCRIPTION:Agenda: roof photos\\, lender update.\\nDial-in: ask Cliff');
    expect(ics).toContain('UID:abc-123@two-clocks');
    // A built-in reminder, so the phone (and a paired watch) alerts 10 minutes before.
    expect(ics).toContain('BEGIN:VALARM');
    expect(ics).toMatch(/TRIGGER:-PT10M/);
    expect(icsFileName(m)).toBe('call-with-florida-team.ics');
  });
});

describe('share links', () => {
  it('round-trips the meeting, notes included, with no server', () => {
    const url = shareUrl({ ...m, title: 'Gặp đội Florida ☕' }, 'https://two-clocks.test');
    expect(url.startsWith('https://two-clocks.test/#m=')).toBe(true);
    const back = parseShared(new URL(url).hash)!;
    expect(back.title).toBe('Gặp đội Florida ☕');
    expect(back.start).toBe('2026-12-09T01:00:00.000Z');
    expect(back.minutes).toBe(60);
    expect(back.zone).toBe('America/New_York');
    expect(back.notes).toBe(m.notes);
  });

  it('finds the meeting in a pasted message or a link shared to the app', () => {
    const url = shareUrl(m, 'https://two-clocks.test');
    // Pasted from a chat, with words around the link.
    const pasted = parseShared(`Call with Florida team: Tue Dec 8, 8:00 PM New York time. Open to see it in your time zone: ${url} thanks!`)!;
    expect(pasted.start).toBe(m.start);
    expect(pasted.zone).toBe(m.zone);
    // Shared to the installed app from another app's Share menu: the link arrives in the page address.
    const shared = new URL(`https://two-clocks.test/?url=${encodeURIComponent(url)}`).searchParams.get('url')!;
    expect(parseShared(shared)?.title).toBe(m.title);
  });

  it('ignores broken links', () => {
    expect(parseShared('#m=not-valid')).toBeNull();
    expect(parseShared('#nothing')).toBeNull();
  });
});
