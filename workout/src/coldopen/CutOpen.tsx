// THE COLD OPEN (vibe: Cold Open). Pure black, one thin red line breathing, the name, TAP TO ENTER.
// The tap unlocks sound: a low drone, a watch ticking against a heartbeat, a slow push down a cold marble corridor
// while a chrome blade turns in the light. Then THE CUT: one hard hit, a diagonal slash, and the frame splits into
// two halves that slide apart over a crimson bleed, revealing Today already loaded underneath. One narrator line.
// Full sequence on the first open of the day; a 1.5 s cut after that. Tap skips at any point.
// Reduced motion: a still frame and a crossfade. Safety: one flash (the cut), nothing strobes.
import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { diffDays, todayISO } from '../logic/dates';
import { getState } from '../logic/store';
import { haptic, loop, narrate, prefetch, ready, vfx } from '../lib/vibe';
import { unlockAudio } from '../lib/audio';

const CUT_AT = 5.0; // seconds after the tap
const SOUNDS = ['drone', 'bed', 'tick', 'heart', 'rise', 'hit', 'slash', 'low'];
// the slash: from the right edge, high, to the left edge, lower (fractions of the screen)
const A = { x: 1.04, y: 0.31 }, B = { x: -0.04, y: 0.63 };
const CURVE = [0.72, 0, 0.12, 1] as const;

type Phase = 'gate' | 'scene' | 'cut';
const bladeMod = () => import('./blade');

function lineGroup(): 'open' | 'missed' {
  const ss = getState().sessions;
  if (!ss.length) return 'open';
  const last = ss.reduce((m, s) => (s.date > m ? s.date : m), ss[0].date);
  return diffDays(todayISO(), last) >= 2 ? 'missed' : 'open';
}

/** Two halves of whatever was on screen, split along the slash, sliding apart. `src` draws the frame. */
function Halves({ src, w, h }: { src: HTMLCanvasElement | null; w: number; h: number }) {
  const top = useRef<HTMLCanvasElement>(null), bot = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    [top.current, bot.current].forEach((c) => {
      if (!c) return;
      const d = Math.min(2, devicePixelRatio || 1);
      c.width = w * d; c.height = h * d;
      const x = c.getContext('2d')!;
      x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height);
      if (src) x.drawImage(src, 0, 0, c.width, c.height);
    });
  }, [src, w, h]);
  // direction of the cut and its normal, for the slide
  const dx = (B.x - A.x) * w, dy = (B.y - A.y) * h, len = Math.hypot(dx, dy);
  const ux = dx / len, uy = dy / len, nx = -uy, ny = ux; // n points down-left-ish → flip so the top half goes up
  const away = Math.max(w, h) * 0.75, slide = 46;
  const clipTop = `polygon(0 0, 100% 0, 100% ${A.y * 100 - 0.4}%, 0 ${B.y * 100 - 0.4}%)`;
  const clipBot = `polygon(0 ${B.y * 100}%, 100% ${A.y * 100}%, 100% 100%, 0 100%)`;
  const s = Math.sign(ny) || 1;
  return (
    <>
      <motion.canvas ref={top} className="absolute inset-0 h-full w-full" style={{ clipPath: clipTop }}
        initial={{ x: 0, y: 0 }} animate={{ x: [0, ux * slide, -nx * s * away + ux * slide], y: [0, uy * slide, -ny * s * away + uy * slide] }}
        transition={{ duration: 1.05, times: [0, 0.22, 1], ease: [CURVE, CURVE] }} />
      <motion.canvas ref={bot} className="absolute inset-0 h-full w-full" style={{ clipPath: clipBot }}
        initial={{ x: 0, y: 0 }} animate={{ x: [0, -ux * slide, nx * s * away - ux * slide], y: [0, -uy * slide, ny * s * away - uy * slide] }}
        transition={{ duration: 1.05, times: [0, 0.22, 1], ease: [CURVE, CURVE] }} />
    </>
  );
}

