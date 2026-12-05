// Motivation mechanics, all derived from data the app already stores. Pure functions, tested.
import { DAYS, EXERCISES, HABITS, META, dayByKey, dayForSession } from '../data/program';
import type { BodyEntry, DayPlan, ExerciseLog, HabitDay, SessionLog, SetLog } from '../data/types';
import { avg7, leanAt, weightAtBodyFat } from './body';
import { addDays, diffDays, fmtShort } from './dates';
import { programDay, weekDates } from './schedule';
import { volume } from './progression';

const DAYS_PER_MONTH = 30.44;
export const PROGRAM_DAYS = 365;

/** Day 1 is the start date; 0 before it. */
export function dayNumber(today: string): number {
  const d = diffDays(today, META.startDate);
  return d < 0 ? 0 : Math.min(PROGRAM_DAYS, d + 1);
}

/** A session counts once it has logged work. */
export const hasWork = (s: SessionLog) => s.exercises.some((e) => e.sets.some((x) => x.done)) || s.cardioDone.length > 0;

/** Flexible weeks: each program week holds the program's sessions (rest days are the ones you skip), in any order. */
export const WEEK_SESSIONS = DAYS.filter((d) => d.kind !== 'rest');
/** Rest days a program week allows before a streak breaks: the days that hold no session. */
export const REST_PER_WEEK = 7 - WEEK_SESSIONS.length;
/** Session keys done in the program week containing `date`. */
export function weekDone(sessions: SessionLog[], date: string): Set<string> {
  const ds = new Set(weekDates(date));
  return new Set(sessions.filter((s) => ds.has(s.date) && hasWork(s)).map((s) => s.dayKey));
}
/** Sessions still to do this program week, in plan order. */
export const weekLeft = (sessions: SessionLog[], date: string) => { const d = weekDone(sessions, date); return WEEK_SESSIONS.filter((x) => !d.has(x.key)); };
/** What Today suggests: what you already did today, else the planned session if it is still left, else the next one left. */
export function suggestedKey(sessions: SessionLog[], date: string): string {
  const doneToday = sessions.find((s) => s.date === date && hasWork(s));
  if (doneToday) return doneToday.dayKey;
  const plan = programDay(date).plan;
  // a planned rest day stays a rest day (the week picker still lets you choose a session)
  if (plan.kind === 'rest') return plan.key;
  const left = weekLeft(sessions, date);
  return left.some((x) => x.key === plan.key) ? plan.key : left[0]?.key ?? plan.key;
}

/** The session Today's picker chose for a date ("Do a different one": Today.tsx keeps it for the tab under
 *  `tempo-pick-<date>`), or null. */
export function storedPick(date: string): string | null {
  try { return typeof sessionStorage === 'undefined' ? null : sessionStorage.getItem(`tempo-pick-${date}`); } catch { return null; }
}

/**
 * The session a day holds: one rule for every screen that names a day's session (Today, Week, a day's page).
 * The session logged that day; else the pick made for it on Today; else, if the weekday's plan is rest, rest; else
 * the planned session, unless it is already done this week, in which case the first one left (rest when none are
 * left). `pick` defaults to the stored pick; pass null to leave it out.
 */
export function planFor(sessions: SessionLog[], date: string, pick: string | null = storedPick(date)): DayPlan {
  const done = sessions.find((s) => s.date === date && hasWork(s));
  if (done) return dayForSession(done);
  if (pick) return dayByKey(pick);
  const plan = programDay(date).plan;
  if (plan.kind === 'rest' || !weekDone(sessions, date).has(plan.key)) return plan;
  return weekLeft(sessions, date)[0] ?? dayByKey('off');
}

/** A day counts as done when any session that day has logged work (weeks are flexible). */
export function dayDone(sessions: SessionLog[], date: string): boolean {
  return sessions.some((s) => s.date === date && hasWork(s));
}

/**
 * Consecutive scheduled training days completed, counting back from today. Rest days neither add nor
 * break it. Today only counts once it is done; an unfinished today never breaks the streak.
 */
