import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import './style.css';
import { DateTime } from 'luxon';
import { DEFAULT_FROM, FALLBACK_TO, canonicalZone, searchZones, zoneById, zoneLabel, type Zone } from './zones';
import { aheadText, convert, dayBar, localMoment, shiftText, type HourKind } from './time';
import { googleCalendarUrl, icsFile, icsFileName, parseShared, shareUrl, endOf, type Meeting } from './calendar';
import { loadMeetings, loadPrefs, loadShared, saveMeetings, savePrefs, saveShared } from './store';

// ---------- state ----------
const viewerZone = canonicalZone(Intl.DateTimeFormat().resolvedOptions().timeZone || FALLBACK_TO);
const prefs = loadPrefs({
  from: viewerZone === DEFAULT_FROM ? 'Europe/London' : DEFAULT_FROM,
  to: viewerZone,
  recent: [],
});
const state = {
  from: canonicalZone(prefs.from),
  to: canonicalZone(prefs.to),
  recent: prefs.recent.map(canonicalZone),
  ...defaultDateTime(prefs.from),
};
let meetings = loadMeetings();
let shared = loadShared();

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

function defaultDateTime(zone: string) {
  const next = DateTime.now().setZone(zone).plus({ hours: 1 }).startOf('hour');
  return { date: next.toISODate()!, time: next.toFormat('HH:mm') };
}

const fromZone = () => state.from;
const toZone = () => state.to;
const cityOf = (id: string) => zoneById(id).city;

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

const fmtTime = (d: DateTime) => d.toFormat('h:mm a');
const zoneAbbr = (d: DateTime) => d.toFormat('ZZZZ');

function savePlaces() {
  savePrefs({ from: state.from, to: state.to, recent: state.recent });
}

function remember(id: string) {
  state.recent = [id, ...state.recent.filter((x) => x !== id)].slice(0, 8);
}

// ---------- place picker (any city or country) ----------
// Shown before anything is typed, after the places used lately.
const STARTERS = ['America/New_York', 'America/Chicago', 'America/Los_Angeles', 'Europe/London', 'Europe/Paris', 'Asia/Dubai',
  'Asia/Kolkata', 'Asia/Ho_Chi_Minh', 'Asia/Singapore', 'Asia/Tokyo', 'Australia/Sydney'];

function picker(key: string, value: string, label: string): string {
  return `<div class="zp">
    <div class="label">${label}</div>
    <div class="zone"><input class="zp-in" id="zp-${key}" type="text" autocomplete="off" autocapitalize="off" spellcheck="false"
      role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="zpl-${key}" aria-label="${label}: city or country"
      value="${esc(zoneLabel(zoneById(value)))}" data-value="${esc(value)}"><span aria-hidden="true">⌕</span></div>
    <div class="zp-list" id="zpl-${key}" role="listbox" hidden></div>
  </div>`;
}

function optionHtml(z: Zone, on: boolean): string {
  const where = [z.country, z.note].filter(Boolean).join(' · ');
  const abbr = DateTime.now().setZone(z.id).toFormat('ZZZZ');
  return `<button type="button" role="option" aria-selected="${on}" class="zp-opt ${on ? 'on' : ''}" data-id="${esc(z.id)}">
    <span><b>${esc(z.city)}</b><small>${esc(where)}</small></span><em>${esc(abbr)}</em></button>`;
}

