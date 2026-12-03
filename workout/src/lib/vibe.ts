// The Cold Open vibe's sound and touch. Static files made once at build time (tools/gen-coldopen.mjs):
// a designed narrator voice, ElevenLabs sound effects and an original synth bed. Runs on the shared Web Audio
// graph (lib/audio.ts), so the one Volume slider is the master. Plays only in the Cold Open vibe, never when muted.
import { getState } from '../logic/store';
import { vibeOf } from '../logic/storage';
import { audioGraph } from './audio';
import LINES from '../data/narrator.json';

export type VibeSfx = 'drone' | 'tick' | 'heart' | 'rise' | 'hit' | 'slash' | 'click' | 'strike' | 'low' | 'wipe' | 'bed';
export type Line = 'open' | 'set' | 'pr' | 'rest' | 'done' | 'missed';

const LEVEL: Partial<Record<VibeSfx, number>> = { drone: 0.55, bed: 0.4, tick: 0.5, heart: 0.8, rise: 0.6, wipe: 0.35, click: 0.7, strike: 0.6 };
const url = (n: string) => (n === 'bed' ? 'assets/coldopen/bed.mp3' : n.includes('-') ? `assets/coldopen/vo/${n}.mp3` : `assets/coldopen/sfx/${n}.mp3`);

const s = () => getState().settings;
export const vibeOn = () => vibeOf(s()) === 'cold';
const audible = () => vibeOn() && !s().vibeMute;

// raw bytes can be fetched before the first tap; decoding waits for the context
const bytes = new Map<string, Promise<ArrayBuffer | null>>();
const decoded = new Map<string, Promise<AudioBuffer | null>>();
function fetchBytes(n: string) {
  let p = bytes.get(n);
  if (!p) { p = fetch(url(n)).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null); bytes.set(n, p); }
  return p;
}
function buffer(n: string): Promise<AudioBuffer | null> {
  const g = audioGraph();
  if (!g) return Promise.resolve(null);
  let p = decoded.get(n);
  if (!p) {
    // decodeAudioData detaches the buffer, so decode a copy
    p = fetchBytes(n).then((b) => (b ? new Promise<AudioBuffer>((res, rej) => g.ctx.decodeAudioData(b.slice(0), res, rej)) : null)).catch(() => null);
    decoded.set(n, p);
  }
  return p;
}

/** Warm files a moment is about to need (safe before any tap). */
export function prefetch(names: string[]) { names.forEach((n) => void fetchBytes(n)); }
export async function ready(names: string[]) { await Promise.all(names.map(buffer)); }

/** A one-shot effect. `when` is seconds from now. Returns the sound's length in seconds (0 if silent). */
export async function vfx(name: VibeSfx | string, opts: { gain?: number; when?: number; force?: boolean } = {}): Promise<number> {
  if (!opts.force && !audible()) return 0;
  const g = audioGraph();
  if (!g) return 0;
  if (g.ctx.state === 'suspended') await g.ctx.resume().catch(() => undefined);
  const b = await buffer(name);
  if (!b) return 0;
  const src = g.ctx.createBufferSource();
  const gain = g.ctx.createGain();
  const v = (opts.gain ?? 1) * (LEVEL[name as VibeSfx] ?? 1);
  const t0 = g.ctx.currentTime + (opts.when ?? 0), t1 = t0 + b.duration;
  gain.gain.setValueAtTime(0, t0);
  gain.gain.linearRampToValueAtTime(v, t0 + 0.004);
  gain.gain.setValueAtTime(v, Math.max(t0 + 0.004, t1 - 0.015));
  gain.gain.linearRampToValueAtTime(0, t1);
  src.buffer = b;
  src.connect(gain).connect(g.master);
  src.start(t0);
  return b.duration;
}

/** A looping bed with a fade in. Returns a stop(fadeSeconds) handle. */
export async function loop(name: VibeSfx, fadeIn = 1.2): Promise<(fade?: number) => void> {
  const noop = () => undefined;
  if (!audible()) return noop;
  const g = audioGraph();
  if (!g) return noop;
  const b = await buffer(name);
  if (!b) return noop;
  const src = g.ctx.createBufferSource();
  const gain = g.ctx.createGain();
  gain.gain.value = 0;
  src.buffer = b; src.loop = true;
  src.connect(gain).connect(g.master);
  src.start();
  gain.gain.setTargetAtTime(LEVEL[name] ?? 0.5, g.ctx.currentTime, fadeIn / 3);
  let stopped = false;
  return (fade = 0.8) => {
    if (stopped) return; stopped = true;
    gain.gain.cancelScheduledValues(g.ctx.currentTime);
    gain.gain.setTargetAtTime(0, g.ctx.currentTime, fade / 3);
    setTimeout(() => { try { src.stop(); } catch { /* already stopped */ } }, fade * 1000 + 200);
  };
}

// ---- the narrator: never two lines at once, never the same line twice running, and not chatty
const last: Partial<Record<Line, number>> = {};
let lastAt = 0;
const L = LINES as unknown as Record<Line, string[]>;
export function lineFile(group: Line) {
  const n = L[group].length;
  let i = Math.floor(Math.random() * n);
  if (n > 1 && i === last[group]) i = (i + 1) % n;
  last[group] = i;
  return { file: `${group}-${i}`, text: L[group][i] };
}
/** Speak a line from a group. `gap` is the quiet time required since the last line (seconds). */
export function narrate(group: Line, opts: { when?: number; gap?: number } = {}): string | null {
  if (!audible() || s().narrator === false) return null;
  const now = performance.now();
  if (now - lastAt < (opts.gap ?? 2.5) * 1000) return null;
  lastAt = now + (opts.when ?? 0) * 1000;
  const { file, text } = lineFile(group);
  void vfx(file, { when: opts.when, gain: 1 });
  return text;
}

// ---- touch. Android: the vibration API. iPhone (iOS 18+): toggling a native switch control gives a system tick.
let sw: HTMLLabelElement | null = null;
export function haptic(pattern: number | number[] = 12) {
  if (!s().haptics) return;
  try {
    if (navigator.vibrate) { navigator.vibrate(pattern); return; }
    if (!sw) {
      sw = document.createElement('label');
      sw.setAttribute('aria-hidden', 'true');
      sw.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none';
      const input = document.createElement('input');
      input.type = 'checkbox'; input.setAttribute('switch', ''); input.tabIndex = -1;
      sw.appendChild(input);
      document.body.appendChild(sw);
    }
    sw.click();
  } catch { /* no haptics here */ }
}
