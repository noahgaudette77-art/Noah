import { motion, useReducedMotion } from 'framer-motion';
import { useEffect, useRef } from 'react';
import { STAMP_IMPACT, Stamp } from '../components/iron';
import { shake } from '../lib/fx';
import { EXERCISES } from '../data/program';
import { type PR, e1rm } from '../logic/motivation';
import { buzz, play } from '../lib/sfx';
import { ease } from '../lib/motion';
import { getState } from '../logic/store';
import { vibeOf } from '../logic/storage';
import { haptic, narrate, vfx } from '../lib/vibe';
import { BladeHero, SliceReveal } from '../coldopen/Hero';

/** Cold Open vibe: the slice, the blade turning in the light, the figure on card stock, the narrator. */
function ColdPR({ pr, onDone }: { pr: PR; onDone: () => void }) {
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => { const t = setTimeout(() => done.current(), 4600); return () => clearTimeout(t); }, []);
  const ex = EXERCISES[pr.exerciseId];
  return (
    <motion.div role="alertdialog" aria-label={`New best: ${ex.name} ${fmt(pr.set.weight, pr.set.reps)}`} onClick={onDone}
      className="fixed inset-0 z-[80] grid place-items-center overflow-hidden bg-[#050405]/95" initial={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <div className="pointer-events-none absolute inset-0" style={{ background: 'radial-gradient(60% 40% at 50% 38%, rgba(138,6,17,0.35), transparent 70%)' }} />
      <div className="relative w-full max-w-sm px-6">
        <BladeHero after={1150} className="mx-auto block h-[200px] w-full" />
        <div className="biz-card lit relative mt-2 px-6 pb-6 pt-5 text-center">
          <p className="label">New best · {ex.short}</p>
          <p className="serif-num mt-3 text-[56px] leading-[0.95]">{fmt(pr.set.weight, pr.set.reps)}</p>
          <div className="hairline mx-auto my-4 h-px w-16" />
          <p className="mono text-[13px] opacity-75">Previous {fmt(pr.previous.weight, pr.previous.reps)}{pr.set.weight ? ` · est. max ${Math.round(e1rm(pr.previous))} → ${Math.round(e1rm(pr.set))} lb` : ''}</p>
        </div>
      </div>
      <SliceReveal delay={0.05} onCut={() => { void vfx('hit'); void vfx('slash', { gain: 0.8 }); haptic([30, 50, 70]); narrate('pr', { gap: 0, when: 0.7 }); }} />
    </motion.div>
  );
}

const FALL = 0.34; // the card's drop, accelerating like something heavy
const STAMP_DELAY = 0.72;

const fmt = (w: number, r: number) => (w ? `${w} lb × ${r}` : `${r} reps`);

/** A new best: the rust-red PR stamp hits the logbook page and a plate drops on the rubber floor. */
export function PRMoment({ pr, onDone }: { pr: PR; onDone: () => void }) {
  return vibeOf(getState().settings) === 'cold' ? <ColdPR pr={pr} onDone={onDone} /> : <ClassicPR pr={pr} onDone={onDone} />;
}

function ClassicPR({ pr, onDone }: { pr: PR; onDone: () => void }) {
  const reduce = useReducedMotion();
  const done = useRef(onDone);
  done.current = onDone;
  const card = useRef<HTMLDivElement>(null);
  const stamp = useRef<HTMLDivElement>(null);
  // the biggest moment in a session: the card falls with weight (5 px jolt, the plate-drop), then the PR stamp hits a beat later
  useEffect(() => {
    const land = reduce ? 0 : FALL * 1000;
    const t1 = setTimeout(() => {
      play('pr'); buzz([40, 60, 80]); shake(5, 380);
    }, land);
    const t2 = setTimeout(() => {
      play('set-done'); buzz([20]); shake(3, 240);
    }, reduce ? 0 : (STAMP_DELAY + STAMP_IMPACT) * 1000);
    const t = setTimeout(() => done.current(), 3400);
    return () => { clearTimeout(t); clearTimeout(t1); clearTimeout(t2); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const ex = EXERCISES[pr.exerciseId];
  return (
    <motion.div role="alertdialog" aria-label={`New best: ${ex.name} ${fmt(pr.set.weight, pr.set.reps)}`} onClick={onDone}
      className="fixed inset-0 z-[80] grid place-items-center overflow-hidden bg-soot/90"
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <div className="pointer-events-none absolute inset-0" style={{ background: 'radial-gradient(50% 40% at 50% 45%, rgba(232,134,47,0.22), transparent 70%)' }} />
      <motion.div ref={card} className="print tape relative mx-6 w-full max-w-sm px-6 pb-7 pt-8 text-center"
        initial={reduce ? false : { y: -260, rotate: -9, scale: 1.12, opacity: 1 }}
        animate={reduce ? { y: 0, rotate: -1, scale: 1 } : { y: [-260, 0, -6, 0], rotate: [-9, -1, -1.8, -1], scale: [1.12, 1, 1, 1] }}
        transition={reduce ? { duration: 0 } : { duration: FALL + 0.42, times: [0, FALL / (FALL + 0.42), (FALL + 0.16) / (FALL + 0.42), 1], ease: [ease.accel, ease.decel, ease.standard] }}>
        <p className="label">New best · {ex.short}</p>
        <p className="display mt-3 text-[64px] leading-[0.9] text-ink">{fmt(pr.set.weight, pr.set.reps)}</p>
        <p className="typed mt-3 text-[14px] text-ink-faded">Previous best {fmt(pr.previous.weight, pr.previous.reps)}.{pr.set.weight ? ` Est. max ${Math.round(e1rm(pr.previous))} → ${Math.round(e1rm(pr.set))} lb.` : ''}</p>
        <div ref={stamp} className="absolute -right-3 -top-6"><Stamp land delay={STAMP_DELAY} size={84} angle={-14} color="var(--rust-hi)">PR</Stamp></div>
      </motion.div>
    </motion.div>
  );
}
