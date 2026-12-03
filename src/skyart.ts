// Drawings for the sky look: the moving sky behind the app, the glass clock dial and the small weather icon.
// Everything is SVG text. Motion is CSS animation (see style.css), so nothing redraws every frame.
import { daylight, moonAge, type SunDay } from './sky';
import type { Sky } from './weather';

const R = Math.PI / 180;
const hex = (s: string) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
export const mix = (a: string, b: string, k: number) => {
  const A = hex(a), B = hex(b);
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * k).toString(16).padStart(2, '0')).join('');
};
const cl = (x: number) => Math.max(0, Math.min(1, x));
const f2 = (x: number) => x.toFixed(2);
/** A seeded random list, so the stars stay put between redraws. */
function seeded(seed: number) {
  let s = seed % 233280;
  return () => (s = (s * 9301 + 49297) % 233280) / 233280;
}
/** Negative delay that keeps a looping animation in step across redraws. */
const phase = (dur: number, offset = 0) => `-${(((Date.now() / 1000) + offset) % dur).toFixed(1)}s`;

export interface SkyState {
  /** 0 night … 1 day, at the chosen moment. */
  day: number;
  /** 0 … 1, how close the sun is to the horizon (dawn and dusk colors). */
  dusk: number;
  /** Where the sun is on its path today, 0 = sunrise, 1 = sunset; null when it is not up at all today. */
  sunPath: number | null;
  sky: Sky | null;
}

export function skyState(sun: SunDay | null, minute: number, weather: Sky | null): SkyState {
  const day = daylight(sun, minute);
  let sunPath: number | null = null;
  if (sun?.kind === 'normal') {
    const len = (sun.set! - sun.rise! + 1440) % 1440 || 1440;
    sunPath = (((minute - sun.rise!) + 1440) % 1440) / len;
    if (sunPath > 1.15) sunPath = sunPath - 1440 / len; // just before sunrise
  } else if (sun?.kind === 'polar-day') sunPath = minute / 1440;
  else if (!sun) sunPath = (minute - 360) / 720;
  return { day, dusk: cl(1 - Math.abs(day - 0.5) * 2.4), sunPath, sky: weather };
}

const GREY: Record<Sky, number> = { clear: 0, partly: 0.12, cloudy: 0.45, fog: 0.5, rain: 0.7, snow: 0.45, storm: 0.85 };
const CLOUDS: Record<Sky, number> = { clear: 0.55, partly: 0.85, cloudy: 1.2, fog: 1, rain: 1.25, snow: 1.15, storm: 1.35 };

/** Cloud: soft lit top, shaded underside, a little rim light. Centered on 0,0. */
function cloud(w: number, id: string, o: number) {
  return `<g opacity="${f2(o)}"><ellipse cx="${w * .02}" cy="${w * .06}" rx="${w * .5}" ry="${w * .15}" fill="url(#${id}s)"/>` +
    `<g fill="url(#${id})"><ellipse rx="${w * .5}" ry="${w * .16}"/><circle cx="${-w * .22}" cy="${-w * .08}" r="${w * .17}"/>` +
    `<circle cx="${w * .05}" cy="${-w * .17}" r="${w * .25}"/><circle cx="${w * .3}" cy="${-w * .04}" r="${w * .15}"/></g>` +
    `<ellipse cx="${w * .02}" cy="${-w * .3}" rx="${w * .12}" ry="${w * .05}" fill="#fff" opacity=".35"/></g>`;
}
function cloudPaint(day: number, grey: number, ids: string[]) {
  const lit = mix(mix('#56608E', '#FFFFFF', day), '#C3CAD4', grey);
  const mid = mix(mix('#38426E', '#DCE5EF', day), '#8C97A6', grey);
  const und = mix(mix('#1E2548', '#9DAEC4', day), '#5E6878', grey);
  return ids.map((L) =>
    `<linearGradient id="${L}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${lit}"/><stop offset=".55" stop-color="${mid}"/><stop offset="1" stop-color="${und}"/></linearGradient>` +
    `<radialGradient id="${L}s"><stop offset="0" stop-color="${und}" stop-opacity=".55"/><stop offset="1" stop-color="${und}" stop-opacity="0"/></radialGradient>`).join('');
}

