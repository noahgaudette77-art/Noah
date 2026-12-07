// The Cold Open's cut (src/coldopen/sweep.ts): one edge, 12 degrees off vertical, that sweeps the intro's picture
// away left to right. The picture must stand still on screen while its clipper moves, the edge must start with
// nothing cut and end with everything cut, and the times the cut works out (when the title is clear of the edge,
// when the edge reaches the lamp) must follow the blade's own curve.
import { describe, expect, it } from 'vitest';
import { headAt, passedAt, sweepOf, timeAt } from '../src/coldopen/sweep';
import { CUT_ANGLE, ease } from '../src/motion/tokens';

type M = [number, number, number, number, number, number]; // a b c d e f, as CSS matrix()
const mul = (p: M, q: M): M => [
  p[0] * q[0] + p[2] * q[1], p[1] * q[0] + p[3] * q[1],
  p[0] * q[2] + p[2] * q[3], p[1] * q[2] + p[3] * q[3],
  p[0] * q[4] + p[2] * q[5] + p[4], p[1] * q[4] + p[3] * q[5] + p[5],
];
const tx = (x: number): M => [1, 0, 0, 1, x, 0];
const rot = (deg: number): M => { const r = (deg * Math.PI) / 180; return [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0]; };
/** a transform about an origin: translate(o) T translate(-o) */
const about = (o: [number, number], t: M): M => mul(mul([1, 0, 0, 1, o[0], o[1]], t), [1, 0, 0, 1, -o[0], -o[1]]);
const apply = (m: M, x: number, y: number) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

describe('the Cold Open cut', () => {
  for (const [W, H] of [[390, 844], [360, 740], [430, 932], [1440, 900]]) {
    const s = sweepOf(W, H);
    it(`keeps the picture still while its clipper moves (${W} x ${H})`, () => {
      // coldopen.css: the clipper hangs at (0, -M) and turns about its top left corner; the picture sits at (0, M)
      // inside it and turns back about the same point. Composed, the picture never moves.
      for (const k of [0, 0.25, 0.5, 0.75, 1]) {
        const a = s.a0 + (s.a1 - s.a0) * k;
        const clip = mul([1, 0, 0, 1, 0, -s.M], about([0, 0], mul(tx(a), rot(CUT_ANGLE))));
        const pic = mul([1, 0, 0, 1, 0, s.M], about([0, -s.M], mul(rot(-CUT_ANGLE), tx(-a))));
        const m = mul(clip, pic);
        for (const [x, y] of [[0, 0], [W, 0], [0, H], [W, H], [W / 2, H * 0.4]]) {
          const [X, Y] = apply(m, x, y);
          expect(X).toBeCloseTo(x, 6);
          expect(Y).toBeCloseTo(y, 6);
        }
      }
    });
    it(`starts with nothing cut and ends with everything cut (${W} x ${H})`, () => {
      // the clipper's left side is the edge: where it crosses the top and the bottom of the screen
      const side = (a: number, y: number) => {
        const clip = mul([1, 0, 0, 1, 0, -s.M], mul(tx(a), rot(CUT_ANGLE)));
        // the side is x = 0 in the clipper's own space; find where it meets screen height y
        const [x0, y0] = apply(clip, 0, 0), [x1, y1] = apply(clip, 0, s.tall);
        return x0 + ((y - y0) / (y1 - y0)) * (x1 - x0);
      };
      expect(side(s.a0, 0)).toBeCloseTo(0, 6); // it touches the top left corner
      expect(side(s.a0, H)).toBeLessThan(0); // and leans away: nothing is cut yet
      expect(side(s.a1, H)).toBeCloseTo(W, 6); // it leaves by the bottom right corner
      expect(side(s.a1, 0)).toBeGreaterThan(W); // and leans past it: everything is cut
      // the clipper covers the screen at both ends of the sweep
      expect(s.big).toBeGreaterThan(W + H);
      expect(s.tall).toBeGreaterThan(3 * H);
    });
    it(`rides the line on the edge at mid-height (${W} x ${H})`, () => {
      expect(s.e0).toBeCloseTo(0 - s.D / 2, 6);
      expect(s.e1).toBeCloseTo(s.span - s.D / 2, 6);
      expect(s.D).toBeCloseTo(H * Math.tan((CUT_ANGLE * Math.PI) / 180), 6);
    });
  }

  it('times things on the blade curve', () => {
    const s = sweepOf(390, 844);
    // the top left corner is cut at once, the bottom right corner last
    expect(passedAt(s, 0, 0)).toBe(0);
    expect(passedAt(s, 390, 844)).toBeCloseTo(1, 6);
    // further right, or lower down, is reached later
    expect(passedAt(s, 290, 500)).toBeGreaterThan(passedAt(s, 100, 500));
    expect(passedAt(s, 200, 700)).toBeGreaterThan(passedAt(s, 200, 100));
    // a margin waits for the line's glow to go by too
    expect(passedAt(s, 290, 500, 24)).toBeGreaterThan(passedAt(s, 290, 500));
    // timeAt is the inverse of the curve: the head is where the curve says, at the time timeAt gives
    for (const p of [0.05, 0.25, 0.5, 0.75, 0.95]) expect(headAt(s, timeAt(ease.cut, p)) / s.span).toBeCloseTo(p, 4);
    // the weight curve has a traveller all but home (95% of its way) a little before half its time: CutOpen.tsx starts
    // the lines it crossed then
    const home = timeAt(ease.weight, 0.95);
    expect(home).toBeGreaterThan(0.4);
    expect(home).toBeLessThan(0.5);
  });
});
