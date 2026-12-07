// Settings (src/screens/Settings.tsx): the two rules the page writes by. Choosing a vibe never moves the Sound
// switch (polish round 1, L1-37) and never turns a stored sound-off on (round 2, L2-29), while an untouched Cold Open
// keeps its sound (storage.ts: vibeMute missing = on); moving Day 1 says what changes before it does (L1-34), in
// sentence case (L2-35).
import { describe, expect, it } from 'vitest';
import { addDays } from '../src/logic/dates';
import { type Settings, type Vibe, emptyState, vibeOf } from '../src/logic/storage';
import { soundModel, soundPatch } from '../src/lib/sound';
import { moveWords, stamp, vibePatch } from '../src/screens/Settings';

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
  it('sound on in the Cold Open stays on when it goes Classic (it used to fall silent)', () => {
    const on = { ...base(), vibeMute: false };
    expect(soundModel(on).on).toBe(true);
    expect(soundModel({ ...on, vibe: 'classic' }).on).toBe(false); // the old write, for the record
    expect(soundModel(choose(on, 'classic')).on).toBe(true);
  });
});

describe('the stored default is not a choice; a sound-off made with the switch is honoured in either vibe', () => {
  // every backup older than the vibeMute key, the owner's phone and every QA fixture: audio false and no vibeMute
  const untouched: [string, Settings][] = [
    ['{ audio: false }', { ...base(), audio: false }],
    ["{ audio: false, vibe: 'cold' }", { ...base(), audio: false, vibe: 'cold' }],
  ];
  it.each(untouched)('%s keeps its Cold Open sound (missing vibeMute = on), through Classic and back', (_, s) => {
    expect(s.vibeMute).toBeUndefined();
    expect(soundModel(s).on).toBe(true);
    const classic = choose(s, 'classic');
    expect(soundModel(classic).on).toBe(true);
    const cold = choose(classic, 'cold');
    expect(soundModel(cold).on).toBe(true);
  });
  it('a sound-off in Classic stays off through the Cold Open and back, and audio is never turned on', () => {
    const s: Settings = { ...base(), vibe: 'classic', audio: false };
    expect(soundModel(s).on).toBe(false);
    const cold = choose(s, 'cold');
    expect(soundModel(cold).on).toBe(false);
    expect(cold.audio).toBe(false);
    expect(cold.vibeMute).toBe(true);
    expect(soundModel(choose(cold, 'classic')).on).toBe(false);
  });
  it('the switch turned off in the Cold Open stays off in both vibes', () => {
    const s = { ...base(), ...soundPatch.master(false) };
    expect(soundModel(s).on).toBe(false);
    expect(soundModel(choose(s, 'classic')).on).toBe(false);
    expect(soundModel(choose(choose(s, 'classic'), 'cold')).on).toBe(false);
  });
  it('audio stored on with no vibeMute reads on, and stays on through both vibes', () => {
    const s = { ...base(), audio: true };
    expect(soundModel(s).on).toBe(true);
    expect(soundModel(choose(choose(s, 'classic'), 'cold')).on).toBe(true);
    expect(choose(s, 'classic').audio).toBe(true);
  });
  it('a stored vibeMute still decides in the Cold Open', () => {
    expect(soundModel({ ...base(), audio: false, vibeMute: false }).on).toBe(true);
    expect(soundModel({ ...base(), audio: true, vibeMute: true }).on).toBe(false);
  });
});

describe('moving Day 1 says what changes', () => {
  const S = '2026-11-30'; // a Monday, the mid-program fixture's Day 1
  // the mid-program fixture: Monday to Saturday for two weeks, twelve sessions
  const log = [0, 1].flatMap((w) => [0, 1, 2, 3, 4, 5].map((d) => ({ date: addDays(S, w * 7 + d) })));
  it('today becomes Day 1: the reviewers\' case', () => {
    expect(moveWords(log, S, '2026-12-14', '2026-12-14')).toBe('Day 15 becomes Day 1. 12 sessions move to before Day 1.');
  });
  it('a later day this week', () => {
    expect(moveWords(log, S, '2026-12-17', '2026-12-14')).toBe('Day 1 moves from Mon, Nov 30 to Thu, Dec 17, in 3 days. 12 sessions move to before Day 1.');
    expect(moveWords(log, S, '2026-12-15', '2026-12-14')).toBe('Day 1 moves from Mon, Nov 30 to Tue, Dec 15, tomorrow. 12 sessions move to before Day 1.');
  });
  it('a day in the middle: only the sessions before it move, one is said as one', () => {
    expect(moveWords(log, S, '2026-12-08', '2026-12-14')).toBe('Day 15 becomes Day 7. 7 sessions move to before Day 1.');
    expect(moveWords(log, S, '2026-12-01', '2026-12-14')).toBe('Day 15 becomes Day 14. 1 session moves to before Day 1.');
  });
  it('earlier: sessions before Day 1 join the program', () => {
    const later = '2026-12-07';
    expect(moveWords(log, later, S, '2026-12-14')).toBe('Day 8 becomes Day 15. 6 sessions from before Day 1 join the program.');
  });
  it('the running copy never capitalises the bucket in the middle of a sentence', () => {
    for (const to of ['2026-12-14', '2026-12-08', '2026-12-01']) expect(moveWords(log, S, to, '2026-12-14')).not.toMatch(/Before day one/);
  });
  it('before the program has started', () => {
    expect(moveWords([], '2026-12-21', '2026-12-14', '2026-12-14')).toBe('Today becomes Day 1.');
    expect(moveWords([], '2026-12-21', '2026-12-24', '2026-12-14')).toBe('Day 1 moves from Mon, Dec 21 to Thu, Dec 24, in 10 days.');
  });
});

describe('a backup is said by its moment (L2-28, L2-30)', () => {
  const now = new Date(2026, 11, 14, 15, 0);
  it('today by the clock, tomorrow by the clock and the word, any other day with its date', () => {
    expect(stamp(new Date(2026, 11, 14, 16, 2), now)).toBe('4:02 pm');
    expect(stamp(new Date(2026, 11, 15, 16, 2), now)).toBe('4:02 pm tomorrow');
    expect(stamp(new Date(2026, 11, 13, 16, 2), now)).toBe('Dec 13, 4:02 pm');
    expect(stamp(new Date(2026, 11, 14, 9, 5), now)).toBe('9:05 am');
  });
});
