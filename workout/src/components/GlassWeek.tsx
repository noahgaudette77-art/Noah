// PREVIEW variants for the time card + streak (chosen via ?wk=A or ?wk=B), in the black-tinted glossy glass.
import { useMemo } from 'react';
import { fmtWeekday } from '../logic/dates';
import { dayDone, streak } from '../logic/motivation';
import { programDay, weekDates } from '../logic/schedule';
import { useStore } from '../logic/store';
import { ChalkTally } from './ChalkTally';
import { Icon, type IconName } from './Icon';
import { Label } from './ui';

const KIND_ICON: Record<string, IconName> = { strength: 'dumbbell', conditioning: 'bike', recovery: 'heat', rest: 'moon' };
const SHORT: Record<string, string> = { strength: 'Lift', conditioning: 'Bike', recovery: 'Easy', rest: 'Rest' };
const SUN = 'linear-gradient(180deg, #FFEC8A 0%, #FFC54A 35%, #FF8A33 70%, #FF4D94 100%)';

function useWeek(date: string) {
  const sessions = useStore((s) => s.sessions);
  const days = useMemo(() => weekDates(date).map((d) => ({ d, plan: programDay(d).plan, done: dayDone(sessions, d) })), [sessions, date]);
  const st = useMemo(() => streak(sessions, date), [sessions, date]);
  const done = days.filter((x) => x.done && x.plan.kind !== 'rest').length;
  const planned = days.filter((x) => x.plan.kind !== 'rest').length;
  return { days, st, done, planned };
}

/** A: the same two cards, rebuilt in glass. */
export function GlassWeekA({ date }: { date: string }) {
  const { days, st, done, planned } = useWeek(date);
  return (
    <>
      <section className="lit p-4" aria-label={`This week: ${done} of ${planned} sessions done`}>
        <div className="flex items-baseline justify-between px-1">
          <Label>Time card</Label>
          <p className="display text-[22px] leading-none">{done}<span className="text-smoke">/{planned}</span></p>
        </div>
        <div className="mt-3 grid grid-cols-7 gap-1.5">
          {days.map(({ d, plan, done: ok }) => (
            <div key={d} className="flex flex-col items-center gap-1.5">
              <span className={`text-[12px] font-semibold ${d === date ? 'text-chalk' : 'text-smoke'}`}>{fmtWeekday(d).slice(0, 3)}</span>
              <span className={`grid h-12 w-full place-items-center rounded-[10px] ${ok ? 'text-[#2A0F24]' : 'pill-glass text-ash'} ${d === date && !ok ? 'ring-1 ring-chalk/70' : ''}`}
                style={ok ? { background: SUN, boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.6), 0 6px 16px -6px rgba(255,110,70,0.7)' } : undefined}>
                {ok ? <Icon name="check" size={20} /> : <span className="flex flex-col items-center gap-0.5"><Icon name={KIND_ICON[plan.kind]} size={15} /><span className="text-[9px] font-semibold uppercase tracking-wide">{SHORT[plan.kind]}</span></span>}
              </span>
            </div>
          ))}
        </div>
      </section>
      <div className="glass-tally"><ChalkTally count={st.current} longest={st.longest} /></div>
    </>
  );
}

/** B: one card, WHOOP / Apple Fitness style: a row of day circles and the streak underneath. */
export function GlassWeekB({ date }: { date: string }) {
  const { days, st, done, planned } = useWeek(date);
  return (
    <section className="lit p-5" aria-label={`This week: ${done} of ${planned} sessions done, ${st.current}-day streak`}>
      <div className="flex items-baseline justify-between">
        <Label>This week</Label>
        <p className="text-[14px] font-semibold text-ash">{done} of {planned} sessions</p>
      </div>
      <div className="mt-4 grid grid-cols-7 gap-1">
        {days.map(({ d, plan, done: ok }) => (
          <div key={d} className="flex flex-col items-center gap-2">
            <span className={`grid h-11 w-11 place-items-center rounded-full ${ok ? 'text-[#2A0F24]' : plan.kind === 'rest' ? 'text-smoke' : 'pill-glass text-ash'} ${d === date ? 'ring-2 ring-chalk ring-offset-2 ring-offset-transparent' : ''}`}
              style={ok ? { background: SUN, boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.6), 0 0 16px -2px rgba(255,120,70,0.75)' } : plan.kind === 'rest' ? { boxShadow: 'inset 0 0 0 1.5px rgba(255,255,255,0.18)' } : undefined}>
              <Icon name={ok ? 'check' : KIND_ICON[plan.kind]} size={ok ? 20 : 16} />
            </span>
            <span className={`text-[12px] font-semibold ${d === date ? 'text-chalk' : 'text-smoke'}`}>{fmtWeekday(d).slice(0, 1)}</span>
          </div>
        ))}
      </div>
      <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-4">
        <div className="flex items-center gap-3">
          <Icon name="flame" size={34} weight="fill" className="text-ember drop-shadow-[0_0_12px_rgba(255,140,50,0.75)]" />
          <p className="display retro text-[48px] leading-none">{st.current}</p>
          <p className="text-[15px] font-semibold leading-tight">day<br />streak</p>
        </div>
        <p className="text-right text-[13px] text-ash">Longest<br /><span className="display text-[24px] text-chalk">{st.longest}</span></p>
      </div>
    </section>
  );
}
