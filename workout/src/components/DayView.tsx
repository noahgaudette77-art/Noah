// The "start a session" composition, shared by Today and the day page (DESIGN.md sections 4 and 8):
//
//   <DayHero>      the date line, the session's name once in display-1, one supporting line. No card: it sits on the wall.
//   <StartBar>     the one slot: a 64 px lit bar pinned above the tab bar. Its label changes with the state; when the
//                  day is done it steps back to a quiet row that leads to the summary. A day opened from the week
//                  that is not today says what its bar does, the same on both sides of today: "Start Lower A now"
//                  ("Walk today" for a rest day's walk). A day still ahead is never lit and never logged under its
//                  own date: its slot holds that label on the 52 px iron bar. A day gone by is done today on the lit
//                  bar; logging it under its own date is the quiet 44 px "Log it for Tue, Dec 15" 12 px under the
//                  bar, so a low miss on the bar lands on nothing. Today stepped back (`backfill`) logs its own date.
//   <Plate>        one plate whose rows open in place: <PlateRow> (the primitive), <ExercisesRow> (the session list).
//                  Habits.tsx adds <HabitsRow> on the same grid.
//   <DayNotes>     the sauna, and on a rest day the next session, said once.
//
// Styles: src/screens/today.css. Nothing here changes what is stored or how a session runs: startSession is called
// as before, with the date the session is stored under (today for a day ahead or gone by, unless you log a day gone
// by for its own date; startDateFor and todayFor).
import { animate } from 'framer-motion';
import { type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { EXERCISES, META } from '../data/program';
import type { DayPlan, Exercise, SessionLog } from '../data/types';
import { today } from '../lib/today';
import { addDays, diffDays, fmtShort, fmtWeekday } from '../logic/dates';
import { estimateDay } from '../logic/estimate';
import { planFor } from '../logic/motivation';
import { weekDates } from '../logic/schedule';
import { STAGE_LABEL, tempoForStage } from '../logic/progression';
import { blocksFor, recommendationFor, sessionMinutes, startSession } from '../logic/session';
import { useStore } from '../logic/store';
import { navigate, useEntryState } from '../lib/router';
import { sound } from '../lib/sound';
import { ambient } from '../ambient';
import { haptic } from '../motion/haptics';
import { sharedFrom, useAfterCut } from '../motion/route';
import { cssEase, ease, ms, reducedMotion } from '../motion/tokens';
import { Icon, type IconName } from './Icon';
import { Button, SetText, Skeleton } from './ui';
import '../screens/today.css';

const repStr = (r: [number, number]) => (r[0] === r[1] ? `${r[0]}` : `${r[0]}–${r[1]}`);
const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];

/** A rest day's instruction: all its hero says (its walk, if it has one, is the plate's row). */
export const RECOVERY = ['No lifting.', 'Eat the protein, sleep 7 to 9 hours.'] as const;

/**
 * The hero's one line, as its sentences: the focus, then the count. "Chest, back, shoulders." "Six exercises." The
 * time is the plate's to say ("40 min lifting, then 20 min walking"), so the hero does not say it twice; a plan with
 * no exercises has no such row, and keeps "About 30 min." A rest day says what to do with it, and only that: "No
 * lifting." "Eat the protein, sleep 7 to 9 hours." Its walk is the plate's first row (name, pace, minutes).
 */
export function daySentences(plan: DayPlan): string[] {
  if (plan.kind === 'rest') return [...RECOVERY];
  const n = plan.slots.length;
  const focus = `${plan.subtitle}${plan.sauna ? `, then ${plan.sauna} min of sauna` : ''}.`;
  if (n) return [focus, `${WORDS[n] ?? n} exercise${n === 1 ? '' : 's'}.`];
  const est = estimateDay(plan);
  return est.totalMin ? [focus, `About ${est.totalMin} min.`] : [focus];
}
/** The same line as an element: each sentence wraps as a whole, so a line never ends on an orphan. */
export function DayLine({ plan }: { plan: DayPlan }) {
  return <p>{daySentences(plan).flatMap((t, i) => [i ? ' ' : null, <span key={i}>{t}</span>])}</p>;
}

// ---------------------------------------------------------------------------------------------------------------
// The hero
// ---------------------------------------------------------------------------------------------------------------

