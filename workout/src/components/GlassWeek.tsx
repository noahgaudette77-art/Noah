// This week in one card: a row of day circles (a finished day fills red) and the streak underneath.
import { useMemo } from 'react';
import { fmtWeekday } from '../logic/dates';
import { WEEK_SESSIONS, dayDone, streak, weekDone } from '../logic/motivation';
import { programDay, weekDates } from '../logic/schedule';
import { useStore } from '../logic/store';
import { Icon, type IconName } from './Icon';
import { Label } from './ui';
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

export function GlassWeek({ date }: { date: string }) {
  const { days, st, done, planned } = useWeek(date);
  return (
    <section className="lit exec-in p-5" aria-label={`This week: ${done} of ${planned} sessions done, ${st.current}-day streak`}>
      <div className="flex items-baseline justify-between">
        <Label>This week</Label>
        <p className="text-[13px] text-smoke">{done} of {planned} sessions</p>
      </div>
      <div className="mt-4 grid grid-cols-7 gap-1">
        {days.map(({ d, plan, done: ok }) => (
          <div key={d} className="flex flex-col items-center gap-2">
            <span className={`grid h-10 w-10 place-items-center rounded-full ${ok ? 'bg-red text-[#0B0A09]' : plan.kind === 'rest' ? 'text-smoke/60' : 'pill-glass text-smoke'} ${d === date ? 'ring-1 ring-chalk ring-offset-[3px] ring-offset-[#131210]' : ''}`}>
              <Icon name={ok ? 'check' : KIND_ICON[plan.kind]} size={ok ? 16 : 14} weight={ok ? 'bold' : 'regular'} />
            </span>
            <span className={`text-[11px] font-semibold ${d === date ? 'text-chalk' : 'text-smoke'}`}>{fmtWeekday(d).slice(0, 1)}</span>
          </div>
        ))}
      </div>
      <div className="mt-5 flex items-end justify-between border-t border-white/[0.08] pt-5">
        <div className="flex items-baseline gap-3">
          <p className="display text-[48px] leading-none"><ExecNum value={st.current} /></p>
          <p className="label">Day streak</p>
        </div>
        <p className="flex items-baseline gap-2"><span className="label">Longest</span><span className="display text-[24px] leading-none"><ExecNum value={st.longest} /></span></p>
      </div>
    </section>
  );
}
