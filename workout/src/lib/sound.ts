// SOUND: one model (DESIGN.md section 7). Everything audible in the app goes through sound(name).
//
//   master (on or off, one volume)  ->  channel (interface | cues | narrator | room)  ->  the sound's own gain
//
// The catalogue is src/data/sounds.json: { src, channel, gain, loop? } by name. The files are already mastered to
// their channel's level (interface -20 LUFS, cues -18, narrator -16, beds -28), so a channel's gain is only ever
// the person's choice: 1 or 0 today. Nothing is fetched at start; the interface set is fetched on the first
// pointerdown and everything else the first time it is asked for. A name that is not in the catalogue, a file
// that fails to load and a muted channel are all the same thing: silence, never an error.
//
// THE MODEL AND THE STORED SETTINGS. Older versions grew two sound systems with their own switches. They are read
// as one model here, and no stored field was renamed or removed (src/logic/storage.ts is unchanged):
//
//   master on      vibe 'cold' (the default): !vibeMute, so missing is on (storage.ts documents it, and every
//                  backup older than that key stores audio: false, the Iron Room's default)   vibe 'classic': audio
//   master volume  volume
//   narrator       vibe 'cold': narrator !== false             vibe 'classic': voice
//   room           ambience
//   interface, cues  always on (two finer switches inside interface: `ticks` for the tempo tick, `flips` for the
//                  per-second rest click)
//   sound          the v2 master: read by nothing since the Iron Room, left as stored
//
// Write through soundPatch so both older fields of a pair agree from then on:
//   update settings with soundPatch.master(false)   ->  { audio: false, vibeMute: true }
import SOUNDS from '../data/sounds.json';
import { getState, subscribe } from '../logic/store';
import { type Settings, vibeOf } from '../logic/storage';
import { ms } from '../motion/tokens';
import { type AudioGraph, audioGraph, audioGraphNow, whenAudio } from './audio';

export type Channel = 'interface' | 'cues' | 'narrator' | 'room';
export const CHANNELS: readonly Channel[] = ['interface', 'cues', 'narrator', 'room'];
export type SoundName = keyof typeof SOUNDS;
type Entry = { src: string; channel: Channel; gain: number; loop?: boolean };
const TABLE = SOUNDS as Record<string, Entry>;

export interface SoundModel {
  /** the one mute */
  on: boolean;
  /** the one volume, 0 to 1 */
  volume: number;
  /** gain per channel, 0 to 1 */
  channels: Record<Channel, number>;
  /** inside interface: the tempo tick */
  ticks: boolean;
  /** inside interface: the click on each second of rest */
  restClicks: boolean;
}

const unit = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : fallback);

/**
 * The stored settings, read as the one model. Pure: the same settings always give the same model, and reading them
 * never writes. In the Cold Open the master is vibeMute, and missing means on, as src/logic/storage.ts documents.
 * `audio: false` is not read there: it is the stored default of every install and every older backup, so it cannot
 * say the person chose silence, and reading it as off would mute the owner's Cold Open without their asking. A
 * sound-off chosen with the switch writes both fields (soundPatch.master), so it holds in either vibe.
 */
export function soundModel(s: Settings): SoundModel {
  const cold = vibeOf(s) === 'cold';
  return {
    on: cold ? !s.vibeMute : !!s.audio,
    volume: unit(s.volume, 0.7),
    channels: {
      interface: 1,
      cues: 1,
      narrator: (cold ? s.narrator !== false : s.voice !== false) ? 1 : 0,
      room: s.ambience !== false ? 1 : 0,
    },
    ticks: s.ticks !== false,
    restClicks: s.flips !== false,
  };
}

/** What to store for a change to the model. Each returns a partial Settings to merge; nothing else is touched. */
export const soundPatch = {
  master: (on: boolean): Partial<Settings> => ({ audio: on, vibeMute: !on }),
  volume: (v: number): Partial<Settings> => ({ volume: unit(v, 0.7) }),
  narrator: (on: boolean): Partial<Settings> => ({ voice: on, narrator: on }),
  room: (on: boolean): Partial<Settings> => ({ ambience: on }),
  ticks: (on: boolean): Partial<Settings> => ({ ticks: on }),
  restClicks: (on: boolean): Partial<Settings> => ({ flips: on }),
};

/** the finer switches inside the interface channel */
const GATE: Record<string, 'ticks' | 'restClicks'> = { tick: 'ticks', 'tick-low': 'ticks', 'tick-high': 'ticks', flap: 'restClicks', count: 'restClicks', 'rest-tick': 'restClicks' };

