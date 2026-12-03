// Drawings for the printed almanac look: the 24-hour clock dial and the small weather icon.
// Flat line work in one or two inks, like a printed timetable. No gradients, glows or blur.
import { moonAge, type SunDay } from './sky';
import type { Sky } from './weather';

const R = Math.PI / 180;
const f2 = (x: number) => x.toFixed(2);
const INK = '#F6F2EA';
const AMBER = '#E0A35A';
const PANEL = '#14213D';

/** Flat moon at 0,0, lit by its phase. */
function moonDisc(r: number, ms: number) {
  const age = moonAge(ms);
  const p = (age / 29.530588853) * 2 * Math.PI;
  const k = Math.cos(p), rx = r * Math.abs(k);
  const waxing = p < Math.PI;
  const lit = `<path d="M0 ${-r}A${r} ${r} 0 0 1 0 ${r}A${f2(rx)} ${r} 0 0 ${k > 0 ? 0 : 1} 0 ${-r}Z" fill="${INK}"${waxing ? '' : ' transform="scale(-1 1)"'}/>`;
  return `<circle r="${r}" fill="${PANEL}"/>${lit}<circle r="${r}" fill="none" stroke="${INK}" stroke-width="1"/>`;
}

/**
 * The almanac dial: a 24-hour face (midnight at the bottom, noon at the top) with the
 * day's real daylight drawn as an amber arc, and the sun or moon on the hand.
 */
export function dialSvg(sun: SunDay | null, minute: number, ms: number): string {
  const S = 124, C = 62, RIM = 56, ARC = 50;
  const A = (hr: number) => (180 + hr * 15) * R;
  const pt = (hr: number, r: number): [number, number] => [C + r * Math.sin(A(hr)), C - r * Math.cos(A(hr))];
  const arc = (h0: number, h1: number, r: number) => {
    const span = Math.min((h1 - h0 + 24) % 24 || 24, 23.99);
    const [x0, y0] = pt(h0, r), [x1, y1] = pt(h0 + span, r);
    return `<path d="M${f2(x0)} ${f2(y0)}A${r} ${r} 0 ${span > 12 ? 1 : 0} 1 ${f2(x1)} ${f2(y1)}" fill="none" stroke="${AMBER}" stroke-width="4"/>`;
  };
  let day = '', up: boolean;
  if (sun?.kind === 'polar-day') { day = `<circle cx="${C}" cy="${C}" r="${ARC}" fill="none" stroke="${AMBER}" stroke-width="4"/>`; up = true; }
  else if (sun?.kind === 'polar-night') up = false;
  else if (sun?.kind === 'normal') {
    day = arc(sun.rise! / 60, sun.set! / 60, ARC);
    up = (minute - sun.rise! + 1440) % 1440 < (sun.set! - sun.rise! + 1440) % 1440;
  } else { day = arc(6, 18, ARC); up = minute >= 360 && minute < 1080; }
  const ticks = Array.from({ length: 24 }, (_, i) => {
    const big = i % 6 === 0, [a, b] = pt(i, RIM), [c, d] = pt(i, RIM - (big ? 7 : 3.5));
    return `<line x1="${f2(a)}" y1="${f2(b)}" x2="${f2(c)}" y2="${f2(d)}" stroke="${INK}" stroke-width="${big ? 1.3 : .8}" opacity="${big ? 1 : .6}"/>`;
  }).join('');
  const nums = ([[12, '12'], [18, '18'], [0, '0'], [6, '6']] as const).map(([h, t]) => {
    const [x, y] = pt(h, RIM - 15);
    return `<text x="${f2(x)}" y="${f2(y)}" text-anchor="middle" dominant-baseline="central" font-family="JetBrains Mono, monospace" font-size="7.5" fill="${INK}" opacity=".7">${t}</text>`;
  }).join('');
  const [bx, by] = pt(minute / 60, RIM - 22);
  const body = up ? `<circle r="6.5" fill="${AMBER}" stroke="${PANEL}" stroke-width="1.5"/>` : moonDisc(6, ms);
  return `<svg viewBox="0 0 ${S} ${S}" width="100%" height="100%" aria-hidden="true">` +
    `<circle cx="${C}" cy="${C}" r="${RIM}" fill="none" stroke="${INK}" stroke-width="1" opacity=".55"/>` +
    `<circle cx="${C}" cy="${C}" r="${ARC}" fill="none" stroke="${INK}" stroke-width=".6" opacity=".25"/>` +
    day + ticks + nums +
    `<line x1="${C}" y1="${C}" x2="${f2(bx)}" y2="${f2(by)}" stroke="${INK}" stroke-width="1.3"/>` +
    `<circle cx="${C}" cy="${C}" r="2.4" fill="${INK}"/>` +
    `<g transform="translate(${f2(bx)} ${f2(by)})">${body}</g></svg>`;
}

/** A 24px line icon for the weather, drawn in the text color. */
export function weatherIconSvg(sky: Sky, night: boolean): string {
  const svg = (inner: string) => `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
  const cloud = (dy = 0) => `<path d="M7 ${17.5 + dy}h10a3.5 3.5 0 0 0 .4-7A5 5 0 0 0 7.8 ${10 + dy}A3.8 3.8 0 0 0 7 ${17.5 + dy}z"/>`;
  const sunI = (x: number, y: number, r: number) => `<circle cx="${x}" cy="${y}" r="${r}"/>` +
    Array.from({ length: 8 }, (_, i) => {
      const a = i * 45 * R, r0 = r + 2, r1 = r + 3.6;
      return `<line x1="${f2(x + r0 * Math.cos(a))}" y1="${f2(y + r0 * Math.sin(a))}" x2="${f2(x + r1 * Math.cos(a))}" y2="${f2(y + r1 * Math.sin(a))}"/>`;
    }).join('');
  const moonI = (x: number, y: number, r: number) => `<path d="M${x + r * .3} ${y - r}A${r} ${r} 0 1 0 ${x + r} ${y + r * .45}A${r * .8} ${r * .8} 0 0 1 ${x + r * .3} ${y - r}z"/>`;
  const peek = night ? moonI(15, 6, 3.6) : `<path d="M11 7.6a3.6 3.6 0 0 1 6.8 1.9"/><line x1="14.5" y1="1.8" x2="14.5" y2="3"/><line x1="19.4" y1="4" x2="18.5" y2="4.9"/><line x1="21.4" y1="9" x2="20.2" y2="9"/>`;
  switch (sky) {
    case 'clear': return svg(night ? moonI(11, 12, 6.5) : sunI(12, 12, 4));
    case 'partly': return svg(peek + cloud());
    case 'cloudy': return svg(cloud() + `<path d="M9.5 8.4A4.6 4.6 0 0 1 17.6 7.4"/>`);
    case 'fog': return svg(`<line x1="4" y1="9" x2="20" y2="9"/><line x1="3" y1="13" x2="18" y2="13"/><line x1="6" y1="17" x2="21" y2="17"/>`);
    case 'rain': return svg(cloud(-3) + `<line x1="9" y1="17.5" x2="8" y2="20.5"/><line x1="13" y1="17.5" x2="12" y2="20.5"/><line x1="17" y1="17.5" x2="16" y2="20.5"/>`);
    case 'snow': return svg(cloud(-3) + `<circle cx="8.5" cy="19" r=".6"/><circle cx="12.5" cy="20" r=".6"/><circle cx="16.5" cy="19" r=".6"/>`);
    case 'storm': return svg(cloud(-3) + `<path d="M13 14.5l-2.5 3.5h3L12 21.5"/>`);
  }
}