/**
 * The day, stated once. `date` is the date line's lead (bone) and `aside` its dim second fact, set apart by the
 * layout. `title` is the session's name; pass an element to tag it (`sharedTo('title')`) and `label` for its text.
 * `children` is the supporting line (see `DayLine`).
 */
export function DayHero({ date, aside, title, label, children }: { date: ReactNode; aside?: ReactNode; title: ReactNode; label?: string; children?: ReactNode }) {
  return (
    <div className="td-hero">
      <p className="td-dateline t-label"><span>{date}</span>{aside ? <span>{aside}</span> : null}</p>
      <h1 className="t-display-1 title-in td-title mt-3" aria-label={label}><span>{title}</span></h1>
      {children ? <div className="td-line mt-3">{children}</div> : null}
    </div>
  );
}

/**
 * The collapsed header for the day page (the same bar PageHeader gives the other tabs: src/motion/scroll.css): 52 px,
 * the title at 17 px, a soot backing, revealed by the scroll. With `back` it keeps a 44 px Back control for the thumb;
 * the page's own Back row is the one screen readers hear, so the bar's is hidden from them and from the tab order, as
 * PageHeader's is. (Today has no page title, so no bar: it passes under a fade, src/screens/Today.tsx.)
 */
export function DayBar({ title, back }: { title: string; back?: string }) {
  const goBack = (e: React.MouseEvent) => { e.preventDefault(); if (back) { history.length > 1 ? history.back() : navigate(back); } };
  return (
    <div className={`page-bar ${back ? 'has-back' : ''}`} data-page-bar data-fold-skip="">
      <div className="page-bar-back" aria-hidden="true" />
      <div className="page-bar-row gutter mx-auto max-w-5xl">
        {back && <a href={`#${back}`} onClick={goBack} className="press page-bar-btn" aria-hidden="true" tabIndex={-1}><Icon name="chevron-left" size={20} weight="bold" /></a>}
        <p className="page-bar-title" aria-hidden="true">{title}</p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// The slot
// ---------------------------------------------------------------------------------------------------------------

export interface StartBarProps {
  plan: DayPlan;
  date: string;
  /** The program has not started: the bar runs day one early. */
  early?: boolean;
  /** This screen owns the running session's way back (Today). Elsewhere the shell's own bar does, so nothing is pinned twice. */
  resume?: boolean;
  /**
   * The page logs the day it shows (Today stepped back, under its "Logging for" banner): a day gone by starts under
   * its own date. Without it (the day page), a day gone by is done today, and its own date is the quiet second way.
   */
  backfill?: boolean;
  /** The finger is on the bar (true), or has left it (false): Today's lamp answers. */
  onPress?: (down: boolean) => void;
}

/**
 * A day still ahead of `now`: it can only be done today instead, never logged under its own date. `early` is Today
 * before the program starts, whose bar runs day one early on purpose.
 */
export const isAhead = (date: string, now: string, early = false) => !early && diffDays(date, now) > 0;
/** A day gone by (before `now`). Opened from the week, it is done today unless you log it for its own date. */
export const isPast = (date: string, now: string, early = false) => !early && diffDays(date, now) < 0;
/** A day gone by that can still be logged under its own date: a day of the program (nothing is logged before day one). */
export const canLogFor = (date: string, now: string, early = false) => isPast(date, now, early) && diffDays(date, META.startDate) >= 0;
/** Where a session done today is stored: today, or day one before the program starts (an early first session counts as day one). */
export const todayFor = (now: string) => (diffDays(now, META.startDate) < 0 ? META.startDate : now);
/** Where a session for `date` on `now` is stored when it is logged for its own day: that day (today, or a day you
 *  missed, logged for its date), or today for a day still ahead (todayFor). */
export function startDateFor(date: string, now: string, early = false): string {
  return isAhead(date, now, early) ? todayFor(now) : date;
}

/** What the slot holds for this plan: 'bar' (lit), 'ahead' (the 52 px iron bar), 'past' (the lit bar with the quiet
 *  "Log it for ..." under it), 'done', or 'none' (so a page can pad for it). */
export function useStartSlot(plan: DayPlan, date: string, resume = true, early = false, backfill = false): 'bar' | 'ahead' | 'past' | 'done' | 'none' {
  const active = useStore((s) => s.active);
  const done = useFinished(plan, date);
  if (plan.kind === 'rest' && !plan.cardio.length) return 'none';
  if (done) return 'done';
  if (active) return resume ? 'bar' : 'none';
  const now = today();
  if (isAhead(date, now, early)) return 'ahead';
  return !backfill && canLogFor(date, now, early) ? 'past' : 'bar';
}

// flexible weeks: a session counts as done if you did it on any day of this program week
function useFinished(plan: DayPlan, date: string) {
  const week = weekDates(date);
  return useStore((s) => s.sessions.find((x) => week.includes(x.date) && x.dayKey === plan.key && (x.exercises.some((e) => e.sets.some((y) => y.done)) || x.cardioDone.length)));
}

/**
 * The space between two targets in the slot takes a tap and does nothing. It needs a listener of its own: browsers
 * move a tap that lands on nothing that answers it (React listens at the root) onto the nearest control in the
 * finger's reach, and an element that answers taps itself is what they keep. Added once per element.
 */
const nothing = () => {};
const swallow = (el: HTMLElement | null) => el?.addEventListener('click', nothing);

/**
 * `f` in a task of its own, as soon as the one running is over: a message, not a timer, so it is not queued behind the
 * cut's first frame (a timer can be), and the cue still lands with the finger.
 */
function nextTask(f: () => void) {
  if (typeof MessageChannel === 'undefined') { window.setTimeout(f, 0); return; }
  const ch = new MessageChannel();
  ch.port1.onmessage = () => { ch.port1.close(); f(); };
  ch.port2.postMessage(null);
}

/** Start (or resume) the day's session; strength and conditioning days both run in workout mode. */
export function StartBar({ plan, date, early = false, resume = true, backfill = false, onPress }: StartBarProps) {
  const active = useStore((s) => s.active);
  const finished = useFinished(plan, date);
  // rest days only start when they hold a walk
  if (plan.kind === 'rest' && !plan.cardio.length) return null;
  // the shell already shows the way back to a running session on every page but Today
  const pinned = resume || !active;

  if (finished) {
    const mins = sessionMinutes(finished);
    const sets = finished.exercises.reduce((a, e) => a + e.sets.filter((s) => s.done).length, 0);
    const to = `/summary/${encodeURIComponent(finished.id)}`;
    return (
      <div className={`td-dock ${pinned ? '' : 'is-static'}`} data-start-dock={pinned ? '' : undefined} data-fold-skip="">
        <div className="gutter mx-auto max-w-5xl">
          <a href={`#${to}`} onClick={(e) => { e.preventDefault(); navigate(to); }} className="td-done plate press-row" aria-label={`${plan.title} done. Open the summary.`}>
            <Icon name="check" size={20} weight="bold" className="shrink-0 text-amber-core" />
            <span className="min-w-0 flex-1">
              <span className="td-done-title">{plan.title} done</span>
              {(mins != null || sets > 0) && (
                <span className="td-done-data t-data-s">
                  {mins != null && <span>{mins} min</span>}
                  {sets > 0 && <span>{sets} {sets === 1 ? 'set' : 'sets'}</span>}
                </span>
              )}
            </span>
            <span className="td-done-link">Summary</span>
            <Icon name="chevron-right" size={16} className="shrink-0 text-dim" />
          </a>
        </div>
      </div>
    );
  }
  if (!pinned) return null;

  const now = today();
  const ahead = !active && isAhead(date, now, early);
  const past = !active && !backfill && isPast(date, now, early);
  // The session starts inside the cut (router `before`): the page is captured as it was when tapped, and nothing
  // flashes. `on` is the date it is stored under (startSession is unchanged). A day done on another date than its
  // own (a day ahead, or one gone by, done today) is made that date's pick on Today (the key Today.tsx keeps:
  // tempo-pick-<date>), so Today names what was done.
  // The tap's own task holds the press (press.ts has drawn it on pointerdown), the haptic and the move, nothing else:
  // the lamp, the cue and the wall's surge follow in a task of their own, so the cut is not held back by them (the
  // cue's first play fetches and decodes its file). The haptic stays with the tap: it costs nothing, it is felt late
  // once a frame has gone by (18 to 60 ms), and an iPhone plays it only inside the gesture (src/motion/haptics.ts).
  // A bar that starts a session is quiet to press.ts (`quiet`): what it says is the session's own cue, never a tick
  // and then the cue.
  const starting = !active;
  // A finger (or a mouse) never leaves focus on the bar: the bar goes with its page inside the cut, and a focused
  // element taken out of the document has the browser move focus and restyle for it there, the costliest part of
  // taking the page down (8 to 15 ms at 4x). The keyboard still focuses it, and Enter and Space still press it.
  const quiet = { onMouseDown: (e: React.MouseEvent) => e.preventDefault(), ...(starting ? { 'data-quiet': '' } : {}) };
  const begin = (on: string, pick: boolean) => () => {
    if (starting) haptic('medium');
    navigate('/workout', starting ? {
      before: () => {
        if (pick) { try { sessionStorage.setItem(`tempo-pick-${on}`, plan.key); } catch { /* private mode */ } }
        startSession(plan.key, on);
      },
    } : undefined);
    nextTask(() => {
      onPress?.(true);
      if (starting) { sound('session-start'); ambient.pulse('surge'); }
    });
  };
  // the lamp answers the finger on a lit bar (Today)
  const finger = { onPointerDown: () => onPress?.(true), onPointerUp: () => onPress?.(false), onPointerCancel: () => onPress?.(false), onPointerLeave: () => onPress?.(false) };
  // A day opened from the week that is not today: one label on both sides of today, saying what the bar does (it
  // starts a session now, timer running; Today's "Do a different one" only swaps the plan)
  const startNow = plan.kind === 'rest' ? 'Walk today' : `Start ${plan.title} now`;
  if (ahead) {
    // not lit: amber is for today. Iron, 52 high, in the same slot, bottom on the same line as the lit bar
    return (
      <div className="td-dock" data-start-dock="" data-fold-skip="">
        <div className="gutter mx-auto max-w-5xl">
          <Button variant="secondary" onClick={begin(startDateFor(date, now, early), true)} {...sharedFrom('start', '/workout')} {...quiet}>
            {startNow}
          </Button>
        </div>
      </div>
    );
  }
  if (past) {
    // A day gone by is done today: the lit bar, stored under today's date, as a day ahead is. Logging it under its
    // own date stays possible and is said in full: the quiet 44 px way, 12 px under the bar so the two never touch
    // (the page pads for 120). A day of the program only. Whichever is tapped is the thing that travels into the
    // session. The 12 px is a surface of its own that takes a tap and does nothing (`swallow`): a browser hands a tap
    // that lands on no control to the nearest one, and here the nearest can be the backdated one.
    const own = canLogFor(date, now, early);
    return (
      <div className="td-dock" data-start-dock="" data-fold-skip="">
        <div className="td-pair gutter mx-auto max-w-5xl">
          <Button variant="primary" size="lg" breathe onClick={begin(todayFor(now), true)} {...sharedFrom('start', '/workout')} {...finger} {...quiet}>
            {startNow}
          </Button>
          {own && <i className="td-pair-gap" aria-hidden="true" ref={swallow} />}
          {own && (
            <Button variant="quiet" size="sm" onClick={begin(date, false)} {...sharedFrom('start', '/workout')} {...quiet}>
              {`Log it for ${fmtWeekday(date)}, ${fmtShort(date)}`}
            </Button>
          )}
        </div>
      </div>
    );
  }
  const label = active ? 'Resume session' : early ? 'Run day one early' : plan.kind === 'rest' ? 'Start the walk' : 'Start workout';
  // the one lit action: amber, ink type, 64 high under the thumb, and nothing in it but its label. Today, a running
  // session, or a day gone by on Today stepped back (`backfill`): stored under its own date.
  return (
    <div className="td-dock" data-start-dock="" data-fold-skip="">
      <div className="gutter mx-auto max-w-5xl">
        <Button variant="primary" size="lg" breathe onClick={begin(date, false)} {...sharedFrom('start', '/workout')} {...finger} {...quiet}>
          {label}
        </Button>
      </div>
    </div>
  );
}
/** The older name. */
export const StartButton = StartBar;

// ---------------------------------------------------------------------------------------------------------------
// The plate: rows that open in place
// ---------------------------------------------------------------------------------------------------------------

// One fold moves at a time. A second one finishes the first on the spot: taps never queue.
type FoldRun = { anims: Animation[]; scroll: { stop: () => void } | null; finish: () => void };
let moving: FoldRun | null = null;

/** Everything laid out after `el`, at every level up to the nearest [data-fold-root]: what must give way when it opens. */
function followers(el: HTMLElement): HTMLElement[] {
  const out: HTMLElement[] = [];
  for (let n: HTMLElement | null = el; n && !n.matches('[data-fold-root], [data-route-stage], main, body'); n = n.parentElement) {
    for (let s = n.nextElementSibling; s; s = s.nextElementSibling) if (s instanceof HTMLElement && !s.hasAttribute('data-fold-skip')) out.push(s);
  }
  return out;
}
const offsetOf = (el: HTMLElement) => { const t = getComputedStyle(el).translate; return t && t !== 'none' ? parseFloat(t.split(' ')[1] ?? '0') || 0 : 0; };

/**
 * A region that opens in place with translate alone (no height is animated). Opening mounts the body at its full
 * height at once; the body then slides out from behind its header while everything after it slides down by the
 * same amount, on one clock (`settle` and the weight curve; closing runs at `base`). If the body would end under
 * the pinned bar, the page scrolls up on the same clock, as far as the header allows. Closing near the page's end,
 * the page comes back down on the same clock by what taking the body away would cut from under the scroll, so it
 * never drops in one jump when the body goes. Caught mid-flight, it turns round from where it is. Reduced motion: it
 * is simply there, or gone.
 */
function useFold(open: boolean) {
  const fold = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(open);
  const was = useRef(open);
  const run = useRef<FoldRun | null>(null);
  if (open && !shown) setShown(true);

  /** stop whatever this fold is running and let everything stand where the layout puts it */
  const drop = () => {
    const r = run.current;
    if (!r) return;
    run.current = null;
    r.scroll?.stop();
    for (const a of r.anims) a.cancel();
    fold.current?.removeAttribute('data-moving');
    if (moving === r) moving = null;
  };

  useLayoutEffect(() => {
    if (was.current === open) return;
    was.current = open;
    const el = fold.current;
    const body = el?.firstElementChild;
    if (!el || !(body instanceof HTMLElement)) return;
    const at = run.current ? offsetOf(body) : null;
    if (run.current) drop(); else moving?.finish();
    // measured as the layout has it, before anything is offset
    const box = body.getBoundingClientRect();
    const h = box.height;
    if (reducedMotion() || typeof body.animate !== 'function' || !(h > 0)) { if (!open) setShown(false); return; }
    const from = at ?? (open ? -h : 0), to = open ? 0 : -h;
    const duration = open ? ms.settle : ms.base;
    const frames = [{ translate: `0 ${from.toFixed(1)}px` }, { translate: `0 ${to.toFixed(1)}px` }];
    el.setAttribute('data-moving', '');
    const anims = [body, ...followers(el)].map((t) => t.animate(frames, { duration, easing: cssEase('weight'), fill: 'both' }));
    const r: FoldRun = { anims, scroll: open ? reveal(el, box.bottom, duration) : settle(h, duration), finish: () => { for (const a of anims) { try { a.finish(); } catch { /* cancelled */ } } end(); } };
    // open: the offsets come off. Closed: they hold everything in place until the body has gone (the effect below).
    const end = () => {
      if (run.current !== r) return;
      if (open) { drop(); return; }
      r.scroll?.stop();
      if (moving === r) moving = null;
      setShown(false);
    };
    anims[0].onfinish = end;
    run.current = r;
    moving = r;
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useLayoutEffect(() => { if (!shown) drop(); }, [shown]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => drop, []); // eslint-disable-line react-hooks/exhaustive-deps
  return { fold, shown };
}

/** Bring an opened body into view above the pinned bar: the page moves up on the fold's own clock, never past its header. */
function reveal(fold: HTMLElement, bottom: number, duration: number): { stop: () => void } | null {
  // the slot of this fold's own page: a tab kept off screen has a slot too, and reading its box would lay it out
  const page = fold.closest('[data-route-stage], [data-route-ahead], [data-route-kept]') ?? fold.ownerDocument;
  // 16 px over the bar itself
  const bar = page.querySelector('[data-start-dock] :is(.btn, .td-done)');
  const floor = bar ? bar.getBoundingClientRect().top - 16 : window.innerHeight - 84;
  const head = fold.previousElementSibling?.getBoundingClientRect();
  if (!head) return null;
  const need = bottom - floor;
  const room = head.top - 68;
  // and never past the page's own end, where the browser would stop it short of its curve
  const end = (document.scrollingElement ?? document.documentElement).scrollHeight - window.innerHeight - window.scrollY;
  const dy = Math.round(Math.min(need, room, end));
  if (dy < 8) return null;
  return scrollBy(dy, duration);
}

/**
 * Closing a body takes its height off the page when it goes. Where the page is scrolled further than it will then
 * reach, the browser would pull it down in one jump at that moment; instead it comes down by that much on the fold's
 * own clock, so the header settles where the page will stand.
 */
function settle(h: number, duration: number): { stop: () => void } | null {
  const doc = document.scrollingElement ?? document.documentElement;
  const over = Math.round(window.scrollY - Math.max(0, doc.scrollHeight - h - window.innerHeight));
  return over >= 1 ? scrollBy(-over, duration) : null;
}

/** The window scrolled by `dy` on the fold's clock (weight); the finger always wins. */
function scrollBy(dy: number, duration: number): { stop: () => void } {
  const y0 = window.scrollY;
  const a = animate(0, 1, { duration: duration / 1000, ease: [...ease.weight] as [number, number, number, number], onUpdate: (p) => window.scrollTo(0, y0 + dy * p), onComplete: () => off() });
  const stop = () => { a.stop(); off(); };
  const off = () => { for (const t of ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const) window.removeEventListener(t, stop, true); };
  for (const t of ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const) window.addEventListener(t, stop, { capture: true, passive: true });
  return { stop };
}

/** One plate. Its children are rows (`PlateRow` and friends); their folds share its surface. */
export function Plate({ children, className = '', label }: { children: ReactNode; className?: string; label?: string }) {
  return (
    <section className={`dp ${className}`} aria-label={label}>
      {children}
      <div className="dp-foot" aria-hidden="true" data-plate-foot="" />
    </section>
  );
}

/**
 * A row of the plate: 72 px, a title, one line, an optional trailing figure. With `children` it opens in place
 * (a chevron turns); without, it is a plain statement. `open` and `onToggle` make it controlled.
 */
export function PlateRow({ title, line, trailing, children, defaultOpen = false, open: openProp, onToggle, lineClass = '' }:
  { title: string; line?: ReactNode; trailing?: ReactNode; children?: ReactNode; defaultOpen?: boolean; open?: boolean; onToggle?: (open: boolean) => void; lineClass?: string }) {
  const [own, setOwn] = useState(defaultOpen);
  const open = openProp ?? own;
  const { fold, shown } = useFold(open && !!children);
  const id = useId();
  const words = (
    <span className="min-w-0 flex-1">
      <span className="dp-row-title t-heading">{title}</span>
      {line ? <span className={`dp-row-line t-body-2 ${lineClass}`}>{line}</span> : null}
    </span>
  );
  if (!children) return <div className="dp-head"><div className="dp-row">{words}{trailing}</div></div>;
  return (
    <>
      <h2 className="dp-head">
        <button type="button" className="dp-row press-row" aria-expanded={open} aria-controls={id} onClick={() => { setOwn(!open); onToggle?.(!open); }}>
          {words}
          {trailing}
          <Icon name="chevron-down" size={20} className="dp-chev" />
        </button>
      </h2>
      <div className="dp-fold" ref={fold} id={id}>
        {shown && <div className="dp-body">{children}</div>}
      </div>
    </>
  );
}

// one glyph per muscle group, from the exercise's first primary muscle
const CATS: [RegExp, IconName][] = [
  [/chest/i, 'cat-chest'], [/lat|back/i, 'cat-back'], [/delt/i, 'cat-shoulders'], [/bicep|tricep|brachi/i, 'cat-arms'],
  [/glute/i, 'cat-glutes'], [/quad|ham|calf|calves/i, 'cat-legs'], [/abs|oblique|core/i, 'cat-core'],
];
const catIcon = (ex: Exercise): IconName => CATS.find(([r]) => r.test(ex.muscles.primary[0] ?? ''))?.[1] ?? 'dumbbell';

/**
 * The open list's height as last drawn, per plan and width. A list open when its page arrives is drawn a frame after
 * the page (useAfterCut), and holds its place until then at this height (exact from the second visit on; before
 * that, a row's own height).
 */
const drawn = new Map<string, number>();
const ROW = 72;

/** The open list's place while the page arrives: one quiet row per exercise, the plate's own hairlines between them. */
function ListHold({ rows, sig }: { rows: { joined: boolean }[]; sig: string }) {
  const h = drawn.get(sig) ?? 4 + rows.length * ROW;
  return (
    <ol className="dp-list dp-hold" style={{ height: h }} aria-hidden="true">
      {rows.map((r, i) => (
        <li key={i} className={`dp-li ${r.joined ? 'is-joined' : ''}`}>
          <div className="dp-item"><i className="dp-hold-glyph" /><span className="dp-hold-words"><Skeleton className="dp-hold-name" /><Skeleton className="dp-hold-data" /></span></div>
        </li>
      ))}
    </ol>
  );
}

/** The session as a row of the plate: its split in one line, and the exercises when opened. A day that is only a walk states it. */
export function ExercisesRow({ plan, defaultOpen = false }: { plan: DayPlan; defaultOpen?: boolean }) {
  // kept with the history entry: Back from an exercise finds the list as it was left (src/lib/router.ts)
  const [open, setOpen] = useEntryState('day:exercises', defaultOpen);
  // a list open as its page arrives is drawn once the cut is under way: the page the cut waits for stays light
  const later = useAfterCut();
  const list = useRef<HTMLOListElement>(null);
  const blocks = blocksFor(plan);
  const est = estimateDay(plan);
  const sig = `${plan.key}|${typeof window === 'undefined' ? 0 : window.innerWidth}`;
  const held = open && !later;
  // the drawn list's height, for the next time it holds its place: read after layout, never forcing one
  useEffect(() => {
    const el = list.current;
    if (held || !el || typeof ResizeObserver !== 'function') return;
    const ro = new ResizeObserver(([e]) => { const h = e.borderBoxSize?.[0]?.blockSize ?? e.contentRect.height; if (h > 0) drawn.set(sig, h); });
    ro.observe(el, { box: 'border-box' });
    return () => ro.disconnect();
  }, [held, sig, open]);
  if (!plan.slots.length && !plan.cardio.length) return null;
  if (!plan.slots.length) {
    const c = plan.cardio[0];
    return <PlateRow title={c.name} line={c.details[0]} trailing={<span className="t-data text-concrete">{c.range ? `${c.range[0]}–${c.range[1]}` : c.minutes} min</span>} />;
  }
  const supersets = plan.slots.some((s) => s.superset);
  const legend = supersets && <p className="dp-legend t-body-2">A1 and A2 are a superset: one set of each, back to back, then rest.</p>;
  if (held) {
    const rows = blocks.flatMap((b) => (b.kind === 'cardio' ? [{ joined: false }] : b.slots.map((_, si) => ({ joined: b.kind === 'superset' && si > 0 }))));
    return (
      <PlateRow title="Exercises" open={open} onToggle={setOpen}
        line={est.cardioMin ? `${est.liftMin} min lifting, then ${est.cardioMin} min walking` : `${est.liftMin} min lifting`}>
        <ListHold rows={rows} sig={sig} />
        {legend}
      </PlateRow>
    );
  }
  return (
    <PlateRow title="Exercises" open={open} onToggle={setOpen}
      line={est.cardioMin ? `${est.liftMin} min lifting, then ${est.cardioMin} min walking` : `${est.liftMin} min lifting`}>
      <ol className="dp-list" ref={list}>
        {blocks.map((b, bi) => {
          if (b.kind === 'cardio') {
            return (
              <li key={bi} className="dp-li">
                <div className="dp-item">
                  <Icon name={b.cardio.demo === 'bike' ? 'bike' : 'walk'} size={24} />
                  <span className="min-w-0 flex-1">
                    <span className="dp-item-name">{b.cardio.name}</span>
                    <span className="dp-item-data t-data"><span>{b.cardio.range ? `${b.cardio.range[0]}–${b.cardio.range[1]}` : b.cardio.minutes} min</span><span>{b.cardio.details[0]}</span></span>
                  </span>
                </div>
              </li>
            );
          }
          return b.slots.map((s, si) => {
            const ex = EXERCISES[s.exerciseId];
            const rec = recommendationFor(s);
            const t = tempoForStage(s.tempo, rec.stage);
            const to = `/exercise/${s.exerciseId}`;
            // the prescription in the one form (SetText, DESIGN.md section 2): the load (per dumbbell where it takes a
            // pair), the reps (per side where it goes one side at a time), then the sets: "35 lb each × 8–12, 4 sets"
            const more = [t.down !== 3 ? `${t.down} s down` : '', t.bottom ? `${t.bottom} s pause` : '', s.dropSetOnLast ? 'drop set' : '', rec.stage !== 'load' ? STAGE_LABEL[rec.stage] : ''].filter(Boolean);
            return (
              <li key={s.exerciseId} className={`dp-li ${b.kind === 'superset' && si > 0 ? 'is-joined' : ''}`}>
                <a href={`#${to}`} onClick={(e) => { e.preventDefault(); navigate(to); }} className="dp-item press-row">
                  <Icon name={catIcon(ex)} size={24} />
                  <span className="min-w-0 flex-1">
                    <span className="dp-item-name">
                      {b.kind === 'superset' && <span className="t-data-s">{b.group}{si + 1}</span>}
                      <span {...sharedFrom('title', to)}>{ex.name}</span>
                    </span>
                    <span className="dp-item-data t-data">
                      <SetText weight={ex.load === 'bodyweight' ? null : rec.weight} each={ex.load === 'pair'} side={!!ex.perSide} reps={repStr(s.reps)} sets={rec.sets} />
                    </span>
                    {more.length > 0 && <span className="dp-item-more t-data-s">{more.map((m) => <span key={m}>{m}</span>)}</span>}
                  </span>
                  <Icon name="chevron-right" size={16} className="shrink-0 text-dim" />
                </a>
              </li>
            );
          });
        })}
      </ol>
      {legend}
    </PlateRow>
  );
}

/** The session list on its own plate (the older composition; `foldable` starts it closed). */
export function SessionList({ plan, foldable = false }: { plan: DayPlan; foldable?: boolean }) {
  if (!plan.slots.length && !plan.cardio.length) return null;
  return <Plate><ExercisesRow plan={plan} defaultOpen={!foldable} /></Plate>;
}

// ---------------------------------------------------------------------------------------------------------------
// Notes
// ---------------------------------------------------------------------------------------------------------------

/**
 * The next day that holds a session after `date`, by the rule every screen names a day's session with (planFor):
 * what was logged that day, else the plan (or the next one left). Null when none falls within a week.
 */
export function nextSession(sessions: SessionLog[], date: string): { date: string; plan: DayPlan } | null {
  for (let i = 1; i <= 7; i++) {
    const d = addDays(date, i);
    const plan = planFor(sessions, d);
    if (plan.kind !== 'rest') return { date: d, plan };
  }
  return null;
}

/** "Tomorrow: Upper B." on the day itself; elsewhere the day is named, so it never reads as the day after today. */
export function nextWords(next: { date: string; plan: DayPlan }, date: string, now: string): string {
  const when = date === now && diffDays(next.date, date) === 1 ? 'Tomorrow' : fmtWeekday(next.date, true);
  return `${when}: ${next.plan.title}.`;
}

/**
 * What else the day holds, each said once: the sauna, and on a rest day the next session, a fact to plan by
 * ("Tomorrow: Upper B."). The day's name is its title, its instruction leads the hero (RECOVERY) and its walk is
 * the plate's row. `date` is the day shown and `now` the real today.
 */
export function DayNotes({ plan, date, now = today(), className = '' }: { plan: DayPlan; date?: string; now?: string; className?: string }) {
  const sessions = useStore((s) => s.sessions);
  const next = plan.kind === 'rest' && date ? nextSession(sessions, date) : null;
  if (!plan.sauna && !next) return null;
  return (
    <div className={`space-y-6 ${className}`}>
      {plan.sauna ? (
        <div className="td-note">
          <Icon name="heat" size={20} />
          <div>
            <p className="font-semibold">Sauna, {plan.sauna} min</p>
            <p className="t-body-2 mt-0.5 text-concrete">500 ml of water before and after. Step out if you feel light-headed.</p>
          </div>
        </div>
      ) : null}
      {next && date && (
        <div className="td-note is-one">
          <Icon name="calendar" size={20} />
          <p className="t-body-2 text-concrete">{nextWords(next, date, now)}</p>
        </div>
      )}
    </div>
  );
}
/** The older name. */
export const DayExtras = DayNotes;
