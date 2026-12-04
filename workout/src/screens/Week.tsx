// WEEK (DESIGN.md section 8: the date rail; today's row is the one under the lamp. Taste board rows 18 and 19).
//
//   the header     "Week 3", the range, and the pager (the figure rolls when the week turns)
//   the bars       the week read without an axis: minutes a day, each value printed above its bar, zero days
//                  printed too, today in a band of lamp light. A logged day is a solid bar; a day still to come is
//                  the plan, drawn as an outline (the same language as Today's week cells).
//   the rail       seven rows: weekday and date on the left, the session's name, one line, a chevron. Today's
//                  row is a band of light from edge to edge that replaces the hairlines beside it; a done day
//                  carries a check; a rest day steps back as a whole row.
//   the report     the last finished week as a page on bone stock (src/components/WeekReport.tsx)
//   the year       fifty-two weeks, four rows of thirteen: a cell fills as its sessions are logged
//
// The report and the year sit below the fold: they are drawn once the cut is under way, behind a block of their
// height. Which session a day shows, and how a week fills, is decided exactly as before (src/logic). Styles:
// week-history.css.
import { motion } from 'framer-motion';
import { type CSSProperties, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { type Bar, Bars } from '../charts/Bars';
import { Icon } from '../components/Icon';
import { PageHeader } from '../components/Shell';
import { WeekReport, minutesOf } from '../components/WeekReport';
import { CARDIO, META, dayByKey, dayForSession } from '../data/program';
import type { DayPlan, SessionLog } from '../data/types';
import { fmtVolume } from '../lib/format';
import { navigate } from '../lib/router';
import { sound } from '../lib/sound';
import { today } from '../lib/today';
import { addDays, diffDays, fmtShort, fmtWeekday } from '../logic/dates';
import { estimateDay } from '../logic/estimate';
import { WEEK_SESSIONS, hasWork, weekDone } from '../logic/motivation';
import { volume } from '../logic/progression';
import { programDay, weekDates } from '../logic/schedule';
import { useStore } from '../logic/store';
import { haptic } from '../motion/haptics';
import { Odometer, firstReveal, onScreen } from '../motion/Odometer';
import { useSwipeStep } from '../motion/physics';
import { sharedFrom, useAfterCut, useOnStage } from '../motion/route';
import { ms, reducedMotion } from '../motion/tokens';
import './week-history.css';

// a day still to come is the plan: an outline, as on Today's week cells, with its figure a step down
const PLAN_EDGE = 'rgb(238 233 222 / 0.4)';

interface Day {
  d: string;
  plan: DayPlan;
  isToday: boolean;
  logged: SessionLog | undefined;
  /** a rest day, or a day that passed with nothing logged */
  quiet: boolean;
  line: string;
  /** minutes: what was logged, or what the plan holds for a day still to come */
  minutes: number;
  planned: boolean;
}

/** What a logged day did, in one line: "20 sets, 5k lb", or the walk. */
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

  const days: Day[] = (() => {
    // flexible weeks: today and later hold the sessions still left this week, in plan order; then rest
    const dk = weekDone(sessions, dates[0]);
    const queue = WEEK_SESSIONS.filter((x) => !dk.has(x.key));
    return dates.map((d) => {
      const planned = programDay(d);
      // a day shows the session you actually did there; otherwise the plan's suggestion
      const all = sessions.filter((x) => x.date === d && hasWork(x));
      const logged = all[0];
      const ahead = !logged && diffDays(d, t) >= 0 ? queue.shift() ?? dayByKey('off') : null;
      const plan = logged ? dayForSession(logged) : ahead ?? planned.plan;
      const past = diffDays(d, t) < 0;
      const missed = !logged && past && diffDays(d, start) >= 0;
      return {
        d, plan, logged, isToday: d === t,
        quiet: !logged && (missed || plan.kind === 'rest'),
        line: logged ? doneLine(all) : missed ? (plan.kind === 'rest' ? 'Rested' : 'Nothing logged') : plan.subtitle,
        minutes: logged ? all.reduce((a, s) => a + minutesOf(s), 0) : missed ? 0 : estimateDay(plan).totalMin,
        planned: !logged && !missed,
      };
    });
  })();

  const trained = days.reduce((a, x) => a + (x.logged ? x.minutes : 0), 0);
  const plannedMin = days.reduce((a, x) => a + (x.planned ? x.minutes : 0), 0);
  const bars: Bar[] = days.map((x) => ({ label: fmtWeekday(x.d), value: x.minutes, name: `${fmtWeekday(x.d)}, ${fmtShort(x.d)}` }));
  const todayAt = days.findIndex((x) => x.isToday);
  const tints = Object.fromEntries(days.flatMap((x, i) => (x.planned ? [[`--b${i + 1}`, 'transparent'], [`--e${i + 1}`, PLAN_EDGE], [`--v${i + 1}`, 'var(--concrete)']] : []))) as CSSProperties;

  // the report: the week being read once it has ended (the last day counts); otherwise the one before this week
  const ended = diffDays(t, dates[6]) >= 0 && diffDays(t, start) >= 6;
  const reportDate = ended ? dates[6] : week === curWeek && week > 1 ? addDays(dates[0], -1) : null;
  // below the fold: drawn once the cut is under way, behind a block of about their height
  const past = useAfterCut();
  const reported = useMemo(() => {
    if (!reportDate) return false;
    const ds = weekDates(reportDate);
    return sessions.some((x) => ds.includes(x.date) && hasWork(x));
  }, [sessions, reportDate]);

  // the year: how many of its sessions each program week holds
  const year = useMemo(() => Array.from({ length: META.weeks }, (_, i) => {
    const k = weekDone(sessions, addDays(start, i * 7));
    return WEEK_SESSIONS.filter((x) => k.has(x.key)).length;
  }), [sessions, start]);
  const started = diffDays(t, start) >= 0;

  // Week's one moment: the first time it is shown in a session, the lamp comes on over today's row (one dip, then
  // steady). Decided on stage and only if the row is on screen; it is cleared once played, so a turned week or a
  // revisit shows the row lit and still.
  const rail = useRef<HTMLOListElement>(null);
  const on = useOnStage();
  const [lamp, setLamp] = useState(false);
  const decided = useRef(false);
  useLayoutEffect(() => {
    if (!on || decided.current) return;
    decided.current = true;
    const row = rail.current?.querySelector('.wk-day[data-today]');
    if (row && onScreen(row) && !reducedMotion() && firstReveal('week:lamp')) setLamp(true);
  }, [on]);
  useEffect(() => {
    if (!lamp) return;
    const id = window.setTimeout(() => setLamp(false), ms.base + ms.slow + ms.instant);
    return () => clearTimeout(id);
  }, [lamp]);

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
        <WeekTurn key={week} from={from} onPrev={week > 1 ? () => goWeek(week - 1, true) : null} onNext={week < META.weeks ? () => goWeek(week + 1, true) : null}>
          <section className="wk-chart gutter" aria-label={`Minutes a day, week ${week}`}>
            <div className="wh-head">
              <h2 className="t-label">Minutes a day</h2>
              <p className="t-data">
                {trained > 0 ? <><b>{trained}</b> min trained</> : plannedMin > 0 ? <><b>{plannedMin}</b> min planned</> : 'Nothing logged'}
              </p>
            </div>
            <div style={tints}>
              <Bars id="week-minutes" label={`Minutes a day, week ${week}`} bars={bars} today={todayAt >= 0 ? todayAt : undefined} height={148} unit="min" />
            </div>
          </section>

          <ol ref={rail} className="wk-rail" data-lamp={lamp ? '' : undefined} aria-label={`Week ${week}, day by day`}>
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

        <div className="wk-side">
          {past ? (
            <>
              {reportDate && <WeekReport key={reportDate} date={reportDate} />}
              <Year year={year} current={started ? curWeek : 0} open={week} />
            </>
          ) : <div className="wk-later" data-report={reported ? '' : undefined} aria-hidden="true" />}
        </div>
      </div>
    </div>
  );
}

