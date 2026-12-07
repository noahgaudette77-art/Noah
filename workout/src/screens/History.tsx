// HISTORY (DESIGN.md section 8: a timeline by week that reveals as it scrolls. Taste board rows 11, 14 and 24).
//
//   the ledger     all time, as rows: a 13 px label on the left, its figure in Bodoni on the right, 44 px apart, no
//                  boxes (taste board row 14). Sessions are lifting sessions; cardio is counted on a row of its own.
//   the timeline   grouped by program week under a quiet head on the names' column (the week, its range, its
//                  count: "4 sessions, 2 cardio"). A 1 px rail with a 6 px hollow node for each session, the
//                  session's glyph, its name in bone (with the seal beside it when a record fell in it, the one
//                  record mark the set chip and the summary carry: taste board row 8), one line of figures in dim
//                  and a chevron on one centre line.
//   the fold       a row opens in place: each lift on the left, its sets on the right in the one form (SetText,
//                  `35 lb × 10`), two to a line in columns that meet at the ×: the load right-aligned before it, the
//                  reps left-aligned after it. The record set in bone with the seal before it, and the way to the
//                  summary.
//   the end        weeks beyond the first eight wait behind "Show earlier"; the rail ends where the log began.
//   nothing yet    the same page with the data missing: no ledger (no row of zeros), this week's head, one hollow
//                  node on the rail with the drawn glyph beside it, one line and one action.
//
// Motion: the ledger's figures are stated with the page, on every visit; one turns only when its value has changed
// (DESIGN.md section 6, as Progress's hero). The rows on screen arrive in a 40 ms stagger the first time History is
// opened directly in a session (decided on stage, never while the page is being prepared off screen for its cut), as
// do the weeks "Show earlier" brings in; arriving by a cut, the cut is the arrival. Rows below the fold are armed by
// the first scroll and arrive as they enter the viewport, once. A ledger opens with translate alone (the rows after it
// give way on the same clock). Revisits replay nothing. The first screen of rows is drawn with the page; the rest
// follow once the cut is under way, behind a block of their height (a page built off screen while the app is idle
// holds its first screen only, until it has first been on stage).
//
// Cost (DESIGN.md section 6: a cut only swaps two pages): the page going on or off the stage renders again (the one
// coming on, inside the cut's update), so the rail and its rows are memoised and that render is the page's frame and
// its four figures alone. What the reveal has to know when the page arrives by a cut (which rows stand on screen) is
// never read from the layout: once the edge has passed and the page is idle, an observer is asked, and it answers
// after the next frame has laid the page out (a read there would style and lay out the whole page in that task, ahead
// of the frame that does it anyway). A page that has left the stage ignores what its observers report while it is
// being taken away. Styles: week-history.css.
import { animate } from 'framer-motion';
import { type CSSProperties, type RefObject, memo, startTransition, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Icon, type IconName } from '../components/Icon';
import { PageHeader } from '../components/Shell';
import { Button, SetText } from '../components/ui';
import { CARDIO, EXERCISES, META, dayForSession } from '../data/program';
import type { DayPlan, SessionLog } from '../data/types';
import { fmtVolume } from '../lib/format';
import { navigate, useEntryState } from '../lib/router';
import { today } from '../lib/today';
import { addDays, diffDays, fmtShort, fmtWeekday } from '../logic/dates';
import { type PR, hasWork, sessionPRs } from '../logic/motivation';
import { volume } from '../logic/progression';
import { programDay } from '../logic/schedule';
import { sessionMinutes } from '../logic/session';
import { useStore } from '../logic/store';
import { Odometer, firstReveal } from '../motion/Odometer';
import { afterCut, cutting, useAfterCut, useOnStage } from '../motion/route';
import { beat, cssEase, ease, ms, reducedMotion } from '../motion/tokens';
import './week-history.css';

