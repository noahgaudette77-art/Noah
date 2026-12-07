// NUMBERS (DESIGN.md section 6): figures roll or count; they never pop.
//
//   <Odometer value decimals? prefix? suffix? />   each digit is a fixed-width cell. How a change moves (speed):
//                                                  step    (a value under the thumb) every digit that changes moves
//                                                          once, old glyph out and new glyph in, one row, all
//                                                          together, at `fast` on ease.weight: never through the
//                                                          digits in between, never past its line box, no settle
//                                                  settle  (a chart changing range) the wheels turn, through the
//                                                          digits in between, least significant first
//                                                  arrive  the same turn, at `slow`
//                                                  Up when the value rose, down when it fell. Separators and units
//                                                  hold still.
//   <CountUp value />                              big totals (volume, percentages): counts on requestAnimationFrame
//                                                  along the weight curve, and stops when it leaves the screen.
//   <Digits text="1:30" />                         the rest clock: tabular cells that swap. It never rolls.
//
// A figure arrives once. The first time it is revealed in a session (and only when it is on screen) it turns in; when
// its screen is revisited it shows its value at once. After that it moves only when the value changes. The memory is
// module level, keyed by `id`, or by route and value when no id is given.
//
// Arriving: the figure already has the width of its final digits, but each cell is empty until its own turn starts
// (never a zero-padded wheel); then each digit rises into its cell from one row below, least significant first, at
// `slow`, or turns once from the digit it had last time when the caller passes `from` (last session's figure).
// Nothing moves under a cut: a figure that arrives with its page waits, empty, until the edge has passed (afterCut in
// route.tsx), then turns in on a still page.
//
// A step that changes how many places the figure has (9 to 10, 10 to 9, 47.5 to 50) is still one move: the place that
// goes rolls out and the place that comes rolls in, in the same move as the digits that change, and the figure slides
// to its new place (centred, it re-centres) inside that move by transform. No place is added or taken away before it:
// every frame reads the old value or the new one, never a part of either. A one-row move is clipped to the figure's own line box (numbers.css), so
// no piece of another glyph shows above or below it; a turning wheel has a window 1.4 lines tall instead, so Bodoni's
// ascenders and descenders are never clipped.
import { Component, type MutableRefObject, type RefObject, useLayoutEffect, useRef } from 'react';
import { STAGGER_MAX, STAGGER_STEP, cssEase, ease, ms, reducedMotion } from './tokens';
import { afterCut, cutRunning, useOnStage } from './route';
import { isFolded } from './fold';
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
  // a page being prepared for its cut is laid out where it will stand, but nobody can see it yet; and a part of a page
  // set aside below the fold for a cut (fold.ts) is out of sight by definition (measuring it would style and lay it out)
  if (el.closest('[data-route-ahead]') || isFolded(el)) return false;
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
  /** Turn in the first time this figure is revealed in a session (on screen only). Default false. */
  animateOnMount?: boolean;
  /** The figure it turns in from on arrival (last session's), instead of empty cells: only the digits that differ move. */
  from?: number;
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

/** One cell's one-row move: `a` leaves and `b` arrives (either can be blank), up when `up`. Returns its animation. */
function stepCell(cell: HTMLElement, a: string, b: string, up: boolean, timing: KeyframeAnimationOptions): Animation | null {
  const strip = cell.querySelector<HTMLElement>(':scope > .odo-step');
  if (!strip) return null;
  // the strip holds the two glyphs one row apart, top to bottom in the order they pass the window
  strip.dataset.a = up ? a : b;
  strip.dataset.b = up ? b : a;
  cell.dataset.step = '';
  for (const r of strip.getAnimations()) r.cancel();
  const kf = up ? [{ transform: 'translateY(0)' }, { transform: 'translateY(-50%)' }] : [{ transform: 'translateY(-50%)' }, { transform: 'translateY(0)' }];
  const anim = strip.animate(kf, { easing: cssEase('weight'), fill: 'backwards', ...timing });
  const done = () => { if (strip.getAnimations().length === 0) { delete cell.dataset.step; delete strip.dataset.a; delete strip.dataset.b; } };
  anim.finished.then(done, done);
  return anim;
}

