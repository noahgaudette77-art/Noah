// THE SESSION (DESIGN.md section 8: the numerals; logging a set stamps the chip and cuts to rest).
// One screen that does not scroll on a phone: a header (name, set, clock, one segment per exercise, Finish), the
// form frame (the TV, in whatever room is left, or folded to its strip), the coach line, the set chips, two
// numerals, and one lit bar in one slot: Log set, Next exercise, I'm ready. Layout and states live in
// ./session.css. The logging calls, their order and their timers are the ones this screen has always had.
import { AnimatePresence, animate, motion, useReducedMotion } from 'framer-motion';
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { ambient } from '../ambient';
import { Icon } from '../components/Icon';
import { Button, Label, Sheet, Stepper } from '../components/ui';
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
import { today } from '../lib/today';
import { VideoPrint } from '../demo/VideoPrint';
import { say } from '../lib/audio';
import { sound } from '../lib/sound';
import { CardioPanel } from '../workout/CardioPanel';
import { Keypad } from '../workout/Keypad';
import { type StrengthBlock, beatLine, firstOpen, nextSet, tempoText } from '../workout/plan';
import { PRMoment, warmMedals } from '../workout/PRMoment';
import { RestScreen, type RestState } from '../workout/RestScreen';
import { haptic } from '../motion/haptics';
import { Odometer } from '../motion/Odometer';
import { runCut, sharedTo } from '../motion/route';
import { ms, spring, tween } from '../motion/tokens';
import { vibeOf } from '../logic/storage';
import { narrate, prefetch } from '../lib/vibe';
import './session.css';

const mmss = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;
const repStr = (r: [number, number]) => (r[0] === r[1] ? `${r[0]}` : `${r[0]}–${r[1]}`);
const blockName = (b: Block) => (b.kind === 'cardio' ? b.cardio.name : b.kind === 'superset' ? `Superset ${b.group}` : EXERCISES[b.slots[0].exerciseId].short);
const logsOf = (b: StrengthBlock, s: SessionLog) => b.slots.map((x) => s.exercises.find((e) => e.exerciseId === x.exerciseId)!);

function useNow(ms: number, on: boolean) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { if (!on) return; const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t); }, [ms, on]);
  return now;
}

/** How long a stamped chip keeps the row (a superset moves to its partner at once; the row follows after this). */
const STAMP_HOLD = ms.slow;
/** the size a stamped chip lands from */
const STAMP_FROM = 1.22;

let inpage = 0;
/**
 * A decision on this page (into rest, back to the set) is a cut, like a change of route: the page as it stood is
 * wiped away by the edge and the new state is complete behind it (src/motion/route.tsx). Under reduced motion, or
 * with the page hidden, the change is made at once.
 */
function cutTo(change: () => void, back = false) {
  const root = document.documentElement;
  const mine = ++inpage;
  // while the edge travels the page under it is already the new one: let taps reach it (session.css)
  root.dataset.cutInpage = '';
  window.setTimeout(() => { if (mine === inpage) delete root.dataset.cutInpage; }, ms.settle + 2 * ms.instant);
  runCut({ kind: back ? 'pop' : 'session', dir: back ? -1 : 1, blade: !back }, () => flushSync(change), { from: '/workout', to: '/workout', shared: 'none' });
}