/** The full-screen sky, W×H in CSS pixels. */
export function skySvg(s: SkyState, W: number, H: number): string {
  const sky = s.sky ?? 'clear';
  const grey = GREY[sky];
  const { day, dusk } = s;
  const top = mix(mix(mix('#050B20', '#2F78BE', day), '#33366E', dusk * .55), '#56637A', grey * day * .8 + grey * .2);
  const mid = mix(mix(mix('#101C45', '#6FB0DD', day), '#B05F78', dusk * .6), '#7C8898', grey * .7);
  const bot = mix(mix(mix('#1B2A5C', '#CBE7F2', day), '#F6A262', dusk * .85), '#9AA6B4', grey * .7);
  const m = Math.min(W, H);
  let o = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" width="100%" height="100%" aria-hidden="true"><defs>` +
    `<linearGradient id="b-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset=".55" stop-color="${mid}"/><stop offset="1" stop-color="${bot}"/></linearGradient>` +
    `<radialGradient id="b-sun"><stop offset="0" stop-color="#FFF3C4"/><stop offset=".18" stop-color="#FFD27A" stop-opacity=".75"/><stop offset=".5" stop-color="#FFB050" stop-opacity=".25"/><stop offset="1" stop-color="#FFB050" stop-opacity="0"/></radialGradient>` +
    `<radialGradient id="b-moon"><stop offset="0" stop-color="#BFD0FF" stop-opacity=".35"/><stop offset="1" stop-color="#BFD0FF" stop-opacity="0"/></radialGradient>` +
    `<linearGradient id="b-rain" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E9F3FF" stop-opacity="0"/><stop offset="1" stop-color="#E9F3FF" stop-opacity=".9"/></linearGradient>` +
    `<filter id="b-f0" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="${f2(m / 80)}"/></filter>` +
    `<filter id="b-f1" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="${f2(m / 160)}"/></filter>` +
    `<filter id="b-f2" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="${f2(m / 400)}"/></filter>` +
    cloudPaint(day, grey, ['b-c0', 'b-c1', 'b-c2']) + `</defs><rect width="${W}" height="${H}" fill="url(#b-g)"/>`;

  // stars, fading in as the light goes
  const starO = (1 - day) * (1 - grey);
  if (starO > 0.02) {
    const r = seeded(7);
    o += `<g opacity="${f2(starO)}">`;
    const n = Math.round((W * H) / 5200);
    for (let i = 0; i < n; i++) {
      const x = r() * W, y = r() * H * .75, rad = .4 + r() * 1.3, d = 2 + r() * 4;
      o += `<circle class="sk-star" cx="${f2(x)}" cy="${f2(y)}" r="${f2(rad)}" fill="#fff" style="animation-duration:${f2(d)}s;animation-delay:-${f2(r() * d)}s"/>`;
    }
    o += `</g>`;
    o += `<circle cx="${W * .78}" cy="${H * .14}" r="${m * .38}" fill="url(#b-moon)" opacity="${f2(starO)}"/>`;
  }

  // the sun on its arc, with a soft glow and slow rays
  const p = s.sunPath;
  if (p != null && p > -0.12 && p < 1.12) {
    const sx = W * (0.08 + 0.84 * p), sy = H * .62 - H * .5 * Math.sin(cl(p) * Math.PI);
    const so = Math.min(1, day * 1.3) * (1 - grey * .75);
    if (so > 0.02) {
      const L = Math.hypot(W, H);
      let rays = '';
      for (let i = 0; i < 10; i++) {
        const a = i * 36 * R;
        rays += `<path d="M${f2(sx)} ${f2(sy)}L${f2(sx + L * Math.cos(a - .04))} ${f2(sy + L * Math.sin(a - .04))}L${f2(sx + L * Math.cos(a + .04))} ${f2(sy + L * Math.sin(a + .04))}Z"/>`;
      }
      o += `<circle cx="${f2(sx)}" cy="${f2(sy)}" r="${f2(m * .66)}" fill="url(#b-sun)" opacity="${f2(so * .8)}"/>` +
        `<g class="sk-rays" fill="#FFF1C8" opacity="${f2(so * .07)}" style="transform-origin:${f2(sx)}px ${f2(sy)}px;animation-delay:${phase(240)}">${rays}</g>` +
        `<circle cx="${f2(sx)}" cy="${f2(sy)}" r="${f2(m * .075)}" fill="#FFF0BC" opacity="${f2(so)}"/>`;
    }
  }

  // clouds in three layers: far and blurred, then nearer and sharper
  const k = CLOUDS[sky];
  const layer = [[.38, .18, .7], [.64, .52, .85, .3], [.77, .25, .62]];
  const speeds = [120, 80, 50];
  layer.forEach((ys, L) => ys.forEach((yf, i) => {
    const w = m * (0.32 + L * .14 + (i % 2) * .06) * (0.9 + k * .15);
    const dur = speeds[L] * (W + w) / 700 / (sky === 'rain' || sky === 'storm' ? 1.6 : 1);
    const op = cl((.45 + L * .18) * k);
    o += `<g class="sk-drift" style="--x0:${f2(-w * .7)}px;--x1:${f2(W + w * .7)}px;animation-duration:${f2(dur)}s;animation-delay:${phase(dur, i * 37 + L * 11)}">` +
      `<g transform="translate(0 ${f2(H * yf)})" filter="url(#b-f${L})">${cloud(w, 'b-c' + L, op)}</g></g>`;
  }));

  // rain streaks or snow
  if (sky === 'rain' || sky === 'storm' || sky === 'snow') {
    const r = seeded(11);
    const n = Math.round((W * H) / (sky === 'snow' ? 6000 : 3000));
    for (let i = 0; i < n; i++) {
      const near = i % 3 === 0, x = r() * (W + H * .2);
      if (sky === 'snow') {
        const d = 7 + r() * 6;
        o += `<circle class="sk-fall" cx="${f2(x)}" cy="0" r="${near ? 2.2 : 1.3}" fill="#fff" opacity="${near ? .85 : .55}" style="--dx:${f2(-H * .08)}px;--fy:${H + 40}px;animation-duration:${f2(d)}s;animation-delay:-${f2(r() * d)}s"/>`;
      } else {
        const len = near ? 26 : 15, d = (near ? 0.75 : 1.1) + r() * .3;
        o += `<line class="sk-fall" x1="${f2(x)}" y1="0" x2="${f2(x - len * .14)}" y2="${len}" stroke="url(#b-rain)" stroke-width="${near ? 1.6 : 1}" opacity="${near ? .8 : .5}" stroke-linecap="round" style="--dx:${f2(-H * .14)}px;--fy:${H + 60}px;animation-duration:${f2(d)}s;animation-delay:-${f2(r() * d)}s"/>`;
      }
    }
  }
  return o + '</svg>';
}

