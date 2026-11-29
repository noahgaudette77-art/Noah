import { describe, expect, it } from 'vitest';
import { fmtVolume } from '../src/lib/format';

describe('fmtVolume', () => {
  it('never shows 0.0k', () => { expect(fmtVolume(0)).toBe('0'); expect(fmtVolume(NaN)).toBe('0'); });
  it('shows small numbers in full', () => { expect(fmtVolume(850)).toBe('850'); });
  it('compacts thousands without rounding up', () => { expect(fmtVolume(1250)).toBe('1.2k'); expect(fmtVolume(12480)).toBe('12.4k'); expect(fmtVolume(12000)).toBe('12k'); });
});
