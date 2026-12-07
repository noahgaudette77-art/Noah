// THE EXERCISE PAGE (DESIGN.md sections 2 to 4 and 9; taste board rows 8, 14, 20 and 24). The name once, the film
// when there is one, then the form, the muscles and your history with the lift. Styles: src/screens/settings.css
// (.ex-*).
//
// The TV (src/demo) is locked: it keeps its own look and its own states. This page only frames it, and the page
// itself states the tempo and the cues, always, so the name and the cues are each printed once. Where this lift has
// no demo, or the demo service is not set up, there is no frame at all. Opened with no connection, there is no frame
// either: Form keeps the first fold, and one line beside its heading says the demo needs a connection. Once the
// connection is back that line offers the demo (Show the demo), and the frame opens only when asked, so nothing moves
// under the reader by itself; the page under it glides down to make room. Otherwise the frame is the page's from the
// first frame, one height in every face (the TV set's own, measured), so nothing under it ever moves:
//   wait  the sheen skeleton, shaped as the TV's own blocks (its label, its screen, its keys), while the TV finds
//         its film out of sight; it gives way to the TV the moment the TV has a picture
//   tv    the TV, faded up in place
//   none  no film (the service cannot be reached, the month's allowance is used, the connection went while the page
//         was open): the same frame at rest with its screen dark and one line on it, with Retry when a retry can
//         work. A Retry says Trying while a fresh TV tries out of sight: if it finds film the TV takes the frame, if
//         not, the line stays.
// The TV's own no-film card never shows here: Form already holds its cues. While the page is still arriving the line
// takes the skeleton's place at once; once the skeleton has been seen at rest it holds for `slow`, so a demo that
// fails at once never flickers.
//
// History marks records the way Summary, History and the session's chips do: a session's top set is a record only if
// it beat every session before it, so a first session never carries the seal. Each set is set in the one form by
// SetText (src/components/ui.tsx), `37.5 lb × 11`, its parts laid into fixed columns (figures in the data face, right
// aligned, units and the × in the label style), two to a line on columns sized by the widest set in view, so sets
// never touch and every × stands in one column; the record set carries the seal before it.
import { type CSSProperties, type RefObject, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Spark } from '../charts/Spark';
import { Icon } from '../components/Icon';
import { PageHeader } from '../components/Shell';
import { useOnline } from '../components/states';
import { Button, SetText } from '../components/ui';
import { VideoPrint } from '../demo/VideoPrint';
import { MW } from '../data/musclewiki';
import { BASE_TEMPO, DAYS, EXERCISES } from '../data/program';
import type { SessionLog, SetLog } from '../data/types';
import { lastReason, mwLive } from '../lib/mw';
import { fmtShort } from '../logic/dates';
import { bestSet, e1rm } from '../logic/motivation';
import { exerciseHistory, tempoForStage } from '../logic/progression';
import { recommendationFor } from '../logic/session';
import { useStore } from '../logic/store';
import { Odometer } from '../motion/Odometer';
import { cutRemaining, cutRunning, sharedTo, useAfterCut, useOnStage } from '../motion/route';
import { cssEase, ms, reducedMotion } from '../motion/tokens';
import { tempoText } from '../workout/plan';
import './settings.css';

/** the sets that count: logged, and not a drop set */
const working = (sets: SetLog[]) => sets.filter((s) => s.done && !s.drop);
/** A long trend thinned to at most `n` readings, evenly, keeping the first and the last. */
const thin = (v: number[], n = 24) => (v.length <= n ? v : Array.from({ length: n }, (_, i) => v[Math.round((i * (v.length - 1)) / (n - 1))]));
/** a weight as it is written: no trailing zeros */
const num = (n: number) => String(+n.toFixed(2));

/**
 * The sets of this lift that were records when they were logged: each session's top set (the first of equals), if
 * it beat the best of every session before it. prFor's test (src/logic/motivation.ts) in one pass, oldest first: a
 * first session never counts, and a tie is not a record.
 */
function recordSets(sessions: SessionLog[], id: string): Set<SetLog> {
  const out = new Set<SetLog>();
  const order = [...sessions].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.startedAt - b.startedAt));
  let before: SetLog | null = null;
  for (const s of order) {
    let top: SetLog | null = null;
    for (const e of s.exercises) if (e.exerciseId === id) for (const x of working(e.sets)) if (!top || e1rm(x) > e1rm(top)) top = x;
    if (!top) continue;
    if (before && e1rm(top) > e1rm(before) + 1e-9) out.add(top);
    if (!before || e1rm(top) > e1rm(before)) before = top;
  }
  return out;
}

