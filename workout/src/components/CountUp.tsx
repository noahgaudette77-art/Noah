import { animate, useReducedMotion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { ease } from '../lib/motion';

/** Rolls a number up from zero once, then holds. */
export function CountUp({ to, decimals = 0, duration, delay = 0 }: { to: number; decimals?: number; duration?: number; delay?: number }) {
  const reduce = useReducedMotion();
  const [v, setV] = useState(reduce ? to : 0);
  useEffect(() => {
    if (reduce) { setV(to); return; }
    // bigger numbers roll a little longer (600–900 ms), always decelerating into the final value
    const d = duration ?? Math.min(0.9, 0.6 + Math.log10(Math.max(1, Math.abs(to))) * 0.08);
    const c = animate(0, to, { duration: d, ease: ease.decel, delay, onUpdate: setV });
    return () => c.stop();
  }, [to, duration, delay, reduce]);
  return <span className="tabular-nums">{v.toFixed(decimals)}</span>;
}
