// Flexible weeks: this program week's sessions as rows, shown in a sheet from Today. Done ones carry a check; tap
// any one to make it today's session. The order is yours (rest is whichever day you skip).
import type { DayPlan } from '../data/types';
import { estimateDay } from '../logic/estimate';
import { Icon } from './Icon';
import '../screens/today.css';

export function WeekPicker({ sessions, done, left, pick, locked, onPick }: { sessions: DayPlan[]; done: Set<string>; left: number; pick: string; locked: boolean; onPick: (k: string) => void }) {
  return (
    <section aria-label="Choose today’s workout">
      <p className="t-body-2 mb-4 text-concrete">
        {locked ? 'Finish the session you started first.' : left === 0 ? 'Every session this week is done. Repeat one if you want it.' : `${left} left. The order is yours.`}
      </p>
      <div role="radiogroup" aria-label="Today’s workout">
        {sessions.map((d) => {
          const isDone = done.has(d.key), on = d.key === pick;
          return (
            <button key={d.key} type="button" role="radio" aria-checked={on} aria-label={`${d.title}, ${d.subtitle}, ${isDone ? 'done' : 'left'}`}
              disabled={locked && !on} onClick={() => onPick(d.key)} className="td-pick control press">
              <span className="min-w-0 flex-1">
                <span className="td-pick-title">{d.title}</span>
                <span className="td-pick-line t-body-2">{d.subtitle}</span>
              </span>
              <span className="td-pick-state t-data">
                {isDone ? <><Icon name="check" size={16} weight="bold" />Done</> : `${estimateDay(d).totalMin} min`}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