/**
 * What sits beside the estimate. A trend is drawn once it can show a change (three different values or more); before
 * that it is said, in the label style: "Same as Dec 1" when the latest session matched the best, "Up 11 lb on Dec 14"
 * when the latest session raised it, otherwise since when the best has stood ("Since Dec 7"). Values are compared
 * as the figure reads them, in whole pounds or reps, oldest first.
 */
export function estimateAside(points: readonly { date: string; v: number }[], unit: 'lb' | 'reps'): { spark: true } | { spark: false; text: string } | null {
  if (!points.length) return null;
  const vals = points.map((p) => Math.round(p.v));
  if (new Set(vals).size >= 3) return { spark: true };
  const best = Math.max(...vals);
  const first = vals.indexOf(best);
  const last = vals.length - 1;
  if (vals[last] === best && first < last) return { spark: false, text: `Same as ${fmtShort(points[first].date)}` };
  if (first === last && last > 0) return { spark: false, text: `Up ${best - Math.max(...vals.slice(0, last))} ${unit} on ${fmtShort(points[last].date)}` };
  return { spark: false, text: `Since ${fmtShort(points[first].date)}` };
}

/**
 * A logged set in its cell: the seal's slot while a record is in view (the record set carries the seal in it), then
 * the set itself in the one form, SetText (DESIGN.md section 2): `37.5 lb × 11`, or `12 reps` without a load. Its
 * parts are laid straight into the cell's fixed columns (settings.css, .ex-set): the figure right aligned on --w cells
 * of the data face, so every unit and every × stands in one column down the list.
 */
function LoggedSet({ s, record, seal }: { s: SetLog; record: boolean; seal: boolean }) {
  return (
    <span className="ex-set" data-record={record ? '' : undefined} data-bw={s.weight > 0 ? undefined : ''}>
      {seal && <span className="ex-set-seal">{record && <Icon name="seal" size={16} weight="fill" role="img" aria-hidden={false} aria-label="Record" />}</span>}
      <SetText weight={s.weight > 0 ? s.weight : null} reps={s.reps} />
    </span>
  );
}

/**
 * The frame keeps one height in every face, so the page under it holds still. Should the frame's height change all
 * the same (a TV with a line more than its skeleton, or the frame opened on request after the page opened offline),
 * the page under it is drawn where it stood and glides home: transform only, on ease.weight, `base` for a move under
 * about 200 px and `settle` for a longer one. The column and the frame are watched, after layout and before paint, so
 * nothing jumps and nothing is measured outside a layout the browser has already done. A page still being prepared
 * for its cut, reduced motion and the two-column layout simply take the new place.
 */
function useFrameGlide(cols: RefObject<HTMLElement>, frame: RefObject<HTMLElement>, side: RefObject<HTMLElement>) {
  const on = useOnStage();
  const stage = useRef(on);
  stage.current = on;
  useEffect(() => {
    const c = cols.current;
    if (!c || typeof ResizeObserver === 'undefined') return;
    let last: number | null = null;
    const ro = new ResizeObserver(() => {
      const s = side.current;
      if (!s) return;
      const top = s.offsetTop;
      const dy = last == null ? 0 : last - top;
      last = top;
      if (!dy || !stage.current || reducedMotion() || matchMedia('(min-width: 1024px)').matches) return;
      // a glide still under way carries on from where the page is drawn now
      const drawn = new DOMMatrixReadOnly(getComputedStyle(s).transform).m42;
      s.getAnimations().forEach((a) => a.cancel());
      s.animate([{ transform: `translateY(${dy + drawn}px)` }, { transform: 'translateY(0)' }],
        { duration: Math.abs(dy + drawn) > 200 ? ms.settle : ms.base, easing: cssEase('weight') });
    });
    ro.observe(c);
    if (frame.current) ro.observe(frame.current);
    return () => ro.disconnect();
  }, [cols, frame, side]);
}

type Face = 'wait' | 'tv' | 'none';

