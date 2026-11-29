import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Icon } from '../components/Icon';
import { Button, Label, Ring, SegmentedControl, Sheet, Stepper } from '../components/ui';
import { EXERCISES, dayByKey } from '../data/program';
import type { ExerciseLog, SessionLog, SetLog } from '../data/types';
import { type PR, prFor } from '../logic/motivation';
import { STAGE_LABEL, tempoForStage } from '../logic/progression';
import {
  type Block, blocksFor, discardSession, finishSession, recommendationFor, setCursor, setsDone, setsTotal, slotHistory, updateSet, updateWeight,
} from '../logic/session';
import { getState, useStore } from '../logic/store';
import { navigate } from '../lib/router';
import { buzz, play } from '../lib/sfx';
import { today } from '../lib/today';
import { cuesFor } from '../data/musclewiki';
import { VideoPrint } from '../demo/VideoPrint';
import { setRoom } from '../room/state';
import { say } from '../lib/audio';
import { CardioPanel } from '../workout/CardioPanel';
import { Countdown } from '../workout/Countdown';
import { type StrengthBlock, beatLine, firstOpen, nextSet, tempoText } from '../workout/plan';
import { PRMoment } from '../workout/PRMoment';
import { RestScreen, type RestState } from '../workout/RestScreen';
import { TempoRing } from '../workout/TempoRing';
import { dur, tween } from '../lib/motion';

// the running rest survives a reload or a trip to another tab (session storage, not the saved data)
const REST_KEY = 'tempo-rest';
const mmss = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;
const repStr = (r: [number, number]) => (r[0] === r[1] ? `${r[0]}` : `${r[0]}–${r[1]}`);
const blockName = (b: Block) => (b.kind === 'cardio' ? b.cardio.name : b.kind === 'superset' ? `Superset ${b.group}` : EXERCISES[b.slots[0].exerciseId].short);
const logsOf = (b: StrengthBlock, s: SessionLog) => b.slots.map((x) => s.exercises.find((e) => e.exerciseId === x.exerciseId)!);

function useNow(ms: number, on: boolean) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { if (!on) return; const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t); }, [ms, on]);
  return now;
}

