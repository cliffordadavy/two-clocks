// Light or dark appearance. "system" follows the device setting; the button at the top can pin light or dark.
// index.html and float.html set the theme in their <head> before the page draws, so it never flashes.
export type Theme = 'system' | 'light' | 'dark';
const KEY = 'two-clocks.theme';
const BAR = { light: '#F6F2EA', dark: '#10172A' };
export const THEME_NAME: Record<Theme, string> = { system: 'matches your device', light: 'light', dark: 'dark' };

export function getTheme(): Theme {
  try {
    const t = localStorage.getItem(KEY);
    return t === 'light' || t === 'dark' ? t : 'system';
  } catch { return 'system'; }
}

export const nextTheme = (t: Theme = getTheme()): Theme => (t === 'system' ? 'dark' : t === 'dark' ? 'light' : 'system');

/** Put the theme on a document: the main page, the floating window, or its always-on-top copy. */
export function applyTheme(doc: Document, t: Theme = getTheme()) {
  const root = doc.documentElement;
  if (t === 'system') delete root.dataset.theme; else root.dataset.theme = t;
  const win = doc.defaultView;
  const dark = t === 'dark' || (t === 'system' && !!win?.matchMedia('(prefers-color-scheme: dark)').matches);
  doc.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => (m.content = dark ? BAR.dark : BAR.light));
}

export function setTheme(t: Theme) {
  try { if (t === 'system') localStorage.removeItem(KEY); else localStorage.setItem(KEY, t); } catch { /* private mode: this visit only */ }
  applyTheme(document, t);
  const pip = (window as unknown as { documentPictureInPicture?: { window: Window | null } }).documentPictureInPicture?.window;
  if (pip) applyTheme(pip.document, t);
}

/** Keep a page in step when the device setting changes, or another Two Clocks window picks a theme. */
export function watchTheme(win: Window = window) {
  win.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme(win.document));
  win.addEventListener('storage', (e) => { if (e.key === KEY || e.key === null) applyTheme(win.document); });
}
