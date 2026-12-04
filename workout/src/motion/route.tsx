// THE CUT: route transitions (DESIGN.md section 6).
//
// Every route change is a hard diagonal wipe, 12 degrees off vertical. The old page holds still; the new one is
// complete behind the edge. Forward moves cut left to right, back moves right to left. Nothing fades.
//
//   tab            base, a quiet 1 px bone edge
//   push           settle, the same edge; the thing you tapped travels to its place on the next page
//   pop            the push at 0.6 of its time, right to left; the traveller goes home
//   session        settle, with the blade: the 2 px --cut line riding the edge; the tab bar is cut away with the page
//   summary        settle, with the blade
//
// Chrome holds still. Only the page takes part: the wall (the ambient canvas) stays live underneath for the whole
// cut, and the tab bar stays live on top of it whenever both pages have one.
//
// Where the browser has same-document view transitions (Chrome 111+, Safari 18+) the page is captured as two
// snapshots (`cut-out`, the page you leave, and `cut-in`, the page you reach). Each sits behind its own clipper, a
// box turned 12 degrees whose one side is the edge; the clippers and the line slide together and each snapshot
// slides back by the same amount, so the picture stays put and only the edge moves. That is transform only, so it
// runs on the compositor and keeps travelling while the new page is still busy on the main thread
// (src/motion/route.css). Where the API is missing, the old page is copied as a still and framer-motion drives the
// same edge as a clip-path over the copy and the new page. Reduced motion: the page swaps at once under a 90 ms
// dissolve; no wipe, no blade.
//
// src/lib/router.ts decides the kind and calls runCut(). Screens only tag shared elements:
//   <span {...sharedFrom('title', `/day/${d}`)}>      the thing you tap: it leads to that path
//   <span {...sharedTo('title')}>                     its counterpart on the page it opens
// One element at most travels across a cut.
import { animate } from 'framer-motion';
import { type ReactNode, startTransition, useEffect, useState } from 'react';
import { CUT_ANGLE, duration, ease, lastTap, ms, reducedMotion } from './tokens';
import './route.css';

export type CutKind = 'tab' | 'push' | 'pop' | 'session' | 'summary' | 'none';
/** dir 1: the edge sweeps left to right (forward). dir -1: right to left (back). */
export type Cut = { kind: CutKind; dir: 1 | -1; blade: boolean };
/** What can travel across a cut. Each has a group styled in route.css. */
export type SharedSlot = 'title' | 'start' | 'media';
export type CutNav = { from: string; to: string; /** one slot only, or 'none' */ shared?: string; /** the tab bar is on both pages */ bar?: boolean; /** the scroll offset the new page opens at */ y?: number };

/** A pop runs at this share of the push. */
export const POP_RATIO = 0.6;
/** How long a cut of this kind takes, in seconds. Mirrored by `--cut-dur` in route.css. */
export const cutSeconds = (k: CutKind) => (k === 'tab' ? duration.base : k === 'pop' ? duration.settle * POP_RATIO : duration.settle);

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
/** True where the cut runs on the View Transitions API. */
export const canCut = () => hasVT;

let seq = 0;
let live: ViewTransition | null = null;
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
let memory: { list: string; detail: string; slot: SharedSlot } | null = null;
const named: HTMLElement[] = [];
const wear = (el: HTMLElement, name: string) => { el.style.setProperty('view-transition-name', name); named.push(el); };
const bare = (el: HTMLElement) => { el.style.removeProperty('view-transition-name'); if (!el.getAttribute('style')) el.removeAttribute('style'); };

const stage = () => document.querySelector<HTMLElement>('[data-route-stage]');
const shell = () => document.querySelector<HTMLElement>('[data-shell]');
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

