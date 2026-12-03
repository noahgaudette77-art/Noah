import { useMemo, useState } from 'react';
import { CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { PageHeader } from '../components/Shell';
import { Button, Card, Label, Stepper } from '../components/ui';
import { META } from '../data/program';
import type { BodyEntry } from '../data/types';
import { avg7, paceCheck } from '../logic/body';
import { addDays, diffDays, fmtShort } from '../logic/dates';

import { setState, useStore } from '../logic/store';
import { today } from '../lib/today';
import { ScaleDial } from '../components/ScaleDial';
import { RollNum } from '../components/RollNum';
import { ExecNum } from '../components/ExecNum';
import { execLevel, vibeOf } from '../logic/storage';
import { Splatter } from '../components/Blood';

const RANGES = [{ k: '4W', days: 28 }, { k: '12W', days: 84 }, { k: 'Year', days: 364 }] as const;
const C = { avg: '#FF9A2E', dot: '#DAD3C7', grid: 'rgba(255,255,255,0.06)', axis: '#B5AEA2' };

function ChartTip({ active, payload }: { active?: boolean; payload?: { payload: { date: string; weight?: number; waist?: number } }[] }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="rounded-[14px] px-3.5 py-2.5 text-xs glass">
      <p className="mb-1 font-semibold text-chalk">{fmtShort(p.date)}</p>
      {p.weight != null && <p className="text-ash">Weight <span className="text-chalk">{p.weight} lb</span></p>}
      {p.waist != null && <p className="text-ash">Waist <span className="text-chalk">{p.waist} in</span></p>}
    </div>
  );
}

/** The executive ledger: every weigh-in as a hairline row of tabular figures, newest first, with the change since the
 *  entry before it, and the weight and waist trend since the first entry. Read-only; entries are edited below. */
/** The plan's weekly rule, in one line: the 2-week trend in lb a week, and what to do about it. */
function PaceLine({ body, today: t }: { body: BodyEntry[]; today: string }) {
  const p = paceCheck(body, t);
  if (p.state === 'early') return <p className="mt-1 text-sm text-ash">Pace check in {p.daysLeft} day{p.daysLeft === 1 ? '' : 's'}: weigh in every morning. Aim for 1.0 to 1.5 lb a week.</p>;
  const msg = p.state === 'slow' ? 'Under 0.8 a week: cut 150 to 200 kcal, mostly carbs.' : p.state === 'fast' ? 'Over 2 a week: add 150 to 200 kcal to protect muscle.' : 'On pace. Keep going.';
  return <p className={`mt-1 text-sm font-semibold ${p.state === 'on' ? 'text-[#8CFFF0]' : 'text-amber'}`}>{p.perWeek > 0 ? `−${p.perWeek}` : `+${Math.abs(p.perWeek)}`} lb a week. {msg}</p>;
}

