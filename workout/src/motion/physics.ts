// PHYSICS: what a finger does to a sheet or a page (DESIGN.md section 6: "Sheets and swipes follow the finger,
// rubber-band at their limits and settle with a spring that inherits the release velocity").
//
// The first half of this file is plain arithmetic with no DOM in it (tests/physics.test.ts):
//   rubberBand      resistance past a limit: the further you pull, the less it gives
//   createVelocity  the finger's speed at release, from the last 100 ms of samples
//   axisLock        which way a gesture is going, decided once after 8 px
//   shouldDismiss   a sheet let go: does it leave or come back
//   swipeStep       a page let go: previous, next, or stay
//
// The second half is the one gesture built on it outside the sheet: useSwipeStep (the day swipe on Today).
// Springs come from src/motion/tokens.ts (spring.sheet); nothing here has a duration of its own.
import { animate, useMotionValue, useTransform, type MotionValue } from 'framer-motion';
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { duration, ease, reducedMotion, spring } from './tokens';

/** How stiff the band is. 0.55 is the constant iOS scroll views use. */
export const RUBBER = 0.55;

/**
 * Rubber-banding: `x` px of pull past a limit moves the thing `d * c * x / (d + c * x)` px, where `d` is the
 * size of the thing being pulled. It starts at `c` px per px and never travels further than `d`. Odd in `x`.
 */
export function rubberBand(x: number, d: number, c = RUBBER): number {
  if (!(d > 0) || !Number.isFinite(x)) return 0;
  const a = Math.abs(x);
  return (Math.sign(x) * (d * c * a)) / (d + c * a);
}

/** 1:1 between `min` and `max`; whatever lies past either limit is rubber-banded against `d`. */
export function rubberClamp(x: number, min: number, max: number, d: number, c = RUBBER): number {
  if (x < min) return min + rubberBand(x - min, d, c);
  if (x > max) return max + rubberBand(x - max, d, c);
  return x;
}

/** The slop before a gesture picks an axis, in px. */
export const AXIS_SLOP = 8;
/** `null` until the finger has moved `slop` px; then the axis it moved along most, for the rest of the gesture. */
export function axisLock(dx: number, dy: number, slop = AXIS_SLOP): 'x' | 'y' | null {
  const ax = Math.abs(dx), ay = Math.abs(dy);
  if (ax < slop && ay < slop) return null;
  return ax > ay ? 'x' : 'y';
}

export interface Velocity {
  /** record a position (px) at a time (ms) */
  add(pos: number, t: number): void;
  /** px per second over the last `windowMs`; 0 if the finger had stopped before `now` */
  get(now?: number): number;
  reset(): void;
}
/**
 * The finger's speed at release. Only the last `windowMs` of movement counts, and a finger that paused for more
 * than `restMs` before lifting has no speed at all: a drag that ends in a hold is not a flick.
 */
export function createVelocity(windowMs = 100, restMs = 80): Velocity {
  let pts: [pos: number, t: number][] = [];
  return {
    add(pos, t) {
      pts.push([pos, t]);
      while (pts.length > 2 && t - pts[0][1] > windowMs) pts.shift();
    },
    get(now) {
      if (pts.length < 2) return 0;
      const last = pts[pts.length - 1];
      if (now != null && now - last[1] > restMs) return 0;
      const first = pts.find((p) => last[1] - p[1] <= windowMs) ?? pts[0];
      const dt = last[1] - first[1];
      return dt > 0 ? ((last[0] - first[0]) / dt) * 1000 : 0;
    },
    reset() { pts = []; },
  };
}

/** A sheet leaves when it is let go past this share of its own height... */
export const DISMISS_FRACTION = 0.35;
/** ...or while moving down faster than this, in px per second. */
export const DISMISS_VELOCITY = 600;
/** Moving back up faster than this means "keep it", however far down it is. */
export const KEEP_VELOCITY = 150;