const model = () => soundModel(getState().settings);
/** True when `name` would be heard right now (it exists, the master is on, its channel and switch are on). */
export function audible(name: string, m: SoundModel = model()): boolean {
  const e = TABLE[name];
  if (!e || !m.on || !(m.volume > 0) || !(m.channels[e.channel] > 0)) return false;
  const gate = GATE[name];
  return !gate || m[gate];
}

// ---- files: bytes can be fetched before any gesture; decoding waits for the context ----
const bytes = new Map<string, Promise<ArrayBuffer | null>>();
const buffers = new Map<string, Promise<AudioBuffer | null>>();
function fetchBytes(src: string) {
  let p = bytes.get(src);
  if (!p) {
    p = fetch(src).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
    bytes.set(src, p);
    // a failed fetch is forgotten, so the next ask tries again (the gym's signal comes and goes)
    void p.then((b) => { if (!b) bytes.delete(src); });
  }
  return p;
}
function decode(src: string, g: AudioGraph): Promise<AudioBuffer | null> {
  let p = buffers.get(src);
  if (!p) {
    // decodeAudioData detaches its input, so it gets a copy; the callback form is the one every Safari has
    p = fetchBytes(src).then((b) => (b ? new Promise<AudioBuffer>((res, rej) => { void g.ctx.decodeAudioData(b.slice(0), res, rej); }) : null)).catch(() => null);
    buffers.set(src, p);
    void p.then((b) => { if (!b) buffers.delete(src); });
  }
  return p;
}

/** Warm sounds a moment is about to need. Safe before any tap (it fetches; decoding happens once audio is unlocked). */
export function prefetch(names: readonly string[]) {
  const g = audioGraphNow();
  for (const n of names) {
    const e = TABLE[n];
    if (!e) continue;
    if (g) void decode(e.src, g); else void fetchBytes(e.src);
  }
}
/** Resolves when every named sound is decoded and can start on time. */
export async function ready(names: readonly string[]) {
  const g = audioGraph();
  if (!g) return;
  await Promise.all(names.map((n) => (TABLE[n] ? decode(TABLE[n].src, g) : null)));
}

// ---- the gain chain follows the model ----
let wired = false;
let lastKey = '';
let lastOn = false;
function apply(g: AudioGraph, m: SoundModel, glide = 0.03) {
  const t = g.ctx.currentTime;
  const set = (p: AudioParam, v: number) => { if (glide > 0) p.setTargetAtTime(v, t, glide); else p.setValueAtTime(v, t); };
  set(g.master.gain, m.on ? m.volume : 0);
  for (const c of CHANNELS) set(g.bus[c].gain, m.channels[c]);
}
/** the sounds a tap can ask for: fetched on the first pointerdown, and again whenever sound is switched on */
const FIRST = ['ui-tick', 'ui-press', 'ui-toggle-on', 'ui-toggle-off', 'ui-nav', 'ui-sheet'];
function wire() {
  if (wired || typeof window === 'undefined') return;
  wired = true;
  const first = model();
  lastKey = JSON.stringify(first);
  lastOn = first.on;
  whenAudio((g) => { apply(g, model(), 0); syncTone(); });
  subscribe(() => {
    const m = model();
    const key = JSON.stringify(m);
    if (key === lastKey) return;
    const was = lastOn;
    lastKey = key;
    lastOn = m.on;
    const g = audioGraphNow();
    if (g) apply(g, m);
    if (m.on && !was) prefetch(FIRST);
    syncTone();
  });
  document.addEventListener('visibilitychange', syncTone);
}

/** Call once at start (src/main.tsx): follows the settings, and fetches the interface sounds on the first pointerdown,
 *  in a task of its own right after it (six requests are a few milliseconds the tap's own task does not need: a sound
 *  the tap asks for fetches itself, and a finger is on the glass for a hundred before its click asks for the next). */
export function installSound() {
  wire();
  if (typeof window === 'undefined') return;
  window.addEventListener('pointerdown', () => { if (model().on) soon(() => prefetch(FIRST)); }, { capture: true, passive: true, once: true });
}
/** `f` in a task of its own, posted on a message channel (a timer is held back during a touch) */
function soon(f: () => void) {
  if (typeof MessageChannel === 'undefined') { setTimeout(f, 0); return; }
  const ch = new MessageChannel();
  ch.port1.onmessage = () => { ch.port1.close(); f(); };
  ch.port2.postMessage(null);
}

