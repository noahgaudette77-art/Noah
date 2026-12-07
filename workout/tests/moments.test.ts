// The record's motion (src/components/Medal.tsx, src/workout/PRMoment.tsx): springs sampled from their tokens.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { STRIKE_LANDS, medalArt, medalSrc, springFrames } from '../src/components/Medal';
import { RECORD_TIMING, recordClock } from '../src/workout/PRMoment';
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

describe('recordClock: the record timed from the tap, not from its mount', () => {
  it('lands the medal at 640 ms and resolves at 2.2 s from the tap when it mounts on time', () => {
    expect(RECORD_TIMING).toEqual({ mounted: ms.fast, lands: 640, resolves: 2200 });
    const c = recordClock(ms.fast);
    expect(RECORD_TIMING.mounted + c.strike + STRIKE_LANDS).toBe(640);
    expect(RECORD_TIMING.mounted + c.resolve).toBe(2200);
  });

  it('takes a late mount out of the dim, so the medal still lands at 640 ms and it still resolves at 2.2 s', () => {
    for (const since of [214, 260, 320]) {
      const c = recordClock(since);
      expect(since + c.strike + STRIKE_LANDS).toBe(640);
      expect(since + c.resolve).toBe(2200);
      expect(c.latest).toBeGreaterThanOrEqual(c.strike + STRIKE_LANDS);
    }
  });

  it('strikes at once when the mount is later than the dim, and never resolves before the seal is pressed', () => {
    const c = recordClock(900);
    expect(c.strike).toBe(0);
    expect(c.resolve).toBeGreaterThan(STRIKE_LANDS + 200);
  });

  it('takes a press that is no tap (none, stale, or from the future) as a mount on time', () => {
    for (const since of [null, -5, 1000, 60000, Number.POSITIVE_INFINITY, Number.NaN]) expect(recordClock(since)).toEqual(recordClock(ms.fast));
  });
});

describe('the medal stills', () => {
  it('draws an unearned medal from the blank (no record enamel), and every still ships and is in the manifest', () => {
    expect(medalArt('blank').full).toMatch(/\/assets\/objects\/renders\/medal-iron-plain\.webp$/);
    expect(medalSrc('blank', 96)).toMatch(/medal-iron-plain@512\.webp$/);
    const m = JSON.parse(readFileSync('public/assets/manifest.json', 'utf8')) as { generated: Record<string, { files: string[]; source: string }> };
    for (const kind of ['iron', 'brass', 'iron-plain']) {
      const e = m.generated[`obj-render-medal-${kind}`];
      expect(e.files).toEqual([`assets/objects/renders/medal-${kind}.webp`, `assets/objects/renders/medal-${kind}@512.webp`]);
      for (const f of e.files) expect(existsSync(`public/${f}`)).toBe(true);
    }
    expect(m.generated['obj-render-medal-iron-plain'].source).toBe('assets/objects/medal-iron.glb');
  });
});
