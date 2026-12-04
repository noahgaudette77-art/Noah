// The entrance, by setting (src/coldopen/CutOpen.tsx draws it).
// Cold Open vibe: the full version on the first open of each day (a gate, the lamp, the name, today's session,
// the cut), a 1.2 s version after that (the wordmark, the cut).
// Classic vibe: no entrance at all; Settings > Replay intro shows the wordmark and the cut once, without sound.
import { useReducedMotion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { todayISO } from '../logic/dates';
import { getState, setState } from '../logic/store';
import { vibeOf } from '../logic/storage';
import { CutOpen } from '../coldopen/CutOpen';

/** Settings > Replay intro fires this. */
export const replayIntro = () => window.dispatchEvent(new Event('replay-intro'));

/** The entrance, by vibe: the Cold Open (full the first open of each day, short after that) or nothing. */
export function ColdOpen() {
  const reduce = !!useReducedMotion();
  const [run, setRun] = useState<{ n: number; kind: 'cut' | 'classic'; mode: 'full' | 'short' } | null>(() => {
    if (location.hash.startsWith('#/workout')) return null;
    const st = getState().settings;
    if (vibeOf(st) !== 'cold') return null; // Classic: straight to Today
    return { n: 0, kind: 'cut', mode: st.vibeDay === todayISO() ? 'short' : 'full' };
  });
  useEffect(() => {
    const f = () => {
      const cold = vibeOf(getState().settings) === 'cold';
      setRun((r) => ({ n: (r?.n ?? 0) + 1, kind: cold ? 'cut' : 'classic', mode: 'full' }));
    };
    window.addEventListener('replay-intro', f);
    return () => window.removeEventListener('replay-intro', f);
  }, []);
  if (!run) return null;
  // Classic: quiet. The mark on soot for a beat, then the cut; no gate, no sound, and it never counts as today's intro.
  if (run.kind === 'classic') return <CutOpen key={run.n} mode="short" reduce={reduce} quiet replay onDone={() => setRun(null)} />;
  return (
    <CutOpen key={run.n} mode={run.mode} reduce={reduce} replay={run.n > 0} onDone={(full) => {
      if (full) setState((s) => ({ ...s, settings: { ...s.settings, vibeDay: todayISO() } }));
      setRun(null);
    }} />
  );
}
