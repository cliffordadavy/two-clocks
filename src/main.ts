import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/instrument-serif/400.css';
import '@fontsource/instrument-serif/400-italic.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import './style.css';
import './float.css';
import { DateTime } from 'luxon';
import { DEFAULT_FROM, FALLBACK_TO, canonicalZone, choosePlace, placeNames, plainZoneById, searchZones, setPlaceNames, zoneById, zoneLabel, type Zone } from './zones';
import { aheadText, convert, dayBar, localMoment, shiftText, type HourKind } from './time';
import { DEADLINE_MINUTES, embedCode, embedUrl, googleCalendarUrl, icsFile, icsFileMany, icsFileName, parseShared, shareUrl, endOf, type Meeting } from './calendar';
import { fairRotation, timeLeftText, type Rotation } from './plan';
import { findPlace, parsePlacesLink } from './placesLink';
import { markSvg, startMark } from './mark';
import { THEME_NAME, getTheme, nextTheme, setTheme, watchTheme } from './theme';
import { teamMessage } from './team';
import { isMailWay, mailText, mailUrl, orderedOptions, type MailWay } from './mail';
import { openFloat } from './float';
import { loadMeetings, loadPlaceNames, loadPrefs, loadShared, saveMeetings, savePlaceNames, savePrefs, saveShared } from './store';
import { sunDay, daylight, type SunDay } from './sky';
import { weatherAt, type Weather } from './weather';
import { dialSvg, skyState, skySvg, weatherIconSvg, type SkyState } from './skyart';

// ---------- state ----------
setPlaceNames(loadPlaceNames());
const viewerZone = canonicalZone(Intl.DateTimeFormat().resolvedOptions().timeZone || FALLBACK_TO);
const prefs = loadPrefs({
  from: viewerZone,
  to: viewerZone === DEFAULT_FROM ? 'Europe/London' : DEFAULT_FROM,
  recent: [],
});
// Where you are right now: the place you set, or your device's own time zone.
const startHere = prefs.here ? canonicalZone(prefs.here) : viewerZone;
// The app opens from where you are, at the current time, compared with your last other place.
const savedTo = canonicalZone(prefs.to), savedFrom = canonicalZone(prefs.from);
const state = {
  here: startHere,
  /** true when the person picked where they are; false while it follows the device. */
  hereSet: !!prefs.here,
  from: startHere,
  to: savedTo !== startHere ? savedTo : savedFrom !== startHere ? savedFrom : startHere === DEFAULT_FROM ? 'Europe/London' : DEFAULT_FROM,
  recent: prefs.recent.map(canonicalZone),
  /** true while the time follows the clock; changing the date or time turns it off, the Now button turns it back on. */
  live: true,
  ...nowIn(startHere),
};
let meetings = loadMeetings();
let shared = loadShared();

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

function nowIn(zone: string) {
  const now = DateTime.now().setZone(zone);
  return { date: now.toISODate()!, time: now.toFormat('HH:mm') };
}

const fromZone = () => state.from;
/** Where the person is right now: appointments and previews are shown in this place's time. */
const hereZone = () => state.here;
const toZone = () => state.to;
const cityOf = (id: string) => zoneById(id).city;
/** The city a meeting was set for: Hanoi, when it was made for Hanoi in the Ho Chi Minh zone. */
const meetingCity = (m: Meeting) => m.place || cityOf(m.zone);
const meetingLabel = (m: Meeting) => (m.place ? zoneLabel({ ...plainZoneById(m.zone), city: m.place }) : zoneLabel(zoneById(m.zone)));

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

const fmtTime = (d: DateTime) => d.toFormat('h:mm a');
const zoneAbbr = (d: DateTime) => d.toFormat('ZZZZ');

function savePlaces() {
  savePrefs({ from: state.from, to: state.to, recent: state.recent, ...(state.hereSet ? { here: state.here } : {}) });
}

function remember(id: string) {
  state.recent = [id, ...state.recent.filter((x) => x !== id)].slice(0, 8);
}

// ---------- place picker (any city or country) ----------
// Shown before anything is typed, after the places used lately.
const STARTERS = ['America/New_York', 'America/Chicago', 'America/Los_Angeles', 'Europe/London', 'Europe/Paris', 'Asia/Dubai',
  'Asia/Kolkata', 'Asia/Ho_Chi_Minh', 'Asia/Singapore', 'Asia/Tokyo', 'Australia/Sydney'];

function picker(key: string, value: string, label: string, shown = label, aside = ''): string {
  return `<div class="zp">
    <div class="label"><span>${shown}</span>${aside}</div>
    <div class="zone"><input class="zp-in" id="zp-${key}" type="text" autocomplete="off" autocapitalize="off" spellcheck="false"
      role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="zpl-${key}" aria-label="${label}: city or country"
      value="${esc(zoneLabel(zoneById(value)))}" data-value="${esc(value)}"><span aria-hidden="true">⌕</span></div>
    <div class="zp-list" id="zpl-${key}" role="listbox" hidden></div>
  </div>`;
}

function optionHtml(z: Zone, i: number, on: boolean): string {
  const where = [z.country, z.note].filter(Boolean).join(' · ');
  const abbr = DateTime.now().setZone(z.id).toFormat('ZZZZ');
  return `<button type="button" role="option" aria-selected="${on}" class="zp-opt ${on ? 'on' : ''}" data-i="${i}">
    <span><b>${esc(z.city)}</b><small>${esc(where)}</small></span><em>${esc(abbr)}</em></button>`;
}

// The full list of world cities loads the first time someone opens a place box.
let searchPlaces: ((q: string, limit: number) => Zone[]) | null = null;
let citiesLoading: Promise<void> | null = null;
function loadCities(): Promise<void> {
  citiesLoading ??= import('./cities').then((m) => { searchPlaces = m.searchPlaces; }).catch(() => { citiesLoading = null; });
  return citiesLoading;
}

function bindPicker(key: string, onPick: (id: string) => void) {
  const inp = $<HTMLInputElement>(`zp-${key}`);
  const list = $(`zpl-${key}`);
  let items: Zone[] = [];
  let active = 0;
  const show = (q: string) => {
    if (!searchPlaces) loadCities().then(() => { if (!list.hidden && inp.value.trim() && searchPlaces) show(inp.value); });
    items = q.trim()
      ? (searchPlaces ?? searchZones)(q, 30)
      : [state.here, ...state.recent, ...STARTERS].filter((id, i, a) => a.indexOf(id) === i).slice(0, 12).map(zoneById);
    active = Math.min(active, Math.max(items.length - 1, 0));
    list.innerHTML = (q.trim() ? '' : `<p class="zp-hint">Type any city or country</p>`)
      + (items.map((z, i) => optionHtml(z, i, i === active)).join('') || `<p class="zp-hint">No place matches “${esc(q)}”</p>`);
    list.hidden = false;
    inp.setAttribute('aria-expanded', 'true');
  };
  const close = () => {
    list.hidden = true;
    inp.setAttribute('aria-expanded', 'false');
    inp.value = zoneLabel(zoneById(inp.dataset.value!));
  };
  const pick = (z: Zone) => {
    const id = z.id;
    // A city (Hanoi) stands in for its zone's name until another city in that zone is picked.
    choosePlace(id, z.place ?? null);
    savePlaceNames(placeNames());
    inp.dataset.value = id;
    remember(id);
    close();
    inp.blur();
    onPick(id);
  };
  inp.onfocus = () => { active = 0; inp.select(); show(''); void loadCities(); };
  inp.oninput = () => { active = 0; show(inp.value); };
  inp.onblur = close;
  inp.onkeydown = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      active = (active + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % Math.max(items.length, 1);
      show(inp.value === zoneLabel(zoneById(inp.dataset.value!)) ? '' : inp.value);
      list.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (items[active]) pick(items[active]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      inp.blur();
    }
  };
  // Keep focus in the box while tapping a choice, so the choice lands.
  list.onpointerdown = (e) => e.preventDefault();
  list.onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-i]');
    if (b && items[Number(b.dataset.i)]) pick(items[Number(b.dataset.i)]);
  };
}

