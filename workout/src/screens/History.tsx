import { AnimatePresence, motion } from 'framer-motion';
import { useMemo, useState } from 'react';
import { Icon } from '../components/Icon';
import { PageHeader } from '../components/Shell';
import { Button, Empty } from '../components/ui';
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
          <section className="exec-in grid grid-cols-3 gap-2.5" aria-label="All time">
            {([['Sessions', sessions.length, 0, ''], ['Sets', totalSets >= 1000 ? totalSets / 1000 : totalSets, totalSets >= 1000 ? 1 : 0, totalSets >= 1000 ? 'k' : ''], ['Lb lifted', totalVol >= 1e6 ? totalVol / 1e6 : totalVol >= 1000 ? totalVol / 1000 : totalVol, totalVol >= 1000 ? 1 : 0, totalVol >= 1e6 ? 'M' : totalVol >= 1000 ? 'k' : '']] as const).map(([k, v, d, suf], i) => (
              <div key={k} className="lit min-w-0 px-4 py-4">
                <p className="label">{k}</p>
                <ExecNum className={`mt-1 block truncate text-[clamp(24px,7.4vw,32px)] leading-none [font-stretch:100%] ${['text-move', 'text-accent', 'text-sky'][i]}`} value={v} decimals={d} suffix={suf} />
              </div>
            ))}
          </section>
        )}
        {list.length === 0 && (
          <Empty icon="history" title="Nothing logged yet" body="Finish a session and every set lands here, with your new bests marked."
            action={<Button variant="primary" onClick={() => navigate('/')}>Go to Today</Button>} />
        )}
        {list.length > 0 && (
          <div>
            <h2 className="px-1 text-[20px] font-bold tracking-[-0.02em]">Workouts</h2>
            <ol className="lit mt-2.5 overflow-hidden px-4">
              {list.map((s) => {
                const plan = dayForSession(s);
                const sets = s.exercises.reduce((a, e) => a + e.sets.filter((x) => x.done).length, 0);
                const vol = s.exercises.reduce((a, e) => a + volume(e), 0);
                const mins = s.finishedAt ? sessionMinutes(s) ?? 0 : 0;
                const prs = sessionPRs(sessions, s);
                const isOpen = open === s.id;
                return (
                  <li key={s.id} className="border-t border-white/[0.07] first:border-0">
                    <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : s.id)} className="press-row flex min-h-[68px] w-full items-center gap-3.5 py-3 text-left">
                      <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-full ${sets ? 'bg-move/15 text-move' : 'bg-accent/15 text-accent'}`}><Icon name={sets ? 'dumbbell' : 'walk'} size={21} weight="fill" /></span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-2"><span className="truncate text-[17px] font-semibold tracking-[-0.015em]">{plan.title}</span><span className="shrink-0 text-[13px] text-smoke">{fmtShort(s.date)}</span></span>
                        <span className="mt-0.5 block text-[14px] text-smoke">{sets ? `${sets} sets · ${fmtVolume(vol)} lb` : 'Cardio'}{mins ? <span className="whitespace-nowrap">{` · ${mins} min`}</span> : ''}</span>
                      </span>
                      {prs.length > 0 && <span className="dymo amber shrink-0"><Icon name="trophy" size={12} weight="fill" />{prs.length}</span>}
                      <Icon name="chevD" size={15} weight="bold" className={`shrink-0 text-steel transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                    </button>
                    <AnimatePresence initial={false}>
                      {isOpen && (
                        <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                          <ul className="space-y-3 pb-5 pl-[58px] text-[14px]">
                            {s.exercises.filter((e) => e.sets.some((x) => x.done)).map((e, idx) => (
                              <li key={e.exerciseId} className="type-in" style={{ animationDelay: `${0.08 + idx * 0.07}s` }}>
                                <span className="font-semibold">{EXERCISES[e.exerciseId].short}</span>{prs.some((p) => p.exerciseId === e.exerciseId) && <span className="ml-2 text-[12px] font-semibold text-accent">New best</span>}
                                <span className="tnum mt-0.5 block text-[13px] text-smoke">{e.sets.filter((x) => x.done).map((x) => `${x.drop ? 'd ' : ''}${x.weight ? `${x.weight}×` : ''}${x.reps}`).join('  ·  ')}</span>
                              </li>
                            ))}
                            {s.cardioDone.map((c) => <li key={c} className="font-medium">{CARDIO[c]?.name ?? (c === 'inclineWalk' ? 'Incline walk' : 'Cardio')}</li>)}
                            <li><button type="button" className="h-10 text-[15px] font-medium text-accent" onClick={() => navigate(`/summary/${encodeURIComponent(s.id)}`)}>Open summary</button></li>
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
