import { motion, useReducedMotion } from 'framer-motion';
import { useMemo } from 'react';
import type { BodyEntry } from '../data/types';
import { fmtShort } from '../logic/dates';
import { consistency, milestones, streak, weekRings, weeklyReview } from '../logic/motivation';
import { useStore } from '../logic/store';
import { fmt1, fmtDelta, fmtInt, fmtLb } from '../lib/format';
import { dur, tween } from '../lib/motion';
import { navigate } from '../lib/router';
import { Icon } from './Icon';
import { MilestonePlates } from './MilestonePlates';
import { RollNum } from './RollNum';
import { Card, Label } from './ui';

/** This week, once: lifting, conditioning and habits, with the streak. On Today it links to the Week detail. */
export function WeekCard({ date, link }: { date: string; link?: boolean }) {
  const sessions = useStore((s) => s.sessions);
  const habits = useStore((s) => s.habits);
  const r = useMemo(() => weekRings(sessions, habits, date), [sessions, habits, date]);
  const st = useMemo(() => streak(sessions, date), [sessions, date]);
  const score = useMemo(() => consistency(sessions, habits, date), [sessions, habits, date]);
  const stats = [
    { k: 'Lifting', v: `${r.lift.done}/${r.lift.goal}` },
    { k: 'Conditioning', v: `${r.conditioning.done}/${r.conditioning.goal}` },
    { k: 'Habits', v: `${Math.round((100 * r.habits.done) / r.habits.goal)}%` },
  ];
  const inner = (
    <>
      <div className="flex items-center justify-between px-4 pt-4">
        <Label as="h2">This week</Label>
        {link && <Icon name="chevR" size={18} className="text-smoke" />}
      </div>
      <div className="grid grid-cols-3 px-1 pb-1 pt-2">
        {stats.map((x) => (
          <div key={x.k} className="px-3 py-2">
            <p className="t-num"><RollNum value={x.v} /></p>
            <p className="t-caption mt-1 text-ash">{x.k}</p>
          </div>
        ))}
      </div>
      <p className="t-caption flex items-center gap-1.5 px-4 pb-4 text-ash">
        <Icon name="flame" size={16} weight="fill" className={st.current ? 'text-amber' : 'text-smoke'} />
        {st.current ? `${fmtInt(st.current)}-day streak` : 'No streak yet'}{st.longest > st.current ? ` · best ${fmtInt(st.longest)}` : ''}
        {score != null ? ` · consistency ${score}/100` : ''}
      </p>
    </>
  );
  if (link) {
    return (
      <a href="#/week" onClick={(e) => { e.preventDefault(); navigate('/week'); }} className="lit press-row block">
        {inner}
      </a>
    );
  }
  return <Card aria-label="This week">{inner}</Card>;
}

/** The 12-month path, the single source for checkpoints: how far to the next one, the line from 24% to 12%,
 *  and the plates (one per checkpoint: earned, or its date and weight). */
