// Numbers and charts (src/motion/Odometer.tsx, src/charts): the arithmetic behind the frame, the tag and the curves.
import { describe, expect, it } from 'vitest';
import { RULES, labelStride, niceDomain, touches } from '../src/charts/scale';

describe('niceDomain: five rules, four round intervals that hold the data', () => {
  const cases: [number, number][] = [[223.6, 225.6], [219.6, 225.8], [185, 226], [185, 220], [0, 1], [199.4, 201.9], [185, 9999], [34.2, 34.2], [-3, 12]];
  it.each(cases)('holds [%f, %f] on round values', (lo, hi) => {
    const d = niceDomain(lo, hi);
    expect(d.y0).toBeLessThanOrEqual(lo);
    expect(d.y1).toBeGreaterThanOrEqual(hi);
    expect(d.y1 - d.y0).toBeCloseTo(d.step * (RULES - 1), 6);
    expect(Math.abs(d.y0 / d.step - Math.round(d.y0 / d.step))).toBeLessThan(1e-6);
  });
  it('picks the tightest step', () => {
    expect(niceDomain(223.6, 225.6)).toMatchObject({ y0: 223, y1: 227, step: 1, decimals: 0 });
    expect(niceDomain(224.1, 225.9)).toMatchObject({ y0: 224, y1: 226, step: 0.5, decimals: 1 });
  });
  it('never starts below zero for data that is not negative', () => {
    expect(niceDomain(185, 9999).y0).toBeGreaterThanOrEqual(0);
    expect(niceDomain(0, 3).y0).toBe(0);
  });
});

describe('touches: keeps a tag off the stroke', () => {
  const line = [[0, 0], [100, 100]] as const;
  it('sees a segment that crosses the box', () => { expect(touches([...line], { x: 40, y: 40, w: 20, h: 20 })).toBe(true); });
  it('sees a segment that only clips a corner', () => { expect(touches([...line], { x: 50, y: 30, w: 30, h: 22 })).toBe(true); });
  it('clears a box beside the line', () => { expect(touches([...line], { x: 60, y: 10, w: 30, h: 20 })).toBe(false); });
  it('honours the padding', () => { expect(touches([...line], { x: 60, y: 22, w: 30, h: 20 }, 0)).toBe(false); expect(touches([...line], { x: 60, y: 22, w: 30, h: 20 }, 20)).toBe(true); });
  it('treats a single reading as a point', () => { expect(touches([[5, 5]], { x: 0, y: 0, w: 10, h: 10 })).toBe(true); expect(touches([[50, 5]], { x: 0, y: 0, w: 10, h: 10 })).toBe(false); });
});

describe('labelStride: labels at a regular stride that never touch', () => {
  it('keeps every label when there is room', () => { expect(labelStride([[0, 40], [60, 100], [120, 160]], 10)).toBe(1); });
  it('skips evenly when there is not', () => { expect(labelStride([[0, 40], [20, 60], [40, 80], [60, 100], [80, 120]], 10)).toBe(3); });
});

import { bezier, firstReveal, forgetFigures, formatFigure } from '../src/motion/Odometer';
import { ease } from '../src/motion/tokens';

describe('formatFigure', () => {
  it('writes fixed decimals and thousands separators', () => {
    expect(formatFigure(224.6, 1)).toBe('224.6');
    expect(formatFigure(53750)).toBe('53,750');
    expect(formatFigure(53750, 0, false)).toBe('53750');
    expect(formatFigure(40, 1)).toBe('40.0');
    expect(formatFigure(NaN)).toBe('0');
  });
});

describe('bezier: a token curve as a function of time', () => {
  const weight = bezier(ease.weight), cut = bezier(ease.cut);
  it('starts at 0, ends at 1 and never runs backwards', () => {
    for (const f of [weight, cut]) {
      expect(f(0)).toBe(0); expect(f(1)).toBe(1);
      let last = 0;
      for (let i = 1; i <= 50; i++) { const v = f(i / 50); expect(v).toBeGreaterThanOrEqual(last - 1e-6); last = v; }
    }
  });
  it('weight is fast off the mark; cut is slow in and symmetrical', () => {
    expect(weight(0.3)).toBeGreaterThan(0.7);
    expect(cut(0.2)).toBeLessThan(0.1);
    expect(cut(0.5)).toBeCloseTo(0.5, 2);
  });
});

describe('firstReveal: a chart draws in once a session', () => {
  it('is true once per id until the memory is cleared', () => {
    forgetFigures();
    expect(firstReveal('t-chart')).toBe(true);
    expect(firstReveal('t-chart')).toBe(false);
    expect(firstReveal('t-other')).toBe(true);
    forgetFigures();
    expect(firstReveal('t-chart')).toBe(true);
  });
});
