import { DayExtras, SessionList, StartButton } from '../components/DayView';
import { PageHeader } from '../components/Shell';
import { fmtLong } from '../logic/dates';
import { dayNumber } from '../logic/motivation';
import { programDay } from '../logic/schedule';

export default function DayScreen({ date }: { date: string }) {
  const pd = programDay(date);
  return (
    <div>
      <PageHeader back="/week" title={pd.plan.title} eyebrow={pd.plan.subtitle}>
        <p className="t-caption mt-1 text-ash">{fmtLong(date)} · {pd.started ? `day ${dayNumber(date)} of 365` : 'before Day 1'}</p>
      </PageHeader>
      <div className="gutter mx-auto max-w-5xl space-y-4">
        <StartButton plan={pd.plan} date={date} />
        <SessionList plan={pd.plan} />
        <DayExtras plan={pd.plan} />
      </div>
    </div>
  );
}
