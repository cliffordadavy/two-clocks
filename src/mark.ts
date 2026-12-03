import { DateTime } from 'luxon';

// The Two Clocks mark: a navy disc holding two small clock faces.
// Each face has real hour and minute hands, so the logo shows the time in your two places.
const FACES = [{ cx: 10, fill: '#B9772A' }, { cx: 20, fill: '#8FC9B7' }];

export function markSvg(): string {
  const face = (f: { cx: number; fill: string }, i: number) => `
    <circle cx="${f.cx}" cy="15" r="6" fill="${f.fill}"/>
    <g class="hand h" data-face="${i}" style="transform-origin:${f.cx}px 15px"><line x1="${f.cx}" y1="15" x2="${f.cx}" y2="11.6"/></g>
    <g class="hand m" data-face="${i}" style="transform-origin:${f.cx}px 15px"><line x1="${f.cx}" y1="15" x2="${f.cx}" y2="10.1"/></g>
    <circle cx="${f.cx}" cy="15" r=".9" fill="#14213D"/>`;
  return `<svg class="mark" viewBox="0 0 30 30" aria-hidden="true" focusable="false"><circle cx="15" cy="15" r="15" fill="#14213D"/>${FACES.map(face).join('')}</svg>`;
}

/** A larger clock face for the floating window, with a seconds hand. */
export function faceSvg(i: number): string {
  const ticks = Array.from({ length: 12 }, (_, k) =>
    `<line class="tick${k % 3 === 0 ? ' q' : ''}" x1="50" y1="${k % 3 === 0 ? 9 : 10}" x2="50" y2="${k % 3 === 0 ? 17 : 14}" transform="rotate(${k * 30} 50 50)"/>`).join('');
  return `<svg class="face f${i}" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
    <circle class="rim" cx="50" cy="50" r="46"/>${ticks}
    <g class="hand h" data-face="${i}" style="transform-origin:50px 50px"><line x1="50" y1="56" x2="50" y2="28"/></g>
    <g class="hand m" data-face="${i}" style="transform-origin:50px 50px"><line x1="50" y1="58" x2="50" y2="15"/></g>
    <g class="hand s" data-face="${i}" style="transform-origin:50px 50px"><line x1="50" y1="62" x2="50" y2="13"/></g>
    <circle class="pin" cx="50" cy="50" r="3.2"/></svg>`;
}

/** Hand angles in degrees for a time: the hour and minute hands move smoothly. */
export function handAngles(t: DateTime): { hour: number; minute: number; second: number } {
  return { hour: ((t.hour % 12) + t.minute / 60) * 30, minute: (t.minute + t.second / 60) * 6, second: t.second * 6 };
}

/** The next angle for a hand that only ever turns forward, so it never spins back at the top of the hour. */
export function forward(prev: number, target: number): number {
  const step = (((target - prev) % 360) + 360) % 360;
  return prev + step;
}

/** Point the hands of face `i` inside `root` at time `t`. */
export function setHands(root: ParentNode, i: number, t: DateTime) {
  const a = handAngles(t);
  root.querySelectorAll<SVGGElement>(`.hand[data-face="${i}"]`).forEach((g) => {
    const target = g.classList.contains('h') ? a.hour : g.classList.contains('m') ? a.minute : a.second;
    const next = forward(Number(g.dataset.deg ?? 0), target);
    g.dataset.deg = String(next);
    g.style.transform = `rotate(${next}deg)`;
  });
}

/**
 * Set the hands to the time now in two zones and keep them moving, once a minute.
 * On first show the hands sweep round from twelve; people who ask for less motion see them still.
 */
export function startMark(root: ParentNode, zones: () => [string, string]): () => void {
  const set = () => {
    const now = DateTime.now();
    zones().forEach((zone, i) => setHands(root, i, now.setZone(zone).set({ second: 0 })));
  };
  requestAnimationFrame(() => requestAnimationFrame(set));
  let timer = window.setTimeout(function tick() {
    set();
    timer = window.setTimeout(tick, 60_000 - (Date.now() % 60_000) + 50);
  }, 60_000 - (Date.now() % 60_000) + 50);
  return set;
}
