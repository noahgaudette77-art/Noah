// A record is said one way everywhere (the record moment, the summary, the cards): recordWords in src/lib/summaryCard.
import { describe, expect, it } from 'vitest';
import type { SessionLog, SetLog } from '../src/data/types';
import { liftInSentence, recordWords, runsText, setRuns } from '../src/lib/summaryCard';
import { prFor } from '../src/logic/motivation';

const set = (weight: number, reps: number): SetLog => ({ weight, reps, rir: 2, done: true });
const session = (id: string, date: string, sets: SetLog[]): SessionLog => ({
  id, date, dayKey: 'upperA', startedAt: Date.parse(`${date}T11:00:00Z`), finishedAt: Date.parse(`${date}T12:00:00Z`),
  exercises: [{ exerciseId: 'inclinePress', stage: 'load', sets }], cardioDone: [],
});
const log = [session('a', '2026-11-30', [set(30, 10)]), session('b', '2026-12-07', [set(35, 10), set(35, 9)])];

describe('recordWords', () => {
  it('a heavier set: one sentence in sentence case, and the set it beat with its day as the proof', () => {
    const w = recordWords(prFor(log, 'inclinePress', set(40, 10))!, log);
    expect(w.type).toBe('heaviest');
    expect(w.medal).toBe('brass');
    expect(w.sentence).toBe('Heaviest incline press yet.');
    expect(w.line).toBe('Heaviest incline press yet: 40 lb × 10.');
    expect(w.value).toBe('40 lb × 10');
    expect(w.previousDate).toBe('2026-12-07');
    expect(w.proof).toBe('Was 35 lb × 10 on Dec 7.');
  });

  it('more reps at the same weight: the line gives the reps alone', () => {
    const w = recordWords(prFor(log, 'inclinePress', set(35, 12))!, log);
    expect(w.type).toBe('reps');
    expect(w.sentence).toBe('Most incline press reps at 35 lb.');
    expect(w.line).toBe('Most incline press reps at 35 lb: 12.');
    expect(w.proof).toBe('Was 35 lb × 10 on Dec 7.');
  });

  it('a stronger set at a lighter weight: the proof is the estimate it moved', () => {
    const w = recordWords(prFor(log, 'inclinePress', set(30, 18))!, log);
    expect(w.type).toBe('strongest');
    expect(w.medal).toBe('iron');
    expect(w.sentence).toBe('Strongest incline press set yet.');
    expect(w.proof).toBe('Estimated max 47 to 48 lb.');
  });

  it('finds the day of a copied set by its value, and leaves the day out when it is not in the log', () => {
    const pr = { exerciseId: 'inclinePress', set: set(40, 10), previous: set(35, 10) };
    expect(recordWords(pr, log).proof).toBe('Was 35 lb × 10 on Dec 7.');
    expect(recordWords(pr, []).proof).toBe('Was 35 lb × 10.');
    expect(recordWords(pr, log, 'b').previousDate).toBeNull();
  });
});

describe('one form for a set and one phrasing for the best a record beat (L2-48, L3-36)', () => {
  it('says the best it beat the same way for every record, as text and as runs whose figures are marked', () => {
    const w = recordWords(prFor(log, 'inclinePress', set(40, 10))!, log);
    expect(w.was).toBe('Was 35 lb × 10 on Dec 7.');
    expect(w.wasRuns).toEqual([{ t: 'Was ' }, { t: '35', fig: true }, { t: ' lb × ' }, { t: '10', fig: true }, { t: ' on Dec 7.' }]);
    expect(runsText(w.proofRuns)).toBe(w.proof);
    expect(w.head).toBe('Heaviest incline press yet');
    expect(w.set).toEqual({ weight: 40, reps: 10 });
    expect(w.prev).toEqual({ weight: 35, reps: 10 });
    expect(w.lineRuns).toEqual(setRuns({ weight: 40, reps: 10 }));
    // a strongest set proves itself by the estimate it moved, with its figures marked; the best it beat is still said
    // the one way
    const s = recordWords(prFor(log, 'inclinePress', set(30, 18))!, log);
    expect(runsText(s.proofRuns)).toBe('Estimated max 47 to 48 lb.');
    expect(s.proofRuns.filter((r) => r.fig).map((r) => r.t)).toEqual(['47', '48']);
    expect(s.was).toBe('Was 35 lb × 10 on Dec 7.');
    // a reps record's line gives the reps alone, its weight being in the sentence
    expect(recordWords(prFor(log, 'inclinePress', set(35, 12))!, log).lineRuns).toEqual([{ t: '12', fig: true }]);
  });

  it('writes a set as figures and label runs: load, then reps; a bodyweight set is its reps', () => {
    expect(setRuns({ weight: 47.5, reps: 8 })).toEqual([{ t: '47.5', fig: true }, { t: ' lb × ' }, { t: '8', fig: true }]);
    expect(setRuns({ weight: 0, reps: 15 })).toEqual([{ t: '15', fig: true }, { t: ' reps' }]);
    expect(runsText(setRuns({ weight: 35, reps: 10 }))).toBe('35 lb × 10');
  });

  it('leaves the day out of the phrasing when the best it beat is not in the log', () => {
    const pr = { exerciseId: 'inclinePress', set: set(40, 10), previous: set(35, 10) };
    expect(recordWords(pr, []).was).toBe('Was 35 lb × 10.');
  });
});

describe('liftInSentence', () => {
  it('lowers a lift name for a sentence, keeping acronyms and proper names', () => {
    expect(liftInSentence('Incline Press')).toBe('incline press');
    expect(liftInSentence('Single-Leg RDL')).toBe('single-leg RDL');
    expect(liftInSentence('DB RDL')).toBe('DB RDL');
    expect(liftInSentence('Bulgarian Split Squat')).toBe('Bulgarian split squat');
    expect(liftInSentence('Push-Up')).toBe('push-up');
  });
});
