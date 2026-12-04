import { motion, useReducedMotion } from 'framer-motion';
import { useMemo, useState } from 'react';
import { Icon } from '../components/Icon';
import { ReviewCard } from '../components/Motivation';
import { PageHeader } from '../components/Shell';
import { META, dayByKey, dayForSession } from '../data/program';
import type { DayPlan } from '../data/types';
import { addDays, diffDays, fmtShort, fmtWeekday } from '../logic/dates';
import { estimateDay } from '../logic/estimate';
import { WEEK_SESSIONS, dayDone, hasWork, weekDone } from '../logic/motivation';
import { programDay, weekDates } from '../logic/schedule';
import { useStore } from '../logic/store';
import { navigate } from '../lib/router';
import { sharedFrom } from '../motion/route';
import { today } from '../lib/today';
import { tween } from '../motion/tokens';
import { play } from '../lib/sfx';

const KIND_WORD: Record<string, string> = { strength: 'Lift', conditioning: 'Conditioning', recovery: 'Recovery', rest: 'Rest' };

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
        title={<>Week {week}<span className="t-label ml-2.5">of {META.weeks}</span></>}
        right={
          <div className="flex gap-2">
            <button type="button" className="press control grid h-11 w-11 place-items-center rounded-full text-concrete disabled:opacity-30" onClick={() => goWeek(week - 1)} disabled={week === 1} aria-label="Previous week"><Icon name="chevL" size={17} weight="regular" /></button>
            <button type="button" className="press control grid h-11 w-11 place-items-center rounded-full text-concrete disabled:opacity-30" onClick={() => goWeek(week + 1)} disabled={week === META.weeks} aria-label="Next week"><Icon name="chevR" size={17} weight="regular" /></button>
          </div>
        }
      >
        <div className="mt-6 flex h-[3px] gap-[2px]" role="img" aria-label={`Week ${curWeek} of ${META.weeks}`}>
          {Array.from({ length: META.weeks }, (_, i) => (
            <span key={i} className={`flex-1 ${i + 1 === curWeek ? 'bg-amber' : i + 1 === week ? 'bg-bone' : i + 1 < curWeek ? 'bg-bone/45' : 'bg-bone/[0.12]'}`} />
          ))}
        </div>
        <div className="t-data-s mt-2 flex justify-between text-dim" aria-hidden="true"><span>Wk 1</span><span>Wk {META.weeks}</span></div>
      </PageHeader>
      <div className="gutter mx-auto grid max-w-5xl grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="space-y-2.5">
        {(() => {
          const doneKeys = weekDone(sessions, dates[0]);
          const left = WEEK_SESSIONS.filter((x) => !doneKeys.has(x.key));
          return (
            <div className="flex items-baseline justify-between gap-3 pb-1">
              <p className="t-label text-dim">Left this week</p>
              <p className="t-label text-right">{left.length ? left.map((x) => x.title).join(' · ') : 'All done'}</p>
            </div>
          );
        })()}
        <motion.ol key={week} className="touch-pan-y border-t border-line" drag={reduceMotion ? false : 'x'} dragConstraints={{ left: 0, right: 0 }} dragElastic={0.32} dragDirectionLock
          onDragEnd={(_, i) => { if (i.offset.x < -70 || i.velocity.x < -500) goWeek(week + 1); else if (i.offset.x > 70 || i.velocity.x > 500) goWeek(week - 1); }}
          initial={dir && !reduceMotion ? { x: dir * 70, opacity: 0 } : false} animate={{ x: 0, opacity: 1 }} transition={tween('base', 'weight')}>
          {(() => { const dk = weekDone(sessions, dates[0]); queue.length = 0; queue.push(...WEEK_SESSIONS.filter((x) => !dk.has(x.key))); return null; })()}
          {dates.map((d) => {
            const planned = programDay(d);
            const isToday = d === t;
            const done = dayDone(sessions, d);
            // flexible weeks: a day shows the session you actually did there; otherwise the plan's suggestion
            const logged = sessions.find((x) => x.date === d && hasWork(x));
            // today and later: the sessions still left this week, in plan order; then rest
            const ahead = !logged && diffDays(d, t) >= 0 ? queue.shift() ?? dayByKey('off') : null;
            const pd = logged ? { ...planned, plan: dayForSession(logged) } : ahead ? { ...planned, plan: ahead } : planned;
            const past = diffDays(d, t) < 0;
            const est = estimateDay(pd.plan);
            return (
              <li key={d} className="border-b border-line">
                <a href={`#/day/${d}`} onClick={(e) => { e.preventDefault(); navigate(`/day/${d}`); }}
                  className={`press-row -mx-3 my-1 flex min-h-[84px] items-center gap-4 rounded-m px-3 py-3 ${isToday ? 'plate' : ''}`}>
                  <div className="w-11 shrink-0">
                    <p className={`t-label ${isToday ? 'text-amber' : 'text-dim'}`}>{fmtWeekday(d)}</p>
                    <p className={`t-numeral-3 mt-1 ${past && !done ? 'text-dim' : ''}`}>{Number(d.slice(8))}</p>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className={`t-display-3 ${pd.plan.kind === 'rest' ? 'text-concrete' : ''}`}><span className="inline-block" {...sharedFrom('title', `/day/${d}`)}>{pd.plan.title}</span></p>
                    <p className="t-label mt-1 truncate text-dim">
                      {isToday ? <span className="font-semibold text-bone">Today · </span> : null}
                      {done ? 'Done' : past && diffDays(d, META.startDate) >= 0 ? 'Rest' : `${KIND_WORD[pd.plan.kind] ?? ''}${est.totalMin > 0 ? ` · ${est.totalMin} min` : ''}`}
                    </p>
                  </div>
                  {done
                    ? <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-iron text-bone shadow-lit" aria-label="Done"><Icon name="check" size={14} weight="bold" /></span>
                    : <Icon name="chevR" size={16} weight="regular" className="shrink-0 text-dim" />}
                </a>
              </li>
            );
          })}
        </motion.ol>
        </div>
        <div className="space-y-5">
          {showReview && <ReviewCard date={week === curWeek ? t : sunday} />}
        </div>
      </div>
    </div>
  );
}