export function streak(sessions: SessionLog[], today: string): { current: number; longest: number } {
  if (diffDays(today, META.startDate) < 0) return { current: 0, longest: 0 };
  // Consecutive days trained, counting back from today. Each program week allows its rest days (REST_PER_WEEK)
  // on any days; one more empty day in the same week breaks it. An unfinished today never breaks it.
  const worked = new Set(sessions.filter(hasWork).map((s) => s.date));
  let current = 0;
  const rest = new Map<number, number>();
  for (let d = today; diffDays(d, META.startDate) >= 0; d = addDays(d, -1)) {
    if (worked.has(d)) { current++; continue; }
    if (d === today) continue;
    const w = programDay(d).week, used = rest.get(w) ?? 0;
    if (used < REST_PER_WEEK) { rest.set(w, used + 1); continue; }
    break;
  }
  let longest = 0, run = 0;
  let restF = new Map<number, number>();
  for (let d = META.startDate; diffDays(today, d) >= 0; d = addDays(d, 1)) {
    if (worked.has(d)) { run++; longest = Math.max(longest, run); continue; }
    if (d === today) continue;
    const w = programDay(d).week, used = restF.get(w) ?? 0;
    if (used < REST_PER_WEEK) { restF.set(w, used + 1); continue; }
    run = 0; restF = new Map([[w, 1]]);
  }
  return { current, longest: Math.max(longest, current) };
}

export interface WeekRings {
  lift: { done: number; goal: number };
  conditioning: { done: number; goal: number };
  habits: { done: number; goal: number };
}

/** Rings for the program week containing `date`. */
export function weekRings(sessions: SessionLog[], habits: Record<string, HabitDay>, date: string): WeekRings {
  const dates = weekDates(date);
  const done = weekDone(sessions, date);
  const lift = DAYS.filter((x) => x.kind === 'strength' && done.has(x.key)).length;
  const cond = DAYS.filter((x) => x.kind === 'conditioning' && done.has(x.key)).length;
  let h = 0;
  for (const d of dates) h += HABITS.filter((x) => habits[d]?.[x.id]).length;
  return {
    lift: { done: lift, goal: DAYS.filter((x) => x.kind === 'strength').length },
    conditioning: { done: cond, goal: DAYS.filter((x) => x.kind === 'conditioning').length },
    habits: { done: h, goal: 7 * HABITS.length },
  };
}

/**
 * Consistency score 0-100 over the last 28 days (or since the start): 70% training days done vs
 * scheduled, 30% habit checks. Days still ahead never count against you; null before day one.
 */
export function consistency(sessions: SessionLog[], habits: Record<string, HabitDay>, today: string): number | null {
  if (diffDays(today, META.startDate) < 0) return null;
  let scheduled = 0, done = 0, hDone = 0, hDays = 0;
  for (let i = 0; i < 28; i++) {
    const d = addDays(today, -i);
    if (diffDays(d, META.startDate) < 0) break;
    const isToday = i === 0;
    const ok = dayDone(sessions, d);
    if (!isToday || ok) { scheduled += WEEK_SESSIONS.length / 7; if (ok) done++; }
    const checks = HABITS.filter((x) => habits[d]?.[x.id]).length;
    if (!isToday || checks > 0) { hDays++; hDone += checks; }
  }
  if (scheduled === 0 && hDays === 0) return null;
  const s = scheduled ? Math.min(1, done / scheduled) : 1;
  const h = hDays ? hDone / (hDays * HABITS.length) : 0;
  return Math.round(100 * (0.7 * s + 0.3 * h));
}

// ---------------------------------------------------------------- milestones

export interface Milestone {
  bf: number;
  lean: number;
  month: number;
  date: string;
  weight: number;
  reached: boolean;
}

