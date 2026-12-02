import { Wordmark } from '../components/Brand';
import { DayExtras, SessionList, StartButton } from '../components/DayView';
import { HabitsCard } from '../components/Habits';
import { WallText } from '../components/iron';
import { ReviewCard, WeekCard } from '../components/Motivation';
import { META, dayByKey } from '../data/program';
import { useState } from 'react';
import { useStore } from '../logic/store';
import { execLevel } from '../logic/storage';
import { WEEK_SESSIONS, suggestedKey, weekDone } from '../logic/motivation';
import { addDays, diffDays, fmtLong, fmtShort } from '../logic/dates';
import { Icon } from '../components/Icon';
import { play } from '../lib/sfx';
import { dayNumber } from '../logic/motivation';
import { WeekPicker } from '../components/WeekPicker';
import { featuredDay, programWeekday } from '../logic/schedule';
import { today } from '../lib/today';
import { Splatter, Ticker } from '../components/Blood';

const PICK = (d: string) => `tempo-pick-${d}`;
// the day being viewed when you step back to log a missed day; remembered for the tab, only for this calendar day
const VIEW = 'tempo.viewDate';
function readView(real: string): string {
  try {
    const v = JSON.parse(sessionStorage.getItem(VIEW) ?? 'null') as { on: string; date: string } | null;
    if (v && v.on === real && diffDays(v.date, real) < 0) return v.date;
  } catch { /* private mode */ }
  return real;
}

/** Today, or an earlier day you step back to (to log a workout or the basics you forgot). Never ahead of today. */
export default function Today() {
  const real = today();
  const [date, setDate] = useState(() => readView(real));
  // earliest day you can step back to: Day 1 (nothing to log before the program starts)
  const first = META.startDate;
  const canBack = diffDays(date, first) > 0;
  const go = (d: string) => {
    if (diffDays(d, real) > 0 || diffDays(d, first) < 0) return;
    setDate(d); play('whoosh');
    try { if (d === real) sessionStorage.removeItem(VIEW); else sessionStorage.setItem(VIEW, JSON.stringify({ on: real, date: d })); } catch { /* private mode */ }
  };
  return <DayPage key={date} date={date} real={real} onBack={canBack ? () => go(addDays(date, -1)) : null} onNext={date !== real ? () => go(addDays(date, 1)) : null} onToday={() => go(real)} />;
}

