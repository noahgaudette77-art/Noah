import { AnimatePresence, motion } from 'framer-motion';
import { useMemo, useState } from 'react';
import { Icon } from '../components/Icon';
import { PageHeader } from '../components/Shell';
import { Button, Empty, Stat, StatGroup } from '../components/ui';
import { CARDIO, EXERCISES, dayForSession } from '../data/program';
import { sessionPRs } from '../logic/motivation';
import { volume } from '../logic/progression';
import { sessionMinutes } from '../logic/session';
import { useStore } from '../logic/store';
import { fmtShort } from '../logic/dates';
import { navigate } from '../lib/router';
import { fmtVolume } from '../lib/format';
import { ExecNum } from '../components/ExecNum';

export default function History() {
  const sessions = useStore((s) => s.sessions);
  const [open, setOpen] = useState<string | null>(null);
  const list = useMemo(() => [...sessions].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.startedAt - a.startedAt)), [sessions]);
  const totalSets = sessions.reduce((a, s) => a + s.exercises.reduce((b, e) => b + e.sets.filter((x) => x.done).length, 0), 0);
  const totalVol = sessions.reduce((a, s) => a + s.exercises.reduce((b, e) => b + volume(e), 0), 0);
  return (
    <div>
      <PageHeader title="History" />
      <div className="gutter mx-auto max-w-5xl space-y-6">
        {list.length > 0 && (
          <section aria-label="All time">
            <StatGroup className="arrive grid grid-cols-3 gap-3">
              {([['Sessions', sessions.length, 0, ''], ['Sets', totalSets >= 1000 ? totalSets / 1000 : totalSets, totalSets >= 1000 ? 1 : 0, totalSets >= 1000 ? 'k' : ''], ['Lb lifted', totalVol >= 1e6 ? totalVol / 1e6 : totalVol >= 1000 ? totalVol / 1000 : totalVol, totalVol >= 1000 ? 1 : 0, totalVol >= 1e6 ? 'M' : totalVol >= 1000 ? 'k' : '']] as const).map(([k, v, d, suf]) => (
                <Stat key={k} className="plate p-4" label={k} sizer={`${v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })}${suf}`}
                  value={<ExecNum value={v} decimals={d} suffix={suf} />} />
              ))}
            </StatGroup>
          </section>
        )}
        {list.length === 0 && (
          <Empty icon="history" title="Nothing logged yet" body="Finish a session and every set lands here, with your new bests marked."
            action={<Button variant="primary" onClick={() => navigate('/')}>Go to Today</Button>} />
        )}
        {list.length > 0 && (
          <div>
            <h2 className="t-heading">Workouts</h2>
            <ol className="plate mt-3 overflow-hidden px-4">
              {list.map((s) => {
                const plan = dayForSession(s);
                const sets = s.exercises.reduce((a, e) => a + e.sets.filter((x) => x.done).length, 0);
                const vol = s.exercises.reduce((a, e) => a + volume(e), 0);
                const mins = s.finishedAt ? sessionMinutes(s) ?? 0 : 0;
                const prs = sessionPRs(sessions, s);
                const isOpen = open === s.id;
                return (
                  <li key={s.id} className="border-t border-line first:border-0">
                    <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : s.id)} className="press-row flex min-h-[72px] w-full items-center gap-3.5 py-3 text-left">
                      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-s bg-iron text-concrete shadow-lit"><Icon name={sets ? 'dumbbell' : 'walk'} size={20} weight="fill" /></span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-2"><span className="truncate text-[16px] font-semibold tracking-[-0.012em]">{plan.title}</span><span className="t-data-s shrink-0 text-dim">{fmtShort(s.date)}</span></span>
                        <span className="t-body-2 mt-0.5 block text-dim">{sets ? `${sets} sets · ${fmtVolume(vol)} lb` : 'Cardio'}{mins ? <span className="whitespace-nowrap">{` · ${mins} min`}</span> : ''}</span>
                      </span>
                      {prs.length > 0 && <span className="dymo amber shrink-0"><Icon name="trophy" size={12} weight="fill" />{prs.length}</span>}
                      <Icon name="chevD" size={15} weight="bold" className={`shrink-0 text-dim transition-transform duration-base ease-weight ${isOpen ? 'rotate-180' : ''}`} />
                    </button>
                    <AnimatePresence initial={false}>
                      {isOpen && (
                        <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                          <ul className="space-y-3 pb-5 pl-[58px] text-[14px]">
                            {s.exercises.filter((e) => e.sets.some((x) => x.done)).map((e, idx) => (
                              <li key={e.exerciseId} className="arrive" style={{ ['--i' as string]: idx }}>
                                <span className="font-semibold">{EXERCISES[e.exerciseId].short}</span>{prs.some((p) => p.exerciseId === e.exerciseId) && <span className="ml-2 text-[13px] font-medium text-amber-core">New best</span>}
                                <span className="t-data mt-1 block text-dim">{e.sets.filter((x) => x.done).map((x) => `${x.drop ? 'd ' : ''}${x.weight ? `${x.weight}×` : ''}${x.reps}`).join('  ·  ')}</span>
                              </li>
                            ))}
                            {s.cardioDone.map((c) => <li key={c} className="font-medium">{CARDIO[c]?.name ?? (c === 'inclineWalk' ? 'Incline walk' : 'Cardio')}</li>)}
                            <li><button type="button" className="press h-11 text-[14px] font-medium text-bone underline decoration-bone/40 decoration-1 underline-offset-4" onClick={() => navigate(`/summary/${encodeURIComponent(s.id)}`)}>Open summary</button></li>
                          </ul>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </li>
                );
              })}
            </ol>
          </div>
        )}
      </div>
    </div>
  );
}
