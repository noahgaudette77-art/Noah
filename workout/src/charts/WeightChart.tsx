// The Progress weight chart: every weigh-in as the bone line, the plan's pace as the thin dim line. Two faint guides
// stand for the start (the first weigh-in, or the plan's start before there is one) and the goal, each drawn when it
// falls inside the frame. Under the plot: the range's first date and "Today", nothing else. The window is the chosen
// range (4, 12 or 52 weeks) ending today; until the log is that long it starts at the first weigh-in instead and the
// rest of the frame is the road ahead. With no weigh-in yet it is the same frame, with a ghost from start to goal.
import { useMemo } from 'react';
import { META } from '../data/program';
import type { BodyEntry } from '../data/types';
import { projectedWeight } from '../logic/body';
import { addDays, diffDays, fmtShort } from '../logic/dates';
import { LineChart, type LinePoint } from './LineChart';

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

  // the words under the plot: where the range starts, and today (alone when the two are the same day)
  const xLabels = useMemo(() => (from === today ? [{ x: dayOf(today), label: 'Today' }] : [{ x: x0, label: fmtShort(from) }, { x: dayOf(today), label: 'Today' }]), [from, today, x0]);

  // the plan's pace, laid from the first weigh-in to the goal: the plan's own curve, scaled to where this log began. It
  // is the same line whatever the range (the frame clips it), so a change of range moves it and never redraws it
  const compare = useMemo(() => {
    if (!first || first.weight! <= goalLb || startLb <= goalLb) return undefined;
    const pts: { x: number; y: number }[] = [];
    const f0 = dayOf(first.date), p0 = diffDays(first.date, META.startDate), end = dayOf(today) + 364 + 7;
    const at = (i: number) => goalLb + (first.weight! - goalLb) * Math.max(0, (projectedWeight(Math.max(0, p0) + i) - goalLb) / (startLb - goalLb));
    for (let i = 0; f0 + i <= end; i += 7) {
      const y = at(i);
      pts.push({ x: f0 + i, y });
      if (y <= goalLb + 0.01) break; // the plan ends where it meets the goal
    }
    return pts.length > 1 ? { points: pts, label: 'Plan' } : undefined;
  }, [first, goalLb, startLb, today]);

  // the two guides: where it started and where the plan ends
  const start = first ? first.weight! : startLb;
  const guides = useMemo(() => [{ y: start, label: `Start ${first ? start.toFixed(1) : start}` }, { y: goalLb, label: `Goal ${goalLb}` }], [start, first, goalLb]);

  const latest = weighed[weighed.length - 1];
  return (
    <LineChart id="progress-weight" height={height}
      label={latest ? `Weight chart, ${weighed.length} weigh-in${weighed.length === 1 ? '' : 's'}, latest ${latest.weight} lb on ${fmtShort(latest.date)}` : `Weight chart, no weigh-ins yet. The plan runs from ${startLb} lb to ${goalLb} lb`}
      points={points} window={[x0, x1]} xLabels={xLabels} compare={compare} guides={guides} unit="lb"
      ghost={{ from: startLb, to: goalLb }}
      onScrub={onScrub ? (i) => onScrub(i == null ? null : weighed[i]) : undefined} />
  );
}
