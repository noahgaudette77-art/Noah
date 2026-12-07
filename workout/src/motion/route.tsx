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
import { applyFold, hasFold, isFolded, planFold, unfoldBand, unlockFold } from './fold';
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
/** takes down, now, the pages a move to `to` will not keep (App.tsx): the tabs kept off screen, when `to` is the
 *  session or the summary. Called inside the cut, once the page left has been captured, in a task of its own. */
let shedder: ((to: string) => boolean) | null = null;
/** `f` takes the pages down and says whether it took any */
export function setShedder(f: ((to: string) => boolean) | null) { shedder = f; }
// the next page is being prepared off screen for its cut (RouteStack): to that page, the cut has already begun
let staging = false;
export function setStaging(v: boolean) { staging = v; }
// A page that cannot be prepared before its cut (the session, the summary: their state is made in the cut) is mounted
// in the cut's update. It is not rendered there in one go: the swap mounts its frame, and its content is rendered in
// slices (a React transition) while the browser draws nothing (the page left stays on the glass); the update reads it
// once it stands (Page, Built). `deferBuild` is set while the swap commits; `build` is the page being built.
let deferBuild = false;
let build: { done: Promise<void>; finish: () => void } | null = null;
/** True while a cut is mounting its page: `initial={cutting() ? false : {...}}` skips an entrance under the edge. */
export const cutting = () => committing || staging || build !== null;

// ---- when the running cut is over. Nothing plays an arrival under the edge (a figure rolling, a line drawing, the
// wall changing its light): it waits for the edge to pass, then plays on a still page. ----
/** performance.now() at which the running cut's edge will have passed; 0 when no cut is running */
let edgeAt = 0;
const afterwards = new Set<() => void>();
const nowMs = () => (typeof performance === 'undefined' ? Date.now() : performance.now());
/** `f` in a task of its own, as soon as the browser can: posted on a message channel, never a timer (a browser holds
 *  timers back during a touch) and never a frame (no frame is drawn while a cut's update is pending) */
export function nextTask(f: () => void) {
  if (typeof MessageChannel === 'undefined') { setTimeout(f, 0); return; }
  const ch = new MessageChannel();
  ch.port1.onmessage = () => { ch.port1.close(); f(); };
  ch.port2.postMessage(null);
}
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
  unfoldSoon();
}

// ---- the page on screen gets back what was set aside below its fold for the cut (fold.ts), once the cut is over and
// the app is idle, or as soon as the page starts to scroll, whichever comes first (a tap alone does not: a tab tapped
// right after a cut would pay for it in its own task) ----
let unfoldCancel: (() => void) | null = null;
function unfoldSoon() {
  unfoldCancel?.();
  unfoldCancel = null;
  if (typeof window === 'undefined' || !hasFold(stage())) return;
  let over = false;
  const INPUTS = ['wheel', 'keydown', 'scroll', 'touchmove', 'pointermove'] as const;
  const ric = typeof window.requestIdleCallback === 'function' && typeof window.cancelIdleCallback === 'function';
  const go = (e?: Event) => {
    // a finger or a pointer that only rests (or a hover) is not a scroll yet
    if (e && (e.type === 'pointermove' || e.type === 'touchmove') && !downs.size) return;
    if (over) return;
    stop();
    unlockFold(stage());
  };
  const idle = ric ? window.requestIdleCallback(() => go(), { timeout: 400 }) : window.setTimeout(() => go(), 250);
  for (const k of INPUTS) window.addEventListener(k, go, { capture: true, passive: true });
  const stop = () => {
    over = true;
    if (ric) window.cancelIdleCallback(idle); else clearTimeout(idle);
    for (const k of INPUTS) window.removeEventListener(k, go, { capture: true });
    if (unfoldCancel === stop) unfoldCancel = null;
  };
  unfoldCancel = stop;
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
/** on screen once the page has been scrolled by `dy` more (a page prepared for its cut is read at the scroll of the page
 *  on screen, and opens at its own) */
const onScreen = (el: Element, dy = 0) => {
  // a part set aside below the fold (fold.ts) is out of sight, and measuring it would style and lay it out
  if (isFolded(el)) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && r.bottom + dy > 0 && r.top + dy < innerHeight && r.right > 0 && r.left < innerWidth;
};
const nearTap = (el: Element) => {
  const r = el.getBoundingClientRect();
  return Math.hypot(Math.max(r.left - lastTap.x, 0, lastTap.x - r.right), Math.max(r.top - lastTap.y, 0, lastTap.y - r.bottom));
};
/** the tagged sources on a page (the one on stage unless told) that lead to `to`, nearest the tap first (pages kept off
 *  stage are never searched: their layout is skipped, and measuring them would force it) */
function sources(slot: SharedSlot, to: string, root: HTMLElement | null = stage(), dy = 0) {
  if (!root) return [];
  return [...root.querySelectorAll<HTMLElement>('[data-shared-src]')]
    .filter((el) => el.dataset.sharedSrc === `${slot}|${to}` && onScreen(el, dy))
    .sort((a, b) => nearTap(a) - nearTap(b));
}
function landing(slot: SharedSlot, root: HTMLElement | null = stage(), dy = 0) {
  if (!root) return null;
  for (const sel of [`[data-shared="${slot}"]`, ...(LANDING[slot] ?? [])]) {
    const el = [...root.querySelectorAll<HTMLElement>(sel)].find((n) => onScreen(n, dy));
    if (el) return el;
  }
  return null;
}
/** a box `dy` px further down the screen */
const moved = (r: DOMRect, dy: number) => (dy ? new DOMRect(r.left, r.top + dy, r.width, r.height) : r);

/** a line of type's cap height and the distance from its box's top to its baseline, in px */
type Face = { cap: number; base: number };
type Carry = { slot: SharedSlot; el: HTMLElement; box: DOMRect; face: Face | null; /** the opacity it is seen at: a row being pressed is one level darker */ alpha: number };
/** the opacity `el` is seen at on its page: its own times every element's around it (a row being pressed dims) */
function seenAt(el: HTMLElement) {
  let a = 1;
  for (let n: Element | null = el; n && !n.hasAttribute('data-route-stage'); n = n.parentElement) a *= Number(getComputedStyle(n).opacity) || 0;
  return a;
}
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
  const carry = (slot: SharedSlot, el: HTMLElement): Carry => {
    if (slot === 'title') letUp(el);
    return { slot, el, box: el.getBoundingClientRect(), face: slot === 'title' ? faceOf(el) : null, alpha: slot === 'title' ? seenAt(el) : 1 };
  };
  if (nav.shared !== 'none' && cut.kind !== 'tab' && cut.kind !== 'none') {
    if (cut.dir > 0) {
      for (const slot of SLOTS) {
        const el = want(slot) ? pending.get(slot) ?? sources(slot, nav.to)[0] : null;
        if (el && el.isConnected) { out = carry(slot, el); break; }
      }
    } else if (memory && memory.detail === nav.from && memory.list === nav.to && want(memory.slot)) {
      const el = landing(memory.slot);
      if (el) out = carry(memory.slot, el);
    }
  }
  pending.clear();
  if (out) wear(out.el, sharedName(out.slot));
  return out;
}
/**
 * The row a title leaves from has done its confirming (pressed, it is a little smaller and one level darker) and
 * comes back up as the cut takes it: its press is let go and its transitions finished before its box is read, so the
 * title is captured, and starts, exactly where its row shows it. (A title captured inside a row still scaled by its
 * press is drawn off its box by that scale's offset.)
 */