function Ledger({ body }: { body: BodyEntry[] }) {
  const [all, setAll] = useState(false);
  const rows = [...body].filter((b) => b.weight != null || b.waist != null).sort((a, b) => (a.date < b.date ? -1 : 1));
  const w = rows.filter((b) => b.weight != null), wa = rows.filter((b) => b.waist != null);
  const trend = (list: BodyEntry[], k: 'weight' | 'waist') => list.length > 1 ? +((list[list.length - 1][k] as number) - (list[0][k] as number)).toFixed(2) : null;
  const tw = trend(w, 'weight'), twa = trend(wa, 'waist');
  // change since the previous entry that had the same measure
  const delta = (i: number, k: 'weight' | 'waist') => {
    const v = rows[i][k]; if (v == null) return null;
    for (let j = i - 1; j >= 0; j--) { const p = rows[j][k]; if (p != null) return +(v - p).toFixed(2); }
    return null;
  };
  const Delta = ({ d }: { d: number | null }) => d == null || d === 0 ? <span className="opacity-40">–</span>
    : <span className={d < 0 ? 'delta-down' : 'delta-up'}>{d < 0 ? '▼' : '▲'} {Math.abs(d)}</span>;
  const shown = rows.map((r, i) => ({ r, i })).reverse().slice(0, all ? undefined : 7);
  return (
    <section className="lit biz-card exec-in p-5" aria-label="The ledger">
      <Splatter seed={23} size={96} className="absolute -bottom-6 -right-4 rotate-[160deg]" />
      <div className="flex items-baseline justify-between gap-3">
        <p className="label">The ledger</p>
        <p className="label tabular-nums">{rows.length} {rows.length === 1 ? 'entry' : 'entries'}</p>
      </div>
      {rows.length === 0 ? <p className="mt-3 text-ash">Nothing on the books yet. The first weigh-in opens the ledger.</p> : (
        <>
          <div className="mt-4 grid grid-cols-2 gap-4">
            {([['Weight', w, 'weight', 'lb', tw], ['Waist', wa, 'waist', 'in', twa]] as const).map(([label, list, k, unit, t]) => (
              <div key={label}>
                <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-ash">{label}</p>
                <p className="mt-1 flex items-baseline gap-1.5">
                  {list.length ? <ExecNum className="text-[40px] leading-none" value={list[list.length - 1][k] as number} decimals={Number.isInteger(list[list.length - 1][k]) ? 0 : k === 'waist' ? 2 : 1} /> : <span className="serif-num text-[40px] leading-none">–</span>}
                  <span className="text-ash">{unit}</span>
                </p>
                <p className="mt-1 text-[13px] text-ash tabular-nums">{t == null ? 'One entry so far' : <><Delta d={t} /> {unit} since {fmtShort(list[0].date)}</>}</p>
              </div>
            ))}
          </div>
          <div className="hairline my-4" />
          <table className="ledger-x serif w-full text-left text-[15px]">
            <thead><tr className="text-[11px] uppercase tracking-[0.14em] text-ash">
              <th className="py-1.5 font-sans font-semibold">Date</th><th className="text-right font-sans font-semibold">Weight</th><th className="text-right font-sans font-semibold">+/−</th>
              <th className="text-right font-sans font-semibold">Waist</th><th className="text-right font-sans font-semibold">+/−</th>
            </tr></thead>
            <tbody>
              {shown.map(({ r, i }) => (
                <tr key={r.date}>
                  <td className="py-2">{fmtShort(r.date)}</td>
                  <td className="tab text-right">{r.weight != null ? r.weight.toFixed(1) : '–'}</td>
                  <td className="tab text-right text-[13px]"><Delta d={delta(i, 'weight')} /></td>
                  <td className="tab text-right">{r.waist != null ? r.waist : '–'}</td>
                  <td className="tab text-right text-[13px]"><Delta d={delta(i, 'waist')} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length > 7 && <button type="button" onClick={() => setAll(!all)} className="mt-3 min-h-[44px] text-sm font-semibold underline underline-offset-4">{all ? 'Show the last 7' : `Show all ${rows.length}`}</button>}
        </>
      )}
    </section>
  );
}

export default function Body() {
  const t = today();
  const exec = useStore((st) => execLevel(st.settings));
  const cold = useStore((st) => vibeOf(st.settings) === 'cold');
  const body = useStore((s) => s.body);
  const last = [...body].reverse().find((b) => b.weight != null);
  const lastWaist = [...body].reverse().find((b) => b.waist != null);
  const existing = body.find((b) => b.date === t);
  const [date, setDate] = useState(t);
  const [weight, setWeight] = useState(existing?.weight ?? last?.weight ?? META.start.weightLb);
  const [waist, setWaist] = useState(existing?.waist ?? lastWaist?.waist ?? 40);
  const [range, setRange] = useState<(typeof RANGES)[number]['k']>('12W');
  const [saved, setSaved] = useState(false);

  const save = () => {
    setState((s) => ({ ...s, body: [...s.body.filter((b) => b.date !== date), { date, weight, waist }].sort((a, b) => (a.date < b.date ? -1 : 1)) }));
    setSaved(true);
    setTimeout(() => setSaved(false), 1600);
  };
  const remove = (d: string) => setState((s) => ({ ...s, body: s.body.filter((b) => b.date !== d) }));

  const avgNow = avg7(body, t);
  // your weigh-ins in the chosen window (ending today), joined by a line; each dot is labelled with weight and waist
  const days = RANGES.find((r) => r.k === range)!.days;
  const from = addDays(t, -days);
  const data = useMemo(() => body.filter((b) => b.weight != null && b.date >= from && b.date <= t)
    .map((b) => ({ date: b.date, day: diffDays(b.date, META.startDate), weight: b.weight!, waist: b.waist })), [body, from, t]);
  const weighed = body.filter((b) => b.weight != null);
  const latest = weighed[weighed.length - 1];
  const firstEver = weighed[0];
  const change = latest && firstEver && latest !== firstEver ? +(latest.weight! - firstEver.weight!).toFixed(1) : null;
  // label every point when there are few; with many, the first, the lowest and the latest
  const lowest = data.reduce<number>((m, d, i) => (d.weight < data[m].weight ? i : m), 0);
  const labelled = new Set(data.length <= 8 ? data.map((_, i) => i) : [0, lowest, data.length - 1]);
  const ys = data.length ? data.map((d) => d.weight) : [META.start.weightLb];
  // even y-ticks: a step of 1, 2 or 5 lb, the domain snapped to whole steps, with room above for the labels
  const lo = Math.min(...ys) - 1, hi = Math.max(...ys) + 2;
  const step = hi - lo > 14 ? 5 : hi - lo > 6 ? 2 : 1;
  const domain: [number, number] = [Math.floor(lo / step) * step, Math.ceil(hi / step) * step];
  const yTicks = Array.from({ length: Math.round((domain[1] - domain[0]) / step) + 1 }, (_, i) => domain[0] + i * step);
  const xd: [number, number] = data.length ? [data[0].day - 2, data[data.length - 1].day + 2] : [0, 7];

  const goalLine = `Start ${META.start.weightLb} lb · goal ${META.goal.weightLb} lb · waist ${META.goal.waistIn[0]} to ${META.goal.waistIn[1]} in`;
  // Cold Open vibe: the page reads as a quarterly report, numbered sections and hairline rules, the data unchanged
  const q = `Q${Math.floor((Number(t.slice(5, 7)) - 1) / 3) + 1} ${t.slice(0, 4)}`;
  const Sec = ({ n, children }: { n: string; children: string }) => cold ? (
    <div className="pt-2"><p className="label flex items-baseline"><span className="qr-num text-[17px] normal-case tracking-normal">{n}</span>{children}</p><div className="qr-rule mt-2" /></div>
  ) : null;
  return (
    <div>
      <PageHeader eyebrow={cold ? `Quarterly report · ${q}` : goalLine} title="Progress">
        {cold && <p className="mono mt-4 text-[12px] text-ash">{goalLine}</p>}
      </PageHeader>
      <div className="gutter mx-auto max-w-5xl space-y-5">
        <Sec n="I.">Statement of position</Sec>
        {exec !== 'off' && <div className="spot"><Ledger body={body} /></div>}
        <Sec n="II.">Performance and new entries</Sec>
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <Card className="p-5 sm:p-6">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
              <div>
                <Label>Scale weight, lb</Label>
                <p className="mt-2 flex items-baseline gap-2"><span className="display text-[52px] leading-none">{latest ? (exec === 'off' ? <RollNum value={String(latest.weight)} /> : <ExecNum value={latest.weight!} decimals={Number.isInteger(latest.weight) ? 0 : 1} />) : '–'}</span><span className="text-ash">{latest ? `lb · ${fmtShort(latest.date)}` : 'No weigh-ins yet'}</span></p>
                {change != null && (
                  <p className={`mt-1.5 text-sm font-semibold ${change <= 0 ? 'text-[#8CFFF0]' : 'text-amber'}`}>
                    {change <= 0 ? '▼' : '▲'} {Math.abs(change)} lb since {fmtShort(firstEver!.date)}
                  </p>
                )}
                {latest && latest.weight! > META.goal.weightLb && <p className="mt-1 text-sm text-ash tabular-nums">{(latest.weight! - META.goal.weightLb).toFixed(1)} lb to {META.goal.weightLb}</p>}
                <PaceLine body={body} today={t} />
              </div>
              <div className="flex rounded-full p-1 glass" role="radiogroup" aria-label="Chart range">
                {RANGES.map((r) => (
                  <button key={r.k} type="button" role="radio" aria-checked={range === r.k} onClick={() => setRange(r.k)}
                    className={`hit press h-10 rounded-full px-4 text-xs font-semibold ${range === r.k ? 'bg-chalk text-void' : 'text-ash'}`}>{r.k}</button>
                ))}
              </div>
            </div>
            <div className="h-[260px] sm:h-[300px]" role="img" aria-label={`Weight chart: ${data.length} weigh-ins${latest ? `, latest ${latest.weight} lb` : ''}. Table below.`}>
              {data.length === 0 ? (
                <p className="grid h-full place-items-center text-center text-sm text-ash">Save your first weigh-in below and it shows up here.</p>
              ) : (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={data} margin={{ top: 26, right: 30, bottom: 0, left: -14 }}>
                  <defs>
                    <linearGradient id="wline" x1="0" x2="1"><stop offset="0" stopColor="#FFD45A" /><stop offset="1" stopColor="#FF9A2E" /></linearGradient>
                  </defs>
                  <CartesianGrid stroke={C.grid} vertical={false} />
                  <XAxis dataKey="day" type="number" domain={xd} tickFormatter={(d: number) => fmtShort(addDays(META.startDate, Math.round(d)))} tick={{ fill: C.axis, fontSize: 11 }} axisLine={false} tickLine={false} minTickGap={28} allowDecimals={false} />
                  <YAxis domain={domain} ticks={yTicks} interval={0} tick={{ fill: C.axis, fontSize: 11 }} axisLine={false} tickLine={false} width={44} allowDecimals={false} />
                  <Tooltip content={<ChartTip />} cursor={{ stroke: 'rgba(255,255,255,0.25)', strokeWidth: 1 }} />
                  <Line dataKey="weight" stroke="url(#wline)" strokeWidth={3} isAnimationActive={false} activeDot={{ r: 6, fill: C.avg, stroke: '#1A1714', strokeWidth: 2 }} legendType="none"
                    style={{ filter: 'drop-shadow(0 0 6px rgba(232,134,47,0.45))' }}
                    dot={(p: { cx?: number; cy?: number; index?: number; payload?: { weight: number; waist?: number } }) => (
                      <g key={p.index}>
                        <circle cx={p.cx} cy={p.cy} r={4.5} fill="#FFF8E8" stroke="#1A1714" strokeWidth={2} />
                      </g>
                    )} />
                  {/* labels drawn last, so no dot or line covers them */}
                  <Line dataKey="weight" stroke="none" isAnimationActive={false} activeDot={false} legendType="none" tooltipType="none"
                    dot={(p: { cx?: number; cy?: number; index?: number; payload?: { weight: number; waist?: number } }) => (
                      <g key={p.index}>
                        {labelled.has(p.index ?? -1) && p.payload && (
                          <text x={(p.cx ?? 0) + (data.length > 1 && p.index === 0 ? -6 : data.length > 1 && p.index === data.length - 1 ? 6 : 0)} y={(p.cy ?? 0) - 11} textAnchor={data.length > 1 && p.index === 0 ? 'start' : data.length > 1 && p.index === data.length - 1 ? 'end' : 'middle'} fontSize={11} fontWeight={600} fill="#FFF8E8" style={{ paintOrder: 'stroke', stroke: 'rgba(0,0,0,0.75)', strokeWidth: 3 }}>
                            {p.payload.weight} lb{p.payload.waist != null ? ` · ${p.payload.waist} in` : ''}
                          </text>
                        )}
                      </g>
                    )} />
                </ComposedChart>
              </ResponsiveContainer>
              )}
            </div>
            <details className="mt-3">
              <summary className="flex min-h-[44px] cursor-pointer items-center text-sm font-semibold text-ash hover:text-chalk">{exec === 'off' ? 'Table view' : 'Edit entries'}</summary>
              <div className="overflow-x-auto">
                <table className="tnum mt-2 w-full text-left text-sm">
                  <thead className="text-smoke"><tr><th className="py-1.5 font-normal">Date</th><th className="font-normal">Weight</th><th className="font-normal">7-day</th><th className="font-normal">Waist</th><th><span className="sr-only">Actions</span></th></tr></thead>
                  <tbody>
                    {[...body].reverse().slice(0, 30).map((b: BodyEntry) => (
                      <tr key={b.date} className="border-t border-white/5">
                        <td className="py-1.5">{fmtShort(b.date)}</td><td>{b.weight?.toFixed(1) ?? '–'}</td><td>{avg7(body, b.date)?.toFixed(1) ?? '–'}</td><td>{b.waist ?? '–'}</td>
                        <td className="text-right"><button type="button" onClick={() => remove(b.date)} className="hit h-9 rounded-lg px-2 text-xs text-smoke hover:text-chalk" aria-label={`Delete entry for ${fmtShort(b.date)}`}>Delete</button></td>
                      </tr>
                    ))}
                    {body.length === 0 && <tr><td colSpan={6} className="py-2 text-smoke">No entries yet. Log your first weigh-in to start the chart.</td></tr>}
                  </tbody>
                </table>
              </div>
            </details>
          </Card>
          <div className="space-y-5">
            <Card className="p-6">
              <Label>Morning weigh-in</Label>
              <div className="mt-4"><ScaleDial value={weight} avg={avgNow} /></div>
              <label className="mt-4 block">
                <span className="label">Date</span>
                <input type="date" value={date} max={t} onChange={(e) => setDate(e.target.value)} className="mt-2 h-12 w-full rounded-[14px] bg-white/[0.05] px-4 text-chalk shadow-lit [color-scheme:dark]" />
              </label>
              <div className="mt-5 space-y-5">
                <div><span className="label">Weight</span><div className="mt-2"><Stepper value={weight} onChange={setWeight} step={0.2} min={120} max={350} unit="lb" label="Body weight" /></div></div>
                <div><span className="label">Waist at the navel</span><div className="mt-2"><Stepper value={waist} onChange={setWaist} step={0.25} min={20} max={70} unit="in" label="Waist" /></div></div>
              </div>
              <Button variant="primary" icon={saved ? 'check' : undefined} className="mt-6 w-full" onClick={save}>{saved ? 'Saved' : 'Save entry'}</Button>
              <p className="mt-3 text-xs text-smoke">Weigh after waking, before food. Only the 7-day average matters.</p>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
