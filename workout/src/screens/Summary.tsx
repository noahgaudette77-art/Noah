import { motion, useReducedMotion } from 'framer-motion';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CountUp } from '../components/CountUp';
import { Icon } from '../components/Icon';
import { WeekCard } from '../components/Motivation';
import { STAMP_IMPACT, Stamp } from '../components/iron';
import { Button, Card, Label } from '../components/ui';
import { EXERCISES, dayForSession } from '../data/program';
import { fmtLong } from '../logic/dates';
import { dayNumber, sessionPRs, streak } from '../logic/motivation';
import { volume } from '../logic/progression';
import { recommendationFor, sessionMinutes } from '../logic/session';
import { useStore } from '../logic/store';
import { execLevel } from '../logic/storage';
import { navigate } from '../lib/router';
import { drawSummaryCard, shareOrDownload } from '../lib/summaryCard';
import { dur, ease, tween } from '../lib/motion';
import { shake } from '../lib/fx';
import { buzz, play } from '../lib/sfx';
import { Splatter } from '../components/Blood';
import { vibeOf } from '../logic/storage';
import { narrate, vfx } from '../lib/vibe';
import { BladeHero, SliceReveal } from '../coldopen/Hero';

// the reveal: title (0.08 s), the four totals drop in turn, then the COMPLETE stamp lands with a jolt
const CARDS_AT = 0.24;
const landAt = (i: number) => CARDS_AT + i * 0.09 + 0.28;
const STAMP_AT = CARDS_AT + 3 * 0.09 + 0.5;

