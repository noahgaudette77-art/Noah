import { DayExtras, SessionList, StartButton } from '../components/DayView';
import { PageHeader } from '../components/Shell';
import { META, dayForSession } from '../data/program';
import { diffDays, fmtLong } from '../logic/dates';
import { HabitsCard } from '../components/Habits';
import { today } from '../lib/today';
import { dayNumber } from '../logic/motivation';
import { programDay } from '../logic/schedule';
import { hasWork, weekDone, weekLeft } from '../logic/motivation';
import { useStore } from '../logic/store';
import { dayByKey } from '../data/program';
import { sharedTo } from '../motion/route';

export default function DayScreen({ date }: { date: string }) {
  const sessions = useStore((s) => s.sessions);
  const planned = programDay(date);
  // flexible weeks: the session done that day, or, if the planned one is already done this week, the next one left
  const logged = sessions.find((x) => x.date === date && hasWork(x));
  const fallback = weekDone(sessions, date).has(planned.plan.key) ? weekLeft(sessions, date)[0] ?? dayByKey('off') : planned.plan;
  const pd = { ...planned, plan: logged ? dayForSession(logged) : fallback };
  return (
    <div>
      <PageHeader back="/week" eyebrow={`${pd.started ? `Day ${dayNumber(date)} of 365 · week ${pd.week} of ${META.weeks}` : 'Before day one'} · ${fmtLong(date)}`} title={<span className="inline-block" {...sharedTo('title')}>{pd.plan.title}</span>}>
        <p className="mt-3 text-concrete">{pd.plan.subtitle}</p>
      </PageHeader>
      <div className="gutter mx-auto max-w-5xl space-y-4">
        <StartButton plan={pd.plan} date={date} />
        <SessionList plan={pd.plan} />
        <DayExtras plan={pd.plan} />
        {/* a past day (or today) opened from the week: its basics can still be checked off */}
        {pd.started && diffDays(date, today()) <= 0 && <HabitsCard date={date} today={today()} />}
      </div>
    </div>
  );
}
