// THE COLD OPEN (vibe: Cold Open), set as a title sequence.
// Gate: black, the wordmark, one red hairline breathing, "Tap to enter". The tap unlocks sound: a low drone, a watch
// ticking against a heartbeat, a slow push down a cold corridor. Over it, the day and then today's session title in
// the serif. Then THE CUT: a red hairline draws across the middle, one hit, and the frame parts top and bottom onto
// Today, already loaded underneath. One narrator line.
// Full sequence on the first open of the day; a 1.4 s cut after that. Tap skips at any point.
// Reduced motion: a still and a fade. Safety: nothing flashes or strobes.
import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { diffDays, todayISO } from '../logic/dates';
import { getState } from '../logic/store';
import { haptic, loop, narrate, prefetch, ready, vfx } from '../lib/vibe';
import { unlockAudio } from '../lib/audio';
import { dayNumber, suggestedKey } from '../logic/motivation';
import { featuredDay } from '../logic/schedule';
import { META, dayByKey } from '../data/program';

const CUT_AT = 4.2; // seconds after the tap
const SOUNDS = ['drone', 'bed', 'tick', 'heart', 'rise', 'hit', 'slash', 'low'];
const EASE = [0.76, 0, 0.24, 1] as const; // in-out, for the parting
const DECEL = [0.16, 1, 0.3, 1] as const;
const BONE = '#ECE6DB';
const RED = '#E2383F';

type Phase = 'gate' | 'scene' | 'cut';

function lineGroup(): 'open' | 'missed' {
  const ss = getState().sessions;
  if (!ss.length) return 'open';
  const last = ss.reduce((m, s) => (s.date > m ? s.date : m), ss[0].date);
  return diffDays(todayISO(), last) >= 2 ? 'missed' : 'open';
}

/** Today's card: the day number and the session the app will open on. Never throws. */
function billing(): { day: string; title: string; sub: string } {
  try {
    const d = todayISO();
    const fd = featuredDay(d);
    const key = fd.started ? suggestedKey(getState().sessions, d) : fd.plan.key;
    const p = dayByKey(key);
    return { day: fd.started ? `Day ${dayNumber(d)} of 365` : `Day one · ${META.startDate}`, title: p.title, sub: p.subtitle };
  } catch {
    return { day: 'Today', title: 'Iron Room', sub: '' };
  }
}

/** The frame parts along the middle: top half up, bottom half down. `src` is the frozen frame; without one, `children`
 *  (live DOM) is drawn into each half instead. */
function Halves({ src, w, h, fast, children }: { src: HTMLCanvasElement | null; w: number; h: number; fast?: boolean; children?: React.ReactNode }) {
  const top = useRef<HTMLCanvasElement>(null), bot = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    [top.current, bot.current].forEach((c) => {
      if (!c) return;
      const d = Math.min(2, devicePixelRatio || 1);
      c.width = w * d; c.height = h * d;
      const x = c.getContext('2d')!;
      x.fillStyle = '#0B0A09'; x.fillRect(0, 0, c.width, c.height);
      if (src) x.drawImage(src, 0, 0, c.width, c.height);
    });
  }, [src, w, h]);
  const t = { duration: fast ? 0.8 : 1.05, delay: fast ? 0.16 : 0.26, ease: EASE };
  if (children) return (
    <>
      {(['inset(0 0 50% 0)', 'inset(50% 0 0 0)'] as const).map((clip, i) => (
        <motion.div key={i} className="absolute inset-0 grid place-items-center" style={{ clipPath: clip, background: '#0B0A09' }}
          initial={{ y: 0 }} animate={{ y: (i ? 1 : -1) * h * 0.52 }} transition={t}>{children}</motion.div>
      ))}
    </>
  );
  return (
    <>
      <motion.canvas ref={top} className="absolute inset-0 h-full w-full" style={{ clipPath: 'inset(0 0 50% 0)' }}
        initial={{ y: 0 }} animate={{ y: -h * 0.52 }} transition={t} />
      <motion.canvas ref={bot} className="absolute inset-0 h-full w-full" style={{ clipPath: 'inset(50% 0 0 0)' }}
        initial={{ y: 0 }} animate={{ y: h * 0.52 }} transition={t} />
    </>
  );
}

