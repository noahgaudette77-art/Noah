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
import { tween } from '../motion/tokens';
import { sharedFrom } from '../motion/route';
import { useState } from 'react';
import { Icon } from './Icon';
import { Thumb } from './Thumb';
import { Button, Card, Label } from './ui';

const repStr = (r: [number, number]) => (r[0] === r[1] ? `${r[0]}` : `${r[0]}–${r[1]}`);

/** Start (or resume) the day's session; strength and conditioning days both run in workout mode. */
/** `hero`: Today's one action. The brightest thing in the room, and its halo breathes. */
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
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-iron text-bone shadow-lit"><Icon name="check" weight="bold" /></span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{plan.title} done</p>
          <p className="t-body-2 text-dim">{sessionMinutes(finished) != null ? `${sessionMinutes(finished)} min · ` : ''}{finished.exercises.reduce((a, e) => a + e.sets.filter((s) => s.done).length, 0)} sets logged</p>
        </div>
        <Button variant="quiet" size="sm" onClick={() => navigate(`/summary/${encodeURIComponent(finished.id)}`)}>Summary</Button>
      </Card>
    );
  }
  // the session starts inside the cut (router `before`): Today is captured as it was when tapped, and nothing flashes
  const begin = () => {
    if (!active) play('start');
    play('whoosh');
    navigate('/workout', active ? undefined : { before: () => startSession(plan.key, date) });
  };
  const n = plan.slots.length;
  const label = active ? 'Back to your session' : plan.kind === 'rest' ? 'Start the incline walk' : 'Start workout';
  const meta = `${n ? `${n} exercises, ` : ''}about ${est.totalMin} min`;
  // the one lit action: amber, ink type, 64 high under the thumb
  return (
    <button type="button" onClick={begin} {...sharedFrom('start', '/workout')} className={`lamp press flex h-16 w-full items-center justify-between pl-5 pr-3 text-left ${hero ? 'lamp-breathe' : ''}`}>
      <span className="min-w-0">
        <span className="block truncate text-[17px] font-semibold leading-tight tracking-[-0.012em]">{hero || active || plan.kind === 'rest' ? label : `Start ${plan.title}`}</span>
        <span className="mt-0.5 block text-[13px] font-medium leading-tight text-ink/70">{meta}</span>
      </span>
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-ink text-amber"><Icon name="play" size={16} weight="fill" /></span>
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
    <Card className="p-2.5">
      <div className="relative flex items-center justify-between gap-3 p-2.5">
        {foldable && <button type="button" className="absolute inset-0 z-[1] rounded-m" aria-expanded={open} aria-label={open ? 'Hide exercises' : 'Show exercises'} onClick={() => setOpen((v) => !v)} />}
        <div>
          <h2 className="t-heading">{foldable ? 'Exercises' : 'Workout'}</h2>
          <p className="t-body-2 mt-0.5 text-concrete">{plan.slots.length ? `${est.liftMin} min lifting at a 3 s lowering, then ${est.cardioMin} min walking` : plan.cardio[0]?.details[0]}</p>
        </div>
        {foldable && <motion.span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-iron text-concrete shadow-lit" animate={{ rotate: open ? 90 : 0 }} transition={tween('base', 'weight')}><Icon name="chevR" size={15} weight="bold" /></motion.span>}
      </div>
      <AnimatePresence initial={false}>
      {open && (
      <motion.ol key="list" className="overflow-hidden" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={tween('slow', 'weight')}>
        {blocks.map((b, bi) => {
          if (b.kind === 'cardio') {
            return (
              <li key={bi} className="flex items-center gap-3.5 rounded-s p-2.5">
                <Thumb cardio={b.cardio.demo} />
                <div className="min-w-0 flex-1">
                  <p className="text-[16px] font-semibold leading-snug tracking-[-0.012em]">{b.cardio.name}</p>
                  <p className="t-body-2 mt-0.5 text-dim">{b.cardio.range ? `${b.cardio.range[0]}–${b.cardio.range[1]}` : b.cardio.minutes} min · {b.cardio.details[0]}</p>
                </div>
              </li>
            );
          }
          return (
            <li key={bi} className={b.kind === 'superset' ? 'my-1.5 rounded-m py-1 shadow-[inset_0_0_0_1px_var(--line-2)]' : ''}>
              {b.kind === 'superset' && <p className="t-label px-3 pb-0.5 pt-1.5">Superset {b.group}, back to back</p>}
              {b.slots.map((s, si) => {
                const ex = EXERCISES[s.exerciseId];
                const rec = recommendationFor(s);
                const t = tempoForStage(s.tempo, rec.stage);
                return (
                  <a key={s.exerciseId} href={`#/exercise/${s.exerciseId}`} onClick={(e) => { e.preventDefault(); navigate(`/exercise/${s.exerciseId}`); }}
                    className="press-row flex items-center gap-3.5 rounded-s p-2.5">
                    <Thumb n={++station} />
                    <div className="min-w-0 flex-1">
                      <p className="text-[16px] font-semibold leading-snug tracking-[-0.012em]">{b.kind === 'superset' && <span className="t-data-s mr-2 text-concrete">{b.group}{si + 1}</span>}<span {...sharedFrom('title', `/exercise/${s.exerciseId}`)}>{ex.name}</span></p>
                      <p className="t-body-2 mt-0.5 text-dim">
                        {rec.sets} × {repStr(s.reps)}{ex.perSide ? ' each side' : ''} · {ex.load === 'bodyweight' ? 'bodyweight' : `${rec.weight} lb`}
                        {t.down !== 3 ? ` · ${t.down} s down` : ''}{t.bottom ? ` · ${t.bottom} s pause` : ''}{s.dropSetOnLast ? ' · drop set' : ''}
                      </p>
                      {rec.stage !== 'load' && <p className="mt-0.5 text-[13px] font-medium text-concrete">{STAGE_LABEL[rec.stage]}</p>}
                    </div>
                    <Icon name="chevR" size={15} weight="bold" className="shrink-0 text-dim" />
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
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-s bg-iron text-concrete shadow-lit"><Icon name="heat" weight="fill" /></span>
          <div>
            <p className="font-semibold">Sauna, {plan.sauna} min</p>
            <p className="t-body-2 text-dim">500 ml of water before and after. Step out if you feel light-headed.</p>
          </div>
        </Card>
      )}
      {plan.kind === 'rest' && (
        <Card className="p-5">
          <Label>Recovery day</Label>
          <p className="mt-2 text-concrete">{plan.cardio.length ? `No lifting today. ${plan.subtitle}: 20 minutes at 15% and 3.0 mph.` : 'No training today.'} Hit protein and sleep 7 to 9 hours; this is when the week's work turns into muscle.</p>
        </Card>
      )}
    </>
  );
}
