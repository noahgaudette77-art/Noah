import { motion } from 'framer-motion';
import type { ReactNode } from 'react';
import { navigate } from '../lib/router';
import { useStore } from '../logic/store';
import { spring } from '../motion/tokens';
import { Wordmark } from './Brand';
import { Icon, type IconName } from './Icon';
import { OfflineBanner } from './states';

const TABS: { path: string; label: string; icon: IconName }[] = [
  { path: '/', label: 'Today', icon: 'today' },
  { path: '/week', label: 'Week', icon: 'week' },
  { path: '/body', label: 'Progress', icon: 'progress' },
  { path: '/history', label: 'History', icon: 'history' },
  { path: '/settings', label: 'Settings', icon: 'settings' },
];

export function tabFor(path: string) {
  if (path.startsWith('/day')) return '/week';
  if (path.startsWith('/exercise')) return '/';
  if (path.startsWith('/summary')) return '/history';
  return TABS.find((t) => t.path === path)?.path ?? '/';
}

/** The live session, one tap away: a lit 52 px bar. Amber because it is running. */
function SessionBar({ onClick, className = '' }: { onClick: (e: React.MouseEvent) => void; className?: string }) {
  return (
    <a href="#/workout" onClick={onClick} className={`lamp press flex h-[52px] items-center justify-center gap-2.5 text-[16px] font-semibold tracking-[-0.012em] ${className}`}>
      <span className="relative flex h-2 w-2" aria-hidden="true"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-ink opacity-40 motion-reduce:hidden" /><span className="relative inline-flex h-2 w-2 rounded-full bg-ink" /></span>
      Back to session
    </a>
  );
}

// `bare` (workout, summary): same tree, no navigation. Keeping one tree means the route transition container never
// remounts, so entering and leaving the session animate like every other route.
export function Shell({ path, children, bare = false }: { path: string; children: ReactNode; bare?: boolean }) {
  const active = tabFor(path);
  const live = useStore((s) => s.active);
  // Today already shows the running session as its main card, so the bar would duplicate it there.
  const showBar = !!live && active !== '/' && !path.startsWith('/workout');
  const go = (p: string) => (e: React.MouseEvent) => { e.preventDefault(); navigate(p); };
  return (
    <div data-shell className={bare ? 'relative z-10 min-h-screen min-h-[100dvh]' : 'relative min-h-screen min-h-[100dvh] lg:flex'}>
      {!bare && <>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[70] focus:rounded-m focus:bg-bone focus:px-4 focus:py-2 focus:text-ink">Skip to content</a>
      {/* desktop: the same bar, stood on its side */}
      <nav aria-label="Main" data-cut-hold="rail" className="rail sticky top-0 z-30 hidden h-screen w-[248px] shrink-0 flex-col px-4 py-8 lg:flex">
        <a href="#/" onClick={go('/')} className="mb-10 px-3"><Wordmark /></a>
        <ul className="flex flex-col gap-1">
          {TABS.map((t) => {
            const on = active === t.path;
            return (
              <li key={t.path}>
                <a href={`#${t.path}`} onClick={go(t.path)} aria-current={on ? 'page' : undefined}
                  className={`press relative flex h-12 items-center gap-3 rounded-s px-3 text-[15px] font-medium ${on ? 'text-bone' : 'text-dim hover:text-concrete'}`}>
                  {on && <motion.span layoutId="rail-lamp" className="absolute -left-4 top-3 h-6 w-[2px] bg-amber" transition={spring.press} />}
                  <Icon name={t.icon} size={22} className={on ? 'text-amber' : ''} weight={on ? 'fill' : 'regular'} />
                  <span>{t.label}</span>
                </a>
              </li>
            );
          })}
        </ul>
        {live && !path.startsWith('/workout') && <SessionBar onClick={go('/workout')} className="mt-auto" />}
      </nav>
      </>}
      <div className={bare ? 'relative' : 'relative z-10 min-w-0 flex-1'}>
        {/* page bottom padding = bar height + 24 + safe area (plus the session bar when it shows) */}
        <main id="main" className={bare ? undefined : `${showBar ? 'pb-[calc(var(--tabbar-h)+84px+var(--safe-b))]' : 'pb-[calc(var(--tabbar-h)+24px+var(--safe-b))]'} lg:pb-16`}>{children}</main>
      </div>
      {!bare && <nav aria-label="Main" data-cut-hold="tabbar" className="fixed inset-x-0 bottom-0 z-40 lg:hidden">
        <div className="tabbar-fade" aria-hidden="true" />
        {showBar && <div className="bg-soot px-4 pb-2"><SessionBar onClick={go('/workout')} /></div>}
        {/* docked and opaque: five labelled tabs; the lit one wears a 2 px amber bar that slides to wherever you tap */}
        <ul className="tabbar flex h-[calc(var(--tabbar-h)+var(--safe-b))] items-stretch px-1 pb-[var(--safe-b)]">
          {TABS.map((t) => {
            const on = active === t.path;
            return (
              <li key={t.path} className="min-w-0 flex-1">
                <a href={`#${t.path}`} onClick={go(t.path)} aria-current={on ? 'page' : undefined}
                  className={`press relative flex h-full flex-col items-center justify-center gap-[3px] ${on ? 'text-bone' : 'text-dim'}`}>
                  {on && <motion.span layoutId="tab-lamp" className="absolute left-[calc(50%-16px)] top-0 h-[2px] w-8 bg-amber" transition={spring.press} />}
                  <Icon name={t.icon} size={24} className={on ? 'text-amber' : ''} weight={on ? 'fill' : 'regular'} />
                  <span className="text-[11px] font-medium leading-[14px] tracking-[0.01em]">{t.label}</span>
                </a>
              </li>
            );
          })}
        </ul>
      </nav>}
    </div>
  );
}

/**
 * The page header. The title sits on one baseline across tabs, in `display-2`; `line` is one optional line under
 * it (`eyebrow` is the older name for the same line); `right` is one optional trailing action; `back` adds a
 * 44 px Back control above the title. Children follow the header (a rail, a filter).
 */
export function PageHeader({ eyebrow, line, title, right, back, children }: { eyebrow?: ReactNode; line?: ReactNode; title: ReactNode; right?: ReactNode; back?: string; children?: ReactNode }) {
  const under = line ?? eyebrow;
  return (
    <header className="page-header gutter relative z-0 mx-auto max-w-5xl pb-6 pt-[calc(12px+var(--safe-t))] lg:pt-12">
      {back ? (
        <a href={`#${back}`} onClick={(e) => { e.preventDefault(); history.length > 1 ? history.back() : navigate(back); }}
          className="press -ml-2.5 mb-1 inline-flex h-11 items-center gap-1 rounded-s pl-1.5 pr-3 text-[16px] font-medium text-bone">
          <Icon name="chevL" size={20} weight="bold" /> Back
        </a>
      ) : <div className="h-2" aria-hidden="true" />}
      <div className="flex min-h-[44px] items-end justify-between gap-4">
        <h1 className="t-display-2 title-in min-w-0"><span>{title}</span></h1>
        {right}
      </div>
      {under && <p className="t-label mt-2">{under}</p>}
      <OfflineBanner className="mt-4" />
      {children}
    </header>
  );
}
