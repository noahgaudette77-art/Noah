// Physical effects: camera shake and press light-bloom. Colours come from the CSS tokens.
// Both are skipped under reduced motion; bloom is also skipped in Clean mode.
import { getState } from '../logic/store';

const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const clean = () => getState().settings.clean;

/** Shake the scene by `px`: every `[data-shake]` block. Never the video player and never an element
 *  that contains position:fixed children (a transform would unpin them), so the Log bar stays put. */
export function shake(px = 2, ms = 260) {
  if (reduced()) return;
  // content only: moving the full-screen photo would flash its edge
  const els = [...document.querySelectorAll<HTMLElement>('[data-shake]')];
  const k: Keyframe[] = [];
  const n = 7;
  for (let i = 0; i <= n; i++) {
    const a = (1 - i / n) ** 1.6 * px;
    k.push({ transform: i === n ? 'translate(0,0)' : `translate(${((i * 7919) % 5 - 2) / 2 * a}px, ${((i * 104729) % 5 - 2) / 2 * a}px)` });
  }
  els.forEach((el) => el.animate(k, { duration: ms, easing: 'linear' }));
}

/** Centre of an element on screen (for blooms). */
export const centreOf = (el: Element | null) => { const r = el?.getBoundingClientRect(); return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; };

/** Press light-bloom: a warm lamp-coloured flash spreading from the touch point inside `.press`/`.press-row`. */
export function installPressBloom() {
  if (typeof window === 'undefined') return;
  addEventListener('pointerdown', (e) => {
    if (reduced() || clean()) return;
    const el = (e.target as Element | null)?.closest<HTMLElement>('.press, .press-row, .ember-btn, .lamp-btn');
    if (!el || el.closest('[data-no-bloom]')) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--bx', `${e.clientX - r.left}px`);
    el.style.setProperty('--by', `${e.clientY - r.top}px`);
    el.classList.remove('bloom'); void el.offsetWidth; el.classList.add('bloom');
    setTimeout(() => el.classList.remove('bloom'), 620);
  }, { passive: true, capture: true });
}
