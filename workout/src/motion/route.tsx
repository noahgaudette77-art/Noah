// THE CUT: route transitions (DESIGN.md section 6).
//
// Every route change is a hard diagonal wipe, 12 degrees off vertical. The old page holds still; the new one is
// complete behind the edge. Forward moves cut left to right, back moves right to left. Nothing fades.
//
//   tab            base, a quiet 1 px bone edge
//   push           settle, the same edge; the thing you tapped travels to its place on the next page
//   pop            settle too, the edge mirrored (right to left); the traveller goes home
//   session        settle, with the blade: the 2 px --cut line riding the edge; the tab bar is cut away with the page,
//                  and the Start button lands where it stands: the session's bar waits in that slot and settles after
//   summary        settle, with the blade
//
// The traveller is one thing in two faces (a day's name is Instrument Sans in the week and Bodoni on its page). Both
// faces are set on one baseline at one cap height and the group carries them on ease.cut: the face it leaves goes in
// the first 40% of the move, the face it reaches comes in over the last 60%, so the two are never both whole. It never
// flies over data: the page it leaves has a soft-edged hole along its path from the first frame of the cut.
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
import { type ReactNode, createContext, startTransition, useContext, useEffect, useRef, useState } from 'react';
import { CUT_ANGLE, duration, ease, lastTap, ms, reducedMotion } from './tokens';
import './route.css';

export type CutKind = 'tab' | 'push' | 'pop' | 'session' | 'summary' | 'none';
/** dir 1: the edge sweeps left to right (forward). dir -1: right to left (back). */
export type Cut = { kind: CutKind; dir: 1 | -1; blade: boolean };
/** What can travel across a cut. Each has a group styled in route.css. */
export type SharedSlot = 'title' | 'start' | 'media';
export type CutNav = { from: string; to: string; /** one slot only, or 'none' */ shared?: string; /** the tab bar is on both pages */ bar?: boolean; /** the scroll offset the new page opens at */ y?: number };

/** How long a cut of this kind takes, in seconds: a tab at `base`, every other move at `settle` (a pop as long as its
 *  push). Mirrored by `--cut-dur` in route.css. */
export const cutSeconds = (k: CutKind) => (k === 'tab' ? duration.base : duration.settle);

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
// the next page is being prepared off screen for its cut (RouteStack): to that page, the cut has already begun
let staging = false;
export function setStaging(v: boolean) { staging = v; }
/** True while a cut is mounting its page: `initial={cutting() ? false : {...}}` skips an entrance under the edge. */
export const cutting = () => committing || staging;

// ---- when the running cut is over. Nothing plays an arrival under the edge (a figure rolling, a line drawing, the
// wall changing its light): it waits for the edge to pass, then plays on a still page. ----
/** performance.now() at which the running cut's edge will have passed; 0 when no cut is running */
let edgeAt = 0;
const afterwards = new Set<() => void>();
const nowMs = () => (typeof performance === 'undefined' ? Date.now() : performance.now());
/** True from the moment a cut starts until its edge has passed. */
export const cutRunning = () => edgeAt > 0;
/** How long until the running cut's edge has passed, in ms (0 when none is running). An estimate until it starts. */
export const cutRemaining = () => (edgeAt > 0 ? Math.max(0, edgeAt - nowMs()) : 0);
/**
 * Run `f` once the running cut is over (at once when none is running). Arrivals use it: a figure's roll, a chart's
 * draw-in, the wall's change of light. Returns a cancel.
 */
export function afterCut(f: () => void): () => void {
  if (!edgeAt) { f(); return () => {}; }
  afterwards.add(f);
  return () => { afterwards.delete(f); };
}
function edgePassed() {
  edgeAt = 0;
  const run = [...afterwards];
  afterwards.clear();
  for (const f of run) { try { f(); } catch (e) { console.error(e); } }
}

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

