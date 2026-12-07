// The day's habits as a row of the day plate (src/components/DayView.tsx): the one Ring and a plain count on the
// row, the six checks when it is opened. Checking one is stored exactly as before.
import { useEffect, useState } from 'react';
import { HABITS, calorieTarget } from '../data/program';
import { currentWeight } from '../logic/motivation';
import { habitStreak } from '../logic/habitStreak';
import { setState, useStore } from '../logic/store';
import { sound } from '../lib/sound';
import { haptic } from '../motion/haptics';
import { afterCut, cutting, useOnStage } from '../motion/route';
import { Plate, PlateRow } from './DayView';
import { Icon } from './Icon';
import { Ring } from './ui';
import '../screens/today.css';

const EMPTY = {};

/** `today`: the real date, so a past day reads as one. `defaultOpen` shows the checks at once. */
export function HabitsRow({ date, today, defaultOpen = false }: { date: string; today?: string; defaultOpen?: boolean }) {
  const past = !!today && date !== today;
  // The ring draws itself in (ui.tsx, Ring): an arrival, so on a page that arrives by a cut it waits until the page is
  // on screen and the edge has passed, its place held. Mounted with a page prepared off screen it would be drawn
  // unseen, and its first frame reads the document's style mid-cut: a restyle of every page in the stack, about 50 ms
  // at 4x, in the push into a day.
  const on = useOnStage();
  const [ring, setRing] = useState(() => !cutting());
  useEffect(() => { if (ring || !on) return; return afterCut(() => setRing(true)); }, [ring, on]);
  const all = useStore((s) => s.habits);
  const body = useStore((s) => s.body);
  // the calorie target steps down with your weight, as the plan's table says
  const targetFor = (h: (typeof HABITS)[number]) => (h.id === 'kcal' ? `${calorieTarget(currentWeight(body, date)).toLocaleString('en-US')} kcal` : h.target);
  const day = (all[date] ?? EMPTY) as Record<string, boolean | undefined>;
  const done = HABITS.filter((h) => day[h.id]).length;
  const full = done === HABITS.length;
  const toggle = (id: string) =>
    setState((s) => ({ ...s, habits: { ...s.habits, [date]: { ...s.habits[date], [id]: !(s.habits[date] as Record<string, boolean | undefined> | undefined)?.[id] } } }));
  const count = full ? (past ? `All ${HABITS.length} done that day` : `All ${HABITS.length} done`) : `${done} of ${HABITS.length} done${past ? ' that day' : ''}`;
  return (
    <PlateRow title="Habits" defaultOpen={defaultOpen} line={count} lineClass={full ? '!text-amber-core' : ''}
      trailing={ring ? <Ring value={done / HABITS.length} size={40} live={false} label={`${done} of ${HABITS.length} habits done`} /> : <i className="dp-ring-hold" aria-hidden="true" />}>
      <ul className="dp-list">
        {HABITS.map((h) => {
          const on = !!day[h.id];
          const streak = habitStreak(all, h.id, date);
          return (
            <li key={h.id} className="dp-li">
              <button type="button" role="checkbox" aria-checked={on} className="dp-item press-row"
                onClick={() => {
                  // the last one closes the day
                  if (on) { sound('ui-toggle-off'); haptic('light'); } else { sound('ui-toggle-on'); haptic(done + 1 === HABITS.length ? 'success' : 'medium'); }
                  toggle(h.id);
                }}>
                <span className="dp-check" aria-hidden="true"><Icon name="check" size={16} weight="bold" /></span>
                <span className="min-w-0 flex-1">
                  <span className="dp-item-name">{h.label}</span>
                  <span className="t-body-2 mt-0.5 block text-dim">{h.detail}</span>
                </span>
                <span className="dp-habit-side">
                  <span className="t-data">{targetFor(h)}</span>
                  {/* a run is worth saying from the second day */}
                  {streak > 1 && <span className="t-data-s">{streak} days</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </PlateRow>
  );
}

/** The habits on a plate of their own (the older composition). `foldable` starts it closed. */
export function HabitsCard({ date, today, foldable = false }: { date: string; today?: string; foldable?: boolean }) {
  return <Plate><HabitsRow date={date} today={today} defaultOpen={!foldable} /></Plate>;
}
