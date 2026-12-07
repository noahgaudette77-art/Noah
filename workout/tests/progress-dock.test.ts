// Progress (src/screens/Body.tsx): where the first screen puts the weigh-in action, and how tall it draws the chart.
// `free` is the room under the plot's top: the probe (the screen above the tab bar, and above the session bar while one
// runs) less the plot's top. The figures below are the ones measured on the mid-program fixture (plot top 306 px).
import { describe, expect, it } from 'vitest';
import { firstScreen } from '../src/screens/Body';

/** what stands under the chart, from its foot to the floor of the room (Body.tsx, UNDER) */
const RANGE = 62; // the range control: 12 above it and its 50
const UNDER = { bar: RANGE + 138, inline: RANGE + 128, below: RANGE + 44 };

describe('the weigh-in action and the chart on the first screen', () => {
  it('a phone with room keeps the action pinned in the slot, the chart taking the rest', () => {
    expect(firstScreen(784 - 306, 'bar', true)).toEqual({ below: false, plot: 278 }); // 390 x 844
    expect(firstScreen(680 - 306, 'bar', true)).toEqual({ below: false, plot: 174 }); // 360 x 740
    expect(firstScreen(872 - 306, 'bar', true)).toEqual({ below: false, plot: 360 }); // 430 x 932: capped
  });

  it('a short phone puts the action below the first screen, which ends on the range control', () => {
    expect(firstScreen(607 - 306, 'bar', true)).toEqual({ below: true, plot: 195 }); // 375 x 667
    expect(firstScreen(580 - 306, 'bar', true)).toEqual({ below: true, plot: 168 }); // 360 x 640
    expect(firstScreen(508 - 306, 'bar', true)).toEqual({ below: true, plot: 112 }); // 320 x 568: the floor
  });

  it('a running session does the same under its own bar', () => {
    expect(firstScreen(724 - 306, 'inline', true)).toEqual({ below: false, plot: 228 }); // 390 x 844
    expect(firstScreen(547 - 306, 'inline', true)).toEqual({ below: true, plot: 135 }); // 375 x 667
  });

  it('before the first reading the action never leaves: the chart gives way to its 140 first', () => {
    expect(firstScreen(508 - 163, 'inline', false)).toEqual({ below: false, plot: 155 }); // 320 x 568
    expect(firstScreen(250, 'inline', false)).toEqual({ below: false, plot: 140 });
  });

  it('the range control never stands under the action, at any height', () => {
    for (const dock of ['bar', 'inline'] as const) {
      for (let free = 0; free <= 900; free++) {
        const { below, plot } = firstScreen(free, dock, true);
        expect(plot).toBeLessThanOrEqual(360);
        if (!below) {
          // the chart at 140 or more, and under it the range control and the action, whole above the floor
          expect(plot).toBeGreaterThanOrEqual(140);
          expect(plot + UNDER[dock]).toBeLessThanOrEqual(free);
        } else {
          // only where staying would have cut the chart under 140; the range control then ends clear of the fade,
          // unless even the 112 floor cannot stand there (a 568 px phone with a session running)
          expect(free - UNDER[dock]).toBeLessThan(140);
          expect(plot).toBeGreaterThanOrEqual(112);
          if (free - UNDER.below >= 112) expect(plot + UNDER.below).toBeLessThanOrEqual(free);
        }
      }
    }
  });

  it('a taller screen never draws a shorter chart where the action stands the same', () => {
    for (const dock of ['bar', 'inline'] as const) {
      let last = { below: true, plot: 0 };
      for (let free = 0; free <= 900; free++) {
        const now = firstScreen(free, dock, true);
        if (now.below === last.below) expect(now.plot).toBeGreaterThanOrEqual(last.plot);
        last = now;
      }
    }
  });
});
