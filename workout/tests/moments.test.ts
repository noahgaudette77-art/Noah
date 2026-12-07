// The record's motion (src/components/Medal.tsx, src/workout/PRMoment.tsx): springs sampled from their tokens.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { STRIKE_LANDS, medalArt, medalSrc, springFrames, springOver } from '../src/components/Medal';
import { RECORD_TIMING, recordClock } from '../src/workout/PRMoment';
import { weekAsOf } from '../src/screens/Summary';
import type { DayKey, SessionLog } from '../src/data/types';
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

  it('plays spring.heavy over slow: the medal settles in 480 ms and is four fifths of the way down when it lands', () => {
    const { frames, lands } = springOver(spring.heavy, ms.slow, (x) => ({ x }));
    const xs = frames.map((f) => Number(f.x));
    expect(xs[0]).toBe(1);
    expect(xs[xs.length - 1]).toBe(0);
    // within half a percent of rest one frame before the end: the settle fills the whole of `slow`, no more
    expect(Math.abs(xs[xs.length - 2])).toBeLessThan(0.006);
    expect(STRIKE_LANDS).toBe(lands);
    expect(lands).toBeGreaterThan(ms.fast);
    expect(lands).toBeLessThan(ms.slow / 2);
    // the keyframe at the landing: four fifths of the way down
    const at = xs[Math.round((lands / ms.slow) * (xs.length - 1))];
    expect(at).toBeLessThanOrEqual(0.2);
    expect(at).toBeGreaterThan(0.12);
  });

  it('presses the seal on spring.stamp with one overshoot of at most 4%', () => {
    const { xs } = offsets(spring.stamp);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(-0.04);
    expect(Math.min(...xs)).toBeLessThan(0);
    expect(xs[xs.length - 1]).toBe(0);
  });
});

describe('recordClock: the record timed from the tap, not from its mount', () => {
  it('lands the medal half a dim and one landing after it mounts, and resolves at 2.2 s from the tap', () => {
    expect(RECORD_TIMING).toEqual({ mounted: ms.fast, lands: ms.fast + ms.fast / 2 + STRIKE_LANDS, resolves: 2200 });
    expect(RECORD_TIMING.lands).toBeLessThan(600);
    const c = recordClock(ms.fast);
    expect(RECORD_TIMING.mounted + c.resolve).toBe(2200);
  });

  it('takes a late mount out of the hold, so it still resolves at 2.2 s from the tap', () => {
    for (const since of [214, 260, 320]) expect(since + recordClock(since).resolve).toBe(2200);
  });

  it('never resolves before the medal has landed and its seal been pressed, and prints the certificate at the latest a settle after the landing', () => {
    const c = recordClock(900);
    expect(c.resolve).toBeGreaterThanOrEqual(ms.fast / 2 + STRIKE_LANDS + 200 + ms.slow);
    expect(c.latest).toBe(ms.fast / 2 + STRIKE_LANDS + ms.settle);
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

describe('the report\'s week (src/screens/Summary.tsx, L3-35)', () => {
  const day = (date: string, dayKey: DayKey, lifted = true): SessionLog => ({
    id: `${date}-${dayKey}`, date, dayKey, startedAt: Date.parse(`${date}T11:00:00Z`), finishedAt: Date.parse(`${date}T12:00:00Z`),
    exercises: lifted ? [{ exerciseId: 'inclinePress', stage: 'load', sets: [{ weight: 35, reps: 10, rir: 2, done: true }] }] : [], cardioDone: lifted ? [] : ['bikeIntervals'],
  });
  // the first program week (Mon Nov 30 to Sun Dec 6): four lifting days and a ride
  const log = [day('2026-11-30', 'upperA'), day('2026-12-01', 'lowerA'), day('2026-12-02', 'bike', false), day('2026-12-03', 'upperB'), day('2026-12-04', 'lowerB')];

  it('straight from the session: the week as it stood that day, the days after it only planned', () => {
    const w = weekAsOf(log, '2026-11-30');
    expect(w.done).toBe(1);
    expect(w.days.map((d) => d.state).slice(0, 4)).toEqual(['done', 'planned', 'rest', 'planned']);
  });

  it('opened later: the week as it ended, every session logged in it', () => {
    const w = weekAsOf(log, '2026-11-30', '2026-12-07');
    expect(w.done).toBe(4);
    expect(w.planned).toBe(4);
    expect(w.days.map((d) => d.state)).toEqual(['done', 'done', 'moved', 'done', 'done', 'rest', 'rest']);
  });

  it('opened while the week still runs: the week through today', () => {
    const w = weekAsOf(log, '2026-11-30', '2026-12-02');
    expect(w.done).toBe(2);
    expect(w.days.map((d) => d.state).slice(0, 4)).toEqual(['done', 'done', 'moved', 'planned']);
  });
});
