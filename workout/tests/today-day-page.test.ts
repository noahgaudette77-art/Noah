// Today and the day page, polish round 2: a missed day is done today (L2-1), the streak line counts only the days
// still to come (L2-3), and a rest day's page says its next session instead of a slogan, without repeating its walk
// in the hero (L2-5).
import { afterEach, describe, expect, it } from 'vitest';
import { canLogFor, daySentences, isPast, nextSession, nextWords, startDateFor, todayFor } from '../src/components/DayView';
import { weekLeftWords } from '../src/components/Motivation';
import { META, dayByKey } from '../src/data/program';
import type { SessionLog } from '../src/data/types';
import { addDays } from '../src/logic/dates';
import { dayDone, planFor } from '../src/logic/motivation';
import { finishSession, startSession, updateSet } from '../src/logic/session';
import { getState, setState } from '../src/logic/store';

const S = META.startDate; // Mon 2026-11-30
const log = (date: string, dayKey: string): SessionLog => ({
  id: `${date}-${dayKey}`, date, dayKey: dayKey as SessionLog['dayKey'], startedAt: Date.parse(`${date}T11:00:00Z`), finishedAt: Date.parse(`${date}T12:00:00Z`),
  exercises: [{ exerciseId: 'inclinePress', stage: 'load', sets: [{ weight: 35, reps: 10, rir: 2, done: true }] }], cardioDone: [],
});
const d = (n: number) => addDays(S, n); // d(0) Mon Nov 30 ... d(6) Sun Dec 6

describe('the streak line counts only what can still be done this week', () => {
  it('Wednesday, nothing logged: Thursday and Friday are named', () => {
    expect(weekLeftWords([], d(2))).toBe('Thursday and Friday left.');
  });
  it('Saturday, nothing logged: only the weekend is left, and it holds no session', () => {
    expect(weekLeftWords([], d(5))).toBe('Nothing left this week.');
  });
  it('Monday, nothing logged: four session days, four sessions', () => {
    expect(weekLeftWords([], d(0))).toBe('4 sessions left this week.');
  });
  it('names today as today', () => {
    const two = [log(d(0), 'upperA'), log(d(1), 'lowerA')];
    expect(weekLeftWords(two, d(3))).toBe('Today and Friday left.');
    expect(weekLeftWords([...two, log(d(3), 'upperB')], d(3))).toBe('Friday left.');
    expect(weekLeftWords([...two, log(d(3), 'upperB')], d(4))).toBe('Today is the last one this week.');
  });
  it('counts when fewer sessions are left than days to do them on', () => {
    // Upper B done on the Wednesday rest day: one session left, Thursday or Friday
    expect(weekLeftWords([log(d(0), 'upperA'), log(d(1), 'lowerA'), log(d(2), 'upperB')], d(2))).toBe('1 session left this week.');
  });
  it('every session done', () => {
    expect(weekLeftWords([log(d(0), 'upperA'), log(d(1), 'lowerA'), log(d(3), 'upperB'), log(d(4), 'lowerB')], d(5))).toBe('Every session this week is done.');
  });
  it('a day stepped back to on Today counts itself, and not the days gone by after it', () => {
    // Today is Wednesday; Monday is being logged; Tuesday has gone by (struck in the cells)
    expect(weekLeftWords([], d(0), d(2))).toBe('3 sessions left this week.');
    expect(weekLeftWords([log(d(0), 'upperA')], d(1), d(2))).toBe('3 sessions left this week.');
    expect(weekLeftWords([log(d(0), 'upperA'), log(d(1), 'lowerA')], d(1), d(2))).toBe('Thursday and Friday left.');
  });
});

describe('a day gone by, opened from the week, is done today', () => {
  const before = getState();
  afterEach(() => setState(() => before));

  it('only an earlier day is gone by; one before day one cannot be logged for its date', () => {
    expect(isPast('2026-12-15', '2026-12-16')).toBe(true);
    expect(isPast('2026-12-16', '2026-12-16')).toBe(false);
    expect(isPast('2026-12-17', '2026-12-16')).toBe(false);
    expect(canLogFor(S, '2026-12-02')).toBe(true);
    expect(canLogFor(addDays(S, -1), '2026-12-02')).toBe(false);
    expect(todayFor('2026-12-16')).toBe('2026-12-16');
    expect(todayFor('2026-11-28')).toBe(S);
    // logged for its own date, it keeps that date (the quiet "Log it for ...", and Today stepped back)
    expect(startDateFor('2026-12-15', '2026-12-16')).toBe('2026-12-15');
  });

  it('Wed Dec 16: Tuesday\'s missed Lower A, done today, is stored under Wednesday', () => {
    setState((s) => ({ ...s, sessions: [log('2026-12-14', 'upperA')], active: null }));
    const now = '2026-12-16';
    const plan = planFor(getState().sessions, '2026-12-15', null);
    expect(plan.key).toBe('lowerA');
    startSession(plan.key, todayFor(now));
    updateSet(getState().active!.exercises[0].exerciseId, 0, { done: true });
    const done = finishSession()!;
    expect(done.date).toBe(now);
    expect(dayDone(getState().sessions, '2026-12-15')).toBe(false);
    expect(dayDone(getState().sessions, now)).toBe(true);
  });
});

describe('a rest day says what to do with it, and what comes next', () => {
  it('the hero leaves the walk to the plate\'s row', () => {
    expect(daySentences(dayByKey('restSat'))).toEqual(['No lifting.', 'Eat the protein, sleep 7 to 9 hours.']);
    expect(daySentences(dayByKey('walk'))).toEqual(['No lifting.', 'Eat the protein, sleep 7 to 9 hours.']);
    expect(daySentences(dayByKey('upperA'))[0]).toBe('Chest, back, shoulders.');
  });
  it('closes on the next session', () => {
    const wed = nextSession([], d(2))!;
    expect(wed.date).toBe(d(3));
    expect(nextWords(wed, d(2), d(2))).toBe('Tomorrow: Upper B.');
    // seen from another day, the day is named, so it never reads as the day after today
    expect(nextWords(wed, d(2), d(0))).toBe('Thursday: Upper B.');
    const sat = nextSession([], d(5))!;
    expect(sat.date).toBe(d(7));
    expect(nextWords(sat, d(5), d(5))).toBe('Monday: Upper A.');
  });
});
