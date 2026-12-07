// THE RECORD (DESIGN.md section 8: a medal struck in the light on a bone certificate, with an ink bloom behind it).
// Taste board rows 7, 8 and 10: one object, one sentence, the figure, the proof. No trophy, no confetti, no cheer.
//
// The session mounts the record `fast` after the tap that logged the set (the chip has stamped by then). From that
// mount (layout and timing in src/screens/moments.css):
//   0        the room dims (fast): soot comes down over the session, and red light starts to fall in from above.
//            Nothing of the record shows through it but Continue, which stands in the Log set slot at once. Once the
//            rest stands under the record (it arrives with it, or a frame after), the lights go out at once: a dim
//            would show the rest through it before its time.
//   fast     dark: the bone certificate lies under the lamp, the rest's clock under it, and the medal is struck onto
//            the certificate's top edge, setting down from 1.06 and 7 px up on spring.heavy
//   3 fast   it lands (640 ms from the tap): one sting, one heavy tap, one specular pass; the ink blooms out behind
//            the medal and the paper
//   +1 beat  the sentence, the set and the proof are printed on the certificate (40 ms apart)
//   +2 beats the seal is pressed into its corner (spring.stamp)
//   hold     left alone, the record resolves at 2.2 s from the tap
// The rest it covers is already counting, and its clock shows under the certificate. Continue sits in the slot Log set
// has from the first frame, and a tap anywhere does the same. The record has no exit of its own: the session closes it
// through its own cut, so the blade wipes it into the rest (Workout.tsx: onDone={() => cutTo(() => setPr(null))}, with
// the record rendered plainly, not under AnimatePresence). When it goes, taps are swallowed for a moment, so a tap meant
// for Continue never lands on I'm ready in the same slot. Reduced motion: everything at rest from the first frame.
import { type CSSProperties, useEffect, useRef, useState } from 'react';
import { ambient } from '../ambient';
import { Medal, STRIKE_LANDS, preloadMedal, springFrames } from '../components/Medal';
import { Button } from '../components/ui';
import type { PR } from '../logic/motivation';
import { vibeOf } from '../logic/storage';
import { getState } from '../logic/store';
import { sound } from '../lib/sound';
import { recordWords } from '../lib/summaryCard';
import { narrate } from '../lib/vibe';
import { haptic } from '../motion/haptics';
import { BEAT_STEP, ms, reducedMotion, spring } from '../motion/tokens';
import '../screens/moments.css';

const ART = `${import.meta.env.BASE_URL}assets/iron/`;
/** the record is mounted this long after the tap (the session's side of the timing) */
const MOUNTED = ms.fast;
/** the room dims for this long; then the medal is struck */
const DIM = ms.fast;
/** the medal lands: 640 ms from the tap */
const LANDS = DIM + STRIKE_LANDS;
/** a medal whose still never arrives does not hold the record up: the strike is called this late at the latest */
const LATEST = LANDS + ms.settle;
/** left alone, the record resolves into the rest at 2.2 s from the tap (taste board: the record's staging) */
const STAY = 2200 - MOUNTED;
/** after it has gone, taps are swallowed this long (about a quarter of a second) */
const SHIELD = ms.base;
/** the seal hitting paper: spring.stamp, sampled once (one overshoot under 4%) */
const PRESS = springFrames(spring.stamp, (x) => ({ transform: `rotate(${(-9 - 8 * x).toFixed(2)}deg) scale(${(1 + 0.24 * x).toFixed(4)})` }));