/** a line of type's cap height and the distance from its box's top to its baseline, in px */
type Face = { cap: number; base: number };
type Carry = { slot: SharedSlot; el: HTMLElement; box: DOMRect; face: Face | null };
let pen: CanvasRenderingContext2D | null | undefined;
/** The face a traveller wears: its cap height from the font itself, its baseline from a probe set on it. */
function faceOf(el: HTMLElement): Face | null {
  const cs = getComputedStyle(el);
  const size = parseFloat(cs.fontSize) || 16;
  if (pen === undefined) pen = document.createElement('canvas').getContext('2d');
  let cap = size * 0.7;
  if (pen) {
    pen.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const m = pen.measureText('H');
    if (m.actualBoundingBoxAscent > 0) cap = m.actualBoundingBoxAscent;
  }
  const probe = document.createElement('span');
  probe.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
  el.appendChild(probe);
  const base = probe.getBoundingClientRect().top - el.getBoundingClientRect().top;
  probe.remove();
  return Number.isFinite(base) ? { cap, base } : null;
}
/** Before the old page is captured: name the one thing that leaves with you. */
function lift(cut: Cut, nav: CutNav): Carry | null {
  let out: Carry | null = null;
  const want = (s: SharedSlot) => !nav.shared || nav.shared === s;
  if (nav.shared !== 'none' && cut.kind !== 'tab' && cut.kind !== 'none') {
    if (cut.dir > 0) {
      for (const slot of SLOTS) {
        const el = want(slot) ? pending.get(slot) ?? sources(slot, nav.to)[0] : null;
        if (el && el.isConnected) { out = { slot, el, box: el.getBoundingClientRect(), face: slot === 'title' ? faceOf(el) : null }; break; }
      }
    } else if (memory && memory.detail === nav.from && memory.list === nav.to && want(memory.slot)) {
      const el = landing(memory.slot);
      if (el) out = { slot: memory.slot, el, box: el.getBoundingClientRect(), face: memory.slot === 'title' ? faceOf(el) : null };
    }
  }
  pending.clear();
  if (out) wear(out.el, sharedName(out.slot));
  return out;
}
/** After the new page is in: hand the name to its counterpart, so the two are one element across the cut. */
function land(cut: Cut, nav: CutNav, c: Carry | null, f: Frame, page: DOMRect) {
  let matched: SharedSlot | null = null;
  if (c) {
    bare(c.el);
    const el = cut.dir > 0 ? landing(c.slot) : sources(c.slot, nav.from)[0];
    if (!el) {
      // nowhere to land: it stays where it was and is cut away with the page it belongs to
      document.documentElement.dataset.cutLone = c.slot;
      setClip('lone', c.box, cut.dir < 0, f);
    } else {
      // the Start button lands where it stands: the bar it becomes waits in the Start bar's slot, and settles after
      if (c.slot === 'start') raise(el, c.box);
      wear(el, sharedName(c.slot));
      matched = c.slot;
      // where it starts, measured from where it lands (transform only)
      const b = el.getBoundingClientRect();
      const to = c.face ? faceOf(el) : null;
      if (c.face && to && to.cap > 0) {
        // one baseline, one cap height: the group is scaled so the two faces' capitals match, and the face it leaves
        // is drawn at its own size inside it (its box divided by that scale), its baseline on the other's
        const k = c.face.cap / to.cap;
        setVar('--cut-old-w', px(c.box.width / k));
        setVar('--cut-old-h', px(c.box.height / k));
        setVar('--cut-old-top', px(to.base - c.face.base / k));
        setVar('--cut-carry', `translate(${px(c.box.left - b.left)}, ${px(c.box.top - b.top - k * to.base + c.face.base)}) scale(${k.toFixed(4)})`);
        document.documentElement.dataset.cutText = '';
      } else {
        setVar('--cut-carry', `translate(${px(c.box.left - b.left)}, ${px(c.box.top - b.top)}) scale(${(c.box.width / b.width).toFixed(4)}, ${(c.box.height / b.height).toFixed(4)})`);
      }
      // the page it leaves opens a soft hole along its path, so it never flies over figures or rows
      if (c.slot === 'title') hole(c.box, b, page);
    }
  }
  if (cut.dir > 0) memory = matched ? { list: nav.from, detail: nav.to, slot: matched } : null;
}