export function Odometer({ value, decimals = 0, prefix, suffix, className = '', animateOnMount = false, from: fromValue, id, speed = 'step', delay = 0, group = true, minDigits = 0, onRoll }: OdometerProps) {
  const text = formatFigure(value, decimals, group);
  const ps = parts(text, minDigits);
  const root = useRef<HTMLSpanElement>(null);
  const prev = useRef<{ text: string; digits: Map<string, number> } | null>(null);
  /** the figure as it stood before a change of its places (Before), read once by the step that follows */
  const before = useRef<Layout | null>(null);
  const key = id ?? `${routeKey()}#${prefix ?? ''}${text}${suffix ?? ''}`;
  // on a page still being prepared for its cut, the figure waits as plain cells: its arrival is decided on stage
  const onStage = useOnStage();

  useLayoutEffect(() => {
    const el = root.current;
    const shape = before.current;
    before.current = null;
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
      // arriving: from empty cells, or from last session's figure
      const last = fromValue != null && Number.isFinite(fromValue) ? formatFigure(fromValue, decimals, group) : null;
      from = last ? digitsOf(parts(last)) : new Map(); arriving = true; wait = delay;
      rose = last ? numberOf(text) >= numberOf(last) : true;
    }
    if (!from) return;
    // under a cut every move is set at its start and waits for the edge to pass
    const hold = cutRunning();

    // ---- one row a digit: an arrival, and a step under the thumb ----
    if (arriving || speed === 'step') {
      const made: Animation[] = [];
      // a step that changes the figure's places: what goes rolls out where it stood, and the figure slides to its new
      // place, all inside this one move
      if (!arriving && shape) made.push(...(reshape(el, shape, rose, { duration: ms.fast, delay: wait * 1000 }) ?? []));
      const cells = [...el.querySelectorAll<HTMLElement>('.odo-cell:not(.is-blank)')];
      cells.forEach((cell, i) => {
        const k = cell.querySelector<HTMLElement>(':scope > .odo-col')?.dataset.k;
        const b = k ? now.get(k) : undefined;
        if (k == null || b == null) return;
        const a = from!.get(k);
        // a digit that has not changed holds (on arrival from last session's figure, it is there at once)
        if (a === b) return;
        const fromRight = cells.length - 1 - i;
        const anim = stepCell(cell, a == null ? ' ' : String(a), String(b), rose, arriving
          ? { duration: ms.slow, delay: wait * 1000 + Math.min(fromRight, STAGGER_MAX) * STAGGER_STEP * 1000 }
          : { duration: ms.fast, delay: wait * 1000 });
        if (anim) made.push(anim);
      });
      if (!made.length) return;
      // arriving from empty cells, the separators and units wait with them, and come in as the first digit starts
      if (arriving && fromValue == null) {
        for (const sym of el.querySelectorAll<HTMLElement>(':scope > .odo-sym')) {
          made.push(sym.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms.fast, delay: wait * 1000, easing: cssEase('weight'), fill: 'backwards' }));
        }
      }
      if (!hold) { onRoll?.(); return; }
      // paused at time zero, each cell shows its first row (backwards fill): empty, or last session's digit
      for (const a of made) a.pause();
      afterCut(() => {
        if (!made.some((a) => a.playState === 'paused')) return; // replaced by a newer move
        for (const a of made) if (a.playState === 'paused') a.play();
        onRoll?.();
      });
      return;
    }

    // ---- the wheels: a value that settles (a chart changing range) or arrives at speed 'arrive' ----
    const cols = [...el.querySelectorAll<HTMLElement>('.odo-cell:not(.is-blank) > .odo-col')];
    const duration = !was || speed === 'arrive' ? ms.slow : ms.settle;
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
      } else if (a === to0 && !entering) return;
      let b = to0;
      if (rose && b < a) b += 10;               // up past nine
      else if (!rose && b > a) a += 10;         // down past zero
      const fromRight = cols.length - 1 - i;
      made.push(col.animate(
        [{ transform: rowY(a), ...(entering ? { opacity: 0 } : {}) }, { transform: rowY(b), ...(entering ? { opacity: 1 } : {}) }],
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
      {prefix && <span className="odo-sym" aria-hidden="true" data-c={prefix} data-k="pre" />}
      {ps.map((p) => p.digit == null
        ? <span key={p.key} className="odo-sym" aria-hidden="true" data-c={p.ch} data-k={p.key} />
        : <span key={p.key} className={`odo-cell${p.blank ? ' is-blank' : ''}`} aria-hidden="true" data-k={p.key}><span className="odo-col" data-k={p.key} style={{ transform: rowY(p.digit) }} /><span className="odo-step" /></span>)}
      {suffix && <span className="odo-sym" aria-hidden="true" data-c={suffix} data-k="suf" />}
      <Before sig={ps.map((p) => p.key).join(' ')} root={root} out={before} />
    </span>
  );
}

