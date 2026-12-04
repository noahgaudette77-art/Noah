// MOTION TOKENS: the only source of durations, curves and springs in the app (DESIGN.md, section 6).
// Nothing hand-tunes its own timing: import from here, or use the mirrored CSS variables in
// src/motion/motion.css (--dur-*, --ease-*), which a test keeps in step with this file.
//
// How to choose:
//   instant   a press, a toggle: feedback that must land with the finger
//   fast      small state changes and anything leaving
//   base      the tab cut, chips, rows: the everyday move
//   slow      push and pop with a shared element, sheets
//   cinematic session start, a record, the Cold Open: once in a while, on purpose
//
//   ease.cut     the blade: slow in, violent through the middle, a dead stop. Wipes, anything that divides.
//   ease.weight  iron being set down: fast off the mark, a long settle. Things arriving.
//   ease.lift    weight, mirrored: slow to start, then gone. Things leaving (always at `fast`).
//
//   spring.press  a control springing back under the finger (one small overshoot)
//   spring.sheet  sheets and swipes; pass the release velocity in and it carries through
//   spring.heavy  needles, medals: slow, no overshoot
//   spring.stamp  a seal hitting paper: one overshoot of at most 4%
import type { Transition } from 'framer-motion';

/** seconds (framer-motion's unit) */
export const duration = { instant: 0.09, fast: 0.16, base: 0.26, slow: 0.48, cinematic: 0.9 } as const;
/** the same in milliseconds, for the Web Animations API and timers */
export const ms = { instant: 90, fast: 160, base: 260, slow: 480, cinematic: 900 } as const;

type Bezier = readonly [number, number, number, number];
export const ease = {
  cut: [0.83, 0, 0.17, 1],
  weight: [0.22, 1, 0.36, 1],
  lift: [0.64, 0, 0.78, 0],
} as const satisfies Record<string, Bezier>;
export const cssEase = (k: keyof typeof ease) => `cubic-bezier(${ease[k].join(', ')})`;

/** damping = 2 * zeta * sqrt(stiffness * mass) */
const sp = (stiffness: number, zeta: number, mass = 1): Transition => ({ type: 'spring', stiffness, mass, damping: 2 * zeta * Math.sqrt(stiffness * mass) });
export const spring = {
  press: sp(520, 0.74),
  sheet: sp(300, 0.86),
  heavy: sp(90, 0.92, 1.2),
  stamp: sp(700, 0.72, 0.6),
} as const;

/** A timed move: `tween('base', 'weight')`, with an optional delay in seconds. */
export const tween = (d: keyof typeof duration | number, e: keyof typeof ease = 'weight', delay = 0): Transition =>
  ({ duration: typeof d === 'number' ? d : duration[d], ease: [...ease[e]] as [number, number, number, number], delay });

/** Stagger: 40 ms a step, 6 steps at most (240 ms). Longer lists arrive as a group after that. */
export const STAGGER_STEP = 0.04;
export const STAGGER_MAX = 6;
export const stagger = (i: number) => Math.min(i, STAGGER_MAX) * STAGGER_STEP;

/** The blade's angle off vertical, in degrees, shared by every cut. */
export const CUT_ANGLE = 12;

/** True when the person asked for less motion. Read it at the moment of use, not once at load. */
export const reducedMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Where the last tap landed (viewport px): moves grow out of the thing you touched. */
export const lastTap = { x: typeof window !== 'undefined' ? window.innerWidth / 2 : 0, y: typeof window !== 'undefined' ? window.innerHeight * 0.6 : 0 };
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', (e) => { lastTap.x = e.clientX; lastTap.y = e.clientY; }, { capture: true, passive: true });
}