function letUp(el: HTMLElement) {
  if (typeof el.getAnimations !== 'function') return;
  for (let n: Element | null = el; n && !n.hasAttribute('data-route-stage'); n = n.parentElement) {
    if (n.hasAttribute('data-pressed')) n.removeAttribute('data-pressed');
    for (const a of n.getAnimations()) if (typeof CSSTransition !== 'undefined' && a instanceof CSSTransition) done(a);
  }
}
/** Where a traveller lands: the element, its box on screen once the new page is in, and the face it wears there. */
type Landing = { el: HTMLElement; box: DOMRect; face: Face | null };
/**
 * Where the one thing that travels will land, read before the cut on the page prepared for it (RouteStack: laid out
 * unseen, exactly where it will stand), so the cut's update reads no layout. `dy`: how far the page will scroll by when
 * it opens (the box is moved by it in the update, once the scroll it opens at is known). Null when the page reached is
 * not standing yet (a move that mounts its page in the update: the session, the summary, a page whose code was late):
 * the update then finds and reads it itself.
 */
function aim(cut: Cut, nav: CutNav, c: Carry | null, dy: number): (Landing & { page: HTMLElement }) | null {
  if (!c) return null;
  const page = document.querySelector<HTMLElement>('[data-route-ahead]');
  if (!page || page.dataset.routePath !== nav.to || !standing.has(page)) return null;
  const el = cut.dir > 0 ? landing(c.slot, page, dy) : sources(c.slot, nav.from, page, dy)[0];
  if (!el) return null;
  // an arrival still running on it (one that started after the page was declared standing) would put it below its place
  finishOn(el);
  return { el, box: el.getBoundingClientRect(), face: c.face ? faceOf(el) : null, page };
}
/** After the new page is in: hand the name to its counterpart, so the two are one element across the cut. `page` and
 *  `next` are the boxes of the page left and the page reached (each picture's own frame). `at`: where it lands, read
 *  before the cut (aim), or null to find it on the page now on stage and read it here. Every rectangle the carry and
 *  both holes are made of is one of two: where it leaves (lift) and where it lands. */
function land(cut: Cut, nav: CutNav, c: Carry | null, f: Frame, page: DOMRect, next: DOMRect | null, at: Landing | null) {
  if (c) bare(c.el);
  plan(cut, nav, c, f, page, next, at).touch();
}
/**
 * Landing in two parts: the geometry, worked out and written (setVar) now, and what it does to the document (the name
 * handed on, the marks on <html>, the Start bar raised), returned as `touch`, which must run once the page left has been
 * captured (in the swap), after the name has come off the thing that left (bare). Where the landing was read before the
 * cut (aim, on a page prepared for it), the geometry is worked out before the cut too, with everything else the cut
 * writes, and the swap only touches the document. `names`: the values written here.
 */
