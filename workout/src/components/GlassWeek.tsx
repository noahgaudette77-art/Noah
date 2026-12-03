// This week in one card: a row of day circles (a finished day fills with the accent) and the streak underneath.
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
    <section className="lit exec-in p-5" aria-label={`This week: ${done} of ${planned} sessions done, ${st.current}-day streak`}>
      <div className="flex items-baseline justify-between">
        <h2 className="text-[20px] font-bold tracking-[-0.02em]">Days</h2>
        <p className="text-[14px] text-smoke"><span className="font-semibold text-chalk">{done}</span> of {planned} sessions</p>
      </div>
      <div className="mt-4 grid grid-cols-7 gap-1">
        {days.map(({ d, plan, done: ok }) => (
          <div key={d} className="flex flex-col items-center gap-2">
            <span className={`text-[12px] font-semibold ${d === date ? 'text-accent' : 'text-smoke'}`}>{fmtWeekday(d).slice(0, 1)}</span>
            <span className={`grid h-10 w-10 place-items-center rounded-full ${ok ? 'bg-accent text-void' : plan.kind === 'rest' ? 'bg-iron/50 text-smoke/70' : 'bg-iron text-smoke'} ${d === date && !ok ? 'ring-2 ring-accent ring-offset-2 ring-offset-[#1B1F3B]' : ''}`}>
              <Icon name={ok ? 'check' : KIND_ICON[plan.kind]} size={ok ? 17 : 15} weight={ok ? 'bold' : 'fill'} />
            </span>
          </div>
        ))}
      </div>
      {showStreak && (
        <div className="mt-5 grid grid-cols-2 border-t border-white/[0.07] pt-4">
          <div><p className="label">Streak</p><p className="display mt-0.5 text-[30px] leading-none text-move"><ExecNum value={st.current} /><span className="ml-1 text-[15px] font-semibold text-ash">days</span></p></div>
          <div><p className="label">Longest</p><p className="display mt-0.5 text-[30px] leading-none"><ExecNum value={st.longest} /><span className="ml-1 text-[15px] font-semibold text-ash">days</span></p></div>
        </div>
      )}
    </section>
  );
}
