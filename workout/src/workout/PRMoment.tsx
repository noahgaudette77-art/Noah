// THE RECORD (DESIGN.md section 8: a medal struck in the light, with an ink bloom behind it).
// Taste board rows 7, 8 and 10: one object, one sentence, the figure, the proof. No trophy, no confetti, no cheer.
//
// Beats, from the first frame (layout and timing in src/screens/moments.css):
//   1  the room dims (fast, cut) and red leaks in at the edge of the wall
//   2  the medal lands in the upper half (slow, weight), turning once; ink blooms behind it; one heavy tap, one sting
//   3  a hold, with one specular pass across the face
//   4  the sentence, the set, the proof, a beat apart
// It is at rest inside 2.2 s. Continue sits in the slot Log set has from the first frame and a tap anywhere does
// the same; left alone it steps aside by itself. The rest clock is already running underneath: nothing here waits.
import { motion, useReducedMotion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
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
/** the specular pass: once the landing is over */
const SWEEP = ms.fast + ms.slow + ms.fast;
/** left alone, the record steps aside: the time to rest, then time to read three lines */
const STAY = 2200 + 3000;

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

/** The medal's box: the object is about 68% of the width, and never more than the upper half can hold. */
function useMedalSize() {
  const pick = () => (typeof window === 'undefined' ? 300 : Math.round(Math.min(Math.min(window.innerWidth, 480) * 0.84, window.innerHeight * 0.44)));
  const [size, setSize] = useState(pick);
  useEffect(() => {
    const on = () => setSize(pick());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return size;
}

export function PRMoment({ pr, onDone }: { pr: PR; onDone: () => void }) {
  const reduce = useReducedMotion();
  const done = useRef(onDone);
  done.current = onDone;
  const size = useMedalSize();
  // the words are fixed when the record lands: logging on underneath must not rewrite them
  const [w] = useState(() => recordWords(pr, getState().sessions));
  const bar = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const cold = vibeOf(getState().settings) === 'cold';
    ambient.pulse('leak');
    const strike = window.setTimeout(() => {
      haptic('heavy');
      sound('pr-sting');
      if (cold) narrate('pr', { gap: 0, when: 0.6 });
    }, reduce ? 0 : STRIKE);
    const leave = window.setTimeout(() => done.current(), STAY);
    bar.current?.querySelector('button')?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); done.current(); } };
    window.addEventListener('keydown', key);
    return () => { clearTimeout(strike); clearTimeout(leave); window.removeEventListener('keydown', key); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const { set } = pr;
  return (
    <motion.div role="alertdialog" aria-modal="true" aria-label={`${w.sentence} ${w.value}. Previous ${w.previous}.`} onClick={() => done.current()}
      className="rec" initial={{ opacity: reduce ? 1 : 0 }} animate={{ opacity: 1, transition: tween('fast', 'cut') }} exit={{ opacity: 0, transition: tween('fast', 'lift') }}>
      <div className="rec-leak" style={{ backgroundImage: `url(${ART}leak-red.webp)` }} aria-hidden="true" />
      <div className="rec-col gutter">
        <div className="rec-top">
          <div className="rec-stage">
            <span className="rec-ink" style={{ backgroundImage: `url(${ART}ink-3.webp)` }} aria-hidden="true" />
            <div className="rec-medal"><Medal kind={w.medal} figure={w.figure} size={size} spin delay={LAND} sweep sweepDelay={SWEEP} /></div>
          </div>
        </div>
        <div className="rec-text">
          <h2 className="t-display-3 rec-line">{w.sentence}</h2>
          <p className="rec-fig" aria-label={w.value}>
            {set.weight
              ? <><span className="t-numeral-2">{w.figure}</span><span className="rec-unit">lb</span><span className="rec-x" aria-hidden="true">×</span><span className="t-numeral-2">{set.reps}</span></>
              : <><span className="t-numeral-2">{set.reps}</span><span className="rec-unit">reps</span></>}
          </p>
          <p className="t-data rec-prev"><span>Previous {w.previous}.</span>{w.estimate && <> <span>{w.estimate}</span></>}</p>
        </div>
        <div ref={bar} className="rec-bar">
          <Button variant="quiet" size="lg" onClick={(e) => { e.stopPropagation(); done.current(); }}>Continue</Button>
        </div>
      </div>
    </motion.div>
  );
}
