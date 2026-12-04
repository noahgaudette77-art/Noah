// THE CUT: route transitions (DESIGN.md section 6).
//
// Every route change is a hard diagonal wipe, 12 degrees off vertical. The old page holds still; the new one is
// complete behind the edge. Forward moves cut left to right, back moves right to left. Nothing fades.
//
//   tab            base, a quiet 1 px bone edge; the tab bar is lifted out of the wipe and stays put
//   push / pop     slow, the same edge; the thing you tapped travels to its place on the next page
//   session        cinematic, with the blade: the 2 px --cut line riding the edge
//   summary        slow, with the blade
//
// Where the browser has same-document view transitions (Chrome 111+, Safari 18+), the wipe runs on the snapshots
// (src/motion/route.css). Where it does not, <RouteStage> keeps both pages mounted for the length of the cut and
// framer-motion drives the same clip-path with the same tokens. Reduced motion: the page swaps at once under a
// 90 ms dissolve; no wipe, no blade.
//
// src/lib/router.ts decides the kind and calls runCut(). Screens only tag shared elements:
//   <span {...sharedFrom('title', `/day/${d}`)}>      the thing you tap: it leads to that path
//   <span {...sharedTo('title')}>                     its counterpart on the page it opens
import { AnimatePresence, motion, type Variants } from 'framer-motion';
import type { ReactNode } from 'react';
import { CUT_ANGLE, duration, ease, lastTap, ms, reducedMotion } from './tokens';
import './route.css';

export type CutKind = 'tab' | 'push' | 'pop' | 'session' | 'summary' | 'none';
/** dir 1: the edge sweeps left to right (forward). dir -1: right to left (back). */
export type Cut = { kind: CutKind; dir: 1 | -1; blade: boolean };
/** What can travel across a cut. Each has a group styled in route.css. */
export type SharedSlot = 'title' | 'start' | 'media';
export type CutNav = { from: string; to: string; /** one slot only, or 'none' */ shared?: string; /** the tab bar is on both pages */ bar?: boolean; /** the scroll offset the new page opens at */ y?: number };

/** The view-transition-name a slot travels under. One element in the document may wear it at a time. */
export const sharedName = (slot: SharedSlot) => `shared-${slot}`;
/** Props for the thing you tap: it travels to the `sharedTo(slot)` element of the page at `to`, and back again. */
export const sharedFrom = (slot: SharedSlot, to: string) => ({ 'data-shared-src': `${slot}|${to}` });
/** Props for the element a shared slot lands on. */
export const sharedTo = (slot: SharedSlot) => ({ 'data-shared': slot });

const SLOTS: SharedSlot[] = ['title', 'start', 'media'];
// Where a slot lands when the page has not tagged anything: the Start button becomes the next page's lit
// action (one per screen), or failing that its header.
const LANDING: Partial<Record<SharedSlot, string[]>> = { start: ['.lamp', 'header'] };
// index.css's arrival animations. A cut is the arrival, so on a page that arrives by one they land at once.
const ARRIVALS = new Set(['arrive', 'title-rise']);

const hasVT = typeof document !== 'undefined' && typeof document.startViewTransition === 'function';
const hasTypes = hasVT && typeof ViewTransition !== 'undefined' && 'types' in ViewTransition.prototype;
/** True where the cut runs on the View Transitions API. */
export const canCut = () => hasVT;

let seq = 0;
let live: ViewTransition | null = null;
let now: Cut = { kind: 'none', dir: 1, blade: false };
let committing = false;
/** True while a cut is mounting its page: `initial={cutting() ? false : {...}}` skips an entrance under the edge. */
export const cutting = () => committing;

const pending = new Map<SharedSlot, HTMLElement>();
let pendingTimer = 0;
/**
 * Mark `el` as the source of the next navigation's shared element (call it on pointerdown or click, before
 * `navigate`). Elements tagged with `sharedFrom` need no call. It lapses after a second if nothing navigates.
 */
export function tagShared(el: Element | null, slot: SharedSlot) {
  if (!(el instanceof HTMLElement)) return;
  pending.set(slot, el);
  clearTimeout(pendingTimer);
  pendingTimer = window.setTimeout(() => pending.clear(), 1000);
}

// the last forward move that carried something, so the way back can return it
let memory: { list: string; detail: string; slots: SharedSlot[] } | null = null;
const named: HTMLElement[] = [];
const wear = (el: HTMLElement, slot: SharedSlot) => { el.style.setProperty('view-transition-name', sharedName(slot)); named.push(el); };
const bare = (el: HTMLElement) => { el.style.removeProperty('view-transition-name'); if (!el.getAttribute('style')) el.removeAttribute('style'); };

