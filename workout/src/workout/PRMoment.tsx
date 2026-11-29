import { motion, useReducedMotion } from 'framer-motion';
import { useEffect, useRef } from 'react';
import { EXERCISES } from '../data/program';
import { type PR, e1rm } from '../logic/motivation';
import { fmtInt, fmtSet } from '../lib/format';
import { buzz, play } from '../lib/sfx';
import { dur, spring, tween } from '../lib/motion';

/** A new best: one card, the number, what it beat. The plate-drop sound and a pulse; tap or wait to continue. */
export function PRMoment({ pr, onDone }: { pr: PR; onDone: () => void }) {
  const reduce = useReducedMotion();
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    play('pr'); buzz([40, 60, 80]);
    const t = setTimeout(() => done.current(), 2600);
    return () => clearTimeout(t);
  }, []);
  const ex = EXERCISES[pr.exerciseId];
  return (
    <motion.div role="alertdialog" aria-label={`New best: ${ex.name} ${fmtSet(pr.set.weight, pr.set.reps)}`} onClick={onDone}
      className="fixed inset-0 z-[80] grid place-items-center bg-soot/90 px-6"
      initial={{ opacity: 0 }} animate={{ opacity: 1, transition: tween(dur.s, 'decel') }} exit={{ opacity: 0, transition: tween(dur.s, 'accel') }}>
      <motion.div className="lit-raised w-full max-w-sm p-6 text-center" initial={reduce ? false : { scale: 0.94, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={reduce ? { duration: 0 } : spring.firm}>
        <p className="label text-amber-core">New best</p>
        <p className="mt-1 font-semibold">{ex.name}</p>
        <p className="t-hero retro mt-3">{fmtSet(pr.set.weight, pr.set.reps)}</p>
        <p className="t-caption mt-3 text-ash">Previous best {fmtSet(pr.previous.weight, pr.previous.reps)}{pr.set.weight ? ` · estimated max ${fmtInt(e1rm(pr.previous))} → ${fmtInt(e1rm(pr.set))} lb` : ''}</p>
      </motion.div>
    </motion.div>
  );
}