/** A soft-edged hole in the page being left, over the box that holds both ends of the traveller's path. */
function hole(a: DOMRect, b: DOMRect, page: DOMRect) {
  const pad = 10, soft = 8;
  const x0 = Math.max(0, Math.min(a.left, b.left) - pad - page.left), y0 = Math.min(a.top, b.top) - pad - page.top;
  const w = Math.min(page.width, Math.max(a.right, b.right) + pad - page.left) - x0, h = Math.max(a.bottom, b.bottom) + pad - page.top - y0;
  if (!(w > 0 && h > 0)) return;
  const W = Math.round(w + 4 * soft), H = Math.round(h + 4 * soft);
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${W}' height='${H}'><filter id='s' x='-25%' y='-25%' width='150%' height='150%'><feGaussianBlur stdDeviation='${soft / 2}'/></filter>`
    + `<rect x='${2 * soft}' y='${2 * soft}' width='${Math.round(w)}' height='${Math.round(h)}' rx='${soft}' filter='url(#s)'/></svg>`;
  setVar('--cut-hole', `url("data:image/svg+xml,${encodeURIComponent(svg)}")`);
  setVar('--cut-hole-x', px(x0 - 2 * soft));
  setVar('--cut-hole-y', px(y0 - 2 * soft));
  setVar('--cut-hole-w', `${W}px`);
  setVar('--cut-hole-h', `${H}px`);
  document.documentElement.dataset.cutHole = '';
}

/**
 * The session's bar (the closest [data-cut-raise] around the Start button's counterpart, or the counterpart itself)
 * waits raised in the slot the Start button stands in, so the button never travels over the tab bar; once the cut
 * is over it settles down to its own slot on the weight curve (base). route.css draws both states.
 */
function raise(el: HTMLElement, from: DOMRect) {
  const bar = el.closest<HTMLElement>('[data-cut-raise], .ses-bar') ?? el;
  const dy = el.getBoundingClientRect().top - from.top;
  if (!(dy > 0.5)) return;
  bar.style.setProperty('--cut-raise', px(dy));
  bar.setAttribute('data-arrive', 'raised');
  afterCut(() => {
    if (!bar.isConnected) return;
    bar.setAttribute('data-arrive', 'settle');
    window.setTimeout(() => { if (bar.getAttribute('data-arrive') === 'settle') { bar.removeAttribute('data-arrive'); bar.style.removeProperty('--cut-raise'); } }, ms.base + ms.instant);
  });
}

/** Arrival animations finish on the spot: the page is complete behind the edge. */
function settle() {
  for (const a of document.getAnimations()) {
    if (typeof CSSAnimation !== 'undefined' && a instanceof CSSAnimation && ARRIVALS.has(a.animationName)) { try { a.finish(); } catch { /* an endless one */ } }
  }
}

// ---- what a running cut leaves on <html>, and takes away again ----
// The geometry is read by the snapshots, which are pseudo-elements of <html>. It is not written to <html>'s own
// style: any change there restyles every element in the document (about 45 ms on a slow phone, three times a cut).
// It goes into one rule that matches the snapshots alone, which costs about a millisecond.
const SNAPSHOTS = 'html::view-transition,html::view-transition-group(*),html::view-transition-image-pair(*),html::view-transition-old(*),html::view-transition-new(*)';
let geometry: CSSStyleDeclaration | null | undefined;
function vars(): CSSStyleDeclaration {
  if (geometry === undefined) {
    const el = document.createElement('style');
    el.textContent = `${SNAPSHOTS}{}`;
    document.head.appendChild(el);
    geometry = (el.sheet?.cssRules[0] as CSSStyleRule | undefined)?.style ?? null;
  }
  // a browser that does not know the selector has no snapshots either; <html> is a harmless place to keep them
  return geometry ?? document.documentElement.style;
}
const MARKS = ['cut', 'cutDir', 'cutEdge', 'cutBar', 'cutPage', 'cutPhase', 'cutOver', 'cutLone', 'cutText', 'cutHole'] as const;
const set: string[] = [];
const px = (n: number) => `${n.toFixed(2)}px`;
function setVar(name: string, value: string) { vars().setProperty(name, value); set.push(name); }
function clear() {
  const root = document.documentElement;
  for (const k of MARKS) delete root.dataset[k];
  if (set.length) { const v = vars(); for (const name of set.splice(0)) v.removeProperty(name); }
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
    edgePassed();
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
    // no edge to wait for
    edgePassed();
    return;
  }
  // from here a cut runs: arrivals the commit asks for wait until its edge has passed (afterCut)
  edgeAt = nowMs() + cutSeconds(cut.kind) * 1000 + 50;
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
      land(cut, nav, carried, f, box);
    } finally { committing = false; }
  };
  let vt: ViewTransition;
  try { vt = document.startViewTransition(update); } catch { update(); clear(); edgePassed(); return; }
  live = vt;
  const span = cutSeconds(cut.kind) * 1000;
  const done = () => { if (seq === id) { clear(); live = null; edgePassed(); } };
  vt.finished.then(done, done);
  // the edge starts moving once the new page has been captured: from then on its end is known exactly
  vt.ready.then(() => { if (seq === id && edgeAt) edgeAt = nowMs() + span; }, () => { /* skipped: the page is already swapped */ });
  vt.updateCallbackDone.catch(() => { /* reported by React */ });
}

