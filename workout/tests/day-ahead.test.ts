import { afterEach, describe, expect, it } from 'vitest';
import { isAhead, startDateFor } from '../src/components/DayView';
import { META } from '../src/data/program';
import type { SessionLog } from '../src/data/types';
import { addDays } from '../src/logic/dates';
import { planFor, streak } from '../src/logic/motivation';
import { finishSession, startSession, updateSet } from '../src/logic/session';
import { getState, setState } from '../src/logic/store';

const S = META.startDate; // Mon 2026-11-30
const log = (date: string, dayKey: string, lifted = true): SessionLog => ({
  id: `${date}-${dayKey}`, date, dayKey: dayKey as SessionLog['dayKey'], startedAt: Date.parse(`${date}T11:00:00Z`), finishedAt: Date.parse(`${date}T12:00:00Z`),
  exercises: lifted ? [{ exerciseId: 'inclinePress', stage: 'load', sets: [{ weight: 35, reps: 10, rir: 2, done: true }] }] : [],
  cardioDone: lifted ? [] : ['inclineWalk'],
});
/** the QA "mid-program" fixture: two weeks logged Monday to Saturday */
const midProgram = () => [0, 1].flatMap((w) =>
  ([['upperA', 0], ['lowerA', 1], ['bike', 2], ['upperB', 3], ['lowerB', 4], ['easy', 5]] as const).map(([k, off]) => log(addDays(S, w * 7 + off), k, k !== 'bike' && k !== 'easy')));

describe('a day still ahead is done today instead (the day page\'s bar)', () => {
  const before = getState();
  afterEach(() => setState(() => before));

  it('only a later day is ahead; Today\'s early day one is not', () => {
    expect(isAhead('2026-12-15', '2026-12-14')).toBe(true);
    expect(isAhead('2026-12-14', '2026-12-14')).toBe(false);
    expect(isAhead('2026-12-10', '2026-12-14')).toBe(false);
    expect(isAhead(S, '2026-11-28', true)).toBe(false);
  });

  it('is stored under today; today and a missed day keep their own date', () => {
    expect(startDateFor('2026-12-15', '2026-12-14')).toBe('2026-12-14');
    expect(startDateFor('2026-12-21', '2026-12-14')).toBe('2026-12-14');
    expect(startDateFor('2026-12-14', '2026-12-14')).toBe('2026-12-14');
    expect(startDateFor('2026-12-10', '2026-12-14')).toBe('2026-12-10');
    // before the program starts, a session counts as day one, as Today's "Run day one early" does
    expect(startDateFor('2026-12-02', '2026-11-28')).toBe(S);
    expect(startDateFor(S, '2026-11-28', true)).toBe(S);
  });

  it('Mon Dec 14, mid-program: Tuesday\'s session started from its page is logged on Monday and the streak reads 13', () => {
    setState((s) => ({ ...s, sessions: midProgram(), active: null }));
    const now = '2026-12-14';
    expect(streak(getState().sessions, now).current).toBe(12);
    const plan = planFor(getState().sessions, '2026-12-15', null);
    expect(plan.key).toBe('lowerA');
    startSession(plan.key, startDateFor('2026-12-15', now));
    const ex = getState().active!.exercises[0];
    updateSet(ex.exerciseId, 0, { done: true });
    const done = finishSession()!;
    expect(done.date).toBe('2026-12-14');
    expect(done.dayKey).toBe('lowerA');
    expect(getState().sessions.some((x) => x.date === '2026-12-15')).toBe(false);
    expect(streak(getState().sessions, now).current).toBe(13);
  });
});