function bindPicker(key: string, onPick: (id: string) => void) {
  const inp = $<HTMLInputElement>(`zp-${key}`);
  const list = $(`zpl-${key}`);
  let items: Zone[] = [];
  let active = 0;
  const show = (q: string) => {
    items = q.trim()
      ? searchZones(q, 30)
      : [...state.recent, ...STARTERS].filter((id, i, a) => a.indexOf(id) === i).slice(0, 12).map(zoneById);
    active = Math.min(active, Math.max(items.length - 1, 0));
    list.innerHTML = (q.trim() ? '' : `<p class="zp-hint">Type any city or country</p>`)
      + (items.map((z, i) => optionHtml(z, i === active)).join('') || `<p class="zp-hint">No place matches “${esc(q)}”</p>`);
    list.hidden = false;
    inp.setAttribute('aria-expanded', 'true');
  };
  const close = () => {
    list.hidden = true;
    inp.setAttribute('aria-expanded', 'false');
    inp.value = zoneLabel(zoneById(inp.dataset.value!));
  };
  const pick = (id: string) => {
    inp.dataset.value = id;
    remember(id);
    close();
    inp.blur();
    onPick(id);
  };
  inp.onfocus = () => { active = 0; inp.select(); show(''); };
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
      if (items[active]) pick(items[active].id);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      inp.blur();
    }
  };
  // Keep focus in the box while tapping a choice, so the choice lands.
  list.onpointerdown = (e) => e.preventDefault();
  list.onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-id]');
    if (b) pick(b.dataset.id!);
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

function renderInput() {
  $('inputCard').innerHTML = `
    ${picker('from', state.from, 'From')}
    ${chips()}
    <div class="to-label">${picker('to', state.to, 'To')}</div>
    <div class="row">
      <label class="field"><span>Date</span><input type="date" id="dateIn" value="${state.date}" required></label>
      <label class="field"><span>Time</span><input type="time" id="timeIn" value="${state.time}" required></label>
    </div>`;
  bindPicker('from', (id) => setPlaces(id, state.to));
  bindPicker('to', (id) => setPlaces(state.from, id));
  $('inputCard').querySelectorAll<HTMLButtonElement>('[data-zone]').forEach((b) => (b.onclick = () => { remember(b.dataset.zone!); setPlaces(b.dataset.zone!, state.to); }));
  $<HTMLInputElement>('dateIn').oninput = (e) => { state.date = (e.target as HTMLInputElement).value; renderOutput(); };
  $<HTMLInputElement>('timeIn').oninput = (e) => { state.time = (e.target as HTMLInputElement).value; renderOutput(); };
}

function setPlaces(from: string, to: string) {
  state.from = from;
  state.to = to;
  savePlaces();
  renderInput();
  renderOutput();
}

function swap() {
  const c = convert(state.date, state.time, fromZone(), toZone());
  if (c) { state.date = c.to.toISODate()!; state.time = c.to.toFormat('HH:mm'); }
  setPlaces(state.to, state.from);
}

function barHtml(kinds: HourKind[], marker: number, extra = ''): string {
  const cls = { work: 'w', edge: 'd', night: 'n' } as const;
  return `<div class="bar ${extra}">${kinds.map((k) => `<div class="${cls[k]}"></div>`).join('')}<i class="marker" style="left:${(marker * 100).toFixed(2)}%"></i></div>`;
}

