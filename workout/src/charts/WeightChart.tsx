// The Progress weight chart: every weigh-in as the bone line, the plan's pace as the thin dim line, the goal as
// the dashed hairline. The window is the chosen range (4, 12 or 52 weeks) ending today; until the log is that
// long it starts at the first weigh-in instead and the rest of the frame is the road ahead.
import { useMemo } from 'react';
import { META } from '../data/program';
import type { BodyEntry } from '../data/types';
import { projectedWeight } from '../logic/body';
import { addDays, diffDays, fmtShort } from '../logic/dates';
import { LineChart, type LinePoint, type XTick } from './LineChart';

const EPOCH = '2024-01-01';
const dayOf = (iso: string) => diffDays(iso, EPOCH);

export function WeightChart({ body, today, days, onScrub, height }: { body: BodyEntry[]; today: string; /** the range on show: 28, 84 or 364 */ days: number; onScrub?: (entry: BodyEntry | null) => void; height?: number }) {
  const weighed = useMemo(() => body.filter((b) => b.weight != null && b.date <= today).sort((a, b) => (a.date < b.date ? -1 : 1)), [body, today]);
  const points: LinePoint[] = useMemo(() => weighed.map((b) => ({ x: dayOf(b.date), y: b.weight!, label: fmtShort(b.date) })), [weighed]);
  const first = weighed[0];
  const goalLb = META.goal.weightLb, startLb = META.start.weightLb;

  // the window: `days` long, ending today, or starting at the first weigh-in while the log is shorter than that
  const from = first && addDays(today, -days) < first.date ? first.date : first ? addDays(today, -days) : today;
  const x0 = dayOf(from), x1 = x0 + days;

  // regular ticks: every week, or the first of each month on the year
  const xTicks = useMemo(() => {
    const out: XTick[] = [];
    if (days > 120) {
      for (let i = 0; i <= days; i++) { const d = addDays(from, i); if (d.endsWith('-01') || i === 0) out.push({ x: x0 + i, label: first ? fmtShort(d).split(' ')[0] : i === 0 ? 'Today' : undefined }); }
      // a window that opens late in a month would print that month twice: the opening tick gives way
      if (first && out.length > 1 && out[1].x - out[0].x < 16) out.shift();
    } else {
      for (let i = 0; i <= days; i += 7) out.push({ x: x0 + i, label: first ? fmtShort(addDays(from, i)) : i === 0 ? 'Today' : undefined });
    }
    return out;
  }, [from, days, x0, first]);

  // the plan's pace, laid from the first weigh-in to the goal: the plan's own curve, scaled to where this log began
  const compare = useMemo(() => {
    if (!first || first.weight! <= goalLb || startLb <= goalLb) return undefined;
    const pts: { x: number; y: number }[] = [];
    const f0 = dayOf(first.date), p0 = diffDays(first.date, META.startDate);
    const at = (i: number) => goalLb + (first.weight! - goalLb) * Math.max(0, (projectedWeight(Math.max(0, p0) + i) - goalLb) / (startLb - goalLb));
    for (let i = 0; f0 + i <= x1 + 7; i += 7) {
      const y = at(i);
      pts.push({ x: f0 + i, y });
      if (y <= goalLb + 0.01) break; // the plan ends where it meets the goal
    }
    return pts.length > 1 ? { points: pts, label: 'Plan' } : undefined;
  }, [first, goalLb, startLb, x1]);

  const latest = weighed[weighed.length - 1];
  return (
    <LineChart id="progress-weight" height={height}
      label={latest ? `Weight chart, ${weighed.length} weigh-in${weighed.length === 1 ? '' : 's'}, latest ${latest.weight} lb on ${fmtShort(latest.date)}` : `Weight chart, no weigh-ins yet. The plan runs from ${startLb} lb to ${goalLb} lb`}
      points={points} window={[x0, x1]} xTicks={xTicks} compare={compare} unit="lb"
      goal={{ y: goalLb, label: `Goal ${goalLb}` }}
      ghost={{ from: startLb, to: goalLb, fromLabel: `Start ${startLb}`, toLabel: `Goal ${goalLb}` }}
      onScrub={onScrub ? (i) => onScrub(i == null ? null : weighed[i]) : undefined} />
  );
}