/** The part that turns with the week. Keyed by the week, so a swipe leaves one way and the next week arrives from the other. */
function WeekTurn({ from, onPrev, onNext, children }: { from: number; onPrev: (() => void) | null; onNext: (() => void) | null; children: React.ReactNode }) {
  const swipe = useSwipeStep<HTMLDivElement>({ onPrev, onNext });
  return (
    <motion.div ref={swipe.ref} style={swipe.style} className="wk-main">
      <div className="wk-turn-in" data-from={from || undefined}>{children}</div>
    </motion.div>
  );
}

const QUARTER = 13;

/**
 * Fifty-two weeks as four rows of thirteen, each row headed by its first week. A week fills from the bottom by the
 * share of its sessions that were logged; this week is live (amber, outlined) and named; weeks to come are dim.
 */
function Year({ year, current, open }: { year: number[]; current: number; open: number }) {
  const goal = WEEK_SESSIONS.length;
  const rows = Array.from({ length: Math.ceil(year.length / QUARTER) }, (_, r) => year.slice(r * QUARTER, (r + 1) * QUARTER));
  const done = year.filter((n, i) => i + 1 < current && n >= goal).length;
  const edge = (c: number) => (c === 0 ? 'start' : c === QUARTER - 1 ? 'end' : undefined);
  return (
    <section className="wk-year gutter" aria-label="The year">
      <div className="wh-head">
        <h2 className="t-heading">The year</h2>
        <p className="t-data">{done > 0 ? <><b>{done}</b> {done === 1 ? 'week' : 'weeks'} complete</> : `${year.length} weeks`}</p>
      </div>
      <div className="wk-grid" role="img"
        aria-label={`${year.length} weeks. ${current > 0 ? `This is week ${current}. ` : ''}${done} ${done === 1 ? 'week' : 'weeks'} finished with every session logged.`}>
        {rows.map((cells, r) => {
          const first = r * QUARTER + 1;
          // only this week is named: the week being read is already the page's title, so its cell is outlined, not named
          const marks = current >= first && current < first + QUARTER ? [current] : [];
          // the row's own number gives way to a mark that would sit on it
          const clear = marks.every((w) => w - first >= 3);
          return (
            <div key={r} className="wk-q">
              {clear && <span className="wk-q-label t-data-s">{first}</span>}
              {marks.map((w) => (
                <span key={w} className="wk-q-mark t-data-s" data-edge={edge(w - first)} style={{ '--c': w - first } as CSSProperties}>Wk {w}</span>
              ))}
              <div className="wk-q-cells">
                {cells.map((n, c) => {
                  const w = first + c;
                  const s = w === current ? 'now' : current > 0 && w < current ? 'past' : 'ahead';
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
