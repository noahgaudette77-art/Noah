import { describe, expect, it } from 'vitest';
import { emptyState, mergeStates, parseState } from '../src/logic/storage';
import { proteinTotal } from '../src/data/types';

describe('protein (added 2026-12-08, additive)', () => {
  it('reads an older backup without protein as an empty log, everything else as before', () => {
    const old = { version: 1, sessions: [], active: null, body: [{ date: '2026-12-01', weight: 224 }], habits: { '2026-12-01': { sleep: true } }, settings: { sound: true } };
    const s = parseState(old);
    expect(s.protein).toEqual({});
    expect(s.body).toEqual(old.body);
    expect(s.habits).toEqual(old.habits);
    expect(s.settings.sound).toBe(true);
  });
  it('keeps dated meals with gram counts and drops anything malformed', () => {
    const s = parseState({ ...emptyState(), protein: { '2026-12-08': { breakfast: 45, lunch: 50, dinner: -3, snacks: 'x', brunch: 9 }, nope: { lunch: 20 } } });
    expect(s.protein).toEqual({ '2026-12-08': { breakfast: 45, lunch: 50 } });
  });
  it('adds the meals into one total', () => {
    expect(proteinTotal({ breakfast: 45, lunch: 50, dinner: 60, snacks: 25 })).toBe(180);
    expect(proteinTotal(undefined)).toBe(0);
  });
  it('merges an imported backup meal by meal, keeping both sides', () => {
    const cur = { ...emptyState(), protein: { '2026-12-07': { lunch: 40 }, '2026-12-08': { breakfast: 30 } } };
    const inc = { ...emptyState(), protein: { '2026-12-08': { dinner: 55 } } };
    expect(mergeStates(cur, inc).protein).toEqual({ '2026-12-07': { lunch: 40 }, '2026-12-08': { breakfast: 30, dinner: 55 } });
  });
  it('survives a save and load round trip', () => {
    const s = { ...emptyState(), protein: { '2026-12-08': { breakfast: 45, snacks: 20 } } };
    expect(parseState(JSON.parse(JSON.stringify(s))).protein).toEqual(s.protein);
  });
});