/** Best current estimate of scale weight: 7-day average, else the latest weigh-in, else the start weight. */
export function currentWeight(body: BodyEntry[], today: string): number {
  const a = avg7(body, today);
  if (a != null) return a;
  const last = [...body].filter((b) => b.weight != null && diffDays(today, b.date) >= 0).sort((x, y) => (x.date < y.date ? 1 : -1))[0];
  return last?.weight ?? META.start.weightLb;
}

/** Body fat implied by a weight, given the modelled lean mass on that program day. */
export const bodyFatAt = (weight: number, day = 0) => Math.max(0, (1 - leanAt(day) / weight) * 100);

export function milestones(body: BodyEntry[], today: string) {
  const w = currentWeight(body, today);
  const day = Math.max(0, diffDays(today, META.startDate));
  const bf = bodyFatAt(w, day);
  const list: Milestone[] = META.projection
    .filter((p, i, a) => p.month > 0 && p.month <= 9 && !(i > 0 && a[i - 1].bf === p.bf))
    .map((p) => {
      const weight = weightAtBodyFat(p.bf, p.lean);
      return { bf: p.bf, lean: p.lean, month: p.month, date: addDays(META.startDate, Math.round(p.month * DAYS_PER_MONTH)), weight, reached: w <= weight + 0.05 };
    });
  const next = list.find((m) => !m.reached) ?? null;
  // fat to lose = fat now minus fat at the checkpoint (lean mass grows in between)
  const fatNow = w - leanAt(day);
  const fatToNext = next ? Math.max(0, fatNow - (next.weight - next.lean)) : 0;
  const goal = [...META.projection].reverse().find((p) => p.month <= 9)!;
  const total = META.start.weightLb - weightAtBodyFat(goal.bf, goal.lean);
  const progress = Math.max(0, Math.min(1, (META.start.weightLb - w) / total));
  return { weight: w, bf, list, next, fatToNext, progress, start: { bf: META.start.bodyFat, weight: META.start.weightLb } };
}

/** Target physique stage 0..3: one step per checkpoint reached (210, 200, 190 lb on the plan). */
export function physiqueStage(body: BodyEntry[], today: string): number {
  const { list } = milestones(body, today);
  return Math.min(3, list.filter((m) => m.reached).length);
}

// ---------------------------------------------------------------- personal records

/** Estimated one-rep max (Epley). Bodyweight sets compare on reps. */
export const e1rm = (s: SetLog) => (s.weight > 0 ? s.weight * (1 + s.reps / 30) : s.reps);

export interface PR {
  exerciseId: string;
  set: SetLog;
  previous: SetLog;
}

/** Best previous working set of an exercise across finished sessions (excluding one session). */
export function bestSet(sessions: SessionLog[], exerciseId: string, excludeId?: string): SetLog | null {
  let best: SetLog | null = null;
  for (const s of sessions) {
    if (s.id === excludeId) continue;
    for (const e of s.exercises) {
      if (e.exerciseId !== exerciseId) continue;
      for (const x of e.sets) if (x.done && !x.drop && (!best || e1rm(x) > e1rm(best))) best = x;
    }
  }
  return best;
}

/** A completed set is a PR when it beats the previous best estimate; first-ever sessions never count. */
export function prFor(sessions: SessionLog[], exerciseId: string, set: SetLog, excludeId?: string): PR | null {
  if (!set.done || set.drop) return null;
  const prev = bestSet(sessions, exerciseId, excludeId);
  if (!prev) return null;
  return e1rm(set) > e1rm(prev) + 1e-9 ? { exerciseId, set, previous: prev } : null;
}

export function sessionPRs(sessions: SessionLog[], session: SessionLog): PR[] {
  const out: PR[] = [];
  for (const e of session.exercises) {
    const best = [...e.sets].filter((s) => s.done && !s.drop).sort((a, b) => e1rm(b) - e1rm(a))[0];
    if (!best) continue;
    const pr = prFor(sessions, e.exerciseId, best, session.id);
    if (pr) out.push(pr);
  }
  return out;
}

// ---------------------------------------------------------------- weekly review

