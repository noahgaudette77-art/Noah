import { describe, expect, it } from 'vitest';
import { habitStreak } from '../src/logic/habitStreak';

describe('habit streak', () => {
  const h = { '2026-12-10': { protein: true }, '2026-12-11': { protein: true }, '2026-12-12': { protein: true }, '2026-12-13': { sleep: true } };
  it('counts back from today when today is done', () => {
    expect(habitStreak({ ...h, '2026-12-13': { protein: true } }, 'protein', '2026-12-13')).toBe(4);
  });
  it('stays alive from yesterday when today is not done yet', () => {
    expect(habitStreak(h, 'protein', '2026-12-13')).toBe(3);
  });
  it('resets after a full missed day', () => {
    expect(habitStreak(h, 'protein', '2026-12-14')).toBe(0);
    expect(habitStreak(h, 'sleep', '2026-12-13')).toBe(1);
    expect(habitStreak(h, 'steps', '2026-12-13')).toBe(0);
  });
});
