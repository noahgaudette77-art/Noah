// What is left of the older Iron Room primitives: the small tag the form card uses, and the timing of a set's seal.
import type { ReactNode } from 'react';

/** Seconds from the tap to the moment a logged set's mark lands; sound and haptic are timed to it. */
export const STAMP_IMPACT = 0.11;

/** A quiet tag (the form card's "No film"). `color`, `angle`, `size`, `land` and `delay` are older props and no longer change it. */
export function Stamp({ children, className = '' }: { children: ReactNode; color?: string; angle?: number; size?: number; land?: boolean; delay?: number; className?: string }) {
  return <span aria-hidden="true" className={`stamp ${className}`}>{children}</span>;
}
