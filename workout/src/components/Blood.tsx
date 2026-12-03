// The tape: your own numbers quoted like stocks, in a quiet mono line.
import { useMemo } from 'react';
import { calorieTarget, META } from '../data/program';
import { EXERCISES } from '../data/program';
import { currentWeight, streak, WEEK_SESSIONS, weekDone } from '../logic/motivation';
import { useStore } from '../logic/store';

/** Retired in NOIR (no splatter anywhere). Kept so older call sites compile. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function Splatter(_: { seed?: number; size?: number; className?: string }) { return null; }

/** The tape: your numbers quoted like stocks, scrolling slowly across the top of Today. */
export function Ticker({ date }: { date: string }) {
  const sessions = useStore((s) => s.sessions);
  const body = useStore((s) => s.body);
  const items = useMemo(() => {
    const w = currentWeight(body, date);
    const weighed = body.filter((b) => b.weight != null).sort((a, b) => (a.date < b.date ? -1 : 1));
    const first = weighed[0]?.weight ?? META.start.weightLb;
    const dw = +(w - first).toFixed(1);
    const st = streak(sessions, date).current;
    const done = weekDone(sessions, date);
    const wk = WEEK_SESSIONS.filter((x) => done.has(x.key)).length;
    const out: { sym: string; val: string; chg?: string; good?: boolean }[] = [
      { sym: 'BW', val: w.toFixed(1), chg: dw ? `${dw < 0 ? '▼' : '▲'}${Math.abs(dw)}` : undefined, good: dw <= 0 },
      { sym: 'TGT', val: `${Math.max(0, w - META.goal.weightLb).toFixed(1)} TO ${META.goal.weightLb}` },
      { sym: 'STRK', val: `${st}D`, chg: st ? '▲' : undefined, good: true },
      { sym: 'WEEK', val: `${wk}/${WEEK_SESSIONS.length}` },
      { sym: 'KCAL', val: calorieTarget(w).toLocaleString('en-US') },
      { sym: 'PRO', val: '195G' },
    ];
    // the last logged set of each lift you trained most recently, quoted like a closing price
    const last = [...sessions].filter((s) => s.exercises.some((e) => e.sets.some((x) => x.done))).sort((a, b) => b.startedAt - a.startedAt)[0];
    for (const e of last?.exercises ?? []) {
      const top = e.sets.filter((x) => x.done && !x.drop).sort((a, b) => b.weight * (1 + b.reps / 30) - a.weight * (1 + a.reps / 30))[0];
      if (top) out.push({ sym: (EXERCISES[e.exerciseId]?.short ?? e.exerciseId).toUpperCase().replace(/[^A-Z ]/g, '').split(' ').map((p) => p.slice(0, 4)).join(''), val: top.weight ? `${top.weight}×${top.reps}` : `${top.reps}` });
    }
    return out;
  }, [sessions, body, date]);
  const row = items.map((it, i) => (
    <span key={i} className="ticker-item"><b>{it.sym}</b> {it.val}{it.chg && <em className={it.good ? 'up' : 'down'}> {it.chg}</em>}</span>
  ));
  return (
    <div className="ticker" role="marquee" aria-label={items.map((i) => `${i.sym} ${i.val}`).join(', ')}>
      <div className="ticker-track" aria-hidden="true">{row}{row}</div>
    </div>
  );
}
