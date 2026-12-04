// This week on one plate: a row of day marks (a finished day carries a check; today wears the lamp's ring) and the streak underneath.
import { useMemo } from 'react';
import { fmtWeekday } from '../logic/dates';
import { WEEK_SESSIONS, dayDone, streak, weekDone } from '../logic/motivation';
import { programDay, weekDates } from '../logic/schedule';
import { useStore } from '../logic/store';
import { Icon, type IconName } from './Icon';
import { ExecNum } from './ExecNum';

const KIND_ICON: Record<string, IconName> = { strength: 'dumbbell', conditioning: 'bike', recovery: 'heat', rest: 'moon' };

function useWeek(date: string) {
  const sessions = useStore((s) => s.sessions);
  const days = useMemo(() => weekDates(date).map((d) => ({ d, plan: programDay(d).plan, done: dayDone(sessions, d) })), [sessions, date]);
  const st = useMemo(() => streak(sessions, date), [sessions, date]);
  // flexible weeks: a session counts whichever day you did it on
  const doneKeys = useMemo(() => weekDone(sessions, date), [sessions, date]);
  const done = WEEK_SESSIONS.filter((x) => doneKeys.has(x.key)).length;
  const planned = WEEK_SESSIONS.length;
  return { days, st, done, planned };
}

export function GlassWeek({ date, showStreak = false }: { date: string; showStreak?: boolean }) {
  const { days, st, done, planned } = useWeek(date);
  return (
    <section className="plate arrive p-5" aria-label={`This week: ${done} of ${planned} sessions done, ${st.current}-day streak`}>
      <div className="flex items-baseline justify-between">
        <h2 className="t-heading">Days</h2>
        <p className="t-label"><span className="font-semibold text-bone">{done}</span> of {planned} sessions</p>
      </div>
      <div className="mt-4 grid grid-cols-7 gap-1">
        {days.map(({ d, plan, done: ok }) => (
          <div key={d} className="flex flex-col items-center gap-2">
            <span className={`text-[13px] font-medium ${d === date ? 'text-amber' : 'text-dim'}`}>{fmtWeekday(d).slice(0, 1)}</span>
            <span className={`grid h-10 w-10 place-items-center rounded-full ${ok ? 'bg-steel text-bone' : plan.kind === 'rest' ? 'text-dim shadow-[inset_0_0_0_1px_var(--line)]' : 'bg-iron text-concrete shadow-lit'} ${d === date && !ok ? 'ring-2 ring-amber ring-offset-2 ring-offset-pit' : ''}`}>
              <Icon name={ok ? 'check' : KIND_ICON[plan.kind]} size={ok ? 17 : 15} weight={ok ? 'bold' : 'fill'} />
            </span>
          </div>
        ))}
      </div>
      {showStreak && (
        <div className="mt-5 grid grid-cols-2 border-t border-line pt-4">
          <div><p className="t-label">Streak</p><p className="mt-1 flex items-baseline gap-1.5"><ExecNum className="t-numeral-3" value={st.current} /><span className="t-label">days</span></p></div>
          <div><p className="t-label">Longest</p><p className="mt-1 flex items-baseline gap-1.5"><ExecNum className="t-numeral-3" value={st.longest} /><span className="t-label">days</span></p></div>
        </div>
      )}
    </section>
  );
}
