// THE EXERCISE PAGE (DESIGN.md sections 2 to 4 and 9; taste board rows 8, 14, 20 and 24). The name once, the film
// when there is one, then the form, the muscles and your history with the lift. Styles: src/screens/settings.css
// (.ex-*).
//
// The TV (src/demo) is locked: it keeps its own look and its own states. This page only frames it, and the page
// itself states the tempo and the cues, always, so the name and the cues are each printed once. Where there can be
// no film (no demo for this lift, the demo service not set up, or no connection when the page opened) there is no
// frame at all: the offline banner says why, and Form holds the cues. When the TV is mounted but has no film to
// show (the service is unreachable, the month's allowance is used, the film would not load), its frame folds away
// in the same paint, so its form card never stacks the name and the cues over Form, and a quiet Try the demo beside
// the Form heading mounts a fresh TV. When the frame opens or folds, the page under it glides to its new place.
//
// History marks records the way Summary, History and the records wall do: a session's top set is a record only if it
// beat every session before it, so a first session never carries the seal.
import { type CSSProperties, type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import { Spark } from '../charts/Spark';
import { Icon } from '../components/Icon';
import { PageHeader } from '../components/Shell';
import { useOnline } from '../components/states';
import { Button } from '../components/ui';
import { VideoPrint } from '../demo/VideoPrint';
import { MW } from '../data/musclewiki';
import { BASE_TEMPO, DAYS, EXERCISES } from '../data/program';
import type { SessionLog, SetLog } from '../data/types';
import { mwLive } from '../lib/mw';
import { setText } from '../lib/summaryCard';
import { fmtShort } from '../logic/dates';
import { bestSet, e1rm } from '../logic/motivation';
import { exerciseHistory, tempoForStage } from '../logic/progression';
import { recommendationFor } from '../logic/session';
import { useStore } from '../logic/store';
import { Odometer } from '../motion/Odometer';
import { sharedTo, useAfterCut, useOnStage } from '../motion/route';
import { cssEase, ms, reducedMotion } from '../motion/tokens';
import { tempoText } from '../workout/plan';
import './settings.css';

/** the sets that count: logged, and not a drop set */
const working = (sets: SetLog[]) => sets.filter((s) => s.done && !s.drop);
/** A long trend thinned to at most `n` readings, evenly, keeping the first and the last. */
const thin = (v: number[], n = 24) => (v.length <= n ? v : Array.from({ length: n }, (_, i) => v[Math.round((i * (v.length - 1)) / (n - 1))]));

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
 * The frame opens and folds in place: when it turns from nothing to a TV or back (whoever caused it: a film that
 * fell back, a fresh take, the connection returning), the page under it is drawn where it stood and glides to its
 * new place, and a frame that opens fades up behind it. Transform and opacity only, `base` on ease.weight. Every
 * open or fold changes the column's height, so one ResizeObserver on the column sees them all, after layout and
 * before paint: nothing jumps, and nothing is measured outside a layout the browser has already done. A page still
 * being prepared for its cut, reduced motion and the two-column layout simply take the new place.
 */
function useFrameGlide(cols: RefObject<HTMLElement>, frame: RefObject<HTMLElement>, side: RefObject<HTMLElement>) {
  const on = useOnStage();
  const stage = useRef(on);
  stage.current = on;
  useEffect(() => {
    const c = cols.current;
    if (!c || typeof ResizeObserver === 'undefined') return;
    let last: { open: boolean; top: number } | null = null;
    const ro = new ResizeObserver(() => {
      const f = frame.current, s = side.current;
      if (!s) return;
      // open: the frame takes its room in the page (a held take is laid out, but over the page and unseen)
      const now = { open: !!f && f.offsetHeight > 0 && !f.classList.contains('is-held'), top: s.offsetTop };
      const was = last;
      last = now;
      const dy = was ? was.top - now.top : 0;
      if (!was || was.open === now.open || !dy || !stage.current || reducedMotion()) return;
      // a glide still under way carries on from where the page is drawn now
      const drawn = new DOMMatrixReadOnly(getComputedStyle(s).transform).m42;
      s.getAnimations().forEach((a) => a.cancel());
      s.animate([{ transform: `translateY(${dy + drawn}px)` }, { transform: 'translateY(0)' }], { duration: ms.base, easing: cssEase('weight') });
      if (now.open && f) f.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms.base, easing: cssEase('weight') });
    });
    ro.observe(c);
    return () => ro.disconnect();
  }, [cols, frame, side]);
}

