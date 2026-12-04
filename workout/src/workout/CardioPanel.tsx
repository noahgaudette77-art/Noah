import { useEffect, useMemo, useState } from 'react';
import { Button, Label, Num, Ring } from '../components/ui';
import type { CardioBlock, SessionLog } from '../data/types';
import { toggleCardio } from '../logic/session';
import { buzz, play } from '../lib/sfx';
import { MiniTempo } from '../demo/MiniTempo';

const mmss = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;

function segmentsFor(c: CardioBlock) {
  if (c.intervals) {
    const segs = [{ label: 'Warm up', sec: 180, hard: false }];
    for (let i = 0; i < c.intervals.rounds; i++) {
      segs.push({ label: `Hard · ${i + 1} of ${c.intervals.rounds}`, sec: c.intervals.hard, hard: true });
      segs.push({ label: `Easy · ${i + 1} of ${c.intervals.rounds}`, sec: c.intervals.easy, hard: false });
    }
    segs.push({ label: 'Cool down', sec: 120, hard: false });
    return segs;
  }
  return [{ label: c.kind === 'incline-walk' ? '15% · 3.0 mph' : 'Easy pace', sec: c.minutes * 60, hard: false }];
}

export function CardioPanel({ c, session }: { c: CardioBlock; session: SessionLog }) {
  const segs = useMemo(() => segmentsFor(c), [c]);
  const total = segs.reduce((a, s) => a + s.sec, 0);
  const [clock, setClock] = useState<{ base: number; since: number | null }>({ base: 0, since: null });
  const [now, setNow] = useState(Date.now());
  useEffect(() => { if (clock.since === null) return; const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t); }, [clock.since]);
  const elapsed = Math.min(total, clock.base + (clock.since ? (now - clock.since) / 1000 : 0));
  let acc = 0, seg = segs[segs.length - 1], segLeft = 0, segIdx = segs.length - 1;
  for (let i = 0; i < segs.length; i++) { if (elapsed < acc + segs[i].sec) { seg = segs[i]; segLeft = acc + segs[i].sec - elapsed; segIdx = i; break; } acc += segs[i].sec; }
  const [lastIdx, setLastIdx] = useState(segIdx);
  useEffect(() => {
    if (segIdx !== lastIdx) { setLastIdx(segIdx); if (clock.since) { play('rest-done'); buzz(seg.hard ? [200, 80, 200] : 150); } }
  }, [segIdx]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (elapsed >= total && clock.since) { setClock({ base: total, since: null }); if (!session.cardioDone.includes(c.id)) toggleCardio(c.id); } }, [elapsed >= total]); // eslint-disable-line react-hooks/exhaustive-deps
  const running = clock.since !== null;
  const done = session.cardioDone.includes(c.id);
  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:gap-10">
      <div className="plate p-5" role="group" aria-label={`${c.name}: machine card`}>
        <p className="t-label">Machine card, {c.demo === 'bike' ? 'upright bike' : 'treadmill'}</p>
        <p className="t-display-3 mt-1.5">{c.name}</p>
        <ol className="t-body-2 mt-3 space-y-1.5">{c.details.map((d, i) => <li key={d} className="flex gap-2.5"><span className="t-data-s w-4 shrink-0 pt-0.5 text-dim">{i + 1}</span><span>{d}</span></li>)}</ol>
        {c.intervals && <div className="mt-4 flex items-center gap-3"><MiniTempo tempo={{ down: c.intervals.hard, bottom: 0, up: c.intervals.easy, top: 0 }} size={76} ink="var(--bone)" /><p className="t-label">{c.intervals.rounds} rounds, {c.intervals.hard} s hard, {c.intervals.easy} s easy</p></div>}
      </div>
      <div className="mt-6 lg:mt-0">
        <Label>{c.minutes} min</Label>
        <h2 className="t-display-2 mt-2">{c.name}</h2>
        <ul className="mt-3 space-y-1.5 text-concrete">{c.details.map((d) => <li key={d}>{d}</li>)}</ul>
        <div className="mt-6 flex items-center gap-6">
          <Ring value={c.intervals ? segLeft / seg.sec : 1 - elapsed / total} size={196} live={running} label={`${seg.label}, ${Math.ceil(segLeft)} seconds left`}>
            <div className="text-center">
              <Num value={mmss(c.intervals ? segLeft : total - elapsed)} className="t-numeral-2" />
              <p className="t-label mt-1.5">{c.intervals ? 'segment' : 'left'}</p>
            </div>
          </Ring>
          <div className="min-w-0">
            <p className={`t-display-3 ${seg.hard ? 'text-amber' : ''}`} aria-live="polite">{seg.label}</p>
            <p className="t-data mt-1.5 text-dim">{mmss(elapsed)} of {mmss(total)}</p>
          </div>
        </div>
        <div className="mt-6 grid grid-cols-2 gap-3">
          <Button variant={running ? 'secondary' : 'primary'} size="lg" icon={running ? 'pause' : 'play'} onClick={() => setClock(running ? { base: elapsed, since: null } : { base: elapsed, since: Date.now() })}>
            {running ? 'Pause' : elapsed > 0 ? 'Resume' : 'Start timer'}
          </Button>
          <Button variant="secondary" size="lg" icon={done ? 'check' : 'flag'} onClick={() => toggleCardio(c.id)}>{done ? 'Done' : 'Mark done'}</Button>
        </div>
        {elapsed > 0 && !running && <button type="button" className="press mt-3 h-11 text-[14px] text-dim underline decoration-1 underline-offset-4" onClick={() => setClock({ base: 0, since: null })}>Reset timer</button>}
      </div>
    </div>
  );
}
