import { EXERCISES } from '../data/program';
import type { DayPlan } from '../data/types';
import { estimateDay } from '../logic/estimate';
import { weekDates } from '../logic/schedule';
import { STAGE_LABEL, tempoForStage } from '../logic/progression';
import { blocksFor, recommendationFor, sessionMinutes, startSession } from '../logic/session';
import { useStore } from '../logic/store';
import { navigate } from '../lib/router';
import { play } from '../lib/sfx';
import { AnimatePresence, motion } from 'framer-motion';
import { useState } from 'react';
import { Icon } from './Icon';
import { Thumb } from './Thumb';
import { Button, Card, Label } from './ui';

const repStr = (r: [number, number]) => (r[0] === r[1] ? `${r[0]}` : `${r[0]}–${r[1]}`);

/** Start (or resume) the day's session; strength and conditioning days both run in workout mode. */
/** `hero`: the big warm-white button that sits in Today's sky. */
export function StartButton({ plan, date, hero = false }: { plan: DayPlan; date: string; hero?: boolean }) {
  const active = useStore((s) => s.active);
  // flexible weeks: a session counts as done if you did it on any day of this program week
  const week = weekDates(date);
  const finished = useStore((s) => s.sessions.find((x) => week.includes(x.date) && x.dayKey === plan.key && (x.exercises.some((e) => e.sets.some((y) => y.done)) || x.cardioDone.length)));
  const est = estimateDay(plan);
  // rest days only start when they hold a walk
  if (plan.kind === 'rest' && !plan.cardio.length) return null;
  if (finished) {
    return (
      <Card className="flex items-center gap-4 p-5">
        <span className="grid h-12 w-12 place-items-center rounded-full bg-accent text-void"><Icon name="check" weight="bold" /></span>
        <div className="flex-1">
          <p className="font-semibold">{plan.title} done</p>
          <p className="text-sm text-smoke">{sessionMinutes(finished) != null ? `${sessionMinutes(finished)} min · ` : ''}{finished.exercises.reduce((a, e) => a + e.sets.filter((s) => s.done).length, 0)} sets logged</p>
        </div>
        <Button variant="ghost" onClick={() => navigate(`/summary/${encodeURIComponent(finished.id)}`)}>Summary</Button>
      </Card>
    );
  }
  const begin = () => {
    if (!active) { startSession(plan.key, date); play('start'); }
    play('whoosh');
    navigate('/workout');
  };
  const n = plan.slots.length;
  const label = active ? 'Back to your session' : plan.kind === 'rest' ? 'Start the incline walk' : 'Start workout';
  const meta = `${n ? `${n} exercises, ` : ''}about ${est.totalMin} min`;
  if (hero) {
    return (
      <button type="button" onClick={begin} className="press group flex h-[72px] w-full items-center justify-between rounded-full bg-chalk pl-7 pr-2.5 text-left text-void shadow-[0_24px_50px_-24px_rgba(6,8,24,0.9)]">
        <span>
          <span className="block text-[18px] font-bold tracking-[-0.01em]">{label}</span>
          <span className="mt-0.5 block text-[13.5px] font-medium text-void/65">{meta}</span>
        </span>
        <span className="grid h-[54px] w-[54px] place-items-center rounded-full text-void transition-transform duration-300 group-hover:scale-105" style={{ background: 'linear-gradient(135deg, var(--sky-b), var(--sky-a))' }}><Icon name="play" size={20} weight="fill" /></span>
      </button>
    );
  }
  return (
    <button type="button" onClick={begin} className="lamp-btn group flex h-[64px] w-full items-center justify-between rounded-[20px] pl-5 pr-3 text-left">
      <span>
        <span className="block text-[17px] font-semibold tracking-[-0.01em]">{active ? label : plan.kind === 'rest' ? label : `Start ${plan.title}`}</span>
        <span className="mt-0.5 block text-[13px] font-medium opacity-75">{meta}</span>
      </span>
      <span className="grid h-11 w-11 place-items-center rounded-full bg-void/90 text-accent"><Icon name="play" size={16} weight="fill" /></span>
    </button>
  );
}

