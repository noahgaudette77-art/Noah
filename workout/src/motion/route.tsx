// THE CUT: route transitions (DESIGN.md section 6).
//
// Every route change is a hard diagonal wipe, 12 degrees off vertical. The old page holds still; the new one is
// complete behind the edge. Forward moves cut left to right, back moves right to left. Nothing fades.
//
//   tab            base on ease.tab (it leaves at once), a quiet 1 px bone edge
//   push           settle, the same edge; the thing you tapped travels to its place on the next page
//   pop            settle too, the edge mirrored (right to left); the traveller goes home
//   session        settle, with the blade: the 2 px --cut line riding the edge; the tab bar is cut away with the page,
//                  and the Start button lands where it stands: the session's bar waits in that slot and settles after
//   summary        settle, with the blade
//
// The traveller is one thing in two faces (a day's name is Instrument Sans in the week and Bodoni on its page). Both
// faces are set on one baseline at one cap height and the group carries them on ease.weight (fast off the mark, a long
// settle into its slot): the face it leaves holds and then goes in the first 40% of the move, the face it reaches
// comes in over the last 60% on weight, so the two are never both whole and the title is whole as it lands. It never
// flies over data: both pages open a soft hole that travels under it (holes, below), so at every frame only what the
// title covers is hidden.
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
// same edge as a clip-path over the copy and the new page. Reduced motion: a true cross-fade at `fast`, the one place
// DESIGN.md section 6 allows one: a still of the page you leave fades out over the page you reach, which is whole
// underneath from the first frame; no wipe, no blade.
//
// Taps are never lost to a cut: the transition's snapshots let every tap through to the live document (route.css),
// and a move asked for while a cut runs finishes that cut on the spot and starts from where it stands.
//
// src/lib/router.ts decides the kind and calls runCut(). Screens only tag shared elements:
//   <span {...sharedFrom('title', `/day/${d}`)}>      the thing you tap: it leads to that path
//   <span {...sharedTo('title')}>                     its counterpart on the page it opens
// One element at most travels across a cut.
import { animate } from 'framer-motion';
import { type ReactNode, createContext, startTransition, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CUT_ANGLE, duration, ease, lastTap, ms, reducedMotion } from './tokens';
import { PRESSABLE } from './press';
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
/** The curve a cut of this kind moves on: a tab on ease.tab (it leaves at once), every other move on ease.cut.
 *  Mirrored by `--cut-ease` in route.css. */
export const cutEase = (k: CutKind) => (k === 'tab' ? ease.tab : ease.cut);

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
/** the tagged sources on the page on stage that lead to `to`, nearest the tap first (pages kept off stage are never
 *  searched: their layout is skipped, and measuring them would force it) */
function sources(slot: SharedSlot, to: string) {
  const root = stage();
  if (!root) return [];
  return [...root.querySelectorAll<HTMLElement>('[data-shared-src]')]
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
/**
 * The face a traveller wears: its cap height and its first baseline, from the font's own metrics. Nothing is added to
 * the page to find them (a probe would change the document twice inside the cut, and each change costs a style pass).
 * An inline box ends at its content area, the font's descent below its last baseline; a box of its own (a block, an
 * inline-block) has its lines under its padding and border, each with half the leading above its content area.
 */
function faceOf(el: HTMLElement): Face | null {
  const cs = getComputedStyle(el);
  const size = parseFloat(cs.fontSize) || 16;
  if (pen === undefined) pen = document.createElement('canvas').getContext('2d');
  let cap = size * 0.7, asc = size * 0.92, desc = size * 0.24;
  if (pen) {
    pen.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const m = pen.measureText('H');
    if (m.actualBoundingBoxAscent > 0) cap = m.actualBoundingBoxAscent;
    if (m.fontBoundingBoxAscent > 0) { asc = m.fontBoundingBoxAscent; desc = m.fontBoundingBoxDescent; }
  }
  // the baseline of its last line, as a mark set at the end of it would sit (a title of two lines lands on its second)
  const h = el.getBoundingClientRect().height;
  let base: number;
  if (cs.display === 'inline') base = h - desc;
  else {
    const lh = parseFloat(cs.lineHeight);
    const line = Number.isFinite(lh) ? lh : asc + desc;
    const top = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.borderTopWidth) || 0);
    const inner = h - top - (parseFloat(cs.paddingBottom) || 0) - (parseFloat(cs.borderBottomWidth) || 0);
    const lines = Math.max(1, Math.round(inner / line));
    base = top + (lines - 1) * line + (line - asc - desc) / 2 + asc;
  }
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
/** After the new page is in: hand the name to its counterpart, so the two are one element across the cut. `page` and
 *  `next` are the boxes of the page left and the page reached (each picture's own frame). */
