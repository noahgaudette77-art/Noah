import { motion, useReducedMotion } from 'framer-motion';
import { useMemo, useState } from 'react';
import { Icon, type IconName } from '../components/Icon';
import { ReviewCard, WeekCard } from '../components/Motivation';
import { PageHeader } from '../components/Shell';
import { Card, Chip, EmptyState, Label, accentClass } from '../components/ui';
import { META } from '../data/program';
import { addDays, diffDays, fmtLong, fmtShort, fmtWeekday } from '../logic/dates';
import { estimateDay } from '../logic/estimate';
import { dayDone } from '../logic/motivation';
import { programDay, weekDates } from '../logic/schedule';
import { useStore } from '../logic/store';
import { fmtMin } from '../lib/format';
import { navigate } from '../lib/router';
import { today } from '../lib/today';
import { dur, tween } from '../lib/motion';

const KIND_ICON: Record<string, IconName> = { strength: 'dumbbell', conditioning: 'bike', recovery: 'heat', rest: 'moon' };
// day-type colours: orange lifting, teal conditioning, gold recovery, plum rest (the accent edge and the tile)
const KIND_STAGE: Record<string, string> = { strength: 'stage-orange', conditioning: 'stage-teal', recovery: 'stage-gold', rest: 'stage-brown' };

export default function Week() {
  const t = today();
  const sessions = useStore((s) => s.sessions);
  const curWeek = Math.max(1, Math.min(META.weeks, programDay(t).week));
  const [week, setWeek] = useState(curWeek);
  // swipe the list (or tap the arrows) to change week: the new week slides in from the side you pulled
  const [dir, setDir] = useState(0);
  const reduceMotion = useReducedMotion();
  const goWeek = (n: number) => { const w = Math.max(1, Math.min(META.weeks, n)); if (w === week) return; setDir(w > week ? 1 : -1); setWeek(w); };
  const dates = useMemo(() => weekDates(addDays(META.startDate, (week - 1) * 7)), [week]);
  const sunday = dates[6];
  const started = diffDays(t, META.startDate) >= 0;
  // the review is Today's on the Sunday itself; here it is for weeks that are over
  const showReview = week < curWeek && started;
  const plans = dates.map((d) => ({ d, plan: programDay(d).plan }));
  const on = (k: string) => plans.filter((p) => p.plan.key === k).map((p) => fmtWeekday(p.d, true)).join(' and ');
  const sauna = plans.filter((p) => p.plan.sauna).map((p) => fmtWeekday(p.d, true)).join(' and ');
  return (
    <div>
      <PageHeader
        title={`Week ${week}`}
        eyebrow={`${fmtShort(dates[0])} – ${fmtShort(dates[6])} · week ${week} of ${META.weeks}`}
        right={
          <div className="flex shrink-0 gap-1">
            <button type="button" className="press grid h-11 w-11 place-items-center rounded-full btn-secondary" onClick={() => goWeek(week - 1)} disabled={week === 1} aria-label="Previous week"><Icon name="chevL" /></button>
            <button type="button" className="press grid h-11 w-11 place-items-center rounded-full btn-secondary" onClick={() => goWeek(week + 1)} disabled={week === META.weeks} aria-label="Next week"><Icon name="chevR" /></button>
          </div>
        }
      />
      <div className="gutter mx-auto grid max-w-5xl grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          {!started && week === 1 && (
            <EmptyState title="Your first week" body={<>Day 1 is {fmtLong(META.startDate)}. Tap any day to see its session; nothing is logged until you start one.</>} />
          )}
          <motion.ol key={week} className="space-y-2 touch-pan-y" drag={reduceMotion ? false : 'x'} dragConstraints={{ left: 0, right: 0 }} dragElastic={0.32} dragDirectionLock
            onDragEnd={(_, i) => { if (i.offset.x < -70 || i.velocity.x < -500) goWeek(week + 1); else if (i.offset.x > 70 || i.velocity.x > 500) goWeek(week - 1); }}
            initial={dir && !reduceMotion ? { x: dir * 70, opacity: 0 } : false} animate={{ x: 0, opacity: 1 }} transition={tween(dur.m, 'decel')}>
            {dates.map((d) => {
              const pd = programDay(d);
              const isToday = d === t;
              const done = dayDone(sessions, d);
              const missed = !done && diffDays(d, t) < 0 && pd.plan.kind !== 'rest' && diffDays(d, META.startDate) >= 0;
              const est = estimateDay(pd.plan);
              return (
                <li key={d}>
                  <a href={`#/day/${d}`} onClick={(e) => { e.preventDefault(); navigate(`/day/${d}`); }}
                    aria-label={`${fmtLong(d)}: ${pd.plan.title}${isToday ? ', today' : ''}${done ? ', done' : missed ? ', missed' : ''}${est.totalMin ? `, ${est.totalMin} minutes` : ''}`}
                    className={`press-row flex items-center gap-3 rounded-[var(--r-m)] py-3 pl-4 pr-3 ${isToday ? 'lit-raised' : 'lit'} ${accentClass(pd.plan.kind)}`}>
                    <div className="w-10 shrink-0 text-center" aria-hidden="true">
                      <p className="label">{fmtWeekday(d)}</p>
                      <p className="t-title">{Number(d.slice(8))}</p>
                    </div>
                    <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-[var(--r-s)] ${done ? 'bg-chalk text-void' : KIND_STAGE[pd.plan.kind] ?? 'bg-white/[0.05] text-ash'}`} aria-hidden="true">
                      <Icon name={done ? 'check' : KIND_ICON[pd.plan.kind]} size={20} />
                    </span>
                    <div className="min-w-0 flex-1" aria-hidden="true">
                      <p className="font-semibold leading-snug">{pd.plan.title}</p>
                      <p className="t-caption mt-0.5 text-smoke">{pd.plan.subtitle}</p>
                      {(isToday || done || missed) && (
                        <p className="mt-1.5 flex flex-wrap gap-1.5">
                          {isToday && <Chip tone="amber">Today</Chip>}
                          {done && <Chip>Done</Chip>}
                          {missed && <Chip>Missed</Chip>}
                        </p>
                      )}
                    </div>
                    {est.totalMin > 0 && !done && <span className="t-caption shrink-0 whitespace-nowrap text-ash" aria-hidden="true">{fmtMin(est.totalMin)}</span>}
                    <Icon name="chevR" size={18} className="shrink-0 text-smoke" />
                  </a>
                </li>
              );
            })}
          </motion.ol>
        </div>
        <div className="space-y-4">
          {started && week <= curWeek && <WeekCard date={week === curWeek ? t : sunday} />}
          {showReview && <ReviewCard date={sunday} />}
          <Card className="p-5">
            <Label as="h2">Weekly rhythm</Label>
            <p className="mt-2 text-ash">Four lifting sessions, each followed by a 20-minute incline walk at {META.incline.gradePct}% and {META.incline.mph} mph. Bike intervals on {on('bike')}, a long easy session on {on('easy')}, rest on {on('off')}. Sauna on {sauna}.</p>
          </Card>
        </div>
      </div>
    </div>
  );
}
