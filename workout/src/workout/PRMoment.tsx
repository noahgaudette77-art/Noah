// THE RECORD (DESIGN.md section 8: a medal struck in the light on a bone certificate, with an ink bloom behind it).
// Taste board rows 7, 8 and 10: one object, one sentence, the figure, the proof. No trophy, no confetti, no cheer.
//
// Beats, from the first frame (layout and timing in src/screens/moments.css):
//   1  the room dims (fast) and red light falls in from above
//   2  the medal lands in the upper half (slow, weight), turning once; ink blooms behind its lower half; one heavy
//      tap and one sting as it sets down
//   3  as it sets down (640 ms) the certificate rises with the sentence; the figure and the proof follow a beat apart
//      and the seal is pressed: all at rest by 1.2 s. One specular pass once the turn has settled.
// Under the certificate the rest clock is already counting: the rest started when the set was logged and nothing
// here waits. Continue sits in the slot Log set has from the first frame and a tap anywhere does the same; left
// alone, the record resolves into the rest at 2.2 s. When it goes, taps are swallowed for a moment, so a tap meant
// for Continue never lands on I'm ready in the same slot. Reduced motion: everything is at rest from the first frame.
import { motion, useReducedMotion } from 'framer-motion';
import { type CSSProperties, useEffect, useRef, useState } from 'react';
import { ambient } from '../ambient';
import { Medal, preloadMedal } from '../components/Medal';
import { Button } from '../components/ui';
import type { PR } from '../logic/motivation';
import { vibeOf } from '../logic/storage';
import { getState } from '../logic/store';
import { sound } from '../lib/sound';
import { recordWords } from '../lib/summaryCard';
import { narrate } from '../lib/vibe';
import { haptic } from '../motion/haptics';
import { ms, tween } from '../motion/tokens';
import '../screens/moments.css';

const ART = `${import.meta.env.BASE_URL}assets/iron/`;
/** when the medal lands: beat 2 opens at `fast` */
const LAND = ms.fast;
/** the strike is felt and heard as the medal sets down, not as it appears */
const STRIKE = LAND + ms.instant;
/** the specular pass: once the turn has settled face on */
const SWEEP = LAND + ms.cinematic;
/** left alone, the record resolves into the rest (taste board: about 2.2 s, with rest already counting) */
const STAY = 2200;
/** after it has gone, taps are swallowed this long (about a quarter of a second) */
const SHIELD = ms.base;

// The turntables are fetched while a session is quiet, so a record never waits for its medal. The session page
// asks for them when a session opens: they are 770 KB, and an app launch has no use for them.
let warmed = false;
export function warmMedals() {
  if (warmed || typeof window === 'undefined') return;
  warmed = true;
  const idle = (window as Window & { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
  const warm = () => {
    if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
    void preloadMedal('brass'); void preloadMedal('iron');
  };
  window.setTimeout(() => (idle ? idle(warm, { timeout: 4000 }) : warm()), 1500);
}

/** The medal's box: three quarters of the width, and never more than the upper part of the screen can hold. */
function useMedalSize() {
  const pick = () => (typeof window === 'undefined' ? 292 : Math.round(Math.min(Math.min(window.innerWidth, 480) * 0.75, window.innerHeight * 0.42)));
  const [size, setSize] = useState(pick);
  useEffect(() => {
    const on = () => setSize(pick());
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
  const reduce = useReducedMotion();
  const done = useRef(onDone);
  done.current = onDone;
  const size = useMedalSize();
  // the words are fixed when the record lands: logging on underneath must not rewrite them
  const [w] = useState(() => recordWords(pr, getState().sessions));
  const bar = useRef<HTMLDivElement>(null);
  // resolved once, however it goes (Continue, a tap anywhere, Escape, or time)
  const resolved = useRef(false);
  const resolve = () => {
    if (resolved.current) return;
    resolved.current = true;
    done.current();
  };

  // the rest underneath, counting
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!restEndsAt) return;
    const t = window.setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [restEndsAt]);

  useEffect(() => {
    const cold = vibeOf(getState().settings) === 'cold';
    ambient.pulse('leak');
    const strike = window.setTimeout(() => {
      haptic('heavy');
      sound('pr-sting');
      if (cold) narrate('pr', { gap: 0, when: 0.6 });
    }, reduce ? 0 : STRIKE);
    const leave = window.setTimeout(resolve, STAY);
    bar.current?.querySelector('button')?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); resolve(); } };
    window.addEventListener('keydown', key);
    return () => {
      clearTimeout(strike); clearTimeout(leave); window.removeEventListener('keydown', key);
      // it has gone (its exit has played): the next tap or two must not reach the rest's own button
      if (resolved.current) swallowTaps();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const { set } = pr;
  const left = restEndsAt ? Math.max(0, Math.ceil((restEndsAt - now) / 1000)) : null;
  return (
    <motion.div role="alertdialog" aria-modal="true" aria-label={`${w.sentence} ${w.value}. ${w.proof}`} onClick={resolve}
      className="rec" initial={{ opacity: reduce ? 1 : 0 }} animate={{ opacity: 1, transition: tween('fast', 'weight') }} exit={{ opacity: 0, transition: tween('fast', 'lift') }}>
      <div className="rec-leak" style={{ backgroundImage: `url(${ART}leak-red.webp)` }} aria-hidden="true" />
      <div className="rec-col gutter">
        <div className="rec-body">
          <div className="rec-stage" style={{ '--medal': `${size}px` } as CSSProperties}>
            <span className="rec-ink" style={{ backgroundImage: `url(${ART}ink-3.webp)` }} aria-hidden="true" />
            <div className="rec-medal"><Medal kind={w.medal} figure={w.figure} size={size} spin delay={LAND} sweep sweepDelay={SWEEP} /></div>
          </div>
          {/* the certificate: bone stock, ink type, the blood seal */}
          <div className="doc rec-doc" style={{ backgroundImage: `url(${ART}paper-bone.webp)` }}>
            <h2 className="t-display-3 rec-line">{w.sentence}</h2>
            <p className="rec-fig" aria-label={w.value}>
              {set.weight
                ? <><span className="t-numeral-3">{w.figure}</span><span className="rec-unit">lb</span><span className="rec-x" aria-hidden="true">×</span><span className="t-numeral-3">{set.reps}</span></>
                : <><span className="t-numeral-3">{set.reps}</span><span className="rec-unit">reps</span></>}
            </p>
            <p className="t-data-s rec-proof">{w.proof}</p>
            <span className="rec-seal" aria-hidden="true"><Medal kind="seal" size={56} /></span>
          </div>
          {/* its line is always there, so the group never moves when the rest arrives a moment after the record */}
          <p className="t-data rec-rest" role="timer" aria-label={left != null ? `Rest, ${left} seconds left` : undefined} aria-hidden={left == null || undefined} data-off={left == null ? '' : undefined}>Rest {mmss(left ?? 0)}</p>
        </div>
        <div ref={bar} className="rec-bar">
          <Button variant="secondary" size="lg" onClick={(e) => { e.stopPropagation(); resolve(); }}>Continue</Button>
        </div>
      </div>
    </motion.div>
  );
}
