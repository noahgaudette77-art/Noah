import { AnimatePresence, MotionConfig, type Variants, motion, useReducedMotion } from 'framer-motion';
import { Suspense, lazy, useEffect, useRef } from 'react';
import { dur, ease, lastTap } from './lib/motion';
import { choreograph } from './lib/choreo';
import { Skeleton } from './components/ui';
import { Shell } from './components/Shell';
import { RoomCanvas } from './room/RoomCanvas';
import { ColdOpen } from './components/ColdOpen';
import { setRoom, zoneForPath } from './room/state';
import { match, useRoute } from './lib/router';
import { getState, useStore } from './logic/store';
import { execLevel, vibeOf } from './logic/storage';
import { Atmos } from './coldopen/Atmos';
import { vfx } from './lib/vibe';
import DayScreen from './screens/DayScreen';
import ExerciseDetail from './screens/ExerciseDetail';
import History from './screens/History';
import Settings from './screens/Settings';
import Summary from './screens/Summary';
import Today from './screens/Today';
import Week from './screens/Week';
import Workout from './screens/Workout';

function screenFor(path: string) {
  if (path === '/') return <Today />;
  if (path === '/week') return <Week />;
  if (path === '/body') return <BodyPage />;
  if (path === '/history') return <History />;
  if (path === '/settings') return <Settings />;
  let m = match(path, '/exercise/:id');
  if (m) return <ExerciseDetail id={m.id} />;
  m = match(path, '/day/:date');
  if (m) return <DayScreen date={m.date} />;
  m = match(path, '/summary/:id');
  if (m) return <Summary id={m.id} />;
  return <Today />;
}

const Body = lazy(() => import('./screens/Body'));
const BodyPage = () => (
  <Suspense fallback={<div className="gutter mx-auto max-w-5xl space-y-5 pt-16"><Skeleton className="h-24 w-64" /><Skeleton className="h-80" /><Skeleton className="h-72" /></div>}><Body /></Suspense>
);

const FULLSCREEN = (p: string) => p === '/workout' || p.startsWith('/summary');

// Route choreography. Tabs are peers: a quick crossfade, nothing moves. Detail pages push in from the right
// and back out to it. The session grows out of the Start button you tapped; the summary rises from below.
// The old page never blocks the new one: it pops out of layout and fades in 100 ms.
const TABS = ['/', '/week', '/body', '/history'];
type Kind = 'tab' | 'cut' | 'push' | 'pop' | 'session' | 'summary';
function kindOf(from: string, to: string): Kind {
  if (to === '/workout') return 'session';
  if (to.startsWith('/summary')) return 'summary';
  if (TABS.includes(to) && TABS.includes(from)) return 'tab';
  if (TABS.includes(to)) return 'pop';
  return 'push';
}
/** radius that just covers the farthest screen corner from the tap */
const revealRadius = () => Math.ceil(Math.hypot(Math.max(lastTap.x, innerWidth - lastTap.x), Math.max(lastTap.y, innerHeight - lastTap.y))) + 8;
// Cold Open vibe: tabs change with a hard diagonal wipe (no fade), the new page sliced in from the right
// the leading edge starts on the right border and crosses at a slant; the old page stays put underneath until covered
const WIPE_FROM = 'polygon(100% 0%, 140% 0%, 140% 100%, 122% 100%)';
const WIPE_TO = 'polygon(-24% 0%, 140% 0%, 140% 100%, -2% 100%)';
const pageMotion: Variants = {
  initial: (k: Kind) =>
    k === 'tab' ? { opacity: 0 }
    : k === 'cut' ? { clipPath: WIPE_FROM, zIndex: 2, position: 'relative' }
    : k === 'push' ? { opacity: 0, x: 24 }
    : k === 'pop' ? { opacity: 0, x: -24 }
    // clip-path, not transform: the workout pins its Log button with position: fixed
    : k === 'session' ? { opacity: 0.4, clipPath: `circle(28px at ${Math.round(lastTap.x)}px ${Math.round(lastTap.y)}px)` }
    : { opacity: 0, y: 28 },
  enter: (k: Kind) => ({
    opacity: 1, x: 0, y: 0,
    ...(k === 'cut' ? { clipPath: WIPE_TO, transitionEnd: { clipPath: 'none' } } : {}),
    ...(k === 'session' ? { clipPath: `circle(${revealRadius()}px at ${Math.round(lastTap.x)}px ${Math.round(lastTap.y)}px)`, transitionEnd: { clipPath: 'none' } } : {}),
    transition: k === 'tab' ? { duration: dur.s, ease: ease.standard }
      : k === 'cut' ? { duration: 0.32, ease: [0.7, 0, 0.2, 1] }
      : k === 'session' ? { duration: 0.6, ease: ease.standard, delay: 0.16 }
      : k === 'summary' ? { duration: dur.l, ease: ease.decel }
      : { duration: dur.m, ease: ease.decel },
  }),
  // leaving for the session, Today rushes past the camera as it moves forward through the room
  exit: (k: Kind) => k === 'session'
    ? { opacity: 0, scale: 1.1, transition: { duration: 0.32, ease: ease.accel } }
    : k === 'cut' ? { zIndex: 0, opacity: 0, transition: { opacity: { duration: 0, delay: 0.32 } } }
    : { opacity: 0, x: k === 'push' ? -12 : k === 'pop' ? 12 : 0, transition: { duration: dur.xs, ease: ease.accel } },
};