/** Value currently chosen in a picker. */
const pickedZone = (key: string) => $<HTMLInputElement>(`zp-${key}`).dataset.value!;

// ---------- converter ----------
function chips(): string {
  const ids = state.recent.filter((id) => id !== state.from && id !== state.to).slice(0, 5);
  if (!ids.length) return '';
  return `<div class="chips" role="group" aria-label="Recent places">
    ${ids.map((id) => `<button class="chip" data-zone="${esc(id)}">${esc(cityOf(id))}</button>`).join('')}
  </div>`;
}

const PIN = '<svg class="here-pin" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-6.5-6.2-6.5-11.2a6.5 6.5 0 0 1 13 0C18.5 14.8 12 21 12 21z"/><circle cx="12" cy="9.8" r="2.3"/></svg>';

/** The line at the top of the converter that says where you are right now, and lets you change it. */
function hereLine(): string {
  const z = zoneById(state.here);
  return `<div class="here">
    ${PIN}<span class="here-k">You're in</span>
    <button type="button" class="here-place" id="hereBtn" aria-label="Where you are right now: ${esc(zoneLabel(z))}. Change it">${esc(z.city)}<span aria-hidden="true">▾</span></button>
    <span class="here-src">${state.hereSet ? 'set by you' : 'from your device'}</span>
  </div>`;
}

function renderInput() {
  const atHere = (id: string) => id === state.here;
  // The labels say plainly which box is where you are and which is the other place.
  const fromShown = atHere(state.from) ? `01 · ${PIN}Where you are` : '01 · From';
  const toShown = atHere(state.to) ? `02 · ${PIN}Where you are` : atHere(state.from) ? '02 · Other place' : '02 · To';
  const fromName = atHere(state.from) ? 'Where you are' : 'From';
  const toName = atHere(state.to) ? 'Where you are' : atHere(state.from) ? 'Other place' : 'To';
  $('inputCard').innerHTML = `
    ${hereLine()}
    ${picker('from', state.from, fromName, fromShown, '<span class="off" id="off-from"></span>')}
    ${chips()}
    <div class="to-label">${picker('to', state.to, toName, toShown, '<span class="off" id="off-to"></span>')}</div>
    <div class="row">
      <label class="field"><span>Date</span><input type="date" id="dateIn" value="${state.date}" required></label>
      <label class="field"><span>Time</span><input type="time" id="timeIn" value="${state.time}" required></label>
      <button type="button" class="nowbtn" id="nowBtn" aria-pressed="${state.live}" title="Use the current time">Now</button>
    </div>`;
  $('hereBtn').onclick = openHere;
  bindPicker('from', (id) => setPlaces(id, state.to));
  bindPicker('to', (id) => setPlaces(state.from, id));
  $('inputCard').querySelectorAll<HTMLButtonElement>('[data-zone]').forEach((b) => (b.onclick = () => { remember(b.dataset.zone!); setPlaces(b.dataset.zone!, state.to); }));
  $<HTMLInputElement>('dateIn').oninput = (e) => { state.date = (e.target as HTMLInputElement).value; setLive(false); renderOutput(); };
  $<HTMLInputElement>('timeIn').oninput = (e) => { state.time = (e.target as HTMLInputElement).value; setLive(false); renderOutput(); };
  $('nowBtn').onclick = () => { setLive(true); tickNow(true); };
}

function setLive(on: boolean) {
  state.live = on;
  document.getElementById('nowBtn')?.setAttribute('aria-pressed', String(on));
}

/** While Now is on, keep the date and time on the current minute in the From place. */
function tickNow(force = false) {
  if (!state.live) return;
  const n = nowIn(state.from);
  if (!force && n.date === state.date && n.time === state.time) return;
  Object.assign(state, n);
  const d = document.getElementById('dateIn') as HTMLInputElement | null, t = document.getElementById('timeIn') as HTMLInputElement | null;
  if (d) d.value = n.date;
  if (t) t.value = n.time;
  renderOutput();
}
window.setInterval(() => tickNow(), 10_000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) tickNow(); });

function setPlaces(from: string, to: string) {
  state.from = from;
  state.to = to;
  if (state.live) Object.assign(state, nowIn(from));
  refreshMark?.();
  savePlaces();
  renderInput();
  renderOutput();
}

/** Set where you are right now. The converter keeps starting from where you are. */
function setHere(id: string, chosen: boolean) {
  const old = state.here;
  state.here = id;
  state.hereSet = chosen;
  let from = state.from, to = state.to;
  if (from === old) from = id;
  if (to === id && from === id) to = old !== id ? old : to;
  savePlaces();
  setPlaces(from, to);
  renderAppts();
  renderShared();
}

function openHere() {
  const device = plainZoneById(viewerZone);
  showSheet(`
    <div class="label">Where are you right now?</div>
    <p class="sheet-lead">Two Clocks starts from this place, and shows your appointments and the links people send you in its time. At first it uses your device's time zone, so change it if that's wrong or you're travelling.</p>
    <div class="field wide picker-field">${picker('here', state.here, 'Where you are right now')}</div>
    ${state.here !== viewerZone || state.hereSet ? `<button class="opt" id="hereDevice"><i class="j">${PIN}</i><div>Use my device's place<small>${esc(zoneLabel(device))}</small></div></button>` : ''}
    <button class="btn ghost back" id="hereDone">Done</button>`);
  bindPicker('here', (id) => { setHere(id, true); sheet.close(); toast(`Got it: you're in ${cityOf(id)}`); });
  document.getElementById('hereDevice')?.addEventListener('click', () => { choosePlace(viewerZone, null); savePlaceNames(placeNames()); setHere(viewerZone, false); sheet.close(); toast(`Using your device: ${device.city}`); });
  $('hereDone').onclick = () => sheet.close();
  // The panel puts the cursor in the box as it opens; refocus so the list of places shows and typing replaces the old one.
  setTimeout(() => { const i = $<HTMLInputElement>('zp-here'); i.blur(); i.focus(); }, 50);
}

function swap() {
  const c = convert(state.date, state.time, fromZone(), toZone());
  if (c) { state.date = c.to.toISODate()!; state.time = c.to.toFormat('HH:mm'); }
  setPlaces(state.to, state.from);
}

const kindName = { work: 'during work hours', edge: 'early or late in the day', night: 'at night' } as const;

/** A 24-hour bar. Screen readers hear one sentence instead, such as "9:00 PM in Tokyo, in the evening". */
function barHtml(kinds: HourKind[], marker: number, extra = '', said = ''): string {
  const cls = { work: 'w', edge: 'd', night: 'n' } as const;
  const kind = kinds[Math.min(kinds.length - 1, Math.max(0, Math.floor(marker * kinds.length)))];
  return `<div class="bar ${extra}" role="img" aria-label="${esc(said ? `${said}, ${kindName[kind]}` : kindName[kind])}">${kinds.map((k) => `<div class="${cls[k]}"></div>`).join('')}<i class="marker" style="left:${(marker * 100).toFixed(2)}%"></i></div>`;
}

const ticks = `<div class="tickrow" aria-hidden="true"><span>12a</span><span>6a</span><span>noon</span><span>6p</span><span>12a</span></div>`;

// ---------- the moving sky behind the app ----------
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
let skyKey = '';
let lastSky: SkyState | null = null;
function paintSky(st: SkyState) {
  lastSky = st;
  const host = document.getElementById('skybg');
  if (!host) return;
  const W = Math.max(320, Math.round(window.innerWidth)), H = Math.max(480, Math.round(window.innerHeight));
  const key = `${W}x${H}|${st.day.toFixed(2)}|${st.dusk.toFixed(2)}|${st.sunPath?.toFixed(2)}|${st.sky}`;
  if (key === skyKey) return;
  skyKey = key;
  const layer = document.createElement('div');
  layer.className = 'sky-layer';
  layer.innerHTML = skySvg(st, W, H);
  host.appendChild(layer);
  const old = [...host.children].slice(0, -1) as HTMLElement[];
  if (reduceMotion.matches || !old.length) { old.forEach((o) => o.remove()); layer.classList.add('in'); return; }
  requestAnimationFrame(() => requestAnimationFrame(() => layer.classList.add('in')));
  setTimeout(() => old.forEach((o) => o.remove()), 900);
}
let resizeTimer = 0;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(() => lastSky && paintSky(lastSky), 200);
});

