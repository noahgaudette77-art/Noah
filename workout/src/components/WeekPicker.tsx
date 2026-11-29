// Flexible weeks: this program week's six sessions. Done ones are checked off; tap any one that is left to make
// it today's session. The order is yours (rest is whichever day you skip).
import type { DayPlan } from '../data/types';
import { Icon } from './Icon';

const KIND: Record<string, string> = { strength: 'stage-orange', conditioning: 'stage-teal', recovery: 'stage-gold', rest: 'stage-brown' };

export function WeekPicker({ sessions, done, left, pick, locked, onPick }: { sessions: DayPlan[]; done: Set<string>; left: number; pick: string; locked: boolean; onPick: (k: string) => void }) {
  return (
    <section className="lit band70 rounded-[6px] p-4 pl-5" aria-label="Choose today's workout">
      <div className="flex items-baseline justify-between gap-3">
        <p className="label">This week</p>
        <p className="text-sm text-ash">{left === 0 ? 'All six done' : `${left} left`}</p>
      </div>
      <p className="mt-1 text-sm text-smoke">{locked ? 'Finish the session you started first.' : 'Pick the one you are doing today.'}</p>
      <div className="mt-3 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Today's workout">
        {sessions.map((d) => {
          const isDone = done.has(d.key), on = d.key === pick;
          return (
            <button key={d.key} type="button" role="radio" aria-checked={on} disabled={locked && !on} onClick={() => onPick(d.key)}
              className={`press flex min-h-[52px] items-center gap-2.5 rounded-[6px] px-3 text-left disabled:opacity-40 ${on ? 'bg-chalk text-void' : 'lit-raised text-chalk'}`}>
              <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-[6px] ${isDone ? 'bg-void text-chalk' : KIND[d.kind]}`}>
                <Icon name={isDone ? 'check' : d.kind === 'strength' ? 'dumbbell' : 'bike'} size={16} />
              </span>
              <span className="min-w-0">
                <span className={`block font-semibold leading-tight ${isDone && !on ? 'text-smoke line-through' : ''}`}>{d.title}</span>
                <span className={`block text-xs ${on ? 'text-void/70' : 'text-smoke'}`}>{isDone ? 'Done' : 'Left'}</span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