/** The crimson under the cut: a deep red field and ink blooming along the slash, fading to reveal the app. */
function Bleed({ w, h, quick }: { w: number; h: number; quick?: boolean }) {
  const ang = (Math.atan2((B.y - A.y) * h, (B.x - A.x) * w) * 180) / Math.PI + 180;
  return (
    <motion.div className="absolute inset-0 overflow-hidden" initial={{ opacity: 1 }} animate={{ opacity: 0 }}
      transition={{ duration: quick ? 0.5 : 0.8, delay: quick ? 0.12 : 0.22, ease: [0.4, 0, 0.6, 1] }}>
      <div className="absolute inset-0" style={{ background: 'radial-gradient(120% 60% at 50% 47%, #8A0611 0%, #3A0207 55%, #0B0001 100%)' }} />
      <motion.div className="absolute left-1/2 top-[47%] h-[70vmax] w-[150vmax] bg-cover bg-center"
        style={{ backgroundImage: 'url(assets/coldopen/bleed.webp)', mixBlendMode: 'screen', translateX: '-50%', translateY: '-50%', rotate: ang }}
        initial={{ scaleY: 0.08, opacity: 0.9 }} animate={{ scaleY: 1.1, opacity: 0.55 }} transition={{ duration: 1.1, ease: [0.05, 0.7, 0.1, 1] }} />
    </motion.div>
  );
}

/** The slash itself: a bright red line drawn across in 110 ms, glowing, then gone with the halves. */
function Slash({ w, h, fast }: { w: number; h: number; fast?: boolean }) {
  return (
    <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <defs><filter id="co-glow" x="-10%" y="-50%" width="120%" height="200%"><feGaussianBlur stdDeviation="5" /></filter></defs>
      {[{ f: 'url(#co-glow)', sw: 7, c: '#FF2A2F', o: 0.85 }, { f: undefined, sw: 1.6, c: '#FFE9E6', o: 1 }].map((l, i) => (
        <motion.line key={i} x1={A.x * w} y1={A.y * h} x2={B.x * w} y2={B.y * h} stroke={l.c} strokeWidth={l.sw} strokeLinecap="round" filter={l.f}
          initial={{ pathLength: 0, opacity: l.o }} animate={{ pathLength: 1, opacity: [l.o, l.o, 0] }}
          transition={{ pathLength: { duration: fast ? 0.09 : 0.11, ease: [0.5, 0, 0.9, 0.4] }, opacity: { duration: 0.7, times: [0, 0.35, 1] } }} />
      ))}
    </svg>
  );
}

