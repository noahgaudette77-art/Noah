// Shared chart arithmetic: the frame's five rules, label thinning, and the test that keeps a tag off the stroke.
import { useLayoutEffect, useRef, useState } from 'react';

/** Rules in every chart frame: five hairlines, four equal intervals. The frame never changes; only the values do. */
export const RULES = 5;
const STEPS = [0.5, 1, 2, 5, 10, 15, 20, 25, 50, 100, 150, 200, 250, 500, 1000, 2000, 2500, 5000, 10000, 20000, 50000];

/** The smallest round step whose four intervals hold [min, max], with the data sat near the middle. `head` is the
 *  share of the frame kept clear above the highest value (a lane for the scrub tag). */
export function niceDomain(min: number, max: number, head = 0): { y0: number; y1: number; step: number; decimals: number } {
  if (!(max > min)) { min -= 0.5; max += 0.5; }
  const n = RULES - 1;
  const holds = (y0: number, step: number) => y0 <= min + 1e-9 && y0 + n * step * (1 - head) >= max - 1e-9;
  for (const step of STEPS) {
    let y0 = Math.floor(min / step + 1e-9) * step;
    if (!holds(y0, step)) continue;
    // slide the frame down while it still holds the data, to sit the data nearer the middle (never below zero)
    const mid = (min + max) / 2 + (head / 2) * n * step;
    while (!(min >= 0 && y0 - step < 0) && holds(y0 - step, step) && Math.abs(y0 - step + (n * step) / 2 - mid) < Math.abs(y0 + (n * step) / 2 - mid)) y0 -= step;
    return { y0: +y0.toFixed(2), y1: +(y0 + n * step).toFixed(2), step, decimals: step < 1 ? 1 : 0 };
  }
  const step = Math.pow(10, Math.ceil(Math.log10((max - min) / (n * (1 - head)))));
  const y0 = Math.floor(min / step) * step;
  return { y0, y1: y0 + n * step, step, decimals: 0 };
}

export interface Box { x: number; y: number; w: number; h: number }
export type Pt = readonly [number, number];

/** Does the polyline come within `pad` px of the box? (Liang-Barsky per segment against the padded box.) */
export function touches(line: Pt[], b: Box, pad = 0): boolean {
  const x0 = b.x - pad, y0 = b.y - pad, x1 = b.x + b.w + pad, y1 = b.y + b.h + pad;
  if (line.length === 1) { const [x, y] = line[0]; return x >= x0 && x <= x1 && y >= y0 && y <= y1; }
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1], [bx, by] = line[i];
    if (Math.max(ax, bx) < x0 || Math.min(ax, bx) > x1 || Math.max(ay, by) < y0 || Math.min(ay, by) > y1) continue;
    const dx = bx - ax, dy = by - ay;
    let t0 = 0, t1 = 1, ok = true;
    for (const [p, q] of [[-dx, ax - x0], [dx, x1 - ax], [-dy, ay - y0], [dy, y1 - ay]] as const) {
      if (p === 0) { if (q < 0) { ok = false; break; } continue; }
      const r = q / p;
      if (p < 0) { if (r > t1) { ok = false; break; } if (r > t0) t0 = r; }
      else { if (r < t0) { ok = false; break; } if (r < t1) t1 = r; }
    }
    if (ok) return true;
  }
  return false;
}

/** Label every `stride`-th tick so neighbours keep `gap` px between them. Boxes are [left, right] in px. */
export function labelStride(boxes: (readonly [number, number])[], gap = 8): number {
  for (let s = 1; s < boxes.length; s++) {
    let ok = true;
    for (let i = s; i < boxes.length && ok; i += s) if (boxes[i][0] - boxes[i - s][1] < gap) ok = false;
    if (ok) return s;
  }
  return Math.max(1, boxes.length);
}

/** chart id -> its width when last drawn: a chart seen before draws in its first render, with nothing measured */
const widths = new Map<string, number>();

/**
 * The element's content width in px and the advance of one data-s character, kept current. Both are read from a
 * ResizeObserver, whose report comes after the browser's own layout, so a chart never forces one (a page that mounts
 * a chart under a cut would otherwise lay itself out twice in the cut's update). The width is 0 until that first
 * report, unless the chart (`key`) has been drawn before; the character is the face's own 7.13 px until measured.
 */
export function useWidth<T extends HTMLElement>(key?: string) {
  const ref = useRef<T>(null);
  const [w, setW] = useState(() => (key ? widths.get(key) ?? 0 : 0));
  const [cw, setCw] = useState(() => monoW || MONO_W);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = (width: number) => {
      const v = Math.round(width);
      if (key && v > 0) widths.set(key, v);
      setW(v);
    };
    // the advance: the face's own until it has been measured (once, after a layout the browser has done anyway)
    const advance = (c: number) => setCw((was) => (Math.abs(was - c) > 0.05 ? c : was));
    const stop = measureMono(advance);
    if (typeof ResizeObserver === 'undefined') { read(el.clientWidth); return stop; }
    const ro = new ResizeObserver((es) => { const e = es[es.length - 1]; read(e.contentBoxSize?.[0]?.inlineSize ?? e.contentRect.width); });
    ro.observe(el);
    return () => { stop(); ro.disconnect(); };
  }, [key]);
  return [ref, w, cw] as const;
}

/**
 * The advance of one Martian Mono character at the data-s size (11.5 px at 80% width): 7.13 px with the face loaded.
 * Measured once, once the face is in, on a probe in <body> (never on a chart) that is read by a ResizeObserver: its
 * report comes after a layout the browser does anyway, so the measure never forces one (asked for in the middle of a
 * page being mounted, it would lay the whole page out on the spot).
 */
const MONO_W = 7.13;
let monoW = 0;
/** the advance as known now: measured, or the face's own */
export function monoWidth(): number { return monoW || MONO_W; }
const hearing = new Set<(w: number) => void>();
let probing = false;
/** Hear the measured advance (at once when it is known); returns a cancel. */
export function measureMono(then: (w: number) => void): () => void {
  if (monoW) { then(monoW); return () => {}; }
  hearing.add(then);
  if (!probing && typeof document !== 'undefined' && typeof ResizeObserver !== 'undefined') {
    probing = true;
    const face = '450 11.5px "Martian Mono Variable"';
    const probe = () => {
      const s = document.createElement('span');
      s.className = 't-data-s'; s.textContent = '0000000000'; s.setAttribute('aria-hidden', 'true');
      s.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden;white-space:pre;contain:layout style;pointer-events:none';
      const ro = new ResizeObserver((es) => {
        const e = es[es.length - 1];
        const w = (e.borderBoxSize?.[0]?.inlineSize ?? e.contentRect.width) / 10;
        if (!(w > 0)) return;
        ro.disconnect(); s.remove();
        monoW = w;
        for (const f of [...hearing]) f(monoW);
        hearing.clear();
      });
      document.body.appendChild(s);
      ro.observe(s);
    };
    // the face first: measured on a fallback it would be wrong for good
    if (document.fonts?.load) void document.fonts.load(face).then(probe, probe); else probe();
  }
  return () => { hearing.delete(then); };
}