function plan(cut: Cut, nav: CutNav, c: Carry | null, f: Frame, page: DOMRect, next: DOMRect | null, at: Landing | null): { touch: () => void; names: string[] } {
  let matched: SharedSlot | null = null;
  const marks: (() => void)[] = [];
  const names: string[] = [];
  const put = (name: string, value: string) => { setVar(name, value); names.push(name); };
  if (c) {
    let here = at;
    if (!here) {
      const el = cut.dir > 0 ? landing(c.slot) : sources(c.slot, nav.from)[0];
      // measured where it will stand: an arrival on it (a page mounted in this update) is finished first
      if (el) { finishOn(el); here = { el, box: el.getBoundingClientRect(), face: c.face ? faceOf(el) : null }; }
    }
    if (!here) {
      // nowhere to land: it stays where it was and is cut away with the page it belongs to
      marks.push(() => { document.documentElement.dataset.cutLone = c.slot; });
      setClip('lone', c.box, cut.dir < 0, f, put);
    } else {
      const { el, box: b, face: to } = here;
      marks.push(() => {
        // the Start button lands where it stands: the bar it becomes waits in the Start bar's slot, and settles after
        if (c.slot === 'start') raise(el, b.top - c.box.top);
        wear(el, sharedName(c.slot));
      });
      matched = c.slot;
      // where it starts, measured from where it lands (transform only). The browser stands the group on whole device
      // pixels, so the start is measured from there: the face it leaves then starts on its own pixels, not a fraction off
      const dpr = window.devicePixelRatio || 1;
      const snap = (v: number) => Math.round(v * dpr) / dpr;
      const gx = snap(b.left), gy = snap(b.top), ox = Math.floor(c.box.left * dpr + 0.001) / dpr, oy = snap(c.box.top);
      let tx = ox - gx, ty = oy - gy, sx = c.box.width / b.width, sy = c.box.height / b.height;
      if (c.face && to && to.cap > 0) {
        // one baseline, one cap height: the group is scaled so the two faces' capitals match, and the face it leaves
        // is drawn at its own size inside it (its box divided by that scale), its baseline on the other's
        const k = c.face.cap / to.cap;
        put('--cut-old-w', px(c.box.width / k));
        put('--cut-old-h', px(c.box.height / k));
        put('--cut-old-top', px(to.base - c.face.base / k));
        // the face it leaves starts as it was seen in its row (pressed, it is one level darker), so the first frame is
        // the row exactly
        if (c.alpha < 0.999) put('--cut-old-a', c.alpha.toFixed(3));
        ty = oy - gy - k * to.base + c.face.base; sx = sy = k;
        marks.push(() => { document.documentElement.dataset.cutText = ''; });
      }
      put('--cut-carry', `translate(${px(tx)}, ${px(ty)}) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`);
      if (c.slot === 'title') {
        // a title runs on the clock its holes run on (route.css, --cut-e): where it starts, from where it lands
        put('--cut-tx', px(tx)); put('--cut-ty', px(ty)); put('--cut-sx', sx.toFixed(4)); put('--cut-sy', sy.toFixed(4));
        marks.push(() => { document.documentElement.dataset.cutCarry = ''; });
      }
      // both pages open a soft hole under it as it goes, so it never flies over figures or rows: from the slot it leaves
      // to the slot it lands in, on the title's own clock, each in its own picture's frame
      if (c.slot === 'title' && next && holes(c.box, b, page, next, put)) marks.push(() => { document.documentElement.dataset.cutHole = ''; });
    }
  }
  return {
    names,
    touch: () => {
      for (const m of marks) m();
      if (cut.dir > 0) memory = matched ? { list: nav.from, detail: nav.to, slot: matched } : null;
    },
  };
}

/**
 * The soft hole that travels with the title (DESIGN.md section 6), on the page it leaves and on the page it reaches.
 * The title's faces are boxes that move and scale on one clock (--cut-e, ease.weight over the cut): every edge of
 * them is a straight line between where it starts and where it lands, at e. So the hole is the title's box carried
 * from the one to the other at the same e, plus a soft 8 px (route.css), as a mask on each picture, worked out in the
 * same frame as the title's own place: it is under the title at every frame, and only what the title covers is
 * hidden, never a band along its path. Each picture's mask is set in its own frame (the box of the page it shows).
 */
function holes(from: DOMRect, to: DOMRect, left: DOMRect, reached: DOMRect, write: (name: string, value: string) => void = setVar): boolean {
  if (!(from.width > 0 && from.height > 0 && to.width > 0 && to.height > 0)) return false;
  const put = (k: 'o' | 'i', page: DOMRect) => {
    write(`--h${k}-x0`, px(from.left - page.left)); write(`--h${k}-y0`, px(from.top - page.top));
    write(`--h${k}-w0`, px(from.width)); write(`--h${k}-h0`, px(from.height));
    write(`--h${k}-x1`, px(to.left - page.left)); write(`--h${k}-y1`, px(to.top - page.top));
    write(`--h${k}-w1`, px(to.width)); write(`--h${k}-h1`, px(to.height));
  };
  put('o', left);
  put('i', reached);
  return true;
}

/**
 * The session's bar (the closest [data-cut-raise] around the Start button's counterpart, or the counterpart itself)
 * waits raised in the slot the Start button stands in, so the button never travels over the tab bar; once the cut
 * is over it settles down to its own slot on the weight curve (base). route.css draws both states.
 *
 * Until it has settled it is the Start button landing, not yet the session's bar: it takes no tap. Its controls are
 * inert and say they are disabled, so a quick second tap on Start (in the gym, a habit) lands on the bar's own box and
 * does nothing, instead of logging a set that was never lifted. It keeps its lit look: nothing about it is disabled
 * but the tap. Both come off in the callback that takes `data-arrive` away. `dy`: how far below the Start button's
 * slot its own slot is (worked out by whoever measured the two).
 */