// ---------------------------------------------------------------- the set chips
/** One row of equal cells in one shape: done is `35×10` on bone, the set you are on wears the amber line, the rest are numbered. */
function SetChips({ log, current, stamped, onEdit }: { log: ExerciseLog; current: number; stamped: { s: number; at: number } | null; onEdit: (i: number) => void }) {
  const reduce = useReducedMotion();
  const bw = EXERCISES[log.exerciseId].load === 'bodyweight';
  const row = useRef<HTMLOListElement>(null);
  // the logged set is stamped: it lands a size up and is set down, already filled (before the first paint)
  useLayoutEffect(() => {
    const el = stamped && !reduce ? row.current?.children[stamped.s] : null;
    if (!(el instanceof HTMLElement)) return;
    const run = animate(el, { scale: [STAMP_FROM, 1] }, spring.stamp);
    return () => run.stop();
  }, [stamped?.at]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <ol ref={row} className="ses-chips" style={{ ['--n' as string]: log.sets.length }} data-tight={log.sets.length > 4 ? '' : undefined} aria-label="Sets">
      {log.sets.map((s, i) => {
        return (
          <li key={i}>
            <button type="button" onClick={() => s.done && onEdit(i)} disabled={!s.done} aria-current={i === current ? 'step' : undefined}
              className={`ses-chip t-data ${s.done ? 'is-done' : i === current ? 'is-current' : 'is-pending'}`}>
              <span className="sr-only">Set {i + 1}{s.drop ? ', drop' : ''}{s.done ? ', ' : i === current ? ', this set' : ', not done'}</span>
              {s.done ? <span>{s.drop && <span className="opacity-60">D</span>}{bw ? '' : `${s.weight}×`}{s.reps}<span className="sr-only">, edit</span></span> : <span aria-hidden="true">{s.drop ? 'Drop' : i + 1}</span>}
            </button>
          </li>
        );
      })}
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
        <div className="rest-rir-row mt-2" role="radiogroup" aria-label="Reps in reserve">
          {[0, 1, 2, 3].map((r) => (
            <button key={r} type="button" role="radio" aria-checked={s.rir === r} onClick={() => updateSet(log.exerciseId, idx, { rir: r })} className="t-data">{r === 3 ? '3+' : r}</button>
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

// ---------------------------------------------------------------- the numerals
const clamp50 = (v: number) => Math.max(0, Math.min(50, v));
/** A figure with its unit on one baseline, and minus and plus under it at 56 px. A tap on the figure opens the keypad. */
function NumPlate({ kind, label, value, unit, note, step, at, onChange, onOpen }: {
  kind: 'weight' | 'reps'; label: string; value: number; unit: string; note?: string; step: number;
  /** which set this is: a new set shows its figure at once; only your own steps roll it */
  at: string; onChange: (v: number) => void; onOpen: () => void;
}) {
  const decimals = Number.isInteger(value) ? 0 : Number.isInteger(value * 10) ? 1 : 2;
  const chars = value.toFixed(decimals).length;
  const fit = chars <= 2 ? 1 : chars === 3 ? 0.78 : chars === 4 ? 0.6 : 0.48;
  return (
    <div className="plate ses-num" role="group" aria-label={label}>
      <button type="button" className="ses-num-fig" data-numeral={kind} style={{ ['--fit' as string]: fit }} onClick={onOpen} aria-label={`${label}, ${value} ${unit}${note ? ` ${note}` : ''}. Type a value`}>
        <Odometer key={at} value={value} decimals={decimals} group={false} speed="step" className="t-numeral-1 ses-fig" />
        <span className="ses-unit t-label">{unit}{note && <span className="ses-unit-note">{note}</span>}</span>
      </button>
      <div className="ses-keys">
        <button type="button" className="control ses-key" disabled={value <= 0} onClick={() => onChange(clamp50(+(value - step).toFixed(2)))} aria-label={`Decrease ${label}`}><Icon name="minus" size={22} /></button>
        <button type="button" className="control ses-key" disabled={value >= 50} onClick={() => onChange(clamp50(+(value + step).toFixed(2)))} aria-label={`Increase ${label}`}><Icon name="plus" size={22} /></button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- the form frame
const FORM_KEY = 'tempo.session.form';
/** The TV in a frame that folds to its 56 px strip. The choice is kept for this session (sessionStorage). */
function FormFrame({ sessionId, line, children, onOpen }: { sessionId: string; line: string; children: ReactNode; onOpen: (open: boolean) => void }) {
  const reduce = useReducedMotion();
  const [open, setOpen] = useState(() => { try { return sessionStorage.getItem(FORM_KEY) !== sessionId; } catch { return true; } });
  // folded away it is not laid out at all, so the TV asks for nothing
  const [gone, setGone] = useState(!open);
  useEffect(() => { onOpen(open); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  // a short screen shows the top of the TV; the window scrolls inside and its foot fades while there is more below
  const win = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    const el = win.current;
    if (!el || gone) return;
    const read = () => setMore(el.scrollTop + el.clientHeight < el.scrollHeight - 2);
    read();
    el.addEventListener('scroll', read, { passive: true });
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(read);
    ro?.observe(el);
    if (el.firstElementChild) ro?.observe(el.firstElementChild);
    return () => { el.removeEventListener('scroll', read); ro?.disconnect(); };
  }, [gone]);
  const toggle = () => {
    const next = !open;
    if (next) setGone(false);
    setOpen(next);
    try { if (next) sessionStorage.removeItem(FORM_KEY); else sessionStorage.setItem(FORM_KEY, sessionId); } catch { /* private mode */ }
  };
  return (
    <div className="ses-stage">
      <button type="button" className="plate ses-strip" aria-expanded={open} aria-controls="ses-tv" data-tv-toggle onClick={toggle}>
        <Icon name="film" size={20} className="shrink-0 text-concrete" />
        <span className="ses-strip-text">
          <span className="t-label">Tempo</span>
          <span className="t-body-2">{line}</span>
        </span>
        <span className="ses-strip-chev" aria-hidden="true"><Icon name="chevron-down" size={20} /></span>
      </button>
      <motion.div ref={win} id="ses-tv" className="ses-tv" data-more={more ? '' : undefined} initial={false} aria-hidden={!open}
        animate={open ? { opacity: 1, y: 0 } : { opacity: 0, y: reduce ? 0 : -8 }} transition={open ? tween('base', 'weight') : tween('fast', 'lift')}
        onAnimationComplete={() => { if (!open) setGone(true); }}
        style={{ display: gone ? 'none' : undefined, pointerEvents: open ? undefined : 'none' }}>
        {children}
      </motion.div>
    </div>
  );
}

// ---------------------------------------------------------------- strength block
function StrengthPanel({ block, session, index, total, onLogged, onAdvance, covered, head, clock }: {
  block: StrengthBlock; session: SessionLog; index: number; total: number; covered?: boolean;
  onLogged: (info: { i: number; s: number; set: SetLog; blockDone: boolean; roundDone: boolean }) => void; onAdvance: () => void;
  /** the header's text slot: the exercise names itself there */
  head: HTMLElement | null; clock: ReactNode;
}) {
  const logs = logsOf(block, session);
  const ns = nextSet(block, logs);
  const [focus, setFocus] = useState(ns?.i ?? 0);
  useEffect(() => { if (ns) setFocus(ns.i); }, [ns?.i, ns?.s]); // eslint-disable-line react-hooks/exhaustive-deps
  const [, setReplay] = useState(0);

  // the chip that was just logged: which exercise of the block, which set
  const [stamp, setStamp] = useState<{ i: number; s: number; at: number } | null>(null);
  const [phase, setPhase] = useState<'idle' | 'countdown' | 'set'>('idle');
  const [edit, setEdit] = useState<{ log: ExerciseLog; idx: number } | null>(null);
  const [pad, setPad] = useState<'weight' | 'reps' | null>(null);
  const [tvOpen, setTvOpen] = useState(true);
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

  const cold = useStore((s) => vibeOf(s.settings) === 'cold');
  const logSet = useCallback(() => {
    if (setIdx < 0 || !cur) return;
    updateSet(ex.id, setIdx, { done: true });
    // the set-logged moment, all of it with the tap: the chip stamps and fills, the numerals hold still, one tap in
    // the hand, one sound, and the lamp surges once. The narrator speaks now and then (never more than every 25 s).
    haptic('medium');
    sound('set-logged');
    ambient.pulse('surge');
    if (cold) narrate('set', { gap: 25, when: 0.45 }); else say('set-complete');
    const at = Date.now();
    setStamp({ i: focus, s: setIdx, at });
    setTimeout(() => setStamp((x) => (x && x.at === at ? null : x)), STAMP_HOLD);
    setPhase('idle');
    const after = logsOf(block, getState().active!);
    const blockDone = !nextSet(block, after);
    // a round ends after the last exercise of a superset round, or any single-exercise set not followed by its drop set
    const roundDone = block.kind === 'single' ? !after[focus].sets[setIdx + 1]?.drop : focus === block.slots.length - 1 || !after[focus + 1]?.sets[setIdx];
    onLogged({ i: focus, s: setIdx, set: { ...cur, done: true }, blockDone, roundDone });
    if (!roundDone || (block.kind === 'single' && after[focus].sets[setIdx + 1]?.drop)) setReplay((r) => r + 1);
  }, [setIdx, cur, ex.id, block, focus, onLogged, cold]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, [role=dialog]')) return;
      if (e.key === 'Enter' && phase === 'set') { e.preventDefault(); logSet(); }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [phase, logSet]);

  // confirm in place first: the stamped chip keeps its row for a moment, even when a superset has already moved on
  const shown = stamp ? stamp.i : focus;
  const shownLog = logs[shown];
  const setLabel = allDone ? 'Done' : cur?.drop ? 'Drop set' : `Set ${setIdx + 1} of ${working}`;

  return (
    <>
      {head && createPortal(
        <>
          <h1 className="t-heading">{ex.name}</h1>
          <p className="ses-meta"><span className="t-data">{setLabel}</span>{clock}</p>
        </>, head)}

      <FormFrame sessionId={session.id} line={tempoText(tempo)} onOpen={setTvOpen}>
        <VideoPrint key={slot.exerciseId} id={slot.exerciseId} tempo={tempo} suspended={covered || phase !== 'idle' || !tvOpen} compact />
      </FormFrame>

      <div className="ses-dock">
        {block.kind === 'superset' && (
          <div className="seg" role="tablist" aria-label="Superset exercise">
            {block.slots.map((s, i) => (
              <button key={s.exerciseId} type="button" role="tab" aria-selected={focus === i} onClick={() => { setFocus(i); setReplay((r) => r + 1); }}
                className="seg-item min-h-[44px] min-w-0 truncate px-3">
                <span className="t-data mr-1.5 opacity-70">{block.group}{i + 1}</span>{EXERCISES[s.exerciseId].short}
              </button>
            ))}
          </div>
        )}
        {cur && !allDone && <p className="ses-coach">{beatLine(slot, prev, setIdx, cur, today())}</p>}
        {rec.stage !== 'load' && <p className="t-label">{STAGE_LABEL[rec.stage]} this session</p>}

        <SetChips log={shownLog} current={shown === focus ? setIdx : -1} stamped={stamp} onEdit={(i) => setEdit({ log: shownLog, idx: i })} />

        {allDone ? (
          <div className="plate ses-done">
            <span className="ses-done-mark"><Icon name="check" size={24} stamp /></span>
            <div className="min-w-0">
              <p className="t-display-3">{block.kind === 'superset' ? 'Superset done' : 'Exercise done'}</p>
              <p className="ses-facts t-data mt-1.5 text-concrete"><span>{working} × {repStr(slot.reps)}{ex.perSide ? ' each side' : ''}</span><span>rest {slot.rest} s</span></p>
            </div>
          </div>
        ) : cur && (
          <div className="ses-nums" data-solo={bw ? '' : undefined}>
            {!bw && (
              <NumPlate kind="weight" label="Weight" value={cur.weight} unit="lb" note={ex.load === 'pair' ? 'each' : undefined} step={5} at={`${ex.id}:${setIdx}`}
                onChange={(v) => updateWeight(ex.id, setIdx, v)} onOpen={() => setPad('weight')} />
            )}
            <NumPlate kind="reps" label="Reps" value={cur.reps} unit="reps" note={ex.perSide ? 'each side' : undefined} step={1} at={`${ex.id}:${setIdx}`}
              onChange={(v) => updateSet(ex.id, setIdx, { reps: Math.round(v) })} onOpen={() => setPad('reps')} />
          </div>
        )}
      </div>

      {/* the one action: one slot, 64 px, above the safe area. Its label changes; it never moves. */}
      <div className="ses-bar">
        {allDone
          ? <Button variant="primary" size="lg" breathe {...sharedTo('start')} onClick={onAdvance}>{index + 1 < total ? 'Next exercise' : 'Finish session'}</Button>
          : <Button variant="primary" size="lg" icon="check" breathe {...sharedTo('start')} onClick={logSet}>Log set {setIdx + 1}</Button>}
      </div>

      <Sheet open={!!edit} onClose={() => setEdit(null)} title={edit ? `Edit set ${edit.idx + 1}` : 'Edit set'}>
        {edit && <EditSet log={logsOf(block, getState().active ?? session)[block.slots.findIndex((s) => s.exerciseId === edit.log.exerciseId)]} idx={edit.idx} onClose={() => setEdit(null)} />}
      </Sheet>
      <Keypad open={pad === 'weight' && !!cur && !bw} title="Weight" unit={ex.load === 'pair' ? 'lb each' : 'lb'} value={cur?.weight ?? 0} step={5} max={50} decimal
        onCommit={(v) => updateWeight(ex.id, setIdx, v)} onClose={() => setPad(null)} />
      <Keypad open={pad === 'reps' && !!cur} title="Reps" unit={ex.perSide ? 'reps each side' : 'reps'} value={cur?.reps ?? 0} step={1} max={50}
        onCommit={(v) => updateSet(ex.id, setIdx, { reps: Math.round(v) })} onClose={() => setPad(null)} />
    </>
  );
}

// ---------------------------------------------------------------- screen
export default function Workout() {
  const session = useStore((s) => s.active);
  // the screen stays on while a session runs (no unlocking the phone between sets)
  useWakeLock(!!session);
  // a record must never wait for its medal: the turntables are fetched once a session is open, never at launch
  const live = !!session;
  useEffect(() => { if (live) warmMedals(); }, [live]);
  // Cold Open vibe: warm the blade (PR, finish) and the session's sounds in the background, so every moment lands on time
  useEffect(() => {
    if (vibeOf(getState().settings) !== 'cold') return;
    const t = setTimeout(() => { prefetch(['click', 'strike', 'tick', 'low', 'hit', 'slash', 'set-logged', 'rest-tick', 'rest-done']); }, 2500);
    return () => clearTimeout(t);
  }, []);
  const [rest, setRest] = useState<RestState | null>(null);
  const [pr, setPr] = useState<PR | null>(null);
  const [prSeen] = useState(() => new Set<string>());
  const [finishOpen, setFinishOpen] = useState(false);
  // discard is destructive: the first tap arms it, the second does it
  const [armed, setArmed] = useState(false);
  const [head, setHead] = useState<HTMLElement | null>(null);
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
    const upNext = (id: string, name: string, facts: string[], beat: string): RestState['next'] => ({ id, name, facts, line: facts.join(', '), beat });
    const after = nextSet(block, logsOf(block, live));
    if (after) {
      const ns = block.slots[after.i], nl = logsOf(block, live)[after.i];
      next = upNext(ns.exerciseId, EXERCISES[ns.exerciseId].name,
        [nl.sets[after.s].drop ? 'Drop set' : `Set ${after.s + 1} of ${nl.sets.filter((x) => !x.drop).length}`, ...(EXERCISES[ns.exerciseId].load === 'bodyweight' ? [] : [`${nl.sets[after.s].weight} lb`]), `${repStr(ns.reps)} reps`],
        beatLine(ns, slotHistory(ns, live.id)[0], after.s, nl.sets[after.s], today()));
    } else {
      const nb = blocks[cursor + 1];
      if (nb && nb.kind !== 'cardio') {
        const ns = nb.slots[0], nl = logsOf(nb, live)[0];
        next = upNext(ns.exerciseId, EXERCISES[ns.exerciseId].name,
          [`${nl.sets.filter((x) => !x.drop).length} × ${repStr(ns.reps)}`, EXERCISES[ns.exerciseId].load === 'bodyweight' ? 'bodyweight' : `${nl.sets[0].weight} lb`],
          beatLine(ns, slotHistory(ns, live.id)[0], 0, nl.sets[0], today()));
      } else if (nb && nb.kind === 'cardio') {
        next = upNext(nb.cardio.demo, nb.cardio.name, [`${nb.cardio.minutes} min`], nb.cardio.details[0]);
      }
      if (!nb) return; // last set of the session: no rest needed
    }
    const endsAt = Date.now() + slot.rest * 1000;
    const state: RestState = { endsAt, total: slot.rest, next, logged: { exerciseId: ex.id, idx: info.s, rir: info.set.rir, label: `${ex.short}, set ${info.s + 1}` } };
    // the cut to rest: the clock is already running behind the edge. A new best takes the screen by itself.
    setTimeout(() => (p ? setRest(state) : cutTo(() => setRest(state))), reveal);
  }, [session, block, blocks, cursor, prSeen]);
  // back to the set: the same edge, the other way
  const endRest = useCallback(() => cutTo(() => setRest(null), true), []);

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
  const blockPart = (b: Block) => {
    if (b.kind === 'cardio') return session.cardioDone.includes(b.cardio.id) ? 1 : 0;
    const sets = logsOf(b, session).flatMap((l) => l.sets);
    return sets.length ? sets.filter((x) => x.done).length / sets.length : 0;
  };
  const closeFinish = () => { setFinishOpen(false); setArmed(false); };
  // the store changes inside the cut (navigate's `before`), so the page you leave is captured as it stood
  const finish = () => {
    const any = done > 0 || session.cardioDone.length > 0;
    closeFinish();
    navigate(any ? `/summary/${encodeURIComponent(session.id)}` : '/', { before: () => { finishSession(); } });
  };
  const leave = () => { closeFinish(); navigate('/'); };
  const discard = () => { closeFinish(); navigate('/', { before: discardSession }); };
  const clock = <span className="t-data-s"><span className="sr-only">Elapsed </span>{mmss((now - session.startedAt) / 1000)}</span>;
  const advance = () => (cursor + 1 < blocks.length ? go(cursor + 1) : setFinishOpen(true));

  return (
    <div className="ses">
      {/* while resting, the page steps aside so the wall shows behind the clock */}
      <div className="ses-page" data-away={rest ? '' : undefined}>
        <header className="ses-head gutter">
          <div className="ses-head-row">
            <div ref={setHead} className="ses-head-text" />
            <Button variant="secondary" size="sm" onClick={() => setFinishOpen(true)}>Finish</Button>
          </div>
          <nav aria-label="Exercises" className="ses-segs">
            {blocks.map((b, i) => (
              <button key={i} type="button" onClick={() => go(i)} aria-current={i === cursor ? 'step' : undefined} aria-label={`${i + 1}. ${blockName(b)}${blockDone(b) ? ', done' : ''}`}
                data-state={blockDone(b) ? 'done' : undefined} className="ses-seg hit">
                <span><i style={{ ['--f' as string]: blockPart(b) }} /></span>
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
            className="ses-block gutter"
          >
            {block.kind === 'cardio'
              ? <CardioPanel c={block.cardio} session={session} head={head} clock={clock} last={cursor + 1 >= blocks.length} onAdvance={advance} />
              : <StrengthPanel block={block} session={session} index={cursor} total={blocks.length} onLogged={onLogged} covered={!!rest || !!pr} onAdvance={advance} head={head} clock={clock} />}
          </motion.div>
        </AnimatePresence>
      </div>

      {rest && <RestScreen rest={rest} onChange={setRest} onEnd={endRest} onRir={(v) => updateSet(rest.logged.exerciseId, rest.logged.idx, { rir: v })} />}
      <AnimatePresence>{pr && <PRMoment pr={pr} onDone={() => setPr(null)} />}</AnimatePresence>

      {/* one exit. The session stays visible behind the sheet; discard asks twice. */}
      <Sheet open={finishOpen} onClose={closeFinish} title={day.title}>
        <div className="fin-ledger">
          <div><span className="t-label">Sets logged</span><span><span className="t-numeral-3">{done}</span><span className="t-label"> of {total}</span></span></div>
          <div><span className="t-label">Time</span><span><span className="t-numeral-3">{Math.round((now - session.startedAt) / 60000)}</span><span className="t-label"> min</span></span></div>
        </div>
        {done < total && <p className="t-body-2 mt-3 text-concrete">{total - done} sets not logged. They won't count toward progression.</p>}
        <div className="fin-actions">
          <Button variant="primary" size="lg" icon="check" onClick={finish}>Finish session</Button>
          <Button variant="secondary" onClick={leave}>Leave for now</Button>
          <Button variant="destructive" confirm={armed} data-haptic={armed ? 'heavy' : 'warning'} onClick={armed ? discard : () => setArmed(true)}>{armed ? 'Discard. Nothing is saved.' : 'Discard session'}</Button>
        </div>
      </Sheet>
    </div>
  );
}
