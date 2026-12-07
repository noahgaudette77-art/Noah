// The Cold Open's clock (src/coldopen/clock.ts): every beat of the full open is placed from the finger landing on the
// gate, so a late click or a busy first frame shortens the wait for the next beat instead of pushing it back, and a
// stamp that is not the tap being answered is never used.
import { describe, expect, it } from 'vitest';
import { AT, tapClock, until } from '../src/coldopen/clock';
import { BEAT_STEP, ms } from '../src/motion/tokens';

describe('the Cold Open clock', () => {
  it('places the bill a beat after the lamp and the cut at 2.3 s', () => {
    expect(AT.bill).toBe(ms.cinematic + BEAT_STEP * 1000);
    expect(AT.cut).toBe(2300);
    expect(AT.cut - ms.slow).toBeGreaterThan(AT.bill);
  });
  it('starts at the pointerdown that began it', () => {
    // the finger landed at 5000; the click that turns the lamp on is handled 250 ms later
    expect(tapClock(5000, 5250)).toBe(5000);
    // a busy first frame shortens the waits: the cut is still 2.3 s from the finger
    expect(until(tapClock(5000, 5250), AT.cut, 5250)).toBe(AT.cut - 250);
    expect(until(tapClock(5000, 5250), AT.bill, 5250)).toBe(AT.bill - 250);
  });
  it('starts now without a stamp, with one more than a second old, or with one from the future', () => {
    expect(tapClock(null, 5250)).toBe(5250);
    expect(tapClock(undefined, 5250)).toBe(5250);
    expect(tapClock(3000, 5250)).toBe(5250);
    expect(tapClock(6000, 5250)).toBe(5250);
    expect(tapClock(0, 5250)).toBe(5250);
    expect(tapClock(Number.NaN, 5250)).toBe(5250);
    // a Date.now() stamp (an old browser's event time) is not on this clock
    expect(tapClock(1.7e12, 5250)).toBe(5250);
  });
  it('never waits a negative time: a beat already due is now', () => {
    expect(until(1000, 500, 2000)).toBe(0);
    expect(until(1000, 500, 1500)).toBe(0);
    expect(until(1000, 500, 1400)).toBe(100);
  });
});
