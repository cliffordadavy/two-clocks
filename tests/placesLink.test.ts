import { describe, expect, it } from 'vitest';
import { searchPlaces } from '../src/cities';
import { parseShared } from '../src/calendar';
import { findPlace, parsePlacesLink, placesUrl } from '../src/placesLink';
import { runTool } from '../src/tools';

const find = (q: string) => findPlace(q, searchPlaces);

describe('places link', () => {
  it('reads both places, the date and the time', () => {
    expect(parsePlacesLink('?from=Hanoi&to=New+York&date=2026-12-09&time=09:30')).toEqual({ from: 'Hanoi', to: 'New York', date: '2026-12-09', time: '09:30' });
    expect(parsePlacesLink('?from=Hanoi&to=New%20York')).toEqual({ from: 'Hanoi', to: 'New York' });
  });

  it('takes one place, so the other stays as it was', () => {
    expect(parsePlacesLink('?to=Tokyo')).toEqual({ to: 'Tokyo' });
    expect(parsePlacesLink('?from=Lisbon')).toEqual({ from: 'Lisbon' });
  });

  it('keeps a comma as part of the name', () => {
    expect(parsePlacesLink('?from=Portland%2C+Maine&to=Hanoi%2C+Vietnam')).toMatchObject({ from: 'Portland, Maine', to: 'Hanoi, Vietnam' });
  });

  it('accepts a time without a leading zero', () => {
    expect(parsePlacesLink('?to=Tokyo&time=9:05')?.time).toBe('09:05');
  });

  it('leaves out a date or time that is not real, and says so', () => {
    expect(parsePlacesLink('?to=Tokyo&date=2026-02-30&time=25:00')).toEqual({ to: 'Tokyo', badWhen: true });
    expect(parsePlacesLink('?to=Tokyo&date=tomorrow')).toEqual({ to: 'Tokyo', badWhen: true });
  });

  it('ignores links that name no place: meetings and the Share menu', () => {
    expect(parsePlacesLink('')).toBeNull();
    expect(parsePlacesLink('?url=https%3A%2F%2Fexample.com&text=hi')).toBeNull();
    expect(parsePlacesLink('?from=&to=+')).toBeNull();
    expect(parsePlacesLink('?time=09:00')).toBeNull();
  });

  it('caps very long names', () => {
    expect(parsePlacesLink(`?to=${'a'.repeat(500)}`)?.to).toHaveLength(80);
  });

  it('makes a link that reads back the same', () => {
    const url = placesUrl('https://two-clocks-gamma.vercel.app/', { from: 'Portland, Maine', to: 'New York', date: '2026-12-09', time: '09:30' });
    expect(url).toBe('https://two-clocks-gamma.vercel.app/?from=Portland%2C+Maine&to=New+York&date=2026-12-09&time=09%3A30');
    expect(parsePlacesLink(new URL(url).search)).toEqual({ from: 'Portland, Maine', to: 'New York', date: '2026-12-09', time: '09:30' });
    expect(placesUrl('https://two-clocks-gamma.vercel.app', { to: 'Tokyo' })).toBe('https://two-clocks-gamma.vercel.app/?to=Tokyo');
  });

  it('does not get in the way of meeting links', () => {
    const hash = '#m=eyJ0IjoiQ2FsbCIsInMiOiIyMDI2LTEyLTA4VDE0OjAwOjAwLjAwMFoiLCJkIjo2MCwieiI6IkFzaWEvVG9reW8ifQ';
    expect(parseShared(hash)?.title).toBe('Call');
    expect(parsePlacesLink(hash)).toBeNull();
  });
});

describe('finding a place from a link', () => {
  it('keeps a city that is not its zone’s own city', () => {
    expect(find('Hanoi')).toMatchObject({ id: 'Asia/Ho_Chi_Minh', place: { city: 'Hanoi', country: 'Vietnam' } });
    expect(find('hanoi, vietnam')).toMatchObject({ id: 'Asia/Ho_Chi_Minh', place: { city: 'Hanoi' } });
    expect(find('Pittsburgh')).toMatchObject({ id: 'America/New_York', place: { city: 'Pittsburgh' } });
  });

  it('tells apart cities of the same name by state', () => {
    expect(find('Portland, Maine')).toMatchObject({ id: 'America/New_York', place: { city: 'Portland' } });
    expect(find('Portland, Oregon')).toMatchObject({ id: 'America/Los_Angeles', place: { city: 'Portland' } });
  });

  it('shows the zone’s own city when the link names it', () => {
    expect(find('Tokyo')).toEqual({ id: 'Asia/Tokyo', place: null });
    expect(find('new york')).toEqual({ id: 'America/New_York', place: null });
  });

  it('finds countries, zone ids, everyday zone names and older names', () => {
    expect(find('Vietnam')).toEqual({ id: 'Asia/Ho_Chi_Minh', place: undefined });
    expect(find('America/Chicago')?.id).toBe('America/Chicago');
    expect(find('Pacific time')?.id).toBe('America/Los_Angeles');
    expect(find('Saigon')?.id).toBe('Asia/Ho_Chi_Minh');
    expect(find('Bombay')?.id).toBe('Asia/Kolkata');
    expect(find('Kiev')?.id).toBe('Europe/Kyiv');
  });

  it('lands in the same time zone as the API', () => {
    for (const q of ['Hanoi', 'Pittsburgh', 'Portland, Maine', 'Vietnam', 'Bangalore', 'Pacific time', 'Da Lat', 'Krakow']) {
      const api = runTool('convert_time', { from: q, to: ['UTC'], date: '2026-12-08', time: '12:00' }).data as { places: { zone: string }[] };
      expect(find(q)?.id, q).toBe(api.places[0].zone);
    }
  });

  it('gives null for a place it can’t find', () => {
    expect(find('Qwzxplorvania')).toBeNull();
    expect(find('   ')).toBeNull();
  });
});
