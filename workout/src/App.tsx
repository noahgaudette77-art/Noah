import { MotionConfig } from 'framer-motion';
import { flushSync } from 'react-dom';
import { type ComponentType, type ReactNode, Suspense, lazy, startTransition, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Shell } from './components/Shell';
import { ErrorBoundary, PageSkeleton } from './components/states';
import { Ambient, setAmbientForPath } from './ambient';
import { ColdOpen } from './components/ColdOpen';
import { EXERCISES } from './data/program';
import { match, setReady, setStager, useRoute, useTarget } from './lib/router';
import { RouteStack, type StackPage, afterCut, cutRunning, setShedder, setStaging } from './motion/route';
import { type Stack, placePages, shiftStack } from './motion/stack';
import { getState, useStore } from './logic/store';
import { execLevel, vibeOf } from './logic/storage';
import { programDay } from './logic/schedule';
import { primeFonts } from './lib/prime';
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
/** the tabs, in the order they are built once the app is idle */
const TAB_PATHS = ['/week', '/body', '/history', '/settings', '/'];
type Idle = Window & { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
/** `f` once nothing else is happening (or in 300 ms where the browser cannot say); returns a cancel. `patient`: only
 *  when the app is truly idle, however long that takes (work nobody is waiting for) */
function whenIdle(f: () => void, patient = false): () => void {
  const w = window as Idle;
  if (w.requestIdleCallback && w.cancelIdleCallback) { const id = w.requestIdleCallback(f, patient ? undefined : { timeout: 2000 }); return () => w.cancelIdleCallback!(id); }
  const t = window.setTimeout(f, patient ? 1500 : 300);
  return () => clearTimeout(t);
}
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
  // for is prepared first: mounted off screen in a transition, so React builds it in slices while the page on screen
  // stays live, or, for a tab kept from before, let back into style and layout. The cut only swaps the two.
  // The page can be asked for twice: on pointerdown on its tab (router.ts, prepareMove), and by the move itself. The
  // second ask finds it standing (or still being built) and waits only for what is left.
  const [ahead, setAhead] = useState<string | null>(null);
  const asked = useRef<{ to: string; ready: boolean; waiting: (() => void)[] } | null>(null);
  // the stack as last committed, and what it is in this render: a pure function of the two, so a render that is
  // thrown away changes nothing
  const stack = useRef<Stack>({ on: path, kept: [], gone: [] });
  const now = path === stack.current.on ? stack.current : shiftStack(stack.current, path);
  useLayoutEffect(() => { stack.current = now; });
  const [, bump] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    setStager((to) => new Promise<void>((done) => {
      const a = asked.current;
      if (a && a.to === to) { if (a.ready) done(); else a.waiting.push(done); return; }
      asked.current = { to, ready: false, waiting: [done] };
      setStaging(true);
      startTransition(() => setAhead(to));
    }), () => {
      // a page prepared for a move that never came: a kept page is kept again, a new one goes
      asked.current = null;
      setStaging(false);
      startTransition(() => setAhead(null));
    });
    return () => { setStager(null); setStaging(false); };
  }, []);
  // the move has landed: nothing is being prepared any more. A page prepared for it and now on screen is no longer
  // `ahead` (left so, a later move that does not prepare its page, such as starting the session, would leave this one
  // standing in the stack behind it)
  useEffect(() => {
    setStaging(false);
    asked.current = null;
    shedFor.current = null;
    return afterCut(() => startTransition(() => setAhead((a) => (a === path ? null : a))));
  }, [path]);
  // Into a focus screen every other page goes (stack.ts). They go inside the cut, once the page left has been
  // captured, in a task of their own before the swap (route.tsx, update): the swap then only builds the session.
  const shedFor = useRef<string | null>(null);
  const [shedTick, shed] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    setShedder((to) => {
      const s = stack.current;
      if (!FULLSCREEN(to) || FULLSCREEN(s.on) || (!s.kept.length && !s.gone.length && !warmNow.current.length)) return false;
      shedFor.current = to;
      flushSync(shed);
      return true;
    });
    return () => setShedder(null);
  }, []);
  // pages that have left go once their cut has passed, one at a time, each when nothing else is happening
  useEffect(() => {
    if (!now.gone.length) return;
    let cancel = () => {};
    const drop = () => {
      // a cut has started meanwhile: wait for it to pass too
      if (cutRunning()) { cancel = afterCut(() => { cancel = whenIdle(drop); }); return; }
      const s = stack.current;
      if (!s.gone.length) return;
      stack.current = { ...s, gone: s.gone.slice(1) };
      startTransition(bump);
    };
    cancel = afterCut(() => { cancel = whenIdle(drop); });
    return () => cancel();
  }, [now.gone]);
  // Every tab is built once, off screen, while the app is idle after launch (one at a time, each in a transition React
  // spreads over as many frames as it needs), so a first visit to a tab is a swap like any other, never a page built
  // under the tap. A page built so is kept like a tab visited before (skipped by style and layout until it is asked
  // for). Into a focus screen (the session, the summary) they all go, as every kept page does, and they are built again
  // once the app is idle on a tab.
  const [warm, setWarm] = useState<string[]>([]);
  const warmNow = useRef(warm);
  warmNow.current = warm;
  const focus = FULLSCREEN(path);
  useEffect(() => {
    if (focus) { if (warmNow.current.length) setWarm([]); return; }
    let cancel = () => {}, tries = 0;
    const next = () => {
      // a cut, or a move being prepared: wait for it
      if (cutRunning() || asked.current) { cancel = afterCut(() => { cancel = whenIdle(next, true); }); return; }
      const s = stack.current, w = warmNow.current;
      const have = new Set([s.on, ...s.kept, ...s.gone, ...w]);
      const t = TAB_PATHS.find((p) => !have.has(p) && (chunkFor(p)?.loaded() ?? true));
      // a tab whose code is still on its way is built on a later pass (offline, it may never come: a page is then built
      // when it is first asked for, as it always was)
      if (!t) { if (TAB_PATHS.some((p) => !have.has(p)) && ++tries < 30) cancel = whenIdle(next, true); return; }
      warmNow.current = [...w, t];
      startTransition(() => setWarm(warmNow.current));
      cancel = whenIdle(next, true);
    };
    cancel = whenIdle(next, true);
    return () => cancel();
  }, [focus]); // eslint-disable-line react-hooks/exhaustive-deps
  // the font strikes the session, its rest and the summary draw in and no tab does are made once the app is idle, so
  // their first layout (inside the cut that opens them) does not wait on the browser for them (src/lib/prime.ts)
  useEffect(() => {
    let cancel = () => {};
    const go = () => {
      if (cutRunning() || asked.current) { cancel = afterCut(() => { cancel = whenIdle(go, true); }); return; }
      primeFonts();
    };
    cancel = whenIdle(go, true);
    return () => cancel();
  }, []);
  const staged = ahead !== null && ahead !== path ? ahead : null;
  // One element per page, kept for as long as the page is in the stack: a page that goes from prepared to on screen,
  // or from on screen to kept, is not rendered again, and none is ever moved. A page mounted for a move (on screen, or
  // prepared for its cut) comes first in the document: a page that looks itself up by a selector finds its own
  // elements before those of a page mounted before it. A tab built while the app is idle goes last, behind everything
  // already there, so the page on screen still comes first (the skip link, `main h1`, a reader's first heading).
  const nodes = useRef(new Map<string, ReactNode>());
  const order = useRef<string[]>([]);
  // the pages a move into a focus screen will not keep have been taken down ahead of its swap (setShedder above)
  const shedding = shedFor.current !== null && shedFor.current === heading && heading !== path;
  const pages = useMemo(() => {
    const keep = new Map<string, ReactNode>();
    const want = new Map<string, Omit<StackPage, 'id' | 'node' | 'path'>>();
    const idle = new Set<string>();
    if (!FULLSCREEN(path) && !shedding) for (const p of warm) { want.set(p, { role: 'kept' }); idle.add(p); }
    if (!shedding) for (const p of now.gone) { want.set(p, { role: 'kept' }); idle.delete(p); }
    if (!shedding) for (const p of now.kept) { want.set(p, { role: 'kept' }); idle.delete(p); }
    want.set(path, { role: 'stage' });
    idle.delete(path);
    if (staged) { want.set(staged, { role: 'ahead', onReady: () => { const a = asked.current; if (a?.to === staged && !a.ready) { a.ready = true; for (const f of a.waiting.splice(0)) f(); } } }); idle.delete(staged); }
    const idOf = (p: string) => (p === '/settings' ? p : `${p}|${day1}`);
    const ids = new Map([...want.keys()].map((p) => [idOf(p), p]));
    // `order` runs oldest to newest and the document shows it newest first (stack.ts, placePages)
    order.current = placePages(order.current, [...ids.keys()], (id) => idle.has(ids.get(id)!));
    const out = [...order.current].reverse().map((id): StackPage => {
      const p = ids.get(id)!;
      // a page that fails keeps its own header; the panel stands under it
      const node = nodes.current.get(id) ?? <ErrorBoundary key={p} {...titleFor(p)}>{screenFor(p)}</ErrorBoundary>;
      keep.set(id, node);
      return { id, node, ...want.get(p)!, path: p };
    });
    nodes.current = keep;
    return out;
  }, [path, staged, day1, now, warm, shedding, shedTick]); // eslint-disable-line react-hooks/exhaustive-deps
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
