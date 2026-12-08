import { motion } from 'framer-motion';
import { type MutableRefObject, type ReactNode, type RefObject, Suspense, lazy, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Wordmark } from '../components/Brand';
import { DayHero, DayLine, DayNotes, ExercisesRow, Plate, StartBar, useStartSlot } from '../components/DayView';
import { HabitsRow } from '../components/Habits';
import { ProteinRow } from '../components/Protein';
import { TodayRings } from '../components/TodayRings';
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
 * Where the plate stands on the first screen (.td-first, today.css). The probe is an empty box as tall as the room
 * above the slot; the hero, the week and the plate's rows (closed) are measured against it whenever any of them
 * changes size (a banner, the fonts arriving, a turned phone), and the first screen takes the first of these that fits.
 * The tier is the plate's alone:
 *   whole  the whole plate stands 12 px clear of the bar, with at least 32 px of wall under the week: every row is
 *          seen, and nothing waits under the bar
 *   row    its first row does, and the rest goes on behind the bar (a narrow phone)
 *   sink   neither: keeping the plate 32 px under the week would put its first row half under the bar, so it falls
 *          behind the bar instead (`data-sink`) and the first screen ends in wall. When the week's last line then
 *          stands within 12 px of the bar's fade (both banners on a small phone), nothing scrolls under the bar at
 *          rest, so the fade waits for the scroll (`data-fade-in`, `--fade-in`: the px it takes to bring that line 12 px
 *          clear) and the line is never dimmed by it.
 * The week's report (its last day) never takes the plate's place: its entry leads the plate only where the two stand
 * whole together, 32 px apart; anywhere else it follows the plate and its notes (`order`, see Below). A whole plate
 * with nothing after it is where the page ends (`data-flush`): it does not scroll to show nothing new.
 * A ResizeObserver reports after layout and before paint, so the plate is never seen cut, not even for a frame, and it
 * reads a layout the browser has just made: the move into Today forces none. A change of order is committed at once
 * (flushSync) inside that report, so the order and the fit are painted together.
 */
