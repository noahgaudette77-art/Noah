import { afterEach, describe, expect, it } from 'vitest';
import { DAYS, DEFAULT_START, META } from '../src/data/program';
import { setState } from '../src/logic/store';
import { programDay, programWeekday, weekDates } from '../src/logic/schedule';
import { dayNumber } from '../src/logic/motivation';

const setStart = (d?: string) => setState((s) => ({ ...s, settings: { ...s.settings, startDate: d } }));
const mondayPlan = DAYS.find((d) => d.weekday === 1)!;
const sundayPlan = DAYS.find((d) => d.weekday === 0)!;

describe('a movable Day 1', () => {
  afterEach(() => setStart(undefined));

  it('defaults to the program start', () => {
    expect(META.startDate).toBe(DEFAULT_START);
    expect(programDay(DEFAULT_START).plan.key).toBe(mondayPlan.key);
  });

  it('a Saturday Day 1 runs the Monday plan and Saturday-to-Friday weeks', () => {
    setStart('2026-12-05'); // a Saturday
    expect(META.startDate).toBe('2026-12-05');
    expect(programWeekday('2026-12-05')).toBe(1);
    expect(programDay('2026-12-05').plan.key).toBe(mondayPlan.key);
    expect(programDay('2026-12-11').plan.key).toBe(sundayPlan.key); // Friday is day 7
    expect(programDay('2026-12-12').plan.key).toBe(mondayPlan.key); // next Saturday, week 2
    expect(programDay('2026-12-12').week).toBe(2);
    expect(weekDates('2026-12-09')).toEqual(['2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11']);
    expect(programDay('2026-12-04').started).toBe(false);
    expect(dayNumber('2026-12-05')).toBe(1);
  });
});
