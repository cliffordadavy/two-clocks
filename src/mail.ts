// Ways to email a meeting. A web page can't open the system's own "choose a mail app" picker,
// so Two Clocks offers its own short list: the device's mail app, the big webmail sites, or a copy.

export type MailWay = 'app' | 'gmail' | 'outlook' | 'office' | 'yahoo' | 'copy';

export interface MailOption {
  way: MailWay;
  name: string;
  hint: string;
}

export const MAIL_OPTIONS: MailOption[] = [
  { way: 'app', name: 'Mail app on this device', hint: 'Apple Mail, Outlook, Gmail app or your default' },
  { way: 'gmail', name: 'Gmail', hint: 'Opens Gmail in your browser' },
  { way: 'outlook', name: 'Outlook.com', hint: 'Outlook, Hotmail or Live mail in your browser' },
  { way: 'office', name: 'Outlook for work or school', hint: 'Microsoft 365 mail in your browser' },
  { way: 'yahoo', name: 'Yahoo Mail', hint: 'Opens Yahoo Mail in your browser' },
  { way: 'copy', name: 'Copy the email', hint: 'Subject and message, to paste anywhere' },
];

export const isMailWay = (v: unknown): v is MailWay => MAIL_OPTIONS.some((o) => o.way === v);

const q = (params: Record<string, string>) =>
  Object.entries(params).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');

/** The address that opens a new email with the subject and body filled in. No recipient: the person picks it. */
export function mailUrl(way: Exclude<MailWay, 'copy'>, subject: string, body: string): string {
  switch (way) {
    case 'app': return `mailto:?${q({ subject, body })}`;
    case 'gmail': return `https://mail.google.com/mail/?${q({ view: 'cm', fs: '1', su: subject, body })}`;
    case 'outlook': return `https://outlook.live.com/mail/0/deeplink/compose?${q({ subject, body })}`;
    case 'office': return `https://outlook.office.com/mail/deeplink/compose?${q({ subject, body })}`;
    case 'yahoo': return `https://compose.mail.yahoo.com/?${q({ subject, body })}`;
  }
}

/** The whole email as text, for the copy option. */
export const mailText = (subject: string, body: string) => `Subject: ${subject}\n\n${body}`;

/** The last way picked on this device goes first, marked, so a repeat is one tap. */
export function orderedOptions(last: MailWay | null): MailOption[] {
  if (!last) return MAIL_OPTIONS;
  const first = MAIL_OPTIONS.find((o) => o.way === last);
  return first ? [first, ...MAIL_OPTIONS.filter((o) => o.way !== last)] : MAIL_OPTIONS;
}
