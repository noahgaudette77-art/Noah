import { motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../components/Icon';
import { SplitFlap } from '../components/SplitFlap';
import { cue, say } from '../lib/audio';
import { buzz } from '../lib/sfx';
import { PropBox } from '../room/PropBox';
import { setRoom } from '../room/state';
import { dur, tween } from '../lib/motion';
import { play } from '../lib/sfx';
import { useStore } from '../logic/store';
import { vibeOf } from '../logic/storage';
import { haptic, narrate, vfx } from '../lib/vibe';

/** Cold Open vibe: the rest clock is a red ring that tightens as the seconds run out, mono figures inside. */
function RedRing({ left, total }: { left: number; total: number }) {
  const f = Math.max(0, Math.min(1, left / Math.max(1, total)));
  const R = 92, C = 2 * Math.PI * R;
  return (
    <div className="relative grid h-[232px] w-[232px] place-items-center" role="timer" aria-label={`Rest, ${Math.max(0, left)} seconds left`}>
      <svg viewBox="0 0 232 232" className="ring-red absolute inset-0 h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="116" cy="116" r={R + 14} fill="none" stroke="rgba(237,230,216,0.08)" strokeWidth="1" />
        <g style={{ transform: `scale(${0.8 + 0.2 * f})`, transformOrigin: '116px 116px', transition: 'transform 0.22s linear' }}>
          <circle cx="116" cy="116" r={R} fill="none" stroke="rgba(138,6,17,0.28)" strokeWidth="3" />
          <circle cx="116" cy="116" r={R} fill="none" stroke="#C8121E" strokeWidth={3 + 3 * (1 - f)} strokeLinecap="round"
            strokeDasharray={C} strokeDashoffset={C * (1 - f)} style={{ transition: 'stroke-dashoffset 0.22s linear, stroke-width 0.22s linear' }} />
        </g>
      </svg>
      <div className="text-center">
        <p className="mono text-[58px] leading-none text-[#F2ECE0]" aria-hidden="true">{mmss(left)}</p>
        <p className="mt-2 text-[11px] font-semibold tracking-[0.42em] text-[#EDE6D8]/55" style={{ marginRight: '-0.42em' }}>{left > 0 ? 'REST' : 'TIME'}</p>
      </div>
    </div>
  );
}

export interface RestState {
  endsAt: number;
  total: number;
  next: { id: string; name: string; line: string; beat: string } | null;
  logged: { exerciseId: string; idx: number; rir: number; label: string };
}

const RIR = [0, 1, 2, 3];
const mmss = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;

/** Rest: you look up from the bench at the ceiling lights. A split-flap clock counts down; the next
 *  exercise is pinned below as a print; a rusted dumbbell turns slowly in the lamp light. */
export function RestScreen({ rest, onChange, onEnd, onRir }: { rest: RestState; onChange: (r: RestState) => void; onEnd: () => void; onRir: (v: number) => void }) {
  const cold = useStore((s) => vibeOf(s.settings) === 'cold');
  useEffect(() => { setRoom({ override: { zone: 'ceiling' } }); if (!cold) say('rest'); return () => setRoom({ override: null }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [now, setNow] = useState(Date.now());
  const [propReady, setPropReady] = useState(false);
  // the next exercise gets tacked up: a soft thud
  const nextPrint = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const t = setTimeout(() => {
      if (!cold) play('tack');
    }, 650);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => { const t = setTimeout(() => setPropReady(true), 520); return () => clearTimeout(t); }, []);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 200); return () => clearInterval(t); }, []);
  const left = Math.ceil((rest.endsAt - now) / 1000);
  const [rir, setRir] = useState(rest.logged.rir);
  const end = useRef(onEnd);
  end.current = onEnd;
  // a flip click each second, the coach counts the last three
  useEffect(() => {
    if (cold) {
      // the watch ticks every second, louder in the last five; at zero a low hit and the narrator calls time
      if (left <= 0) { void vfx('low'); haptic([60, 40, 60]); narrate('rest', { gap: 0, when: 0.15 }); const t = setTimeout(() => end.current(), 1100); return () => clearTimeout(t); }
      void vfx('tick', { gain: left <= 5 ? 1.4 : 0.55 });
      return;
    }
    if (left <= 0) { say('next-exercise'); buzz([120, 80, 120]); const t = setTimeout(() => end.current(), 900); return () => clearTimeout(t); }
    if (left === 3) say('three'); else if (left === 2) say('two'); else if (left === 1) say('one'); else cue('flap');
  }, [left]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onEnd();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onEnd]);
  const size = typeof window !== 'undefined' ? Math.min(104, (window.innerWidth - 80) / 3.6) : 96;
  return (
    <motion.div role="dialog" aria-modal="true" aria-label="Rest" className="fixed inset-0 z-[60] overflow-y-auto bg-soot/25"
      // rest rises from the Log button you just pressed, and drops away when you go again
      initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0, transition: tween(dur.l, 'decel') }} exit={{ opacity: 0, y: 12, transition: tween(dur.s, 'accel') }}>
      <div className="gutter relative mx-auto flex min-h-full max-w-xl flex-col pb-[calc(24px+var(--safe-b))] pt-[calc(20px+var(--safe-t))]">
        <div className="flex items-center justify-between">
          <p className="label text-ash">Rest · after {rest.logged.label}</p>
          <button type="button" onClick={onEnd} className="h-11 rounded-[14px] px-4 text-sm font-semibold text-ash hover:text-chalk" aria-label="Skip rest">Skip</button>
        </div>
        <div className="mt-6 grid place-items-center">
          {cold ? <RedRing left={left} total={rest.total} /> : (
            <div className="plate rivets px-4 pb-3 pt-6">
              <SplitFlap value={mmss(left)} size={size} label={`Rest, ${Math.max(0, left)} seconds left`} />
              <p className="label mt-2 text-center">{left > 0 ? 'Breathe. Shake it out.' : 'Go'}</p>
            </div>
          )}
        </div>
        <div className="mt-4 flex justify-center gap-2">
          <button type="button" className="h-12 w-20 rounded-[14px] font-semibold lit-raised" onClick={() => onChange({ ...rest, endsAt: rest.endsAt - 15000 })}>−15 s</button>
          <button type="button" className="h-12 w-20 rounded-[14px] font-semibold lit-raised" onClick={() => onChange({ ...rest, endsAt: rest.endsAt + 15000, total: rest.total + 15 })}>+15 s</button>
        </div>
        {/* the 3D dumbbell joins once the rest panel has arrived, so its first draw never lands mid-transition */}
        {propReady ? <PropBox kind="dumbbell" spin={0.35} className="mx-auto mt-2 h-[120px] w-[200px]" label="A rusted cast-iron dumbbell turning in the lamp light" />
          : <div className="mx-auto mt-2 h-[120px] w-[200px]" aria-hidden="true" />}
        <div className="plate mt-2 p-4">
          <p className="text-center text-sm text-ash">How many more reps could you have done?</p>
          <div className="mt-3 grid grid-cols-4 gap-2" role="radiogroup" aria-label="Reps in reserve">
            {RIR.map((r) => (
              <button key={r} type="button" role="radio" aria-checked={rir === r} onClick={() => { setRir(r); onRir(r); }}
                className={`press h-14 rounded-[14px] text-lg font-semibold ${rir === r ? 'bg-chalk text-void' : 'lit-raised text-ash hover:text-chalk'}`}>
                {r === 3 ? '3+' : r}
              </button>
            ))}
          </div>
        </div>
        {rest.next && (
          <div ref={nextPrint} className="print tape tack-in mt-7 px-5 pb-5 pt-6" style={{ rotate: '-0.8deg' }}>
            <p className="label">Up next</p>
            <p className="display mt-2 text-[34px] text-ink">{rest.next.name}</p>
            <p className="typed mt-1 text-[15px] text-ink-faded">{rest.next.line}</p>
            <p className="mt-3 flex items-start gap-2 font-semibold text-ink"><Icon name="target" size={20} className="mt-0.5 shrink-0 text-stamp" />{rest.next.beat}</p>
          </div>
        )}
        <div className="flex-1" />
        <button type="button" onClick={onEnd} className="lamp-btn mt-8 h-16 w-full rounded-full text-[17px] font-semibold">I'm ready</button>
      </div>
    </motion.div>
  );
}
