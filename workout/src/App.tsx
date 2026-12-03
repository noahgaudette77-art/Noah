import { AnimatePresence, MotionConfig, type Variants, motion, useReducedMotion } from 'framer-motion';
import { Suspense, lazy, useEffect, useRef } from 'react';
import { dur, ease, lastTap } from './lib/motion';
import { setSky, skyForPath } from './lib/sky';
import { Skeleton } from './components/ui';
import { Shell } from './components/Shell';
import { ColdOpen } from './components/ColdOpen';
import { setRoom, zoneForPath } from './room/state';
import { match, useRoute } from './lib/router';
import { getState, useStore } from './logic/store';
import { execLevel, vibeOf } from './logic/storage';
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

// Route motion. Tabs are peers laid out left to right: the new page slides in from the side you moved toward
// while the old one drifts out the other way, over the sky that keeps its place and changes colour. Detail pages
// push in over the page you came from (it slides back a little and dims), and slide away again on the way
// back. The session grows out of the Start button you tapped; the summary rises from below.
const TABS = ['/', '/week', '/body', '/history', '/settings'];
type Kind = 'tab' | 'push' | 'pop' | 'session' | 'summary';
type Move = { k: Kind; dir: number };
function moveOf(from: string, to: string): Move {
  if (to === '/workout') return { k: 'session', dir: 1 };
  if (to.startsWith('/summary')) return { k: 'summary', dir: 1 };
  if (TABS.includes(to) && TABS.includes(from)) return { k: 'tab', dir: Math.sign(TABS.indexOf(to) - TABS.indexOf(from)) || 1 };
  if (TABS.includes(to)) return { k: 'pop', dir: -1 };
  return { k: 'push', dir: 1 };
}
const EXPO = [0.16, 1, 0.3, 1] as const;
const SHEET = [0.32, 0.72, 0, 1] as const;
/** radius that just covers the farthest screen corner from the tap */
const revealRadius = () => Math.ceil(Math.hypot(Math.max(lastTap.x, innerWidth - lastTap.x), Math.max(lastTap.y, innerHeight - lastTap.y))) + 8;
const pageMotion: Variants = {
  initial: ({ k, dir }: Move) =>
    k === 'tab' ? { opacity: 0, x: 72 * dir, scale: 0.98 }
    : k === 'push' ? { x: '100%', zIndex: 2 }
    : k === 'pop' ? { x: '-24%', opacity: 0.4, zIndex: 0 }
    // clip-path, not transform: the workout pins its Log button with position: fixed
    : k === 'session' ? { opacity: 0.4, clipPath: `circle(28px at ${Math.round(lastTap.x)}px ${Math.round(lastTap.y)}px)` }
    : { opacity: 0, y: 40 },
  enter: ({ k }: Move) => ({
    opacity: 1, x: 0, y: 0, scale: 1,
    ...(k === 'session' ? { clipPath: `circle(${revealRadius()}px at ${Math.round(lastTap.x)}px ${Math.round(lastTap.y)}px)`, transitionEnd: { clipPath: 'none' } } : {}),
    transition: k === 'tab' ? { x: { duration: 0.62, ease: EXPO }, scale: { duration: 0.62, ease: EXPO }, opacity: { duration: 0.3, ease: ease.standard, delay: 0.08 } }
      : k === 'push' || k === 'pop' ? { duration: 0.52, ease: SHEET }
      : k === 'session' ? { duration: 0.6, ease: ease.standard, delay: 0.16 }
      : { duration: dur.l, ease: EXPO },
  }),
  exit: ({ k, dir }: Move) =>
    k === 'session' ? { opacity: 0, scale: 1.06, transition: { duration: 0.32, ease: ease.accel } }
    : k === 'tab' ? { opacity: 0, x: -40 * dir, scale: 0.98, transition: { duration: 0.16, ease: ease.standard } }
    : k === 'push' ? { x: '-24%', opacity: 0.4, transition: { duration: 0.52, ease: SHEET } }
    : k === 'pop' ? { x: '100%', zIndex: 2, transition: { duration: 0.46, ease: SHEET } }
    : { opacity: 0, transition: { duration: dur.s, ease: ease.accel } },
};
// detail pages slide over the page below, so they carry their own night (with a hint of the sky)
const DETAIL_BG = { background: 'radial-gradient(130% 46% at 50% -8%, color-mix(in oklab, var(--sky-a) 20%, transparent), transparent 62%), var(--bg)', minHeight: '100dvh', boxShadow: '-28px 0 60px -30px rgba(6, 8, 24, 0.9)' };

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
  const move: Move = reduceMotion ? { k: 'tab', dir: 0 } : moveOf(prev.current, path);
  useEffect(() => { prev.current = path; }, [path]);
  // Day 1 can move (Settings); re-mount the page so every date-based view recomputes
  const day1 = useStore((s) => s.settings.startDate ?? '');
  // the sky: Today colours it by the day's training; every other page has its own
  useEffect(() => { const k = skyForPath(path); if (k) setSky(k.name, k.o); }, [path]);
  useEffect(() => { setRoom({ ...zoneForPath(path), override: null, still: false }); }, [path]);
  useEffect(() => {
    const titles: Record<string, string> = { '/': 'Today', '/week': 'Week', '/body': 'Progress', '/history': 'History', '/settings': 'Settings', '/workout': 'Session' };
    document.title = `${titles[path] ?? (path.startsWith('/summary') ? 'Session complete' : 'N/G12 Iron Room')} · N/G12`;
  }, [path]);

  const page = (
    <AnimatePresence mode="popLayout" initial={false} custom={move}>
      <motion.div
        key={path === "/settings" ? path : `${path}|${day1}`}
        custom={move} variants={pageMotion} initial="initial" animate="enter" exit="exit"
        className="relative" style={!TABS.includes(path) && !FULLSCREEN(path) ? DETAIL_BG : undefined}
      >
        {path === '/workout' ? <Workout /> : screenFor(path)}
      </motion.div>
    </AnimatePresence>
  );
  return (
    <MotionConfig reducedMotion="user">
      <div className="backdrop" aria-hidden="true" />
      <div className="grain" aria-hidden="true" />
      <svg width="0" height="0" className="absolute" aria-hidden="true">
        <filter id="chalk-rough"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" /><feDisplacementMap in="SourceGraphic" scale="2.4" /></filter>
      </svg>
      <ColdOpen />
      <Shell path={path} bare={FULLSCREEN(path)}>{page}</Shell>
    </MotionConfig>
  );
}
