import { motion } from 'framer-motion';
import type { ReactNode } from 'react';
import { navigate } from '../lib/router';
import { useStore } from '../logic/store';
import { Wordmark } from './Brand';
import { Icon, type IconName } from './Icon';
import { spring } from '../lib/motion';

const TABS: { path: string; label: string; icon: IconName }[] = [
  { path: '/', label: 'Today', icon: 'today' },
  { path: '/week', label: 'Week', icon: 'week' },
  { path: '/body', label: 'Progress', icon: 'progress' },
  { path: '/history', label: 'History', icon: 'history' },
];
// phones: Settings is the fifth tab, at the bottom right next to History
const MOBILE_TABS = [...TABS, { path: '/settings', label: 'Settings', icon: 'settings' as IconName }];

export function tabFor(path: string) {
  if (path.startsWith('/day')) return '/week';
  if (path.startsWith('/exercise')) return '/';
  if (path.startsWith('/summary')) return '/history';
  return TABS.find((t) => t.path === path)?.path ?? (path === '/settings' ? '/settings' : '/');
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
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[70] focus:rounded-[14px] focus:bg-chalk focus:px-4 focus:py-2 focus:text-void">Skip to content</a>
      <nav aria-label="Main" className="sticky top-0 z-30 hidden h-screen w-[248px] shrink-0 flex-col px-5 py-8 lg:flex">
        <a href="#/" onClick={go('/')} className="mb-12 px-2"><Wordmark /></a>
        <ul className="flex flex-col gap-1">
          {[...TABS, { path: '/settings', label: 'Settings', icon: 'settings' as IconName }].map((t) => (
            <li key={t.path}>
              <a href={`#${t.path}`} onClick={go(t.path)} aria-current={active === t.path ? 'page' : undefined}
                className={`relative flex h-11 items-center gap-3 rounded-[12px] px-3.5 text-[15px] font-medium transition-colors ${active === t.path ? 'text-chalk' : 'text-smoke hover:text-ash'}`}>
                {active === t.path && <motion.span layoutId="rail" className="absolute inset-0 rounded-[12px] lamp-pool" transition={spring.firm} />}
                <Icon name={t.icon} className="relative" weight={active === t.path ? 'regular' : 'light'} />
                <span className="relative">{t.label}</span>
              </a>
            </li>
          ))}
        </ul>
        {live && (
          <a href="#/workout" onClick={go('/workout')} className="ember-btn mt-auto flex h-14 items-center gap-3 rounded-[14px] px-4 font-semibold">
            <span className="relative flex h-2.5 w-2.5"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-ember-ink opacity-40" /><span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-ember-ink" /></span>
            Back to session
          </a>
        )}
      </nav>
      </>}
      <div className={bare ? 'relative' : 'relative z-10 min-w-0 flex-1'}>
        <main id="main" className={bare ? undefined : `${showBar ? 'pb-[calc(164px+var(--safe-b))]' : 'pb-[calc(104px+var(--safe-b))]'} lg:pb-16`}>{children}</main>
      </div>
      {!bare && <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 pb-[var(--safe-b)] lg:hidden">
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-void via-void/70 to-transparent" />
        {showBar && (
          <a href="#/workout" onClick={go('/workout')} className="lamp-btn relative mx-4 mb-2 flex h-12 items-center justify-center gap-2.5 rounded-full text-[15px] font-semibold">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red" /> Back to session
          </a>
        )}
        <ul className="rubber relative mx-3 mb-2 grid grid-cols-5 rounded-[26px] p-1">
          {MOBILE_TABS.map((t) => {
            const on = active === t.path;
            return (
              <li key={t.path}>
                <a href={`#${t.path}`} onClick={go(t.path)} aria-current={on ? 'page' : undefined} className="press relative flex h-[58px] flex-col items-center justify-center gap-[5px] rounded-[22px]">
                  {on && <motion.span layoutId="tab" className="lamp-pool absolute inset-0 rounded-[22px]" transition={spring.firm} />}
                  <Icon name={t.icon} size={21} className={`relative ${on ? 'text-chalk' : 'text-smoke'}`} weight={on ? 'regular' : 'light'} />
                  <span className={`relative text-[10.5px] font-semibold tracking-[0.02em] ${on ? 'text-chalk' : 'text-smoke'}`}>{t.label}</span>
                  {on && <motion.span layoutId="tab-tick" className="absolute top-[5px] h-[2px] w-4 rounded-full bg-red" transition={spring.firm} />}
                </a>
              </li>
            );
          })}
        </ul>
      </nav>}
    </div>
  );
}

export function PageHeader({ eyebrow, title, right, back, children }: { eyebrow?: ReactNode; title: ReactNode; right?: ReactNode; back?: string; children?: ReactNode }) {
  return (
    <header className="page-header gutter relative z-0 mx-auto max-w-5xl pb-7 pt-[calc(28px+var(--safe-t))] lg:pt-14">
      {back && (
        <a href={`#${back}`} onClick={(e) => { e.preventDefault(); history.length > 1 ? history.back() : navigate(back); }} className="press -ml-2 mb-5 inline-flex h-11 items-center gap-1 rounded-[12px] pr-3 text-[15px] font-medium text-ash hover:text-chalk">
          <Icon name="chevL" size={18} weight="regular" /> Back
        </a>
      )}
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          {eyebrow && <p className="eyebrow mb-4">{eyebrow}</p>}
          <h1 className="display title-in text-[46px] leading-[0.98] sm:text-[64px]">{title}</h1>
          <span className="rule rule-in mt-5" aria-hidden="true" />
        </div>
        {right}
      </div>
      {children}
    </header>
  );
}
