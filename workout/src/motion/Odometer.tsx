// NUMBERS (DESIGN.md section 6): figures roll or count; they never pop.
//
//   <Odometer value decimals? prefix? suffix? />   each digit is a fixed-width cell over a 0 to 9 column that turns
//                                                  to the new digit: up when the value rose, down when it fell,
//                                                  least significant digit first. Separators and units hold still.
//   <CountUp value />                              big totals (volume, percentages): counts on requestAnimationFrame
//                                                  along the weight curve, and stops when it leaves the screen.
//   <Digits text="1:30" />                         the rest clock: tabular cells that swap. It never rolls.
//
// A figure arrives once. The first time it is revealed in a session (and only when it is on screen) it rolls or
// counts in; when its screen is revisited it shows its value at once. After that it moves only when the value
// changes. The memory is module level, keyed by `id`, or by route and value when no id is given.
//
// Nothing rolls under a cut. A figure that arrives with its page waits, wheels set at their start, until the edge
// has passed (afterCut in route.tsx), then turns on a still page: a figure is never seen half turned and cut through.
// Each wheel turns in a window 1.4 lines tall (numbers.css), so Bodoni's ascenders and descenders are never clipped.
import { useLayoutEffect, useRef } from 'react';
import { STAGGER_MAX, STAGGER_STEP, cssEase, ease, ms, reducedMotion } from './tokens';
import { afterCut, cutRunning, useOnStage } from './route';
import './numbers.css';

const routeKey = () => (typeof location === 'undefined' ? '' : location.hash.split('?')[0]);
/** figure id -> the text it last showed this session */
const seen = new Map<string, string>();
/** things that draw in once (charts, sparks, bars) */
const revealed = new Set<string>();
/** Forget every arrival (tests, and "Replay intro" style resets). */
export const forgetFigures = () => { seen.clear(); revealed.clear(); };
/** True the first time `id` asks in a session, false ever after: charts use it so they draw in once. */
export const firstReveal = (id: string) => { if (revealed.has(id)) return false; revealed.add(id); return true; };
/** The route a figure lives on, for memory keys that need no id. */
export const figureRoute = () => routeKey();

const ROWS = 21;
const rowY = (row: number) => `translateY(${(-row * 100) / ROWS}%)`;
const MINUS = '−';

export function formatFigure(value: number, decimals = 0, group = true) {
  const v = Number.isFinite(value) ? value : 0;
  return v.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals, useGrouping: group });
}

interface Part { key: string; ch: string; digit: number | null; blank?: boolean }
/** Split a formatted number into cells keyed by place value (i0 units, i1 tens, f0 tenths), so a digit keeps its cell. */
function parts(text: string, minDigits = 0): Part[] {
  const dot = text.indexOf('.');
  const intEnd = dot < 0 ? text.length : dot;
  const out: Part[] = [];
  let place = 0;
  for (let i = intEnd - 1; i >= 0; i--) {
    const ch = text[i];
    if (ch >= '0' && ch <= '9') out.unshift({ key: `i${place++}`, ch, digit: +ch });
    else if (ch === '-') out.unshift({ key: 'sign', ch: MINUS, digit: null });
    else out.unshift({ key: `s${place}`, ch, digit: null });
  }
  // reserved places: blank cells that keep the width, so a figure can grow a digit without moving its neighbours
  const lead: Part[] = [];
  for (let p = minDigits - 1; p >= place; p--) lead.push({ key: `i${p}`, ch: '', digit: 0, blank: true });
  const sign = out[0]?.key === 'sign' ? out.shift()! : null;
  const all = [...(sign ? [sign] : []), ...lead, ...out];
  if (dot >= 0) {
    all.push({ key: 'dot', ch: '.', digit: null });
    for (let i = dot + 1, f = 0; i < text.length; i++, f++) all.push({ key: `f${f}`, ch: text[i], digit: +text[i] });
  }
  return all;
}
const digitsOf = (ps: Part[]) => new Map(ps.filter((p) => p.digit != null && !p.blank).map((p) => [p.key, p.digit!]));
const numberOf = (text: string) => Number(text.replace(/,/g, ''));

export const onScreen = (el: Element) => {
  // a page being prepared for its cut is laid out where it will stand, but nobody can see it yet
  if (el.closest('[data-route-ahead]')) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.bottom > 0 && r.top < (window.innerHeight || 0);
};
/** A copy that only exists to be measured (Stat's probe) never animates and never counts as a reveal. */
const isProbe = (el: Element) => !!el.closest('[aria-hidden="true"]');

