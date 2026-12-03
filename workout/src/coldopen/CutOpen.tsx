// THE INTRO (Intro and sound: Full). A sunrise: the night, a sun in today's colours rising over the horizon while
// the sky lights up, the name, then today's workout stretching out to full width. The app fades up under the same
// sky, so the intro never really ends; it just becomes Today. The first open of the day waits for a tap (it unlocks sound
// for the narrator); later opens play a 1 s version on their own. Tap skips at any point.
// Reduced motion: a still and a fade. Nothing flashes or strobes.
import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { diffDays, todayISO } from '../logic/dates';
import { getState } from '../logic/store';
import { haptic, narrate, prefetch, vfx } from '../lib/vibe';
import { unlockAudio } from '../lib/audio';
import { dayNumber, suggestedKey } from '../logic/motivation';
import { featuredDay } from '../logic/schedule';
import { META, dayByKey } from '../data/program';
import { skyColors, skyForPlan } from '../lib/sky';

const EASE = [0.16, 1, 0.3, 1] as const;

type Phase = 'gate' | 'play' | 'out';

function lineGroup(): 'open' | 'missed' {
  const ss = getState().sessions;
  if (!ss.length) return 'open';
  const last = ss.reduce((m, s) => (s.date > m ? s.date : m), ss[0].date);
  return diffDays(todayISO(), last) >= 2 ? 'missed' : 'open';
}

/** Today's line: the day and the session the app opens on. Never throws. */
function billing(): { day: string; title: string; sky: [string, string] } {
  try {
    const d = todayISO();
    const fd = featuredDay(d);
    const key = fd.started ? suggestedKey(getState().sessions, d) : fd.plan.key;
    const plan = dayByKey(key);
    return { day: fd.started ? `Day ${dayNumber(d)}` : `Starts ${META.startDate}`, title: plan.title, sky: skyColors(skyForPlan(plan)) };
  } catch {
    return { day: 'Today', title: '', sky: skyColors('dawn') };
  }
}

