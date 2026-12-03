import { motion, useReducedMotion } from 'framer-motion';
import { useEffect, useRef } from 'react';
import { EXERCISES } from '../data/program';
import { type PR, e1rm } from '../logic/motivation';
import { buzz, play } from '../lib/sfx';
import { dur, tween } from '../lib/motion';
import { getState } from '../logic/store';
import { vibeOf } from '../logic/storage';
import { haptic, narrate, vfx } from '../lib/vibe';
import { Icon } from '../components/Icon';

const fmt = (w: number, r: number) => (w ? `${w} × ${r}` : `${r} reps`);

/** A new best. The screen dims, a gold trophy badge pops, the figure rises in, the previous best beneath it.
 *  Cold Open: a low hit and the narrator. Classic: the chime. Tap anywhere to carry on. */
export function PRMoment({ pr, onDone }: { pr: PR; onDone: () => void }) {
  const reduce = useReducedMotion();
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const cold = vibeOf(getState().settings) === 'cold';
    const a = setTimeout(() => {
      if (cold) { void vfx('hit', { gain: 0.8 }); haptic([30, 50, 70]); narrate('pr', { gap: 0, when: 0.6 }); }
      else { play('pr'); buzz([40, 60, 80]); }
    }, reduce ? 0 : 260);
    const t = setTimeout(() => done.current(), 4200);
    return () => { clearTimeout(a); clearTimeout(t); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const ex = EXERCISES[pr.exerciseId];
  const step = (d: number) => (reduce ? { duration: 0 } : tween(dur.l, 'decel', d));
  return (
    <motion.div role="alertdialog" aria-label={`New best: ${ex.name} ${fmt(pr.set.weight, pr.set.reps)}`} onClick={onDone}
      className="fixed inset-0 z-[80] grid place-items-center bg-[#0A0C1E]/[0.94] px-8 text-center backdrop-blur-md"
      initial={{ opacity: 0 }} animate={{ opacity: 1, transition: tween(dur.m, 'decel') }} exit={{ opacity: 0, transition: tween(dur.m, 'accel') }}>
      <div className="w-full max-w-sm">
        <motion.span className="mx-auto grid h-20 w-20 place-items-center rounded-full bg-caution/15 text-caution" initial={reduce ? false : { scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 380, damping: 18, delay: 0.1 }}>
          <Icon name="trophy" size={40} weight="fill" />
        </motion.span>
        <motion.p className="mt-5 text-[17px] font-semibold text-caution" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={step(0.2)}>New personal best</motion.p>
        <motion.p className="mt-1 text-[22px] font-semibold leading-tight tracking-[-0.02em] text-chalk" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={step(0.25)}>{ex.name}</motion.p>
        <motion.p className="display tnum mt-4 text-[clamp(60px,20vw,96px)] leading-[0.95]" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={step(0.35)}>
          {fmt(pr.set.weight, pr.set.reps)}
        </motion.p>
        <motion.p className="mt-4 text-[14px] text-smoke" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={step(0.9)}>
          Previous {fmt(pr.previous.weight, pr.previous.reps)}{pr.set.weight ? ` · est. max ${Math.round(e1rm(pr.previous))} → ${Math.round(e1rm(pr.set))} lb` : ''}
        </motion.p>
      </div>
    </motion.div>
  );
}