// The stills are fetched while a session is quiet, so a record never waits for its medal. The session asks for them
// when it opens; an app launch has no use for them.
let warmed = false;
export function warmMedals() {
  if (warmed || typeof window === 'undefined') return;
  warmed = true;
  const idle = (window as Window & { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
  const warm = () => {
    if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
    const size = medalSize();
    void preloadMedal('brass', size); void preloadMedal('iron', size); void preloadMedal('seal', 56);
  };
  window.setTimeout(() => (idle ? idle(warm, { timeout: 4000 }) : warm()), 1500);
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
  const seal = useRef<HTMLSpanElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  // resolved once, however it goes (Continue, a tap anywhere, Escape, or time)
  const resolved = useRef(false);
  const resolve = () => {
    if (resolved.current) return;
    resolved.current = true;
    done.current();
  };

  // the strike: the medal has landed. Heard and felt once, then the certificate is printed and sealed, a beat apart.
  const struck = useRef(false);
  const timers = useRef<number[]>([]);
  const strike = () => {
    if (struck.current) return;
    struck.current = true;
    haptic('heavy');
    sound('pr-sting');
    if (vibeOf(getState().settings) === 'cold') narrate('pr', { gap: 0, when: 0.6 });
    const el = root.current;
    if (!el) return;
    el.dataset.struck = '';
    if (reduce) return;
    timers.current.push(window.setTimeout(() => {
      const s = seal.current;
      if (!s) return;
      s.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms.instant, easing: 'linear', fill: 'both' });
      s.animate(PRESS.frames, { duration: PRESS.duration, easing: 'linear', fill: 'both' });
    }, 2 * BEAT_STEP * 1000));
  };

  // the rest underneath, counting
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!restEndsAt) return;
    const t = window.setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [restEndsAt]);

  useEffect(() => {
    ambient.pulse('leak');
    const t = timers.current;
    // reduced motion: struck at once; otherwise the medal calls it as it lands, or this does at the latest
    t.push(window.setTimeout(strike, reduce ? 0 : LATEST));
    t.push(window.setTimeout(resolve, STAY));
    bar.current?.querySelector('button')?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); resolve(); } };
    window.addEventListener('keydown', key);
    return () => {
      for (const id of t.splice(0)) clearTimeout(id);
      window.removeEventListener('keydown', key);
      // it has gone: the next tap or two must not reach the rest's own button
      if (resolved.current) swallowTaps();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const { set } = pr;
  const left = restEndsAt ? Math.max(0, Math.ceil((restEndsAt - now) / 1000)) : null;
  return (
    <div ref={root} role="alertdialog" aria-modal="true" aria-label={`${w.sentence} ${w.value}. ${w.proof}`} onClick={resolve}
      className="rec" data-still={reduce ? '' : undefined} data-under={restEndsAt != null ? '' : undefined}>
      <div className="rec-dim" aria-hidden="true" />
      <div className="rec-leak" style={{ backgroundImage: `url(${ART}leak-red.webp)` }} aria-hidden="true" />
      <div className="rec-col gutter">
        <div className="rec-body">
          <div className="rec-piece" style={{ '--medal': `${size}px` } as CSSProperties}>
            {/* the ink, behind the medal and the paper: it blooms out of the strike */}
            <span className="rec-ink" style={{ backgroundImage: `url(${ART}ink-3.webp)` }} aria-hidden="true" />
            <div className="rec-stage">
              <Medal kind={w.medal} figure={w.figure} name={w.name} size={size} strike={DIM} onStrike={strike} sweep />
            </div>
            {/* the certificate: bone stock, ink type, the blood seal. The medal lies over its top edge. */}
            <div className="doc rec-doc" style={{ backgroundImage: `url(${ART}paper-bone.webp)` }}>
              <h2 className="t-display-3 rec-line">{w.sentence}</h2>
              <p className="rec-fig" aria-label={w.value}>
                {set.weight
                  ? <><span className="t-numeral-3">{w.figure}</span><span className="rec-unit">lb</span><span className="rec-x" aria-hidden="true">×</span><span className="t-numeral-3">{set.reps}</span></>
                  : <><span className="t-numeral-3">{set.reps}</span><span className="rec-unit">reps</span></>}
              </p>
              <p className="t-data-s rec-proof">{w.proof}</p>
              <span ref={seal} className="rec-seal" aria-hidden="true"><Medal kind="seal" size={56} /></span>
            </div>
          </div>
          {/* its line is always there, so the group never moves when the rest arrives a moment after the record */}
          <p className="t-data rec-rest" role="timer" aria-label={left != null ? `Rest, ${left} seconds left` : undefined} aria-hidden={left == null || undefined} data-off={left == null ? '' : undefined}>Rest {mmss(left ?? 0)}</p>
        </div>
        <div ref={bar} className="rec-bar">
          <Button variant="secondary" size="lg" onClick={(e) => { e.stopPropagation(); resolve(); }}>Continue</Button>
        </div>
      </div>
    </div>
  );
}

/** The record's timing from the tap, for the session: when it should mount, when its medal lands, when it resolves. */
export const RECORD_TIMING = { mounted: MOUNTED, lands: MOUNTED + LANDS, resolves: MOUNTED + STAY } as const;
