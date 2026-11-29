import { motion, useReducedMotion } from 'framer-motion';
import { useMemo, useState } from 'react';
import { Icon, type IconName } from '../components/Icon';
import { ReviewCard, WeekCard } from '../components/Motivation';
import { PageHeader } from '../components/Shell';
import { Card, Label } from '../components/ui';
import { META, dayByKey } from '../data/program';
import type { DayPlan } from '../data/types';
import { addDays, diffDays, fmtShort, fmtWeekday } from '../logic/dates';
import { estimateDay } from '../logic/estimate';
import { WEEK_SESSIONS, dayDone, dayNumber, hasWork, weekDone } from '../logic/motivation';
import { programDay, weekDates } from '../logic/schedule';
import { useStore } from '../logic/store';
import { navigate } from '../lib/router';
import { today } from '../lib/today';
import { dur, tween } from '../lib/motion';
import { play } from '../lib/sfx';

const KIND_ICON: Record<string, IconName> = { strength: 'dumbbell', conditioning: 'bike', recovery: 'heat', rest: 'moon' };
// 70s colours per day type: orange for lifting, teal for conditioning, gold for recovery, dusk plum for rest
const KIND_STAGE: Record<string, string> = { strength: 'stage-orange', conditioning: 'stage-teal', recovery: 'stage-gold', rest: 'stage-brown' };
const KIND_BAND: Record<string, string> = { strength: '', conditioning: 'band-teal', recovery: 'band-gold', rest: 'band-brown' };