function land(cut: Cut, nav: CutNav, c: Carry | null, f: Frame, page: DOMRect, next: DOMRect | null) {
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
      let tx = c.box.left - b.left, ty = c.box.top - b.top, sx = c.box.width / b.width, sy = c.box.height / b.height;
      if (c.face && to && to.cap > 0) {
        // one baseline, one cap height: the group is scaled so the two faces' capitals match, and the face it leaves
        // is drawn at its own size inside it (its box divided by that scale), its baseline on the other's
        const k = c.face.cap / to.cap;
        setVar('--cut-old-w', px(c.box.width / k));
        setVar('--cut-old-h', px(c.box.height / k));
        setVar('--cut-old-top', px(to.base - c.face.base / k));
        ty = c.box.top - b.top - k * to.base + c.face.base; sx = sy = k;
        document.documentElement.dataset.cutText = '';
      }
      setVar('--cut-carry', `translate(${px(tx)}, ${px(ty)}) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`);
      if (c.slot === 'title') {
        // a title runs on the clock its holes run on (route.css, --cut-e): where it starts, from where it lands
        setVar('--cut-tx', px(tx)); setVar('--cut-ty', px(ty)); setVar('--cut-sx', sx.toFixed(4)); setVar('--cut-sy', sy.toFixed(4));
        document.documentElement.dataset.cutCarry = '';
      }
      // both pages open a soft hole under it as it goes, so it never flies over figures or rows
      if (c.slot === 'title' && next) holes(c.box, b, page, next);
    }
  }
  if (cut.dir > 0) memory = matched ? { list: nav.from, detail: nav.to, slot: matched } : null;
}

/**
 * The soft hole that travels with the title (DESIGN.md section 6), on the page it leaves and on the page it reaches.
 * The title's faces are boxes that move and scale on one clock (--cut-e, ease.weight over the cut): every edge of
 * them is a straight line between where it starts and where it lands, at e. So the hole is the title's box carried
 * from the one to the other at the same e, plus a soft 8 px (route.css), as a mask on each picture, worked out in the
 * same frame as the title's own place: it is under the title at every frame, and only what the title covers is
 * hidden, never a band along its path. Each picture's mask is set in its own frame (the box of the page it shows).
 */
