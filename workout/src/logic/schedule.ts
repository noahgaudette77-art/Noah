import { DAYS, META, dayForWeekday } from '../data/program';
import type { DayPlan } from '../data/types';
import { addDays, diffDays } from './dates';

export interface ProgramDay {
  date: string;
  plan: DayPlan;
  /** 1-based week of the program; 0 before the start date */
  week: number;
  /** days until the program starts (0 once started) */
  daysUntilStart: number;
  started: boolean;
  finished: boolean;
}

/** The plan weekday for a date: Day 1 always runs the Monday plan (1), Day 2 Tuesday's, ... Day 7 Sunday's (0),
 *  whatever real weekday Day 1 falls on. */
export function programWeekday(date: string): number {
  const offset = diffDays(date, META.startDate);
  return (1 + (((offset % 7) + 7) % 7)) % 7;
}

export function programDay(date: string): ProgramDay {
  const offset = diffDays(date, META.startDate);
  const started = offset >= 0;
  const week = started ? Math.floor(offset / 7) + 1 : 0;
  return {
    date,
    plan: dayForWeekday(programWeekday(date)),
    week,
    daysUntilStart: started ? 0 : -offset,
    started,
    finished: week > META.weeks,
  };
}

/** The session the Today screen should feature. Before the start date we preview day one. */
export function featuredDay(today: string): ProgramDay {
  const pd = programDay(today);
  if (!pd.started) return { ...programDay(META.startDate), daysUntilStart: pd.daysUntilStart, started: false };
  return pd;
}

/** The 7 dates of the program week containing `date` (or week 1 before the start). A program week starts on
 *  Day 1's weekday, so a Saturday start gives Saturday-to-Friday weeks. */
export function weekDates(date: string): string[] {
  const offset = Math.max(0, diffDays(date, META.startDate));
  const first = addDays(META.startDate, Math.floor(offset / 7) * 7);
  return Array.from({ length: 7 }, (_, i) => addDays(first, i));
}

export const strengthDays = () => DAYS.filter((d) => d.kind === 'strength');
