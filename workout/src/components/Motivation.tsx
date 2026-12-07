import { motion, useReducedMotion } from 'framer-motion';
import { useMemo } from 'react';
import type { SessionLog } from '../data/types';
import { today } from '../lib/today';
import { diffDays, fmtShort, fmtWeekday } from '../logic/dates';
import { WEEK_SESSIONS, dayDone, milestones, planFor, streak, weekDone } from '../logic/motivation';
import { weekDates } from '../logic/schedule';
import { useStore } from '../logic/store';
import { Icon } from './Icon';
import { GlassWeek, WeekCells } from './GlassWeek';
import { Card, Label } from './ui';
import { spring, tween } from '../motion/tokens';
import { Odometer } from '../motion/Odometer';
import { RollNum } from './RollNum';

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
      {/* each end of the bar: its body fat and its weight, two cells apart (no dot between them) */}
      <div className="t-data-s mt-2 flex justify-between text-dim">
        <span className="flex gap-3"><span>24%</span><span>225 lb</span></span>
        <span className="flex gap-3"><span>12%</span><span>{(m.list.find((x) => x.bf === 12)?.weight ?? 200).toFixed(0)} lb</span></span>
      </div>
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

/**
 * What is left of this program week, said by its days, as the plan has them. The open days are the day shown and
 * the days from today on (`now`, the real today; days gone by are struck in the cells, so they are not left) that
 * hold a session (planFor: the plan, or Today's pick) and no work yet; as many of them are left as there are
 * sessions still to do. When every open day is needed and there are one or two, they are named ("Thursday and
 * Friday left.", "Today and Friday left.", "Friday left.", "Today is the last one this week."); otherwise they are
 * counted ("3 sessions left this week."). Nothing undone: "Every session this week is done." Sessions undone and
 * no session day left to do them on: "Nothing left this week."
 */
export function weekLeftWords(sessions: SessionLog[], date: string, now = date): string {
  const done = weekDone(sessions, date);
  const todo = WEEK_SESSIONS.filter((x) => !done.has(x.key)).length;
  if (!todo) return 'Every session this week is done.';
  const open = weekDates(date).filter((d) => (d === date || (diffDays(d, now) >= 0 && diffDays(d, date) > 0))
    && !dayDone(sessions, d) && planFor(sessions, d).kind !== 'rest');
  const n = Math.min(todo, open.length);
  if (!n) return 'Nothing left this week.';
  if (n === open.length && n <= 2) {
    if (n === 1) return open[0] === now ? 'Today is the last one this week.' : `${fmtWeekday(open[0], true)} left.`;
    const [a, b] = open.map((d) => (d === now ? 'today' : fmtWeekday(d, true)));
    return `${a[0].toUpperCase()}${a.slice(1)} and ${b} left.`;
  }
  return `${n} ${n === 1 ? 'session' : 'sessions'} left this week.`;
}

/**
 * Today's momentum, under the hero and quieter than it (the session's name is the one serif on the screen): this
 * week as seven cells, then one label line, the streak and what is left. "12 days in a row, your longest. 4 sessions
 * left this week." "Today starts the streak. Thursday and Friday left." Honest numbers only: a zero is never
 * celebrated, it says what today starts, and what is left counts only the days still to come (weekLeftWords).
 */
export function Momentum({ date }: { date: string }) {
  const sessions = useStore((s) => s.sessions);
  const st = useMemo(() => streak(sessions, date), [sessions, date]);
  // not memoised: Today's pick (sessionStorage) can make today a session day without the sessions changing
  const week = weekLeftWords(sessions, date, today());
  const best = st.current >= 3 && st.current >= st.longest ? ', your longest' : '';
  const run = st.current > 1 ? `days in a row${best}.` : st.current === 1 ? 'One day down.' : st.longest > 0 ? 'Today starts a new streak.' : 'Today starts the streak.';
  return (
    <section aria-label={`${st.current > 1 ? `${st.current} ` : ''}${run} ${week}`}>
      <WeekCells date={date} id="today" />
      {/* the figure rolls in once; when the screen is revisited it is simply there */}
      <p className="td-say t-label" aria-hidden="true">
        <span>{st.current > 1 && <><Odometer value={st.current} id="today-streak" animateOnMount speed="arrive" />{' '}</>}{run}</span> <span>{week}</span>
      </p>
    </section>
  );
}

/** Before day one, in the same place: what the first week holds, and the one way to begin sooner. Nothing is counted yet. */
export function FirstWeek({ date, days }: { date: string; days: number }) {
  return (
    <section aria-label="The first week">
      <WeekCells date={date} id="first" />
      <p className="td-say t-label"><span>{days === 1 ? 'Day one is tomorrow.' : `Day one is in ${days} days.`}</span> <span>Start early and it counts as day one.</span></p>
    </section>
  );
}
