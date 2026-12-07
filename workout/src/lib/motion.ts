// Kept for older imports: everything lives in src/motion/tokens.ts now. New code imports from there.
import { duration, ease as E, spring as S, stagger, tween as T, lastTap } from '../motion/tokens';

/** old names -> the token set: standard and decel are `weight`, accel is `lift` */
export const ease = { standard: E.weight, decel: E.weight, accel: E.lift } as const;
export const dur = { xs: duration.instant, s: duration.fast, m: duration.base, l: duration.slow, hero: duration.cinematic } as const;
export const spring = { firm: S.press, soft: S.sheet, heavy: S.heavy, impact: S.stamp } as const;
export const tween = (d: number, e: keyof typeof ease = 'standard', delay = 0) => T(d, e === 'accel' ? 'lift' : 'weight', delay);
export { stagger, lastTap };
