// THE RECORD (DESIGN.md section 8: a medal struck in the light on a bone certificate, with an ink bloom behind it).
// Taste board rows 7, 8 and 10: one object, one sentence, the figure, the proof. No trophy, no confetti, no cheer.
//
// Staged in beats on the page's clock (each part's animation has its start time set, so a busy page or a late timer
// cannot push a beat back), counted from the record's first frame: the moment the room starts to dim. The session
// mounts the record `fast` after the tap that logged the set (the chip has stamped by then). Layout and the parts'
// resting styles are in src/screens/moments.css; from the first frame:
//   0          the room dims over `fast`: soot comes down over the session, and red light starts to fall in from
//              above. Continue stands in the Log set slot from this frame. The rest is shown under the record only once
//              the dim has finished (Workout.tsx, RecordSlot).
//   fast / 2   the medal sets down alone out of the dark, from 1.06 and 8 px up, on spring.heavy over `slow`
//              (Medal.tsx), so the room is never empty. It starts once its still is decoded and its face drawn, and
//              never in the past: a medal that is late takes its time out of the hold, never out of its landing.
//   it lands   one sting (set on the audio clock as the landing is placed, to meet it), one heavy tap, the lamp's one
//              glint across its face; the ink blooms out behind it
//   + 1 beat   the certificate rises under it (base, weight), already printed: the sentence, the set and the proof
//              are on it from its first frame, and the rest's clock comes up under it
//   + 2 beats  the seal is pressed into its corner (spring.stamp)
//   2.2 s      from the tap, left alone, the record resolves (at least `slow` after the seal, when the medal was late)
// The sentence is the certificate's one line of display type; the set is in the one form (SetText) and the proof's
// figures in the data face. The rest it covers is already counting, and its clock shows under the certificate. A tap
// anywhere, Continue or Escape resolves it at once. The record has no exit of its own: the session closes it through
// its own cut, so the blade wipes it into the rest (Workout.tsx: onDone={() => cutTo(() => setPr(null))}, with the
// record rendered plainly, not under AnimatePresence). When it goes, taps are swallowed for a moment, so a tap meant
// for Continue never lands on I'm ready in the same slot. Reduced motion: everything at rest from the first frame.
import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ambient } from '../ambient';
import { dimLevel, subscribe as watchRoom } from '../ambient/engine';
import { Medal, STRIKE_LANDS, forgetStills, idle, medalBitmap, preloadMedal, springFrames, startAt, warmMedal } from '../components/Medal';
import { Button, SetText } from '../components/ui';
import type { PR } from '../logic/motivation';
import { vibeOf } from '../logic/storage';
import { getState, subscribe } from '../logic/store';
import { type Playing, prefetch, sound } from '../lib/sound';
import { type Run, recordWords } from '../lib/summaryCard';
import { narrate } from '../lib/vibe';
import { haptic } from '../motion/haptics';
import { BEAT_STEP, cssEase, ms, reducedMotion, spring } from '../motion/tokens';
import '../screens/moments.css';

const ART = `${import.meta.env.BASE_URL}assets/iron/`;
/** the record is mounted this long after the tap (the session's side of the timing) */
const MOUNTED = ms.fast;
/** the room dims for this long, from the record's first frame */
const DIM = ms.fast;
/** the medal starts to set down halfway through the dim, so no frame is empty */
const SETS = DIM / 2;
/** one beat (100 ms): the certificate a beat after the landing, the seal a beat after that */
const BEAT = BEAT_STEP * 1000;
/** from the tap, for a record that mounts on time and draws its first frame at once: when the medal lands */
const LANDS = MOUNTED + SETS + STRIKE_LANDS;
/** a medal whose still never arrives does not hold the record up: from the record's first frame, the certificate is
 *  printed this late at the latest */
const LATEST = SETS + STRIKE_LANDS + ms.settle;
/** left alone, the record resolves into the rest at 2.2 s from the tap (taste board: the record's staging) */
const RESOLVES = 2200;
/** the seal is pressed two beats after the landing, and the record holds at least `slow` after that */
const PRESSED = 2 * BEAT;
/** after it has gone, taps are swallowed this long (about a quarter of a second) */
const SHIELD = ms.base;
/** the seal hitting paper: spring.stamp, sampled once (one overshoot under 4%) */
const PRESS = springFrames(spring.stamp, (x) => ({ transform: `rotate(${(-9 - 8 * x).toFixed(2)}deg) scale(${(1 + 0.24 * x).toFixed(4)})` }));

