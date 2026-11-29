import { type ReactNode, useEffect, useRef, useState } from 'react';
import { navigate } from '../lib/router';
import { useStore } from '../logic/store';
import { dayByKey } from '../data/program';
import { setsDone, setsTotal } from '../logic/session';
import { Wordmark } from './Brand';
import { Icon, type IconName } from './Icon';

const TABS: { path: string; label: string; icon: IconName }[] = [
  { path: '/', label: 'Today', icon: 'today' },
  { path: '/week', label: 'Week', icon: 'week' },
  { path: '/body', label: 'Progress', icon: 'progress' },
  { path: '/history', label: 'History', icon: 'history' },
];

export function tabFor(path: string) {
  if (path.startsWith('/day')) return '/week';
  if (path.startsWith('/exercise')) return '/';
  if (path.startsWith('/summary')) return '/history';
  return TABS.find((t) => t.path === path)?.path ?? (path === '/settings' ? '/settings' : '/');
}

const mmss = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;

/** The running session, docked directly above the tab bar (HIG: like a now-playing bar). Never floats over
 *  content: the page's bottom inset grows by its height. Hidden on Today, whose main card already resumes it. */
function SessionBar() {
  const live = useStore((s) => s.active);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  if (!live) return null;
  const day = dayByKey(live.dayKey);
  return (
    <a href="#/workout" onClick={(e) => { e.preventDefault(); navigate('/workout'); }}
      className="minibar press-row flex h-[var(--minibar-h)] items-center gap-3 px-4" aria-label={`Resume ${day.title}, ${setsDone(live)} of ${setsTotal(live)} sets`}>
      <span className="relative grid h-2.5 w-2.5 place-items-center" aria-hidden="true"><span className="h-2.5 w-2.5 rounded-full bg-amber" /></span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold leading-tight">{day.title}</span>
        <span className="block t-caption tnum text-smoke">{mmss((now - live.startedAt) / 1000)} · {setsDone(live)} of {setsTotal(live)} sets</span>
      </span>
      <span className="inline-flex items-center gap-1 font-semibold text-amber-core">Resume<Icon name="chevR" size={18} /></span>
    </a>
  );
}

// `bare` (workout, summary): same tree, no navigation. Keeping one tree means the route transition container never
// remounts, so entering and leaving the session animate like every other route.
export function Shell({ path, children, bare = false }: { path: string; children: ReactNode; bare?: boolean }) {
  const active = tabFor(path);
  const live = useStore((s) => s.active);
  const showBar = !bare && !!live && active !== '/';
  const go = (p: string) => (e: React.MouseEvent) => { e.preventDefault(); navigate(p); };
  // the docked bars' height, for the page inset and anything docked above them (toasts)
  const dock = bare ? '0px' : showBar ? 'calc(var(--tabbar-h) + var(--minibar-h))' : 'var(--tabbar-h)';
  useEffect(() => { document.documentElement.style.setProperty('--dock', dock); }, [dock]);
  return (
    <div data-shell className={bare ? 'relative z-10 min-h-screen min-h-[100dvh]' : 'relative min-h-screen min-h-[100dvh] lg:flex'}>
      {!bare && <>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[70] focus:rounded-[6px] focus:bg-chalk focus:px-4 focus:py-2 focus:text-void">Skip to content</a>
      <nav aria-label="Main" className="sticky top-0 z-30 hidden h-screen w-[248px] shrink-0 flex-col px-5 py-8 lg:flex">
        <a href="#/" onClick={go('/')} className="mb-12 px-2"><Wordmark /></a>
        <ul className="flex flex-col gap-1">
          {[...TABS, { path: '/settings', label: 'Settings', icon: 'settings' as IconName }].map((t) => (
            <li key={t.path}>
              <a href={`#${t.path}`} onClick={go(t.path)} aria-current={active === t.path ? 'page' : undefined}
                className={`relative flex h-12 items-center gap-3 rounded-[var(--r-s)] px-3.5 font-semibold ${active === t.path ? 'lit-raised text-chalk' : 'text-smoke hover:text-ash'}`}>
                <Icon name={t.icon} weight={active === t.path ? 'fill' : 'bold'} className={active === t.path ? 'text-amber' : ''} />
                <span>{t.label}</span>
              </a>
            </li>
          ))}
        </ul>
        {live && <div className="mt-auto overflow-hidden rounded-[var(--r-m)] lit"><SessionBar /></div>}
      </nav>
      </>}
      <div className={bare ? 'relative' : 'relative z-10 min-w-0 flex-1'}>
        <main id="main" style={bare ? undefined : { paddingBottom: `calc(${dock} + var(--safe-b) + 32px)` }} className={bare ? undefined : 'lg:!pb-16'}>{children}</main>
      </div>
      {!bare && <nav aria-label="Main" className="tabbar fixed inset-x-0 bottom-0 z-40 pb-[var(--safe-b)] lg:hidden">
        {showBar && <SessionBar />}
        <ul className="grid h-[var(--tabbar-h)] grid-cols-4">
          {TABS.map((t) => {
            const on = active === t.path;
            return (
              <li key={t.path}>
                <a href={`#${t.path}`} onClick={go(t.path)} aria-current={on ? 'page' : undefined} className="press flex h-full flex-col items-center justify-center gap-1">
                  <Icon name={t.icon} size={24} className={on ? 'text-amber' : 'text-smoke'} weight={on ? 'fill' : 'bold'} />
                  <span className={`t-caption ${on ? 'text-chalk' : 'text-smoke'}`}>{t.label}</span>
                </a>
              </li>
            );
          })}
        </ul>
      </nav>}
    </div>
  );
}

