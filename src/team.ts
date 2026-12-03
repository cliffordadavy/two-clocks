import { DateTime } from 'luxon';
import type { Meeting } from './calendar.js';
import { zoneById } from './zones.js';
import { hourCost, timeLeftText } from './plan.js';

export type MessageStyle = 'slack' | 'plain';

const label = (t: DateTime): string => {
  const c = hourCost(t.hour + t.minute / 60);
  if (c >= 6) return ' (night)';
  if (c > 0) return t.hour < 12 ? ' (early)' : ' (late)';
  return '';
};

/**
 * A message to paste into Slack, Teams or an email: the time in each team place, then the link.
 * Slack style uses *bold* and bullets; plain style works anywhere.
 */
export function teamMessage(m: Meeting, zones: string[], link: string, style: MessageStyle, now: DateTime = DateTime.now()): string {
  const start = DateTime.fromISO(m.start);
  const deadline = m.kind === 'deadline';
  const length = m.minutes < 60 ? `${m.minutes} min` : `${+(m.minutes / 60).toFixed(1)} hr`;
  const head = style === 'slack' ? `*${m.title}*` : m.title;
  const extra = deadline ? (start > now ? ` · ${timeLeftText(start, now)}` : '') : ` · ${length}`;
  const bullet = style === 'slack' ? '•' : '-';
  const lines = zones.map((z) => {
    const t = start.setZone(z);
    return `${bullet} ${zoneById(z).city}: ${t.toFormat('ccc LLL d, h:mm a')}${label(t)}`;
  });
  return [`${deadline ? 'Deadline: ' : ''}${head}${extra}`, ...lines, `See it in your own time and add it to your calendar: ${link}`].join('\n');
}
