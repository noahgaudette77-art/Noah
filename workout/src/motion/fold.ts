// THE FOLD: what a cut never shows is not styled for it.
//
// Every cut restyles the whole document twice: once as it starts (both pages, the one left and the one reached) and
// once as it ends (the page reached). That is the browser's own work for a view transition, and on a slow phone it is
// a long task for a long page. But a cut only ever shows the first screen of each page. So, just before a cut starts,
// whatever part of either page lies wholly out of sight below that screen is set aside (content-visibility: hidden, at
// the size it has, so nothing above it moves), and the browser skips it in both restyles. Once the cut is over and the
// app is idle (or as soon as the page starts to scroll), the page on screen gets it all back. A page left keeps its
// parts set aside while it is kept: made ready again for a later visit, it has less to restyle then.
//
// Only what is out of sight now, and will be out of sight at the scroll the page opens at, is set aside, and only if
// nothing inside it is drawn in sight either (a fixed bar, a sticky row, an overflow). Nothing above the screen is
// ever touched: the page never moves under the finger.
//
//   planFold(page, y)   what of `page` lies below the band [y, y + screen] (document px) it will show (reads only)
//   applyFold(plans)    set those parts aside (writes only: plan both pages first, then apply, so nothing is laid
//                       out twice)
//   unlockFold(root)    give back everything set aside inside `root`
//   isFolded(el)        true inside a part set aside: measuring it would make the browser style and lay it out

const ATTR = 'data-fold';
/** a part with fewer elements than this is not worth the restyle of setting it aside and back */
const MIN_ELEMENTS = 8;
/** how far below the screen a part must start: room for a glow or a shadow that would reach up into sight */
const MARGIN = 64;

/** true for an element inside a part set aside (or the part itself) */
export const isFolded = (el: Element) => !!el.closest(`[${ATTR}]`);
/** True when `root` has anything set aside. */
export const hasFold = (root: Element | null) => !!root?.querySelector(`[${ATTR}]`);

const supported = () => typeof document !== 'undefined' && 'contentVisibility' in document.documentElement.style;
const px = (v: string) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };

/** The parts to set aside, each with the size it is held at (its content box). */
export type FoldPlan = { el: HTMLElement; size: string }[];

/**
 * What of `page` lies wholly below the band it will show: `y` is the scroll (document px) the page will stand at when
 * the cut shows it (the scroll now, for the page on screen). Reads only, and the page must be laid out (reading it then
 * costs nothing).
 */
export function planFold(page: HTMLElement | null, y: number): FoldPlan {
  const plan: FoldPlan = [];
  if (!page || !supported()) return plan;
  const H = window.innerHeight;
  // where a box stands relative to the screen, as drawn now and as it will be drawn at `y`: the nearer of the two
  // counts (a fixed element is drawn where it is now whatever the scroll, a box in the flow moves by the scroll)
  const shift = Math.min(0, window.scrollY - y);
  const below = (r: DOMRect) => r.top + shift >= H + MARGIN;
  // nothing in `el` is drawn in sight, now or at `y` (an element drawn nowhere, a zero box, is passed over; a part set
  // aside already is read by its own box, never inside, which would make the browser style and lay it out)
  const clear = (el: Element): boolean => {
    for (const d of el.children) {
      const r = d.getBoundingClientRect();
      if ((r.width > 0 || r.height > 0) && !below(r)) return false;
      if (!d.hasAttribute(ATTR) && !clear(d)) return false;
    }
    return true;
  };
  const walk = (el: Element) => {
    for (const c of el.children) {
      if (!(c instanceof HTMLElement) || c.hasAttribute(ATTR)) continue;
      const r = c.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      if (below(r)) {
        if (c.getElementsByTagName('*').length >= MIN_ELEMENTS && clear(c)) {
          // held at the size it has: the intrinsic size is the content box's, so padding and borders come off
          const cs = getComputedStyle(c);
          const w = Math.max(0, r.width - px(cs.paddingLeft) - px(cs.paddingRight) - px(cs.borderLeftWidth) - px(cs.borderRightWidth));
          const h = Math.max(0, r.height - px(cs.paddingTop) - px(cs.paddingBottom) - px(cs.borderTopWidth) - px(cs.borderBottomWidth));
          plan.push({ el: c, size: `${w.toFixed(2)}px ${h.toFixed(2)}px` });
        }
        continue;
      }
      // straddles the fold: look inside it
      if (r.bottom + shift > H + MARGIN && c.childElementCount) walk(c);
    }
  };
  walk(page);
  return plan;
}

/** Set the planned parts aside. */
export function applyFold(...plans: FoldPlan[]) {
  for (const plan of plans) {
    for (const { el, size } of plan) {
      el.style.setProperty('contain-intrinsic-size', size);
      el.style.setProperty('content-visibility', 'hidden');
      el.setAttribute(ATTR, '');
    }
  }
}

/** Give back everything set aside inside `root` (or `root` itself). */
export function unlockFold(root: Element | null) {
  if (!root) return;
  const parts = [...root.querySelectorAll<HTMLElement>(`[${ATTR}]`)];
  if (root instanceof HTMLElement && root.hasAttribute(ATTR)) parts.push(root);
  for (const el of parts) {
    el.removeAttribute(ATTR);
    el.style.removeProperty('content-visibility');
    el.style.removeProperty('contain-intrinsic-size');
    if (!el.getAttribute('style')) el.removeAttribute('style');
  }
}

/**
 * Give back, inside `page`, whatever is set aside and would be in sight at the scroll `y` the page is about to open at
 * (a page kept with parts set aside for another scroll than the one it reopens at). Costs a restyle of those parts.
 */
export function unfoldBand(page: HTMLElement | null, y: number) {
  if (!page || !hasFold(page)) return;
  const H = window.innerHeight;
  const shift = Math.min(0, window.scrollY - y);
  const near = [...page.querySelectorAll<HTMLElement>(`[${ATTR}]`)].filter((el) => el.getBoundingClientRect().top + shift < H + MARGIN);
  for (const el of near) unlockFold(el);
}