/**
 * For a heavy page: false in the render that mounts it under a cut, true one frame later. Render what is below the
 * fold only when it is true (`{past && <Charts />}`, with a block of the same height until then): the cut's update
 * stays short, and the rest mounts while the edge is already travelling on the compositor.
 */
export function useAfterCut(): boolean {
  const [past, setPast] = useState(() => !cutting());
  useEffect(() => {
    if (past) return;
    const id = requestAnimationFrame(() => startTransition(() => setPast(true)));
    return () => cancelAnimationFrame(id);
  }, [past]);
  return past;
}

// Is this page the one on screen? A page is mounted ahead of its cut, unseen (RouteStack below), where anything
// that plays on arrival (a figure rolling in, a chart drawing, cells stamping) would be spent with no one watching.
const OnStage = createContext(true);
/**
 * False while the page this is called from is being prepared off screen for its cut; true once it is the page on
 * screen (and always true outside a page). Anything that plays an arrival decides whether to play it only once
 * this is true: `const on = useOnStage(); useLayoutEffect(() => { if (!on) return; ... }, [on])`.
 */
export const useOnStage = () => useContext(OnStage);

/** A page in the stack: the one on screen, or the one being prepared for the next cut (`ahead`). */
export type StackPage = { id: string; node: ReactNode; ahead?: boolean; onReady?: () => void };

const STAGE = { 'data-route-stage': '', className: 'relative' };
const AHEAD = { 'data-route-ahead': '', className: 'route-ahead', 'aria-hidden': true };

/** Tells whoever is waiting that the page above it is in the document and has been laid out. */
function Ready({ then }: { then: () => void }) {
  const cb = useRef(then);
  cb.current = then;
  useEffect(() => {
    // one frame for the browser to style and lay the page out, then a task of its own for the cut
    let t = 0;
    const r = requestAnimationFrame(() => { t = window.setTimeout(() => cb.current(), 0); });
    return () => { cancelAnimationFrame(r); clearTimeout(t); };
  }, []);
  return null;
}

/**
 * The pages. Normally one: the page on screen. While a move is being prepared there are two: the next page is
 * mounted behind it, unseen, at the same width, in a transition React can spread over as many frames as it needs.
 * When it is ready the cut starts, and its update only swaps which of the two is the stage: nothing is rendered or
 * laid out under the edge. A page keeps its place and its state when it goes from prepared to on screen. The cut
 * itself is drawn on snapshots, never on these elements; the stage's empty first child holds the new page's place
 * in the paint order.
 */
export function RouteStack({ pages }: { pages: StackPage[] }) {
  return (
    <div className="route-stack">
      {pages.map((p) => (
        <div key={p.id} {...(p.ahead ? AHEAD : STAGE)}>
          {!p.ahead && <i data-cut-slot aria-hidden="true" />}
          <OnStage.Provider value={!p.ahead}>{p.node}</OnStage.Provider>
          {p.ahead && p.onReady ? <Ready then={p.onReady} /> : null}
        </div>
      ))}
    </div>
  );
}
