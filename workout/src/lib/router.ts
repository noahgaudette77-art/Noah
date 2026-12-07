// The hash router. One path, one history entry per move, and every change of page goes through the cut
// (src/motion/route.tsx): navigate(), the browser's back and forward buttons, a typed URL.
import { useCallback, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { type Cut, type CutKind, nextTask, runCut, useOnStage } from '../motion/route';
import { AXIS_SLOP } from '../motion/physics';

const web = typeof window !== 'undefined';
const read = () => (web ? (location.hash.replace(/^#/, '') || '/').split('?')[0] : '/');

/** The tabs are peers, in this order. Moving right cuts left to right; moving left cuts right to left. */
const TABS = ['/', '/week', '/body', '/history', '/settings'];
const FOCUS = (p: string) => p === '/workout' || p.startsWith('/summary');

/**
 * What kind of move this is. Opening a day or an exercise is a push and coming back is a pop; the session and
 * the summary are the two decisive moves and carry the blade. `back` is a step back through history.
 */
export function cutFor(from: string, to: string, back = false): Cut {
  const a = TABS.indexOf(from), b = TABS.indexOf(to);
  if (a >= 0 && b >= 0) return { kind: 'tab', dir: b > a ? 1 : -1, blade: false };
  if (!back && to === '/workout') return { kind: 'session', dir: 1, blade: true };
  if (!back && to.startsWith('/summary/')) return { kind: 'summary', dir: 1, blade: true };
  if (back || b >= 0) return { kind: 'pop', dir: -1, blade: false };
  return { kind: 'push', dir: 1, blade: false };
}

// ---- the path: what is on screen, and where we are headed (they differ only while a cut is being captured) ----
let path = read();
let target = path;
let openAt = 0;
const subs = new Set<() => void>();
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
// state changes that belong to a move (starting a session): they wait here until the page swaps
const prepares: (() => void)[] = [];
/**
 * Swap the page, now, and put the scroll where the new page opens. Always lands on the latest target. Runs inside
 * the cut's update callback: the old page has been captured by then, so nothing it does can show on that page.
 */
function commit() {
  for (const f of prepares.splice(0)) f();
  if (path !== target) {
    path = target;
    flushSync(() => subs.forEach((f) => f()));
  }
  restoring?.();
  window.scrollTo(0, openAt);
  if (openAt > 0) restore(openAt);
}

// ---- a page returned to opens where it was left. The page has already got back what it had open (useEntryState),
// but parts of it are drawn a frame or more after the swap (useAfterCut), so the document may still be too short for
// the saved offset. Until it has grown to take it (a second at most, and never once the finger has moved the page),
// every change of the document's height puts the scroll back on the saved offset, after layout and before paint
// (a ResizeObserver), so the cut's new picture never shows a jump. The browser's own scroll anchoring is off meanwhile:
// it would move the page as those parts arrive above the fold. ----
let restoring: (() => void) | null = null;
function restore(y: number) {
  restoring?.();
  if (typeof ResizeObserver === 'undefined') return;
  const root = document.documentElement;
  const put = () => { if (Math.abs(window.scrollY - y) > 0.5) window.scrollTo(0, y); };
  const ro = new ResizeObserver(put);
  ro.observe(document.body);
  root.style.overflowAnchor = 'none';
  const inputs = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
  const end = () => {
    if (restoring !== end) return;
    restoring = null;
    ro.disconnect();
    clearTimeout(t);
    for (const k of inputs) window.removeEventListener(k, end, true);
    root.style.removeProperty('overflow-anchor');
    if (!root.getAttribute('style')) root.removeAttribute('style');
  };
  for (const k of inputs) window.addEventListener(k, end, { capture: true, passive: true });
  const t = window.setTimeout(end, 1000);
  restoring = end;
}

export function useRoute() {
  return useSyncExternalStore(subscribe, () => path);
}
// where the last tap is headed. It changes the moment you tap, before the page does, so chrome can confirm in
// place (the tab lights under the finger) while the page is still being prepared for its cut.
const heading = new Set<() => void>();
const subscribeTarget = (f: () => void) => { heading.add(f); return () => { heading.delete(f); }; };
export function useTarget() {
  return useSyncExternalStore(subscribeTarget, () => target);
}

// ---- history: each entry carries its index, so a step back is known as one, and remembers its scroll ----
const stateIdx = () => { const s = web ? (history.state as { idx?: unknown } | null) : null; return s && typeof s.idx === 'number' ? s.idx : null; };
const stamp = () => { try { history.replaceState({ ...(history.state as object | null), idx }, ''); } catch { /* a sandboxed frame */ } };
let idx = stateIdx() ?? 0;
const scrolls = new Map<number, number>();
if (web && stateIdx() === null) stamp();

// ---- what a page had open, per history entry (useEntryState). Held here by the entry's index and written into
// the entry's own history.state too, so a reload (which keeps history.state) keeps it. ----
type Kept = Record<string, unknown>;
const kept = new Map<number, Kept>();
const fromHistory = (): { entry?: Kept; y?: number } => (web && history.state && typeof history.state === 'object' ? history.state as { entry?: Kept; y?: number } : {});
if (web) { const e = fromHistory().entry; if (e && typeof e === 'object') kept.set(idx, { ...e }); }
/** write the current entry's kept state and scroll into history.state */
function keep(extra: { y?: number } = {}) {
  try { history.replaceState({ ...(history.state as object | null), idx, entry: kept.get(idx) ?? {}, ...extra }, ''); } catch { /* a sandboxed frame */ }
}
/** a new entry replaces whatever stood at its index and after it (forward history is gone) */
function forget(from: number) {
  for (const k of [...kept.keys()]) if (k >= from) kept.delete(k);
  for (const k of [...scrolls.keys()]) if (k >= from) scrolls.delete(k);
}

/**
 * State that belongs to the history entry a page is on: a row it had open, a section expanded. Back (or forward)
 * to that entry brings it back as it was, before the page's first paint, so the scroll can be put back on it too;
 * a fresh visit (a tap) starts from `initial`. Kept per entry, never in the app's stored data.
 *   const [open, setOpen] = useEntryState('history:open', null as string | null);
 * A page belongs to the entry it is on stage for. A page prepared before its move (a finger on a tab) and a tab kept
 * mounted between visits each take their entry when they come on stage: its state, or `initial` for a fresh visit.
 */
export function useEntryState<T>(key: string, initial: T): [T, (next: T | ((was: T) => T)) => void] {
  const on = useOnStage();
  const at = useRef(idx);
  const read = (i: number): T => { const k = kept.get(i); return k && key in k ? (k[key] as T) : initial; };
  const [value, setValue] = useState<T>(() => read(idx));
  const now = useRef(value);
  now.current = value;
  // on stage for another entry than the one it was set up for: that entry's state, before the page is drawn
  useLayoutEffect(() => {
    if (!on || at.current === idx) return;
    at.current = idx;
    const v = read(idx);
    now.current = v;
    setValue(v);
  }, [on]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = useCallback((next: T | ((was: T) => T)) => {
    const v = typeof next === 'function' ? (next as (was: T) => T)(now.current) : next;
    now.current = v;
    kept.set(at.current, { ...kept.get(at.current), [key]: v });
    if (at.current === idx) keep();
    setValue(v);
  }, [key]);
  return [value, set];
}
// the page restores its own scroll, inside the cut, so the old page is never captured after a jump
if (web) { try { history.scrollRestoration = 'manual'; } catch { /* not supported */ } }

export type NavOptions = {
  /** override the kind of cut ('none' swaps the page with no motion) */
  kind?: CutKind;
  /** carry the 2 px blade line on the edge */
  blade?: boolean;
  /** carry one shared slot only ('title', 'start', 'media'), or 'none' */
  shared?: string;
  /**
   * A state change that belongs to this move (start the session, then open it). It runs once, inside the cut, just
   * before the page swaps: the page you leave is captured as it was when you tapped, and the page you reach
   * already has the new state.
   */
  before?: () => void;
};

// A page whose code has not arrived yet (App.tsx splits every page but Today into its own chunk) can ask the cut to
// wait for it. The tab has already lit under the finger; the page follows as soon as it can be drawn whole.
let ready: (to: string) => Promise<unknown> | null = () => null;
export function setReady(f: (to: string) => Promise<unknown> | null) { ready = f; }
/** the longest a cut waits for a page's code before it goes anyway (the page then shows its skeleton) */
const READY_MS = 400;

// The next page is prepared before its cut: App mounts it off screen in a transition (rendered in slices, laid out
// unseen) and resolves when it stands. The cut's own update then only swaps two elements, so the edge never waits
// on a page being built under it.
let stager: ((to: string) => Promise<void>) | null = null;
/** drops a page prepared for a move that never came */
let unstager: (() => void) | null = null;
export function setStager(f: ((to: string) => Promise<void>) | null, drop: (() => void) | null = null) { stager = f; unstager = drop; }
/** the longest a cut waits for its page to be prepared before it mounts the page itself, the old way */
const STAGE_MS = 700;
let move = 0;

// ---- a move prepared before it is asked for. A finger down on a tab (pointerdown) mounts the page it leads to, off
// screen, while the finger is still on the glass (about 80 to 120 ms); the click then finds the page standing and
// the cut starts at once. A press that is not followed by its move (the finger slid off, or scrolled) lapses. ----
let early: { to: string; timer: number } | null = null;
/** the longest a page prepared on pointerdown waits for its click */
const EARLY_MS = 1200;
// ---- a move that has been asked for and has not started its cut yet (its page is still being prepared). A finger
// that comes down on another page meanwhile is changing its mind: the waiting move holds until that finger's click
// (which replaces it: one cut, from the page on screen to the latest target) or until the press lapses (and the move
// goes on as asked). So the screen never cuts to a page the tab bar has already stopped naming. ----
let waiting: { to: string; go: () => void } | null = null;
/** the page a finger is down on while a move waits: the move holds for it (never longer than a press may wait for its
 *  click, EARLY_MS) */
let holdFor: string | null = null;
let holdTimer = 0;
function holdOn(to: string) { holdFor = to; clearTimeout(holdTimer); holdTimer = window.setTimeout(release, EARLY_MS); }
function release() {
  clearTimeout(holdTimer);
  if (holdFor === null) return;
  holdFor = null;
  const w = waiting;
  // the press came to nothing: the waiting move goes on, its page asked for again (the press may have taken its place)
  if (w && target === w.to) { if (stager) stager(w.to).then(w.go, w.go); else w.go(); window.setTimeout(w.go, STAGE_MS); }
}
/** after the frame that shows the press: the page is built behind a press that has already been seen */
function afterPress(f: () => void) {
  if (typeof requestAnimationFrame === 'undefined' || typeof MessageChannel === 'undefined') { f(); return; }
  requestAnimationFrame(() => { const ch = new MessageChannel(); ch.port1.onmessage = () => { ch.port1.close(); f(); }; ch.port2.postMessage(null); });
}
/**
 * Prepare the page at `to` for a move that has not been asked for yet: call it on pointerdown on a link to it (the
 * tab bar does). Safe to call for any path and any number of times; does nothing for the page on screen. The page is
 * built once the press has been drawn, so the finger sees its press first.
 */
export function prepareMove(to: string) {
  if (!web) return;
  // a move still waiting for its page, and a finger on another page: the move holds until this press ends one way or
  // the other (its click, or a lapse)
  if (waiting && to !== waiting.to && waiting.to === target) holdOn(to);
  if (!stager || to === target || to === path || prepares.length || document.hidden) return;
  if (early?.to === to) return;
  if (early) clearTimeout(early.timer);
  const timer = window.setTimeout(() => {
    if (early?.timer !== timer) return;
    early = null;
    // no move came: the page prepared for it goes again
    if (target !== to) unstager?.();
    release();
  }, EARLY_MS);
  early = { to, timer };
  const start = () => { if (early?.timer === timer && target !== to) void stager?.(to).catch(() => { /* reported by React */ }); };
  // a page whose code is still on its way is prepared once it is in (the chunk is fetched either way)
  const wait = ready(to);
  if (wait) wait.then(start, () => { /* the move, if it comes, asks again */ }); else afterPress(start);
}

// A finger down on a link in the page on screen (a day in the week, an exercise) prepares the page it leads to, as a
// finger on a tab does (Shell.tsx). A finger that travels is scrolling the page, not opening one: the page prepared
// for it goes again at once.
if (web) {
  let down: { x: number; y: number; to: string } | null = null;
  window.addEventListener('pointerdown', (e) => {
    down = null;
    if (e.button > 0 || !(e.target instanceof Element)) return;
    const a = e.target.closest<HTMLAnchorElement>('[data-route-stage] a[href^="#/"]');
    const to = a?.getAttribute('href')?.slice(1).split('?')[0];
    if (!to || to === path || to === target) return;
    down = { x: e.clientX, y: e.clientY, to };
    prepareMove(to);
  }, { capture: true, passive: true });
  const drop = () => {
    const d = down;
    down = null;
    if (d && early?.to === d.to) { clearTimeout(early.timer); early = null; if (target !== d.to) unstager?.(); }
    if (d) release();
  };
  window.addEventListener('pointermove', (e) => { if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > AXIS_SLOP) drop(); }, { capture: true, passive: true });
  // the browser took the touch for a scroll
  window.addEventListener('pointercancel', drop, { capture: true, passive: true });
}

function go(from: string, cut: Cut, shared?: string) {
  const to = target, id = ++move;
  // back to the page on screen before the waiting move had started its cut: nothing moves, and the page prepared for
  // that move goes
  if (to === path) {
    waiting = null; holdFor = null; clearTimeout(holdTimer); unstager?.();
    // a state change asked for with the move still belongs to it
    for (const f of prepares.splice(0)) f();
    return;
  }
  // a newer move may have replaced this one while it waited: that move runs its own cut
  const mine = () => id === move && target === to && path !== to;
  const start = () => runCut(cut, commit, { from, to: target, shared, bar: !FOCUS(from) && !FOCUS(target), y: openAt });
  const once = (f: () => void) => { let done = false; return () => { if (!done) { done = true; f(); } }; };
  // the cut, once: unless a finger is down on another page meanwhile (it holds until that press ends: release)
  let started = false;
  const run = () => {
    if (started || !mine()) return;
    if (holdFor !== null) return;
    started = true;
    if (waiting?.go === run) waiting = null;
    start();
  };
  waiting = { to, go: run };
  holdFor = null; clearTimeout(holdTimer);
  const prepare = once(() => {
    if (!mine()) return;
    // a move that changes state first (starting a session) cannot be drawn before that state exists: its page is built
    // inside the cut. The cut starts in a task of its own, so the tap's task holds the press and the move and nothing more
    if (!stager || prepares.length || document.hidden) { nextTask(run); return; }
    stager(to).then(run, run);
    setTimeout(run, STAGE_MS);
  });
  const wait = ready(to);
  if (!wait) { prepare(); return; }
  wait.then(prepare, prepare);
  setTimeout(prepare, READY_MS);
}

export function navigate(to: string, opts: NavOptions = {}) {
  if (target === to && read() === to) { opts.before?.(); return; }
  if (early) { clearTimeout(early.timer); early = null; }
  if (opts.before) prepares.push(opts.before);
  // the cut runs from the page on screen: a move that had not started its cut yet is replaced, not followed
  const from = path;
  scrolls.set(idx, window.scrollY);
  // the entry being left keeps its scroll in history.state as well, for Back after a reload
  keep({ y: window.scrollY });
  target = to;
  heading.forEach((f) => f());
  openAt = 0;
  location.hash = to;
  idx += 1;
  forget(idx);
  stamp();
  const auto = cutFor(from, to);
  const kind = opts.kind ?? auto.kind;
  go(from, { kind, dir: kind === auto.kind ? auto.dir : kind === 'pop' ? -1 : 1, blade: opts.blade ?? (kind === 'session' || kind === 'summary') }, opts.shared);
}

// the back and forward buttons, a swipe, a typed address: the URL has already changed
function onUrl(e: Event) {
  const to = read();
  if (to === target) { if (stateIdx() === null) stamp(); return; }
  if (early) { clearTimeout(early.timer); early = null; }
  const from = path;
  scrolls.set(idx, window.scrollY);
  const at = stateIdx();
  const back = at !== null && at < idx;
  if (at !== null) idx = at; else { idx += 1; forget(idx); stamp(); }
  // an entry this tab has not kept in memory (after a reload) brings its own from history.state
  const h = fromHistory();
  if (at !== null && !kept.has(idx) && h.entry && typeof h.entry === 'object') kept.set(idx, { ...h.entry });
  target = to;
  heading.forEach((f) => f());
  openAt = at !== null ? scrolls.get(idx) ?? (typeof h.y === 'number' ? h.y : 0) : 0;
  const cut = cutFor(from, to, back);
  // a swipe the browser already animated: do not animate it twice
  const shown = 'hasUAVisualTransition' in e && (e as PopStateEvent).hasUAVisualTransition;
  go(from, shown ? { ...cut, kind: 'none' } : cut);
}
if (web) {
  window.addEventListener('popstate', onUrl);
  window.addEventListener('hashchange', onUrl);
}

export function match(path: string, pattern: string): Record<string, string> | null {
  const a = path.split('/').filter(Boolean);
  const b = pattern.split('/').filter(Boolean);
  if (a.length !== b.length) return null;
  const out: Record<string, string> = {};
  for (let i = 0; i < b.length; i++) {
    if (b[i].startsWith(':')) out[b[i].slice(1)] = decodeURIComponent(a[i]);
    else if (a[i] !== b[i]) return null;
  }
  return out;
}
