import { motion, useReducedMotion } from 'framer-motion';
import { useMemo } from 'react';
import { fmtShort, fmtWeekday } from '../logic/dates';
import { programDay, weekDates } from '../logic/schedule';
import { WEEK_SESSIONS, dayDone, milestones, streak, weekDone, weeklyReview } from '../logic/motivation';
import { useStore } from '../logic/store';
import { Icon } from './Icon';
import { GlassWeek } from './GlassWeek';
import { Card, Label } from './ui';
import { spring, stagger, tween } from '../motion/tokens';
import { RollNum } from './RollNum';
import { fmtVolume } from '../lib/format';

export function WeekCard({ date, streak: showStreak }: { date: string; streak?: boolean }) {
  return (
    <section aria-label="This week">
      <GlassWeek date={date} showStreak={showStreak} />
    </section>
  );
}

export function StreakChip({ date }: { date: string }) {
  const sessions = useStore((s) => s.sessions);
  const st = useMemo(() => streak(sessions, date), [sessions, date]);
  return (
    <span className="inline-flex items-center gap-1.5">
      <Icon name="flame" size={16} weight="fill" className={st.current ? 'text-concrete' : 'text-dim'} />
      <span>{st.current} day streak</span>
    </span>
  );
}

export function NextMilestone({ date, compact }: { date: string; compact?: boolean }) {
  const body = useStore((s) => s.body);
  const m = useMemo(() => milestones(body, date), [body, date]);
  if (!m.next) {
    return (
      <Card className="p-5"><Label>Milestones</Label><p className="t-display-3 mt-2">12% reached</p><p className="mt-1 text-concrete">Every checkpoint is behind you. Hold it.</p></Card>
    );
  }
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <Label>Next milestone, {fmtShort(m.next.date)}</Label>
          <p className="mt-3 flex items-baseline gap-2">
            <span className="t-numeral-2"><RollNum value={m.fatToNext.toFixed(1)} /></span>
            <span className="t-label">lb of fat to {m.next.bf}%</span>
          </p>
          {!compact && <p className="t-body-2 mt-2 text-dim">Now about {m.bf.toFixed(1)}% at {m.weight.toFixed(1)} lb. Target {m.next.weight.toFixed(0)} lb.</p>}
        </div>
        <Icon name="flag" size={24} className="mt-1 text-dim" />
      </div>
      <div className="mt-5 h-1.5 overflow-hidden rounded-full bg-bone/[0.12]" role="img" aria-label={`${Math.round(m.progress * 100)}% of the way from 24% to 12%`}>
        <motion.div className="h-full w-full origin-left rounded-full bg-bone" initial={{ scaleX: 0 }} animate={{ scaleX: Math.max(0.02, m.progress) }} transition={spring.heavy} />
      </div>
      <div className="t-data-s mt-2 flex justify-between text-dim"><span>24% · 225 lb</span><span>12% · {(m.list.find((x) => x.bf === 12)?.weight ?? 200).toFixed(0)} lb</span></div>
    </Card>
  );
}

