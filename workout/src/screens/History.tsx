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
      <PageHeader eyebrow="The record" title="History" />
      <div className="gutter mx-auto max-w-5xl space-y-8">
        {list.length > 0 && (
          <section className="exec-in grid grid-cols-3 border-y border-white/[0.08]" aria-label="Record of work">
            {([['Sessions', sessions.length, 0, ''], ['Sets', totalSets, 0, ''], ['Lb lifted', totalVol >= 1e6 ? totalVol / 1e6 : totalVol >= 1000 ? totalVol / 1000 : totalVol, totalVol >= 1000 ? 1 : 0, totalVol >= 1e6 ? 'M' : totalVol >= 1000 ? 'k' : '']] as const).map(([k, v, d, suf], i) => (
              <div key={k} className={`min-w-0 py-5 ${i ? 'border-l border-white/[0.08] pl-4' : ''}`}>
                <ExecNum className="block truncate text-[clamp(28px,9vw,40px)] leading-none" value={v} decimals={d} suffix={suf} />
                <p className="label mt-2">{k}</p>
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
            <p className="label">Sessions</p>
            <ol className="mt-3 border-t border-white/[0.08]">
              {list.map((s) => {
                const plan = dayForSession(s);
                const sets = s.exercises.reduce((a, e) => a + e.sets.filter((x) => x.done).length, 0);
                const vol = s.exercises.reduce((a, e) => a + volume(e), 0);
                const mins = s.finishedAt ? sessionMinutes(s) ?? 0 : 0;
                const prs = sessionPRs(sessions, s);
                const isOpen = open === s.id;
                return (
                  <li key={s.id} className="ledger-row">
                    <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : s.id)} className="press-row flex min-h-[68px] w-full items-center gap-4 py-3 text-left">
                      <span className="mono w-[44px] shrink-0 text-[12px] text-smoke">{s.date.slice(5).replace('-', '.')}</span>
                      <span className="min-w-0 flex-1">
                        <span className="display block text-[22px] leading-tight">{plan.title}</span>
                        <span className="mt-0.5 block text-[13px] text-smoke">{sets ? `${sets} sets · ${fmtVolume(vol)} lb` : 'Cardio'}{mins ? <span className="whitespace-nowrap">{` · ${mins} min`}</span> : ''}</span>
                      </span>
                      {prs.length > 0 && <span className="dymo amber shrink-0">Best{prs.length > 1 ? ` ×${prs.length}` : ''}</span>}
                      <Icon name="chevD" size={16} weight="regular" className={`shrink-0 text-smoke transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                    </button>
                    <AnimatePresence initial={false}>
                      {isOpen && (
                        <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                          <ul className="space-y-3 pb-5 pl-[60px] text-[14px]">
                            {s.exercises.filter((e) => e.sets.some((x) => x.done)).map((e, idx) => (
                              <li key={e.exerciseId} className="type-in" style={{ animationDelay: `${0.08 + idx * 0.07}s` }}>
                                <span className="font-medium">{EXERCISES[e.exerciseId].short}</span>{prs.some((p) => p.exerciseId === e.exerciseId) && <span className="ml-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-red">New best</span>}
                                <span className="mono mt-0.5 block text-[12.5px] text-smoke">{e.sets.filter((x) => x.done).map((x) => `${x.drop ? 'd ' : ''}${x.weight ? `${x.weight}×` : ''}${x.reps}`).join('  ·  ')}</span>
                              </li>
                            ))}
                            {s.cardioDone.map((c) => <li key={c} className="font-medium">{CARDIO[c]?.name ?? (c === 'inclineWalk' ? 'Incline walk' : 'Cardio')}</li>)}
                            <li><button type="button" className="h-10 text-[13px] font-semibold text-ash underline decoration-red underline-offset-[6px] hover:text-chalk" onClick={() => navigate(`/summary/${encodeURIComponent(s.id)}`)}>Open summary</button></li>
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
