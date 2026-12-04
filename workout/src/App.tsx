import { MotionConfig } from 'framer-motion';
import { type ComponentType, Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { Skeleton } from './components/ui';
import { Shell } from './components/Shell';
import { ErrorBoundary } from './components/states';
import { Ambient, setAmbientForPath } from './ambient';
import { ColdOpen } from './components/ColdOpen';
import { setRoom, zoneForPath } from './room/state';
import { match, useRoute, useTarget } from './lib/router';
import { RouteStage } from './motion/route';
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

// Progress is its own chunk. It is fetched as soon as the app is idle, so the tab cut lands on the finished page:
// once the chunk is in, the page renders in the same pass as the cut and the skeleton never shows under the edge.
let BodyNow: ComponentType | null = null;
const loadBody = () => import('./screens/Body').then((m) => { BodyNow = m.default; return m; });
const Body = lazy(loadBody);
if (typeof window !== 'undefined') {
  const idle = (window as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
  const warm = () => { loadBody().catch(() => { /* offline: the page asks again when it is opened */ }); };
  if (idle) idle(warm, { timeout: 2500 }); else setTimeout(warm, 1200);
}
function BodyPage() {
  // decided once per mount, so a page that began on the skeleton is not remounted when the chunk lands
  const [Ready] = useState(() => BodyNow);
  if (Ready) return <Ready />;
  return <Suspense fallback={<div className="gutter mx-auto max-w-5xl space-y-5 pt-16"><Skeleton className="h-24 w-64" /><Skeleton className="h-80" /><Skeleton className="h-72" /></div>}><Body /></Suspense>;
}

const FULLSCREEN = (p: string) => p === '/workout' || p.startsWith('/summary');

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
  // Day 1 can move (Settings); re-mount the page so every date-based view recomputes
  const day1 = useStore((s) => s.settings.startDate ?? '');
  // the wall behind every page follows the route
  useEffect(() => { setAmbientForPath(path); }, [path]);
  useEffect(() => { setRoom({ ...zoneForPath(path), override: null, still: false }); }, [path]);
  useEffect(() => {
    const titles: Record<string, string> = { '/': 'Today', '/week': 'Week', '/body': 'Progress', '/history': 'History', '/settings': 'Settings', '/workout': 'Session' };
    document.title = `${titles[path] ?? (path.startsWith('/summary') ? 'Session complete' : 'N/G12 Iron Room')} · N/G12`;
  }, [path]);

  // every change of page is a cut (src/motion/route.tsx); the router decides which kind.
  // One element per page: when only the heading changes (a tab was tapped, the cut has not swapped yet) the page
  // on screen is not rendered again.
  const page = useMemo(() => (
    <RouteStage id={path === '/settings' ? path : `${path}|${day1}`}>
      <ErrorBoundary key={path}>{path === '/workout' ? <Workout /> : screenFor(path)}</ErrorBoundary>
    </RouteStage>
  ), [path, day1]);
  // chrome confirms in place: the tab bar follows the tap at once, the page follows in its cut. Into or out of a
  // focus screen the bar is part of the page being cut, so it waits for the page.
  const heading = useTarget();
  const barPath = FULLSCREEN(heading) || FULLSCREEN(path) ? path : heading;
  return (
    <MotionConfig reducedMotion="user">
      <div className="backdrop" aria-hidden="true" />
      <Ambient />
      <div className="grain" aria-hidden="true" />
      <svg width="0" height="0" className="absolute" aria-hidden="true">
        <filter id="chalk-rough"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" /><feDisplacementMap in="SourceGraphic" scale="2.4" /></filter>
      </svg>
      <ColdOpen />
      <Shell path={barPath} bare={FULLSCREEN(path)}>{page}</Shell>
    </MotionConfig>
  );
}