function holes(from: DOMRect, to: DOMRect, left: DOMRect, reached: DOMRect) {
  if (!(from.width > 0 && from.height > 0 && to.width > 0 && to.height > 0)) return;
  const put = (k: 'o' | 'i', page: DOMRect) => {
    setVar(`--h${k}-x0`, px(from.left - page.left)); setVar(`--h${k}-y0`, px(from.top - page.top));
    setVar(`--h${k}-w0`, px(from.width)); setVar(`--h${k}-h0`, px(from.height));
    setVar(`--h${k}-x1`, px(to.left - page.left)); setVar(`--h${k}-y1`, px(to.top - page.top));
    setVar(`--h${k}-w1`, px(to.width)); setVar(`--h${k}-h1`, px(to.height));
  };
  put('o', left);
  put('i', reached);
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

/** Arrival animations finish on the spot: the page is complete behind the edge. Only the page reached is asked (the
 *  pages kept off stage hold animations of their own that are not this cut's business), and only once everything
 *  else in the cut's update has been done, so the one style pass it needs is the frame's own. */
function settle(root: Element | null) {
  if (!root || typeof root.getAnimations !== 'function') return;
  for (const a of root.getAnimations({ subtree: true })) {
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
const MARKS = ['cut', 'cutDir', 'cutEdge', 'cutBar', 'cutPage', 'cutPhase', 'cutOver', 'cutLone', 'cutText', 'cutCarry', 'cutHole'] as const;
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
    // the app itself, the cut's own layers and anything that draws nothing are passed over before any style is read
    if (!(el instanceof HTMLElement) || el.id === 'root' || el === edge || el.classList.contains('cut-line') || el.classList.contains('cut-ghost') || NOT_DRAWN.has(el.tagName)) continue;
    if (getComputedStyle(el).position === 'fixed' && onScreen(el)) return el;
  }
  return null;
}
const NOT_DRAWN = new Set(['SCRIPT', 'STYLE', 'LINK', 'NOSCRIPT', 'TEMPLATE', 'META'])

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
/** A still of `page` where it stands: a copy out of reach of React, the store and the scroll, laid over the screen. */
function stillOf(page: HTMLElement | null): HTMLElement | null {
  if (!page) return null;
  const box = page.getBoundingClientRect();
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
  // a page cut with its tab bar (into or out of a focus screen) is covered whole; otherwise the bar stays live above
  if (page.hasAttribute('data-shell')) ghost.classList.add('is-cover');
  document.body.appendChild(ghost);
  return ghost;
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
  try { commit(); settle(which()); } finally { committing = false; }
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
  ghostRun = animate(0, 1, { duration: cutSeconds(cut.kind), ease: [...cutEase(cut.kind)] as [number, number, number, number], onUpdate: draw, onComplete: () => ghostEnd?.() });
}
// ---- taps during a cut. While a view transition runs, the browser hit-tests nothing but the root: every tap lands
// on <html>, whatever is drawn under the finger. The page under the snapshots is live and laid out, so the tap is
// found here by geometry and given to the control it was meant for: its press shows on pointerdown and its click
// runs on pointerup (a tab starts its own move, which finishes this one: runCut). A browser that hit-tests the page
// itself never reaches this: the tap's target is then not <html>. ----
const TAP_SLOP = 10;
let tapOn: { el: HTMLElement; x: number; y: number; id: number } | null = null;
let tapsReady = false;
/** The control under (x, y) on the live page: the tab bar and the rail first, then the page being revealed. */
function controlAt(x: number, y: number): HTMLElement | null {
  // the tab bar and the rail first, then the page being revealed; pages kept off stage are never searched (measuring
  // them would force the layout the browser skips for them)
  const roots = [...document.querySelectorAll<HTMLElement>('[data-cut-hold]'), stage()];
  for (const root of roots) {
    if (!root) continue;
    let best: HTMLElement | null = null, area = Infinity;
    for (const el of root.querySelectorAll<HTMLElement>(PRESSABLE)) {
      const r = el.getBoundingClientRect();
      if (!(r.width > 0 && r.height > 0 && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom)) continue;
      // the innermost wins (a button inside a row)
      if (r.width * r.height <= area) { best = el; area = r.width * r.height; }
    }
    if (best) return best;
  }
  return null;
}
function installTaps() {
  if (tapsReady || typeof window === 'undefined') return;
  tapsReady = true;
  window.addEventListener('pointerdown', (e) => {
    if (!live || e.target !== document.documentElement || e.button > 0) return;
    const el = controlAt(e.clientX, e.clientY);
    if (!el || (el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true') return;
    tapOn = { el, x: e.clientX, y: e.clientY, id: e.pointerId };
    // the control gets its own pointerdown, so everything that answers one runs as for any tap: its press
    // (press.ts), and the page a tab leads to starts being built (Shell.tsx, prepareMove)
    try {
      el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, composed: true, clientX: e.clientX, clientY: e.clientY,
        pointerId: e.pointerId, pointerType: e.pointerType, isPrimary: e.isPrimary, button: 0, buttons: 1 }));
    } catch { el.setAttribute('data-pressed', ''); }
  }, { capture: true, passive: true });
  window.addEventListener('pointerup', (e) => {
    const t = tapOn;
    tapOn = null;
    if (!t || e.pointerId !== t.id) return;
    if (Math.hypot(e.clientX - t.x, e.clientY - t.y) <= TAP_SLOP && t.el.isConnected) t.el.click();
  }, { capture: true, passive: true });
  window.addEventListener('pointercancel', () => { tapOn = null; }, { capture: true, passive: true });
}

/**
 * Run one route change. `commit` swaps the page (synchronously) and sets the scroll; it is called once for the
 * newest move, inside the transition's update callback when there is one, so the old page is captured as it was
 * when it was tapped. A cut already running is finished on the spot: taps never queue.
 */
export function runCut(cut: Cut, commit: () => void, nav: CutNav) {
  installTaps();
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
    // reduced motion: a true cross-fade. A still of the page you leave stands over the page you reach, which is whole
    // underneath from the first frame, and the still fades out at `fast`. No frame is ever empty.
    const fade = reduced && !still ? stillOf(nav.bar ? stage() : shell() ?? stage()) : null;
    committing = !still;
    try { commit(); if (!still) settle(nav.bar ? stage() : shell() ?? stage()); } finally { committing = false; }
    if (fade) {
      const a = typeof fade.animate === 'function' ? fade.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms.fast, easing: 'linear', fill: 'forwards' }) : null;
      if (a) a.finished.then(() => fade.remove(), () => fade.remove()); else fade.remove();
    }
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
      // the name passes from the page you left to the page you reached
      root.dataset.cutPhase = 'in';
      const next = root.dataset.cutPage === 'shell' ? shell() : stage();
      const nb = next?.getBoundingClientRect() ?? null;
      if (nb) setClip('in', nb, cut.dir > 0, f);
      if (over?.isConnected) root.dataset.cutOver = 'held';
      land(cut, nav, carried, f, box, nb);
      settle(next);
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
const OnStageNow = createContext(true);
/**
 * False while the page this is called from is being prepared off screen for its cut; true once it is the page on
 * screen (and always true outside a page). Anything that plays an arrival decides whether to play it only once
 * this is true: `const on = useOnStage(); useLayoutEffect(() => { if (!on) return; ... }, [on])`.
 * It turns true inside the cut that brings the page on stage, and false once the cut that takes it away is over (so
 * a page left is never rendered again under the edge).
 */
