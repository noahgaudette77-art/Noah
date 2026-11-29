// The rubber stamp (posters only).
import { motion, useReducedMotion } from 'framer-motion';
import type { ReactNode } from 'react';
import { ease } from '../lib/motion';

/** Rubber stamp. `land` animates the thud (scale down onto the paper). */
// The thud: a 110 ms accelerating fall from 1.6x, a ≤ 3 % squash on impact, then rest. Sound and haptic are timed
// to STAMP_IMPACT so they land with the ink, not with the tap.
const STAMP_IMPACT = 0.11;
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
