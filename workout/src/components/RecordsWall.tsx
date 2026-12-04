// THE RECORDS WALL (DESIGN.md sections 5 and 8; taste board row 9).
//
// One medal silhouette for every lift. A lift whose best was beaten after its first session wears its standing
// record: struck in brass when it is the heaviest it has ever been, iron otherwise (the same rule the record
// moment uses, through `recordWords`), captioned with the lift, the real set and the day it fell. A lift that has
// no record yet shows the same silhouette as an outline, holding the next dumbbell up.
//
//   liftBook(sessions)   every lift trained so far, newest first: its best set, its trend, its standing record
//   <RecordsWall lifts={book} />
//
// Nothing here writes anything. The first time the wall comes on screen in a session one light passes over the
// first row (the medal's own specular sweep, a beat apart); after that it is simply there.
import { useEffect, useMemo, useRef, useState } from 'react';
import { EXERCISES, META } from '../data/program';
import type { SessionLog, SetLog } from '../data/types';
import { type RecordWords, recordWords, setText } from '../lib/summaryCard';
import { fmtShort } from '../logic/dates';
import { type PR, bestSet, e1rm, hasWork } from '../logic/motivation';
import { firstReveal } from '../motion/Odometer';
import { BEAT_MAX, BEAT_STEP, reducedMotion } from '../motion/tokens';
import { Medal } from './Medal';
import { Button } from './ui';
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
  /** each session's best estimated max, oldest first */
  trend: number[];
  /** the last time a session beat everything before it; null while the first session's best still stands */
  record: { date: string; set: SetLog; words: RecordWords } | null;
  /** the next dumbbell up, while the rack has one */
  next: number | null;
}

/** Every lift trained so far, most recent first. One pass over the log; pure. */
export function liftBook(sessions: SessionLog[]): Lift[] {
  const sorted = sessions.filter(hasWork).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.startedAt - b.startedAt));
  const book = new Map<string, { last: string; top: SetLog; heaviest: number; trend: number[]; fell: { pr: PR; date: string; before: number } | null }>();
  sorted.forEach((s, i) => {
    for (const e of s.exercises) {
      if (!EXERCISES[e.exerciseId]) continue;
      let best: SetLog | null = null;
      for (const x of e.sets) if (x.done && !x.drop && (!best || e1rm(x) > e1rm(best))) best = x;
      if (!best) continue;
      const l = book.get(e.exerciseId);
      if (!l) { book.set(e.exerciseId, { last: s.date, top: best, heaviest: best.weight, trend: [e1rm(best)], fell: null }); continue; }
      l.last = s.date;
      l.trend.push(e1rm(best));
      l.heaviest = Math.max(l.heaviest, best.weight);
      // the same test as `prFor`: a first session never counts, and a tie is not a record
      if (e1rm(best) > e1rm(l.top) + 1e-9) { l.fell = { pr: { exerciseId: e.exerciseId, set: best, previous: l.top }, date: s.date, before: i }; l.top = best; }
    }
  });
  const out: Lift[] = [];
  for (const [id, l] of book) {
    const ex = EXERCISES[id];
    out.push({
      id, name: ex.name, short: ex.short, last: l.last, best: bestSet(sorted, id) ?? l.top, trend: l.trend,
      record: l.fell ? { date: l.fell.date, set: l.fell.pr.set, words: recordWords(l.fell.pr, sorted.slice(0, l.fell.before)) } : null,
      next: ex.load !== 'bodyweight' && l.heaviest + META.increment <= META.maxDumbbell ? l.heaviest + META.increment : null,
    });
  }
  return out.sort((a, b) => (a.last < b.last ? 1 : a.last > b.last ? -1 : a.name < b.name ? -1 : 1));
}

const FIRST = 6;
const SIZE = 104;

export function RecordsWall({ lifts }: { lifts: Lift[] }) {
  const [all, setAll] = useState(false);
  const cells = useMemo(() => {
    const earned = lifts.filter((l) => l.record).sort((a, b) => (a.record!.date < b.record!.date ? 1 : a.record!.date > b.record!.date ? -1 : 0));
    const ahead = lifts.filter((l) => !l.record && l.next != null);
    return { earned: earned.length, list: [...earned, ...ahead] };
  }, [lifts]);
  const shown = all ? cells.list : cells.list.slice(0, FIRST);

  // one pass of light over the first row, the first time the wall is seen
  const grid = useRef<HTMLUListElement>(null);
  const [lit, setLit] = useState(false);
  useEffect(() => {
    const el = grid.current;
    if (!el || !cells.earned || reducedMotion() || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      if (firstReveal('progress-records')) setLit(true);
    }, { threshold: 0.6 });
    io.observe(el);
    return () => io.disconnect();
  }, [cells.earned]);

  return (
    <section aria-labelledby="pg-records" data-pg="records">
      <div className="pg-head">
        <h2 id="pg-records" className="t-heading">Records</h2>
        {cells.earned > 0 && <p className="t-label">{cells.earned} struck</p>}
      </div>
      {cells.earned === 0 && <p className="t-body-2 pg-note">{cells.list.length ? 'None struck yet. Beat a best and its medal is cast.' : 'Beat a best and its medal is cast here.'}</p>}
      <ul ref={grid} className="rw-grid">
        {shown.map((l, i) => l.record ? (
          <li key={l.id} className="rw-cell">
            <Medal kind={l.record.words.medal} figure={l.record.words.figure} size={SIZE} sweep={lit && i < BEAT_MAX} sweepDelay={i * BEAT_STEP * 1000}
              label={`${l.record.words.label}: ${l.name}, ${l.record.words.value}, ${fmtShort(l.record.date)}`} />
            <span className="rw-name" aria-hidden="true">{l.short}</span>
            <span className="rw-fig t-data" aria-hidden="true">{setText(l.record.set)}</span>
            <span className="rw-date t-data-s" aria-hidden="true">{fmtShort(l.record.date)}</span>
          </li>
        ) : (
          <li key={l.id} className="rw-cell is-next">
            <Medal earned={false} figure={l.next!} size={SIZE} label={`${l.name}: no record yet. Next ${l.next} lb`} />
            <span className="rw-name" aria-hidden="true">{l.short}</span>
            <span className="rw-fig t-data" aria-hidden="true">Next {l.next} lb</span>
          </li>
        ))}
        {/* nothing trained yet: the wall still stands, as three bare outlines */}
        {cells.list.length === 0 && [0, 1, 2].map((i) => <li key={i} className="rw-cell is-next" aria-hidden="true"><Medal earned={false} size={SIZE} /></li>)}
      </ul>
      {cells.list.length > FIRST && (
        <Button variant="quiet" size="sm" className="pg-more" onClick={() => setAll(!all)} aria-expanded={all}>{all ? `Show the first ${FIRST}` : `Show all ${cells.list.length}`}</Button>
      )}
    </section>
  );
}
