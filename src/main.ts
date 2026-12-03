import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import './style.css';
import { DateTime } from 'luxon';
import { CHIP_ZONES, US_ZONES, VIETNAM, canonicalZone, zoneById } from './zones';
import { aheadText, convert, dayBar, localMoment, shiftText, type HourKind } from './time';
import { googleCalendarUrl, icsFile, icsFileName, parseShared, shareUrl, endOf, type Meeting } from './calendar';
import { loadMeetings, loadPrefs, loadShared, saveMeetings, savePrefs, saveShared } from './store';

// ---------- state ----------
const prefs = loadPrefs();
const viewerZone = canonicalZone(Intl.DateTimeFormat().resolvedOptions().timeZone || VIETNAM.id);
const state = {
  usZone: prefs.usZone,
  reversed: prefs.reversed,
  ...defaultDateTime(prefs.reversed ? VIETNAM.id : prefs.usZone),
};
let meetings = loadMeetings();
let shared = loadShared();

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

function defaultDateTime(zone: string) {
  const next = DateTime.now().setZone(zone).plus({ hours: 1 }).startOf('hour');
  return { date: next.toISODate()!, time: next.toFormat('HH:mm') };
}

const fromZone = () => (state.reversed ? VIETNAM.id : state.usZone);
const toZone = () => (state.reversed ? state.usZone : VIETNAM.id);

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

const fmtTime = (d: DateTime) => d.toFormat('h:mm a');
const zoneAbbr = (d: DateTime) => d.toFormat('ZZZZ');

// ---------- converter ----------
function zoneSelect(): string {
  return `<label class="zone">
    <select id="zoneSel" aria-label="US time zone">
      ${US_ZONES.map((z) => `<option value="${z.id}" ${z.id === state.usZone ? 'selected' : ''}>${z.name} · ${esc(z.city)}</option>`).join('')}
    </select><span aria-hidden="true">▾</span></label>`;
}

function chips(): string {
  return `<div class="chips" role="group" aria-label="Quick pick">
    ${CHIP_ZONES.map((z) => `<button class="chip ${z.id === state.usZone ? 'on' : ''}" data-zone="${z.id}">${z.name}</button>`).join('')}
  </div>`;
}

function renderInput() {
  const vn = `<div class="zone fixed">Vietnam<small>Ho Chi Minh City · ICT</small></div>`;
  $('inputCard').innerHTML = `
    <div class="label">From · ${state.reversed ? 'Vietnam' : 'USA'}</div>
    ${state.reversed ? vn : zoneSelect()}
    ${state.reversed ? `<div class="label to-label">To · USA</div>${zoneSelect()}` : ''}
    ${chips()}
    <div class="row">
      <label class="field"><span>Date</span><input type="date" id="dateIn" value="${state.date}" required></label>
      <label class="field"><span>Time</span><input type="time" id="timeIn" value="${state.time}" required></label>
    </div>`;
  $<HTMLSelectElement>('zoneSel').onchange = (e) => setZone((e.target as HTMLSelectElement).value);
  $('inputCard').querySelectorAll<HTMLButtonElement>('[data-zone]').forEach((b) => (b.onclick = () => setZone(b.dataset.zone!)));
  $<HTMLInputElement>('dateIn').oninput = (e) => { state.date = (e.target as HTMLInputElement).value; renderOutput(); };
  $<HTMLInputElement>('timeIn').oninput = (e) => { state.time = (e.target as HTMLInputElement).value; renderOutput(); };
}

function setZone(id: string) {
  state.usZone = id;
  savePrefs({ usZone: state.usZone, reversed: state.reversed });
  renderInput();
  renderOutput();
}

