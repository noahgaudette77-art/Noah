import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { buzz, play } from '../lib/sfx';
import { dur, tween } from '../lib/motion';

/** Full-screen 3-2-1, then calls onDone. Esc or tap cancels. */
export function Countdown({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const [n, setN] = useState(3);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (n === 0) { play('go'); buzz(40); const t = setTimeout(() => done.current(), 380); return () => clearTimeout(t); }
    play('count'); buzz(18);
    const t = setTimeout(() => setN((x) => x - 1), 820);
    return () => clearTimeout(t);
  }, [n]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onCancel();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onCancel]);
  return (
    <motion.div role="dialog" aria-modal="true" aria-label="Get ready" className="fixed inset-0 z-[70] grid place-items-center bg-void/92 backdrop-blur-md"
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onCancel}>
      <div className="pointer-events-none absolute inset-0" style={{ background: 'radial-gradient(40% 35% at 50% 50%, rgba(232,134,47,0.22), transparent 70%)' }} />
      <AnimatePresence mode="popLayout">
        <motion.span key={n} className={`t-hero relative ${n ? 'text-chalk' : 'text-ember'}`} style={{ fontSize: n ? '46vh' : '28vh', lineHeight: 1 }}
          initial={{ scale: 1.3, opacity: 0 }} animate={{ scale: 1, opacity: 1, transition: tween(dur.m, 'decel') }} exit={{ scale: 0.86, opacity: 0, transition: tween(dur.s, 'accel') }}
          aria-live="assertive">
          {n || 'Go'}
        </motion.span>
      </AnimatePresence>
      <p className="label absolute bottom-[calc(32px+var(--safe-b))]">Tap to cancel</p>
    </motion.div>
  );
}