const stage = () => document.querySelector<HTMLElement>('[data-route-stage]');
const onScreen = (el: Element) => {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
};
const nearTap = (el: Element) => {
  const r = el.getBoundingClientRect();
  return Math.hypot(Math.max(r.left - lastTap.x, 0, lastTap.x - r.right), Math.max(r.top - lastTap.y, 0, lastTap.y - r.bottom));
};
/** the tagged sources on this page that lead to `to`, nearest the tap first */
function sources(slot: SharedSlot, to: string) {
  return [...document.querySelectorAll<HTMLElement>('[data-shared-src]')]
    .filter((el) => el.dataset.sharedSrc === `${slot}|${to}` && onScreen(el))
    .sort((a, b) => nearTap(a) - nearTap(b));
}
function landing(slot: SharedSlot) {
  const root = stage();
  if (!root) return null;
  for (const sel of [`[data-shared="${slot}"]`, ...(LANDING[slot] ?? [])]) {
    const el = [...root.querySelectorAll<HTMLElement>(sel)].find(onScreen);
    if (el) return el;
  }
  return null;
}

type Carry = { slot: SharedSlot; el: HTMLElement };
/** Before the old page is captured: name what leaves. */
function lift(cut: Cut, nav: CutNav): Carry[] {
  const out: Carry[] = [];
  const want = (s: SharedSlot) => !nav.shared || nav.shared === s;
  if (nav.shared !== 'none' && cut.kind !== 'tab' && cut.kind !== 'none') {
    if (cut.dir > 0) {
      for (const slot of SLOTS) {
        const el = pending.get(slot) ?? sources(slot, nav.to)[0];
        if (el && el.isConnected && want(slot)) out.push({ slot, el });
      }
    } else if (memory && memory.detail === nav.from && memory.list === nav.to) {
      for (const slot of memory.slots) { const el = landing(slot); if (el && want(slot)) out.push({ slot, el }); }
    }
  }
  pending.clear();
  for (const c of out) wear(c.el, c.slot);
  return out;
}
/** After the new page is in: hand each name to its counterpart, so the two are one element across the cut. */
function land(cut: Cut, nav: CutNav, carried: Carry[]) {
  const matched: SharedSlot[] = [];
  for (const c of carried) {
    bare(c.el);
    const el = cut.dir > 0 ? landing(c.slot) : sources(c.slot, nav.from)[0];
    if (el) { wear(el, c.slot); matched.push(c.slot); }
  }
  if (cut.dir > 0) memory = matched.length ? { list: nav.from, detail: nav.to, slots: matched } : null;
}

/** Arrival animations finish on the spot: the page is complete behind the edge. */
function settle() {
  for (const a of document.getAnimations()) {
    if (typeof CSSAnimation !== 'undefined' && a instanceof CSSAnimation && ARRIVALS.has(a.animationName)) { try { a.finish(); } catch { /* an endless one */ } }
  }
}

const MARKS = ['cut', 'cutDir', 'cutEdge', 'cutBar'] as const;
function clear() {
  const root = document.documentElement;
  for (const k of MARKS) delete root.dataset[k];
  for (const el of named.splice(0)) bare(el);
}

let edge: HTMLElement | null = null;
function ensureEdge() {
  if (edge?.isConnected) return;
  edge = document.createElement('div');
  edge.className = 'cut-edge';
  edge.setAttribute('aria-hidden', 'true');
  document.body.appendChild(edge);
}