export interface OdometerProps {
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  className?: string;
  /** Roll in from zero the first time this figure is revealed in a session (on screen only). Default false. */
  animateOnMount?: boolean;
  /** Stable name for the arrival memory. Without one the memory is keyed by route and value. */
  id?: string;
  /** How a change of value moves: `step` (160 ms, a value under the thumb), `settle` (340 ms, a chart changing
   *  range) or `arrive` (480 ms, a figure landing). Default `step`. The first arrival always takes 480 ms. */
  speed?: 'step' | 'settle' | 'arrive';
  /** Seconds to wait before the arrival roll (a beat or a stagger from tokens). */
  delay?: number;
  /** Thousands separators. Default true. */
  group?: boolean;
  /** Integer places to reserve, so the width holds when the digit count changes (99 to 100). */
  minDigits?: number;
  /** Called when the wheels actually turn (not on an instant swap). */
  onRoll?: () => void;
}

export function Odometer({ value, decimals = 0, prefix, suffix, className = '', animateOnMount = false, id, speed = 'step', delay = 0, group = true, minDigits = 0, onRoll }: OdometerProps) {
  const text = formatFigure(value, decimals, group);
  const ps = parts(text, minDigits);
  const root = useRef<HTMLSpanElement>(null);
  const prev = useRef<{ text: string; digits: Map<string, number> } | null>(null);
  const key = id ?? `${routeKey()}#${prefix ?? ''}${text}${suffix ?? ''}`;
  // on a page still being prepared for its cut, the figure waits as plain cells: its arrival is decided on stage
  const onStage = useOnStage();

  useLayoutEffect(() => {
    const el = root.current;
    if (!el || !onStage) return;
    const now = digitsOf(ps);
    const was = prev.current;
    prev.current = { text, digits: now };
    if (isProbe(el)) return;
    const remembered = seen.get(key);
    seen.set(key, text);
    if (reducedMotion() || typeof el.animate !== 'function') return;

    let from: Map<string, number> | null = null, rose = true, arriving = false, wait = 0;
    if (was) {
      // mounted and the value changed
      if (was.text === text) return;
      from = was.digits; rose = numberOf(text) >= numberOf(was.text);
    } else if (remembered !== undefined) {
      // seen before: at once, unless the value moved while the screen was away
      if (remembered === text || !onScreen(el)) return;
      from = digitsOf(parts(remembered)); rose = numberOf(text) >= numberOf(remembered); wait = delay;
    } else if (animateOnMount && onScreen(el)) {
      from = new Map(); arriving = true; wait = delay;
    }
    if (!from) return;

    const cols = [...el.querySelectorAll<HTMLElement>('.odo-cell:not(.is-blank) > .odo-col')];
    const duration = arriving || !was || speed === 'arrive' ? ms.slow : speed === 'settle' ? ms.settle : ms.fast;
    // under a cut the wheels are set at their start and wait for the edge to pass
    const hold = cutRunning();
    const made: Animation[] = [];
    let moved = false;
    cols.forEach((col, i) => {
      const k = col.dataset.k!;
      const to0 = now.get(k);
      if (to0 == null) return;
      const entering = !from!.has(k);
      let a = from!.get(k) ?? 0;
      // a wheel caught mid-turn carries on from where it is
      const running = col.getAnimations?.() ?? [];
      if (running.length) {
        const h = col.offsetHeight / ROWS;
        const y = new DOMMatrixReadOnly(getComputedStyle(col).transform).m42;
        if (h > 0) a = ((-y / h) % 10 + 10) % 10;
        running.forEach((r) => r.cancel());
      } else if (a === to0 && !entering && !(arriving && to0 === 0)) return;
      let b = to0;
      if (arriving && b === 0) b = 10;          // a zero still turns once on arrival
      else if (rose && b < a) b += 10;          // up past nine
      else if (!rose && b > a) a += 10;         // down past zero
      const fromRight = cols.length - 1 - i;
      made.push(col.animate(
        [{ transform: rowY(a), ...(entering && !arriving ? { opacity: 0 } : {}) }, { transform: rowY(b), ...(entering && !arriving ? { opacity: 1 } : {}) }],
        { duration, delay: wait * 1000 + Math.min(fromRight, STAGGER_MAX) * STAGGER_STEP * 1000, easing: cssEase('weight'), fill: 'backwards' },
      ));
      moved = true;
    });
    if (!moved) return;
    if (!hold) { onRoll?.(); return; }
    // paused at time zero, a wheel shows its first row (backwards fill): the start, held while the edge passes
    for (const a of made) a.pause();
    afterCut(() => {
      if (!made.some((a) => a.playState === 'paused')) return; // replaced by a newer turn
      for (const a of made) if (a.playState === 'paused') a.play();
      onRoll?.();
    });
  }); // every render: it compares the text itself

  const label = `${prefix ?? ''}${text}${suffix ?? ''}`;
  return (
    <span ref={root} className={`odo ${className}`} role="img" aria-label={label}>
      <span className="odo-text">{label}</span>
      {prefix && <span className="odo-sym" aria-hidden="true" data-c={prefix} />}
      {ps.map((p) => p.digit == null
        ? <span key={p.key} className="odo-sym" aria-hidden="true" data-c={p.ch} />
        : <span key={p.key} className={`odo-cell${p.blank ? ' is-blank' : ''}`} aria-hidden="true"><span className="odo-col" data-k={p.key} style={{ transform: rowY(p.digit) }} /></span>)}
      {suffix && <span className="odo-sym" aria-hidden="true" data-c={suffix} />}
    </span>
  );
}