export function CutOpen({ mode, reduce, onDone }: { mode: 'full' | 'short'; reduce: boolean; onDone: (full: boolean) => void }) {
  const [phase, setPhase] = useState<Phase>(mode === 'full' ? 'gate' : 'scene');
  const [frame, setFrame] = useState<HTMLCanvasElement | null>(null);
  const [caption, setCaption] = useState(false);
  const [still, setStill] = useState(false);
  const vid = useRef<HTMLVideoElement>(null);
  const bladeCv = useRef<HTMLCanvasElement>(null);
  const blade = useRef<{ dispose: () => void; render: () => void; start: () => void } | null>(null);
  const timers = useRef<number[]>([]);
  const stops = useRef<((f?: number) => void)[]>([]);
  const finished = useRef(false);
  const w = typeof innerWidth === 'number' ? innerWidth : 390, h = typeof innerHeight === 'number' ? innerHeight : 844;
  const later = (s: number, f: () => void) => { timers.current.push(window.setTimeout(f, s * 1000)); };

  const finish = (full: boolean) => {
    if (finished.current) return;
    finished.current = true;
    timers.current.forEach(clearTimeout);
    stops.current.forEach((s) => s(0.6));
    blade.current?.dispose(); blade.current = null;
    onDone(full);
  };

  // warm everything while the gate breathes, so the scene never stutters
  useEffect(() => {
    if (mode !== 'full') return;
    prefetch([...SOUNDS, 'open-0']);
    if (!reduce) void bladeMod().then((m) => m.preloadBlade());
    vid.current?.load();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // the short cut runs on its own: hairline, slash, halves, done
  useEffect(() => {
    if (mode !== 'short') return;
    if (reduce) { later(0.3, () => finish(false)); return; }
    // a beat of black with the hairline, then the slash
    later(0.35, () => { void vfx('slash', { gain: 0.8 }); haptic(20); setPhase('cut'); document.documentElement.classList.remove('cold'); });
    later(1.45, () => finish(false));
    return () => timers.current.forEach(clearTimeout);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const cut = () => {
    if (phase === 'cut') return;
    // freeze the frame: the corridor and the blade, as they were at the instant of the cut
    const c = document.createElement('canvas');
    const d = Math.min(2, devicePixelRatio || 1);
    c.width = w * d; c.height = h * d;
    const x = c.getContext('2d')!;
    x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height);
    try {
      const v = vid.current;
      if (v && v.readyState >= 2) {
        // object-fit: cover, plus the CSS push-in scale at this moment
        const sc = Math.max(c.width / v.videoWidth, c.height / v.videoHeight) * 1.14;
        x.drawImage(v, (c.width - v.videoWidth * sc) / 2, (c.height - v.videoHeight * sc) / 2, v.videoWidth * sc, v.videoHeight * sc);
      }
      x.fillStyle = 'rgba(8,12,20,0.28)'; x.fillRect(0, 0, c.width, c.height);
      if (bladeCv.current && blade.current) { blade.current.render(); x.drawImage(bladeCv.current, 0, 0, c.width, c.height); }
    } catch { /* a tainted or missing frame: the halves are black, the cut still lands */ }
    setFrame(c);
    stops.current.forEach((s) => s(0.05));
    void vfx('hit', { force: false }); void vfx('slash', { gain: 0.9 });
    haptic([30, 40, 60]);
    setPhase('cut');
    document.documentElement.classList.remove('cold');
    later(0.75, () => narrate(lineGroup(), { gap: 0 }));
    later(1.3, () => finish(true));
  };
  const cutRef = useRef(cut); cutRef.current = cut;

  const enter = async () => {
    if (phase !== 'gate') return;
    unlockAudio();
    if (reduce) {
      setStill(true);
      void vfx('low');
      later(0.5, () => narrate(lineGroup(), { gap: 0 }));
      later(1.4, () => { document.documentElement.classList.remove('cold'); finish(true); });
      return;
    }
    setPhase('scene');
    void vid.current?.play().catch(() => undefined);
    // the blade chunk is warm by now; mount it on its canvas
    void bladeMod().then((m) => {
      if (finished.current || !bladeCv.current) return;
      const b = m.mountBlade(bladeCv.current, 'intro');
      blade.current = b;
      void b.ready.then(() => b.start());
    });
    // sound: drone and bed swell, the watch ticks every second, the heart under it, a riser into the cut
    await ready(SOUNDS).catch(() => undefined);
    if (finished.current) return;
    void loop('drone', 1.4).then((s) => stops.current.push(s));
    void loop('bed', 2.5).then((s) => stops.current.push(s));
    for (let i = 0; i < 5; i++) void vfx('tick', { when: 0.45 + i });
    [0.95, 2.1, 3.15, 4.05].forEach((t) => void vfx('heart', { when: t }));
    void vfx('rise', { when: CUT_AT - 3.05 });
    later(1.5, () => setCaption(true));
    later(4.1, () => setCaption(false));
    later(CUT_AT - 0.18, () => stops.current.forEach((s) => s(0.08))); // a breath of silence before the hit
    later(CUT_AT, () => cutRef.current());
  };

  useEffect(() => () => { timers.current.forEach(clearTimeout); stops.current.forEach((s) => s(0.2)); blade.current?.dispose(); }, []);

  const tap = () => {
    if (phase === 'gate') void enter();
    else if (phase === 'scene') { timers.current.forEach(clearTimeout); timers.current = []; cutRef.current(); }
    else finish(mode === 'full');
  };

  return (
    <div className="co fixed inset-0 z-[90] overflow-hidden" onClick={tap} role="presentation">
      {/* under everything during the cut: the crimson bleed (the app is already there beneath it) */}
      {phase === 'cut' && <Bleed w={w} h={h} quick={mode === 'short'} />}

      {/* the scene: corridor clip, push-in, the blade */}
      {mode === 'full' && phase !== 'cut' && (
        <div className="absolute inset-0 bg-black">
          <motion.div className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: phase === 'scene' || still ? 1 : 0 }} transition={{ duration: still ? 0.4 : 1.3, ease: [0.4, 0, 0.2, 1] }}>
            <motion.div className="absolute inset-0" initial={{ scale: 1.03 }} animate={{ scale: phase === 'scene' ? 1.14 : 1.03 }} transition={{ duration: CUT_AT + 0.4, ease: [0.3, 0, 0.6, 1] }}>
              <img src="assets/coldopen/corridor.webp" alt="" className="absolute inset-0 h-full w-full object-cover" />
              {!reduce && <video ref={vid} className="co-grade absolute inset-0 h-full w-full object-cover" muted playsInline preload="auto" poster="assets/coldopen/corridor.webp">
                <source src="assets/coldopen/push.mp4" type='video/mp4; codecs="avc1.64001F"' />
                <source src="assets/coldopen/push.webm" type="video/webm" />
              </video>}
            </motion.div>
            <div className="absolute inset-0" style={{ background: 'linear-gradient(180deg, rgba(10,16,28,0.55) 0%, rgba(4,6,10,0.05) 40%, rgba(0,0,0,0.7) 100%)' }} />
          </motion.div>
          {!reduce && <motion.canvas ref={bladeCv} className="absolute inset-x-0 top-[14%] h-[62%] w-full" initial={{ opacity: 0 }} animate={{ opacity: phase === 'scene' ? 1 : 0 }} transition={{ duration: 1.6, delay: 0.7 }} />}
          {/* letterbox */}
          <motion.div className="absolute inset-x-0 top-0 bg-black" initial={{ height: 0 }} animate={{ height: phase === 'scene' ? '9%' : 0 }} transition={{ duration: 1.2, ease: [0.4, 0, 0.2, 1] }} />
          <motion.div className="absolute inset-x-0 bottom-0 bg-black" initial={{ height: 0 }} animate={{ height: phase === 'scene' ? '9%' : 0 }} transition={{ duration: 1.2, ease: [0.4, 0, 0.2, 1] }} />
          <AnimatePresence>
            {caption && (
              <motion.p key="cap" className="co-serif absolute inset-x-0 bottom-[12%] text-center text-[13px] italic tracking-[0.18em] text-[#EDE6D8]/80"
                initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.9 }}>
                Manhattan. After hours.
              </motion.p>
            )}
          </AnimatePresence>
        </div>
      )}

      {mode === 'short' && phase !== 'cut' && (
        <div className="absolute inset-0 bg-black">
          <svg className="absolute inset-0 h-full w-full" viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
            <motion.line x1={A.x * w} y1={A.y * h} x2={B.x * w} y2={B.y * h} stroke="#C0101C" strokeWidth={1} initial={{ opacity: 0 }} animate={{ opacity: 0.7 }} transition={{ duration: 0.25 }} />
          </svg>
        </div>
      )}

      {/* the gate */}
      <AnimatePresence>
        {mode === 'full' && phase === 'gate' && !still && (
          <motion.div key="gate" className="absolute inset-0 grid place-items-center bg-black" exit={{ opacity: 0, transition: { duration: still ? 0.35 : 0.9 } }}>
            <div className="relative flex w-full flex-col items-center">
              <p className="co-serif text-[15px] tracking-[0.46em] text-[#EDE6D8]" style={{ marginRight: '-0.46em' }}>N/G12 IRON ROOM</p>
              <div className={`co-line mt-6 ${reduce ? '' : 'co-breathe'}`} aria-hidden="true" />
              <motion.p className="mt-6 text-[11px] font-semibold tracking-[0.5em] text-[#EDE6D8]/55" style={{ marginRight: '-0.5em' }}
                initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: reduce ? 0 : 0.9, duration: 0.8 }}>TAP TO ENTER</motion.p>
            </div>
            <button type="button" className="absolute right-3 top-[calc(10px+var(--safe-t))] h-11 px-3 text-[12px] tracking-[0.2em] text-[#EDE6D8]/40"
              onClick={(e) => { e.stopPropagation(); document.documentElement.classList.remove('cold'); finish(false); }}>SKIP</button>
          </motion.div>
        )}
      </AnimatePresence>
      {still && <div className="co-line absolute left-1/2 top-1/2 -translate-x-1/2" aria-hidden="true" />}

      {/* the cut */}
      {phase === 'cut' && (
        <>
          <Halves src={mode === 'full' ? frame : null} w={w} h={h} />
          <Slash w={w} h={h} fast={mode === 'short'} />
        </>
      )}
      <span className="sr-only" aria-live="polite">{phase === 'gate' ? 'N/G12 Iron Room. Tap to enter.' : ''}</span>
    </div>
  );
}