/** Large title → compact title (HIG navigation bars). An observer on the large title flips one class; nothing is
 *  tied to the scroll position, so scrolling stays on the compositor. */
export function useCollapse<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const io = new IntersectionObserver(([e]) => setCompact(!e.isIntersecting && e.boundingClientRect.top < 0), { rootMargin: '-44px 0px 0px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return [ref, compact] as const;
}

export function CompactBar({ title, show, back }: { title: ReactNode; show: boolean; back?: string }) {
  return (
    <div aria-hidden={!show} className={`navbar fixed inset-x-0 top-0 z-30 pt-[var(--safe-t)] lg:left-[248px] ${show ? 'opacity-100' : 'pointer-events-none opacity-0'}`}>
      <div className="gutter relative mx-auto flex h-11 max-w-5xl items-center justify-center">
        {back && <BackLink back={back} className="absolute left-2" tabIndex={show ? 0 : -1} />}
        <p className="truncate px-16 font-semibold">{title}</p>
      </div>
    </div>
  );
}

function BackLink({ back, className = '', tabIndex }: { back: string; className?: string; tabIndex?: number }) {
  return (
    <a href={`#${back}`} tabIndex={tabIndex} onClick={(e) => { e.preventDefault(); history.length > 1 ? history.back() : navigate(back); }}
      className={`press inline-flex h-11 items-center gap-1 rounded-[var(--r-s)] pl-1 pr-3 font-semibold text-ash hover:text-chalk ${className}`}>
      <Icon name="chevL" size={20} /> Back
    </a>
  );
}

/** Page header: back link, the large title (the screen's one hero), one subtitle line, an optional trailing control. */
export function PageHeader({ eyebrow, title, right, back, children, compactTitle }: { eyebrow?: ReactNode; title: ReactNode; right?: ReactNode; back?: string; children?: ReactNode; compactTitle?: string }) {
  const [ref, compact] = useCollapse<HTMLHeadingElement>();
  return (
    <>
      <CompactBar title={compactTitle ?? title} show={compact} back={back} />
      <header className="page-header gutter relative z-0 mx-auto max-w-5xl pb-6 pt-[calc(12px+var(--safe-t))] lg:pt-14">
        {back && <BackLink back={back} className="-ml-2 mb-2" />}
        <div className={`flex items-end justify-between gap-4 ${back ? '' : 'pt-8'}`}>
          <h1 ref={ref} className="t-hero retro paint-on min-w-0">{title}</h1>
          {right}
        </div>
        {eyebrow && <p className="mt-3 text-chalk">{eyebrow}</p>}
        {children}
      </header>
    </>
  );
}