/** When the last press landed (page time): the tap that logged the set, as far as the record is concerned. */
let pressedAt = Number.NEGATIVE_INFINITY;
if (typeof window !== 'undefined') {
  const note = () => { pressedAt = performance.now(); };
  window.addEventListener('click', note, { capture: true, passive: true });
  window.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') note(); }, { capture: true, passive: true });
}

/**
 * The record's clock, in ms from its mount, given how long ago the tap that logged the set was (`since`; a press more
 * than a second old, or none, is not that tap, and the record is taken to have mounted on time). `resolve` is when it
 * leaves: 2.2 s from the tap, and never before its medal has landed and its seal been pressed. `latest` is how long
 * after its first frame the certificate is printed even if the medal's still never arrives.
 */
export function recordClock(since: number | null) {
  const d = since != null && since >= 0 && since < 1000 ? since : MOUNTED;
  return { resolve: Math.max(SETS + STRIKE_LANDS + PRESSED + ms.slow, RESOLVES - d), latest: LATEST };
}

// A record never waits for its medal. The session asks for it when it opens (an app launch has no use for it):
//   once the session has settled   the stills' files, decoded off the main thread (for the screen and for a canvas),
//                                  and the sting. The page does next to nothing for this.
//   once a rest is on screen       a face drawn once, unseen, so the code and the struck face are ready for the record's
//                                  own. It runs in the rest's idle moments, a few ms at a time, and waits whenever the
//                                  rest ends: never while a set is being set up and logged. A record that comes first
//                                  draws its own, a slice at a time, while the room dims.
// When the session ends, the decoded stills are let go.
let warmed = false;
/** a rest is on screen: the room has dimmed for it (RestScreen), and it comes back up when the rest ends (or the page
 *  changes) */
const resting = () => dimLevel() < 1;
/** The next idle moment while a rest is on screen; at once (with no time) once `live` fails, so the work can stop. */
function restTurn(live: () => boolean): Promise<number> {
  return new Promise((res) => {
    const wait = () => {
      if (!live()) { res(0); return; }
      if (resting()) { void idle().then((t) => (resting() || !live() ? res(t) : wait())); return; }
      const off = watchRoom(() => { if (resting() || !live()) { off(); wait(); } });
    };
    wait();
  });
}
export function warmMedals() {
  if (warmed || typeof window === 'undefined') return;
  if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
  warmed = true;
  let live = true;
  const on = () => live;
  const settle = window.setTimeout(() => {
    const size = medalSize();
    void preloadMedal('brass', size); void preloadMedal('iron', size); void preloadMedal('seal', 56);
    void medalBitmap('brass', size); void medalBitmap('iron', size);
    // the sting too: a sound heard for the first time waits for its file, and it is set to meet the landing
    prefetch(['pr-sting']);
    void warmMedal('brass', size, () => restTurn(on), on);
  }, 1500);
  // the session is over: nothing more is warmed, and the decoded stills are let go
  const off = subscribe(() => {
    if (getState().active) return;
    live = false;
    off(); clearTimeout(settle); forgetStills();
    warmed = false;
  });
}