export default function Week() {
  const t = today();
  const sessions = useStore((s) => s.sessions);
  const curWeek = Math.max(1, Math.min(META.weeks, programDay(t).week));
  const [week, setWeek] = useState(curWeek);
  // swipe the list (or tap the arrows) to change week: the new week slides in from the side you pulled
  const [dir, setDir] = useState(0);
  const reduceMotion = useReducedMotion();
  const goWeek = (n: number) => { const w = Math.max(1, Math.min(META.weeks, n)); if (w === week) return; setDir(w > week ? 1 : -1); setWeek(w); play('whoosh'); };
  const dates = useMemo(() => weekDates(addDays(META.startDate, (week - 1) * 7)), [week]);
  const sunday = dates[6];
  const queue: DayPlan[] = [];
  const showReview = diffDays(t, sunday) >= 0 && diffDays(t, META.startDate) >= 6;
  return (
    <div>
      <PageHeader
        eyebrow={`${fmtShort(dates[0])} to ${fmtShort(dates[6])} · month ${Math.min(12, Math.ceil((week * 7) / 30.44))} of 12`}
        title={<>Week {week}<span className="text-smoke">/{META.weeks}</span></>}
        right={
          <div className="flex gap-2">
            <button type="button" className="grid h-12 w-12 place-items-center rounded-full lit-raised disabled:opacity-30" onClick={() => goWeek(week - 1)} disabled={week === 1} aria-label="Previous week"><Icon name="chevL" /></button>
            <button type="button" className="grid h-12 w-12 place-items-center rounded-full lit-raised disabled:opacity-30" onClick={() => goWeek(week + 1)} disabled={week === META.weeks} aria-label="Next week"><Icon name="chevR" /></button>
          </div>
        }
      >
        <div className="mt-6 flex h-2 gap-[3px]" role="img" aria-label={`Week ${curWeek} of ${META.weeks}`}>
          {Array.from({ length: META.weeks }, (_, i) => (
            <span key={i} className={`flex-1 rounded-full ${i + 1 === week ? 'bg-chalk' : i + 1 < curWeek ? 'bg-ember/70' : i + 1 === curWeek ? 'bg-ember' : 'bg-white/[0.07]'}`} />
          ))}
        </div>
      </PageHeader>
      <div className="gutter mx-auto grid max-w-5xl grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="space-y-2.5">
        {(() => {
          const doneKeys = weekDone(sessions, dates[0]);
          const left = WEEK_SESSIONS.filter((x) => !doneKeys.has(x.key));
          return (
            <p className="px-1 text-sm text-ash">
              <span className="label mr-2">Left this week</span>
              {left.length ? left.map((x) => x.title).join(' · ') : 'Nothing: all six done'}
            </p>
          );
        })()}
        <motion.ol key={week} className="space-y-2.5 touch-pan-y" drag={reduceMotion ? false : 'x'} dragConstraints={{ left: 0, right: 0 }} dragElastic={0.32} dragDirectionLock
          onDragEnd={(_, i) => { if (i.offset.x < -70 || i.velocity.x < -500) goWeek(week + 1); else if (i.offset.x > 70 || i.velocity.x > 500) goWeek(week - 1); }}
          initial={dir && !reduceMotion ? { x: dir * 70, opacity: 0 } : false} animate={{ x: 0, opacity: 1 }} transition={tween(dur.m, 'decel')}>
          {(() => { const dk = weekDone(sessions, dates[0]); queue.length = 0; queue.push(...WEEK_SESSIONS.filter((x) => !dk.has(x.key))); return null; })()}
          {dates.map((d) => {
            const planned = programDay(d);
            const isToday = d === t;
            const done = dayDone(sessions, d);
            // flexible weeks: a day shows the session you actually did there; otherwise the plan's suggestion
            const logged = sessions.find((x) => x.date === d && hasWork(x));
            // today and later: the sessions still left this week, in plan order; then rest
            const ahead = !logged && diffDays(d, t) >= 0 ? queue.shift() ?? dayByKey('off') : null;
            const pd = logged ? { ...planned, plan: dayByKey(logged.dayKey) } : ahead ? { ...planned, plan: ahead } : planned;
            const past = diffDays(d, t) < 0;
            const est = estimateDay(pd.plan);
            return (
              <li key={d}>
                <a href={`#/day/${d}`} onClick={(e) => { e.preventDefault(); navigate(`/day/${d}`); }}
                  className={`group flex min-h-[92px] items-center gap-4 rounded-[6px] p-4 pl-5 press-row band70 ${KIND_BAND[pd.plan.kind] ?? ''} ${isToday ? 'lit-raised shadow-[inset_0_0_0_1px_rgba(255,255,255,0.12)]' : 'lit hover:brightness-110'}`}>
                  <div className="w-12 text-center">
                    <p className="label">{fmtWeekday(d)}</p>
                    <p className="display text-[34px] leading-none">{Number(d.slice(8))}</p>
                  </div>
                  <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-[6px] ${done ? 'bg-chalk text-void' : KIND_STAGE[pd.plan.kind] ?? 'bg-white/[0.05] text-ash shadow-lit'}`}>
                    <Icon name={done ? 'check' : KIND_ICON[pd.plan.kind]} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="display retro text-[30px]">{pd.plan.title}</p>
                    <p className="truncate text-sm text-smoke">
                      {isToday ? <span className="font-semibold text-chalk">Today · </span> : null}
                      {done ? 'Done' : past && diffDays(d, META.startDate) >= 0 ? 'Rest' : pd.plan.subtitle}
                      {est.totalMin > 0 && !done ? ` · ${est.totalMin} min` : ''}
                    </p>
                  </div>
                  <Icon name="chevR" size={18} className="text-smoke transition-transform group-hover:translate-x-0.5" />
                </a>
              </li>
            );
          })}
        </motion.ol>
        </div>
        <div className="space-y-5">
          {diffDays(t, META.startDate) >= 0 && <WeekCard date={week === curWeek ? t : sunday} />}
          {showReview && <ReviewCard date={week === curWeek ? t : sunday} />}
          <Card className="p-6">
            <Label>Weekly rhythm</Label>
            <p className="mt-3 text-ash">Four lifting sessions, each followed by a 20 minute incline walk at 15% and 3.0 mph. Bike intervals on Wednesday, a long easy session on Saturday, a full rest day on Sunday. Sauna Wednesday and Sunday.</p>
            {dayNumber(t) === 0 && <p className="mt-3 text-sm text-smoke">Day one is {fmtShort(META.startDate)}.</p>}
          </Card>
        </div>
      </div>
    </div>
  );
}
