import { describe, expect, it } from 'vitest';
import { fmtVolume } from '../src/lib/format';

describe('fmtVolume', () => {
  it('shows nothing lifted as 0', () => { expect(fmtVolume(0)).toBe('0'); expect(fmtVolume(NaN)).toBe('0'); expect(fmtVolume(-5)).toBe('0'); });
  it('shows small numbers in full', () => { expect(fmtVolume(850)).toBe('850'); expect(fmtVolume(192.5)).toBe('193'); });
  it('shows thousands in full with a separator, never abbreviated', () => {
    expect(fmtVolume(1250)).toBe('1,250');
    expect(fmtVolume(6300)).toBe('6,300');
    expect(fmtVolume(12480)).toBe('12,480');
    expect(fmtVolume(20300)).toBe('20,300');
    expect(fmtVolume(40600)).toBe('40,600');
    expect(fmtVolume(1234567)).toBe('1,234,567');
  });
});