const ticks = `<div class="tickrow"><span>12a</span><span>6a</span><span>noon</span><span>6p</span><span>12a</span></div>`;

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
  const night = c.part === 'Night' || c.part === 'Evening';
  const [hm, ap] = fmtTime(c.to).split(' ');
  result.innerHTML = `
    <div class="${night ? 'moon' : 'sun'}" aria-hidden="true"></div>
    <div class="label">In ${esc(target.city)}${target.country && target.country !== target.city ? ` · ${esc(target.country)}` : ''}</div>
    <div class="big">${hm}<small>${ap}</small></div>
    <div class="day serif">${c.to.toFormat('cccc, LLL d')}</div>
    <div class="badges">
      <span class="badge ${c.dayShift !== 0 ? 'warm' : ''}">${shiftText(c.dayShift)}</span>
      <span class="badge">${aheadText(c.hoursAhead)}</span>
      <span class="badge">${c.part}</span>
    </div>`;

  const own = dayBar(c.from, toZone(), toZone());
  $('track').innerHTML = `
    <div class="trackname"><span>${c.to.toFormat('cccc')} in ${esc(target.city)}</span><span>${fmtTime(c.to)} marked</span></div>
    ${barHtml(own.kinds, own.marker)}${ticks}`;

  const places = [toZone(), fromZone(), ...state.recent, ...STARTERS].filter((id, i, a) => a.indexOf(id) === i).slice(0, Math.max(5, 2 + state.recent.length)).slice(0, 7);
  const rows = places.map((id) => {
    const b = dayBar(c.from, toZone(), id);
    const t = c.from.setZone(id);
    return `<div class="gl"><span>${esc(cityOf(id))} · ${t.toFormat('ccc')} <b>${fmtTime(t)}</b></span>${barHtml(b.kinds, b.marker, id === toZone() ? 'home' : '')}</div>`;
  }).join('');
  $('view-zones').innerHTML = `
    <div class="ph"><h3>The same moment in your places</h3><span class="label">${c.from.toFormat('ccc LLL d · h:mm a')} ${esc(cityOf(fromZone()))}</span></div>
    <div class="grid24">${rows}
      <div class="gl"><span></span>${ticks.replace('tickrow', 'tickrow home-ticks')}</div>
      <div class="legend"><span style="--c:#CFE5DC">Work hours</span><span style="--c:#F1E3C6">Early / evening</span><span style="--c:#2C3A63">Night</span><span style="--c:#B9772A">Chosen time</span></div>
    </div>`;
}

// ---------- appointments ----------
function apptRow(m: Meeting, kind: 'mine' | 'shared'): string {
  // Shown in this device's own time, with the meeting's place beside it when different.
  const me = DateTime.fromISO(m.start).setZone(viewerZone);
  const src = DateTime.fromISO(m.start).setZone(m.zone);
  const srcText = canonicalZone(m.zone) === viewerZone ? '' : ` · ${fmtTime(src)}${src.day !== me.day ? ' ' + src.toFormat('ccc') : ''} ${esc(cityOf(m.zone))}`;
  const past = endOf(m) < DateTime.now();
  return `<button class="appt ${past ? 'past' : ''}" data-open="${esc(m.id)}" data-kind="${kind}">
    <div class="date"><span>${me.toFormat('ccc').toUpperCase()}</span><b>${me.day}</b><span>${me.toFormat('LLL').toUpperCase()}</span></div>
    <div class="appt-body"><h4>${esc(m.title)}</h4><p><b>${fmtTime(me)} ${esc(cityOf(viewerZone))}</b>${srcText}</p>
    ${m.notes ? `<p class="note-line">${esc(m.notes)}</p>` : ''}</div></button>`;
}

function renderAppts() {
  const list = meetings.length
    ? meetings.map((m) => apptRow(m, 'mine')).join('')
    : `<p class="empty">No appointments yet. Convert a time, then tap “Make it an appointment”.</p>`;
  $('view-appts').innerHTML = `
    <div class="ph"><h3>Your appointments</h3><button class="chip" id="newApptBtn2">＋ New</button></div>
    <div class="dappts">${list}</div>`;
  $('newApptBtn2').onclick = () => openForm();
  bindRows($('view-appts'));
}

function renderShared() {
  const list = shared.length
    ? `<div class="dappts">${shared.map((m) => apptRow(m, 'shared')).join('')}</div>`
    : `<p class="empty">When someone sends you a Two Clocks link, the meeting shows up here in your own time.</p>`;
  $('view-shared').innerHTML = `
    <div class="ph"><h3>Shared with you</h3></div>
    ${list}
    <div class="share-app">
      <div><h4>Share Two Clocks</h4><p>Send the app to anyone. It's free and needs no account.</p></div>
      <button class="chip on" id="shareAppBtn2">Share app</button>
    </div>
    <div class="share-app" id="installCard">
      <div><h4>Put it on your phone or computer</h4><p id="installHint">${installHint()}</p></div>
      <button class="chip" id="installBtn2" ${deferredInstall ? '' : 'hidden'}>Install</button>
    </div>`;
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
  if (!sheet.open) sheet.showModal();
}