/** weeks shown before "Show earlier", and how many each tap adds */
const WEEKS = 8;
/** the heights the deferred rows will take, for the block that holds their place (week-history.css) */
const ROW_H = 72, HEAD_H = 76, END_H = 56;
/** rows drawn with the page: as many as the window can show and one more, worked out from its height, never from the
 *  layout (the first row stands at least 288 px down, under the ledger), and never fewer than eight. The rest follow
 *  once the cut is under way, BATCH a frame, so no single frame builds the whole list. */
const FIRST = 8;
const BATCH = 12;
const firstScreen = () => Math.max(FIRST, Math.ceil(((typeof window === 'undefined' ? 0 : window.innerHeight) - 288) / ROW_H) + 1);
/** the tab bar and its fade: a row has entered once it clears this much of the bottom edge */
const BAR = 72;

interface Entry { plan: DayPlan; sets: number; vol: number; mins: number; prs: PR[] }
interface Group { idx: number; from: string; to: string; sessions: SessionLog[] }

/** a lifting session: iron was logged (the definition Summary and the weekly report count by) */
const lifted = (s: SessionLog) => s.exercises.some((e) => e.sets.some((x) => x.done));
/** a week's count: its lifting sessions, then its cardio when there is any ("4 sessions, 2 cardio") */
function countOf(list: SessionLog[]): string {
  const lifts = list.filter(lifted).length;
  const cardio = list.filter((s) => !lifted(s) && hasWork(s)).length;
  return [lifts ? `${lifts} ${lifts === 1 ? 'session' : 'sessions'}` : '', cardio ? `${cardio} cardio` : ''].filter(Boolean).join(', ') || 'Nothing logged';
}
/** how many figures SetText prints for a value (it keeps two decimals at most: 37.5, 22.25) */
const figures = (v: number) => String(+v.toFixed(2)).length;
/** A lift's name, never broken at a hyphen: "One-Arm Row" may break before "Row", never after "One-". */
const unbroken = (name: string) => name.split(/(\S*-\S*)/).map((part, i) => (i % 2 ? <span key={i} className="hx-word">{part}</span> : part));
/** a cardio block's name in sentence case: "Incline walk", "Bike intervals" */
const cardioName = (c: string) => { const n = CARDIO[c]?.name ?? (c === 'inclineWalk' ? 'Incline walk' : 'Cardio'); return n.charAt(0) + n.slice(1).toLowerCase(); };
const glyphFor = (s: SessionLog, e: Entry): IconName =>
  e.sets ? (e.plan.art === 'lower' ? 'cat-legs' : 'cat-chest') : s.cardioDone.some((c) => CARDIO[c]?.demo === 'bike') ? 'bike' : e.plan.art === 'cardio' ? 'cat-cardio' : 'walk';
/** a session's figures, worked out by its own row (so a long list is built in slices) */
const entryOf = (sessions: SessionLog[], s: SessionLog): Entry => ({
  plan: dayForSession(s),
  sets: s.exercises.reduce((a, e) => a + e.sets.filter((x) => x.done).length, 0),
  vol: s.exercises.reduce((a, e) => a + volume(e), 0),
  mins: s.finishedAt ? sessionMinutes(s) ?? 0 : 0,
  prs: sessionPRs(sessions, s),
});

/** rows that have been shown this session: a revisit replays nothing */
const seen = new Set<string>();

