// The record's motion (src/components/Medal.tsx, src/workout/PRMoment.tsx): springs sampled from their tokens.
import { describe, expect, it } from 'vitest';
import { STRIKE_LANDS, springFrames } from '../src/components/Medal';
import { ms, spring } from '../src/motion/tokens';

const offsets = (s: Parameters<typeof springFrames>[0]) => {
  const { frames, duration } = springFrames(s, (x) => ({ x }));
  return { xs: frames.map((f) => Number(f.x)), duration };
};

describe('springFrames: a spring token sampled into keyframes', () => {
  it('sets a struck medal down on spring.heavy with no overshoot, and comes to rest', () => {
    const { xs, duration } = offsets(spring.heavy);
    expect(xs[0]).toBe(1);
    expect(xs[xs.length - 1]).toBe(0);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(-0.001);
    for (let i = 1; i < xs.length; i++) expect(xs[i]).toBeLessThanOrEqual(xs[i - 1] + 1e-9);
    expect(duration).toBeLessThan(1300);
  });

  it('has the medal four fifths of the way down when it lands (two fast steps)', () => {
    expect(STRIKE_LANDS).toBe(2 * ms.fast);
    const { xs } = offsets(spring.heavy);
    // one keyframe every 1/60 s
    const at = xs[Math.round((STRIKE_LANDS / 1000) * 60)];
    expect(at).toBeLessThan(0.25);
    expect(at).toBeGreaterThan(0.1);
  });

  it('presses the seal on spring.stamp with one overshoot of at most 4%', () => {
    const { xs } = offsets(spring.stamp);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(-0.04);
    expect(Math.min(...xs)).toBeLessThan(0);
    expect(xs[xs.length - 1]).toBe(0);
  });
});