const LENGTHS = [15, 30, 45, 60, 90, 120, 180];
const lengthText = (min: number) => (min < 60 ? `${min} min` : `${min / 60} hour${min === 60 ? '' : 's'}`);

function openForm(existing?: Meeting) {
  const zone = existing ? existing.zone : fromZone();
  const start = existing ? DateTime.fromISO(existing.start).setZone(zone) : localMoment(state.date, state.time, zone);
  showSheet(`
    <form id="apptForm" method="dialog">
      <div class="label">${existing ? 'Edit appointment' : 'New appointment'}</div>
      <label class="field wide"><span>What is it?</span><input id="fTitle" required maxlength="120" placeholder="Call with Florida team" value="${esc(existing?.title ?? '')}"></label>
      <div class="row">
        <label class="field"><span>Date</span><input type="date" id="fDate" required value="${start.isValid ? start.toISODate() : ''}"></label>
        <label class="field"><span>Time</span><input type="time" id="fTime" required value="${start.isValid ? start.toFormat('HH:mm') : ''}"></label>
      </div>
      <div class="field wide picker-field">${picker('f', canonicalZone(zone), 'Place of this time')}</div>
      <div class="row">
        <label class="field"><span>How long</span><select id="fLen">${LENGTHS.map((l) => `<option value="${l}" ${l === (existing?.minutes ?? 60) ? 'selected' : ''}>${lengthText(l)}</option>`).join('')}</select></label>
      </div>
      <label class="field wide"><span>Notes (optional)</span><textarea id="fNotes" rows="3" maxlength="1000" placeholder="Agenda, dial-in link, who is joining…">${esc(existing?.notes ?? '')}</textarea></label>
      <p class="preview" id="fPreview"></p>
      <div class="row">
        <button type="button" class="btn ghost" id="fCancel">Cancel</button>
        <button type="submit" class="btn">${existing ? 'Save changes' : 'Save appointment'}</button>
      </div>
    </form>`);
  const preview = () => {
    const z = pickedZone('f');
    const m = localMoment($<HTMLInputElement>('fDate').value, $<HTMLInputElement>('fTime').value, z);
    // Show the time where you are; if that is the same place, show it in your "To" place.
    const other = z !== viewerZone ? viewerZone : z !== toZone() ? toZone() : '';
    const lead = other === viewerZone ? `Your time (${cityOf(other)})` : `In ${cityOf(other)}`;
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
      minutes: Number($<HTMLSelectElement>('fLen').value),
      zone: z,
      notes: $<HTMLTextAreaElement>('fNotes').value.trim() || undefined,
    };
    meetings = [...meetings.filter((x) => x.id !== m.id), m].sort((a, b) => a.start.localeCompare(b.start));
    saveMeetings(meetings);
    renderAppts();
    openActions(m, 'mine');
  };
  setTimeout(() => $('fTitle').focus(), 50);
}

function timeLines(m: Meeting): string {
  const start = DateTime.fromISO(m.start);
  const zones = [viewerZone, canonicalZone(m.zone)].filter((z, i, a) => a.indexOf(z) === i);
  return zones.map((z, i) => {
    const t = start.setZone(z);
    const name = z === viewerZone ? `your time (${cityOf(z)})` : zoneLabel(zoneById(z));
    return i === 0
      ? `<div class="when">${t.toFormat('ccc, LLL d · h:mm a')} <span>${esc(name)}</span></div>`
      : `<div class="when2">${t.toFormat('ccc, LLL d · h:mm a')} ${esc(name)} <span class="abbr">${zoneAbbr(t)}</span></div>`;
  }).join('') + `<div class="when2">${lengthText(m.minutes)}</div>`;
}

