import { motion, useReducedMotion } from 'framer-motion';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CountUp } from '../components/CountUp';
import { Icon } from '../components/Icon';
import { WeekCard } from '../components/Motivation';
import { Button, Card, Label, Stat, StatGroup } from '../components/ui';
import { EXERCISES, dayForSession } from '../data/program';
import { fmtLong } from '../logic/dates';
import { dayNumber, sessionPRs, streak } from '../logic/motivation';
import { volume } from '../logic/progression';
import { recommendationFor, sessionMinutes } from '../logic/session';
import { useStore } from '../logic/store';
import { navigate } from '../lib/router';
import { drawSummaryCard, shareOrDownload } from '../lib/summaryCard';
import { spring, tween } from '../motion/tokens';
import { buzz, play } from '../lib/sfx';
import { vibeOf } from '../logic/storage';
import { narrate, vfx } from '../lib/vibe';

// the reveal: a red rule draws, the title sets, the four totals rise in turn and count; the rest follows
const CARDS_AT = 0.55;
const landAt = (i: number) => CARDS_AT + i * 0.1 + 0.2;
const REST_AT = CARDS_AT + 0.7;

export default function Summary({ id }: { id: string }) {
  const sessions = useStore((s) => s.sessions);
  const cold = useStore((s) => vibeOf(s.settings) === 'cold');
  const s = sessions.find((x) => x.id === id);
  const reduce = useReducedMotion();
  // one low hit as the title sets; the narrator closes the session (Cold Open), or the classic chime
  const once = useRef(false);
  useEffect(() => {
    if (once.current) return; once.current = true;
    const t = setTimeout(() => {
      if (cold) { void vfx('hit', { gain: 0.7 }); narrate('done', { gap: 0, when: 0.5 }); }
      else if (!reduce) { play('set-done'); buzz([20, 40, 30]); }
    }, 350);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [saving, setSaving] = useState<'' | 'busy' | 'shared' | 'downloaded'>('');
  const data = useMemo(() => {
    if (!s) return null;
    const plan = dayForSession(s);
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
        <div><Label>Not found</Label><p className="t-display-2 mt-3">No such session</p><Button className="mt-6" onClick={() => navigate('/history')}>History</Button></div>
      </div>
    );
  }
  const { plan, sets, vol, mins, prs, st, next } = data;
  const save = async () => {
    setSaving('busy');
    const blob = await drawSummaryCard({
      title: plan.title, date: fmtLong(s.date), dayLine: dayNumber(s.date) ? `Day ${dayNumber(s.date)} of 365` : 'Practice session',
      stats: [
        { label: 'Volume', value: vol >= 1000 ? (vol / 1000).toFixed(1) : String(vol), unit: vol >= 1000 ? 'k lb' : 'lb' },
        { label: 'Time', value: mins == null ? '–' : String(mins), unit: mins == null ? '' : 'min' },
        { label: 'Sets', value: String(sets) },
        { label: 'New bests', value: String(prs.length) },
      ],
      prs: prs.map((p) => `${EXERCISES[p.exerciseId].short} ${p.set.weight ? `${p.set.weight} lb × ` : ''}${p.set.reps}`),
      streak: st.current,
    });
    setSaving(await shareOrDownload(blob, `tempo-${s.date}-${plan.key}.png`));
  };
  return (
    <div className="gutter mx-auto min-h-screen max-w-3xl pb-[calc(40px+var(--safe-b))] pt-[calc(20px+var(--safe-t))]">
      <div className="flex h-12 items-center justify-between">
        <p className="t-label">{fmtLong(s.date)}</p>
        <button type="button" onClick={() => navigate('/')} className="press -mr-2 grid h-11 w-11 place-items-center rounded-full text-concrete" aria-label="Close"><span className="grid h-8 w-8 place-items-center rounded-full bg-iron shadow-lit"><Icon name="close" size={15} weight="bold" /></span></button>
      </div>
      <div className="mt-6 flex items-center gap-4">
        <motion.span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-iron text-bone shadow-lit" initial={reduce ? false : { scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={reduce ? { duration: 0 } : spring.stamp}>
          <Icon name="check" size={26} weight="bold" />
        </motion.span>
        <div className="min-w-0">
          <p className="t-label text-amber-core">Workout complete</p>
          <h1 className="t-display-2 title-in mt-0.5"><span>{plan.title}</span></h1>
          <p className="t-label mt-1 text-dim">{dayNumber(s.date) ? `Day ${dayNumber(s.date)} of 365` : 'Practice session'}</p>
        </div>
      </div>
      <StatGroup className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { l: 'Volume', v: <><CountUp to={vol >= 1000 ? vol / 1000 : vol} decimals={vol >= 1000 ? 1 : 0} delay={landAt(0)} />{vol >= 1000 ? 'k' : ''}</>, u: 'lb', z: vol >= 1000 ? `${(vol / 1000).toFixed(1)}k` : String(vol) },
          { l: 'Time', v: mins == null ? '–' : <CountUp to={mins} delay={landAt(1)} />, u: mins == null ? undefined : 'min', z: String(mins ?? '–') },
          { l: 'Sets', v: <CountUp to={sets} delay={landAt(2)} />, z: String(sets) },
          { l: 'New bests', v: <CountUp to={prs.length} delay={landAt(3)} />, z: String(prs.length) },
        ].map((x, i) => (
          <motion.div key={x.l} className="plate p-4"
            initial={reduce ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={reduce ? { duration: 0 } : tween('slow', 'weight', CARDS_AT + i * 0.1)}>
            <Stat label={x.l} value={x.v} unit={x.u} sizer={x.z} />
          </motion.div>
        ))}
      </StatGroup>
      <motion.div initial={reduce ? false : { opacity: 0, y: 28 }} animate={{ opacity: 1, y: 0 }} transition={tween('slow', 'weight', reduce ? 0 : REST_AT)}>
      {prs.length > 0 && (
        <Card className="mt-4 p-5">
          <p className="t-heading flex items-center gap-2"><Icon name="trophy" size={18} weight="fill" className="text-amber-core" />New bests</p>
          <ul className="mt-3 space-y-3">
            {prs.map((p) => (
              <li key={p.exerciseId} className="flex items-center justify-between gap-3">
                <span className="text-[16px] font-semibold leading-tight">{EXERCISES[p.exerciseId].name}</span>
                <span className="shrink-0 text-right"><span className="t-numeral-3 text-amber-core">{p.set.weight ? `${p.set.weight} × ` : ''}{p.set.reps}</span><span className="t-data-s mt-1 block text-dim">was {p.previous.weight ? `${p.previous.weight} × ` : ''}{p.previous.reps}</span></span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <div className="mt-4"><WeekCard date={s.date} streak /></div>
      {next.length > 0 && (
        <Card className="mt-4 p-5">
          <p className="t-heading">Next time</p>
          <ul className="mt-2 divide-y divide-line">
            {next.map((n) => (
              <li key={n.id} className="flex items-center justify-between gap-3 py-3">
                <span className="font-medium">{n.name}</span>
                <span className={`text-right ${n.rec.kind === 'hold' ? 'text-concrete' : 'font-semibold text-bone'}`}>{n.rec.headline}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <Button variant="primary" size="lg" icon="share" onClick={save} disabled={saving === 'busy'}>{saving === 'busy' ? 'Drawing card…' : 'Save summary card'}</Button>
        <Button variant="secondary" size="lg" onClick={() => navigate('/')}>Done</Button>
      </div>
      </motion.div>
      {(saving === 'shared' || saving === 'downloaded') && <p className="t-body-2 mt-3 text-center text-concrete" role="status">{saving === 'shared' ? 'Card shared.' : 'Card saved to your downloads.'}</p>}
      <p className="t-body-2 mt-3 text-center text-dim">{st.current > 0 ? `${st.current}-day streak.` : ''} {plan.cardio.length && !s.cardioDone.length ? `Still to do: ${plan.cardio[0].name.toLowerCase()}.` : ''}</p>
    </div>
  );
}
