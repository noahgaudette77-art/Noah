import { PageHeader } from '../components/Shell';
import { Card, Label } from '../components/ui';
import { DAYS, EXERCISES } from '../data/program';
import { fmtShort } from '../logic/dates';
import { bestSet } from '../logic/motivation';
import { exerciseHistory, tempoForStage } from '../logic/progression';
import { recommendationFor } from '../logic/session';
import { useStore } from '../logic/store';
import { VideoPrint } from '../demo/VideoPrint';
import { tempoText } from '../workout/plan';
import { sharedTo } from '../motion/route';

export default function ExerciseDetail({ id }: { id: string }) {
  const ex = EXERCISES[id];
  const sessions = useStore((s) => s.sessions);
  if (!ex) return <PageHeader title="Not found" back="/" />;
  const slots = DAYS.flatMap((d) => d.slots.filter((s) => s.exerciseId === id).map((s) => ({ d, s })));
  const first = slots[0];
  const rec = recommendationFor(first.s);
  const tempo = tempoForStage(first.s.tempo, rec.stage);
  const hist = exerciseHistory(sessions, id).slice(0, 8);
  const best = bestSet(sessions, id);
  return (
    <div>
      <PageHeader back="/" eyebrow={`${slots.map(({ d }) => d.title).join(' · ')} · ${ex.view}`} title={<span className="inline-block" {...sharedTo('title')}>{ex.name}</span>} />
      <div className="gutter mx-auto grid max-w-5xl grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div className="lg:sticky lg:top-8 lg:self-start">
          <VideoPrint id={id} tempo={tempo} />
          <p className="t-body-2 mt-3 px-1 text-dim">{tempoText(tempo)}.</p>
        </div>
        <div className="space-y-4">
          <Card className="p-5">
            <Label>Muscles</Label>
            <div className="mt-3 flex flex-wrap gap-2">
              {ex.muscles.primary.map((m) => <span key={m} className="chip text-bone">{m}</span>)}
              {ex.muscles.secondary.map((m) => <span key={m} className="chip bg-transparent">{m}</span>)}
            </div>
          </Card>
          <Card className="p-5">
            <div className="flex items-end justify-between">
              <Label>History</Label>
              {best && <p className="t-data text-concrete">Best {best.weight ? `${best.weight} lb × ` : ''}{best.reps}</p>}
            </div>
            {hist.length === 0 ? <p className="t-body-2 mt-3 text-dim">No sets logged yet. Log the first one.</p> : (
              <ul className="mt-3 divide-y divide-line">
                {hist.map((h) => (
                  <li key={h.date + h.log.sets.length} className="flex items-center justify-between py-3 text-sm">
                    <span className="t-data text-dim">{fmtShort(h.date)}</span>
                    <span className="t-data text-bone">{h.log.sets.filter((s) => s.done && !s.drop).map((s) => `${s.weight || 'BW'}×${s.reps}`).join('   ')}</span>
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
