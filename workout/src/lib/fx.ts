// Physical effects: camera shake. Colours come from the CSS tokens. Skipped under reduced motion.
// The press itself (pressed state, tick, haptic) lives in src/motion/press.ts.
import { installPress } from '../motion/press';

const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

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

/** Centre of an element on screen. */
export const centreOf = (el: Element | null) => { const r = el?.getBoundingClientRect(); return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; };

/** The older name for the press installer. The light bloom is gone: a press is a scale, one level darker, a tick and a tap. */
export const installPressBloom = installPress;