function raise(el: HTMLElement, dy: number) {
  const bar = el.closest<HTMLElement>('[data-cut-raise], .ses-bar') ?? el;
  if (!(dy > 0.5)) return;
  bar.style.setProperty('--cut-raise', px(dy));
  bar.setAttribute('data-arrive', 'raised');
  const open = shut(bar);
  afterCut(() => {
    if (!bar.isConnected) return;
    bar.setAttribute('data-arrive', 'settle');
    window.setTimeout(() => {
      if (bar.getAttribute('data-arrive') !== 'settle') return;
      bar.removeAttribute('data-arrive');
      bar.style.removeProperty('--cut-raise');
      open();
    }, ms.base + ms.instant);
  });
}
/** what each control shut by `shut` said about itself before (its aria-disabled), so it can be given back */
const shutters = new WeakMap<HTMLElement, () => void>();
/** The controls in `bar` take no tap (inert) and say so (aria-disabled), until the returned function is called. A bar
 *  that is shut already stays shut under the one opener. */
function shut(bar: HTMLElement): () => void {
  const was = shutters.get(bar);
  if (was) return was;
  const ctrls = bar.matches(PRESSABLE) ? [bar] : [...bar.querySelectorAll<HTMLElement>(PRESSABLE)];
  const before = ctrls.map((c) => [c, c.getAttribute('aria-disabled')] as const);
  for (const c of ctrls) { c.inert = true; c.setAttribute('aria-disabled', 'true'); }
  const open = () => {
    if (shutters.get(bar) !== open) return;
    shutters.delete(bar);
    for (const [c, a] of before) {
      c.inert = false;
      // given back as it was, unless the page has said something else about it since
      if (c.getAttribute('aria-disabled') === 'true') { if (a === null) c.removeAttribute('aria-disabled'); else c.setAttribute('aria-disabled', a); }
    }
  };
  shutters.set(bar, open);
  return open;
}
/** a control landing from a cut: the Start button becoming the session's bar (raise) */
const LANDING_NOW = "[data-arrive='raised'], [data-arrive='settle']";

const isArrival = (a: Animation) => typeof CSSAnimation !== 'undefined' && a instanceof CSSAnimation && ARRIVALS.has(a.animationName);
const done = (a: Animation) => { try { a.finish(); } catch { /* an endless one */ } };
/** Arrival animations finish on the spot: the page is complete behind the edge. A page built off screen plays none
 *  (route.css, [data-cut-arrived]), so its cut never sweeps it; this sweep is for a page mounted inside the cut's
 *  update (the session, the summary, a page whose code was late), once everything else in it has been done, so the one
 *  style pass it needs is the frame's own. */
function settle(root: Element | null) {
  if (!root || typeof root.getAnimations !== 'function') return;
  for (const a of root.getAnimations({ subtree: true })) if (isArrival(a)) done(a);
}
/** What decides where an element stands, finished: the arrivals and transitions (a row letting go of its press) on it
 *  and on the elements around it, up to its page. */
function finishOn(el: Element) {
  if (typeof el.getAnimations !== 'function') return;
  for (let n: Element | null = el; n && !n.hasAttribute('data-route-stage') && !n.hasAttribute('data-route-ahead'); n = n.parentElement) {
    for (const a of n.getAnimations()) if (isArrival(a) || (typeof CSSTransition !== 'undefined' && a instanceof CSSTransition)) done(a);
  }
}
/** the pages prepared for a cut that stand (laid out where they will stand): Ready adds them */
const standing = new WeakSet<Element>();

