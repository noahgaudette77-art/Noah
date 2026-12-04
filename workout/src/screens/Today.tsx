import { Wordmark } from '../components/Brand';
import { DayExtras, SessionList, StartButton } from '../components/DayView';
import { HabitsCard } from '../components/Habits';
import { Momentum, ReviewCard } from '../components/Motivation';
import { META, dayByKey } from '../data/program';
import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { OfflineBanner } from '../components/states';
import { tween } from '../motion/tokens';
import { useSwipeStep } from '../motion/physics';
import { useStore } from '../logic/store';
import { WEEK_SESSIONS, suggestedKey, weekDone } from '../logic/motivation';
import { addDays, diffDays, fmtLong, fmtShort } from '../logic/dates';
import { Icon } from '../components/Icon';
import { play } from '../lib/sfx';
import { dayNumber } from '../logic/motivation';
import { WeekPicker } from '../components/WeekPicker';
import { featuredDay, programWeekday } from '../logic/schedule';
import { today } from '../lib/today';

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
  const [switching, setSwitching] = useState(false);
  // a horizontal swipe on the hero steps a day, through the same handlers as the two chevrons
  const swipe = useSwipeStep<HTMLDivElement>({ onPrev: onBack, onNext });
  return (
    <div>
      <header className="relative pt-[var(--safe-t)]">
        <div className="gutter mx-auto flex h-14 max-w-5xl items-center justify-between pt-1">
          <span className="lg:invisible"><Wordmark /></span>
          {/* step back a day to log what you missed; forward again up to today */}
          {(onBack || onNext) && (
            <div className="flex items-center gap-2">
              <button type="button" className="press control grid h-11 w-11 place-items-center rounded-full text-concrete disabled:opacity-30" onClick={onBack ?? undefined} disabled={!onBack} aria-label="Previous day"><Icon name="chevL" size={17} weight="bold" /></button>
              <button type="button" className="press control grid h-11 w-11 place-items-center rounded-full text-concrete disabled:opacity-30" onClick={onNext ?? undefined} disabled={!onNext} aria-label="Next day"><Icon name="chevR" size={17} weight="bold" /></button>
            </div>
          )}
        </div>
        <div className="gutter mx-auto max-w-5xl">
          <OfflineBanner className="mt-3" />
          {past && (
            <div className="control mt-3 flex min-h-[52px] items-center justify-between gap-3 py-1.5 pl-4 pr-1.5" role="status">
              <p className="text-[14px] font-medium">Logging for {ago === 1 ? 'yesterday' : `${ago} days ago`}</p>
              <button type="button" onClick={onToday} className="press hit h-9 rounded-s bg-bone px-3.5 text-[13px] font-semibold text-ink">Back to today</button>
            </div>
          )}
          {/* the hero stands in the lamp's pool: the day, the session, one lit button */}
          <motion.div ref={swipe.ref} style={swipe.style} className="pb-2 pt-[9vh] sm:pt-[12vh]">
            <p className="t-label">{fd.started ? <><span className="text-bone">{longDate}</span>, day {dayNumber(date)} of 365</> : eyebrow}</p>
            <h1 className="t-display-1 title-in mt-3"><span className="sr-only">{plan.title}: </span><span aria-hidden="true">{plan.title}</span></h1>
            <p className="mt-3 text-concrete">{plan.subtitle}{plan.sauna ? `, then ${plan.sauna} min of sauna` : ''}</p>
            <div className="mt-8 max-w-md space-y-2">
              {!fd.started && <p className="t-body-2 pb-1 text-concrete">Day one is {fmtShort(META.startDate)}. You can run it early to learn the movements.</p>}
              <StartButton plan={plan} date={sessionDate} hero />
              <button type="button" disabled={!!mine} onClick={() => setSwitching((v) => !v)} aria-expanded={switching}
                className="press mx-auto flex h-11 items-center px-4 text-[14px] font-medium text-concrete underline decoration-bone/40 decoration-1 underline-offset-4 disabled:hidden">
                {switching ? 'Keep this workout' : left.length ? `Do a different one (${left.length} left this week)` : 'Do a different one'}
              </button>
            </div>
          </motion.div>
        </div>
        <AnimatePresence initial={false}>
          {switching && (
            <motion.div key="pick" className="gutter mx-auto max-w-5xl overflow-hidden" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={tween('slow', 'weight')}>
              <div className="pb-2 pt-1"><WeekPicker sessions={WEEK_SESSIONS} done={done} left={left.length} pick={pickKey} locked={!!mine} onPick={(k) => { choose(k); setSwitching(false); }} /></div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      <div className="gutter relative mx-auto mt-10 max-w-5xl">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <div className="space-y-4">
            {fd.started && <Momentum date={date} />}
          </div>
          <div className="space-y-4 lg:row-span-2">
            {fd.started && programWeekday(date) === 0 && <ReviewCard date={date} />}
            <SessionList plan={plan} foldable />
            <DayExtras plan={plan} />
            <HabitsCard date={date} today={real} foldable />
          </div>
        </div>
      </div>
    </div>
  );
}
