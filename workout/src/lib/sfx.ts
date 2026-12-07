// Older call sites (play, buzz), kept so screens do not change: they speak through the one sound model
// (src/lib/sound.ts) and the one haptics call (src/motion/haptics.ts). New code calls sound() and haptic().
import { haptic } from '../motion/haptics';
import { cue } from './audio';
import { sound } from './sound';

export type Sfx = 'set-done' | 'rest-done' | 'start' | 'pr' | 'tick-low' | 'tick-high' | 'count' | 'go' | 'press' | 'tack' | 'whoosh' | 'roll' | 'peel' | 'flare';

/** Plays a sound by its older name. Whether it is heard is the sound model's decision, nowhere else. */
export function play(name: Sfx) {
  switch (name) {
    // `press` is a narrator line in the catalogue; the click is `sfx-press`
    case 'press': sound('sfx-press'); break;
    // the classic cue files keep their old trims
    case 'tack': case 'whoosh': case 'roll': case 'peel': case 'flare': cue(name); break;
    // set-done, rest-done, start, pr, go, count and the ticks are catalogue names
    default: sound(name);
  }
}

/** A vibration pattern in ms (a number, or on / off / on...). Routed to haptic(): the pattern where vibration exists, the nearest kind on iPhone. */
export function buzz(pattern: number | number[]) {
  haptic(pattern);
}