const useFahrenheit = /-(US|LR|MM|BS|BZ|KY|PW|FM|MH)$/i.test(navigator.language || '');
const tempText = (c: number) => (useFahrenheit ? `${Math.round(c * 9 / 5 + 32)}°F` : `${c}°C`);
function sunText(sun: SunDay | null, to: DateTime): string {
  if (!sun) return '';
  if (sun.kind === 'polar-day') return `<span>Sun up all day</span>`;
  if (sun.kind === 'polar-night') return `<span>Sun stays down all day</span>`;
  const at = (m: number) => fmtTime(to.startOf('day').plus({ minutes: m }));
  // Small sun-on-the-horizon icons keep the line short enough for the weather on phones; the words stay for screen readers.
  const icon = (up: boolean) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 18h18M7 18a5 5 0 0 1 10 0" fill="none" stroke="#FFC75A" stroke-width="2" stroke-linecap="round"/><path d="${up ? 'M12 3v6M9 6l3-3 3 3' : 'M12 3v6M9 6l3 3 3-3'}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  return `<span title="Sunrise">${icon(true)}<span class="vh">Sunrise </span><b>${at(sun.rise!)}</b></span>` +
    `<span title="Sunset">${icon(false)}<span class="vh">Sunset </span><b>${at(sun.set!)}</b></span>`;
}
let weatherTicket = 0;

function renderOutput() {
  const c = convert(state.date, state.time, fromZone(), toZone());
  const result = $('result');
  if (!c) {
    result.innerHTML = `<div class="label">Pick a date and time</div><div class="big">--:--</div>`;
    $('track').innerHTML = '';
    $('view-zones').innerHTML = '';
    return;
  }
  const target = zoneById(toZone());
  const sun = sunDay(toZone(), c.to.toISODate()!);
  const minute = c.to.hour * 60 + c.to.minute;
  const isDay = daylight(sun, minute) > 0.5;
  const [hm, ap] = fmtTime(c.to).split(' ');
  // UTC offsets beside From and To follow the chosen date, so summer time shows correctly.
  const offText = (d: DateTime) => `UTC${d.offset === 0 ? '' : d.toFormat('ZZ').replace(/:00$/, '').replace('-', '−')}`;
  const offFrom = document.getElementById('off-from'), offTo = document.getElementById('off-to');
  if (offFrom) offFrom.textContent = offText(c.from);
  if (offTo) offTo.textContent = offText(c.to);
  const dayWords = c.dayShift === 0 ? 'the same day' : c.dayShift === 1 ? 'the next day' : c.dayShift === -1 ? 'the day before' : `${Math.abs(c.dayShift)} days ${c.dayShift > 0 ? 'later' : 'earlier'}`;
  result.innerHTML = `
    <div class="dial" id="dial">${dialSvg(sun, minute, null, c.to.toMillis())}</div>
    <div class="label">${state.live ? 'Right now ' : ''}${toZone() === hereZone() ? (state.live ? 'where you are, ' : 'Where you are, ') : (state.live ? 'in ' : 'In ')}${esc(target.city)}${target.country && target.country !== target.city ? ` · ${esc(target.country)}` : ''}</div>
    <div class="big">${hm}<small>${ap.toLowerCase()}</small></div>
    <div class="day">${c.to.toFormat('cccc, LLLL d')}</div>
    ${state.live
      ? `<div class="pair">${[[cityOf(fromZone()), c.from], [target.city, c.to]].map(([name, t]) =>
          `<div><span>${t === c.from ? (fromZone() === hereZone() ? 'You · ' : '') : (toZone() === hereZone() ? 'You · ' : '')}${esc(name as string)}</span><b>${fmtTime(t as DateTime)}</b><em>${(t as DateTime).toFormat('ccc d LLL')}</em></div>`).join('')}</div>`
      : `<p class="lede">When it's ${fmtTime(c.from)} in ${esc(cityOf(fromZone()))}${fromZone() === hereZone() ? ', where you are' : ''}, it's <b>${fmtTime(c.to)}</b> in ${esc(target.city)}, ${dayWords}.</p>`}
    <div class="badges">
      <span class="badge ${c.dayShift !== 0 ? 'warm' : ''}">${shiftText(c.dayShift)}</span>
      <span class="badge">${aheadText(c.hoursAhead)}</span>
      <span class="badge">${c.part}</span>
    </div>
    <div class="sunline">${sunText(sun, c.to)}<span class="wx" id="wx" hidden></span></div>`;
  paintSky(skyState(sun, minute, null));

  // Live weather for that hour, when the date is close enough for a forecast. Nothing shows if it can't be had.
  const ticket = ++weatherTicket;
  weatherAt(toZone(), c.to, isDay).then((w: Weather | null) => {
    if (ticket !== weatherTicket || !w) return;
    const el = document.getElementById('wx');
    if (el) {
      el.innerHTML = `${weatherIconSvg(w.sky, !isDay)}<b>${tempText(w.temp)}</b> ${esc(w.label)}`;
      el.title = 'Forecast from Open-Meteo';
      el.hidden = false;
    }
    const dial = document.getElementById('dial');
    if (dial) dial.innerHTML = dialSvg(sun, minute, w.sky, c.to.toMillis());
    paintSky(skyState(sun, minute, w.sky));
  });

  const own = dayBar(c.from, toZone(), toZone());
  $('track').innerHTML = `
    <div class="trackname"><span>${c.to.toFormat('cccc')} in ${esc(target.city)}</span><span>${fmtTime(c.to)} marked</span></div>
    ${barHtml(own.kinds, own.marker, '', `${c.to.toFormat('cccc')} ${fmtTime(c.to)} in ${target.city}`)}${ticks}`;

  const places = [toZone(), fromZone(), ...state.recent, ...STARTERS].filter((id, i, a) => a.indexOf(id) === i).slice(0, Math.max(5, 2 + state.recent.length)).slice(0, 7);
  const rows = places.map((id) => {
    const b = dayBar(c.from, toZone(), id);
    const t = c.from.setZone(id);
    return `<div class="gl"><span>${esc(cityOf(id))}${id === hereZone() ? ' (you)' : ''} · ${t.toFormat('ccc')} <b>${fmtTime(t)}</b></span>${barHtml(b.kinds, b.marker, id === toZone() ? 'home' : '', `${t.toFormat('cccc')} ${fmtTime(t)} in ${cityOf(id)}`)}</div>`;
  }).join('');
  $('view-zones').innerHTML = `
    <div class="ph"><h3>The same moment in your places</h3><span class="label">${c.from.toFormat('ccc LLL d · h:mm a')} ${esc(cityOf(fromZone()))}</span></div>
    <div class="grid24">${rows}
      <div class="gl"><span></span>${ticks.replace('tickrow', 'tickrow home-ticks')}</div>
      <div class="legend" aria-hidden="true"><span style="--c:var(--bar-w)">Work hours</span><span style="--c:var(--bar-d)">Early / evening</span><span style="--c:var(--bar-n)">Night</span><span style="--c:var(--amber-glow)">Chosen time</span></div>
    </div>`;
}