export interface WeeklyReview {
  weekStart: string;
  sessionsDone: number;
  sessionsPlanned: number;
  volume: number;
  volumeLast: number;
  weightChange: number | null;
  focus: string;
}

const weekVolume = (sessions: SessionLog[], dates: string[]) =>
  sessions.filter((s) => dates.includes(s.date)).reduce((a, s) => a + s.exercises.reduce((b, e) => b + volume(e), 0), 0);

function topSet(log: ExerciseLog) {
  const sets = log.sets.filter((s) => s.done && !s.drop);
  if (!sets.length) return null;
  return { weight: Math.max(...sets.map((s) => s.weight)), reps: sets.reduce((a, s) => a + s.reps, 0) };
}

/** The review for the program week ending on (or containing) `date`, with one specific focus for next week. */
export function weeklyReview(sessions: SessionLog[], body: BodyEntry[], habits: Record<string, HabitDay>, date: string): WeeklyReview {
  const dates = weekDates(date);
  const prev = dates.map((d) => addDays(d, -7));
  const started = diffDays(dates[6], META.startDate) >= 0;
  const doneKeys = weekDone(sessions, date);
  const done = WEEK_SESSIONS.filter((x) => doneKeys.has(x.key));
  const planned = started ? WEEK_SESSIONS : [];
  const missed = started && diffDays(date, dates[6]) >= 0 ? WEEK_SESSIONS.filter((x) => !doneKeys.has(x.key)) : [];
  const end = dates[6];
  const a = avg7(body, end);
  const b = avg7(body, addDays(end, -7));
  const weightChange = a != null && b != null ? +(a - b).toFixed(1) : null;

  let focus = '';
  if (missed.length) {
    const names = missed.map((x) => x.title);
    focus = `You missed ${names.join(' and ')}. Keep the same days next week; if a morning slips, do the session that evening rather than skipping it.`;
  }
  if (!focus) {
    // a lift that has not moved (same top weight, no more total reps) across its last two logs
    const byEx = new Map<string, { date: string; log: ExerciseLog }[]>();
    for (const s of [...sessions].sort((x, y) => (x.date < y.date ? 1 : -1))) {
      for (const e of s.exercises) if (e.sets.some((x) => x.done)) byEx.set(e.exerciseId, [...(byEx.get(e.exerciseId) ?? []), { date: s.date, log: e }]);
    }
    for (const [id, logs] of byEx) {
      if (logs.length < 3 || diffDays(date, logs[0].date) > 7) continue;
      const [t0, t1, t2] = logs.slice(0, 3).map((l) => topSet(l.log));
      if (t0 && t1 && t2 && t0.weight === t1.weight && t1.weight === t2.weight && t0.reps <= t2.reps && t0.weight > 0) {
        focus = `${EXERCISES[id].name} has stayed at ${t0.weight} lb for three sessions. Add one rep per set before adding load, and keep the 3 s lowering.`;
        break;
      }
    }
  }
  if (!focus) {
    const protein = dates.filter((d) => habits[d]?.protein).length;
    if (protein < 5) focus = `Protein was logged on ${protein} of 7 days. Hit 170 g every day next week: about 40 g at each of four meals.`;
  }
  if (!focus && weightChange != null && diffDays(date, META.startDate) >= 21 && weightChange > -0.3) {
    focus = `The 7-day average moved ${weightChange >= 0 ? '+' : ''}${weightChange} lb. Weigh every morning and keep calories at 2,300 to 2,500, every day including weekends.`;
  }
  if (!focus) focus = 'Everything is on track. Take the +5 lb jumps the app suggests and keep stopping 1 to 2 reps short.';
  return {
    weekStart: dates[0], sessionsDone: done.length, sessionsPlanned: planned.length,
    volume: weekVolume(sessions, dates), volumeLast: weekVolume(sessions, prev), weightChange, focus,
  };
}

export const fmtMilestoneDate = (iso: string) => fmtShort(iso);