const FADE = 40;
type Order = MutableRefObject<((lead: boolean) => void) | null>;
function useFit(page: RefObject<HTMLDivElement>, first: RefObject<HTMLDivElement>, probe: RefObject<HTMLElement>, body: RefObject<HTMLDivElement>, order: Order) {
  useLayoutEffect(() => {
    const root = page.current, el = first.current, room = probe.current, rest = body.current;
    const low = el?.querySelector<HTMLElement>(':scope > .td-low');
    if (!root || !el || !room || !rest || !low || typeof ResizeObserver !== 'function') return;
    let was = '';
    let led = false;
    const fit = () => {
      const peek = room.getBoundingClientRect().height;
      // a desktop (the plate stands beside the hero), or a page kept off screen: nothing to fit
      if (!(peek > 0)) return;
      const week = low.getBoundingClientRect().bottom;
      const need = week - el.getBoundingClientRect().top + 32;
      const plate = rest.querySelector<HTMLElement>(':scope > .dp');
      const heads = plate ? [...plate.querySelectorAll<HTMLElement>(':scope > .dp-head')] : [];
      const rows = heads.reduce((a, h) => a + h.getBoundingClientRect().height, 0);
      const one = heads[0]?.getBoundingClientRect().height ?? 0;
      // the week's report: its entry and the 32 px between it and the plate (none, most days)
      const entry = rest.querySelector<HTMLElement>(':scope > .td-report');
      const rep = entry ? entry.getBoundingClientRect().height + 32 : 0;
      const fits = (h: number) => need + h + 12 <= peek + 0.5;
      const lead = rep > 0 && fits(rep + rows);
      const tier = fits(rows) ? 'whole' : fits(one) ? 'row' : 'sink';
      const shown = tier !== 'whole' ? one : lead ? rep + rows : rows;
      // nothing after a whole plate: the page ends 12 px over the bar, as the first screen does (an opened row ends there
      // too, its body's own 16 px under its last line). Anything after the plate (a note, the report) keeps the usual end.
      // It never turns on a row opening or closing, so the page's end holds still while a fold moves.
      const after = [...rest.children].some((c) => c !== plate && c !== entry) || (!!entry && !lead);
      const flush = !!plate && tier === 'whole' && !after;
      // sunk: how far the week's last line, as the first screen has it (scrolled to the top), reaches into the 12 px
      // clear of the bar's fade. The fade waits that much scroll before it is whole.
      let wait = 0;
      if (tier === 'sink') {
        const bar = root.querySelector<HTMLElement>('[data-start-dock] :is(.btn, .td-done)')?.getBoundingClientRect().top;
        if (bar !== undefined) wait = Math.round(Math.max(0, Math.min(FADE + 12, week + window.scrollY + 12 - (bar - FADE))));
      }
      const next = `${tier}|${shown}|${wait}|${lead}|${flush}`;
      if (next === was) return;
      was = next;
      el.toggleAttribute('data-sink', tier === 'sink');
      el.dataset.fit = tier;
      if (tier === 'sink') el.style.removeProperty('--peek');
      else el.style.setProperty('--peek', `${shown + 12}px`);
      root.toggleAttribute('data-fade-in', wait > 0);
      if (wait > 0) root.style.setProperty('--fade-in', String(wait)); else root.style.removeProperty('--fade-in');
      root.toggleAttribute('data-flush', flush);
      if (lead !== led && order.current) { led = lead; const set = order.current; flushSync(() => set(lead)); }
    };
    const ro = new ResizeObserver(fit);
    for (const n of el.children) ro.observe(n, { box: 'border-box' });
    // the plate's rows and what goes with them (the report's entry arrives a moment later): their own sizes, not a fold's
    ro.observe(rest, { box: 'border-box' });
    return () => ro.disconnect();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
}

/**
 * The plate and what goes with it, in their order: the week's report entry (`entry`, its last day only) leads the plate
 * when useFit finds the two stand whole together on the first screen, and otherwise follows the plate and its notes.
 * The order is this component's own state, so a change of it re-renders only this list (the plate and the entry are
 * the same elements, so React moves them without rendering them again).
 */
function Below({ entry, order, children }: { entry: ReactNode; order: Order; children: ReactNode }) {
  const [lead, setLead] = useState(false);
  useLayoutEffect(() => { order.current = setLead; return () => { order.current = null; }; }, [order]);
  return <>{lead && entry}{children}{!lead && entry}</>;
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

  // the whole plate stands clear of the bar, or its first row does, or it falls behind the bar: never half under it
  const page = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLDivElement>(null);
  const probe = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const order: Order = useRef<((lead: boolean) => void) | null>(null);
  useFit(page, first, probe, body, order);

  return (
    <div className="td-page" ref={page} data-dock={slot === 'none' ? 'none' : undefined}>
      {/* Today has no page title, so no bar collapses here: the page passes under a soot fade at the top edge, which
          comes in with the scroll (today.css, .td-top). Nothing is cut by a bar's edge, and no second title appears. */}
      <i className="td-top" aria-hidden="true" data-fold-skip="" />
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
            {fd.started && <TodayRings plan={plan} date={sessionDate} live={mine} />}
            {fd.started ? <Momentum date={date} /> : <FirstWeek date={date} days={fd.daysUntilStart} />}
          </div>
        </div>

        {/* the first screen ends where the whole plate, or its first row, stands clear of the bar (useFit, today.css).
            The week's report entry leads the plate only where both stand whole; anywhere else it comes after. */}
        <div className="td-body gutter space-y-8" ref={body} data-fold-root="">
          <Below order={order} entry={report ? (
            <Suspense key="report" fallback={<div className="td-report td-report-hold" aria-hidden="true" />}>
              <WeekReportLink date={date} className="td-report" />
            </Suspense>
          ) : null}>
            <Plate label="The session and the day’s habits">
              <ExercisesRow plan={plan} />
              <HabitsRow date={date} today={real} />
              <ProteinRow date={date} today={real} />
            </Plate>
            <DayNotes plan={plan} date={sessionDate} now={real} />
          </Below>
        </div>
      </div>
      <div className="td-end" aria-hidden="true" />

      <Sheet open={switching} onClose={() => setSwitching(false)} title="This week">
        <WeekPicker sessions={WEEK_SESSIONS} done={done} left={left.length} pick={pickKey} locked={!!mine} onPick={(k) => { choose(k); setSwitching(false); }} />
      </Sheet>
    </div>
  );
}
