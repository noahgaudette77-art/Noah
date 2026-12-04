// The report line (DESIGN.md sections 6 and 8: "Report-style charts that draw in and scrub").
//
// A frame of five hairline rules that never moves, tick values outside the plot in Martian Mono, one 2 px bone
// line, an optional thin dim comparison, the goal as a dashed hairline, and the latest reading as an amber dot
// with its value in a bone tag. The tag never touches the stroke and never leaves the plot.
//
//   arrival      first reveal in a session only: rules and labels stagger, the line draws, the dot stamps
//   range change the frame holds; the line, the tick values and the tag move (settle, weight)
//   scrub        a finger, a pointer or the arrow keys: a hairline snaps to the nearest reading and the tag rides it
//   empty        the same frame with a dashed ghost from start to goal
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Odometer, bezier, firstReveal, onScreen } from '../motion/Odometer';
import { STAGGER_MAX, STAGGER_STEP, ease, ms, reducedMotion } from '../motion/tokens';
import { RULES, labelStride, monoWidth, niceDomain, touches, useWidth, type Box, type Pt } from './scale';
import { useScrub } from './scrub';
import { useOnStage } from '../motion/route';
import './charts.css';

export interface LinePoint { x: number; y: number; /** what the readout calls this reading, e.g. "Dec 8" */ label: string }
export interface XTick { x: number; label?: string }
export interface LineChartProps {
  /** stable name: the arrival is remembered under it, so the line draws in once a session */
  id: string;
  /** accessible name, e.g. "Weight, 15 weigh-ins, latest 224.6 lb" */
  label: string;
  /** the whole series, ascending x; readings outside the window are clipped and slide in on a range change */
  points: LinePoint[];
  /** the x window on show */
  window: readonly [number, number];
  /** tick marks along the bottom; a tick with a label may print it (labels are thinned to fit) */
  xTicks: XTick[];
  /** a thin dim line to read the series against (the plan), with an optional direct label */
  compare?: { points: { x: number; y: number }[]; label?: string };
  /** a dashed hairline, drawn when it falls inside the frame */
  goal?: { y: number; label: string };
  /** the empty state: a dashed ghost from `from` to `to` across the frame */
  ghost?: { from: number; to: number; fromLabel: string; toLabel: string };
  format?: (y: number) => string;
  unit?: string;
  /** plot and bottom axis together, px */
  height?: number;
  /** the reading under the finger (an index into `points`), or null when it lets go */
  onScrub?: (index: number | null) => void;
  className?: string;
}

const GUTTER = 40;   // right: the y values, outside the plot
const TOP = 26;      // the lane above the top rule: the scrub tag rides here, clear of every stroke
const AXIS = 28;     // bottom: tick marks and their labels
const TAG_H = 22, TAG_PAD = 7, LABEL_H = 15;
const weight = bezier(ease.weight);
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));

interface View { x0: number; x1: number; y0: number; y1: number }

