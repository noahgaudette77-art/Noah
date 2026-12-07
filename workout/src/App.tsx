import { MotionConfig } from 'framer-motion';
import { type ComponentType, type ReactNode, Suspense, lazy, startTransition, useEffect, useMemo, useRef, useState } from 'react';
import { Shell } from './components/Shell';
import { ErrorBoundary, PageSkeleton } from './components/states';
import { Ambient, setAmbientForPath } from './ambient';
import { ColdOpen } from './components/ColdOpen';
import { EXERCISES } from './data/program';
import { match, setReady, setStager, useRoute, useTarget } from './lib/router';
import { RouteStack, type StackPage, afterCut, setStaging } from './motion/route';
import { getState, useStore } from './logic/store';
import { execLevel, vibeOf } from './logic/storage';
import { programDay } from './logic/schedule';
import Today from './screens/Today';

// Today is in the first download. Every other page is its own chunk, fetched while the app is idle, so a cut lands
// on the finished page: once a chunk is in, its page renders in the same pass as the cut. A page whose chunk is
// still on its way holds its cut for it (the tab has already lit), and shows its own skeleton (states.tsx: its
// header and its first fold, at their real places) only if that takes too long. The page then lands into that
// skeleton: its title is already there and does not rise again (.sk-landed), and nothing moves.
type Loader<P> = () => Promise<{ default: ComponentType<P> }>;
function chunk<P extends object>(load: Loader<P>) {
  let Now: ComponentType<P> | null = null;
  let pending: Promise<{ default: ComponentType<P> }> | null = null;
  // one fetch at a time; a failed one is forgotten, so the next ask (a retry, the next visit) fetches again
  const warm = () => (pending ??= load().then((m) => { Now = m.default; return m; }, (e) => { pending = null; throw e; }));
  /** `at`: the path the page stands for, so its skeleton is its own */
  function Page({ at, ...props }: P & { at: string }) {
    // decided once per mount, so a page that began on the skeleton is not remounted when the chunk lands
    const [Ready] = useState(() => Now);
    const Late = useMemo(() => lazy(warm) as unknown as ComponentType<P>, []);
    if (Ready) return <Ready {...(props as P)} />;
    return <Suspense fallback={<PageSkeleton path={at} />}><div className="sk-landed"><Late {...(props as P)} /></div></Suspense>;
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
  if (path === '/week') return <Week.Page at={path} />;
  if (path === '/workout') return <Workout.Page at={path} />;
  if (path === '/body') return <Body.Page at={path} />;
  if (path === '/history') return <History.Page at={path} />;
  if (path === '/settings') return <Settings.Page at={path} />;
  let m = match(path, '/exercise/:id');
  if (m) return <ExerciseDetail.Page at={path} id={m.id} />;
  m = match(path, '/day/:date');
  if (m) return <DayScreen.Page at={path} date={m.date} />;
  m = match(path, '/summary/:id');
  if (m) return <Summary.Page at={path} id={m.id} />;
  return <Today />;
}

/** What a page is called (its header when it fails to load, and the document's title) and where its Back goes. */
function titleFor(path: string): { title: string; back?: string } {
  const tabs: Record<string, string> = { '/': 'Today', '/week': 'Week', '/body': 'Progress', '/history': 'History', '/settings': 'Settings', '/workout': 'Session' };
  if (tabs[path]) return { title: tabs[path] };
  if (path.startsWith('/summary/')) return { title: 'Session complete', back: '/history' };
  let m = match(path, '/exercise/:id');
  if (m) return { title: EXERCISES[m.id]?.name ?? 'Exercise', back: '/' };
  m = match(path, '/day/:date');
  if (m) return { title: programDay(m.date).plan.title, back: '/week' };
  return { title: 'N/G12 Iron Room' };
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
  // the wall behind every page follows the route, once the cut is over: it holds still under the edge (DESIGN.md
  // section 6) and then its light changes on the page that has arrived
  useEffect(() => afterCut(() => setAmbientForPath(path)), [path]);
  useEffect(() => { document.title = `${titleFor(path).title} · N/G12`; }, [path]);

  // chrome confirms in place: the tab bar follows the tap at once, the page follows in its cut. Into or out of a
  // focus screen the bar is part of the page being cut, so it waits for the page.
  const heading = useTarget();
  const barPath = FULLSCREEN(heading) || FULLSCREEN(path) ? path : heading;

  // Every change of page is a cut (src/motion/route.tsx); the router decides which kind. The page a move is headed
  // for is prepared first: mounted off screen in a transition, so React builds it in slices while the page on
  // screen stays live, and the cut only swaps the two.
  // The page can be asked for twice: on pointerdown on its tab (router.ts, prepareMove), and by the move itself. The
  // second ask finds it standing (or still being built) and waits only for what is left.
  const [ahead, setAhead] = useState<string | null>(null);
  const asked = useRef<{ to: string; ready: boolean; waiting: (() => void)[] } | null>(null);
  useEffect(() => {
    setStager((to) => new Promise<void>((done) => {
      const a = asked.current;
      if (a && a.to === to) { if (a.ready) done(); else a.waiting.push(done); return; }
      asked.current = { to, ready: false, waiting: [done] };
      setStaging(true);
      startTransition(() => setAhead(to));
    }), () => {
      // a page prepared for a move that never came: it goes, and nothing is being cut to any more
      asked.current = null;
      setStaging(false);
      startTransition(() => setAhead(null));
    });
    return () => { setStager(null); setStaging(false); };
  }, []);
  useEffect(() => { setStaging(false); asked.current = null; }, [path]);
  const staged = ahead !== null && ahead !== path ? ahead : null;
  // One element per page, kept for as long as the page is in the stack: a page that only goes from prepared to on
  // screen, or whose tab bar changes, is not rendered again.
  const nodes = useRef(new Map<string, ReactNode>());
  const pages = useMemo(() => {
    const keep = new Map<string, ReactNode>();
    const page = (p: string): Omit<StackPage, 'role'> => {
      const id = p === '/settings' ? p : `${p}|${day1}`;
      // a page that fails keeps its own header; the panel stands under it
      const node = nodes.current.get(id) ?? <ErrorBoundary key={p} {...titleFor(p)}>{screenFor(p)}</ErrorBoundary>;
      keep.set(id, node);
      return { id, node };
    };
    const out: StackPage[] = [{ ...page(path), role: 'stage' }];
    if (staged) out.push({ ...page(staged), role: 'ahead', onReady: () => { const a = asked.current; if (a?.to === staged && !a.ready) { a.ready = true; for (const f of a.waiting.splice(0)) f(); } } });
    nodes.current = keep;
    return out;
  }, [path, staged, day1]);
  return (
    <MotionConfig reducedMotion="user">
      <div className="backdrop" aria-hidden="true" />
      <Ambient />
      <div className="grain" aria-hidden="true" />
      <svg width="0" height="0" className="absolute" aria-hidden="true">
        <filter id="chalk-rough"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" /><feDisplacementMap in="SourceGraphic" scale="2.4" /></filter>
      </svg>
      <ColdOpen />
      <Shell path={barPath} bare={FULLSCREEN(path)}><RouteStack pages={pages} /></Shell>
    </MotionConfig>
  );
}