export const useOnStage = () => useContext(OnStage);
/** The same, but turning false inside the cut that takes the page away: for what must leave with its page at once
 *  (a sheet drawn over it). */
export const useOnStageNow = () => useContext(OnStageNow);

/**
 * A page in the stack: the one on screen (`stage`), the one being prepared for the next cut (`ahead`), or one kept
 * mounted off screen (`kept`: a tab visited before, standing for its next visit, or a page on its way out, which goes
 * once the app is idle). A kept page is skipped by the browser's style and layout (route.css, content-visibility) and
 * is never measured; when a move asks for it, it is made `ahead` (laid out again where it will stand, unseen) and the
 * cut only swaps it in.
 */
export type StackPage = { id: string; node: ReactNode; role: 'stage' | 'ahead' | 'kept'; onReady?: () => void };

const ROLE = {
  stage: { 'data-route-stage': '', className: 'relative' },
  ahead: { 'data-route-ahead': '', className: 'route-ahead', 'aria-hidden': true },
  kept: { 'data-route-kept': '', className: 'route-kept', 'aria-hidden': true },
} as const;

/**
 * Tells whoever is waiting that the page above it is standing: in the document, styled and laid out where it will
 * stand. That is done in a task of its own right after the commit (a read of the layout does it), so the cut that
 * follows starts on a page whose own work is done and its first frames carry nothing but the swap. The task is posted
 * on a message channel, not a timer or a frame: a browser holds timers back for the first 100 ms of a touch (in case
 * it becomes a scroll), and may draw no frame then either, and that is exactly when a finger on a tab is preparing
 * the page. A page prepared ahead of its click has said so long before the finger lifts.
 */
function Ready({ then }: { then: () => void }) {
  const cb = useRef(then);
  cb.current = then;
  useLayoutEffect(() => {
    let live = true, laid = false;
    const ch = new MessageChannel();
    // two tasks: the first lays the page out, the second says so (and the cut that may follow starts in a task of its own)
    ch.port1.onmessage = () => {
      if (!live) return;
      if (!laid) { laid = true; void document.body.offsetWidth; ch.port2.postMessage(null); return; }
      ch.port1.close();
      cb.current();
    };
    ch.port2.postMessage(null);
    return () => { live = false; ch.port1.close(); };
  }, []);
  return null;
}

/**
 * The pages. Normally the page on screen, and the tabs visited before, kept mounted off screen. While a move is being
 * prepared the page it is headed for is `ahead`: mounted behind the page on screen, unseen, at the same width, in a
 * transition React can spread over as many frames as it needs (from the finger's pointerdown: router.ts,
 * prepareMove), or, for a kept page, simply let back into style and layout. When it stands the cut starts, and its
 * update only swaps which page is the stage: nothing is rendered or laid out under the edge. A page keeps its place and
 * its state when it goes from prepared to on screen, and from on screen to kept. The cut itself is drawn on snapshots,
 * never on these elements; the stage's empty first child holds the new page's place in the paint order. All the pages
 * share one grid cell, so a page is laid out off screen exactly as it will stand.
 */
export function RouteStack({ pages }: { pages: StackPage[] }) {
  return <div className="route-stack">{pages.map((p) => <Page key={p.id} page={p} />)}</div>;
}

function Page({ page: p }: { page: StackPage }) {
  const stage = p.role === 'stage';
  // On stage at once; off stage once the cut that takes the page away is over. Whatever the page left has to say about
  // leaving (a figure's state, an arrival given up) is said on a still screen: nothing is rendered between the cut's
  // update and the picture the browser takes of the new page, which would hold that picture back by a frame.
  const [told, setTold] = useState(stage);
  useEffect(() => {
    if (stage === told) return;
    return afterCut(() => startTransition(() => setTold(stage)));
  }, [stage, told]);
  return (
    <div {...ROLE[p.role]}>
      {/* every page has its slot from the start, so making a page the stage adds nothing to the document (an element
          added there would restyle the page inside the cut); only the stage's slot is ever named (route.css) */}
      <i data-cut-slot aria-hidden="true" />
      <OnStageNow.Provider value={stage}>
        <OnStage.Provider value={stage || told}>{p.node}</OnStage.Provider>
      </OnStageNow.Provider>
      {p.role === 'ahead' && p.onReady ? <Ready then={p.onReady} /> : null}
    </div>
  );
}