/** Moon disc lit by its phase. r = radius, drawn at 0,0. */
function moonDisc(r: number, ms: number) {
  const age = moonAge(ms);
  const p = (age / 29.530588853) * 2 * Math.PI;
  const k = Math.cos(p), rx = r * Math.abs(k);
  const waxing = p < Math.PI;
  const lit = `<path d="M0 ${-r}A${r} ${r} 0 0 1 0 ${r}A${f2(rx)} ${r} 0 0 ${k > 0 ? 0 : 1} 0 ${-r}Z" fill="url(#d-moonl)"${waxing ? '' : ' transform="scale(-1 1)"'}/>`;
  return `<circle r="${r}" fill="#26315A"/>${lit}<circle r="${r}" fill="none" stroke="#F6F1DC" stroke-width="1.1" opacity=".7"/>`;
}

/**
 * The glass clock: a 24-hour face with the day's real sky painted round it
 * (midnight at the bottom, noon at the top), and the sun or moon on the hand.
 */
export function dialSvg(sun: SunDay | null, minute: number, sky: Sky | null, ms: number): string {
  const S = 124, C = 62, RIN = 56;
  const A = (hr: number) => (180 + hr * 15) * R;
  const pt = (hr: number, r: number): [number, number] => [C + r * Math.sin(A(hr)), C - r * Math.cos(A(hr))];
  const grey = sky ? GREY[sky] : 0;
  let wedges = '';
  for (let i = 0; i < 96; i++) {
    const a0 = i / 4, a1 = (i + 1) / 4, mm = (a0 + a1) * 30;
    const d = daylight(sun, mm), dusk = cl(1 - Math.abs(d - .5) * 2.4);
    const c = mix(mix(mix('#0B1636', '#6FB4E2', d), '#F08A5A', dusk * .85), '#7C8898', grey * d * .6);
    const [x0, y0] = pt(a0, RIN + 2), [x1, y1] = pt(a1, RIN + 2);
    wedges += `<path d="M${C} ${C}L${f2(x0)} ${f2(y0)}A${RIN + 2} ${RIN + 2} 0 0 1 ${f2(x1)} ${f2(y1)}Z" fill="${c}" stroke="${c}" stroke-width=".6"/>`;
  }
  // stars on the night part of the face
  const r = seeded(19);
  let st = '';
  for (let i = 0; i < 40 && st.length < 2400; i++) {
    const a = r() * 24, rr = 10 + r() * 40, rad = .5 + r() * .8;
    if (daylight(sun, a * 60) > .2) continue;
    const [x, y] = pt(a, rr);
    st += `<circle class="sk-star" cx="${f2(x)}" cy="${f2(y)}" r="${f2(rad)}" fill="#fff" style="animation-duration:${f2(2 + r() * 3)}s;animation-delay:-${f2(r() * 3)}s"/>`;
  }
  // small clouds drifting across the face
  let dc = '';
  [[22, 26], [40, 34], [32, 30]].forEach(([y, dur], i) => {
    dc += `<g class="sk-drift" style="--x0:-40px;--x1:${S + 40}px;animation-duration:${dur}s;animation-delay:${phase(dur, i * 9)}">` +
      `<g transform="translate(0 ${y + i * 6}) scale(${.11 + i * .02})">${cloud(240, 'd-c', 1)}</g></g>`;
  });
  const ticks = Array.from({ length: 24 }, (_, i) => {
    const big = i % 6 === 0, [a, b] = pt(i, RIN - 1), [c, d] = pt(i, RIN - (big ? 8 : 4));
    return `<line x1="${f2(a)}" y1="${f2(b)}" x2="${f2(c)}" y2="${f2(d)}" stroke="#fff" stroke-width="${big ? 1.6 : .9}" opacity="${big ? .95 : .55}" stroke-linecap="round"/>`;
  }).join('');
  const h = minute / 60;
  const [bx, by] = pt(h, RIN - 20);
  const sunK = cl((daylight(sun, minute) - .3) / .4);
  let rays = '';
  for (let i = 0; i < 12; i++) rays += `<line x1="0" y1="-13" x2="0" y2="-${i % 2 ? 17 : 19}" transform="rotate(${i * 30})"/>`;
  return `<svg viewBox="0 0 ${S} ${S}" width="100%" height="100%" aria-hidden="true"><defs>` +
    `<clipPath id="d-clip"><circle cx="${C}" cy="${C}" r="${RIN}"/></clipPath>` +
    `<radialGradient id="d-vig"><stop offset=".6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".45"/></radialGradient>` +
    `<linearGradient id="d-spec" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></linearGradient>` +
    `<linearGradient id="d-bez" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".95"/><stop offset=".45" stop-color="#fff" stop-opacity=".15"/><stop offset=".7" stop-color="#fff" stop-opacity=".1"/><stop offset="1" stop-color="#fff" stop-opacity=".7"/></linearGradient>` +
    `<radialGradient id="d-sunb" cx=".38" cy=".35"><stop offset="0" stop-color="#FFFBE0"/><stop offset=".45" stop-color="#FFD25A"/><stop offset="1" stop-color="#F28A1E"/></radialGradient>` +
    `<radialGradient id="d-glow"><stop offset="0" stop-color="#FFE7A0" stop-opacity=".9"/><stop offset="1" stop-color="#FFB040" stop-opacity="0"/></radialGradient>` +
    `<radialGradient id="d-moonl" cx=".35" cy=".35"><stop offset="0" stop-color="#FFFDF2"/><stop offset="1" stop-color="#D6D0BC"/></radialGradient>` +
    `<filter id="d-b4" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="4"/></filter><filter id="d-b1"><feGaussianBlur stdDeviation="1.2"/></filter>` +
    cloudPaint(1, grey, ['d-c']) + `</defs>` +
    `<circle cx="${C}" cy="${C + 3}" r="${RIN + 3}" fill="#000" opacity=".35" filter="url(#d-b4)"/>` +
    `<g clip-path="url(#d-clip)">${wedges}<ellipse cx="${C}" cy="${C}" rx="${RIN}" ry="2.2" fill="#FFD9A0" opacity=".35"/>${st}` +
    `<g opacity="${f2(.75 + .25 * grey)}">${dc}</g><circle cx="${C}" cy="${C}" r="${RIN}" fill="url(#d-vig)"/></g>${ticks}` +
    `<path d="M${C - RIN + 6} ${C - 8}A${RIN - 6} ${RIN - 6} 0 0 1 ${C + RIN - 6} ${C - 8}A${RIN} ${RIN * .62} 0 0 0 ${C - RIN + 6} ${C - 8}Z" fill="url(#d-spec)"/>` +
    `<circle cx="${C}" cy="${C}" r="${RIN + .8}" fill="none" stroke="url(#d-bez)" stroke-width="2.6"/>` +
    `<line x1="${C}" y1="${C}" x2="${f2(bx)}" y2="${f2(by)}" stroke="#fff" stroke-width="1.8" stroke-linecap="round" opacity=".9"/>` +
    `<circle cx="${C}" cy="${C}" r="3.6" fill="#fff"/><circle cx="${C}" cy="${C}" r="1.4" fill="#14213D"/>` +
    `<g transform="translate(${f2(bx)} ${f2(by)})">` +
    `<g opacity="${f2(sunK)}"><circle r="24" fill="url(#d-glow)"/><g class="sk-spin" stroke="#FFD27A" stroke-width="1.4" stroke-linecap="round">${rays}</g>` +
    `<circle r="10" fill="url(#d-sunb)"/><circle cx="-3" cy="-3.5" r="3" fill="#fff" opacity=".6" filter="url(#d-b1)"/></g>` +
    `<g opacity="${f2(1 - sunK)}"><circle r="15" fill="#AFC3FF" opacity=".18" filter="url(#d-b1)"/>${moonDisc(9.5, ms)}</g></g></svg>`;
}

