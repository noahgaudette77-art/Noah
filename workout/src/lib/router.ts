// The hash router. One path, one history entry per move, and every change of page goes through the cut
// (src/motion/route.tsx): navigate(), the browser's back and forward buttons, a typed URL.
import { useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { type Cut, type CutKind, runCut } from '../motion/route';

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
  window.scrollTo(0, openAt);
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
export function setStager(f: ((to: string) => Promise<void>) | null) { stager = f; }
/** the longest a cut waits for its page to be prepared before it mounts the page itself, the old way */
const STAGE_MS = 700;
let move = 0;

function go(from: string, cut: Cut, shared?: string) {
  const to = target, id = ++move;
  // a newer move may have replaced this one while it waited: that move runs its own cut
  const mine = () => id === move && target === to && path !== to;
  const start = () => runCut(cut, commit, { from, to: target, shared, bar: !FOCUS(from) && !FOCUS(target), y: openAt });
  const once = (f: () => void) => { let done = false; return () => { if (!done) { done = true; f(); } }; };
  const prepare = once(() => {
    if (!mine()) return;
    // a move that changes state first (starting a session) cannot be drawn before that state exists
    if (!stager || prepares.length || document.hidden) { start(); return; }
    const run = once(() => { if (mine()) start(); });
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
  if (opts.before) prepares.push(opts.before);
  const from = target;
  scrolls.set(idx, window.scrollY);
  target = to;
  heading.forEach((f) => f());
  openAt = 0;
  location.hash = to;
  idx += 1;
  stamp();
  scrolls.delete(idx);
  const auto = cutFor(from, to);
  const kind = opts.kind ?? auto.kind;
  go(from, { kind, dir: kind === auto.kind ? auto.dir : kind === 'pop' ? -1 : 1, blade: opts.blade ?? (kind === 'session' || kind === 'summary') }, opts.shared);
}

// the back and forward buttons, a swipe, a typed address: the URL has already changed
function onUrl(e: Event) {
  const to = read();
  if (to === target) { if (stateIdx() === null) stamp(); return; }
  const from = target;
  scrolls.set(idx, window.scrollY);
  const at = stateIdx();
  const back = at !== null && at < idx;
  if (at !== null) idx = at; else { idx += 1; stamp(); }
  target = to;
  heading.forEach((f) => f());
  openAt = at !== null ? scrolls.get(idx) ?? 0 : 0;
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
