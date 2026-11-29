import { EXERCISES } from '../data/program';
import type { DayPlan } from '../data/types';
import { estimateDay } from '../logic/estimate';
import { STAGE_LABEL, tempoForStage } from '../logic/progression';
import { blocksFor, recommendationFor, sessionMinutes, startSession } from '../logic/session';
import { useStore } from '../logic/store';
import { navigate } from '../lib/router';
import { play } from '../lib/sfx';
import { Icon } from './Icon';
import { Thumb } from './Thumb';
import { Card, Label, ListRow } from './ui';
import { fmtCount, fmtMin } from '../lib/format';

const repStr = (r: [number, number]) => (r[0] === r[1] ? `${r[0]}` : `${r[0]}–${r[1]}`);

/** Start (or resume) the day's session: the screen's one primary action. Strength and conditioning both run in
 *  workout mode. Once done, it becomes a quiet row with the summary. */
export function StartButton({ plan, date }: { plan: DayPlan; date: string }) {
  const active = useStore((s) => s.active);
  const finished = useStore((s) => s.sessions.find((x) => x.date === date && x.dayKey === plan.key && (x.exercises.some((e) => e.sets.some((y) => y.done)) || x.cardioDone.length)));
  const est = estimateDay(plan);
  if (plan.kind === 'rest') return null;
  if (finished) {
    const sets = finished.exercises.reduce((a, e) => a + e.sets.filter((s) => s.done).length, 0);
    const mins = sessionMinutes(finished);
    return (
      <Card className="overflow-hidden">
        <ListRow href={`/summary/${encodeURIComponent(finished.id)}`} title={`${plan.title} done`}
          detail={[mins != null ? fmtMin(mins) : null, fmtCount(sets, 'set')].filter(Boolean).join(' · ')}
          leading={<span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-chalk text-void"><Icon name="check" /></span>}
          value="Summary" />
      </Card>
    );
  }
  const begin = () => {
    if (!active) { startSession(plan.key, date); play('start'); }
    play('whoosh');
    navigate('/workout');
  };
  const n = plan.slots.length;
  return (
    <button type="button" onClick={begin} className="lamp-btn flex min-h-16 w-full items-center justify-between gap-4 rounded-[var(--r-m)] px-5 py-3 text-left">
      <span className="min-w-0">
        <span className="block font-semibold">{active ? 'Resume your session' : `Start ${plan.title}`}</span>
        <span className="t-caption block opacity-75">{n ? `${fmtCount(n, 'exercise')} · ` : ''}about {fmtMin(est.totalMin)}</span>
      </span>
      <Icon name="play" size={22} weight="fill" className="shrink-0" />
    </button>
  );
}

export function SessionList({ plan }: { plan: DayPlan }) {
  const blocks = blocksFor(plan);
  let station = 0;
  const est = estimateDay(plan);
  if (!plan.slots.length && !plan.cardio.length) return null;
  return (
    <Card className="overflow-hidden">
      <div className="px-4 pb-1 pt-4">
        <Label as="h2">The session</Label>
        <p className="t-caption mt-1 text-ash">{plan.slots.length ? `${fmtMin(est.liftMin)} lifting with a 3 s lowering, then ${fmtMin(est.cardioMin)} walking` : plan.cardio[0]?.details[0]}</p>
      </div>
      <ol className="rows">
        {blocks.map((b, bi) => {
          if (b.kind === 'cardio') {
            return (
              <li key={bi}>
                <ListRow leading={<Thumb cardio={b.cardio.demo} />} title={b.cardio.name}
                  detail={`${b.cardio.range ? `${b.cardio.range[0]}–${b.cardio.range[1]}` : b.cardio.minutes} min · ${b.cardio.details[0]}`} />
              </li>
            );
          }
          return (
            <li key={bi} className={b.kind === 'superset' ? 'rows' : ''}>
              {b.kind === 'superset' && <p className="label px-4 pb-1 pt-3">Superset {b.group} · back to back</p>}
              {b.slots.map((s, si) => {
                const ex = EXERCISES[s.exerciseId];
                const rec = recommendationFor(s);
                const t = tempoForStage(s.tempo, rec.stage);
                return (
                  <ListRow key={s.exerciseId} href={`/exercise/${s.exerciseId}`} leading={<Thumb n={++station} />}
                    title={<>{b.kind === 'superset' && <span className="mr-1.5 text-ash">{b.group}{si + 1}</span>}{ex.name}</>}
                    detail={<>
                      {rec.sets} × {repStr(s.reps)}{ex.perSide ? ' each side' : ''} · {ex.load === 'bodyweight' ? 'bodyweight' : `${rec.weight} lb`}
                      {t.down !== 3 ? ` · ${t.down} s down` : ''}{t.bottom ? ` · ${t.bottom} s pause` : ''}{s.dropSetOnLast ? ' · drop set' : ''}
                      {rec.stage !== 'load' && <span className="block font-semibold text-ash">{STAGE_LABEL[rec.stage]}</span>}
                    </>} />
                );
              })}
            </li>
          );
        })}
      </ol>
      {plan.notes.length > 0 && (
        <ul className="space-y-2 bg-white/[0.025] px-4 py-3 t-caption text-ash">
          {plan.notes.map((n) => <li key={n} className="flex gap-2"><Icon name="info" size={16} className="mt-0.5 shrink-0 text-smoke" />{n}</li>)}
        </ul>
      )}
    </Card>
  );
}

export function DayExtras({ plan }: { plan: DayPlan }) {
  return (
    <>
      {plan.sauna && (
        <Card className="overflow-hidden">
          <ListRow leading={<span className="grid h-11 w-11 shrink-0 place-items-center rounded-[var(--r-s)] bg-white/[0.05] text-ash"><Icon name="heat" /></span>}
            title={`Sauna · ${fmtMin(plan.sauna)}`} detail="500 ml of water before and after. Step out if you feel light-headed." />
        </Card>
      )}
      {plan.kind === 'rest' && (
        <Card className="p-5">
          <Label as="h2">Recovery day</Label>
          <p className="mt-2 text-ash">No training. Hit protein, walk for steps, sleep 7 to 8 hours.</p>
        </Card>
      )}
      {/* notes for days without a session list sit on a surface too, never on the photo */}
      {plan.notes.length > 0 && !plan.slots.length && !plan.cardio.length && (
        <Card className="p-4"><ul className="space-y-2 t-caption text-ash">{plan.notes.map((n) => <li key={n} className="flex gap-2"><Icon name="info" size={16} className="mt-0.5 shrink-0 text-smoke" />{n}</li>)}</ul></Card>
      )}
    </>
  );
}