/** The medal's box: three quarters of the width, and never more than the upper part of the screen can hold. */
const medalSize = () => (typeof window === 'undefined' ? 292 : Math.round(Math.min(Math.min(window.innerWidth, 480) * 0.75, window.innerHeight * 0.42)));
function useMedalSize() {
  const [size, setSize] = useState(medalSize);
  useEffect(() => {
    const on = () => setSize(medalSize());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return size;
}

/** The rest clock as the rest screen writes it. */
const mmss = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;

/** A line's runs: its figures in the data face (as SetText sets them), the rest in the line's own label style. */
const Runs = ({ runs }: { runs: Run[] }) => <>{runs.map((r, i) => <span key={i} className={r.fig ? 'set-fig' : undefined}>{r.t}</span>)}</>;

/** A clear layer over everything for a moment: the tap that was on its way to Continue lands on nothing. */
function swallowTaps() {
  if (typeof document === 'undefined') return;
  const el = document.createElement('div');
  el.className = 'rec-shield';
  el.setAttribute('aria-hidden', 'true');
  document.body.appendChild(el);
  window.setTimeout(() => el.remove(), SHIELD);
}

export interface PRMomentProps {
  pr: PR;
  onDone: () => void;
  /** when the rest that is running underneath ends (ms since the epoch): shown counting under the certificate */
  restEndsAt?: number | null;
}

export function PRMoment({ pr, onDone, restEndsAt }: PRMomentProps) {
  // less motion is read once, as the record lands
  const [reduce] = useState(reducedMotion);
  const done = useRef(onDone);
  done.current = onDone;
  const size = useMedalSize();
  // the words are fixed when the record lands: logging on underneath must not rewrite them
  const [w] = useState(() => recordWords(pr, getState().sessions));
  const root = useRef<HTMLDivElement>(null);
  const dim = useRef<HTMLDivElement>(null);
  const leak = useRef<HTMLDivElement>(null);
  const ink = useRef<HTMLSpanElement>(null);
  const doc = useRef<HTMLDivElement>(null);
  const rest = useRef<HTMLParagraphElement>(null);
  const seal = useRef<HTMLSpanElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const live = useRef(true);

  // the clock, read once as the record is first drawn (`born`, page time): how long ago the tap was
  const [{ born, clock }] = useState(() => { const t = performance.now(); return { born: t, clock: recordClock(t - pressedAt) }; });
  // the record's first frame (the dim's start, page time), once the browser has drawn it: every beat counts from it
  const [lights] = useState(() => { let set: (t: number) => void = () => {}; const at = new Promise<number>((r) => { set = r; }); return { at, set }; });
  // the medal may start to set down halfway through the dim
  const [strikeAt] = useState(() => lights.at.then((t) => t + SETS));

  // resolved once, however it goes (Continue, a tap anywhere, Escape, or time)
  const resolved = useRef(false);
  const resolve = () => {
    if (resolved.current) return;
    resolved.current = true;
    done.current();
  };
  // when it resolves if left alone (page time): 2.2 s from the tap, later only for a medal that landed late
  const leaves = useRef(0);
  const leaveTimer = useRef(0);
  const leaveBy = (t: number) => {
    if (t <= leaves.current) return;
    leaves.current = t;
    clearTimeout(leaveTimer.current);
    leaveTimer.current = window.setTimeout(resolve, Math.max(0, t - performance.now()));
  };

  // The parts, made with the record and held on their first frame (hidden, or low on the page) until their beat, so
  // the record's first frame already has everything where it stands and a beat only starts an animation.
  const parts = useRef<{ dim: Animation | null; rise: Animation[]; bloom: Animation[]; seal: Animation[] }>({ dim: null, rise: [], bloom: [], seal: [] });
  useLayoutEffect(() => {
    if (reduce) { lights.set(performance.now()); return; }
    const p = parts.current, weight = cssEase('weight');
    const held = (a: Animation) => { a.pause(); return a; };
    const d = dim.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: DIM, easing: weight, fill: 'both' }) ?? null;
    p.dim = d;
    const red = leak.current?.animate([{ opacity: 0 }, { opacity: 0.42 }], { duration: ms.cinematic, easing: weight, fill: 'both' });
    p.bloom = ink.current ? [held(ink.current.animate([{ opacity: 0, transform: 'scale(0.62) rotate(-8deg)' }, { opacity: 0.42, transform: 'none' }], { duration: ms.cinematic, easing: weight, fill: 'both' }))] : [];
    p.rise = [doc.current, rest.current].flatMap((el) => (el ? [held(el.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: ms.base, easing: weight, fill: 'both' }))] : []));
    p.seal = seal.current ? [
      held(seal.current.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms.instant, easing: 'linear', fill: 'both' })),
      held(seal.current.animate(PRESS.frames, { duration: PRESS.duration, easing: 'linear', fill: 'both' })),
    ] : [];
    let alive = true;
    if (!d) lights.set(performance.now());
    else void d.ready.then(() => { if (alive) lights.set(d.startTime == null ? performance.now() : Number(d.startTime)); }, () => { if (alive) lights.set(performance.now()); });
    return () => {
      alive = false;
      for (const a of [d, red, ...p.bloom, ...p.rise, ...p.seal]) a?.cancel();
      p.dim = null; p.bloom = []; p.rise = []; p.seal = [];
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // the sting is set on the audio clock as the landing is placed, to sound as the medal lands whatever the page is doing
  const sting = useRef<Playing | null>(null);
  const placed = (lands: number) => { sting.current ??= sound('pr-sting', { when: Math.max(0, lands - performance.now()) / 1000 }); };

  // the landing (`late` ms after it was due, when the page was busy): heard and felt once; the ink blooms from the
  // moment it landed, the certificate rises a beat after it and the seal is pressed a beat later. A beat already due
  // starts now, whole.
  const struck = useRef(false);
  const timers = useRef<number[]>([]);
  const strike = (late = 0) => {
    if (struck.current || !live.current) return;
    struck.current = true;
    haptic('heavy');
    sting.current ??= sound('pr-sting');
    if (vibeOf(getState().settings) === 'cold') narrate('pr', { gap: 0, when: 0.6 });
    const el = root.current;
    if (!el) return;
    el.dataset.struck = '';
    if (reduce) return;
    const landed = performance.now() - late;
    const at = (t: number) => Math.max(t, performance.now());
    const p = parts.current;
    for (const a of p.bloom) startAt(a, at(landed));
    for (const a of p.rise) startAt(a, at(landed + BEAT));
    for (const a of p.seal) startAt(a, at(landed + PRESSED));
    leaveBy(landed + PRESSED + ms.slow);
  };

  // the rest underneath, counting; once it stands under the record, the room is dark, whatever the dim was doing
  const [now, setNow] = useState(() => Date.now());
  const under = restEndsAt != null;
  useEffect(() => {
    if (!restEndsAt) return;
    const t = window.setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [restEndsAt]);
  useEffect(() => { if (under) parts.current.dim?.finish(); }, [under]);

  useEffect(() => {
    live.current = true;
    ambient.pulse('leak');
    const t = timers.current;
    leaveBy(born + clock.resolve);
    // reduced motion: struck at once; otherwise the medal calls it as it lands, or this does at the latest
    if (reduce) t.push(window.setTimeout(() => strike(), 0));
    else void lights.at.then((t0) => { if (live.current) t.push(window.setTimeout(() => strike(), Math.max(0, t0 + clock.latest - performance.now()))); });
    bar.current?.querySelector('button')?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); resolve(); } };
    window.addEventListener('keydown', key);
    return () => {
      live.current = false;
      for (const id of t.splice(0)) clearTimeout(id);
      clearTimeout(leaveTimer.current);
      // gone before its medal landed: its sting goes with it
      if (!struck.current) sting.current?.stop();
      window.removeEventListener('keydown', key);
      // it has gone: the next tap or two must not reach the rest's own button
      if (resolved.current) swallowTaps();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const { set } = pr;
  const left = restEndsAt ? Math.max(0, Math.ceil((restEndsAt - now) / 1000)) : null;
  return (
    <div ref={root} role="alertdialog" aria-modal="true" aria-label={`${w.sentence} ${w.value}. ${w.proof}`} onClick={resolve}
      className="rec" data-still={reduce ? '' : undefined}>
      <div ref={dim} className="rec-dim" aria-hidden="true" />
      <div ref={leak} className="rec-leak" style={{ backgroundImage: `url(${ART}leak-red.webp)` }} aria-hidden="true" />
      <div className="rec-col gutter">
        <div className="rec-body">
          <div className="rec-piece" style={{ '--medal': `${size}px` } as CSSProperties}>
            {/* the ink, behind the medal and the paper: it blooms out of the landing */}
            <span ref={ink} className="rec-ink" style={{ backgroundImage: `url(${ART}ink-3.webp)` }} aria-hidden="true" />
            <div className="rec-stage">
              <Medal kind={w.medal} figure={w.figure} name={w.name} size={size} strike={reduce ? undefined : strikeAt} onSet={placed} onStrike={strike} />
            </div>
            {/* the certificate: bone stock, ink type, printed before it rises. The medal lies over its top edge. */}
            <div ref={doc} className="doc rec-doc" style={{ backgroundImage: `url(${ART}paper-bone.webp)` }}>
              <h2 className="t-display-3 rec-line">{w.sentence}</h2>
              <p className="rec-fig"><SetText weight={set.weight || null} reps={set.reps} /></p>
              <p className="t-label rec-proof"><Runs runs={w.proofRuns} /></p>
            </div>
            {/* the blood seal, pressed into the certificate's corner */}
            <span ref={seal} className="rec-seal" aria-hidden="true"><Medal kind="seal" size={56} /></span>
          </div>
          {/* its line is always there, so the group never moves when the rest arrives a moment after the record */}
          <p ref={rest} className="t-data rec-rest" role="timer" aria-label={left != null ? `Rest, ${left} seconds left` : undefined} aria-hidden={left == null || undefined} data-off={left == null ? '' : undefined}>Rest {mmss(left ?? 0)}</p>
        </div>
        <div ref={bar} className="rec-bar">
          <Button variant="secondary" size="lg" onClick={(e) => { e.stopPropagation(); resolve(); }}>Continue</Button>
        </div>
      </div>
    </div>
  );
}

/** The record's timing from the tap, for the session: when it should mount, when its medal lands, when it resolves. */
export const RECORD_TIMING = { mounted: MOUNTED, lands: LANDS, resolves: RESOLVES } as const;
