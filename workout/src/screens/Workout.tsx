// THE SESSION (DESIGN.md section 8: the numerals; logging a set stamps the chip and cuts to rest).
// One screen that does not scroll on a phone: a header (name, set, the running clock, one segment per exercise),
// the form frame (the TV, where the room the dock leaves shows it whole, or folded to its strip), the coach line, the
// set chips, two numerals, the quiet way out, and one lit bar in one slot: Log set, Next exercise, I'm ready. Layout
// and states live in ./session.css. The logging calls, their order and their timers are the ones this screen has
// always had.
//
// Logging a set, from the finger down (DESIGN.md section 6: confirm in place, then move):
//   pointer down   the chip fills (bone for one frame, then iron with its figures) and the blade's 2 px --cut strike is
//                  drawn over its corner (`instant`), whole from then until the move; the bar takes no other tap
//   the tap        the set is stored, the chip is stamped (spring.stamp), one tap in the hand. Nothing else runs in
//                  that task. The whole card holds the logged set for `fast`, the bar held down under it.
//   the next task  the set-logged sound, the lamp, the record check; the rest (standing unseen in the page since the
//                  session opened) takes this rest's words while the card holds
//   `fast` later   one move: the blade cuts into rest (the clock counting from the tap; the cut only shows the rest,
//                  and is asked for a frame or two early so that its edge leaves on time, never before the strike is
//                  whole), or the record takes the screen over the rest, or a superset moves to its partner in one
//                  motion on one clock (the thumb slides; the name, the chips, the figures and their units are the
//                  partner's from that frame, stated, never rolled).
//   then           the bottom slot takes its next tap as soon as the next state has arrived: the rest once the cut's
//                  edge has passed, the partner once its move has ended (`fast` and `base` from the tap). Until then
//                  the bar stays pressed, so it never reads as armed while it takes no tap.
// Nothing on that path adds or removes elements in the frames that must be quick (one added anywhere restyles the
// whole document in this app): the chips keep one set of elements whatever they show, a pair keeps a TV for each of
// its exercises, and the rest is shown and hidden, never mounted under a cut.
import { type ComponentProps, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject, memo, startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { Transition } from 'framer-motion';
import { createPortal, flushSync } from 'react-dom';
import { ambient } from '../ambient';
import { Icon } from '../components/Icon';
import { Button, Label, SetText, Sheet } from '../components/ui';
import { EXERCISES, dayForSession } from '../data/program';
import type { ExerciseLog, SessionLog, SetLog, Tempo } from '../data/types';
import { fmtShort, fmtWeekday } from '../logic/dates';
import { type PR, e1rm, prFor } from '../logic/motivation';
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
import { Keypad, Pad } from '../workout/Keypad';
import { type StrengthBlock, beatLine, firstOpen, nextSet, tempoText } from '../workout/plan';
import { PRMoment, warmMedals } from '../workout/PRMoment';
import { NO_REST, RestScreen, type RestState, type RestView, type SetSpec } from '../workout/RestScreen';
import { haptic } from '../motion/haptics';
import { Odometer } from '../motion/Odometer';
import { axisLock, createVelocity, rubberBand, swipeStep } from '../motion/physics';
import { type CutKind, afterCut, cutRemaining, cutRunning, runCut, sharedTo, useAfterCut } from '../motion/route';
import { CUT_ANGLE, cssEase, ms, reducedMotion, spring } from '../motion/tokens';
import { vibeOf } from '../logic/storage';
import { narrate, prefetch } from '../lib/vibe';
import './session.css';

const mmss = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;
const repStr = (r: [number, number]) => (r[0] === r[1] ? `${r[0]}` : `${r[0]}–${r[1]}`);
const blockName = (b: Block) => (b.kind === 'cardio' ? b.cardio.name : b.kind === 'superset' ? `Superset ${b.group}` : EXERCISES[b.slots[0].exerciseId].short);
const logsOf = (b: StrengthBlock, s: SessionLog) => b.slots.map((x) => s.exercises.find((e) => e.exerciseId === x.exerciseId)!);
const num = (n: number) => String(+n.toFixed(2));
/** A set or a prescription for an exercise, in the one form (SetText, DESIGN.md section 2): its load (per dumbbell
 *  where it takes a pair, none at bodyweight), the reps (per side where it goes one side at a time), the sets. */
const specFor = (exerciseId: string, weight: number, reps: number | string, sets?: number): SetSpec => {
  const ex = EXERCISES[exerciseId];
  return { weight: ex.load === 'bodyweight' ? null : weight, each: ex.load === 'pair', side: !!ex.perSide, reps, sets };
};
/** The same in words, in the same order (load, then reps, then sets), for what is read rather than seen. */
const specWords = ({ weight, each, side, reps, sets }: SetSpec) =>
  `${weight ? `${num(weight)} lb${each ? ' each' : ''} × ${reps}` : sets ? `Bodyweight × ${reps}` : `${reps} reps`}${side ? ' each side' : ''}${sets ? `, ${sets} ${sets === 1 ? 'set' : 'sets'}` : ''}`;
/** A day logged after the fact says so where the running clock would stand: "Logging for Mon, Nov 30". */
const loggingFor = (date: string) => `Logging for ${fmtWeekday(date)}, ${fmtShort(date)}`;

function useNow(every: number, on: boolean) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { if (!on) return; const t = setInterval(() => setNow(Date.now()), every); return () => clearInterval(t); }, [every, on]);
  return now;
}

/** the size a stamped chip lands from */
const STAMP_FROM = 1.08;
/** The armed discard ignores taps this long, so the second tap of a double tap can never take it. A guard, not a motion. */
const ARM_HOLD = 700;
/** Finishing with sets still to log is a press and hold this long (600 ms), so a stray tap can never end a session. */
const HOLD_TO_FINISH = ms.settle + ms.base;
/** The bottom slot is never locked longer than this, whatever happens to the move that locked it. A guard. */
const LOCK_MAX = 2 * ms.cinematic;

/**
 * A spring from the tokens (src/motion/tokens.ts), sampled into one value a frame for the Web Animations API: the
 * offset from rest, starting at `from` with `velocity` (units a second), until it is within `rest` of still.
 */
function sampleSpring(sp: Transition, from: number, velocity = 0, rest = 0.1) {
  const { stiffness: k = 100, damping: c = 10, mass: m = 1 } = sp as { stiffness?: number; damping?: number; mass?: number };
  const dt = 0.001, frame = 1000 / 60;
  const values: number[] = [];
  let x = from, v = velocity, t = 0, next = 0;
  while (t < 2000) {
    if (t >= next) { values.push(x); next += frame; }
    v += ((-k * x - c * v) / m) * dt;
    x += v * dt;
    t += 1;
    if (Math.abs(x) < rest && Math.abs(v) < rest * 20) break;
  }
  values.push(0);
  return { values, duration: Math.max(frame, t) };
}
/** spring.stamp, sampled once: a seal hitting paper, 1.08 to 1 with one overshoot under 4%. The tap runs no solver. */
const STAMP = (() => {
  const s = sampleSpring(spring.stamp, STAMP_FROM - 1, 0, 2e-4);
  return { frames: s.values.map((x): Keyframe => ({ transform: `scale(${(1 + x).toFixed(4)})` })), duration: Math.round(s.duration) };
})();
/** The strike: the blade's 2 px line drawn across the chip's corner as the finger lands on Log set (cut, `instant`),
 *  held whole until the move, then lifted (lift, `fast`). A cut into rest pictures the page only once it is whole. */
const STRIKE_DRAW: Keyframe[] = [
  { transform: `rotate(${CUT_ANGLE}deg) scaleY(0)`, opacity: 1 },
  { transform: `rotate(${CUT_ANGLE}deg) scaleY(1)`, opacity: 1 },
];
/** a frame's margin on the strike's draw: an animation starts in the frame after it is asked for */
const FRAME = 17;

/**
 * A value a few small parts watch, without the screen drawing again when it changes: the bottom slot's state is read
 * by the bar, the rest's I'm ready and the guard; the set under the finger by the chips alone.
 */
type Cell<T> = { get: () => T; set: (v: T) => void; sub: (f: () => void) => () => void };
function cell<T>(first: T): Cell<T> {
  let v = first;
  const subs = new Set<() => void>();
  return {
    get: () => v,
    set: (next) => { if (Object.is(next, v)) return; v = next; subs.forEach((f) => f()); },
    sub: (f) => { subs.add(f); return () => { subs.delete(f); }; },
  };
}
const useCell = <T,>(c: Cell<T>) => useSyncExternalStore(c.sub, c.get, c.get);
/** Whether a cell holds `v`: the part that reads it draws again only when that answer changes. */
function useCellIs<T>(c: Cell<T>, v: T) {
  const is = useCallback(() => Object.is(c.get(), v), [c, v]);
  return useSyncExternalStore(c.sub, is, is);
}

/** Mounted one frame after its parent when the parent mounts under a cut: what is closed or out of sight stays out of the cut. */
function Later({ children }: { children: ReactNode }) {
  return useAfterCut() ? <>{children}</> : null;
}
/** What stays shut does not draw again when the page does: a closed sheet whose contents change with every logged set. */
const WhileShut = memo(function WhileShut({ children }: { open: boolean; children: ReactNode }) {
  return <>{children}</>;
}, (a, b) => !a.open && !b.open);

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

/** How long a frame takes on this device (ms), learned from the frames that pace each move (the first few are averaged,
 *  so the first move already knows a slow device). */
let frameMs = 1000 / 60;
let frameSamples = 0;
function learnFrame(dt: number) {
  const x = Math.min(100, Math.max(4, dt));
  frameSamples += 1;
  frameMs = frameSamples <= 4 ? (frameSamples === 1 ? x : frameMs + (x - frameMs) / frameSamples) : 0.75 * frameMs + 0.25 * x;
}
/** How long a cut asked for takes to start its edge (ms): the browser pictures the page in the frame it is asked in,
 *  makes the change, pictures it again and starts the edge in a later frame. At least two frames (three where frames
 *  are slow: each of those steps then takes one); learned from the cuts made so far, so a slow device asks for it that
 *  much earlier. */
let cutLag = 2 * frameMs;
const cutFrames = () => (frameMs > 25 ? 3 : 2) * frameMs;
type Pace = { raf: number; timer: number };
const unpace = (p: Pace) => { cancelAnimationFrame(p.raf); clearTimeout(p.timer); p.raf = 0; p.timer = 0; };
/**
 * Run `f` at `due` (Date.now() time), paced by frames rather than a timer (a timer fires late whenever the page is
 * busy, and a change made in a frame is drawn in that frame). With `cut`, `f` asks for a cut, and is run that much
 * earlier, so that the edge itself leaves at `due`: until it does, the page stands as it was. A cut is never asked for
 * before `whole` (a frame time, performance.now()): the page it pictures must have finished drawing what it shows (the
 * chip's strike). A hidden page has no frames; a timer stands in.
 */
