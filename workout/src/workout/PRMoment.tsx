import { motion, useReducedMotion } from 'framer-motion';
import { useEffect, useRef } from 'react';
import { EXERCISES } from '../data/program';
import { type PR, e1rm } from '../logic/motivation';
import { buzz, play } from '../lib/sfx';
import { dur, tween } from '../lib/motion';
import { getState } from '../logic/store';
import { vibeOf } from '../logic/storage';
import { haptic, narrate, vfx } from '../lib/vibe';

const fmt = (w: number, r: number) => (w ? `${w} × ${r}` : `${r} reps`);

/** A new best. The room goes dark, a red rule draws, the figure sets in the Didone, the previous best beneath it.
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
      className="fixed inset-0 z-[80] grid place-items-center bg-[#0B0A09]/[0.97] px-8 text-center"
      initial={{ opacity: 0 }} animate={{ opacity: 1, transition: tween(dur.m, 'decel') }} exit={{ opacity: 0, transition: tween(dur.m, 'accel') }}>
      <div className="w-full max-w-sm">
        <motion.p className="eyebrow text-red" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={step(0.15)}>New best</motion.p>
        <motion.p className="display mt-5 text-[30px] leading-tight text-ash" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={step(0.25)}>{ex.name}</motion.p>
        <motion.p className="display tnum mt-6 text-[clamp(64px,22vw,104px)] leading-[0.9]" initial={{ opacity: 0, y: 10, filter: 'blur(6px)' }} animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }} transition={step(0.4)}>
          {fmt(pr.set.weight, pr.set.reps)}
        </motion.p>
        <motion.span className="mx-auto mt-7 block h-[1.5px] w-12 origin-center bg-red" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={step(0.7)} aria-hidden="true" />
        <motion.p className="mono mt-6 text-[12.5px] text-smoke" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={step(0.9)}>
          Previous {fmt(pr.previous.weight, pr.previous.reps)}{pr.set.weight ? ` · est. max ${Math.round(e1rm(pr.previous))} → ${Math.round(e1rm(pr.set))} lb` : ''}
        </motion.p>
      </div>
    </motion.div>
  );
}
