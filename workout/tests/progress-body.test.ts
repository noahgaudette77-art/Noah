// Progress (src/screens/Body.tsx): what the weigh-in sheet writes, and the one reading the report states.
// The three repros of the fabricated-measure bug (polish round 1, L1-12) on the mid-program log, which holds no waist.
import { describe, expect, it } from 'vitest';
import type { BodyEntry } from '../src/data/types';
import { entered, putEntry, readWeight, weighIns } from '../src/screens/Body';

const day = (n: number) => { const d = new Date(Date.UTC(2026, 10, 30 + n)); return d.toISOString().slice(0, 10); };
/** the mid-program fixture's log (qa/fixtures.mjs): a weigh-in a day from Nov 30, weight only, through `last` */
const log = (last = 13): BodyEntry[] => Array.from({ length: last + 1 }, (_, i) => ({ date: day(i), weight: +(225 - i * 0.07 + Math.sin(i) * 0.6).toFixed(1) }));
const TODAY = '2026-12-14';
const none = { weight: false, waist: false };
const at = (body: BodyEntry[], date: string) => body.filter((b) => b.date === date);

describe('the weigh-in sheet writes only what was entered', () => {
  it('weight only on a fresh day: stores the weight and no waist', () => {
    const body = log();
    // the dial on weight, nudged; the waist row never opened (its dial would start at the 40 in default)
    const out = putEntry(body, TODAY, entered('weight', { ...none, weight: true }, { weight: 224.1, waist: 40 }));
    expect(at(out, TODAY)).toEqual([{ date: TODAY, weight: 224.1 }]);
    expect(out.slice(0, -1)).toEqual(body);
  });

  it('weight confirmed without a touch (Save on the dial as it opened) still stores no waist', () => {
    const out = putEntry(log(), TODAY, entered('weight', none, { weight: 224.3, waist: 40 }));
    expect(at(out, TODAY)).toEqual([{ date: TODAY, weight: 224.3 }]);
  });

  it('waist only: stores the waist and no weight, and the report keeps the last real weigh-in', () => {
    const body = log();
    // the dial on waist; the weight dial was never touched (it would carry Dec 13's 224.3)
    const out = putEntry(body, TODAY, entered('waist', { ...none, waist: true }, { weight: 224.3, waist: 39.75 }));
    expect(at(out, TODAY)).toEqual([{ date: TODAY, waist: 39.75 }]);
    const read = readWeight(out)!;
    expect(read.latest).toEqual(body[body.length - 1]);
    expect(read.latest.date).toBe('2026-12-13');
    expect(weighIns(out)).toHaveLength(body.length);
  });

  it("editing Dec 10's weight keeps the entry's other fields and adds no waist", () => {
    const body = log();
    const out = putEntry(body, '2026-12-10', entered('weight', { ...none, weight: true }, { weight: 224.2, waist: 39.75 }));
    expect(at(out, '2026-12-10')).toEqual([{ date: '2026-12-10', weight: 224.2 }]);
    expect(out.filter((b) => b.date !== '2026-12-10')).toEqual(body.filter((b) => b.date !== '2026-12-10'));
    // a day that holds a waist keeps it when only its weight changes
    const both = body.map((b) => (b.date === '2026-12-10' ? { ...b, waist: 39.5 } : b));
    expect(at(putEntry(both, '2026-12-10', { weight: 224.2 }), '2026-12-10')).toEqual([{ date: '2026-12-10', weight: 224.2, waist: 39.5 }]);
  });

  it('a waist changed in the sheet goes with the weight; one never touched does not', () => {
    expect(entered('weight', { weight: false, waist: true }, { weight: 224.3, waist: 39.5 })).toEqual({ weight: 224.3, waist: 39.5 });
    expect(entered('waist', { weight: true, waist: false }, { weight: 224.1, waist: 40 })).toEqual({ weight: 224.1, waist: 40 });
    expect(entered('waist', none, { weight: 224.3, waist: 40 })).toEqual({ waist: 40 });
  });

  it('merges into the day: older duplicates of it fold into one entry, and the log stays in date order', () => {
    const body: BodyEntry[] = [{ date: '2026-12-02', weight: 224.4 }, { date: '2026-12-01', weight: 224.9 }, { date: '2026-12-01', waist: 44 }];
    expect(putEntry(body, '2026-12-01', { weight: 224.7 })).toEqual([{ date: '2026-12-01', weight: 224.7, waist: 44 }, { date: '2026-12-02', weight: 224.4 }]);
    expect(putEntry([], TODAY, {})).toEqual([{ date: TODAY }]);
  });
});

describe('readWeight: the change and the pace from one span', () => {
  it('reads 0.4 lb down over two weeks as 0.2 lb a week', () => {
    const r = readWeight(log(14))!;
    expect(r.first).toEqual({ date: '2026-11-30', weight: 225 });
    expect(r.latest).toEqual({ date: TODAY, weight: 224.6 });
    expect(r.change).toBe(-0.4);
    expect(r.perWeek).toBe(0.2);
    expect(r.verdict).toBe('slow');
  });

  it('the pace is the change over the same span, in weeks', () => {
    const body: BodyEntry[] = [{ date: '2026-11-30', weight: 225 }, { date: '2026-12-21', weight: 221.4 }];
    const r = readWeight(body)!;
    expect(r.change).toBe(-3.6);
    expect(r.perWeek).toBe(1.2);
    expect(r.verdict).toBe('on');
    expect(readWeight([{ date: '2026-11-30', weight: 225 }, { date: '2026-12-14', weight: 219 }])!.verdict).toBe('fast');
    expect(readWeight([{ date: '2026-11-30', weight: 225 }, { date: '2026-12-14', weight: 225.6 }])).toMatchObject({ change: 0.6, perWeek: -0.3, verdict: 'slow' });
  });

  it('waits for two weeks of weigh-ins before reading a pace', () => {
    expect(readWeight(log(13))).toMatchObject({ perWeek: null, verdict: null, daysLeft: 1 });
    expect(readWeight([{ date: TODAY, weight: 224.6 }])).toMatchObject({ change: null, perWeek: null, daysLeft: 14 });
    expect(readWeight([{ date: TODAY, waist: 39 }])).toBeNull();
    expect(readWeight([])).toBeNull();
  });

  it('reads the log in date order, whatever order it is stored in', () => {
    const r = readWeight([...log(14)].reverse())!;
    expect(r.first.date).toBe('2026-11-30');
    expect(r.latest.date).toBe(TODAY);
  });
});
