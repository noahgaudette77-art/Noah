// HAPTICS (DESIGN.md section 7): one call, `haptic(kind)`, behind the one Vibration setting (settings.haptics).
//
//   Android and anything else with navigator.vibrate   a short pattern per kind
//   iPhone (a touch device with no navigator.vibrate    the switch tap: iOS plays a system tick when a native
//   and support for <input type="checkbox" switch>)     switch control is toggled, so one hidden switch is kept in
//                                                       the DOM and its label is clicked inside the user's gesture
//   everything else                                     nothing; sound stands in
//
// WHAT WAS VERIFIED HERE (Chromium only, Playwright, 4 December 2026):
//   - the vibrate path calls navigator.vibrate with the pattern for each kind (10 for a tap on a control, 18 for
//     data-haptic="medium"), passes an older numeric pattern through as written, and is never called with the
//     setting off;
//   - the switch path (forced on by removing navigator.vibrate and stubbing the `switch` property) toggles the
//     hidden input once for tick, light and medium, twice for success and warning, three times for heavy, with
//     70 to 120 ms between toggles on a loaded headless page; two calls inside 40 ms are one;
//   - label.click() still toggles the input while its wrapper is inert; focus stays on the control that had it
//     and the page does not scroll; the wrapper is aria-hidden, inert, tabindex -1 and 199 px off screen, so the
//     route cut's overlay lookup ignores it;
//   - haptic() does not throw for an unknown kind, an empty pattern, or a navigator.vibrate that throws.
//
// WHAT NEEDS A REAL IPHONE (none of this can be observed in Chromium):
//   - that a tick is actually felt. It needs iOS 18 or later (the switch control shipped in Safari 17.4, its
//     haptic in iOS 18) and the phone's System Haptics setting on;
//   - that `inert` on the wrapper does not silence it. The published form of this trick uses a label that is
//     display:none and is not inert. If nothing is felt, remove the `inert` line in `control()` first;
//   - that the second and third toggles of 'success' and 'heavy' still fire: they run from a timer 70 ms after
//     the gesture, which is inside the activation window on paper;
//   - that it works from an installed (home screen) app as well as from Safari.
import { getState } from '../logic/store';

export type HapticKind = 'light' | 'medium' | 'heavy' | 'success' | 'warning' | 'tick';

/** navigator.vibrate patterns, in ms: on, off, on... */
const PATTERN: Record<HapticKind, number | number[]> = {
  tick: 4,
  light: 10,
  medium: 18,
  heavy: [26, 44, 26, 44, 34],
  success: [12, 70, 24],
  warning: [30, 60, 30],
};
/** switch toggles per kind on iPhone, and the gap between them */
const TAPS: Record<HapticKind, number> = { tick: 1, light: 1, medium: 1, heavy: 3, success: 2, warning: 2 };
const TAP_GAP = 70;
/** two calls closer than this are one touch */
const THROTTLE = 40;

type Engine = 'vibrate' | 'switch' | 'none';
let engine: Engine | null = null;
/** Which path this device takes. Decided once, on first use. */
export function hapticEngine(): Engine {
  if (engine) return engine;
  if (typeof navigator === 'undefined' || typeof document === 'undefined') return 'none';
  if (typeof navigator.vibrate === 'function') engine = 'vibrate';
  else if ((navigator.maxTouchPoints ?? 0) > 0 && 'switch' in HTMLInputElement.prototype) engine = 'switch';
  else engine = 'none';
  return engine;
}

let label: HTMLLabelElement | null = null;
/** The one hidden switch. Off screen, out of the tab order and the accessibility tree, and it cannot be focused. */
function control(): HTMLLabelElement | null {
  if (label?.isConnected) return label;
  if (!document.body) return null;
  const wrap = document.createElement('div');
  wrap.setAttribute('aria-hidden', 'true');
  wrap.setAttribute('data-haptic-switch', '');
  wrap.inert = true;
  wrap.style.cssText = 'position:fixed;left:-200px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none;contain:strict';
  label = document.createElement('label');
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.setAttribute('switch', '');
  input.tabIndex = -1;
  input.setAttribute('aria-hidden', 'true');
  label.appendChild(input);
  wrap.appendChild(label);
  document.body.appendChild(wrap);
  return label;
}

let count = 0;
/** How many haptics have been asked for since load (src/motion/press.ts uses it to avoid doubling one). */
export const hapticCount = () => count;

let last = 0;
/**
 * A touch you can feel. Call it inside the user's gesture (a click, a pointerup): the iPhone path only works there.
 * A number or an array is an older vibration pattern: it is played as written where vibration exists and read as
 * the nearest kind on iPhone. Silent when Vibration is off in Settings. Never throws.
 */
export function haptic(kind: HapticKind | number | number[] = 'light'): void {
  try {
    count++;
    if (!getState().settings.haptics) return;
    const how = hapticEngine();
    if (how === 'none') return;
    const now = performance.now();
    if (now - last < THROTTLE) return;
    last = now;
    const k = typeof kind === 'string' ? kind : kindOf(kind);
    if (how === 'vibrate') { navigator.vibrate(typeof kind === 'string' ? PATTERN[k] ?? PATTERN.light : kind); return; }
    const el = control();
    if (!el) return;
    const taps = TAPS[k] ?? 1;
    el.click();
    for (let i = 1; i < taps; i++) setTimeout(() => { try { el.click(); } catch { /* gone */ } }, i * TAP_GAP);
  } catch { /* no haptics here */ }
}

/** An older vibration pattern read as a kind: its total time and its number of pulses decide. */
export function kindOf(pattern: number | number[]): HapticKind {
  if (typeof pattern === 'number') return pattern <= 6 ? 'tick' : pattern <= 14 ? 'light' : pattern <= 40 ? 'medium' : 'heavy';
  const pulses = pattern.filter((_, i) => i % 2 === 0);
  const on = pulses.reduce((a, b) => a + b, 0);
  if (pulses.length <= 1) return kindOf(on);
  if (on >= 140) return 'heavy';
  // two even pulses are a warning (rest is over, a segment changed); a rising run is good news
  return pulses.length === 2 && Math.abs(pulses[0] - pulses[1]) <= 4 ? 'warning' : 'success';
}
