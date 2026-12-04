import { MotionConfig } from 'framer-motion';
import { type ComponentType, Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { Skeleton } from './components/ui';
import { Shell } from './components/Shell';
import { ErrorBoundary } from './components/states';
import { Ambient, setAmbientForPath } from './ambient';
import { ColdOpen } from './components/ColdOpen';
import { match, setReady, useRoute, useTarget } from './lib/router';
import { RouteStage } from './motion/route';
import { getState, useStore } from './logic/store';
import { execLevel, vibeOf } from './logic/storage';
import Today from './screens/Today';

// Today is in the first download. Every other page is its own chunk, fetched while the app is idle, so a cut lands
// on the finished page: once a chunk is in, its page renders in the same pass as the cut. A page whose chunk is
// still on its way holds its cut for it (the tab has already lit), and shows a skeleton only if that takes too long.
type Loader<P> = () => Promise<{ default: ComponentType<P> }>;
const PageSkeleton = () => <div className="gutter mx-auto max-w-5xl space-y-5 pt-16"><Skeleton className="h-24 w-64" /><Skeleton className="h-80" /><Skeleton className="h-72" /></div>;
function chunk<P extends object>(load: Loader<P>) {
  let Now: ComponentType<P> | null = null;
  let pending: Promise<{ default: ComponentType<P> }> | null = null;
  // one fetch at a time; a failed one is forgotten, so the next ask (a retry, the next visit) fetches again
  const warm = () => (pending ??= load().then((m) => { Now = m.default; return m; }, (e) => { pending = null; throw e; }));
  function Page(props: P) {
    // decided once per mount, so a page that began on the skeleton is not remounted when the chunk lands
    const [Ready] = useState(() => Now);
    const Late = useMemo(() => lazy(warm) as unknown as ComponentType<P>, []);
    if (Ready) return <Ready {...props} />;
    return <Suspense fallback={<PageSkeleton />}><Late {...props} /></Suspense>;
  }
  return { Page, warm, loaded: () => Now !== null };
}
const Week = chunk(() => import('./screens/Week'));
const Workout = chunk(() => import('./screens/Workout'));
const Body = chunk(() => import('./screens/Body'));
const History = chunk(() => import('./screens/History'));
const Settings = chunk(() => import('./screens/Settings'));
const Summary = chunk(() => import('./screens/Summary'));
const DayScreen = chunk(() => import('./screens/DayScreen'));
const ExerciseDetail = chunk(() => import('./screens/ExerciseDetail'));

/** the chunk a path needs, or null for Today */
function chunkFor(path: string) {
  if (path === '/week') return Week;
  if (path === '/workout') return Workout;
  if (path === '/body') return Body;
  if (path === '/history') return History;
  if (path === '/settings') return Settings;
  if (path.startsWith('/summary/')) return Summary;
  if (path.startsWith('/day/')) return DayScreen;
  if (path.startsWith('/exercise/')) return ExerciseDetail;
  return null;
}

function screenFor(path: string) {
  if (path === '/') return <Today />;
  if (path === '/week') return <Week.Page />;
  if (path === '/workout') return <Workout.Page />;
  if (path === '/body') return <Body.Page />;
  if (path === '/history') return <History.Page />;
  if (path === '/settings') return <Settings.Page />;
  let m = match(path, '/exercise/:id');
  if (m) return <ExerciseDetail.Page id={m.id} />;
  m = match(path, '/day/:date');
  if (m) return <DayScreen.Page date={m.date} />;
  m = match(path, '/summary/:id');
  if (m) return <Summary.Page id={m.id} />;
  return <Today />;
}

if (typeof window !== 'undefined') {
  // a cut waits for its page's code
  setReady((to) => { const c = chunkFor(to); return c && !c.loaded() ? c.warm() : null; });
  // the page the app opened on first, then the rest one at a time while nothing else is happening
  const first = chunkFor((location.hash.replace(/^#/, '') || '/').split('?')[0]);
  first?.warm().catch(() => { /* the page asks again when it mounts */ });
  const idle = (window as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
  const later = (f: () => void) => { if (idle) idle(f, { timeout: 2500 }); else setTimeout(f, 600); };
  const rest = [Week, Workout, Body, History, Settings, Summary, DayScreen, ExerciseDetail];
  const next = () => { const c = rest.shift(); if (c) c.warm().catch(() => { /* offline: the page asks again when it is opened */ }).finally(() => later(next)); };
  later(next);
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
  useEffect(() => {
    const titles: Record<string, string> = { '/': 'Today', '/week': 'Week', '/body': 'Progress', '/history': 'History', '/settings': 'Settings', '/workout': 'Session' };
    document.title = `${titles[path] ?? (path.startsWith('/summary') ? 'Session complete' : 'N/G12 Iron Room')} · N/G12`;
  }, [path]);

  // every change of page is a cut (src/motion/route.tsx); the router decides which kind.
  // One element per page: when only the heading changes (a tab was tapped, the cut has not swapped yet) the page
  // on screen is not rendered again.
  const page = useMemo(() => (
    <RouteStage id={path === '/settings' ? path : `${path}|${day1}`}>
      <ErrorBoundary key={path}>{screenFor(path)}</ErrorBoundary>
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
