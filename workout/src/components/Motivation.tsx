import { motion, useReducedMotion } from 'framer-motion';
import { useMemo } from 'react';
import { fmtShort, fmtWeekday } from '../logic/dates';
import { programDay, weekDates } from '../logic/schedule';
import { WEEK_SESSIONS, consistency, dayDone, milestones, streak, weekDone, weeklyReview } from '../logic/motivation';
import { HABITS } from '../data/program';
import { useStore } from '../logic/store';
import { Icon } from './Icon';
import { GlassWeek } from './GlassWeek';
import { ActivityRings, Card, Label } from './ui';
import { dur, tween } from '../lib/motion';
import { RollNum } from './RollNum';
import { fmtVolume } from '../lib/format';

/** Three concentric rings: lifting, conditioning, habits. */
export function TripleRing({ lift, cond, habits, size = 132 }: { lift: number; cond: number; habits: number; size?: number }) {
  return <ActivityRings size={size} stroke={Math.round(size / 9)} rings={[{ value: lift, tone: 'move' }, { value: cond, tone: 'habit' }, { value: habits, tone: 'streak' }]} />;
}

/** Today's summary, in the manner of a fitness app's front page: three rings (the week's training, today's habits,
 *  28-day consistency), what each means, and the streak. */
export function ActivityCard({ date }: { date: string }) {
  const sessions = useStore((s) => s.sessions);
  const habits = useStore((s) => s.habits);
  const doneKeys = useMemo(() => weekDone(sessions, date), [sessions, date]);
  const score = useMemo(() => consistency(sessions, habits, date), [sessions, habits, date]);
  const st = useMemo(() => streak(sessions, date), [sessions, date]);
  const trained = WEEK_SESSIONS.filter((x) => doneKeys.has(x.key)).length;
  const day = (habits[date] ?? {}) as Record<string, boolean | undefined>;
  const checks = HABITS.filter((h) => day[h.id]).length;
  const rows = [
    { name: 'Training', value: <>{trained}<span className="text-[17px]">/{WEEK_SESSIONS.length}</span></>, unit: 'this week', col: 'text-move', f: trained / WEEK_SESSIONS.length },
    { name: 'Habits', value: <>{checks}<span className="text-[17px]">/{HABITS.length}</span></>, unit: 'today', col: 'text-accent', f: checks / HABITS.length },
    { name: 'Consistency', value: <>{score ?? 0}<span className="text-[17px]">%</span></>, unit: '28 days', col: 'text-sky', f: (score ?? 0) / 100 },
  ];
  return (
    <Card className="p-5" as="section">
      <h2 className="text-[20px] font-bold tracking-[-0.02em]">Summary</h2>
      <div className="mt-4 flex items-center gap-6">
        <ActivityRings size={132} stroke={16} label={`Training ${trained} of ${WEEK_SESSIONS.length} this week, habits ${checks} of ${HABITS.length} today, consistency ${score ?? 0}%`}
          rings={[{ value: rows[0].f, tone: 'move' }, { value: rows[1].f, tone: 'habit' }, { value: rows[2].f, tone: 'streak' }]} />
        <dl className="min-w-0 flex-1 space-y-2">
          {rows.map((r) => (
            <div key={r.name}>
              <dt className="text-[13px] font-semibold text-chalk">{r.name}</dt>
              <dd className={`tnum text-[24px] font-bold leading-tight tracking-[-0.02em] ${r.col}`}>{r.value} <span className="text-[12.5px] font-semibold tracking-normal text-smoke">{r.unit}</span></dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="mt-4 flex items-center gap-2 border-t border-white/[0.07] pt-3.5 text-[14px] text-ash">
        <Icon name="flame" size={17} weight="fill" className={st.current ? 'text-move' : 'text-smoke'} />
        <span><span className="font-semibold text-chalk">{st.current}-day streak</span> · best {st.longest}</span>
      </div>
    </Card>
  );
}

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
      <Icon name="flame" size={16} weight="fill" className={st.current ? 'text-move' : 'text-smoke'} />
      <span>{st.current} day streak</span>
    </span>
  );
}

export function NextMilestone({ date, compact }: { date: string; compact?: boolean }) {
  const body = useStore((s) => s.body);
  const m = useMemo(() => milestones(body, date), [body, date]);
  if (!m.next) {
    return (
      <Card className="p-6"><Label>Milestones</Label><p className="display mt-2 text-[34px]">12% reached</p><p className="mt-1 text-ash">Every checkpoint is behind you. Hold it.</p></Card>
    );
  }
  return (
    <Card className="p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <Label>Next milestone · {fmtShort(m.next.date)}</Label>
          <p className="mt-3 flex items-baseline gap-2">
            <span className="display text-[44px] leading-none"><RollNum value={m.fatToNext.toFixed(1)} /></span>
            <span className="text-ash">lb of fat to {m.next.bf}%</span>
          </p>
          {!compact && <p className="mt-2 text-sm text-smoke">Now about {m.bf.toFixed(1)}% at {m.weight.toFixed(1)} lb. Target {m.next.weight.toFixed(0)} lb.</p>}
        </div>
        <Icon name="flag" size={26} className="mt-1 text-smoke" />
      </div>
      <div className="mt-5 h-2 overflow-hidden rounded-full bg-accent/20" role="img" aria-label={`${Math.round(m.progress * 100)}% of the way from 24% to 12%`}>
        <motion.div className="h-full rounded-full bg-accent" initial={{ width: 0 }} animate={{ width: `${Math.max(2, m.progress * 100)}%` }} transition={{ type: 'spring', stiffness: 80, damping: 20 }} />
      </div>
      <div className="mt-2 flex justify-between text-xs text-smoke"><span>24% · 225 lb</span><span>12% · {(m.list.find((x) => x.bf === 12)?.weight ?? 200).toFixed(0)} lb</span></div>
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
    <Card className="overflow-hidden p-6">
      <div className="flex items-end justify-between gap-4">
        <div>
          <Label>The 12-month path</Label>
          <h2 className="display mt-1 text-[30px]">24% to 12%</h2>
        </div>
        <p className="text-right text-sm text-ash">Now <span className="display text-[24px] text-chalk">{m.bf.toFixed(1)}%</span></p>
      </div>
      <div className="-mx-2 mt-2">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Checkpoints: ${m.list.map((x) => `${x.bf}% about ${x.weight.toFixed(0)} lb by ${fmtShort(x.date)}`).join('; ')}. You are at ${m.bf.toFixed(1)}%.`}>
          <defs>
            <linearGradient id="jp" x1="0" x2="1"><stop offset="0" stopColor="#FF6B5A" /><stop offset="1" stopColor="#FF8A4C" /></linearGradient>
          </defs>
          <path d={d} stroke="rgba(255,255,255,0.1)" strokeWidth="6" fill="none" strokeLinecap="round" />
          <motion.path d={d} stroke="url(#jp)" strokeWidth="6" fill="none" strokeLinecap="round"
            initial={reduce ? false : { pathLength: 0 }} animate={{ pathLength: Math.max(0.02, ((seg - 1) + frac) / (pts.length - 1)) }} transition={tween(dur.hero, 'standard', 0.15)} />
          {pts.map((p, i) => (
            <g key={i}>
              <circle cx={xs[i]} cy={ys[i]} r={i === 0 ? 10 : 14} fill={p.reached ? '#FF8A4C' : '#1B1F3B'} stroke={p.reached ? '#FF8A4C' : 'rgba(255,255,255,0.25)'} strokeWidth="2" />
              <text x={xs[i]} y={ys[i] + (i % 2 === 0 ? -36 : 66)} textAnchor="middle" fill="#F7F2EC" fontFamily="'Archivo Variable', sans-serif" fontWeight="700" fontSize="44">{p.bf}%</text>
              <text x={xs[i]} y={ys[i] + (i % 2 === 0 ? -96 : 102)} textAnchor="middle" fill="#8A8FB3" fontSize="26" fontFamily="'Archivo Variable', sans-serif">
                {i === 0 ? 'Start · 225 lb' : `${fmtShort(p.date)} · ${p.weight.toFixed(0)} lb`}
              </text>
            </g>
          ))}
          <g transform={`translate(${meX} ${meY})`}>
            <circle r="18" fill="rgba(255,138,76,0.18)" />
            <circle r="8" fill="#F7F2EC" />
          </g>
        </svg>
      </div>
      {m.next && <p className="mt-1 text-ash"><span className="font-semibold text-chalk">{m.fatToNext.toFixed(1)} lb of fat</span> to {m.next.bf}%, planned for {fmtShort(m.next.date)}.</p>}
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
    <Card className="p-6">
      <Label>Sunday review · week of {fmtShort(r.weekStart)}</Label>
      <div className="mt-4 grid grid-cols-3 gap-4">
        <div><p className="display text-[32px] leading-none">{r.sessionsDone}<span className="text-smoke">/{r.sessionsPlanned}</span></p><p className="mt-1 text-sm text-ash">sessions</p></div>
        <div><p className="display text-[32px] leading-none">{fmtVolume(r.volume)}</p><p className="mt-1 text-sm text-ash">lb lifted{dv != null ? `, ${dv >= 0 ? '+' : ''}${dv}%` : ''}</p></div>
        <div><p className="display text-[32px] leading-none">{r.weightChange == null ? '–' : `${r.weightChange > 0 ? '+' : ''}${r.weightChange}`}</p><p className="mt-1 text-sm text-ash">lb, 7-day avg</p></div>
      </div>
      <div className="mt-5 flex gap-3 border-t border-white/[0.07] pt-4">
        <Icon name="target" size={22} weight="fill" className="mt-0.5 shrink-0 text-accent" />
        <p><span className="font-semibold">Next week: </span><span className="text-ash">{r.focus}</span></p>
      </div>
    </Card>
  );
}

/**
 * Today's momentum, said plainly: the streak as a sentence, this week as seven bars that fill with the sky's
 * colours as sessions get done, and one line about what's left. Honest numbers only.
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
      <p className="display text-[30px] leading-[1.05]" aria-hidden="true">{headline}</p>
      <ol className="mt-5 grid grid-cols-7 gap-1.5" aria-hidden="true">
        {days.map(({ d, done: ok, rest }, i) => (
          <li key={d} className="flex flex-col gap-2">
            <span className={`relative h-2 overflow-hidden rounded-full ${rest && !ok ? 'bg-white/[0.05]' : 'bg-white/[0.1]'} ${d === date ? 'outline outline-2 outline-offset-2 outline-chalk/40' : ''}`}>
              {ok && <motion.span className="absolute inset-0 origin-left rounded-full" style={{ background: 'linear-gradient(90deg, var(--sky-a), var(--sky-b))' }}
                initial={reduce ? false : { scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1], delay: 0.25 + i * 0.06 }} />}
            </span>
            <span className={`text-center text-[12px] font-semibold ${d === date ? 'text-chalk' : 'text-smoke'}`}>{fmtWeekday(d).slice(0, 1)}</span>
          </li>
        ))}
      </ol>
      <p className="mt-4 text-[16px] text-ash">{line}</p>
    </section>
  );
}