function pace(p: Pace, due: number, f: () => void, cut = false, whole = 0) {
  unpace(p);
  let last = 0;
  const run = () => { unpace(p); f(); };
  const step = (t: number) => {
    if (last) learnFrame(t - last);
    last = t;
    const lead = cut ? Math.max(cutFrames(), cutLag) : 0;
    // the frame whose successor would be late is the one to act in (and, for a cut, one whose picture is whole)
    if (Date.now() + lead + frameMs / 2 >= due && t >= whole) { run(); return; }
    p.raf = requestAnimationFrame(step);
  };
  p.raf = requestAnimationFrame(step);
  p.timer = window.setTimeout(run, Math.max(0, due - Date.now()) + 100);
}
/**
 * Run `f` in the first frame in which the running cut's edge has passed (at once when none is running): the cut's own
 * end (afterCut) comes a frame or more later, once the browser has taken the cut down, and stands in where no frames
 * run. Returns a cancel.
 */
function edgeGone(f: () => void) {
  let done = false, raf = 0;
  const go = () => { if (done) return; done = true; cancelAnimationFrame(raf); f(); };
  const stop = afterCut(go);
  const tick = () => { if (!cutRunning() || cutRemaining() <= 0) { stop(); go(); } else raf = requestAnimationFrame(tick); };
  tick();
  return () => { done = true; cancelAnimationFrame(raf); stop(); };
}
/** Ask for a cut at `asked` (performance.now()) and learn, inside its change, how long it took to get there. */
function learnCut(asked: number) {
  cutLag = Math.min(120, 0.5 * cutLag + 0.5 * (performance.now() - asked + frameMs));
}

// ---------------------------------------------------------------- the clocks
/** The running clock in the header. It keeps its own second, so nothing else on the page draws again with it. */
function Elapsed({ since }: { since: number }) {
  const now = useNow(1000, true);
  // a running clock is live: amber (DESIGN.md, rule 1; session.css)
  return <span className="t-data-s"><span className="sr-only">Elapsed </span>{mmss((now - since) / 1000)}</span>;
}
/** Whole minutes since `since`, for the finish sheet. */
function Minutes({ since }: { since: number }) {
  const now = useNow(1000, true);
  return <>{Math.round((now - since) / 60000)}</>;
}

// ---------------------------------------------------------------- the set chips
type Stamp = { i: number; s: number; at: number };
/** The set under the finger on Log set, before it is stored: bone for one frame, then iron with its figures. */
type Touch = { id: string; s: number; fill: 'bone' | 'iron' };

/** A set in the one form, set as a chip's two lines: `42.5 lb` over `× 12` (a bodyweight set is `12` over `reps`).
 *  Figures are in the data face, units in the label style. */
function SetFig({ s, bw }: { s: SetLog; bw: boolean }) {
  return bw
    ? <span className="ses-chip-fig" aria-hidden="true"><span>{s.reps}</span><span className="ses-chip-u">reps</span></span>
    : (
      <span className="ses-chip-fig" aria-hidden="true">
        <span>{s.drop && <span className="ses-chip-u ses-chip-d">D</span>}{num(s.weight)}<span className="ses-chip-u">lb</span></span>
        <span><span className="ses-chip-x">×</span>{s.reps}</span>
      </span>
    );
}

/**
 * The set an exercise's record stands on in this session: its strongest working set (the first of equals), when it
 * beats every earlier session. Summary, the share card and Progress name the same set (sessionPRs, logic/motivation).
 */
function recordIndex(log: ExerciseLog): number {
  let best = -1;
  log.sets.forEach((s, i) => { if (s.done && !s.drop && (best < 0 || e1rm(s) > e1rm(log.sets[best]))) best = i; });
  return best >= 0 && prFor(getState().sessions, log.exerciseId, log.sets[best]) ? best : -1;
}

/**
 * One row of equal cells, one geometry for every exercise: up to five cells (`cols`, the most sets in the block),
 * 56 px tall, 12 px apart, the weight over the reps inside each. A logged set is iron with its figures in bone and a
 * soot notch cut through its corner; the set you are on is an open bone outline; the rest are numbered. The set
 * just logged is stamped. The record set carries the seal in that corner instead of the notch.
 *
 * Every chip has the same elements whatever it shows (its number, its figures, the notch, the strike), and a pair's
 * two exercises share the row's cells: a touch, a log and a move to the partner change classes and text only, never
 * which elements are in the page, so none of them makes the browser restyle the whole document (session.css).
 */
const SetChips = memo(function SetChips({ log, cols, current, touching, stamped, onEdit }: {
  log: ExerciseLog; cols: number; current: number;
  /** the set under the finger on Log set, if it is one of this row's */
  touching: Cell<Touch | null>;
  stamped: Stamp | null; onEdit: (exerciseId: string, idx: number) => void;
}) {
  const t = useCell(touching);
  const touch = t && t.id === log.exerciseId ? t : null;
  const bw = EXERCISES[log.exerciseId].load === 'bodyweight';
  const row = useRef<HTMLOListElement>(null);
  const seal = useMemo(() => recordIndex(log), [log]);
  // a stamp plays once: a row shown again later has its chip already set down
  const played = useRef(new Set<number>());
  const fresh = !!stamped && !played.current.has(stamped.at);
  // the row moving to the other exercise of a pair: what was playing on the last one's chip goes with it
  const shown = useRef(log.exerciseId);
  useLayoutEffect(() => {
    if (shown.current === log.exerciseId) return;
    shown.current = log.exerciseId;
    row.current?.querySelectorAll<HTMLElement>('li, .ses-strike').forEach((el) => el.getAnimations?.().forEach((a) => a.cancel()));
  }, [log.exerciseId]);
  useLayoutEffect(() => {
    if (!stamped || played.current.has(stamped.at)) return;
    played.current.add(stamped.at);
    if (reducedMotion()) return;
    const li = row.current?.querySelector<HTMLElement>(`[data-set="${stamped.s}"]`);
    if (!li || typeof li.animate !== 'function') return;
    // the seal hitting paper; the strike over its corner was drawn as the finger landed (StrengthPanel)
    li.animate(STAMP.frames, { duration: STAMP.duration, easing: 'linear' });
  }, [stamped?.at]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <ol ref={row} className="ses-chips" aria-label="Sets" style={{ ['--cols' as string]: cols }}>
      {log.sets.map((s, i) => {
        const touched = touch && touch.s === i ? touch : null;
        const filled = s.done || !!touched;
        const now = i === current && !touched;
        const state = touched?.fill === 'bone' ? 'is-touch' : filled ? 'is-done' : now ? 'is-current' : 'is-pending';
        const record = s.done && i === seal;
        // one text, so a change of state rewrites it in place
        const said = `Set ${i + 1}${s.drop ? ', drop' : ''}${s.done ? `, ${bw ? `${s.reps} reps` : `${num(s.weight)} lb × ${s.reps}`}${record ? ', a record' : ''}, edit` : now ? ', this set' : ', not done'}`;
        return (
          <li key={i} data-set={i}>
            <button type="button" onClick={() => s.done && onEdit(log.exerciseId, i)} disabled={!s.done} aria-current={now ? 'step' : undefined}
              className={`ses-chip t-data ${filled ? 'control ' : ''}${state}`} data-record={record ? '' : undefined}>
              <span className="sr-only">{said}</span>
              {/* to come, its number; filled, its figures (session.css shows the one that applies) */}
              <span className="ses-chip-n" aria-hidden="true">{s.drop ? 'Drop' : i + 1}</span>
              <SetFig s={s} bw={bw} />
              {/* the notch is the logged mark; the strike crosses it once, at the tap; the record's seal sits over both */}
              <i className="ses-notch" aria-hidden="true" />
              <i className="ses-strike" aria-hidden="true" />
              {record && <Icon name="seal" size={16} weight="fill" className="ses-seal" stamp={fresh && stamped!.s === i} />}
            </button>
          </li>
        );
      })}
    </ol>
  );
});

/** What a figure's keypad says when a key would pass the most a set can hold (50, as the steppers stop there too). */
const LIMIT = { weight: 'Heaviest dumbbell is 50 lb', reps: '50 reps at most' } as const;

/**
 * A logged set, opened from its chip. It edits a draft: Done stores what changed (the same updateSet calls as ever);
 * the close button, a drag down and Escape leave the set as it was. The draft's weight and reps are the session's own
 * numeral plates (a figure over its unit, minus and plus at 56 px, DESIGN.md section 4); a tap on a figure brings the
 * keypad in place of the editor's body, and its confirm comes back here with the value. Never the stock keyboard.
 * Undo is destructive, so it asks twice (as Discard does): the first tap arms it, and the armed button takes no tap
 * for ARM_HOLD; it sits 24 px clear of Done.
 */
function EditSet({ log, idx, onClose }: { log: ExerciseLog; idx: number; onClose: () => void }) {
  const s = log.sets[idx];
  const ex = EXERCISES[log.exerciseId];
  const bw = ex.load === 'bodyweight';
  const [draft, setDraft] = useState(() => ({ weight: s.weight, reps: s.reps, rir: s.rir }));
  const [pad, setPad] = useState<'weight' | 'reps' | null>(null);
  const [armed, setArmed] = useState(false);
  const [holding, setHolding] = useState(false);
  const hold = useRef(0);
  useEffect(() => () => clearTimeout(hold.current), []);
  const done = () => {
    if (draft.weight !== s.weight) updateSet(log.exerciseId, idx, { weight: draft.weight });
    if (draft.reps !== s.reps) updateSet(log.exerciseId, idx, { reps: draft.reps });
    if (draft.rir !== s.rir) updateSet(log.exerciseId, idx, { rir: draft.rir });
    onClose();
  };
  const arm = () => {
    setArmed(true); setHolding(true);
    clearTimeout(hold.current);
    hold.current = window.setTimeout(() => setHolding(false), ARM_HOLD);
  };
  const onWeight = useCallback((v: number) => setDraft((d) => ({ ...d, weight: v })), []);
  const onReps = useCallback((v: number) => setDraft((d) => ({ ...d, reps: Math.round(v) })), []);
  const unit = { weight: ex.load === 'pair' ? 'lb each' : 'lb', reps: ex.perSide ? 'reps each side' : 'reps' };
  if (pad) {
    return (
      <Pad title={pad === 'weight' ? 'Weight' : 'Reps'} unit={unit[pad]} value={draft[pad]} step={pad === 'weight' ? 5 : 1} max={50} decimal={pad === 'weight'}
        limit={LIMIT[pad]} onCommit={pad === 'weight' ? onWeight : onReps} onClose={() => setPad(null)} />
    );
  }
  return (
    <div className="ses-edit">
      <div className="ses-nums" data-solo={bw ? '' : undefined}>
        {!bw && <NumPlate kind="weight" label="Weight" of={log.exerciseId} value={draft.weight} unit={unit.weight} step={5} onChange={onWeight} onOpen={setPad} />}
        <NumPlate kind="reps" label="Reps" of={log.exerciseId} value={draft.reps} unit={unit.reps} step={1} onChange={onReps} onOpen={setPad} />
      </div>
      <div>
        <Label>Reps left in the tank</Label>
        <div className="rest-rir-row mt-2" role="radiogroup" aria-label="Reps in reserve">
          {[0, 1, 2, 3].map((r) => (
            <button key={r} type="button" role="radio" aria-checked={draft.rir === r} onClick={() => setDraft((d) => ({ ...d, rir: r }))} className="t-data">{r === 3 ? '3+' : r}</button>
          ))}
        </div>
      </div>
      {/* Done stores the draft, so it is the sheet's lit action, in the slot Log set has; Undo asks twice, above it */}
      <div className="ses-edit-actions">
        <div className="ses-edit-undo">
          {armed
            ? <Button key="confirm" variant="destructive" confirm autoFocus aria-disabled={holding || undefined} data-hold={holding ? '' : undefined} data-haptic="heavy"
                onClick={() => { if (!holding) { updateSet(log.exerciseId, idx, { done: false }); onClose(); } }}>Undo set {idx + 1}. Tap again</Button>
            : <Button key="ask" variant="quiet" size="sm" data-haptic="warning" onClick={arm}>Undo set</Button>}
        </div>
        <Button variant="primary" size="lg" onClick={done}>Done</Button>
      </div>
    </div>
  );
}

