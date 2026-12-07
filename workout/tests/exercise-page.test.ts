// The exercise page (src/screens/ExerciseDetail.tsx): what sits beside the estimated max (polish round 2, L2-33). A
// sparkline is drawn only once it can show a change; before that the page says it in words.
import { describe, expect, it } from 'vitest';
import { estimateAside } from '../src/screens/ExerciseDetail';

const at = (...v: [string, number][]) => v.map(([date, x]) => ({ date, v: x }));

describe('beside the estimated max', () => {
  it('two identical sessions: no flat line, the words for it (the reviewers’ Lateral Raise)', () => {
    expect(estimateAside(at(['2026-12-01', 20], ['2026-12-08', 20]), 'lb')).toEqual({ spark: false, text: 'Same as Dec 1' });
  });
  it('values are compared as the figure reads them, in whole pounds', () => {
    expect(estimateAside(at(['2026-11-30', 46.67], ['2026-12-07', 46.9]), 'lb')).toEqual({ spark: false, text: 'Same as Nov 30' });
  });
  it('the latest session raised it: by how much, and when', () => {
    expect(estimateAside(at(['2026-11-30', 47], ['2026-12-07', 47], ['2026-12-14', 58.08]), 'lb')).toEqual({ spark: false, text: 'Up 11 lb on Dec 14' });
    expect(estimateAside(at(['2026-12-04', 10], ['2026-12-11', 12]), 'reps')).toEqual({ spark: false, text: 'Up 2 reps on Dec 11' });
  });
  it('the latest session fell short of the best: since when the best has stood', () => {
    expect(estimateAside(at(['2026-12-07', 50], ['2026-12-14', 45]), 'lb')).toEqual({ spark: false, text: 'Since Dec 7' });
  });
  it('one session: since then', () => {
    expect(estimateAside(at(['2026-12-14', 40]), 'lb')).toEqual({ spark: false, text: 'Since Dec 14' });
  });
  it('three different values or more: the sparkline', () => {
    expect(estimateAside(at(['2026-11-30', 40], ['2026-12-07', 45], ['2026-12-14', 50]), 'lb')).toEqual({ spark: true });
  });
  it('nothing logged: nothing beside it', () => {
    expect(estimateAside([], 'lb')).toBeNull();
  });
});
