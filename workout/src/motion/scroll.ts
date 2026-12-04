// SCROLL: what the page's own scroll drives (DESIGN.md sections 4 and 6).
//
//   installScroll()    once, from src/main.tsx
//
// Two things read the first 96 px of scroll, and both move transform and opacity only, with no reflow:
//   .page-bar    the collapsed page header (PageHeader in src/components/Shell.tsx): a 52 px bar with a 17 px title
//                that fades in as the large title scrolls away under it
//   .parallax    a utility: the element drifts at -0.25 of the scroll (set --parallax to another rate), and holds
//                once the 96 px are used up. Put it on a wrapper: it owns that element's transform.
//
// Where the browser has CSS scroll-driven animations (`animation-timeline: scroll()`: Chrome 115+, Safari 26+)
// they run on the compositor straight from src/motion/scroll.css and this file does nothing. Elsewhere one passive
// scroll listener, coalesced to one write per frame, sets a single custom property on <html>:
//   --scroll          0..1 over the first 96 px
//   data-scrolled     "1" from 40 px, "2" from 72 px (when the bar's controls may be reached)
// and the same stylesheet reads those instead.
import './scroll.css';

/** px of scroll over which the header collapses and the parallax runs */
export const SCROLL_RANGE = 96;

/** True where the stylesheet drives itself from the scroll position. */
export const scrollDriven = () => typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('animation-timeline: scroll()');

/** 0..1 over the first `range` px. */
export const scrollProgress = (y: number, range = SCROLL_RANGE) => Math.max(0, Math.min(1, y / range));

let installed = false;
export function installScroll() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  const root = document.documentElement;
  if (scrollDriven()) { root.dataset.scrollDriven = ''; return; }
  let frame = 0, last = -1, mark = '';
  const write = () => {
    frame = 0;
    const y = window.scrollY;
    const p = scrollProgress(y);
    if (p !== last) { last = p; root.style.setProperty('--scroll', p.toFixed(4)); }
    const m = y >= 72 ? '2' : y >= 40 ? '1' : '';
    if (m !== mark) { mark = m; if (m) root.dataset.scrolled = m; else delete root.dataset.scrolled; }
  };
  window.addEventListener('scroll', () => { if (!frame) frame = requestAnimationFrame(write); }, { passive: true });
  write();
}
