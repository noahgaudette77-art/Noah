import { describe, expect, it } from 'vitest';
import { fmtBodyLb, fmtCompact, fmtCount, fmtDelta, fmtInt, fmtLb, fmtMin, fmtSet, plausibleBodyLb } from '../src/lib/format';

describe('fmtLb', () => {
  it('matches the spec examples', () => {
    expect(fmtLb(0)).toBe('0 lb');
    expect(fmtLb(1250)).toBe('1,250 lb');
    expect(fmtLb(12400)).toBe('12.4k lb');
  });
  it('keeps four digits in full and compacts above', () => {
    expect(fmtLb(9999)).toBe('9,999 lb');
    expect(fmtLb(10000)).toBe('10k lb');
    expect(fmtLb(10049)).toBe('10k lb');
    expect(fmtLb(99_999)).toBe('99.9k lb');
    expect(fmtLb(250_400)).toBe('250k lb');
    expect(fmtLb(1_240_000)).toBe('1.2M lb');
  });
  it('never rounds up past what was lifted', () => { expect(fmtCompact(12_480)).toBe('12.4k'); });
  it('handles bad input', () => { expect(fmtLb(NaN)).toBe('–'); expect(fmtLb(undefined)).toBe('–'); expect(fmtLb(null)).toBe('–'); });
  it('negative values', () => { expect(fmtCompact(-12_400)).toBe('−12.4k'); });
});

describe('other formats', () => {
  it('ints group thousands', () => { expect(fmtInt(1250.4)).toBe('1,250'); expect(fmtInt(0)).toBe('0'); });
  it('body weight has one decimal', () => { expect(fmtBodyLb(224.62)).toBe('224.6 lb'); expect(fmtBodyLb(9999)).toBe('9,999.0 lb'); });
  it('delta is signed', () => { expect(fmtDelta(1.24)).toBe('+1.2'); expect(fmtDelta(-0.4)).toBe('−0.4'); expect(fmtDelta(0.01)).toBe('0'); });
  it('minutes and counts', () => { expect(fmtMin(64)).toBe('64 min'); expect(fmtCount(1, 'set')).toBe('1 set'); expect(fmtCount(1250, 'set')).toBe('1,250 sets'); });
  it('sets', () => { expect(fmtSet(35, 10)).toBe('35 × 10'); expect(fmtSet(0, 12)).toBe('12 reps'); });
  it('plausible body weight', () => { expect(plausibleBodyLb(225)).toBe(true); expect(plausibleBodyLb(9999)).toBe(false); expect(plausibleBodyLb(0)).toBe(false); });
});
