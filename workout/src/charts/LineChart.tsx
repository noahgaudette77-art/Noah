// The report line (DESIGN.md sections 6 and 8: "Report-style charts that draw in and scrub"; taste board 7, 21, 22).
//
// The furniture is gone: no y-axis column, no gridlines, no ticks. The line takes the full width. What stays is the
// least that reads it: a baseline; one or two faint labelled guides (the start weight and the goal, each drawn only
// when it falls inside the frame), their words in Martian Mono at an end of the guide: the left end when the words
// stand clear of the line there, the right end otherwise, and never within 24 px of the latest reading (the start
// guide begins on the line's first reading, so its words usually stand at the right; the goal's at the left, where
// the plan is far above it); the range's first date and "Today" under the plot; one 2 px bone line with the latest
// reading as an amber dot, its value written beside it; an optional thin dim comparison (the plan) labelled on its
// own stroke. Words on one line keep 24 px between them, so two words never read as one.
//
//   arrival      first reveal in a session only (arrive.ts): the frame stands through the cut; once the edge has
//                passed the line draws (slow, weight), the dot lands at its end, then the plan comes up (fast)
//   range change the frame holds; the line, the guides and the dot move (settle, weight), and every word rides what
//                it names on the line's own clock: where it stands relative to its point, its guide or its line goes
//                from its place on the frame left to its place on the frame reached on that same clock, so no word
//                moves before the line does and none is ever away. A word only one of the two frames has goes in the
//                move's first `fast` (lift) or comes in as the line lands (fast, weight); a word that meets another in
//                flight is hidden at once, so text never crosses text
//   scrub        a finger, a pointer or the arrow keys: a hairline snaps to the nearest reading and a bone tag rides
//                the lane above it with the date and the value; letting go, the tag fades and the latest is said again
//   empty        the same frame and the same guides, with a dashed ghost from the start to the goal
import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { bezier } from '../motion/Odometer';
import { ease, ms, reducedMotion } from '../motion/tokens';
import { niceDomain, touches, useWidth, type Box, type Pt } from './scale';
import { useScrub } from './scrub';
import { useArrival } from './arrive';
import './charts.css';

export interface LinePoint { x: number; y: number; /** what the readout calls this reading, e.g. "Dec 8" */ label: string }
export interface LineGuide { y: number; /** written at the left, on the guide: "Start 225.0", "Goal 185" */ label: string }
export interface LineChartProps {
  /** stable name: the arrival is remembered under it, so the line draws in once a session */
  id: string;
  /** accessible name, e.g. "Weight, 15 weigh-ins, latest 224.6 lb" */
  label: string;
  /** the whole series, ascending x; readings outside the window are clipped and slide in on a range change */
  points: LinePoint[];
  /** the x window on show */
  window: readonly [number, number];
  /** the words under the plot, at their x: the range's first date and "Today". Nothing else stands there. */
  xLabels?: { x: number; label: string }[];
  /** a thin dim line to read the series against (the plan), with an optional direct label */
  compare?: { points: { x: number; y: number }[]; label?: string };
  /** faint labelled guides across the frame; each is drawn only when it falls inside it */
  guides?: LineGuide[];
  /** the empty state: a dashed ghost from `from` to `to` across the frame */
  ghost?: { from: number; to: number };
  format?: (y: number) => string;
  unit?: string;
  /** plot and the words under it together, px */
  height?: number;
  /** the reading under the finger (an index into `points`), or null when it lets go */
  onScrub?: (index: number | null) => void;
  className?: string;
}

const TOP = 26;      // the lane above the plot: the scrub tag rides here, clear of every stroke
const AXIS = 24;     // under the baseline: the range's first date and "Today"
const TAG_H = 22, TAG_PAD = 7, LABEL_H = 15;
/** how long an arrival plays once the edge has passed: the line, the dot landing, then the plan */
export const LINE_ARRIVAL = ms.slow + ms.fast + ms.fast;
const weight = bezier(ease.weight);
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));