/** A 24px weather icon. */
export function weatherIconSvg(sky: Sky, night: boolean): string {
  const sunG = `<radialGradient id="w-s" cx=".4" cy=".35"><stop offset="0" stop-color="#FFF6C9"/><stop offset=".5" stop-color="#FFC542"/><stop offset="1" stop-color="#F08A1C"/></radialGradient>`;
  const cG = `<linearGradient id="w-c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#B9C6D6"/></linearGradient>`;
  const mG = `<radialGradient id="w-m" cx=".35" cy=".35"><stop offset="0" stop-color="#FFFDF2"/><stop offset="1" stop-color="#CFCAB8"/></radialGradient>`;
  const cloudI = (y = 0, grey = false) => `<g fill="${grey ? '#9AA6B4' : 'url(#w-c)'}" transform="translate(0 ${y})"><ellipse cx="12.5" cy="15" rx="8" ry="3.6"/><circle cx="9.5" cy="13" r="3.4"/><circle cx="13.6" cy="11.2" r="4.4"/></g>`;
  const sunI = (x: number, y: number, r: number) => `<circle cx="${x}" cy="${y}" r="${r * 1.45}" fill="#FFC542" opacity=".25"/><circle cx="${x}" cy="${y}" r="${r}" fill="url(#w-s)"/>`;
  const moonI = (x: number, y: number, r: number) => `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#w-m)"/><circle cx="${x + r * .5}" cy="${y - r * .36}" r="${r * .9}" fill="#1A2546"/>`;
  const svg = (inner: string) => `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><defs>${sunG}${cG}${mG}</defs>${inner}</svg>`;
  const drops = [8.5, 12.5, 16.5].map((x, i) => `<path d="M${x} ${19 + (i % 2)}q-1 1.8 0 2.6q1-.8 0-2.6z" fill="#7FC4F2"/>`).join('');
  switch (sky) {
    case 'clear': return svg(night ? `${moonI(11, 12, 7)}<circle cx="19" cy="5" r=".8" fill="#fff"/><circle cx="20.5" cy="11" r=".5" fill="#fff"/>` : sunI(12, 12, 5.6));
    case 'partly': return svg((night ? moonI(15, 8, 5) : sunI(15.5, 8.5, 4.6)) + cloudI(1.5));
    case 'cloudy': return svg(cloudI(-2, true) + cloudI(1.5));
    case 'fog': return svg(cloudI(-2) + `<g stroke="#C9D4E0" stroke-width="1.6" stroke-linecap="round"><line x1="4" y1="19" x2="20" y2="19"/><line x1="6" y1="22" x2="18" y2="22"/></g>`);
    case 'rain': return svg(cloudI(-1) + drops);
    case 'snow': return svg(cloudI(-1) + [8.5, 12.5, 16.5].map((x, i) => `<circle cx="${x}" cy="${20 + (i % 2)}" r="1.3" fill="#fff"/>`).join(''));
    case 'storm': return svg(cloudI(-1, true) + `<path d="M13 15l-3 5h3l-2 4 5-6h-3l2-3z" fill="#FFD25A"/>`);
  }
}
