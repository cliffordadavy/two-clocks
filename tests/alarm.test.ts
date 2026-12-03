import { describe, expect, it } from 'vitest';
import { DateTime } from 'luxon';
import { chimesDue, clockText, newTimer, nextUp, pauseTimer, remaining, resetTimer, startTimer } from '../src/alarm';
import { forward, handAngles } from '../src/mark';
import type { Meeting } from '../src/calendar';

const now = DateTime.fromISO('2026-12-03T08:00:00Z');
const meet = (id: string, at: string, minutes = 30, kind?: 'deadline'): Meeting => ({ id, title: id, start: at, minutes, zone: 'UTC', kind });

describe('timer', () => {
  it('counts down from when it starts and keeps the time when paused', () => {
    let t = newTimer(25);
    expect(clockText(remaining(t, 0))).toBe('25:00');
    t = startTimer(t, 1000);
    expect(clockText(remaining(t, 1000 + 61_000))).toBe('23:59');
    t = pauseTimer(t, 1000 + 61_000);
    expect(remaining(t, 9_999_999)).toBe(25 * 60_000 - 61_000);
    t = startTimer(t, 100_000);
    expect(remaining(t, 100_000 + 30_000)).toBe(25 * 60_000 - 91_000);
    expect(remaining(t, 99_999_999)).toBe(0);
    expect(remaining(resetTimer(t), 0)).toBe(25 * 60_000);
  });
  it('writes hours when the timer is long', () => {
    expect(clockText(65 * 60_000)).toBe('1:05:00');
    expect(clockText(4_100)).toBe('0:05');
  });
});

describe('next meeting', () => {
  it('picks the meeting happening now before the next one', () => {
    const list = [meet('later', '2026-12-03T10:00:00Z'), meet('now', '2026-12-03T07:45:00Z')];
    expect(nextUp(list, now)).toEqual({ meeting: list[1], when: 'Now · ends in 15 minutes' });
  });
  it('says when the next one starts, and when a deadline is due', () => {
    expect(nextUp([meet('a', '2026-12-03T10:30:00Z')], now)?.when).toBe('In 2 hours 30 minutes');
    expect(nextUp([meet('d', '2026-12-04T08:00:00Z', 15, 'deadline')], now)?.when).toBe('Due in 1 day');
    expect(nextUp([meet('old', '2026-12-02T08:00:00Z')], now)).toBeNull();
  });
});

describe('chime before meetings', () => {
  it('rings once inside the reminder window, not before and not after the start', () => {
    const list = [meet('soon', '2026-12-03T08:04:00Z'), meet('far', '2026-12-03T09:00:00Z'), meet('started', '2026-12-03T07:59:00Z')];
    const done = new Set<string>();
    expect(chimesDue(list, 5, done, now).map((m) => m.id)).toEqual(['soon']);
    done.add('soon@2026-12-03T08:04:00Z');
    expect(chimesDue(list, 5, done, now)).toEqual([]);
    expect(chimesDue(list, 0, new Set(), now)).toEqual([]);
  });
});

describe('clock hands', () => {
  it('points the hands at the time', () => {
    expect(handAngles(DateTime.fromObject({ hour: 15, minute: 30 }))).toEqual({ hour: 105, minute: 180, second: 0 });
  });
  it('only ever turns forward, even past twelve', () => {
    expect(forward(354, 0)).toBe(360);
    expect(forward(0, 90)).toBe(90);
    expect(forward(720, 6)).toBe(726);
  });
});
