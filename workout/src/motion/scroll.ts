// SCROLL: what the page's own scroll drives (DESIGN.md sections 4 and 6).
//
//   installScroll()    once, from src/main.tsx
//
// Two things read the scroll, and both move transform and opacity only, with no reflow:
//   .page-bar    the collapsed page header (PageHeader in src/components/Shell.tsx): a 52 px bar with a 17 px title
//                that fades in as the large title fades out on its way up over it. PageHeader measures where its
//                own title hands over (a title of two lines later than one), up to 320 px.
//   .parallax    a utility: the element drifts at -0.25 of the scroll for the first 96 px (set --parallax to another
//                rate), and holds once they are used up. Put it on a wrapper: it owns that element's transform.
//
// Where the browser has CSS scroll-driven animations (`animation-timeline: scroll()`: Chrome 115+, Safari 26+)
// they run on the compositor straight from src/motion/scroll.css and this file does nothing. Elsewhere one passive
// scroll listener, coalesced to one write per frame, sets on <html>:
//   --scroll          0..1 over the first 96 px (the parallax)
//   --scroll-y        the scroll in px, up to 320 (the bar)
//   data-scrolled     "1" from 40 px, "2" from 72 px
// and on each page bar, data-back from 24 px before its --bar-k (a bar with a Back: its Back is reachable as soon as
// it starts to show, never an invisible target) and data-shown from its own handoff (--bar-c). The same stylesheet
// reads those instead.
import './scroll.css';

/** px of scroll over which the parallax runs (and a one-line header without a Back row collapses) */
export const SCROLL_RANGE = 96;
/** px of scroll by which any page header has handed over to its bar */
export const BAR_RANGE = 320;

/** True where the stylesheet drives itself from the scroll position. */
export const scrollDriven = () => typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('animation-timeline: scroll()');

/** 0..1 over the first `range` px. */
export const scrollProgress = (y: number, range = SCROLL_RANGE) => Math.max(0, Math.min(1, y / range));

let installed = false;
let write: (() => void) | null = null;
/** PageHeader calls this once it has measured its bar, so a bar that mounts already scrolled is marked at once
 *  (only where this file drives the bar; elsewhere it does nothing). */
export function refreshScroll() { write?.(); }

export function installScroll() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  const root = document.documentElement;
  if (scrollDriven()) { root.dataset.scrollDriven = ''; return; }
  let frame = 0, last = -1, lastY = -1, mark = '';
  write = () => {
    frame = 0;
    const y = window.scrollY;
    const p = scrollProgress(y);
    if (p !== last) { last = p; root.style.setProperty('--scroll', p.toFixed(4)); }
    const py = Math.round(Math.max(0, Math.min(BAR_RANGE, y)));
    if (py !== lastY) { lastY = py; root.style.setProperty('--scroll-y', String(py)); }
    const m = y >= 72 ? '2' : y >= 40 ? '1' : '';
    if (m !== mark) { mark = m; if (m) root.dataset.scrolled = m; else delete root.dataset.scrolled; }
    for (const bar of document.querySelectorAll<HTMLElement>('[data-page-bar]')) {
      const back = bar.classList.contains('has-back');
      const read = (k: string, d: number) => { const v = parseFloat(bar.style.getPropertyValue(k)); return Number.isFinite(v) ? v : d; };
      const on = y > read('--bar-c', back ? 72 : 40);
      if (on !== ('shown' in bar.dataset)) { if (on) bar.dataset.shown = ''; else delete bar.dataset.shown; }
      const reach = back && y > read('--bar-k', 46) - 24;
      if (reach !== ('back' in bar.dataset)) { if (reach) bar.dataset.back = ''; else delete bar.dataset.back; }
    }
  };
  const run = write;
  window.addEventListener('scroll', () => { if (!frame) frame = requestAnimationFrame(run); }, { passive: true });
  run();
}
