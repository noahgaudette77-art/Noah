import { DayBar, DayHero, DayLine, DayNotes, ExercisesRow, Plate, StartBar, useStartSlot } from '../components/DayView';
import { HabitsRow } from '../components/Habits';
import { ProteinRow } from '../components/Protein';
import { Icon } from '../components/Icon';
import { OfflineBanner } from '../components/states';
import { dayForSession } from '../data/program';
import { navigate } from '../lib/router';
import { today } from '../lib/today';
import { diffDays, fmtLong } from '../logic/dates';
import { dayNumber, hasWork, planFor } from '../logic/motivation';
import { programDay } from '../logic/schedule';
import { useStore } from '../logic/store';
import { sharedTo } from '../motion/route';
import './today.css';

/** A day opened from the week: the same hero and the same slot as Today, under a Back control. */
export default function DayScreen({ date }: { date: string }) {
  const sessions = useStore((s) => s.sessions);
  const planned = programDay(date);
  // one rule with Today and Week (planFor): the session done that day, Today's pick, or the plan (the next one left once it is done)
  const logged = sessions.find((x) => x.date === date && hasWork(x));
  const fallback = planFor(sessions, date);
  const pd = { ...planned, plan: logged ? dayForSession(logged) : fallback };
  // the slot: lit to start today; a day still ahead holds "Start Lower A now" on the iron bar; a day gone by is done
  // today ("Start Lower A now", lit), with the quiet "Log it for ..." under the bar (the page pads for whichever it holds)
  const slot = useStartSlot(pd.plan, date, false);
  const back = '/week';
  const goBack = (e: React.MouseEvent) => { e.preventDefault(); history.length > 1 ? history.back() : navigate(back); };
  return (
    <div className="td-page" data-dock={slot === 'none' || slot === 'ahead' || slot === 'past' ? slot : undefined}>
      <DayBar title={pd.plan.title} back={back} />
      <div className="mx-auto max-w-5xl">
        <header className="gutter relative pb-2 pt-[calc(12px+var(--safe-t))] lg:pt-12">
          <a href={`#${back}`} onClick={goBack} className="press -ml-2.5 inline-flex h-11 items-center gap-1 rounded-s pl-1.5 pr-3 text-[16px] font-medium text-bone">
            <Icon name="chevron-left" size={20} weight="bold" /> Back
          </a>
          <OfflineBanner className="mt-3" />
          <div className="pt-6">
            <DayHero
              date={fmtLong(date)}
              aside={pd.started ? `Day ${dayNumber(date)} of 365` : 'Before day one'}
              label={pd.plan.title}
              title={<span className="inline-block" {...sharedTo('title')}>{pd.plan.title}</span>}>
              <DayLine plan={pd.plan} />
            </DayHero>
          </div>
          <StartBar plan={pd.plan} date={date} resume={false} />
        </header>
        <div className="gutter mt-10 space-y-8" data-fold-root="">
          <Plate label="The session and the day’s habits">
            <ExercisesRow plan={pd.plan} defaultOpen />
            {/* a past day (or today) opened from the week: its basics can still be checked off */}
            {pd.started && diffDays(date, today()) <= 0 && <HabitsRow date={date} today={today()} />}
            {pd.started && diffDays(date, today()) <= 0 && <ProteinRow date={date} today={today()} />}
          </Plate>
          <DayNotes plan={pd.plan} date={date} />
        </div>
      </div>
      <div className="td-end" aria-hidden="true" />
    </div>
  );
}
