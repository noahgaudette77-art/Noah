// SETTINGS (DESIGN.md sections 4, 7 and 8; taste board row 24). Quiet and grouped: four titled groups of plates,
// every line one row (Row below). The signature is the vibe, the one sound model and haptics, done properly. The two
// actions that wipe the log close the Data and backup group on a plate of their own, each saying what it removes.
// Both sheets end the same way: what happens to the copies, Export a copy first, then the words typed before the
// button wakes. Styles: src/screens/settings.css (.st-*).
//
// Data, backup, restore, import and export run through the same handlers this page always had. A wipe first keeps
// the log as it was (src/lib/backup.ts, keepBeforeWipe: a dated copy on this phone, sent once to the cloud, and
// automatic backups held for a day so the wiped log cannot replace it); for 30 days a row brings that copy back
// through the restore sheet. Back up now says what happened and keeps saying a failure until the next backup lands.
// The recovery code is shown as ID and Key with no dash; the restore field takes it with or without one (codeFrom),
// and another phone's code is adopted only once Merge or Replace is chosen, never as soon as its backup is found.
// Moving Day 1 asks first, says what changes, and can be undone for ten seconds; it writes nothing but
// settings.startDate. Sound is read through soundModel() and written only through soundPatch.* (src/lib/sound.ts),
// so the older stored fields of a pair always agree; choosing a vibe writes the master with it, as read, so the
// Sound switch stays where it is and a stored sound-off stays off. The Vibe control answers in the click (its thumb,
// and the Cold Open's slash) and writes the vibe as its thumb passes the middle, where its line changes too (Choice).
// Every press already ticks and taps by itself (src/motion/press.ts); a switch plays its own on and off.
import type { Transition } from 'framer-motion';
import { type CSSProperties, type HTMLAttributes, type KeyboardEvent, type ReactNode, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { version } from '../../package.json';
import { ambient } from '../ambient';
import { replayIntro } from '../components/ColdOpen';
import { Icon, type IconName } from '../components/Icon';
import { PageHeader } from '../components/Shell';
import { useOnline } from '../components/states';
import { Button, Sheet } from '../components/ui';
import { META } from '../data/program';
import { setVolume, unlockAudio } from '../lib/audio';
import { type Snapshot, type SnapshotKind, adoptCode, backupInfo, backupNow, fetchBackup, keepBeforeWipe, onBackupChange, pausedUntil, recoveryCode, resumeBackups, snapshots } from '../lib/backup';
import { canInstall, install, isStandalone, onInstallChange } from '../lib/install';
import { mwLive, useQuota } from '../lib/mw';
import { soundModel, soundPatch } from '../lib/sound';
import { today } from '../lib/today';
import { narrate, vfx } from '../lib/vibe';
import { diffDays, fmtLong, fmtShort, fmtWeekday, todayISO, weekday } from '../logic/dates';
import { type AppState, type Settings as Prefs, type Vibe, emptyState, mergeStates, parseState, vibeOf } from '../logic/storage';
import { getState, replaceState, setState, useStore } from '../logic/store';
import { haptic, hapticEngine } from '../motion/haptics';
import { useAfterCut } from '../motion/route';
import { reducedMotion, spring } from '../motion/tokens';
import './settings.css';

const patch = (p: Partial<Prefs>) => setState((s) => ({ ...s, settings: { ...s.settings, ...p } }));
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** "a, b and c", leaving out the empty ones, as a sentence. A count stays on the line of the word it counts. */
const sentence = (xs: (string | false | 0 | null | undefined)[]) => {
  const w = (xs.filter(Boolean) as string[]).map((x) => x.replace(/^(\d+) /, '$1 '));
  const s = w.length <= 1 ? (w[0] ?? '') : `${w.slice(0, -1).join(', ')} and ${w[w.length - 1]}`;
  return `${s.charAt(0).toUpperCase()}${s.slice(1)}.`;
};

/** A moment as this phone reads it: "Dec 13", "9:41 pm". */
const day = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const clock = (d: Date) => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/\s*([AP])M$/i, (_, x: string) => ` ${x.toLowerCase()}m`);
/** A moment said against today: "4:02 pm", "4:02 pm tomorrow", "Dec 13, 4:02 pm". */
export const stamp = (at: string | Date, now = new Date()) => {
  const d = typeof at === 'string' ? new Date(at) : at;
  const next = new Date(now);
  next.setDate(now.getDate() + 1);
  return d.toDateString() === now.toDateString() ? clock(d) : d.toDateString() === next.toDateString() ? `${clock(d)} tomorrow` : `${day(d)}, ${clock(d)}`;
};
/** How long a copy kept before a wipe is offered back. */
const KEEP_DAYS = 30;
/** A program date by its weekday: "Mon, Dec 14". */
const dayName = (iso: string) => `${fmtWeekday(iso)}, ${fmtShort(iso)}`;

// ---------------------------------------------------------------------------------------------------------------
// The rules this page writes by (pure, tested in tests/settings.test.ts)
// ---------------------------------------------------------------------------------------------------------------

/**
 * Choosing a vibe. Each vibe reads the master from its own older field (soundModel: vibeMute in the Cold Open, where
 * missing means on; audio in Classic), so the vibe is written together with the master as it is read now: the Sound
 * switch keeps its place in both directions, and a sound-off in Classic gains vibeMute: true, never audio: true.
 */
export const vibePatch = (s: Prefs, v: Vibe): Partial<Prefs> => ({ vibe: v, ...soundPatch.master(soundModel(s).on) });

/**
 * What moving Day 1 from `from` to `to` does, said plainly: where today stands before and after, then the logged
 * sessions that change sides of Day 1 (History files the ones dated before it under its own bucket title, Before day
 * one; the running copy says "before Day 1", in sentence case).
 */
export function moveWords(sessions: readonly { date: string }[], from: string, to: string, now: string): string {
  const number = (start: string) => { const d = diffDays(now, start); return d >= 0 ? d + 1 : 0; };
  const was = number(from), will = number(to);
  const ahead = diffDays(to, now);
  const lead = will && was ? `Day ${was} becomes Day ${will}.`
    : will ? `Today becomes Day ${will}.`
    : `Day 1 moves from ${dayName(from)} to ${dayName(to)}, ${ahead === 1 ? 'tomorrow' : `in ${ahead} days`}.`;
  const out = sessions.filter((s) => s.date >= from && s.date < to).length;
  const back = sessions.filter((s) => s.date >= to && s.date < from).length;
  const moves = out ? `${plural(out, 'session')} ${out === 1 ? 'moves' : 'move'} to before Day 1.`
    : back ? `${plural(back, 'session')} from before Day 1 ${back === 1 ? 'joins' : 'join'} the program.` : '';
  return moves ? `${lead} ${moves}` : lead;
}

// ---------------------------------------------------------------------------------------------------------------
// The row: one component for every line on the page
// ---------------------------------------------------------------------------------------------------------------