/** The editor's sheet. Shut, it does not draw again when the page does. */
const EditSheet = memo(function EditSheet({ edit, log, onClose }: { edit: { id: string; idx: number } | null; log: ExerciseLog | undefined; onClose: () => void }) {
  return (
    <Sheet open={!!edit} onClose={onClose} title={edit ? `Edit set ${edit.idx + 1}` : 'Edit set'}>
      {edit && log && <EditSet log={log} idx={edit.idx} onClose={onClose} />}
    </Sheet>
  );
}, (a, b) => !a.edit && !b.edit);

// ---------------------------------------------------------------- the numerals
/**
 * A numeral. In the cut that brings the session in it is plain tabular type; from the next frame it is the odometer,
 * which lays out exactly like it (src/motion/numbers.css), so the swap is not seen. Its wheels are a lot of type to
 * set (21 rows a digit), and none of it has to be in the cut.
 */
function Figure({ value, decimals }: { value: number; decimals: number }) {
  return useAfterCut()
    ? <Odometer value={value} decimals={decimals} group={false} speed="step" className="t-numeral-1 ses-fig" />
    : <span className="t-numeral-1 ses-fig">{value.toFixed(decimals)}</span>;
}
const clamp50 = (v: number) => Math.max(0, Math.min(50, v));
/**
 * A figure over its one unit line, and minus and plus under it at 56 px (DESIGN.md section 4, the stepper). A tap on
 * the figure opens the keypad. The figure's box ends 12 px above the steppers, so a high tap on minus is still minus.
 * The figure steps when its value changes under your thumb (the steppers, the keypad). A move to another exercise
 * (`of`, a superset's partner) is not a change of value: the partner's figure is stated, never rolled (DESIGN.md
 * section 6), in the same frame as its name and its units.
 */
const NumPlate = memo(function NumPlate({ kind, label, of, value, unit, step, onChange, onOpen }: {
  kind: 'weight' | 'reps'; label: string;
  /** the exercise the figure belongs to */
  of: string;
  value: number;
  /** the whole unit line: "lb each", "reps each side" */
  unit: string; step: number;
  onChange: (v: number) => void; onOpen: (kind: 'weight' | 'reps') => void;
}) {
  const decimals = Number.isInteger(value) ? 0 : Number.isInteger(value * 10) ? 1 : 2;
  const chars = value.toFixed(decimals).length;
  const fit = chars <= 2 ? 1 : chars === 3 ? 0.78 : chars === 4 ? 0.6 : 0.48;
  // after the odometer's own effect (a child's runs first): a step it set going for another exercise's figure is
  // taken back before anything is drawn, so the figure is simply the partner's
  const line = useRef<HTMLSpanElement>(null);
  const was = useRef(of);
  useLayoutEffect(() => {
    if (was.current === of) return;
    was.current = of;
    line.current?.querySelectorAll<HTMLElement>('.odo-step').forEach((el) => el.getAnimations?.().forEach((a) => a.cancel()));
  }, [of]);
  return (
    <div className="plate ses-num" role="group" aria-label={label}>
      <button type="button" className="ses-num-fig" data-numeral={kind} style={{ ['--fit' as string]: fit }} onClick={() => onOpen(kind)} aria-label={`${label}, ${value} ${unit}. Type a value`}>
        <span ref={line} className="ses-fig-line"><Figure value={value} decimals={decimals} /></span>
        <span className="ses-unit">{unit}</span>
      </button>
      <div className="ses-keys">
        <button type="button" className="control ses-key" disabled={value <= 0} onClick={() => onChange(clamp50(+(value - step).toFixed(2)))} aria-label={`Decrease ${label}`}><Icon name="minus" size={22} /></button>
        <button type="button" className="control ses-key" disabled={value >= 50} onClick={() => onChange(clamp50(+(value + step).toFixed(2)))} aria-label={`Increase ${label}`}><Icon name="plus" size={22} /></button>
      </div>
    </div>
  );
});

// ---------------------------------------------------------------- the form frame
const FORM_KEY = 'tempo.session.form';
/** The hand's choice for this session: `id` is a fold (as older builds kept it), `id:open` an open. */
const handOf = (id: string): 'open' | 'shut' | null => {
  try { const v = sessionStorage.getItem(FORM_KEY); return v === id ? 'shut' : v === `${id}:open` ? 'open' : null; } catch { return null; }
};
/** The TV's window hangs this far under the stage's top (the 56 px strip and 8) and keeps 8 clear of its foot: the
 *  room the dock leaves the TV is the stage's height less the two. */
const WIN_TOP = 64;
const WIN_FOOT = 8;
/** A dock row the window comes within this of steps aside, whole; one that clears its foot by this stays, live. */
const CLEAR = 12;
/** Where the window stands: not laid out (`shut`), laid out unseen and clipped to nothing while the TV is measured
 *  (`measure`: no part of it is on screen, so the TV asks for nothing), shown (`open`), or fading out (`leaving`). */
type Win = 'shut' | 'measure' | 'open' | 'leaving';

/**
 * The TV in a frame that folds to its 56 px strip. The TV opens by itself (at the session's start, until its first set
 * is logged; and on a move to a superset's partner) only where the room the dock leaves shows the whole TV, its cue
 * card or its film print: it is laid out unseen in its window after the cut that brought the session in, measured by
 * the observer the frame already has (no forced layout), and then shown, or folded on its strip with the tempo
 * ("3 s down, 1 s up"), before anyone sees it. One rule at every size; never a scrolling window inside the session.
 * A fold or an open by hand wins, and is kept for this session (sessionStorage); folded, the strip carries the tempo,
 * open, the TV's own ring does. The first logged set folds it, unseen, under the rest or the record that follows.
 *
 * Opened by hand where the room is short, the window is the TV's own height (capped at the dock's foot) and lies over
 * the dock: only the rows it comes within 12 px of step aside, each whole (at `fast`, before the TV comes in at
 * `base`); the rows that clear it stay where they are, visible and live. While the numeral plates are stepped aside
 * the bar says what it will write (`plates`). It folds back by the strip (the TV out at `fast`, then the rows back at
 * `base`), at once for a finger on Log set (so the chip it fills is seen in that frame), and unseen under the rest that
 * follows a logged set. That open is a look, not a setting: it is not kept for the next exercise.
 */
