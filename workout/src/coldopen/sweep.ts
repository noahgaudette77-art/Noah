// The Cold Open's cut, as numbers (CutOpen.tsx moves it, coldopen.css draws it). It is the app's own cut
// (src/motion/route.tsx): one edge 12 degrees off vertical, leaning top to the right, that crosses a box of W x H
// from its left side to its right. The edge is the line through (X, 0) and (X - D, H), D = H tan 12 deg, and X runs
// from 0 (it touches the top left corner: nothing is cut yet) to W + D (it leaves by the bottom right corner).
//
// The picture being cut away sits in a clipper: a box turned by the blade's angle about a pivot M above the box,
// big enough to cover it at any point of the sweep, whose left side is the edge. The clipper slides right by `a`
// and the picture inside slides back by the same amount about the same pivot, so on screen it never moves:
//   clipper  translateX(a) rotate(12deg), from its top left corner
//   picture  rotate(-12deg) translateX(-a), from the same point
// The line rides the edge: a bar centred on the edge at mid-height, translateX(e) rotate(12deg).
import { CUT_ANGLE, ease } from '../motion/tokens';

export interface Sweep {
  W: number; H: number;
  /** H tan(angle): how far the edge's foot trails its head */
  D: number;
  /** the pivot's height above the box, and the clipper's size */
  M: number; big: number; tall: number;
  /** the clipper's slide (a) at the start and the end of the sweep */
  a0: number; a1: number;
  /** the line's slide (e) at the start and the end */
  e0: number; e1: number;
  /** how far the edge travels: W + D */
  span: number;
  tan: number;
}

/** The sweep across a box of W x H (route.tsx's frame() and setClip(), for a box at the screen's corner). */
export function sweepOf(W: number, H: number, angle = CUT_ANGLE): Sweep {
  const tan = Math.tan((angle * Math.PI) / 180);
  const D = H * tan, M = W + H;
  return { W, H, D, M, big: 2 * (W + H), tall: 3 * H + 2 * W, a0: M * tan, a1: W + D + M * tan, e0: -D / 2, e1: W + D / 2, span: W + D, tan };
}

type Bezier = readonly [number, number, number, number];
const coord = (s: number, p1: number, p2: number) => 3 * p1 * s * (1 - s) ** 2 + 3 * p2 * s * s * (1 - s) + s ** 3;

/** The fraction of the time at which a CSS cubic-bezier curve reaches `progress` (its inverse, for a monotonic curve). */
export function timeAt(curve: Bezier, progress: number): number {
  if (progress <= 0) return 0;
  if (progress >= 1) return 1;
  const [x1, y1, x2, y2] = curve;
  let lo = 0, hi = 1;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (coord(mid, y1, y2) < progress) lo = mid; else hi = mid;
  }
  return coord((lo + hi) / 2, x1, x2);
}

/** Where the edge's head is (X) at a fraction of the sweep's time, on the blade's curve. */
export function headAt(s: Sweep, t: number, curve: Bezier = ease.cut): number {
  if (t <= 0) return 0;
  if (t >= 1) return s.span;
  const [x1, y1, x2, y2] = curve;
  let lo = 0, hi = 1;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (coord(mid, x1, x2) < t) lo = mid; else hi = mid;
  }
  return coord((lo + hi) / 2, y1, y2) * s.span;
}

/**
 * The fraction of the sweep's time at which the edge has passed the point (x, y) by `margin` px (measured along
 * the screen's x axis), so that it lies wholly on the revealed side. For a box, pass its bottom right corner: it is
 * the last of it the edge reaches.
 */
export function passedAt(s: Sweep, x: number, y: number, margin = 0, curve: Bezier = ease.cut): number {
  const X = x + y * s.tan + margin;
  return timeAt(curve, X / s.span);
}
