// The Cold Open's clock (CutOpen.tsx keeps it). Every beat of the full open is placed from the moment the finger
// landed on the gate, read off that pointerdown's own timestamp, as the record does from its tap (PRMoment.tsx,
// recordClock): a busy first frame shortens the wait for the next beat instead of pushing every later beat back.
import { BEAT_STEP, ms } from '../motion/tokens';

/** When each thing begins, in ms from the finger landing on the gate (durations and curves are the tokens; these are
 *  only the onsets). The filament catches at once and the lamp comes on with the release; the day and the session
 *  follow the lamp by a beat; then the cut. */
export const AT = { bill: ms.cinematic + BEAT_STEP * 1000, cut: 2300 } as const;

/** A stamp more than this old is not the tap being answered (a touch let go without a click, then a key). */
const STALE = 1000;

/**
 * The clock's zero (page time, ms): the pointerdown that began it, if there was one and it is the tap being answered,
 * else now. `down` is the event's timeStamp (the same time base as performance.now()); `now` is performance.now().
 */
export function tapClock(down: number | null | undefined, now: number): number {
  if (down == null || !Number.isFinite(down) || down <= 0) return now;
  const since = now - down;
  return since >= 0 && since < STALE ? down : now;
}

/** How long from `now` until `at` ms on the clock that started at `t0` (never negative: a beat already due is now). */
export const until = (t0: number, at: number, now: number) => Math.max(0, t0 + at - now);