export default function ExerciseDetail({ id }: { id: string }) {
  const ex = EXERCISES[id];
  const sessions = useStore((s) => s.sessions);
  const online = useOnline();
  const on = useOnStage();
  // the frame exists only where a film can be: a demo for this lift and the demo service set up
  const tv = !!MW[id] && mwLive();
  // what the TV last said (VideoPrint's onFilm), whether it has shown a picture, and its take: a new take mounts a
  // fresh TV
  const [film, setFilm] = useState(true);
  const [pictured, setPictured] = useState(false);
  const [take, setTake] = useState(0);
  // a retry under way: the frame at rest says Trying while the fresh take finds its film out of sight
  const [trying, setTrying] = useState(false);
  const triedAt = useRef(0);
  const retry = () => { triedAt.current = performance.now(); setTrying(true); setFilm(true); setPictured(false); setTake((t) => t + 1); };
  // opened with no connection: no frame and no TV. A line beside Form's heading says why, and once the connection is
  // back it offers the demo; the frame opens only when asked (bring, below), so the page never moves by itself
  const [away, setAway] = useState(() => !online);
  const framed = tv && !away;
  // a film lost to the connection while the page was open comes back with it
  const was = useRef(online);
  useEffect(() => {
    if (online && !was.current && !film) retry();
    was.current = online;
  }, [online]); // eslint-disable-line react-hooks/exhaustive-deps
  // a retry ends when the fresh take has a picture, or (after `slow`, so Trying is seen) when it has none
  useEffect(() => {
    if (!trying) return;
    if (pictured) { setTrying(false); return; }
    if (film) return;
    const t = setTimeout(() => setTrying(false), Math.max(0, ms.slow - (performance.now() - triedAt.current)));
    return () => clearTimeout(t);
  }, [trying, film, pictured]);

  // the face the frame wants, and the one it shows. While the page is still arriving (prepared off screen, or under
  // its cut) the line takes the skeleton's place at once; once the skeleton has been seen at rest it holds for `slow`
  const want: Face = away || !film ? 'none' : pictured ? 'tv' : trying ? 'none' : 'wait';
  const [face, setFace] = useState<Face>(want);
  // the demo asked for after the page opened offline: the frame opens as it does on arrival, with the skeleton while
  // a fresh TV finds its film (set straight to `wait`, so the frame never shows its line at rest first)
  const bring = () => { setAway(false); setFilm(true); setPictured(false); setTrying(false); setFace('wait'); setTake((t) => t + 1); };
  const waitSeen = useRef(0);
  useLayoutEffect(() => { if (on && face === 'wait') waitSeen.current = performance.now() + cutRemaining(); }, [on, face]);
  useEffect(() => {
    if (want === face) return;
    const left = face === 'wait' && want === 'none' && on && !cutRunning() ? ms.slow - (performance.now() - waitSeen.current) : 0;
    if (left <= 0) { setFace(want); return; }
    const t = setTimeout(() => setFace(want), left);
    return () => clearTimeout(t);
  }, [want, face, on]);
  // a TV that never shows a picture (a phone that will not autoplay) is shown as it is after a while
  useEffect(() => {
    if ((face !== 'wait' && !trying) || !on) return;
    const t = setTimeout(() => setPictured(true), 8000);
    return () => clearTimeout(t);
  }, [face, trying, on, take]);

  const column = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const side = useRef<HTMLDivElement>(null);
  const tvBox = useRef<HTMLDivElement>(null);
  useFrameGlide(column, frame, side);
  // the TV has a picture: its video has data (the TV's media events reach the frame on their way down). The frame
  // can open after the page has (asked for after opening offline), so this follows it.
  useEffect(() => {
    const f = frame.current;
    if (!f) return;
    const seen = () => setPictured(true);
    f.addEventListener('loadeddata', seen, true);
    f.addEventListener('playing', seen, true);
    return () => { f.removeEventListener('loadeddata', seen, true); f.removeEventListener('playing', seen, true); };
  }, [framed]);
  // the TV's own height, read from layout the browser has already done (never forced) while it waits out of sight
  // with its set drawn: the skeleton is built to the same blocks, so this only corrects a TV with a line more
  const mountTv = framed && (face !== 'none' || trying || want !== 'none');
  const [tvH, setTvH] = useState(0);
  useEffect(() => {
    const el = tvBox.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([e]) => {
      const h = e.borderBoxSize?.[0]?.blockSize ?? e.contentRect.height;
      if (h > 0 && el.querySelector('.mtv-set')) setTvH(h);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [mountTv, take]);
  // a face that changes on stage comes up in place
  const shownFace = useRef(face);
  useLayoutEffect(() => {
    if (shownFace.current === face) return;
    shownFace.current = face;
    if (!on || reducedMotion()) return;
    const el = frame.current?.querySelector<HTMLElement>(face === 'tv' ? '.ex-tv' : face === 'none' ? '.ex-off' : '.ex-wait');
    el?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms.base, easing: cssEase('weight') });
  }, [face, on]);

  const later = useAfterCut();
  const records = useMemo(() => (later ? recordSets(sessions, id) : new Set<SetLog>()), [later, sessions, id]);
  if (!ex) return <PageHeader back="/" title="Not found" line="That lift is not in the program." />;

  const slots = DAYS.flatMap((d) => d.slots.filter((s) => s.exerciseId === id).map((s) => ({ d, s })));
  const first = slots[0];
  const tempo = first ? tempoForStage(first.s.tempo, recommendationFor(first.s).stage) : BASE_TEMPO;
  const days = [...new Set(slots.map(({ d }) => d.title))];
  const all = exerciseHistory(sessions, id);
  const hist = all.slice(0, 8);
  const best = bestSet(sessions, id);
  const loaded = !!best && best.weight > 0;
  // each session's best estimated max, oldest first (a bodyweight set's estimate is its reps)
  const points = all.map((h) => ({ date: h.date, v: Math.max(0, ...working(h.log.sets).map(e1rm)) })).reverse();
  const aside = estimateAside(points, loaded ? 'lb' : 'reps');
  const cues = ex.cues.filter((c) => !c.priority);
  const spine = ex.cues.find((c) => c.priority);
  // the sets in view on one set of columns: every cell as wide as the widest figure and reps in view, two cells to a
  // line (one when the line is too narrow for two), the seal's slot only when a record is in view
  const shownSets = hist.flatMap((h) => working(h.log.sets));
  const bestInView = !!best && hist.some((h) => h.log.sets.includes(best));
  const listed = bestInView || !best ? shownSets : [...shownSets, best];
  const sealed = shownSets.some((s) => records.has(s));
  // every set in view without a load: the cells are a figure and "reps" (narrower); one loaded set keeps the full form
  const bw = listed.length > 0 && listed.every((s) => !(s.weight > 0));
  const grid = {
    '--w': Math.max(1, ...listed.map((s) => (s.weight > 0 ? num(s.weight) : String(s.reps)).length)),
    '--r': Math.max(1, ...listed.map((s) => String(s.reps).length)),
  } as CSSProperties;
  // the muscles and the history, measured from their parts: a heading, the chips (two lines from four on), the
  // estimate, a line of 20 px for every two sets of a session
  const chips = ex.muscles.primary.length + ex.muscles.secondary.length;
  const lines = (n: number) => Math.max(1, Math.ceil(n / 2));
  const below = 35 + (chips > 3 ? 72 : 32) + 32 + 35 + (best ? 64 + (bestInView ? 0 : 44) + hist.reduce((t, h) => t + 24 + lines(working(h.log.sets).length) * 24 - 4, 0) : 40);
  // the month's allowance is used: no Retry until the 1st
  const capped = lastReason === 'cap' && online;

  return (
    <div className="ex-page">
      <PageHeader back="/" line={days.length ? days.join(' and ') : undefined}
        title={<span className="inline-block" {...sharedTo('title')}>{ex.name}</span>} />
      <div ref={column} className={`ex-cols gutter mx-auto max-w-5xl${framed ? ' has-film' : ''}`}>
        {framed && (
          <div ref={frame} className="ex-frame" data-face={face}>
            {mountTv && (
              // out of sight until it has a picture: laid out over the frame, so it can find its film, and inert
              <div ref={tvBox} className={`ex-tv${face === 'tv' ? '' : ' is-held'}`} aria-hidden={face === 'tv' ? undefined : true}
                {...(face === 'tv' ? {} : { inert: '' })}>
                <VideoPrint key={take} id={id} tempo={tempo} onFilm={setFilm} />
              </div>
            )}
            {/* the TV's own blocks while it finds its film; with no film, the same frame at rest says so: its screen is
                dark, one line and Retry in it. The frame is one height in every face, so nothing under it moves. */}
            {face !== 'tv' && (
              <div className={`ex-wait${face === 'none' ? ' is-off' : ''}`} aria-hidden={face === 'wait' ? true : undefined} style={tvH ? { height: tvH } : undefined}>
                <i className="skeleton ex-wait-tag" />
                <i className="skeleton ex-wait-screen" />
                <span className="ex-wait-keys"><i className="skeleton" /><i className="skeleton" /><i className="skeleton" /><i className="skeleton" /></span>
                {face === 'none' && (
                  <div className={`ex-off${trying ? ' is-trying' : ''}`} role="status">
                    <Icon name="film" size={24} className="ex-off-glyph" />
                    <p className="ex-off-line">{capped ? 'This month’s demos are used. They’re back on the 1st.' : 'The demo isn’t available right now.'}</p>
                    {online && !(capped && !trying) && (
                      <Button variant="quiet" size="sm" className="ex-off-retry" aria-disabled={trying ? true : undefined}
                        onClick={() => { if (!trying) retry(); }}>{trying ? 'Trying' : 'Retry'}</Button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        <div ref={side} className="ex-side">
          <section className="ex-sec" aria-labelledby="ex-form">
            <div className="ex-head">
              <h2 id="ex-form" className="t-heading">Form</h2>
              {/* opened offline: where the frame would be, one line says why; with the connection back, it offers the
                  demo (a 44 px action that reaches into the space around the heading, so the row keeps its height) */}
              {tv && away && (
                <span className="ex-head-end" aria-live="polite">
                  {online
                    ? <Button variant="quiet" size="sm" className="ex-show" onClick={bring}>Show the demo</Button>
                    : <span className="ex-away t-label">The demo needs a connection.</span>}
                </span>
              )}
            </div>
            <div>
              <p className="ex-spec"><span className="t-label">Tempo</span><span className="ex-spec-value">{tempoText(tempo)}</span></p>
              <ol className="ex-cues">
                {cues.map((c, i) => <li key={c.text}><span className="ex-cue-n t-data" aria-hidden="true">{i + 1}</span><span className="t-body">{c.text}</span></li>)}
              </ol>
              {spine && <p className="ex-spine"><Icon name="spine" size={20} /><span className="t-body-2">{spine.text}</span></p>}
            </div>
          </section>

          {/* below the fold: drawn once the cut has landed, behind a block of about the same height */}
          {later ? (<>
            <section className="ex-sec" aria-labelledby="ex-muscles">
              <h2 id="ex-muscles" className="t-heading">Muscles</h2>
              <ul className="ex-chips" aria-label={`Works ${ex.muscles.primary.join(', ')}${ex.muscles.secondary.length ? `; helped by ${ex.muscles.secondary.join(', ')}` : ''}`}>
                {ex.muscles.primary.map((m) => <li key={m} className="chip ex-chip" aria-hidden="true">{m}</li>)}
                {ex.muscles.secondary.map((m) => <li key={m} className="chip ex-chip is-help" aria-hidden="true">{m}</li>)}
              </ul>
            </section>

            <section className="ex-sec" aria-labelledby="ex-history">
              <h2 id="ex-history" className="t-heading">History</h2>
              {!best ? <p className="ex-empty t-body-2">No sets logged yet. They list here after your first session.</p> : (
                <div style={grid} className={`ex-hist${sealed ? ' has-seal' : ''}${bw ? ' is-bw' : ''}`}>
                  <p className="ex-max">
                    <span className="t-label">{loaded ? 'Estimated max' : 'Most reps'}</span>
                    <span className="ex-max-fig">
                      <Odometer value={loaded ? Math.round(e1rm(best)) : best.reps} id={`exercise-max-${id}`} speed="arrive" className="t-numeral-3" />
                      <span className="t-label">{loaded ? 'lb' : 'reps'}</span>
                    </span>
                    {aside?.spark ? <Spark values={thin(points.map((p) => p.v))} width={64} height={22} id={`exercise-max-${id}`} />
                      : aside ? <span className="ex-max-aside t-label">{aside.text}</span> : null}
                  </p>
                  {/* the best there is, as plain data: the seal is for records only */}
                  {!bestInView && (
                    <p className="ex-best">
                      <span className="t-label">Best set</span>
                      <span className="ex-sets is-one"><LoggedSet s={best} record={false} seal={sealed} /></span>
                    </p>
                  )}
                  <ul className="ex-log">
                    {hist.map((h, i) => {
                      const sets = working(h.log.sets);
                      return (
                        <li key={`${h.date}-${i}`} className="ex-log-row">
                          <span className="ex-log-date t-data">{fmtShort(h.date)}</span>
                          <span className="ex-sets">
                            {sets.map((s, j) => <LoggedSet key={j} s={s} record={records.has(s)} seal={sealed} />)}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </section>
          </>) : <div aria-hidden="true" style={{ height: below }} />}
        </div>
      </div>
    </div>
  );
}