type Idle = Window & { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
/** `f` once the page has nothing else to do (or in 300 ms where the browser cannot say); returns a cancel */
function whenIdle(f: () => void): () => void {
  const w = window as Idle;
  if (w.requestIdleCallback && w.cancelIdleCallback) { const id = w.requestIdleCallback(f, { timeout: 1000 }); return () => w.cancelIdleCallback!(id); }
  const t = window.setTimeout(f, 300);
  return () => clearTimeout(t);
}
/** The page `el` is on is the one on screen: not one kept off screen, nor one being prepared for its cut. */
const staged = (el: Element) => !el.closest('[data-route-kept], [data-route-ahead]');

/**
 * The timeline's arrival, decided on stage: a page prepared off screen for its cut waits, so nothing is spent unseen.
 * Opened directly, the rows on screen arrive in a 40 ms stagger the first time History is shown in a session, as do
 * the weeks "Show earlier" brings in (the function this returns, called before the tap's update); that is decided
 * before the first paint.
 * Anything else only notes which rows are on screen, which changes nothing on it (arriving by a cut, the cut is the
 * arrival): once any cut has passed and the page is idle, an observer is asked which rows clear the tab bar, and it
 * answers after the next frame, so nothing is styled or laid out for the question. What is below the fold stays as it
 * is until the page first moves, so a capture of the whole page still shows every row; the first scroll arms those
 * rows (out of sight) and each arrives as it clears the tab bar, once. The scroll reads where each row stands itself,
 * so it takes over from a note still waiting for its answer. The two passes that read (the stagger, the scroll) read
 * every row's place before they mark any, so each costs one layout, not one a row. Still under reduced motion.
 */
function useTimelineReveal(root: RefObject<HTMLElement>, key: unknown) {
  const on = useOnStage();
  const first = useRef<boolean | null>(null);
  const earlier = useRef(false);
  useLayoutEffect(() => {
    const el = root.current;
    if (!on || !el) return;
    const all = () => [...el.querySelectorAll<HTMLElement>('[data-reveal]')];
    const show = (x: HTMLElement) => { seen.add(x.dataset.reveal!); x.removeAttribute('data-wait'); };
    const land = (x: HTMLElement, i: number) => { show(x); x.style.setProperty('--i', String(Math.min(i, 6))); x.setAttribute('data-in', ''); };
    if (reducedMotion() || typeof IntersectionObserver === 'undefined') { all().forEach(show); return; }
    if (first.current == null) first.current = firstReveal('history:timeline');
    const stagger = (first.current && !cutting()) || earlier.current;
    first.current = false;
    earlier.current = false;
    let io: IntersectionObserver | null = null;
    let note: IntersectionObserver | null = null;
    let idle: (() => void) | null = null;
    let off = () => {};
    // the rows on screen that have not been shown yet, landing in a stagger: every place read first, then the rows
    // marked (a row already scrolled past is simply there; only what is on screen arrives). Decided before the first
    // paint, so it reads.
    const settle = () => {
      const fold = window.innerHeight - BAR;
      const rows = all().filter((x) => !seen.has(x.dataset.reveal!));
      const boxes = rows.map((x) => x.getBoundingClientRect());
      let n = 0;
      rows.forEach((x, i) => {
        if (boxes[i].top >= fold) return;
        if (boxes[i].bottom > 0) land(x, n++); else show(x);
      });
    };
    // the rows standing on screen, noted as shown without reading the layout: the observer's first report lists every
    // row it watches, once the next frame has laid the page out
    const notice = () => {
      const rows = all().filter((x) => !seen.has(x.dataset.reveal!));
      if (!rows.length) return;
      const o = new IntersectionObserver((entries) => {
        o.disconnect();
        if (note === o) note = null;
        // a page being taken away reports nothing that counts
        if (!staged(el)) return;
        for (const e of entries) {
          const x = e.target as HTMLElement;
          if (e.isIntersecting && !x.hasAttribute('data-wait')) show(x);
        }
      }, { rootMargin: `0px 0px -${BAR}px 0px` });
      for (const x of rows) o.observe(x);
      note = o;
    };
    const arm = () => {
      // a scroll on another page while this one is being taken away arms nothing here
      if (!staged(el)) return;
      // the scroll reads where every row stands itself: a note not yet answered is not needed
      off(); idle?.(); note?.disconnect();
      idle = null; note = null;
      io = new IntersectionObserver((entries) => {
        // a page leaving the stage reports every row it watches as gone: that is not a reveal
        if (!staged(el)) return;
        let k = 0;
        for (const e of [...entries].sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)) {
          const x = e.target as HTMLElement;
          // passed in one jump (a flick to the end): it has been scrolled over, so it is simply there
          const passed = !e.isIntersecting && e.boundingClientRect.bottom <= 0;
          if (!e.isIntersecting && !passed) continue;
          io?.unobserve(x);
          if (passed) show(x); else land(x, k++);
        }
      }, { rootMargin: `0px 0px -${BAR}px 0px` });
      const fold = window.innerHeight - BAR;
      const rows = all();
      const tops = rows.map((x) => (seen.has(x.dataset.reveal!) ? 0 : x.getBoundingClientRect().top));
      rows.forEach((x, i) => {
        if (seen.has(x.dataset.reveal!)) { x.removeAttribute('data-wait'); return; }
        if (tops[i] >= fold) { x.setAttribute('data-wait', ''); io!.observe(x); } else show(x);
      });
    };
    window.addEventListener('scroll', arm, { passive: true, once: true });
    if (stagger) settle();
    else off = afterCut(() => { idle = whenIdle(() => { idle = null; notice(); }); });
    return () => { off(); idle?.(); window.removeEventListener('scroll', arm); io?.disconnect(); note?.disconnect(); };
  }, [key, on]); // eslint-disable-line react-hooks/exhaustive-deps
  /** the next pass lands what it finds on screen (the weeks "Show earlier" brings in) */
  return useCallback(() => { earlier.current = true; }, []);
}

