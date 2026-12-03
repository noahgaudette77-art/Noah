// A hero moment for a new best or a finished session (Cold Open vibe): the chrome blade turns once and settles
// with a light running down its edge. Lazy: three.js and the model load only now. Reduced motion: one still frame.
import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';

/** `after` (ms): mount the WebGL scene only once a slice has finished, so its first-frame shader compile never
 *  lands in the middle of the transition. The model itself is fetched straight away. */
export function BladeHero({ className = '', after = 0 }: { className?: string; after?: number }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(false);
  useEffect(() => {
    let dispose = () => {};
    let alive = true;
    const mod = import('./blade');
    void mod.then((m) => m.preloadBlade());
    const t = setTimeout(() => void mod.then((m) => {
      if (!alive || !cv.current) return;
      const b = m.mountBlade(cv.current, 'hero', { still: !!reduce });
      dispose = b.dispose;
      void b.ready.then((ok) => { if (ok && alive) { b.start(); setShown(true); } });
    }), reduce ? 0 : after);
    return () => { alive = false; clearTimeout(t); dispose(); };
  }, [reduce, after]);
  return <canvas ref={cv} className={`${className} transition-opacity duration-700 ${shown ? 'opacity-100' : 'opacity-0'}`} aria-hidden="true" />;
}

/** Fetch three.js, the blade model and the HDRI in the background (during a workout), so a hero moment is instant. */
export function prewarmBlade() { void import('./blade').then((m) => m.preloadBlade()); }

/** The slice: a red line cuts across and the two halves of a dark cover part, revealing what is underneath. */
export { SliceReveal } from './Slice';