export default function ExerciseDetail({ id }: { id: string }) {
  const ex = EXERCISES[id];
  const sessions = useStore((s) => s.sessions);
  const online = useOnline();
  // what the TV last said (VideoPrint's onFilm), and its take: a new take mounts a fresh TV. A fresh take is held
  // out of sight for `fast` first, laid out over the page so the TV can start: a film that fails at once never
  // opens the frame, one that holds opens it with the glide.
  const [film, setFilm] = useState(true);
  const [take, setTake] = useState(0);
  // who asked for the take being held: the link (it stays on screen, dimmed, meanwhile) or the connection coming back
  const [held, setHeld] = useState<'' | 'link' | 'auto'>('');
  const retry = (from: 'link' | 'auto') => { setFilm(true); setHeld(from); setTake((t) => t + 1); };
  useEffect(() => { if (!held) return; const t = setTimeout(() => setHeld(''), ms.fast); return () => clearTimeout(t); }, [held, take]);
  // opened with no connection: no frame until it comes back (a film already playing is the TV's business)
  const [away, setAway] = useState(() => !online);
  if (away && online) { setAway(false); setHeld('auto'); }
  // a film lost to the connection comes back with it
  const was = useRef(online);
  useEffect(() => {
    if (online && !was.current && !film) retry('auto');
    was.current = online;
  }, [online]); // eslint-disable-line react-hooks/exhaustive-deps
  const later = useAfterCut();
  const column = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const side = useRef<HTMLDivElement>(null);
  useFrameGlide(column, frame, side);
  const records = useMemo(() => (later ? recordSets(sessions, id) : new Set<SetLog>()), [later, sessions, id]);
  if (!ex) return <PageHeader back="/" title="Not found" line="That lift is not in the program." />;

  // the frame exists only where a film can be: a demo for this lift and the demo service set up
  const tv = !!MW[id] && mwLive();
  const slots = DAYS.flatMap((d) => d.slots.filter((s) => s.exerciseId === id).map((s) => ({ d, s })));
  const first = slots[0];
  const tempo = first ? tempoForStage(first.s.tempo, recommendationFor(first.s).stage) : BASE_TEMPO;
  const days = [...new Set(slots.map(({ d }) => d.title))];
  const all = exerciseHistory(sessions, id);
  const hist = all.slice(0, 8);
  const best = bestSet(sessions, id);
  const loaded = !!best && best.weight > 0;
  // each session's best estimated max, oldest first (a bodyweight set's estimate is its reps)
  const trend = thin(all.map((h) => Math.max(0, ...working(h.log.sets).map(e1rm))).reverse());
  const cues = ex.cues.filter((c) => !c.priority);
  const spine = ex.cues.find((c) => c.priority);
  // cells on fixed columns, so every session lines up: three to a line, four as two pairs
  const most = Math.max(1, ...hist.map((h) => working(h.log.sets).length));
  const cols = most === 4 ? 2 : Math.min(most, 3);
  const bestInView = !!best && hist.some((h) => h.log.sets.includes(best));
  // the muscles and the history, measured from their parts: a heading, the chips (two lines from four on), the
  // estimate, a line a session (two when the sets wrap)
  const chips = ex.muscles.primary.length + ex.muscles.secondary.length;
  const below = 35 + (chips > 3 ? 72 : 32) + 32 + 35 + (best ? 56 + (bestInView ? 0 : 44) + hist.length * (cols === 2 || most > 3 ? 68 : 44) : 40);

  return (
    <div className="ex-page">
      <PageHeader back="/" line={days.length ? days.join(' and ') : undefined}
        title={<span className="inline-block" {...sharedTo('title')}>{ex.name}</span>} />
      <div ref={column} className={`ex-cols gutter mx-auto max-w-5xl${tv && !away && film ? ' has-film' : ''}`}>
        {tv && (
          <div ref={frame} className={`ex-frame${film ? '' : ' is-shut'}${held ? ' is-held' : ''}`} aria-hidden={held ? true : undefined}>
            {!away && <VideoPrint key={take} id={id} tempo={tempo} onFilm={setFilm} />}
          </div>
        )}

        <div ref={side} className="ex-side">
          <section className="ex-sec" aria-labelledby="ex-form">
            <div className="ex-head">
              <h2 id="ex-form" className="t-heading">Form</h2>
              {/* while a fresh take is held, the link stays where it is, dimmed: if the film fails at once, nothing moved */}
              {tv && !away && online && (!film || held === 'link') && (
                <Button variant="quiet" size="sm" className={`ex-retry${held ? ' is-trying' : ''}`} aria-disabled={held ? true : undefined}
                  onClick={() => { if (!held) retry('link'); }}>Try the demo</Button>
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
                <div>
                  <p className="ex-max">
                    <span className="t-label">{loaded ? 'Estimated max' : 'Most reps'}</span>
                    <span className="ex-max-fig">
                      <Odometer value={loaded ? Math.round(e1rm(best)) : best.reps} id={`exercise-max-${id}`} speed="arrive" className="t-numeral-3" />
                      <span className="t-label">{loaded ? 'lb' : 'reps'}</span>
                    </span>
                    <Spark values={trend} width={64} height={22} id={`exercise-max-${id}`} />
                  </p>
                  {/* the best there is, as plain data: the seal is for records only */}
                  {!bestInView && (
                    <p className="ex-best">
                      <span className="t-label">Best set</span>
                      <span className="ex-cell t-data">{setText(best)}</span>
                    </p>
                  )}
                  <ul className="ex-log" style={{ '--cols': cols } as CSSProperties}>
                    {hist.map((h, i) => {
                      const sets = working(h.log.sets);
                      const record = sets.some((s) => records.has(s));
                      return (
                        <li key={`${h.date}-${i}`} className="ex-log-row">
                          {/* the seal sits on a session where a record fell; the record set itself is lit */}
                          <span className="ex-log-date t-data">{fmtShort(h.date)}{record && <Icon name="seal" size={14} role="img" aria-hidden={false} aria-label="Record" />}</span>
                          <span className="ex-log-sets">
                            {sets.map((s, j) => <span key={j} className="ex-cell t-data" data-record={records.has(s) ? '' : undefined}>{setText(s)}</span>)}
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
