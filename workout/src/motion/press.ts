// PRESS (DESIGN.md section 6): every control answers the finger on pointer down, before anything else happens.
//
//   installPress()   once, from src/main.tsx
//
// What counts as a control: button, a[href], [role=button|tab|radio|checkbox|switch], summary, [data-press].
// On pointerdown the control gets `data-pressed` at once (src/motion/press.css: scale 0.97 and one level darker,
// 90 ms in, 160 ms out); it comes off on pointerup, pointercancel, when the pointer leaves the control or when
// the finger turns the touch into a scroll. Enter and Space press it from the keyboard. A quick tap stays pressed for
// `instant`, so it is seen; a switch is let go on its click instead, so its knob comes back with its travel.
//
// A completed click then speaks: the interface tick and a light haptic. Per control:
//   data-quiet               (on it or any ancestor) no tick and no haptic
//   data-sfx="ui-nav"        another sound from src/data/sounds.json
//   data-haptic="medium"     another kind from src/motion/haptics.ts
// The TV (src/demo, `.mtv-set`) is left out of all of it. A switch plays its own on and off; a link in a <nav> plays the navigation tick. A control whose own handler
// already played a sound or a haptic is never doubled: the default only fills silence. Two clicks inside 40 ms are one.
import { sound, soundCount } from '../lib/sound';
import { type HapticKind, haptic, hapticCount } from './haptics';
import { AXIS_SLOP } from './physics';
import { ms } from './tokens';
import './press.css';

export const PRESSABLE = 'button, a[href], [role="button"], [role="tab"], [role="radio"], [role="checkbox"], [role="switch"], summary, [data-press]';
const THROTTLE = 40;
const LOCKED = '.mtv-set';

const control = (t: EventTarget | null): HTMLElement | null => {
  const el = t instanceof Element ? t.closest<HTMLElement>(PRESSABLE) : null;
  // the TV (src/demo) is locked: its keys keep their own press and stay as they were
  if (!el || (el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true' || el.closest(LOCKED)) return null;
  return el;
};

let installed = false;
export function installPress() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  document.documentElement.dataset.pressReady = '';

  // ---- the pressed state ----
  let held: HTMLElement | null = null;
  /** a tap that has been let go but is still shown pressed, and its timer */
  let lingering: HTMLElement | null = null;
  let sx = 0, sy = 0, at = 0, lift = 0;
  const drop = (el: HTMLElement) => { el.removeAttribute('data-pressed'); };
  /** `now`: the press was not a tap (the finger left, or scrolled). Otherwise a tap stays down for `instant`, so the quickest touch is still seen. */
  const release = (now = false) => {
    const el = held;
    if (!el) return;
    held = null;
    el.removeEventListener('pointerleave', leave);
    const left = ms.instant - (performance.now() - at);
    if (now || left <= 0) { drop(el); return; }
    lingering = el;
    lift = window.setTimeout(() => { lift = 0; lingering = null; drop(el); }, left);
  };
  const leave = () => release(true);
  const up = () => release();
  window.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    release(true);
    if (lift) { clearTimeout(lift); lift = 0; if (lingering) drop(lingering); lingering = null; }
    const el = control(e.target);
    if (!el) return;
    held = el; sx = e.clientX; sy = e.clientY; at = performance.now();
    el.setAttribute('data-pressed', '');
    el.addEventListener('pointerleave', leave);
  }, { capture: true, passive: true });
  // a finger that travels is scrolling or dragging, not pressing
  window.addEventListener('pointermove', (e) => {
    if (held && e.pointerType !== 'mouse' && Math.hypot(e.clientX - sx, e.clientY - sy) > AXIS_SLOP) release(true);
  }, { capture: true, passive: true });
  window.addEventListener('pointerup', up, { capture: true, passive: true });
  for (const type of ['pointercancel', 'blur', 'dragstart'] as const) window.addEventListener(type, leave, { capture: true, passive: true });
  document.addEventListener('visibilitychange', leave);
  // the keyboard presses too
  let keyed: HTMLElement | null = null;
  window.addEventListener('keydown', (e) => {
    if (e.repeat || (e.key !== 'Enter' && e.key !== ' ')) return;
    const el = control(e.target);
    if (!el || el !== e.target) return;
    keyed = el; el.setAttribute('data-pressed', '');
  }, { capture: true });
  window.addEventListener('keyup', () => { keyed?.removeAttribute('data-pressed'); keyed = null; }, { capture: true });
  // iOS only applies :active, and only delivers the first pointerdown without a delay, to pages that listen for touches
  document.addEventListener('touchstart', () => { /* the listener is the point */ }, { passive: true });

  // ---- the tick and the tap ----
  let last = 0;
  let pending: { el: HTMLElement; was: string | null; sounds: number; haptics: number; timer: number } | null = null;
  const speak = () => {
    if (!pending) return;
    const { el, was, sounds, haptics, timer } = pending;
    pending = null;
    clearTimeout(timer);
    // the control's own handler has already spoken: leave it the floor
    if (soundCount() === sounds) sound(el.closest<HTMLElement>('[data-sfx]')?.dataset.sfx || defaultSound(el, was));
    if (hapticCount() === haptics) haptic((el.closest<HTMLElement>('[data-haptic]')?.dataset.haptic as HapticKind) || 'light');
  };
  // capture: note who was clicked and what had been played before any handler ran
  window.addEventListener('click', (e) => {
    const el = control(e.target);
    // a switch lets go on its click: a quick tap's knob would otherwise stay pressed in for the rest of `instant` and
    // grow back after the switch had already moved. Released here, its size comes back with its travel and its colour,
    // in the one `instant` move (index.css, .toggle)
    if (el && el.getAttribute('role') === 'switch') {
      if (lingering === el) { clearTimeout(lift); lift = 0; lingering = null; }
      drop(el);
    }
    if (!el || el.closest('[data-quiet]')) return;
    const now = performance.now();
    if (now - last < THROTTLE) return;
    last = now;
    // if a handler stops the event, the bubble listener below never runs: the timer is the net (still inside the gesture)
    pending = { el, was: el.getAttribute('aria-checked'), sounds: soundCount(), haptics: hapticCount(), timer: window.setTimeout(speak, 0) };
  }, { capture: true });
  // bubble: every handler has run, in the same task as the click, so the haptic is still inside the gesture
  window.addEventListener('click', speak);
}

/** What a control says when it has no `data-sfx`: a switch its new state, a link in a nav the navigation tick. */
function defaultSound(el: HTMLElement, was: string | null): string {
  if (el.getAttribute('role') === 'switch') {
    // `was` is the state before the click; if the page has not drawn the new one yet, it is the other one
    const now = el.getAttribute('aria-checked');
    return (now !== was ? now === 'true' : was !== 'true') ? 'ui-toggle-on' : 'ui-toggle-off';
  }
  if (el.tagName === 'A' && el.closest('nav')) return 'ui-nav';
  return 'ui-tick';
}