/**
 * A sheet let go `offset` px below its resting place (positive is down), `size` px tall, moving at `velocity`
 * px per second (positive is down): true if it should leave.
 */
export function shouldDismiss({ offset, size, velocity }: { offset: number; size: number; velocity: number }): boolean {
  if (!(size > 0) || offset <= 0) return false;
  if (velocity <= -KEEP_VELOCITY) return false;
  if (velocity >= DISMISS_VELOCITY) return true;
  return offset >= size * DISMISS_FRACTION;
}

/** A page turns when it is let go past this share of its width... */
export const STEP_FRACTION = 0.3;
/** ...or while moving that way faster than this, in px per second. */
export const STEP_VELOCITY = 400;

/**
 * A page let go `offset` px from rest (positive: the finger went right, towards the previous page), `size` px
 * wide, at `velocity` px per second. Returns -1 for previous, 1 for next, 0 to stay. A direction that is not
 * available never wins, and a flick back towards rest cancels.
 */
export function swipeStep({ offset, size, velocity, canPrev, canNext }: { offset: number; size: number; velocity: number; canPrev: boolean; canNext: boolean }): -1 | 0 | 1 {
  if (!(size > 0) || offset === 0) return 0;
  const way = offset > 0 ? -1 : 1; // -1: previous
  if (way === -1 ? !canPrev : !canNext) return 0;
  const along = velocity * Math.sign(offset); // speed in the direction of the pull
  if (along <= -KEEP_VELOCITY) return 0;
  if (along >= STEP_VELOCITY || Math.abs(offset) >= size * STEP_FRACTION) return way;
  return 0;
}

/** Limit a number to a range. */
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

// ---------------------------------------------------------------------------------------------------------------
// The step swipe: a horizontal swipe that turns to the previous or the next thing (a day on Today).
//
//   const swipe = useSwipeStep({ onPrev, onNext });           // null where there is nothing that way
//   <motion.div ref={swipe.ref} style={swipe.style}>...</motion.div>
//
// The element follows the finger 1:1 once the gesture has locked to the horizontal axis (8 px), rubber-bands where
// there is nothing to turn to, and on release either springs home with the finger's speed or leaves that way and
// calls the handler. When the handler remounts the page (a keyed page), the next element arrives from the other
// side carrying the same speed. Vertical scrolling is untouched (`touch-action: pan-y`), taps still land, and
// under reduced motion nothing travels: the swipe just steps.
// ---------------------------------------------------------------------------------------------------------------

/** how far a page travels to leave, as a share of its width */
const EXIT = 0.6;
/** the turn in flight, so the page that mounts next knows where to come from */
let carry: { way: -1 | 1; velocity: number; at: number } | null = null;

export interface SwipeStep<T extends HTMLElement> {
  ref: RefObject<T>;
  style: { x: MotionValue<number>; opacity: MotionValue<number>; touchAction: 'pan-y' };
}

