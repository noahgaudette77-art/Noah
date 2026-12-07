import { motion } from 'framer-motion';
import { type RefObject, Suspense, lazy, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Wordmark } from '../components/Brand';
import { DayBar, DayHero, DayLine, DayNotes, ExercisesRow, Plate, StartBar, useStartSlot } from '../components/DayView';
import { HabitsRow } from '../components/Habits';
import { Icon } from '../components/Icon';
import { FirstWeek, Momentum } from '../components/Motivation';
import { OfflineBanner } from '../components/states';
import { Button, Sheet } from '../components/ui';
import { WeekPicker } from '../components/WeekPicker';
import { META, dayByKey } from '../data/program';
import { sound } from '../lib/sound';
import { today } from '../lib/today';
import { addDays, diffDays, fmtLong } from '../logic/dates';
import { WEEK_SESSIONS, dayNumber, hasWork, planFor, weekDone } from '../logic/motivation';
import { featuredDay, programWeekday, weekDates } from '../logic/schedule';
import { setsDone, setsTotal } from '../logic/session';
import { useStore } from '../logic/store';
import { haptic } from '../motion/haptics';
import { useSwipeStep } from '../motion/physics';
import { ms } from '../motion/tokens';
import './today.css';

const PICK = (d: string) => `tempo-pick-${d}`;
// The weekly report's entry is Week's own component (one entry everywhere). It lives in the report's chunk, shared
// with Week and fetched with it while the app is idle, so Today's first download does not carry the report.
const WeekReportLink = lazy(() => import('../components/WeekReport').then((m) => ({ default: m.WeekReportLink })));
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
    setDate(d); sound('ui-nav'); haptic('light');
    try { if (d === real) sessionStorage.removeItem(VIEW); else sessionStorage.setItem(VIEW, JSON.stringify({ on: real, date: d })); } catch { /* private mode */ }
  };
  return <DayPage key={date} date={date} real={real} onBack={canBack ? () => go(addDays(date, -1)) : null} onNext={date !== real ? () => go(addDays(date, 1)) : null} onToday={() => go(real)} />;
}

/**
 * The pendant, drawn once: a cord from the top edge, a cap, a dark enamel shade seen from a little below, its lit
 * mouth with a bone hairline on the near rim, and the light it throws (src/screens/today.css). After the Start
 * bar it is the brightest point in the room. It drifts a little slower than the page for the first 96 px of
 * scroll (.parallax) and comes up for `slow` when a session starts (`data-lit`). Still under reduced motion.
 * `data-co-lamp` (and the hero's `data-co-title`) are where the Cold Open's lamp and title land (src/coldopen).
 */
function Lamp({ at }: { at: RefObject<HTMLDivElement> }) {
  const id = `lamp${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return (
    <div ref={at} className="td-lamp parallax" aria-hidden="true" data-co-lamp="">
      <div className="td-lamp-light"><i className="td-lamp-cone" /><i className="td-lamp-halo" /><i className="td-lamp-surge" /></div>
      <span className="td-lamp-cord" />
      <svg className="td-lamp-shade" viewBox="0 0 64 40" fill="none">
        <defs>
          <radialGradient id={id} cx="32" cy="32.4" r="29.5" gradientUnits="userSpaceOnUse" gradientTransform="translate(0 27.46) scale(1 0.1525)">
            <stop offset="0" stopColor="#FFFAF0" />
            <stop offset="0.2" stopColor="#FFD45A" />
            <stop offset="0.62" stopColor="#FF9A2E" />
            <stop offset="1" stopColor="#9A3D14" />
          </radialGradient>
        </defs>
        {/* the cap and its collar */}
        <path d="M29.75 0h4.5v6.5h-4.5z" fill="#2A2622" />
        <path d="M27.25 6.5h9.5l1.75 4h-13z" fill="#1A1714" />
        <path d="M27.25 6.5h9.5" stroke="#EEE9DE" strokeOpacity="0.16" />
        {/* the shade: unlit on the outside, so it is a silhouette against its own light */}
        <path d="M25.5 10.5C24.6 19.5 11.2 23.4 2.5 31.9h59C52.8 23.4 39.4 19.5 38.5 10.5z" fill="#0D0B09" />
        <path d="M25.5 10.5C24.6 19.5 11.2 23.4 2.5 31.9M38.5 10.5C39.4 19.5 52.8 23.4 61.5 31.9" stroke="#EEE9DE" strokeOpacity="0.1" />
        {/* the mouth, lit from inside */}
        <ellipse cx="32" cy="31.9" rx="29.5" ry="4.5" fill={`url(#${id})`} />
        {/* the near rim catches the light */}
        <path d="M2.5 31.9A29.5 4.5 0 0 0 61.5 31.9" stroke="#EEE9DE" strokeOpacity="0.78" />
      </svg>
    </div>
  );
}

