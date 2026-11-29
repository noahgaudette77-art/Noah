import { useMemo, useState } from 'react';
import { CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Icon } from '../components/Icon';
import { Journey } from '../components/Motivation';
import { PageHeader } from '../components/Shell';
import { Button, Card, ChartFrame, EmptyState, Label, SegmentedControl, Stepper } from '../components/ui';
import { META } from '../data/program';
import type { BodyEntry } from '../data/types';
import { avg7, chartSeries, leanAt, projectedWeight, ruleCheck } from '../logic/body';
import { addDays, diffDays, fmtShort } from '../logic/dates';
import { setState, useStore } from '../logic/store';
import { fmt1, fmtBodyLb, fmtInt, plausibleBodyLb } from '../lib/format';
import { today } from '../lib/today';
import { PosterWall } from '../components/PosterWall';
import { RollNum } from '../components/RollNum';

const RANGES = [{ value: '4W', label: '4W', days: 28 }, { value: '12W', label: '12W', days: 84 }, { value: 'Year', label: 'Year', days: 364 }] as const;
type Range = (typeof RANGES)[number]['value'];
const C = { avg: '#E8862F', proj: '#A39C90', dot: '#C9C1B4', grid: 'rgba(255,255,255,0.06)', axis: '#A39C90' };

function ChartTip({ active, payload }: { active?: boolean; payload?: { payload: { date: string; weight?: number; avg?: number; projected: number } }[] }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="t-caption rounded-[var(--r-s)] px-3 py-2.5 glass">
      <p className="mb-1 font-semibold text-chalk">{fmtShort(p.date)}</p>
      {p.weight != null && <p className="text-ash">Weigh-in <span className="text-chalk">{fmt1(p.weight)}</span></p>}
      {p.avg != null && <p className="text-ash">7-day average <span className="text-chalk">{fmt1(p.avg)}</span></p>}
      <p className="text-ash">Plan <span className="text-chalk">{fmt1(p.projected)}</span></p>
    </div>
  );
}

