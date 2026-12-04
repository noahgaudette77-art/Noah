import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../components/Icon';
import { Button, Label, Ring, Sheet, Stepper } from '../components/ui';
import { EXERCISES, dayForSession } from '../data/program';
import type { ExerciseLog, SessionLog, SetLog } from '../data/types';
import { type PR, prFor } from '../logic/motivation';
import { STAGE_LABEL, tempoForStage } from '../logic/progression';
import {
  type Block, blocksFor, discardSession, finishSession, recommendationFor, setCursor, setsDone, setsTotal, slotHistory, updateSet, updateWeight,
} from '../logic/session';
import { getState, useStore } from '../logic/store';
import { navigate } from '../lib/router';
import { useWakeLock } from '../lib/wakeLock';
import { buzz, play } from '../lib/sfx';
import { today } from '../lib/today';
import { VideoPrint } from '../demo/VideoPrint';
import { setRoom } from '../room/state';
import { say } from '../lib/audio';
import { CardioPanel } from '../workout/CardioPanel';
import { type StrengthBlock, beatLine, firstOpen, nextSet, tempoText } from '../workout/plan';
import { PRMoment } from '../workout/PRMoment';
import { RestScreen, type RestState } from '../workout/RestScreen';
import { tween } from '../motion/tokens';
import { STAMP_IMPACT } from '../components/iron';
import { shake } from '../lib/fx';
import { vibeOf } from '../logic/storage';
import { haptic, narrate, prefetch, vfx } from '../lib/vibe';

/** A logged set is struck through: the cut. One clean line, drawn fast, then it fades. */
function BladeStrike() {
  return (
    <div className="pointer-events-none absolute inset-0 z-10 overflow-visible" aria-hidden="true">
      <motion.div className="strike-cut" style={{ rotate: -4 }} initial={{ scaleX: 0, opacity: 1 }} animate={{ scaleX: 1, opacity: [1, 1, 0.8] }}
        transition={{ scaleX: tween('fast', 'cut'), opacity: { duration: 0.9, times: [0, 0.4, 1] } }} />
    </div>
  );
}

const mmss = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;
const repStr = (r: [number, number]) => (r[0] === r[1] ? `${r[0]}` : `${r[0]}–${r[1]}`);
const blockName = (b: Block) => (b.kind === 'cardio' ? b.cardio.name : b.kind === 'superset' ? `Superset ${b.group}` : EXERCISES[b.slots[0].exerciseId].short);
const logsOf = (b: StrengthBlock, s: SessionLog) => b.slots.map((x) => s.exercises.find((e) => e.exerciseId === x.exerciseId)!);

function useNow(ms: number, on: boolean) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { if (!on) return; const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t); }, [ms, on]);
  return now;
}

