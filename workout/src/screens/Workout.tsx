// THE SESSION (DESIGN.md section 8: the numerals; logging a set stamps the chip and cuts to rest).
// One screen that does not scroll on a phone: a header (name, set, the running clock, one segment per exercise),
// the form frame (the TV, in whatever room is left, or folded to its strip), the coach line, the set chips, two
// numerals, the quiet way out, and one lit bar in one slot: Log set, Next exercise, I'm ready. Layout and states
// live in ./session.css. The logging calls, their order and their timers are the ones this screen has always had.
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
import { recordWords } from '../lib/summaryCard';
import { CardioPanel } from '../workout/CardioPanel';
import { Keypad } from '../workout/Keypad';
import { type StrengthBlock, beatLine, firstOpen, nextSet, tempoText } from '../workout/plan';
import { PRMoment, warmMedals } from '../workout/PRMoment';
import { RestScreen, type RestState } from '../workout/RestScreen';
import { haptic } from '../motion/haptics';
import { Odometer } from '../motion/Odometer';
import { type CutKind, runCut, sharedTo, useAfterCut } from '../motion/route';
import { ms, spring, tween } from '../motion/tokens';
import { vibeOf } from '../logic/storage';
import { narrate, prefetch } from '../lib/vibe';
import './session.css';

const mmss = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;
const repStr = (r: [number, number]) => (r[0] === r[1] ? `${r[0]}` : `${r[0]}–${r[1]}`);
const blockName = (b: Block) => (b.kind === 'cardio' ? b.cardio.name : b.kind === 'superset' ? `Superset ${b.group}` : EXERCISES[b.slots[0].exerciseId].short);
const logsOf = (b: StrengthBlock, s: SessionLog) => b.slots.map((x) => s.exercises.find((e) => e.exerciseId === x.exerciseId)!);
const num = (n: number) => String(+n.toFixed(2));

function useNow(ms: number, on: boolean) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { if (!on) return; const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t); }, [ms, on]);
  return now;
}

/** How long a logged chip wears its notch, and keeps the row (a superset moves to its partner after this): 600 ms. */
const STAMP_HOLD = ms.settle + ms.base;
/** the size a stamped chip lands from */
const STAMP_FROM = 1.08;
/** The armed discard ignores taps this long, so the second tap of a double tap can never take it. A guard, not a motion. */
const ARM_HOLD = 700;

/** Mounted one frame after its parent when the parent mounts under a cut: what is closed or out of sight stays out of the cut. */
function Later({ children }: { children: ReactNode }) {
  return useAfterCut() ? <>{children}</> : null;
}

let inpage = 0;
/** The three cuts inside this page: into rest (the blade, forward), back to the set, and on to the next exercise. */
const CUTS: Record<'rest' | 'back' | 'on', { kind: CutKind; dir: 1 | -1; blade: boolean }> = {
  rest: { kind: 'session', dir: 1, blade: true },
  back: { kind: 'pop', dir: -1, blade: false },
  on: { kind: 'push', dir: 1, blade: false },
};
/**
 * A decision on this page (into rest, back to the set, on to the next exercise) is a cut, like a change of route:
 * the page as it stood is wiped away by the edge and the new state is complete behind it (src/motion/route.tsx).
 * Under reduced motion, or with the page hidden, the change is made at once.
 */
function cutTo(change: () => void, how: keyof typeof CUTS = 'rest') {
  const root = document.documentElement;
  const mine = ++inpage;
  // while the edge travels the page under it is already the new one: let taps reach it (session.css)
  root.dataset.cutInpage = '';
  window.setTimeout(() => { if (mine === inpage) delete root.dataset.cutInpage; }, ms.settle + 2 * ms.instant);
  runCut(CUTS[how], () => flushSync(change), { from: '/workout', to: '/workout', shared: 'none' });
}

// ---------------------------------------------------------------- the set chips
/** A set as it was logged, in the one form: `35 lb × 10` (a bodyweight set is `10 reps`). The unit is a step down. */
function SetFig({ s, bw }: { s: SetLog; bw: boolean }) {
  return bw
    ? <span className="ses-chip-fig" aria-hidden="true">{s.reps}<span className="ses-chip-u">reps</span></span>
    : <span className="ses-chip-fig" aria-hidden="true">{s.drop && <span className="ses-chip-d">D</span>}{num(s.weight)}<span className="ses-chip-u">lb</span><span className="ses-chip-x">×</span>{s.reps}</span>;
}
/** The width of a logged chip's figures in `ch` of the chip's mono face: the digits and the ×, and about 2.5 ch for
 *  the unit (a step down, in the text face) and the space around it; `35 lb × 10` is 7.5 ch (60 px at 13 px). */
