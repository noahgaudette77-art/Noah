// Settings (src/screens/Settings.tsx): the two rules the page writes by. Choosing a vibe never moves the Sound
// switch (polish round 1, L1-37), and moving Day 1 says what changes before it does (L1-34).
import { describe, expect, it } from 'vitest';
import { addDays } from '../src/logic/dates';
import { type Settings, type Vibe, emptyState, vibeOf } from '../src/logic/storage';
import { soundModel, soundPatch } from '../src/lib/sound';
import { moveWords, vibePatch } from '../src/screens/Settings';

const base = (): Settings => emptyState().settings;
const choose = (s: Settings, v: Vibe): Settings => ({ ...s, ...vibePatch(s, v) });

describe('choosing a vibe keeps the Sound switch where it is', () => {
  // the stored shapes the owner can have: fresh (audio false, vibeMute unset), each switch written by hand in
  // either vibe, and the older fields disagreeing
  const shapes: [string, Settings][] = [
    ['a fresh install', base()],
    ['muted in the Cold Open', { ...base(), ...soundPatch.master(false) }],
    ['on in Classic', { ...base(), vibe: 'classic', ...soundPatch.master(true) }],
    ['off in Classic', { ...base(), vibe: 'classic', ...soundPatch.master(false) }],
    ['older fields that disagree', { ...base(), audio: true, vibeMute: true }],
    ['older fields that disagree, in Classic', { ...base(), vibe: 'classic', audio: false, vibeMute: false }],
  ];
  it.each(shapes)('%s: to the other vibe and back', (_, s) => {
    const on = soundModel(s).on;
    const other: Vibe = vibeOf(s) === 'cold' ? 'classic' : 'cold';
    const there = choose(s, other);
    expect(vibeOf(there)).toBe(other);
    expect(soundModel(there).on).toBe(on);
    const back = choose(there, vibeOf(s));
    expect(vibeOf(back)).toBe(vibeOf(s));
    expect(soundModel(back).on).toBe(on);
  });
  it('choosing the vibe already in use changes nothing the model reads', () => {
    for (const [, s] of shapes) expect(soundModel(choose(s, vibeOf(s)))).toEqual(soundModel(s));
  });
  it('writes only the vibe and the master pair, nothing else', () => {
    expect(Object.keys(vibePatch(base(), 'classic')).sort()).toEqual(['audio', 'vibe', 'vibeMute']);
  });
  it('a fresh install that goes Classic keeps its sound on (it used to fall silent)', () => {
    expect(soundModel(base()).on).toBe(true);
    expect(soundModel({ ...base(), vibe: 'classic' }).on).toBe(false); // the old write, for the record
    expect(soundModel(choose(base(), 'classic')).on).toBe(true);
  });
});

describe('moving Day 1 says what changes', () => {
  const S = '2026-11-30'; // a Monday, the mid-program fixture's Day 1
  // the mid-program fixture: Monday to Saturday for two weeks, twelve sessions
  const log = [0, 1].flatMap((w) => [0, 1, 2, 3, 4, 5].map((d) => ({ date: addDays(S, w * 7 + d) })));
  it('today becomes Day 1: the reviewers\' case', () => {
    expect(moveWords(log, S, '2026-12-14', '2026-12-14')).toBe('Day 15 becomes Day 1. 12 sessions move to Before day one.');
  });
  it('a later day this week', () => {
    expect(moveWords(log, S, '2026-12-17', '2026-12-14')).toBe('Day 1 moves from Mon, Nov 30 to Thu, Dec 17, in 3 days. 12 sessions move to Before day one.');
    expect(moveWords(log, S, '2026-12-15', '2026-12-14')).toBe('Day 1 moves from Mon, Nov 30 to Tue, Dec 15, tomorrow. 12 sessions move to Before day one.');
  });
  it('a day in the middle: only the sessions before it move, one is said as one', () => {
    expect(moveWords(log, S, '2026-12-08', '2026-12-14')).toBe('Day 15 becomes Day 7. 7 sessions move to Before day one.');
    expect(moveWords(log, S, '2026-12-01', '2026-12-14')).toBe('Day 15 becomes Day 14. 1 session moves to Before day one.');
  });
  it('earlier: sessions before day one join the program', () => {
    const later = '2026-12-07';
    expect(moveWords(log, later, S, '2026-12-14')).toBe('Day 8 becomes Day 15. 6 sessions from before day one join the program.');
  });
  it('before the program has started', () => {
    expect(moveWords([], '2026-12-21', '2026-12-14', '2026-12-14')).toBe('Today becomes Day 1.');
    expect(moveWords([], '2026-12-21', '2026-12-24', '2026-12-14')).toBe('Day 1 moves from Mon, Dec 21 to Thu, Dec 24, in 10 days.');
  });
});
