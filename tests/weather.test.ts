import { describe, it, expect, vi, afterEach } from 'vitest';
import { DateTime } from 'luxon';
import { skyOf, labelOf, weatherAt } from '../src/weather';

describe('weather codes', () => {
  it('maps WMO codes', () => {
    expect(skyOf(0)).toBe('clear');
    expect(skyOf(2)).toBe('partly');
    expect(skyOf(61)).toBe('rain');
    expect(skyOf(73)).toBe('snow');
    expect(skyOf(95)).toBe('storm');
    expect(labelOf(0, true)).toBe('Sunny');
    expect(labelOf(0, false)).toBe('Clear');
    expect(labelOf(61, true)).toBe('Light rain');
  });
});

describe('weatherAt', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('reads the hour it was asked for', async () => {
    const when = DateTime.utc().plus({ days: 1 }).set({ hour: 9, minute: 30 });
    const day = when.toISODate()!;
    const time = Array.from({ length: 24 }, (_, h) => `${day}T${String(h).padStart(2, '0')}:00`);
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ hourly: { time, temperature_2m: time.map((_, h) => h + 0.4), weather_code: time.map((_, h) => (h === 9 ? 61 : 0)) } }) })));
    const w = await weatherAt('Europe/London', when, true);
    expect(w).toEqual({ temp: 9, sky: 'rain', label: 'Light rain' });
  });
  it('shows nothing too far ahead, and nothing when offline', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    expect(await weatherAt('Europe/Paris', DateTime.utc().plus({ days: 40 }), true)).toBeNull();
    expect(await weatherAt('Europe/Paris', DateTime.utc().plus({ days: 2 }), true)).toBeNull();
  });
});
