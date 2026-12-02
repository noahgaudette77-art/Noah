import { META } from '../data/program';
import type { BodyEntry } from '../data/types';
import { addDays, diffDays } from './dates';

const DAYS_PER_MONTH = 30.44;

/** Piecewise-linear value of a projection field at a program day. */
function along(day: number, key: 'bf' | 'lean'): number {
  const m = Math.max(0, day) / DAYS_PER_MONTH;
  const pts = META.projection;
  if (m >= pts[pts.length - 1].month) return pts[pts.length - 1][key];
  for (let i = 1; i < pts.length; i++) {
    if (m <= pts[i].month) {
      const a = pts[i - 1];
      const b = pts[i];
      return a[key] + ((m - a.month) / (b.month - a.month)) * (b[key] - a[key]);
    }
  }
  return pts[0][key];
}

/** Lean mass at the start: 220 lb at 23.5% body fat = about 168 lb. */
export const LEAN_MASS = META.start.weightLb * (1 - META.start.bodyFat / 100);
/** Modelled lean mass at a program day: about 168 lb easing to about 165 lb by the goal (the plan's assumption). */
export const leanAt = (day: number) => along(day, 'lean');
/** Projected body-fat % at a given program day, linear between the plan's checkpoints. */
export const projectedBodyFat = (day: number) => along(day, 'bf');

/** Scale weight at a body-fat % for a given lean mass: weight = lean / (1 - bf). */
export const weightAtBodyFat = (bf: number, lean: number = LEAN_MASS) => lean / (1 - bf / 100);
export const projectedWeight = (day: number) => weightAtBodyFat(projectedBodyFat(day), leanAt(day));

/** 7-day trailing average of weight ending on `date` (needs at least 3 weigh-ins in the window). */
export function avg7(entries: BodyEntry[], date: string): number | null {
  const vals = entries.filter((e) => e.weight != null && diffDays(date, e.date) >= 0 && diffDays(date, e.date) < 7).map((e) => e.weight!);
  if (vals.length < 3) return null;
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

export interface ChartPoint {
  date: string;
  day: number;
  weight?: number;
  avg?: number;
  projected: number;
}

export function chartSeries(entries: BodyEntry[], from: string, to: string): ChartPoint[] {
  const out: ChartPoint[] = [];
  const byDate = new Map(entries.map((e) => [e.date, e]));
  const n = diffDays(to, from);
  for (let i = 0; i <= n; i++) {
    const date = addDays(from, i);
    const day = diffDays(date, META.startDate);
    const e = byDate.get(date);
    out.push({ date, day, weight: e?.weight, avg: avg7(entries, date) ?? undefined, projected: +projectedWeight(day).toFixed(1) });
  }
  return out;
}

export type RuleState =
  | { state: 'early'; daysLeft: number }
  | { state: 'no-data' }
  | { state: 'on-track'; drop: number }
  | { state: 'adjust'; drop: number };

/**
 * After month one: compare this week's 7-day average with the 7-day average four weeks
 * earlier (or the starting weight). Less than 2 lb down -> cut ~150 kcal or add steps.
 */
export function ruleCheck(entries: BodyEntry[], today: string): RuleState {
  const day = diffDays(today, META.startDate);
  if (day < 28) return { state: 'early', daysLeft: 28 - Math.max(0, day) };
  const now = avg7(entries, today);
  if (now == null) return { state: 'no-data' };
  const then = avg7(entries, addDays(today, -28)) ?? META.start.weightLb;
  const drop = +(then - now).toFixed(1);
  return drop < 2 ? { state: 'adjust', drop } : { state: 'on-track', drop };
}

export type PaceState =
  | { state: 'early'; daysLeft: number }
  | { state: 'slow' | 'on' | 'fast'; perWeek: number };

/**
 * The plan's adjustment rule, checked weekly once there are two weeks of weigh-ins: compare this week's 7-day average
 * with the one two weeks earlier. Losing under 0.8 lb a week: cut 150-200 kcal, mostly carbs. Over 2 lb a week: add
 * 150-200 kcal. Between: on pace (aim 1.0 to 1.5).
 */
export function paceCheck(entries: BodyEntry[], today: string): PaceState {
  const weighed = entries.filter((e) => e.weight != null).sort((a, b) => (a.date < b.date ? -1 : 1));
  const first = weighed[0]?.date;
  const span = first ? diffDays(today, first) : 0;
  const ago = addDays(today, -14);
  // two weeks back: that week's average, else the nearest weigh-in on or before it
  const now = avg7(entries, today) ?? weighed[weighed.length - 1]?.weight ?? null;
  const then = avg7(entries, ago) ?? [...weighed].reverse().find((e) => e.date <= ago)?.weight ?? null;
  if (!first || span < 14 || now == null || then == null) return { state: 'early', daysLeft: Math.max(1, 14 - span) };
  const perWeek = +((then - now) / 2).toFixed(1);
  return { state: perWeek < 0.8 ? 'slow' : perWeek > 2 ? 'fast' : 'on', perWeek };
}
