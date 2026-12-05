// A record is said one way everywhere (the record moment, the summary, the cards): recordWords in src/lib/summaryCard.
import { describe, expect, it } from 'vitest';
import type { SessionLog, SetLog } from '../src/data/types';
import { liftInSentence, recordWords } from '../src/lib/summaryCard';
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

describe('liftInSentence', () => {
  it('lowers a lift name for a sentence, keeping acronyms and proper names', () => {
    expect(liftInSentence('Incline Press')).toBe('incline press');
    expect(liftInSentence('Single-Leg RDL')).toBe('single-leg RDL');
    expect(liftInSentence('DB RDL')).toBe('DB RDL');
    expect(liftInSentence('Bulgarian Split Squat')).toBe('Bulgarian split squat');
    expect(liftInSentence('Push-Up')).toBe('push-up');
  });
});