type RowProps = {
  /** the glyph in the 32 px well. Leave it out for a line that belongs to the one above: indented, no well. */
  icon?: IconName;
  /** a drawn glyph for the well that is not in the family's catalogue (the recovery code's key) */
  glyph?: ReactNode;
  label: ReactNode;
  /** one line under the label */
  help?: ReactNode;
  /** the help line as news: `cut` when something failed, `core` when something just went right */
  tone?: 'cut' | 'core';
  /** a row that removes data: its words and glyph are the cut */
  danger?: boolean;
  /** a switch: the whole row is the switch */
  on?: boolean;
  onToggle?: (on: boolean) => void;
  /** the switch turns a whole group on (Sound, the living wall): lit amber when on; every other switch is bone */
  master?: boolean;
  /** an action: the whole row is the button */
  onPress?: () => void;
  /** the right-hand side: a value, a control, a chevron */
  end?: ReactNode;
  /** a second control on a switch row (Haptics' Test), under the label where help would be: the row is then no
   *  longer one button, the switch is its own. `help`, when given, stands in its place. */
  action?: ReactNode;
  /** the help line runs under `end` too (a control too wide to share its line) */
  wide?: boolean;
  disabled?: boolean;
  /** a block under the words (a code, a pair of buttons, a list) */
  children?: ReactNode;
  className?: string;
} & Omit<HTMLAttributes<HTMLElement>, 'onToggle' | 'children'>;

/**
 * 56 px for a label and its control, 72 px with one line of help. A 20 px glyph in a 32 px well on the left, the
 * control on the right, a hairline from the text column to the next row. A switch row and an action row are one
 * button, edge to edge; everything else is a plain row whose controls are their own.
 */
function Row({ icon, glyph, label, help, tone, danger, on, onToggle, master, onPress, end, action, wide, disabled, children, className = '', ...rest }: RowProps) {
  const id = useId();
  const knob = master ? 'toggle is-master' : 'toggle';
  const mark = glyph ?? (icon ? <Icon name={icon} size={20} /> : null);
  const two = !!help || (!!onToggle && !!action);
  const cls = `st-row${two ? ' has-help' : ''}${mark ? '' : ' is-sub'}${wide ? ' is-wide' : ''}${children ? ' has-more' : ''}${on ? ' is-on' : ''}${danger ? ' is-danger' : ''}${className ? ` ${className}` : ''}`;
  const parts = (
    <>
      <span className={`st-well${mark ? '' : ' is-empty'}`} aria-hidden="true">{mark}</span>
      <span className="st-label" id={`${id}l`}>{label}</span>
      {help ? <span className={`st-help${tone ? ` is-${tone}` : ''}`} id={`${id}h`}>{help}</span> : null}
    </>
  );
  const named = { 'aria-labelledby': `${id}l`, 'aria-describedby': help ? `${id}h` : undefined };
  if (onToggle && action) {
    // the switch is its own button here, so it carries its own name (the row is not one control any more)
    const own = typeof label === 'string' ? { 'aria-label': label, 'aria-describedby': named['aria-describedby'] } : named;
    return (
      <div className={`${cls}${disabled ? ' is-off' : ''}`} {...rest}>
        {parts}
        {help ? null : <div className="st-act">{action}</div>}
        <div className="st-end">
          <button type="button" role="switch" aria-checked={!!on} disabled={disabled} onClick={() => onToggle(!on)} className="st-switch" {...own}>
            <span className={knob}><span className="toggle-knob" /></span>
          </button>
        </div>
      </div>
    );
  }
  if (onToggle) {
    return (
      <button type="button" role="switch" aria-checked={!!on} disabled={disabled} onClick={() => onToggle(!on)} className={`${cls} press-row`} {...named} {...rest}>
        {parts}
        <span className={`${knob} st-end`} aria-hidden="true"><span className="toggle-knob" /></span>
      </button>
    );
  }
  if (onPress) {
    return (
      <button type="button" disabled={disabled} onClick={onPress} className={`${cls} press-row`} {...named} {...rest}>
        {parts}
        {end ? <span className="st-end" aria-hidden="true">{end}</span> : null}
      </button>
    );
  }
  return (
    <div className={cls} {...rest}>
      {parts}
      {end ? <div className="st-end">{end}</div> : null}
      {children ? <div className="st-more">{children}</div> : null}
    </div>
  );
}

/** A titled group: an 18 px heading and its plates. */
function Group({ id, title, children, foot }: { id: string; title: string; children: ReactNode; foot?: ReactNode }) {
  return (
    <section className="st-group" aria-labelledby={`st-${id}`} data-group={id}>
      <h2 id={`st-${id}`} className="st-title t-heading">{title}</h2>
      {children}
      {foot}
    </section>
  );
}

/** One frame at 60 Hz: the step a sampled spring is drawn at. */
const FRAME = 1000 / 60;
/**
 * A slide on the compositor first shows in the frame after the one that asks for it, at its start: it is set this far
 * in (a negative delay), so it moves from its first frame on screen, as a slide driven frame by frame would.
 */
const LEAD = FRAME;
/** A choice is written by then even where frames have stopped (a page put in the background). A guard, not a motion. */
const WRITE_BY = 400;

/**
 * The words that go with a choice (the line under Vibe). The option they are said for, which only the line watches,
 * so it alone draws again when it changes; and the element that says each option, which the choice's slide shows and
 * hides on the compositor in step with its thumb (Choice), so the words change in the very frame the thumb's middle
 * passes into the other option, whatever the page is doing.
 */
type Said<T> = { get: () => T; set: (v: T) => void; sub: (f: () => void) => () => void; els: Map<T, HTMLElement> };
function sayer<T>(first: T): Said<T> {
  let v = first;
  const subs = new Set<() => void>();
  return {
    get: () => v,
    set: (next) => { if (next !== v) { v = next; subs.forEach((f) => f()); } },
    sub: (f) => { subs.add(f); return () => { subs.delete(f); }; },
    els: new Map(),
  };
}

/**
 * A spring from the tokens (src/motion/tokens.ts), sampled one value a frame for the Web Animations API, as the
 * session samples its own (Workout.tsx): the offset from rest, starting at `from` with `velocity` (units a second),
 * until it is within `rest` of still.
 */
function sampleSpring(sp: Transition, from: number, velocity = 0, rest = 1e-3): number[] {
  const { stiffness: k = 100, damping: c = 10, mass: m = 1 } = sp as { stiffness?: number; damping?: number; mass?: number };
  const dt = 0.001;
  const values: number[] = [];
  let x = from, v = velocity, next = 0;
  for (let t = 0; t < 2000; t++) {
    if (t >= next) { values.push(x); next += FRAME; }
    v += ((-k * x - c * v) / m) * dt;
    x += v * dt;
    if (Math.abs(x) < rest && Math.abs(v) < rest * 20) break;
  }
  values.push(0);
  return values;
}

/**
 * Where a slide's thumb, drawn through `xs` (in options, a frame a value, straight lines between), is over a new option:
 * [ms into the slide, the option], from its first frame. The middle between two options is crossed between two values,
 * so the moment is found on the line between them, not at either: the words change as the thumb's middle passes over.
 */
function turns(xs: readonly number[]): [number, number][] {
  const out: [number, number][] = [[0, Math.round(xs[0])]];
  for (let k = 0; k + 1 < xs.length; k++) {
    for (let r = Math.round(xs[k]), last = Math.round(xs[k + 1]); r !== last;) {
      const next = r + Math.sign(last - r);
      out.push([(k + ((r + next) / 2 - xs[k]) / (xs[k + 1] - xs[k])) * FRAME, next]);
      r = next;
    }
  }
  return out;
}

