import { describe, expect, it } from 'vitest';
import { META, dayForSession } from '../src/data/program';
import type { SessionLog } from '../src/data/types';
import { addDays } from '../src/logic/dates';
import { hasWork, planFor, suggestedKey } from '../src/logic/motivation';
import { weekDates } from '../src/logic/schedule';

const S = META.startDate; // Mon 2026-11-30
const log = (date: string, dayKey: string, lifted = true): SessionLog => ({
  id: `${date}-${dayKey}`, date, dayKey: dayKey as SessionLog['dayKey'], startedAt: Date.parse(`${date}T11:00:00Z`), finishedAt: Date.parse(`${date}T12:00:00Z`),
  exercises: lifted ? [{ exerciseId: 'inclinePress', stage: 'load', sets: [{ weight: 35, reps: 10, rir: 2, done: true }] }] : [],
  cardioDone: lifted ? [] : ['inclineWalk'],
});
/** the QA "mid-program" fixture: two weeks logged Monday to Saturday (the old program's ride and easy cardio included) */
const midProgram = () => [0, 1].flatMap((w) =>
  ([['upperA', 0], ['lowerA', 1], ['bike', 2], ['upperB', 3], ['lowerB', 4], ['easy', 5]] as const).map(([k, off]) => log(addDays(S, w * 7 + off), k, k !== 'bike' && k !== 'easy')));

// What each screen names a day. Week labels every day with planFor; a day's page shows the session logged that day,
// else planFor (src/screens/DayScreen.tsx); Today shows planFor for its date when nothing is running or picked.
const weekRow = (sessions: SessionLog[], d: string) => planFor(sessions, d, null).title;
const dayPage = (sessions: SessionLog[], d: string) => {
  const logged = sessions.find((x) => x.date === d && hasWork(x));
  return (logged ? dayForSession(logged) : planFor(sessions, d, null)).title;
};

describe('planFor: one rule for Today, Week and a day page', () => {
  it('Mon Dec 14, mid-program: every Week row matches its day page, and Today', () => {
    const s = midProgram();
    const days = weekDates('2026-12-14');
    expect(days.map((d) => weekRow(s, d))).toEqual(['Upper A', 'Lower A', 'Rest Day', 'Upper B', 'Lower B', 'Rest Day', 'Rest Day']);
    for (const d of days) expect(dayPage(s, d)).toBe(weekRow(s, d));
    expect(planFor(s, '2026-12-14', null).key).toBe('upperA');
  });

  it('Wed Dec 16 with Monday and Tuesday logged: Wednesday is the rest day on every screen', () => {
    const s = [...midProgram(), log('2026-12-14', 'upperA'), log('2026-12-15', 'lowerA')];
    const days = weekDates('2026-12-16');
    expect(days.map((d) => weekRow(s, d))).toEqual(['Upper A', 'Lower A', 'Rest Day', 'Upper B', 'Lower B', 'Rest Day', 'Rest Day']);
    for (const d of days) expect(dayPage(s, d)).toBe(weekRow(s, d));
    expect(planFor(s, '2026-12-16', null).key).toBe('walk');
  });

  it('a logged session wins, and an old program\'s session keeps its own name', () => {
    const s = midProgram();
    expect(planFor(s, '2026-12-09', 'upperA').title).toBe(dayForSession(s.find((x) => x.date === '2026-12-09')!).title);
    expect(planFor([log('2026-12-16', 'lowerB')], '2026-12-16').key).toBe('lowerB');
  });

  it('a pick made on Today wins over the plan, not over what was logged', () => {
    expect(planFor([], '2026-12-14', 'upperB').key).toBe('upperB');
    expect(planFor([log('2026-12-14', 'lowerA')], '2026-12-14', 'upperB').key).toBe('lowerA');
  });

  it('a rest weekday stays rest, even with sessions left', () => {
    expect(planFor([], '2026-12-16', null).key).toBe('walk');
    expect(planFor([], '2026-12-19', null).kind).toBe('rest');
  });

  it('a planned session already done this week gives way to the first one left, then to rest', () => {
    // Monday did Thursday's Upper B: Thursday holds the first session left (Upper A)
    const swapped = [log('2026-12-14', 'upperB')];
    expect(planFor(swapped, '2026-12-17', null).key).toBe('upperA');
    expect(planFor(swapped, '2026-12-17', null).key).toBe(suggestedKey(swapped, '2026-12-17'));
    // all four done by Wednesday: Thursday and Friday are rest (suggestedKey would repeat the plan)
    const all = [log('2026-12-14', 'upperA'), log('2026-12-15', 'lowerA'), log('2026-12-16', 'upperB'), log('2026-12-16', 'lowerB')];
    expect(planFor(all, '2026-12-17', null).kind).toBe('rest');
    expect(planFor(all, '2026-12-18', null).kind).toBe('rest');
  });

  it('reads Today\'s stored pick only where there is storage', () => {
    // node has no sessionStorage: the default pick is none
    expect(planFor([], '2026-12-14').key).toBe('upperA');
  });
});
