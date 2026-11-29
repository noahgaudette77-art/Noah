import { motion, useReducedMotion } from 'framer-motion';
import { useEffect, useMemo, useState } from 'react';
import { Icon } from '../components/Icon';
import { WeekCard } from '../components/Motivation';
import { Button, Card, Label, ListRow, toast } from '../components/ui';
import { fmtCompact, fmtInt, fmtSet } from '../lib/format';
import { EXERCISES, dayByKey } from '../data/program';
import { fmtLong } from '../logic/dates';
import { dayNumber, sessionPRs, streak } from '../logic/motivation';
import { volume } from '../logic/progression';
import { recommendationFor, sessionMinutes } from '../logic/session';
import { useStore } from '../logic/store';
import { navigate } from '../lib/router';
import { drawSummaryCard, shareOrDownload } from '../lib/summaryCard';
import { dur, tween } from '../lib/motion';
import { buzz, play } from '../lib/sfx';

export default function Summary({ id }: { id: string }) {
  const sessions = useStore((s) => s.sessions);
  const s = sessions.find((x) => x.id === id);
  const reduce = useReducedMotion();
  useEffect(() => { if (!reduce) { play('set-done'); buzz([20, 40, 30]); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [saving, setSaving] = useState<'' | 'busy' | 'shared' | 'downloaded'>('');
  const data = useMemo(() => {
    if (!s) return null;
    const plan = dayByKey(s.dayKey);
    const sets = s.exercises.reduce((a, e) => a + e.sets.filter((x) => x.done).length, 0);
    const vol = s.exercises.reduce((a, e) => a + volume(e), 0);
    const mins = sessionMinutes(s);
    const prs = sessionPRs(sessions, s);
    const st = streak(sessions, s.date);
    const next = plan.slots.filter((sl) => s.exercises.find((e) => e.exerciseId === sl.exerciseId)?.sets.some((x) => x.done))
      .map((sl) => ({ id: sl.exerciseId, name: EXERCISES[sl.exerciseId].short, rec: recommendationFor(sl) }));
    return { plan, sets, vol, mins, prs, st, next };
  }, [s, sessions]);

  if (!s || !data) {
    return (
      <div className="gutter mx-auto grid min-h-screen max-w-md place-items-center text-center">
        <div><Label>Not found</Label><p className="t-title mt-2">No such session</p><p className="mt-2 text-ash">It may have been erased or replaced by a backup.</p><Button className="mt-5" onClick={() => navigate('/history')}>Open History</Button></div>
      </div>
    );
  }
  const { plan, sets, vol, mins, prs, st, next } = data;
  const save = async () => {
    setSaving('busy');
    const blob = await drawSummaryCard({
      title: plan.title, date: fmtLong(s.date), dayLine: dayNumber(s.date) ? `Day ${dayNumber(s.date)} of 365` : 'Practice session',
      stats: [
        { label: 'Volume', value: fmtCompact(vol), unit: 'lb' },
        { label: 'Time', value: mins == null ? '–' : String(mins), unit: mins == null ? '' : 'min' },
        { label: 'Sets', value: String(sets) },
        { label: 'New bests', value: String(prs.length) },
      ],
      prs: prs.map((p) => `${EXERCISES[p.exerciseId].short} ${p.set.weight ? `${p.set.weight} lb × ` : ''}${p.set.reps}`),
      streak: st.current,
    });
    const r = await shareOrDownload(blob, `tempo-${s.date}-${plan.key}.png`);
    setSaving(r);
    toast(r === 'shared' ? 'Card shared.' : 'Card saved to your downloads.');
  };
  const stats = [
    { l: 'Volume', v: fmtCompact(vol), u: 'lb' },
    { l: 'Time', v: mins == null ? '–' : fmtInt(mins), u: mins == null ? undefined : 'min' },
    { l: 'Sets', v: fmtInt(sets) },
    { l: 'New bests', v: fmtInt(prs.length) },
  ];
  return (
    <div className="gutter mx-auto min-h-screen max-w-3xl pb-[calc(32px+var(--safe-b))] pt-[var(--safe-t)]">
      <div className="flex h-14 items-center justify-between">
        <p className="label !text-ash">{dayNumber(s.date) ? `Day ${dayNumber(s.date)} of 365` : 'Practice session'} · {fmtLong(s.date)}</p>
        <button type="button" onClick={() => navigate('/')} className="press -mr-2 grid h-11 w-11 place-items-center rounded-full text-ash" aria-label="Close"><Icon name="close" /></button>
      </div>
      <motion.div initial={reduce ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={tween(dur.m, 'decel')}>
        <p className="mt-4 text-ash">Session complete</p>
        <h1 className="t-hero retro mt-1">{plan.title}</h1>
        <div className="lit mt-6 grid grid-cols-2 sm:grid-cols-4">
          {stats.map((x, i) => (
            <div key={x.l} className={`p-4 ${i % 2 ? 'border-l border-white/5' : ''} ${i > 1 ? 'border-t border-white/5 sm:border-t-0' : ''} ${i === 2 ? 'sm:border-l' : ''}`}>
              <p className="label">{x.l}</p>
              <p className="mt-1.5 flex items-baseline gap-1"><span className="t-num">{x.v}</span>{x.u && <span className="t-caption text-ash">{x.u}</span>}</p>
            </div>
          ))}
        </div>
        {prs.length > 0 && (
          <Card className="mt-4 overflow-hidden">
            <Label as="h2" className="px-4 pt-4">New bests</Label>
            <ul className="rows mt-1">
              {prs.map((p) => (
                <li key={p.exerciseId}>
                  <ListRow leading={<Icon name="trophy" weight="fill" className="shrink-0 text-ember" />} title={EXERCISES[p.exerciseId].name}
                    detail={`Was ${fmtSet(p.previous.weight, p.previous.reps)}`} value={<span className="font-semibold text-chalk">{fmtSet(p.set.weight, p.set.reps)}</span>} />
                </li>
              ))}
            </ul>
          </Card>
        )}
        {next.length > 0 && (
          <Card className="mt-4 overflow-hidden">
            <Label as="h2" className="px-4 pt-4">Next time</Label>
            <ul className="rows mt-1">
              {next.map((n) => (
                <li key={n.id}><ListRow title={n.name} value={<span className={n.rec.kind === 'hold' ? 'text-ash' : 'font-semibold text-chalk'}>{n.rec.headline}</span>} /></li>
              ))}
            </ul>
          </Card>
        )}
        <div className="mt-4"><WeekCard date={s.date} /></div>
        {(plan.cardio.length > 0 && !s.cardioDone.length) && <p className="t-caption mt-3 px-1 text-ash">Still to do: {plan.cardio[0].name.toLowerCase()}.</p>}
        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          <Button variant="primary" size="lg" icon="share" onClick={save} loading={saving === 'busy'}>Save summary card</Button>
          <Button variant="secondary" size="lg" onClick={() => navigate('/')}>Done</Button>
        </div>
      </motion.div>
    </div>
  );
}
