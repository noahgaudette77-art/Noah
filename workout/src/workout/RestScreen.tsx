import { motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../components/Icon';
import { Button, Ring, SegmentedControl } from '../components/ui';
import { cue, say } from '../lib/audio';
import { buzz } from '../lib/sfx';
import { setRoom } from '../room/state';
import { dur, tween } from '../lib/motion';

export interface RestState {
  endsAt: number;
  total: number;
  next: { id: string; name: string; line: string; beat: string } | null;
  logged: { exerciseId: string; idx: number; rir: number; label: string };
}

const mmss = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;

/** Rest: one large live timer in a ring (the hero), ±15 s, how many reps were left, and one row for what is next.
 *  The ring and the numbers follow the clock, not a frame loop, so it is correct after a reload or a lock. */
export function RestScreen({ rest, onChange, onEnd, onRir }: { rest: RestState; onChange: (r: RestState) => void; onEnd: () => void; onRir: (v: number) => void }) {
  useEffect(() => { setRoom({ override: { zone: 'ceiling' } }); say('rest'); return () => setRoom({ override: null }); }, []);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t); }, []);
  const left = Math.ceil((rest.endsAt - now) / 1000);
  const [rir, setRir] = useState(rest.logged.rir);
  const end = useRef(onEnd);
  end.current = onEnd;
  // a click each second (if on), the coach counts the last three
  useEffect(() => {
    if (left <= 0) { say('next-exercise'); buzz([120, 80, 120]); const t = setTimeout(() => end.current(), 900); return () => clearTimeout(t); }
    if (left === 3) say('three'); else if (left === 2) say('two'); else if (left === 1) say('one'); else cue('flap');
  }, [left]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onEnd();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onEnd]);
  const ring = typeof window !== 'undefined' ? Math.min(260, window.innerWidth - 96) : 240;
  return (
    <motion.div role="dialog" aria-modal="true" aria-label="Rest" className="fixed inset-0 z-[60] overflow-y-auto bg-soot/90"
      initial={{ opacity: 0 }} animate={{ opacity: 1, transition: tween(dur.m, 'decel') }} exit={{ opacity: 0, transition: tween(dur.s, 'accel') }}>
      <div className="gutter relative mx-auto flex min-h-full max-w-xl flex-col pb-[calc(16px+var(--safe-b))] pt-[var(--safe-t)]">
        <div className="flex h-14 items-center justify-between">
          <p className="label text-ash">Rest · after {rest.logged.label}</p>
          <button type="button" onClick={onEnd} className="press -mr-2 h-11 rounded-[var(--r-s)] px-3 font-semibold text-amber-core">Skip</button>
        </div>
        <div className="mt-4 grid place-items-center">
          <Ring value={Math.max(0, left) / Math.max(1, rest.total)} size={ring} stroke={8} tone="sunset" label={`Rest, ${Math.max(0, left)} seconds left`}>
            <span className="t-hero tnum" style={{ fontSize: Math.round(ring * 0.32) }} aria-live="off">{left > 0 ? mmss(left) : 'Go'}</span>
          </Ring>
        </div>
        <div className="mx-auto mt-4 grid w-full max-w-[260px] grid-cols-2 gap-2">
          <Button onClick={() => onChange({ ...rest, endsAt: rest.endsAt - 15000 })} aria-label="15 seconds less">−15 s</Button>
          <Button onClick={() => onChange({ ...rest, endsAt: rest.endsAt + 15000, total: rest.total + 15 })} aria-label="15 seconds more">+15 s</Button>
        </div>
        <div className="mt-6">
          <p className="t-caption mb-2 text-ash">Reps you had left in that set</p>
          <SegmentedControl label="Reps in reserve" value={String(rir)} onChange={(v) => { setRir(Number(v)); onRir(Number(v)); }}
            options={[{ value: '0', label: '0' }, { value: '1', label: '1' }, { value: '2', label: '2' }, { value: '3', label: '3+' }]} />
        </div>
        {rest.next && (
          <div className="lit mt-4 p-4">
            <p className="label">Up next</p>
            <p className="mt-1 font-semibold">{rest.next.name}</p>
            <p className="t-caption text-smoke">{rest.next.line}</p>
            <p className="t-caption mt-2 flex items-start gap-2 text-ash"><Icon name="target" size={16} className="mt-0.5 shrink-0 text-ember" />{rest.next.beat}</p>
          </div>
        )}
        <div className="flex-1" />
        <Button variant="primary" size="xl" className="mt-6 w-full" onClick={onEnd}>Start next set</Button>
      </div>
    </motion.div>
  );
}