// ---- the fallback's geometry (framer-motion drives the same polygon) ----
const lean = () => innerHeight * Math.tan((CUT_ANGLE * Math.PI) / 180);
let fb = { oldY: 0, newY: 0, left: 0 };
/** The wipe's region at edge position `x` (the edge's x at the top of the screen), in the page's own coordinates. */
function region(x: number, side: 'behind' | 'ahead', dir: 1 | -1, y: number) {
  const W = innerWidth, H = innerHeight, D = lean(), o = -fb.left;
  const a = `${x + D + o}px ${y - H}px`, b = `${x - 2 * D + o}px ${y + 2 * H}px`;
  // 'behind' the edge is what it has already crossed
  const left = (side === 'behind') === (dir > 0);
  return left
    ? `polygon(${-W + o}px ${y - H}px, ${a}, ${b}, ${-W + o}px ${y + 2 * H}px)`
    : `polygon(${a}, ${3 * W + o}px ${y - H}px, ${3 * W + o}px ${y + 2 * H}px, ${b})`;
}
const span = (dir: 1 | -1): [number, number] => { const far = innerWidth + lean(); return dir > 0 ? [0, far] : [far, 0]; };
const cutSeconds = (k: CutKind) => (k === 'tab' ? duration.base : k === 'session' ? duration.cinematic : duration.slow);
const wipe: Variants = {
  initial: (c: Cut) => (c.kind === 'none' ? {} : reducedMotion() ? { opacity: 0 } : { clipPath: region(span(c.dir)[0], 'behind', c.dir, fb.newY) }),
  enter: (c: Cut) => (c.kind === 'none' ? {} : reducedMotion()
    ? { opacity: 1, transition: { duration: duration.instant, ease: 'linear' } }
    : { clipPath: region(span(c.dir)[1], 'behind', c.dir, fb.newY), transition: { duration: cutSeconds(c.kind), ease: [...ease.cut] }, transitionEnd: { clipPath: 'none' } }),
  exit: (c: Cut) => (c.kind === 'none' || reducedMotion()
    ? { opacity: 0, transition: { duration: 0 } }
    : { clipPath: [region(span(c.dir)[0], 'ahead', c.dir, fb.oldY), region(span(c.dir)[1], 'ahead', c.dir, fb.oldY)], transition: { duration: cutSeconds(c.kind), ease: [...ease.cut] } }),
};

/**
 * Run one route change. `commit` swaps the page (synchronously) and sets the scroll; it is called exactly once,
 * inside the transition's update callback when there is one. A cut already running is finished on the spot:
 * taps never queue.
 */
export function runCut(cut: Cut, commit: () => void, nav: CutNav) {
  const id = ++seq;
  if (live) { try { live.skipTransition(); } catch { /* already over */ } live = null; }
  clear();
  now = cut;
  const still = cut.kind === 'none' || document.hidden;
  const reduced = reducedMotion();

  if (!hasVT || still || reduced) {
    pending.clear();
    const old = stage();
    fb = { oldY: window.scrollY, newY: nav.y ?? 0, left: old?.getBoundingClientRect().left ?? 0 };
    if (still) now = { ...cut, kind: 'none' };
    committing = !still;
    try { commit(); if (!still) settle(); } finally { committing = false; }
    if (hasVT) { if (reduced && !still) stage()?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms.instant, easing: 'linear' }); return; }
    // both pages are mounted: the old one keeps its place on screen while the scroll moves under it
    if (!still && !reduced && old?.isConnected && document.querySelectorAll('[data-route-stage]').length > 1) old.style.marginTop = `${window.scrollY - fb.oldY}px`;
    return;
  }

  ensureEdge();
  const root = document.documentElement;
  root.dataset.cut = cut.kind;
  root.dataset.cutDir = cut.dir > 0 ? 'fwd' : 'back';
  root.dataset.cutEdge = cut.blade ? 'blade' : 'bone';
  if (nav.bar) root.dataset.cutBar = '';
  root.style.setProperty('--cut-w', `${innerWidth}px`);
  root.style.setProperty('--cut-h', `${innerHeight}px`);
  root.style.setProperty('--cut-d', `${lean().toFixed(2)}px`);
  const carried = lift(cut, nav);
  const update = () => {
    committing = true;
    try { commit(); settle(); land(cut, nav, carried); } finally { committing = false; }
  };
  let vt: ViewTransition;
  try {
    vt = hasTypes ? document.startViewTransition({ update, types: ['cut', `cut-${cut.kind}`, cut.dir > 0 ? 'cut-fwd' : 'cut-back'] }) : document.startViewTransition(update);
  } catch { update(); clear(); return; }
  live = vt;
  const done = () => { if (seq === id) { clear(); live = null; } };
  vt.finished.then(done, done);
  vt.ready.catch(() => { /* skipped: the page is already swapped */ });
  vt.updateCallbackDone.catch(() => { /* reported by React */ });
}

/**
 * The page's container. `id` changes when the page does. With view transitions it is a plain keyed element (the
 * snapshots do the work); without, both pages stay mounted for the cut and the wipe is drawn on them.
 */
export function RouteStage({ id, children }: { id: string; children: ReactNode }) {
  if (hasVT) return <div key={id} data-route-stage className="relative">{children}</div>;
  return (
    <AnimatePresence mode="popLayout" initial={false} custom={now}>
      <motion.div key={id} data-route-stage custom={now} variants={wipe} initial="initial" animate="enter" exit="exit" className="relative">
        {children}
      </motion.div>
    </AnimatePresence>
  );
}