/** `foldable`: only the header shows until you open it (Today). */
export function SessionList({ plan, foldable = false }: { plan: DayPlan; foldable?: boolean }) {
  const [open, setOpen] = useState(!foldable);
  const blocks = blocksFor(plan);
  let station = 0;
  const est = estimateDay(plan);
  if (!plan.slots.length && !plan.cardio.length) return null;
  return (
    <Card className="p-3 sm:p-4">
      <div className="relative flex items-center justify-between gap-3 px-3 pb-2 pt-2">
        {foldable && <button type="button" className="absolute inset-0 z-[1] rounded-[16px]" aria-expanded={open} aria-label={open ? 'Hide exercises' : 'Show exercises'} onClick={() => setOpen((v) => !v)} />}
        <div>
          <h2 className="text-[20px] font-bold tracking-[-0.02em]">{foldable ? 'Exercises' : 'Workout'}</h2>
          <p className="mt-0.5 text-[14px] text-ash">{plan.slots.length ? `${est.liftMin} min lifting at a 3 s lowering, then ${est.cardioMin} min walking` : plan.cardio[0]?.details[0]}</p>
        </div>
        {foldable && <motion.span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-iron text-ash" animate={{ rotate: open ? 90 : 0 }} transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}><Icon name="chevR" size={15} weight="bold" /></motion.span>}
      </div>
      <AnimatePresence initial={false}>
      {open && (
      <motion.ol key="list" className="overflow-hidden" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}>
        {blocks.map((b, bi) => {
          if (b.kind === 'cardio') {
            return (
              <li key={bi} className="flex items-center gap-4 rounded-[14px] p-2.5">
                <Thumb cardio={b.cardio.demo} />
                <div className="min-w-0 flex-1">
                  <p className="text-[17px] font-semibold leading-snug tracking-[-0.015em]">{b.cardio.name}</p>
                  <p className="text-sm text-smoke">{b.cardio.range ? `${b.cardio.range[0]}–${b.cardio.range[1]}` : b.cardio.minutes} min · {b.cardio.details[0]}</p>
                </div>
              </li>
            );
          }
          return (
            <li key={bi} className={b.kind === 'superset' ? 'my-1.5 rounded-[16px] bg-iron/60 py-1' : ''}>
              {b.kind === 'superset' && <p className="label px-3 pb-0.5 pt-1.5 text-accent">Superset {b.group} · back to back</p>}
              {b.slots.map((s, si) => {
                const ex = EXERCISES[s.exerciseId];
                const rec = recommendationFor(s);
                const t = tempoForStage(s.tempo, rec.stage);
                return (
                  <a key={s.exerciseId} href={`#/exercise/${s.exerciseId}`} onClick={(e) => { e.preventDefault(); navigate(`/exercise/${s.exerciseId}`); }}
                    className="press-row group flex items-center gap-3.5 rounded-[14px] p-2.5 hover:bg-white/[0.03]">
                    <Thumb n={++station} />
                    <div className="min-w-0 flex-1">
                      <p className="text-[17px] font-semibold leading-snug tracking-[-0.015em]">{b.kind === 'superset' && <span className="mr-1.5 text-[13px] font-bold text-accent">{b.group}{si + 1}</span>}{ex.name}</p>
                      <p className="mt-0.5 text-[14px] text-smoke">
                        {rec.sets} × {repStr(s.reps)}{ex.perSide ? ' each side' : ''} · {ex.load === 'bodyweight' ? 'bodyweight' : `${rec.weight} lb`}
                        {t.down !== 3 ? ` · ${t.down} s down` : ''}{t.bottom ? ` · ${t.bottom} s pause` : ''}{s.dropSetOnLast ? ' · drop set' : ''}
                      </p>
                      {rec.stage !== 'load' && <p className="mt-0.5 text-xs font-semibold text-accent">{STAGE_LABEL[rec.stage]}</p>}
                    </div>
                    <Icon name="chevR" size={15} weight="bold" className="text-steel" />
                  </a>
                );
              })}
            </li>
          );
        })}
      </motion.ol>
      )}
      </AnimatePresence>
    </Card>
  );
}

export function DayExtras({ plan }: { plan: DayPlan }) {
  return (
    <>
      {plan.sauna && (
        <Card className="flex items-center gap-4 p-5">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-[14px] bg-caution/15 text-caution"><Icon name="heat" weight="fill" /></span>
          <div>
            <p className="font-semibold">Sauna · {plan.sauna} min</p>
            <p className="text-sm text-smoke">500 ml of water before and after. Step out if you feel light-headed.</p>
          </div>
        </Card>
      )}
      {plan.kind === 'rest' && (
        <Card className="p-6">
          <Label>Recovery day</Label>
          <p className="mt-2 text-ash">{plan.cardio.length ? `No lifting today. ${plan.subtitle}: 20 minutes at 15% and 3.0 mph.` : 'No training today.'} Hit protein and sleep 7 to 9 hours; this is when the week's work turns into muscle.</p>
        </Card>
      )}
    </>
  );
}