// ---------------------------------------------------------------- the set table (Strong/Hevy pattern)
// Each row: set, what you did last time, this time, and a one-tap check. Done rows open the editor.
function SetTable({ log, prev, current, onEdit, onLog }: { log: ExerciseLog; prev?: ExerciseLog; current: number; onEdit: (i: number) => void; onLog: () => void }) {
  const bw = EXERCISES[log.exerciseId].load === 'bodyweight';
  const val = (x?: SetLog) => (x ? (bw ? `${x.reps}` : `${x.weight} × ${x.reps}`) : '–');
  return (
    <div className="lit overflow-hidden" role="table" aria-label="Sets">
      <div role="row" className="label grid grid-cols-[40px_1fr_1fr_44px] items-center gap-2 px-3 pb-1 pt-3">
        <span role="columnheader">Set</span><span role="columnheader">Last time</span><span role="columnheader">Today</span><span role="columnheader" className="sr-only">Done</span>
      </div>
      {log.sets.map((x, i) => {
        const isCur = i === current;
        return (
          <div key={i} role="row" className={`grid grid-cols-[40px_1fr_1fr_44px] items-center gap-2 px-3 py-1.5 ${isCur ? 'bg-white/[0.05]' : ''} ${x.done ? 'text-chalk' : isCur ? 'text-chalk' : 'text-smoke'}`}>
            <span role="cell" className="t-title">{x.drop ? 'D' : i + 1}</span>
            <span role="cell" className="t-caption tnum text-smoke">{val(prev?.sets[i])}</span>
            <span role="cell" className="tnum font-semibold">{val(x)}</span>
            <span role="cell">
              {x.done
                ? <button type="button" onClick={() => onEdit(i)} className="press grid h-11 w-11 place-items-center rounded-[var(--r-s)] bg-chalk text-void" aria-label={`Set ${i + 1} done, ${val(x)}. Edit`}><Icon name="check" size={20} /></button>
                : isCur
                  ? <button type="button" onClick={onLog} className="press grid h-11 w-11 place-items-center rounded-[var(--r-s)] bg-white/[0.06] text-ash" aria-label={`Complete set ${i + 1}, ${val(x)}`}><Icon name="check" size={20} /></button>
                  : <span className="grid h-11 w-11 place-items-center" aria-label="Not done"><span className="h-2 w-2 rounded-full bg-white/[0.07]" /></span>}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function EditSet({ log, idx, onClose }: { log: ExerciseLog; idx: number; onClose: () => void }) {
  const s = log.sets[idx];
  const bw = EXERCISES[log.exerciseId].load === 'bodyweight';
  return (
    <div className="space-y-5">
      {!bw && <div><Label>Weight</Label><Stepper value={s.weight} onChange={(v) => updateSet(log.exerciseId, idx, { weight: v })} step={5} max={50} unit="lb" label="Weight" /></div>}
      <div><Label>Reps</Label><Stepper value={s.reps} onChange={(v) => updateSet(log.exerciseId, idx, { reps: Math.round(v) })} step={1} max={50} unit="reps" label="Reps" /></div>
      <div>
        <Label>Reps left in the tank</Label>
        <SegmentedControl className="mt-2" label="Reps in reserve" value={String(s.rir)} onChange={(v) => updateSet(log.exerciseId, idx, { rir: Number(v) })}
          options={[{ value: '0', label: '0' }, { value: '1', label: '1' }, { value: '2', label: '2' }, { value: '3', label: '3+' }]} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Button variant="tertiary" onClick={() => { updateSet(log.exerciseId, idx, { done: false }); onClose(); }}>Undo set</Button>
        <Button variant="secondary" onClick={onClose}>Done</Button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- strength block
function StrengthPanel({ block, session, index, total, onLogged, onAdvance, covered }: {
  block: StrengthBlock; session: SessionLog; index: number; total: number; covered?: boolean;
  onLogged: (info: { i: number; s: number; set: SetLog; blockDone: boolean; roundDone: boolean }) => void; onAdvance: () => void;
}) {
  const logs = logsOf(block, session);
  const ns = nextSet(block, logs);
  const [focus, setFocus] = useState(ns?.i ?? 0);
  useEffect(() => { if (ns) setFocus(ns.i); }, [ns?.i, ns?.s]); // eslint-disable-line react-hooks/exhaustive-deps
  const [, setReplay] = useState(0);
  const [film, setFilm] = useState(false);
  const [phase, setPhase] = useState<'idle' | 'countdown' | 'set'>('idle');
  const [edit, setEdit] = useState<{ log: ExerciseLog; idx: number } | null>(null);
  const slot = block.slots[focus];
  const log = logs[focus];
  const ex = EXERCISES[slot.exerciseId];
  const tempo = tempoForStage(slot.tempo, log.stage);
  const setIdx = firstOpen(log);
  const cur = setIdx >= 0 ? log.sets[setIdx] : null;
  const prev = useMemo(() => slotHistory(slot, session.id)[0], [slot, session.id]);
  const rec = useMemo(() => recommendationFor(slot, session.id), [slot, session.id]);
  const bw = ex.load === 'bodyweight';
  const working = log.sets.filter((x) => !x.drop).length;
  const allDone = !ns;

  const logSet = useCallback(() => {
    if (setIdx < 0 || !cur) return;
    // one tap: the set is logged at once, the row checks itself, a sound and a pulse confirm it
    updateSet(ex.id, setIdx, { done: true });
    play('set-done'); buzz([18, 30, 40]);
    say('set-complete');
    setPhase('idle');
    const after = logsOf(block, getState().active!);
    const blockDone = !nextSet(block, after);
    // a round ends after the last exercise of a superset round, or any single-exercise set not followed by its drop set
    const roundDone = block.kind === 'single' ? !after[focus].sets[setIdx + 1]?.drop : focus === block.slots.length - 1 || !after[focus + 1]?.sets[setIdx];
    onLogged({ i: focus, s: setIdx, set: { ...cur, done: true }, blockDone, roundDone });
    if (!roundDone || (block.kind === 'single' && after[focus].sets[setIdx + 1]?.drop)) setReplay((r) => r + 1);
  }, [setIdx, cur, ex.id, block, focus, onLogged]);

  // the room holds still while a set runs
  useEffect(() => { setRoom({ still: phase !== 'idle' }); return () => setRoom({ still: false }); }, [phase]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, [role=dialog]')) return;
      if (e.key === 'Enter' && phase === 'set') { e.preventDefault(); logSet(); }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [phase, logSet]);

  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:gap-10">
      {/* demo: huge, pinned on phones */}
      <div className="relative -mx-[16px] sm:mx-0 lg:sticky lg:top-24 lg:self-start">
        <div className="mx-4 sm:mx-0">
          <div className="frozen-player"><VideoPrint key={slot.exerciseId} id={slot.exerciseId} tempo={tempo} suspended={covered || phase !== 'idle'} onFilm={setFilm} compact /></div>
        </div>
        {block.kind === 'superset' && (
          <div className="seg mx-[16px] mt-3 w-fit sm:mx-0" role="tablist" aria-label="Superset exercise">
            {block.slots.map((s, i) => (
              <button key={s.exerciseId} type="button" role="tab" aria-selected={focus === i} onClick={() => { setFocus(i); setReplay((r) => r + 1); }} className="press px-5">
                {block.group}{i + 1}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="relative mt-4 lg:mt-0">
        <p className="label">Exercise {index + 1} of {total}{block.kind === 'superset' ? ` · Superset ${block.group}${focus + 1}` : ''}</p>
        <h2 key={ex.id} className="t-title mt-1.5">{ex.name}</h2>
        <p className="t-caption mt-1 text-ash">{working} × {repStr(slot.reps)}{ex.perSide ? ' each side' : ''} · {tempoText(tempo)} · rest {slot.rest} s{rec.stage !== 'load' ? ` · ${STAGE_LABEL[rec.stage]}` : ''}</p>

        {allDone ? (
          <div className="mt-4 space-y-4">
            <SetTable log={log} prev={prev?.log} current={-1} onEdit={(i) => setEdit({ log, idx: i })} onLog={logSet} />
            <Button variant="primary" size="lg" className="w-full" onClick={onAdvance}>{index + 1 < total ? 'Next exercise' : 'Finish session'}<Icon name="chevR" size={20} /></Button>
          </div>
        ) : cur && (
          <>
            <p className="mt-3 flex items-start gap-2 font-semibold"><Icon name="target" size={20} className="mt-0.5 shrink-0 text-ember" />{beatLine(slot, prev, setIdx, cur, today())}</p>
            {/* the current set: large steppers, prefilled from the plan and last time */}
            <div className="lit mt-3 p-3">
              <div className="flex items-baseline justify-between px-1">
                <p className="font-semibold">{cur.drop ? 'Drop set' : `Set ${setIdx + 1} of ${working}`}</p>
                <p className="t-caption text-smoke">{prev?.log.sets[setIdx] ? `Last time ${bw ? prev.log.sets[setIdx].reps : `${prev.log.sets[setIdx].weight} × ${prev.log.sets[setIdx].reps}`}` : 'First time'}</p>
              </div>
              <div className={`mt-2 grid gap-2 ${bw ? 'grid-cols-1' : 'grid-cols-2'}`}>
                {!bw && <Stepper value={cur.weight} onChange={(v) => updateWeight(ex.id, setIdx, v)} step={5} max={50} unit={ex.load === 'pair' ? 'lb each' : 'lb'} label="Weight" size="xl" />}
                <Stepper value={cur.reps} onChange={(v) => updateSet(ex.id, setIdx, { reps: Math.round(v) })} step={1} max={50} unit={ex.perSide ? 'reps each side' : 'reps'} label="Reps" size="xl" />
              </div>
            </div>
            <div className="mt-3"><SetTable log={log} prev={prev?.log} current={setIdx} onEdit={(i) => setEdit({ log, idx: i })} onLog={logSet} /></div>
            {cuesFor(ex.id, ex, film).cues.filter((c) => c.priority).map((c) => (
              <p key={c.text} className="t-caption mt-3 flex items-start gap-2 text-ash"><Icon name="spine" size={16} className="mt-0.5 shrink-0 text-smoke" />{c.text}</p>
            ))}
            {/* the one action, docked at the bottom on phones so it is always in reach: complete the set in one tap.
                The tempo guide (countdown and lowering ring) is the secondary action. */}
            <div className="sessionbar fixed inset-x-0 bottom-0 z-30 grid grid-cols-[1fr_auto] gap-2 px-4 pb-[calc(12px+var(--safe-b))] pt-3 lg:static lg:mt-6 lg:bg-none lg:p-0 lg:shadow-none">
              <Button variant="primary" size="xl" icon="check" onClick={logSet}>Complete set{bw ? '' : ` · ${cur.weight} × ${cur.reps}`}</Button>
              <button type="button" onClick={() => setPhase('countdown')} className="press btn-secondary grid h-16 w-16 place-items-center rounded-[var(--r-m)]" aria-label={`Start set ${setIdx + 1} with the tempo guide`}>
                <Icon name="timer" size={26} />
              </button>
            </div>
          </>
        )}
        <details className="group lit mt-4">
          <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between px-4 font-semibold">
            How to do it<Icon name="chevD" size={18} className="transition-transform group-open:rotate-180" />
          </summary>
          <ol className="space-y-2.5 px-4 pb-4 text-ash">
            {cuesFor(ex.id, ex, film).cues.filter((c) => !c.priority).map((c, i) => <li key={c.text} className="flex gap-3"><span className="w-4 shrink-0 font-semibold text-smoke">{i + 1}</span>{c.text}</li>)}
            <li className="flex gap-3 text-amber-core"><Icon name="alert" size={18} className="mt-0.5 shrink-0" />Avoid: {cuesFor(ex.id, ex, film).mistake}</li>
          </ol>
        </details>
      </div>

      <AnimatePresence>{phase === 'countdown' && <Countdown onDone={() => setPhase('set')} onCancel={() => setPhase('idle')} />}</AnimatePresence>
      <AnimatePresence>
        {phase === 'set' && cur && (
          <motion.div role="dialog" aria-modal="true" aria-label={`${ex.name}, set in progress`} className="fixed inset-0 z-[65] overflow-y-auto bg-soot"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <div className="gutter mx-auto flex min-h-full max-w-xl flex-col items-center pb-[calc(24px+var(--safe-b))] pt-[calc(20px+var(--safe-t))]">
              <div className="flex w-full items-center justify-between">
                <p className="label">{ex.short} · {cur.drop ? 'drop set' : `set ${setIdx + 1} of ${working}`}</p>
                <button type="button" onClick={() => setPhase('idle')} className="press h-11 rounded-[var(--r-s)] px-3 font-semibold text-ash hover:text-chalk">Cancel</button>
              </div>
              <p className="t-title mt-6 text-center">{ex.name}</p>
              <div className="mt-4"><TempoRing tempo={tempo} reps={cur.reps} lastSet={log.sets.slice(setIdx + 1).every((x) => x.done)} size={Math.min(300, typeof window !== 'undefined' ? window.innerWidth - 64 : 300)} /></div>
              <p className="mt-4 text-center text-ash">{bw ? '' : `${cur.weight} lb · `}target {cur.reps} reps{ex.perSide ? ' each side' : ''}. Stop 1 to 2 short of failure.</p>
              <div className="flex-1" />
              <Button variant="primary" size="xl" icon="check" className="mt-6 w-full" onClick={logSet}>Complete set · {cur.reps} reps</Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <Sheet open={!!edit} onClose={() => setEdit(null)} title={edit ? `Edit set ${edit.idx + 1}` : 'Edit set'}>
        {edit && <EditSet log={logsOf(block, getState().active ?? session)[block.slots.findIndex((s) => s.exerciseId === edit.log.exerciseId)]} idx={edit.idx} onClose={() => setEdit(null)} />}
      </Sheet>
    </div>
  );
}

// ---------------------------------------------------------------- screen
export default function Workout() {
  const session = useStore((s) => s.active);
  const [rest, setRestState] = useState<RestState | null>(() => {
    try { const r = JSON.parse(sessionStorage.getItem(REST_KEY) ?? 'null') as (RestState & { sid: string }) | null; return r && r.sid === session?.id && r.endsAt > Date.now() ? r : null; } catch { return null; }
  });
  const setRest = useCallback((r: RestState | null) => {
    setRestState(r);
    try { if (r) sessionStorage.setItem(REST_KEY, JSON.stringify({ ...r, sid: getState().active?.id })); else sessionStorage.removeItem(REST_KEY); } catch { /* private mode */ }
  }, []);
  const [pr, setPr] = useState<PR | null>(null);
  const [prSeen] = useState(() => new Set<string>());
  const [finishOpen, setFinishOpen] = useState(false);
  const [quit, setQuit] = useState(false);
  const now = useNow(1000, !!session);
  const reduce = useReducedMotion();

  const day = session ? dayByKey(session.dayKey) : null;
  const blocks = useMemo(() => (day ? blocksFor(day) : []), [day]);
  const cursor = session ? Math.min(session.cursor ?? 0, Math.max(0, blocks.length - 1)) : 0;
  const block = blocks[cursor];
  const [dir, setDir] = useState(1);
  const go = useCallback((i: number) => {
    const n = Math.max(0, Math.min(blocks.length - 1, i));
    if (n === cursor) return;
    setDir(n > cursor ? 1 : -1);
    setCursor(n);
    window.scrollTo({ top: 0 });
  }, [blocks.length, cursor]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, [role=dialog]')) return;
      if (e.key === 'ArrowRight') go(cursor + 1);
      if (e.key === 'ArrowLeft') go(cursor - 1);
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [cursor, go]);

  const onLogged = useCallback((info: { i: number; s: number; set: SetLog; blockDone: boolean; roundDone: boolean }) => {
    if (!session || !block || block.kind === 'cardio') return;
    const slot = block.slots[info.i];
    const ex = EXERCISES[slot.exerciseId];
    const p = !prSeen.has(ex.id) ? prFor(getState().sessions, ex.id, info.set) : null;
    // the row's check gets a beat before rest or a new best takes the screen
    const reveal = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 300;
    if (p) { prSeen.add(ex.id); setTimeout(() => setPr(p), reveal); }
    const isDropNext = block.kind === 'single' && logsOf(block, getState().active!)[0].sets[info.s + 1]?.drop;
    if (!info.roundDone || isDropNext) return;
    // rest, with a preview of what comes next
    const live = getState().active!;
    let next: RestState['next'] = null;
    const after = nextSet(block, logsOf(block, live));
    if (after) {
      const ns = block.slots[after.i], nl = logsOf(block, live)[after.i];
      next = { id: ns.exerciseId, name: EXERCISES[ns.exerciseId].name, line: `${nl.sets[after.s].drop ? 'Drop set' : `Set ${after.s + 1} of ${nl.sets.filter((x) => !x.drop).length}`} · ${EXERCISES[ns.exerciseId].load === 'bodyweight' ? '' : `${nl.sets[after.s].weight} lb · `}${repStr(ns.reps)} reps`, beat: beatLine(ns, slotHistory(ns, live.id)[0], after.s, nl.sets[after.s], today()) };
    } else {
      const nb = blocks[cursor + 1];
      if (nb && nb.kind !== 'cardio') {
        const ns = nb.slots[0], nl = logsOf(nb, live)[0];
        next = { id: ns.exerciseId, name: EXERCISES[ns.exerciseId].name, line: `${nl.sets.filter((x) => !x.drop).length} × ${repStr(ns.reps)} · ${EXERCISES[ns.exerciseId].load === 'bodyweight' ? 'bodyweight' : `${nl.sets[0].weight} lb`}`, beat: beatLine(ns, slotHistory(ns, live.id)[0], 0, nl.sets[0], today()) };
      } else if (nb && nb.kind === 'cardio') {
        next = { id: nb.cardio.demo, name: nb.cardio.name, line: `${nb.cardio.minutes} min`, beat: nb.cardio.details[0] };
      }
      if (!nb) return; // last set of the session: no rest needed
    }
    const endsAt = Date.now() + slot.rest * 1000;
    setTimeout(() => setRest({ endsAt, total: slot.rest, next, logged: { exerciseId: ex.id, idx: info.s, rir: info.set.rir, label: `${ex.short}, set ${info.s + 1}` } }), reveal);
  }, [session, block, blocks, cursor, prSeen, setRest]);

  if (!session || !day || !block) {
    return (
      <div className="gutter mx-auto grid min-h-screen max-w-md place-items-center text-center">
        <div>
          <Label>No session running</Label>
          <h1 className="t-title mt-2">Nothing to log</h1>
          <p className="mt-2 text-ash">Start today's session from Today.</p>
          <Button variant="primary" className="mt-6" onClick={() => navigate('/')}>Go to Today</Button>
        </div>
      </div>
    );
  }
  const done = setsDone(session), total = setsTotal(session);
  const blockDone = (b: Block) => b.kind === 'cardio' ? session.cardioDone.includes(b.cardio.id) : logsOf(b, session).every((l) => l.sets.every((x) => x.done));
  const finish = () => { const s = finishSession(); setFinishOpen(false); navigate(s ? `/summary/${encodeURIComponent(s.id)}` : '/'); };

  return (
    <div className="min-h-screen pb-[calc(112px+var(--safe-b))] lg:pb-[calc(40px+var(--safe-b))]">
      {/* while resting, the page steps aside so the ceiling shows through the rest overlay */}
      <div className={rest ? 'invisible' : undefined}>
      <header className="navbar sticky top-0 z-40 pb-2 pt-[var(--safe-t)]">
        <div className="gutter mx-auto flex h-14 max-w-6xl items-center gap-3">
          <button type="button" onClick={() => navigate('/')} className="-ml-2 grid h-11 w-11 place-items-center rounded-full text-ash hover:bg-white/5 hover:text-chalk" aria-label="Leave session (progress is kept)">
            <Icon name="close" />
          </button>
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold leading-tight">{day.title}</p>
            <p className="t-caption tnum text-smoke"><span className="sr-only">Elapsed </span>{mmss((now - session.startedAt) / 1000)} · {done} of {total} sets</p>
          </div>
          <Ring value={total ? done / total : 0} size={44} stroke={4} tone="chalk" label={`${done} of ${total} sets done`} />
          <Button variant="secondary" className="!h-11 !px-4" onClick={() => setFinishOpen(true)}>Finish</Button>
        </div>
        <nav aria-label="Exercises" className="gutter mx-auto flex max-w-6xl gap-1.5">
          {blocks.map((b, i) => (
            <button key={i} type="button" onClick={() => go(i)} aria-current={i === cursor ? 'step' : undefined} aria-label={`${i + 1}. ${blockName(b)}${blockDone(b) ? ', done' : ''}`}
              className="hit group flex h-6 flex-1 items-center">
              <span className={`h-1.5 w-full rounded-full transition-colors ${i === cursor ? 'bg-chalk' : blockDone(b) ? 'bg-chalk/45' : 'bg-white/10 group-hover:bg-white/20'}`} />
            </button>
          ))}
        </nav>
      </header>

      <AnimatePresence mode="wait" initial={false} custom={dir}>
        <motion.div
          key={cursor} custom={dir}
          initial={reduce ? { opacity: 0 } : { opacity: 0, x: 24 * dir }} animate={{ opacity: 1, x: 0, transition: tween(dur.m, 'decel') }} exit={reduce ? { opacity: 0, transition: tween(dur.xs) } : { opacity: 0, x: -12 * dir, transition: tween(dur.xs, 'accel') }}
          drag={reduce ? false : 'x'} dragConstraints={{ left: 0, right: 0 }} dragElastic={0.18} dragDirectionLock dragSnapToOrigin
          onDragEnd={(_, info) => { if (info.offset.x < -90 || info.velocity.x < -600) go(cursor + 1); else if (info.offset.x > 90 || info.velocity.x > 600) go(cursor - 1); }}
          className="gutter mx-auto max-w-6xl touch-pan-y pt-1 lg:pt-6"
        >
          {block.kind === 'cardio'
            ? <CardioPanel c={block.cardio} session={session} />
            : <StrengthPanel block={block} session={session} index={cursor} total={blocks.length} onLogged={onLogged} covered={!!rest || !!pr} onAdvance={() => (cursor + 1 < blocks.length ? go(cursor + 1) : setFinishOpen(true))} />}
          <div className="mt-8 flex items-center justify-between gap-3">
            <Button variant="tertiary" icon="chevL" disabled={cursor === 0} onClick={() => go(cursor - 1)}>Previous</Button>
            {cursor < blocks.length - 1
              ? <Button variant="tertiary" onClick={() => go(cursor + 1)}>Next<Icon name="chevR" size={20} /></Button>
              : <Button variant="tertiary" icon="flag" onClick={() => setFinishOpen(true)}>Finish</Button>}
          </div>
          <button type="button" onClick={() => setQuit(true)} className="press mx-auto mt-2 block h-11 rounded-[var(--r-s)] px-4 t-caption text-smoke hover:text-chalk">Discard session</button>
        </motion.div>
      </AnimatePresence>

      </div>
      <AnimatePresence>
        {rest && <RestScreen rest={rest} onChange={setRest} onEnd={() => setRest(null)} onRir={(v) => updateSet(rest.logged.exerciseId, rest.logged.idx, { rir: v })} />}
      </AnimatePresence>
      <AnimatePresence>{pr && <PRMoment pr={pr} onDone={() => setPr(null)} />}</AnimatePresence>

      <Sheet open={finishOpen} onClose={() => setFinishOpen(false)} title="Finish session">
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3">
            <div className="lit-raised p-4"><Label>Sets</Label><p className="t-num mt-1">{done}<span className="text-smoke">/{total}</span></p></div>
            <div className="lit-raised p-4"><Label>Time</Label><p className="t-num mt-1">{Math.round((now - session.startedAt) / 60000)}<span className="t-caption text-smoke"> min</span></p></div>
          </div>
          {done < total && <p className="text-ash">{total - done} sets not logged. They won't count toward progression.</p>}
          <Button variant="primary" size="lg" icon="check" className="w-full" onClick={finish}>Save session</Button>
          <Button variant="tertiary" className="w-full" onClick={() => setFinishOpen(false)}>Keep going</Button>
        </div>
      </Sheet>
      <Sheet open={quit} onClose={() => setQuit(false)} title="Discard session?">
        <p className="text-ash">Nothing from this session will be saved.</p>
        <div className="mt-5 grid grid-cols-2 gap-3">
          <Button onClick={() => setQuit(false)}>Keep going</Button>
          <Button variant="danger" onClick={() => { discardSession(); navigate('/'); }}>Discard</Button>
        </div>
      </Sheet>
    </div>
  );
}