/** The cut: a red hairline drawn from the centre outwards, then gone as the halves part. */
function Line({ fast }: { fast?: boolean }) {
  return (
    <motion.div className="pointer-events-none absolute inset-x-0 top-1/2 h-px -translate-y-1/2" style={{ background: RED, transformOrigin: '50% 50%' }}
      initial={{ scaleX: 0, opacity: 1 }} animate={{ scaleX: 1, opacity: [1, 1, 0] }}
      transition={{ scaleX: { duration: fast ? 0.18 : 0.26, ease: DECEL }, opacity: { duration: fast ? 0.7 : 0.95, times: [0, 0.45, 1] } }} />
  );
}

/** The wordmark as the gate shows it. */
function Mark({ size = 54 }: { size?: number }) {
  return (
    <div className="flex flex-col items-center">
      <p className="co-serif leading-none" style={{ fontSize: size, color: BONE, letterSpacing: '-0.01em' }}>N/G12</p>
      <p className="mt-4 text-[10px] font-medium uppercase" style={{ letterSpacing: '0.42em', marginRight: '-0.42em', color: 'rgba(236,230,219,0.62)' }}>Iron Room</p>
    </div>
  );
}

export function CutOpen({ mode, reduce, onDone }: { mode: 'full' | 'short'; reduce: boolean; onDone: (full: boolean) => void }) {
  const [phase, setPhase] = useState<Phase>(mode === 'full' ? 'gate' : 'scene');
  const [frame, setFrame] = useState<HTMLCanvasElement | null>(null);
  const [beat, setBeat] = useState(0); // 0 nothing, 1 the day, 2 the title, 3 titles gone
  const [still, setStill] = useState(false);
  const [bill] = useState(billing);
  const vid = useRef<HTMLVideoElement>(null);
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
    onDone(full);
  };

  // warm everything while the gate breathes, so the scene never stutters
  useEffect(() => {
    if (mode !== 'full') return;
    prefetch([...SOUNDS, 'open-0']);
    vid.current?.load();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // the short cut runs on its own: the mark, the hairline, the parting, done
  useEffect(() => {
    if (mode !== 'short') return;
    if (reduce) { later(0.5, () => finish(false)); return; }
    later(0.62, () => { void vfx('slash', { gain: 0.55 }); haptic(16); setPhase('cut'); document.documentElement.classList.remove('cold'); });
    later(1.65, () => finish(false));
    return () => timers.current.forEach(clearTimeout);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const cut = () => {
    if (phase === 'cut') return;
    // freeze the frame as it was at the instant of the cut
    const c = document.createElement('canvas');
    const d = Math.min(2, devicePixelRatio || 1);
    c.width = w * d; c.height = h * d;
    const x = c.getContext('2d')!;
    x.fillStyle = '#0B0A09'; x.fillRect(0, 0, c.width, c.height);
    try {
      const v = vid.current;
      if (v && v.readyState >= 2) {
        const sc = Math.max(c.width / v.videoWidth, c.height / v.videoHeight) * 1.1;
        x.filter = 'grayscale(0.85) contrast(1.08) brightness(0.62)';
        x.drawImage(v, (c.width - v.videoWidth * sc) / 2, (c.height - v.videoHeight * sc) / 2, v.videoWidth * sc, v.videoHeight * sc);
        x.filter = 'none';
      }
      const g = x.createLinearGradient(0, 0, 0, c.height);
      g.addColorStop(0, 'rgba(11,10,9,0.55)'); g.addColorStop(0.45, 'rgba(11,10,9,0.15)'); g.addColorStop(1, 'rgba(11,10,9,0.8)');
      x.fillStyle = g; x.fillRect(0, 0, c.width, c.height);
    } catch { /* a tainted or missing frame: the halves are black, the cut still lands */ }
    setFrame(c);
    stops.current.forEach((s) => s(0.05));
    void vfx('hit', { force: false }); void vfx('slash', { gain: 0.7 });
    haptic([26, 40, 50]);
    setPhase('cut');
    document.documentElement.classList.remove('cold');
    later(0.8, () => narrate(lineGroup(), { gap: 0 }));
    later(1.4, () => finish(true));
  };
  const cutRef = useRef(cut); cutRef.current = cut;

  const enter = async () => {
    if (phase !== 'gate') return;
    unlockAudio();
    if (reduce) {
      setStill(true);
      void vfx('low');
      later(0.6, () => narrate(lineGroup(), { gap: 0 }));
      later(1.8, () => { document.documentElement.classList.remove('cold'); finish(true); });
      return;
    }
    setPhase('scene');
    void vid.current?.play().catch(() => undefined);
    later(0.7, () => setBeat(1));
    later(1.5, () => setBeat(2));
    later(CUT_AT - 0.75, () => setBeat(3));
    // sound: drone and bed swell, the watch ticks every second, the heart under it, a riser into the cut
    await ready(SOUNDS).catch(() => undefined);
    if (finished.current) return;
    void loop('drone', 1.4).then((s) => stops.current.push(s));
    void loop('bed', 2.5).then((s) => stops.current.push(s));
    for (let i = 0; i < 4; i++) void vfx('tick', { when: 0.45 + i });
    [0.9, 1.95, 2.95].forEach((t) => void vfx('heart', { when: t }));
    void vfx('rise', { when: CUT_AT - 2.6 });
    later(CUT_AT - 0.18, () => stops.current.forEach((s) => s(0.08))); // a breath of silence before the hit
    later(CUT_AT, () => cutRef.current());
  };

  useEffect(() => () => { timers.current.forEach(clearTimeout); stops.current.forEach((s) => s(0.2)); }, []);

  const tap = () => {
    if (phase === 'gate') void enter();
    else if (phase === 'scene') { timers.current.forEach(clearTimeout); timers.current = []; cutRef.current(); }
    else finish(mode === 'full');
  };

  return (
    <div className="co fixed inset-0 z-[90] overflow-hidden" onClick={tap} role="presentation">
      {/* the scene: the corridor, graded cold, pushing in slowly; the billing over it */}
      {mode === 'full' && phase !== 'cut' && (
        <div className="absolute inset-0" style={{ background: '#0B0A09' }}>
          <motion.div className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: phase === 'scene' || still ? 1 : 0 }} transition={{ duration: still ? 0.5 : 1.4, ease: [0.4, 0, 0.2, 1] }}>
            <motion.div className="absolute inset-0" initial={{ scale: 1.02 }} animate={{ scale: phase === 'scene' ? 1.1 : 1.02 }} transition={{ duration: CUT_AT + 0.4, ease: [0.3, 0, 0.6, 1] }}>
              <img src="assets/coldopen/corridor.webp" alt="" className="co-grade absolute inset-0 h-full w-full object-cover" />
              {!reduce && <video ref={vid} className="co-grade absolute inset-0 h-full w-full object-cover" muted playsInline preload="auto" poster="assets/coldopen/corridor.webp">
                <source src="assets/coldopen/push.mp4" type='video/mp4; codecs="avc1.64001F"' />
                <source src="assets/coldopen/push.webm" type="video/webm" />
              </video>}
            </motion.div>
            <div className="absolute inset-0" style={{ background: 'linear-gradient(180deg, rgba(11,10,9,0.72) 0%, rgba(11,10,9,0.2) 38%, rgba(11,10,9,0.35) 62%, rgba(11,10,9,0.92) 100%)' }} />
          </motion.div>
          {/* the billing: the day, then the session, lower third */}
          <div className="absolute inset-x-0 bottom-[calc(15%+var(--safe-b))] px-8 text-center">
            <AnimatePresence>
              {(beat === 1 || beat === 2 || still) && (
                <motion.p key="day" className="text-[11px] font-medium uppercase" style={{ letterSpacing: '0.32em', marginRight: '-0.32em', color: 'rgba(236,230,219,0.7)' }}
                  initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.5 } }} transition={{ duration: 0.8 }}>
                  {bill.day}
                </motion.p>
              )}
            </AnimatePresence>
            <AnimatePresence>
              {(beat === 2 || still) && (
                <motion.div key="title" initial={{ opacity: 0, filter: 'blur(10px)', y: 6 }} animate={{ opacity: 1, filter: 'blur(0px)', y: 0 }}
                  exit={{ opacity: 0, filter: 'blur(6px)', transition: { duration: 0.55 } }} transition={{ duration: 1.1, ease: DECEL }}>
                  <p className="co-serif mt-4 text-[min(13vw,64px)] leading-[0.95]" style={{ color: BONE, letterSpacing: '-0.015em' }}>{bill.title}</p>
                  {bill.sub && <p className="co-serif mt-3 text-[16px] italic" style={{ color: 'rgba(236,230,219,0.62)' }}>{bill.sub}</p>}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      )}

      {/* the short cut: the mark on black, a hairline under it */}
      {mode === 'short' && phase !== 'cut' && (
        <div className="absolute inset-0 grid place-items-center" style={{ background: '#0B0A09' }}>
          <motion.div initial={{ opacity: 0, filter: 'blur(8px)' }} animate={{ opacity: 1, filter: 'blur(0px)' }} transition={{ duration: 0.45, ease: DECEL }}>
            <Mark size={46} />
          </motion.div>
        </div>
      )}

      {/* the gate */}
      <AnimatePresence>
        {mode === 'full' && phase === 'gate' && !still && (
          <motion.div key="gate" className="absolute inset-0 grid place-items-center" style={{ background: '#0B0A09' }} exit={{ opacity: 0, transition: { duration: 0.9 } }}>
            <motion.div className="flex flex-col items-center" initial={{ opacity: 0, filter: 'blur(10px)' }} animate={{ opacity: 1, filter: 'blur(0px)' }} transition={{ duration: reduce ? 0.2 : 1.1, ease: DECEL }}>
              <Mark />
              <div className={`co-line mt-9 ${reduce ? '' : 'co-breathe'}`} aria-hidden="true" />
            </motion.div>
            <motion.p className="absolute inset-x-0 bottom-[calc(44px+var(--safe-b))] text-center text-[10.5px] font-medium uppercase" style={{ letterSpacing: '0.38em', marginRight: '-0.38em', color: 'rgba(236,230,219,0.5)' }}
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: reduce ? 0 : 1.0, duration: 0.9 }}>Tap to enter</motion.p>
            <button type="button" className="absolute right-3 top-[calc(10px+var(--safe-t))] h-11 px-3 text-[10.5px] font-medium uppercase" style={{ letterSpacing: '0.24em', color: 'rgba(236,230,219,0.42)' }}
              onClick={(e) => { e.stopPropagation(); document.documentElement.classList.remove('cold'); finish(false); }}>Skip</button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* the cut */}
      {phase === 'cut' && (
        <>
          {mode === 'full' ? <Halves src={frame} w={w} h={h} /> : <Halves src={null} w={w} h={h} fast><Mark size={46} /></Halves>}
          <Line fast={mode === 'short'} />
        </>
      )}
      <span className="sr-only" aria-live="polite">{phase === 'gate' ? 'N/G12 Iron Room. Tap to enter.' : ''}</span>
    </div>
  );
}