/** A sun in the day's colours rising over a horizon line. */
function Sunrise({ run, fast, sky }: { run: boolean; fast?: boolean; sky: [string, string] }) {
  const [a, b] = sky;
  return (
    <div className="relative h-[150px] w-[260px]">
      <div className="absolute inset-0 overflow-hidden">
        <motion.div className="absolute left-1/2 top-0 h-[150px] w-[150px] -ml-[75px] rounded-full" style={{ background: `radial-gradient(circle at 50% 35%, ${b}, ${a})` }}
          initial={{ y: 160 }} animate={{ y: run ? 52 : 160 }} transition={{ duration: fast ? 0.8 : 1.6, ease: EASE }} />
      </div>
      <motion.div className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-[#F7F2EC]/40" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: fast ? 0.5 : 0.9, ease: EASE }} />
    </div>
  );
}

export function CutOpen({ mode, reduce, onDone }: { mode: 'full' | 'short'; reduce: boolean; onDone: (full: boolean) => void }) {
  const [phase, setPhase] = useState<Phase>(mode === 'full' ? 'gate' : 'play');
  const [bill] = useState(billing);
  const timers = useRef<number[]>([]);
  const finished = useRef(false);
  const later = (s: number, f: () => void) => { timers.current.push(window.setTimeout(f, s * 1000)); };

  const finish = (full: boolean) => {
    if (finished.current) return;
    finished.current = true;
    timers.current.forEach(clearTimeout);
    onDone(full);
  };
  // fade out, revealing the app underneath, then hand over
  const out = (full: boolean, after = 0.5) => {
    setPhase('out');
    document.documentElement.classList.remove('cold');
    later(after, () => finish(full));
  };

  useEffect(() => { if (mode === 'full') prefetch(['low', 'open-0']); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // later opens run on their own: the rings close, the app fades up
  useEffect(() => {
    if (mode !== 'short') return;
    later(reduce ? 0.3 : 1.0, () => out(false, 0.45));
    return () => timers.current.forEach(clearTimeout);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const enter = () => {
    if (phase !== 'gate') return;
    unlockAudio();
    setPhase('play');
    later(reduce ? 0.2 : 1.35, () => { void vfx('low', { gain: 0.6 }); haptic(20); });
    later(reduce ? 0.4 : 1.6, () => narrate(lineGroup(), { gap: 0 }));
    later(reduce ? 1.2 : 2.3, () => out(true, 0.55));
  };

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const tap = () => {
    if (phase === 'gate') enter();
    else if (phase === 'play') { timers.current.forEach(clearTimeout); timers.current = []; out(mode === 'full', 0.35); }
    else finish(mode === 'full');
  };
  const run = phase !== 'gate' && !reduce;

  return (
    <motion.div className="co fixed inset-0 z-[90] grid place-items-center overflow-hidden bg-[#12152B]" onClick={tap} role="presentation"
      animate={{ opacity: phase === 'out' ? 0 : 1 }} transition={{ duration: phase === 'out' ? 0.5 : 0, ease: [0.4, 0, 0.2, 1] }}>
      {/* the sky lights up as the sun comes over */}
      <motion.div className="pointer-events-none absolute inset-0" aria-hidden="true"
        style={{ background: `radial-gradient(70% 45% at 50% 46%, color-mix(in oklab, ${bill.sky[1]} 45%, transparent), transparent 70%), radial-gradient(90% 60% at 50% 60%, color-mix(in oklab, ${bill.sky[0]} 30%, transparent), transparent 75%)` }}
        initial={{ opacity: 0 }} animate={{ opacity: run || (reduce && phase !== 'gate') ? 1 : 0.15 }} transition={{ duration: mode === 'short' ? 0.8 : 1.8, ease: EASE }} />
      <motion.div className="flex flex-col items-center" animate={phase === 'out' && !reduce ? { scale: 1.06 } : { scale: 1 }} transition={{ duration: 0.5, ease: EASE }}>
        <Sunrise run={run || (reduce && phase !== 'gate')} fast={mode === 'short'} sky={bill.sky} />
        <motion.p className="relative mt-8 text-[20px] font-bold tracking-[-0.02em] text-[#F7F2EC]" initial={reduce ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.15, ease: EASE }}>
          N/G12 <span className="font-medium text-[#B3B6D1]">Iron Room</span>
        </motion.p>
        <div className="relative mt-3 h-[64px]">
          <AnimatePresence>
            {phase !== 'gate' && mode === 'full' && bill.title && (
              <motion.div key="bill" className="text-center" initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.4, delay: reduce ? 0 : 0.6 }}>
                <p className="text-[14px] font-semibold text-[#B3B6D1]">{bill.day}</p>
                <p className={`display text-[34px] leading-none text-[#F7F2EC] ${reduce ? '' : 'title-in'}`} style={{ animationDelay: '0.65s' }}>{bill.title}</p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.div>
      <AnimatePresence>
        {mode === 'full' && phase === 'gate' && (
          <motion.div key="gate" className="pointer-events-none absolute inset-x-0 bottom-[calc(48px+var(--safe-b))] flex justify-center" exit={{ opacity: 0, transition: { duration: 0.25 } }}>
            <motion.span className="rounded-full bg-[#F7F2EC]/[0.12] px-5 py-2.5 text-[15px] font-semibold text-[#F7F2EC] backdrop-blur-md" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: reduce ? 0 : 0.5, duration: 0.5 }}>
              Tap to start
            </motion.span>
          </motion.div>
        )}
      </AnimatePresence>
      {mode === 'full' && phase === 'gate' && (
        <button type="button" className="absolute right-3 top-[calc(10px+var(--safe-t))] h-11 px-3 text-[15px] font-medium text-[#B3B6D1]"
          onClick={(e) => { e.stopPropagation(); out(false, 0.4); }}>Skip</button>
      )}
      <span className="sr-only" aria-live="polite">{phase === 'gate' ? 'N/G12 Iron Room. Tap to start.' : ''}</span>
    </motion.div>
  );
}
