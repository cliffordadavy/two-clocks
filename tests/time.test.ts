import { describe, expect, it } from 'vitest';
import { aheadText, convert, dayBar, shiftText } from '../src/time';

const VN = 'Asia/Ho_Chi_Minh';

describe('US to Vietnam conversion', () => {
  it('Eastern winter evening is next morning in Vietnam (12 hours ahead)', () => {
    const c = convert('2026-12-08', '20:00', 'America/New_York', VN)!;
    expect(c.to.toFormat('cccc LLL d h:mm a')).toBe('Wednesday Dec 9 8:00 AM');
    expect(c.dayShift).toBe(1);
    expect(c.hoursAhead).toBe(12);
    expect(c.part).toBe('Morning');
  });

  it('Eastern summer (daylight saving) is 11 hours behind Vietnam', () => {
    const c = convert('2026-07-01', '09:00', 'America/New_York', VN)!;
    expect(c.to.toFormat('ccc LLL d HH:mm')).toBe('Wed Jul 1 20:00');
    expect(c.hoursAhead).toBe(11);
    expect(c.dayShift).toBe(0);
  });

  it('handles the day the US clocks change (Nov 1 2026)', () => {
    expect(convert('2026-11-01', '00:30', 'America/New_York', VN)!.to.toFormat('LLL d HH:mm')).toBe('Nov 1 11:30');
    expect(convert('2026-11-01', '12:00', 'America/New_York', VN)!.to.toFormat('LLL d HH:mm')).toBe('Nov 2 00:00');
  });

  it('Pacific afternoon lands early next morning in Vietnam', () => {
    const c = convert('2026-12-16', '14:30', 'America/Los_Angeles', VN)!;
    expect(c.to.toFormat('ccc LLL d h:mm a')).toBe('Thu Dec 17 5:30 AM');
    expect(c.hoursAhead).toBe(15);
  });

  it('Arizona does not use daylight saving', () => {
    expect(convert('2026-07-01', '09:00', 'America/Phoenix', VN)!.hoursAhead).toBe(14);
    expect(convert('2026-12-01', '09:00', 'America/Phoenix', VN)!.hoursAhead).toBe(14);
  });

  it('Hawaii and Alaska', () => {
    expect(convert('2026-12-08', '08:00', 'Pacific/Honolulu', VN)!.to.toFormat('LLL d HH:mm')).toBe('Dec 9 01:00');
    expect(convert('2026-12-08', '08:00', 'America/Anchorage', VN)!.to.toFormat('LLL d HH:mm')).toBe('Dec 9 00:00');
  });

  it('reverse direction: Vietnam morning is the previous evening in the US', () => {
    const c = convert('2026-12-09', '08:00', VN, 'America/Chicago')!;
    expect(c.to.toFormat('ccc LLL d h:mm a')).toBe('Tue Dec 8 7:00 PM');
    expect(c.dayShift).toBe(-1);
    expect(aheadText(c.hoursAhead)).toBe('13 hours behind');
  });

  it('rejects empty input', () => {
    expect(convert('', '', 'America/New_York', VN)).toBeNull();
  });
});

describe('labels and day bars', () => {
  it('day shift words', () => {
    expect(shiftText(1)).toBe('Next day');
    expect(shiftText(0)).toBe('Same day');
    expect(shiftText(-1)).toBe('Previous day');
  });

  it('Vietnam bar puts 8:00 AM one third of the way through the day', () => {
    const c = convert('2026-12-08', '20:00', 'America/New_York', VN)!;
    const bar = dayBar(c.from, VN, VN);
    expect(bar.kinds).toHaveLength(24);
    expect(bar.marker).toBeCloseTo(8 / 24, 5);
    expect(bar.kinds[10]).toBe('work');
    expect(bar.kinds[2]).toBe('night');
    // Same Vietnam day, coloured by Eastern hours: VN 10am = ET 10pm (night)
    expect(dayBar(c.from, VN, 'America/New_York').kinds[10]).toBe('night');
  });
});
