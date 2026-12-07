// THE RECORDS WALL (DESIGN.md sections 5 and 8; taste board row 9).
//
// One medal silhouette for every record. A lift whose best was beaten after its first session wears its standing
// record: struck in brass when it was the heaviest it had ever been, iron otherwise (the same rule the record
// moment uses, through `recordWords`), captioned with the lift, the real set and the day it fell. Newest first.
// Only what was earned is struck here: the logic holds no milestones ahead of a lift, so nothing is promised.
// Before the first record the wall still stands, as three blanks (the unstruck iron disc), each captioned as an earned
// medal is: the lift, then the set to beat. They are the three lifts with the most logged sets; with fewer than three
// logged, the rest come from the plan, captioned "Not lifted yet". The set is said in the one form (SetText).
//
//   liftBook(sessions)          every lift trained so far, newest first: its best set, its trend, its standing record
//   wallBlanks(lifts, plan)     the three blanks of a wall with nothing struck
//   <RecordsWall lifts={book} plan={ids} />     `plan`: exercise ids in the plan's order, for the blanks
//
// Nothing here writes anything. The first time the wall is on screen in a session one light passes over the first
// row (the medal's own specular sweep, a beat apart); after that it is simply there. It never plays on a page that
// is still being prepared for its cut.
import { useEffect, useMemo, useRef, useState } from 'react';
import { EXERCISES } from '../data/program';
import type { SessionLog, SetLog } from '../data/types';
import { type RecordWords, recordWords } from '../lib/summaryCard';
import { fmtShort } from '../logic/dates';
import { type PR, bestSet, e1rm, hasWork } from '../logic/motivation';
import { firstReveal, onScreen } from '../motion/Odometer';
import { useOnStage } from '../motion/route';
import { BEAT_MAX, BEAT_STEP, reducedMotion } from '../motion/tokens';
import { Medal } from './Medal';
import { Button, SetText } from './ui';
import '../screens/progress.css';

export interface Lift {
  id: string;
  name: string;
  /** the short name, for a caption */
  short: string;
  /** the last day it was trained */
  last: string;
  /** the best working set ever, by estimated max (`bestSet`) */
  best: SetLog;
  /** each session's best estimated max, oldest first, with its day */
  trend: { date: string; v: number }[];
  /** working sets logged, in every session */
  sets: number;
  /** the last time a session beat everything before it; null while the first session's best still stands */
  record: { date: string; set: SetLog; words: RecordWords } | null;
}

/** Every lift trained so far, most recent first. One pass over the log; pure. */
export function liftBook(sessions: SessionLog[]): Lift[] {
  const sorted = sessions.filter(hasWork).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.startedAt - b.startedAt));
  const book = new Map<string, { last: string; top: SetLog; trend: { date: string; v: number }[]; sets: number; fell: { pr: PR; date: string; before: number } | null }>();
  sorted.forEach((s, i) => {
    for (const e of s.exercises) {
      if (!EXERCISES[e.exerciseId]) continue;
      let best: SetLog | null = null, n = 0;
      for (const x of e.sets) if (x.done && !x.drop) { n++; if (!best || e1rm(x) > e1rm(best)) best = x; }
      if (!best) continue;
      const l = book.get(e.exerciseId);
      if (!l) { book.set(e.exerciseId, { last: s.date, top: best, trend: [{ date: s.date, v: e1rm(best) }], sets: n, fell: null }); continue; }
      l.last = s.date;
      l.trend.push({ date: s.date, v: e1rm(best) });
      l.sets += n;
      // the same test as `prFor`: a first session never counts, and a tie is not a record
      if (e1rm(best) > e1rm(l.top) + 1e-9) { l.fell = { pr: { exerciseId: e.exerciseId, set: best, previous: l.top }, date: s.date, before: i }; l.top = best; }
    }
  });
  const out: Lift[] = [];
  for (const [id, l] of book) {
    const ex = EXERCISES[id];
    out.push({
      id, name: ex.name, short: ex.short, last: l.last, best: bestSet(sorted, id) ?? l.top, trend: l.trend, sets: l.sets,
      record: l.fell ? { date: l.fell.date, set: l.fell.pr.set, words: recordWords(l.fell.pr, sorted.slice(0, l.fell.before)) } : null,
    });
  }
  return out.sort((a, b) => (a.last < b.last ? 1 : a.last > b.last ? -1 : a.name < b.name ? -1 : 1));
}

export interface Blank {
  id: string;
  /** the lift's short name, the caption's first line */
  short: string;
  /** the set to beat (the lift's best); null for a lift from the plan that has not been lifted yet */
  beat: SetLog | null;
}

