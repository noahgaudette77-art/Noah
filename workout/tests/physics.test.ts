import { describe, expect, it } from 'vitest';
import {
  AXIS_SLOP, DISMISS_FRACTION, DISMISS_VELOCITY, KEEP_VELOCITY, RUBBER, STEP_VELOCITY,
  axisLock, createVelocity, rubberBand, rubberClamp, shouldDismiss, swipeStep,
} from '../src/motion/physics';

describe('rubber-band', () => {
  it('is the documented curve: d * c * x / (d + c * x)', () => {
    expect(rubberBand(100, 600)).toBeCloseTo((600 * 0.55 * 100) / (600 + 0.55 * 100), 6);
    expect(rubberBand(100, 600)).toBeCloseTo(50.382, 3);
    expect(RUBBER).toBe(0.55);
  });
  it('starts at 0.55 px per px, always gives less than the pull, and never passes the dimension', () => {
    expect(rubberBand(0, 600)).toBe(0);
    expect(rubberBand(1, 600)).toBeCloseTo(0.55, 2);
    let last = 0;
    for (const x of [10, 50, 200, 800, 5000, 1e6]) {
      const y = rubberBand(x, 600);
      expect(y).toBeGreaterThan(last);
      expect(y).toBeLessThan(x);
      expect(y).toBeLessThan(600);
      last = y;
    }
  });
  it('is odd: pulling the other way mirrors it', () => {
    expect(rubberBand(-120, 500)).toBeCloseTo(-rubberBand(120, 500), 9);
  });
  it('gives nothing for a thing with no size', () => {
    expect(rubberBand(100, 0)).toBe(0);
    expect(rubberBand(Number.NaN, 400)).toBe(0);
  });
  it('rubberClamp is 1:1 inside the limits and banded outside them', () => {
    expect(rubberClamp(40, 0, 100, 300)).toBe(40);
    expect(rubberClamp(-60, 0, 100, 300)).toBeCloseTo(-rubberBand(60, 300), 9);
    expect(rubberClamp(160, 0, 100, 300)).toBeCloseTo(100 + rubberBand(60, 300), 9);
  });
});

describe('axis lock', () => {
  it('waits for 8 px, then keeps the dominant axis', () => {
    expect(AXIS_SLOP).toBe(8);
    expect(axisLock(5, 5)).toBeNull();
    expect(axisLock(7.9, -7.9)).toBeNull();
    expect(axisLock(9, 3)).toBe('x');
    expect(axisLock(-9, 3)).toBe('x');
    expect(axisLock(3, 12)).toBe('y');
    expect(axisLock(8, 8)).toBe('y'); // a tie scrolls
  });
});

describe('release velocity', () => {
  it('measures px per second over the last 100 ms only', () => {
    const v = createVelocity();
    // 300 ms of slow travel, then a fast last 80 ms
    for (let t = 0; t <= 300; t += 20) v.add(t * 0.1, t);
    for (let t = 320; t <= 380; t += 20) v.add(30 + (t - 300) * 1.0, t);
    expect(v.get(380)).toBeGreaterThan(700);
    expect(v.get(380)).toBeLessThanOrEqual(1000);
  });
  it('a steady drag reads its own speed, in either direction', () => {
    const v = createVelocity();
    for (let t = 0; t <= 160; t += 16) v.add(t * 0.5, t);
    expect(v.get(160)).toBeCloseTo(500, 0);
    const u = createVelocity();
    for (let t = 0; t <= 160; t += 16) u.add(-t * 0.8, t);
    expect(u.get(160)).toBeCloseTo(-800, 0);
  });
  it('a finger that stopped before lifting has no velocity', () => {
    const v = createVelocity();
    for (let t = 0; t <= 100; t += 10) v.add(t * 2, t);
    expect(v.get(100)).toBeGreaterThan(1500);
    expect(v.get(300)).toBe(0);
  });
  it('one sample, or none, is zero; reset forgets', () => {
    const v = createVelocity();
    expect(v.get()).toBe(0);
    v.add(10, 0);
    expect(v.get(0)).toBe(0);
    v.add(60, 50);
    expect(v.get(50)).toBeCloseTo(1000, 0);
    v.reset();
    expect(v.get()).toBe(0);
  });
});

describe('sheet dismiss decision', () => {
  const size = 500;
  it('dismisses past 35% of its height, however slowly', () => {
    expect(DISMISS_FRACTION).toBe(0.35);
    expect(shouldDismiss({ offset: 176, size, velocity: 0 })).toBe(true);
    expect(shouldDismiss({ offset: 175, size, velocity: 0 })).toBe(true);
    expect(shouldDismiss({ offset: 174, size, velocity: 0 })).toBe(false);
  });
  it('dismisses on a downward flick of 600 px/s, however short', () => {
    expect(DISMISS_VELOCITY).toBe(600);
    expect(shouldDismiss({ offset: 12, size, velocity: 600 })).toBe(true);
    expect(shouldDismiss({ offset: 12, size, velocity: 1800 })).toBe(true);
    expect(shouldDismiss({ offset: 12, size, velocity: 590 })).toBe(false);
  });
  it('springs back when it is thrown back up, even from far down', () => {
    expect(shouldDismiss({ offset: 400, size, velocity: -KEEP_VELOCITY })).toBe(false);
    expect(shouldDismiss({ offset: 400, size, velocity: -900 })).toBe(false);
    expect(shouldDismiss({ offset: 400, size, velocity: -100 })).toBe(true);
  });
  it('never dismisses from above its resting place (the rubber-band side) or without a size', () => {
    expect(shouldDismiss({ offset: 0, size, velocity: 2000 })).toBe(false);
    expect(shouldDismiss({ offset: -30, size, velocity: 2000 })).toBe(false);
    expect(shouldDismiss({ offset: 300, size: 0, velocity: 2000 })).toBe(false);
  });
});

describe('swipe step decision', () => {
  const size = 390, both = { canPrev: true, canNext: true };
  it('a pull to the right turns to the previous page, to the left to the next', () => {
    expect(swipeStep({ offset: 140, size, velocity: 0, ...both })).toBe(-1);
    expect(swipeStep({ offset: -140, size, velocity: 0, ...both })).toBe(1);
  });
  it('a short slow pull stays; a short flick turns', () => {
    expect(swipeStep({ offset: 40, size, velocity: 100, ...both })).toBe(0);
    expect(swipeStep({ offset: 40, size, velocity: STEP_VELOCITY, ...both })).toBe(-1);
    expect(swipeStep({ offset: -40, size, velocity: -900, ...both })).toBe(1);
  });
  it('a flick back towards rest cancels a long pull', () => {
    expect(swipeStep({ offset: 200, size, velocity: -400, ...both })).toBe(0);
    expect(swipeStep({ offset: -200, size, velocity: 400, ...both })).toBe(0);
  });
  it('a direction with nothing in it never wins', () => {
    expect(swipeStep({ offset: 300, size, velocity: 2000, canPrev: false, canNext: true })).toBe(0);
    expect(swipeStep({ offset: -300, size, velocity: -2000, canPrev: true, canNext: false })).toBe(0);
    expect(swipeStep({ offset: 0, size, velocity: 2000, ...both })).toBe(0);
  });
});
