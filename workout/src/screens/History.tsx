import { useMemo } from 'react';
import { PageHeader } from '../components/Shell';
import { Button, Card, Chip, EmptyState, Label, ListRow, accentClass } from '../components/ui';
import { dayByKey } from '../data/program';
import { fmtShort, fmtWeekday } from '../logic/dates';
import { sessionPRs } from '../logic/motivation';
import { volume } from '../logic/progression';
import { sessionMinutes } from '../logic/session';
import { useStore } from '../logic/store';
import { fmtCount, fmtLb, fmtMin } from '../lib/format';
import { navigate } from '../lib/router';

const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export default function History() {
  const sessions = useStore((s) => s.sessions);
  const list = useMemo(() => [...sessions].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.startedAt - a.startedAt)), [sessions]);
  const totalSets = sessions.reduce((a, s) => a + s.exercises.reduce((b, e) => b + e.sets.filter((x) => x.done).length, 0), 0);
  const totalVol = sessions.reduce((a, s) => a + s.exercises.reduce((b, e) => b + volume(e), 0), 0);
  // grouped by month, newest first (HIG lists: section headers)
  const groups = useMemo(() => {
    const g = new Map<string, typeof list>();
    for (const s of list) { const k = s.date.slice(0, 7); g.set(k, [...(g.get(k) ?? []), s]); }
    return [...g.entries()];
  }, [list]);
  return (
    <div>
      <PageHeader title="History" eyebrow={sessions.length ? `${fmtCount(sessions.length, 'session')} · ${fmtCount(totalSets, 'set')} · ${fmtLb(totalVol)} lifted` : undefined} />
      <div className="gutter mx-auto max-w-3xl space-y-5">
        {list.length === 0 && (
          <EmptyState title="Your training log" body="Every session you finish lands here: the sets, the weights, the time, and a mark on each new best. Next time, the session starts from these numbers."
            action={<Button variant="primary" onClick={() => navigate('/')}>Go to today's session</Button>} />
        )}
        {groups.map(([month, items]) => (
          <section key={month} aria-label={`${MONTH[Number(month.slice(5)) - 1]} ${month.slice(0, 4)}`}>
            <Label as="h2" className="mb-2 px-1 !text-chalk">{MONTH[Number(month.slice(5)) - 1]} {month.slice(0, 4)}</Label>
            <Card as="div" className="rows overflow-hidden">
              {items.map((s) => {
                const plan = dayByKey(s.dayKey);
                const sets = s.exercises.reduce((a, e) => a + e.sets.filter((x) => x.done).length, 0);
                const vol = s.exercises.reduce((a, e) => a + volume(e), 0);
                const mins = s.finishedAt ? sessionMinutes(s) : null;
                const prs = sessionPRs(sessions, s);
                return (
                  <ListRow key={s.id} href={`/summary/${encodeURIComponent(s.id)}`} className={accentClass(plan.kind)}
                    leading={<span className="w-10 shrink-0 text-center" aria-hidden="true"><span className="label block">{fmtWeekday(s.date)}</span><span className="t-title block">{Number(s.date.slice(8))}</span></span>}
                    ariaLabel={`${fmtShort(s.date)}, ${plan.title}${prs.length ? `, ${fmtCount(prs.length, 'new best', 'new bests')}` : ''}`}
                    title={plan.title}
                    detail={[sets ? fmtCount(sets, 'set') : 'Cardio', vol ? fmtLb(vol) : null, mins ? fmtMin(mins) : null].filter(Boolean).join(' · ')}
                    trailing={prs.length > 0 ? <Chip tone="amber">{prs.length > 1 ? `${prs.length} bests` : 'Best'}</Chip> : undefined} />
                );
              })}
            </Card>
          </section>
        ))}
      </div>
    </div>
  );
}