type Carry = { slot: SharedSlot; el: HTMLElement; box: DOMRect };
/** Before the old page is captured: name the one thing that leaves with you. */
function lift(cut: Cut, nav: CutNav): Carry | null {
  let out: Carry | null = null;
  const want = (s: SharedSlot) => !nav.shared || nav.shared === s;
  if (nav.shared !== 'none' && cut.kind !== 'tab' && cut.kind !== 'none') {
    if (cut.dir > 0) {
      for (const slot of SLOTS) {
        const el = want(slot) ? pending.get(slot) ?? sources(slot, nav.to)[0] : null;
        if (el && el.isConnected) { out = { slot, el, box: el.getBoundingClientRect() }; break; }
      }
    } else if (memory && memory.detail === nav.from && memory.list === nav.to && want(memory.slot)) {
      const el = landing(memory.slot);
      if (el) out = { slot: memory.slot, el, box: el.getBoundingClientRect() };
    }
  }
  pending.clear();
  if (out) wear(out.el, sharedName(out.slot));
  return out;
}
/** After the new page is in: hand the name to its counterpart, so the two are one element across the cut. */
function land(cut: Cut, nav: CutNav, c: Carry | null, f: Frame) {
  let matched: SharedSlot | null = null;
  if (c) {
    bare(c.el);
    const el = cut.dir > 0 ? landing(c.slot) : sources(c.slot, nav.from)[0];
    if (!el) {
      // nowhere to land: it stays where it was and is cut away with the page it belongs to
      document.documentElement.dataset.cutLone = c.slot;
      setClip('lone', c.box, cut.dir < 0, f);
    } else {
      wear(el, sharedName(c.slot));
      matched = c.slot;
      // where it starts, measured from where it lands (transform only)
      const b = el.getBoundingClientRect();
      setVar('--cut-carry', `translate(${px(c.box.left - b.left)}, ${px(c.box.top - b.top)}) scale(${(c.box.width / b.width).toFixed(4)}, ${(c.box.height / b.height).toFixed(4)})`);
    }
  }
  if (cut.dir > 0) memory = matched ? { list: nav.from, detail: nav.to, slot: matched } : null;
}

/** Arrival animations finish on the spot: the page is complete behind the edge. */
function settle() {
  for (const a of document.getAnimations()) {
    if (typeof CSSAnimation !== 'undefined' && a instanceof CSSAnimation && ARRIVALS.has(a.animationName)) { try { a.finish(); } catch { /* an endless one */ } }
  }
}

// ---- what a running cut leaves on <html>, and takes away again ----
const MARKS = ['cut', 'cutDir', 'cutEdge', 'cutBar', 'cutPage', 'cutPhase', 'cutOver', 'cutLone'] as const;
const vars: string[] = [];
const px = (n: number) => `${n.toFixed(2)}px`;
function setVar(name: string, value: string) { document.documentElement.style.setProperty(name, value); vars.push(name); }
function clear() {
  const root = document.documentElement;
  for (const k of MARKS) delete root.dataset[k];
  for (const v of vars.splice(0)) root.style.removeProperty(v);
  if (!root.getAttribute('style')) root.removeAttribute('style');
  for (const el of named.splice(0)) bare(el);
}

// the one real element that anchors the line's group
let edge: HTMLElement | null = null;
function ensureEdge() {
  if (edge?.isConnected) return;
  edge = document.createElement('div');
  edge.className = 'cut-edge';
  edge.setAttribute('aria-hidden', 'true');
  document.body.appendChild(edge);
}
/** A sheet or another layer drawn straight into <body>, above the page: it is cut away with the page it belongs to. */
function overlay() {
  for (const el of [...document.body.children].reverse()) {
    if (el instanceof HTMLElement && el.id !== 'root' && el !== edge && !el.classList.contains('cut-line') && !el.classList.contains('cut-ghost') && getComputedStyle(el).position === 'fixed' && onScreen(el)) return el;
  }
  return null;
}

// ---- geometry. The edge is the line through (X, 0) and (X - D, H): it leans CUT_ANGLE off vertical, top to the
// right, and X runs from the left of the wipe to its right plus the lean, so it enters and leaves by a corner. ----
const TAN = Math.tan((CUT_ANGLE * Math.PI) / 180);
const lean = () => innerHeight * TAN;
type Frame = { M: number; BIG: number; TALL: number };
/** A clipper hangs from a pivot M above the screen and is big enough to cover it at any point of the sweep. */
const frame = (): Frame => ({ M: innerWidth + innerHeight, BIG: 2 * (innerWidth + innerHeight), TALL: 3 * innerHeight + 2 * innerWidth });
/**
 * Place one snapshot behind its clipper. `box` is the captured element on screen; `left` keeps what lies left of
 * the edge (otherwise what lies right of it). Everything is measured from the element's own corner, which is where
 * the browser puts its group, so nothing depends on how the viewport maps to the snapshot.
 */
