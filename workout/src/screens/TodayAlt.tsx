// MOCK-UP ONLY (hidden route #/mock/today, not linked anywhere): the Today screen in a "middle ground" style for the
// owner to compare. Keeps the 70s character (room photo, sunset colours, 3D title, script logo, jersey tiles) and
// borrows Apple-style discipline: one primary action near the top, fewer boxes and badges, no stripe on every card,
// the 3D lettering only on the hero, the typewriter only for small section labels, and one spacing rhythm.
import { useMemo, useState } from 'react';
import { SunsetLogo } from '../components/Brand';
import { SessionList, StartButton } from '../components/DayView';
import { HabitsCard } from '../components/Habits';
import { WallText } from '../components/iron';
import { Icon } from '../components/Icon';
import { META, dayByKey } from '../data/program';
import { estimateDay } from '../logic/estimate';
import { fmtLong } from '../logic/dates';
import { WEEK_SESSIONS, dayNumber, milestones, streak, suggestedKey, weekDone, weekRings } from '../logic/motivation';
import { featuredDay } from '../logic/schedule';
import { useStore } from '../logic/store';
import { today } from '../lib/today';

export default function TodayAlt() {
  const date = today();
  const fd = featuredDay(date);
  const sessions = useStore((s) => s.sessions);
  const habits = useStore((s) => s.habits);
  const body = useStore((s) => s.body);
  const active = useStore((s) => s.active);
  const [chosen, setChosen] = useState<string | null>(null);
  const pickKey = active?.dayKey ?? chosen ?? (fd.started ? suggestedKey(sessions, date) : fd.plan.key);
  const plan = dayByKey(pickKey);
  const done = weekDone(sessions, fd.started ? date : META.startDate);
  const est = estimateDay(plan);
  const st = useMemo(() => streak(sessions, date), [sessions, date]);
  const r = useMemo(() => weekRings(sessions, habits, date), [sessions, habits, date]);
  const m = useMemo(() => milestones(body, date), [body, date]);
  const big = plan.title.length > 9, huge = plan.title.length > 11;
  const meta = [plan.slots.length > 0 && `Lift ${est.liftMin} min`, est.cardioMin > 0 && `${plan.slots.length ? 'Walk' : 'Cardio'} ${est.cardioMin} min`, est.sets > 0 && `${est.sets} sets`].filter(Boolean).join('  ·  ');
  return (
    <div className="alt-today">
      <header className="relative pt-[var(--safe-t)]">
        <div className="gutter mx-auto flex max-w-5xl items-center justify-between pt-4">
          <SunsetLogo sun="h-[12px] w-[22px]" text="text-[24px]" />
          <span className="grid h-11 w-11 place-items-center text-ash" aria-label="Settings"><Icon name="settings" /></span>
        </div>
        <div className="gutter mx-auto max-w-5xl">
          <p className="mt-6 text-[15px] text-ash">Day {dayNumber(date) || 1} of 365 · {fmtLong(date)}</p>
          <WallText className={`mt-1 ${huge ? 'text-[min(16.5vw,112px)]' : big ? 'text-[min(19vw,128px)]' : 'text-[min(27vw,176px)]'}`}>{plan.title}</WallText>
          <p className="mt-3 text-[17px] font-semibold text-chalk">{plan.subtitle}</p>
          <p className="mt-1 text-[15px] text-ash">{meta}</p>
        </div>
      </header>

      <div className="gutter mx-auto mt-6 max-w-5xl space-y-6">
        <StartButton plan={plan} date={fd.started ? date : META.startDate} />

        {/* this week: one quiet row instead of a big grid card */}
        <section aria-label="This week">
          <div className="mb-2 flex items-baseline justify-between px-1">
            <p className="label">This week</p>
            <p className="text-[13px] text-ash">{WEEK_SESSIONS.length - done.size} left · tap to switch</p>
          </div>
          <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
            {WEEK_SESSIONS.map((d) => {
              const isDone = done.has(d.key), on = d.key === pickKey;
              return (
                <button key={d.key} type="button" onClick={() => setChosen(d.key)}
                  className={`press flex h-10 shrink-0 items-center gap-1.5 rounded-full px-4 text-[14px] font-semibold ${on ? 'bg-chalk text-void' : isDone ? 'bg-white/[0.04] text-smoke' : 'bg-white/[0.07] text-chalk'}`}>
                  {isDone && <Icon name="check" size={14} />}{d.title}
                </button>
              );
            })}
          </div>
        </section>

        <SessionList plan={plan} />

        {/* the week in one strip: three numbers and the streak (no punch card, no tally slate) */}
        <section className="lit rounded-[14px] px-5 py-4" aria-label="Week summary">
          <div className="grid grid-cols-3">
            {[[`${r.lift.done}/${r.lift.goal}`, 'Lifting'], [`${r.conditioning.done}/${r.conditioning.goal}`, 'Cardio'], [`${Math.round((100 * r.habits.done) / r.habits.goal)}%`, 'Habits']].map(([v, k]) => (
              <div key={k}><p className="display text-[30px] leading-none">{v}</p><p className="mt-1 text-[13px] text-ash">{k}</p></div>
            ))}
          </div>
          <p className="mt-3 flex items-center gap-1.5 text-[13px] text-ash"><Icon name="flame" size={14} weight="fill" className="text-ember" />{st.current}-day streak</p>
        </section>

        {/* next milestone as one line with a thin bar */}
        {m.next && (
          <section className="lit rounded-[14px] px-5 py-4" aria-label="Next milestone">
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-[15px]"><span className="display text-[26px] leading-none">{m.fatToNext.toFixed(1)}</span> <span className="text-ash">lb of fat to {m.next.bf}%</span></p>
              <p className="text-[13px] text-ash">Next checkpoint</p>
            </div>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/[0.06]"><div className="h-full rounded-full bg-gradient-to-r from-[#E2566E] via-[#F07F3C] to-[#F6B84B]" style={{ width: `${Math.max(3, m.progress * 100)}%` }} /></div>
          </section>
        )}

        <HabitsCard date={date} />
      </div>
    </div>
  );
}