function DayPage({ date, real, onBack, onNext, onToday }: { date: string; real: string; onBack: (() => void) | null; onNext: (() => void) | null; onToday: () => void }) {
  const past = date !== real;
  const ago = diffDays(real, date);
  const fd = featuredDay(date);
  const sessions = useStore((s) => s.sessions);
  const active = useStore((s) => s.active);
  // flexible weeks: you choose which of this week's sessions to do today (a running session always wins)
  const [chosen, setChosen] = useState<string | null>(() => { try { return sessionStorage.getItem(PICK(date)); } catch { return null; } });
  const mine = active && active.date === (fd.started ? date : META.startDate) ? active : null;
  const pickKey = mine?.dayKey ?? chosen ?? (fd.started ? suggestedKey(sessions, date) : fd.plan.key);
  const choose = (k: string) => { setChosen(k); try { sessionStorage.setItem(PICK(date), k); } catch { /* private mode */ } };
  const plan = dayByKey(pickKey);
  const done = weekDone(sessions, fd.started ? date : META.startDate);
  const left = WEEK_SESSIONS.filter((x) => !done.has(x.key));
  const sessionDate = fd.started ? date : META.startDate;
  const eyebrow = fd.started
    ? `Day ${dayNumber(date)} of 365 · ${fmtLong(date)}`
    : `Starts ${fmtLong(META.startDate)} · in ${fd.daysUntilStart} day${fd.daysUntilStart === 1 ? '' : 's'}`;
  const big = plan.title.length > 9, huge = plan.title.length > 11;
  const exec = useStore((s) => execLevel(s.settings));
  const longDate = new Date(`${sessionDate}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  return (
    <div>
      <header className="relative pt-[var(--safe-t)]">
        <div className="gutter mx-auto flex max-w-5xl items-center justify-between pt-4">
          <span className="lg:invisible"><Wordmark /></span>
          {/* step back a day to log what you missed; forward again up to today */}
          {(onBack || onNext) && (
            <div className="flex items-center gap-2">
              <button type="button" className="grid h-12 w-12 place-items-center rounded-full lit-raised disabled:opacity-30" onClick={onBack ?? undefined} disabled={!onBack} aria-label="Previous day"><Icon name="chevL" /></button>
              <button type="button" className="grid h-12 w-12 place-items-center rounded-full lit-raised disabled:opacity-30" onClick={onNext ?? undefined} disabled={!onNext} aria-label="Next day"><Icon name="chevR" /></button>
            </div>
          )}
        </div>
        <div className="gutter mx-auto max-w-5xl">
          {past && (
            <div className="mt-4 flex items-center justify-between gap-3 rounded-[18px] bg-[#FFD45A]/[0.12] px-4 py-3 shadow-[inset_0_0_0_1px_rgba(255,212,90,0.35)]" role="status">
              <p className="text-[15px] font-semibold text-[#FFE29A]">Logging for {ago === 1 ? 'yesterday' : `${ago} days ago`}</p>
              <button type="button" onClick={onToday} className="rounded-full bg-white/[0.08] px-4 py-2 text-sm font-semibold text-chalk hover:bg-white/[0.14]">Back to today</button>
            </div>
          )}
          {/* with the executive layer on, the day and date move onto the appointment card below */}
          {exec === 'off' && <p className="label mt-4 text-ash">{eyebrow}</p>}
          {exec !== 'off' && <div className="mt-4" />}
          {/* the session name, stencilled on the wall of the entrance */}
          {/* wipes on once when the page opens; scrolls naturally with the page */}
          <div className="paint-on">
            <WallText className={`mt-2 ${huge ? 'text-[min(16.5vw,112px)]' : big ? 'text-[min(19vw,128px)]' : 'text-[min(27vw,176px)]'}`}>{plan.title}</WallText>
          </div>
          <h1 className="sr-only">{plan.title}: {plan.subtitle}</h1>
          <p className="typed mt-2 text-[17px] text-ash">{plan.subtitle}</p>
        </div>
        <div className="gutter mx-auto max-w-5xl">
          <div className="flex flex-wrap gap-1.5 empty:hidden [&:not(:empty)]:mt-6">
            {plan.sauna && <span className="dymo">Sauna {plan.sauna} min</span>}
            {plan.kind === 'rest' && <span className="dymo">Rest day</span>}
          </div>
        </div>
      </header>

      {fd.started && <div className="mt-5"><Ticker date={date} /></div>}
      <div className="gutter relative mx-auto mt-6 max-w-5xl space-y-5">
        {!fd.started && <p className="text-center text-sm text-ash">Day one is {fmtShort(META.startDate)}. You can run it early to learn the movements.</p>}
        <WeekPicker sessions={WEEK_SESSIONS} done={done} left={left.length} pick={pickKey} locked={!!mine} onPick={choose} />
        {exec === 'off' ? <StartButton plan={plan} date={sessionDate} /> : (
          // the day's hero: a heavy-stock business card with the date in serif, the start button set into it
          <section className="spot exec-in" aria-label="Today's appointment">
            <div className="lit biz-card sheen p-5">
              <Splatter seed={11} size={96} className="absolute -right-7 top-[calc(50%-58px)] rotate-[12deg]" />
              <div className="flex items-baseline justify-between gap-3">
                <p className="label">{past ? 'Logging a past day' : fd.started ? "Today's appointment" : 'First appointment'}</p>
                <p className="label tabular-nums">{fd.started ? `No. ${dayNumber(date)} of 365` : `In ${fd.daysUntilStart} day${fd.daysUntilStart === 1 ? '' : 's'}`}</p>
              </div>
              <p className="serif mt-3 text-[31px]">{longDate}</p>
              <div className="hairline my-4" />
              <StartButton plan={plan} date={sessionDate} />
            </div>
          </section>
        )}
        <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <div className="space-y-5">
            {fd.started && programWeekday(date) === 0 && <ReviewCard date={date} />}
            <SessionList plan={plan} />
            <DayExtras plan={plan} />
          </div>
          <div className="space-y-5">
            {fd.started && <WeekCard date={date} />}
            <HabitsCard date={date} today={real} />
          </div>
        </div>
      </div>
    </div>
  );
}
