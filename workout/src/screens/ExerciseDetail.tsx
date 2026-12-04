// THE EXERCISE PAGE (DESIGN.md sections 2 to 4 and 9; taste board rows 14, 20 and 24). The name once, the TV in
// its frame, then the form, the muscles and your history with the lift. Styles: src/screens/settings.css (.ex-*).
//
// The TV (src/demo) is locked: it keeps its own look and its own states (loading, playing, and its form card when
// the film fails to play). This page only frames it, and the page itself states the tempo and the cues, always, so
// nothing below the frame comes or goes with the film. Where it is known before anything loads that there will be no
// film (no connection, or no demo for this lift), the frame holds a slate that says so in one line instead of
// mounting the TV, so the cues are not printed twice. It gives way to the TV when the connection comes back.
import { type CSSProperties, useState } from 'react';
import { Spark } from '../charts/Spark';
import { Icon, type IconName } from '../components/Icon';
import { PageHeader } from '../components/Shell';
import { useOnline } from '../components/states';
import { VideoPrint } from '../demo/VideoPrint';
import { MW } from '../data/musclewiki';
import { BASE_TEMPO, DAYS, EXERCISES } from '../data/program';
import type { SetLog } from '../data/types';
import { setText } from '../lib/summaryCard';
import { fmtShort } from '../logic/dates';
import { bestSet, e1rm } from '../logic/motivation';
import { exerciseHistory, tempoForStage } from '../logic/progression';
import { recommendationFor } from '../logic/session';
import { useStore } from '../logic/store';
import { Odometer } from '../motion/Odometer';
import { sharedTo, useAfterCut } from '../motion/route';
import { tempoText } from '../workout/plan';
import './settings.css';

/** the sets that count: logged, and not a drop set */
const working = (sets: SetLog[]) => sets.filter((s) => s.done && !s.drop);
/** A long trend thinned to at most `n` readings, evenly, keeping the first and the last. */
const thin = (v: number[], n = 24) => (v.length <= n ? v : Array.from({ length: n }, (_, i) => v[Math.round((i * (v.length - 1)) / (n - 1))]));

/** The frame when it is known there will be no film: the screen, dark, with the reason in one line. */
function Slate({ glyph, line }: { glyph: IconName; line: string }) {
  return (
    <div className="ex-slate plate">
      <div className="ex-slate-screen">
        <span className="dymo ex-slate-tag">No film</span>
        <Icon name={glyph} size={24} />
        <p className="t-body-2">{line}</p>
      </div>
    </div>
  );
}

export default function ExerciseDetail({ id }: { id: string }) {
  const ex = EXERCISES[id];
  const sessions = useStore((s) => s.sessions);
  const online = useOnline();
  // opened with no connection: the slate, until the connection comes back (a film already playing is left alone)
  const [away, setAway] = useState(() => !online);
  if (away && online) setAway(false);
  const later = useAfterCut();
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
      <div className="ex-cols gutter mx-auto max-w-5xl">
        <div className="ex-frame">
          {!MW[id] ? <Slate glyph="film" line="No demo for this lift. The cues still work." />
            : away ? <Slate glyph="offline" line="Offline. The cues still work." />
            : <VideoPrint id={id} tempo={tempo} />}
        </div>

        <div className="ex-side">
          <section className="ex-sec" aria-labelledby="ex-form">
            <h2 id="ex-form" className="t-heading">Form</h2>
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
                  {!bestInView && (
                    <p className="ex-best">
                      <span className="t-label">Best set</span>
                      <span className="ex-log-date t-data"><Icon name="seal" size={14} /><span className="ex-cell" data-best="">{setText(best)}</span></span>
                    </p>
                  )}
                  <ul className="ex-log" style={{ '--cols': cols } as CSSProperties}>
                    {hist.map((h, i) => {
                      const sets = working(h.log.sets);
                      const top = !!best && sets.includes(best);
                      return (
                        <li key={`${h.date}-${i}`} className="ex-log-row">
                          {/* the seal sits on the session that holds the best set; the set itself is lit */}
                          <span className="ex-log-date t-data">{fmtShort(h.date)}{top && <Icon name="seal" size={14} role="img" aria-hidden={false} aria-label="Best set" />}</span>
                          <span className="ex-log-sets">
                            {sets.map((s, j) => <span key={j} className="ex-cell t-data" data-best={s === best ? '' : undefined}>{setText(s)}</span>)}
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