// ---------- appointments ----------
function apptRow(m: Meeting, kind: 'mine' | 'shared'): string {
  // Shown in this device's own time, with the meeting's place beside it when different.
  const me = DateTime.fromISO(m.start).setZone(hereZone());
  const src = DateTime.fromISO(m.start).setZone(m.zone);
  const srcText = canonicalZone(m.zone) === hereZone() ? '' : ` · ${fmtTime(src)}${src.day !== me.day ? ' ' + src.toFormat('ccc') : ''} ${esc(meetingCity(m))}`;
  const deadline = m.kind === 'deadline';
  const past = (deadline ? DateTime.fromISO(m.start) : endOf(m)) < DateTime.now();
  return `<button class="appt ${past ? 'past' : ''}" data-open="${esc(m.id)}" data-kind="${kind}">
    <div class="date"><span>${me.toFormat('ccc').toUpperCase()}</span><b>${me.day}</b><span>${me.toFormat('LLL').toUpperCase()}</span></div>
    <div class="appt-body"><h4>${deadline ? '<span class="due">Due</span>' : ''}${esc(m.title)}</h4><p><b>${fmtTime(me)} ${esc(cityOf(hereZone()))}</b>${srcText}</p>
    ${deadline && !past ? `<p class="left-line">${timeLeftText(DateTime.fromISO(m.start))}</p>` : ''}
    ${m.notes ? `<p class="note-line">${esc(m.notes)}</p>` : ''}</div></button>`;
}

function renderAppts() {
  const list = meetings.length
    ? meetings.map((m) => apptRow(m, 'mine')).join('')
    : `<p class="empty">No appointments yet. Convert a time, then tap “Make it an appointment”. Got a link from someone? Open it, or paste it under Shared.</p>`;
  $('view-appts').innerHTML = `
    <div class="ph"><h3>Your appointments</h3><div class="ph-actions"><button class="chip" id="rotBtn">↻ Repeating</button><button class="chip" id="newApptBtn2">＋ New</button></div></div>
    <div class="dappts">${list}</div>`;
  $('newApptBtn2').onclick = () => openForm();
  $('rotBtn').onclick = () => openRotation();
  bindRows($('view-appts'));
}

function renderShared() {
  const list = shared.length
    ? `<div class="dappts">${shared.map((m) => apptRow(m, 'shared')).join('')}</div>`
    : `<p class="empty">When someone sends you a Two Clocks link, open it or paste it here. The meeting shows up in your own time, ready to add to your appointments.</p>`;
  $('view-shared').innerHTML = `
    <div class="ph"><h3>Shared with you</h3><div class="ph-actions"><button class="chip" id="pasteBtn">＋ Paste a link</button></div></div>
    ${list}
    <div class="share-app">
      <div><h4>Share Two Clocks</h4><p>Send the app to anyone. It's free and needs no account.</p></div>
      <button class="chip on" id="shareAppBtn2">Share app</button>
    </div>
    <div class="share-app" id="installCard">
      <div><h4>Put it on your phone or computer</h4><p id="installHint">${installHint()}</p></div>
      <button class="chip" id="installBtn2" ${deferredInstall ? '' : 'hidden'}>Install</button>
    </div>
    <a class="share-app guide-card" href="/guide">
      <div><h4>How to use Two Clocks</h4><p>Every feature, step by step, with pictures.</p></div>
      <span class="chip">Open the guide</span>
    </a>`;
  $('pasteBtn').onclick = openPaste;
  $('shareAppBtn2').onclick = shareApp;
  $('installBtn2').onclick = install;
  if (isStandalone()) $('installCard').hidden = true;
  bindRows($('view-shared'));
}

function bindRows(root: HTMLElement) {
  root.querySelectorAll<HTMLButtonElement>('[data-open]').forEach((b) => {
    b.onclick = () => {
      const list = b.dataset.kind === 'shared' ? shared : meetings;
      const m = list.find((x) => x.id === b.dataset.open);
      if (m) openActions(m, b.dataset.kind as 'mine' | 'shared');
    };
  });
}

// ---------- sheets ----------
const sheet = $<HTMLDialogElement>('sheet');
sheet.addEventListener('click', (e) => { if (e.target === sheet) sheet.close(); });

function showSheet(html: string) {
  sheet.innerHTML = `<div class="grab" aria-hidden="true"></div>${html}`;
  // Name the panel for screen readers from its first heading or label.
  const name = sheet.querySelector('h2, h3, .label, legend')?.textContent?.trim();
  if (name) sheet.setAttribute('aria-label', name); else sheet.removeAttribute('aria-label');
  if (!sheet.open) sheet.showModal();
}

const LENGTHS = [15, 30, 45, 60, 90, 120, 180];
const lengthText = (min: number) => (min < 60 ? `${min} min` : `${min / 60} hour${min === 60 ? '' : 's'}`);

