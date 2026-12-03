import { describe, it, expect } from 'vitest';
import { DateTime } from 'luxon';
import { sunDay, daylight, moonAge, coordsOf } from '../src/sky';

const hm = (m: number | null) => (m == null ? null : `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`);

describe('sunDay', () => {
  it('Ho Chi Minh City in December', () => {
    const s = sunDay('Asia/Ho_Chi_Minh', '2026-12-08')!;
    expect(s.kind).toBe('normal');
    expect(Math.abs(s.rise! - (5 * 60 + 59))).toBeLessThanOrEqual(4);
    expect(Math.abs(s.set! - (17 * 60 + 30))).toBeLessThanOrEqual(4);
  });
  it('New York in summer, with daylight saving', () => {
    const s = sunDay('America/New_York', '2026-06-21')!;
    expect(hm(s.rise)).toMatch(/^5:2\d$/);
    expect(hm(s.set)).toMatch(/^20:3\d$/);
  });
  it('London in winter', () => {
    const s = sunDay('Europe/London', '2026-12-21')!;
    expect(hm(s.rise)).toMatch(/^8:0\d$/);
    expect(hm(s.set)).toMatch(/^15:5\d$/);
  });
  it('works through a link name', () => {
    expect(coordsOf('Asia/Saigon')).toEqual(coordsOf('Asia/Ho_Chi_Minh'));
  });
  it('polar night and polar day', () => {
    expect(sunDay('Antarctica/Troll', '2026-06-21')!.kind).toBe('polar-night');
    expect(sunDay('Antarctica/Troll', '2026-12-21')!.kind).toBe('polar-day');
  });
  it('unknown zone gives null', () => {
    expect(sunDay('Etc/UTC', '2026-12-08')).toBeNull();
  });
});

describe('daylight', () => {
  const s = { rise: 360, set: 1080, kind: 'normal' as const };
  it('is day at noon and night at midnight', () => {
    expect(daylight(s, 720)).toBe(1);
    expect(daylight(s, 0)).toBe(0);
  });
  it('is half at the horizon', () => {
    expect(daylight(s, 360)).toBeCloseTo(0.5, 1);
  });
});

describe('moonAge', () => {
  it('8 Dec 2026 is near new moon', () => {
    const a = moonAge(DateTime.fromISO('2026-12-08T12:00Z').toMillis());
    expect(Math.min(a, 29.53 - a)).toBeLessThan(2);
  });
});
