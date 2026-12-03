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
                className={`relative flex h-11 items-center gap-3 rounded-[12px] px-3.5 text-[15px] font-semibold transition-colors ${active === t.path ? 'text-chalk' : 'text-smoke hover:text-ash'}`}>
                {active === t.path && <motion.span layoutId="rail" className="absolute inset-0 rounded-[12px] bg-iron" transition={spring.firm} />}
                <Icon name={t.icon} className={`relative ${active === t.path ? 'text-accent' : ''}`} weight={active === t.path ? 'fill' : 'regular'} />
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
        <main id="main" className={bare ? undefined : `${showBar ? 'pb-[calc(170px+var(--safe-b))]' : 'pb-[calc(110px+var(--safe-b))]'} lg:pb-16`}>{children}</main>
      </div>
      {!bare && <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 pb-[var(--safe-b)] lg:hidden">
        {showBar && (
          <a href="#/workout" onClick={go('/workout')} className="lamp-btn relative mx-4 mb-2 flex h-12 items-center justify-center gap-2.5 rounded-full text-[15px] font-semibold shadow-float">
            <span className="h-2 w-2 animate-pulse rounded-full bg-void" /> Back to session
          </a>
        )}
        {/* a floating capsule; the active tab wears a dawn pill that slides to wherever you tap, with its name */}
        <ul className="rubber relative mx-auto mb-2.5 flex h-[64px] w-[calc(100%-24px)] max-w-[420px] items-center justify-between rounded-full px-1.5">
          {MOBILE_TABS.map((t) => {
            const on = active === t.path;
            return (
              <li key={t.path} className={on ? 'flex-[1.9]' : 'flex-1'} style={{ transition: 'flex-grow 420ms cubic-bezier(0.16, 1, 0.3, 1)' }}>
                <a href={`#${t.path}`} onClick={go(t.path)} aria-current={on ? 'page' : undefined} aria-label={t.label}
                  className="press relative flex h-[52px] items-center justify-center rounded-full text-smoke">
                  {on ? (
                    // the pill carries the active tab's icon and name, and travels to the next tab you pick
                    <motion.span layoutId="tabpill" className="absolute inset-0 flex items-center justify-center gap-1.5 rounded-full text-[var(--on-accent)]"
                      style={{ backgroundImage: 'linear-gradient(135deg, var(--sky-b), var(--accent))' }} transition={spring.soft}>
                      <motion.span layout="position" className="flex items-center gap-1.5">
                        <Icon name={t.icon} size={23} weight="fill" />
                        <motion.span className="text-[13px] font-bold tracking-[-0.01em]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3, delay: 0.1 }}>{t.label}</motion.span>
                      </motion.span>
                    </motion.span>
                  ) : <Icon name={t.icon} size={23} weight="regular" />}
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
    <header className="page-header gutter relative z-0 mx-auto max-w-5xl pb-6 pt-[calc(20px+var(--safe-t))] lg:pt-14">
      {back && (
        <a href={`#${back}`} onClick={(e) => { e.preventDefault(); history.length > 1 ? history.back() : navigate(back); }} className="press -ml-2 mb-3 inline-flex h-11 items-center gap-0.5 rounded-[12px] pr-3 text-[17px] font-normal text-accent">
          <Icon name="chevL" size={22} weight="bold" /> Back
        </a>
      )}
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          {eyebrow && <p className="eyebrow mb-1.5">{eyebrow}</p>}
          <h1 className="display title-in text-[34px] leading-[1.08] sm:text-[44px]">{title}</h1>
        </div>
        {right}
      </div>
      {children}
    </header>
  );
}
