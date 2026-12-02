// The executive layer's blood: a procedural ink splatter (original vector, seeded so it never changes between
// renders) and a stock-ticker tape of your own numbers. Both only render with the layer on Full.
import { useMemo } from 'react';
import { calorieTarget, META } from '../data/program';
import { EXERCISES } from '../data/program';
import { currentWeight, streak, WEEK_SESSIONS, weekDone } from '../logic/motivation';
import { execLevel } from '../logic/storage';
import { useStore } from '../logic/store';

function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/** A splatter of blood-red ink: one main drop, satellites flung outward, a couple of drips running down. */
export function Splatter({ seed = 7, size = 120, className = '' }: { seed?: number; size?: number; className?: string }) {
  const full = useStore((s) => execLevel(s.settings) === 'full');
  const shapes = useMemo(() => {
    const r = rng(seed);
    const out: { cx: number; cy: number; r: number }[] = [{ cx: 60, cy: 52, r: 15 + r() * 5 }];
    for (let i = 0; i < 9; i++) out.push({ cx: 60 + (r() - 0.5) * 30, cy: 52 + (r() - 0.5) * 26, r: 5 + r() * 7 });
    for (let i = 0; i < 26; i++) {
      const a = r() * Math.PI * 2, d = 24 + r() * 34;
      out.push({ cx: 60 + Math.cos(a) * d, cy: 52 + Math.sin(a) * d * 0.8, r: 0.8 + r() * 2.6 });
    }
    const drips = Array.from({ length: 2 }, () => ({ x: 48 + r() * 24, len: 18 + r() * 34, w: 2.5 + r() * 2.5 }));
    return { out, drips };
  }, [seed]);
  if (!full) return null;
  return (
    <svg viewBox="0 0 120 120" width={size} height={size} className={`blood pointer-events-none ${className}`} aria-hidden="true">
      <defs>
        <radialGradient id={`bl${seed}`} cx="40%" cy="35%" r="70%"><stop offset="0" stopColor="#B3121B" /><stop offset="0.6" stopColor="#8A0611" /><stop offset="1" stopColor="#4A0006" /></radialGradient>
      </defs>
      <g fill={`url(#bl${seed})`}>
        {shapes.out.map((c, i) => <circle key={i} cx={c.cx} cy={c.cy} r={c.r} />)}
        {shapes.drips.map((d, i) => (
          <g key={`d${i}`}><rect x={d.x - d.w / 2} y={52} width={d.w} height={d.len} rx={d.w / 2} /><circle cx={d.x} cy={52 + d.len} r={d.w * 0.85} /></g>
        ))}
      </g>
      {/* a wet highlight on the main drop */}
      <ellipse cx="54" cy="45" rx="5" ry="3" fill="rgba(255,255,255,0.28)" transform="rotate(-25 54 45)" />
    </svg>
  );
}

/** The tape: your numbers quoted like stocks, scrolling slowly across the top of Today. */
export function Ticker({ date }: { date: string }) {
  const full = useStore((s) => execLevel(s.settings) === 'full');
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
  if (!full) return null;
  const row = items.map((it, i) => (
    <span key={i} className="ticker-item"><b>{it.sym}</b> {it.val}{it.chg && <em className={it.good ? 'up' : 'down'}> {it.chg}</em>}</span>
  ));
  return (
    <div className="ticker" role="marquee" aria-label={items.map((i) => `${i.sym} ${i.val}`).join(', ')}>
      <div className="ticker-track" aria-hidden="true">{row}{row}</div>
    </div>
  );
}