/**
 * The first screen ends where the plate's first row stands 12 px clear of the bar (.td-first, today.css). The probe is
 * an empty box that tall; the hero and the week are measured against it whenever either changes size (a banner, the
 * fonts arriving, a turned phone). When they need more room, keeping the plate 32 px under the week would put its
 * first row half under the bar, so it falls behind the bar instead (`data-sink`). A ResizeObserver reports after
 * layout and before paint, so the plate is never seen cut, not even for a frame, and it reads a layout the browser
 * has just made: the move into Today forces none.
 */
function useSink(first: RefObject<HTMLDivElement>, probe: RefObject<HTMLElement>) {
  useLayoutEffect(() => {
    const el = first.current, room = probe.current;
    const low = el?.querySelector<HTMLElement>(':scope > .td-low');
    if (!el || !room || !low || typeof ResizeObserver !== 'function') return;
    const ro = new ResizeObserver(() => {
      const box = el.getBoundingClientRect(), peek = room.getBoundingClientRect().height;
      const need = low.getBoundingClientRect().bottom - box.top + parseFloat(getComputedStyle(el).paddingBottom || '0');
      el.toggleAttribute('data-sink', peek > 0 && need > peek + 0.5);
    });
    for (const n of el.children) ro.observe(n, { box: 'border-box' });
    return () => ro.disconnect();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
}

const two = (n: number) => String(n).padStart(2, '0');
/** 9:04, or 1:09:04 once an hour is up */
const clock = (span: number) => {
  const s = Math.max(0, Math.floor(span / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
};
/** The running session, said as two figures: how long, how far. The clock ticks; nothing else moves. */
function Live({ startedAt, done, total }: { startedAt: number; done: number; total: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = window.setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  return (
    <p className="td-live t-data" aria-label={`Session running. ${done} of ${total} sets logged.`}>
      <span aria-hidden="true"><b className="is-live">{clock(now - startedAt)}</b> elapsed</span>
      <span aria-hidden="true"><b>{done}</b> of {total} sets</span>
    </p>
  );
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
  const pickKey = mine?.dayKey ?? chosen ?? (fd.started ? planFor(sessions, date).key : fd.plan.key);
  const choose = (k: string) => { setChosen(k); try { sessionStorage.setItem(PICK(date), k); } catch { /* private mode */ } };
  const plan = dayByKey(pickKey);
  const done = weekDone(sessions, fd.started ? date : META.startDate);
  const left = WEEK_SESSIONS.filter((x) => !done.has(x.key));
  const sessionDate = fd.started ? date : META.startDate;
  const longDate = new Date(`${sessionDate}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  const [switching, setSwitching] = useState(false);
  // a horizontal swipe on the hero steps a day, through the same handlers as the two chevrons
  const swipe = useSwipeStep<HTMLDivElement>({ onPrev: onBack, onNext });
  // Today logs the day it shows: stepped back, it is that day, under its "Logging for" banner (backfill)
  const slot = useStartSlot(plan, sessionDate, true, !fd.started, true);
  // the week's last day: the entry to its report, when the week holds logged work (the link is null otherwise)
  const week = weekDates(date);
  const report = fd.started && programWeekday(date) === 0 && sessions.some((s) => week.includes(s.date) && hasWork(s));

  // the lamp answers the finger on the Start bar: up at once, and back down `slow` after the finger has gone
  const lamp = useRef<HTMLDivElement>(null);
  const dim = useRef(0);
  const press = (down: boolean) => {
    clearTimeout(dim.current);
    if (down) lamp.current?.setAttribute('data-lit', '');
    else dim.current = window.setTimeout(() => lamp.current?.removeAttribute('data-lit'), ms.slow);
  };
  useEffect(() => () => clearTimeout(dim.current), []);

  // the plate's first row stands clear of the bar, or falls behind it: never half under it
  const first = useRef<HTMLDivElement>(null);
  const probe = useRef<HTMLElement>(null);
  useSink(first, probe);

  return (
    <div className="td-page" data-dock={slot === 'none' ? 'none' : undefined}>
      <DayBar title={past ? fmtLong(date) : 'Today'} />
      <div className="td-cols mx-auto max-w-5xl">
        <div className="td-first" ref={first}>
          <i className="td-probe" ref={probe} aria-hidden="true" />
          <header className="relative pt-[var(--safe-t)]">
            <Lamp at={lamp} />
            <div className="gutter relative flex h-14 items-center justify-between">
              <span className="lg:invisible"><Wordmark /></span>
              {/* Step back a day to log what you missed; forward again up to today. Always the pair, each in its own
                  slot, so it reads as paging through days (a lone '<' on the home tab reads as Back) and '<' holds
                  still for a second tap. The one that cannot act is disabled: '>' on today, '<' on day one. */}
              {(onBack || onNext) && (
                <div className="td-pager">
                  <button type="button" className="press control td-pager-btn" onClick={onBack ?? undefined} disabled={!onBack} aria-label="Previous day"><Icon name="chevron-left" size={20} /></button>
                  <button type="button" className="press control td-pager-btn" onClick={onNext ?? undefined} disabled={!onNext} aria-label="Next day"><Icon name="chevron-right" size={20} /></button>
                </div>
              )}
            </div>
            <div className="gutter relative">
              {/* the lamp hangs here */}
              <div className="h-12" aria-hidden="true" />
              <OfflineBanner className="mt-4" />
              {past && (
                <div className="td-banner control mt-4" role="status">
                  <p>Logging for {ago === 1 ? 'yesterday' : `${ago} days ago`}</p>
                  <Button variant="quiet" size="sm" onClick={onToday}>Back to today</Button>
                </div>
              )}
              {/* the hero stands in the lamp's pool: the day, the session, one line */}
              <motion.div ref={swipe.ref} style={swipe.style} className="pt-8">
                <DayHero
                  date={fd.started ? longDate : `Starts ${fmtLong(META.startDate)}`}
                  aside={fd.started ? `Day ${dayNumber(date)} of 365` : undefined}
                  title={<span data-co-title="">{plan.title}</span>} label={plan.title}>
                  {mine ? <Live startedAt={mine.startedAt} done={setsDone(mine)} total={setsTotal(mine)} /> : <DayLine plan={plan} />}
                </DayHero>
                {!mine && (
                  <Button variant="quiet" size="sm" className="td-swap mt-3" onClick={() => setSwitching(true)} aria-haspopup="dialog">
                    Do a different one
                  </Button>
                )}
              </motion.div>
            </div>
            {/* a day stepped back to is logged under its own date: the banner above says so */}
            <StartBar plan={plan} date={sessionDate} early={!fd.started} backfill onPress={press} />
          </header>
          {/* 48 under the hero block (optically: from the swap's words when it is there), then the wall, then the plate */}
          <div className="td-low gutter" data-after={mine ? 'line' : 'swap'}>
            {fd.started ? <Momentum date={date} /> : <FirstWeek date={date} days={fd.daysUntilStart} />}
          </div>
        </div>

        {/* the first screen ends where the plate's first row stands clear of the bar (.td-first, today.css) */}
        <div className="td-body gutter space-y-8" data-fold-root="">
          {report && <Suspense fallback={<div className="td-report-hold" aria-hidden="true" />}><WeekReportLink date={date} /></Suspense>}
          <Plate label="The session and the day’s habits">
            <ExercisesRow plan={plan} />
            <HabitsRow date={date} today={real} />
          </Plate>
          <DayNotes plan={plan} date={sessionDate} now={real} />
        </div>
      </div>
      <div className="td-end" aria-hidden="true" />

      <Sheet open={switching} onClose={() => setSwitching(false)} title="This week">
        <WeekPicker sessions={WEEK_SESSIONS} done={done} left={left.length} pick={pickKey} locked={!!mine} onPick={(k) => { choose(k); setSwitching(false); }} />
      </Sheet>
    </div>
  );
}