export function useSwipeStep<T extends HTMLElement = HTMLDivElement>({ onPrev, onNext }: { onPrev: (() => void) | null; onNext: (() => void) | null }): SwipeStep<T> {
  const ref = useRef<T>(null);
  const x = useMotionValue(0);
  const width = useRef(typeof window !== 'undefined' ? window.innerWidth : 390);
  // it thins as it leaves, slowly at first so it stays readable under the finger: gone at EXIT of the width.
  // `enter` is the arriving page's own fade, so it never appears part-way lit
  const enter = useMotionValue(1);
  const opacity = useTransform([x, enter], ([v, e]: number[]) => e * (1 - clamp(Math.abs(v) / (width.current * EXIT), 0, 1) ** 2));
  const handlers = useRef({ onPrev, onNext });
  handlers.current = { onPrev, onNext };

  const run = useRef<{ stop: () => void } | null>(null);
  const alive = useRef(true);

  // arriving from a turn: come in from the other side at the speed the finger left with (before the first paint)
  useLayoutEffect(() => {
    const el = ref.current;
    const turn = carry;
    carry = null;
    if (!el || !turn || performance.now() - turn.at > 600 || reducedMotion()) return;
    width.current = el.getBoundingClientRect().width || window.innerWidth;
    el.setAttribute('data-swipe-in', '');
    x.set(turn.way * Math.min(96, width.current * 0.25));
    enter.set(0);
    run.current = animate(x, 0, { ...spring.sheet, velocity: turn.velocity });
    animate(enter, 1, { duration: duration.fast, ease: [...ease.weight] as [number, number, number, number] });
  }, [x, enter]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    width.current = el.getBoundingClientRect().width || window.innerWidth;
    alive.current = true;

    let id = -1, sx = 0, sy = 0, axis: 'x' | 'y' | null = null, moved = false;
    const speed = createVelocity();
    const pull = (dx: number) => {
      const { onPrev: prev, onNext: next } = handlers.current;
      return (dx > 0 ? prev : next) ? dx : rubberBand(dx, width.current);
    };
    const down = (e: PointerEvent) => {
      if (id !== -1 || e.pointerType === 'mouse' || !e.isPrimary) return;
      id = e.pointerId; sx = e.clientX; sy = e.clientY; axis = null; moved = false;
      speed.reset(); speed.add(e.clientX, e.timeStamp);
      width.current = el.getBoundingClientRect().width || window.innerWidth;
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (!axis) {
        axis = axisLock(dx, dy);
        if (axis !== 'x') return;
        run.current?.stop(); run.current = null;
        moved = true;
        try { el.setPointerCapture(id); } catch { /* the pointer is already gone */ }
        // the slop is not a jump: travel is counted from where the lock happened
        sx = e.clientX - Math.sign(dx);
      }
      if (axis !== 'x') return;
      speed.add(e.clientX, e.timeStamp);
      if (!reducedMotion()) x.set(pull(e.clientX - sx));
    };
    const end = (e: PointerEvent, cancelled: boolean) => {
      if (e.pointerId !== id) return;
      id = -1;
      if (axis !== 'x') return;
      const dx = e.clientX - sx;
      const v = cancelled ? 0 : speed.get(e.timeStamp);
      const { onPrev: prev, onNext: next } = handlers.current;
      const way = cancelled ? 0 : swipeStep({ offset: dx, size: width.current, velocity: v, canPrev: !!prev, canNext: !!next });
      const go = way === -1 ? prev : way === 1 ? next : null;
      if (!go || way === 0) { run.current = animate(x, 0, { ...spring.sheet, velocity: v }); return; }
      carry = { way, velocity: v, at: performance.now() };
      if (reducedMotion()) { go(); return; }
      // leave the way it was thrown: the faster the flick, the shorter the exit (never longer than `fast`)
      const target = -way * width.current * EXIT;
      const left = Math.abs(target - x.get());
      const d = clamp(left / Math.max(Math.abs(v), 1), duration.instant, duration.fast);
      run.current = animate(x, target, { duration: d, ease: [...ease.lift] as [number, number, number, number], onComplete: () => { if (!alive.current) { carry = null; return; } if (carry) carry.at = performance.now(); go(); } });
    };
    const up = (e: PointerEvent) => end(e, false);
    const cancel = (e: PointerEvent) => end(e, true);
    // a swipe is not a tap: the click that follows a horizontal drag goes nowhere
    const click = (e: MouseEvent) => { if (moved) { moved = false; e.preventDefault(); e.stopPropagation(); } };

    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', cancel);
    el.addEventListener('click', click, true);
    return () => {
      // a spring still settling is left to finish: it only moves this element's own value
      alive.current = false;
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', cancel);
      el.removeEventListener('click', click, true);
    };
  }, [x]);

  return { ref, style: { x, opacity, touchAction: 'pan-y' } };
}
