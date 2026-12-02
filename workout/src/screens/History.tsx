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
import { execLevel } from '../logic/storage';
import { Splatter } from '../components/Blood';

export default function History() {
  const sessions = useStore((s) => s.sessions);
  const exec = useStore((s) => execLevel(s.settings));
  const [open, setOpen] = useState<string | null>(null);
  const list = useMemo(() => [...sessions].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.startedAt - a.startedAt)), [sessions]);
  const totalSets = sessions.reduce((a, s) => a + s.exercises.reduce((b, e) => b + e.sets.filter((x) => x.done).length, 0), 0);
  const totalVol = sessions.reduce((a, s) => a + s.exercises.reduce((b, e) => b + volume(e), 0), 0);
  return (
    <div>
      <PageHeader eyebrow={exec === 'off' ? `${sessions.length} sessions · ${totalSets} sets · ${fmtVolume(totalVol)} lb lifted` : undefined} title="History" />
      <div className="gutter mx-auto max-w-5xl space-y-3">
        {exec !== 'off' && list.length > 0 && (
          // the record, on card stock: three figures, counted up slowly
          <section className="spot exec-in" aria-label="Record of work">
            <div className="lit biz-card p-5">
              <Splatter seed={41} size={84} className="absolute -right-6 -top-7 rotate-[200deg]" />
              <p className="label">Record of work</p>
              <div className="mt-3 grid grid-cols-3">
                {([['Sessions', sessions.length, 0, ''], ['Sets', totalSets, 0, ''], ['Lifted', totalVol >= 1e6 ? totalVol / 1e6 : totalVol >= 1000 ? totalVol / 1000 : totalVol, totalVol >= 1000 ? 1 : 0, totalVol >= 1e6 ? 'M' : totalVol >= 1000 ? 'k' : '']] as const).map(([k, v, d, suf], i) => (
                  <div key={k} className={`min-w-0 ${i ? 'border-l border-current/[0.14] pl-3' : ''}`}>
                    <ExecNum className="block truncate text-[clamp(24px,8vw,34px)] leading-none" value={v} decimals={d} suffix={suf} />
                    <p className="mt-1.5 text-[12px] font-semibold uppercase tracking-[0.14em] text-ash">{k}{k === 'Lifted' ? ' · lb' : ''}</p>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}
        {list.length === 0 && (
          <Empty icon="history" title="Nothing logged yet" body="Finish a session and every set lands here, with your new bests marked."
            action={<Button variant="primary" onClick={() => navigate('/')}>Go to Today</Button>} />
        )}
        {list.length > 0 && (
          <div className="print ledger relative overflow-hidden pb-4 pl-12 pr-4 pt-5">
            <p className="typed text-[13px] uppercase tracking-[0.14em] text-ink-faded">Training log · N/G12 Iron Room · 1974</p>
            <ol className="mt-3">
              {list.map((s) => {
                const plan = dayForSession(s);
                const sets = s.exercises.reduce((a, e) => a + e.sets.filter((x) => x.done).length, 0);
                const vol = s.exercises.reduce((a, e) => a + volume(e), 0);
                const mins = s.finishedAt ? sessionMinutes(s) ?? 0 : 0;
                const prs = sessionPRs(sessions, s);
                const isOpen = open === s.id;
                return (
                  <li key={s.id} className="ledger-row">
                    <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : s.id)} className="press-row typed flex min-h-[56px] w-full items-baseline gap-3 py-2 text-left text-ink">
                      <span className="ledger-date w-[52px] shrink-0 text-[13px] text-ink-faded">{s.date.slice(5).replace('-', '/')}</span>
                      <span className="min-w-0 flex-1">
                        <span className="text-[17px] uppercase tracking-wide">{plan.title}</span>
                        <span className="block text-[13px] text-ink-faded">{sets ? `${sets} sets · ${fmtVolume(vol)} lb` : 'cardio'}{mins ? <span className="whitespace-nowrap">{` · ${mins}′`}</span> : ''}</span>
                      </span>
                      {prs.length > 0 && <span className="stamp shrink-0 self-center text-[15px]" style={{ color: 'var(--stamp)', rotate: '-6deg', borderWidth: 2 }}>PR{prs.length > 1 ? ` ×${prs.length}` : ''}</span>}
                      <Icon name="chevD" size={18} className={`shrink-0 self-center text-ink-faded transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                    </button>
                    <AnimatePresence initial={false}>
                      {isOpen && (
                        <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                          <ul className="typed space-y-2 pb-3 text-[14px] text-ink">
                            {s.exercises.filter((e) => e.sets.some((x) => x.done)).map((e, idx) => (
                              <li key={e.exerciseId} className="type-in" style={{ animationDelay: `${0.08 + idx * 0.07}s` }}>
                                <span className="uppercase">{EXERCISES[e.exerciseId].short}</span>{prs.some((p) => p.exerciseId === e.exerciseId) && <span className="ml-2 text-stamp">★ best</span>}
                                <span className="block tnum text-ink-faded">{e.sets.filter((x) => x.done).map((x) => `${x.drop ? 'd ' : ''}${x.weight ? `${x.weight}×` : ''}${x.reps}`).join('  ·  ')}</span>
                              </li>
                            ))}
                            {s.cardioDone.map((c) => <li key={c} className="uppercase">✓ {CARDIO[c]?.name ?? (c === 'inclineWalk' ? 'Incline walk' : 'Cardio')}</li>)}
                            <li><button type="button" className="h-11 text-[14px] underline underline-offset-4" onClick={() => navigate(`/summary/${encodeURIComponent(s.id)}`)}>Open summary →</button></li>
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
