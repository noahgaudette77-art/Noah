import { describe, expect, it } from 'vitest';
import SOUNDS from '../src/data/sounds.json';
import { emptyState, parseState, type Settings } from '../src/logic/storage';
import { audible, CHANNELS, sound, soundModel, soundPatch } from '../src/lib/sound';
import { kindOf } from '../src/motion/haptics';
import { scrollProgress } from '../src/motion/scroll';

const base = (): Settings => emptyState().settings;

describe('one sound model over the stored settings', () => {
  it('a fresh install (Cold Open vibe, nothing muted) is on at 0.7 with every channel open', () => {
    const m = soundModel(base());
    expect(m.on).toBe(true); // storage.ts: vibeMute missing = sound on; audio: false is only the stored default
    expect(soundModel({ ...base(), ...soundPatch.master(false) }).on).toBe(false);
    expect(m.volume).toBe(0.7);
    expect(m.channels).toEqual({ interface: 1, cues: 1, narrator: 1, room: 1 });
    expect(m.ticks).toBe(true);
    expect(m.restClicks).toBe(true);
  });
  it('the master is the one switch of the vibe in use: vibeMute in the Cold Open, audio in classic', () => {
    expect(soundModel({ ...base(), vibeMute: true }).on).toBe(false);
    expect(soundModel({ ...base(), vibeMute: true, audio: true }).on).toBe(false);
    expect(soundModel({ ...base(), vibe: 'classic' }).on).toBe(false);
    expect(soundModel({ ...base(), vibe: 'classic', audio: true }).on).toBe(true);
    expect(soundModel({ ...base(), vibe: 'classic', audio: true, vibeMute: true }).on).toBe(true);
  });
  it('the narrator channel reads the narrator switch of the vibe in use; room reads ambience', () => {
    expect(soundModel({ ...base(), narrator: false }).channels.narrator).toBe(0);
    expect(soundModel({ ...base(), voice: false }).channels.narrator).toBe(1);
    expect(soundModel({ ...base(), vibe: 'classic', audio: true, voice: false }).channels.narrator).toBe(0);
    expect(soundModel({ ...base(), ambience: false }).channels.room).toBe(0);
  });
  it('writing through soundPatch gives the same model in either vibe', () => {
    for (const vibe of ['cold', 'classic'] as const) {
      const off = soundModel({ ...base(), vibe, ...soundPatch.master(false) });
      const on = soundModel({ ...base(), vibe, ...soundPatch.master(true) });
      expect(off.on).toBe(false);
      expect(on.on).toBe(true);
      expect(soundModel({ ...base(), vibe, ...soundPatch.master(true), ...soundPatch.narrator(false) }).channels.narrator).toBe(0);
      expect(soundModel({ ...base(), vibe, ...soundPatch.master(true), ...soundPatch.narrator(true) }).channels.narrator).toBe(1);
    }
    expect(soundPatch.volume(1.4)).toEqual({ volume: 1 });
    expect(soundPatch.volume(Number.NaN)).toEqual({ volume: 0.7 });
  });
  it('no stored field was renamed: an old backup loads unchanged and maps onto the model', () => {
    const old = { version: 1, sessions: [], active: null, body: [], habits: {}, settings: { sound: true, audio: true, volume: 0.4, voice: false, ticks: false, flips: true, ambience: false, vibe: 'classic' } };
    const s = parseState(old).settings;
    expect(s).toMatchObject(old.settings);
    const m = soundModel(s);
    expect(m).toEqual({ on: true, volume: 0.4, channels: { interface: 1, cues: 1, narrator: 0, room: 0 }, ticks: false, restClicks: true });
  });
  it('a bad volume never reaches the gain', () => {
    expect(soundModel({ ...base(), volume: 7 }).volume).toBe(1);
    expect(soundModel({ ...base(), volume: -1 }).volume).toBe(0);
    expect(soundModel({ ...base(), volume: undefined as never }).volume).toBe(0.7);
  });
});

