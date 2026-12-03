// Alarm sounds, made in the browser with Web Audio, so there are no sound files to load.
export type SoundName = 'chime' | 'bell' | 'beep';
export const SOUNDS: { id: SoundName; name: string }[] = [
  { id: 'chime', name: 'Soft chime' },
  { id: 'bell', name: 'Bell' },
  { id: 'beep', name: 'Alarm beep' },
];

type Note = { at: number; freq: number; len: number; type: OscillatorType; gain: number };

const PATTERNS: Record<SoundName, Note[]> = {
  chime: [
    { at: 0, freq: 659.25, len: 1.4, type: 'sine', gain: 0.32 },
    { at: 0.32, freq: 987.77, len: 1.8, type: 'sine', gain: 0.28 },
  ],
  bell: [
    { at: 0, freq: 880, len: 2.2, type: 'triangle', gain: 0.3 },
    { at: 0, freq: 1760, len: 1.2, type: 'sine', gain: 0.12 },
    { at: 0, freq: 2637, len: 0.6, type: 'sine', gain: 0.06 },
  ],
  beep: [0, 0.22, 0.44, 0.66].map((at) => ({ at, freq: 1046.5, len: 0.12, type: 'square' as OscillatorType, gain: 0.12 })),
};

/** One sound player per window. Call `unlock` from a click, so the browser lets it play later. */
export function soundPlayer(win: Window) {
  let ctx: AudioContext | null = null;
  let loop = 0;
  let stopAt = 0;
  const audio = () => {
    const AC = (win as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext
      ?? (win as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx ??= new AC();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  };
  const play = (name: SoundName) => {
    const c = audio();
    if (!c) return;
    const t0 = c.currentTime + 0.02;
    for (const n of PATTERNS[name]) {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = n.type;
      osc.frequency.value = n.freq;
      // A quick rise and a long, gentle fade, so it rings rather than clicks.
      g.gain.setValueAtTime(0.0001, t0 + n.at);
      g.gain.exponentialRampToValueAtTime(n.gain, t0 + n.at + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + n.at + n.len);
      osc.connect(g).connect(c.destination);
      osc.start(t0 + n.at);
      osc.stop(t0 + n.at + n.len + 0.05);
    }
  };
  const stop = () => { win.clearInterval(loop); loop = 0; };
  return {
    unlock: () => { audio(); },
    play,
    /** Play again every two seconds until stopped, for at most `seconds`. */
    ring(name: SoundName, seconds = 60) {
      stop();
      play(name);
      stopAt = Date.now() + seconds * 1000;
      loop = win.setInterval(() => (Date.now() > stopAt ? stop() : play(name)), 2000);
    },
    stop,
    get ringing() { return loop !== 0; },
  };
}
