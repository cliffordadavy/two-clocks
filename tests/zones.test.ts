import { describe, expect, it } from 'vitest';
import { convert } from '../src/time';
import { ALL_ZONES, canonicalZone, searchZones, zoneById, zoneLabel } from '../src/zones';

describe('world places', () => {
  it('covers every country in the time zone database', () => {
    expect(ALL_ZONES.length).toBeGreaterThan(400);
    const countries = new Set(ALL_ZONES.map((z) => z.country).filter(Boolean));
    expect(countries.size).toBeGreaterThan(240);
  });

  it('names places by city and country', () => {
    expect(zoneLabel(zoneById('Asia/Ho_Chi_Minh'))).toBe('Ho Chi Minh, Vietnam');
    expect(zoneLabel(zoneById('America/New_York'))).toBe('New York, United States');
    expect(zoneLabel(zoneById('Europe/London'))).toBe('London, United Kingdom');
  });

  it('finds places by city, country or zone name', () => {
    expect(searchZones('tokyo')[0].id).toBe('Asia/Tokyo');
    expect(searchZones('vietnam').map((z) => z.id)).toContain('Asia/Ho_Chi_Minh');
    expect(searchZones('brazil').length).toBeGreaterThan(5);
    expect(searchZones('sao paulo')[0].id).toBe('America/Sao_Paulo');
    expect(searchZones('pacific').map((z) => z.id)).toContain('America/Los_Angeles');
    expect(searchZones('zzzz')).toEqual([]);
  });

  it('finds big cities that share a zone named after another city', () => {
    expect(searchZones('bangalore')[0].id).toBe('Asia/Kolkata');
    expect(searchZones('Bengaluru')[0].id).toBe('Asia/Kolkata');
    expect(searchZones('mumbai')[0].id).toBe('Asia/Kolkata');
    expect(searchZones('san francisco')[0].id).toBe('America/Los_Angeles');
    expect(searchZones('india')[0].id).toBe('Asia/Kolkata');
    expect(searchZones('indianapolis')[0].id).toBe('America/Indiana/Indianapolis');
  });

  it('maps old names devices report to current ones', () => {
    expect(canonicalZone('Asia/Saigon')).toBe('Asia/Ho_Chi_Minh');
    expect(canonicalZone('Asia/Calcutta')).toBe('Asia/Kolkata');
    expect(canonicalZone('US/Eastern')).toBe('America/New_York');
  });

  it('converts between two places outside the USA and Vietnam', () => {
    // London 9:00 AM on Mon Jun 15 2026 (summer time) is 6:00 PM in Tokyo.
    const c = convert('2026-06-15', '09:00', 'Europe/London', 'Asia/Tokyo')!;
    expect(c.to.toFormat('ccc HH:mm')).toBe('Mon 17:00');
    // Sydney 8:00 AM Tue Dec 8 2026 is 10:00 PM Monday in Paris.
    const d = convert('2026-12-08', '08:00', 'Australia/Sydney', 'Europe/Paris')!;
    expect(d.to.toFormat('ccc HH:mm')).toBe('Mon 22:00');
    expect(d.dayShift).toBe(-1);
  });
});
