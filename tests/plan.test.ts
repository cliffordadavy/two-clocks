import { describe, expect, it } from 'vitest';
import { DateTime } from 'luxon';
import { fairRotation, findMeetingTimes, hourCost, resolvePlace, timeLeftText } from '../src/plan';

describe('places', () => {
  it('understands cities, countries, zone ids and everyday names', () => {
    expect(resolvePlace('tokyo')).toBe('Asia/Tokyo');
    expect(resolvePlace('Vietnam')).toBe('Asia/Ho_Chi_Minh');
    expect(resolvePlace('US/Pacific')).toBe('America/Los_Angeles');
    expect(resolvePlace('Eastern time')).toBe('America/New_York');
    expect(resolvePlace('zzzz')).toBeNull();
  });
});

describe('countdowns', () => {
  const now = DateTime.fromISO('2026-12-03T08:00:00Z');
  it('reads naturally', () => {
    expect(timeLeftText(now.plus({ days: 2, hours: 5, minutes: 10 }), now)).toBe('2 days 5 hours left');
    expect(timeLeftText(now.plus({ hours: 1, minutes: 1 }), now)).toBe('1 hour 1 minute left');
    expect(timeLeftText(now.plus({ seconds: 20 }), now)).toBe('Due now');
    expect(timeLeftText(now.minus({ hours: 3 }), now)).toBe('Passed 3 hours ago');
  });
});

describe('meeting times', () => {
  it('scores work hours as free and night as worst', () => {
    expect(hourCost(10)).toBe(0);
    expect(hourCost(18)).toBe(1);
    expect(hourCost(2)).toBe(6);
  });

  it('London and Paris get a time inside both work days', () => {
    const [best] = findMeetingTimes(['Europe/London', 'Europe/Paris'], '2026-12-08', 60);
    expect(best.worst).toBe(0);
  });
});

describe('fair rotation', () => {
  it('needs no rotation when one time suits everyone', () => {
    const r = fairRotation(['Europe/London', 'Europe/Paris'], '2026-12-07', 4);
    expect(r.easy).toBe(true);
    expect(new Set(r.weeks.map((w) => w.places[0].time)).size).toBe(1);
  });

  it('shares the awkward hours between Los Angeles and Kolkata, and keeps everyone out of the night', () => {
    const r = fairRotation(['America/Los_Angeles', 'Europe/Berlin', 'Asia/Kolkata'], '2026-12-07', 6);
    expect(r.weeks).toHaveLength(6);
    expect(r.load.every((l) => l.night === 0)).toBe(true);
    const la = r.weeks.map((w) => w.places[0].cost).reduce((a, b) => a + b, 0);
    const kol = r.weeks.map((w) => w.places[2].cost).reduce((a, b) => a + b, 0);
    expect(Math.abs(la - kol)).toBeLessThanOrEqual(3);
  });

  it('keeps the same weekday in the first place across a clock change', () => {
    const r = fairRotation(['America/New_York', 'Europe/London'], '2027-03-01', 4);
    expect(r.weeks.map((w) => w.places[0].date)).toEqual(['2027-03-01', '2027-03-08', '2027-03-15', '2027-03-22']);
  });
});

describe('weekends', () => {
  it('keeps a Monday meeting off anyone\'s Sunday when it can', () => {
    const r = fairRotation(['Europe/London', 'America/Los_Angeles', 'Asia/Kolkata'], '2026-12-07', 8, 60);
    for (const w of r.weeks) for (const p of w.places) expect(p.local.startsWith('Sun') || p.local.startsWith('Sat')).toBe(false);
  });
  it('prefers a weekday for everyone when finding a time', () => {
    const best = findMeetingTimes(['Asia/Ho_Chi_Minh', 'America/Los_Angeles'], '2026-12-07', 60, 3);
    for (const s of best) for (const p of s.places) expect(p.local.startsWith('Sun')).toBe(false);
  });
});
