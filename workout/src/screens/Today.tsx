import { Wordmark } from '../components/Brand';
import { DayExtras, SessionList, StartButton } from '../components/DayView';
import { HabitsCard } from '../components/Habits';
import { Icon } from '../components/Icon';
import { ReviewCard, WeekCard } from '../components/Motivation';
import { CompactBar, useCollapse } from '../components/Shell';
import { META } from '../data/program';
import { estimateDay } from '../logic/estimate';
import { fmtLong } from '../logic/dates';
import { dayNumber } from '../logic/motivation';
import { featuredDay, programWeekday } from '../logic/schedule';
import { fmtCount, fmtMin } from '../lib/format';
import { navigate } from '../lib/router';
import { today } from '../lib/today';

/** The hero is sized to fit its longest word on one line, so "Conditioning" never pushes the page sideways. */
const heroFit = (title: string) => {
  const longest = Math.max(...title.split(' ').map((w) => w.length));
  return `min(${longest > 8 ? 60 : 84}px, calc((100vw - 40px) / ${(longest * 0.5).toFixed(2)}))`;
};

export default function Today() {
  const date = today();
  const fd = featuredDay(date);
  const plan = fd.plan;
  const est = estimateDay(plan);
  const sessionDate = fd.started ? date : META.startDate;
  // one line, one source: where you are in the program (or when it starts)
  const where = fd.started
    ? `Day ${dayNumber(date)} of 365 · ${fmtLong(date)}`
    : `Day 1 is ${fmtLong(META.startDate)}, in ${fmtCount(fd.daysUntilStart, 'day')}`;
  const meta = [
    plan.slots.length > 0 && `Lift ${fmtMin(est.liftMin)}`,
    est.cardioMin > 0 && `${plan.slots.length ? 'Walk' : 'Cardio'} ${fmtMin(est.cardioMin)}`,
    est.sets > 0 && fmtCount(est.sets, 'set'),
    plan.sauna && `Sauna ${fmtMin(plan.sauna)}`,
  ].filter(Boolean).join(' · ');
  const [hero, compact] = useCollapse<HTMLHeadingElement>();
  return (
    <div>
      <CompactBar title={plan.title} show={compact} />
      <header className="relative pt-[var(--safe-t)]">
        <div className="gutter mx-auto flex h-14 max-w-5xl items-center justify-between">
          <span className="lg:invisible"><Wordmark /></span>
          <a href="#/settings" onClick={(e) => { e.preventDefault(); navigate('/settings'); }} className="press -mr-2 grid h-11 w-11 place-items-center rounded-full text-ash lg:hidden" aria-label="Settings">
            <Icon name="settings" />
          </a>
        </div>
        <div className="gutter mx-auto max-w-5xl pt-4">
          <p className="text-chalk">{where}</p>
          <h1 ref={hero} className="t-hero retro paint-on mt-2" style={{ fontSize: heroFit(plan.title) }}>{plan.title}</h1>
          <div className="stripes mt-3 w-[min(60%,260px)]" aria-hidden="true" />
          <p className="mt-4 text-chalk">{plan.subtitle}</p>
          {meta && <p className="t-caption mt-1 text-chalk">{meta}</p>}
        </div>
      </header>

      <div className="gutter relative mx-auto mt-6 max-w-5xl space-y-4">
        <StartButton plan={plan} date={sessionDate} />
        {!fd.started && plan.kind !== 'rest' && <p className="t-caption -mt-1 px-1 text-chalk">You can run it early to learn the movements.</p>}
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <div className="space-y-4">
            {fd.started && programWeekday(date) === 0 && <ReviewCard date={date} />}
            <SessionList plan={plan} />
            <DayExtras plan={plan} />
          </div>
          <div className="space-y-4">
            {fd.started && <WeekCard date={date} link />}
            <HabitsCard date={date} />
          </div>
        </div>
      </div>
    </div>
  );
}
