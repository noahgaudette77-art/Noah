// The "start a session" composition, shared by Today and the day page (DESIGN.md sections 4 and 8):
//
//   <DayHero>      the date line, the session's name once in display-1, one supporting line. No card: it sits on the wall.
//   <StartBar>     the one slot: a 64 px lit bar pinned above the tab bar. Its label changes with the state; when the
//                  day is done it steps back to a quiet row that leads to the summary.
//   <Plate>        one plate whose rows open in place: <PlateRow> (the primitive), <ExercisesRow> (the session list).
//                  Habits.tsx adds <HabitsRow> on the same grid.
//   <DayNotes>     the sauna and the recovery day, said once.
//
// Styles: src/screens/today.css. Nothing here changes what is stored or how a session starts.
import { animate } from 'framer-motion';
import { type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { EXERCISES } from '../data/program';
import type { DayPlan, Exercise } from '../data/types';
import { estimateDay } from '../logic/estimate';
import { weekDates } from '../logic/schedule';
import { STAGE_LABEL, tempoForStage } from '../logic/progression';
import { blocksFor, recommendationFor, sessionMinutes, startSession } from '../logic/session';
import { useStore } from '../logic/store';
import { navigate } from '../lib/router';
import { sound } from '../lib/sound';
import { ambient } from '../ambient';
import { haptic } from '../motion/haptics';
import { sharedFrom } from '../motion/route';
import { cssEase, ease, ms, reducedMotion } from '../motion/tokens';
import { Icon, type IconName } from './Icon';
import { Button } from './ui';
import '../screens/today.css';

const repStr = (r: [number, number]) => (r[0] === r[1] ? `${r[0]}` : `${r[0]}–${r[1]}`);
const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];