/**
 * Two choices on an iron track. The bone thumb answers the finger in the click itself: it sets off on spring.press
 * from wherever it is drawn (carrying its speed when it is caught mid-slide) and lands against the end of its track,
 * never past it. The ink words ride inside it, moved back by exactly as far as the thumb moved forward: the words never
 * move, the light passes over them. Both slide on the compositor (the Web Animations API, the spring sampled a frame
 * at a time), so nothing the page does can hold them back. Whatever is said with the choice (`said`, the line under
 * Vibe) follows the thumb: it changes in the frame the thumb's middle passes into the other option, on the same clock.
 * The choice is written just after that frame, so the redraw the write sets off never stands between the finger and
 * the thumb or the words; what answers the finger itself (a sound, the lamp) is `onPick`, told in the click. Two taps
 * before the write: the last one wins. Arrow keys move the choice. Reduced motion: the thumb is simply there, the words
 * and the write with it.
 */
function Choice<T extends string>({ value, options, onChange, onPick, said, label, labelledBy, className = '' }: {
  value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void;
  /** a new option picked, told in the click itself, before anything is written (what answers the finger) */
  onPick?: (v: T) => void;
  /** the words that go with the choice: told the option the thumb is over, their elements shown in step with it */
  said?: Said<T>;
  label?: string; labelledBy?: string; className?: string;
}) {
  const n = options.length;
  const at = Math.max(0, options.findIndex(([v]) => v === value));
  const thumb = useRef<HTMLSpanElement>(null);
  const ink = useRef<HTMLSpanElement>(null);
  // what the handlers read: the value as the page draws it, the latest callbacks, where the thumb comes to rest, and
  // the option last told to the words
  const live = useRef({ at, onChange, onPick, said, rest: at, told: at });
  live.current.at = at;
  live.current.onChange = onChange;
  live.current.onPick = onPick;
  live.current.said = said;
  // the slide under way: where it goes, its places (in options) a frame apart, its animations (the thumb's first)
  const run = useRef<{ to: number; xs: number[]; anims: Animation[] } | null>(null);
  // a choice made and not yet written, and the guard that writes it if frames stop
  const chosen = useRef<number | null>(null);
  const guard = useRef(0);
  const write = () => {
    const c = chosen.current;
    chosen.current = null;
    clearTimeout(guard.current);
    if (c !== null && c !== live.current.at) live.current.onChange(options[c][0]);
  };

  /** where the thumb is drawn (in options), `ahead` ms from now, and how fast it is going then (options a second) */
  const drawn = (ahead = 0): [number, number] => {
    const r = run.current;
    if (!r) return [live.current.rest, 0];
    const t = r.anims[0].currentTime;
    const i = Math.min(r.xs.length - 1, Math.max(0, Math.floor(((typeof t === 'number' ? t : 0) + LEAD + ahead) / FRAME)));
    return [r.xs[i], i + 1 < r.xs.length ? ((r.xs[i + 1] - r.xs[i]) * 1000) / FRAME : 0];
  };
  const say = (i: number) => {
    const l = live.current;
    if (l.told === i) return;
    l.told = i;
    l.said?.set(options[i][0]);
  };
  const stop = () => { run.current?.anims.forEach((a) => a.cancel()); run.current = null; };
  const slide = (to: number) => {
    const [from, speed] = drawn();
    stop();
    live.current.rest = to;
    const t = thumb.current, k = ink.current;
    if (!t || !k || reducedMotion() || (Math.abs(from - to) < 1e-3 && !speed)) { say(to); return; }
    // clamped to the track: it lands against the end and stays there, so the frames after the landing are dropped
    const xs = sampleSpring(spring.press, from - to, speed).map((d) => Math.min(n - 1, Math.max(0, to + d)));
    let end = xs.length;
    while (end > 2 && xs[end - 2] === to) end--;
    const frames = xs.slice(0, end);
    const duration = Math.max(FRAME, (frames.length - 1) * FRAME);
    const timing: KeyframeAnimationOptions = { duration, delay: -LEAD, easing: 'linear', fill: 'forwards' };
    // the words for each option, shown while the thumb is over it: started with the thumb, on its clock, each change a
    // cut at the moment the thumb's middle passes the middle of the track
    const words = options.flatMap(([v], i) => { const el = live.current.said?.els.get(v); return el ? [[el, i] as const] : []; });
    const cuts = turns(frames);
    const shown = (i: number): Keyframe[] => [
      ...cuts.map(([ms, o]): Keyframe => ({ offset: Math.min(1, ms / duration), opacity: o === i ? 1 : 0, easing: 'step-end' })),
      { offset: 1, opacity: cuts[cuts.length - 1][1] === i ? 1 : 0 },
    ];
    const me = {
      to, xs: frames, anims: [
        t.animate(frames.map((x) => ({ transform: `translateX(${(x * 100).toFixed(3)}%)` })), timing),
        k.animate(frames.map((x) => ({ transform: `translateX(${((-x * 100) / n).toFixed(3)}%)` })), timing),
        ...words.map(([el, i]) => el.animate(shown(i), timing)),
      ],
    };
    run.current = me;
    // frame by frame, on the page's side: the words are told the option the thumb is over (what they show and what a
    // screen reader hears settle on it), and a choice is written just after the frame its middle passes into it, so
    // the write's redraw comes while the thumb and the words go on by themselves. What this frame does is on screen a
    // frame from now, beside the thumb as the compositor draws it then, so it is decided for that frame.
    const watch = () => {
      if (run.current !== me) return;
      if (!t.isConnected) { stop(); return; }
      const over = Math.round(drawn(FRAME)[0]);
      say(over);
      if (chosen.current === over) setTimeout(write, 0);
      if (me.anims[0].playState === 'running') requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
    me.anims[0].onfinish = () => {
      if (run.current !== me) return;
      say(to);
      write();
      // at rest. Where the page draws it too, the page takes the place back; a write still landing hands it back when
      // it does (the layout effect below). A value that went elsewhere meanwhile (a change refused) is slid to.
      if (live.current.at === to) { stop(); return; }
      requestAnimationFrame(() => { if (run.current === me && live.current.at !== to && chosen.current === null) slide(live.current.at); });
    };
  };
  /** A choice: told at once, the thumb sets off now, and the value is written as its middle passes into the choice. */
  const choose = (i: number) => {
    const j = ((i % n) + n) % n;
    if (j === (chosen.current ?? live.current.at)) return;
    live.current.onPick?.(options[j][0]);
    chosen.current = j;
    slide(j);
    // nothing to slide (reduced motion): written at once. Frames can stop (a page put in the background): the choice
    // is written by then all the same.
    if (!run.current) write();
    else { clearTimeout(guard.current); guard.current = window.setTimeout(write, WRITE_BY); }
  };
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const j = ((((chosen.current ?? live.current.at) + d) % n) + n) % n;
    choose(j);
    (e.currentTarget.querySelector(`[data-i="${j}"]`) as HTMLElement | null)?.focus();
  };
  // the value as the page draws it. The slide this control set off already goes there (once it has landed, the page
  // takes the place back); a value changed from outside is slid to.
  useLayoutEffect(() => {
    const r = run.current;
    if (r && r.to === at) { if (r.anims[0].playState === 'finished') stop(); return; }
    if (chosen.current !== null || (!r && live.current.rest === at)) return;
    slide(at);
  }, [at]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => stop(), []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className={`seg st-seg ${className}`} role="radiogroup" aria-label={label} aria-labelledby={labelledBy} onKeyDown={key}
      style={{ '--n': n } as CSSProperties}>
      {options.map(([v, l], i) => (
        <button key={v} type="button" role="radio" aria-checked={v === value} tabIndex={v === value ? 0 : -1} data-i={i}
          className="seg-item st-seg-item" onClick={() => choose(i)}>
          {l}
        </button>
      ))}
      <span ref={thumb} className="st-seg-thumb" aria-hidden="true" style={{ transform: `translateX(${at * 100}%)` }}>
        <span ref={ink} className="st-seg-ink" style={{ transform: `translateX(${(-at * 100) / n}%)` }}>
          {options.map(([v, l]) => <span key={v}>{l}</span>)}
        </span>
      </span>
    </div>
  );
}

