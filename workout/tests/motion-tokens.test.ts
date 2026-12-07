import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BEAT_STEP, CUT_ANGLE, STAGGER_STEP, ease, ms } from '../src/motion/tokens';

// The CSS variables are hand-mirrored so they exist at first paint; this keeps them honest.
const css = readFileSync(new URL('../src/motion/motion.css', import.meta.url), 'utf8');
const v = (name: string) => css.match(new RegExp(`--${name}:\\s*([^;]+);`))?.[1].trim();

describe('motion tokens', () => {
  it('durations match the CSS mirror', () => {
    for (const [k, n] of Object.entries(ms)) expect(v(`dur-${k}`)).toBe(`${n}ms`);
  });
  it('curves match the CSS mirror', () => {
    for (const [k, b] of Object.entries(ease)) expect(v(`ease-${k}`)).toBe(`cubic-bezier(${b.join(', ')})`);
  });
  it('stagger and cut angle match the CSS mirror', () => {
    expect(v('stagger')).toBe(`${STAGGER_STEP * 1000}ms`);
    expect(v('beat')).toBe(`${BEAT_STEP * 1000}ms`);
    expect(v('cut-angle')).toBe(`${CUT_ANGLE}deg`);
  });
  it('a tab cut leaves at once; push, pop and the blade keep the cut', () => {
    // DESIGN.md section 6: the tab curve is already moving in its first frame (its first handle rises: a start speed
    // of y1 / x1, three times the average, where the blade starts at rest) and lands as hard (the same last handle)
    expect(ease.tab).toEqual([0.2, 0.6, 0.2, 1]);
    expect(ease.tab[1]).toBeGreaterThan(0);
    expect(ease.tab[1] / ease.tab[0]).toBeGreaterThanOrEqual(2);
    expect(ease.cut[1]).toBe(0);
    expect(ease.tab[3]).toBe(ease.cut[3]);
  });
  it('the scale only gets slower', () => {
    const d = Object.values(ms);
    expect([...d].sort((a, b) => a - b)).toEqual(d);
  });
});
