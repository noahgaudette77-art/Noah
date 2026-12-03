// THE INTRO (Intro and sound: Full). Minimal, like a device waking: black, the app mark, three rings closing around
// it, today's workout underneath, then the app fades up. The first open of the day waits for a tap (it unlocks sound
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
import { AppMark } from '../components/Brand';

const EASE = [0.16, 1, 0.3, 1] as const;
const RINGS = ['#FF4F6E', '#C6F24E', '#4CC9FF'];

type Phase = 'gate' | 'play' | 'out';

function lineGroup(): 'open' | 'missed' {
  const ss = getState().sessions;
  if (!ss.length) return 'open';
  const last = ss.reduce((m, s) => (s.date > m ? s.date : m), ss[0].date);
  return diffDays(todayISO(), last) >= 2 ? 'missed' : 'open';
}

/** Today's line: the day and the session the app opens on. Never throws. */
function billing(): { day: string; title: string } {
  try {
    const d = todayISO();
    const fd = featuredDay(d);
    const key = fd.started ? suggestedKey(getState().sessions, d) : fd.plan.key;
    return { day: fd.started ? `Day ${dayNumber(d)}` : `Starts ${META.startDate}`, title: dayByKey(key).title };
  } catch {
    return { day: 'Today', title: '' };
  }
}

/** Three rings closing around the mark, outermost first. */
function Rings({ run, fast, size = 168 }: { run: boolean; fast?: boolean; size?: number }) {
  const sw = 11, gap = 3;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 -rotate-90" aria-hidden="true">
      {RINGS.map((col, i) => {
        const r = size / 2 - sw / 2 - i * (sw + gap);
        const c = 2 * Math.PI * r;
        return (
          <g key={col}>
            <circle cx={size / 2} cy={size / 2} r={r} stroke={col} strokeOpacity={0.16} strokeWidth={sw} fill="none" />
            <motion.circle cx={size / 2} cy={size / 2} r={r} stroke={col} strokeWidth={sw} fill="none" strokeLinecap="round" strokeDasharray={c}
              initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: run ? 0 : c }}
              transition={{ duration: fast ? 0.7 : 1.3, delay: (fast ? 0.05 : 0.15) + i * (fast ? 0.08 : 0.14), ease: EASE }} />
          </g>
        );
      })}
    </svg>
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
    <motion.div className="co fixed inset-0 z-[90] grid place-items-center overflow-hidden bg-black" onClick={tap} role="presentation"
      animate={{ opacity: phase === 'out' ? 0 : 1 }} transition={{ duration: phase === 'out' ? 0.5 : 0, ease: [0.4, 0, 0.2, 1] }}>
      <motion.div className="flex flex-col items-center" animate={phase === 'out' && !reduce ? { scale: 1.06 } : { scale: 1 }} transition={{ duration: 0.5, ease: EASE }}>
        <div className="relative grid h-[168px] w-[168px] place-items-center">
          <Rings run={run || (reduce && phase !== 'gate')} fast={mode === 'short'} size={168} />
          <motion.div initial={reduce ? false : { scale: 0.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.6, ease: EASE }}>
            <AppMark size={mode === 'short' ? 64 : 72} />
          </motion.div>
        </div>
        <motion.p className="mt-7 text-[20px] font-bold tracking-[-0.02em] text-white" initial={reduce ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.15, ease: EASE }}>
          N/G12 <span className="font-medium text-[#A1A1A6]">Iron Room</span>
        </motion.p>
        <div className="mt-1 h-6">
          <AnimatePresence>
            {phase !== 'gate' && mode === 'full' && bill.title && (
              <motion.p key="bill" className="text-[15px] font-medium text-[#A1A1A6]" initial={reduce ? false : { opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: reduce ? 0 : 0.7 }}>
                {bill.day} · <span className="text-[#C6F24E]">{bill.title}</span>
              </motion.p>
            )}
          </AnimatePresence>
        </div>
      </motion.div>
      <AnimatePresence>
        {mode === 'full' && phase === 'gate' && (
          <motion.div key="gate" className="pointer-events-none absolute inset-x-0 bottom-[calc(48px+var(--safe-b))] flex justify-center" exit={{ opacity: 0, transition: { duration: 0.25 } }}>
            <motion.span className="rounded-full bg-[#1D1D20] px-5 py-2.5 text-[15px] font-semibold text-white" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: reduce ? 0 : 0.5, duration: 0.5 }}>
              Tap to start
            </motion.span>
          </motion.div>
        )}
      </AnimatePresence>
      {mode === 'full' && phase === 'gate' && (
        <button type="button" className="absolute right-3 top-[calc(10px+var(--safe-t))] h-11 px-3 text-[15px] font-medium text-[#8A8A91]"
          onClick={(e) => { e.stopPropagation(); out(false, 0.4); }}>Skip</button>
      )}
      <span className="sr-only" aria-live="polite">{phase === 'gate' ? 'N/G12 Iron Room. Tap to start.' : ''}</span>
    </motion.div>
  );
}