export default function Body() {
  const t = today();
  const all = useStore((s) => s.body);
  // a typo or a bad import (9,999 lb) is shown as a data error and never drives a calculation
  const body = useMemo(() => all.filter((b) => b.weight == null || plausibleBodyLb(b.weight)), [all]);
  const bad = all.filter((b) => b.weight != null && !plausibleBodyLb(b.weight));
  const last = [...body].reverse().find((b) => b.weight != null);
  const lastWaist = [...body].reverse().find((b) => b.waist != null);
  const existing = body.find((b) => b.date === t);
  const [date, setDate] = useState(t);
  const [weight, setWeight] = useState(existing?.weight ?? last?.weight ?? META.start.weightLb);
  const [waist, setWaist] = useState(existing?.waist ?? lastWaist?.waist ?? 40);
  const [range, setRange] = useState<Range>('12W');
  const [saved, setSaved] = useState(false);

  const save = () => {
    setState((s) => ({ ...s, body: [...s.body.filter((b) => b.date !== date), { date, weight, waist }].sort((a, b) => (a.date < b.date ? -1 : 1)) }));
    setSaved(true);
    setTimeout(() => setSaved(false), 1600);
  };
  const remove = (d: string) => setState((s) => ({ ...s, body: s.body.filter((b) => b.date !== d) }));

  const startDay = Math.max(0, diffDays(t, META.startDate));
  const days = RANGES.find((r) => r.value === range)!.days;
  const to = addDays(META.startDate, Math.max(startDay + 14, Math.min(days, 364)));
  const from = addDays(to, -days);
  const data = useMemo(() => chartSeries(body, diffDays(from, META.startDate) < 0 ? META.startDate : from, to), [body, from, to]);
  const avgNow = avg7(body, t);
  const rule = ruleCheck(body, t);
  const hasWeights = data.some((d) => d.weight != null);
  const hasAvg = data.some((d) => d.avg != null);
  const ys = data.flatMap((d) => [d.weight, d.avg, d.projected].filter((v): v is number => v != null));
  // even y-ticks: a step of 2 or 5 lb, the domain snapped to whole steps with a step of headroom so the top tick is never cut
  const lo = Math.min(...ys) - 1, hi = Math.max(...ys) + 1;
  const step = hi - lo > 14 ? 5 : 2;
  const domain: [number, number] = [Math.floor(lo / step) * step, Math.ceil(hi / step) * step];
  const yTicks = Array.from({ length: Math.round((domain[1] - domain[0]) / step) + 1 }, (_, i) => domain[0] + i * step);
  const legend = [
    hasWeights && { key: 'w', label: 'Weigh-ins', swatch: <span className="h-2 w-2 rounded-full bg-ash" /> },
    hasAvg && { key: 'a', label: '7-day average', swatch: <span className="h-[3px] w-4 rounded-full bg-ember" /> },
    { key: 'p', label: 'Plan', swatch: <span className="w-4 border-t-2 border-dashed border-smoke" /> },
  ].filter(Boolean) as { key: string; label: string; swatch: JSX.Element }[];

  const weighIn = (
    <Card className="p-5">
      <Label as="h2">Morning weigh-in</Label>
      <label className="mt-4 flex min-h-[48px] items-center justify-between gap-3">
        <span className="font-semibold">Date</span>
        <input type="date" value={date} max={t} onChange={(e) => setDate(e.target.value)} className="h-11 rounded-[var(--r-s)] bg-white/[0.05] px-3 text-chalk [color-scheme:dark]" />
      </label>
      <div className="mt-4 space-y-4">
        <div><span className="label">Weight</span><div className="mt-1"><Stepper value={weight} onChange={setWeight} step={0.2} min={120} max={350} unit="lb" label="Body weight" /></div></div>
        <div><span className="label">Waist at the navel</span><div className="mt-1"><Stepper value={waist} onChange={setWaist} step={0.25} min={20} max={70} unit="in" label="Waist" /></div></div>
      </div>
      <Button variant="primary" icon={saved ? 'check' : undefined} className="mt-5 w-full" onClick={save}>{saved ? 'Saved' : 'Save entry'}</Button>
      <p className="t-caption mt-3 text-smoke">Weigh after waking, before food. Only the 7-day average matters.</p>
    </Card>
  );

  return (
    <div>
      <PageHeader title="Progress" eyebrow={`Start ${META.start.weightLb} lb · ${META.start.bodyFat}% body fat`} />
      <div className="gutter mx-auto max-w-5xl space-y-4">
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <div className="space-y-4">
            {body.length === 0 ? (
              <EmptyState title="Start your weight trend" body="Log a weigh-in each morning. After three, the 7-day average appears here against the plan; it is the number that tells you whether to adjust." />
            ) : (
              <ChartFrame label="Scale weight, 7-day average"
                value={<p className="flex items-baseline gap-2"><span className="t-num">{avgNow ? <RollNum value={fmt1(avgNow)} /> : '–'}</span><span className="text-ash">{avgNow ? 'lb' : 'after 3 weigh-ins'}</span></p>}
                controls={<SegmentedControl label="Chart range" value={range} options={RANGES} onChange={setRange} className="w-[168px]" />}
                legend={legend}>
                <div className="h-[240px] sm:h-[300px]" role="img" aria-label={`Weight chart: 7-day average ${avgNow ? fmtBodyLb(avgNow) : 'not enough data yet'}, plan ${fmtBodyLb(projectedWeight(startDay))} today. Table below.`}>
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={data} margin={{ top: 12, right: 8, bottom: 0, left: 0 }}>
                      <CartesianGrid stroke={C.grid} vertical={false} />
                      <XAxis dataKey="day" type="number" domain={['dataMin', 'dataMax']} tickFormatter={(d: number) => fmtShort(addDays(META.startDate, d))} tick={{ fill: C.axis, fontSize: 12 }} axisLine={false} tickLine={false} minTickGap={32} />
                      <YAxis domain={domain} ticks={yTicks} interval={0} tick={{ fill: C.axis, fontSize: 12 }} axisLine={false} tickLine={false} width={36} allowDecimals={false} />
                      <Tooltip content={<ChartTip />} cursor={{ stroke: 'rgba(255,255,255,0.25)', strokeWidth: 1 }} />
                      <Line dataKey="projected" stroke={C.proj} strokeWidth={2} strokeDasharray="5 6" dot={false} activeDot={false} isAnimationActive={false} legendType="none" />
                      {hasWeights && <Line dataKey="weight" stroke="none" isAnimationActive={false} activeDot={false} legendType="none"
                        dot={(p: { cx?: number; cy?: number; value?: number; index?: number }) => (p.value == null ? <g key={p.index} /> : <circle key={p.index} cx={p.cx} cy={p.cy} r={3.5} fill={C.dot} stroke="#131316" strokeWidth={2} />)} />}
                      {hasAvg && <Line dataKey="avg" stroke={C.avg} strokeWidth={3} dot={false} connectNulls activeDot={{ r: 6, fill: C.avg, stroke: '#1A1714', strokeWidth: 2 }} isAnimationActive={false} />}
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
                <details className="mt-2">
                  <summary className="flex min-h-[44px] cursor-pointer items-center font-semibold text-ash hover:text-chalk">Table view</summary>
                  <div className="overflow-x-auto">
                    <table className="tnum t-caption mt-2 w-full text-left">
                      <thead className="text-smoke"><tr><th className="py-1.5 font-normal">Date</th><th className="font-normal">Weight</th><th className="font-normal">7-day</th><th className="font-normal">Waist</th><th className="font-normal">Plan</th><th><span className="sr-only">Actions</span></th></tr></thead>
                      <tbody>
                        {[...all].reverse().slice(0, 30).map((b: BodyEntry) => (
                          <tr key={b.date} className="border-t border-white/5">
                            <td className="py-1">{fmtShort(b.date)}</td>
                            <td className={b.weight != null && !plausibleBodyLb(b.weight) ? 'text-caution' : ''}>{b.weight != null ? fmt1(b.weight) : '–'}</td>
                            <td>{fmt1(avg7(body, b.date))}</td><td>{b.waist ?? '–'}</td>
                            <td className="text-smoke">{fmt1(projectedWeight(diffDays(b.date, META.startDate)))}</td>
                            <td className="text-right"><button type="button" onClick={() => remove(b.date)} className="h-11 rounded-[var(--r-s)] px-2 text-smoke hover:text-chalk" aria-label={`Delete entry for ${fmtShort(b.date)}`}>Delete</button></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </details>
              </ChartFrame>
            )}
            {bad.length > 0 && (
              <Card className="flex gap-3 p-4" role="alert">
                <Icon name="alert" className="mt-0.5 shrink-0 text-caution" />
                <p className="text-ash"><span className="font-semibold text-chalk">{bad.length === 1 ? `${fmtShort(bad[0].date)}: ${fmtInt(bad[0].weight!)} lb looks like a typo.` : `${bad.length} weigh-ins look like typos.`}</span> It is left out of the trend and the checkpoints. Delete it in the table view.</p>
              </Card>
            )}
          </div>
          <div className="space-y-4">{weighIn}</div>
        </div>
        <Journey date={t} body={body} />
        <PosterWall date={t} body={body} />
        <Card className="p-5">
          <div className="flex items-start gap-3">
            <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-[var(--r-s)] ${rule.state === 'adjust' ? 'bg-caution text-void' : rule.state === 'on-track' ? 'bg-good text-void' : 'bg-white/[0.05] text-ash'}`}>
              <Icon name={rule.state === 'adjust' ? 'alert' : rule.state === 'on-track' ? 'check' : 'info'} />
            </span>
            <div>
              <Label as="h2">Monthly check</Label>
              <p className="mt-1 font-semibold">
                {rule.state === 'early' && `Opens in ${rule.daysLeft} days`}
                {rule.state === 'no-data' && 'Log 3 weigh-ins this week'}
                {rule.state === 'on-track' && `On track: down ${rule.drop} lb in 4 weeks`}
                {rule.state === 'adjust' && `Adjust: down ${Math.max(0, rule.drop)} lb in 4 weeks`}
              </p>
              <p className="t-caption mt-1 text-ash">After month one, if the 7-day average drops less than 2 lb in 4 weeks, cut about 150 kcal a day or add about 2,000 daily steps.</p>
            </div>
          </div>
        </Card>
        <p className="t-caption px-1 text-ash">Plan weights assume lean mass rises from 171 to about 176 lb with training (now about {fmtInt(leanAt(startDay))} lb): weight = lean mass ÷ (1 − body fat).</p>
      </div>
    </div>
  );
}