function openForm(existing?: Meeting, asDeadline = existing?.kind === 'deadline') {
  let deadline = asDeadline;
  const zone = existing ? existing.zone : fromZone();
  const start = existing ? DateTime.fromISO(existing.start).setZone(zone) : localMoment(state.date, state.time, zone);
  showSheet(`
    <form id="apptForm" method="dialog">
      <div class="label">${existing ? 'Edit' : 'New'}</div>
      <div class="seg" role="radiogroup" aria-label="Kind">
        <button type="button" role="radio" id="kMeet">Meeting</button><button type="button" role="radio" id="kDead">Deadline</button>
      </div>
      <label class="field wide"><span>What is it?</span><input id="fTitle" required maxlength="120" value="${esc(existing?.title ?? '')}"></label>
      <div class="row">
        <label class="field"><span id="fDateL">Date</span><input type="date" id="fDate" required value="${start.isValid ? start.toISODate() : ''}"></label>
        <label class="field"><span id="fTimeL">Time</span><input type="time" id="fTime" required value="${start.isValid ? start.toFormat('HH:mm') : ''}"></label>
      </div>
      <div class="field wide picker-field">${picker('f', canonicalZone(zone), 'Place of this time')}</div>
      <div class="row" id="fLenRow">
        <label class="field"><span>How long</span><select id="fLen">${LENGTHS.map((l) => `<option value="${l}" ${l === (existing?.minutes ?? 60) ? 'selected' : ''}>${lengthText(l)}</option>`).join('')}</select></label>
      </div>
      <label class="field wide"><span>Notes (optional)</span><textarea id="fNotes" rows="3" maxlength="1000" placeholder="Agenda, dial-in link, who is joining…">${esc(existing?.notes ?? '')}</textarea></label>
      <p class="preview" id="fPreview"></p>
      <div class="row">
        <button type="button" class="btn ghost" id="fCancel">Cancel</button>
        <button type="submit" class="btn">${existing ? 'Save changes' : 'Save'}</button>
      </div>
    </form>`);
  const setKind = (d: boolean) => {
    deadline = d;
    $('kMeet').setAttribute('aria-checked', String(!d));
    $('kDead').setAttribute('aria-checked', String(d));
    $('fLenRow').hidden = d;
    $('fDateL').textContent = d ? 'Due date' : 'Date';
    $('fTimeL').textContent = d ? 'Due time' : 'Time';
    $<HTMLInputElement>('fTitle').placeholder = d ? 'Proposal due' : 'Call with Florida team';
  };
  $('kMeet').onclick = () => setKind(false);
  $('kDead').onclick = () => setKind(true);
  setKind(deadline);
  const preview = () => {
    const z = pickedZone('f');
    const m = localMoment($<HTMLInputElement>('fDate').value, $<HTMLInputElement>('fTime').value, z);
    // Show the time where you are; if that is the same place, show it in your "To" place.
    const other = z !== hereZone() ? hereZone() : z !== toZone() ? toZone() : '';
    const lead = other === hereZone() ? `Your time (${cityOf(other)})` : `In ${cityOf(other)}`;
    $('fPreview').textContent = m.isValid && other ? `${lead}: ${m.setZone(other).toFormat('cccc, LLL d · h:mm a')}` : '';
  };
  ['fDate', 'fTime'].forEach((id) => $(id).addEventListener('input', preview));
  bindPicker('f', preview);
  preview();
  $('fCancel').onclick = () => sheet.close();
  $<HTMLFormElement>('apptForm').onsubmit = (e) => {
    e.preventDefault();
    const z = pickedZone('f');
    const s = localMoment($<HTMLInputElement>('fDate').value, $<HTMLInputElement>('fTime').value, z);
    if (!s.isValid) return toast('Please pick a date and time');
    const m: Meeting = {
      id: existing?.id ?? crypto.randomUUID(),
      title: $<HTMLInputElement>('fTitle').value.trim() || 'Meeting',
      start: s.toUTC().toISO()!,
      minutes: deadline ? DEADLINE_MINUTES : Number($<HTMLSelectElement>('fLen').value),
      zone: z,
      place: zoneById(z).place?.city,
      notes: $<HTMLTextAreaElement>('fNotes').value.trim() || undefined,
      kind: deadline ? 'deadline' : undefined,
    };
    meetings = [...meetings.filter((x) => x.id !== m.id), m].sort((a, b) => a.start.localeCompare(b.start));
    saveMeetings(meetings);
    renderAppts();
    openActions(m, 'mine');
  };
  setTimeout(() => $('fTitle').focus(), 50);
}

function timeLines(m: Meeting, other?: string): string {
  const start = DateTime.fromISO(m.start);
  // Your time first, then the meeting's place, then (for your own) the other place on the converter.
  const zones = [hereZone(), canonicalZone(m.zone), ...(other ? [other] : [])].filter((z, i, a) => a.indexOf(z) === i);
  return zones.map((z, i) => {
    const t = start.setZone(z);
    const name = z === hereZone() ? `your time (${cityOf(z)})` : z === canonicalZone(m.zone) ? meetingLabel(m) : zoneLabel(zoneById(z));
    return i === 0
      ? `<div class="when">${t.toFormat('ccc, LLL d · h:mm a')} <span>${esc(name)}</span></div>`
      : `<div class="when2">${t.toFormat('ccc, LLL d · h:mm a')} ${esc(name)} <span class="abbr">${zoneAbbr(t)}</span></div>`;
  }).join('') + (m.kind === 'deadline'
    ? `<div class="countdown" id="countdown" aria-live="off">${timeLeftText(start)}</div>`
    : `<div class="when2">${lengthText(m.minutes)}</div>`);
}

// A live countdown inside the open sheet, for deadlines.
let countdownTimer = 0;
function runCountdown(m: Meeting) {
  clearInterval(countdownTimer);
  if (m.kind !== 'deadline') return;
  countdownTimer = window.setInterval(() => {
    const el = document.getElementById('countdown');
    if (!el || !sheet.open) return clearInterval(countdownTimer);
    el.textContent = timeLeftText(DateTime.fromISO(m.start));
  }, 15_000);
}

/** The same meeting already in your own appointments (a saved copy has its own id). */
const inMine = (m: Meeting) => meetings.some((x) => x.id === m.id || (x.start === m.start && x.title === m.title && canonicalZone(x.zone) === canonicalZone(m.zone)));

/** The email for a meeting: the times in each place, the notes and the link. */
function mailParts(m: Meeting, link: string) {
  const zones = [canonicalZone(m.zone), hereZone(), toZone()].filter((z, i, a) => a.indexOf(z) === i);
  const body = teamMessage(m, zones, link, 'plain') + (m.notes ? `\n\nNotes:\n${m.notes}` : '');
  return { subject: m.title, body };
}

const MAIL_KEY = 'two-clocks.mail.v1';
const lastMail = (): MailWay | null => { try { const v = localStorage.getItem(MAIL_KEY); return isMailWay(v) ? v : null; } catch { return null; } };
const saveMail = (way: MailWay) => { try { localStorage.setItem(MAIL_KEY, way); } catch { /* storage blocked */ } };
const MAIL_ICON: Record<MailWay, [string, string]> = { app: ['m', '@'], gmail: ['g', 'G'], outlook: ['j', 'O'], office: ['j', 'O'], yahoo: ['e', 'Y'], copy: ['a', '⧉'] };

/** Pick how to send the email. The last pick on this device comes first. */
function openMail(m: Meeting, kind: 'mine' | 'shared') {
  const link = shareUrl(m, location.origin);
  const { subject, body } = mailParts(m, link);
  const last = lastMail();
  showSheet(`
    <div class="label">Email it</div>
    <p class="sheet-lead">Choose where to write it. The times in each place, the notes and the link are filled in, and you pick who it goes to.</p>
    <div id="mOpts">${orderedOptions(last).map((o) => {
      const [cls, mark] = MAIL_ICON[o.way];
      const tag = o.way === last ? ' <span class="mail-last">Last used</span>' : '';
      const inner = `<i class="${cls}">${mark}</i><div>${esc(o.name)}${tag}<small>${esc(o.hint)}</small></div>`;
      if (o.way === 'copy') return `<button class="opt" data-way="copy">${inner}</button>`;
      const web = o.way !== 'app';
      return `<a class="opt" data-way="${o.way}" href="${esc(mailUrl(o.way, subject, body))}"${web ? ' target="_blank" rel="noopener"' : ''}>${inner}</a>`;
    }).join('')}</div>
    <button class="btn ghost back" id="mBack">Back</button>`);
  $('mOpts').querySelectorAll<HTMLElement>('[data-way]').forEach((el) => el.addEventListener('click', async () => {
    const way = el.dataset.way as MailWay;
    saveMail(way);
    if (way !== 'copy') return;
    const text = mailText(subject, body);
    try { await navigator.clipboard.writeText(text); toast('Email copied. Paste it into any mail app'); } catch { prompt('Copy this', text); }
  }));
  $('mBack').onclick = () => openActions(m, kind);
}

