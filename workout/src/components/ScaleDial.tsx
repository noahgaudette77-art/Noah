// THE SCALE DIAL (DESIGN.md sections 4 and 6): the input of the weigh-in sheet.
//
// A bathroom scale read through its window: a numbered disc turns under a fixed amber needle. Drag the disc and
// it follows the finger 1:1; let go and it carries the finger's speed, then settles on a detent (spring.sheet).
// Every detent is felt (`haptic('tick')`). The numerals ride the disc below the tick band, so the needle never
// crosses one. `mark` puts a notch on the outside of the rim (the 7-day average).
//
//   <ScaleDial value={224.6} onChange={setWeight} step={0.2} min={120} max={350} unit="lb" label="Body weight" mark={avg} />
//
// It is a slider to assistive tech: arrow keys move one detent, Page Up and Page Down one whole unit.
// Only the disc's rotation moves. Reduced motion: it turns with the finger and lands without a spring.
// Layout lives in src/screens/progress.css (.sd).
import { animate, useMotionValue, useReducedMotion } from 'framer-motion';
import { type KeyboardEvent, type PointerEvent as RPointerEvent, useEffect, useRef, useState } from 'react';
import { haptic } from '../motion/haptics';
import { createVelocity, rubberBand } from '../motion/physics';
import { spring } from '../motion/tokens';
import '../screens/progress.css';

export interface ScaleDialProps {
  value: number;
  onChange: (v: number) => void;
  /** one detent: 0.2 lb, 0.25 in */
  step: number;
  min: number;
  max: number;
  unit: string;
  /** what the control is called: "Body weight" */
  label: string;
  /** a reference on the rim, in the same unit (the 7-day average) */
  mark?: number | null;
  /** how the value is read out */
  decimals?: number;
}

/** px of arc under the needle for one whole unit, and the disc's radius (mirrors --r in progress.css) */
const PX = 44, R = 460;
const DEG = (PX / R) * (180 / Math.PI);
/** whole units drawn either side of the needle; the window shows about four */
const SPAN = 7;
/** how far a flick carries: the release speed over this many seconds, eight units at most */
const CARRY = 0.18, CARRY_MAX = 8;

export function ScaleDial({ value, onChange, step, min, max, unit, label, mark, decimals = 1 }: ScaleDialProps) {
  const reduce = !!useReducedMotion();
  const per = Math.round(1 / step);
  const snap = (v: number) => +Math.max(min, Math.min(max, Math.round(v / step) * step)).toFixed(2);
  // angles are measured from a fixed origin, so the ticks never move on the disc: only which of them exist changes
  const [origin] = useState(() => Math.round(value));
  const [center, setCenter] = useState(() => Math.round(value));
  const pos = useMotionValue(value);
  const disc = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const run = useRef<{ stop: () => void } | null>(null);
  const out = useRef(value);
  const at = useRef(center);
  const change = useRef(onChange);
  change.current = onChange;
  const drag = useRef<{ id: number; x: number; from: number } | null>(null);
  /** true while the finger (or the carry after it) is turning the disc: only then do detents go up to the owner */
  const mine = useRef(false);
  const [speed] = useState(() => createVelocity());
  const turn = (v: number) => `rotate(${(-(v - origin) * DEG).toFixed(3)}deg)`;

  // the disc follows the value; each detent it passes is handed up and felt
  useEffect(() => pos.on('change', (v) => {
    if (disc.current) disc.current.style.transform = turn(v);
    const c = Math.round(v);
    if (Math.abs(c - at.current) >= 2) { at.current = c; setCenter(c); }
    if (!mine.current) return;
    const s = snap(v);
    if (s !== out.current) { out.current = s; haptic('tick'); change.current(s); }
  }), []); // eslint-disable-line react-hooks/exhaustive-deps

  // a value set from outside (the minus and plus keys, the keyboard): the disc turns to it
  useEffect(() => {
    if (value === out.current || drag.current) return;
    out.current = value;
    mine.current = false;
    run.current?.stop();
    if (reduce) pos.set(value); else run.current = animate(pos, value, spring.sheet);
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => run.current?.stop(), []);

  const down = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.button > 0 || drag.current) return;
    run.current?.stop();
    mine.current = true;
    drag.current = { id: e.pointerId, x: e.clientX, from: pos.get() };
    speed.reset(); speed.add(e.clientX, e.timeStamp);
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
    root.current?.setAttribute('data-drag', '');
  };
  const move = (e: RPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    speed.add(e.clientX, e.timeStamp);
    // the tape goes with the finger: pull it left and the higher numbers come under the needle
    const raw = d.from - (e.clientX - d.x) / PX;
    pos.set(raw < min ? min - rubberBand((min - raw) * PX, 160) / PX : raw > max ? max + rubberBand((raw - max) * PX, 160) / PX : raw);
  };
  const up = (e: RPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    root.current?.removeAttribute('data-drag');
    const v = e.type === 'pointercancel' ? 0 : -speed.get(e.timeStamp) / PX;
    const to = snap(pos.get() + Math.max(-CARRY_MAX, Math.min(CARRY_MAX, v * CARRY)));
    if (reduce) pos.set(to); else run.current = animate(pos, to, { ...spring.sheet, velocity: v });
  };
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const by = e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -step : e.key === 'ArrowRight' || e.key === 'ArrowUp' ? step : e.key === 'PageDown' ? -1 : e.key === 'PageUp' ? 1 : 0;
    if (!by) return;
    e.preventDefault();
    const to = snap(value + by);
    if (to !== value) { haptic('tick'); onChange(to); }
  };

  const marks = [];
  for (let u = center - SPAN; u <= center + SPAN; u++) {
    if (u < Math.floor(min) || u > Math.ceil(max)) continue;
    for (let k = 0; k < per; k++) {
      const v = u + k * step;
      if (v < min - 1e-6 || v > max + 1e-6) continue;
      marks.push(<i key={`${u}:${k}`} className={`sd-tick${k === 0 ? ' is-unit' : per % 2 === 0 && k === per / 2 ? ' is-half' : ''}`} style={{ transform: `rotate(${((v - origin) * DEG).toFixed(3)}deg)` }} />);
    }
    marks.push(<span key={`n${u}`} className="sd-num t-data" style={{ transform: `rotate(${((u - origin) * DEG).toFixed(3)}deg)` }}>{u}</span>);
  }

  return (
    <div ref={root} className="sd" role="slider" tabIndex={0} data-no-drag="" data-quiet=""
      aria-label={label} aria-valuemin={min} aria-valuemax={max} aria-valuenow={value} aria-valuetext={`${value.toFixed(decimals)} ${unit}`} aria-orientation="horizontal"
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key}>
      <div className="sd-window" aria-hidden="true">
        <span className="sd-rim" />
        <div ref={disc} className="sd-disc" style={{ transform: turn(pos.get()) }}>
          {marks}
          {mark != null && Math.abs(mark - center) <= SPAN + 1 && <i className="sd-mark" style={{ transform: `rotate(${((mark - origin) * DEG).toFixed(3)}deg)` }} />}
        </div>
      </div>
      <span className="sd-needle" aria-hidden="true" />
    </div>
  );
}
