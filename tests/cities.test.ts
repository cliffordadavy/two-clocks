import { afterEach, describe, expect, it } from 'vitest';
import { parseShared, shareUrl, type Meeting } from '../src/calendar';
import { cityCount, searchPlaces } from '../src/cities';
import { chosenCoords, choosePlace, placeNames, setPlaceNames, zoneById, zoneLabel } from '../src/zones';

const first = (q: string) => searchPlaces(q)[0];

describe('world cities', () => {
  it('has thousands of cities beyond each zone’s own city', () => {
    expect(cityCount()).toBeGreaterThan(6500);
  });

  it('finds cities that are not a time zone’s own city', () => {
    expect(first('hanoi')).toMatchObject({ city: 'Hanoi', country: 'Vietnam', id: 'Asia/Ho_Chi_Minh' });
    expect(first('da lat')).toMatchObject({ city: 'Da Lat', country: 'Vietnam' });
    expect(first('dalat').city).toBe('Da Lat');
    expect(first('nha trang').city).toBe('Nha Trang');
    expect(first('pittsburgh')).toMatchObject({ city: 'Pittsburgh', id: 'America/New_York' });
    expect(first('krakow').id).toBe('Europe/Warsaw');
  });

  it('keeps the zone first when the city is the zone’s own', () => {
    expect(first('tokyo').id).toBe('Asia/Tokyo');
    expect(first('saigon').id).toBe('Asia/Ho_Chi_Minh');
    expect(first('kiev').id).toBe('Europe/Kyiv');
    expect(first('yangon').id).toBe('Asia/Yangon');
    expect(searchPlaces('yangon').filter((z) => z.id === 'Asia/Yangon')).toHaveLength(1);
  });

  it('tells apart cities of the same name by state', () => {
    const portlands = searchPlaces('portland').filter((z) => z.city === 'Portland' && z.country === 'United States');
    expect(portlands.map((z) => z.id)).toEqual(expect.arrayContaining(['America/Los_Angeles', 'America/New_York']));
    expect(portlands.every((z) => z.note)).toBe(true);
    expect(searchPlaces('portland maine')[0].id).toBe('America/New_York');
  });

  it('finds places by country and by other names', () => {
    expect(searchPlaces('vietnam').map((z) => z.city)).toEqual(expect.arrayContaining(['Hanoi', 'Da Nang']));
    expect(first('bangalore').city).toBe('Bengaluru');
    expect(first('bombay').city).toBe('Mumbai');
    expect(first('pristina').country).toBe('Kosovo');
  });
});

describe('a picked city', () => {
  afterEach(() => setPlaceNames({}));

  it('shows the city’s name and uses its map position, while the time zone stays the same', () => {
    const hanoi = first('hanoi');
    choosePlace(hanoi.id, hanoi.place!);
    const z = zoneById('Asia/Ho_Chi_Minh');
    expect(zoneLabel(z)).toBe('Hanoi, Vietnam');
    expect(z.id).toBe('Asia/Ho_Chi_Minh');
    expect(chosenCoords('Asia/Ho_Chi_Minh')?.[0]).toBeCloseTo(21, 0);
    expect(placeNames()['Asia/Ho_Chi_Minh'].city).toBe('Hanoi');
    choosePlace('Asia/Ho_Chi_Minh', null);
    expect(zoneLabel(zoneById('Asia/Ho_Chi_Minh'))).toBe('Ho Chi Minh, Vietnam');
  });

  it('travels in shared links', () => {
    const m: Meeting = { id: 'x', title: 'Site visit', start: '2026-12-09T01:00:00.000Z', minutes: 30, zone: 'Asia/Ho_Chi_Minh', place: 'Hanoi' };
    const back = parseShared(new URL(shareUrl(m, 'https://two-clocks.test')).hash)!;
    expect(back.place).toBe('Hanoi');
    expect(back.zone).toBe('Asia/Ho_Chi_Minh');
  });
});
