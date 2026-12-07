// This program week as seven cells (DESIGN.md: one of each). Five states, read without a legend:
//   done      worked iron with its check          planned   a bone outline
//   rest      a dim dot                           missed    the outline struck once, 1.5 px in dim: a session
//   today     the amber ring: the one under the lamp          day that went by without work
// A day's kind comes from planFor, the rule Week and the day page use, so the strip and the rows agree.
// <WeekCells> is the row itself (Today's momentum uses it bare, on the wall); <GlassWeek> is the same row on a
// plate with the session count, and the streak figures when asked (the summary).
import { type CSSProperties, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { META } from '../data/program';
import { today } from '../lib/today';
import { diffDays, fmtWeekday } from '../logic/dates';
import { WEEK_SESSIONS, dayDone, planFor, streak, weekDone } from '../logic/motivation';
import { weekDates } from '../logic/schedule';
import { useStore } from '../logic/store';
import { firstReveal } from '../motion/Odometer';
import { useOnStage } from '../motion/route';
import { Icon } from './Icon';
import { ExecNum } from './ExecNum';
import '../screens/today.css';

type CellState = 'done' | 'planned' | 'rest' | 'missed';

function useWeek(date: string) {
  const sessions = useStore((s) => s.sessions);
  const real = today();
  const days = useMemo(() => weekDates(date).map((d) => {
    // missed: a session day of the program, gone by (before the real today) with nothing logged. The day being
    // looked at is never struck: it is the one under the lamp, and it can still be logged.
    const gone = d !== date && diffDays(d, real) < 0 && diffDays(d, META.startDate) >= 0;
    const state: CellState = dayDone(sessions, d) ? 'done' : planFor(sessions, d, null).kind === 'rest' ? 'rest' : gone ? 'missed' : 'planned';
    return { d, state };
  }), [sessions, date, real]);
  const st = useMemo(() => streak(sessions, date), [sessions, date]);
  // flexible weeks: a session counts whichever day you did it on
  const doneKeys = useMemo(() => weekDone(sessions, date), [sessions, date]);
  const done = WEEK_SESSIONS.filter((x) => doneKeys.has(x.key)).length;
  const planned = WEEK_SESSIONS.length;
  return { days, st, done, planned };
}

const WORD: Record<CellState, string> = { done: 'done', planned: 'planned', rest: 'rest', missed: 'missed' };

/**
 * The seven cells, edge to edge on whatever they sit in, with the weekday letters under them. `id` names the row
 * for its one arrival: the first time it is shown in a session the checks are set down in a 40 ms stagger; after
 * that (a revisit, another day) they are simply there.
 */
export function WeekCells({ date, id = 'week', className = '' }: { date: string; id?: string; className?: string }) {
  const { days } = useWeek(date);
  // decided once, on stage (a page prepared ahead of its cut waits), so neither a re-render nor a revisit replays it
  const onStage = useOnStage();
  const [arrive, setArrive] = useState(false);
  const decided = useRef(false);
  useLayoutEffect(() => {
    if (decided.current || !onStage) return;
    decided.current = true;
    if (firstReveal(`cells:${id}`)) setArrive(true);
  }, [onStage, id]);
  let n = 0;
  return (
    <ol className={`td-week ${className}`} aria-label={`This week: ${days.map(({ d, state }) => `${fmtWeekday(d, true)} ${WORD[state]}${d === date ? ', today' : ''}`).join('; ')}`}>
      {days.map(({ d, state }) => {
        const now = d === date;
        return (
          <li key={d} className="td-day" aria-hidden="true">
            <span className="td-cell" data-state={state} data-today={now ? '' : undefined}>
              {state === 'done' && <Icon name="check" size={16} weight="bold" stamp={arrive} style={arrive ? ({ '--i': Math.min(n++, 6) } as CSSProperties) : undefined} />}
            </span>
            <span className="td-letter t-data-s" data-today={now ? '' : undefined}>{fmtWeekday(d).slice(0, 1)}</span>
          </li>
        );
      })}
    </ol>
  );
}

export function GlassWeek({ date, showStreak = false }: { date: string; showStreak?: boolean }) {
  const { st, done, planned } = useWeek(date);
  return (
    <section className="plate arrive p-5" aria-label={`This week: ${done} of ${planned} sessions done, ${st.current}-day streak`}>
      <div className="flex items-baseline justify-between">
        <h2 className="t-heading">This week</h2>
        <p className="t-data text-concrete"><span className="text-bone">{done}</span> of {planned} sessions</p>
      </div>
      <WeekCells date={date} id="plate" className="mt-5" />
      {showStreak && (
        <div className="mt-5 grid grid-cols-2 border-t border-line pt-4">
          <div><p className="t-label">Streak</p><p className="mt-1 flex items-baseline gap-1.5"><ExecNum className="t-numeral-3" value={st.current} /><span className="t-label">days</span></p></div>
          <div><p className="t-label">Longest</p><p className="mt-1 flex items-baseline gap-1.5"><ExecNum className="t-numeral-3" value={st.longest} /><span className="t-label">days</span></p></div>
        </div>
      )}
    </section>
  );
}