const FormFrame = memo(function FormFrame({ sessionId, line, logged, covered, rest, reel, exerciseId, suspended, dock, touching, plates }: {
  sessionId: string; line: string;
  /** the session has a logged set */
  logged: boolean;
  /** the record covers the page */
  covered: boolean;
  /** where the rest stands: on screen, it covers the page too */
  rest: Cell<RestView>;
  /** a TV for each exercise of the block (a pair has two), each with its tempo: a move to the partner shows the
   *  other one, so nothing is added to the page when it does (the other has asked for nothing while unseen) */
  reel: { id: string; tempo: Tempo }[];
  /** the exercise on screen, and whether its TV may play */
  exerciseId: string; suspended: boolean;
  /** the dock the TV's window can lie over (its rows step aside under it) */
  dock: RefObject<HTMLDivElement>;
  /** the set under the finger on Log set */
  touching: Cell<Touch | null>;
  /** set while the numeral plates are stepped aside under the TV: the bar then says what it will write */
  plates: Cell<boolean>;
}) {
  const [hand, setHand] = useState(() => handOf(sessionId));
  // the fold can happen unseen: under the rest or the record that covers the page
  const settled = useCellIs(rest, 'in') || covered;
  // open until the first set, and the fold never happens in view: under the rest or the record (which only ever
  // follow a logged set), once the edge that brought it in has passed
  const [auto, setAuto] = useState(() => !logged);
  useEffect(() => { if (settled) return afterCut(() => setAuto(false)); }, [settled]);
  // a session whose only set was taken back opens it again
  useEffect(() => { if (!logged) setAuto(true); }, [logged]);
  const want = hand ? hand === 'open' : auto;
  // opened by a tap, for the TV of the exercise then on screen: shown whatever room it has
  const [tapped, setTapped] = useState<string | null>(null);
  // the TV measured for the exercise on screen: whether the room the dock leaves shows it whole
  const [fit, setFit] = useState<{ id: string; fits: boolean } | null>(null);
  const byHand = tapped === exerciseId;
  const known = fit !== null && fit.id === exerciseId;
  const open = want && (byHand || (known && fit.fits));
  // wanted and not measured yet (the session's start, a move to the partner): laid out unseen until the measure decides
  const measuring = want && !byHand && !known;
  // a fold for a finger on Log set is made at once, so the chip it fills is seen in the same frame (the dock keeps no
  // transition until the frame is opened again)
  const [snap, setSnap] = useState(false);
  const [leaving, setLeaving] = useState(false);
  // the strip's glyphs, the TV and its measuring wait until the cut that brought the session in has started
  const past = useAfterCut();
  const win: Win = !past ? 'shut' : open ? 'open' : leaving ? 'leaving' : measuring ? 'measure' : 'shut';
  const stage = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const watch = useRef<ResizeObserver | null>(null);
  // what the observer reads between renders: this render's state
  const now = useRef({ exerciseId, win });
  now.current = { exerciseId, win };
  // the dock has rows stepped aside under the window; the timer that gives the bar its words back; an open by a tap
  // waiting for its entrance
  const under = useRef(false);
  const back = useRef(0);
  const entering = useRef(false);
  useEffect(() => () => clearTimeout(back.current), []);
  const giveBack = useCallback((after: number) => {
    clearTimeout(back.current);
    back.current = 0;
    if (!plates.get()) return;
    if (after <= 0) { plates.set(false); return; }
    back.current = window.setTimeout(() => { back.current = 0; plates.set(false); }, after);
  }, [plates]);

  const fold = useCallback((at: boolean) => {
    // it fades out only from where it is seen
    setLeaving(!at && !reducedMotion() && now.current.win === 'open');
    setSnap(at); setTapped(null); setHand('shut');
  }, []);

  // the dock takes no transition after a fold for a finger on Log set, until the frame is opened again
  useLayoutEffect(() => { dock.current?.toggleAttribute('data-snap', snap); }, [snap, dock]);
  // not open (shut, measuring, fading out): every row comes back where it was (at once for a finger on Log set; else
  // at `base`, `fast` after the TV has begun to go, session.css), and the bar keeps the set's words until the plates
  // are whole again
  useLayoutEffect(() => {
    if (win === 'open') return;
    const d = dock.current;
    under.current = false;
    if (d) for (const row of d.children) row.removeAttribute('data-under');
    giveBack(snap || reducedMotion() ? 0 : ms.fast + ms.base);
  }, [win, snap, dock, giveBack]);
  // fading out by the strip: the TV goes at `fast` (lift); then it is not laid out at all
  useLayoutEffect(() => {
    if (win !== 'leaving') return;
    const w = box.current;
    if (!w || typeof w.animate !== 'function') { setLeaving(false); return; }
    w.getAnimations().forEach((a) => a.cancel());
    const a = w.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-8px)' }], { duration: ms.fast, easing: cssEase('lift'), fill: 'forwards' });
    a.onfinish = () => setLeaving(false);
    return () => a.cancel();
  }, [win]);
  // opened by a tap from where its size does not change (caught as it faded out): the observer is asked to look again
  useLayoutEffect(() => {
    if (win !== 'open' || !entering.current) return;
    const on = box.current?.querySelector(':scope > .ses-reel[data-on]');
    if (on && watch.current) { watch.current.unobserve(on); watch.current.observe(on); }
  }, [win, tapped]);

  // The measure and the window's place, read by the observer after layout (never forced from here). Measuring: the
  // TV's height against the room the dock leaves decides open or folded before anything is drawn. Open: the window is
  // the TV's own height, capped at the dock's foot, and every dock row it comes within CLEAR of steps aside, whole.
  // Nothing it watches (the stage, the dock, the reels) changes size in its own callback: rows step aside by opacity
  // and visibility, the window itself is not watched.
  useLayoutEffect(() => {
    const s = stage.current, w = box.current, d = dock.current;
    if (!past || !s || !w || !d || typeof ResizeObserver === 'undefined') return;
    const read = () => {
      const st = now.current;
      if (st.win !== 'measure' && st.win !== 'open') return;
      const on = w.querySelector<HTMLElement>(':scope > .ses-reel[data-on]');
      const tv = on?.offsetHeight ?? 0;
      if (!tv) return;
      const sr = s.getBoundingClientRect();
      if (st.win === 'measure') {
        const fits = tv <= sr.height - WIN_TOP - WIN_FOOT;
        // shown before this frame is drawn; folded on the page's next turn (until then it stands as it is, laid out
        // unseen: nothing the observer watches changes size inside its own callback, and nothing is drawn twice)
        if (fits) flushSync(() => setFit({ id: st.exerciseId, fits })); else setFit({ id: st.exerciseId, fits });
        return;
      }
      // all reads first, then the writes
      const wr = w.getBoundingClientRect();
      const dr = d.getBoundingClientRect();
      const top = sr.top + WIN_TOP;
      // a wide screen sets the dock beside the TV: nothing there is under it
      const beside = dr.left >= wr.right || dr.right <= wr.left;
      const cap = beside ? Infinity : dr.bottom - top;
      const foot = top + Math.min(tv, cap);
      const rows = [...d.children].map((row) => {
        const r = row.getBoundingClientRect();
        return { row, out: !beside && r.height > 0 && r.top < foot + CLEAR };
      });
      if (Number.isFinite(cap)) w.style.setProperty('--win-max', `${Math.max(0, Math.floor(cap))}px`); else w.style.removeProperty('--win-max');
      w.toggleAttribute('data-more', tv > cap + 1);
      let any = false, plateOut = false;
      for (const { row, out } of rows) {
        if (out !== row.hasAttribute('data-under')) row.toggleAttribute('data-under', out);
        any ||= out;
        if (out && row.classList.contains('ses-nums')) plateOut = true;
      }
      under.current = any;
      if (plateOut) { clearTimeout(back.current); back.current = 0; plates.set(true); }
      else if (plates.get() && !back.current) giveBack(ms.fast + ms.base);
      if (entering.current) {
        entering.current = false;
        // opened by a tap: the rows it reaches step aside at `fast`, then the TV comes in at `base`
        if (!reducedMotion() && typeof w.animate === 'function') {
          w.getAnimations().forEach((a) => a.cancel());
          w.animate([{ opacity: 0, transform: 'translateY(-8px)' }, { opacity: 1, transform: 'none' }],
            { duration: ms.base, delay: any ? ms.fast : 0, easing: cssEase('weight'), fill: 'backwards' });
        }
        // an open that covers nothing is kept for the session; one over the dock is a look, not a setting
        if (!any) { try { sessionStorage.setItem(FORM_KEY, `${sessionId}:open`); } catch { /* private mode */ } }
      }
    };
    const ro = new ResizeObserver(read);
    watch.current = ro;
    ro.observe(s); ro.observe(d);
    for (const r of w.children) ro.observe(r);
    return () => { ro.disconnect(); watch.current = null; };
  }, [past, dock, plates, sessionId, giveBack]);

  // over the dock, it folds back for a finger on Log set, and unseen under the rest or the record
  useEffect(() => {
    if (!open) return;
    if (settled) return afterCut(() => { if (under.current) fold(true); });
    return touching.sub(() => { if (touching.get() && under.current) fold(true); });
  }, [open, settled, touching, fold]);

  const toggle = () => {
    if (open) { fold(false); try { sessionStorage.setItem(FORM_KEY, sessionId); } catch { /* private mode */ } return; }
    // by hand it opens whatever room it has: measured as it is laid out, it lies over the rows it reaches
    entering.current = true;
    setSnap(false); setLeaving(false); setTapped(exerciseId); setHand('open');
  };
  return (
    <div ref={stage} className="ses-stage">
      <button type="button" className="plate ses-strip" aria-expanded={open} aria-controls="ses-tv" aria-label={past ? undefined : 'Form'} data-tv-toggle onClick={toggle}>
        {past && (
          <>
            <Icon name="ticks" size={20} className="ses-strip-glyph text-concrete" />
            {/* open it is the TV's name, folded it carries the tempo (session.css hides the line while open) */}
            <span className="ses-strip-text">
              <span className="ses-strip-name">Form</span>
              <span className="t-body-2">{line}</span>
            </span>
            <span className="ses-strip-chev" aria-hidden="true"><Icon name="chevron-down" size={20} /></span>
          </>
        )}
      </button>
      {past && (
        <div ref={box} id="ses-tv" className="ses-tv" data-win={win} aria-hidden={!open}>
          {reel.map((r) => (
            <div key={r.id} className="ses-reel" data-on={r.id === exerciseId ? '' : undefined}>
              <VideoPrint id={r.id} tempo={r.tempo} suspended={suspended || !open || r.id !== exerciseId} compact />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}, (a, b) => {
  // The session's first logged set does not draw the frame (and its TVs) again in the tap's own frame: the fold it
  // leads to happens under the rest or the record that follows, which draws it anyway. Anything else that changes does.
  for (const k of Object.keys(b) as (keyof typeof b)[]) if (k !== 'logged' && !Object.is(a[k], b[k])) return false;
  return a.logged === b.logged || b.logged;
});

/** The header's words: the exercise, the set, the running clock. Drawn into the header's text slot. */
const SessionHead = memo(function SessionHead({ name, label, clock }: { name: string; label: string; clock: ReactNode }) {
  return (
    <>
      <h1 className="t-heading">{name}</h1>
      <p className="ses-meta"><span className="t-data">{label}</span>{clock}</p>
    </>
  );
});

// ---------------------------------------------------------------- strength block
/** What the bottom slot takes: any tap (`open`), the tap already under the finger (`armed`), or none: `held` after a
 *  Log set (the bar keeps its pressed look until the next state has arrived), `locked` otherwise. */
type Slot = 'open' | 'armed' | 'held' | 'locked';
const shut = (s: Slot) => s === 'held' || s === 'locked';
/** The bar's action, which reads the slot: aria-disabled from the press on, deaf to the finger while the slot takes no
 *  tap, and held down (scale 0.97, one level darker, DESIGN.md section 4) from a Log set's click until the next state
 *  has arrived, so it never reads as armed while it takes no tap (session.css). */
function SlotButton({ gate, ...rest }: ComponentProps<typeof Button> & { gate: Cell<Slot> }) {
  const s = useCell(gate);
  return <Button {...rest} aria-disabled={s !== 'open' || undefined} data-slot={s} />;
}
/** While the slot takes no tap, a tap there lands on this, on nothing, whatever stands in the slot (the record's
 *  Continue too). It is always in the page and only switched on (session.css): adding it would restyle the whole
 *  document in the tap's own frame. */
function SlotGuard({ slot }: { slot: Cell<Slot> }) {
  const s = useCell(slot);
  return <div className="ses-guard" data-on={shut(s) ? '' : undefined} aria-hidden="true" />;
}
/** Log set's words. While the numeral plates are stepped aside under the TV, it says what it will write, in the one
 *  form ("Log 35 lb each × 8"); with the plates in view, "Log set 1". */
function LogLabel({ away, n, set }: { away: Cell<boolean>; n: number; set: SetSpec | null }) {
  const hidden = useCell(away);
  return <span className="btn-label">{hidden && set ? <>Log <SetText {...set} /></> : `Log set ${n}`}</span>;
}
/** The set just logged, which the card holds for `fast` before it moves (Workout owns it: the move is a cut). */
type Held = { cursor: number; i: number; s: number; set: SetLog };
type Logged = {
  i: number; s: number; set: SetLog; blockDone: boolean; roundDone: boolean;
  /** when the chip's strike is whole (performance.now()): a cut never pictures the page before it */
  whole: number;
  /** lift the strike: the move has been made */
  lift: () => void;
};

function StrengthPanel({ block, session, index, total, onLogged, onAdvance, covered, rest, head, clock, exit, held, slot, locked, onArm, onDisarm }: {
  block: StrengthBlock; session: SessionLog; index: number; total: number;
  /** the record covers the page */
  covered?: boolean;
  /** where the rest stands (on screen, it covers the page) */
  rest: Cell<RestView>;
  onLogged: (info: Logged) => void; onAdvance: () => void;
  /** the header's text slot: the exercise names itself there */
  head: HTMLElement | null; clock: ReactNode;
  /** the quiet way out, in its own row above the bar */
  exit: ReactNode;
  held: Held | null; slot: Cell<Slot>;
  /** true while the bottom slot takes no tap (read at the moment of the tap) */
  locked: () => boolean;
  onArm: () => void; onDisarm: () => void;
}) {
  const logs = logsOf(block, session);
  const ns = nextSet(block, logs);
  // the exercise you are on: the next set's, unless you picked the other one of a pair for this set
  const [pick, setPick] = useState<{ i: number; at: string } | null>(null);
  const nsAt = ns ? `${ns.i}.${ns.s}` : 'done';
  const focus = pick && (pick.at === nsAt || !ns) ? pick.i : ns?.i ?? 0;
  const [, setReplay] = useState(0);

  // the chip that was just logged (which exercise of the block, which set), and the one under the finger
  const [stamp, setStamp] = useState<Stamp | null>(null);
  // the set under the finger: only the chips (and an open panel, which folds for it) watch it, so a press draws
  // nothing else
  const [touching] = useState(() => cell<Touch | null>(null));
  const dock = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<'idle' | 'countdown' | 'set'>('idle');
  const [edit, setEdit] = useState<{ id: string; idx: number } | null>(null);
  const [pad, setPad] = useState<'weight' | 'reps' | null>(null);
  // the numeral plates are stepped aside under the TV (FormFrame): the bar then says what it will write
  const [plates] = useState(() => cell(false));

  // the card holds the logged set for `fast` (title, set line, numerals, chips, the bar's label), then moves
  const hold = held && held.cursor === index ? held : null;
  const vi = hold ? hold.i : focus;
  const slotPlan = block.slots[vi];
  const log = logs[vi];
  const ex = EXERCISES[slotPlan.exerciseId];
  const tempo = useMemo(() => tempoForStage(slotPlan.tempo, log.stage), [slotPlan.tempo, log.stage]);
  // a TV for each exercise of the block, with its tempo (the same list from set to set)
  const stages = logs.map((l) => l.stage).join();
  const reel = useMemo(() => block.slots.map((x, i) => ({ id: x.exerciseId, tempo: tempoForStage(x.tempo, logs[i].stage) })), [block, stages]); // eslint-disable-line react-hooks/exhaustive-deps
  const setIdx = hold ? hold.s : firstOpen(log);
  const cur = hold ? hold.set : setIdx >= 0 ? log.sets[setIdx] : null;
  const prev = useMemo(() => slotHistory(slotPlan, session.id)[0], [slotPlan, session.id]);
  const rec = useMemo(() => recommendationFor(slotPlan, session.id), [slotPlan, session.id]);
  const bw = ex.load === 'bodyweight';
  const working = log.sets.filter((x) => !x.drop).length;
  // the load the exercise ended on, for its close ("35 lb × 8–12, 4 sets")
  const worked = [...log.sets].reverse().find((x) => x.done && !x.drop);
  const allDone = !hold && !ns;
  // what is not the header, the chips, the numerals or the bar is drawn a frame after the session arrives under its cut
  const past = useAfterCut();
  // one geometry for the whole block: a pair's two rows of chips are the same cells
  const cols = Math.min(5, Math.max(...logs.map((l) => l.sets.length)));

  const cold = useStore((s) => vibeOf(s.settings) === 'cold');
  // a press let go off the button, with no click to follow, puts the chip back
  const unpress = useRef(0);
  useEffect(() => () => clearTimeout(unpress.current), []);
  // The strike over the chip being logged: drawn as the finger lands on Log set (cut, `instant`), whole from then
  // until the move, then lifted (lift, `fast`); taken back at once with the chip when the finger lets go elsewhere.
  type Strike = { el: HTMLElement; draw: Animation; whole: number };
  const strike = useRef<Strike | null>(null);
  const dropStrike = useCallback(() => { const k = strike.current; strike.current = null; k?.draw.cancel(); }, []);
  const drawStrike = useCallback((s: number) => {
    dropStrike();
    const el = dock.current?.querySelector<HTMLElement>(`.ses-chips > li[data-set="${s}"] .ses-strike`);
    if (!el || reducedMotion() || typeof el.animate !== 'function') return;
    strike.current = { el, draw: el.animate(STRIKE_DRAW, { duration: ms.instant, easing: cssEase('cut'), fill: 'forwards' }), whole: performance.now() + ms.instant + FRAME };
  }, [dropStrike]);
  const liftStrike = useCallback((k: Strike | null) => {
    if (!k) return;
    if (strike.current === k) strike.current = null;
    // gone already (a move to the partner takes the row's animations with it), or nothing to see it go
    if (k.draw.playState === 'idle' || !k.el.isConnected || reducedMotion()) { k.draw.cancel(); return; }
    const out = k.el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms.fast, easing: cssEase('lift'), fill: 'forwards' });
    out.onfinish = () => { k.draw.cancel(); out.cancel(); };
  }, []);
  const logSet = useCallback(() => {
    if (setIdx < 0 || !cur || hold || locked()) return;
    clearTimeout(unpress.current);
    updateSet(ex.id, setIdx, { done: true });
    // in the tap's own task: the store, one tap in the hand, the chip set down (the stamp's first frame), and its
    // strike, drawn as the finger landed (or now, from the keyboard)
    haptic('medium');
    touching.set(null);
    setStamp({ i: vi, s: setIdx, at: Date.now() });
    setPhase('idle');
    if (!strike.current) drawStrike(setIdx);
    const k = strike.current;
    // whatever happens to the move, the strike does not stay
    window.setTimeout(() => liftStrike(k), LOCK_MAX);
    // and in the next one: the sound, the lamp's surge, the narrator now and then (never more than every 25 s)
    window.setTimeout(() => {
      sound('set-logged');
      ambient.pulse('surge');
      if (cold) narrate('set', { gap: 25, when: 0.45 }); else say('set-complete');
    }, 0);
    const after = logsOf(block, getState().active!);
    const blockDone = !nextSet(block, after);
    // a round ends after the last exercise of a superset round, or any single-exercise set not followed by its drop set
    const roundDone = block.kind === 'single' ? !after[vi].sets[setIdx + 1]?.drop : vi === block.slots.length - 1 || !after[vi + 1]?.sets[setIdx];
    onLogged({ i: vi, s: setIdx, set: { ...cur, done: true }, blockDone, roundDone, whole: k?.whole ?? 0, lift: () => liftStrike(k) });
    if (!roundDone || (block.kind === 'single' && after[vi].sets[setIdx + 1]?.drop)) setReplay((r) => r + 1);
  }, [setIdx, cur, hold, locked, ex.id, block, vi, onLogged, cold, touching, drawStrike, liftStrike]);
  // the finger is down on Log set: the chip fills at once, bone for one frame and then iron with its figures
  // the button's box, read as the finger lands (before anything changes under it), so letting go reads nothing
  const box = useRef<DOMRect | null>(null);
  const press = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.button > 0 || setIdx < 0 || !cur || hold || locked()) return;
    clearTimeout(unpress.current);
    box.current = e.currentTarget.getBoundingClientRect();
    onArm();
    const t: Touch = { id: ex.id, s: setIdx, fill: 'bone' };
    touching.set(t);
    drawStrike(setIdx);
    requestAnimationFrame(() => requestAnimationFrame(() => { if (touching.get() === t) touching.set({ ...t, fill: 'iron' }); }));
  };
  const unfill = () => { clearTimeout(unpress.current); touching.set(null); dropStrike(); onDisarm(); };
  const lift = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const r = box.current ?? e.currentTarget.getBoundingClientRect();
    const off = e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    if (off) { unfill(); return; }
    // the click that logs it comes next; if none does (the browser took the touch), the chip goes back
    clearTimeout(unpress.current);
    unpress.current = window.setTimeout(unfill, ms.settle);
  };

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, [role=dialog]')) return;
      if (e.key === 'Enter' && phase === 'set' && !locked()) { e.preventDefault(); logSet(); }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [phase, logSet, locked]);

  const onEdit = useCallback((id: string, idx: number) => setEdit({ id, idx }), []);
  const closeEdit = useCallback(() => setEdit(null), []);
  const onOpen = useCallback((kind: 'weight' | 'reps') => setPad(kind), []);
  const changeWeight = useCallback((v: number) => updateWeight(ex.id, setIdx, v), [ex.id, setIdx]);
  const changeReps = useCallback((v: number) => updateSet(ex.id, setIdx, { reps: Math.round(v) }), [ex.id, setIdx]);

  const setLabel = allDone ? 'Done' : cur?.drop ? 'Drop set' : `Set ${setIdx + 1} of ${working}`;
  const last = index + 1 >= total;
  const logged = session.exercises.some((e) => e.sets.some((x) => x.done));
  const editLog = edit ? logsOf(block, getState().active ?? session).find((l) => l.exerciseId === edit.id) : undefined;

  return (
    <>
      {head && createPortal(<SessionHead name={ex.name} label={setLabel} clock={clock} />, head)}

      {/* the first logged set folds the frame, under the rest or the record that follows it; a move to the partner
          shows the partner's TV only where it fits whole */}
      <FormFrame sessionId={session.id} line={tempoText(tempo)} logged={logged} covered={!!covered} rest={rest} reel={reel} exerciseId={slotPlan.exerciseId}
        suspended={!!covered || phase !== 'idle'} dock={dock} touching={touching} plates={plates} />

      <div ref={dock} className="ses-dock">
        {past && block.kind === 'superset' && (
          <div className="seg ses-pair" role="tablist" aria-label="Superset exercise" style={{ ['--n' as string]: block.slots.length, ['--at' as string]: vi }}>
            {block.slots.map((s, i) => (
              <button key={s.exerciseId} type="button" role="tab" aria-selected={vi === i} onClick={() => { setPick({ i, at: nsAt }); setReplay((r) => r + 1); }}
                className="seg-item ses-pair-item min-w-0 truncate px-3">
                <span className="t-data mr-1.5 opacity-70">{block.group}{i + 1}</span>{EXERCISES[s.exerciseId].short}
              </button>
            ))}
            {/* the bone thumb slides between them and carries their words in ink (transform only) */}
            <span className="ses-pair-thumb" aria-hidden="true">
              <span className="ses-pair-ink">
                {block.slots.map((s, i) => <span key={s.exerciseId} className="min-w-0 truncate px-3"><span className="t-data mr-1.5 opacity-70">{block.group}{i + 1}</span>{EXERCISES[s.exerciseId].short}</span>)}
              </span>
            </span>
          </div>
        )}
        {past && cur && !allDone && <p className="ses-coach">{beatLine(slotPlan, prev, setIdx, cur, today())}</p>}
        {past && rec.stage !== 'load' && <p className="t-label">{STAGE_LABEL[rec.stage]} this session</p>}

        <SetChips log={log} cols={cols} current={hold ? -1 : setIdx} touching={touching} stamped={stamp && stamp.i === vi ? stamp : null} onEdit={onEdit} />

        {allDone ? (
          <div className="plate ses-done">
            <span className="ses-done-mark"><Icon name="check" size={24} stamp /></span>
            <div className="min-w-0">
              <p className="t-display-3">{block.kind === 'superset' ? 'Superset done' : 'Exercise done'}</p>
              <p className="ses-facts t-data mt-1.5 text-concrete"><span><SetText {...specFor(ex.id, worked?.weight ?? 0, repStr(slotPlan.reps), working)} /></span><span>rest {slotPlan.rest} s</span></p>
            </div>
          </div>
        ) : cur && (
          <div className="ses-nums" data-solo={bw ? '' : undefined}>
            {!bw && <NumPlate kind="weight" label="Weight" of={ex.id} value={cur.weight} unit={ex.load === 'pair' ? 'lb each' : 'lb'} step={5} onChange={changeWeight} onOpen={onOpen} />}
            <NumPlate kind="reps" label="Reps" of={ex.id} value={cur.reps} unit={ex.perSide ? 'reps each side' : 'reps'} step={1} onChange={changeReps} onOpen={onOpen} />
          </div>
        )}
      </div>

      {/* the way out: quiet, in its own row, clear of the plates and 24 px clear of the bar. When the bar itself is the
          way out (the last block, done) the row keeps its place, empty, so nothing above it moves. */}
      <div className="ses-exit" data-away={allDone && last ? '' : undefined}>{exit}</div>

      {/* the one action: one slot, 64 px, above the safe area. Its label changes; it never moves. */}
      <div className="ses-bar">
        {allDone
          ? <SlotButton gate={slot} variant="primary" size="lg" breathe {...sharedTo('start')} onClick={() => { if (!locked()) onAdvance(); }}>{last ? 'Finish session' : 'Next exercise'}</SlotButton>
          : <SlotButton gate={slot} variant="primary" size="lg" icon="check" breathe {...sharedTo('start')} data-quiet=""
              onPointerDown={press} onPointerUp={lift} onPointerCancel={unfill} onClick={logSet}>
              <LogLabel away={plates} n={setIdx + 1} set={cur ? specFor(ex.id, cur.weight, cur.reps) : null} />
            </SlotButton>}
      </div>

      {/* closed until asked for: none of it is in the cut that brings the session in */}
      <Later>
        <EditSheet edit={edit} log={editLog} onClose={closeEdit} />
        <Keypad open={pad === 'weight' && !!cur && !bw} title="Weight" unit={ex.load === 'pair' ? 'lb each' : 'lb'} value={cur?.weight ?? 0} step={5} max={50} decimal
          limit={LIMIT.weight} onCommit={(v) => updateWeight(ex.id, setIdx, v)} onClose={() => setPad(null)} />
        <Keypad open={pad === 'reps' && !!cur} title="Reps" unit={ex.perSide ? 'reps each side' : 'reps'} value={cur?.reps ?? 0} step={1} max={50}
          limit={LIMIT.reps} onCommit={(v) => updateSet(ex.id, setIdx, { reps: Math.round(v) })} onClose={() => setPad(null)} />
      </Later>
    </>
  );
}

