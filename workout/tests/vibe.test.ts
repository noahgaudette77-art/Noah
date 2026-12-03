import { describe, expect, it } from 'vitest';
import { emptyState, parseState, vibeOf } from '../src/logic/storage';
import LINES from '../src/data/narrator.json';

describe('Cold Open vibe settings', () => {
  it('older backups without the new fields load unchanged and default to the Cold Open', () => {
    const old = { version: 1, sessions: [], active: null, body: [{ date: '2026-11-30', weight: 220 }], habits: {}, settings: { sound: false, audio: true, volume: 0.4, coldOpen: '2026-11-30', exec: 'subtle' } };
    const s = parseState(old);
    expect(s.body).toHaveLength(1);
    expect(s.settings.volume).toBe(0.4);
    expect(s.settings.exec).toBe('subtle');
    expect(s.settings.vibe).toBeUndefined();
    expect(vibeOf(s.settings)).toBe('cold');
    expect(s.settings.narrator).toBeUndefined(); // missing = on
    expect(s.settings.vibeMute).toBeUndefined(); // missing = sound on
  });
  it('classic is kept and anything unknown falls back to cold', () => {
    expect(vibeOf({ ...emptyState().settings, vibe: 'classic' })).toBe('classic');
    expect(vibeOf({ ...emptyState().settings, vibe: 'weird' as never })).toBe('cold');
  });
  it('the narrator has about 40 original lines across every trigger', () => {
    const groups = ['open', 'set', 'pr', 'rest', 'done', 'missed'] as const;
    const L = LINES as unknown as Record<string, string[]>;
    groups.forEach((g) => expect(L[g].length).toBeGreaterThanOrEqual(6));
    expect(groups.reduce((n, g) => n + L[g].length, 0)).toBe(40);
  });
});