function openActions(m: Meeting, kind: 'mine' | 'shared') {
  const link = shareUrl(m, location.origin);
  const saved = kind === 'shared' && inMine(m);
  showSheet(`
    <div class="label">${m.kind === 'deadline' ? 'Deadline · ' : ''}${esc(m.title)}</div>
    ${timeLines(m, kind === 'mine' ? toZone() : undefined)}
    ${m.notes ? `<div class="notes">${esc(m.notes)}</div>` : ''}
    ${kind === 'shared' ? `<button class="btn add-mine" id="aSave" ${saved ? 'disabled' : ''}>${saved ? '✓ In your appointments' : '＋ Add to my appointments'}</button>` : ''}
    <a class="opt" href="${esc(googleCalendarUrl(m, link))}" target="_blank" rel="noopener"><i class="g">G</i><div>Add to Google Calendar<small>Opens Google with everything filled in</small></div></a>
    <button class="opt" id="aIcs"><i class="a">↓</i><div>Download calendar file (.ics)<small>Apple Calendar, Outlook and others</small></div></button>
    <button class="opt" id="aShare"><i class="j">↗</i><div>Share link<small>Each person sees it in their own time zone${m.kind === 'deadline' ? ', with a countdown' : ''}</small></div></button>
    <button class="opt" id="aMail"><i class="m">@</i><div>Email it<small>Your mail app, Gmail, Outlook or Yahoo, with everything filled in</small></div></button>
    <button class="opt" id="aTeam"><i class="t">#</i><div>Share to Slack or Teams<small>Copies a message with the time in each of your team's places</small></div></button>
    <button class="opt" id="aEmbed"><i class="e">⧉</i><div>Put it on a website or Notion<small>Shows each visitor their own time</small></div></button>
    <div class="row small-actions">
      ${kind === 'mine'
        ? `<button class="btn ghost" id="aEdit">Edit</button><button class="btn ghost danger" id="aDel">Delete</button>`
        : `<button class="btn ghost danger" id="aDel">Remove from Shared</button>`}
    </div>`);
  $('aIcs').onclick = () => downloadIcs(m, link);
  $('aShare').onclick = () => shareMeeting(m, link);
  $('aEmbed').onclick = () => openEmbed(m, kind);
  $('aTeam').onclick = () => openTeam(m, kind);
  $('aMail').onclick = () => openMail(m, kind);
  runCountdown(m);
  $('aDel').onclick = () => {
    if (kind === 'mine') { meetings = meetings.filter((x) => x.id !== m.id); saveMeetings(meetings); renderAppts(); }
    else { shared = shared.filter((x) => x.id !== m.id); saveShared(shared); renderShared(); }
    sheet.close();
    toast(kind === 'mine' ? 'Appointment deleted' : 'Removed');
  };
  if (kind === 'mine') $('aEdit').onclick = () => openForm(m);
  else $('aSave').onclick = () => {
    if (inMine(m)) return;
    const copy = { ...m, id: crypto.randomUUID() };
    meetings = [...meetings, copy].sort((a, b) => a.start.localeCompare(b.start));
    saveMeetings(meetings);
    renderAppts();
    const b = $<HTMLButtonElement>('aSave');
    b.disabled = true;
    b.textContent = '✓ In your appointments';
    toast('Added to your appointments');
  };
}

function openEmbed(m: Meeting, kind: 'mine' | 'shared') {
  const code = embedCode(m, location.origin);
  const url = embedUrl(m, location.origin);
  showSheet(`
    <div class="label">Put it on a website or Notion</div>
    <p class="sheet-lead">Each visitor sees ${esc(m.title)} in their own time${m.kind === 'deadline' ? ', with a countdown' : ''}.</p>
    <iframe class="embed-preview" src="${esc(url)}" title="Preview" loading="lazy"></iframe>
    <label class="field wide"><span>Website code</span><textarea id="eCode" rows="3" readonly>${esc(code)}</textarea></label>
    <p class="hint">For Notion, add an Embed block and paste the link instead.</p>
    <div class="row">
      <button class="btn ghost" id="eLink">Copy link</button>
      <button class="btn" id="eCopy">Copy code</button>
    </div>
    <button class="btn ghost back" id="eBack">Back</button>`);
  const copy = async (text: string, done: string) => {
    try { await navigator.clipboard.writeText(text); toast(done); } catch { prompt('Copy this', text); }
  };
  $('eCopy').onclick = () => copy(code, 'Code copied');
  $('eLink').onclick = () => copy(url, 'Link copied');
  $('eBack').onclick = () => openActions(m, kind);
}

