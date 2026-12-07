import { describe, expect, it } from 'vitest';
import { MAIL_OPTIONS, isMailWay, mailText, mailUrl, orderedOptions } from '../src/mail';

const subject = 'Launch call & review';
const body = 'Launch call · 45 min\n- London: Tue Dec 8, 2:00 PM\nhttps://two-clocks-gamma.vercel.app/#m=abc_-';

describe('email it', () => {
  it('fills in the subject and body for each mail service, with no recipient', () => {
    const read = (url: string, key: string) => new URL(url).searchParams.get(key);
    expect(mailUrl('app', subject, body)).toMatch(/^mailto:\?subject=/);
    expect(decodeURIComponent(mailUrl('app', subject, body).split('body=')[1])).toBe(body);
    const g = mailUrl('gmail', subject, body);
    expect(new URL(g).host).toBe('mail.google.com');
    expect(read(g, 'view')).toBe('cm');
    expect(read(g, 'su')).toBe(subject);
    expect(read(g, 'body')).toBe(body);
    for (const [way, host] of [['outlook', 'outlook.live.com'], ['office', 'outlook.office.com'], ['yahoo', 'compose.mail.yahoo.com']] as const) {
      const u = mailUrl(way, subject, body);
      expect(new URL(u).host).toBe(host);
      expect(read(u, 'subject')).toBe(subject);
      expect(read(u, 'body')).toBe(body);
      expect(read(u, 'to')).toBeNull();
    }
  });

  it('puts the last pick first and keeps every option', () => {
    expect(orderedOptions(null)).toEqual(MAIL_OPTIONS);
    const list = orderedOptions('yahoo');
    expect(list[0].way).toBe('yahoo');
    expect(list.map((o) => o.way).sort()).toEqual(MAIL_OPTIONS.map((o) => o.way).sort());
  });

  it('only accepts known ways from storage, and copies the whole email', () => {
    expect(isMailWay('gmail')).toBe(true);
    expect(isMailWay('javascript:alert(1)')).toBe(false);
    expect(isMailWay(null)).toBe(false);
    expect(mailText(subject, body)).toBe(`Subject: ${subject}\n\n${body}`);
  });
});