function setClip(key: 'out' | 'in' | 'over' | 'lone', box: DOMRect, left: boolean, f: Frame) {
  setVar(`--cut-${key}-l`, px(left ? -f.BIG - box.left : -box.left));
  setVar(`--cut-${key}-t`, px(-f.M - box.top));
  setVar(`--cut-${key}-o`, left ? '100% 0' : '0 0');
  setVar(`--cut-${key}-il`, px(left ? f.BIG + box.left : box.left));
  setVar(`--cut-${key}-it`, px(f.M + box.top));
  setVar(`--cut-${key}-iw`, px(box.width));
  setVar(`--cut-${key}-io`, `${px(-box.left)} ${px(-f.M - box.top)}`);
}

// ---- the fallback, where the API is missing. The page you leave is copied as it stands (a still, like a
// snapshot) and laid over the screen; the new page mounts under it. One framer-motion clock then moves the same
// edge through three things at once: the copy's clip, the new page's clip and the line. ----
let line: HTMLElement | null = null;
let ghostRun: { stop: () => void } | null = null;
let ghostEnd: (() => void) | null = null;
/** The half-plane left (or right) of the edge at `x` (its x at the top of the screen), seen from a box at (ox, oy). */
function half(x: number, left: boolean, ox: number, oy: number) {
  const W = innerWidth, H = innerHeight, D = lean();
  const a = `${px(x + D - ox)} ${px(-H - oy)}`, b = `${px(x - 2 * D - ox)} ${px(2 * H - oy)}`;
  return left
    ? `polygon(${px(-W - ox)} ${px(-H - oy)}, ${a}, ${b}, ${px(-W - ox)} ${px(2 * H - oy)})`
    : `polygon(${a}, ${px(3 * W - ox)} ${px(-H - oy)}, ${px(3 * W - ox)} ${px(2 * H - oy)}, ${b})`;
}
function ghostCut(cut: Cut, commit: () => void, page: HTMLElement) {
  const which = page.hasAttribute('data-shell') ? shell : stage;
  const box = page.getBoundingClientRect();
  const x0 = Math.max(0, box.left), w = Math.min(innerWidth, box.right) - x0, D = lean();
  const [from, to] = cut.dir > 0 ? [x0, x0 + w + D] : [x0 + w + D, x0];
  // the still: a copy of the page where it stands, out of reach of React, the store and the scroll
  const ghost = document.createElement('div');
  ghost.className = 'cut-ghost';
  ghost.setAttribute('aria-hidden', 'true');
  ghost.inert = true;
  const copy = page.cloneNode(true) as HTMLElement;
  for (const el of [copy, ...copy.querySelectorAll<HTMLElement>('[data-route-stage], [data-shared], [data-shared-src], [id]')]) {
    for (const k of ['data-route-stage', 'data-shell', 'data-shared', 'data-shared-src', 'id']) el.removeAttribute(k);
  }
  copy.style.cssText += `;position:absolute;left:${px(box.left)};top:${px(box.top)};width:${px(box.width)};margin:0`;
  ghost.appendChild(copy);
  if (!line?.isConnected) { line = document.createElement('div'); line.setAttribute('aria-hidden', 'true'); document.body.appendChild(line); }
  const mark = line;
  mark.className = `cut-line ${cut.blade ? 'is-blade' : ''}`;
  mark.hidden = false;
  page.parentElement?.appendChild(ghost);

  committing = true;
  try { commit(); settle(); } finally { committing = false; }
  const next = which();
  const nb = next?.getBoundingClientRect();
  const draw = (p: number) => {
    const x = from + (to - from) * p;
    // the page you leave is what the edge has not reached yet
    ghost.style.clipPath = half(x, cut.dir < 0, 0, 0);
    if (next && nb) next.style.clipPath = half(x, cut.dir > 0, nb.left, nb.top);
    mark.style.transform = `translateX(${px(x - D / 2)}) rotate(${CUT_ANGLE}deg)`;
  };
  ghostEnd = () => {
    ghostEnd = null; ghostRun = null;
    ghost.remove();
    mark.hidden = true;
    if (next) { next.style.removeProperty('clip-path'); if (!next.getAttribute('style')) next.removeAttribute('style'); }
  };
  draw(0);
  ghostRun = animate(0, 1, { duration: cutSeconds(cut.kind), ease: [...ease.cut] as [number, number, number, number], onUpdate: draw, onComplete: () => ghostEnd?.() });
}
/**
 * Run one route change. `commit` swaps the page (synchronously) and sets the scroll; it is called once for the
 * newest move, inside the transition's update callback when there is one, so the old page is captured as it was
 * when it was tapped. A cut already running is finished on the spot: taps never queue.
 */
