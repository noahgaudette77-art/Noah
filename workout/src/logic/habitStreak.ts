import type { HabitDay } from '../data/types';
import { addDays } from './dates';

/** Days in a row a habit was ticked, counting back from today. If today is not ticked yet the streak is
 *  still alive and counts from yesterday, so it only resets after a whole missed day. */
export function habitStreak(habits: Record<string, HabitDay | undefined>, id: string, today: string): number {
  const hit = (d: string) => !!(habits[d] as Record<string, boolean | undefined> | undefined)?.[id];
  let d = hit(today) ? today : addDays(today, -1);
  let n = 0;
  while (hit(d) && n < 3650) { n++; d = addDays(d, -1); }
  return n;
}
