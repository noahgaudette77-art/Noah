import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useState } from 'react';
import { HABITS, calorieTarget } from '../data/program';
import { currentWeight } from '../logic/motivation';
import { habitStreak } from '../logic/habitStreak';
import { fmtLong } from '../logic/dates';
import { setState, useStore } from '../logic/store';
import { Icon } from './Icon';
import { Card, Label, Ring } from './ui';
import { spring, tween } from '../motion/tokens';
import { buzz, play } from '../lib/sfx';

const EMPTY = {};

/** `foldable`: the list folds away under its header (Today); the ring still shows how many are done. */
export function HabitsCard({ date, today, foldable = false }: { date: string; today?: string; foldable?: boolean }) {
  const [open, setOpen] = useState(!foldable);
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
      <div className={`relative flex items-center justify-between ${open ? 'mb-1' : ''}`}>
        {foldable && <button type="button" className="absolute inset-0 z-[1] rounded-m" aria-expanded={open} aria-label={open ? 'Hide habits' : 'Show habits'} onClick={() => setOpen((v) => !v)} />}
        <div>
          <h2 className="t-heading">Habits</h2>
          <Label className="mt-0.5">{past ? `For ${fmtLong(date)}` : 'Fuel and recover'}</Label>
          <AnimatePresence>
            {full && (
              <motion.p key="all" className="mt-1 text-[14px] font-semibold text-amber-core" initial={reduce ? false : { opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, transition: tween('fast', 'lift') }} transition={tween('base', 'weight', reduce ? 0 : 0.3)}>
                {past ? 'All done that day' : 'All done today'}
              </motion.p>
            )}
          </AnimatePresence>
        </div>
        <div className="relative flex items-center gap-2.5">
          {/* all done: the ring closes and breathes once */}
          <motion.div animate={full && !reduce ? { scale: [1, 1.06, 1] } : { scale: 1 }} transition={tween('slow', 'weight')}>
            <Ring value={done / HABITS.length} size={56} label={`${done} of ${HABITS.length} habits done`}>
              <motion.span key={done} className="t-data-s text-bone" initial={reduce ? false : { scale: 1.25 }} animate={{ scale: 1 }} transition={spring.press}>{done}/{HABITS.length}</motion.span>
            </Ring>
          </motion.div>
          {foldable && <motion.span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-iron text-concrete shadow-lit" animate={{ rotate: open ? 90 : 0 }} transition={tween('base', 'weight')}><Icon name="chevR" size={15} weight="bold" /></motion.span>}
        </div>
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div key="list" className="overflow-hidden" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={tween('slow', 'weight')}>
      <ul>
          {HABITS.map((h) => {
            const on = !!day[h.id];
            const streak = habitStreak(all, h.id, date);
            return (
              <li key={h.id} className="relative border-t border-line first:border-0">
                <button type="button" role="checkbox" aria-checked={on} onClick={() => { if (!on) { play('set-done'); buzz(18); } toggle(h.id); }} className="press-row relative flex min-h-[64px] w-full items-center gap-3.5 py-2.5 text-left">
                  <span className="relative grid h-9 w-9 shrink-0 place-items-center">
                    {/* the check sets, one hairline ring pulses out */}
                    <motion.span className={`absolute inset-[4px] rounded-full ${on ? 'bg-bone' : 'shadow-[inset_0_0_0_1.5px_rgb(238_233_222_/_0.3)]'}`}
                      initial={false} animate={on && !reduce ? { scale: [1, 1.12, 1] } : { scale: 1 }} transition={tween('base', 'weight')} />
                    <motion.span className="relative text-ink" initial={false} animate={{ scale: on ? 1 : 0.4, opacity: on ? 1 : 0 }} transition={spring.press}><Icon name="check" size={14} weight="bold" /></motion.span>
                    <AnimatePresence>
                      {on && !reduce && (
                        <motion.span key="burst" className="pointer-events-none absolute inset-0" aria-hidden="true" initial={{ opacity: 1 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                          <motion.span className="absolute inset-[4px] rounded-full border-2 border-bone" initial={{ scale: 1, opacity: 0.9 }} animate={{ scale: 1.9, opacity: 0 }} transition={tween('slow', 'weight')} />
                        </motion.span>
                      )}
                    </AnimatePresence>
                  </span>
                  <span className="min-w-0 flex-1">
                    
                    <span className="block">
                      <span className="text-[16px] font-semibold tracking-[-0.012em] text-bone">{h.label}</span>
                      <span className="t-data-s ml-2 inline-block text-concrete">{targetFor(h)}</span>
                    </span>
                    <span className="t-body-2 block text-dim">{h.detail}</span>
                    <span className={`mt-0.5 flex items-center gap-1 text-[13px] font-medium ${streak ? 'text-concrete' : 'text-dim'}`}>
                      {streak ? <Icon name="flame" size={12} weight="fill" /> : null}{streak ? `${streak} day${streak === 1 ? '' : 's'} in a row` : 'No streak yet'}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </Card>
  );
}