export function Journey({ date, body }: { date: string; body: BodyEntry[] }) {
  const reduce = useReducedMotion();
  const m = useMemo(() => milestones(body, date), [body, date]);
  const pts = [{ bf: 24, weight: 225, reached: true }, ...m.list];
  // one descending line: x is time (month), y is planned weight. Only the percentages sit on the line, alternating
  // above and below, so no two labels share a column; dates and weights live on the plates underneath.
  const W = 1000, H = 300, X0 = 70, X1 = 930, Y0 = 90, Y1 = 210;
  const months = [0, ...m.list.map((x) => x.month)];
  const wMax = pts[0].weight, wMin = pts[pts.length - 1].weight;
  const xs = months.map((mo) => X0 + (mo / months[months.length - 1]) * (X1 - X0));
  const ys = pts.map((p) => Y0 + ((wMax - p.weight) / (wMax - wMin)) * (Y1 - Y0));
  const d = xs.map((x, i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${ys[i].toFixed(1)}`).join(' ');
  const nextIdx = pts.findIndex((p, i) => i > 0 && !p.reached);
  const seg = nextIdx < 0 ? pts.length - 1 : nextIdx;
  const prevW = pts[Math.max(0, seg - 1)].weight, nextW = pts[seg].weight;
  const frac = nextIdx < 0 ? 1 : Math.max(0, Math.min(1, (prevW - m.weight) / (prevW - nextW)));
  const meX = xs[Math.max(0, seg - 1)] + (xs[seg] - xs[Math.max(0, seg - 1)]) * frac;
  const meY = ys[Math.max(0, seg - 1)] + (ys[seg] - ys[Math.max(0, seg - 1)]) * frac;
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <Label as="h2">Next checkpoint</Label>
          {m.next ? (
            <>
              <p className="mt-2 flex flex-wrap items-baseline gap-x-2"><span className="t-num"><RollNum value={fmt1(m.fatToNext)} /></span><span className="text-ash">lb of fat to {m.next.bf}%</span></p>
              <p className="t-caption mt-1 text-smoke">Planned for {fmtShort(m.next.date)}, about {fmtInt(m.next.weight)} lb on the scale</p>
            </>
          ) : <p className="t-num mt-2">12% reached</p>}
        </div>
        <p className="shrink-0 text-right"><span className="t-caption block text-smoke">Now</span><span className="t-num">{fmt1(m.bf)}%</span></p>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 w-full" role="img" aria-label={`The path from 24% to 12%: checkpoints at ${m.list.map((x) => `${x.bf}%`).join(', ')}. You are at ${fmt1(m.bf)}%.`}>
        <defs><linearGradient id="jp" x1="0" x2="1"><stop offset="0" stopColor="#9A3D14" /><stop offset="1" stopColor="#F2B04A" /></linearGradient></defs>
        <path d={d} stroke="rgba(255,255,255,0.10)" strokeWidth="10" fill="none" strokeLinecap="round" />
        <motion.path d={d} stroke="url(#jp)" strokeWidth="10" fill="none" strokeLinecap="round"
          initial={reduce ? false : { pathLength: 0 }} animate={{ pathLength: Math.max(0.02, ((seg - 1) + frac) / (pts.length - 1)) }} transition={tween(dur.hero, 'standard', 0.15)} />
        {pts.map((p, i) => (
          <g key={i}>
            <circle cx={xs[i]} cy={ys[i]} r={i === 0 ? 10 : 14} fill={p.reached ? '#E8862F' : '#1A1714'} stroke={p.reached ? '#F2B04A' : 'rgba(255,255,255,0.22)'} strokeWidth="3" />
            <text x={xs[i]} y={ys[i] + (i % 2 === 0 ? -34 : 70)} textAnchor="middle" fill="#F4EFE4" fontFamily="'Big Shoulders Display Variable', sans-serif" fontWeight="800" fontSize="50">{p.bf}%</text>
          </g>
        ))}
        <g transform={`translate(${meX} ${meY})`}><circle r="22" fill="rgba(232,134,47,0.2)" /><circle r="9" fill="#F4EFE4" /></g>
      </svg>
      <MilestonePlates list={m.list} />
    </Card>
  );
}

export function ReviewCard({ date }: { date: string }) {
  const sessions = useStore((s) => s.sessions);
  const body = useStore((s) => s.body);
  const habits = useStore((s) => s.habits);
  const r = useMemo(() => weeklyReview(sessions, body, habits, date), [sessions, body, habits, date]);
  const dv = r.volumeLast ? Math.round((100 * (r.volume - r.volumeLast)) / r.volumeLast) : null;
  return (
    <Card className="p-5">
      <Label as="h2">Week of {fmtShort(r.weekStart)} in review</Label>
      <div className="mt-3 grid grid-cols-3 gap-3">
        <div><p className="t-num">{r.sessionsDone}<span className="text-smoke">/{r.sessionsPlanned}</span></p><p className="t-caption mt-1 text-ash">sessions</p></div>
        <div><p className="t-num">{fmtLb(r.volume).replace(' lb', '')}</p><p className="t-caption mt-1 text-ash">lb lifted{dv != null ? `, ${dv >= 0 ? '+' : '−'}${Math.abs(dv)}%` : ''}</p></div>
        <div><p className="t-num">{r.weightChange == null ? '–' : fmtDelta(r.weightChange)}</p><p className="t-caption mt-1 text-ash">lb, 7-day avg</p></div>
      </div>
      <p className="mt-4 flex gap-2.5 rounded-[var(--r-s)] bg-white/[0.04] p-3">
        <Icon name="target" size={20} className="mt-0.5 shrink-0 text-ember" />
        <span><span className="font-semibold">Next week: </span><span className="text-ash">{r.focus}</span></span>
      </p>
    </Card>
  );
}