function openActions(m: Meeting, kind: 'mine' | 'shared') {
  const link = shareUrl(m, location.origin);
  showSheet(`
    <div class="label">${esc(m.title)}</div>
    ${timeLines(m)}
    ${m.notes ? `<div class="notes">${esc(m.notes)}</div>` : ''}
    <a class="opt" href="${esc(googleCalendarUrl(m, link))}" target="_blank" rel="noopener"><i class="g">G</i><div>Add to Google Calendar<small>Opens Google with everything filled in</small></div></a>
    <button class="opt" id="aIcs"><i class="a">↓</i><div>Download calendar file (.ics)<small>Apple Calendar, Outlook and others</small></div></button>
    <button class="opt" id="aShare"><i class="j">↗</i><div>Share link<small>Each person sees it in their own time zone</small></div></button>
    <div class="row small-actions">
      ${kind === 'mine'
        ? `<button class="btn ghost" id="aEdit">Edit</button><button class="btn ghost danger" id="aDel">Delete</button>`
        : `<button class="btn" id="aSave">Save to my appointments</button><button class="btn ghost danger" id="aDel">Remove</button>`}
    </div>`);
  $('aIcs').onclick = () => downloadIcs(m, link);
  $('aShare').onclick = () => shareMeeting(m, link);
  $('aDel').onclick = () => {
    if (kind === 'mine') { meetings = meetings.filter((x) => x.id !== m.id); saveMeetings(meetings); renderAppts(); }
    else { shared = shared.filter((x) => x.id !== m.id); saveShared(shared); renderShared(); }
    sheet.close();
    toast(kind === 'mine' ? 'Appointment deleted' : 'Removed');
  };
  if (kind === 'mine') $('aEdit').onclick = () => openForm(m);
  else $('aSave').onclick = () => {
    const copy = { ...m, id: crypto.randomUUID() };
    meetings = [...meetings, copy].sort((a, b) => a.start.localeCompare(b.start));
    saveMeetings(meetings);
    renderAppts();
    toast('Saved to your appointments');
  };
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
  shareOrCopy({ title: m.title, text: `${m.title}: ${src.toFormat('ccc LLL d, h:mm a')} ${cityOf(m.zone)} time. Open to see it in your time zone:`, url: link }, 'Link copied');
}

function shareApp() {
  shareOrCopy({ title: 'Two Clocks', text: 'Convert any time between two places and share meetings:', url: location.origin }, 'App link copied');
}

// ---------- install (PWA) ----------
let deferredInstall: (Event & { prompt: () => Promise<void> }) | null = null;
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
function installHint(): string {
  if (isStandalone()) return 'Installed.';
  if (/iphone|ipad|ipod/i.test(navigator.userAgent)) return 'In Safari, tap the Share button, then “Add to Home Screen”.';
  if (deferredInstall) return 'Opens like an app, works offline.';
  return 'Use your browser menu and choose “Install app” or “Add to Home screen”.';
}
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstall = e as typeof deferredInstall;
  $('installBtn').hidden = false;
  renderShared();
});
async function install() {
  if (!deferredInstall) return toast(installHint());
  await deferredInstall.prompt();
  deferredInstall = null;
  $('installBtn').hidden = true;
  renderShared();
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
  document.querySelectorAll<HTMLButtonElement>('[data-go]').forEach((b) => b.classList.toggle('on', b.dataset.go === tab));
  window.scrollTo({ top: 0 });
}

function openFromLink() {
  const m = parseShared(location.hash);
  if (!m) return;
  history.replaceState(null, '', location.pathname);
  if (!shared.some((x) => x.id === m.id)) {
    shared = [...shared, m].sort((a, b) => a.start.localeCompare(b.start));
    saveShared(shared);
  }
  renderShared();
  go('shared');
  openActions(m, 'shared');
}

// ---------- start ----------
$('swapBtn').onclick = swap;
$('newApptBtn').onclick = () => openForm();
$('shareAppBtn').onclick = shareApp;
$('installBtn').onclick = install;
document.querySelectorAll<HTMLButtonElement>('[data-go]').forEach((b) => (b.onclick = () => go(b.dataset.go!)));
renderInput();
renderOutput();
renderAppts();
renderShared();
go('convert');
openFromLink();
window.addEventListener('hashchange', openFromLink);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