// the executive layer dial (Settings > Look): html[data-exec] = off | subtle | full, set before the first paint
document.documentElement.dataset.exec = execLevel(getState().settings);
// the vibe (Settings > Vibe): html[data-vibe] = cold | classic
document.documentElement.dataset.vibe = vibeOf(getState().settings);

export default function App() {
  const exec = useStore((s) => execLevel(s.settings));
  useEffect(() => { document.documentElement.dataset.exec = exec; }, [exec]);
  const vibe = useStore((s) => vibeOf(s.settings));
  useEffect(() => { document.documentElement.dataset.vibe = vibe; }, [vibe]);
  const path = useRoute();
  const prev = useRef(path);
  // reduced motion: every route is a plain crossfade (no push, no reveal)
  const reduceMotion = useReducedMotion();
  const k0: Kind = reduceMotion ? 'tab' : kindOf(prev.current, path);
  const kind: Kind = k0 === 'tab' && vibe === 'cold' && prev.current !== path ? 'cut' : k0;
  useEffect(() => { if (kind === 'cut') void vfx('wipe'); prev.current = path; }, [path]); // eslint-disable-line react-hooks/exhaustive-deps
  // Day 1 can move (Settings); re-mount the page so every date-based view recomputes
  const day1 = useStore((s) => s.settings.startDate ?? '');
  // each page's surfaces enter by kind and settle in as they scroll into view (the session choreographs itself)
  useEffect(() => {
    if (path === '/workout' || path.startsWith('/summary')) return;
    let off = () => {};
    const t = setTimeout(() => { off = choreograph(); }, 0);
    return () => { clearTimeout(t); off(); };
  }, [path, day1]);
  useEffect(() => { setRoom({ ...zoneForPath(path), override: null, still: false }); }, [path]);
  useEffect(() => {
    const titles: Record<string, string> = { '/': 'Today', '/week': 'Week', '/body': 'Progress', '/history': 'History', '/settings': 'Settings', '/workout': 'Session' };
    document.title = `${titles[path] ?? (path.startsWith('/summary') ? 'Session complete' : 'N/G12 Iron Room')} · N/G12`;
  }, [path]);

  const page = (
    <AnimatePresence mode="popLayout" initial={false} custom={kind}>
      <motion.div
        key={path === "/settings" ? path : `${path}|${day1}`}
        custom={kind} variants={pageMotion} initial="initial" animate="enter" exit="exit"
      >
        {path === '/workout' ? <Workout /> : screenFor(path)}
      </motion.div>
    </AnimatePresence>
  );
  return (
    <MotionConfig reducedMotion="user">
      <RoomCanvas />
      <div className="grain" aria-hidden="true" />
      {vibe === 'cold' && <Atmos />}
      <svg width="0" height="0" className="absolute" aria-hidden="true">
        <filter id="chalk-rough"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" /><feDisplacementMap in="SourceGraphic" scale="2.4" /></filter>
      </svg>
      <ColdOpen />
      <Shell path={path} bare={FULLSCREEN(path)}>{page}</Shell>
    </MotionConfig>
  );
}
