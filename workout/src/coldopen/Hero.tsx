// A hero moment for a new best or a finished session (Cold Open vibe): the chrome blade turns once and settles
// with a light running down its edge. Lazy: three.js and the model load only now. Reduced motion: one still frame.
import { useEffect, useRef } from 'react';
import { useReducedMotion } from 'framer-motion';

export function BladeHero({ className = '' }: { className?: string }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const reduce = useReducedMotion();
  useEffect(() => {
    let dispose = () => {};
    let alive = true;
    void import('./blade').then((m) => {
      if (!alive || !cv.current) return;
      const b = m.mountBlade(cv.current, 'hero', { still: !!reduce });
      dispose = b.dispose;
      void b.ready.then((ok) => ok && alive && b.start());
    });
    return () => { alive = false; dispose(); };
  }, [reduce]);
  return <canvas ref={cv} className={className} aria-hidden="true" />;
}

/** The slice: a red line cuts across and the two halves of a dark cover part, revealing what is underneath. */
export { SliceReveal } from './Slice';