/** The hero's one line, as its sentences: the focus, then the count and the estimate. "Chest, back, shoulders." "Six exercises, about 60 min." */
export function daySentences(plan: DayPlan): string[] {
  const est = estimateDay(plan);
  const n = plan.slots.length;
  const focus = `${plan.subtitle}${plan.sauna ? `, then ${plan.sauna} min of sauna` : ''}.`;
  if (n) return [focus, `${WORDS[n] ?? n} exercise${n === 1 ? '' : 's'}, about ${est.totalMin} min.`];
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
 * The collapsed header for these two pages (the same bar PageHeader gives the other tabs: src/motion/scroll.css):
 * 52 px, the title at 17 px, a soot backing, revealed by the scroll. With `back` it keeps a 44 px Back control.
 */
export function DayBar({ title, back }: { title: string; back?: string }) {
  const goBack = (e: React.MouseEvent) => { e.preventDefault(); if (back) { history.length > 1 ? history.back() : navigate(back); } };
  return (
    <div className={`page-bar ${back ? 'has-back' : ''}`} data-page-bar data-fold-skip="">
      <div className="page-bar-back" aria-hidden="true" />
      <div className="page-bar-row gutter mx-auto max-w-5xl">
        {back && <a href={`#${back}`} onClick={goBack} className="press page-bar-btn" aria-label="Back"><Icon name="chevron-left" size={20} weight="bold" /></a>}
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
  /** The finger is on the bar (true), or has left it (false): Today's lamp answers. */
  onPress?: (down: boolean) => void;
}

/** What the slot holds for this plan: 'bar', 'done', or 'none' (so a page can pad for it). */
export function useStartSlot(plan: DayPlan, date: string, resume = true): 'bar' | 'done' | 'none' {
  const active = useStore((s) => s.active);
  const done = useFinished(plan, date);
  if (plan.kind === 'rest' && !plan.cardio.length) return 'none';
  if (done) return 'done';
  return active && !resume ? 'none' : 'bar';
}

// flexible weeks: a session counts as done if you did it on any day of this program week
function useFinished(plan: DayPlan, date: string) {
  const week = weekDates(date);
  return useStore((s) => s.sessions.find((x) => week.includes(x.date) && x.dayKey === plan.key && (x.exercises.some((e) => e.sets.some((y) => y.done)) || x.cardioDone.length)));
}

/** Start (or resume) the day's session; strength and conditioning days both run in workout mode. */
export function StartBar({ plan, date, early = false, resume = true, onPress }: StartBarProps) {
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

  // the session starts inside the cut (router `before`): the page is captured as it was when tapped, and nothing flashes
  const begin = () => {
    onPress?.(true);
    if (!active) { sound('session-start'); haptic('medium'); ambient.pulse('surge'); }
    navigate('/workout', active ? undefined : { before: () => startSession(plan.key, date) });
  };
  const label = active ? 'Resume session' : early ? 'Run day one early' : plan.kind === 'rest' ? 'Start the walk' : 'Start workout';
  // the one lit action: amber, ink type, 64 high under the thumb, and nothing in it but its label
  return (
    <div className="td-dock" data-start-dock="" data-fold-skip="">
      <div className="gutter mx-auto max-w-5xl">
        <Button variant="primary" size="lg" breathe onClick={begin} {...sharedFrom('start', '/workout')}
          onPointerDown={() => onPress?.(true)} onPointerUp={() => onPress?.(false)} onPointerCancel={() => onPress?.(false)} onPointerLeave={() => onPress?.(false)}>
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
 * the pinned bar, the page scrolls up on the same clock, as far as the header allows. Caught mid-flight, it turns
 * round from where it is. Reduced motion: it is simply there, or gone.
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
    const r: FoldRun = { anims, scroll: open ? reveal(el, box.bottom, duration) : null, finish: () => { for (const a of anims) { try { a.finish(); } catch { /* cancelled */ } } end(); } };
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
  const dock = document.querySelector('[data-start-dock]');
  const floor = dock ? dock.getBoundingClientRect().top + 24 : window.innerHeight - 84;
  const head = fold.previousElementSibling?.getBoundingClientRect();
  if (!head) return null;
  const need = bottom - floor;
  const room = head.top - 68;
  const dy = Math.round(Math.min(need, room));
  if (dy < 8) return null;
  const y0 = window.scrollY;
  const a = animate(0, 1, { duration: duration / 1000, ease: [...ease.weight] as [number, number, number, number], onUpdate: (p) => window.scrollTo(0, y0 + dy * p), onComplete: () => off() });
  // the finger always wins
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

/** The session as a row of the plate: its split in one line, and the exercises when opened. A day that is only a walk states it. */
export function ExercisesRow({ plan, defaultOpen = false }: { plan: DayPlan; defaultOpen?: boolean }) {
  const blocks = blocksFor(plan);
  const est = estimateDay(plan);
  if (!plan.slots.length && !plan.cardio.length) return null;
  if (!plan.slots.length) {
    const c = plan.cardio[0];
    return <PlateRow title={c.name} line={c.details[0]} trailing={<span className="t-data text-concrete">{c.range ? `${c.range[0]}–${c.range[1]}` : c.minutes} min</span>} />;
  }
  const supersets = plan.slots.some((s) => s.superset);
  return (
    <PlateRow title="Exercises" defaultOpen={defaultOpen}
      line={est.cardioMin ? `${est.liftMin} min lifting, then ${est.cardioMin} min walking` : `${est.liftMin} min lifting`}>
      <ol className="dp-list">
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
            const more = [ex.perSide ? 'each side' : '', t.down !== 3 ? `${t.down} s down` : '', t.bottom ? `${t.bottom} s pause` : '', s.dropSetOnLast ? 'drop set' : '', rec.stage !== 'load' ? STAGE_LABEL[rec.stage] : ''].filter(Boolean);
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
                      <span>{rec.sets} {rec.sets === 1 ? 'set' : 'sets'}</span>
                      <span>{ex.load === 'bodyweight' ? 'Bodyweight' : `${rec.weight} lb`} × {repStr(s.reps)}</span>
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
      {supersets && <p className="dp-legend t-body-2">A1 and A2 are a superset: one set of each, back to back, then rest.</p>}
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

/** What else the day holds, each said once: the sauna, and what a recovery day is for. */
export function DayNotes({ plan, className = '' }: { plan: DayPlan; className?: string }) {
  if (!plan.sauna && plan.kind !== 'rest') return null;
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
      {plan.kind === 'rest' && (
        <div className="td-note">
          <Icon name="moon" size={20} />
          <div>
            <p className="font-semibold">Recovery day</p>
            <p className="t-body-2 mt-0.5 text-concrete">No lifting. Eat the protein and sleep 7 to 9 hours: this is when the week's work turns into muscle.</p>
          </div>
        </div>
      )}
    </div>
  );
}
/** The older name. */
export const DayExtras = DayNotes;