/**
 * The line under Vibe, for the choice the thumb is over. Both lines stand in one place and one is shown: the Vibe
 * control's slide changes which in the frame its thumb passes the middle (Choice, `said`), and this line draws again
 * only to settle what it shows, and what a screen reader hears, once it has.
 */
function VibeLine({ said }: { said: Said<Vibe> }) {
  const v = useSyncExternalStore(said.sub, said.get);
  const line = (k: Vibe, words: string) => (
    <span ref={(el) => { if (el) said.els.set(k, el); else said.els.delete(k); }} className="st-said" aria-hidden={k === v ? undefined : true}
      style={{ opacity: k === v ? 1 : 0 }}>{words}</span>
  );
  return <span className="st-says">{line('cold', 'The lamp, the cut, the narrator.')}{line('classic', 'Straight to Today, quieter.')}</span>;
}

// ---------------------------------------------------------------------------------------------------------------
// Pieces with their own state
// ---------------------------------------------------------------------------------------------------------------

/** The volume, under the master: the track filled in concrete up to a 28 px thumb, the level in mono. */
function Volume({ value, on }: { value: number; on: boolean }) {
  const id = useId();
  const pct = Math.round(value * 100);
  return (
    <div className={`st-row is-sub st-vol${on ? '' : ' is-off'}`}>
      <span className="st-well is-empty" aria-hidden="true" />
      <label className="st-label" htmlFor={id}>Volume</label>
      <input id={id} type="range" min={0} max={1} step={0.05} value={value} disabled={!on} aria-valuetext={`${pct}%`}
        className="st-range" style={{ '--v': value } as CSSProperties}
        onChange={(e) => { const v = Number(e.target.value); unlockAudio(); patch(soundPatch.volume(v)); setVolume(v); }}
        onPointerUp={() => void vfx('click')} />
      <span className="st-vol-value t-data" aria-hidden="true">{pct}%</span>
    </div>
  );
}

/**
 * The recovery code's glyph, a key, drawn to the family's rules (DESIGN.md section 5: a 24 px grid, a 1.5 px stroke,
 * butt caps, mitre joins, no fills, a 2 px margin): a true circle for the bow, the shaft, two teeth. It belongs in
 * src/components/icons/glyphs.ts as `key` once that file can take it; the attributes here are Icon's own.
 */
function KeyGlyph({ size = 20 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.5}
      strokeLinecap="butt" strokeLinejoin="miter" strokeMiterlimit={4} aria-hidden="true" focusable="false" className="ir-icon" data-icon="key">
      <path d="M3.5 12a4.25 4.25 0 1 1 8.5 0a4.25 4.25 0 1 1-8.5 0z" />
      <path d="M12 12h8.5v4.25" />
      <path d="M16.75 12v3" />
    </svg>
  );
}

/** Copy, which says so in place: the glyph turns to a check and the word to Copied, then both come back. */
function CopyCode({ code, onFail }: { code: string; onFail: () => void }) {
  const [done, setDone] = useState(false);
  useEffect(() => { if (!done) return; const t = setTimeout(() => setDone(false), 2400); return () => clearTimeout(t); }, [done]);
  return (
    <Button size="sm" icon={done ? 'check' : 'copy'} className="st-copy" aria-live="polite"
      onClick={async () => { try { await navigator.clipboard.writeText(code); setDone(true); } catch { onFail(); } }}>
      {done ? 'Copied' : 'Copy'}
    </Button>
  );
}

/**
 * The recovery code in Martian Mono, as two labelled blocks on one left edge, the same shape shown or hidden: ID over
 * its five groups on one line, then Key over its eight, four to a line. Every group is a 4ch cell that never breaks, so
 * masking and showing never move a thing. There is no dash on screen: Copy copies `id-secret`, and the restore field
 * takes the code with or without it (codeFrom). The two labels are the stylesheet's (settings.css, .st-code-part), so
 * a code selected by hand is its groups alone. Hidden until asked: each group is four dots, and nothing can be
 * selected. Shown, selecting it takes the whole code.
 */
function Code({ code, shown }: { code: string; shown: boolean }) {
  const [id = '', key = ''] = code.split('-');
  const groups = (s: string) => (s.match(/.{1,4}/g) ?? []).map((c, i) => <span key={i}>{shown ? c : '•'.repeat(c.length)}</span>);
  return (
    <div className={`st-code${shown ? '' : ' is-masked'}`} aria-hidden={shown ? undefined : true}>
      <p className="st-code-part" data-label="ID">{groups(id)}</p>
      <p className="st-code-part is-key" data-label="Key">{groups(key)}</p>
    </div>
  );
}

/** The backup's id and secret are 20 and 32 characters (src/lib/backup.ts, load). */
const ID_CHARS = 20, KEY_CHARS = 32;
/** what fetchBackup reads (src/lib/backup.ts): an id and a secret joined by a dash */
const CODE_FORM = /^[A-Za-z0-9]{16,40}-[A-Za-z0-9]{24,64}$/;

/**
 * A recovery code as it may be typed or pasted, in the form the backup reads (`id-secret`): with its dash; as the
 * screen sets it, the ID and then the Key, apart (a space or a line break between them, and spaces inside a part, as
 * a hand copies the groups); or bare, all 52 characters run together (the dash goes after the ID's 20).
 */
export function codeFrom(input: string): string {
  const t = input.trim();
  if (t.includes('-')) return t.split('-').map((p) => p.replace(/\s+/g, '')).join('-');
  const bare = t.replace(/\s+/g, '');
  if (bare.length === ID_CHARS + KEY_CHARS) return `${bare.slice(0, ID_CHARS)}-${bare.slice(ID_CHARS)}`;
  const parts = t.split(/\s+/);
  return parts.length === 2 ? parts.join('-') : bare;
}