// ---------------------------------------------------------------- logged-set chips
function SetChips({ log, onEdit }: { log: ExerciseLog; onEdit: (i: number) => void }) {
  const reduce = useReducedMotion();
  const bw = EXERCISES[log.exerciseId].load === 'bodyweight';
  return (
    <ol className="flex flex-wrap justify-end gap-1.5" aria-label="Sets">
      {log.sets.map((s, i) => (
        <li key={i}>
          <button type="button" onClick={() => s.done && onEdit(i)} disabled={!s.done}
            className={`press t-data relative flex h-11 min-w-[44px] items-center justify-center gap-1.5 overflow-hidden rounded-s px-2.5 ${s.done ? 'bg-bone text-ink' : 'bg-iron text-concrete shadow-lit'}`}>
            {s.done && !reduce && <motion.span className="absolute inset-0 rounded-s bg-bone-hi" initial={{ opacity: 0.9, scale: 0.4 }} animate={{ opacity: 0, scale: 1.8 }} transition={tween('slow', 'weight')} />}
            <span className="sr-only">Set {i + 1}{s.drop ? ', drop' : ''}{s.done ? ', ' : ', not done'}</span>
            {s.done ? <>{s.drop && <span className="opacity-60">D</span>}{bw ? '' : `${s.weight}×`}{s.reps}<span className="sr-only">, edit</span></> : <span aria-hidden="true">{s.drop ? 'Drop' : i + 1}</span>}
          </button>
        </li>
      ))}
    </ol>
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
        <div className="mt-2 grid grid-cols-4 gap-2" role="radiogroup" aria-label="Reps in reserve">
          {[0, 1, 2, 3].map((r) => (
            <button key={r} type="button" role="radio" aria-checked={s.rir === r} onClick={() => updateSet(log.exerciseId, idx, { rir: r })}
              className={`press h-[52px] rounded-m font-semibold ${s.rir === r ? 'bg-bone text-ink' : 'bg-iron text-concrete shadow-lit'}`}>{r === 3 ? '3+' : r}</button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Button variant="quiet" onClick={() => { updateSet(log.exerciseId, idx, { done: false }); onClose(); }}>Undo set</Button>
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
  
  const [stamp, setStamp] = useState(0);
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

  const stampAt = useRef<HTMLDivElement>(null);
  const cold = useStore((s) => vibeOf(s.settings) === 'cold');
  const logSet = useCallback(() => {
    if (setIdx < 0 || !cur) return;
    updateSet(ex.id, setIdx, { done: true });
    if (cold) {
      // Cold Open: the blade strike. A mechanical click with the tap (and the haptic, inside the gesture), the scrape
      // as the cut crosses the row, and the narrator now and then (never more than every 25 s)
      haptic(14); void vfx('click'); void vfx('strike', { when: 0.05 });
      setTimeout(() => shake(2), 160);
      narrate('set', { gap: 25, when: 0.45 });
    } else {
      // the set-complete moment: a rubber stamp lands, then the thud and the pulse arrive with the ink (STAMP_IMPACT),
      // not with the tap; the set itself is logged instantly
      // at impact: the thud, the pulse and a 2 px jolt
      setTimeout(() => {
        play('set-done'); buzz([18, 30, 40]); shake(2);
      }, STAMP_IMPACT * 1000);
      say('set-complete');
    }
    setStamp(Date.now());
    setTimeout(() => setStamp(0), 1100);
    setPhase('idle');
    const after = logsOf(block, getState().active!);
    const blockDone = !nextSet(block, after);
    // a round ends after the last exercise of a superset round, or any single-exercise set not followed by its drop set
    const roundDone = block.kind === 'single' ? !after[focus].sets[setIdx + 1]?.drop : focus === block.slots.length - 1 || !after[focus + 1]?.sets[setIdx];
    onLogged({ i: focus, s: setIdx, set: { ...cur, done: true }, blockDone, roundDone });
    if (!roundDone || (block.kind === 'single' && after[focus].sets[setIdx + 1]?.drop)) setReplay((r) => r + 1);
  }, [setIdx, cur, ex.id, block, focus, onLogged, cold]);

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
      <div className="relative -mx-4 sm:mx-0 lg:sticky lg:top-24 lg:self-start">
        <div className="mx-4 sm:mx-0">
          <VideoPrint key={slot.exerciseId} id={slot.exerciseId} tempo={tempo} suspended={covered || phase !== 'idle'} compact />
        </div>
        {block.kind === 'superset' && (
          <div className="seg mx-4 mt-3 w-fit sm:mx-0" role="tablist" aria-label="Superset exercise">
            {block.slots.map((s, i) => (
              <button key={s.exerciseId} type="button" role="tab" aria-selected={focus === i} onClick={() => { setFocus(i); setReplay((r) => r + 1); }}
                className="seg-item press min-h-[44px] px-5">
                {block.group}{i + 1}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="relative mt-3 lg:mt-0">
        <p className="t-label">Exercise {index + 1} of {total}{block.kind === 'superset' ? ` · Superset ${block.group}${focus + 1}` : ''}</p>
        <motion.h2 key={ex.id} data-shake className="t-display-2 arrive mt-1.5">{ex.name}</motion.h2>
        <p className="mt-2 hidden text-concrete lg:block">{working} × {repStr(slot.reps)}{ex.perSide ? ' each side' : ''} · {tempoText(tempo)} · rest {slot.rest} s</p>
        {cur && !allDone && <p className="mt-2 flex items-start gap-2 font-medium lg:hidden"><Icon name="target" size={20} className="mt-0.5 shrink-0 text-concrete" />{beatLine(slot, prev, setIdx, cur, today())}</p>}
        {allDone && <p className="mt-2 text-concrete lg:hidden">{working} × {repStr(slot.reps)}{ex.perSide ? ' each side' : ''} · rest {slot.rest} s</p>}
        {rec.stage !== 'load' && <p className="t-body-2 mt-1 font-medium text-concrete">{STAGE_LABEL[rec.stage]} this session</p>}

        {allDone ? (
          <div className="plate mt-6 p-5">
            <span className="grid h-12 w-12 place-items-center rounded-full bg-iron text-bone shadow-lit"><Icon name="check" size={24} /></span>
            <p className="t-display-3 mt-4">{block.kind === 'superset' ? 'Superset done' : 'Exercise done'}</p>
            <div className="mt-3"><SetChips log={log} onEdit={(i) => setEdit({ log, idx: i })} /></div>
            <Button variant="primary" size="lg" className="mt-6 w-full" onClick={onAdvance}>{index + 1 < total ? 'Next exercise' : 'Finish session'}</Button>
          </div>
        ) : cur && (
          <>
            <div className="mt-3 flex items-center justify-between gap-2">
              <p className="t-heading shrink-0">{cur.drop ? 'Drop set' : `Set ${setIdx + 1}`}<span className="text-dim"> of {working}</span></p>
              <SetChips log={log} onEdit={(i) => setEdit({ log, idx: i })} />
            </div>
            <div ref={stampAt} data-shake className="relative mt-3 grid grid-cols-1 gap-2">
              <AnimatePresence>
                {stamp > 0 && (
                  <motion.div key={stamp} className="pointer-events-none absolute inset-0 z-10" initial={{ opacity: 1 }} exit={{ opacity: 0, transition: tween('base', 'lift') }} aria-hidden="true">
                    <BladeStrike />
                  </motion.div>
                )}
              </AnimatePresence>
              {!bw && (
                <div className="plate px-3 py-2.5">
                  <Stepper value={cur.weight} onChange={(v) => updateWeight(ex.id, setIdx, v)} step={5} max={50} unit={ex.load === 'pair' ? 'lb each' : 'lb'} label="Weight" size="xl" />
                </div>
              )}
              <div className="plate px-3 py-2.5">
                <Stepper value={cur.reps} onChange={(v) => updateSet(ex.id, setIdx, { reps: Math.round(v) })} step={1} max={50} unit={ex.perSide ? 'reps each side' : 'reps'} label="Reps" size="xl" />
              </div>
            </div>
            <p className="mt-4 hidden items-start gap-2.5 font-medium lg:flex"><Icon name="target" size={20} className="mt-0.5 shrink-0 text-concrete" />{beatLine(slot, prev, setIdx, cur, today())}</p>
            {/* the one action: pinned to the bottom on phones so it is always in reach */}
            <div className="fixed inset-x-0 bottom-0 z-30 grid bg-gradient-to-t from-soot via-soot/95 to-soot/0 px-5 pb-[calc(16px+var(--safe-b))] pt-8 lg:static lg:mt-6 lg:bg-none lg:p-0">
              <Button variant="primary" size="lg" icon="check" breathe onClick={logSet}>Log set {setIdx + 1}</Button>
            </div>
          </>
        )}
      </div>

      <Sheet open={!!edit} onClose={() => setEdit(null)} title={edit ? `Edit set ${edit.idx + 1}` : 'Edit set'}>
        {edit && <EditSet log={logsOf(block, getState().active ?? session)[block.slots.findIndex((s) => s.exerciseId === edit.log.exerciseId)]} idx={edit.idx} onClose={() => setEdit(null)} />}
      </Sheet>
    </div>
  );
}

// ---------------------------------------------------------------- screen
export default function Workout() {
  const session = useStore((s) => s.active);
  // the screen stays on while a session runs (no unlocking the phone between sets)
  useWakeLock(!!session);
  // the rest screen's dumbbell is 3D: warm the engine once this screen has settled, not at the first rest
  // Cold Open vibe: warm the blade (PR, finish) and the session's sounds in the background, so every moment lands on time
  useEffect(() => {
    if (vibeOf(getState().settings) !== 'cold') return;
    const t = setTimeout(() => { prefetch(['click', 'strike', 'tick', 'low', 'hit', 'slash']); }, 2500);
    return () => clearTimeout(t);
  }, []);
  const [rest, setRest] = useState<RestState | null>(null);
  const [pr, setPr] = useState<PR | null>(null);
  const [prSeen] = useState(() => new Set<string>());
  const [finishOpen, setFinishOpen] = useState(false);
  const [quit, setQuit] = useState(false);
  const now = useNow(1000, !!session);
  const reduce = useReducedMotion();

  const day = session ? dayForSession(session) : null;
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
    // the stamp gets its moment before rest or a new best takes the screen
    const reveal = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 650;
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
  }, [session, block, blocks, cursor, prSeen]);

  if (!session || !day || !block) {
    return (
      <div className="gutter mx-auto grid min-h-screen max-w-md place-items-center text-center">
        <div>
          <Label>No session running</Label>
          <h1 className="t-display-2 mt-3">Nothing to log</h1>
          <Button variant="primary" className="mt-6" onClick={() => navigate('/')}>Go to Today</Button>
        </div>
      </div>
    );
  }
  const done = setsDone(session), total = setsTotal(session);
  const blockDone = (b: Block) => b.kind === 'cardio' ? session.cardioDone.includes(b.cardio.id) : logsOf(b, session).every((l) => l.sets.every((x) => x.done));
  const finish = () => { const s = finishSession(); setFinishOpen(false); navigate(s ? `/summary/${encodeURIComponent(s.id)}` : '/'); };

  return (
    <div className="min-h-screen pb-[calc(140px+var(--safe-b))] lg:pb-[calc(40px+var(--safe-b))]">
      {/* while resting, the page steps aside so the ceiling shows through the rest overlay */}
      <div className={rest ? 'invisible' : undefined}>
      <header data-shake className="sticky top-0 z-40 bg-gradient-to-b from-soot via-soot/95 to-soot/0 pb-3 pt-[var(--safe-t)]">
        <div className="gutter mx-auto flex h-16 max-w-6xl items-center gap-2">
          <button type="button" onClick={() => navigate('/')} className="press -ml-2 grid h-11 w-11 shrink-0 place-items-center rounded-full text-concrete" aria-label="Leave session (progress is kept)">
            <Icon name="close" />
          </button>
          <div className="min-w-0 flex-1">
            <p className="t-heading truncate">{day.title}</p>
            <p className="t-data-s mt-0.5 truncate text-dim"><span className="sr-only">Elapsed </span>{mmss((now - session.startedAt) / 1000)} · {done} of {total} sets</p>
          </div>
          <Ring value={total ? done / total : 0} size={44} label={`${done} of ${total} sets done`} />
          <Button variant="secondary" size="sm" onClick={() => setFinishOpen(true)}>Finish</Button>
        </div>
        <nav aria-label="Exercises" className="gutter mx-auto flex max-w-6xl gap-1.5">
          {blocks.map((b, i) => (
            <button key={i} type="button" onClick={() => go(i)} aria-current={i === cursor ? 'step' : undefined} aria-label={`${i + 1}. ${blockName(b)}${blockDone(b) ? ', done' : ''}`}
              className="hit group flex h-6 flex-1 items-center">
              <span className={`h-1 w-full rounded-full ${i === cursor ? 'bg-bone' : blockDone(b) ? 'bg-bone/45' : 'bg-bone/[0.12]'}`} />
            </button>
          ))}
        </nav>
      </header>

      <AnimatePresence mode="wait" initial={false} custom={dir}>
        <motion.div
          key={cursor} custom={dir}
          initial={reduce ? { opacity: 0 } : { opacity: 0, x: 24 * dir }} animate={{ opacity: 1, x: 0, transition: tween('base', 'weight') }} exit={reduce ? { opacity: 0, transition: tween('instant') } : { opacity: 0, x: -12 * dir, transition: tween('instant', 'lift') }}
          drag={reduce ? false : 'x'} dragConstraints={{ left: 0, right: 0 }} dragElastic={0.18} dragDirectionLock dragSnapToOrigin
          onDragEnd={(_, info) => { if (info.offset.x < -90 || info.velocity.x < -600) go(cursor + 1); else if (info.offset.x > 90 || info.velocity.x > 600) go(cursor - 1); }}
          className="gutter mx-auto max-w-6xl touch-pan-y pt-1 lg:pt-6"
        >
          {block.kind === 'cardio'
            ? <CardioPanel c={block.cardio} session={session} />
            : <StrengthPanel block={block} session={session} index={cursor} total={blocks.length} onLogged={onLogged} covered={!!rest || !!pr} onAdvance={() => (cursor + 1 < blocks.length ? go(cursor + 1) : setFinishOpen(true))} />}
          <div className="mt-10 flex items-center justify-between gap-3">
            <Button variant="quiet" disabled={cursor === 0} onClick={() => go(cursor - 1)}>Previous</Button>
            <span className="t-body-2 hidden items-center gap-2 text-dim sm:flex"><Icon name="swipe" size={18} />Swipe or use arrow keys</span>
            {cursor < blocks.length - 1
              ? <Button variant="quiet" onClick={() => go(cursor + 1)}>Next</Button>
              : <Button variant="quiet" onClick={() => setFinishOpen(true)}>Finish</Button>}
          </div>
          <button type="button" onClick={() => setQuit(true)} className="press mx-auto mt-4 block h-11 px-4 text-[14px] text-dim underline decoration-1 underline-offset-4">Discard session</button>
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
            <div className="control p-4"><Label>Sets</Label><p className="t-numeral-2 mt-1.5">{done}<span className="text-concrete">/{total}</span></p></div>
            <div className="control p-4"><Label>Time</Label><p className="mt-1.5 flex items-baseline gap-1.5"><span className="t-numeral-2">{Math.round((now - session.startedAt) / 60000)}</span><span className="t-label">min</span></p></div>
          </div>
          {done < total && <p className="text-concrete">{total - done} sets not logged. They won't count toward progression.</p>}
          <Button variant="primary" size="lg" icon="check" className="w-full" onClick={finish}>Save session</Button>
          <Button variant="quiet" className="w-full" onClick={() => setFinishOpen(false)}>Keep going</Button>
        </div>
      </Sheet>
      <Sheet open={quit} onClose={() => setQuit(false)} title="Discard session?">
        <p className="text-concrete">Nothing from this session will be saved.</p>
        <div className="mt-5 grid grid-cols-2 gap-3">
          <Button onClick={() => setQuit(false)}>Keep going</Button>
          <Button variant="destructive" confirm onClick={() => { discardSession(); navigate('/'); }}>Discard</Button>
        </div>
      </Sheet>
    </div>
  );
}