export default function Summary({ id }: { id: string }) {
  const sessions = useStore((s) => s.sessions);
  const exec = useStore((s) => execLevel(s.settings));
  const cold = useStore((s) => vibeOf(s.settings) === 'cold');
  const s = sessions.find((x) => x.id === id);
  const reduce = useReducedMotion();
  const stampEl = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (reduce || cold) return;
    const t = setTimeout(() => {
      play('set-done'); buzz([20, 40, 30]); shake(3, 300);
    }, (STAMP_AT + STAMP_IMPACT) * 1000);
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
        <div><Label>Not found</Label><p className="display mt-3 text-[48px]">No such session</p><Button className="mt-6" onClick={() => navigate('/history')}>History</Button></div>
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
    <div className="gutter mx-auto min-h-screen max-w-3xl pb-[calc(40px+var(--safe-b))] pt-[calc(24px+var(--safe-t))]">
      <div className="flex items-center justify-between">
        <Label>{dayNumber(s.date) ? `Day ${dayNumber(s.date)} of 365` : 'Practice session'} · {fmtLong(s.date)}</Label>
        <button type="button" onClick={() => navigate('/')} className="grid h-11 w-11 place-items-center rounded-full text-ash hover:bg-white/5" aria-label="Close"><Icon name="close" /></button>
      </div>
      {cold && <SliceReveal delay={0.3} onCut={() => { void vfx('hit', { gain: 0.8 }); void vfx('slash', { gain: 0.7 }); narrate('done', { gap: 0, when: 0.9 }); }} />}
      {cold && <BladeHero after={1500} className="mx-auto -mb-2 mt-1 block h-[150px] w-full max-w-sm" />}
      <motion.div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2" initial={reduce ? false : { opacity: 0, y: -30 }} animate={reduce ? { opacity: 1, y: 0 } : { opacity: [0, 1, 1, 1], y: [-30, 0, -3, 0] }}
        transition={reduce ? { duration: 0 } : { duration: 0.56, times: [0, 0.5, 0.75, 1], ease: [ease.accel, ease.decel, ease.standard], delay: 0.08 }}>
        <div className="min-w-0">
          <p className="label">Session complete</p>
          <h1 className="display mt-1 text-[64px] sm:text-[88px]">{plan.title}</h1>
          {(exec !== 'off' || cold) && <p className="serif verdict exec-in mt-2 text-[22px] text-chalk">Standards met.</p>}
        </div>
        {!cold && <div ref={stampEl} className="ml-auto shrink-0" aria-hidden="true"><Stamp land delay={reduce ? 0 : STAMP_AT} size={46} angle={-8} color="var(--exec-stamp, var(--amber))">Complete</Stamp></div>}
      </motion.div>
      <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { l: 'Volume', v: <><CountUp to={vol >= 1000 ? vol / 1000 : vol} decimals={vol >= 1000 ? 1 : 0} delay={landAt(0)} />{vol >= 1000 ? 'k' : ''}</>, u: 'lb' },
          { l: 'Time', v: mins == null ? '–' : <CountUp to={mins} delay={landAt(1)} />, u: mins == null ? undefined : 'min' },
          { l: 'Sets', v: <CountUp to={sets} delay={landAt(2)} /> },
          { l: 'New bests', v: <CountUp to={prs.length} delay={landAt(3)} /> },
        ].map((x, i) => (
          // each total drops onto the table in turn and starts counting the moment it lands
          <motion.div key={x.l} initial={reduce ? false : { opacity: 0, y: -40, rotate: i % 2 ? 1.6 : -1.6 }}
            animate={reduce ? { opacity: 1 } : { opacity: [0, 1, 1, 1], y: [-40, 0, -2, 0], rotate: [i % 2 ? 1.6 : -1.6, 0, 0, 0] }}
            transition={reduce ? { duration: 0 } : { duration: 0.5, times: [0, 0.56, 0.78, 1], ease: [ease.accel, ease.decel, ease.standard], delay: CARDS_AT + i * 0.09 }}>
            <Card className="h-full p-5"><Label>{x.l}</Label><p className="mt-2 flex items-baseline gap-1"><span className="display serif-num text-[64px] leading-none">{x.v}</span>{x.u && <span className="text-ash">{x.u}</span>}</p></Card>
          </motion.div>
        ))}
      </div>
      <motion.div initial={reduce ? false : { opacity: 0, y: 28 }} animate={{ opacity: 1, y: 0 }} transition={tween(dur.l, 'decel', reduce ? 0 : STAMP_AT + 0.25)}>
      {prs.length > 0 && (
        <Card className="biz-card exec-in mt-5 p-6">
          <Splatter seed={5} size={110} className="absolute -right-5 -top-7" />
          <Label>New bests</Label>
          <ul className="mt-3 space-y-3">
            {prs.map((p) => (
              <li key={p.exerciseId} className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-3"><Icon name="trophy" weight="fill" className="text-ember" />{EXERCISES[p.exerciseId].name}</span>
                <span className="text-right"><span className="display serif-num text-[28px]">{p.set.weight ? `${p.set.weight} × ` : ''}{p.set.reps}</span><span className="block text-xs text-smoke">was {p.previous.weight ? `${p.previous.weight} × ` : ''}{p.previous.reps}</span></span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <div className="mt-5"><WeekCard date={s.date} /></div>
      {next.length > 0 && (
        <Card className="mt-5 p-6">
          <Label>Next time</Label>
          <ul className="mt-3 divide-y divide-white/5">
            {next.map((n) => (
              <li key={n.id} className="flex items-center justify-between gap-3 py-3">
                <span className="font-semibold">{n.name}</span>
                <span className={n.rec.kind === 'hold' ? 'text-ash' : 'font-semibold text-chalk'}>{n.rec.headline}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <div className="mt-8 grid gap-3 sm:grid-cols-2">
        <Button variant="primary" size="lg" icon="share" onClick={save} disabled={saving === 'busy'}>{saving === 'busy' ? 'Drawing card…' : 'Save summary card'}</Button>
        <Button variant="secondary" size="lg" onClick={() => navigate('/')}>Done</Button>
      </div>
      </motion.div>
      {(saving === 'shared' || saving === 'downloaded') && <p className="mt-3 text-center text-sm text-ash" role="status">{saving === 'shared' ? 'Card shared.' : 'Card saved to your downloads.'}</p>}
      <p className="mt-3 text-center text-sm text-smoke">{st.current > 0 ? `${st.current}-day streak.` : ''} {plan.cardio.length && !s.cardioDone.length ? `Still to do: ${plan.cardio[0].name.toLowerCase()}.` : ''}</p>
    </div>
  );
}
