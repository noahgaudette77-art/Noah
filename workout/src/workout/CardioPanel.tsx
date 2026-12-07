// The cardio block, in the session's own language: the machine card where the form frame sits, one clock in one
// ring, the quiet way out, and one action in the slot Log set has. The timer and its marks are unchanged.
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button, Ring } from '../components/ui';
import type { CardioBlock, SessionLog } from '../data/types';
import { toggleCardio } from '../logic/session';
import { sound } from '../lib/sound';
import { haptic } from '../motion/haptics';
import { Digits } from '../motion/Odometer';

const mmss = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;

/** `label` is what you are doing now; `note` is its place in the plan ("1 of 10", "3.0 mph"). */
function segmentsFor(c: CardioBlock) {
  if (c.intervals) {
    const segs = [{ label: 'Warm up', note: '', sec: 180, hard: false }];
    for (let i = 0; i < c.intervals.rounds; i++) {
      segs.push({ label: 'Hard', note: `${i + 1} of ${c.intervals.rounds}`, sec: c.intervals.hard, hard: true });
      segs.push({ label: 'Easy', note: `${i + 1} of ${c.intervals.rounds}`, sec: c.intervals.easy, hard: false });
    }
    segs.push({ label: 'Cool down', note: '', sec: 120, hard: false });
    return segs;
  }
  // one steady stretch: the machine card already says how; the block has no parts to name
  return [{ label: '', note: '', sec: c.minutes * 60, hard: false }];
}

function useRingSize() {
  const pick = () => Math.max(220, Math.min(288, Math.round((typeof window === 'undefined' ? 360 : window.innerWidth) * 0.68)));
  const [size, setSize] = useState(pick);
  useEffect(() => {
    const on = () => setSize(pick());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return size;
}

export function CardioPanel({ c, session, head, clock, last = true, onAdvance, exit, locked = false }: {
  c: CardioBlock; session: SessionLog;
  /** the header's text slot (src/screens/Workout.tsx): the block names itself there */
  head?: HTMLElement | null; clock?: ReactNode;
  /** this is the session's last block */
  last?: boolean; onAdvance?: () => void;
  /** the session's quiet way out (Finish workout), in its own row above the bar */
  exit?: ReactNode;
  /** the bar takes no tap yet: the block is still arriving after the tap that brought it (src/screens/Workout.tsx) */
  locked?: boolean;
}) {
  const segs = useMemo(() => segmentsFor(c), [c]);
  const total = segs.reduce((a, s) => a + s.sec, 0);
  const [timer, setClock] = useState<{ base: number; since: number | null }>({ base: 0, since: null });
  const [now, setNow] = useState(Date.now());
  useEffect(() => { if (timer.since === null) return; const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t); }, [timer.since]);
  const elapsed = Math.min(total, timer.base + (timer.since ? (now - timer.since) / 1000 : 0));
  let acc = 0, seg = segs[segs.length - 1], segLeft = 0, segIdx = segs.length - 1;
  for (let i = 0; i < segs.length; i++) { if (elapsed < acc + segs[i].sec) { seg = segs[i]; segLeft = acc + segs[i].sec - elapsed; segIdx = i; break; } acc += segs[i].sec; }
  const [lastIdx, setLastIdx] = useState(segIdx);
  useEffect(() => {
    if (segIdx !== lastIdx) { setLastIdx(segIdx); if (timer.since) { sound('rest-done'); haptic(seg.hard ? [200, 80, 200] : 150); } }
  }, [segIdx]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (elapsed >= total && timer.since) { setClock({ base: total, since: null }); if (!session.cardioDone.includes(c.id)) toggleCardio(c.id); } }, [elapsed >= total]); // eslint-disable-line react-hooks/exhaustive-deps
  const running = timer.since !== null;
  const done = session.cardioDone.includes(c.id);
  const size = useRingSize();
  const leftNow = c.intervals ? segLeft : total - elapsed;
  const slot = { 'aria-disabled': locked || undefined, 'data-slot': locked ? 'locked' : 'open' };
  return (
    <>
      {head && createPortal(
        <>
          <h1 className="t-heading">{c.name}</h1>
          <p className="ses-meta"><span className="t-data">{done ? 'Done' : `${c.minutes} min`}</span>{clock}</p>
        </>, head)}

      {/* the machine card: where the form frame sits on a lift */}
      <div className="ses-stage">
        <div className="plate cardio-card" role="group" aria-label={`${c.name}: machine card`}>
          <p className="t-label">{c.demo === 'bike' ? 'Upright bike' : 'Treadmill'}</p>
          <ol className="t-body-2">{c.details.map((d, i) => <li key={d}><span className="t-data-s">{i + 1}</span><span>{d}</span></li>)}</ol>
        </div>
      </div>

      <div className="cardio-mid">
        {seg.label && <p className={`t-display-3 cardio-seg ${seg.hard ? 'text-amber' : ''}`} aria-live="polite">{seg.label}</p>}
        <p className="ses-facts t-data mt-1 justify-center text-concrete">
          {seg.note && <span>{seg.note}</span>}
          <span>{mmss(elapsed)} of {mmss(total)}</span>
        </p>
        <div className="mt-3" role="timer" aria-label={`${seg.label || c.name}${seg.note ? `, ${seg.note}` : ''}, ${Math.ceil(segLeft)} seconds left`}>
          <Ring value={c.intervals ? segLeft / seg.sec : 1 - elapsed / total} size={size} live={running}>
            <Digits text={mmss(leftNow)} className="t-numeral-1 cardio-clock" />
          </Ring>
        </div>
        {/* always laid out, so the ring does not move when it appears */}
        <button type="button" className="cardio-reset" onClick={() => setClock({ base: 0, since: null })}
          style={elapsed > 0 && !running ? undefined : { visibility: 'hidden' }}>Reset timer</button>
      </div>

      {/* the way out, in its own row; when the bar itself is it (done, on the last block) the row keeps its place, empty */}
      {exit && <div className="ses-exit" data-away={done && !running && onAdvance && last ? '' : undefined}>{exit}</div>}

      {/* one action. Running, the ring is the lit thing and the bar goes quiet; done, the bar moves you on. Like every
          bottom slot it takes no tap until the block has arrived and settled. */}
      <div className="ses-bar">
        <Button variant="secondary" size="lg" className="ses-bar-side" icon={done ? 'check' : undefined} {...slot} onClick={() => { if (!locked) toggleCardio(c.id); }} aria-pressed={done}>{done ? 'Done' : 'Mark done'}</Button>
        {done && !running && onAdvance
          ? <Button variant="primary" size="lg" breathe {...slot} onClick={() => { if (!locked) onAdvance(); }}>{last ? 'Finish session' : 'Next'}</Button>
          : <Button variant={running ? 'secondary' : 'primary'} size="lg" icon={running ? 'pause' : 'play'} breathe={!running} {...slot}
              onClick={() => { if (!locked) setClock(running ? { base: elapsed, since: null } : { base: elapsed, since: Date.now() }); }}>
              {running ? 'Pause' : elapsed > 0 ? 'Resume' : 'Start timer'}
            </Button>}
      </div>
    </>
  );
}
