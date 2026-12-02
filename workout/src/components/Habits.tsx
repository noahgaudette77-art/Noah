import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { HABITS, calorieTarget } from '../data/program';
import { currentWeight } from '../logic/motivation';
import { habitStreak } from '../logic/habitStreak';
import { fmtLong } from '../logic/dates';
import { setState, useStore } from '../logic/store';
import { Icon } from './Icon';
import { Card, Label, Ring } from './ui';
import { dur, spring, tween } from '../lib/motion';
import { buzz, play } from '../lib/sfx';

const EMPTY = {};
// ring colour by how many are done: 1 yellow, 2 turquoise, 3 pink, 4 orange, 5 coral, all done the full sunset
const TONES = ['rim', 'yellow', 'teal', 'pink', 'ember', 'coral'] as const;
const NUM = ['', 'text-[#FFF68E]', 'text-[#8CFFF0]', 'text-[#FFB0D8]', 'text-[#FFD45A]', 'text-[#FF8A33]'];
// the sparks that fly when a habit is checked: eight directions, sunset colours
const SPARKS: [number, number, string][] = [[0, -30, '#FFEC8A'], [21, -21, '#FFD45A'], [30, 0, '#FF8A33'], [21, 21, '#FF4D94'], [0, 30, '#FFD45A'], [-21, 21, '#FF8A33'], [-30, 0, '#FF4D94'], [-21, -21, '#FFEC8A']];

export function HabitsCard({ date, today }: { date: string; today?: string }) {
  const past = !!today && date !== today;
  const reduce = useReducedMotion();
  const all = useStore((s) => s.habits);
  const body = useStore((s) => s.body);
  // the calorie target steps down with your weight, as the plan's table says
  const targetFor = (h: (typeof HABITS)[number]) => (h.id === 'kcal' ? `${calorieTarget(currentWeight(body, date)).toLocaleString('en-US')} kcal` : h.target);
  const day = (all[date] ?? EMPTY) as Record<string, boolean | undefined>;
  const done = HABITS.filter((h) => day[h.id]).length;
  const full = done === HABITS.length;
  const toggle = (id: string) =>
    setState((s) => ({ ...s, habits: { ...s.habits, [date]: { ...s.habits[date], [id]: !(s.habits[date] as Record<string, boolean | undefined> | undefined)?.[id] } } }));
  return (
    <Card className="p-6">
      <div className="mb-2 flex items-center justify-between">
        <div>
          <Label>{past ? `Basics for ${fmtLong(date)}` : "Today's basics"}</Label>
          <h2 className="display retro mt-2 text-[40px]">Fuel and recover</h2>
          <AnimatePresence>
            {full && (
              <motion.p key="all" className="sunset-script sun mt-1 text-[34px]" initial={reduce ? false : { opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, transition: tween(dur.s, 'accel') }} transition={tween(dur.m, 'decel', reduce ? 0 : 0.3)}>
                {past ? 'All done that day' : 'All done today'}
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
            <li key={h.id} className="relative border-t border-white/[0.05] first:border-0">
              {/* done: a sunset glow sweeps in behind the row from the checkbox, and stays */}
              <motion.span aria-hidden="true" className="pointer-events-none absolute -inset-x-3 inset-y-1 rounded-[18px]"
                style={{ background: 'linear-gradient(90deg, rgba(255,212,90,0.30), rgba(255,138,51,0.18) 45%, rgba(255,77,148,0.08) 85%, transparent)', transformOrigin: 'left center' }}
                initial={false} animate={{ scaleX: on ? 1 : 0, opacity: on ? 1 : 0 }}
                transition={reduce ? { duration: 0 } : on ? { type: 'spring', stiffness: 170, damping: 22 } : tween(dur.s, 'accel')} />
              <button type="button" role="checkbox" aria-checked={on} onClick={() => { if (!on) { play('set-done'); buzz(18); } toggle(h.id); }} className="press-row relative flex min-h-[68px] w-full items-center gap-4 py-2 text-left">
                <span className="relative grid h-10 w-10 shrink-0 place-items-center">
                  {/* the check pops, a ring pulses out and sunset sparks fly */}
                  <motion.span className={`absolute inset-0 rounded-[14px] ${on ? 'stage-orange' : 'bg-white/[0.05] shadow-lit'}`}
                    initial={false} animate={on && !reduce ? { scale: [1, 1.25, 0.94, 1] } : { scale: 1 }} transition={tween(0.45, 'standard')}
                    style={on ? { boxShadow: '0 0 18px rgba(255,138,51,0.6)' } : undefined} />
                  <motion.span className="relative" initial={false} animate={{ scale: on ? 1 : 0.4, opacity: on ? 1 : 0, rotate: on ? 0 : -30 }} transition={spring.firm}><Icon name="check" size={20} /></motion.span>
                  <AnimatePresence>
                    {on && !reduce && (
                      <motion.span key="burst" className="pointer-events-none absolute inset-0" aria-hidden="true" initial={{ opacity: 1 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                        <motion.span className="absolute inset-0 rounded-[14px] border-2 border-[#FFD45A]" initial={{ scale: 1, opacity: 0.9 }} animate={{ scale: 2.1, opacity: 0 }} transition={tween(0.6, 'decel')} />
                        {SPARKS.map(([dx, dy, c], i) => (
                          <motion.span key={i} className="absolute left-1/2 top-1/2 h-2 w-2 -ml-1 -mt-1 rounded-full" style={{ background: c, boxShadow: `0 0 8px ${c}` }}
                            initial={{ x: 0, y: 0, scale: 1, opacity: 1 }} animate={{ x: dx, y: dy, scale: 0.2, opacity: 0 }} transition={tween(0.7, 'decel', 0.04)} />
                        ))}
                      </motion.span>
                    )}
                  </AnimatePresence>
                </span>
                <span className="min-w-0 flex-1">
                  {/* the name lights up in the sunset when done; the target stays readable */}
                  <span className="block">
                    <span className={`display text-[26px] transition-[filter] duration-500 ${on ? 'habit-lit' : 'retro'}`}>{h.label}</span>
                    <span className={`ml-2 inline-block align-[3px] font-normal transition-colors duration-500 ${on ? 'text-chalk' : 'text-ash'}`}>{targetFor(h)}</span>
                  </span>
                  <span className="block text-sm text-smoke">{h.detail}</span>
                  <span className={`mt-0.5 flex items-center gap-1 text-[12px] ${streak ? 'text-amber' : 'text-smoke/70'}`}>
                    <motion.span className="inline-flex" initial={false} animate={on && !reduce ? { scale: [1, 1.5, 1], rotate: [0, -12, 0] } : { scale: 1 }} transition={tween(0.5, 'standard', 0.15)}>
                      <Icon name="flame" size={13} weight={streak ? 'fill' : 'bold'} />
                    </motion.span>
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