// ---------- share to Slack or Teams ----------
const TEAM_KEY = 'two-clocks.team.v1';
const loadTeam = (): string[] => {
  try { const v = JSON.parse(localStorage.getItem(TEAM_KEY) ?? '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, 8) : []; } catch { return []; }
};
const saveTeam = (ids: string[]) => { try { localStorage.setItem(TEAM_KEY, JSON.stringify(ids)); } catch { /* storage full or blocked */ } };

function openTeam(m: Meeting, kind: 'mine' | 'shared') {
  const link = shareUrl(m, location.origin);
  const saved = loadTeam();
  let chosen = saved.length ? [...saved] : [m.zone, fromZone(), toZone()].filter((z, i, a) => a.indexOf(z) === i);
  const options = () => [m.zone, ...chosen, ...saved, fromZone(), toZone(), ...state.recent].filter((z, i, a) => a.indexOf(z) === i).slice(0, 10);
  showSheet(`
    <div class="label">Share to Slack or Teams</div>
    <p class="sheet-lead">Pick your team's places. The message lists the time in each one, plus the link so everyone can open it in their own time.</p>
    <div class="team-chips" id="tChips"></div>
    <div id="tAddWrap">${picker('tAdd', m.zone, 'Add a place')}</div>
    <label class="field wide"><span>Message</span><textarea id="tText" rows="6" readonly></textarea></label>
    <div class="row">
      <button class="btn ghost" id="tPlain">Copy for Teams or email</button>
      <button class="btn" id="tSlack">Copy for Slack</button>
    </div>
    <button class="btn ghost back" id="tBack">Back</button>`);
  const draw = () => {
    $('tChips').innerHTML = options().map((z) => `<button type="button" class="chip" aria-pressed="${chosen.includes(z)}" data-z="${esc(z)}">${esc(zoneById(z).city)}</button>`).join('');
    $('tChips').querySelectorAll<HTMLButtonElement>('[data-z]').forEach((b) => (b.onclick = () => {
      const z = b.dataset.z!;
      chosen = chosen.includes(z) ? chosen.filter((x) => x !== z) : [...chosen, z];
      draw();
    }));
    const zones = options().filter((z) => chosen.includes(z));
    $<HTMLTextAreaElement>('tText').value = zones.length ? teamMessage(m, zones, link, 'plain') : 'Pick at least one place.';
  };
  bindPicker('tAdd', (id) => { if (!chosen.includes(id)) chosen = [...chosen, id]; draw(); });
  draw();
  const copy = async (style: 'slack' | 'plain') => {
    const zones = options().filter((z) => chosen.includes(z));
    if (!zones.length) return toast('Pick at least one place');
    saveTeam(zones);
    const text = teamMessage(m, zones, link, style);
    try { await navigator.clipboard.writeText(text); toast(style === 'slack' ? 'Copied. Paste it into Slack' : 'Copied. Paste it into Teams or an email'); } catch { prompt('Copy this', text); }
  };
  $('tSlack').onclick = () => copy('slack');
  $('tPlain').onclick = () => copy('plain');
  $('tBack').onclick = () => openActions(m, kind);
}

// ---------- repeating meeting, with the awkward hours shared out ----------
const comfortName = { work: 'work hours', edge: 'early or late', night: 'night' } as const;
const rot = { places: [] as string[], title: '', date: '', minutes: 60, weeks: 8 };

function openRotation() {
  if (!rot.places.length) rot.places = [fromZone(), toZone()].filter((z, i, a) => a.indexOf(z) === i);
  if (rot.places.length < 2) rot.places.push(rot.places[0] === 'Europe/London' ? 'Asia/Tokyo' : 'Europe/London');
  if (!rot.date) rot.date = DateTime.now().setZone(rot.places[0]).plus({ days: 1 }).toISODate()!;
  showSheet(`
    <form id="rotForm">
      <div class="label">Repeating meeting</div>
      <p class="sheet-lead">Two Clocks picks a time each week that keeps everyone out of their night and weekend where it can, and spreads the early and late calls so they don't always land on the same people.</p>
      <label class="field wide"><span>What is it?</span><input id="rTitle" maxlength="120" placeholder="Weekly team call" value="${esc(rot.title)}"></label>
      <div id="rPlaces"></div>
      <button type="button" class="chip add" id="rAdd">＋ Add a place</button>
      <div class="row">
        <label class="field"><span>First week</span><input type="date" id="rDate" required value="${rot.date}"></label>
        <label class="field"><span>How long</span><select id="rLen">${LENGTHS.slice(0, 5).map((l) => `<option value="${l}" ${l === rot.minutes ? 'selected' : ''}>${lengthText(l)}</option>`).join('')}</select></label>
        <label class="field"><span>Weeks</span><select id="rWeeks">${[4, 8, 12].map((w) => `<option ${w === rot.weeks ? 'selected' : ''}>${w}</option>`).join('')}</select></label>
      </div>
      <div class="row">
        <button type="button" class="btn ghost" id="rCancel">Cancel</button>
        <button type="submit" class="btn">Plan the weeks</button>
      </div>
    </form>`);
  const readForm = () => {
    rot.title = $<HTMLInputElement>('rTitle').value.trim();
    rot.date = $<HTMLInputElement>('rDate').value;
    rot.minutes = Number($<HTMLSelectElement>('rLen').value);
    rot.weeks = Number($<HTMLSelectElement>('rWeeks').value);
  };
  const drawPlaces = () => {
    $('rPlaces').innerHTML = rot.places.map((z, i) => `<div class="rp">${picker(`r${i}`, z, i === 0 ? 'First place (sets the day)' : `Place ${i + 1}`)}${rot.places.length > 2 ? `<button type="button" class="iconbtn rm" data-rm="${i}" aria-label="Remove place ${i + 1}">✕</button>` : ''}</div>`).join('');
    rot.places.forEach((_, i) => bindPicker(`r${i}`, (id) => { rot.places[i] = id; }));
    $('rPlaces').querySelectorAll<HTMLButtonElement>('[data-rm]').forEach((b) => (b.onclick = () => { rot.places.splice(Number(b.dataset.rm), 1); drawPlaces(); }));
    $('rAdd').hidden = rot.places.length >= 5;
  };
  drawPlaces();
  $('rAdd').onclick = () => {
    const next = [...state.recent, ...STARTERS].find((z) => !rot.places.includes(z)) ?? 'UTC';
    rot.places.push(next);
    drawPlaces();
  };
  $('rCancel').onclick = () => sheet.close();
  $<HTMLFormElement>('rotForm').onsubmit = (e) => {
    e.preventDefault();
    readForm();
    const places = rot.places.filter((z, i, a) => a.indexOf(z) === i);
    if (places.length < 2) return toast('Pick at least two different places');
    showRotation(fairRotation(places, rot.date, rot.weeks, rot.minutes));
  };
}

function rotationMeetings(r: Rotation): Meeting[] {
  const zone = r.weeks[0]?.places[0].zone ?? fromZone();
  return r.weeks.map((w) => ({
    id: crypto.randomUUID(),
    title: `${rot.title || 'Weekly meeting'} (week ${w.week})`,
    start: w.start,
    minutes: rot.minutes,
    zone,
  }));
}

function showRotation(r: Rotation) {
  const summary = r.easy
    ? 'One time sits inside everyone\'s work hours, so it stays the same every week.'
    : `Out-of-hours meetings: ${r.load.map((l) => `<b>${esc(cityOf(l.zone))} ${l.outside}</b>`).join(' · ')} of ${r.weeks.length}${r.load.some((l) => l.night) ? '' : '. Nobody meets at night.'}`;
  const weeks = r.weeks.map((w) => {
    const first = DateTime.fromISO(w.start).setZone(w.places[0].zone);
    return `<div class="rw"><div class="rw-h">Week ${w.week} · ${first.toFormat('ccc LLL d')}</div>
      ${w.places.map((p) => `<div class="rw-p"><i class="dot ${p.comfort}" title="${comfortName[p.comfort]}" aria-hidden="true"></i><span>${esc(cityOf(p.zone))}</span><b>${DateTime.fromISO(w.start).setZone(p.zone).toFormat('ccc h:mm a')}<span class="sr">, ${comfortName[p.comfort]}</span></b></div>`).join('')}
    </div>`;
  }).join('');
  showSheet(`
    <div class="label">${esc(rot.title || 'Weekly meeting')} · ${r.weeks.length} weeks</div>
    <p class="sheet-lead">${summary}</p>
    <div class="legend-row" aria-hidden="true"><span><i class="dot work"></i>Work hours</span><span><i class="dot edge"></i>Early or late</span><span><i class="dot night"></i>Night</span></div>
    <div class="rweeks">${weeks}</div>
    <button class="opt" id="rIcs"><i class="a">↓</i><div>Download all weeks (.ics)<small>One file for Apple Calendar, Outlook or Google</small></div></button>
    <div class="row small-actions">
      <button class="btn ghost" id="rEdit">Change</button>
      <button class="btn" id="rSave">Save all ${r.weeks.length} to my appointments</button>
    </div>`);
  const list = rotationMeetings(r);
  $('rEdit').onclick = () => openRotation();
  $('rIcs').onclick = () => {
    try {
      saveFile(icsFileMany(list.map((m) => ({ meeting: m, shareUrl: shareUrl(m, location.origin) }))), `${icsFileName({ ...list[0], title: rot.title || 'weekly meeting' })}`);
    } catch { toast('Could not make the calendar file'); }
  };
  $('rSave').onclick = () => {
    meetings = [...meetings, ...list].sort((a, b) => a.start.localeCompare(b.start));
    saveMeetings(meetings);
    renderAppts();
    sheet.close();
    go('appts');
    toast(`Saved ${list.length} meetings`);
  };
}

function saveFile(text: string, name: string) {
  const blob = new Blob([text], { type: 'text/calendar;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function downloadIcs(m: Meeting, link: string) {
  try {
    const blob = new Blob([icsFile(m, link)], { type: 'text/calendar;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = icsFileName(m);
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  } catch {
    toast('Could not make the calendar file');
  }
}

async function shareOrCopy(data: { title: string; text: string; url: string }, copied: string) {
  if (navigator.share) {
    try { await navigator.share(data); return; } catch (e) { if ((e as Error).name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(data.url); toast(copied); }
  catch { prompt('Copy this link', data.url); }
}

function shareMeeting(m: Meeting, link: string) {
  const src = DateTime.fromISO(m.start).setZone(m.zone);
  shareOrCopy({ title: m.title, text: `${m.title}: ${src.toFormat('ccc LLL d, h:mm a')} ${meetingCity(m)} time. Open to see it in your time zone:`, url: link }, 'Link copied');
}

function shareApp() {
  shareOrCopy({ title: 'Two Clocks', text: 'Convert any time between two places and share meetings:', url: location.origin }, 'App link copied');
}

// ---------- install (PWA) ----------
let deferredInstall: (Event & { prompt: () => Promise<void> }) | null = null;
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function installHint(): string {
  if (isStandalone()) return 'Installed.';
  if (isIOS()) return 'In Safari, tap the Share button, then “Add to Home Screen”.';
  if (deferredInstall) return 'Opens like an app, works offline.';
  return 'Use your browser menu and choose “Install app” or “Add to Home screen”.';
}
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstall = e as typeof deferredInstall;
  $('installBtn').hidden = false;
  renderShared();
  showInstallNote();
});
window.addEventListener('appinstalled', () => hideInstallNote());
async function install() {
  if (!deferredInstall) return toast(installHint());
  await deferredInstall.prompt();
  deferredInstall = null;
  $('installBtn').hidden = true;
  renderShared();
  showInstallNote();
}

// A small note on phones: iPhone has no install button, so it says where to tap.
const NOTE_KEY = 'two-clocks.installNote';
const SHARE_ICON = '<svg class="ios-share" viewBox="0 0 24 24" aria-label="Share"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M7 10H5.5v10.5h13V10H17"/></svg>';
function showInstallNote() {
  let off = false;
  try { off = localStorage.getItem(NOTE_KEY) === 'off'; } catch { /* storage blocked */ }
  const ios = isIOS();
  const note = $('installNote');
  note.hidden = off || isStandalone() || !(ios || deferredInstall);
  if (note.hidden) return;
  $('installNoteText').innerHTML = ios ? `Tap ${SHARE_ICON} Share, then “Add to Home Screen”.` : 'Opens like an app and works offline.';
  $('installNoteBtn').hidden = ios || !deferredInstall;
}
function hideInstallNote() {
  try { localStorage.setItem(NOTE_KEY, 'off'); } catch { /* storage blocked */ }
  $('installNote').hidden = true;
}

// ---------- misc ----------
let toastTimer = 0;
function toast(msg: string) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => t.classList.remove('show'), 2400);
}

function go(tab: string) {
  document.body.dataset.tab = tab;
  document.querySelectorAll<HTMLButtonElement>('[data-go]').forEach((b) => {
    b.classList.toggle('on', b.dataset.go === tab);
    if (b.dataset.go === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  window.scrollTo({ top: 0 });
}

/** Put a meeting someone sent into Shared, and open it in your own time. */
function importShared(m: Meeting) {
  if (!shared.some((x) => x.id === m.id)) {
    shared = [...shared, m].sort((a, b) => a.start.localeCompare(b.start));
    saveShared(shared);
  }
  renderShared();
  go('shared');
  openActions(m, 'shared');
}

function openFromLink() {
  const m = parseShared(location.hash);
  if (!m) return;
  history.replaceState(null, '', location.pathname);
  importShared(m);
}

/**
 * A link that fills in the two places, such as /?from=Hanoi&to=New+York&date=2026-12-09&time=09:30.
 * Each place is looked up like a place someone typed. A place that can't be found is left as it was.
 */
async function openPlacesLink() {
  const link = parsePlacesLink(location.search);
  if (!link) return;
  history.replaceState(null, '', location.pathname + location.hash);
  await loadCities();
  const search = searchPlaces ?? searchZones;
  const missed: string[] = [];
  const find = (q?: string) => {
    if (!q) return null;
    const p = findPlace(q, search);
    if (!p) { missed.push(q); return null; }
    if (p.place !== undefined) choosePlace(p.id, p.place);
    remember(p.id);
    return p.id;
  };
  const from = find(link.from) ?? state.from;
  const to = find(link.to) ?? state.to;
  savePlaceNames(placeNames());
  if (link.date || link.time) {
    const now = nowIn(from);
    Object.assign(state, { live: false, date: link.date ?? now.date, time: link.time ?? now.time });
  }
  setPlaces(from, to);
  if (missed.length) toast(`Couldn't find ${missed.map((q) => `“${q}”`).join(' or ')}. Type it in the box.`);
  else if (link.badWhen) toast("The link's date or time wasn't right, so it shows now");
}

/** A link shared to the installed app from another app's Share menu (Android and computers). */
function openFromShareTarget() {
  const q = new URLSearchParams(location.search);
  if (!q.has('url') && !q.has('text') && !q.has('title')) return;
  const all = ['url', 'text', 'title'].map((k) => q.get(k) ?? '').join(' ');
  history.replaceState(null, '', location.pathname + location.hash);
  const m = parseShared(all);
  if (m) importShared(m);
  else toast("That isn't a Two Clocks meeting link");
}

/** Paste a link from a chat or email; it shows up in your time, ready to add to your appointments. */
function openPaste() {
  showSheet(`
    <div class="label">Add a meeting from a link</div>
    <p class="sheet-lead">Got a Two Clocks link in a chat, text or email? Paste it here. You'll see the meeting in your own time, and can add it to your appointments or your calendar in one tap.</p>
    <label class="field wide"><span>Link or message</span><textarea id="pText" rows="3" placeholder="${esc(location.origin)}/#m=…"></textarea></label>
    <div class="row">
      <button class="btn ghost" id="pClip">Paste</button>
      <button class="btn" id="pGo">Show it</button>
    </div>`);
  const tryText = (text: string) => {
    const m = parseShared(text);
    if (m) importShared(m);
    else toast("That isn't a Two Clocks meeting link");
  };
  $('pGo').onclick = () => tryText($<HTMLTextAreaElement>('pText').value);
  $('pClip').onclick = async () => {
    try {
      const text = await navigator.clipboard.readText();
      $<HTMLTextAreaElement>('pText').value = text;
      tryText(text);
    } catch { toast('Paste the link into the box'); $('pText').focus(); }
  };
  setTimeout(() => $('pText').focus(), 50);
}

// ---------- start ----------
document.querySelector('.brand .mark')?.replaceWith(document.createRange().createContextualFragment(markSvg()));
const refreshMark = startMark(document.querySelector('.brand')!, () => [state.from, state.to]);
$('swapBtn').onclick = swap;
// Drawn icons, because the text symbols are too small and look different on every device.
const svg = (body: string) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const THEME_ICON = {
  system: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor" stroke="none"/>'),
  dark: svg('<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>'),
  light: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>'),
} as const;
const themeBtn = $<HTMLButtonElement>('themeBtn');
const showTheme = () => {
  const t = getTheme();
  themeBtn.innerHTML = THEME_ICON[t];
  themeBtn.setAttribute('aria-label', `Appearance: ${THEME_NAME[t]}. Change it`);
  themeBtn.title = `Appearance: ${THEME_NAME[t]}`;
};
themeBtn.onclick = () => { const t = nextTheme(); setTheme(t); showTheme(); toast(`Appearance: ${THEME_NAME[t]}`); };
showTheme();
watchTheme(window);
$('floatBtn').onclick = async () => {
  const how = await openFloat();
  if (how === 'window') toast('Opened in a small window. Chrome and Edge can keep it on top.');
  if (how === 'blocked') toast('Allow pop-ups for Two Clocks to open the floating clock');
};
$('newApptBtn').onclick = () => openForm();
$('shareAppBtn').onclick = shareApp;
$('installBtn').onclick = install;
$('installNoteBtn').onclick = install;
$('installNoteClose').onclick = hideInstallNote;
document.querySelectorAll<HTMLButtonElement>('[data-go]').forEach((b) => (b.onclick = () => go(b.dataset.go!)));
renderInput();
renderOutput();
renderAppts();
renderShared();
showInstallNote();
go('convert');
void openPlacesLink();
openFromLink();
openFromShareTarget();
window.addEventListener('hashchange', openFromLink);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
