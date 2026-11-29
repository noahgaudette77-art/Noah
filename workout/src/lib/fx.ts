// Physical effects: camera shake, chalk-dust puffs, press light-bloom. Colours come from the CSS tokens.
// All of it is skipped under reduced motion; dust and bloom are also skipped in Clean mode.
import { getState } from '../logic/store';

const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const clean = () => getState().settings.clean;
const token = (v: string) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();

/** Shake the scene by `px`: the room and every `[data-shake]` block. Never the video player and never an element
 *  that contains position:fixed children (a transform would unpin them), so the Log bar stays put. */
export function shake(px = 2, ms = 260) {
  if (reduced()) return;
  const els = [document.querySelector<HTMLElement>('[data-room]'), ...document.querySelectorAll<HTMLElement>('[data-shake]')].filter(Boolean) as HTMLElement[];
  const k: Keyframe[] = [];
  const n = 7;
  for (let i = 0; i <= n; i++) {
    const a = (1 - i / n) ** 1.6 * px;
    k.push({ transform: i === n ? 'translate(0,0)' : `translate(${((i * 7919) % 5 - 2) / 2 * a}px, ${((i * 104729) % 5 - 2) / 2 * a}px)` });
  }
  els.forEach((el) => el.animate(k, { duration: ms, easing: 'linear' }));
}

/** A puff of chalk dust at a screen point: particles burst out, drift up, fall back and fade. */
export function dust(x: number, y: number, power = 1) {
  if (reduced() || clean()) return;
  const c = document.createElement('canvas');
  const dpr = Math.min(2, devicePixelRatio || 1);
  const S = Math.round(260 * Math.max(1, power));
  c.width = S * dpr; c.height = S * dpr;
  Object.assign(c.style, { position: 'fixed', left: `${x - S / 2}px`, top: `${y - S / 2}px`, width: `${S}px`, height: `${S}px`, pointerEvents: 'none', zIndex: '95' });
  document.body.appendChild(c);
  const g = c.getContext('2d')!; g.scale(dpr, dpr);
  const cols = [token('--chalk'), token('--cream'), token('--ash')];
  const N = Math.round(34 * power);
  const ps = Array.from({ length: N }, (_, i) => {
    const a = (i / N) * Math.PI * 2 + Math.random() * 0.5;
    const v = (0.6 + Math.random() * 1.4) * 2.4 * Math.sqrt(power);
    return { x: S / 2 + Math.cos(a) * 6, y: S / 2 + Math.sin(a) * 3, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.55 - 0.6, r: 1 + Math.random() * 2.6, c: cols[i % 3], life: 0.55 + Math.random() * 0.45 };
  });
  const t0 = performance.now();
  const step = (t: number) => {
    const k = (t - t0) / 700;
    g.clearRect(0, 0, S, S);
    for (const p of ps) {
      p.vx *= 0.92; p.vy = p.vy * 0.92 + 0.045; p.x += p.vx; p.y += p.vy;
      const a = Math.max(0, 1 - k / p.life);
      if (!a) continue;
      g.globalAlpha = a * 0.75; g.fillStyle = p.c;
      g.beginPath(); g.arc(p.x, p.y, p.r * (1 + k * 1.6), 0, Math.PI * 2); g.fill();
    }
    if (k < 1) requestAnimationFrame(step); else c.remove();
  };
  requestAnimationFrame(step);
}

/** Centre of an element on screen (for dust and blooms). */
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