/** Tabular cells that swap: the rest clock and anything else that ticks. It never rolls. */
export function Digits({ text, className = '', label }: { text: string; className?: string; label?: string }) {
  return (
    <span className={`odo ${className}`} role="img" aria-label={label ?? text}>
      <span className="odo-text">{text}</span>
      {[...text].map((ch, i) => ch >= '0' && ch <= '9'
        ? <span key={i} className="odo-cell" aria-hidden="true"><span className="odo-col" style={{ transform: rowY(+ch) }} /></span>
        : <span key={i} className="odo-sym" aria-hidden="true" data-c={ch} />)}
    </span>
  );
}

// ---------- counting ----------

/** A cubic-bezier as a function of time, so requestAnimationFrame can follow a token curve. */
export function bezier([x1, y1, x2, y2]: readonly [number, number, number, number]) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const X = (t: number) => ((ax * t + bx) * t + cx) * t;
  const Y = (t: number) => ((ay * t + by) * t + cy) * t;
  const dX = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 8; i++) { const e = X(t) - x; if (Math.abs(e) < 1e-5) break; const d = dX(t); if (Math.abs(d) < 1e-6) break; t -= e / d; }
    return Y(Math.min(1, Math.max(0, t)));
  };
}
const weight = bezier(ease.weight);

export interface CountUpProps {
  value: number;
  /** milliseconds; the default is the `slow` token */
  duration?: number;
  /** how a running value is written; the default is `decimals` places with thousands separators */
  format?: (v: number) => string;
  decimals?: number;
  className?: string;
  id?: string;
  /** seconds before the first count */
  delay?: number;
}

export function CountUp({ value, duration = ms.slow, format, decimals = 0, className = '', id, delay = 0 }: CountUpProps) {
  const fmt = format ?? ((v: number) => formatFigure(v, decimals));
  const final = fmt(value);
  const el = useRef<HTMLSpanElement>(null);
  const shown = useRef<number | null>(null);
  const key = id ?? `${routeKey()}#${final}`;
  const onStage = useOnStage();

  useLayoutEffect(() => {
    const node = el.current;
    if (!node) return;
    // a page still being prepared for its cut shows the value and decides nothing until it is on stage
    if (!onStage) { node.textContent = fmt(value); return; }
    const was = shown.current;
    shown.current = value;
    const set = (v: number) => { node.textContent = fmt(v); };
    const remembered = seen.get(key);
    const probe = isProbe(node.parentElement ?? node); // the text span is hidden from readers itself: ask its parent
    if (!probe) seen.set(key, final);
    const first = was == null;
    const start = first ? 0 : was;
    set(value); // the final text first: it gives the figure its width, and it is what stays if nothing moves
    if (probe || reducedMotion() || start === value || (first && remembered !== undefined) || !onScreen(node) || typeof requestAnimationFrame === 'undefined') return;

    let raf = 0, t0 = 0, done = false;
    const finish = () => { done = true; cancelAnimationFrame(raf); set(value); io?.disconnect(); };
    const frame = (t: number) => {
      if (done) return;
      if (!t0) t0 = t + (first ? delay * 1000 : 0);
      const k = Math.min(1, Math.max(0, (t - t0) / duration));
      set(start + (value - start) * weight(k));
      if (k < 1) raf = requestAnimationFrame(frame); else finish();
    };
    // off screen there is nothing to watch: land on the value and stop
    const io = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(([e]) => { if (!e.isIntersecting) finish(); });
    io?.observe(node);
    set(start);
    // nothing counts under a cut: the start holds until the edge has passed
    const cancel = afterCut(() => { if (!done) raf = requestAnimationFrame(frame); });
    return () => { done = true; cancel(); cancelAnimationFrame(raf); io?.disconnect(); };
  }, [value, final, onStage]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <span className={`count ${className}`} role="img" aria-label={final}>
      {/* the text is written by the effect above, frame by frame; React never owns it */}
      <span ref={el} aria-hidden="true" />
    </span>
  );
}
