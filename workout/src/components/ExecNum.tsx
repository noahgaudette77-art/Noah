// A figure for the executive layer: counts up slowly and exactly (1.4 s, no overshoot), in the serif when the layer
// is on. Reduced motion shows the final value at once.
import { animate, useReducedMotion } from 'framer-motion';
import { useEffect, useState } from 'react';

export function ExecNum({ value, decimals = 0, className = '', delay = 0, suffix = '' }: { value: number; decimals?: number; className?: string; delay?: number; suffix?: string }) {
  const reduce = useReducedMotion();
  const [v, setV] = useState(reduce ? value : 0);
  useEffect(() => {
    if (reduce) { setV(value); return; }
    const c = animate(0, value, { duration: 1.4, ease: [0.2, 0, 0, 1], delay, onUpdate: setV });
    return () => c.stop();
  }, [value, delay, reduce]);
  return <span className={`serif-num ${className}`}>{v.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}{suffix}</span>;
}
