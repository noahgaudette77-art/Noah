// The Web Audio graph, and the older call sites (cue, say, ambience) that now speak through src/lib/sound.ts.
//
// One chain for every sound in the app (DESIGN.md section 7):
//
//   voice gain -> channel gain (interface | cues | narrator | room) -> master gain (on or off, times volume) -> out
//
// The context is created on the first user gesture (iOS will not start one earlier) and resumed on every gesture
// after that until it runs, so a context that iOS interrupted (a call, the app switcher) comes back by itself.
// What the gains are set to is decided in one place: soundModel() in src/lib/sound.ts.
import { getState } from '../logic/store';
import { type Channel, CHANNELS, roomTone, sound } from './sound';

export type CueName = 'plate' | 'stamp' | 'flap' | 'tick' | 'chalk' | 'hum' | 'click' | 'tack' | 'whoosh' | 'roll' | 'peel' | 'flare';
export type VoiceName = 'three' | 'two' | 'one' | 'lower' | 'hold' | 'press' | 'last-rep' | 'rest' | 'set-complete' | 'next-exercise';

export interface AudioGraph { ctx: AudioContext; master: GainNode; bus: Record<Channel, GainNode> }

let graph: AudioGraph | null = null;
const ready = new Set<(g: AudioGraph) => void>();

/** Run `fn` with the graph as soon as it exists (at once if it already does). */
export function whenAudio(fn: (g: AudioGraph) => void) { if (graph) fn(graph); else ready.add(fn); }

/** Create the context on a user gesture, and wake it if the system put it to sleep. Safe to call often. */
export function unlockAudio() {
  if (typeof window === 'undefined') return;
  if (!graph) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    let ctx: AudioContext;
    try { ctx = new AC(); } catch { return; }
    const master = ctx.createGain();
    master.gain.value = 0; // silent until the model says otherwise
    master.connect(ctx.destination);
    const bus = {} as Record<Channel, GainNode>;
    for (const c of CHANNELS) { bus[c] = ctx.createGain(); bus[c].connect(master); }
    graph = { ctx, master, bus };
    // iOS: a context only counts as started once something has played inside a gesture
    try { const s = ctx.createBufferSource(); s.buffer = ctx.createBuffer(1, 1, 22050); s.connect(ctx.destination); s.start(0); } catch { /* not needed here */ }
    ready.forEach((fn) => fn(graph!));
    ready.clear();
  }
  if (graph.ctx.state !== 'running') void graph.ctx.resume().catch(() => undefined);
}

/** The shared context and its gains, or null before the first gesture. */
export function audioGraph(): AudioGraph | null {
  unlockAudio();
  return graph;
}
/** The graph if it already exists; never creates one. */
export const audioGraphNow = () => graph;

/** Move the master to a new volume at once (the Volume slider, while it is being dragged). The stored setting is still the truth. */
export function setVolume(v: number) {
  if (graph) graph.master.gain.setTargetAtTime(Math.max(0, Math.min(1, v)), graph.ctx.currentTime, 0.03);
}

// ---- older call sites ----
// The classic cue files were levelled by ear in the old engine; these trims keep them where they sat.
const TRIM: Partial<Record<CueName, number>> = { click: 0.5, roll: 0.5, flare: 0.3, peel: 0.8, plate: 1.4, stamp: 1.4, chalk: 1.4 };

/** A sound effect by its older name. The tick and rest-click switches are applied by sound(). */
export function cue(name: CueName) {
  sound(name, { gain: TRIM[name] ?? 1 });
}

let lastVoice = 0;
/** A coach voice line. Lines never overlap: a new one waits for a short gap. */
export function say(name: VoiceName) {
  const now = performance.now();
  if (now - lastVoice < 350) return;
  lastVoice = now;
  sound(name);
}

/** Warm the sounds a screen is about to use, so the first one lands on time. */
export { prefetch as preload } from './sound';

/** The room-tone bed. Kept for older callers: roomTone.start() and roomTone.stop() in src/lib/sound.ts are the API. */
export async function ambience(want: boolean) {
  if (want && getState().settings.ambience) roomTone.start(); else roomTone.stop();
}

if (typeof document !== 'undefined') {
  // every kind of gesture, because iOS only honours some of them (touchend and click, not touchstart)
  for (const type of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'] as const) {
    document.addEventListener(type, unlockAudio, { capture: true, passive: true });
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && graph && graph.ctx.state !== 'running') void graph.ctx.resume().catch(() => undefined); });
}