/**
 * The blanks of a wall with nothing struck: the `n` lifts with the most logged sets (among equals, the order of the
 * book: the most recent first), each with its best set to beat; with fewer than `n` lifts logged, the rest are the
 * plan's next lifts (`plan`, exercise ids in order), not lifted yet. Pure.
 */
export function wallBlanks(lifts: readonly Lift[], plan: readonly string[], n = 3): Blank[] {
  const out: Blank[] = lifts.map((l, i) => ({ l, i })).sort((a, b) => b.l.sets - a.l.sets || a.i - b.i).slice(0, n)
    .map(({ l }) => ({ id: l.id, short: l.short, beat: l.best }));
  const taken = new Set(lifts.map((l) => l.id));
  for (const id of plan) {
    if (out.length >= n) break;
    const ex = EXERCISES[id];
    if (!ex || taken.has(id)) continue;
    taken.add(id);
    out.push({ id, short: ex.short, beat: null });
  }
  return out;
}

const FIRST = 6;
const SIZE = 96;
const NO_PLAN: readonly string[] = [];

export function RecordsWall({ lifts, plan = NO_PLAN }: { lifts: Lift[]; plan?: readonly string[] }) {
  const [all, setAll] = useState(false);
  const earned = useMemo(() => lifts.filter((l) => l.record).sort((a, b) => (a.record!.date < b.record!.date ? 1 : a.record!.date > b.record!.date ? -1 : a.name < b.name ? -1 : 1)), [lifts]);
  const shown = all ? earned : earned.slice(0, FIRST);
  // nothing struck yet: the wall stands as three blanks, each naming a lift and what it takes
  const blanks = useMemo(() => (earned.length ? [] : wallBlanks(lifts, plan)), [earned.length, lifts, plan]);

  // one pass of light over the first row, the first time the wall is seen, and only on the page on screen
  const on = useOnStage();
  const grid = useRef<HTMLUListElement>(null);
  const [lit, setLit] = useState(false);
  useEffect(() => {
    const el = grid.current;
    if (!on || !el || !earned.length || reducedMotion() || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => {
      // a page held behind its cut can still read as intersecting: the clip says otherwise
      if (!e.isIntersecting || !onScreen(el)) return;
      io.disconnect();
      if (firstReveal('progress-records')) setLit(true);
    }, { threshold: 0.6 });
    io.observe(el);
    return () => io.disconnect();
  }, [on, earned.length]);

  return (
    <section aria-labelledby="pg-records" data-pg="records">
      <div className="pg-head">
        <h2 id="pg-records" className="t-heading">Records</h2>
        {earned.length > 0 && <p className="t-label">{earned.length} struck</p>}
      </div>
      {earned.length === 0 && <p className="t-body-2 pg-note">None yet. Beat a best set and its medal is struck here.</p>}
      <ul ref={grid} className="rw-grid">
        {shown.map((l, i) => (
          // the medal is the picture of the record; its words are the caption, read in order: what, which lift, the set, the day
          <li key={l.id} className="rw-cell">
            <Medal kind={l.record!.words.medal} figure={l.record!.words.figure} name={l.record!.words.name} size={SIZE} sweep={lit && i < BEAT_MAX} sweepDelay={i * BEAT_STEP * 1000} />
            <span className="rw-name"><span className="sr-only">{l.record!.words.label}: </span>{l.short}</span>
            <span className="rw-fig"><SetText weight={l.record!.set.weight} reps={l.record!.set.reps} /></span>
            <span className="rw-date t-data-s">{fmtShort(l.record!.date)}</span>
          </li>
        ))}
        {/* nothing struck yet: the blank of the one silhouette, captioned as an earned medal is, with what it takes */}
        {blanks.map((b) => (
          <li key={b.id} className="rw-cell is-blank">
            <Medal earned={false} size={SIZE} />
            <span className="rw-name">{b.short}</span>
            {b.beat
              ? <span className="rw-fig"><span className="rw-beat">Beat </span><SetText weight={b.beat.weight} reps={b.beat.reps} /></span>
              : <span className="rw-fig rw-beat">Not lifted yet</span>}
          </li>
        ))}
      </ul>
      {earned.length > FIRST && (
        <Button variant="quiet" size="sm" className="pg-more" onClick={() => setAll(!all)} aria-expanded={all}>{all ? 'Show fewer' : `Show all ${earned.length}`}</Button>
      )}
    </section>
  );
}
