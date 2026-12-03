// The entrance, by setting. Full: a short rings intro (CutOpen), with a tap on the first open of each day, 1 s after.
// Classic: no entrance at all; Replay intro shows the mark on black for a moment.
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { todayISO } from '../logic/dates';
import { getState, setState } from '../logic/store';
import { dur, tween } from '../lib/motion';
import { vibeOf } from '../logic/storage';
import { CutOpen } from '../coldopen/CutOpen';
import { AppMark } from './Brand';

/** Settings > Replay intro fires this. */
export const replayIntro = () => window.dispatchEvent(new Event('replay-intro'));

/** The entrance, by vibe: the Cold Open (full the first open of each day, a 1.5 s cut after that) or the classic lamp. */
export function ColdOpen() {
  const reduce = !!useReducedMotion();
  const [run, setRun] = useState<{ n: number; kind: 'cut' | 'classic'; mode: 'full' | 'short' } | null>(() => {
    if (location.hash.startsWith('#/workout')) return null;
    const st = getState().settings;
    if (vibeOf(st) !== 'cold') return null; // Classic: straight to Today
    document.documentElement.classList.add('cold');
    return { n: 0, kind: 'cut', mode: st.vibeDay === todayISO() ? 'short' : 'full' };
  });
  useEffect(() => {
    const f = () => {
      const cold = vibeOf(getState().settings) === 'cold';
      if (cold) document.documentElement.classList.add('cold');
      setRun((r) => ({ n: (r?.n ?? 0) + 1, kind: cold ? 'cut' : 'classic', mode: 'full' }));
    };
    window.addEventListener('replay-intro', f);
    return () => window.removeEventListener('replay-intro', f);
  }, []);
  if (!run) return null;
  if (run.kind === 'classic') return <ClassicOpen key={run.n} onDone={() => setRun(null)} />;
  return (
    <CutOpen key={run.n} mode={run.mode} reduce={reduce} onDone={(full) => {
      document.documentElement.classList.remove('cold');
      if (full) setState((s) => ({ ...s, settings: { ...s.settings, vibeDay: todayISO() } }));
      setRun(null);
    }} />
  );
}

/** Classic: quiet. No entrance on launch; Settings > Replay intro shows the mark on black for a moment, no sound. */
function ClassicOpen({ onDone }: { onDone: () => void }) {
  const reduce = useReducedMotion();
  const [show, setShow] = useState(true);
  useEffect(() => {
    document.documentElement.classList.add('cold');
    const t = setTimeout(() => setShow(false), reduce ? 500 : 1500);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!show) document.documentElement.classList.remove('cold'); }, [show]);
  return (
    <AnimatePresence onExitComplete={onDone}>
      {show && (
        <motion.div key="co" className="co fixed inset-0 z-[90] grid place-items-center bg-[#12152B]" onClick={() => setShow(false)}
          role="presentation" exit={{ opacity: 0, transition: tween(reduce ? dur.s : 0.6, 'accel') }}>
          <motion.div className="flex flex-col items-center" initial={{ opacity: 0, filter: 'blur(8px)' }} animate={{ opacity: 1, filter: 'blur(0px)' }} transition={tween(reduce ? 0 : 0.8, 'decel')}>
            <AppMark size={72} />
            <p className="mt-6 text-[20px] font-bold tracking-[-0.02em]">N/G12 <span className="font-medium text-ash">Iron Room</span></p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
