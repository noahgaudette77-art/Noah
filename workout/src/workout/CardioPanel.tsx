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
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-10">
      <div>
        <p className="label">{c.minutes} min · {c.demo === 'bike' ? 'upright bike' : 'treadmill'}</p>
        <h2 className="t-title mt-1.5">{c.name}</h2>
        <div className="mt-5 flex items-center gap-5">
          <Ring value={c.intervals ? segLeft / seg.sec : 1 - elapsed / total} size={176} stroke={10} tone={seg.hard ? 'ember' : 'chalk'} label={`${seg.label}, ${Math.ceil(segLeft)} seconds left`}>
            <div className="text-center">
              <Num value={mmss(c.intervals ? segLeft : total - elapsed)} className="t-hero" />
              <p className="label mt-1">{c.intervals ? 'segment' : 'left'}</p>
            </div>
          </Ring>
          <div className="min-w-0">
            <p className={`t-title ${seg.hard ? 'text-ember' : ''}`} aria-live="polite">{seg.label}</p>
            <p className="t-caption mt-1 tnum text-smoke">{mmss(elapsed)} of {mmss(total)}</p>
          </div>
        </div>
        <div className="mt-6 grid grid-cols-2 gap-3">
          <Button variant={running ? 'secondary' : 'primary'} size="lg" icon={running ? 'pause' : 'play'} onClick={() => setClock(running ? { base: elapsed, since: null } : { base: elapsed, since: Date.now() })}>
            {running ? 'Pause' : elapsed > 0 ? 'Resume' : 'Start timer'}
          </Button>
          <Button variant="secondary" size="lg" icon={done ? 'check' : 'flag'} onClick={() => toggleCardio(c.id)}>{done ? 'Done' : 'Mark done'}</Button>
        </div>
        {elapsed > 0 && !running && <Button variant="tertiary" className="mt-2" onClick={() => setClock({ base: 0, since: null })}>Reset timer</Button>}
      </div>
      <div className="lit mt-5 p-5 lg:mt-0" role="group" aria-label={`${c.name}: how to set it up`}>
        <Label as="h3">Setup</Label>
        <ol className="mt-3 space-y-2">{c.details.map((d, i) => <li key={d} className="flex gap-3"><span className="w-4 shrink-0 font-semibold text-smoke">{i + 1}</span><span className="text-ash">{d}</span></li>)}</ol>
        {c.intervals && <div className="mt-4 flex items-center gap-3"><MiniTempo tempo={{ down: c.intervals.hard, bottom: 0, up: c.intervals.easy, top: 0 }} size={64} /><p className="t-caption text-ash">{c.intervals.rounds} rounds · {c.intervals.hard} s hard, {c.intervals.easy} s easy</p></div>}
      </div>
    </div>
  );
}
