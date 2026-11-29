import { Icon } from '../components/Icon';
import { PageHeader } from '../components/Shell';
import { Card, Chip, Label } from '../components/ui';
import { fmtSet } from '../lib/format';
import { DAYS, EXERCISES } from '../data/program';
import { fmtShort } from '../logic/dates';
import { bestSet } from '../logic/motivation';
import { STAGE_LABEL, exerciseHistory, tempoForStage } from '../logic/progression';
import { recommendationFor } from '../logic/session';
import { useStore } from '../logic/store';
import { useState } from 'react';
import { cuesFor } from '../data/musclewiki';
import { VideoPrint } from '../demo/VideoPrint';
import { tempoText } from '../workout/plan';

export default function ExerciseDetail({ id }: { id: string }) {
  const ex = EXERCISES[id];
  const sessions = useStore((s) => s.sessions);
  const [film, setFilm] = useState(false);
  if (!ex) return <PageHeader title="Not found" back="/" />;
  const slots = DAYS.flatMap((d) => d.slots.filter((s) => s.exerciseId === id).map((s) => ({ d, s })));
  const first = slots[0];
  const rec = recommendationFor(first.s);
  const tempo = tempoForStage(first.s.tempo, rec.stage);
  const hist = exerciseHistory(sessions, id).slice(0, 8);
  const best = bestSet(sessions, id);
  // when the MuscleWiki film is showing, close variants use cues that describe that film
  const shown = cuesFor(id, ex, film);
  const priority = shown.cues.filter((c) => c.priority);
  const rest = shown.cues.filter((c) => !c.priority);
  return (
    <div>
      <PageHeader back="/" eyebrow={slots.map(({ d }) => d.title).join(' · ')} title={ex.name} />
      <div className="gutter mx-auto grid max-w-5xl grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div className="lg:sticky lg:top-8 lg:self-start">
          <div className="frozen-player"><VideoPrint id={id} tempo={tempo} onFilm={setFilm} /></div>
          <p className="t-caption mt-2 px-1 text-smoke">{tempoText(tempo)}.</p>
        </div>
        <div className="space-y-4">
          <Card className="p-5">
            <Label as="h2">Muscles</Label>
            <div className="mt-3 flex flex-wrap gap-2">
              {ex.muscles.primary.map((m) => <Chip key={m} tone="done">{m}</Chip>)}
              {ex.muscles.secondary.map((m) => <Chip key={m}>{m}</Chip>)}
            </div>
          </Card>
          <Card className="p-5">
            <Label as="h2">How to do it</Label>
            <ul className="mt-3 space-y-3">
              {priority.map((c) => (
                <li key={c.text} className="flex gap-3">
                  <Icon name="spine" size={20} className="mt-0.5 shrink-0 text-amber" />
                  <p><span className="font-semibold">{c.text.split(':')[0]}.</span><span className="text-ash">{' ' + c.text.split(':').slice(1).join(':').trim().replace(/^./, (m) => m.toUpperCase())}</span></p>
                </li>
              ))}
            </ul>
            <ol className="mt-4 space-y-3 border-t border-white/5 pt-4">
              {rest.map((c, i) => (
                <li key={c.text} className="flex gap-3">
                  <span className="w-5 shrink-0 font-semibold text-smoke">{i + 1}</span>
                  <span className="text-ash">{c.text}</span>
                </li>
              ))}
            </ol>
            <p className="mt-4 flex gap-3 rounded-[var(--r-s)] bg-white/[0.04] p-3">
              <Icon name="alert" size={20} className="mt-0.5 shrink-0 text-amber-core" />
              <span><span className="font-semibold">Common mistake: </span><span className="text-ash">{shown.mistake}</span></span>
            </p>
          </Card>
          <Card className="p-5">
            <Label as="h2">Programming</Label>
            <ul className="mt-3 space-y-2">
              {slots.map(({ d, s }) => (
                <li key={d.key} className="t-caption flex justify-between gap-3"><span className="text-ash">{d.title}</span><span className="text-right">{s.sets} × {s.reps[0] === s.reps[1] ? s.reps[0] : `${s.reps[0]}–${s.reps[1]}`}{ex.perSide ? ' each side' : ''} · rest {s.rest} s</span></li>
              ))}
            </ul>
            <div className="mt-4 rounded-[var(--r-s)] bg-white/[0.04] p-3">
              <p className="font-semibold">{rec.stage !== 'load' ? STAGE_LABEL[rec.stage] : rec.headline}</p>
              <p className="t-caption mt-0.5 text-ash">{rec.detail}</p>
            </div>
            <p className="t-caption mt-3 text-smoke">At 50 lb: 4 s lowering, then a 2 s pause at the stretch, then one extra set, then {ex.harderVariation.charAt(0).toLowerCase() + ex.harderVariation.slice(1)}.</p>
          </Card>
          <Card className="p-5">
            <div className="flex items-end justify-between">
              <Label as="h2">History</Label>
              {best && <p className="t-caption text-ash">Best {fmtSet(best.weight, best.reps)}</p>}
            </div>
            {hist.length === 0 ? <p className="mt-2 text-ash">No sets yet. Your weights and reps appear here after the first session.</p> : (
              <ul className="mt-3 divide-y divide-white/5">
                {hist.map((h) => (
                  <li key={h.date + h.log.sets.length} className="t-caption flex items-center justify-between gap-3 py-3">
                    <span className="text-ash">{fmtShort(h.date)}</span>
                    <span className="tnum">{h.log.sets.filter((s) => s.done && !s.drop).map((s) => `${s.weight || 'BW'}×${s.reps}`).join('   ')}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