// ---------- a change of the number of places ----------
type Place = { k: string; x: number; y: number; w: number; h: number; ch: string; sym: boolean };
type Layout = { x: number; y: number; places: Map<string, Place> };
/** where each place of a figure stands on screen now (the places only: never a place that is on its way out) */
function layoutOf(root: HTMLElement): Layout {
  const r = root.getBoundingClientRect();
  const places = new Map<string, Place>();
  for (const el of root.querySelectorAll<HTMLElement>(':scope > [data-k]')) {
    const b = el.getBoundingClientRect();
    const col = el.querySelector<HTMLElement>(':scope > .odo-col');
    const ch = el.classList.contains('odo-sym') ? el.dataset.c ?? '' : el.classList.contains('is-blank') || !col ? '' : String(digitAt(col));
    places.set(el.dataset.k!, { k: el.dataset.k!, x: b.left, y: b.top - r.top, w: b.width, h: b.height, ch, sym: el.classList.contains('odo-sym') });
  }
  return { x: r.left, y: r.top, places };
}
/** the digit a wheel shows (its resting row) */
const digitAt = (col: HTMLElement) => { const m = /translateY\((-?[\d.]+)%\)/.exec(col.style.transform); return m ? Math.round((-parseFloat(m[1]) * ROWS) / 100) % 10 : 0; };
/**
 * Reads the figure as it stands just before React changes its places (getSnapshotBeforeUpdate runs before any change
 * to the document), and only when the places themselves change: a figure that keeps its places is never measured.
 */
class Before extends Component<{ sig: string; root: RefObject<HTMLElement>; out: MutableRefObject<Layout | null> }> {
  getSnapshotBeforeUpdate(prev: Readonly<{ sig: string }>) {
    if (prev.sig !== this.props.sig && this.props.root.current) this.props.out.current = layoutOf(this.props.root.current);
    return null;
  }
  componentDidUpdate() { /* the snapshot is read by the figure's own effect */ }
  render() { return null; }
}

/**
 * The places a step takes away roll out where they stood, and the figure goes from where (and how big) its places
 * stood to where they stand now: both inside the step's own move (`timing`). A figure set to fit its box (the session's
 * numerals take a smaller size for more characters) changes its size in the same move, by scale, so it is never seen at
 * a size its value is not drawn in. `was`: the figure before the change (Before). Returns the animations, or null when
 * there is nothing to carry (no place in common to go by).
 */
function reshape(root: HTMLElement, was: Layout, up: boolean, timing: KeyframeAnimationOptions): Animation[] | null {
  for (const el of root.querySelectorAll(':scope > .odo-gone')) el.remove();
  for (const a of root.getAnimations()) a.cancel();
  const now = layoutOf(root);
  // the place both figures share that decides where the figure stands: the units (or the first one in common)
  const anchor = now.places.has('i0') && was.places.has('i0') ? 'i0' : [...now.places.keys()].find((k) => was.places.has(k));
  if (!anchor) return null;
  const o = was.places.get(anchor)!, n = now.places.get(anchor)!;
  // the new figure drawn over the old one: scaled by the change of size, from its own top left corner
  const k = n.w > 0 && o.w > 0 ? o.w / n.w : 1;
  const tx = o.x - now.x - k * (n.x - now.x), ty = was.y + o.y - now.y - k * n.y;
  const made: Animation[] = [];
  if (Math.abs(tx) > 0.25 || Math.abs(ty) > 0.25 || Math.abs(k - 1) > 0.002) {
    made.push(root.animate([
      { transformOrigin: '0 0', transform: `translate(${tx.toFixed(2)}px, ${ty.toFixed(2)}px) scale(${k.toFixed(4)})` },
      { transformOrigin: '0 0', transform: 'none' },
    ], { easing: cssEase('weight'), fill: 'backwards', ...timing }));
  }
  // what goes: drawn where it stood (it moves with the figure), rolling out, old glyph to nothing
  for (const p of was.places.values()) {
    if (now.places.has(p.k) || !p.ch) continue;
    const cell = document.createElement('span');
    cell.className = 'odo-cell odo-gone';
    cell.setAttribute('aria-hidden', 'true');
    // a separator's box is its line; a cell's is its line with a pad above and below, so a separator's window starts
    // that pad higher
    const pad = p.sym && !o.sym ? (o.h - p.h) / 2 : 0;
    const left = (p.x - now.x - tx) / k, top = (was.y + p.y - pad - now.y - ty) / k;
    cell.style.cssText = `position:absolute;left:${left.toFixed(2)}px;top:${top.toFixed(2)}px;width:${(p.w / k).toFixed(2)}px;margin:0`;
    const strip = document.createElement('span');
    strip.className = 'odo-step';
    cell.appendChild(strip);
    root.appendChild(cell);
    const a = stepCell(cell, p.ch, ' ', up, timing);
    if (a) { made.push(a); const off = () => cell.remove(); a.finished.then(off, off); }
  }
  // a separator or a sign that comes (50 to 47.5: the point) comes in with the digit beside it
  for (const el of root.querySelectorAll<HTMLElement>(':scope > .odo-sym[data-k]')) {
    if (!was.places.has(el.dataset.k!)) made.push(el.animate([{ opacity: 0 }, { opacity: 1 }], { easing: cssEase('weight'), fill: 'backwards', ...timing }));
  }
  return made;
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
