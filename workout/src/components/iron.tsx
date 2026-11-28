// IRON ROOM primitives: prints on the wall, Dymo labels, rubber stamps. DESIGN.md §3.
import { motion, useReducedMotion } from 'framer-motion';
import type { CSSProperties, ReactNode } from 'react';
import { dur, ease, tween } from '../lib/motion';

/** A paper print pinned to the wall with masking tape. Never rotated when it holds editable numbers. */
export function Print({ children, className = '', tilt = 0, tape = true, as: As = 'section', style }: { children: ReactNode; className?: string; tilt?: number; tape?: boolean; as?: 'section' | 'div' | 'article'; style?: CSSProperties }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      initial={reduce ? false : { rotate: tilt, y: -4, opacity: 0 }}
      animate={{ rotate: tilt, y: 0, opacity: 1 }}
      transition={tween(dur.m, 'decel')}
      style={{ transformOrigin: '50% 0%', ...style }}
      className={className}
    >
      <As className={`print ${tape ? 'tape' : ''} h-full`}>{children}</As>
    </motion.div>
  );
}

export function Dymo({ children, tone, className = '' }: { children: ReactNode; tone?: 'amber'; className?: string }) {
  return <span className={`dymo ${tone ?? ''} ${className}`}>{children}</span>;
}

/** Rubber stamp. `land` animates the thud (scale down onto the paper). */
// The thud: a 110 ms accelerating fall from 1.6x, a ≤ 3 % squash on impact, then rest. Sound and haptic are timed
// to STAMP_IMPACT so they land with the ink, not with the tap.
export const STAMP_IMPACT = 0.11;
export function Stamp({ children, color = 'var(--stamp)', angle = -8, size = 44, land, delay = 0, className = '' }: { children: ReactNode; color?: string; angle?: number; size?: number; land?: boolean; delay?: number; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <motion.span
      aria-hidden="true"
      className={`stamp ${className}`}
      style={{ color, fontSize: size, rotate: angle }}
      initial={land && !reduce ? { scale: 1.6, opacity: 0 } : false}
      animate={land && !reduce ? { scale: [1.6, 0.97, 1], opacity: [0, 0.92, 0.92] } : { scale: 1, opacity: 0.92 }}
      transition={land && !reduce ? { duration: 0.24, times: [0, STAMP_IMPACT / 0.24, 1], ease: [ease.accel, ease.decel], delay } : { duration: 0 }}
    >
      {children}
    </motion.span>
  );
}

/** Big 1980s gym lettering with the triple stripe under it. Decorative: pair it with a real heading. */
export function WallText({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div aria-hidden="true">
      <p className={`wallpaint retro uppercase ${className}`}>{children}</p>
      <div className="stripes mt-2 w-[min(70%,320px)]" />
    </div>
  );
}
