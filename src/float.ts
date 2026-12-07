import { DateTime } from 'luxon';
import { canonicalZone, setPlaceNames, zoneById } from './zones.js';
import { hourCost } from './plan.js';
import { faceSvg, setHands } from './mark.js';
import { chimeKey, chimesDue, clockText, newTimer, nextUp, pauseTimer, remaining, resetTimer, running, startTimer, type Timer } from './alarm.js';
import { SOUNDS, soundPlayer, type SoundName } from './sound.js';
import { loadMeetings, loadPlaceNames, loadPrefs, loadShared } from './store.js';
import { applyTheme, watchTheme } from './theme.js';

// The floating clock: a small window that stays on top of other windows on a computer.
// It shows your two places, the next meeting, a timer with an alarm, and an optional chime before meetings.

const SETTINGS_KEY = 'two-clocks.float.v1';
const CHIMED_KEY = 'two-clocks.chimed.v1';
const PRESETS = [5, 15, 25, 60];
const LEADS = [0, 5, 10, 15];

interface Settings { sound: SoundName; lead: number; minutes: number }

function readJson<T>(key: string, fallback: T): T {
  try { const raw = localStorage.getItem(key); return raw ? { ...fallback, ...JSON.parse(raw) } as T : fallback; } catch { return fallback; }
}
function writeJson(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* the window still works for this visit */ }
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export const FLOAT_SIZE = { width: 320, height: 470 };

