// The small card that sits inside another website, Notion page or doc.
// It reads the meeting from the link and shows it in the visitor's own time zone.
import '@fontsource/inter/400.css';
import '@fontsource/inter/600.css';
import './embed.css';
import { DateTime } from 'luxon';
import { parseShared, endOf } from './calendar.js';
import { canonicalZone, setPlaceNames, zoneById } from './zones.js';
import { loadPlaceNames } from './store.js';
import { timeLeftText } from './plan.js';
import { markSvg, startMark } from './mark.js';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const root = document.getElementById('em')!;
setPlaceNames(loadPlaceNames());
const viewer = canonicalZone(Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');

function render() {
  const m = parseShared(location.hash);
  if (!m) {
    root.innerHTML = `<p class="em-empty">This Two Clocks link is missing its meeting.</p>${brand()}`;
    return;
  }
  const deadline = m.kind === 'deadline';
  const start = DateTime.fromISO(m.start).setZone(viewer);
  const theirs = DateTime.fromISO(m.start).setZone(m.zone);
  const past = (deadline ? DateTime.fromISO(m.start) : endOf(m)) < DateTime.now();
  const sameZone = m.zone === viewer;
  const end = endOf(m).setZone(viewer);
  root.innerHTML = `
    <div class="em-top"><span class="em-kind">${deadline ? 'Deadline' : 'Meeting'}</span>${deadline && !past ? `<span class="em-left" id="left">${timeLeftText(DateTime.fromISO(m.start))}</span>` : ''}</div>
    <h1>${esc(m.title)}</h1>
    <p class="em-when"><b>${start.toFormat('cccc, LLL d')}</b> · ${start.toFormat('h:mm a')}${deadline ? '' : ` to ${end.toFormat('h:mm a')}`}</p>
    <p class="em-where">Your time, ${esc(zoneById(viewer).city)}${sameZone ? '' : ` · set as ${theirs.toFormat('ccc h:mm a')} in ${esc(m.place ?? zoneById(m.zone).city)}`}</p>
    <div class="em-foot">
      <a class="em-add" href="${esc(location.origin + '/' + location.hash)}" target="_blank" rel="noopener">Add to my calendar ↗</a>
      ${brand()}
    </div>`;
  if (past) root.classList.add('past');
  startMark(root, () => [m.zone, viewer]);
}

function brand(): string {
  return `<a class="em-brand" href="${location.origin}/" target="_blank" rel="noopener">${markSvg()}Two Clocks</a>`;
}

render();
window.addEventListener('hashchange', render);
// Keep the countdown fresh.
setInterval(() => {
  const el = document.getElementById('left');
  const m = parseShared(location.hash);
  if (el && m) el.textContent = timeLeftText(DateTime.fromISO(m.start));
}, 30_000);