export function LineChart({ id, label, points, window: win, xTicks, compare, goal, ghost, format, unit = '', height = 264, onScrub, className = '' }: LineChartProps) {
  const fmt = format ?? ((v: number) => v.toFixed(1));
  const [root, W] = useWidth<HTMLDivElement>();
  const pw = Math.max(0, W - GUTTER), ph = height - TOP - AXIS;
  const [cw, setCw] = useState(7.2);
  useLayoutEffect(() => { if (root.current) { const w = monoWidth(root.current); if (Math.abs(w - cw) > 0.05) setCw(w); } });

  // ---------- the frame: the window, and four round intervals that hold everything in it ----------
  const [x0, x1] = win;
  const vis = useMemo(() => { const a: number[] = []; points.forEach((p, i) => { if (p.x >= x0 && p.x <= x1) a.push(i); }); return a; }, [points, x0, x1]);
  const latest = vis.length ? vis[vis.length - 1] : -1;
  const target = useMemo(() => {
    let lo = Infinity, hi = -Infinity;
    for (const i of vis) { lo = Math.min(lo, points[i].y); hi = Math.max(hi, points[i].y); }
    for (const c of compare?.points ?? []) if (c.x >= x0 && c.x <= x1) { lo = Math.min(lo, c.y); hi = Math.max(hi, c.y); }
    if (!vis.length && ghost) { lo = Math.min(ghost.from, ghost.to); hi = Math.max(ghost.from, ghost.to); }
    if (lo === Infinity) { lo = goal?.y ?? 0; hi = lo + 1; }
    const span = hi - lo || 1;
    // a little air above and below; the goal is a floor, so nothing is padded under it
    const d = niceDomain(goal && lo <= goal.y + 1e-6 ? lo : Math.max(lo >= 0 ? 0 : -Infinity, lo - span * 0.06), hi + span * 0.06);
    return { x0, x1, y0: d.y0, y1: d.y1, step: d.step, decimals: d.decimals };
  }, [vis, points, compare, ghost, goal, x0, x1]);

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

  // ---------- arrival: once a session, and only if the chart is on screen when it mounts ----------
  const [arriving, setArriving] = useState(false);
  const decided = useRef(false);
  const onStage = useOnStage();
  useLayoutEffect(() => {
    if (decided.current || !onStage || !W || !root.current) return;
    decided.current = true;
    const fresh = firstReveal(id);
    if (fresh && !reducedMotion() && onScreen(root.current)) setArriving(true);
  }, [W, id, onStage]);
  const drawMs = points.length > 8 ? ms.cinematic : ms.slow;
  const lineAt = STAGGER_MAX * STAGGER_STEP * 1000;
  useEffect(() => {
    if (!arriving) return;
    const t = setTimeout(() => setArriving(false), lineAt + drawMs + ms.instant + ms.base + 80);
    return () => clearTimeout(t);
  }, [arriving, drawMs, lineAt]);

  // ---------- scrub ----------
  const sx = (x: number) => ((x - view.x0) / (view.x1 - view.x0 || 1)) * pw;
  const sy = (y: number) => TOP + (1 - (y - view.y0) / (view.y1 - view.y0 || 1)) * ph;
  const { hit, sel, returning, byKey, handlers } = useScrub<HTMLDivElement>({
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

  // the tag: one tag. It rests on the latest reading and rides the finger; it never touches the stroke or leaves the plot
  const place = (i: number, withDate: boolean): { box: Box; text: string; date: string } | null => {
    if (i < 0 || pw <= 0) return null;
    const text = fmt(points[i].y), date = withDate ? points[i].label : '';
    const w = (text.length + (date ? date.length + 1 : 0)) * cw + TAG_PAD * 2;
    const [px, py] = main[i];
    const cx = clamp(px - w / 2, 0, pw - w);
    // under a finger the tag rides the lane along the top, straight above the reading: it never hops
    if (withDate) return { box: { x: cx, y: 0, w, h: TAG_H }, text, date };
    // at rest: beside the latest reading when the road ahead is clear, else above it, else below
    const fits = (b: Box, strict: boolean) => b.y >= TOP && b.y + b.h <= TOP + ph && b.x >= 0 && b.x + b.w <= pw && !touches(main, b, 4) && !(strict && cmp.length > 1 && touches(cmp, b, 2));
    const tries: Box[] = [];
    const beside = { x: px + 11, y: clamp(py - TAG_H / 2, TOP, TOP + ph - TAG_H), w, h: TAG_H };
    if (fits(beside, true)) tries.push(beside);
    for (let g = 10; g < ph; g += 6) tries.push({ x: cx, y: py - g - TAG_H, w, h: TAG_H });
    for (let g = 10; g < ph; g += 6) tries.push({ x: cx, y: py + g, w, h: TAG_H });
    const box = tries.find((t) => fits(t, false)) ?? { x: cx, y: clamp(py - 10 - TAG_H, TOP, TOP + ph - TAG_H), w, h: TAG_H };
    return { box, text, date };
  };
  const rest = place(latest, false);
  const tag = scrubbing ? place(cur, true) : rest;
  const ruleYs = Array.from({ length: RULES }, (_, i) => TOP + (ph * i) / (RULES - 1));
  // the direct labels keep clear of where the tag rests (they do not move while a finger scrubs)
  const taken: Box[] = rest ? [rest.box] : [];
  const empty = !vis.length;
  const ghostLine: Pt[] = empty && ghost ? [[0, sy(ghost.from)], [pw, sy(ghost.to)]] : [];
  const free = (b: Box) => b.x >= 0 && b.x + b.w <= pw + 0.5 && b.y >= TOP && b.y + b.h <= TOP + ph && !touches(main, b, 3) && !(cmp.length > 1 && touches(cmp, b, 2)) && !(ghostLine.length && touches(ghostLine, b, 3))
    && !taken.some((t) => b.x < t.x + t.w + 4 && b.x + b.w + 4 > t.x && b.y < t.y + t.h + 2 && b.y + b.h + 2 > t.y)
    && !ruleYs.some((y) => y > b.y + 1 && y < b.y + b.h - 1); // words never sit on a rule
  /** the first clear spot for a label, nudging away from `y` in `dir` until it clears the rules and the strokes */
  const seek = (x: number, y: number, w: number, dir: 1 | -1): Box | null => {
    for (let k = 0; k <= 30; k += 3) { const b = { x, y: y + dir * k, w, h: LABEL_H }; if (free(b)) return b; }
    return null;
  };

  const goalY = goal ? sy(goal.y) : null;
  const goalOn = goal != null && goal.y >= target.y0 - 1e-6 && goal.y <= target.y1 + 1e-6;
  let goalBox: Box | null = null;
  if (goalOn && goalY != null) {
    const w = goal!.label.length * cw;
    goalBox = seek(pw - w, goalY - LABEL_H - 3, w, -1) ?? seek(0, goalY - LABEL_H - 3, w, -1) ?? seek(pw - w, goalY + 4, w, 1) ?? seek(0, goalY + 4, w, 1);
    if (goalBox) taken.push(goalBox);
  }
  let cmpBox: Box | null = null;
  if (compare?.label && cmp.length > 1 && !empty) {
    const w = compare.label.length * cw;
    // a direct label rides above the comparison, part of the way along what the window shows of it
    const seen = cmp.filter(([x]) => x >= -0.5 && x <= pw + 0.5);
    if (seen.length > 1) {
      const along = (k: number): Pt => {
        const x = seen[0][0] + (seen[seen.length - 1][0] - seen[0][0]) * k;
        const j = Math.max(1, seen.findIndex(([sx1]) => sx1 >= x));
        const [ax, ay] = seen[j - 1], [bx, by] = seen[j];
        return [x, ay + ((by - ay) * (x - ax)) / (bx - ax || 1)];
      };
      const falls = seen[seen.length - 1][1] >= seen[0][1];
      for (const k of [0.62, 0.45, 0.8, 0.3]) { const [x, y] = along(k); cmpBox = seek(falls ? x + 6 : x - w - 6, y - LABEL_H - 5, w, -1); if (cmpBox) break; }
    }
  }

  // the ghost's own labels: where it starts, and where it ends unless the goal rule already says so
  const ghostLabels: { box: Box; text: string }[] = [];
  if (ghostLine.length && ghost) {
    const [[, fy], [, ty]] = ghostLine;
    const falls = ty >= fy;
    const fw = ghost.fromLabel.length * cw, tw = ghost.toLabel.length * cw;
    const from = seek(0, falls ? fy - LABEL_H - 6 : fy + 6, fw, falls ? -1 : 1);
    if (from) { ghostLabels.push({ box: from, text: ghost.fromLabel }); taken.push(from); }
    if (!goalBox) {
      const to = seek(pw - tw, falls ? ty + 6 : ty - LABEL_H - 6, tw, falls ? 1 : -1);
      if (to) ghostLabels.push({ box: to, text: ghost.toLabel });
    }
  }

  // x labels: every tick that can carry one, thinned to a regular stride so neighbours never touch
  const ticks = xTicks.filter((t) => t.x >= target.x0 - 1e-6 && t.x <= target.x1 + 1e-6);
  const tx = (x: number) => ((x - target.x0) / (target.x1 - target.x0 || 1)) * pw;
  const labelled = ticks.filter((t) => t.label);
  const boxes = labelled.map((t) => { const w = t.label!.length * cw; const l = clamp(tx(t.x) - w / 2, 0, pw - w); return [l, l + w] as const; });
  const stride = pw > 0 ? labelStride(boxes, 10) : 1;
  // a new range swaps the tick labels in; the first set is simply there
  const tickKey = `${target.x0}:${target.x1}`;
  const [swap, setSwap] = useState({ key: tickKey, n: 0 });
  if (swap.key !== tickKey) setSwap({ key: tickKey, n: swap.n + 1 });
  const fade = swap.n > 0 ? 'chart-fade' : undefined;

  const rules = Array.from({ length: RULES }, (_, i) => ({ y: TOP + (ph * i) / (RULES - 1), v: target.y1 - (i * (target.y1 - target.y0)) / (RULES - 1) }));
  const live = byKey && sel != null ? `${points[sel].label}, ${fmt(points[sel].y)}${unit ? ` ${unit}` : ''}` : '';
  const style = { height, '--chart-draw': `${drawMs}ms`, '--chart-at': `${lineAt}ms` } as CSSProperties;

  return (
    <div ref={root} className={`chart ${className}`} style={style} data-arrive={arriving ? '' : undefined} data-scrub={scrubbing ? '' : undefined} role="group" aria-label={label}>
      {pw > 0 && (
        <>
          <svg className="chart-svg" width={W} height={height} viewBox={`0 0 ${W} ${height}`} aria-hidden="true" focusable="false">
            <defs><clipPath id={`${id}-clip`}><rect x={-1} y={0} width={pw + 2} height={TOP + ph + 1} /></clipPath></defs>
            {rules.map((r, i) => (
              <line key={i} className={`chart-rule${i === RULES - 1 ? ' is-base' : ''}`} style={{ '--i': RULES - 1 - i } as CSSProperties} x1={0} x2={pw} y1={r.y} y2={r.y} />
            ))}
            <g className={fade} key={tickKey}>
              {ticks.map((t) => <line key={t.x} className="chart-tick" x1={tx(t.x)} x2={tx(t.x)} y1={TOP + ph} y2={TOP + ph + 4} />)}
            </g>
            <g clipPath={`url(#${id}-clip)`}>
              {goalOn && goalY != null && <line className="chart-goal chart-late" x1={0} x2={pw} y1={goalY} y2={goalY} />}
              {empty && ghost && <line className="chart-ghost chart-late" x1={0} x2={pw} y1={sy(ghost.from)} y2={sy(ghost.to)} />}
              {!empty && cmp.length > 1 && <path className="chart-compare chart-late" d={path(cmp)} />}
              {main.length > 1 && <path className="chart-line" d={path(main)} pathLength={1} />}
            </g>
            {mark && <line className="chart-hair" x1={mark[0]} x2={mark[0]} y1={TAG_H} y2={TOP + ph} />}
            {mark && <circle className="chart-pin" cx={mark[0]} cy={mark[1]} r={4} />}
            {latest >= 0 && <circle className="chart-now" cx={main[latest][0]} cy={main[latest][1]} r={4.5} />}
          </svg>

          <div className="chart-text" aria-hidden="true">
            {rules.map((r, i) => (
              <span key={i} className="chart-y t-data-s" style={{ top: r.y - LABEL_H / 2, '--i': RULES - 1 - i } as CSSProperties}>
                <Odometer value={r.v} decimals={target.decimals} group={false} speed="settle" id={`${id}-y${i}`} />
              </span>
            ))}
            <div className={fade} key={tickKey}>
              {labelled.map((t, i) => i % stride === 0 && (
                <span key={t.x} className="chart-x t-data-s" style={{ left: boxes[i][0], top: TOP + ph + 9 }}>{t.label}</span>
              ))}
            </div>
            {goalBox && <span className="chart-label chart-late t-data-s" style={{ left: goalBox.x, top: goalBox.y }}>{goal!.label}</span>}
            {cmpBox && <span className="chart-label is-dim chart-late t-data-s" style={{ left: cmpBox.x, top: cmpBox.y }}>{compare!.label}</span>}
            {ghostLabels.map((g) => <span key={g.text} className="chart-label chart-late t-data-s" style={{ left: g.box.x, top: g.box.y }}>{g.text}</span>)}
            {tag && (
              <span className={`chart-tag t-data-s${returning ? ' is-returning' : ''}`} style={{ transform: `translate3d(${tag.box.x.toFixed(1)}px, ${tag.box.y.toFixed(1)}px, 0)`, width: tag.box.w }}>
                <span className="chart-tag-in">{tag.date && <span className="chart-tag-date">{tag.date}</span>}{tag.text}</span>
              </span>
            )}
          </div>

          <div ref={hit} className="chart-hit" style={{ width: pw, height: TOP + ph + AXIS }}
            {...(vis.length ? { tabIndex: 0, role: 'application', 'aria-label': `${label}. Arrow keys step through the readings.` } : { 'aria-hidden': true })}
            {...handlers} />
        </>
      )}
      <p className="sr-only" aria-live="polite">{live}</p>
    </div>
  );
}