// ---------------------------------------------------------------- one block at a time
/**
 * The block on screen. A swipe, a segment, an arrow key or Next exercise slides the next one in from the side it lies
 * on (base, weight); a move made inside a cut (`still` changes) swaps it outright, since the cut is already the
 * transition. No animation library is mounted for it: it is a plain element, moved by the Web Animations API.
 */
function BlockStage({ cursor, dir, go, count, children }: { cursor: number; dir: number; go: (i: number) => void; count: number; children: ReactNode }) {
  // the block the stage mounts with is simply there; the ones after it arrive
  const live = useRef(false);
  useEffect(() => { live.current = true; }, []);
  return <SwipeBlock key={cursor} arrive={live.current ? dir : 0} prev={cursor > 0 ? () => go(cursor - 1) : null} next={cursor + 1 < count ? () => go(cursor + 1) : null}>{children}</SwipeBlock>;
}
/**
 * One block under the finger (src/motion/physics.ts): a horizontal swipe locks its axis at 8 px, the block follows
 * 1:1 (rubber-banded where there is nothing that way) and on release turns with a flick or a pull past 30% of its
 * width, or springs home on spring.sheet with the finger's speed. Vertical scrolling and taps are left alone. The
 * swipe is armed a frame after the block mounts under a cut; nothing is measured until a finger is down.
 */
