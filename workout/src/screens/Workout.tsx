// THE SESSION (DESIGN.md section 8: the numerals; logging a set stamps the chip and cuts to rest).
// One screen that does not scroll on a phone: a header (name, set, the running clock, one segment per exercise),
// the form frame (the TV, in whatever room is left, or folded to its strip), the coach line, the set chips, two
// numerals, the quiet way out, and one lit bar in one slot: Log set, Next exercise, I'm ready. Layout and states
// live in ./session.css. The logging calls, their order and their timers are the ones this screen has always had.
//
// Logging a set, from the finger down (DESIGN.md section 6: confirm in place, then move):
//   pointer down   the chip fills (bone for one frame, then iron with its figures); the bar takes no other tap
//   the tap        the set is stored, the chip is stamped (spring.stamp, and a 2 px --cut strike over its corner),
//                  one tap in the hand. Nothing else runs in that task. The whole card holds the logged set for `fast`.
//   the next task  the set-logged sound, the lamp, the record check; the rest (standing unseen in the page since the
//                  session opened) takes this rest's words while the card holds
//   `fast` later   one move: the blade cuts into rest (the clock counting from the tap; the cut only shows the rest,
//                  and is asked for a frame or two early so that its edge leaves on time), or the record takes the
//                  screen, or a superset moves to its partner in one motion (the numerals roll, the thumb slides, the
//                  partner's TV is shown).
//   then           the bottom slot takes its next tap `settle` after that move has ended (the rule for sheets).
// Nothing on that path adds or removes elements in the frames that must be quick (one added anywhere restyles the
// whole document in this app): the chips keep one set of elements whatever they show, a pair keeps a TV for each of
// its exercises, and the rest is shown and hidden, never mounted under a cut.
import { AnimatePresence, type Transition, motion, useReducedMotion } from 'framer-motion';
import { type ComponentProps, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject, memo, startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { ambient } from '../ambient';
import { Icon } from '../components/Icon';
import { Button, Label, Sheet, Stepper } from '../components/ui';
import { EXERCISES, dayForSession } from '../data/program';
import type { ExerciseLog, SessionLog, SetLog, Tempo } from '../data/types';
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
import { Keypad } from '../workout/Keypad';
import { type StrengthBlock, beatLine, firstOpen, nextSet, tempoText } from '../workout/plan';
import { PRMoment, warmMedals } from '../workout/PRMoment';
import { NO_REST, RestScreen, type RestState, type RestView } from '../workout/RestScreen';
import { haptic } from '../motion/haptics';
import { Odometer } from '../motion/Odometer';
import { axisLock, createVelocity, rubberBand, swipeStep } from '../motion/physics';
import { type CutKind, afterCut, runCut, sharedTo, useAfterCut } from '../motion/route';
import { CUT_ANGLE, cssEase, duration, ms, reducedMotion, spring, tween } from '../motion/tokens';
import { vibeOf } from '../logic/storage';
import { narrate, prefetch } from '../lib/vibe';
import './session.css';

const mmss = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;
const repStr = (r: [number, number]) => (r[0] === r[1] ? `${r[0]}` : `${r[0]}–${r[1]}`);
const blockName = (b: Block) => (b.kind === 'cardio' ? b.cardio.name : b.kind === 'superset' ? `Superset ${b.group}` : EXERCISES[b.slots[0].exerciseId].short);
const logsOf = (b: StrengthBlock, s: SessionLog) => b.slots.map((x) => s.exercises.find((e) => e.exerciseId === x.exerciseId)!);
const num = (n: number) => String(+n.toFixed(2));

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
/** The strike: the blade's 2 px line drawn across the chip's corner (cut, `fast`), then gone (lift, `fast`). */
const STRIKE: Keyframe[] = [
  { transform: `rotate(${CUT_ANGLE}deg) scaleY(0)`, opacity: 1, easing: cssEase('cut') },
  { transform: `rotate(${CUT_ANGLE}deg) scaleY(1)`, opacity: 1, offset: 0.5, easing: cssEase('lift') },
  { transform: `rotate(${CUT_ANGLE}deg) scaleY(1)`, opacity: 0 },
];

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
 * earlier, so that the edge itself leaves at `due`: until it does, the page stands as it was. A hidden page has no
 * frames; a timer stands in.
 */
function pace(p: Pace, due: number, f: () => void, cut = false) {
  unpace(p);
  let last = 0;
  const run = () => { unpace(p); f(); };
  const step = (t: number) => {
    if (last) learnFrame(t - last);
    last = t;
    const lead = cut ? Math.max(cutFrames(), cutLag) : 0;
    // the frame whose successor would be late is the one to act in
    if (Date.now() + lead + frameMs / 2 >= due) { run(); return; }
    p.raf = requestAnimationFrame(step);
  };
  p.raf = requestAnimationFrame(step);
  p.timer = window.setTimeout(run, Math.max(0, due - Date.now()) + 100);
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
    li.animate(STAMP.frames, { duration: STAMP.duration, easing: 'linear' });
    li.querySelector<HTMLElement>('.ses-strike')?.animate(STRIKE, { duration: 2 * ms.fast, easing: 'linear' });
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

/**
 * A logged set, opened from its chip. It edits a draft: Done stores what changed (the same updateSet calls as ever);
 * the close button, a drag down and Escape leave the set as it was. Minus and plus are 56 px (DESIGN.md section 4).
 */
function EditSet({ log, idx, onClose }: { log: ExerciseLog; idx: number; onClose: () => void }) {
  const s = log.sets[idx];
  const bw = EXERCISES[log.exerciseId].load === 'bodyweight';
  const [draft, setDraft] = useState(() => ({ weight: s.weight, reps: s.reps, rir: s.rir }));
  const done = () => {
    if (draft.weight !== s.weight) updateSet(log.exerciseId, idx, { weight: draft.weight });
    if (draft.reps !== s.reps) updateSet(log.exerciseId, idx, { reps: draft.reps });
    if (draft.rir !== s.rir) updateSet(log.exerciseId, idx, { rir: draft.rir });
    onClose();
  };
  return (
    <div className="ses-edit">
      {!bw && <div><Label>Weight</Label><Stepper size="xl" value={draft.weight} onChange={(v) => setDraft((d) => ({ ...d, weight: v }))} step={5} max={50} unit="lb" label="Weight" /></div>}
      <div><Label>Reps</Label><Stepper size="xl" value={draft.reps} onChange={(v) => setDraft((d) => ({ ...d, reps: Math.round(v) }))} step={1} max={50} unit="reps" label="Reps" /></div>
      <div>
        <Label>Reps left in the tank</Label>
        <div className="rest-rir-row mt-2" role="radiogroup" aria-label="Reps in reserve">
          {[0, 1, 2, 3].map((r) => (
            <button key={r} type="button" role="radio" aria-checked={draft.rir === r} onClick={() => setDraft((d) => ({ ...d, rir: r }))} className="t-data">{r === 3 ? '3+' : r}</button>
          ))}
        </div>
      </div>
      {/* Done stores the draft, so it is the sheet's lit action, in the slot Log set has; Undo is quiet, above it */}
      <div className="ses-edit-actions">
        <Button variant="quiet" size="sm" onClick={() => { updateSet(log.exerciseId, idx, { done: false }); onClose(); }}>Undo set</Button>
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
 * The figure rolls whenever its value changes on screen: your own steps, and a superset moving to its partner.
 */
const NumPlate = memo(function NumPlate({ kind, label, value, unit, step, onChange, onOpen }: {
  kind: 'weight' | 'reps'; label: string; value: number;
  /** the whole unit line: "lb each", "reps each side" */
  unit: string; step: number;
  onChange: (v: number) => void; onOpen: (kind: 'weight' | 'reps') => void;
}) {
  const decimals = Number.isInteger(value) ? 0 : Number.isInteger(value * 10) ? 1 : 2;
  const chars = value.toFixed(decimals).length;
  const fit = chars <= 2 ? 1 : chars === 3 ? 0.78 : chars === 4 ? 0.6 : 0.48;
  return (
    <div className="plate ses-num" role="group" aria-label={label}>
      <button type="button" className="ses-num-fig" data-numeral={kind} style={{ ['--fit' as string]: fit }} onClick={() => onOpen(kind)} aria-label={`${label}, ${value} ${unit}. Type a value`}>
        <span className="ses-fig-line"><Figure value={value} decimals={decimals} /></span>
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
/** A screen under 800 px has no room for a readable TV above the numerals: there the frame starts folded. */
const shortScreen = () => typeof window !== 'undefined' && window.innerHeight < 800;
/** The least window the TV is read in (its label, its picture and most of its keys); less room makes an open by hand
 *  a panel over the dock. */
const PANEL_MIN = 240;
/**
 * The TV in a frame that folds to its 56 px strip. On a screen 800 px or taller it is open until the session's first
 * set is logged and folded after it, in whatever room the numerals leave; on a shorter one it starts folded. A fold or
 * an open by hand wins, and is kept for this session (sessionStorage). Folded, the strip carries the tempo; open, the
 * TV's own ring does.
 *
 * Where the room left over cannot show the TV whole (under 240 px: a short screen, a pair's extra lines), an open by
 * hand is a panel instead: the dock (the pair, the coach line, the chips and the numerals) steps aside at `fast`, then
 * the TV opens over it down to the dock's foot at `base`. It folds back to the strip by the strip (the TV out at
 * `fast`, then the dock back at `base`), at once for a finger on Log set (so the chip it fills is seen in that frame),
 * and unseen under the rest that follows a logged set. It is a look, not a setting: it is not kept for the next set.
 */
const FormFrame = memo(function FormFrame({ sessionId, line, logged, covered, rest, reel, exerciseId, suspended, dock, touching }: {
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
  /** the dock the panel opens over (a short screen) */
  dock: RefObject<HTMLDivElement>;
  /** the set under the finger on Log set */
  touching: Cell<Touch | null>;
}) {
  const reduce = useReducedMotion();
  // the panel is a look: on a short screen an open kept from before is not opened again over the numerals
  const [hand, setHand] = useState(() => { const h = handOf(sessionId); return h === 'open' && shortScreen() ? null : h; });
  // the fold can happen unseen: under the rest or the record that covers the page
  const settled = useCellIs(rest, 'in') || covered;
  // open until the first set (on a tall screen), and the fold never happens in view: under the rest or the record
  // (which only ever follow a logged set), once the edge that brought it in has passed
  const [auto, setAuto] = useState(() => !logged && !shortScreen());
  useEffect(() => { if (settled) return afterCut(() => setAuto(false)); }, [settled]);
  // a session whose only set was taken back opens it again
  useEffect(() => { if (!logged && !shortScreen()) setAuto(true); }, [logged]);
  const open = hand ? hand === 'open' : auto;
  // opened by hand where the room the numerals leave cannot show the TV whole: a panel over the dock (decided at the
  // tap, from the room measured then)
  const [over, setOver] = useState(false);
  // a fold for a finger on Log set is made at once, so the chip it fills is seen in the same frame (the dock keeps no
  // transition until the frame is opened again)
  const [snap, setSnap] = useState(false);
  const fold = useCallback((now: boolean) => { setSnap(now); setOver(false); setHand('shut'); }, []);
  // folded away it is not laid out at all, so the TV asks for nothing
  const [gone, setGone] = useState(!open);
  useEffect(() => { if (open) setGone(false); }, [open]);
  // the panel's window stays as tall as it was while the TV fades out of it
  const [panel, setPanel] = useState(false);
  if (over && !panel) setPanel(true);
  const stage = useRef<HTMLDivElement>(null);
  // the panel: the dock steps aside under it, and comes back as the panel folds (at once for a finger on Log set) ...
  useLayoutEffect(() => {
    const d = dock.current;
    if (!d) return;
    if (over) d.setAttribute('data-under', ''); else d.removeAttribute('data-under');
    if (snap) d.setAttribute('data-snap', ''); else d.removeAttribute('data-snap');
  }, [over, snap, dock]);
  // ... and the window reaches the dock's foot: the dock's height, measured by the browser after layout, never read
  // from here
  useLayoutEffect(() => {
    const d = dock.current, s = stage.current;
    if (!panel || !d || !s || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([e]) => {
      const h = e.borderBoxSize?.[0]?.blockSize ?? e.contentRect.height;
      s.style.setProperty('--dock-h', `${Math.round(h)}px`);
    });
    ro.observe(d, { box: 'border-box' });
    return () => ro.disconnect();
  }, [panel, dock]);
  // it folds back for a finger on Log set, and unseen under the rest or the record
  useEffect(() => {
    if (!over) return;
    if (settled) return afterCut(() => fold(true));
    return touching.sub(() => { if (touching.get()) fold(true); });
  }, [over, settled, touching, fold]);
  // the strip's glyphs, the TV and the window's measuring wait until the cut that brought the session in has started
  const past = useAfterCut();
  // a short window shows the top of the TV; it scrolls inside and its foot fades while there is more below. It is
  // read only where layout is already done (a scroll, a resize), never forced from here.
  const win = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    const el = win.current;
    if (!el || gone || !past) return;
    const read = () => setMore(el.scrollTop + el.clientHeight < el.scrollHeight - 2);
    el.addEventListener('scroll', read, { passive: true });
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(read);
    ro?.observe(el);
    for (const tv of el.children) ro?.observe(tv);
    return () => { el.removeEventListener('scroll', read); ro?.disconnect(); };
  }, [gone, past]);
  const toggle = () => {
    const next = !open;
    if (!next) { fold(false); try { sessionStorage.setItem(FORM_KEY, sessionId); } catch { /* private mode */ } return; }
    // the room the numerals leave the TV, read at the tap (the window's insets are 64 above and 8 below)
    const room = (stage.current?.clientHeight ?? 0) - 72;
    const asPanel = room < PANEL_MIN;
    setGone(false);
    setSnap(false);
    setOver(asPanel);
    setHand('open');
    // the panel is not kept: every set starts on its numerals
    if (asPanel) return;
    try { sessionStorage.setItem(FORM_KEY, `${sessionId}:open`); } catch { /* private mode */ }
  };
  return (
    <div ref={stage} className="ses-stage" data-over={panel ? '' : undefined}>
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
        <motion.div ref={win} id="ses-tv" className="ses-tv" data-more={more ? '' : undefined} initial={false} aria-hidden={!open}
          animate={open ? { opacity: 1, y: 0 } : { opacity: 0, y: reduce ? 0 : -8 }}
          transition={open ? tween('base', 'weight', over ? duration.fast : 0) : snap ? { duration: 0 } : tween('fast', 'lift')}
          onAnimationComplete={() => { if (!open) { setGone(true); setPanel(false); } }}
          style={{ display: gone && !open ? 'none' : undefined, pointerEvents: open ? undefined : 'none' }}>
          {reel.map((r) => (
            <div key={r.id} className="ses-reel" data-on={r.id === exerciseId ? '' : undefined}>
              <VideoPrint id={r.id} tempo={r.tempo} suspended={suspended || !open || r.id !== exerciseId} compact />
            </div>
          ))}
        </motion.div>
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
/** What the bottom slot takes: any tap (`open`), the tap already under the finger (`armed`), or none (`locked`). */
type Slot = 'open' | 'armed' | 'locked';
/** The bar's action, which reads the slot: aria-disabled from the press on, and deaf to the finger once locked (session.css). */
function SlotButton({ gate, ...rest }: ComponentProps<typeof Button> & { gate: Cell<Slot> }) {
  const s = useCell(gate);
  return <Button {...rest} aria-disabled={s !== 'open' || undefined} data-slot={s} />;
}
/** While the slot is locked, a tap there lands on this, on nothing, whatever stands in the slot (the record's Continue
 *  too). It is always in the page and only switched on (session.css): adding it would restyle the whole document in the
 *  tap's own frame. */
function SlotGuard({ slot }: { slot: Cell<Slot> }) {
  return <div className="ses-guard" data-on={useCellIs(slot, 'locked') ? '' : undefined} aria-hidden="true" />;
}
/** The set just logged, which the card holds for `fast` before it moves (Workout owns it: the move is a cut). */
type Held = { cursor: number; i: number; s: number; set: SetLog };
type Logged = { i: number; s: number; set: SetLog; blockDone: boolean; roundDone: boolean };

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
  const allDone = !hold && !ns;
  // what is not the header, the chips, the numerals or the bar is drawn a frame after the session arrives under its cut
  const past = useAfterCut();
  // one geometry for the whole block: a pair's two rows of chips are the same cells
  const cols = Math.min(5, Math.max(...logs.map((l) => l.sets.length)));

  const cold = useStore((s) => vibeOf(s.settings) === 'cold');
  // a press let go off the button, with no click to follow, puts the chip back
  const unpress = useRef(0);
  useEffect(() => () => clearTimeout(unpress.current), []);
  const logSet = useCallback(() => {
    if (setIdx < 0 || !cur || hold || locked()) return;
    clearTimeout(unpress.current);
    updateSet(ex.id, setIdx, { done: true });
    // in the tap's own task: the store, one tap in the hand, the chip set down (the stamp's first frame)
    haptic('medium');
    touching.set(null);
    setStamp({ i: vi, s: setIdx, at: Date.now() });
    setPhase('idle');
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
    onLogged({ i: vi, s: setIdx, set: { ...cur, done: true }, blockDone, roundDone });
    if (!roundDone || (block.kind === 'single' && after[vi].sets[setIdx + 1]?.drop)) setReplay((r) => r + 1);
  }, [setIdx, cur, hold, locked, ex.id, block, vi, onLogged, cold, touching]);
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
    requestAnimationFrame(() => requestAnimationFrame(() => { if (touching.get() === t) touching.set({ ...t, fill: 'iron' }); }));
  };
  const unfill = () => { clearTimeout(unpress.current); touching.set(null); onDisarm(); };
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

      {/* the first logged set folds the frame, under the rest or the record that follows it; a move to the partner keeps it as it is */}
      <FormFrame sessionId={session.id} line={tempoText(tempo)} logged={logged} covered={!!covered} rest={rest} reel={reel} exerciseId={slotPlan.exerciseId}
        suspended={!!covered || phase !== 'idle'} dock={dock} touching={touching} />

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
              <p className="ses-facts t-data mt-1.5 text-concrete"><span>{working} × {repStr(slotPlan.reps)}{ex.perSide ? ' each side' : ''}</span><span>rest {slotPlan.rest} s</span></p>
            </div>
          </div>
        ) : cur && (
          <div className="ses-nums" data-solo={bw ? '' : undefined}>
            {!bw && <NumPlate kind="weight" label="Weight" value={cur.weight} unit={ex.load === 'pair' ? 'lb each' : 'lb'} step={5} onChange={changeWeight} onOpen={onOpen} />}
            <NumPlate kind="reps" label="Reps" value={cur.reps} unit={ex.perSide ? 'reps each side' : 'reps'} step={1} onChange={changeReps} onOpen={onOpen} />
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
              onPointerDown={press} onPointerUp={lift} onPointerCancel={unfill} onClick={logSet}>Log set {setIdx + 1}</SlotButton>}
      </div>

      {/* closed until asked for: none of it is in the cut that brings the session in */}
      <Later>
        <EditSheet edit={edit} log={editLog} onClose={closeEdit} />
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
/** The rest's one action, in the box Log set had. It takes no tap until the rest has arrived and settled. */
function ReadyButton({ slot, onEnd }: { slot: Cell<Slot>; onEnd: () => void }) {
  const locked = useCellIs(slot, 'locked');
  return <Button variant="primary" size="lg" aria-disabled={locked || undefined} data-slot={locked ? 'locked' : 'open'} onClick={() => { if (!locked) onEnd(); }}>I’m ready</Button>;
}
/** The page under the rest. While the rest is on screen it steps aside, so the wall shows behind the clock. Only this
 *  draws again when it does: the page itself is handed in as it stands. */
function Page({ rest, children }: { rest: Cell<RestView>; children: ReactNode }) {
  return <div className="ses-page" data-away={useCellIs(rest, 'in') ? '' : undefined}>{children}</div>;
}
function CardioSlot({ slot, ...rest }: Omit<ComponentProps<typeof CardioPanel>, 'locked'> & { slot: Cell<Slot> }) {
  return <CardioPanel {...rest} locked={useCell(slot) === 'locked'} />;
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
  const clock = useMemo(() => <Elapsed since={startedAt} />, [startedAt]);

  // ---- the bottom slot: from the Log set press until the next state has arrived, it takes no tap ----
  // (a cell, not state: arming and locking it draws the bar, the guard and I'm ready, never the whole screen)
  const [slot] = useState(() => cell<Slot>('open'));
  const lockRef = useRef<{ timer: number; safety: number }>({ timer: 0, safety: 0 });
  const toSlot = useCallback((s: Slot) => slot.set(s), [slot]);
  const isLocked = useCallback(() => slot.get() === 'locked', [slot]);
  const arm = useCallback(() => { if (slot.get() === 'open') toSlot('armed'); }, [slot, toSlot]);
  const disarm = useCallback(() => { if (slot.get() === 'armed') toSlot('open'); }, [slot, toSlot]);
  const lock = useCallback(() => {
    const l = lockRef.current;
    clearTimeout(l.timer); clearTimeout(l.safety);
    toSlot('locked');
    l.safety = window.setTimeout(() => toSlot('open'), LOCK_MAX);
  }, [toSlot]);
  /** open the slot again `after` ms from now */
  const release = useCallback((after: number) => {
    const l = lockRef.current;
    clearTimeout(l.timer);
    l.timer = window.setTimeout(() => { clearTimeout(l.safety); toSlot('open'); }, after);
  }, [toSlot]);
  /** open it `settle` after the running cut has passed (at once plus `settle` when the change was made without one) */
  const releaseAfterCut = useCallback(() => { afterCut(() => release(ms.settle)); }, [release]);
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

  const onLogged = useCallback((info: Logged) => {
    if (!session || !block || block.kind === 'cardio') return;
    lock();
    // the card holds the logged set for `fast` from the tap, in the same frame as the stamp; then one move
    setHeld({ cursor, i: info.i, s: info.s, set: info.set });
    unpace(moveTimer.current);
    const at = Date.now();
    // the tap's own task ends here: the record check and the rest (and its building) follow in the next one
    window.setTimeout(() => {
      // the move, `fast` after the tap; a cut is asked for early enough that its edge leaves then
      // (under reduced motion there is no edge: the change is made at the moment itself)
      const later = (f: () => void, cut = false) => pace(moveTimer.current, at + ms.fast, f, cut && !reducedMotion());
      const slotPlan = block.slots[info.i];
      const ex = EXERCISES[slotPlan.exerciseId];
      const sessions = getState().sessions;
      // a record beats every earlier session and every set of this exercise logged before it today
      const p = prFor(sessions, ex.id, info.set);
      const before = logsOf(block, getState().active!)[info.i].sets.filter((x, j) => j !== info.s && x.done && !x.drop);
      const best = before.reduce<SetLog | null>((a, x) => (!a || e1rm(x) > e1rm(a) ? x : a), null);
      const record = !!p && (!best || e1rm(info.set) > e1rm(best) + 1e-9);
      // the screen is the record's once per exercise and once per block at most, and only for more weight or a stronger set
      const takeover = record && !celebrated.has(ex.id) && !tookOver.has(cursor) && recordWords(p!, sessions).type !== 'reps';
      if (takeover) { celebrated.add(ex.id); tookOver.add(cursor); }
      // no rest: the partner of a pair, a drop set, or the session's last set. The page moves in place.
      const stay = () => later(() => {
        if (takeover) {
          // the record first; the page under it moves on a moment later, in slices
          setPr(p);
          window.setTimeout(() => startTransition(() => setHeld(null)), 0);
          release(2 * ms.settle);
          return;
        }
        setHeld(null);
        release(ms.base + ms.settle);
      });
      const isDropNext = block.kind === 'single' && logsOf(block, getState().active!)[0].sets[info.s + 1]?.drop;
      if (!info.roundDone || isDropNext) { stay(); return; }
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
        if (takeover) {
          // the record first; the rest it covers (standing ready) and the page under that a moment later, in slices
          setPr(p);
          window.setTimeout(() => { restView.set('in'); startTransition(() => setHeld(null)); }, 0);
          release(2 * ms.settle);
          return;
        }
        // the cut changes one thing, the rest arriving: it only shows the rest that stands ready (it is built here only
        // for a set logged before the rest has been added to the page). The page under it moves on to the next set
        // once the edge has passed, unseen and in slices.
        const asked = performance.now();
        cutTo(() => { if (!reducedMotion()) learnCut(asked); if (restMounted.current !== state) setRest(state); restView.set('in'); });
        afterCut(() => startTransition(() => setHeld(null)));
        releaseAfterCut();
      }, !takeover);
    }, 0);
  }, [session, block, blocks, cursor, celebrated, tookOver, lock, release, releaseAfterCut, restView]);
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
      {/* the record can show the rest that is already running under it */}
      <AnimatePresence>{pr && <PRMoment pr={pr} onDone={() => setPr(null)} restEndsAt={rest?.endsAt ?? null} />}</AnimatePresence>
      {/* a tap in the bottom slot while it is locked lands here, on nothing, whatever stands in the slot (the record's
          Continue included): the second tap of a double tap never reaches the next state's action */}
      <SlotGuard slot={slot} />

      {/* one exit. The session stays visible behind the sheet. Finish owns the bottom slot (where Log set is); discard
          is first and quiet, asks twice in its own row, and its confirm cannot be taken for 700 ms. With sets still to
          log, Finish is a press and hold. */}
      <Later>
        <WhileShut open={finishOpen}>
        <Sheet open={finishOpen} onClose={closeFinish} title={day.title}>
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
