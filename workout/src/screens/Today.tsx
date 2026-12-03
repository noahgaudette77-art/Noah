import { Wordmark } from '../components/Brand';
import { DayExtras, SessionList, StartButton } from '../components/DayView';
import { HabitsCard } from '../components/Habits';
import { ReviewCard, WeekCard } from '../components/Motivation';
import { META, dayByKey } from '../data/program';
import { useState } from 'react';
import { useStore } from '../logic/store';
import { WEEK_SESSIONS, suggestedKey, weekDone } from '../logic/motivation';
import { addDays, diffDays, fmtLong, fmtShort } from '../logic/dates';
import { Icon } from '../components/Icon';
import { play } from '../lib/sfx';
import { dayNumber } from '../logic/motivation';
import { WeekPicker } from '../components/WeekPicker';
import { featuredDay, programWeekday } from '../logic/schedule';
import { today } from '../lib/today';
import { Ticker } from '../components/Blood';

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
  const longDate = new Date(`${sessionDate}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  return (
    <div>
      <header className="relative pt-[var(--safe-t)]">
        <div className="gutter mx-auto flex h-16 max-w-5xl items-center justify-between pt-2">
          <span className="lg:invisible"><Wordmark /></span>
          {/* step back a day to log what you missed; forward again up to today */}
          {(onBack || onNext) && (
            <div className="flex items-center gap-1.5">
              <button type="button" className="press grid h-11 w-11 place-items-center rounded-full pill-glass text-ash disabled:opacity-25" onClick={onBack ?? undefined} disabled={!onBack} aria-label="Previous day"><Icon name="chevL" size={17} weight="regular" /></button>
              <button type="button" className="press grid h-11 w-11 place-items-center rounded-full pill-glass text-ash disabled:opacity-25" onClick={onNext ?? undefined} disabled={!onNext} aria-label="Next day"><Icon name="chevR" size={17} weight="regular" /></button>
            </div>
          )}
        </div>
        <div className="gutter mx-auto max-w-5xl">
          {past && (
            <div className="mt-3 flex items-center justify-between gap-3 border-l-2 border-red py-1.5 pl-3.5" role="status">
              <p className="text-[15px] font-medium">Logging for {ago === 1 ? 'yesterday' : `${ago} days ago`}</p>
              <button type="button" onClick={onToday} className="press h-9 rounded-full px-4 text-[13px] font-semibold text-ash pill-glass hover:text-chalk">Back to today</button>
            </div>
          )}
          <p className="eyebrow mt-9">{fd.started ? <>{longDate}<span className="mx-2 text-red">/</span>Day {dayNumber(date)} of 365</> : eyebrow}</p>
          <h1 className="display title-in mt-4 text-[min(19vw,88px)] leading-[0.92] sm:text-[104px]"><span className="sr-only">{plan.title}: </span><span aria-hidden="true">{plan.title}</span></h1>
          <p className="mt-3 text-[17px] text-ash">{plan.subtitle}</p>
          <span className="rule rule-in mt-6" aria-hidden="true" />
          <div className="flex flex-wrap gap-1.5 empty:hidden [&:not(:empty)]:mt-5">
            {plan.sauna && <span className="dymo">Sauna {plan.sauna} min</span>}
            {plan.kind === 'rest' && <span className="dymo">Rest day</span>}
          </div>
        </div>
      </header>

      <div className="gutter relative mx-auto mt-8 max-w-5xl space-y-6">
        {!fd.started && <p className="text-sm text-ash">Day one is {fmtShort(META.startDate)}. You can run it early to learn the movements.</p>}
        <StartButton plan={plan} date={sessionDate} />
      </div>
      {fd.started && <div className="mt-8"><Ticker date={date} /></div>}
      <div className="gutter relative mx-auto mt-8 max-w-5xl space-y-6">
        <WeekPicker sessions={WEEK_SESSIONS} done={done} left={left.length} pick={pickKey} locked={!!mine} onPick={choose} />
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