interface View { x0: number; x1: number; y0: number; y1: number; /** how far a range change has come, 0 to 1 (weight) */ e: number }
/** Where a word stands relative to what it names: a guide's end and side, the latest reading's offset from its dot, the
 *  comparison's place along its line, a date under the plot. Worked out on a frame the chart is headed for. */
type Spot =
  | { kind: 'guide'; x: number; dy: number }
  | { kind: 'last'; dx: number; dy: number }
  | { kind: 'cmp'; at: number; d: number; off: number }
  | { kind: 'x'; at: number; text: string };

export function LineChart({ id, label, points, window: win, xLabels = [], compare, guides = [], ghost, format, unit = '', height = 264, onScrub, className = '' }: LineChartProps) {
  const fmt = format ?? ((v: number) => v.toFixed(1));
  // measured by an observer, never in the render: a chart seen before draws at once at its last width
  const [root, W, cw] = useWidth<HTMLDivElement>(id);
  const pw = Math.max(0, W), ph = Math.max(0, height - TOP - AXIS);

  // ---------- the frame: the window, and a round span that holds everything in it ----------
  const [x0, x1] = win;
  const vis = useMemo(() => { const a: number[] = []; points.forEach((p, i) => { if (p.x >= x0 && p.x <= x1) a.push(i); }); return a; }, [points, x0, x1]);
  const latest = vis.length ? vis[vis.length - 1] : -1;
  const target = useMemo((): Omit<View, 'e'> => {
    let lo = Infinity, hi = -Infinity;
    for (const i of vis) { lo = Math.min(lo, points[i].y); hi = Math.max(hi, points[i].y); }
    for (const c of compare?.points ?? []) if (c.x >= x0 && c.x <= x1) { lo = Math.min(lo, c.y); hi = Math.max(hi, c.y); }
    if (!vis.length && ghost) { lo = Math.min(ghost.from, ghost.to); hi = Math.max(ghost.from, ghost.to); }
    if (lo === Infinity) { lo = guides[0]?.y ?? 0; hi = lo + 1; }
    const span = hi - lo || 1;
    // a little air above and below the data; a guide at the very bottom (the goal) is a floor with nothing padded under it
    const floor = guides.some((g) => Math.abs(g.y - lo) < 1e-6);
    const d = niceDomain(floor ? lo : Math.max(lo >= 0 ? 0 : -Infinity, lo - span * 0.08), hi + span * 0.08);
    return { x0, x1, y0: d.y0, y1: d.y1 };
  }, [vis, points, compare, ghost, guides, x0, x1]);

  // ---------- range change: the frame holds, the data layer travels (settle, weight) ----------
  const [view, setView] = useState<View>({ ...target, e: 1 });
  const viewRef = useRef<View>({ ...target, e: 1 });
  // a range change in flight: the words ride it (Spot), those only one frame has go or come (charts.css, data-moving)
  const [moving, setMoving] = useState(false);
  // where the words stood on the frame the change left (as last drawn), to carry them from
  const shown = useRef(new Map<string, Spot>());
  const left = useRef(new Map<string, Spot>());
  useLayoutEffect(() => {
    const from = viewRef.current;
    const to: View = { x0: target.x0, x1: target.x1, y0: target.y0, y1: target.y1, e: 1 };
    const same = from.x0 === to.x0 && from.x1 === to.x1 && from.y0 === to.y0 && from.y1 === to.y1;
    if (same) { setMoving(false); return; }
    if (reducedMotion() || typeof requestAnimationFrame === 'undefined') { viewRef.current = to; setView(to); setMoving(false); return; }
    left.current = new Map(shown.current);
    setMoving(true);
    // the frame left, as the move's start (e 0): in this same render the words still stand where they stood
    const start = { ...from, e: 0 };
    viewRef.current = start; setView(start);
    let raf = 0, t0 = 0;
    const tick = (t: number) => {
      if (!t0) t0 = t;
      const k = Math.min(1, (t - t0) / ms.settle), e = weight(k);
      const v = k >= 1 ? to : { x0: from.x0 + (to.x0 - from.x0) * e, x1: from.x1 + (to.x1 - from.x1) * e, y0: from.y0 + (to.y0 - from.y0) * e, y1: from.y1 + (to.y1 - from.y1) * e, e };
      viewRef.current = v; setView(v);
      if (k < 1) raf = requestAnimationFrame(tick); else setMoving(false);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target.x0, target.x1, target.y0, target.y1]);

  // ---------- arrival: once a session, after any cut ----------
  useArrival(root, id, pw > 0, LINE_ARRIVAL + 80);

  // ---------- scrub ----------
  const sx = (x: number) => ((x - view.x0) / (view.x1 - view.x0 || 1)) * pw;
  const sy = (y: number) => TOP + (1 - (y - view.y0) / (view.y1 - view.y0 || 1)) * ph;
  const { hit, sel, byKey, handlers } = useScrub<HTMLDivElement>({
    order: vis, onScrub,
    indexAt: (clientX, el) => {
      if (!vis.length) return null;
      const px = clientX - el.getBoundingClientRect().left;
      let best = vis[0], bd = Infinity;
      for (const i of vis) { const d = Math.abs(sx(points[i].x) - px); if (d < bd) { bd = d; best = i; } }
      return best;
    },
  });
  const lastSel = useRef(latest);

  // ---------- geometry ----------
  const main: Pt[] = points.map((p) => [sx(p.x), sy(p.y)] as const);
  const cmpAll = compare?.points ?? [];
  const cmp: Pt[] = cmpAll.map((p) => [sx(p.x), sy(p.y)] as const);
  const path = (pts: Pt[]) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('');
  const cur = sel != null && vis.includes(sel) ? sel : latest;
  if (cur >= 0) lastSel.current = cur;
  const scrubbing = sel != null && cur === sel;
  const mark = lastSel.current >= 0 && lastSel.current < points.length ? main[lastSel.current] : null;
  const base = TOP + ph;
  const empty = !vis.length;

  // ---------- the words ----------
  // Where each word stands is decided on the frame the chart is headed for (the target), never on a frame of a range
  // change in flight, and it keeps that place relative to what it names: during the move it rides its point, its guide
  // or its line on the line's own clock, and it never jumps. The rules: a word stands inside the plot, off every stroke,
  // off the other words, never across a guide, and never within 24 px of a point it does not name (the latest reading).
  const tx = (x: number) => ((x - target.x0) / (target.x1 - target.x0 || 1)) * pw;
  const ty = (y: number) => TOP + (1 - (y - target.y0) / (target.y1 - target.y0 || 1)) * ph;
  const mainT: Pt[] = points.map((p) => [tx(p.x), ty(p.y)] as const);
  const cmpT: Pt[] = cmpAll.map((p) => [tx(p.x), ty(p.y)] as const);
  const ghostT: Pt[] = empty && ghost ? [[0, ty(ghost.from)], [pw, ty(ghost.to)]] : [];
  const dotT: Pt | null = latest >= 0 ? mainT[latest] : null;
  const taken: Box[] = [];
  const guideYs = guides.filter((g) => g.y >= target.y0 - 1e-6 && g.y <= target.y1 + 1e-6).map((g) => ty(g.y));
  const clearOfStrokes = (b: Box, pad = 3) => !touches(mainT, b, pad) && !(cmpT.length > 1 && touches(cmpT, b, 2)) && !(ghostT.length && touches(ghostT, b, 2));
  const inPlot = (b: Box) => b.x >= 0 && b.x + b.w <= pw + 0.5 && b.y >= TOP - 2 && b.y + b.h <= base;
  // words that share a line keep 24 px between them, so two words never read as one ("224.6  Start 225.0")
  const apart = (b: Box, gap = 24) => !taken.some((t) => b.x < t.x + t.w + gap && b.x + b.w + gap > t.x && b.y < t.y + t.h + 2 && b.y + b.h + 2 > t.y);
  const offGuides = (b: Box) => !guideYs.some((y) => y > b.y + 1 && y < b.y + b.h - 1);
  /** 24 px or more from the latest reading's dot: a word never stands by a point it does not name */
  const farFromDot = (b: Box) => !dotT || Math.hypot(Math.max(b.x - dotT[0], 0, dotT[0] - (b.x + b.w)), Math.max(b.y - dotT[1], 0, dotT[1] - (b.y + b.h))) >= 24;
  const free = (b: Box, pad = 3, gap = 24) => inPlot(b) && clearOfStrokes(b, pad) && apart(b, gap) && offGuides(b);
  const first = (tries: Box[]) => tries.find((b) => free(b)) ?? null;

  // the latest reading, said beside its dot: to its right when there is room for the word and 8 px more, otherwise to
  // its left; above or below it only when neither side is clear. Kept as an offset from the dot.
  let last: { dx: number; dy: number; w: number; text: string } | null = null;
  if (latest >= 0 && pw > 0 && dotT) {
    const text = fmt(points[latest].y), w = text.length * cw;
    const [px, py] = dotT;
    const right: Box = { x: px + 9, y: py - LABEL_H / 2, w, h: LABEL_H }, left: Box = { x: px - 9 - w, y: py - LABEL_H / 2, w, h: LABEL_H };
    const roomRight = pw - (px + 9) >= w + 8;
    const tries: Box[] = roomRight ? [right, left] : [left, right];
    const mid = clamp(px - w / 2, 0, pw - w);
    for (let g = 8; g <= 32; g += 6) tries.push({ x: mid, y: py - g - LABEL_H, w, h: LABEL_H }, { x: mid, y: py + g, w, h: LABEL_H });
    const box = first(tries) ?? (roomRight ? right : left);
    last = { dx: box.x - px, dy: box.y - py, w, text };
    taken.push(box);
  }

  // a guide's words are pinned to an end of the guide, the left one first, on whichever side of it is clear; never by
  // the latest reading. Kept as an end and a side, so the words ride their guide.
  const guideLabels: { y: number; at: { left: boolean; above: boolean } | null; text: string; w: number }[] = [];
  for (const g of guides) {
    if (g.y < target.y0 - 1e-6 || g.y > target.y1 + 1e-6) continue;
    const gy = ty(g.y), w = g.label.length * cw;
    const spot = (left: boolean, above: boolean): Box => ({ x: left ? 0 : pw - w, y: above ? gy - LABEL_H - 4 : gy + 4, w, h: LABEL_H });
    const order = [[true, true], [true, false], [false, true], [false, false]] as const;
    let at = order.find(([l, a]) => { const b = spot(l, a); return free(b) && farFromDot(b); });
    // a narrow phone: no end keeps 24 px from the other words on its line, so 16 will do before a stroke is crossed
    at ??= order.find(([l, a]) => { const b = spot(l, a); return free(b, 3, 16) && farFromDot(b); });
    // nowhere clear of the strokes: the first end that is at least away from the dot and the other words
    at ??= order.find(([l, a]) => { const b = spot(l, a); return inPlot(b) && apart(b, 16) && farFromDot(b); });
    if (at) taken.push(spot(at[0], at[1]));
    guideLabels.push({ y: sy(g.y), at: at ? { left: at[0], above: at[1] } : null, text: g.label, w });
  }

  // the comparison's own word, riding above it part of the way along what the window shows of it
  let cmpAt: { k: number; d: number; falls: boolean } | null = null;
  const alongOf = (line: Pt[]) => {
    const seen = line.filter(([x]) => x >= -0.5 && x <= pw + 0.5);
    if (seen.length < 2) return null;
    return (k: number): Pt => {
      const x = seen[0][0] + (seen[seen.length - 1][0] - seen[0][0]) * k;
      const j = Math.max(1, seen.findIndex(([sx1]) => sx1 >= x));
      const [ax, ay] = seen[j - 1], [bx, by] = seen[j];
      return [x, ay + ((by - ay) * (x - ax)) / (bx - ax || 1)];
    };
  };
  const cmpW = compare?.label ? compare.label.length * cw : 0;
  if (compare?.label && cmpT.length > 1 && !empty) {
    const along = alongOf(cmpT);
    const seen = cmpT.filter(([x]) => x >= -0.5 && x <= pw + 0.5);
    if (along) {
      const falls = seen[seen.length - 1][1] >= seen[0][1];
      outer: for (const k of [0.62, 0.45, 0.8, 0.3]) {
        const [x, y] = along(k);
        for (const d of [0, 3, 6, 9]) {
          const b: Box = { x: falls ? x + 6 : x - cmpW - 6, y: y - LABEL_H - 5 - d, w: cmpW, h: LABEL_H };
          if (free(b) && farFromDot(b)) { cmpAt = { k, d, falls }; taken.push(b); break outer; }
        }
      }
    }
  }

  // under the plot: the first date at the left, "Today" under today, at least 24 px apart; closer than that and the
  // first date gives way. Which words stand is decided on the target; where, on the frame in flight, so each rides
  // its date on the line's clock.
  const under = xLabels.filter((t) => t.x >= target.x0 - 1e-6 && t.x <= target.x1 + 1e-6).map((t) => {
    const w = t.label.length * cw;
    return { ...t, w, at: clamp(tx(t.x) - w / 2, 0, pw - w), left: clamp(sx(t.x) - w / 2, 0, pw - w) };
  });
  for (let i = under.length - 2; i >= 0; i--) if (under[i].at + under[i].w + 24 > under[i + 1].at) under.splice(i, 1);

  // the tag: only under a finger, in the lane above the plot, straight above the reading; it never hops
  const tag = (() => {
    if (cur < 0 || pw <= 0) return null;
    const text = fmt(points[cur].y), date = points[cur].label;
    const w = (text.length + date.length + 1) * cw + TAG_PAD * 2;
    return { x: clamp(main[cur][0] - w / 2, 0, pw - w), w, text, date };
  })();

  // where each word stands on the frame the chart is headed for, relative to what it names
  const spots = new Map<string, Spot>();
  for (const g of guideLabels) if (g.at) spots.set(`g:${g.text}`, { kind: 'guide', x: g.at.left ? 0 : pw - g.w, dy: g.at.above ? -LABEL_H - 4 : 4 });
  // the comparison's word is kept on a day of its line (not a share of what the window shows of it), so it rides the
  // line exactly while the window changes
  if (cmpAt) {
    const along = alongOf(cmpT);
    if (along) {
      const [x] = along(cmpAt.k);
      spots.set('cmp', { kind: 'cmp', at: target.x0 + (x / (pw || 1)) * (target.x1 - target.x0), d: cmpAt.d, off: cmpAt.falls ? 6 : -cmpW - 6 });
    }
  }
  if (last) spots.set('last', { kind: 'last', dx: last.dx, dy: last.dy });
  for (const t of under) spots.set(`x:${t.label}`, { kind: 'x', at: t.x, text: t.label });
  // a range change asked for in this render, before its move has started: the words still stand where they stood
  const pending = !moving && (view.x0 !== target.x0 || view.x1 !== target.x1 || view.y0 !== target.y0 || view.y1 !== target.y1);
  const flying = moving || pending;
  const spotsNow = useRef(spots);
  spotsNow.current = spots;
  useLayoutEffect(() => { if (!flying) shown.current = spotsNow.current; });

  // every word where it stands in this frame. In flight each rides what it names, and its place relative to it goes
  // from where it stood on the frame left to where it stands on the frame reached, on the line's own clock (e). A word
  // only the frame left has goes at once (charts.css, .is-going); one only the frame reached has comes as the line
  // lands (.is-coming, until the line is nine tenths there). One that meets another word in flight is hidden at once.
  const e = moving ? view.e : pending ? 0 : 1;
  const was = moving ? left.current : pending ? shown.current : spots;
  const mix = (a: number, b: number) => a + (b - a) * e;
  type Word = { key: string; cls: string; x: number; y: number; w: number; text: string; hit?: boolean };
  const words: Word[] = [];
  /** the comparison line's value on a day (between its readings) */
  const cmpAtDay = (d: number) => {
    const c = cmpAll;
    if (!c.length) return 0;
    if (d <= c[0].x) return c[0].y;
    for (let i = 1; i < c.length; i++) if (d <= c[i].x) return c[i - 1].y + ((c[i].y - c[i - 1].y) * (d - c[i - 1].x)) / (c[i].x - c[i - 1].x || 1);
    return c[c.length - 1].y;
  };
  const state = (k: string) => (!spots.has(k) ? ' is-going' : !was.has(k) && e < 0.9 ? ' is-coming' : '');
  // one order for every frame (the words of guides, the comparison, the latest reading, the dates; each by its text), so
  // a word is never moved in the document, which would cut its fade short
  const RANK: Record<Spot['kind'], number> = { guide: 0, cmp: 1, last: 2, x: 3 };
  const keys = [...new Set([...spots.keys(), ...(flying ? was.keys() : [])])].sort((a, b) => {
    const ka = (spots.get(a) ?? was.get(a))!.kind, kb = (spots.get(b) ?? was.get(b))!.kind;
    return RANK[ka] - RANK[kb] || (a < b ? -1 : a > b ? 1 : 0);
  });
  for (const k of keys) {
    const to = spots.get(k) ?? was.get(k)!, from = was.get(k) ?? to;
    if (to.kind === 'guide' && from.kind === 'guide') {
      const text = k.slice(2), g = guides.find((x) => x.label === text);
      if (!g) continue;
      words.push({ key: k, cls: `chart-label${state(k)}`, x: mix(from.x, to.x), y: sy(g.y) + mix(from.dy, to.dy), w: text.length * cw, text });
    } else if (to.kind === 'last' && from.kind === 'last' && latest >= 0 && main[latest]) {
      const text = fmt(points[latest].y);
      words.push({ key: k, cls: `chart-last${state(k)}`, x: main[latest][0] + mix(from.dx, to.dx), y: main[latest][1] + mix(from.dy, to.dy), w: text.length * cw, text });
    } else if (to.kind === 'cmp' && from.kind === 'cmp' && compare?.label) {
      const day = mix(from.at, to.at);
      words.push({ key: k, cls: `chart-label is-dim chart-late${state(k)}`, x: sx(day) + mix(from.off, to.off), y: sy(cmpAtDay(day)) - LABEL_H - 5 - mix(from.d, to.d), w: cmpW, text: compare.label });
    } else if (to.kind === 'x') {
      // a date rides its own day on the frame in flight
      const w = to.text.length * cw;
      words.push({ key: k, cls: `chart-x${state(k)}`, x: clamp(sx(to.at) - w / 2, 0, pw - w), y: base + 7, w, text: to.text });
    }
  }
  if (flying) {
    // a word that is going or coming gives way, as soon as another comes within the 24 px words keep between them (two
    // words never read as one); only it is hidden, never the word that stays. Two that stay hide when they touch.
    const passing = (w: { cls: string }) => /is-going|is-coming/.test(w.cls);
    const near = (a: Word, b: Word, gap: number) => a.x < b.x + b.w + gap && a.x + a.w + gap > b.x && a.y < b.y + LABEL_H && a.y + LABEL_H > b.y;
    for (let i = 0; i < words.length; i++) for (let j = i + 1; j < words.length; j++) {
      const a = words[i], b = words[j];
      if (passing(a) || passing(b)) { if (near(a, b, 24)) { if (passing(a)) a.hit = true; if (passing(b)) b.hit = true; } }
      else if (near(a, b, 2)) a.hit = b.hit = true;
    }
  }

  const live = byKey && sel != null ? `${points[sel].label}, ${fmt(points[sel].y)}${unit ? ` ${unit}` : ''}` : '';
  return (
    <div ref={root} className={`chart ${className}`} style={{ height } as CSSProperties} data-scrub={scrubbing ? '' : undefined} data-moving={moving ? '' : undefined} role="group" aria-label={label}>
      {pw > 0 && (
        <>
          <svg className="chart-svg" width={pw} height={height} viewBox={`0 0 ${pw} ${height}`} aria-hidden="true" focusable="false">
            <defs>
              <clipPath id={`${id}-clip`}><rect x={-1} y={0} width={pw + 2} height={base + 1} /></clipPath>
              {/* the line warms along time, deep amber in the past to the lamp's core at the latest reading; a wash of the
                  same light fades down beneath it */}
              <linearGradient id={`${id}-ink`} gradientUnits="userSpaceOnUse" x1={0} y1={0} x2={pw} y2={0}>
                <stop offset="0" className="chart-ink-0" /><stop offset="0.6" className="chart-ink-1" /><stop offset="1" className="chart-ink-2" />
              </linearGradient>
              <linearGradient id={`${id}-wash`} x1={0} y1={0} x2={0} y2={1}>
                <stop offset="0" className="chart-wash-0" /><stop offset="1" className="chart-wash-1" />
              </linearGradient>
            </defs>
            <line className="chart-rule is-base" x1={0} x2={pw} y1={base} y2={base} />
            {guideLabels.map((g) => <line key={g.text} className="chart-guide" x1={0} x2={pw} y1={g.y} y2={g.y} />)}
            <g clipPath={`url(#${id}-clip)`}>
              {empty && ghost && <line className="chart-ghost" x1={0} x2={pw} y1={sy(ghost.from)} y2={sy(ghost.to)} />}
              {!empty && cmp.length > 1 && <path className="chart-compare chart-late" d={path(cmp)} />}
              {!empty && main.length > 1 && <path className="chart-area chart-late" fill={`url(#${id}-wash)`}
                d={`${path(main)} L${main[main.length - 1][0]},${base} L${main[0][0]},${base} Z`} />}
              {main.length > 1 && <path className="chart-line" d={path(main)} pathLength={1} style={{ stroke: `url(#${id}-ink)` }} />}
            </g>
            {mark && <line className="chart-hair" x1={mark[0]} x2={mark[0]} y1={TAG_H} y2={base} />}
            {mark && <circle className="chart-pin" cx={mark[0]} cy={mark[1]} r={4} />}
            {latest >= 0 && <circle className="chart-now" cx={main[latest][0]} cy={main[latest][1]} r={4.5} />}
          </svg>

          <div className="chart-text" aria-hidden="true">
            {words.map((w) => <span key={w.key} className={`${w.cls} t-data-s${w.hit ? ' is-hit' : ''}`} style={{ left: w.x, top: w.y }}>{w.text}</span>)}
            {tag && (
              <span className="chart-tag t-data-s" style={{ transform: `translate3d(${tag.x.toFixed(1)}px, 0, 0)`, width: tag.w }}>
                <span className="chart-tag-in"><span className="chart-tag-date">{tag.date}</span>{tag.text}</span>
              </span>
            )}
          </div>

          <div ref={hit} className="chart-hit" style={{ width: pw, height }}
            {...(vis.length ? { tabIndex: 0, role: 'application', 'aria-label': `${label}. Arrow keys step through the readings.` } : { 'aria-hidden': true })}
            {...handlers} />
        </>
      )}
      <p className="sr-only" aria-live="polite">{live}</p>
    </div>
  );
}