/** Restore from a code: the field, then what was found. Nothing changes until a choice is made in the next step. */
function RestoreForm({ onFound }: { onFound: (s: AppState, code: string, savedAt: string) => void }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const go = async () => {
    // with or without its dash, in its groups or run together (codeFrom)
    const clean = codeFrom(code);
    if (!clean || busy) return;
    if (!CODE_FORM.test(clean)) { setError('That code does not look right. Type the ID, then the key.'); return; }
    setBusy(true); setError('');
    try { const b = await fetchBackup(clean); onFound(b.state, clean, b.savedAt); } catch (e) { setError(e instanceof Error ? e.message : 'Could not restore.'); }
    setBusy(false);
  };
  return (
    <>
      <p className="t-body text-concrete">Type the recovery code from your other phone. Nothing changes until you choose what to do with it.</p>
      <input value={code} onChange={(e) => { setCode(e.target.value); setError(''); }} onKeyDown={(e) => { if (e.key === 'Enter') void go(); }}
        placeholder="Recovery code" aria-label="Recovery code" autoCapitalize="off" autoCorrect="off" autoComplete="off" spellCheck={false} enterKeyHint="go"
        className="field st-code-field mt-5" aria-invalid={!!error} aria-describedby={error ? 'st-restore-error' : undefined} />
      {error && <p id="st-restore-error" className="st-error mt-3" role="alert">{error}</p>}
      <Button variant="primary" size="lg" className="mt-6 w-full" disabled={!code.trim() || busy} onClick={() => void go()}>{busy ? 'Looking for it' : 'Restore'}</Button>
    </>
  );
}

/**
 * How both wipes end, the same way: what happens to the copies (this phone keeps one for 30 days; automatic backups
 * pause for a day from the wipe, so the cloud's copy of the log is not replaced: keepBeforeWipe in src/lib/backup.ts),
 * Export a copy first, the words typed, then the button, dead until they are. Under the button's own line: when this
 * phone has no room for its copy, the wipe waits for an exported one. On a short screen the steps between them tighten
 * (settings.css), so the button is whole at rest at 360 by 740.
 */
function WipeEnd({ word, label, empty, typed, onType, sure, exported, onExport, noRoom, onConfirm }: {
  word: string; label: string; empty: boolean; typed: string; onType: (v: string) => void; sure: boolean;
  exported: boolean; onExport: () => void; noRoom: boolean; onConfirm: () => void;
}) {
  const id = useId();
  return (
    <>
      {/* the two copies, each its own sentence on its own line */}
      {!empty && (
        <p className="st-sheet-foot is-plain">
          <span>This phone keeps a copy for {KEEP_DAYS} days.</span>{' '}
          <span>Backups pause for a day, so the cloud keeps your log as it is now.</span>
        </p>
      )}
      <Button icon={exported ? 'check' : 'export'} className="st-export w-full" onClick={onExport} aria-live="polite">{exported ? 'Downloaded' : 'Export a copy first'}</Button>
      <label className="st-confirm">
        <span className="t-label">Type <span className="st-word">{word}</span> to confirm</span>
        <input className="field" value={typed} onChange={(e) => onType(e.target.value)} autoCapitalize="none" autoCorrect="off" autoComplete="off"
          spellCheck={false} enterKeyHint="done" aria-describedby={`${id}w`} />
      </label>
      <p id={`${id}w`} className="sr-only">{label} stays off until the words are typed.</p>
      {noRoom && <p className="st-error mt-3" role="alert">This phone has no room left for a copy. Export one first.</p>}
      <Button variant="destructive" confirm size="lg" className="mt-3 w-full" data-haptic="heavy" disabled={!sure} onClick={onConfirm}>{label}</Button>
    </>
  );
}

/** The type the app is set in, each with its notice (from the licence shipped with its package). */
const OFL = 'SIL Open Font License, Version 1.1.';
const TYPE: readonly { group: string; fonts: readonly (readonly [string, string, string])[] }[] = [
  { group: 'The app', fonts: [
    ['Bodoni Moda', 'Copyright 2020 The Bodoni Moda Project Authors.', OFL],
    ['Instrument Sans', 'Copyright 2022 The Instrument Sans Project Authors.', OFL],
    ['Martian Mono', 'Copyright 2020 The Martian Mono Project Authors.', OFL],
  ] },
  { group: 'The TV', fonts: [
    ['Big Shoulders Display', 'Copyright 2019 The Big Shoulders Project Authors.', OFL],
    ['Special Elite', 'Copyright 2010 Brian J. Bonislawsky DBA Astigmatic (AOETI).', 'Apache License, Version 2.0.'],
    ['VT323', 'Copyright 2011 The VT323 Project Authors.', OFL],
    ['Mr Dafoe', 'Copyright 2004 Alejandro Paul, with Reserved Font Name Mr Dafoe.', OFL],
  ] },
];

// ---------------------------------------------------------------------------------------------------------------
// The page
// ---------------------------------------------------------------------------------------------------------------