function swap() {
  const c = convert(state.date, state.time, fromZone(), toZone());
  state.reversed = !state.reversed;
  if (c) { state.date = c.to.toISODate()!; state.time = c.to.toFormat('HH:mm'); }
  savePrefs({ usZone: state.usZone, reversed: state.reversed });
  renderInput();
  renderOutput();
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
    <div class="label">In ${target.name} · ${esc(target.city)}</div>
    <div class="big">${hm}<small>${ap}</small></div>
    <div class="day serif">${c.to.toFormat('cccc, LLL d')}</div>
    <div class="badges">
      <span class="badge ${c.dayShift !== 0 ? 'warm' : ''}">${shiftText(c.dayShift)}</span>
      <span class="badge">${aheadText(c.hoursAhead)}</span>
      <span class="badge">${c.part}</span>
    </div>`;

  const own = dayBar(c.from, toZone(), toZone());
  $('track').innerHTML = `
    <div class="trackname"><span>Your ${c.to.toFormat('cccc')} in ${target.name}</span><span>${fmtTime(c.to)} marked</span></div>
    ${barHtml(own.kinds, own.marker)}${ticks}`;

  const src = zoneById(fromZone());
  const rows = [VIETNAM, ...CHIP_ZONES].map((z) => {
    const b = dayBar(c.from, VIETNAM.id, z.id);
    const t = c.from.setZone(z.id);
    return `<div class="gl"><span>${z.name} · ${t.toFormat('ccc')} <b>${fmtTime(t)}</b></span>${barHtml(b.kinds, b.marker, z.id === VIETNAM.id ? 'vn' : '')}</div>`;
  }).join('');
  $('view-zones').innerHTML = `
    <div class="ph"><h3>The same moment across the USA</h3><span class="label">${c.from.toFormat('ccc LLL d · h:mm a')} ${src.name}</span></div>
    <div class="grid24">${rows}
      <div class="gl"><span></span>${ticks.replace('tickrow', 'tickrow vn-ticks')}</div>
      <div class="legend"><span style="--c:#CFE5DC">Work hours</span><span style="--c:#F1E3C6">Early / evening</span><span style="--c:#2C3A63">Night</span><span style="--c:#B9772A">Chosen time</span></div>
    </div>`;
}

// ---------- appointments ----------
function apptRow(m: Meeting, kind: 'mine' | 'shared'): string {
  const vn = DateTime.fromISO(m.start).setZone(VIETNAM.id);
  const src = DateTime.fromISO(m.start).setZone(m.zone);
  const srcZone = zoneById(m.zone);
  const srcText = m.zone === VIETNAM.id ? '' : ` · ${fmtTime(src)}${src.day !== vn.day ? ' ' + src.toFormat('ccc') : ''} ${srcZone.name}`;
  const past = endOf(m) < DateTime.now();
  return `<button class="appt ${past ? 'past' : ''}" data-open="${esc(m.id)}" data-kind="${kind}">
    <div class="date"><span>${vn.toFormat('ccc').toUpperCase()}</span><b>${vn.day}</b><span>${vn.toFormat('LLL').toUpperCase()}</span></div>
    <div class="appt-body"><h4>${esc(m.title)}</h4><p><b>${fmtTime(vn)} Vietnam</b>${srcText}</p>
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
  const zoneList = [VIETNAM, ...US_ZONES];
  if (!zoneList.some((z) => z.id === zone)) zoneList.push(zoneById(zone));
  const zoneOpts = zoneList.map((z) => `<option value="${z.id}" ${z.id === zone ? 'selected' : ''}>${z.name}</option>`).join('');
  showSheet(`
    <form id="apptForm" method="dialog">
      <div class="label">${existing ? 'Edit appointment' : 'New appointment'}</div>
      <label class="field wide"><span>What is it?</span><input id="fTitle" required maxlength="120" placeholder="Call with Florida team" value="${esc(existing?.title ?? '')}"></label>
      <div class="row">
        <label class="field"><span>Date</span><input type="date" id="fDate" required value="${start.isValid ? start.toISODate() : ''}"></label>
        <label class="field"><span>Time</span><input type="time" id="fTime" required value="${start.isValid ? start.toFormat('HH:mm') : ''}"></label>
      </div>
      <div class="row">
        <label class="field"><span>Time zone</span><select id="fZone">${zoneOpts}</select></label>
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
    const m = localMoment($<HTMLInputElement>('fDate').value, $<HTMLInputElement>('fTime').value, $<HTMLSelectElement>('fZone').value);
    $('fPreview').textContent = m.isValid ? `In Vietnam: ${m.setZone(VIETNAM.id).toFormat('cccc, LLL d · h:mm a')}` : '';
  };
  ['fDate', 'fTime', 'fZone'].forEach((id) => $(id).addEventListener('input', preview));
  preview();
  $('fCancel').onclick = () => sheet.close();
  $<HTMLFormElement>('apptForm').onsubmit = (e) => {
    e.preventDefault();
    const z = $<HTMLSelectElement>('fZone').value;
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
  const zones = [viewerZone, m.zone, VIETNAM.id].filter((z, i, a) => a.indexOf(z) === i);
  return zones.map((z, i) => {
    const t = start.setZone(z);
    const name = z === viewerZone ? (z === VIETNAM.id ? 'Vietnam' : `your time (${zoneById(z).name})`) : zoneById(z).name;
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
  const vn = DateTime.fromISO(m.start).setZone(VIETNAM.id);
  shareOrCopy({ title: m.title, text: `${m.title}: ${vn.toFormat('ccc LLL d, h:mm a')} Vietnam time. Open to see it in your time zone:`, url: link }, 'Link copied');
}

function shareApp() {
  shareOrCopy({ title: 'Two Clocks', text: 'Convert US times to Vietnam time and share meetings:', url: location.origin }, 'App link copied');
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