// ---- what a running cut leaves on <html>, and takes away again ----
// The geometry is read by the snapshots, which are pseudo-elements of <html>. It is not written to <html>'s own
// style: any change there restyles every element in the document (about 45 ms on a slow phone, three times a cut).
// It goes into one rule that matches the root of the snapshots alone, and every snapshot inherits it from there: set
// on each of them instead, every one of the thirty-odd pseudo-elements a cut makes would carry its own copy of some
// forty values, and styling them was a long task's worth of work on a slow phone.
//
// That rule is a style sheet, and a change to a style sheet costs more than itself: the browser rebuilds its rules, and
// the next whole-document restyle (a cut restyles the whole document as it starts and again as it ends) styles every
// element from scratch instead of from what it had learned. So a cut writes its values in one batch, at the start of its
// update (the snapshots that read them are made after that, never before), and leaves them written once it is over (they
// style the snapshots alone, which are gone by then): the values of the last cut that this one does not set go with that
// batch. Where the page reached was prepared for the cut and opens at the top, everything is worked out before the cut
// (plan), so that batch is the cut's only write: both whole-document restyles meet rules the browser already knows.
const SNAPSHOTS = 'html::view-transition';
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
/** worked out, not written yet */
const unwritten = new Map<string, string>();
/** in the rule now, written by this cut */
const written = new Set<string>();
/** in the rule now, written by an earlier cut: taken away with this cut's first write, unless it writes them again */
const stale = new Set<string>();
const px = (n: number) => `${n.toFixed(2)}px`;
function setVar(name: string, value: string) { unwritten.set(name, value); }
/** write what has been worked out, in one batch (see above) */
function flushVars() {
  if (!unwritten.size && !stale.size) return;
  const v = vars();
  for (const name of stale) if (!unwritten.has(name)) v.removeProperty(name);
  stale.clear();
  for (const [name, value] of unwritten) { v.setProperty(name, value); written.add(name); }
  unwritten.clear();
}
/** a new cut: what the last one wrote becomes stale, and anything it had not written yet is dropped */
function newCut() {
  unwritten.clear();
  for (const name of written) stale.add(name);
  written.clear();
}
/** values written by a plan that turned out not to apply: taken away now */
function unwrite(names: string[]) {
  if (!names.length) return;
  const v = vars();
  for (const name of names) { unwritten.delete(name); if (written.delete(name)) v.removeProperty(name); }
}
// The page reached is held out of style while the browser captures the page left (runCut): let back in at the swap,
// or here when a newer move takes over first.
let held: HTMLElement | null = null;
function letIn() {
  const el = held;
  held = null;
  if (!el) return;
  el.style.removeProperty('content-visibility');
  if (!el.getAttribute('style')) el.removeAttribute('style');
}
/** `over`: the cut is over (its values stay written, see above); otherwise a new cut or a move without one begins */
function clear(over = false) {
  letIn();
  const root = document.documentElement;
  for (const k of MARKS) delete root.dataset[k];
  if (!over) newCut();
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
// right. The whole edge is on screen from the first frame: a forward cut starts with its foot on the column's left side
// (X = x0 + D: a wedge of the new page, D wide at the top, is already showing) and ends with its foot on the right side;
// a back cut starts with its head on the right side and ends with it on the left. So the first frame of every cut shows
// the edge and the wedge behind it, and the edge travels the column's width. ----
const TAN = Math.tan((CUT_ANGLE * Math.PI) / 180);
const lean = () => innerHeight * TAN;
/** where X starts and ends for a cut across the column `box` (the page's own: the whole screen on a phone) */
function sweep(cut: Cut, box: DOMRect): [number, number] {
  const x0 = Math.max(0, box.left), w = Math.min(innerWidth, box.right) - x0, D = lean();
  return cut.dir > 0 ? [x0 + D, x0 + w + D] : [x0 + w, x0];
}
type Frame = { M: number; BIG: number; TALL: number };
/** A clipper hangs from a pivot M above the screen and is big enough to cover it at any point of the sweep. */
const frame = (): Frame => ({ M: innerWidth + innerHeight, BIG: 2 * (innerWidth + innerHeight), TALL: 3 * innerHeight + 2 * innerWidth });
/**
 * Place one snapshot behind its clipper. `box` is the captured element on screen; `left` keeps what lies left of
 * the edge (otherwise what lies right of it). Everything is measured from the element's own corner, which is where
 * the browser puts its group, so nothing depends on how the viewport maps to the snapshot.
 */
function setClip(key: 'out' | 'in' | 'over' | 'lone', box: DOMRect, left: boolean, f: Frame, write: (name: string, value: string) => void = setVar) {
  write(`--cut-${key}-l`, px(left ? -f.BIG - box.left : -box.left));
  write(`--cut-${key}-t`, px(-f.M - box.top));
  write(`--cut-${key}-o`, left ? '100% 0' : '0 0');
  write(`--cut-${key}-il`, px(left ? f.BIG + box.left : box.left));
  write(`--cut-${key}-it`, px(f.M + box.top));
  write(`--cut-${key}-iw`, px(box.width));
  write(`--cut-${key}-io`, `${px(-box.left)} ${px(-f.M - box.top)}`);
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
  const [from, to] = sweep(cut, box);
  const D = lean();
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
const within = (r: DOMRect, x: number, y: number) => r.width > 0 && r.height > 0 && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
/** The control under (x, y) on the live page: the tab bar and the rail first, then the page being revealed. */
function controlAt(x: number, y: number): HTMLElement | null {
  // a control still landing from the cut (the Start button becoming the session's bar) takes no tap, and neither does
  // anything it stands over: the tap goes nowhere
  for (const el of document.querySelectorAll<HTMLElement>(LANDING_NOW)) if (within(el.getBoundingClientRect(), x, y)) return null;
  // the tab bar and the rail first, then the page being revealed; pages kept off stage are never searched (measuring
  // them would force the layout the browser skips for them)
  const roots = [...document.querySelectorAll<HTMLElement>('[data-cut-hold]'), stage()];
  for (const root of roots) {
    if (!root) continue;
    let best: HTMLElement | null = null, area = Infinity;
    for (const el of root.querySelectorAll<HTMLElement>(PRESSABLE)) {
      if (isFolded(el)) continue;
      const r = el.getBoundingClientRect();
      if (!within(r, x, y) || el.closest(`[inert], ${LANDING_NOW}`)) continue;
      // the innermost wins (a button inside a row)
      if (r.width * r.height <= area) { best = el; area = r.width * r.height; }
    }
    if (best) return best;
  }
  return null;
}

// ---- a finger already down when the page changes under it. A press that began on the page being left (Hold to
// finish, which finishes with the finger still down; a Start held) must not end on the page reached: its pointerup and
// the click after it would land on whatever stands there (Done, in the slot Hold to finish was in). Every pointer down
// when a cut starts is noted; its pointerup and the click that follows are swallowed once, wherever they land, so the
// page reached takes taps only from a fresh pointerdown. ----
const downs = new Set<number>();
const swallowed = new Set<number>();
/** until when (performance.now) the click that follows a swallowed pointerup is swallowed too */
let eatClick = 0;
function holdPointers() { for (const id of downs) swallowed.add(id); }

function installTaps() {
  if (tapsReady || typeof window === 'undefined') return;
  tapsReady = true;
  window.addEventListener('pointerdown', (e) => {
    downs.add(e.pointerId);
    swallowed.delete(e.pointerId);
    // a fresh press: whatever click comes now is its own
    eatClick = 0;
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
    downs.delete(e.pointerId);
    if (swallowed.delete(e.pointerId)) {
      // it began on a page that is gone: it reaches nothing on this one (the listeners on window still hear it, so the
      // press it began is let go), and neither does its click
      e.stopPropagation();
      eatClick = nowMs() + 1000;
      if (tapOn?.id === e.pointerId) tapOn = null;
      return;
    }
    const t = tapOn;
    tapOn = null;
    if (!t || e.pointerId !== t.id) return;
    if (Math.hypot(e.clientX - t.x, e.clientY - t.y) <= TAP_SLOP && t.el.isConnected) t.el.click();
  }, { capture: true });
  window.addEventListener('pointercancel', (e) => { downs.delete(e.pointerId); swallowed.delete(e.pointerId); if (tapOn?.id === e.pointerId) tapOn = null; }, { capture: true, passive: true });
  // a click from a finger or a mouse (detail > 0; never a key, never a click() this file makes) after a swallowed
  // pointerup. Registered before any other click listener in the app (this module loads first), so nothing hears it.
  window.addEventListener('click', (e) => {
    if (!eatClick) return;
    const fresh = nowMs() > eatClick;
    if (fresh || e.detail === 0) { if (fresh) eatClick = 0; return; }
    eatClick = 0;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, { capture: true });
}
// from the start, so a finger already down before the first move is known
installTaps();

/**
 * Run one route change. `commit` swaps the page (synchronously) and sets the scroll; it is called once for the
 * newest move, inside the transition's update callback when there is one, so the old page is captured as it was
 * when it was tapped. A cut already running is finished on the spot: taps never queue.
 */
export function runCut(cut: Cut, commit: () => void, nav: CutNav) {
  installTaps();
  const id = ++seq;
  // a finger already down began on the page being left: it reaches nothing on the page reached
  holdPointers();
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
  // the wipe crosses the page's own column (the whole screen on a phone, the part beside the rail on a desktop), with
  // the whole edge on screen from the first frame
  const [from, to] = sweep(cut, box);
  const D = lean();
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
  // The page reached, when it was prepared for this cut: laid out unseen in the page's own place, its arrivals done.
  // Everything the cut needs from it is read now, before the cut, at the scroll the page left stands at; the update
  // then only swaps the two and moves what it read by the scroll the new page opens at.
  const ahead = document.querySelector<HTMLElement>('[data-route-ahead]');
  const prepared = ahead && ahead.dataset.routePath === nav.to && standing.has(ahead) ? ahead : null;
  const y0 = window.scrollY;
  const carried = lift(cut, nav);
  const aimed = prepared ? aim(cut, nav, carried, y0 - (nav.y ?? 0)) : null;
  // A prepared page that opens at the top stands, once swapped in, exactly the page left's scroll from where it was read:
  // where it is cut in, and where the one thing that travels lands, are known now, and written with the rest (plan)
  const early = prepared && !nav.y ? moved(box, y0) : null;
  if (early) setClip('in', early, cut.dir > 0, f);
  const planned = early && (!carried || aimed) ? plan(cut, nav, carried, f, box, early, carried && aimed ? { el: aimed.el, face: aimed.face, box: moved(aimed.box, y0) } : null) : null;
  // What neither page will show is set aside for the cut, once everything the cut needs from them has been read
  // (fold.ts): the browser restyles the whole of both as the transition starts, and the page reached as it ends.
  // Both pages are read first and written after, so nothing is laid out twice.
  unfoldCancel?.();
  if (prepared) unfoldBand(prepared, nav.y ?? 0);
  applyFold(planFold(stage(), y0), prepared ? planFold(prepared, nav.y ?? 0) : []);
  // The capture of the page left restyles the whole document, and the page reached is no part of that picture: it is
  // held out of style until the swap lets it in (it was styled and laid out while it was prepared, so letting it in
  // costs its restyle and nothing more). The biggest task of a cut is then about one page, not two.
  if (prepared) { held = prepared; prepared.style.setProperty('content-visibility', 'hidden'); }

  // The update runs in steps when the page reached is built inside the cut (the session, the summary): the pages the
  // move will not keep (the tabs kept off screen, unseen) are taken down first, the page is swapped in the next task,
  // and it is read (its layout, where the traveller lands) in the one after. The browser draws nothing until the update
  // has settled (the page left stays on the glass, still), so the steps show nowhere; they keep each task short.
  // `inline` runs every step at once (a browser that would not start the transition).
  const update = (inline = false): void | Promise<void> => {
    // a newer move has taken over: it commits (to the latest target), this one has nothing left to do
    if (id !== seq) return;
    // the page left has been captured: what the cut has worked out so far is written, in one batch
    flushVars();
    if (prepared && !inline) {
      // The page reached was held out of style while the page left was captured, and that capture restyled the whole
      // document: the page owes its restyle. It is let in and styled here, in a task of its own, and swapped in the next,
      // so the swap's own work (the commit, and whatever an arrival measures as it decides) meets a page already styled.
      // The browser draws nothing until the update has settled, so the step shows nowhere.
      letIn();
      void getComputedStyle(prepared).visibility;
      return new Promise<void>((resolve) => nextTask(() => {
        let next: void | Promise<void> = undefined;
        try { if (id === seq) next = swap(false); } finally { if (next) next.then(resolve, resolve); else resolve(); }
      }));
    }
    if (prepared || !shedder?.(nav.to)) return swap(inline);
    if (inline) return swap(true);
    return new Promise<void>((resolve) => nextTask(() => {
      let next: void | Promise<void> = undefined;
      try { if (id === seq) next = swap(false); } finally { if (next) next.then(resolve, resolve); else resolve(); }
    }));
  };
  const swap = (inline: boolean): void | Promise<void> => {
    let after: (() => void) | null = null;
    committing = true;
    deferBuild = !prepared && !inline;
    try {
      letIn();
      commit();
      // the name passes from the page you left to the page you reached
      root.dataset.cutPhase = 'in';
      if (over?.isConnected) root.dataset.cutOver = 'held';
      if (prepared && prepared === stage() && planned && (!carried || aimed?.el.isConnected)) {
        // worked out and written before the cut (plan): the name passes on, and nothing is read or written here
        if (carried) bare(carried.el);
        planned.touch();
      } else if (prepared && prepared === stage()) {
        // the page it was prepared for is the one now on stage. Its box is the page left's (one grid cell), moved by
        // the scroll it opens at (a scroll to anywhere but the top has laid the page out to clamp it, so reading it
        // costs nothing; the top needs no read)
        if (planned) unwrite(planned.names);
        const dy = y0 - (nav.y ? window.scrollY : 0);
        const nb = moved(box, dy);
        setClip('in', nb, cut.dir > 0, f);
        land(cut, nav, carried, f, box, nb, aimed && aimed.el.isConnected ? { el: aimed.el, face: aimed.face, box: moved(aimed.box, dy) } : null);
      } else {
        // a page mounted in this update (the session, the summary, a page whose code was late): it is read, and its
        // arrivals finished so it is whole behind the edge, in a task of its own (see update)
        after = () => {
          const next = root.dataset.cutPage === 'shell' ? shell() : stage();
          const nb = next?.getBoundingClientRect() ?? null;
          if (nb) setClip('in', nb, cut.dir > 0, f);
          land(cut, nav, carried, f, box, nb, null);
          flushVars();
          settle(next);
        };
      }
    } finally { committing = false; deferBuild = false; }
    flushVars();
    const rest = after;
    if (!rest) return;
    if (inline) { rest(); return; }
    // the page's content is being built in slices (Page): it is read once it stands, and never later than a second
    // and a half from now (a page that never finishes is cut as it stands)
    const building = build;
    return new Promise<void>((resolve) => {
      let over = false;
      // styled in one task (a computed value that needs no layout styles the whole document), laid out and read in
      // the next: the page's first style and its layout are each a task of their own
      const read = () => nextTask(() => {
        if (over) return;
        over = true;
        const next = root.dataset.cutPage === 'shell' ? shell() : stage();
        if (id === seq && next) void getComputedStyle(next).visibility;
        nextTask(() => {
          // a newer move took over meanwhile: this cut was skipped and that one has set its own marks
          try { if (id === seq) rest(); } finally { resolve(); }
        });
      });
      if (!building) { read(); return; }
      void building.done.then(read);
      window.setTimeout(() => { building.finish(); read(); }, 1500);
    });
  };
  let vt: ViewTransition;
  try { vt = document.startViewTransition(() => update()); } catch { void update(true); clear(); edgePassed(); return; }
  live = vt;
  const span = cutSeconds(cut.kind) * 1000;
  const done = () => { if (seq === id) { clear(true); live = null; edgePassed(); } };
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
    const t = { go: () => startTransition(() => setPast(true)) };
    queueAfter(t);
    // drawn (or gone): the next part waiting takes the frame after
    return () => unqueueAfter(t);
  }, [past]);
  return past;
}
// The parts a page holds back from its cut come in one at a time, each in a frame of its own: all at once, their layout
// is one long task in the frame after the cut starts (the session's numerals, its demo and its rows of sets together).
// Each part waits for the one before it to be drawn, in the order they asked, and for the frame after that.
type Turn = { go: () => void };
const turns: Turn[] = [];
let turning: Turn | null = null;
let turnFrame = 0;
function queueAfter(t: Turn) { turns.push(t); pump(); }
function unqueueAfter(t: Turn) {
  const i = turns.indexOf(t);
  if (i >= 0) turns.splice(i, 1);
  if (turning === t) { turning = null; pump(); }
}
function pump() {
  if (turning || turnFrame || !turns.length || typeof requestAnimationFrame === 'undefined') {
    if (typeof requestAnimationFrame === 'undefined') while (turns.length) turns.shift()!.go();
    return;
  }
  turnFrame = requestAnimationFrame(() => {
    turnFrame = 0;
    const t = turns.shift();
    if (!t) return;
    turning = t;
    t.go();
    // a part that draws nothing new (its render was dropped) must not hold the others: the next frame frees the line
    window.setTimeout(() => { if (turning === t) { turning = null; pump(); } }, 120);
  });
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
export type StackPage = { id: string; /** the path it stands for */ path: string; node: ReactNode; role: 'stage' | 'ahead' | 'kept'; onReady?: () => void };

const ROLE = {
  stage: { 'data-route-stage': '', className: 'relative' },
  ahead: { 'data-route-ahead': '', className: 'route-ahead', 'aria-hidden': true },
  kept: { 'data-route-kept': '', className: 'route-kept', 'aria-hidden': true },
} as const;

/**
 * Tells whoever is waiting that the page above it is standing: in the document, styled and laid out where it will
 * stand. That is done in tasks of their own right after the commit, so the cut that follows starts on a page whose own
 * work is done and its first frames carry nothing but the swap. (A page prepared for a cut plays no arrivals at all,
 * route.css, [data-cut-arrived]: its title already stands in its own place when the cut reads where a traveller lands.)
 *
 * The page is styled in one task and laid out in the next, never both at once: a tab kept from before has to be styled
 * whole again (every cut restyles the document, and a page skipped meanwhile owes all of it), and on a slow phone that
 * and its layout together are a long task. Until the first of them the page is held out of style and layout, so a
 * frame drawn in between does none of it either. The tasks are posted on a message channel, not a timer or a frame: a
 * browser holds timers back for the first 100 ms of a touch (in case it becomes a scroll), and may draw no frame then
 * either, and that is exactly when a finger on a tab is preparing the page. A page prepared ahead of its click has said
 * so long before the finger lifts.
 */
function Ready({ page, then }: { page: { current: HTMLElement | null }; then: () => void }) {
  const cb = useRef(then);
  cb.current = then;
  useLayoutEffect(() => {
    let live = true, step = 0;
    const held = page.current;
    held?.style.setProperty('content-visibility', 'hidden');
    const let_go = () => { if (!held) return; held.style.removeProperty('content-visibility'); if (!held.getAttribute('style')) held.removeAttribute('style'); };
    const ch = new MessageChannel();
    // three tasks: the page is styled, then laid out, then said to stand (the cut that may follow starts in a task of
    // its own)
    ch.port1.onmessage = () => {
      if (!live) return;
      const el = page.current;
      if (step === 0) {
        step = 1;
        let_go();
        // a computed value that needs no layout brings the whole document's style up to date, and nothing more
        if (el) void getComputedStyle(el).visibility;
        ch.port2.postMessage(null);
        return;
      }
      if (step === 1) {
        step = 2;
        void document.body.offsetWidth;
        if (el) standing.add(el);
        ch.port2.postMessage(null);
        return;
      }
      ch.port1.close();
      cb.current();
    };
    ch.port2.postMessage(null);
    return () => { live = false; ch.port1.close(); let_go(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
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
  const el = useRef<HTMLDivElement>(null);
  // a page built off screen (for a cut, or ahead of its first visit) arrives by the cut: its own arrivals (a title
  // rising, a plate setting down) never play, there or once it is on stage (route.css). Set from the first render, so
  // marking it costs no style pass of its own.
  const [prepared] = useState(p.role !== 'stage');
  // On stage at once; off stage once the cut that takes the page away is over. Whatever the page left has to say about
  // leaving (a figure's state, an arrival given up) is said on a still screen: nothing is rendered between the cut's
  // update and the picture the browser takes of the new page, which would hold that picture back by a frame.
  const [told, setTold] = useState(stage);
  useEffect(() => {
    if (stage === told) return;
    return afterCut(() => startTransition(() => setTold(stage)));
  }, [stage, told]);
  // a page stands for one cut: made ahead again later, it says so again (Ready)
  useLayoutEffect(() => { if (p.role !== 'ahead' && el.current) standing.delete(el.current); }, [p.role]);
  // mounted in a cut's update (deferBuild): its frame now, its content in slices (see build)
  const [built, setBuilt] = useState(() => !(stage && deferBuild));
  const mine = useRef<typeof build>(null);
  if (!built && !mine.current) {
    let finish = () => {};
    const done = new Promise<void>((res) => { finish = () => { if (build === mine.current) build = null; res(); }; });
    mine.current = build = { done, finish };
  }
  useLayoutEffect(() => {
    if (built) return;
    startTransition(() => setBuilt(true));
    return () => mine.current?.finish();
  }, [built]);
  return (
    <div ref={el} {...ROLE[p.role]} data-route-path={p.path} data-cut-arrived={prepared ? '' : undefined}>
      {/* every page has its slot from the start, so making a page the stage adds nothing to the document (an element
          added there would restyle the page inside the cut); only the stage's slot is ever named (route.css) */}
      <i data-cut-slot aria-hidden="true" />
      <OnStageNow.Provider value={stage}>
        <OnStage.Provider value={stage || told}>{built ? p.node : null}</OnStage.Provider>
      </OnStageNow.Provider>
      {built && mine.current ? <Built then={mine.current.finish} /> : null}
      {p.role === 'ahead' && p.onReady ? <Ready page={el} then={p.onReady} /> : null}
    </div>
  );
}
/** says that the content above it has been committed (a page built in slices inside a cut: Page) */
function Built({ then }: { then: () => void }) {
  useLayoutEffect(() => { then(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