export default function Settings() {
  const settings = useStore((s) => s.settings);
  const log = useStore((s) => s.sessions);
  const sessions = log.length;
  const weighIns = useStore((s) => s.body.length);
  const live = useStore((s) => !!s.active);
  const online = useOnline();
  const m = soundModel(settings);
  const vibe = vibeOf(settings);
  // the line under Vibe follows the thumb (Choice, `said`): it changes in the frame the thumb passes the middle of its
  // track, never before the control has moved, and only that line draws again
  const [vibeSaid] = useState(() => sayer(vibe));
  const later = useAfterCut();
  const now = today();

  // ---- data ----
  const [pending, setPending] = useState<AppState | null>(null);
  const [found, setFound] = useState('');
  // where what the restore sheet holds came from: a file or a code (the code it was found with, adopted only once a
  // choice is made), or a copy kept on this phone before a wipe
  const [source, setSource] = useState<{ kind: 'backup'; code?: string } | { kind: 'kept'; savedAt: string }>({ kind: 'backup' });
  const [restoring, setRestoring] = useState(false);
  const [importError, setImportError] = useState('');
  const [exported, setExported] = useState(false);
  const [note, setNote] = useState('');
  const [info, setInfo] = useState(backupInfo());
  const [backing, setBacking] = useState<'' | 'busy' | 'done' | 'failed'>('');
  const [copyFailed, setCopyFailed] = useState(false);
  const [showCode, setShowCode] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => onBackupChange(() => setInfo({ ...backupInfo() })), []);
  useEffect(() => { if (!exported) return; const t = setTimeout(() => setExported(false), 2400); return () => clearTimeout(t); }, [exported]);
  // a success is said for a moment; a failure stays said until the next backup lands
  useEffect(() => { if (backing !== 'done') return; const t = setTimeout(() => setBacking(''), 2400); return () => clearTimeout(t); }, [backing]);
  const failedWith = useRef<string | undefined>(undefined);
  useEffect(() => { if (backing === 'failed' && info.lastAt !== failedWith.current) setBacking(''); }, [backing, info.lastAt]);
  const mine = recoveryCode();
  const bodyLog = useStore((s) => s.body);
  // the copies kept before a wipe, offered back for 30 days until the log holds them again (read once the cut has
  // landed: they can be large)
  const kept = useMemo(() => {
    if (!later) return [] as Snapshot[];
    const ids = new Set(log.map((x) => x.id)), dates = new Set(bodyLog.map((b) => b.date));
    const since = Date.now() - KEEP_DAYS * 86_400_000;
    return snapshots().filter((k) => Date.parse(k.savedAt) > since && (k.state.sessions.length || k.state.body.length)
      && !(k.state.sessions.every((x) => ids.has(x.id)) && k.state.body.every((b) => dates.has(b.date))));
  }, [later, log, bodyLog]);

  // ---- the end ----
  const [over, setOver] = useState(false);
  const [erase, setErase] = useState(false);
  const [typed, setTyped] = useState('');
  const [clearBody, setClearBody] = useState(false);
  const [keepDay, setKeepDay] = useState<'today' | 'keep'>('keep');
  // this phone had no room to keep a copy: the wipe waits for an exported one
  const [noRoom, setNoRoom] = useState(false);
  const [savedCopy, setSavedCopy] = useState(false);
  const word = over ? 'start over' : 'erase';
  const sure = typed.trim().toLowerCase().replace(/\s+/g, ' ') === word;
  const habitDays = useStore((s) => Object.keys(s.habits).length);
  // nothing logged at all: a wipe has nothing to keep a copy of
  const empty = !sessions && !weighIns && !live && !habitDays;

  // ---- about ----
  const [installable, setInstallable] = useState(canInstall());
  useEffect(() => { const off = onInstallChange(() => setInstallable(canInstall())); return () => { off(); }; }, []);
  const standalone = isStandalone();
  const quota = useQuota();
  const [licences, setLicences] = useState(false);

  // ---- day 1 ----
  const day1 = settings.startDate || META.startDate;
  // the date is set down in place when it changes here, never when the page arrives
  const arrivedWith = useRef(day1);
  // the Day 1 the sheet asks about (kept while the sheet leaves, so its words hold still)
  const [moving, setMoving] = useState(false);
  const [target, setTarget] = useState('');
  // the move just made, for ten seconds of Undo: what was stored, the date it meant, the new date
  const [moved, setMoved] = useState<{ stored?: string; was: string; to: string; back?: boolean } | null>(null);
  useEffect(() => { if (!moved) return; const t = setTimeout(() => setMoved(null), moved.back ? 2400 : 10000); return () => clearTimeout(t); }, [moved]);
  const ask = (d: string) => { if (/^\d{4}-\d{2}-\d{2}$/.test(d) && d !== day1) { setTarget(d); setMoving(true); } };
  const moveDay1 = () => {
    const stored = getState().settings.startDate;
    setState((s) => ({ ...s, settings: { ...s.settings, startDate: target } }));
    setMoving(false);
    setMoved({ stored, was: day1, to: target });
  };
  const undoDay1 = () => {
    if (!moved || moved.back) return;
    setState((s) => ({ ...s, settings: { ...s.settings, startDate: moved.stored } }));
    setMoved({ ...moved, back: true });
  };

  // ---- handlers (the same ones this page always had) ----
  const chooseVibe = (v: Vibe) => setState((s) => ({ ...s, settings: { ...s.settings, ...vibePatch(s.settings, v) } }));
  // the Cold Open answers the finger at once, in the click (the choice is written a moment later, as the thumb passes
  // the middle): the slash, and the lamp dips. Forced, as the vibe it is played for is not written yet; it is heard
  // exactly as before, since a vibe is written with the master as it reads now (vibePatch).
  const pickVibe = (v: Vibe) => { if (v === 'cold') { void vfx('slash', { gain: 0.7, force: true }); ambient.pulse('flicker'); } };
  /** Opens a wipe's sheet with its word untyped. */
  const openEnd = (which: 'over' | 'erase') => { setTyped(''); setNoRoom(false); setSavedCopy(false); setKeepDay('keep'); setClearBody(false); if (which === 'over') setOver(true); else setErase(true); };
  /**
   * Before a wipe: keep the log as it is (on this phone and, once, in the cloud; then the cloud is left alone for a
   * day). If this phone has no room for the copy, the wipe waits for an exported one.
   */
  const keepCopy = (kind: SnapshotKind) => {
    const { room } = keepBeforeWipe(getState(), now, kind);
    if (!room && !savedCopy) { setNoRoom(true); return false; }
    return true;
  };
  /** Back to Day 1: workouts, the session in progress and habit check-offs go; weigh-ins stay unless asked. */
  const startOver = () => {
    if (!sure || !keepCopy('start-over')) return;
    const fresh = keepDay === 'today' && day1 !== now;
    setState((s) => ({ ...s, sessions: [], active: null, habits: {}, body: clearBody ? [] : s.body, settings: fresh ? { ...s.settings, startDate: now } : s.settings }));
    try { localStorage.removeItem('tempo.punched'); } catch { /* ignore */ }
    setOver(false); setClearBody(false); setMoved(null);
    setNote(`Fresh start. Day 1 is ${fmtLong(fresh ? now : day1)}.`);
  };
  const eraseAll = () => {
    if (!sure || !keepCopy('erase')) return;
    replaceState(emptyState());
    closeErase(); setMoved(null);
    setNote('Erased. This phone starts fresh.');
  };
  const closeErase = () => { setErase(false); setTyped(''); };
  const exportJson = () => {
    const blob = new Blob([JSON.stringify(getState(), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `tempo-backup-${todayISO()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    setExported(true);
    setSavedCopy(true);
    setNoRoom(false);
  };
  const onFile = async (f?: File) => {
    setImportError('');
    if (!f) return;
    // a file that is not JSON at all says so plainly; parseState's own messages are already readable
    try { setSource({ kind: 'backup' }); setFound(''); setPending(parseState(JSON.parse(await f.text()))); } catch (e) { setImportError(e instanceof SyntaxError ? 'That file is not a backup.' : e instanceof Error ? e.message : 'Could not read that file.'); }
    if (file.current) file.current.value = '';
  };
  // nothing changes until a choice is made, the code included: adopted now, this phone's own log would go to the other
  // phone's backup the next time it backs up, even if the sheet were closed without a choice
  const onRestore = (st: AppState, code: string, savedAt: string) => { setSource({ kind: 'backup', code }); setFound(savedAt); setPending(st); };
  const restoreKept = (k: Snapshot) => { setSource({ kind: 'kept', savedAt: k.savedAt }); setFound(k.savedAt); setPending(k.state); };
  const closeData = () => { setPending(null); setRestoring(false); };
  /** The log is whole again: what was kept before the wipe is back in it, so backups carry on. */
  const restored = (merge: boolean) => {
    if (!pending) return;
    // the other phone's code, now that its log is chosen: this phone backs up to the same place from here on
    if (source.kind === 'backup' && source.code && source.code !== recoveryCode()) adoptCode(source.code);
    if (merge) replaceState(mergeStates(getState(), pending)); else replaceState({ ...pending, settings: getState().settings });
    if (source.kind === 'kept') resumeBackups();
    closeData();
    setNote(merge ? 'Merged with this phone.' : source.kind === 'kept' ? `Brought back the log from ${day(new Date(source.savedAt))}.` : 'Replaced from the backup.');
  };
  const backUp = async () => {
    setBacking('busy');
    const ok = await backupNow(true);
    if (!ok) failedWith.current = backupInfo().lastAt;
    setBacking(ok ? 'done' : 'failed');
  };

  // ---- what each line says ----
  const held = pausedUntil();
  // a failure is said when Back up now failed, or after three automatic tries in a row (unless the cloud is being
  // left alone after a wipe: then only Back up now's own failure is news)
  const failing = backing === 'failed' || (backing !== 'busy' && !!info.error && (info.failedBy === 'you' || (!held && (info.fails ?? 0) >= 3)));
  const reached = !info.error || /^(unreachable|timed out)$/.test(info.error);
  const backupHelp: ReactNode = backing === 'busy' ? 'Backing up'
    : backing === 'done' ? `Backed up ${stamp(info.lastAt ?? new Date())}`
    : failing ? (
      <>
        <span className="st-help-cut">{reached ? 'Couldn’t reach the backup. Try again.' : 'The backup turned this copy away. Try again.'}</span>
        <span className="st-help-then">{info.lastAt ? `Last good backup ${stamp(info.lastAt)}` : 'Nothing is backed up yet'}</span>
      </>
    )
    : !online ? 'Waits for a connection'
    : held ? `Paused until ${stamp(held)}, so the cloud keeps your old log`
    : info.lastAt ? `Automatic. Last backup ${stamp(info.lastAt)}` : 'Automatic. Not backed up yet';
  const backupTone = backing === 'done' ? 'core' : undefined;
  const wallOn = !(settings.battery === 'on' || settings.dataSaver || settings.clean);
  const engine = hapticEngine();
  const foundAt = found ? new Date(found) : null;
  const chevron = <Icon name="chevron-right" size={16} />;

  return (
    <div className="st-page-wrap">
      <PageHeader title="Settings" />
      {/* the shell's column, so every group starts on the title's edge; the groups themselves stay a reading width */}
      <div className="gutter mx-auto max-w-5xl">
      <div className="st-page">

        <Group id="sound" title="Session and sound" foot={<p className="st-foot">On iPhone, haptics need iOS 18 or later.</p>}>
          <div className="st-plate plate">
            <Row icon="vibe" label={<span id="st-vibe">Vibe</span>} wide
              help={<VibeLine said={vibeSaid} />}
              end={<Choice value={vibe} onChange={chooseVibe} onPick={pickVibe} said={vibeSaid} labelledBy="st-vibe" options={[['cold', 'Cold Open'], ['classic', 'Classic']] as const} />} />
            <Row icon="replay" label="Replay the Cold Open" onPress={() => { unlockAudio(); replayIntro(); }} />
          </div>
          <div className="st-plate plate">
            <Row icon={m.on ? 'sound-on' : 'sound-off'} label="Sound" master on={m.on} onToggle={(v) => { unlockAudio(); patch(soundPatch.master(v)); }} />
            <Volume value={m.volume} on={m.on} />
            <Row icon="narrator" label="Narrator" on={m.channels.narrator > 0} disabled={!m.on}
              onToggle={(v) => { patch(soundPatch.narrator(v)); if (v) narrate('set', { gap: 0 }); }} />
            <Row icon="room-tone" label="Room tone" on={m.channels.room > 0} disabled={!m.on} onToggle={(v) => patch(soundPatch.room(v))} />
            <Row icon="ticks" label="Tempo ticks" on={m.ticks} disabled={!m.on} onToggle={(v) => patch(soundPatch.ticks(v))} />
            <Row icon="timer" label="Rest clicks" on={m.restClicks} disabled={!m.on} onToggle={(v) => patch(soundPatch.restClicks(v))} />
          </div>
          <div className="st-plate plate">
            <Row icon="layers" label="Living wall" help="Off holds the room still." master on={wallOn}
              onToggle={(v) => patch(v ? { battery: settings.battery === 'on' ? 'auto' : settings.battery, dataSaver: false, clean: false } : { battery: 'on' })} />
            {/* Test sits under the label, well clear of the switch; when there is nothing to feel, the line says why */}
            <Row icon="haptics" label="Haptics" on={settings.haptics} onToggle={(v) => patch({ haptics: v })}
              help={engine === 'none' ? 'Nothing to feel on this device' : settings.haptics ? undefined : 'Turn haptics on to test.'}
              action={<Button variant="quiet" size="sm" className="st-test" onClick={() => haptic('success')}>Test</Button>} />
          </div>
        </Group>

        {/* below the fold: drawn once the cut has landed, behind a block of about the same height */}
        {later ? (<>
          <Group id="program" title="Program"
            foot={moved ? (
              <div className="st-note st-moved" role="status">
                <Icon key={moved.back ? 'back' : 'now'} name="check" size={16} stamp />
                <span>{moved.back ? `Day 1 is back to ${dayName(moved.was)}.` : `Day 1 is now ${dayName(moved.to)}.`}</span>
                {!moved.back && <Button variant="quiet" size="sm" className="st-undo" onClick={undoDay1}>Undo</Button>}
              </div>
            ) : null}>
            <div className="st-plate plate">
              <Row icon="calendar" label="Day 1" wide help="Your weeks start on its weekday. Moving it keeps everything you logged."
                end={<span key={day1} className={`st-value${day1 !== arrivedWith.current ? ' st-swap' : ''}`}>{fmtLong(day1)}</span>}>
                <div className="st-pair">
                  <Button size="sm" disabled={day1 === now} onClick={() => ask(now)} aria-haspopup="dialog">Day 1 is today</Button>
                  <label className="btn btn-sm btn-secondary st-date" data-press="">
                    Pick a date
                    <input type="date" aria-label="Pick your Day 1" value={moving ? target : day1} onChange={(e) => ask(e.target.value)} />
                  </label>
                </div>
              </Row>
              {/* only a real figure: the worker answers a bare `fallback` when it is not set up, and that is no number */}
              {mwLive() && quota && Number.isFinite(quota.used) && Number.isFinite(quota.cap) && (
                <Row icon="film" label="Demo videos"
                  help={quota.fallback || quota.used >= quota.cap ? `All ${quota.cap} used. Form cards until the 1st.` : `${quota.used} of ${quota.cap} plays used this month`} />
              )}
            </div>
          </Group>

          <Group id="data" title="Data and backup"
            foot={note ? <p className="st-note" role="status"><Icon name="check" size={16} stamp />{note}</p> : null}>
            <div className="st-plate plate">
              <Row icon="backup" label="Back up now" help={backupHelp} tone={backupTone} disabled={backing === 'busy' || !online} onPress={() => void backUp()} />
              {/* for 30 days after a wipe: the log as it was, kept on this phone, back through the restore sheet */}
              {kept.slice(0, 3).map((k, _, all) => (
                <Row key={k.key} icon="restore"
                  label={`Restore the log from ${day(new Date(k.savedAt))}${all.some((o) => o !== k && day(new Date(o.savedAt)) === day(new Date(k.savedAt))) ? `, ${clock(new Date(k.savedAt))}` : ''}`}
                  help={`${[k.state.sessions.length > 0 && plural(k.state.sessions.length, 'session'), k.state.body.length > 0 && plural(k.state.body.length, 'weigh-in')].filter(Boolean).join(' and ')}, kept on this phone`}
                  onPress={() => restoreKept(k)} aria-haspopup="dialog" end={chevron} />
              ))}
              <Row glyph={<KeyGlyph />} label="Recovery code" wide help={copyFailed ? 'Select the code and copy it.' : 'On a new phone it restores everything.'}>
                <Code code={mine} shown={showCode} />
                <div className="st-pair st-code-actions">
                  <CopyCode code={mine} onFail={() => { setCopyFailed(true); setShowCode(true); }} />
                  <Button variant="quiet" size="sm" className="st-show" onClick={() => setShowCode((v) => !v)}>{showCode ? 'Hide' : 'Show'}</Button>
                </div>
              </Row>
              <Row icon="restore" label="Restore from a code" help={online ? undefined : 'Needs a connection'} disabled={!online}
                onPress={() => setRestoring(true)} aria-haspopup="dialog" end={chevron} />
              <Row icon="export" label="Export a backup file" help={exported ? 'Downloaded' : undefined} tone="core" onPress={exportJson} />
              <Row icon="import" label="Import a backup file" help={importError || undefined} tone="cut" onPress={() => file.current?.click()} aria-haspopup="dialog" />
              <input ref={file} type="file" accept="application/json,.json" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => onFile(e.target.files?.[0])} />
            </div>
            {/* the two that wipe the log, last, each saying what it removes. They only fill with blood inside their sheets. */}
            <div className="st-plate plate" aria-label="Start over or erase" role="group">
              <Row icon="restart" danger label="Start over" help="Clears workouts, the session in progress and habit check-offs. Weigh-ins stay unless you choose."
                onPress={() => openEnd('over')} aria-haspopup="dialog" end={chevron} />
              <Row icon="trash" danger label="Erase all data" help={empty ? 'Removes everything on this phone.' : `Removes everything on this phone. You can bring it back for ${KEEP_DAYS} days.`}
                onPress={() => openEnd('erase')} aria-haspopup="dialog" end={chevron} />
            </div>
          </Group>

          <Group id="about" title="About"
            foot={(
              <ul className="st-credits" aria-label="Credits">
                <li>
                  <span className="text-bone">Exercise data and videos provided by MuscleWiki.com</span>. They stream
                  from <a className="st-link" href="https://musclewiki.com" target="_blank" rel="noreferrer">musclewiki.com</a> and are never stored here.
                </li>
                <li>The narrator and the sounds were made for this app with ElevenLabs.</li>
                <li className="st-version">Version <span className="t-data">{version}</span></li>
              </ul>
            )}>
            <div className="st-plate plate">
              {!standalone && (installable
                ? <Row icon="install" label="Install the app" help="Works offline in the gym." onPress={() => void install()} />
                : <Row icon="install" label="Install the app" help="Share, then Add to Home Screen." />)}
              <Row icon="info" label="Licences" help="The type this app is set in." onPress={() => setLicences(true)} aria-haspopup="dialog" end={chevron} />
            </div>
          </Group>
        </>) : <div className="st-later" aria-hidden="true" />}
      </div>
      </div>

      {/* restore and import share one sheet: the code (restore only), then what to do with what was found */}
      <Sheet open={restoring || !!pending} onClose={closeData} title={!pending ? 'Restore' : source.kind === 'kept' ? 'Restore the log' : 'Import backup'}>
        {pending ? (
          <>
            <p className="t-body text-concrete">
              {foundAt ? <>Saved {day(foundAt)} at {clock(foundAt)}. </> : null}
              {plural(pending.sessions.length, 'session')} and {plural(pending.body.length, 'weigh-in')}.
            </p>
            <div className="st-sheet-actions">
              <Button variant="primary" size="lg" onClick={() => restored(true)}>Merge with my data</Button>
              <Button onClick={() => restored(false)}>Replace my data</Button>
            </div>
            <p className="st-sheet-foot">Merge adds what this phone is missing. Replace swaps this phone’s log for {source.kind === 'kept' ? 'this copy' : 'the backup'}; your settings stay.</p>
          </>
        ) : <RestoreForm onFound={onRestore} />}
      </Sheet>

      {/* moving Day 1: what changes, in plain words, before anything does */}
      <Sheet open={moving} onClose={() => setMoving(false)} title="Move Day 1?">
        {target && (
          <>
            <p className="t-body">{moveWords(log, day1, target, now)}</p>
            <p className="st-sheet-foot">
              {weekday(target) !== weekday(day1) ? `Weeks start on ${fmtWeekday(target, true)}s. ` : ''}Nothing you logged is removed.
            </p>
            <div className="st-sheet-actions">
              <Button variant="primary" size="lg" onClick={moveDay1}>{target === now ? 'Make today Day 1' : `Make ${fmtShort(target)} Day 1`}</Button>
              <Button onClick={() => setMoving(false)}>Cancel</Button>
            </div>
          </>
        )}
      </Sheet>

      {/* the two wipes end the same way: what happens to the copies, Export a copy first, the words, then the button */}
      <Sheet open={over} onClose={() => setOver(false)} title="Start over?">
        <dl className="st-terms">
          <div><dt>Removed</dt><dd>{sentence([sessions > 0 && plural(sessions, 'logged session'), live && 'the session in progress', 'your habit check-offs', clearBody && weighIns > 0 && plural(weighIns, 'weigh-in')])}</dd></div>
          <div><dt>Kept</dt><dd>{sentence([!clearBody && weighIns > 0 && plural(weighIns, 'weigh-in'), 'your settings'])}</dd></div>
        </dl>
        {/* the two choices, a row each as on the page: the count of weigh-ins is said once, in the terms above (the
            switch moves it from Kept to Removed), so the switch only says why when there is nothing to clear */}
        <div className="st-sheet-rows">
          <Row icon="scale" label="Also clear weigh-ins" help={weighIns ? undefined : 'None logged'} on={clearBody} onToggle={setClearBody} disabled={!weighIns} data-haptic="medium" />
          {day1 !== now && (
            <Row icon="calendar" label={<span id="st-day1-choice">Day 1</span>} className="st-day1"
              end={<Choice value={keepDay} onChange={setKeepDay} labelledBy="st-day1-choice"
                options={[['keep', `Keep ${fmtShort(day1)}`], ['today', 'Today']] as const} />} />
          )}
        </div>
        <WipeEnd word="start over" label="Start over" empty={empty} typed={typed} onType={setTyped} sure={sure} exported={exported}
          onExport={exportJson} noRoom={noRoom} onConfirm={startOver} />
      </Sheet>

      <Sheet open={erase} onClose={closeErase} title="Erase everything?">
        <dl className="st-terms">
          <div><dt>Removed</dt><dd>{sentence([sessions > 0 && plural(sessions, 'logged session'), weighIns > 0 && plural(weighIns, 'weigh-in'), 'your habits', 'your settings'])}</dd></div>
          <div><dt>Kept</dt><dd>Your recovery code.</dd></div>
        </dl>
        <WipeEnd word="erase" label="Erase" empty={empty} typed={typed} onType={setTyped} sure={sure} exported={exported}
          onExport={exportJson} noRoom={noRoom} onConfirm={eraseAll} />
      </Sheet>

      <Sheet open={licences} onClose={() => setLicences(false)} title="Licences">
        <div className="st-licences">
          {TYPE.map(({ group, fonts }) => (
            <section key={group} aria-label={group}>
              <p className="t-label">{group}</p>
              <ul>
                {fonts.map(([name, copyright, licence]) => (
                  <li key={name}><span className="st-font">{name}</span><span>{copyright}</span><span>{licence}</span></li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </Sheet>
    </div>
  );
}
