// Flexible weeks: this program week's six sessions as one swipeable row of pills. Done ones get a check; tap any
// one to make it today's session. The order is yours (rest is whichever day you skip).
import type { DayPlan } from '../data/types';
import { Icon } from './Icon';

export function WeekPicker({ sessions, done, left, pick, locked, onPick }: { sessions: DayPlan[]; done: Set<string>; left: number; pick: string; locked: boolean; onPick: (k: string) => void }) {
  return (
    <section aria-label="Choose today's workout">
      <div className="mb-2 flex items-baseline justify-between gap-3 px-1">
        <p className="label">This week</p>
        <p className="text-[13px] text-ash">
          {locked ? 'Finish the session you started first' : left === 0 ? 'All six done' : `${left} left · tap to switch`}
        </p>
      </div>
      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1" role="radiogroup" aria-label="Today's workout">
        {sessions.map((d) => {
          const isDone = done.has(d.key), on = d.key === pick;
          return (
            <button key={d.key} type="button" role="radio" aria-checked={on} aria-label={`${d.title}, ${isDone ? 'done' : 'left'}`}
              disabled={locked && !on} onClick={() => onPick(d.key)}
              className={`press flex h-11 shrink-0 items-center gap-1.5 rounded-full px-4 text-[15px] font-semibold disabled:opacity-40 ${on ? 'bg-chalk text-void' : isDone ? 'bg-white/[0.05] text-smoke' : 'bg-white/[0.09] text-chalk'}`}>
              {isDone && <Icon name="check" size={14} />}
              {d.title}
            </button>
          );
        })}
      </div>
    </section>
  );
}
