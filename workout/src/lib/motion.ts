// Motion tokens. Every animation in the app uses these; nothing hand-tunes its own curve.
// Easing (Material 3 family): standard for on-screen moves, decelerate for things arriving, accelerate for leaving.
// Durations scale with the size of what moves: small 100–250 ms, medium 250–400, large 400–600, hero ≤ 900.
// Springs are well damped; only `impact` (stamps) may overshoot, by ≤ 4 % (damping ratio ≈ 0.72).
import type { Transition } from 'framer-motion';

export const ease = {
  standard: [0.2, 0, 0, 1],
  decel: [0.05, 0.7, 0.1, 1],
  accel: [0.3, 0, 0.8, 0.15],
} as const satisfies Record<string, [number, number, number, number]>;

export const dur = { xs: 0.1, s: 0.18, m: 0.32, l: 0.48, hero: 0.9 } as const;

/** damping = 2·ζ·√(k·m) */
const sp = (stiffness: number, zeta: number, mass = 1): Transition => ({ type: 'spring', stiffness, mass, damping: 2 * zeta * Math.sqrt(stiffness * mass) });
export const spring = {
  /** small UI pieces: tabs, chips, checks (ζ 0.9, no visible overshoot) */
  firm: sp(420, 0.9),
  /** larger surfaces: sheets, panels, prints (ζ 0.88) */
  soft: sp(240, 0.88),
  /** big, heavy things: the scale needle (ζ 0.88, slow) */
  heavy: sp(60, 0.88, 0.9),
  /** stamp impact only: one overshoot ≤ 4 % (ζ 0.72) */
  impact: sp(700, 0.72, 0.6),
} as const;

export const tween = (d: number, e: keyof typeof ease = 'standard', delay = 0): Transition => ({ duration: d, ease: ease[e], delay });

/** Stagger: 40 ms per item, capped at 8 items (≤ 320 ms total). */
export const stagger = (i: number) => Math.min(i, 7) * 0.04;

/** Where the last tap landed (viewport px): transitions grow out of the thing you touched. */
export const lastTap = { x: typeof window !== 'undefined' ? window.innerWidth / 2 : 0, y: typeof window !== 'undefined' ? window.innerHeight * 0.6 : 0 };
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', (e) => { lastTap.x = e.clientX; lastTap.y = e.clientY; }, { capture: true, passive: true });
}
