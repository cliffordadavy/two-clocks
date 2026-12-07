// The guide page: what Two Clocks does and how to use it, over the same moving sky as the app.
import '@fontsource/inter/400.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/instrument-serif/400.css';
import '@fontsource/instrument-serif/400-italic.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import './style.css';
import './guide.css';
import { DateTime } from 'luxon';
import { canonicalZone, FALLBACK_TO } from './zones';
import { loadPrefs } from './store';
import { sunDay } from './sky';
import { skyState, skySvg } from './skyart';
import { markSvg, startMark } from './mark';
import { watchTheme } from './theme';
import { VERSION } from './version';

watchTheme(window);

const ver = document.getElementById('gdVersion');
if (ver) ver.textContent = VERSION;

// The sky shows where you are right now, as in the app.
const device = canonicalZone(Intl.DateTimeFormat().resolvedOptions().timeZone || FALLBACK_TO);
const prefs = loadPrefs({ from: device, to: device, recent: [] });
const here = prefs.here ? canonicalZone(prefs.here) : device;
const other = canonicalZone(prefs.to) !== here ? canonicalZone(prefs.to) : 'Europe/London';

function paintSky() {
  const host = document.getElementById('skybg');
  if (!host) return;
  const now = DateTime.now().setZone(here);
  const st = skyState(sunDay(here, now.toISODate()!), now.hour * 60 + now.minute, null);
  host.innerHTML = `<div class="sky-layer in">${skySvg(st, Math.max(320, innerWidth), Math.max(480, innerHeight))}</div>`;
}
paintSky();
let t = 0;
addEventListener('resize', () => { clearTimeout(t); t = window.setTimeout(paintSky, 200); });

document.querySelector('.brand .mark')?.replaceWith(document.createRange().createContextualFragment(markSvg()));
startMark(document.querySelector('.brand')!, () => [here, other]);
