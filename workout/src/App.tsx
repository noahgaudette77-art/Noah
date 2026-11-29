import { AnimatePresence, MotionConfig, type Variants, motion, useReducedMotion } from 'framer-motion';
import { Suspense, lazy, useEffect, useLayoutEffect, useRef } from 'react';
import { dur, ease, lastTap } from './lib/motion';
import { choreograph } from './lib/choreo';
import { Skeleton, Toaster } from './components/ui';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Shell, tabFor } from './components/Shell';
import { RoomCanvas } from './room/RoomCanvas';
import { setRoom, zoneForPath } from './room/state';
import { match, navigate, useRoute } from './lib/router';
import { useStore } from './logic/store';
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
type Kind = 'tab' | 'push' | 'pop' | 'session' | 'summary';
function kindOf(from: string, to: string): Kind {
  if (to === '/workout') return 'session';
  if (to.startsWith('/summary')) return 'summary';
  if (TABS.includes(to) && TABS.includes(from)) return 'tab';
  if (TABS.includes(to)) return 'pop';
  return 'push';
}
/** radius that just covers the farthest screen corner from the tap */
const revealRadius = () => Math.ceil(Math.hypot(Math.max(lastTap.x, innerWidth - lastTap.x), Math.max(lastTap.y, innerHeight - lastTap.y))) + 8;
const pageMotion: Variants = {
  initial: (k: Kind) =>
    k === 'tab' ? { opacity: 0 }
    : k === 'push' ? { opacity: 0, x: 24 }
    : k === 'pop' ? { opacity: 0, x: -24 }
    // clip-path, not transform: the workout pins its Log button with position: fixed
    : k === 'session' ? { opacity: 0.4, clipPath: `circle(28px at ${Math.round(lastTap.x)}px ${Math.round(lastTap.y)}px)` }
    : { opacity: 0, y: 28 },
  enter: (k: Kind) => ({
    opacity: 1, x: 0, y: 0,
    ...(k === 'session' ? { clipPath: `circle(${revealRadius()}px at ${Math.round(lastTap.x)}px ${Math.round(lastTap.y)}px)`, transitionEnd: { clipPath: 'none' } } : {}),
    transition: k === 'tab' ? { duration: dur.s, ease: ease.standard }
      : k === 'session' ? { duration: 0.6, ease: ease.standard, delay: 0.16 }
      : k === 'summary' ? { duration: dur.l, ease: ease.decel }
      : { duration: dur.m, ease: ease.decel },
  }),
  // leaving for the session, Today rushes past the camera as it moves forward through the room
  exit: (k: Kind) => k === 'session'
    ? { opacity: 0, scale: 1.1, transition: { duration: 0.32, ease: ease.accel } }
    : { opacity: 0, x: k === 'push' ? -12 : k === 'pop' ? 12 : 0, transition: { duration: dur.xs, ease: ease.accel } },
};

// Per-route scroll memory: tabs and pages you come back to open where you left them; new pages open at the top.
const scrolls = new Map<string, number>();

/** Edge swipe back (iOS standalone apps have no browser back gesture): from the left 24 px, a mostly horizontal
 *  drag of 80 px or more goes back. Push pages only; never the session. */
function useSwipeBack(path: string) {
  useEffect(() => {
    if (TABS.includes(path) || path === '/workout') return;
    let x0 = -1, y0 = 0;
    const down = (e: TouchEvent) => { const t = e.touches[0]; x0 = t.clientX <= 24 ? t.clientX : -1; y0 = t.clientY; };
    const up = (e: TouchEvent) => {
      if (x0 < 0) return;
      const t = e.changedTouches[0], dx = t.clientX - x0, dy = Math.abs(t.clientY - y0);
      x0 = -1;
      if (dx > 80 && dx > dy * 2) { if (history.length > 1) history.back(); else navigate(tabFor(path)); }
    };
    addEventListener('touchstart', down, { passive: true });
    addEventListener('touchend', up, { passive: true });
    return () => { removeEventListener('touchstart', down); removeEventListener('touchend', up); };
  }, [path]);
}

export default function App() {
  const path = useRoute();
  const prev = useRef(path);
  useSwipeBack(path);
  // remember where each route was scrolled; restore it for tabs and for pages you return to
  useEffect(() => {
    const on = () => scrolls.set(path, scrollY);
    addEventListener('scroll', on, { passive: true });
    return () => removeEventListener('scroll', on);
  }, [path]);
  useLayoutEffect(() => {
    const k = kindOf(prev.current, path);
    scrollTo({ top: k === 'tab' || k === 'pop' ? scrolls.get(path) ?? 0 : 0 });
  }, [path]);
  // reduced motion: every route is a plain crossfade (no push, no reveal)
  const reduceMotion = useReducedMotion();
  const kind: Kind = reduceMotion ? 'tab' : kindOf(prev.current, path);
  useEffect(() => { prev.current = path; }, [path]);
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
    document.title = `${titles[path] ?? (path.startsWith('/summary') ? 'Session complete' : 'Tempo')} · Tempo`;
  }, [path]);

  const page = (
    <AnimatePresence mode="popLayout" initial={false} custom={kind}>
      <motion.div
        key={path === "/settings" ? path : `${path}|${day1}`}
        custom={kind} variants={pageMotion} initial="initial" animate="enter" exit="exit"
      >
        <ErrorBoundary>{path === '/workout' ? <Workout /> : screenFor(path)}</ErrorBoundary>
      </motion.div>
    </AnimatePresence>
  );
  return (
    <MotionConfig reducedMotion="user">
      <RoomCanvas />
      <div className="grain" aria-hidden="true" />
      <svg width="0" height="0" className="absolute" aria-hidden="true">
        <filter id="chalk-rough"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" /><feDisplacementMap in="SourceGraphic" scale="2.4" /></filter>
      </svg>
      <Shell path={path} bare={FULLSCREEN(path)}>{page}</Shell>
      <Toaster />
    </MotionConfig>
  );
}
