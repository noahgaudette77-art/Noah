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
// the ring stays bone until every basic is done, then turns red
const TONES = ['rim', 'rim', 'rim', 'rim', 'rim', 'rim'] as const;
const NUM = ['', '', '', '', '', ''];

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
          <h2 className="display mt-3 text-[32px]">Fuel and recover</h2>
          <AnimatePresence>
            {full && (
              <motion.p key="all" className="italic-serif mt-1 text-[18px] text-ash" initial={reduce ? false : { opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, transition: tween(dur.s, 'accel') }} transition={tween(dur.m, 'decel', reduce ? 0 : 0.3)}>
                {past ? 'All done that day' : 'All done today'}
              </motion.p>
            )}
          </AnimatePresence>
        </div>
        <div className="relative">
          {/* all done: the ring turns red and breathes once */}
          <motion.div animate={full && !reduce ? { scale: [1, 1.06, 1] } : { scale: 1 }} transition={tween(dur.l, 'standard')}>
            <Ring value={done / HABITS.length} size={64} stroke={6} tone={full ? 'ember' : TONES[done]} label={`${done} of ${HABITS.length} habits done`}>
              <motion.span key={done} className={`display tnum text-[19px] transition-colors ${full ? 'text-red' : NUM[done]}`} initial={reduce ? false : { scale: 1.25 }} animate={{ scale: 1 }} transition={spring.firm}>{done}/{HABITS.length}</motion.span>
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
              <button type="button" role="checkbox" aria-checked={on} onClick={() => { if (!on) { play('set-done'); buzz(18); } toggle(h.id); }} className="press-row relative flex min-h-[68px] w-full items-center gap-4 py-2 text-left">
                <span className="relative grid h-10 w-10 shrink-0 place-items-center">
                  {/* the check sets, one hairline ring pulses out */}
                  <motion.span className={`absolute inset-[6px] rounded-full ${on ? 'bg-red' : 'pill-glass'}`}
                    initial={false} animate={on && !reduce ? { scale: [1, 1.12, 1] } : { scale: 1 }} transition={tween(0.4, 'standard')} />
                  <motion.span className="relative text-[#0B0A09]" initial={false} animate={{ scale: on ? 1 : 0.4, opacity: on ? 1 : 0 }} transition={spring.firm}><Icon name="check" size={14} weight="bold" /></motion.span>
                  <AnimatePresence>
                    {on && !reduce && (
                      <motion.span key="burst" className="pointer-events-none absolute inset-0" aria-hidden="true" initial={{ opacity: 1 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                        <motion.span className="absolute inset-[6px] rounded-full border border-red" initial={{ scale: 1, opacity: 0.9 }} animate={{ scale: 1.9, opacity: 0 }} transition={tween(0.6, 'decel')} />
                      </motion.span>
                    )}
                  </AnimatePresence>
                </span>
                <span className="min-w-0 flex-1">
                  
                  <span className="block">
                    <span className={`display text-[21px] transition-colors duration-500 ${on ? 'text-chalk' : 'text-ash'}`}>{h.label}</span>
                    <span className="mono ml-2 inline-block align-[2px] text-[12px] text-smoke">{targetFor(h)}</span>
                  </span>
                  <span className="block text-sm text-smoke">{h.detail}</span>
                  <span className={`mt-1 flex items-center gap-1 text-[12px] ${streak ? 'text-red-hi' : 'text-smoke/70'}`}>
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
