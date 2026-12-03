// Cold open: every time the app is launched (not on in-app navigation), about 2.8 s, tap to skip. In the dark the filament strikes and stutters on, the black lifts
// off the room as the light sweeps in, the camera pushes in, and the title
// paints on with a ragged brush edge. The app stays hidden until the open has gone, then makes its own entrance.
// Reduced motion: a short fade. Clean mode: no flicker, no camera.
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { todayISO } from '../logic/dates';
import { getState, setState } from '../logic/store';
import { cue } from '../lib/audio';
import { dur, ease, tween } from '../lib/motion';
import { vibeOf } from '../logic/storage';
import { CutOpen } from '../coldopen/CutOpen';

const LENGTH = 2800;

/** Settings > Replay intro fires this. */
export const replayIntro = () => window.dispatchEvent(new Event('replay-intro'));

/** The entrance, by vibe: the Cold Open (full the first open of each day, a 1.5 s cut after that) or the classic lamp. */
export function ColdOpen() {
  const reduce = !!useReducedMotion();
  const [run, setRun] = useState<{ n: number; kind: 'cut' | 'classic'; mode: 'full' | 'short' } | null>(() => {
    if (location.hash.startsWith('#/workout')) return null;
    const st = getState().settings;
    if (vibeOf(st) !== 'cold') return { n: 0, kind: 'classic', mode: 'full' };
    document.documentElement.classList.add('cold');
    return { n: 0, kind: 'cut', mode: st.vibeDay === todayISO() ? 'short' : 'full' };
  });
  useEffect(() => {
    const f = () => {
      const cold = vibeOf(getState().settings) === 'cold';
      document.documentElement.classList.add('cold');
      setRun((r) => ({ n: (r?.n ?? 0) + 1, kind: cold ? 'cut' : 'classic', mode: 'full' }));
    };
    window.addEventListener('replay-intro', f);
    return () => window.removeEventListener('replay-intro', f);
  }, []);
  if (!run) return null;
  if (run.kind === 'classic') return <ClassicOpen key={run.n} />;
  return (
    <CutOpen key={run.n} mode={run.mode} reduce={reduce} onDone={(full) => {
      document.documentElement.classList.remove('cold');
      if (full) setState((s) => ({ ...s, settings: { ...s.settings, vibeDay: todayISO() } }));
      setRun(null);
    }} />
  );
}

function ClassicOpen() {
  const reduce = useReducedMotion();
  const [show, setShow] = useState(() => {
    const s = !location.hash.startsWith('#/workout');
    // hide the app before its first paint, so it never flashes under the dark
    if (s) document.documentElement.classList.add('cold');
    return s;
  });
  const clean = getState().settings.clean;
  useEffect(() => {
    if (!show) return;
    setState((s) => ({ ...s, settings: { ...s.settings, coldOpen: todayISO() } }));
    document.documentElement.classList.add('cold');
    cue('hum');
    const tf = setTimeout(() => cue('flare'), reduce ? 0 : 1000);
    const t = setTimeout(() => setShow(false), reduce ? 400 : LENGTH);
    return () => { clearTimeout(t); clearTimeout(tf); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!show) document.documentElement.classList.remove('cold'); }, [show]);
  return (
    <AnimatePresence>
      {show && (
        <motion.div key="co" className="fixed inset-0 z-[90] grid place-items-center overflow-hidden" onClick={() => setShow(false)}
          role="presentation" exit={{ opacity: 0, transition: tween(reduce ? dur.s : 0.45, 'accel') }}>
          {/* the dark: it lifts off the real room once the lamp has caught */}
          <motion.div className="absolute inset-0 bg-black" initial={{ opacity: 1 }} animate={{ opacity: reduce || clean ? 0.6 : [1, 1, 0.18] }}
            transition={{ duration: reduce ? 0.15 : 1.5, times: reduce ? undefined : [0, 0.33, 1], ease: ease.decel }} />
          {/* the light cone, swinging into place from the lamp */}
          <motion.div className="absolute inset-0" style={{ background: 'radial-gradient(70% 45% at 50% 14%, rgba(235,240,225,0.38), rgba(220,225,205,0.08) 50%, transparent 75%)', transformOrigin: '50% 12%' }}
            initial={{ opacity: 0, scaleY: 0.3, rotate: -14 }}
            animate={reduce ? { opacity: 1, scaleY: 1, rotate: 0 } : { opacity: clean ? [0, 1, 0.5] : [0, 0, 0.8, 0.2, 1, 0.55, 1, 0.35], scaleY: [0.3, 0.3, 0.6, 0.6, 1, 1, 1, 1], rotate: [-14, -14, -9, -9, 0, 0, 0, 0] }}
            transition={{ duration: reduce ? 0.15 : 2.2, times: reduce ? undefined : [0, 0.12, 0.17, 0.21, 0.32, 0.36, 0.48, 1], ease: ease.decel }} />
          {/* the filament strikes: on, off, on, stutter, held */}
          <motion.div className="absolute left-1/2 top-[12%] h-2 w-48 -translate-x-1/2 rounded-full" style={{ background: '#F2F6EA', boxShadow: '0 0 36px 10px rgba(230,240,220,0.5)' }}
            initial={{ opacity: 0 }} animate={{ opacity: reduce || clean ? 1 : [0, 1, 0.1, 1, 0.3, 1, 0.85] }} transition={{ duration: reduce ? 0.1 : 1.1, times: [0, 0.1, 0.18, 0.3, 0.36, 0.5, 1], delay: reduce ? 0 : 0.15 }} />
          {/* the title: a slow camera push while it paints on with a brush edge */}
          <motion.div className="relative text-center" initial={{ scale: reduce ? 1 : 1.12 }} animate={{ scale: 1 }} transition={tween(reduce ? 0 : 2.6, 'decel')}>
            <motion.p className="wallpaint retro paint-on paint-late uppercase text-[min(27vw,164px)]">N/G12</motion.p>
            <motion.p className="typed mt-2 text-[15px] tracking-[0.3em] text-ash" initial={{ opacity: 0, letterSpacing: '0.6em' }} animate={{ opacity: 1, letterSpacing: '0.3em' }} transition={tween(0.7, 'decel', reduce ? 0 : 1.55)}>IRON ROOM · EST. 1986</motion.p>
          </motion.div>
          <p className="typed absolute bottom-[calc(24px+var(--safe-b))] text-[12px] text-concrete">tap to skip</p>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
