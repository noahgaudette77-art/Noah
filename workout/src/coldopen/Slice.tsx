// The slice transition used inside the app (PR, session complete): a dark cover is cut by a red diagonal and its
// two halves slide apart. Pure DOM and transforms; reduced motion shows nothing (the content is simply there).
import { motion, useReducedMotion } from 'framer-motion';
import { useEffect, useState } from 'react';

const CURVE = [0.72, 0, 0.12, 1] as const;

export function SliceReveal({ delay = 0, tone = '#050405', onCut }: { delay?: number; tone?: string; onCut?: () => void }) {
  const reduce = useReducedMotion();
  const [gone, setGone] = useState(false);
  useEffect(() => {
    if (reduce) return;
    const a = setTimeout(() => onCut?.(), (delay + 0.12) * 1000);
    const b = setTimeout(() => setGone(true), (delay + 1.3) * 1000);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (reduce || gone) return null;
  const t = { duration: 0.95, delay: delay + 0.14, ease: CURVE };
  return (
    <div className="pointer-events-none fixed inset-0 z-[95]" aria-hidden="true">
      <motion.div className="absolute inset-0" style={{ background: tone, clipPath: 'polygon(0 0, 100% 0, 100% 34%, 0 58%)' }}
        initial={{ x: 0, y: 0 }} animate={{ x: '-12%', y: '-75%' }} transition={t} />
      <motion.div className="absolute inset-0" style={{ background: tone, clipPath: 'polygon(0 58%, 100% 34%, 100% 100%, 0 100%)' }}
        initial={{ x: 0, y: 0 }} animate={{ x: '12%', y: '75%' }} transition={t} />
      <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none">
        <motion.line x1="104" y1="33.8" x2="-4" y2="58.2" stroke="#FF2A2F" strokeWidth="2" vectorEffect="non-scaling-stroke"
          style={{ filter: 'drop-shadow(0 0 6px rgba(255,30,40,0.9))' }}
          initial={{ pathLength: 0, opacity: 1 }} animate={{ pathLength: 1, opacity: [1, 1, 0] }}
          transition={{ pathLength: { duration: 0.12, delay, ease: [0.5, 0, 0.9, 0.4] }, opacity: { duration: 0.6, delay, times: [0, 0.4, 1] } }} />
      </svg>
    </div>
  );
}
