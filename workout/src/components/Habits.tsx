import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { HABITS } from '../data/program';
import { habitStreak } from '../logic/habitStreak';
import { setState, useStore } from '../logic/store';
import { Icon } from './Icon';
import { Card, Label, Ring } from './ui';
import { dur, spring, stagger, tween } from '../lib/motion';

const EMPTY = {};
// ring colour by how many are done: 1 yellow, 2 turquoise, 3 pink, 4 orange, 5 coral, all done the full sunset
const TONES = ['rim', 'yellow', 'teal', 'pink', 'ember', 'coral'] as const;
const NUM = ['', 'text-[#FFF68E]', 'text-[#8CFFF0]', 'text-[#FFB0D8]', 'text-[#FFD45A]', 'text-[#FF8A33]'];
// strike: the three sunset stripes from under the page titles, drawn one after another
const STRIPES = ['#FFD84A', '#FF8A33', '#FF4D94'];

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
              <motion.p key="all" className="sunset-script sun mt-1 text-[34px]" initial={reduce ? false : { opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, transition: tween(dur.s, 'accel') }} transition={tween(dur.m, 'decel', reduce ? 0 : 0.3)}>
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
                initial={{ opacity: 0, scale: 0.8, rotate: -15 }} animate={{ opacity: [0, 1, 0.55], scale: 1, rotate: 0 }} exit={{ opacity: 0, transition: tween(dur.s, 'accel') }} transition={tween(0.6, 'decel')}>
                {Array.from({ length: 12 }, (_, i) => (
                  <rect key={i} x="-1.6" y="-49" width="3.2" height="11" rx="1.6" fill={['#FFEC8A', '#FF8A33', '#FF4D94'][i % 3]} transform={`rotate(${i * 30})`} />
                ))}
              </motion.svg>
            )}
          </AnimatePresence>
          <motion.div animate={full && !reduce ? { scale: [1, 1.06, 1] } : { scale: 1 }} transition={tween(dur.l, 'standard')}>
            <Ring value={done / HABITS.length} size={64} stroke={6} tone={full ? 'sunset' : TONES[done]} glow={done > 0} label={`${done} of ${HABITS.length} habits done`}>
              <motion.span key={done} className={`display text-[22px] transition-colors ${full ? 'text-[#FFEC8A]' : NUM[done]}`} initial={reduce ? false : { scale: 1.25 }} animate={{ scale: 1 }} transition={spring.firm}>{done}/{HABITS.length}</motion.span>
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
              <button type="button" role="checkbox" aria-checked={on} onClick={() => toggle(h.id)} className="press-row flex min-h-[68px] w-full items-center gap-4 py-2 text-left">
                <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-[14px] transition-colors ${on ? 'stage-orange' : 'bg-white/[0.05] text-transparent shadow-lit'}`}>
                  <motion.span initial={false} animate={{ scale: on ? 1 : 0.4, opacity: on ? 1 : 0, rotate: on ? 0 : -30 }} transition={spring.firm}><Icon name="check" size={20} /></motion.span>
                </span>
                <span className="min-w-0 flex-1">
                  {/* the name in the big lettering; three sunset stripes draw across the target when it is done */}
                  <span className="block">
                    <span className="display retro text-[26px]">{h.label}</span>
                    <span className="relative ml-2 inline-block align-[3px]">
                      <span className={`font-normal transition-colors duration-500 ${on ? 'text-[#FFF1DA]/50' : 'text-ash'}`}>{h.target}</span>
                      <span aria-hidden="true" className="pointer-events-none absolute -left-1 -right-1 top-1/2 flex -translate-y-1/2 -skew-y-[1.5deg] flex-col gap-[2px]">
                        {STRIPES.map((c, i) => (
                          <motion.span key={c} className="block h-[2px] rounded-full" style={{ background: c, transformOrigin: 'left center' }}
                            initial={false} animate={{ scaleX: on ? 1 : 0 }}
                            transition={reduce ? { duration: 0 } : on ? tween(0.5, 'standard', 0.04 + stagger(i)) : tween(dur.s, 'accel', (2 - i) * 0.03)} />
                        ))}
                      </span>
                    </span>
                  </span>
                  <span className="block text-sm text-smoke">{h.detail}</span>
                  <span className={`mt-0.5 flex items-center gap-1 text-[12px] ${streak ? 'text-amber' : 'text-smoke/70'}`}>
                    <Icon name="flame" size={13} weight={streak ? 'fill' : 'bold'} />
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
