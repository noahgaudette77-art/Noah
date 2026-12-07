// REST (DESIGN.md section 8: one ring draining; the room dims with it and comes back up at zero).
// Taste board rows 2, 4 and 5: the clock is about four times larger than anything else and sits low; one word
// above it; one ring with its two adjusters under it; the reps row; one action, in the box Log set had. Nothing here
// waits: every control works from the first frame, and the screen is complete when the cut reveals it.
import { useEffect, useRef, useState } from 'react';
import { ambient } from '../ambient';
import { Icon } from '../components/Icon';
import { Button, Ring } from '../components/ui';
import { say } from '../lib/audio';
import { sound } from '../lib/sound';
import { narrate } from '../lib/vibe';
import { useStore } from '../logic/store';
import { vibeOf } from '../logic/storage';
import { haptic } from '../motion/haptics';
import { Digits } from '../motion/Odometer';
import { afterCut } from '../motion/route';

export interface RestState {
  endsAt: number;
  total: number;
  /** what comes after the rest. `facts` are the target's parts, laid out by the screen ("Set 4 of 4", "35 lb", "8–12 reps"). */
  next: { id: string; name: string; line: string; beat: string; facts?: string[] } | null;
  logged: { exerciseId: string; idx: number; rir: number; label: string };
}

const RIR = [0, 1, 2, 3];
const mmss = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;
/** the last seconds: the ring and the clock burn hotter and a tick marks each one */
const LATE = 3;

/** The ring is at least 240 px and grows with the screen; the clock stays inside 62% of it. */
function useRingSize() {
  const pick = () => Math.max(240, Math.min(288, Math.round((typeof window === 'undefined' ? 360 : window.innerWidth) * 0.7)));
  const [size, setSize] = useState(pick);
  useEffect(() => {
    const on = () => setSize(pick());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return size;
}

export function RestScreen({ rest, onChange, onEnd, onRir, done, locked = false }: {
  rest: RestState; onChange: (r: RestState) => void; onEnd: () => void; onRir: (v: number) => void;
  /** the block this rest closes ("Superset done"): one stamped line above Up next */
  done?: string;
  /** I'm ready takes no tap yet: the rest is still arriving after the tap that logged the set (src/screens/Workout.tsx) */
  locked?: boolean;
}) {
  const cold = useStore((s) => vibeOf(s.settings) === 'cold');
  // the lamp comes back up once: at zero, or when you leave early. The wall's light changes only once the edge of
  // the cut that brought the rest in (or takes it away) has passed (DESIGN.md section 6).
  const restored = useRef(false);
  useEffect(() => {
    const cancel = afterCut(() => {
      if (!cold) say('rest');
      // the room dims with the ring
      ambient.pulse('dim');
    });
    return () => { cancel(); if (!restored.current) afterCut(() => ambient.pulse('restore')); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 200); return () => clearInterval(t); }, []);
  const left = Math.ceil((rest.endsAt - now) / 1000);
  const over = left <= 0;
  const late = left <= LATE;
  const [rir, setRir] = useState(rest.logged.rir);
  const end = useRef(onEnd);
  end.current = onEnd;
  // the last three seconds: one tick each (and the coach counts them, where there is a coach)
  useEffect(() => {
    if (left <= 0 || left > LATE) return;
    sound('rest-tick');
    if (!cold) say(left === 3 ? 'three' : left === 2 ? 'two' : 'one');
  }, [left]); // eslint-disable-line react-hooks/exhaustive-deps
  // zero, once: the bell, the tap, the lamp back up; then the session takes the screen again
  useEffect(() => {
    if (!over) return;
    sound('rest-done');
    haptic('success');
    restored.current = true;
    ambient.pulse('restore');
    if (cold) narrate('rest', { gap: 0, when: 0.15 }); else say('next-exercise');
    const t = setTimeout(() => end.current(), cold ? 1100 : 900);
    return () => clearTimeout(t);
  }, [over]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onEnd();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onEnd]);

  const size = useRingSize();
  const shown = Math.max(0, left);
  const f = Math.max(0, Math.min(1, (rest.endsAt - now) / 1000 / Math.max(1, rest.total)));
  return (
    <div role="dialog" aria-modal="true" aria-label="Rest" className="rest gutter">
      <div className="rest-col">
        {/* what comes next: one quiet row at the top, out of the thumb's way. After a block, its close is stamped above it. */}
        {rest.next ? (
          <div className="rest-next">
            {done && <p className="rest-done"><Icon name="check" size={16} weight="bold" stamp /><span>{done}</span></p>}
            <p className="t-label">Up next</p>
            <p className="t-heading">{rest.next.name}</p>
            <p className="ses-facts t-data text-concrete">{(rest.next.facts ?? [rest.next.line]).map((x) => <span key={x}>{x}</span>)}</p>
          </div>
        ) : <div className="rest-next" aria-hidden="true" />}

        <div className="rest-mid">
          <p className="t-display-3 rest-word">{over ? 'Time' : 'Rest'}</p>
          <div className="rest-dial" data-late={late ? '' : undefined} role="timer" aria-label={`Rest, ${shown} seconds left`}>
            <Ring value={f} size={size} live>
              <Digits text={mmss(shown)} className="t-numeral-1 rest-clock" />
            </Ring>
          </div>
          {/* the two adjusters: one row under the ring, 16 px apart, under the thumb */}
          <div className="rest-steps">
            <button type="button" className="control rest-step t-data" aria-label="15 seconds less" onClick={() => onChange({ ...rest, endsAt: rest.endsAt - 15000 })}>−15</button>
            <button type="button" className="control rest-step t-data" aria-label="15 seconds more" onClick={() => onChange({ ...rest, endsAt: rest.endsAt + 15000, total: rest.total + 15 })}>+15</button>
          </div>
        </div>

        <div className="rest-rir">
          <div className="rest-rir-head">
            <p className="t-label">Reps left in the tank</p>
            <p className="t-data-s text-dim">{rest.logged.label}</p>
          </div>
          <div className="rest-rir-row" role="radiogroup" aria-label="Reps in reserve">
            {RIR.map((r) => (
              <button key={r} type="button" role="radio" aria-checked={rir === r} className="t-data" onClick={() => { setRir(r); onRir(r); }}>
                {r === 3 ? '3+' : r}
              </button>
            ))}
          </div>
        </div>

        {/* the one action, full width, in the box Log set had. It takes no tap until the rest has arrived and settled. */}
        <div className="ses-bar">
          <Button variant="primary" size="lg" aria-disabled={locked || undefined} data-slot={locked ? 'locked' : 'open'} onClick={() => { if (!locked) onEnd(); }}>I’m ready</Button>
        </div>
      </div>
    </div>
  );
}
