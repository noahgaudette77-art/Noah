import { type CSSProperties, type ReactNode, memo, useLayoutEffect, useRef, useState } from 'react';
import { navigate, prepareMove } from '../lib/router';
import { useStore } from '../logic/store';
import { Wordmark } from './Brand';
import { Icon, type IconName } from './Icon';
import { OfflineBanner } from './states';
import { refreshScroll } from '../motion/scroll';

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

/**
 * A tab's glyph: its outline and its lit (filled, amber) face are both always in the document, one over the other,
 * and the tab shows one of them. Lighting a tab swaps the two in the same frame: no glyph is rebuilt or drawn in, so
 * the tab is never blank, and nothing in the document is added or removed by a tap on the bar. The face not shown is
 * not drawn at all (display: none, not visibility: hidden): ten glyphs of some seven elements each would otherwise be
 * restyled with the rest of the document on every cut.
 */
function TabGlyph({ name, size, on }: { name: IconName; size: number; on: boolean }) {
  return (
    <span className="tab-glyph" aria-hidden="true">
      <Icon name={name} size={size} className={on ? 'hidden' : undefined} />
      <Icon name={name} size={size} weight="fill" className={on ? 'text-amber' : 'hidden text-amber'} />
    </span>
  );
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

const go = (p: string) => (e: React.MouseEvent) => { e.preventDefault(); navigate(p); };
// a finger down on a tab starts building the page it leads to, so the cut can start the moment the finger lifts
const ready = (p: string) => () => prepareMove(p);
/** the lit tab's place: one 2 px bar per bar, moved by transform alone (index.css, .tab-lamp), never measured. Set on
 *  the lamp itself, which is the one element that reads it: set on the list, a tap restyled every tab under it (a
 *  custom property is inherited), some seventy elements inside the tap's own task. */
const placeOf = (active: string) => ({ '--at': Math.max(0, TABS.findIndex((t) => t.path === active)) }) as CSSProperties;

// The two bars are drawn once and stay in the document. Into a focus screen (the session, the summary) they are only
// hidden, never taken out: taking out and building again some two hundred elements (most of them glyphs) would land
// in the cut that opens the session and in the one that leaves the summary. Hidden, they are skipped by style and
// layout, and they draw again only when what they show changes (memo), never on a set being logged.
/** desktop: the same bar, stood on its side */
const Rail = memo(function Rail({ active, live, hidden }: { active: string; live: boolean; hidden: boolean }) {
  return (
    <nav aria-label="Main" data-cut-hold="rail" className="rail sticky top-0 z-30 hidden h-screen w-[248px] shrink-0 flex-col px-4 py-8 lg:flex" style={hidden ? HIDDEN : undefined}>
      <a href="#/" onClick={go('/')} className="mb-10 px-3"><Wordmark /></a>
      <ul className="relative flex flex-col gap-1">
        <li className="rail-lamp" aria-hidden="true" style={placeOf(active)} />
        {TABS.map((t) => {
          const on = active === t.path;
          return (
            <li key={t.path}>
              <a href={`#${t.path}`} onClick={go(t.path)} onPointerDown={ready(t.path)} aria-current={on ? 'page' : undefined}
                className={`press relative flex h-12 items-center gap-3 rounded-s px-3 text-[15px] font-medium ${on ? 'text-bone' : 'text-dim hover:text-concrete'}`}>
                <TabGlyph name={t.icon} size={22} on={on} />
                <span>{t.label}</span>
              </a>
            </li>
          );
        })}
      </ul>
      {live && <SessionBar onClick={go('/workout')} className="mt-auto" />}
    </nav>
  );
});
/** the phone's bar: docked and opaque, five labelled tabs; the lit one wears a 2 px amber bar that slides to wherever
 *  you tap */
const TabBar = memo(function TabBar({ active, showBar, hidden }: { active: string; showBar: boolean; hidden: boolean }) {
  return (
    <nav aria-label="Main" data-cut-hold="tabbar" className="fixed inset-x-0 bottom-0 z-40 lg:hidden" style={hidden ? HIDDEN : undefined}>
      <div className="tabbar-fade" aria-hidden="true" />
      {showBar && <div className="bg-soot px-4 pb-2"><SessionBar onClick={go('/workout')} /></div>}
      <ul className="tabbar flex h-[calc(var(--tabbar-h)+var(--safe-b))] items-stretch px-1 pb-[var(--safe-b)]">
        <li className="tab-lamp" aria-hidden="true" style={placeOf(active)} />
        {TABS.map((t) => {
          const on = active === t.path;
          return (
            <li key={t.path} className="min-w-0 flex-1">
              <a href={`#${t.path}`} onClick={go(t.path)} onPointerDown={ready(t.path)} aria-current={on ? 'page' : undefined}
                className={`press relative flex h-full flex-col items-center justify-center gap-[3px] ${on ? 'text-bone' : 'text-dim'}`}>
                <TabGlyph name={t.icon} size={24} on={on} />
                <span className="text-[11px] font-medium leading-[14px] tracking-[0.01em]">{t.label}</span>
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
});
const HIDDEN: CSSProperties = { display: 'none' };

// `bare` (workout, summary): same tree, no navigation. Keeping one tree means the route transition container never
// remounts, so entering and leaving the session animate like every other route.
export function Shell({ path, children, bare = false }: { path: string; children: ReactNode; bare?: boolean }) {
  const active = tabFor(path);
  const live = useStore((s) => !!s.active);
  // Today already shows the running session as its main card, so the bar would duplicate it there.
  const showBar = live && active !== '/' && !path.startsWith('/workout');
  return (
    <div data-shell className={bare ? 'relative z-10 min-h-screen min-h-[100dvh]' : 'relative min-h-screen min-h-[100dvh] lg:flex'}>
      {!bare && <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[70] focus:rounded-m focus:bg-bone focus:px-4 focus:py-2 focus:text-ink">Skip to content</a>}
      <Rail active={active} live={live && !path.startsWith('/workout')} hidden={bare} />
      <div className={bare ? 'relative' : 'relative z-10 min-w-0 flex-1'}>
        {/* page bottom padding = bar height + 24 + safe area (plus the session bar when it shows) */}
        <main id="main" className={bare ? undefined : `${showBar ? 'pb-[calc(var(--tabbar-h)+84px+var(--safe-b))]' : 'pb-[calc(var(--tabbar-h)+24px+var(--safe-b))]'} lg:pb-16`}>{children}</main>
      </div>
      <TabBar active={active} showBar={showBar && !bare} hidden={bare} />
    </div>
  );
}

/** An element's words on one line: text from separate elements is joined by a space ("Week 3" + "of 52"). */
function textOf(el: Element | null): string {
  if (!el) return '';
  const out: string[] = [];
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) { const t = (n.nodeValue ?? '').replace(/\s+/g, ' ').trim(); if (t) out.push(t); }
  return out.join(' ');
}

/**
 * The page header. The title sits on one baseline across tabs, in `display-2`; `line` is one optional line under
 * it (`eyebrow` is the older name for the same line); `right` is one optional trailing action; `back` adds a
 * 44 px Back control above the title. Children follow the header (a rail, a filter).
 *
 * It collapses as the page scrolls (src/motion/scroll.css; transform and opacity only, so nothing reflows): over one
 * stretch of scroll the large title fades out in its first 60% as it rises toward the bar, the bar's soot backing
 * comes up under it as it passes, and the 17 px title fades in over the last 60%, so there is always a title and the
 * bar is never empty. On a page with `back`, the bar keeps a Back control for the thumb; the header's own Back is the
 * page's one Back for the keyboard and screen readers. `barTitle` names the bar when the title is not plain text;
 * otherwise the bar reads the title's own text.
 */
export function PageHeader({ eyebrow, line, title, right, back, barTitle, children }: { eyebrow?: ReactNode; line?: ReactNode; title: ReactNode; right?: ReactNode; back?: string; barTitle?: string; children?: ReactNode }) {
  const under = line ?? eyebrow;
  const h1 = useRef<HTMLHeadingElement>(null);
  const head = useRef<HTMLElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const [text, setText] = useState(barTitle ?? (typeof title === 'string' ? title : ''));
  // a title that is an element (a shared-element span) is read, never copied: its tags must stay unique on the page
  useLayoutEffect(() => { setText(barTitle ?? (typeof title === 'string' ? title : textOf(h1.current))); }, [barTitle, title]);
  // the handoff to the bar is set from the title itself (scroll.css): the small title comes in once the large title's
  // last line has risen above its place (15 to 37 px into the bar), or, on a page with a Back, once it has half gone
  // under the bar; so a title of two lines hands over later. The backing is whole before the first thing under the
  // title reaches that place, so nothing shows through behind it
  useLayoutEffect(() => {
    const t = h1.current, hd = head.current, b = bar.current;
    if (!t || !hd || !b) return;
    const set = () => {
      const r = t.getBoundingClientRect();
      if (!(r.height > 0)) return;
      const y = window.scrollY;
      const lh = parseFloat(getComputedStyle(t).lineHeight) || 36;
      const safe = Math.max(0, b.offsetHeight - 52);
      // over the bar (no Back) the small title comes once the large title's last line has risen above its place; under
      // it (a page with a Back: chrome stays on top), once half of that line has gone under the bar's foot
      const c = back ? Math.max(8, Math.round(r.bottom + y - safe - 52 - lh / 2)) : Math.max(8, Math.round(r.bottom + y - safe - 0.2 * lh - 15));
      const l = c + 12, a = Math.max(0, l - 35);
      let u = hd.getBoundingClientRect().bottom;
      for (let n = t.parentElement?.nextElementSibling; n; n = n.nextElementSibling) {
        const q = n.getBoundingClientRect();
        if (q.height > 0) { u = q.top; break; }
      }
      const e = Math.min(a + 30, Math.max(c, Math.round(u + y - safe - 40)));
      const v: Record<string, number> = { '--bar-a': a, '--bar-f': Math.max(0, Math.min(a, e - 30)), '--bar-b': e, '--bar-c': c, '--bar-l': l, '--bar-d': c + 32 };
      for (const el of [hd, b]) for (const [k, n] of Object.entries(v)) el.style.setProperty(k, String(n));
      refreshScroll();
    };
    // measured in the observer's reports, the first of which comes after the browser's own layout and before the frame
    // is painted: a page being mounted (off screen, ahead of its cut) is never made to lay itself out early for it
    if (typeof ResizeObserver === 'undefined') { const r = requestAnimationFrame(set); return () => cancelAnimationFrame(r); }
    const ro = new ResizeObserver(set);
    ro.observe(t);
    ro.observe(hd);
    return () => ro.disconnect();
  }, [title, back]);
  const goBack = (e: React.MouseEvent) => { e.preventDefault(); if (back) { history.length > 1 ? history.back() : navigate(back); } };
  return (
    <>
      <header ref={head} className={`page-header ${back ? 'has-back' : ''} gutter relative mx-auto max-w-5xl pb-6 pt-[calc(12px+var(--safe-t))] lg:pt-12`}>
        {back ? (
          <a href={`#${back}`} onClick={goBack}
            className="press -ml-2.5 mb-1 inline-flex h-11 items-center gap-1 rounded-s pl-1.5 pr-3 text-[16px] font-medium text-bone">
            <Icon name="chevL" size={20} weight="bold" /> Back
          </a>
        ) : <div className="h-2" aria-hidden="true" />}
        <div className="flex min-h-[44px] items-end justify-between gap-4">
          <h1 ref={h1} className="t-display-2 title-in min-w-0"><span>{title}</span></h1>
          {right}
        </div>
        {under && <p className="t-label mt-2">{under}</p>}
        <OfflineBanner className="mt-4" />
        {children}
      </header>
      {/* the collapsed header: always laid out, revealed by the scroll */}
      <div ref={bar} className={`page-bar ${back ? 'has-back' : ''}`} data-page-bar data-measured="">
        <div className="page-bar-back" aria-hidden="true" />
        <div className="page-bar-row gutter mx-auto max-w-5xl">
          {back && <a href={`#${back}`} onClick={goBack} className="press page-bar-btn" aria-hidden="true" tabIndex={-1}><Icon name="chevL" size={20} weight="bold" /></a>}
          <p className="page-bar-title" aria-hidden="true">{text}</p>
        </div>
      </div>
    </>
  );
}
