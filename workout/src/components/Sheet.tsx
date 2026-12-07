// The sheet (DESIGN.md sections 4 and 6): a modal that follows the finger.
//
//   <Sheet open={open} onClose={close} title="Finish session">...</Sheet>
//
// - Drag down from the handle or the header, or from the body when it cannot scroll that way, and the sheet moves
//   1:1 with the finger. Pull it up past its resting place and it rubber-bands (src/motion/physics.ts).
// - Let go and it leaves if it is past 35% of its own height or moving down faster than 600 px/s; otherwise it
//   springs back. Both use spring.sheet and carry the finger's velocity, from the frame the finger lets go: a throw
//   does not wait for its owner to close the sheet (the exit adopts the throw already in flight).
// - The scrim is soot, never flat black. It arrives with the sheet in `fast` and thins with the drag.
// - The sheet arrives complete: nothing inside it staggers or rises (src/motion/press.css).
// - Escape and a tap on the scrim close it. Focus moves into it, Tab stays inside it, and focus goes back to
//   whatever opened it. A closing sheet never blocks the next tap.
// - It takes no tap until it has arrived: its content is inert from the moment it opens until `settle` (340 ms) has
//   passed and the spring has come to rest, whichever is later. The tap that opened it, or a habitual second tap,
//   can never land on an action rising under the finger (Finish, Start over, Erase all sit where the page's own
//   bottom action was). The handle, the header and the scrim stay live: the sheet can be caught or dismissed at once.
// - Reduced motion: a 90 ms dissolve, no travel.
import { AnimatePresence, animate, motion, useMotionValue, usePresence, useReducedMotion } from 'framer-motion';
import { type ReactNode, useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { sound } from '../lib/sound';
import { AXIS_SLOP, clamp, createVelocity, rubberBand, shouldDismiss } from '../motion/physics';
import { useOnStageNow } from '../motion/route';
import { lastTap, ms, spring, tween } from '../motion/tokens';
import { Icon } from './Icon';

export interface SheetProps {
  open: boolean; onClose: () => void; title: string; children: ReactNode;
  /** 'doc': the sheet is a document printed on bone stock (the weekly report). Its panel carries data-stock="doc" for
   *  the stylesheet that dresses it, which then needs no :has() (a :has() rule there restyles the whole document on
   *  every change to it) */
  stock?: 'doc';
}

/**
 * Modal dialog as a bottom sheet (a centred panel from 640 px up). Drawn into <body>, above the tab bar and the session
 * bar. It belongs to its page: when the page leaves the stage (another page is cut to, and this one is kept for its
 * next visit or taken down), the sheet goes with it at once and its owner is told it closed.
 */
export function Sheet({ open, onClose, title, stock, children }: SheetProps) {
  // leaves with its page, in the cut that takes the page away (the page itself hears of it a moment later)
  const on = useOnStageNow();
  const close = useRef(onClose);
  close.current = onClose;
  const was = useRef(on);
  useEffect(() => {
    if (was.current && !on && open) close.current();
    was.current = on;
  }, [on]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!on) return null;
  return createPortal(
    <AnimatePresence>
      {open && <Panel key="sheet" onClose={onClose} title={title} stock={stock}>{children}</Panel>}
    </AnimatePresence>,
    document.body,
  );
}

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';
/** things a drag must not start on: they have a gesture of their own */
const OWN_GESTURE = 'input, textarea, select, [contenteditable="true"], [data-no-drag]';
/** past the bottom edge, so the spring is still moving when the sheet is gone */
const OVERSHOOT = 48;
/** one frame, in ms: how far in an arrival starts, so the first frame drawn already shows it moving */
const FRAME = 1000 / 60;

type Run = { stop: () => void };

function Panel({ onClose, title, stock, children }: Omit<SheetProps, 'open'>) {
  const [present, safeToRemove] = usePresence();
  const reduce = !!useReducedMotion();
  const panel = useRef<HTMLDivElement>(null);
  // off screen until it has been measured
  const y = useMotionValue(reduce || typeof window === 'undefined' ? 0 : window.innerHeight);
  const alpha = useMotionValue(reduce ? 0 : 1);
  const scrim = useMotionValue(0);
  const runs = useRef<{ y: Run | null; scrim: Run | null }>({ y: null, scrim: null });
  /** set when the sheet was thrown away by hand: the throw starts on the release frame and the exit adopts it */
  const thrown = useRef<{ travel: number; past: boolean } | null>(null);
  /** the exit's own end, once the owner has closed the sheet (usePresence's safeToRemove) */
  const finish = useRef<(() => void) | null>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const here = useRef(present);
  here.current = present;
  const opener = useRef<HTMLElement | null>(null);
  const body = useRef<HTMLDivElement>(null);
  /** the content takes taps once both are true: `settle` has passed, and the spring has come to rest */
  const arrival = useRef({ floor: false, rest: reduce });
  const arm = () => {
    const a = arrival.current, el = body.current;
    if (!a.floor || !a.rest || !el || !el.hasAttribute('data-arriving')) return;
    el.removeAttribute('data-arriving');
    el.inert = false;
  };
  /** the spring has set the sheet down (on arrival, or after a drag that let it spring back) */
  const rested = () => { arrival.current.rest = true; arm(); };

  /** how far the sheet travels to leave the screen, and its own height */
  const measure = () => {
    const el = panel.current;
    if (!el) return { travel: 0, size: 1 };
    const top = el.getBoundingClientRect().top - y.get();
    return { travel: Math.max(1, window.innerHeight - top), size: Math.max(1, el.offsetHeight) };
  };
  const stop = () => { runs.current.y?.stop(); runs.current.scrim?.stop(); runs.current = { y: null, scrim: null }; };

  // arrive: the sheet on spring.sheet, and the scrim with it, from the click's own frame. Both start one frame in (a
  // spring's first frame is its start), so the first frame drawn after the tap already shows the sheet rising and the
  // room dimming; the scrim follows the sheet's own travel, so the two are one move. Focus moves in a frame later:
  // finding and focusing it costs a style pass the first frame does not wait for.
  useLayoutEffect(() => {
    // whatever opened it: the focused control (read now, before anything moves focus), or the control under the last tap
    const at = document.activeElement as HTMLElement | null;
    const layer = panel.current?.parentElement;
    if (at && at !== document.body && !layer?.contains(at)) opener.current ??= at;
    sound('ui-sheet');
    // inert while it arrives (set before the first paint, so not one frame can take a tap)
    const el = body.current;
    if (el) { el.inert = true; el.setAttribute('data-arriving', ''); }
    const floor = window.setTimeout(() => { arrival.current.floor = true; arm(); }, ms.settle);
    // a spring that never reports rest (stopped by a finger that is still down) cannot keep the content shut for good
    const cap = window.setTimeout(() => { arrival.current = { floor: true, rest: true }; arm(); }, ms.cinematic);
    const focus = requestAnimationFrame(() => {
      opener.current ??= document.elementsFromPoint(lastTap.x, lastTap.y).find((n) => !layer?.contains(n))?.closest<HTMLElement>('button, a[href], [role="button"], [tabindex]') ?? null;
      if (here.current) panel.current?.focus({ preventScroll: true });
    });
    if (reduce) {
      runs.current.y = animate(alpha, 1, tween('instant'));
      runs.current.scrim = animate(scrim, 1, tween('instant'));
    } else {
      const { travel, size } = measure();
      const reach = Math.max(1, Math.min(size, travel));
      y.set(travel);
      runs.current.y = animate(y, 0, { ...spring.sheet, elapsed: FRAME, onComplete: rested, onUpdate: (v: number) => scrim.set(1 - clamp(v / reach, 0, 1)) });
    }
    return () => { clearTimeout(floor); clearTimeout(cap); cancelAnimationFrame(focus); stop(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // leave
  useEffect(() => {
    if (present) return;
    // a throw in flight is the exit: it keeps running
    if (!thrown.current) stop();
    // focus goes home at once, not when the sheet has finished leaving
    const back = opener.current;
    if (back?.isConnected) back.focus({ preventScroll: true });
    else if (panel.current?.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    const done = () => safeToRemove?.();
    if (reduce) {
      runs.current.scrim = animate(scrim, 0, tween('instant'));
      runs.current.y = animate(alpha, 0, { ...tween('instant'), onComplete: done });
      return;
    }
    const t = thrown.current;
    if (t) {
      // thrown: the throw has been running since the finger let go (the finger's effect, end); the exit adopts it and
      // ends it once the sheet is past the bottom edge, or at once if it is already
      if (t.past) { runs.current.y?.stop(); done(); } else finish.current = done;
      return;
    }
    const { travel } = measure();
    runs.current.y = animate(y, travel, { ...tween('fast', 'lift'), onComplete: done });
    runs.current.scrim = animate(scrim, 0, tween('fast', 'lift'));
  }, [present]); // eslint-disable-line react-hooks/exhaustive-deps

  // the keyboard: Escape closes, Tab stays inside
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = panel.current;
      if (!el) return;
      if (e.key === 'Escape') { close.current(); return; }
      if (e.key !== 'Tab') return;
      const f = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((n) => n.offsetParent !== null || n === document.activeElement);
      if (!f.length) { e.preventDefault(); return; }
      const first = f[0], last = f[f.length - 1], at = document.activeElement;
      if (e.shiftKey && (at === first || at === el)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && at === last) { e.preventDefault(); first.focus(); }
      else if (!el.contains(at)) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  // the finger
  useEffect(() => {
    const el = panel.current;
    if (!el) return;
    let id = -1, sx = 0, sy = 0, grab = 0, base = 1, grip = false, mode: 'idle' | 'pending' | 'drag' = 'idle', dragged = false;
    let size = 1, travel = 1;
    let target: Element | null = null;
    const speed = createVelocity();

    /** true if something scrollable between the touch and the sheet can still scroll the way the finger is going */
    const canScroll = (from: Element | null, dy: number) => {
      for (let n: Element | null = from; n && n !== el.parentElement; n = n.parentElement) {
        if (n.scrollHeight > n.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(n).overflowY)) {
          if (dy > 0 ? n.scrollTop > 0 : n.scrollTop + n.clientHeight < n.scrollHeight - 1) return true;
        }
        if (n === el) break;
      }
      return false;
    };
    const place = (pos: number) => {
      y.set(pos);
      scrim.set(base * (1 - clamp(pos / Math.min(size, travel), 0, 1)));
    };
    const begin = (e: PointerEvent) => {
      mode = 'drag'; dragged = true;
      stop();
      ({ size, travel } = measure());
      grab = y.get();
      // the scrim carries on from wherever it was (a sheet can be caught while it is still arriving)
      base = clamp(scrim.get() / Math.max(0.05, 1 - clamp(grab / Math.min(size, travel), 0, 1)), 0, 1);
      // no jump when the slop is crossed: travel is counted from here
      sy = e.clientY;
      speed.reset(); speed.add(e.clientY, e.timeStamp);
      try { el.setPointerCapture(id); } catch { /* the pointer is already gone */ }
    };
    const down = (e: PointerEvent) => {
      if (mode !== 'idle' || !e.isPrimary || e.button > 0) return;
      target = e.target instanceof Element ? e.target : null;
      if (!target || target.closest(OWN_GESTURE)) return;
      grip = !!target.closest('[data-sheet-grip]');
      // with a mouse the body is for selecting text; the handle and the header drag
      if (!grip && e.pointerType === 'mouse') return;
      id = e.pointerId; sx = e.clientX; sy = e.clientY; mode = 'pending';
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== id || mode === 'idle') return;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (mode === 'pending') {
        // the bare header moves almost at once; a control inside it (Close) keeps a tap's worth of slop
        const slop = grip && !target?.closest('button, a[href]') ? 3 : AXIS_SLOP;
        if (Math.abs(dx) < slop && Math.abs(dy) < slop) return;
        if (Math.abs(dx) > Math.abs(dy) || (!grip && canScroll(target, dy))) { mode = 'idle'; id = -1; return; }
        begin(e);
        return;
      }
      speed.add(e.clientY, e.timeStamp);
      const raw = grab + (e.clientY - sy);
      place(raw >= 0 ? raw : -rubberBand(-raw, size));
    };
    const end = (e: PointerEvent, cancelled: boolean) => {
      if (e.pointerId !== id) return;
      const was = mode;
      mode = 'idle'; id = -1;
      if (was !== 'drag') return;
      const v = cancelled ? 0 : speed.get(e.timeStamp);
      const offset = y.get();
      if (!cancelled && shouldDismiss({ offset, size, velocity: v })) {
        // the throw starts on this frame, carrying the finger's velocity; the scrim follows the sheet down. The owner
        // is told now, and its exit adopts the throw (the leave effect) instead of starting one of its own.
        const t = { travel, past: false };
        thrown.current = t;
        const from = offset, base0 = scrim.get();
        runs.current.scrim?.stop();
        // a spring's first frame is its start: the sheet is put one frame along at the finger's speed, so the frame
        // after the release already shows it falling
        y.set(offset + Math.max(0, v) / 60);
        runs.current.y = animate(y, travel + OVERSHOOT, {
          ...spring.sheet, velocity: v,
          onUpdate: (p) => {
            scrim.set(base0 * (1 - clamp((p - from) / Math.max(1, Math.min(size, travel) - from), 0, 1)));
            if (p >= travel && !t.past) { t.past = true; if (finish.current) { runs.current.y?.stop(); finish.current(); } }
          },
          onComplete: () => { t.past = true; finish.current?.(); },
        });
        close.current();
        // an owner that keeps it open gets its sheet back, springing up from wherever the throw has got to
        requestAnimationFrame(() => { if (here.current && thrown.current === t) { thrown.current = null; settle(y.getVelocity()); } });
        return;
      }
      settle(v);
    };
    const settle = (v: number) => {
      if (reduce) { y.set(0); scrim.set(1); rested(); return; }
      runs.current.y = animate(y, 0, { ...spring.sheet, velocity: v, onComplete: rested });
      runs.current.scrim = animate(scrim, 1, tween('fast'));
    };
    const up = (e: PointerEvent) => end(e, false);
    const cancel = (e: PointerEvent) => end(e, true);
    // Touch: the browser must not start its own pan (and cancel the pointer) for a move the sheet takes, and the
    // page behind must never scroll. Anything an inner scroller can still use is left to it.
    let ty = 0;
    const touchstart = (e: TouchEvent) => { ty = e.touches[0]?.clientY ?? 0; };
    const touchmove = (e: TouchEvent) => {
      if (!e.cancelable) return;
      if (mode === 'drag') { e.preventDefault(); return; }
      const t = e.target instanceof Element ? e.target : null;
      if (t?.closest(OWN_GESTURE)) return;
      const dy = (e.touches[0]?.clientY ?? ty) - ty;
      if (dy !== 0 && !canScroll(t, dy)) e.preventDefault();
    };
    // a drag is not a tap: the click that follows one goes nowhere
    const click = (e: MouseEvent) => { if (dragged) { dragged = false; e.preventDefault(); e.stopPropagation(); } };
    const fresh = () => { dragged = false; };

    el.addEventListener('pointerdown', fresh, true);
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', cancel);
    el.addEventListener('touchstart', touchstart, { passive: true });
    el.addEventListener('touchmove', touchmove, { passive: false });
    el.addEventListener('click', click, true);
    return () => {
      el.removeEventListener('pointerdown', fresh, true);
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', cancel);
      el.removeEventListener('touchstart', touchstart);
      el.removeEventListener('touchmove', touchmove);
      el.removeEventListener('click', click, true);
    };
  }, [reduce]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div data-sheet-layer className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center" style={present ? undefined : { pointerEvents: 'none' }}>
      <motion.div className="sheet-scrim absolute inset-0" style={{ opacity: scrim }} onClick={onClose} aria-hidden="true" />
      <motion.div
        ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} data-sheet-panel data-stock={stock}
        style={{ y, opacity: alpha }}
        className="sheet relative flex max-h-[90vh] w-full max-w-lg flex-col outline-none"
      >
        {/* the handle and the header: the part you drag */}
        <div data-sheet-grip className="shrink-0 touch-none select-none px-6 pt-6">
          <div className="mx-auto -mt-2 mb-4 h-1 w-10 rounded-full bg-bone/20 sm:hidden" aria-hidden="true" />
          <div className="mb-5 flex items-start justify-between gap-4">
            <h2 className="t-display-3">{title}</h2>
            <button type="button" onClick={onClose} className="press -mr-2 -mt-2 grid h-11 w-11 shrink-0 place-items-center rounded-full text-concrete" aria-label="Close">
              <span className="grid h-8 w-8 place-items-center rounded-full bg-iron shadow-lit"><Icon name="close" size={15} weight="bold" /></span>
            </button>
          </div>
        </div>
        <div ref={body} data-sheet-body className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pb-[calc(24px+var(--safe-b))]">
          {children}
        </div>
      </motion.div>
    </div>
  );
}
