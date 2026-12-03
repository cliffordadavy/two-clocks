import { describe, expect, it } from 'vitest';
import { DateTime } from 'luxon';
import { teamMessage } from '../src/team';

describe('team message', () => {
  it('lists each place with its time and flags awkward hours', () => {
    const m = { id: '1', title: 'Launch call', start: '2026-12-08T14:00:00Z', minutes: 45, zone: 'America/New_York' };
    const text = teamMessage(m, ['America/New_York', 'Europe/London', 'Asia/Ho_Chi_Minh'], 'https://x/#m=a', 'slack');
    expect(text).toBe([
      '*Launch call* · 45 min',
      '• New York: Tue Dec 8, 9:00 AM',
      '• London: Tue Dec 8, 2:00 PM',
      '• Ho Chi Minh: Tue Dec 8, 9:00 PM (late)',
      'See it in your own time and add it to your calendar: https://x/#m=a',
    ].join('\n'));
  });
  it('writes deadlines with the time left, in plain style', () => {
    const m = { id: '2', title: 'Proposal', start: '2026-12-05T17:00:00Z', minutes: 15, zone: 'UTC', kind: 'deadline' as const };
    const text = teamMessage(m, ['Asia/Tokyo'], 'L', 'plain', DateTime.fromISO('2026-12-03T17:00:00Z'));
    expect(text.split('\n')[0]).toBe('Deadline: Proposal · 2 days left');
    expect(text.split('\n')[1]).toBe('- Tokyo: Sun Dec 6, 2:00 AM (night)');
  });
});
