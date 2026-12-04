// The Cold Open vibe's sound and touch: the narrator, the hits and the beds. Static files made once at build time
// (tools/gen-coldopen.mjs). Everything here now speaks through the one sound model (src/lib/sound.ts), so the one
// mute and the one volume apply; this file only decides what the Cold Open plays, and that it plays in that vibe.
import { getState } from '../logic/store';
import { vibeOf } from '../logic/storage';
import { haptic as touch } from '../motion/haptics';
import { audible, prefetch as warm, ready as decoded, sound } from './sound';
import LINES from '../data/narrator.json';

export type VibeSfx = 'drone' | 'tick' | 'heart' | 'rise' | 'hit' | 'slash' | 'click' | 'strike' | 'low' | 'wipe' | 'bed';
export type Line = 'open' | 'set' | 'pr' | 'rest' | 'done' | 'missed';

// two Cold Open names are taken by classic sounds in the catalogue
const NAME: Record<string, string> = { tick: 'cold-tick', click: 'cold-click' };
const named = (n: string) => NAME[n] ?? n;
// the three files that were levelled by ear in the old engine keep their trims; the rest are mastered
const TRIM: Partial<Record<VibeSfx, number>> = { tick: 0.5, click: 0.7, wipe: 0.35 };

const s = () => getState().settings;
export const vibeOn = () => vibeOf(s()) === 'cold';

/** Warm files a moment is about to need (safe before any tap). */
export function prefetch(names: string[]) { warm(names.map(named)); }
export async function ready(names: string[]) { await decoded(names.map(named)); }

/** A one-shot effect. `when` is seconds from now. Returns the sound's length in seconds (0 if silent). `force` plays it outside the Cold Open vibe (a preview). */
export async function vfx(name: VibeSfx | string, opts: { gain?: number; when?: number; force?: boolean } = {}): Promise<number> {
  if (!opts.force && !vibeOn()) return 0;
  return sound(named(name), { gain: (opts.gain ?? 1) * (TRIM[name as VibeSfx] ?? 1), when: opts.when }).length;
}

/** A looping bed with a fade in (seconds). Returns a stop(fadeSeconds) handle. */
export async function loop(name: VibeSfx, fadeIn = 1.2): Promise<(fade?: number) => void> {
  if (!vibeOn()) return () => undefined;
  const p = sound(named(name), { loop: true, fadeIn: fadeIn * 1000 });
  return (fade = 0.8) => p.stop(fade * 1000);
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
/** Speak a line from a group. `gap` is the quiet time required since the last line (seconds). Null when nothing is said. */
export function narrate(group: Line, opts: { when?: number; gap?: number } = {}): string | null {
  if (!vibeOn() || !audible(`${group}-0`)) return null;
  const now = performance.now();
  if (now - lastAt < (opts.gap ?? 2.5) * 1000) return null;
  lastAt = now + (opts.when ?? 0) * 1000;
  const { file, text } = lineFile(group);
  void vfx(file, { when: opts.when, gain: 1 });
  return text;
}

/** Touch. A number or a pattern is the older form; src/motion/haptics.ts is the API (`haptic(kind)`). */
export function haptic(pattern: number | number[] = 12) {
  touch(pattern);
}
