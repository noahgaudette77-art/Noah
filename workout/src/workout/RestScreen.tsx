import { motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../components/Icon';
import { cue, say } from '../lib/audio';
import { buzz } from '../lib/sfx';
import { setRoom } from '../room/state';
import { dur, tween } from '../lib/motion';
import { play } from '../lib/sfx';
import { useStore } from '../logic/store';
import { vibeOf } from '../logic/storage';
import { haptic, narrate, vfx } from '../lib/vibe';

/** The rest clock: a fine ring that closes as the seconds run out; it turns red for the last ten. */
function RestRing({ left, total }: { left: number; total: number }) {
  const f = Math.max(0, Math.min(1, left / Math.max(1, total)));
  const R = 104, C = 2 * Math.PI * R;
  const late = left <= 10;
  return (
    <div className="relative grid h-[240px] w-[240px] place-items-center" role="timer" aria-label={`Rest, ${Math.max(0, left)} seconds left`}>
      <svg viewBox="0 0 240 240" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="120" cy="120" r={R} fill="none" stroke="rgba(236,230,219,0.09)" strokeWidth="1" />
        <circle cx="120" cy="120" r={R} fill="none" stroke={late ? 'var(--red)' : 'var(--bone)'} strokeWidth="1.5" strokeLinecap="round"
          strokeDasharray={C} strokeDashoffset={C * (1 - f)} style={{ transition: 'stroke-dashoffset 0.22s linear, stroke 0.4s' }} />
      </svg>
      <div className="text-center">
        <p className="display tnum text-[76px] leading-none" aria-hidden="true">{mmss(left)}</p>
        <p className={`eyebrow mt-3 ${late ? 'text-red' : ''}`} style={{ marginRight: '-0.18em' }}>{left > 0 ? 'Rest' : 'Time'}</p>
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

/** Rest: a fine ring counts down, how-hard-was-that below, the next exercise after it. */
export function RestScreen({ rest, onChange, onEnd, onRir }: { rest: RestState; onChange: (r: RestState) => void; onEnd: () => void; onRir: (v: number) => void }) {
  const cold = useStore((s) => vibeOf(s.settings) === 'cold');
  useEffect(() => { setRoom({ override: { zone: 'ceiling' } }); if (!cold) say('rest'); return () => setRoom({ override: null }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [now, setNow] = useState(Date.now());
  // the next exercise gets tacked up: a soft thud
  const nextPrint = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const t = setTimeout(() => {
      if (!cold) play('tack');
    }, 650);
    return () => clearTimeout(t);
  }, []);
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
  return (
    <motion.div role="dialog" aria-modal="true" aria-label="Rest" className="fixed inset-0 z-[60] overflow-y-auto bg-[#0B0A09]/[0.97]"
      // rest rises from the Log button you just pressed, and drops away when you go again
      initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0, transition: tween(dur.l, 'decel') }} exit={{ opacity: 0, y: 12, transition: tween(dur.s, 'accel') }}>
      <div className="gutter relative mx-auto flex min-h-full max-w-xl flex-col pb-[calc(24px+var(--safe-b))] pt-[calc(20px+var(--safe-t))]">
        <div className="flex items-center justify-between">
          <p className="label">Rest · after {rest.logged.label}</p>
          <button type="button" onClick={onEnd} className="h-11 rounded-[14px] px-4 text-sm font-semibold text-ash hover:text-chalk" aria-label="Skip rest">Skip</button>
        </div>
        <div className="mt-6 grid place-items-center">
          <RestRing left={left} total={rest.total} />
        </div>
        <div className="mt-4 flex justify-center gap-2">
          <button type="button" className="press h-11 w-20 rounded-full text-[14px] font-semibold text-ash pill-glass" onClick={() => onChange({ ...rest, endsAt: rest.endsAt - 15000 })}>−15 s</button>
          <button type="button" className="press h-11 w-20 rounded-full text-[14px] font-semibold text-ash pill-glass" onClick={() => onChange({ ...rest, endsAt: rest.endsAt + 15000, total: rest.total + 15 })}>+15 s</button>
        </div>
        <div className="plate mt-8 p-5">
          <p className="text-center text-sm text-ash">How many more reps could you have done?</p>
          <div className="mt-3 grid grid-cols-4 gap-2" role="radiogroup" aria-label="Reps in reserve">
            {RIR.map((r) => (
              <button key={r} type="button" role="radio" aria-checked={rir === r} onClick={() => { setRir(r); onRir(r); }}
                className={`press h-14 rounded-[14px] text-[20px] ${rir === r ? 'bg-chalk text-void' : 'pill-glass text-ash hover:text-chalk'}`}>
                {r === 3 ? '3+' : r}
              </button>
            ))}
          </div>
        </div>
        {rest.next && (
          <div ref={nextPrint} className="print tack-in mt-4 p-5">
            <p className="label">Up next</p>
            <p className="display mt-2 text-[30px] text-ink">{rest.next.name}</p>
            <p className="mt-1.5 text-[15px] text-ink-faded">{rest.next.line}</p>
            <p className="mt-3 flex items-start gap-2 font-semibold text-ink"><Icon name="target" size={18} className="mt-0.5 shrink-0 text-red" />{rest.next.beat}</p>
          </div>
        )}
        <div className="flex-1" />
        <button type="button" onClick={onEnd} className="lamp-btn mt-8 h-14 w-full rounded-full text-[16px] font-semibold">I'm ready</button>
      </div>
    </motion.div>
  );
}