/**
 * One ledger open at a time, moved with translate alone. A tap records where every row stands, the layout changes
 * at once, and each row then travels from where it stood to where it now belongs (`settle` to open, `base` to
 * close, the weight curve). The opening ledger slides out from behind its row and the closing one slides back
 * behind its own, on the same clock, so the two edges never part. Caught mid-flight, everything turns round from
 * where it is. If the ledger would end under the tab bar, the page moves up on the same clock. Reduced motion:
 * it is simply there, or gone.
 */
function useLedgerFold(root: RefObject<HTMLElement>) {
  // kept with the history entry: Back from a summary finds its row still open (src/lib/router.ts)
  const [open, setOpen] = useEntryState<string | null>('history:open', null);
  const [closing, setClosing] = useState<string | null>(null);
  const stood = useRef<Map<Element, number> | null>(null);
  const run = useRef<{ anims: Animation[]; scroll: { stop: () => void } | null } | null>(null);
  const now = useRef(open);
  now.current = open;
  const stop = () => {
    const r = run.current;
    run.current = null;
    r?.scroll?.stop();
    for (const a of r?.anims ?? []) a.cancel();
  };
  // one function for the page's life, so a row (memoised) never renders again for a new one
  const toggle = useCallback((id: string) => {
    const el = root.current;
    if (el && !reducedMotion() && typeof el.animate === 'function') {
      const m = new Map<Element, number>();
      el.querySelectorAll('[data-flip]').forEach((x) => m.set(x, x.getBoundingClientRect().top));
      stood.current = m;
    }
    stop();
    const was = now.current;
    now.current = was === id ? null : id;
    setClosing(was);
    setOpen(now.current);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const el = root.current, was = stood.current;
    stood.current = null;
    if (!el || !was) { setClosing(null); return; }
    const timing = { duration: open ? ms.settle : ms.base, easing: cssEase('weight') };
    const opened = el.querySelector<HTMLElement>('.hx-fold[data-state="open"] > .hx-body');
    const closed = el.querySelector<HTMLElement>('.hx-fold[data-state="closing"] > .hx-body');
    // measured as the layout has it, before anything is offset
    const box = opened?.getBoundingClientRect();
    const head = opened?.closest('.hx-item')?.getBoundingClientRect();
    const anims: Animation[] = [];
    el.querySelectorAll<HTMLElement>('[data-flip]').forEach((x) => {
      const from = was.get(x);
      if (from == null) return;
      const d = from - x.getBoundingClientRect().top;
      if (Math.abs(d) > 0.5) anims.push(x.animate([{ translate: `0 ${d.toFixed(1)}px` }, { translate: '0 0' }], timing));
    });
    if (opened && box) anims.push(opened.animate([{ translate: `0 ${(-box.height).toFixed(1)}px` }, { translate: '0 0' }], timing));
    if (closed) {
      const a = closed.animate([{ translate: '0 0' }, { translate: `0 ${(-closed.offsetHeight).toFixed(1)}px` }], { ...timing, fill: 'forwards' });
      a.onfinish = () => setClosing(null);
      anims.push(a);
    } else setClosing(null);
    // bring the opened ledger above the tab bar, never moving its own row past the page bar
    let scroll: { stop: () => void } | null = null;
    if (box && head) {
      const dy = Math.round(Math.min(box.bottom - (window.innerHeight - BAR - 12), head.top - 68));
      if (dy >= 8) {
        const y0 = window.scrollY;
        const events = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
        const off = () => { for (const t of events) window.removeEventListener(t, halt, true); };
        const a = animate(0, 1, { duration: timing.duration / 1000, ease: [...ease.weight] as [number, number, number, number], onUpdate: (p) => window.scrollTo(0, y0 + dy * p), onComplete: off });
        // the finger always wins
        const halt = () => { a.stop(); off(); };
        for (const t of events) window.addEventListener(t, halt, { capture: true, passive: true });
        scroll = { stop: halt };
      }
    }
    run.current = { anims, scroll };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => stop, []); // eslint-disable-line react-hooks/exhaustive-deps
  return { open, closing, toggle };
}

const rangeOf = (start: string, idx: number) => `${fmtShort(addDays(start, idx * 7))} to ${fmtShort(addDays(start, idx * 7 + 6))}`;

export default function History() {
  const sessions = useStore((s) => s.sessions);
  const start = META.startDate;
  const time = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(WEEKS);
  const { open, closing, toggle } = useLedgerFold(time);
  // The first screen of rows comes with the page; the rest once the cut is under way, a batch a frame. A page built off
  // screen while the app is idle holds its first screen only until it has been on stage: the rest would otherwise be
  // styled and laid out, unseen, the first time a move asks for the page (with a year of sessions, eight weeks of rows).
  const on = useOnStage();
  const [been, setBeen] = useState(on);
  useEffect(() => {
    if (!on || been) return;
    return afterCut(() => startTransition(() => setBeen(true)));
  }, [on, been]);
  const past = useAfterCut() && been;
  const [first] = useState(firstScreen);
  const [limit, setLimit] = useState(first);

  // all time, as a ledger: lifting sessions, cardio when there is any, sets and pounds (the whole figure)
  const totals = useMemo(() => {
    const lifts = sessions.filter(lifted).length;
    const cardio = sessions.filter((s) => !lifted(s) && hasWork(s)).length;
    const sets = sessions.reduce((a, s) => a + s.exercises.reduce((b, e) => b + e.sets.filter((x) => x.done).length, 0), 0);
    const vol = Math.round(sessions.reduce((a, s) => a + s.exercises.reduce((b, e) => b + volume(e), 0), 0));
    return [
      { label: 'Sessions', value: lifts, unit: '' },
      ...(cardio ? [{ label: 'Cardio', value: cardio, unit: '' }] : []),
      { label: 'Sets', value: sets, unit: '' },
      { label: 'Volume', value: vol, unit: 'lb' },
    ];
  }, [sessions]);

  // newest first, grouped by program week (a week runs from Day 1's weekday)
  const groups = useMemo(() => {
    const list = [...sessions].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.startedAt - a.startedAt));
    const out: Group[] = [];
    for (const s of list) {
      const idx = Math.floor(diffDays(s.date, start) / 7);
      let g = out[out.length - 1];
      if (!g || g.idx !== idx) { g = { idx, from: addDays(start, idx * 7), to: addDays(start, idx * 7 + 6), sessions: [] }; out.push(g); }
      g.sessions.push(s);
    }
    return out;
  }, [sessions, start]);
  // what is drawn now: the weeks shown and how many rows of each, worked out again only when one of those changes, so
  // the page going on or off the stage (inside the cut's update) renders its frame and nothing of the rail (Weeks)
  const { visible, drawn, total } = useMemo(() => {
    const visible = groups.slice(0, shown);
    let room = past ? limit : first;
    const drawn = visible.map((g) => { const n = Math.max(0, Math.min(g.sessions.length, room)); room -= n; return n; });
    return { visible, drawn, total: visible.reduce((a, g) => a + g.sessions.length, 0) };
  }, [groups, shown, past, limit, first]);
  const hidden = groups.length - visible.length;

  // the height the rows still to come will take
  const laterRows = visible.reduce((a, g, i) => a + g.sessions.length - drawn[i], 0);
  const laterHeads = drawn.filter((n, i) => n === 0 && visible[i].sessions.length > 0).length;
  const later = laterRows * ROW_H + laterHeads * HEAD_H + END_H;
  const complete = past && laterRows === 0;
  useEffect(() => {
    if (!past || limit >= total) return;
    const id = requestAnimationFrame(() => startTransition(() => setLimit((n) => n + BATCH)));
    return () => cancelAnimationFrame(id);
  }, [past, limit, total]);

  const landEarlier = useTimelineReveal(time, `${shown}:${groups.length}:${past}:${Math.min(limit, total)}`);

  // "Show earlier": the weeks it brings in are announced by focus landing on the first of them
  const firstNew = useRef<number | null>(null);
  useEffect(() => {
    const i = firstNew.current;
    if (i == null) return;
    firstNew.current = null;
    time.current?.querySelector<HTMLElement>(`[data-week="${i}"]`)?.focus({ preventScroll: true });
  }, [shown]);

  const earliest = sessions.reduce((d, s) => (s.date < d ? s.date : d), start);
  const empty = sessions.length === 0;
  const nowWeek = Math.max(1, Math.min(META.weeks, programDay(today()).week));

  return (
    <div className="hx-page">
      <PageHeader title="History" />
      <div className="mx-auto max-w-5xl">
        {!empty && (
          <section className="gutter" aria-label="All time">
            <dl className="hx-sum">
              {totals.map((x, i) => (
                <div key={x.label} className="hx-sum-row">
                  <dt className="t-label">{x.label}</dt>
                  <dd>
                    {/* stated with the page; a figure turns only when its value changes (a beat apart, as Progress's) */}
                    <Odometer className="t-display-3" value={x.value} id={`history:${x.label}`} delay={beat(i)} />
                    {x.unit && <span className="t-label">{x.unit}</span>}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        )}

        {empty ? (
          <div className="hx-time" data-empty="">
            {/* the real page with the data missing: this week's head, one hollow node on the rail, one line, one action */}
            <h2 className="hx-week-head t-label">
              <span><b>Week {nowWeek}</b><span>{rangeOf(start, nowWeek - 1)}</span></span>
            </h2>
            <div className="hx-none">
              <span className="hx-node" aria-hidden="true" />
              <Icon name="empty-history" size={24} className="hx-glyph hx-none-glyph" />
              <p className="hx-none-line t-body"><b>No sessions yet.</b> The first one lands here.</p>
              <Button variant="secondary" onClick={() => navigate('/')}>Go to Today</Button>
            </div>
          </div>
        ) : (
          <div className="hx-time" ref={time}>
            <Weeks visible={visible} drawn={drawn} sessions={sessions} open={open} closing={closing} onToggle={toggle} />
            {!complete ? (
              // the rest of the rows hold their place until they are drawn
              <div className="hx-later" style={{ height: later }} aria-hidden="true" />
            ) : hidden > 0 ? (
              <button type="button" className="hx-more press-row" data-flip="" onClick={() => {
                // the first batch of the weeks it brings in comes with the tap, the rest a frame at a time; what of it
                // stands on screen lands in a stagger
                firstNew.current = groups[shown]?.idx ?? null;
                landEarlier();
                setShown(shown + WEEKS); setLimit(total + BATCH);
              }}>
                <span className="hx-node" aria-hidden="true" />
                <span className="hx-more-label">Show earlier</span>
                <span className="t-data-s">{hidden} {hidden === 1 ? 'week' : 'weeks'}</span>
              </button>
            ) : (
              <p className="hx-end" data-flip="">
                <span className="hx-node" aria-hidden="true" />
                <span className="t-data-s">{diffDays(earliest, start) >= 0 ? `Day one, ${fmtShort(start)}` : `First entry, ${fmtShort(earliest)}`}</span>
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * The weeks on the rail, each under its head, with as many of its rows as are drawn. Memoised: the page renders again
 * as it goes on and off the stage (inside the cut that brings it on), and the rail only when the weeks, the rows drawn,
 * the sessions or the open fold change.
 */
const Weeks = memo(function Weeks({ visible, drawn, sessions, open, closing, onToggle }: {
  visible: Group[]; drawn: number[]; sessions: SessionLog[]; open: string | null; closing: string | null; onToggle: (id: string) => void;
}) {
  return (
    <ol>
      {visible.map((g, gi) => drawn[gi] > 0 && (
        <li key={g.idx} className="hx-week">
          <h2 className="hx-week-head t-label" data-flip="" data-reveal={`w${g.idx}`} data-week={g.idx} tabIndex={-1}>
            <span><b>{g.idx >= 0 ? `Week ${g.idx + 1}` : 'Before day one'}</b><span>{fmtShort(g.from)} to {fmtShort(g.to)}</span></span>
            <span className="hx-week-count">{countOf(g.sessions)}</span>
          </h2>
          <ol>
            {g.sessions.slice(0, drawn[gi]).map((s) => (
              <Row key={s.id} s={s} sessions={sessions} open={open === s.id} closing={closing === s.id} onToggle={onToggle} />
            ))}
          </ol>
        </li>
      ))}
    </ol>
  );
});

/**
 * One session on the rail, and its ledger when open. Its figures are worked out here, once per session. Memoised: the
 * page renders again as it goes on and off the stage, and a row only for its own session or its own fold.
 */
const Row = memo(function Row({ s, sessions, open, closing, onToggle }: { s: SessionLog; sessions: SessionLog[]; open: boolean; closing: boolean; onToggle: (id: string) => void }) {
  const e = useMemo(() => entryOf(sessions, s), [sessions, s]);
  const { plan, sets, vol, mins, prs } = e;
  const fold = useId();
  const records = prs.length;
  const done = s.exercises.filter((x) => x.sets.some((y) => y.done));
  const day = `${fmtWeekday(s.date)} ${Number(s.date.slice(8))}`;
  return (
    <li className="hx-item" data-flip="" data-reveal={s.id}>
      <button type="button" className="hx-row press-row" aria-expanded={open} aria-controls={open || closing ? fold : undefined} onClick={() => onToggle(s.id)}
        aria-label={`${plan.title}, ${fmtWeekday(s.date, true)} ${fmtShort(s.date)}${sets ? `, ${sets} ${sets === 1 ? 'set' : 'sets'}, ${fmtVolume(vol)} pounds` : ''}${mins ? `, ${mins} minutes` : ''}${records ? `, ${records} ${records === 1 ? 'record' : 'records'}` : ''}`}>
        <span className="hx-node" aria-hidden="true" />
        <Icon name={glyphFor(s, e)} size={24} className="hx-glyph" />
        <span className="hx-what" aria-hidden="true">
          {/* a record fell: the seal the set chip and the summary carry, beside the name */}
          <span className="hx-name t-heading">{plan.title}{records > 0 && <Icon name="seal" size={16} weight="fill" className="hx-seal" />}</span>
          <span className="hx-data t-data-s">
            <span>{day}</span>
            {sets ? <><span>{sets} {sets === 1 ? 'set' : 'sets'}</span><span>{fmtVolume(vol)} lb</span></> : null}
            {mins ? <span>{mins} min</span> : null}
          </span>
        </span>
        <Icon name="chevron-down" size={16} className="hx-chev" />
      </button>
      {(open || closing) && (
        <div className="hx-fold" id={fold} data-state={open ? 'open' : 'closing'}>
          <div className="hx-body">
            <Ledger s={s} done={done} prs={prs} />
            <Button variant="quiet" size="sm" className="hx-open" onClick={() => navigate(`/summary/${encodeURIComponent(s.id)}`)}>Open summary</Button>
          </div>
        </div>
      )}
    </li>
  );
});

/**
 * A session's ledger: each lift on the left, its sets on the right in the one form (SetText), two to a line in
 * columns that meet at the ×. Every part of a set has one width for the whole session: the load on --w figures of the
 * data face, right-aligned before the ×, and the reps on --r figures, left-aligned after it. A column that holds a
 * record set anywhere in the ledger gives each of its sets the seal's slot. So every set in a column is one width,
 * and the × stands in one line down it. A set with no load is its reps, the figure in the load's place; a drop set
 * follows the others on a line of its own (week-history.css).
 */
function Ledger({ s, done, prs }: { s: SessionLog; done: SessionLog['exercises']; prs: PR[] }) {
  let w = 1, r = 1;
  const slots = new Set<number>();
  for (const x of done) {
    const sets = x.sets.filter((y) => y.done);
    const pr = prs.find((p) => p.exerciseId === x.exerciseId);
    const at = pr ? sets.indexOf(pr.set) : -1;
    if (at >= 0) slots.add(sets[at].drop ? 0 : at % 2);
    for (const y of sets) {
      if (y.weight > 0) { w = Math.max(w, figures(y.weight)); r = Math.max(r, figures(y.reps)); } else w = Math.max(w, figures(y.reps));
    }
  }
  return (
    <ul className="hx-ledger" style={{ '--w': w, '--r': r } as CSSProperties}>
      {done.map((x) => {
        const pr = prs.find((p) => p.exerciseId === x.exerciseId);
        return (
          <li key={x.exerciseId} className="hx-line">
            <span className="hx-line-name">{unbroken(EXERCISES[x.exerciseId]?.short ?? x.exerciseId)}</span>
            <span className="hx-sets t-data">
              {x.sets.filter((y) => y.done).map((y, i) => {
                const best = !!pr && pr.set === y;
                // a drop set stands on a line of its own, in the first column's places
                const slot = slots.has(y.drop ? 0 : i % 2);
                return (
                  <span key={i} className="hx-set" data-best={best ? '' : undefined} data-drop={y.drop ? '' : undefined}
                    data-bw={y.weight > 0 ? undefined : ''} data-slot={slot ? '' : undefined}>
                    {/* the record set carries the seal, as its chip did in the session; its column keeps the slot, and
                        the seal stands against its figure (moved on by the figures the load is short of --w) */}
                    {slot && (
                      <span className="hx-set-seal" style={best ? { '--pad': w - figures(y.weight > 0 ? y.weight : y.reps) } as CSSProperties : undefined}>
                        {best && <Icon name="seal" size={16} weight="fill" className="hx-seal" aria-hidden={false} role="img" aria-label="Record" />}
                      </span>
                    )}
                    <SetText weight={y.weight > 0 ? y.weight : null} reps={y.reps} />
                    {y.drop && <span className="hx-set-drop">drop</span>}
                  </span>
                );
              })}
            </span>
          </li>
        );
      })}
      {s.cardioDone.map((c) => (
        <li key={c} className="hx-line">
          <span className="hx-line-name">{cardioName(c)}</span>
          <span className="t-label">Done</span>
        </li>
      ))}
    </ul>
  );
}