// ---- playing ----
export interface SoundOptions {
  /** multiplies the catalogue gain (default 1) */
  gain?: number;
  /** seconds from now */
  when?: number;
  /** loop until stopped (the catalogue's `loop` is the default) */
  loop?: boolean;
  /** fade in, in ms (loops only; default `slow`) */
  fadeIn?: number;
}
export interface Playing {
  /** stop it, fading over `fadeMs` (default: 30 ms for a one-shot, `slow` for a loop) */
  stop(fadeMs?: number): void;
  /** the sound's length in seconds once it has started; 0 if it stayed silent */
  length: Promise<number>;
}
const SILENT: Playing = { stop() { /* nothing playing */ }, length: Promise.resolve(0) };

let asked = 0;
/** How many sounds have been asked for since load (src/motion/press.ts uses it so a tap never plays two). */
export const soundCount = () => asked;

const lastAt = new Map<string, number>();
/** the same sound twice inside this many ms is one sound */
const THROTTLE = 40;

/**
 * Play a sound from the catalogue. Returns at once; the sound starts as soon as its file is decoded (within a
 * frame once it has been played or prefetched before). Unknown names and muted channels are silent.
 */
export function sound(name: SoundName | (string & {}), opts: SoundOptions = {}): Playing {
  const e = TABLE[name];
  if (!e) return SILENT;
  asked++;
  wire();
  if (!audible(name)) return SILENT;
  const loop = opts.loop ?? !!e.loop;
  const now = typeof performance !== 'undefined' ? performance.now() : 0;
  if (!loop && !opts.when) {
    if (now - (lastAt.get(name) ?? -1e9) < THROTTLE) return SILENT;
    lastAt.set(name, now);
  }
  const g = audioGraph();
  if (!g) return SILENT;

  let stopped = false;
  let voice: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  const stop = (fadeMs = loop ? ms.slow : 30) => {
    if (stopped) return;
    stopped = true;
    if (!voice) return;
    const { src, gain } = voice;
    const t = g.ctx.currentTime, f = Math.max(0.005, fadeMs / 1000);
    try {
      gain.gain.cancelScheduledValues(t);
      gain.gain.setValueAtTime(gain.gain.value, t);
      gain.gain.linearRampToValueAtTime(0, t + f);
      src.stop(t + f + 0.02);
    } catch { /* already stopped */ }
  };
  const length = (async () => {
    if (g.ctx.state !== 'running') {
      const woke = g.ctx.resume().then(() => true, () => false);
      // a one-shot that cannot start now is dropped: a tick that arrives a second late is worse than none
      if (!(loop ? await woke : await Promise.race([woke, new Promise<boolean>((r) => setTimeout(() => r(false), 200))])) || (g.ctx.state as string) !== 'running') return 0;
    }
    const b = await decode(e.src, g);
    if (!b || stopped) return 0;
    const src = g.ctx.createBufferSource();
    const gain = g.ctx.createGain();
    const v = Math.max(0, (opts.gain ?? 1) * (e.gain ?? 1));
    const t0 = g.ctx.currentTime + Math.max(0, opts.when ?? 0);
    src.buffer = b;
    if (loop) {
      src.loop = true;
      gain.gain.setValueAtTime(0, t0);
      gain.gain.linearRampToValueAtTime(v, t0 + Math.max(0.01, (opts.fadeIn ?? ms.slow) / 1000));
    } else {
      // 4 ms in and 12 ms out: no click at either edge of the sample
      const t1 = t0 + b.duration;
      gain.gain.setValueAtTime(0, t0);
      gain.gain.linearRampToValueAtTime(v, t0 + 0.004);
      gain.gain.setValueAtTime(v, Math.max(t0 + 0.004, t1 - 0.012));
      gain.gain.linearRampToValueAtTime(0, t1);
    }
    src.connect(gain).connect(g.bus[e.channel]);
    src.start(t0);
    voice = { src, gain };
    return b.duration;
  })().catch(() => 0);
  return { stop, length };
}

// ---- the room bed ----
let tone: Playing | null = null;
let toneWanted = false;
function syncTone() {
  const should = toneWanted && audible('room-tone') && (typeof document === 'undefined' || !document.hidden);
  if (should && !tone) {
    const p = sound('room-tone', { loop: true, fadeIn: ms.slow });
    tone = p === SILENT ? null : p;
  } else if (!should && tone) {
    tone.stop(ms.slow);
    tone = null;
  }
}
/**
 * The room tone under a session. start() and stop() fade over `slow` (480 ms). It only sounds while the master and
 * the room channel are on, and it rests while the app is in the background.
 */
export const roomTone = {
  start() { toneWanted = true; wire(); syncTone(); },
  stop() { toneWanted = false; syncTone(); },
  /** true while the bed is sounding */
  get playing() { return !!tone; },
};