const figLen = (s: SetLog, bw: boolean) => (bw ? String(s.reps).length + 3 : num(s.weight).length + String(s.reps).length + 3.5 + (s.drop ? 1.5 : 0));

/**
 * One row of equal cells (two even rows when a cell cannot hold its set; session.css). A logged set is iron with its
 * figures in bone; the set you are on is an open bone outline; the rest are numbered. The set just logged is set down
 * a size up with a notch cut through its corner; the record set keeps the seal there.
 */
function SetChips({ log, current, stamped, onEdit }: { log: ExerciseLog; current: number; stamped: { s: number; at: number } | null; onEdit: (i: number) => void }) {
  const reduce = useReducedMotion();
  const bw = EXERCISES[log.exerciseId].load === 'bodyweight';
  const row = useRef<HTMLOListElement>(null);
  // the record: the first logged set of this exercise that beats everything before this session (as the session saw it)
  const seal = useMemo(() => log.sets.findIndex((s) => s.done && !!prFor(getState().sessions, log.exerciseId, s)), [log]);
  // the cells are sized for the widest set the row will hold once logged, so logging never reflows it
  const len = Math.max(...log.sets.map((s) => figLen(s, bw)));
  // the logged set is stamped: it lands a size up and is set down, already filled (before the first paint)
  useLayoutEffect(() => {
    const el = stamped && !reduce ? row.current?.children[stamped.s] : null;
    if (!(el instanceof HTMLElement)) return;
    const run = animate(el, { scale: [STAMP_FROM, 1] }, spring.stamp);
    return () => run.stop();
  }, [stamped?.at]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <ol ref={row} className="ses-chips" aria-label="Sets"
      style={{ ['--n' as string]: log.sets.length, ['--half' as string]: Math.ceil(log.sets.length / 2), ['--len' as string]: len }}>
      {log.sets.map((s, i) => {
        const now = i === current;
        return (
          <li key={i}>
            <button type="button" onClick={() => s.done && onEdit(i)} disabled={!s.done} aria-current={now ? 'step' : undefined}
              data-stamped={s.done && stamped?.s === i ? '' : undefined}
              className={`ses-chip t-data ${s.done ? 'control is-done' : now ? 'is-current' : 'is-pending'}`}>
              <span className="sr-only">Set {i + 1}{s.drop ? ', drop' : ''}{s.done ? `, ${bw ? `${s.reps} reps` : `${num(s.weight)} lb × ${s.reps}`}${i === seal ? ', a record' : ''}, edit` : now ? ', this set' : ', not done'}</span>
              {s.done ? <SetFig s={s} bw={bw} /> : <span aria-hidden="true">{s.drop ? 'Drop' : i + 1}</span>}
              {s.done && (i === seal
                ? <Icon name="seal" size={16} weight="fill" className="ses-seal" stamp={stamped?.s === i} />
                : <i className="ses-notch" aria-hidden="true" />)}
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
/**
 * A figure over its one unit line, and minus and plus under it at 56 px (DESIGN.md section 4, the stepper). A tap on
 * the figure opens the keypad. The figure's box ends 12 px above the steppers, so a high tap on minus is still minus.
 */
function NumPlate({ kind, label, value, unit, step, at, onChange, onOpen }: {
  kind: 'weight' | 'reps'; label: string; value: number;
  /** the whole unit line: "lb each", "reps each side" */
  unit: string; step: number;
  /** which set this is: a new set shows its figure at once; only your own steps roll it */
  at: string; onChange: (v: number) => void; onOpen: () => void;
}) {
  const decimals = Number.isInteger(value) ? 0 : Number.isInteger(value * 10) ? 1 : 2;
  const chars = value.toFixed(decimals).length;
  const fit = chars <= 2 ? 1 : chars === 3 ? 0.78 : chars === 4 ? 0.6 : 0.48;
  return (
    <div className="plate ses-num" role="group" aria-label={label}>
      <button type="button" className="ses-num-fig" data-numeral={kind} style={{ ['--fit' as string]: fit }} onClick={onOpen} aria-label={`${label}, ${value} ${unit}. Type a value`}>
        <span className="ses-fig-line"><Odometer key={at} value={value} decimals={decimals} group={false} speed="step" className="t-numeral-1 ses-fig" /></span>
        <span key={unit} className="ses-unit">{unit}</span>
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
/** The hand's choice for this session: `id` is a fold (as older builds kept it), `id:open` an open. */
const handOf = (id: string): 'open' | 'shut' | null => {
  try { const v = sessionStorage.getItem(FORM_KEY); return v === id ? 'shut' : v === `${id}:open` ? 'open' : null; } catch { return null; }
};
/**
 * The TV in a frame that folds to its 56 px strip. It is open until the session's first set is logged and folded
 * after it; a fold or an open by hand wins, and is kept for this session (sessionStorage). Folded, the strip carries
 * the tempo; open, the TV's own ring does.
 */
function FormFrame({ sessionId, line, logged, settled, children, onOpen }: {
  sessionId: string; line: string;
  /** the session has a logged set */
  logged: boolean;
  /** the fold can happen unseen or as part of a move already under way (not in the middle of a stamp) */
  settled: boolean;
  children: ReactNode; onOpen: (open: boolean) => void;
}) {
  const reduce = useReducedMotion();
  const [hand, setHand] = useState(() => handOf(sessionId));
  // once the session has a set, the frame folds, but never in the middle of a stamp
  const [auto, setAuto] = useState(!logged);
  useEffect(() => { if (logged && settled) setAuto(false); else if (!logged) setAuto(true); }, [logged, settled]);
  const open = hand ? hand === 'open' : auto;
  // folded away it is not laid out at all, so the TV asks for nothing
  const [gone, setGone] = useState(!open);
  useEffect(() => { if (open) setGone(false); onOpen(open); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  // the TV and the window's measuring wait until the cut that brought the session in has started
  const past = useAfterCut();
  // a short screen shows the top of the TV; the window scrolls inside and its foot fades while there is more below
  const win = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    const el = win.current;
    if (!el || gone || !past) return;
    const read = () => setMore(el.scrollTop + el.clientHeight < el.scrollHeight - 2);
    read();
    el.addEventListener('scroll', read, { passive: true });
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(read);
    ro?.observe(el);
    if (el.firstElementChild) ro?.observe(el.firstElementChild);
    return () => { el.removeEventListener('scroll', read); ro?.disconnect(); };
  }, [gone, past]);
  const toggle = () => {
    const next = !open;
    if (next) setGone(false);
    setHand(next ? 'open' : 'shut');
    try { sessionStorage.setItem(FORM_KEY, next ? `${sessionId}:open` : sessionId); } catch { /* private mode */ }
  };
  return (
    <div className="ses-stage">
      <button type="button" className="plate ses-strip" aria-expanded={open} aria-controls="ses-tv" data-tv-toggle onClick={toggle}>
        <Icon name="ticks" size={20} className="shrink-0 text-concrete" />
        {/* a new label, not a moved one: open it is the TV's name, folded it carries the tempo */}
        <span key={open ? 'open' : 'shut'} className="ses-strip-text">
          <span className="ses-strip-name">Form</span>
          {!open && <span className="t-body-2">{line}</span>}
        </span>
        <span className="ses-strip-chev" aria-hidden="true"><Icon name="chevron-down" size={20} /></span>
      </button>
      <motion.div ref={win} id="ses-tv" className="ses-tv" data-more={more ? '' : undefined} initial={false} aria-hidden={!open}
        animate={open ? { opacity: 1, y: 0 } : { opacity: 0, y: reduce ? 0 : -8 }} transition={open ? tween('base', 'weight') : tween('fast', 'lift')}
        onAnimationComplete={() => { if (!open) setGone(true); }}
        style={{ display: gone && !open ? 'none' : undefined, pointerEvents: open ? undefined : 'none' }}>
        {past && children}
      </motion.div>
    </div>
  );
}

// ---------------------------------------------------------------- strength block
function StrengthPanel({ block, session, index, total, onLogged, onAdvance, covered, head, clock, exit }: {
  block: StrengthBlock; session: SessionLog; index: number; total: number; covered?: boolean;
  onLogged: (info: { i: number; s: number; set: SetLog; blockDone: boolean; roundDone: boolean }) => void; onAdvance: () => void;
  /** the header's text slot: the exercise names itself there */
  head: HTMLElement | null; clock: ReactNode;
  /** the quiet way out, in its own row above the bar */
  exit: ReactNode;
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
  const last = index + 1 >= total;
  const logged = session.exercises.some((e) => e.sets.some((x) => x.done));

  return (
    <>
      {head && createPortal(
        <>
          <h1 className="t-heading">{ex.name}</h1>
          <p className="ses-meta"><span className="t-data">{setLabel}</span>{clock}</p>
        </>, head)}

      {/* the first logged set folds the frame: under the rest that follows it, or as a superset moves to its partner */}
      <FormFrame sessionId={session.id} line={tempoText(tempo)} logged={logged} settled={!!covered || (block.kind === 'superset' && !stamp)} onOpen={setTvOpen}>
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

        <SetChips log={shownLog} current={shown === focus ? setIdx : -1} stamped={stamp && stamp.i === shown ? stamp : null} onEdit={(i) => setEdit({ log: shownLog, idx: i })} />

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
              <NumPlate kind="weight" label="Weight" value={cur.weight} unit={ex.load === 'pair' ? 'lb each' : 'lb'} step={5} at={`${ex.id}:${setIdx}`}
                onChange={(v) => updateWeight(ex.id, setIdx, v)} onOpen={() => setPad('weight')} />
            )}
            <NumPlate kind="reps" label="Reps" value={cur.reps} unit={ex.perSide ? 'reps each side' : 'reps'} step={1} at={`${ex.id}:${setIdx}`}
              onChange={(v) => updateSet(ex.id, setIdx, { reps: Math.round(v) })} onOpen={() => setPad('reps')} />
          </div>
        )}
      </div>

      {/* the way out: quiet, in its own row, clear of the plates and of the bar. When the bar itself is the way out (the
          last block, done) the row keeps its place, empty, so nothing above it moves. */}
      <div className="ses-exit" data-away={allDone && last ? '' : undefined}>{exit}</div>

      {/* the one action: one slot, 64 px, above the safe area. Its label changes; it never moves. */}
      <div className="ses-bar">
        {allDone
          ? <Button variant="primary" size="lg" breathe {...sharedTo('start')} onClick={onAdvance}>{last ? 'Finish session' : 'Next exercise'}</Button>
          : <Button variant="primary" size="lg" icon="check" breathe {...sharedTo('start')} onClick={logSet}>Log set {setIdx + 1}</Button>}
      </div>

      {/* closed until asked for: none of it is in the cut that brings the session in */}
      <Later>
        <Sheet open={!!edit} onClose={() => setEdit(null)} title={edit ? `Edit set ${edit.idx + 1}` : 'Edit set'}>
          {edit && <EditSet log={logsOf(block, getState().active ?? session)[block.slots.findIndex((s) => s.exerciseId === edit.log.exerciseId)]} idx={edit.idx} onClose={() => setEdit(null)} />}
        </Sheet>
        <Keypad open={pad === 'weight' && !!cur && !bw} title="Weight" unit={ex.load === 'pair' ? 'lb each' : 'lb'} value={cur?.weight ?? 0} step={5} max={50} decimal
          onCommit={(v) => updateWeight(ex.id, setIdx, v)} onClose={() => setPad(null)} />
        <Keypad open={pad === 'reps' && !!cur} title="Reps" unit={ex.perSide ? 'reps each side' : 'reps'} value={cur?.reps ?? 0} step={1} max={50}
          onCommit={(v) => updateSet(ex.id, setIdx, { reps: Math.round(v) })} onClose={() => setPad(null)} />
      </Later>
    </>
  );
}

// ---------------------------------------------------------------- one block at a time
/**
 * The block on screen. A swipe or a segment slides it (base, weight); a move made inside a cut (`still` changes) swaps
 * it outright, since the cut is already the transition. The swipe is armed a frame after the block mounts under a
 * cut, so measuring for it never lands in the cut's commit.
 */
function BlockStage({ cursor, dir, go, children }: { cursor: number; dir: number; go: (i: number) => void; children: ReactNode }) {
  const reduce = useReducedMotion();
  const past = useAfterCut();
  return (
    <AnimatePresence mode="wait" initial={false} custom={dir}>
      <motion.div
        key={cursor} custom={dir}
        initial={reduce ? { opacity: 0 } : { opacity: 0, x: 24 * dir }} animate={{ opacity: 1, x: 0, transition: tween('base', 'weight') }} exit={reduce ? { opacity: 0, transition: tween('instant') } : { opacity: 0, x: -12 * dir, transition: tween('instant', 'lift') }}
        drag={reduce || !past ? false : 'x'} dragConstraints={{ left: 0, right: 0 }} dragElastic={0.18} dragDirectionLock dragSnapToOrigin
        onDragEnd={(_, info) => { if (info.offset.x < -90 || info.velocity.x < -600) go(cursor + 1); else if (info.offset.x > 90 || info.velocity.x > 600) go(cursor - 1); }}
        className="ses-block gutter"
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

// ---------------------------------------------------------------- screen
type Rest = RestState & {
  /** the block this rest closes: said above Up next ("Superset done") */
  done?: string;
  /** the block to go on to when the rest ends */
  to?: number;
};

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
  const [rest, setRest] = useState<Rest | null>(null);
  const [pr, setPr] = useState<PR | null>(null);
  const [prSeen] = useState(() => new Set<string>());
  // a record takes the screen once a block at most (keyed by block): later ones, and rep records, are the chip's seal
  const [tookOver] = useState(() => new Set<number>());
  const [finishOpen, setFinishOpen] = useState(false);
  // discard is destructive: the first tap arms it (in its own row, never the bottom slot), the second does it
  const [armed, setArmed] = useState(false);
  const [holding, setHolding] = useState(false);
  const hold = useRef(0);
  // the header's text slot: made once and set into the header row by its ref, so the block can name itself there in
  // the same render that mounts the session (a slot found by a ref would cost the whole screen a second render)
  const [head] = useState(() => (typeof document === 'undefined' ? null : Object.assign(document.createElement('div'), { className: 'ses-head-text' })));
  const seat = useCallback((row: HTMLDivElement | null) => { if (row && head && head.parentNode !== row) row.appendChild(head); }, [head]);
  const now = useNow(1000, !!session);

  const day = session ? dayForSession(session) : null;
  const blocks = useMemo(() => (day ? blocksFor(day) : []), [day]);
  const cursor = session ? Math.min(session.cursor ?? 0, Math.max(0, blocks.length - 1)) : 0;
  const block = blocks[cursor];
  const [dir, setDir] = useState(1);
  // bumped by a move made inside a cut: the block is swapped, not slid
  const [still, setStill] = useState(0);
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
    // the screen is the record's only for the block's first record, and only for more weight or a stronger set
    const takeover = !!p && !tookOver.has(cursor) && recordWords(p, getState().sessions).type !== 'reps';
    if (p) { prSeen.add(ex.id); if (takeover) { tookOver.add(cursor); setTimeout(() => setPr(p), reveal); } }
    const isDropNext = block.kind === 'single' && logsOf(block, getState().active!)[0].sets[info.s + 1]?.drop;
    if (!info.roundDone || isDropNext) return;
    // rest, with a preview of what comes next
    const live = getState().active!;
    let next: RestState['next'] = null;
    let done: string | undefined, to: number | undefined;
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
      // the block is over: the rest says so, and its end goes straight on to what it announced
      done = block.kind === 'superset' ? 'Superset done' : 'Exercise done';
      to = cursor + 1;
    }
    const endsAt = Date.now() + slot.rest * 1000;
    const state: Rest = { endsAt, total: slot.rest, next, logged: { exerciseId: ex.id, idx: info.s, rir: info.set.rir, label: `${ex.short}, set ${info.s + 1}` }, done, to };
    // the cut to rest: the clock is already running behind the edge. A record that takes the screen covers it instead.
    setTimeout(() => (takeover ? setRest(state) : cutTo(() => setRest(state))), reveal);
  }, [session, block, blocks, cursor, prSeen, tookOver]);
  // the rest is over: back to the set, the same edge the other way; or, after a block, on to the next one in the same cut
  const restNow = useRef(rest);
  restNow.current = rest;
  const endRest = useCallback(() => {
    const to = restNow.current?.to;
    if (to === undefined) { cutTo(() => setRest(null), 'back'); return; }
    cutTo(() => { setRest(null); setStill((n) => n + 1); go(to); }, 'on');
  }, [go]);

  const disarm = () => { setArmed(false); setHolding(false); window.clearTimeout(hold.current); };
  useEffect(() => () => window.clearTimeout(hold.current), []);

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
  const closeFinish = () => { setFinishOpen(false); disarm(); };
  // the store changes inside the cut (navigate's `before`), so the page you leave is captured as it stood
  const finish = () => {
    const any = done > 0 || session.cardioDone.length > 0;
    closeFinish();
    navigate(any ? `/summary/${encodeURIComponent(session.id)}` : '/', { before: () => { finishSession(); } });
  };
  const leave = () => { closeFinish(); navigate('/'); };
  const discard = () => { closeFinish(); navigate('/', { before: discardSession }); };
  const arm = () => {
    setArmed(true); setHolding(true);
    window.clearTimeout(hold.current);
    hold.current = window.setTimeout(() => setHolding(false), ARM_HOLD);
  };
  // a running clock is live: amber (DESIGN.md, rule 1)
  const clock = <span className="t-data-s"><span className="sr-only">Elapsed </span>{mmss((now - session.startedAt) / 1000)}</span>;
  const advance = () => (cursor + 1 < blocks.length ? go(cursor + 1) : setFinishOpen(true));
  const exit = <Button variant="quiet" size="sm" onClick={() => setFinishOpen(true)}>Finish workout</Button>;

  return (
    <div className="ses">
      {/* while resting, the page steps aside so the wall shows behind the clock */}
      <div className="ses-page" data-away={rest ? '' : undefined}>
        <header className="ses-head gutter">
          <div ref={seat} className="ses-head-row" />
          {/* one segment per block: a 44 px target each, with its track in the middle, clear of the header row */}
          <nav aria-label="Exercises" className="ses-segs">
            {blocks.map((b, i) => (
              <button key={i} type="button" onClick={() => go(i)} aria-current={i === cursor ? 'step' : undefined} aria-label={`${i + 1}. ${blockName(b)}${blockDone(b) ? ', done' : ''}`}
                data-state={blockDone(b) ? 'done' : undefined} className="ses-seg">
                <span><i style={{ ['--f' as string]: blockPart(b) }} /></span>
              </button>
            ))}
          </nav>
        </header>

        <BlockStage key={still} cursor={cursor} dir={dir} go={go}>
          {block.kind === 'cardio'
            ? <CardioPanel c={block.cardio} session={session} head={head} clock={clock} last={cursor + 1 >= blocks.length} onAdvance={advance} exit={exit} />
            : <StrengthPanel block={block} session={session} index={cursor} total={blocks.length} onLogged={onLogged} covered={!!rest || !!pr} onAdvance={advance} head={head} clock={clock} exit={exit} />}
        </BlockStage>
      </div>

      {rest && <RestScreen rest={rest} done={rest.done} onChange={setRest} onEnd={endRest} onRir={(v) => updateSet(rest.logged.exerciseId, rest.logged.idx, { rir: v })} />}
      {/* the record can show the rest that is already running under it */}
      <AnimatePresence>{pr && <PRMoment pr={pr} onDone={() => setPr(null)} restEndsAt={rest?.endsAt ?? null} />}</AnimatePresence>

      {/* one exit. The session stays visible behind the sheet. Finish owns the bottom slot (where Log set is); discard
          is first and quiet, asks twice in its own row, and its confirm cannot be taken for 700 ms. */}
      <Later>
        <Sheet open={finishOpen} onClose={closeFinish} title={day.title}>
          <div className="fin-ledger">
            <div><span className="t-label">Sets logged</span><span><span className="t-numeral-3">{done}</span><span className="t-label"> of {total}</span></span></div>
            <div><span className="t-label">Time</span><span><span className="t-numeral-3">{Math.round((now - session.startedAt) / 60000)}</span><span className="t-label"> min</span></span></div>
          </div>
          {done < total && <p className="t-body-2 mt-3 text-concrete">{total - done} sets not logged. They won’t count toward progression.</p>}
          <div className="fin-actions">
            <div className="fin-discard">
              {armed
                ? <Button key="confirm" variant="destructive" confirm autoFocus aria-disabled={holding || undefined} data-hold={holding ? '' : undefined} data-haptic="heavy"
                    onClick={() => { if (!holding) discard(); }}>Discard. Nothing is saved.</Button>
                : <Button key="ask" variant="quiet" size="sm" data-haptic="warning" onClick={arm}>Discard session</Button>}
            </div>
            <Button variant="secondary" onClick={leave}>Leave for now</Button>
            <Button variant="primary" size="lg" icon="check" onClick={finish}>Finish session</Button>
          </div>
        </Sheet>
      </Later>
    </div>
  );
}
