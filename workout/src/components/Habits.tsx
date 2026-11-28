import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { HABITS } from '../data/program';
import { habitStreak } from '../logic/habitStreak';
import { setState, useStore } from '../logic/store';
import { Icon } from './Icon';
import { Card, Label, Ring } from './ui';

const EMPTY = {};
const SUNSET = 'linear-gradient(90deg, #FFD36B, #F07F3C 55%, #E2566E)';

export function HabitsCard({ date }: { date: string }) {
  const reduce = useReducedMotion();
  const all = useStore((s) => s.habits);
  const day = (all[date] ?? EMPTY) as Record<string, boolean | undefined>;
  const done = HABITS.filter((h) => day[h.id]).length;
  const full = done === HABITS.length;
  const toggle = (id: string) =>
    setState((s) => ({ ...s, habits: { ...s.habits, [date]: { ...s.habits[date], [id]: !(s.habits[date] as Record<string, boolean | undefined> | undefined)?.[id] } } }));
  return (
    <Card className="p-6">
      <div className="mb-2 flex items-center justify-between">
        <div>
          <Label>Today's basics</Label>
          <h2 className="display retro mt-2 text-[40px]">Fuel and recover</h2>
          <AnimatePresence>
            {full && (
              <motion.p key="all" className="sunset-script mt-1 text-[24px]" initial={reduce ? false : { opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ delay: reduce ? 0 : 0.35, duration: 0.4 }}>
                All done today
              </motion.p>
            )}
          </AnimatePresence>
        </div>
        <div className="relative">
          {/* the 4/4 moment: sun rays fan out once, the ring fills in sunset colours and pulses */}
          <AnimatePresence>
            {full && !reduce && (
              <motion.svg key="rays" viewBox="-50 -50 100 100" className="pointer-events-none absolute -inset-5 h-[calc(100%+40px)] w-[calc(100%+40px)]" aria-hidden="true"
                initial={{ opacity: 0, scale: 0.6, rotate: -20 }} animate={{ opacity: [0, 1, 0.55], scale: [0.6, 1.15, 1], rotate: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.9, ease: 'easeOut' }}>
                {Array.from({ length: 12 }, (_, i) => (
                  <rect key={i} x="-1.6" y="-49" width="3.2" height="11" rx="1.6" fill={['#FFD36B', '#F07F3C', '#E2566E'][i % 3]} transform={`rotate(${i * 30})`} />
                ))}
              </motion.svg>
            )}
          </AnimatePresence>
          <motion.div animate={full && !reduce ? { scale: [1, 1.14, 1] } : { scale: 1 }} transition={{ duration: 0.55, ease: 'easeOut' }}>
            <Ring value={done / HABITS.length} size={64} stroke={6} tone={full ? 'sunset' : 'rim'} glow={full} label={`${done} of ${HABITS.length} habits done`}>
              <span className={`display text-[22px] ${full ? 'text-[#FFD36B]' : ''}`}>{done}/{HABITS.length}</span>
            </Ring>
          </motion.div>
        </div>
      </div>
      <ul>
        {HABITS.map((h) => {
          const on = !!day[h.id];
          const streak = habitStreak(all, h.id, date);
          return (
            <li key={h.id} className="border-t border-white/[0.05] first:border-0">
              <button type="button" role="checkbox" aria-checked={on} onClick={() => toggle(h.id)} className="flex min-h-[68px] w-full items-center gap-4 py-2 text-left">
                <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-[6px] transition-colors ${on ? 'stage-orange' : 'bg-white/[0.05] text-transparent shadow-lit'}`}>
                  <motion.span initial={false} animate={{ scale: on ? 1 : 0.4, opacity: on ? 1 : 0, rotate: on ? 0 : -30 }} transition={{ type: 'spring', stiffness: 500, damping: 22 }}><Icon name="check" size={20} /></motion.span>
                </span>
                <span className="min-w-0 flex-1">
                  {/* a sunset line draws across the habit when it is done */}
                  <span className="relative inline-block max-w-full">
                    <motion.span className="block" initial={false} animate={{ opacity: on ? 0.55 : 1 }} transition={{ duration: 0.3, delay: on && !reduce ? 0.2 : 0 }}>
                      <span className="font-semibold">{h.label}</span><span className="ml-2 font-normal text-ash">{h.target}</span>
                    </motion.span>
                    <motion.span aria-hidden="true" className="pointer-events-none absolute left-[-3px] right-[-3px] top-1/2 h-[3px] -translate-y-1/2 rounded-full"
                      style={{ background: SUNSET, transformOrigin: 'left center', boxShadow: '0 0 8px rgba(240,127,60,0.55)' }}
                      initial={false} animate={{ scaleX: on ? 1 : 0, opacity: on ? 1 : 0 }} transition={reduce ? { duration: 0 } : { duration: on ? 0.45 : 0.2, ease: [0.3, 0.9, 0.3, 1] }} />
                  </span>
                  <span className="block text-sm text-smoke">{h.detail}</span>
                  <span className={`mt-0.5 flex items-center gap-1 text-[12px] ${streak ? 'text-amber' : 'text-smoke/70'}`}>
                    <Icon name="flame" size={13} weight={streak ? 'fill' : 'regular'} />
                    {streak ? `${streak} day${streak === 1 ? '' : 's'} in a row` : 'No streak yet'}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
