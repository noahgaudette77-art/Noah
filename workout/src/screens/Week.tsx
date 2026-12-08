// WEEK (DESIGN.md section 8: the date rail; today's row is the one under the lamp. Taste board rows 18, 19 and 21).
//
//   the header     "Week 3", the range, and the pager (the figure rolls when the week turns)
//   the report     in the first three days of a program week, the week before's report leads the page as one 64 px
//                  row (WeekReportLink), whichever week is being read; later in the week it sits under the rail, as
//                  does the report of any week that has ended. It opens the report in a sheet.
//   the bars       the week read without an axis: sets a day (sets logged as done; a day to come shows its plan's
//                  sets — the owner asked for this over minutes, which were not accurate when logging after), each value printed above its bar, zero days
//                  printed too, today in a band of lamp light. A day done is concrete; a day still to come is the
//                  plan, in bone at 42% (3.5:1 on the wall); today's bar is amber, live (DESIGN.md rule 1). A soot
//                  scrim under the chart quiets the brick. The frame holds still when the week turns: only the bars
//                  move (taste board row 21).
//   the rail       seven rows: weekday and date on the left, the session's name, one line, a chevron. Today's
//                  row is a band of light from edge to edge that replaces the hairlines beside it; a done day
//                  carries a check; a rest day steps back as a whole row. The rail turns with the week.
//   the year       once eight program weeks have passed: fifty-two weeks in four rows of thirteen, each row named
//                  at its left edge; a done week is concrete, this week is outlined in amber.
//
// Every day is named by the one rule Today and a day's page use (planFor in src/logic/motivation.ts): what was
// logged, Today's pick, or the plan. What is below the fold is drawn once the cut is under way, behind a block of
// its height. Styles: week-history.css.
import { motion } from 'framer-motion';
import { type CSSProperties, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { type Bar, Bars } from '../charts/Bars';
import { Icon } from '../components/Icon';
import { PageHeader } from '../components/Shell';
import { WeekReportLink } from '../components/WeekReport';
import { CARDIO, META } from '../data/program';
import type { DayPlan, SessionLog } from '../data/types';
import { fmtVolume } from '../lib/format';
import { navigate } from '../lib/router';
import { sound } from '../lib/sound';
import { today } from '../lib/today';
import { addDays, diffDays, fmtShort, fmtWeekday } from '../logic/dates';
import { setsDone } from '../logic/session';
import { WEEK_SESSIONS, hasWork, planFor } from '../logic/motivation';
import { volume } from '../logic/progression';
import { programDay, weekDates } from '../logic/schedule';
import { useStore } from '../logic/store';
import { haptic } from '../motion/haptics';
import { Odometer, firstReveal, onScreen } from '../motion/Odometer';
import { useSwipeStep } from '../motion/physics';
import { sharedFrom, useAfterCut, useOnStage } from '../motion/route';
import { ms, reducedMotion } from '../motion/tokens';
import './week-history.css';

/** the year is shown once this many program weeks have passed */
const YEAR_AFTER = 8;
/** the heights of what is drawn after the cut, for the block that holds its place (week-history.css) */
const LINK_H = 96, YEAR_H = 167;

interface Day {
  d: string;
  plan: DayPlan;
  isToday: boolean;
  logged: SessionLog | undefined;
  /** a rest day, or a day that passed with nothing logged */
  quiet: boolean;
  line: string;
  /** sets: what was logged as done, or what the plan holds for a day still to come */
  sets: number;
  planned: boolean;
}

/** What a logged day did, in one line: "20 sets, 5,000 lb", or the walk. */
function doneLine(all: SessionLog[]): string {
  const sets = all.reduce((a, s) => a + s.exercises.reduce((b, e) => b + e.sets.filter((x) => x.done).length, 0), 0);
  if (sets) return `${sets} ${sets === 1 ? 'set' : 'sets'}, ${fmtVolume(all.reduce((a, s) => a + s.exercises.reduce((b, e) => b + volume(e), 0), 0))} lb`;
  const names = [...new Set(all.flatMap((s) => s.cardioDone).map((c) => CARDIO[c]?.name ?? (c === 'inclineWalk' ? 'Incline walk' : 'Cardio')))];
  // a block's name in sentence case: "Bike intervals"
  return names.map((n) => n.charAt(0) + n.slice(1).toLowerCase()).join(', ') || 'Done';
}

export default function Week() {
  const t = today();
  const sessions = useStore((s) => s.sessions);
  const start = META.startDate;
  const curWeek = Math.max(1, Math.min(META.weeks, programDay(t).week));
  const [week, setWeek] = useState(curWeek);
  // an arrow tap brings the new week in from the side it points to; a swipe carries its own speed (useSwipeStep)
  const [from, setFrom] = useState(0);
  const goWeek = (n: number, swiped = false) => {
    const w = Math.max(1, Math.min(META.weeks, n));
    if (w === week) return;
    setFrom(swiped ? 0 : w > week ? 1 : -1); setWeek(w); sound('ui-nav'); haptic('light');
  };
  const dates = useMemo(() => weekDates(addDays(start, (week - 1) * 7)), [start, week]);

  const days: Day[] = useMemo(() => dates.map((d) => {
    const all = sessions.filter((x) => x.date === d && hasWork(x));
    const logged = all[0];
    // one rule with Today and the day's own page: what was logged, Today's pick, or the plan
    const plan = planFor(sessions, d);
    const missed = !logged && diffDays(d, t) < 0 && diffDays(d, start) >= 0;
    return {
      d, plan, logged, isToday: d === t,
      quiet: !logged && (missed || plan.kind === 'rest'),
      line: logged ? doneLine(all) : missed ? (plan.kind === 'rest' ? 'Rested' : 'Nothing logged') : plan.subtitle,
      sets: logged ? all.reduce((a, s) => a + setsDone(s), 0) : missed ? 0 : plan.slots.reduce((n, sl) => n + sl.sets, 0),
      planned: !logged && !missed,
    };
  }), [dates, sessions, t, start]);

  const doneSets = days.reduce((a, x) => a + (x.logged ? x.sets : 0), 0);
  const planSets = days.reduce((a, x) => a + (x.planned ? x.sets : 0), 0);
  const bars: Bar[] = days.map((x) => ({ label: fmtWeekday(x.d), value: x.sets, name: `${fmtWeekday(x.d)}, ${fmtShort(x.d)}` }));
  const todayAt = days.findIndex((x) => x.isToday);
  // a day still to come is the plan: a bone bar at the alpha that holds 3:1 on the wall, its figure a step down. Today
  // is live: its bar is amber over the band of lamp light, done or not. (week-history.css reads --b and --v.)
  const tints = Object.fromEntries(days.flatMap((x, i) => [
    ...(x.isToday ? [[`--b${i + 1}`, 'var(--wk-bar-today)']] : x.planned ? [[`--b${i + 1}`, 'var(--wk-bar-plan)']] : []),
    ...(x.planned ? [[`--v${i + 1}`, 'var(--concrete)']] : []),
  ])) as CSSProperties;

  // The reports. In the first three days of a program week the page leads with the one before it, whichever week is
  // being read (so paging never moves the chart). Under the rail: the week being read, once it has ended (its last
  // day counts), or for this week the one before it, unless the page already leads with that one.
  const started = diffDays(t, start) >= 0;
  const thisWeek = addDays(start, (curWeek - 1) * 7);
  const lead = started && curWeek > 1 && diffDays(t, thisWeek) < 3 ? addDays(thisWeek, -1) : null;
  const ended = diffDays(t, dates[6]) >= 0 && diffDays(t, start) >= 6;
  const own = ended ? dates[6] : week === curWeek && week > 1 ? addDays(dates[0], -1) : null;
  const reportDate = own && own !== lead ? own : null;
  const [leads, closes] = useMemo(() => [lead, reportDate].map((d) => {
    if (!d) return false;
    const ds = new Set(weekDates(d));
    return sessions.some((x) => ds.has(x.date) && hasWork(x));
  }), [sessions, lead, reportDate]);
  const showYear = started && curWeek > YEAR_AFTER;

  // Week's one moment: the first time it is shown in a session, the lamp comes on over today's row (one dip, then
  // steady). Decided on stage and only if the row is on screen; the rail carries it for one play (set on the element,
  // so the page does not render again for it), and a turned week or a revisit shows the row lit and still.
  const rail = useRef<HTMLOListElement>(null);
  const on = useOnStage();
  const decided = useRef(false);
  useLayoutEffect(() => {
    if (!on || decided.current) return;
    decided.current = true;
    const el = rail.current, row = el?.querySelector('.wk-day[data-today]');
    if (!el || !row || !onScreen(row) || reducedMotion() || !firstReveal('week:lamp')) return;
    el.setAttribute('data-lamp', '');
    window.setTimeout(() => el.removeAttribute('data-lamp'), ms.base + ms.slow + ms.instant);
  }, [on]);

  return (
    <div className="wk-page">
      <PageHeader
        title={<>Week <Odometer value={week} id="week-title" speed="step" /></>}
        barTitle={`Week ${week}`}
        line={
          <span className="wk-line">
            <span>{fmtShort(dates[0])} to {fmtShort(dates[6])}</span>
            {week !== curWeek && <button type="button" className="wk-now hit xtall" onClick={() => goWeek(curWeek)}>This week</button>}
          </span>
        }
        right={
          <div className="wk-pager">
            <button type="button" className="press control grid h-11 w-11 place-items-center rounded-full text-concrete disabled:opacity-30" onClick={() => goWeek(week - 1)} disabled={week === 1} aria-label="Previous week"><Icon name="chevron-left" size={17} /></button>
            <button type="button" className="press control grid h-11 w-11 place-items-center rounded-full text-concrete disabled:opacity-30" onClick={() => goWeek(week + 1)} disabled={week === META.weeks} aria-label="Next week"><Icon name="chevron-right" size={17} /></button>
          </div>
        }
      />
      <div className="wk-cols mx-auto max-w-5xl">
        <div className="wk-main">
          {lead && leads && <div className="wk-lead gutter"><WeekReportLink date={lead} /></div>}

          <section className="wk-chart gutter" aria-label={`Sets a day, week ${week}`}>
            <div className="wh-head">
              <h2 className="t-label">Sets a day</h2>
              <p className="t-data">
                {doneSets > 0 ? <><b>{doneSets}</b> sets done{planSets > 0 ? <>, {planSets} to go</> : null}</> : planSets > 0 ? <><b>{planSets}</b> sets planned</> : 'Nothing logged'}
              </p>
            </div>
            <div style={tints}>
              <Bars id="week-sets" label={`Sets a day, week ${week}`} bars={bars} today={todayAt >= 0 ? todayAt : undefined} height={148} unit="sets" />
            </div>
          </section>

          {/* the rail turns with the week (a swipe on it, or the pager); the chart's frame holds and only its bars move */}
          <WeekTurn key={week} from={from} onPrev={week > 1 ? () => goWeek(week - 1, true) : null} onNext={week < META.weeks ? () => goWeek(week + 1, true) : null}>
            <ol ref={rail} className={`wk-rail${days[days.length - 1]?.isToday ? ' is-lit-end' : ''}`} aria-label={`Week ${week}, day by day`}>
              {days.map((x) => {
                const to = `/day/${x.d}`;
                return (
                  <li key={x.d} className="wk-day" data-today={x.isToday ? '' : undefined} data-quiet={x.quiet ? '' : undefined}>
                    <a href={`#${to}`} onClick={(e) => { e.preventDefault(); navigate(to); }} className="wk-row press-row" aria-current={x.isToday ? 'date' : undefined}
                      aria-label={`${fmtWeekday(x.d, true)}, ${fmtShort(x.d)}${x.isToday ? ', today' : ''}. ${x.plan.title}${x.logged ? ', done' : ''}. ${x.line}.`}>
                      <span className="wk-date t-data" aria-hidden="true"><span>{fmtWeekday(x.d)}</span><span>{Number(x.d.slice(8))}</span></span>
                      <span className="wk-what" aria-hidden="true">
                        <span className="wk-name t-heading"><span className="inline-block" {...sharedFrom('title', to)}>{x.plan.title}</span></span>
                        <span className="wk-meta t-body-2">{x.line}</span>
                      </span>
                      {x.logged && <Icon name="check" size={16} weight="bold" className="wk-check" />}
                      <Icon name="chevron-right" size={16} className="wk-chev" />
                    </a>
                  </li>
                );
              })}
            </ol>
          </WeekTurn>
        </div>

        <Below report={closes ? reportDate : null} year={showYear} current={curWeek} open={week} />
      </div>
    </div>
  );
}

/**
 * What is below the fold (the week's report row, the year), drawn once the cut is under way behind a block of about
 * its height. Its own component, so drawing it later renders nothing else again; the year is worked out only then.
 */
function Below({ report, year, current, open }: { report: string | null; year: boolean; current: number; open: number }) {
  const past = useAfterCut();
  const sessions = useStore((s) => s.sessions);
  const start = META.startDate;
  // the year: how many of its sessions each program week holds (weekDone's count for every week, in one pass)
  const weeks = useMemo(() => {
    if (!past || !year) return [];
    const done = Array.from({ length: META.weeks }, () => new Set<string>());
    for (const s of sessions) {
      const i = Math.floor(diffDays(s.date, start) / 7);
      if (i >= 0 && i < META.weeks && hasWork(s)) done[i].add(s.dayKey);
    }
    return done.map((k) => WEEK_SESSIONS.filter((x) => k.has(x.key)).length);
  }, [past, year, sessions, start]);
  const height = (report ? LINK_H : 0) + (year ? YEAR_H : 0);
  return (
    <div className="wk-side">
      {past ? (
        <>
          {report && <div className="wk-report gutter"><WeekReportLink key={report} date={report} /></div>}
          {year && <Year year={weeks} current={current} open={open} />}
        </>
      ) : height > 0 && <div className="wk-later" style={{ height }} aria-hidden="true" />}
    </div>
  );
}

/** The part that turns with the week. Keyed by the week, so a swipe leaves one way and the next week arrives from the other. */
function WeekTurn({ from, onPrev, onNext, children }: { from: number; onPrev: (() => void) | null; onNext: (() => void) | null; children: React.ReactNode }) {
  const swipe = useSwipeStep<HTMLDivElement>({ onPrev, onNext });
  return (
    <motion.div ref={swipe.ref} style={swipe.style} className="wk-turn">
      <div className="wk-turn-in" data-from={from || undefined}>{children}</div>
    </motion.div>
  );
}

const QUARTER = 13;

/**
 * Fifty-two weeks as four rows of thirteen, each row named at its left edge by its first week (1, 14, 27, 40). A week
 * fills from the bottom by the share of its sessions that were logged, in concrete; this week is live (amber,
 * outlined); the week being read, when it is another, is outlined in concrete; weeks to come are dim.
 */
function Year({ year, current, open }: { year: number[]; current: number; open: number }) {
  const goal = WEEK_SESSIONS.length;
  const rows = Array.from({ length: Math.ceil(year.length / QUARTER) }, (_, r) => year.slice(r * QUARTER, (r + 1) * QUARTER));
  const done = year.filter((n, i) => i + 1 < current && n >= goal).length;
  return (
    <section className="wk-year gutter" aria-label="The year">
      <div className="wh-head">
        <h2 className="t-heading">The year</h2>
        <p className="t-data">{done > 0 ? <><b>{done}</b> {done === 1 ? 'week' : 'weeks'} complete</> : `${year.length} weeks`}</p>
      </div>
      <div className="wk-grid" role="img"
        aria-label={`${year.length} weeks. This is week ${current}. ${done} ${done === 1 ? 'week' : 'weeks'} finished with every session logged.`}>
        {rows.map((cells, r) => {
          const first = r * QUARTER + 1;
          return (
            <div key={r} className="wk-q">
              <span className="wk-q-label t-data-s">{first}</span>
              <div className="wk-q-cells">
                {cells.map((n, c) => {
                  const w = first + c;
                  const s = w === current ? 'now' : w < current ? 'past' : 'ahead';
                  return (
                    <span key={w} className="wk-cell" data-s={s} data-open={w === open && w !== current ? '' : undefined}>
                      {n > 0 && <i style={{ '--f': Math.min(1, n / goal).toFixed(2) } as CSSProperties} />}
                    </span>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
