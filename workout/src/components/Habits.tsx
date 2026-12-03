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
    <Card className="p-5">
      <div className="mb-1 flex items-center justify-between">
        <div>
          <h2 className="text-[20px] font-bold tracking-[-0.02em]">Habits</h2>
          <Label className="mt-0.5">{past ? `For ${fmtLong(date)}` : 'Fuel and recover'}</Label>
          <AnimatePresence>
            {full && (
              <motion.p key="all" className="mt-1 text-[14px] font-semibold text-accent" initial={reduce ? false : { opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, transition: tween(dur.s, 'accel') }} transition={tween(dur.m, 'decel', reduce ? 0 : 0.3)}>
                {past ? 'All done that day' : 'All done today'}
              </motion.p>
            )}
          </AnimatePresence>
        </div>
        <div className="relative">
          {/* all done: the ring closes and breathes once */}
          <motion.div animate={full && !reduce ? { scale: [1, 1.06, 1] } : { scale: 1 }} transition={tween(dur.l, 'standard')}>
            <Ring value={done / HABITS.length} size={58} stroke={8} tone="habit" label={`${done} of ${HABITS.length} habits done`}>
              <motion.span key={done} className="tnum text-[15px] font-bold tracking-[-0.02em]" initial={reduce ? false : { scale: 1.25 }} animate={{ scale: 1 }} transition={spring.firm}>{done}/{HABITS.length}</motion.span>
            </Ring>
          </motion.div>
        </div>
      </div>
      <ul>
        {HABITS.map((h) => {
          const on = !!day[h.id];
          const streak = habitStreak(all, h.id, date);
          return (
            <li key={h.id} className="relative border-t border-white/[0.07] first:border-0">
              <button type="button" role="checkbox" aria-checked={on} onClick={() => { if (!on) { play('set-done'); buzz(18); } toggle(h.id); }} className="press-row relative flex min-h-[64px] w-full items-center gap-3.5 py-2.5 text-left">
                <span className="relative grid h-9 w-9 shrink-0 place-items-center">
                  {/* the check sets, one hairline ring pulses out */}
                  <motion.span className={`absolute inset-[4px] rounded-full ${on ? 'bg-accent' : 'shadow-[inset_0_0_0_2px_rgba(255,255,255,0.22)]'}`}
                    initial={false} animate={on && !reduce ? { scale: [1, 1.12, 1] } : { scale: 1 }} transition={tween(0.4, 'standard')} />
                  <motion.span className="relative text-void" initial={false} animate={{ scale: on ? 1 : 0.4, opacity: on ? 1 : 0 }} transition={spring.firm}><Icon name="check" size={14} weight="bold" /></motion.span>
                  <AnimatePresence>
                    {on && !reduce && (
                      <motion.span key="burst" className="pointer-events-none absolute inset-0" aria-hidden="true" initial={{ opacity: 1 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                        <motion.span className="absolute inset-[4px] rounded-full border-2 border-accent" initial={{ scale: 1, opacity: 0.9 }} animate={{ scale: 1.9, opacity: 0 }} transition={tween(0.6, 'decel')} />
                      </motion.span>
                    )}
                  </AnimatePresence>
                </span>
                <span className="min-w-0 flex-1">
                  
                  <span className="block">
                    <span className="text-[16px] font-semibold tracking-[-0.015em] text-chalk">{h.label}</span>
                    <span className="ml-2 inline-block text-[13px] font-semibold text-smoke">{targetFor(h)}</span>
                  </span>
                  <span className="block text-[13.5px] leading-snug text-smoke">{h.detail}</span>
                  <span className={`mt-0.5 flex items-center gap-1 text-[12px] font-medium ${streak ? 'text-move' : 'text-smoke/70'}`}>
                    {streak ? <Icon name="flame" size={12} weight="fill" /> : null}{streak ? `${streak} day${streak === 1 ? '' : 's'} in a row` : 'No streak yet'}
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