function SwipeBlock({ arrive, prev, next, children }: { arrive: number; prev: (() => void) | null; next: (() => void) | null; children: ReactNode }) {
  const el = useRef<HTMLDivElement>(null);
  const ways = useRef({ prev, next });
  ways.current = { prev, next };
  const past = useAfterCut();
  // arriving: in from the side it lies on, before the first paint (a fade alone under reduced motion)
  useLayoutEffect(() => {
    const node = el.current;
    if (!node || !arrive || typeof node.animate !== 'function') return;
    node.animate(reducedMotion() ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: `translateX(${24 * arrive}px)` }, { opacity: 1, transform: 'none' }],
      { duration: ms.base, easing: cssEase('weight') });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const node = el.current;
    if (!node || !past) return;
    let id = -1, sx = 0, sy = 0, width = 1, at = 0, axis: 'x' | 'y' | null = null, moved = false;
    let run: Animation | null = null;
    const speed = createVelocity();
    const place = (x: number) => { at = x; node.style.transform = x ? `translateX(${x.toFixed(2)}px)` : ''; };
    const down = (e: PointerEvent) => {
      if (id !== -1 || e.pointerType === 'mouse' || !e.isPrimary || reducedMotion()) return;
      id = e.pointerId; sx = e.clientX; sy = e.clientY; axis = null; moved = false;
      speed.reset(); speed.add(e.clientX, e.timeStamp);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (!axis) {
        axis = axisLock(dx, dy);
        if (axis !== 'x') return;
        // caught while springing home: carry on from where it stands
        if (run) { const m = new DOMMatrixReadOnly(getComputedStyle(node).transform); run.cancel(); run = null; place(m.m41); }
        moved = true;
        width = node.getBoundingClientRect().width || window.innerWidth;
        try { node.setPointerCapture(id); } catch { /* the pointer is already gone */ }
        sx = e.clientX - Math.sign(dx) - at;
      }
      if (axis !== 'x') return;
      speed.add(e.clientX, e.timeStamp);
      const d = e.clientX - sx;
      place((d > 0 ? ways.current.prev : ways.current.next) ? d : rubberBand(d, width));
    };
    const end = (e: PointerEvent, cancelled: boolean) => {
      if (e.pointerId !== id) return;
      id = -1;
      if (axis !== 'x') return;
      const v = cancelled ? 0 : speed.get(e.timeStamp);
      const { prev: p, next: n } = ways.current;
      const way = cancelled ? 0 : swipeStep({ offset: e.clientX - sx, size: width, velocity: v, canPrev: !!p, canNext: !!n });
      const go = way === -1 ? p : way === 1 ? n : null;
      if (go) { go(); return; }
      // home, on spring.sheet, carrying the finger's speed
      const home = sampleSpring(spring.sheet, at, v, 0.1);
      place(0);
      run = node.animate(home.values.map((x) => ({ transform: `translateX(${x.toFixed(2)}px)` })), { duration: home.duration, easing: 'linear' });
      run.onfinish = () => { run = null; };
    };
    const up = (e: PointerEvent) => end(e, false);
    const cancel = (e: PointerEvent) => end(e, true);
    // a swipe is not a tap: the click that follows a horizontal drag goes nowhere
    const click = (e: MouseEvent) => { if (moved) { moved = false; e.preventDefault(); e.stopPropagation(); } };
    node.addEventListener('pointerdown', down);
    node.addEventListener('pointermove', move);
    node.addEventListener('pointerup', up);
    node.addEventListener('pointercancel', cancel);
    node.addEventListener('click', click, true);
    return () => {
      node.removeEventListener('pointerdown', down);
      node.removeEventListener('pointermove', move);
      node.removeEventListener('pointerup', up);
      node.removeEventListener('pointercancel', cancel);
      node.removeEventListener('click', click, true);
    };
  }, [past]);
  return <div ref={el} className="ses-block gutter">{children}</div>;
}

/** One segment per block: a 44 px target each with its track in the middle. The fills are drawn a frame after the
 *  session arrives under its cut. */
const Segments = memo(function Segments({ names, parts, dones, cursor, go }: { names: string[]; parts: number[]; dones: boolean[]; cursor: number; go: (i: number) => void }) {
  const past = useAfterCut();
  return (
    <nav aria-label="Exercises" className="ses-segs">
      {names.map((n, i) => (
        <button key={i} type="button" onClick={() => go(i)} aria-current={i === cursor ? 'step' : undefined} aria-label={`${i + 1}. ${n}${dones[i] ? ', done' : ''}`}
          data-state={dones[i] ? 'done' : undefined} className="ses-seg">
          <span>{past && <i style={{ ['--f' as string]: parts[i] }} />}</span>
        </button>
      ))}
    </nav>
  );
});

/**
 * Finishing while sets are still to log: a press and hold, so a stray tap in this slot can never end a session.
 * A fill sweeps across from the left in HOLD_TO_FINISH (amber over amber in shadow, linear: it is the time held);
 * letting go early takes it back; when it is full a heavy tap is felt and the session finishes.
 */
function HoldToFinish({ onDone }: { onDone: () => void }) {
  const fill = useRef<HTMLSpanElement>(null);
  const ink = useRef<HTMLSpanElement>(null);
  const timer = useRef(0);
  const runs = useRef<Animation[]>([]);
  const holding = useRef(false);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => () => { clearTimeout(timer.current); runs.current.forEach((a) => a.cancel()); }, []);
  /** the fill and its ink, from where they stand now to `to` (0: empty, 1: full) */
  const sweep = (to: 0 | 1, duration: number, easing: string) => {
    const a = fill.current, b = ink.current;
    if (!a || !b || typeof a.animate !== 'function') return;
    const now = (el: HTMLElement) => new DOMMatrixReadOnly(getComputedStyle(el).transform).m41 / (el.offsetWidth || 1);
    const fa = now(a), fb = now(b);
    runs.current.forEach((r) => r.cancel());
    const at = (k: number) => `translateX(${k * 100}%)`;
    // a sweep is feedback, not decoration: it runs under reduced motion too (letting go puts it back at once there)
    runs.current = [
      a.animate([{ transform: at(fa) }, { transform: at(to - 1) }], { duration, easing, fill: 'forwards' }),
      b.animate([{ transform: at(fb) }, { transform: at(1 - to) }], { duration, easing, fill: 'forwards' }),
    ];
  };
  const start = () => {
    if (holding.current) return;
    holding.current = true;
    sweep(1, HOLD_TO_FINISH, 'linear');
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { holding.current = false; haptic('heavy'); done.current(); }, HOLD_TO_FINISH);
  };
  const stop = () => {
    if (!holding.current) return;
    holding.current = false;
    clearTimeout(timer.current);
    sweep(0, reducedMotion() ? 0 : ms.fast, cssEase('lift'));
  };
  return (
    <button type="button" className="btn btn-lg ses-hold" data-quiet=""
      onPointerDown={(e) => { if (e.button === 0) start(); }} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop}
      onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); start(); } }}
      onKeyUp={(e) => { if (e.key === 'Enter' || e.key === ' ') stop(); }}
      onContextMenu={(e) => e.preventDefault()}>
      <span className="btn-label">Hold to finish</span>
      <span ref={fill} className="ses-hold-fill" aria-hidden="true"><span ref={ink} className="ses-hold-ink">Hold to finish</span></span>
    </button>
  );
}