/** The 12-month path: checkpoints with dates and weights, and where you are on it. */
export function Journey({ date }: { date: string }) {
  const body = useStore((s) => s.body);
  const reduce = useReducedMotion();
  const m = useMemo(() => milestones(body, date), [body, date]);
  const pts = [{ bf: 24, weight: 225, date: '', reached: true }, ...m.list];
  // One monotonic descending line: x is time (month), y is planned scale weight on a linear scale.
  const W = 1000, H = 400, X0 = 100, X1 = 900, Y0 = 120, Y1 = 290;
  const months = [0, ...m.list.map((x) => x.month)];
  const wMax = pts[0].weight, wMin = pts[pts.length - 1].weight;
  const xs = months.map((mo) => X0 + (mo / months[months.length - 1]) * (X1 - X0));
  const ys = pts.map((p) => Y0 + ((wMax - p.weight) / (wMax - wMin)) * (Y1 - Y0));
  const d = xs.map((x, i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${ys[i].toFixed(1)}`).join(' ');
  // where you are: between the last reached and next checkpoint, by fat lost
  const nextIdx = pts.findIndex((p, i) => i > 0 && !p.reached);
  const seg = nextIdx < 0 ? pts.length - 1 : nextIdx;
  const prevW = pts[Math.max(0, seg - 1)].weight, nextW = pts[seg].weight;
  const frac = nextIdx < 0 ? 1 : Math.max(0, Math.min(1, (prevW - m.weight) / (prevW - nextW)));
  const meX = xs[Math.max(0, seg - 1)] + (xs[seg] - xs[Math.max(0, seg - 1)]) * frac;
  const meY = ys[Math.max(0, seg - 1)] + (ys[seg] - ys[Math.max(0, seg - 1)]) * frac;
  return (
    <Card className="overflow-hidden p-5">
      <div className="flex items-end justify-between gap-4">
        <div>
          <Label>The 12-month path</Label>
          <h2 className="t-display-3 mt-1">24% to 12%</h2>
        </div>
        <p className="t-label text-right">Now <span className="t-numeral-3 text-bone">{m.bf.toFixed(1)}%</span></p>
      </div>
      <div className="-mx-2 mt-2">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Checkpoints: ${m.list.map((x) => `${x.bf}% about ${x.weight.toFixed(0)} lb by ${fmtShort(x.date)}`).join('; ')}. You are at ${m.bf.toFixed(1)}%.`}>
          <path d={d} stroke="var(--line-2)" strokeWidth="6" fill="none" strokeLinecap="round" />
          <motion.path d={d} stroke="var(--bone)" strokeWidth="6" fill="none" strokeLinecap="round"
            initial={reduce ? false : { pathLength: 0 }} animate={{ pathLength: Math.max(0.02, ((seg - 1) + frac) / (pts.length - 1)) }} transition={tween('cinematic', 'weight', 0.15)} />
          {pts.map((p, i) => (
            <g key={i}>
              <circle cx={xs[i]} cy={ys[i]} r={i === 0 ? 10 : 14} fill={p.reached ? 'var(--bone)' : 'var(--pit)'} stroke={p.reached ? 'var(--bone)' : 'var(--dim)'} strokeWidth="2" />
              <text x={xs[i]} y={ys[i] + (i % 2 === 0 ? -36 : 66)} textAnchor="middle" fill="var(--bone)" style={{ fontFamily: 'var(--display)' }} fontWeight="500" fontSize="48">{p.bf}%</text>
              <text x={xs[i]} y={ys[i] + (i % 2 === 0 ? -96 : 102)} textAnchor="middle" fill="var(--concrete)" fontSize="26" style={{ fontFamily: 'var(--sans)' }}>
                {i === 0 ? 'Start, 225 lb' : `${fmtShort(p.date)}, ${p.weight.toFixed(0)} lb`}
              </text>
            </g>
          ))}
          <g transform={`translate(${meX} ${meY})`}>
            <circle r="18" fill="var(--amber)" fillOpacity="0.2" />
            <circle r="8" fill="var(--amber)" />
          </g>
        </svg>
      </div>
      {m.next && <p className="mt-1 text-concrete"><span className="font-semibold text-bone">{m.fatToNext.toFixed(1)} lb of fat</span> to {m.next.bf}%, planned for {fmtShort(m.next.date)}.</p>}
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
      <Label>Sunday review, week of {fmtShort(r.weekStart)}</Label>
      <div className="mt-4 grid grid-cols-3 gap-4">
        <div><p className="t-numeral-3">{r.sessionsDone}<span className="text-dim">/{r.sessionsPlanned}</span></p><p className="t-label mt-1.5">sessions</p></div>
        <div><p className="t-numeral-3">{fmtVolume(r.volume)}</p><p className="t-label mt-1.5">lb lifted{dv != null ? `, ${dv >= 0 ? '+' : ''}${dv}%` : ''}</p></div>
        <div><p className="t-numeral-3">{r.weightChange == null ? '–' : `${r.weightChange > 0 ? '+' : ''}${r.weightChange}`}</p><p className="t-label mt-1.5">lb, 7-day avg</p></div>
      </div>
      <div className="mt-5 flex gap-3 border-t border-line pt-4">
        <Icon name="target" size={20} weight="fill" className="mt-0.5 shrink-0 text-concrete" />
        <p><span className="font-semibold">Next week: </span><span className="text-concrete">{r.focus}</span></p>
      </div>
    </Card>
  );
}

/**
 * Today's momentum, said plainly: the streak as a sentence, this week as seven bars that fill as sessions
 * get done, and one line about what's left. Honest numbers only.
 */
export function Momentum({ date }: { date: string }) {
  const sessions = useStore((s) => s.sessions);
  const st = useMemo(() => streak(sessions, date), [sessions, date]);
  const doneKeys = useMemo(() => weekDone(sessions, date), [sessions, date]);
  const days = useMemo(() => weekDates(date).map((d) => ({ d, done: dayDone(sessions, d), rest: programDay(d).plan.kind === 'rest' })), [sessions, date]);
  const done = WEEK_SESSIONS.filter((x) => doneKeys.has(x.key)).length;
  const left = WEEK_SESSIONS.length - done;
  const reduce = useReducedMotion();
  const headline = st.current > 1 ? `${st.current} days in a row.` : st.current === 1 ? 'One day down. Keep it going.' : 'Today starts a new streak.';
  const best = st.current >= 3 && st.current >= st.longest ? ' Your longest run yet.' : '';
  const line = left === 0
    ? `Every session this week is done.${best} Rest is part of the plan.`
    : `${left} ${left === 1 ? 'session' : 'sessions'} left this week.${best}`;
  return (
    <section aria-label={`${headline} ${done} of ${WEEK_SESSIONS.length} sessions this week.`}>
      <p className="t-display-3" aria-hidden="true">{headline}</p>
      <ol className="mt-5 grid grid-cols-7 gap-1.5" aria-hidden="true">
        {days.map(({ d, done: ok, rest }, i) => (
          <li key={d} className="flex flex-col gap-2">
            <span className={`relative h-1.5 overflow-hidden rounded-full ${rest && !ok ? 'bg-bone/[0.06]' : 'bg-bone/[0.14]'}`}>
              {ok && <motion.span className="absolute inset-0 origin-left rounded-full bg-bone"
                initial={reduce ? false : { scaleX: 0 }} animate={{ scaleX: 1 }} transition={tween('slow', 'weight', 0.25 + stagger(i))} />}
            </span>
            <span className={`text-center text-[13px] font-medium ${d === date ? 'text-amber' : 'text-dim'}`}>{fmtWeekday(d).slice(0, 1)}</span>
          </li>
        ))}
      </ol>
      <p className="mt-4 text-concrete">{line}</p>
    </section>
  );
}
