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
  it('the scale only gets slower', () => {
    const d = Object.values(ms);
    expect([...d].sort((a, b) => a - b)).toEqual(d);
  });
});