/**
 * The rest, with the slot's lock on its bar. It is added to the page a moment after the session opens (skipped by style
 * and layout, `off`), styled and laid out unseen a moment later (`staged`), and waits there: it is never added or
 * removed under a cut. When a set is logged it takes that rest's words, while the card holds the logged set; the cut
 * into rest only shows it (`in`); the cut away hides it again (`staged`). It draws again only when its own props
 * change, never with the page under it.
 */
const RestSlot = memo(function RestSlot({ slot, view, onMount, ...rest }: Omit<ComponentProps<typeof RestScreen>, 'locked' | 'view' | 'action'> & {
  slot: Cell<Slot>; view: Cell<RestView>;
  /** told which rest it shows (null once it has gone) */
  onMount: (r: RestState | null) => void;
}) {
  const v = useCell(view);
  const r = rest.rest;
  useLayoutEffect(() => { onMount(r); return () => onMount(null); }, [r, onMount]);
  // I'm ready follows the slot's lock by itself: locking it draws the button, not the rest
  const end = rest.onEnd;
  const action = useMemo(() => <ReadyButton slot={slot} onEnd={end} />, [slot, end]);
  return <RestScreen {...rest} view={v} action={action} />;
});
/** The rest's one action, in the box Log set had. It takes no tap until the edge of the cut that brought the rest in
 *  has passed (the second tap of a double tap on Log set must never end the rest it started), and answers from then on.
 *  It never wears the held look: it is not the control that was pressed. */
function ReadyButton({ slot, onEnd }: { slot: Cell<Slot>; onEnd: () => void }) {
  const locked = shut(useCell(slot));
  return <Button variant="primary" size="lg" aria-disabled={locked || undefined} data-slot={locked ? 'locked' : 'open'} onClick={() => { if (!locked) onEnd(); }}>I’m ready</Button>;
}
/** The page under the rest. While the rest is on screen it steps aside, so the wall shows behind the clock. Only this
 *  draws again when it does: the page itself is handed in as it stands. */
function Page({ rest, children }: { rest: Cell<RestView>; children: ReactNode }) {
  return <div className="ses-page" data-away={useCellIs(rest, 'in') ? '' : undefined}>{children}</div>;
}
function CardioSlot({ slot, ...rest }: Omit<ComponentProps<typeof CardioPanel>, 'locked'> & { slot: Cell<Slot> }) {
  return <CardioPanel {...rest} locked={shut(useCell(slot))} />;
}
/** The record, plainly in the page: it has no exit of its own (the session's blade wipes it into the rest, `onDone`).
 *  The rest it covers is shown under it once its dim has finished (`onDim`, `fast` after it is first drawn), and only
 *  then is its clock handed in, so the room goes down over the session before anything of the rest can show through. */
