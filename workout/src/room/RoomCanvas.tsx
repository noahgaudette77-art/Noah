// The room behind every screen: a still 1980s gym photograph for the current zone (no people, no
// motion), darkened under a scrim so content stays legible. three.js loads only when a screen has
// 3D props (milestone plates, the rest dumbbell) and draws them on a transparent canvas on top.
import { motion, useReducedMotion } from 'framer-motion';
import { dur, ease } from '../lib/motion';
import { useEffect, useRef, useState } from 'react';
import { getState, useStore } from '../logic/store';
import { onRoom, propViews, roomState } from './state';
import { ZONE_FILES } from './zones.gen';
import type { Room } from './engine';
import type { Atmos } from './atmos';
import type { PropKind } from './state';

const phone = () => matchMedia('(max-width: 820px), (pointer: coarse)').matches;
function webgl() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
}

// Warm-up request: the workout screen asks for the props it will need, during idle time after it has settled.
const warm = { kinds: new Set<PropKind>(), fire: () => {} };
export function prewarmRoom(kinds: PropKind[]) {
  kinds.forEach((k) => warm.kinds.add(k));
  const idle = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback ?? ((cb: () => void) => setTimeout(cb, 200));
  idle(() => warm.fire(), { timeout: 2500 });
}

export function RoomCanvas() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const room = useRef<Room | null>(null);
  const loading = useRef(false);
  const reduce = useReducedMotion();
  const clean = useStore((s) => s.settings.clean);
  const battery = useStore((s) => s.settings.battery);
  const [zone, setZone] = useState(roomState().override?.zone ?? roomState().zone);

  // The atmosphere layer (WebGL): lit, breathing room over the same photo. Never in Clean mode.
  const atmosEl = useRef<HTMLCanvasElement>(null);
  const atmos = useRef<Atmos | null>(null);
  const [glOn, setGlOn] = useState(false);
  useEffect(() => {
    if (clean || !webgl()) return;
    let dead = false;
    // start once the page has painted and gone idle, so the first load is never held up by the GL layer
    const idleStart = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback ?? ((cb: () => void) => setTimeout(cb, 300));
    idleStart(() => void import('./atmos').then(({ Atmos, zoneFiles }) => {
      if (dead || !atmosEl.current) return;
      try {
        const a = new Atmos(atmosEl.current, () => getState().settings.battery === 'on' || matchMedia('(prefers-reduced-motion: reduce)').matches, phone() ? Math.min(devicePixelRatio, 1) * 0.85 : Math.min(devicePixelRatio, 1.25));
        atmos.current = a;
        a.onFirstFrame = () => setGlOn(true);
        const z0 = roomState().override?.zone ?? roomState().zone;
        if (z0) void a.show(zoneFiles(ZONE_FILES[z0].photo));
        const idle = (window as unknown as { requestIdleCallback?: (cb: () => void) => number }).requestIdleCallback ?? ((cb: () => void) => setTimeout(cb, 600));
        idle(() => { for (const k of Object.keys(ZONE_FILES)) void a.load(zoneFiles(ZONE_FILES[k as keyof typeof ZONE_FILES].photo)); });
      } catch { /* no GL: the CSS room stays */ }
    }), { timeout: 900 });
    return () => { dead = true; atmos.current?.dispose(); atmos.current = null; setGlOn(false); };
  }, [clean]);
  useEffect(() => {
    if (!atmos.current || !zone) return;
    void import('./atmos').then(({ zoneFiles }) => atmos.current?.show(zoneFiles(ZONE_FILES[zone].photo)));
  }, [zone]);
  useEffect(() => { atmos.current?.kick(); }, [battery, reduce]);

  useEffect(() => { document.documentElement.classList.toggle('clean', clean); }, [clean]);

  useEffect(() => {
    const start = async () => {
      if (room.current) { if (warm.kinds.size) void room.current.prewarm([...warm.kinds]); return; }
      if (loading.current || (!propViews().size && !warm.kinds.size) || !webgl()) return;
      loading.current = true;
      const { Room } = await import('./engine');
      if (!canvas.current) return;
      room.current = new Room({
        canvas: canvas.current,
        phone: phone(),
        panorama: false,
        clean: () => getState().settings.clean,
        still: () => getState().settings.battery === 'on' || matchMedia('(prefers-reduced-motion: reduce)').matches,
      });
      if (warm.kinds.size) void room.current.prewarm([...warm.kinds]);
    };
    const sync = () => { setZone(roomState().override?.zone ?? roomState().zone); void start(); };
    warm.fire = () => void start();
    sync();
    return onRoom(sync);
  }, []);
  useEffect(() => () => { room.current?.dispose(); room.current = null; }, []);
  useEffect(() => { room.current?.poke(); }, [clean, battery, reduce]);

  // Zone swaps: the incoming photo decodes first, then fades in over the current one, which is removed only
  // once the new one is fully opaque. No blur, no black frame between rooms.
  const [layers, setLayers] = useState<{ zone: NonNullable<typeof zone>; ready: boolean }[]>(() => (zone ? [{ zone, ready: true }] : []));
  useEffect(() => {
    if (!zone) { setLayers([]); return; }
    setLayers((ls) => (ls[ls.length - 1]?.zone === zone ? ls : [...ls.filter((l) => l.ready), { zone, ready: false }]));
  }, [zone]);
  const markReady = (zn: string) => setLayers((ls) => ls.map((l) => (l.zone === zn ? { ...l, ready: true } : l)));
  const settle = (zn: string) => setLayers((ls) => { const i = ls.findIndex((l) => l.zone === zn); return i > 0 && i === ls.length - 1 ? ls.slice(i) : ls; });
  return (
    <div data-room aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 bg-soot">
      {layers.map((l, i) => {
        const z = ZONE_FILES[l.zone];
        const first = i === 0 && layers.length === 1;
        return (
          <motion.div key={l.zone} className="absolute inset-0" initial={{ opacity: first ? 1 : 0 }} animate={{ opacity: l.ready ? 1 : 0 }}
            transition={{ duration: reduce ? dur.xs : 0.5, ease: ease.decel }} onAnimationComplete={() => l.ready && settle(l.zone)}>
            {first && <div className="absolute inset-0 scale-105 bg-cover bg-center blur-md" style={{ backgroundImage: `url(${z.placeholder})` }} />}
            <picture>
              <source srcSet={z.avif} type="image/avif" />
              <img src={z.photo} alt="" decoding="async" className="room-photo absolute inset-0 h-full w-full object-cover"
                ref={(img) => { if (img && !l.ready && img.complete) void img.decode().catch(() => undefined).then(() => markReady(l.zone)); }}
                onLoad={(e) => { if (!l.ready) void e.currentTarget.decode().catch(() => undefined).then(() => markReady(l.zone)); }}
                onError={() => markReady(l.zone)} />
            </picture>
          </motion.div>
        );
      })}
      <div className="ambient" />
      <canvas ref={atmosEl} className="absolute inset-0 h-full w-full transition-opacity duration-500" style={{ opacity: glOn ? 1 : 0 }} />
      <canvas ref={canvas} className="absolute inset-0 h-full w-full" />
      <div className="vignette" />
    </div>
  );
}
