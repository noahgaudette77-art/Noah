// One scrub for every chart: a finger, a pointer or the arrow keys picks a reading.
//   touch   starts after a sideways move or a 120 ms press, so a vertical drag still scrolls the page
//           (the surface carries touch-action: pan-y); once started it holds the page still
//   mouse   hovering scrubs; leaving lets go
//   keys    arrows step, Home and End jump, Escape lets go
// On release `returning` is true for the 160 ms the tag takes to go home.
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as RPointerEvent } from 'react';
import { buzz } from '../lib/sfx';
import { ms } from '../motion/tokens';

export function useScrub<T extends HTMLElement>(opts: {
  /** the readings that can be picked, in order (indices into the chart's data) */
  order: number[];
  /** the reading nearest a pointer position */
  indexAt: (clientX: number, el: T) => number | null;
  onScrub?: (index: number | null) => void;
}) {
  const { order, indexAt, onScrub } = opts;
  const hit = useRef<T>(null);
  const [sel, setSel] = useState<number | null>(null);
  const [returning, setReturning] = useState(false);
  const [byKey, setByKey] = useState(false);
  const press = useRef<{ id: number; x: number; y: number; at: number; timer: number; active: boolean } | null>(null);
  const told = useRef<number | null>(null);
  useEffect(() => { if (told.current !== sel) { told.current = sel; onScrub?.(sel); } }, [sel]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!returning) return; const t = setTimeout(() => setReturning(false), ms.fast + 40); return () => clearTimeout(t); }, [returning]);
  // a scrub that has started keeps the page from scrolling under it
  useEffect(() => {
    const el = hit.current;
    if (!el) return;
    const stop = (e: TouchEvent) => { if (press.current?.active && e.cancelable) e.preventDefault(); };
    el.addEventListener('touchmove', stop, { passive: false });
    return () => { el.removeEventListener('touchmove', stop); if (press.current) clearTimeout(press.current.timer); };
  }, []);

  const pick = (i: number | null) => {
    if (i == null || i === sel) return;
    setByKey(false); setReturning(false); setSel(i);
    buzz(3); // TODO: haptic('tick') from src/motion/haptics.ts once it exists
  };
  const at = (x: number) => (hit.current ? indexAt(x, hit.current) : null);
  const release = () => {
    if (press.current) { clearTimeout(press.current.timer); press.current = null; }
    if (sel != null) { setSel(null); setReturning(true); }
  };
  const handlers = {
    onPointerDown: (e: RPointerEvent<T>) => {
      if (!order.length) return;
      if (e.pointerType === 'mouse') { pick(at(e.clientX)); return; }
      const { clientX, clientY, pointerId } = e;
      const el = e.currentTarget;
      const start = () => { const p = press.current; if (!p || p.active) return; p.active = true; try { el.setPointerCapture(pointerId); } catch { /* gone */ } pick(at(p.at)); };
      press.current = { id: pointerId, x: clientX, y: clientY, at: clientX, active: false, timer: window.setTimeout(start, 120) };
    },
    onPointerMove: (e: RPointerEvent<T>) => {
      if (e.pointerType === 'mouse') { pick(at(e.clientX)); return; }
      const p = press.current;
      if (!p || p.id !== e.pointerId) return;
      if (!p.active) {
        const dx = Math.abs(e.clientX - p.x), dy = Math.abs(e.clientY - p.y);
        p.at = e.clientX;
        if (dx > 6 && dx > dy) { clearTimeout(p.timer); p.active = true; try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* gone */ } }
        else if (dy > 10) { clearTimeout(p.timer); press.current = null; return; }
        else return;
      }
      pick(at(e.clientX));
    },
    onPointerUp: release,
    onPointerCancel: release,
    onPointerLeave: (e: RPointerEvent<T>) => { if (e.pointerType === 'mouse') release(); },
    onBlur: release,
    onKeyDown: (e: KeyboardEvent<T>) => {
      if (!order.length) return;
      const i = sel != null ? order.indexOf(sel) : order.length - 1;
      const to = e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? i - 1 : e.key === 'ArrowRight' || e.key === 'ArrowUp' ? i + 1 : e.key === 'Home' ? 0 : e.key === 'End' ? order.length - 1 : e.key === 'Escape' ? -2 : null;
      if (to == null) return;
      e.preventDefault();
      if (to === -2) { release(); return; }
      setReturning(false); setSel(order[Math.min(order.length - 1, Math.max(0, to))]); setByKey(true);
    },
  };
  return { hit, sel, returning, byKey, handlers };
}