export function runCut(cut: Cut, commit: () => void, nav: CutNav) {
  const id = ++seq;
  if (live) { try { live.skipTransition(); } catch { /* already over */ } live = null; }
  clear();
  // the Cold Open covers the app: whatever changes under it changes unseen
  const still = cut.kind === 'none' || document.hidden || !!document.querySelector('.co');
  const reduced = reducedMotion();
  const moving = !still && !reduced;
  const page = moving ? (nav.bar ? stage() : shell() ?? stage()) : null;
  if (ghostRun) { ghostRun.stop(); ghostEnd?.(); }

  if (!page) {
    pending.clear();
    committing = !still;
    try { commit(); if (!still) settle(); } finally { committing = false; }
    if (reduced && !still) stage()?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms.instant, easing: 'linear' });
    return;
  }
  if (!hasVT) { pending.clear(); ghostCut(cut, commit, page); return; }

  ensureEdge();
  const root = document.documentElement;
  const f = frame();
  const box = page.getBoundingClientRect();
  // the wipe crosses the page's own column: the whole screen on a phone, the part beside the rail on a desktop
  const x0 = Math.max(0, box.left), w = Math.min(innerWidth, box.right) - x0, D = lean();
  const [from, to] = cut.dir > 0 ? [x0, x0 + w + D] : [x0 + w + D, x0];
  setVar('--cut-h', px(innerHeight));
  setVar('--cut-big', px(f.BIG));
  setVar('--cut-tall', px(f.TALL));
  // the clippers' pivot rides M above the screen, so it sits M * tan further along than the edge does at the top
  setVar('--cut-a0', px(from + f.M * TAN));
  setVar('--cut-a1', px(to + f.M * TAN));
  // the line is centred on the edge at mid-height
  setVar('--cut-e0', px(from - D / 2));
  setVar('--cut-e1', px(to - D / 2));
  // the page you leave is what the edge has not reached yet
  setClip('out', box, cut.dir < 0, f);
  const over = overlay();
  if (over) { wear(over, 'cut-over'); setClip('over', over.getBoundingClientRect(), cut.dir < 0, f); root.dataset.cutOver = 'gone'; }
  root.dataset.cut = cut.kind;
  root.dataset.cutDir = cut.dir > 0 ? 'fwd' : 'back';
  root.dataset.cutEdge = cut.blade ? 'blade' : 'bone';
  root.dataset.cutPage = page.hasAttribute('data-shell') ? 'shell' : 'stage';
  if (nav.bar) root.dataset.cutBar = '';
  const carried = lift(cut, nav);

  const update = () => {
    // a newer move has taken over: it commits (to the latest target), this one has nothing left to do
    if (id !== seq) return;
    committing = true;
    try {
      commit();
      settle();
      // the name passes from the page you left to the page you reached
      root.dataset.cutPhase = 'in';
      const next = root.dataset.cutPage === 'shell' ? shell() : stage();
      if (next) setClip('in', next.getBoundingClientRect(), cut.dir > 0, f);
      if (over?.isConnected) root.dataset.cutOver = 'held';
      land(cut, nav, carried, f);
    } finally { committing = false; }
  };
  let vt: ViewTransition;
  try { vt = document.startViewTransition(update); } catch { update(); clear(); return; }
  live = vt;
  const done = () => { if (seq === id) { clear(); live = null; } };
  vt.finished.then(done, done);
  vt.ready.catch(() => { /* skipped: the page is already swapped */ });
  vt.updateCallbackDone.catch(() => { /* reported by React */ });
}

/**
 * For a heavy page: false in the render that mounts it under a cut, true one frame later. Render what is below the
 * fold only when it is true (`{past && <Charts />}`, with a block of the same height until then): the cut's update
 * stays short, and the rest mounts while the edge is already travelling on the compositor.
 */
export function useAfterCut(): boolean {
  const [past, setPast] = useState(() => !committing);
  useEffect(() => {
    if (past) return;
    const id = requestAnimationFrame(() => startTransition(() => setPast(true)));
    return () => cancelAnimationFrame(id);
  }, [past]);
  return past;
}

/**
 * The page's container. `id` changes when the page does, so the page remounts; the cut itself is drawn on
 * snapshots, never on this element. Its empty first child holds the new page's place in the paint order.
 */
export function RouteStage({ id, children }: { id: string; children: ReactNode }) {
  return <div key={id} data-route-stage className="relative"><i data-cut-slot aria-hidden="true" />{children}</div>;
}