function RecordSlot({ pr, endsAt, view, onDim, onDone }: { pr: PR; endsAt: number | null; view: Cell<RestView>; onDim: () => void; onDone: () => void }) {
  const under = useCellIs(view, 'in');
  const dim = useRef(onDim);
  dim.current = onDim;
  useEffect(() => { const t = window.setTimeout(() => dim.current(), ms.fast); return () => clearTimeout(t); }, []);
  return <PRMoment pr={pr} onDone={onDone} restEndsAt={under ? endsAt : null} />;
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
  // the rest running now (null when none). Its screen stands in the page from a moment after the session opens, unseen,
  // showing the last rest (or none): a logged set only changes its words. Where it stands (off, staged, in) is a cell:
  // showing it draws the rest, the page's wrapper and the form frame, never the whole screen.
  const [rest, setRest] = useState<Rest | null>(null);
  const [restView] = useState(() => cell<RestView>('off'));
  const restMounted = useRef<RestState | null>(null);
  const onRestMount = useCallback((r: RestState | null) => { restMounted.current = r; }, []);
  const lastRest = useRef<Rest | null>(null);
  if (rest) lastRest.current = rest;
  const [restHost, setRestHost] = useState(false);
  const hosting = !!session;
  useEffect(() => {
    if (!hosting) return;
    // once the session has arrived and settled; a set logged sooner than this builds it there and then
    const t = window.setTimeout(() => startTransition(() => setRestHost(true)), ms.cinematic + ms.settle);
    return () => clearTimeout(t);
  }, [hosting]);
  // added skipped by style and layout, then styled and laid out (unseen) a moment later, where it waits from then on:
  // a logged set then changes only its words
  useEffect(() => {
    if (!restHost) return;
    const t = window.setTimeout(() => { if (restView.get() === 'off') restView.set('staged'); }, ms.slow);
    return () => clearTimeout(t);
  }, [restHost, restView]);
  const [pr, setPr] = useState<PR | null>(null);
  // the full record moment plays once per exercise in a session; a later, better set moves the chip's seal
  const [celebrated] = useState(() => new Set<string>());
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
  const startedAt = session?.startedAt ?? 0;
  // a day logged after the fact names its day where the running clock would stand (the stored date is the session's)
  const backdated = !!session && session.date !== today() ? session.date : null;
  const clock = useMemo(() => (backdated ? <span className="t-label ses-for">{loggingFor(backdated)}</span> : <Elapsed since={startedAt} />), [startedAt, backdated]);

  // ---- the bottom slot: from the Log set press until the next state has arrived, it takes no tap ----
  // (a cell, not state: arming and locking it draws the bar, the guard and I'm ready, never the whole screen)
  const [slot] = useState(() => cell<Slot>('open'));
  const lockRef = useRef<{ timer: number; safety: number }>({ timer: 0, safety: 0 });
  const toSlot = useCallback((s: Slot) => slot.set(s), [slot]);
  const isLocked = useCallback(() => shut(slot.get()), [slot]);
  const arm = useCallback(() => { if (slot.get() === 'open') toSlot('armed'); }, [slot, toSlot]);
  const disarm = useCallback(() => { if (slot.get() === 'armed') toSlot('open'); }, [slot, toSlot]);
  /** No tap from now; `held` keeps the bar pressed under it (a Log set), so it never reads as armed meanwhile. */
  const lock = useCallback((held = false) => {
    const l = lockRef.current;
    clearTimeout(l.timer); clearTimeout(l.safety);
    toSlot(held ? 'held' : 'locked');
    l.safety = window.setTimeout(() => toSlot('open'), LOCK_MAX);
  }, [toSlot]);
  /** open the slot again `after` ms from now (at once for 0) */
  const release = useCallback((after: number) => {
    const l = lockRef.current;
    clearTimeout(l.timer);
    const go = () => { clearTimeout(l.safety); toSlot('open'); };
    if (after <= 0) go(); else l.timer = window.setTimeout(go, after);
  }, [toSlot]);
  /** open it in the frame the running cut's edge has passed (at once when the change was made without one): the next
   *  state has arrived, and the lock has covered the whole cut, so the second tap of a double tap meets nothing */
  const releaseAfterCut = useCallback(() => { edgeGone(() => release(0)); }, [release]);
  // the set the card holds until its move, and the move's timer
  const [held, setHeld] = useState<Held | null>(null);
  const moveTimer = useRef<Pace>({ raf: 0, timer: 0 });
  const ending = useRef(false);
  useEffect(() => () => { unpace(moveTimer.current); clearTimeout(lockRef.current.timer); clearTimeout(lockRef.current.safety); }, []);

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

  // A record set before more lifting at once (a pair's partner, a drop set) does not take the screen there, where no
  // rest is counting: the chip's seal marks it, and it takes the screen over the rest that ends the round (still once a
  // block, and only if its set still stands).
  const owed = useRef<{ cursor: number; p: PR; s: number } | null>(null);
  // what follows the record's dim: the rest it covers shown under it, the page under that moved on
  const afterDim = useRef<(() => void) | null>(null);
  const dimmed = useCallback(() => { const f = afterDim.current; afterDim.current = null; f?.(); }, []);
  const onLogged = useCallback((info: Logged) => {
    if (!session || !block || block.kind === 'cardio') return;
    // no tap until the next state has arrived; the bar stays pressed meanwhile
    lock(true);
    // the card holds the logged set for `fast` from the tap, in the same frame as the stamp; then one move
    setHeld({ cursor, i: info.i, s: info.s, set: info.set });
    unpace(moveTimer.current);
    const at = Date.now();
    // the tap's own task ends here: the record check and the rest (and its building) follow in the next one
    window.setTimeout(() => {
      // the move, `fast` after the tap; a cut is asked for early enough that its edge leaves then, and never before the
      // chip's strike is whole, so its first picture holds the strike whole (under reduced motion there is no edge and
      // no strike: the change is made at the moment itself)
      const later = (f: () => void, cut = false) => pace(moveTimer.current, at + ms.fast, f, cut && !reducedMotion(), cut ? info.whole : 0);
      const slotPlan = block.slots[info.i];
      const ex = EXERCISES[slotPlan.exerciseId];
      const sessions = getState().sessions;
      const live = getState().active!;
      // a record beats every earlier session and every set of this exercise logged before it today
      const p = prFor(sessions, ex.id, info.set);
      const before = logsOf(block, live)[info.i].sets.filter((x, j) => j !== info.s && x.done && !x.drop);
      const best = before.reduce<SetLog | null>((a, x) => (!a || e1rm(x) > e1rm(a) ? x : a), null);
      const record = !!p && (!best || e1rm(info.set) > e1rm(best) + 1e-9);
      // the screen is the record's once per exercise and once per block at most, and only for more weight or a stronger set
      const worthy = (r: PR) => !celebrated.has(r.exerciseId) && !tookOver.has(cursor) && recordWords(r, sessions).type !== 'reps';
      const isDropNext = block.kind === 'single' && logsOf(block, live)[0].sets[info.s + 1]?.drop;
      // more lifting follows at once (the partner of a pair, a drop set): no rest is counting there
      const goesOn = !info.roundDone || !!isDropNext;
      if (owed.current && owed.current.cursor !== cursor) owed.current = null;
      let take: PR | null = null;
      if (goesOn) {
        if (record && worthy(p!) && !owed.current) owed.current = { cursor, p: p!, s: info.s };
      } else {
        // the round ends: a record owed from earlier in it first, if its set still stands; else this set's own
        const o = owed.current;
        owed.current = null;
        const stands = o ? logsOf(block, live).find((l) => l.exerciseId === o.p.exerciseId)?.sets[o.s] : undefined;
        take = o && stands?.done && stands.weight === o.p.set.weight && stands.reps === o.p.set.reps && worthy(o.p) ? o.p : record && worthy(p!) ? p! : null;
      }
      if (take) { celebrated.add(take.exerciseId); tookOver.add(cursor); }
      // no rest: the partner of a pair, a drop set, or the session's last set. The page moves in place, in one move on
      // one clock, and the slot answers once that move has ended (`fast` and `base` from the tap).
      const stay = () => later(() => {
        info.lift();
        if (take) {
          // the session's last set: the record over the page; the page under it moves on a moment later, in slices
          afterDim.current = null;
          setPr(take);
          window.setTimeout(() => startTransition(() => setHeld(null)), 0);
          release(2 * ms.settle);
          return;
        }
        setHeld(null);
        release(at + ms.fast + ms.base - Date.now());
      });
      if (goesOn) { stay(); return; }
      // rest, with a preview of what comes next: where it stands, then the set or the prescription in the one form
      let next: RestState['next'] = null;
      let done: string | undefined, to: number | undefined;
      const upNext = (id: string, name: string, beat: string, place?: string, set?: SetSpec, facts?: string[]): RestState['next'] =>
        ({ id, name, beat, place, set, facts, line: [place, set && specWords(set), ...(facts ?? [])].filter(Boolean).join(', ') });
      const after = nextSet(block, logsOf(block, live));
      if (after) {
        const ns = block.slots[after.i], nl = logsOf(block, live)[after.i];
        next = upNext(ns.exerciseId, EXERCISES[ns.exerciseId].name, beatLine(ns, slotHistory(ns, live.id)[0], after.s, nl.sets[after.s], today()),
          nl.sets[after.s].drop ? 'Drop set' : `Set ${after.s + 1} of ${nl.sets.filter((x) => !x.drop).length}`,
          specFor(ns.exerciseId, nl.sets[after.s].weight, repStr(ns.reps)));
      } else {
        const nb = blocks[cursor + 1];
        if (nb && nb.kind !== 'cardio') {
          const ns = nb.slots[0], nl = logsOf(nb, live)[0];
          next = upNext(ns.exerciseId, EXERCISES[ns.exerciseId].name, beatLine(ns, slotHistory(ns, live.id)[0], 0, nl.sets[0], today()), undefined,
            specFor(ns.exerciseId, nl.sets[0].weight, repStr(ns.reps), nl.sets.filter((x) => !x.drop).length));
        } else if (nb && nb.kind === 'cardio') {
          next = upNext(nb.cardio.demo, nb.cardio.name, nb.cardio.details[0], undefined, undefined, [`${nb.cardio.minutes} min`]);
        }
        if (!nb) { stay(); return; } // last set of the session: no rest needed
        // the block is over: the rest says so, and its end goes straight on to what it announced
        done = block.kind === 'superset' ? 'Superset done' : 'Exercise done';
        to = cursor + 1;
      }
      // the clock counts from the tap
      const endsAt = at + slotPlan.rest * 1000;
      const state: Rest = { endsAt, total: slotPlan.rest, next, logged: { exerciseId: ex.id, idx: info.s, rir: info.set.rir, label: `${ex.short}, set ${info.s + 1}` }, done, to };
      // its words now, styled and laid out unseen (where it already waits) while the card holds: the move only shows it
      flushSync(() => { setRest(state); restView.set('staged'); });
      // the cut to rest: the clock is already running behind the edge. A record that takes the screen covers it instead.
      later(() => {
        ending.current = false;
        if (take) {
          info.lift();
          // the record first, over the session; the rest it covers (standing ready) is shown under it once the record's
          // dim has finished (RecordSlot), and the page under that moves on then, in slices
          afterDim.current = () => { restView.set('in'); startTransition(() => setHeld(null)); };
          setPr(take);
          release(2 * ms.settle);
          return;
        }
        // the cut changes one thing, the rest arriving: it only shows the rest that stands ready (it is built here only
        // for a set logged before the rest has been added to the page). The page under it moves on to the next set
        // once the edge has passed, unseen and in slices; the slot answers in that frame.
        const asked = performance.now();
        cutTo(() => { if (!reducedMotion()) learnCut(asked); if (restMounted.current !== state) setRest(state); restView.set('in'); info.lift(); });
        afterCut(() => startTransition(() => setHeld(null)));
        releaseAfterCut();
      }, !take);
    }, 0);
  }, [session, block, blocks, cursor, celebrated, tookOver, lock, release, releaseAfterCut, restView]);
  // The record leaves by the session's own blade (settle, ease.cut, the 2 px --cut line, forward: the cut into rest),
  // which wipes it into the rest already counting under it (or the page, after the session's last set). The slot takes
  // no tap until that edge has passed; the record swallows the taps that follow its Continue as it goes (PRMoment).
  const closeRecord = useCallback(() => { lock(); cutTo(() => { dimmed(); setPr(null); }); releaseAfterCut(); }, [lock, releaseAfterCut, dimmed]);
  // the rest is over: back to the set, the same edge the other way; or, after a block, on to the next one in the same
  // cut. The cut hides the rest, it does not unmount it: it only shows the page that stands under it, and the rest
  // waits, unseen, for the next one (it is no longer the rest running once that edge has passed).
  const restNow = useRef(rest);
  restNow.current = rest;
  // the rest's own controls, the same functions from render to render, so the rest draws again only when it changes
  const changeRest = useCallback((r: RestState) => setRest((was) => (was ? { ...was, ...r } : was)), []);
  const rirRest = useCallback((v: number) => { const r = restNow.current; if (r) updateSet(r.logged.exerciseId, r.logged.idx, { rir: v }); }, []);
  const endRest = useCallback(() => {
    const gone = restNow.current;
    if (!gone || ending.current) return;
    ending.current = true;
    lock();
    const to = gone.to;
    if (to === undefined) cutTo(() => restView.set('staged'), 'back');
    else cutTo(() => { restView.set('staged'); setStill((n) => n + 1); go(to); }, 'on');
    afterCut(() => startTransition(() => setRest((r) => (r === gone ? null : r))));
    releaseAfterCut();
  }, [go, lock, releaseAfterCut, restView]);

  // the quiet way out: the same element from render to render
  const exit = useMemo(() => <Button variant="quiet" size="sm" onClick={() => setFinishOpen(true)}>Finish workout</Button>, []);

  const disarmDiscard = () => { setArmed(false); setHolding(false); window.clearTimeout(hold.current); };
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
  const closeFinish = () => { setFinishOpen(false); disarmDiscard(); };
  // the store changes inside the cut (navigate's `before`), so the page you leave is captured as it stood
  const finish = () => {
    const any = done > 0 || session.cardioDone.length > 0;
    closeFinish();
    navigate(any ? `/summary/${encodeURIComponent(session.id)}` : '/', { before: () => { finishSession(); } });
  };
  const leave = () => { closeFinish(); navigate('/'); };
  const discard = () => { closeFinish(); navigate('/', { before: discardSession }); };
  const armDiscard = () => {
    setArmed(true); setHolding(true);
    window.clearTimeout(hold.current);
    hold.current = window.setTimeout(() => setHolding(false), ARM_HOLD);
  };
  // on to the next block: the slot takes no tap until the next block has slid in and settled
  const advance = () => {
    if (cursor + 1 < blocks.length) { lock(); go(cursor + 1); release(ms.instant + ms.base + ms.settle); } else setFinishOpen(true);
  };

  return (
    <div className="ses">
      {/* while resting, the page steps aside so the wall shows behind the clock */}
      <Page rest={restView}>
        <header className="ses-head gutter">
          <div ref={seat} className="ses-head-row" />
          <Segments names={blocks.map(blockName)} parts={blocks.map(blockPart)} dones={blocks.map(blockDone)} cursor={cursor} go={go} />
        </header>

        <BlockStage key={still} cursor={cursor} dir={dir} go={go} count={blocks.length}>
          {block.kind === 'cardio'
            ? <CardioSlot slot={slot} c={block.cardio} session={session} head={head} clock={clock} last={cursor + 1 >= blocks.length} onAdvance={advance} exit={exit} />
            : <StrengthPanel block={block} session={session} index={cursor} total={blocks.length} onLogged={onLogged} covered={!!pr} rest={restView} onAdvance={advance} head={head} clock={clock} exit={exit}
                held={held} slot={slot} locked={isLocked} onArm={arm} onDisarm={disarm} />}
        </BlockStage>
      </Page>

      {(restHost || rest) && (
        <RestSlot slot={slot} view={restView} onMount={onRestMount} rest={rest ?? lastRest.current ?? NO_REST} done={(rest ?? lastRest.current)?.done}
          onChange={changeRest} onEnd={endRest} onRir={rirRest} />
      )}
      {/* the record, over the rest that is already running under it; the session's blade takes it away */}
      {pr && <RecordSlot pr={pr} endsAt={rest?.endsAt ?? null} view={restView} onDim={dimmed} onDone={closeRecord} />}
      {/* a tap in the bottom slot while it is locked lands here, on nothing, whatever stands in the slot (the record's
          Continue included): the second tap of a double tap never reaches the next state's action */}
      <SlotGuard slot={slot} />

      {/* one exit. The session stays visible behind the sheet. Finish owns the bottom slot (where Log set is); discard
          is first and quiet, asks twice in its own row, and its confirm cannot be taken for 700 ms. With sets still to
          log, Finish is a press and hold. */}
      <Later>
        <WhileShut open={finishOpen}>
        <Sheet open={finishOpen} onClose={closeFinish} title={day.title}>
          {backdated && <p className="t-label fin-for">{loggingFor(backdated)}</p>}
          <div className="fin-ledger">
            <div><span className="t-label">Sets logged</span><span><span className="t-numeral-3">{done}</span><span className="t-label"> of {total}</span></span></div>
            <div><span className="t-label">Time</span><span><span className="t-numeral-3"><Minutes since={session.startedAt} /></span><span className="t-label"> min</span></span></div>
          </div>
          {done < total && <p className="t-body-2 mt-3 text-concrete">{total - done} sets not logged. They won’t count toward progression.</p>}
          <div className="fin-actions">
            <div className="fin-discard">
              {armed
                ? <Button key="confirm" variant="destructive" confirm autoFocus aria-disabled={holding || undefined} data-hold={holding ? '' : undefined} data-haptic="heavy"
                    onClick={() => { if (!holding) discard(); }}>Discard. Nothing is saved.</Button>
                : <Button key="ask" variant="quiet" size="sm" data-haptic="warning" onClick={armDiscard}>Discard session</Button>}
            </div>
            <Button variant="secondary" onClick={leave}>Leave for now</Button>
            {done < total
              ? <HoldToFinish onDone={finish} />
              : <Button variant="primary" size="lg" icon="check" onClick={finish}>Finish session</Button>}
          </div>
        </Sheet>
        </WhileShut>
      </Later>
    </div>
  );
}
