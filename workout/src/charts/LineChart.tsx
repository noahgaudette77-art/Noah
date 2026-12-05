// The report line (DESIGN.md sections 6 and 8: "Report-style charts that draw in and scrub"; taste board 7, 21, 22).
//
// The furniture is gone: no y-axis column, no gridlines, no ticks. The line takes the full width. What stays is the
// least that reads it: a baseline; one or two faint labelled guides (the start weight and the goal, each drawn only
// when it falls inside the frame), their words at the left in Martian Mono; the range's first date and "Today" under
// the plot; one 2 px bone line with the latest reading as an amber dot, its value written beside it; an optional thin
// dim comparison (the plan) labelled on its own stroke.
//
//   arrival      first reveal in a session only (arrive.ts): the frame stands through the cut; once the edge has
//                passed the line draws (slow, weight), the dot lands at its end, then the plan comes up (fast)
//   range change the frame holds; the line, the guides and the dot move (settle, weight)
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

interface View { x0: number; x1: number; y0: number; y1: number }

export function LineChart({ id, label, points, window: win, xLabels = [], compare, guides = [], ghost, format, unit = '', height = 264, onScrub, className = '' }: LineChartProps) {
  const fmt = format ?? ((v: number) => v.toFixed(1));
  // measured by an observer, never in the render: a chart seen before draws at once at its last width
  const [root, W, cw] = useWidth<HTMLDivElement>(id);
  const pw = Math.max(0, W), ph = Math.max(0, height - TOP - AXIS);

  // ---------- the frame: the window, and a round span that holds everything in it ----------
  const [x0, x1] = win;
  const vis = useMemo(() => { const a: number[] = []; points.forEach((p, i) => { if (p.x >= x0 && p.x <= x1) a.push(i); }); return a; }, [points, x0, x1]);
  const latest = vis.length ? vis[vis.length - 1] : -1;
  const target = useMemo(() => {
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
  const [view, setView] = useState<View>(target);
  const viewRef = useRef<View>(target);
  useLayoutEffect(() => {
    const from = viewRef.current;
    const to: View = { x0: target.x0, x1: target.x1, y0: target.y0, y1: target.y1 };
    const same = from.x0 === to.x0 && from.x1 === to.x1 && from.y0 === to.y0 && from.y1 === to.y1;
    if (same) return;
    if (reducedMotion() || typeof requestAnimationFrame === 'undefined') { viewRef.current = to; setView(to); return; }
    let raf = 0, t0 = 0;
    const tick = (t: number) => {
      if (!t0) t0 = t;
      const k = Math.min(1, (t - t0) / ms.settle), e = weight(k);
      const v = k >= 1 ? to : { x0: from.x0 + (to.x0 - from.x0) * e, x1: from.x1 + (to.x1 - from.x1) * e, y0: from.y0 + (to.y0 - from.y0) * e, y1: from.y1 + (to.y1 - from.y1) * e };
      viewRef.current = v; setView(v);
      if (k < 1) raf = requestAnimationFrame(tick);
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
  const ghostLine: Pt[] = empty && ghost ? [[0, sy(ghost.from)], [pw, sy(ghost.to)]] : [];

  // where words may stand: inside the plot, off every stroke, off each other, never across a guide
  const taken: Box[] = [];
  const guideYs = guides.filter((g) => g.y >= target.y0 - 1e-6 && g.y <= target.y1 + 1e-6).map((g) => sy(g.y));
  const free = (b: Box, pad = 3) => b.x >= 0 && b.x + b.w <= pw + 0.5 && b.y >= TOP - 2 && b.y + b.h <= base && !touches(main, b, pad)
    && !(cmp.length > 1 && touches(cmp, b, 2)) && !(ghostLine.length && touches(ghostLine, b, 2))
    && !taken.some((t) => b.x < t.x + t.w + 16 && b.x + b.w + 16 > t.x && b.y < t.y + t.h + 2 && b.y + b.h + 2 > t.y)
    && !guideYs.some((y) => y > b.y + 1 && y < b.y + b.h - 1);
  const first = (tries: Box[]) => tries.find((b) => free(b)) ?? null;

  // the latest reading, said beside its dot: to the right when the road ahead is clear, else above, else below
  let last: { box: Box; text: string } | null = null;
  if (latest >= 0 && pw > 0) {
    const text = fmt(points[latest].y), w = text.length * cw;
    const [px, py] = main[latest];
    const mid = clamp(px - w / 2, 0, pw - w);
    const tries: Box[] = [{ x: px + 9, y: py - LABEL_H / 2, w, h: LABEL_H }];
    // then a step at a time away from the dot: above, below, beside it a little higher or lower, the left side last
    for (let g = 8; g <= 32; g += 6) tries.push({ x: mid, y: py - g - LABEL_H, w, h: LABEL_H }, { x: mid, y: py + g, w, h: LABEL_H },
      { x: px + 9, y: py - g - LABEL_H / 2, w, h: LABEL_H }, { x: px + 9, y: py + g - LABEL_H / 2, w, h: LABEL_H });
    tries.push({ x: px - 9 - w, y: py - LABEL_H / 2, w, h: LABEL_H });
    const box = first(tries);
    if (box) { last = { box, text }; taken.push(box); }
  }

  // the guides' words ride their own guide, as far left as they can: on it at the left edge, unless the data starts
  // there (it often does: the line begins at the start weight), then the first clear stretch along it, above or below
  const guideLabels: { y: number; box: Box | null; text: string }[] = [];
  for (const g of guides) {
    if (g.y < target.y0 - 1e-6 || g.y > target.y1 + 1e-6) continue;
    const gy = sy(g.y), w = g.label.length * cw;
    const tries: Box[] = [];
    for (let x = 0; x <= pw - w; x += 12) tries.push({ x, y: gy - LABEL_H - 4, w, h: LABEL_H }, { x, y: gy + 4, w, h: LABEL_H });
    tries.push({ x: pw - w, y: gy - LABEL_H - 4, w, h: LABEL_H }, { x: pw - w, y: gy + 4, w, h: LABEL_H });
    const box = first(tries);
    if (box) taken.push(box);
    guideLabels.push({ y: gy, box, text: g.label });
  }

  // the comparison's own word, riding above it part of the way along what the window shows of it
  let cmpBox: Box | null = null;
  if (compare?.label && cmp.length > 1 && !empty) {
    const w = compare.label.length * cw;
    const seen = cmp.filter(([x]) => x >= -0.5 && x <= pw + 0.5);
    if (seen.length > 1) {
      const along = (k: number): Pt => {
        const x = seen[0][0] + (seen[seen.length - 1][0] - seen[0][0]) * k;
        const j = Math.max(1, seen.findIndex(([sx1]) => sx1 >= x));
        const [ax, ay] = seen[j - 1], [bx, by] = seen[j];
        return [x, ay + ((by - ay) * (x - ax)) / (bx - ax || 1)];
      };
      const falls = seen[seen.length - 1][1] >= seen[0][1];
      for (const k of [0.62, 0.45, 0.8, 0.3]) {
        const [x, y] = along(k);
        cmpBox = first([0, 3, 6, 9].map((d) => ({ x: falls ? x + 6 : x - w - 6, y: y - LABEL_H - 5 - d, w, h: LABEL_H })));
        if (cmpBox) { taken.push(cmpBox); break; }
      }
    }
  }

  // under the plot: the first date at the left, "Today" under today. When they would touch, "Today" steps right by up
  // to half its width; further than that and the first date gives way.
  const under = xLabels.filter((t) => t.x >= target.x0 - 1e-6 && t.x <= target.x1 + 1e-6).map((t) => {
    const w = t.label.length * cw, c = ((t.x - target.x0) / (target.x1 - target.x0 || 1)) * pw;
    return { ...t, left: clamp(c - w / 2, 0, pw - w), w };
  });
  for (let i = under.length - 2; i >= 0; i--) {
    const a = under[i], b = under[i + 1], room = a.left + a.w + 12;
    if (room <= b.left) continue;
    if (room - b.left <= b.w / 2 && room + b.w <= pw) b.left = room; else under.splice(i, 1);
  }

  // the tag: only under a finger, in the lane above the plot, straight above the reading; it never hops
  const tag = (() => {
    if (cur < 0 || pw <= 0) return null;
    const text = fmt(points[cur].y), date = points[cur].label;
    const w = (text.length + date.length + 1) * cw + TAG_PAD * 2;
    return { x: clamp(main[cur][0] - w / 2, 0, pw - w), w, text, date };
  })();

  const live = byKey && sel != null ? `${points[sel].label}, ${fmt(points[sel].y)}${unit ? ` ${unit}` : ''}` : '';
  return (
    <div ref={root} className={`chart ${className}`} style={{ height } as CSSProperties} data-scrub={scrubbing ? '' : undefined} role="group" aria-label={label}>
      {pw > 0 && (
        <>
          <svg className="chart-svg" width={pw} height={height} viewBox={`0 0 ${pw} ${height}`} aria-hidden="true" focusable="false">
            <defs><clipPath id={`${id}-clip`}><rect x={-1} y={0} width={pw + 2} height={base + 1} /></clipPath></defs>
            <line className="chart-rule is-base" x1={0} x2={pw} y1={base} y2={base} />
            {guideLabels.map((g) => <line key={g.text} className="chart-guide" x1={0} x2={pw} y1={g.y} y2={g.y} />)}
            <g clipPath={`url(#${id}-clip)`}>
              {empty && ghost && <line className="chart-ghost" x1={0} x2={pw} y1={sy(ghost.from)} y2={sy(ghost.to)} />}
              {!empty && cmp.length > 1 && <path className="chart-compare chart-late" d={path(cmp)} />}
              {main.length > 1 && <path className="chart-line" d={path(main)} pathLength={1} />}
            </g>
            {mark && <line className="chart-hair" x1={mark[0]} x2={mark[0]} y1={TAG_H} y2={base} />}
            {mark && <circle className="chart-pin" cx={mark[0]} cy={mark[1]} r={4} />}
            {latest >= 0 && <circle className="chart-now" cx={main[latest][0]} cy={main[latest][1]} r={4.5} />}
          </svg>

          <div className="chart-text" aria-hidden="true">
            {guideLabels.map((g) => g.box && <span key={g.text} className="chart-label t-data-s" style={{ left: g.box.x, top: g.box.y }}>{g.text}</span>)}
            {cmpBox && <span className="chart-label is-dim chart-late t-data-s" style={{ left: cmpBox.x, top: cmpBox.y }}>{compare!.label}</span>}
            {last && <span className="chart-last t-data-s" style={{ left: last.box.x, top: last.box.y }}>{last.text}</span>}
            {under.map((t) => <span key={t.label} className="chart-x t-data-s" style={{ left: t.left, top: base + 7 }}>{t.label}</span>)}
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