describe('audibility', () => {
  const on = soundModel({ ...base(), ...soundPatch.master(true) });
  it('follows the master, the channel and the two finer switches', () => {
    expect(audible('ui-tick', on)).toBe(true);
    expect(audible('ui-tick', { ...on, on: false })).toBe(false);
    expect(audible('ui-tick', { ...on, volume: 0 })).toBe(false);
    expect(audible('open-0', { ...on, channels: { ...on.channels, narrator: 0 } })).toBe(false);
    expect(audible('room-tone', { ...on, channels: { ...on.channels, room: 0 } })).toBe(false);
    expect(audible('tick', { ...on, ticks: false })).toBe(false);
    expect(audible('rest-tick', { ...on, restClicks: false })).toBe(false);
    expect(audible('set-logged', { ...on, ticks: false, restClicks: false })).toBe(true);
  });
  it('a name that is not in the catalogue is silence, not an error', () => {
    expect(audible('no-such-sound', on)).toBe(false);
    expect(() => sound('no-such-sound')).not.toThrow();
    expect(() => sound('ui-tick')).not.toThrow(); // no audio context here: still silent, still no error
  });
});

describe('the catalogue', () => {
  const table = SOUNDS as Record<string, { src: string; channel: string; gain: number; loop?: boolean }>;
  it('every entry has a file, one of the four channels and a gain', () => {
    for (const [name, e] of Object.entries(table)) {
      expect(e.src, name).toMatch(/^assets\/.+\.mp3$/);
      expect(CHANNELS, name).toContain(e.channel);
      expect(e.gain, name).toBeGreaterThan(0);
    }
  });
  it('has every name the older call sites ask for', () => {
    const sfx = ['set-done', 'rest-done', 'start', 'pr', 'tick-low', 'tick-high', 'count', 'go', 'sfx-press', 'tack', 'whoosh', 'roll', 'peel', 'flare'];
    const cues = ['plate', 'stamp', 'flap', 'tick', 'chalk', 'hum', 'click'];
    const voice = ['three', 'two', 'one', 'lower', 'hold', 'press', 'last-rep', 'rest', 'set-complete', 'next-exercise'];
    const cold = ['drone', 'cold-tick', 'heart', 'rise', 'hit', 'slash', 'cold-click', 'strike', 'low', 'wipe', 'bed', 'open-0', 'set-0', 'pr-0', 'rest-0', 'done-0', 'missed-0'];
    const ui = ['ui-tick', 'ui-press', 'ui-toggle-on', 'ui-toggle-off', 'ui-nav', 'ui-sheet', 'room-tone'];
    for (const n of [...sfx, ...cues, ...voice, ...cold, ...ui]) expect(table[n], n).toBeTruthy();
    expect(table['room-tone'].loop).toBe(true);
    expect(table['room-tone'].channel).toBe('room');
  });
});

describe('older vibration patterns read as haptic kinds', () => {
  it('single pulses by length', () => {
    expect(kindOf(3)).toBe('tick');
    expect(kindOf(12)).toBe('light');
    expect(kindOf(18)).toBe('medium');
    expect(kindOf(150)).toBe('heavy');
  });
  it('patterns by their pulses', () => {
    expect(kindOf([18, 30, 40])).toBe('success'); // a set logged
    expect(kindOf([40, 60, 80])).toBe('success'); // a record
    expect(kindOf([60, 40, 60])).toBe('warning'); // rest is over
    expect(kindOf([120, 80, 120])).toBe('heavy');
    expect(kindOf([200, 80, 200])).toBe('heavy');
    expect(kindOf([20])).toBe('medium');
  });
});

describe('scroll progress', () => {
  it('is 0..1 over the first 96 px', () => {
    expect(scrollProgress(0)).toBe(0);
    expect(scrollProgress(48)).toBe(0.5);
    expect(scrollProgress(96)).toBe(1);
    expect(scrollProgress(900)).toBe(1);
    expect(scrollProgress(-20)).toBe(0);
  });
});
