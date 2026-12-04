import { useState } from 'react';
import { PageHeader } from '../components/Shell';
import { Button, Card, Stepper } from '../components/ui';
import { META } from '../data/program';
import type { BodyEntry } from '../data/types';
import { avg7, paceCheck } from '../logic/body';
import { fmtShort } from '../logic/dates';

import { setState, useStore } from '../logic/store';
import { today } from '../lib/today';
import { ScaleDial } from '../components/ScaleDial';
import { ExecNum } from '../components/ExecNum';
import { WeightChart } from '../charts/WeightChart';

const RANGES = [{ k: '4W', days: 28 }, { k: '12W', days: 84 }, { k: 'Year', days: 364 }] as const;
/** The log: every weigh-in as a row of tabular figures, newest first, with the change since the
 *  entry before it, and the weight and waist trend since the first entry. Read-only; entries are edited below. */
/** The plan's weekly rule, in one line: the 2-week trend in lb a week, and what to do about it. */
function PaceLine({ body, today: t }: { body: BodyEntry[]; today: string }) {
  const p = paceCheck(body, t);
  if (p.state === 'early') return <p className="t-body-2 mt-1 text-concrete">Pace check in {p.daysLeft} day{p.daysLeft === 1 ? '' : 's'}: weigh in every morning. Aim for 1.0 to 1.5 lb a week.</p>;
  const msg = p.state === 'slow' ? 'Under 0.8 a week: cut 150 to 200 kcal, mostly carbs.' : p.state === 'fast' ? 'Over 2 a week: add 150 to 200 kcal to protect muscle.' : 'On pace. Keep going.';
  return <p className={`t-body-2 mt-1 font-semibold ${p.state === 'on' ? 'text-amber-core' : 'text-bone'}`}>{p.perWeek > 0 ? `−${p.perWeek}` : `+${Math.abs(p.perWeek)}`} lb a week. {msg}</p>;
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
  const Delta = ({ d }: { d: number | null }) => d == null || d === 0 ? <span className="text-dim">–</span>
    : <span className={d < 0 ? 'delta-down' : 'delta-up'}>{d < 0 ? '▼' : '▲'} {Math.abs(d)}</span>;
  const shown = rows.map((r, i) => ({ r, i })).reverse().slice(0, all ? undefined : 7);
  return (
    <section className="plate arrive p-5" aria-label="Measurements">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="t-heading">Measurements</h2>
        <p className="t-label tabular-nums">{rows.length} {rows.length === 1 ? 'entry' : 'entries'}</p>
      </div>
      {rows.length === 0 ? <p className="mt-3 text-concrete">No measurements yet. Your first weigh-in starts the log.</p> : (
        <>
          <div className="mt-4 grid grid-cols-2 gap-4">
            {([['Weight', w, 'weight', 'lb', tw], ['Waist', wa, 'waist', 'in', twa]] as const).map(([label, list, k, unit, t]) => (
              <div key={label}>
                <p className="t-label">{label}</p>
                <p className="mt-1.5 flex items-baseline gap-1.5">
                  {list.length ? <ExecNum className="t-numeral-2" value={list[list.length - 1][k] as number} decimals={Number.isInteger(list[list.length - 1][k]) ? 0 : k === 'waist' ? 2 : 1} /> : <span className="t-numeral-2 text-dim">–</span>}
                  <span className="t-label">{unit}</span>
                </p>
                <p className="mt-2 text-[14px] tabular-nums text-dim">{t == null ? 'One entry so far' : <><Delta d={t} /> {unit} since {fmtShort(list[0].date)}</>}</p>
              </div>
            ))}
          </div>
          <div className="hairline my-4" />
          <table className="ledger-x t-data w-full text-left text-bone">
            <thead><tr className="t-label text-dim">
              <th className="py-1.5 font-medium">Date</th><th className="text-right font-medium">Weight</th><th className="text-right font-medium">+/−</th>
              <th className="text-right font-medium">Waist</th><th className="text-right font-medium">+/−</th>
            </tr></thead>
            <tbody>
              {shown.map(({ r, i }) => (
                <tr key={r.date}>
                  <td className="py-2.5 text-concrete">{fmtShort(r.date)}</td>
                  <td className="text-right">{r.weight != null ? r.weight.toFixed(1) : '–'}</td>
                  <td className="text-right text-[14px]"><Delta d={delta(i, 'weight')} /></td>
                  <td className="text-right">{r.waist != null ? r.waist : '–'}</td>
                  <td className="text-right text-[14px]"><Delta d={delta(i, 'waist')} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length > 7 && <button type="button" onClick={() => setAll(!all)} className="press mt-2 min-h-[44px] text-[14px] font-medium text-bone underline decoration-bone/40 decoration-1 underline-offset-4">{all ? 'Show the last 7' : `Show all ${rows.length}`}</button>}
        </>
      )}
    </section>
  );
}

export default function Body() {
  const t = today();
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
  const days = RANGES.find((r) => r.k === range)!.days;
  const weighed = body.filter((b) => b.weight != null);
  const latest = weighed[weighed.length - 1];
  const firstEver = weighed[0];
  const change = latest && firstEver && latest !== firstEver ? +(latest.weight! - firstEver.weight!).toFixed(1) : null;

  const goalLine = `Start ${META.start.weightLb} lb · goal ${META.goal.weightLb} lb · waist ${META.goal.waistIn[0]} to ${META.goal.waistIn[1]} in`;
  return (
    <div>
      <PageHeader title="Progress">
        <p className="t-label mt-2">{goalLine}</p>
      </PageHeader>
      <div className="gutter mx-auto max-w-5xl space-y-4">
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <Card className="p-5">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="t-heading">Weight</h2>
                <p className="mt-2 flex items-baseline gap-2"><span className="t-numeral-2">{latest ? (<ExecNum value={latest.weight!} decimals={Number.isInteger(latest.weight) ? 0 : 1} />) : '–'}</span><span className="t-label">{latest ? `lb, ${fmtShort(latest.date)}` : 'No weigh-ins yet'}</span></p>
                {change != null && (
                  <p className={`t-body-2 mt-2 font-semibold ${change <= 0 ? 'text-amber-core' : 'text-cut'}`}>
                    {change <= 0 ? '▼' : '▲'} {Math.abs(change)} lb since {fmtShort(firstEver!.date)}
                  </p>
                )}
                {latest && latest.weight! > META.goal.weightLb && <p className="t-body-2 mt-1 tabular-nums text-concrete">{(latest.weight! - META.goal.weightLb).toFixed(1)} lb to {META.goal.weightLb}</p>}
                <PaceLine body={body} today={t} />
              </div>
              <div className="seg w-full" role="radiogroup" aria-label="Chart range">
                {RANGES.map((r) => (
                  <button key={r.k} type="button" role="radio" aria-checked={range === r.k} onClick={() => setRange(r.k)}
                    className="seg-item hit press">{r.k}</button>
                ))}
              </div>
            </div>
            {/* the chart: src/charts. It draws in once a session, holds its frame when the range changes, and scrubs. */}
            <WeightChart body={body} today={t} days={days} />
            <details className="mt-3">
              <summary className="flex min-h-[44px] cursor-pointer items-center text-[14px] font-medium text-bone underline decoration-bone/40 decoration-1 underline-offset-4">Edit entries</summary>
              <div className="overflow-x-auto">
                <table className="t-data mt-2 w-full text-left text-bone">
                  <thead className="t-label text-dim"><tr><th className="py-1.5 font-normal">Date</th><th className="font-normal">Weight</th><th className="font-normal">7-day</th><th className="font-normal">Waist</th><th><span className="sr-only">Actions</span></th></tr></thead>
                  <tbody>
                    {[...body].reverse().slice(0, 30).map((b: BodyEntry) => (
                      <tr key={b.date} className="border-t border-line">
                        <td className="py-1.5 text-concrete">{fmtShort(b.date)}</td><td>{b.weight?.toFixed(1) ?? '–'}</td><td>{avg7(body, b.date)?.toFixed(1) ?? '–'}</td><td>{b.waist ?? '–'}</td>
                        <td className="text-right"><button type="button" onClick={() => remove(b.date)} className="hit press h-9 rounded-s px-2 font-sans text-[13px] font-medium text-concrete underline decoration-bone/30 decoration-1 underline-offset-4" aria-label={`Delete entry for ${fmtShort(b.date)}`}>Delete</button></td>
                      </tr>
                    ))}
                    {body.length === 0 && <tr><td colSpan={6} className="py-2 font-sans text-[14px] text-dim">No weigh-ins yet. Log the first one.</td></tr>}
                  </tbody>
                </table>
              </div>
            </details>
          </Card>
          <div className="space-y-4">
            <Card className="p-5">
              <h2 className="t-heading">Log a weigh-in</h2>
              <div className="mt-4"><ScaleDial value={weight} avg={avgNow} /></div>
              <label className="mt-4 block">
                <span className="t-label">Date</span>
                <input type="date" value={date} max={t} onChange={(e) => setDate(e.target.value)} className="field mt-2 [color-scheme:dark]" />
              </label>
              <div className="mt-5 space-y-5">
                <div><span className="t-label">Weight</span><div className="mt-2"><Stepper value={weight} onChange={setWeight} step={0.2} min={120} max={350} unit="lb" label="Body weight" /></div></div>
                <div><span className="t-label">Waist at the navel</span><div className="mt-2"><Stepper value={waist} onChange={setWaist} step={0.25} min={20} max={70} unit="in" label="Waist" /></div></div>
              </div>
              <Button variant="primary" icon={saved ? 'check' : undefined} className="mt-6 w-full" onClick={save}>{saved ? 'Saved' : 'Save entry'}</Button>
              <p className="t-label mt-3 text-dim">Weigh after waking, before food. Only the 7-day average matters.</p>
            </Card>
          </div>
        </div>
        <Ledger body={body} />
      </div>
    </div>
  );
}