/** Build the floating clock inside `win` (a Picture-in-Picture window or a small popup). */
export function mountFloat(win: Window) {
  const doc = win.document;
  doc.title = 'Two Clocks';
  doc.body.classList.add('fl-body');
  const settings = readJson<Settings>(SETTINGS_KEY, { sound: 'chime', lead: 5, minutes: 25 });
  if (!SOUNDS.some((s) => s.id === settings.sound)) settings.sound = 'chime';
  const save = () => writeJson(SETTINGS_KEY, settings);
  const sound = soundPlayer(win);
  const chimed = new Set<string>(readJson<{ ids: string[] }>(CHIMED_KEY, { ids: [] }).ids);
  let timer: Timer = newTimer(settings.minutes);

  doc.body.innerHTML = `
  <main class="fl">
    <div class="fl-clocks">
      ${[0, 1].map((i) => `<div class="fl-c" id="c${i}">${faceSvg(i)}<b class="fl-city"></b><span class="fl-t"></span><small class="fl-d"></small></div>`).join('')}
    </div>
    <p class="fl-next" id="next"></p>
    <section class="fl-timer" aria-label="Timer">
      <div class="fl-ring" id="ring" role="alert" hidden><span id="ringText">Time's up</span><button id="stop">Stop</button></div>
      <div class="fl-time" id="time" aria-live="off"></div>
      <div class="fl-bar"><i id="bar"></i></div>
      <div class="fl-presets">
        ${PRESETS.map((m) => `<button data-min="${m}">${m < 60 ? `${m} min` : '1 hr'}</button>`).join('')}
        <label class="fl-own"><input id="own" type="number" min="1" max="1440" inputmode="numeric" placeholder="min" aria-label="Your own number of minutes"></label>
      </div>
      <div class="fl-btns"><button class="fl-go" id="go">Start</button><button id="reset">Reset</button></div>
    </section>
    <details class="fl-set">
      <summary>Sound and reminders</summary>
      <label><span>Alarm sound</span><select id="sound">${SOUNDS.map((s) => `<option value="${s.id}">${s.name}</option>`).join('')}</select><button id="test" aria-label="Play the sound">▶</button></label>
      <label><span>Chime before meetings</span><select id="lead">${LEADS.map((l) => `<option value="${l}">${l ? `${l} min before` : 'Off'}</option>`).join('')}</select></label>
      <p class="fl-note">Sounds play while this window or Two Clocks is open.</p>
    </details>
  </main>`;

  const $ = <T extends HTMLElement = HTMLElement>(id: string) => doc.getElementById(id) as T;
  $<HTMLSelectElement>('sound').value = settings.sound;
  $<HTMLSelectElement>('lead').value = String(settings.lead);

  // ---- clocks and next meeting, refreshed every second ----
  const drawClocks = () => {
    setPlaceNames(loadPlaceNames());
    const prefs = loadPrefs({ from: 'Europe/London', to: canonicalZone(Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'), recent: [] });
    const now = DateTime.now();
    const zones = [canonicalZone(prefs.from), canonicalZone(prefs.to)];
    const baseDay = DateTime.fromISO(now.setZone(zones[0]).toISODate()!);
    zones.forEach((zone, i) => {
      const t = now.setZone(zone);
      const box = $(`c${i}`);
      setHands(box, i, t);
      box.classList.toggle('night', hourCost(t.hour + t.minute / 60) >= 6);
      box.querySelector('.fl-city')!.textContent = zoneById(zone).city;
      box.querySelector('.fl-t')!.textContent = t.toFormat('h:mm a');
      const diff = Math.round(DateTime.fromISO(t.toISODate()!).diff(baseDay, 'days').days);
      box.querySelector('.fl-d')!.textContent = t.toFormat('ccc') + (i && diff ? (diff > 0 ? ' · next day' : ' · day before') : '');
    });
    const up = nextUp([...loadMeetings(), ...loadShared()], now);
    $('next').innerHTML = up ? `<span>${esc(up.when)}</span><b>${esc(up.meeting.title)}</b>` : '<span>No meetings coming up</span>';
  };

  // ---- timer ----
  const drawTimer = () => {
    const left = remaining(timer, Date.now());
    $('time').textContent = clockText(left);
    $('bar').style.width = `${timer.total ? (100 * left) / timer.total : 0}%`;
    $('go').textContent = running(timer) ? 'Pause' : left < timer.total && left > 0 ? 'Resume' : 'Start';
    doc.querySelectorAll<HTMLButtonElement>('[data-min]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.min) * 60_000 === timer.total)));
    if (running(timer) && left === 0) {
      timer = resetTimer(timer);
      ring(`Time's up · ${clockText(timer.total)} timer`, 60);
      drawTimer();
    }
  };
  const ring = (text: string, seconds: number) => {
    // Show the alert first, then fill it, so screen readers announce the words aloud.
    $('ring').hidden = false;
    $('ringText').textContent = '';
    win.requestAnimationFrame(() => { $('ringText').textContent = text; });
    doc.title = '⏰ ' + text;
    sound.ring(settings.sound, seconds);
    win.focus();
  };
  const quiet = () => { sound.stop(); $('ring').hidden = true; doc.title = 'Two Clocks'; };
  const setLength = (min: number) => {
    if (!(min > 0)) return;
    settings.minutes = min; save();
    timer = newTimer(min);
    drawTimer();
  };

  doc.querySelectorAll<HTMLButtonElement>('[data-min]').forEach((b) => (b.onclick = () => { $<HTMLInputElement>('own').value = ''; setLength(Number(b.dataset.min)); }));
  $<HTMLInputElement>('own').onchange = (e) => setLength(Number((e.target as HTMLInputElement).value));
  $('go').onclick = () => {
    sound.unlock();
    timer = running(timer) ? pauseTimer(timer, Date.now()) : startTimer(timer, Date.now());
    drawTimer();
  };
  $('reset').onclick = () => { timer = resetTimer(timer); quiet(); drawTimer(); };
  $('stop').onclick = quiet;
  $<HTMLSelectElement>('sound').onchange = (e) => { settings.sound = (e.target as HTMLSelectElement).value as SoundName; save(); sound.play(settings.sound); };
  $('test').onclick = () => sound.play(settings.sound);
  $<HTMLSelectElement>('lead').onchange = (e) => { settings.lead = Number((e.target as HTMLSelectElement).value); save(); sound.unlock(); };
  // Any click lets the browser play the meeting chime later.
  doc.addEventListener('pointerdown', () => sound.unlock(), { once: true });

  // ---- chime before meetings ----
  const checkChimes = () => {
    const due = chimesDue([...loadMeetings(), ...loadShared()], settings.lead, chimed);
    if (!due.length) return;
    due.forEach((m) => chimed.add(chimeKey(m)));
    writeJson(CHIMED_KEY, { ids: [...chimed].slice(-60) });
    const m = due[0];
    const mins = Math.max(1, Math.round(DateTime.fromISO(m.start).diff(DateTime.now(), 'minutes').minutes));
    ring(`${m.kind === 'deadline' ? 'Due' : 'Starts'} in ${mins} min · ${m.title}`, 6);
  };

  const tick = () => { drawClocks(); drawTimer(); checkChimes(); };
  tick();
  win.setInterval(tick, 1000);
  // Keep the window's own key presses: space starts or pauses the timer.
  doc.addEventListener('keydown', (e) => {
    const tag = (e.target as Element | null)?.tagName ?? '';
    if (e.key === ' ' && !['INPUT', 'SELECT', 'BUTTON', 'TEXTAREA', 'SUMMARY'].includes(tag)) {
      e.preventDefault(); $('go').click();
    }
    if (e.key === 'Escape') quiet();
  });
}

type PipApi = { requestWindow(o: { width: number; height: number }): Promise<Window>; window: Window | null };

/** Open the floating clock: always on top where the browser allows it, otherwise a small window. */
export async function openFloat(): Promise<'top' | 'window' | 'blocked'> {
  const pip = (window as unknown as { documentPictureInPicture?: PipApi }).documentPictureInPicture;
  if (pip) {
    if (pip.window) { pip.window.focus(); return 'top'; }
    try {
      const win = await pip.requestWindow(FLOAT_SIZE);
      // Bring the page's styles and fonts into the new window.
      for (const sheet of Array.from(document.styleSheets)) {
        try {
          const style = win.document.createElement('style');
          style.textContent = Array.from(sheet.cssRules).map((r) => r.cssText).join('\n');
          win.document.head.appendChild(style);
        } catch {
          if (sheet.href) {
            const link = win.document.createElement('link');
            link.rel = 'stylesheet';
            link.href = sheet.href;
            win.document.head.appendChild(link);
          }
        }
      }
      applyTheme(win.document);
      watchTheme(win);
      mountFloat(win);
      return 'top';
    } catch { /* fall through to a normal small window */ }
  }
  const w = window.open('/float.html', 'two-clocks-float', `popup,width=${FLOAT_SIZE.width},height=${FLOAT_SIZE.height + 30}`);
  return w ? 'window' : 'blocked';
}
