// The states every screen shares (DESIGN.md section 4): a failed load, nothing yet, offline, and content arriving,
// and each page's skeleton: the page's own header at once, then its first fold as blocks at their real places.
import { Children, Component, type CSSProperties, Fragment, type ReactNode, cloneElement, isValidElement, useEffect, useLayoutEffect, useState } from 'react';
import { DAYS, EXERCISES, META } from '../data/program';
import { navigate } from '../lib/router';
import { today } from '../lib/today';
import { addDays, diffDays, fmtShort } from '../logic/dates';
import { hasWork } from '../logic/motivation';
import { programDay, weekDates } from '../logic/schedule';
import { useStore } from '../logic/store';
import { STAGGER_MAX } from '../motion/tokens';
import type { IconName } from './Icon';
import { PageHeader } from './Shell';
import { Button, Empty } from './ui';
import { firstScreen } from '../screens/progressFit';

/**
 * A page failed inside the shell: what happened, Retry, Back to Today. Under a page's own header (`under`, the usual
 * case) its first line is a heading, since the page's title is the display line; on its own it is the display line.
 */
export function ErrorPanel({ title = 'This page didn’t load.', line = 'Your log is safe. Check the connection, then try again.', onRetry, under = false }: { title?: string; line?: string; onRetry?: () => void; under?: boolean }) {
  return (
    <section role="alert" className={`err-panel gutter mx-auto max-w-5xl ${under ? 'is-under' : 'pb-6 pt-[calc(20px+var(--safe-t))] lg:pt-12'}`}>
      {under
        ? <h2 className="t-heading">{title}</h2>
        : <div className="flex min-h-[44px] items-end"><h1 className="t-display-2 title-in"><span>{title}</span></h1></div>}
      <p className="err-line t-body mt-2 max-w-sm text-concrete">{line}</p>
      <div className="arrive mt-8 flex flex-wrap items-center gap-3" style={{ '--i': 2 } as CSSProperties}>
        <Button variant="primary" icon="replay" onClick={onRetry ?? (() => location.reload())}>Retry</Button>
        <Button variant="quiet" onClick={() => navigate('/')}>Back to Today</Button>
      </div>
    </section>
  );
}

const CHUNK = /dynamically imported module|Importing a module script failed|Loading chunk|Failed to fetch/i;

/**
 * Catches a render or lazy-chunk failure in the page and shows the panel in its place; the shell stays up. Given the
 * page's `title` (and `back`), the page keeps its own header and the panel stands under it. Give it `key={path}` so
 * moving to another page clears it.
 *
 * Retry stays inside the shell: the page is mounted again from scratch (a page whose code did not arrive asks for it
 * again, and stands as its own skeleton while it loads; App.tsx, chunk), with the header and the tab bar where they
 * are. Only a page whose code fails a second time reloads the app.
 */
export class ErrorBoundary extends Component<{ children: ReactNode; title?: string; back?: string }, { error: Error | null; tries: number; gen: number }> {
  state: { error: Error | null; tries: number; gen: number } = { error: null, tries: 0, gen: 0 };
  // React reports the error itself (once); the boundary only shows the panel
  static getDerivedStateFromError(error: Error) { return { error }; }
  retry = () => {
    const chunk = CHUNK.test(String(this.state.error?.message));
    if (chunk && this.state.tries >= 1) { location.reload(); return; }
    // a fresh mount of the page: its code is asked for again, and anything else gets another render
    this.setState((s) => ({ error: null, tries: chunk ? s.tries + 1 : s.tries, gen: s.gen + 1 }));
  };
  render() {
    if (!this.state.error) return <Fragment key={this.state.gen}>{this.props.children}</Fragment>;
    const { title, back } = this.props;
    if (!title) return <ErrorPanel onRetry={this.retry} />;
    return <><PageHeader title={title} back={back} /><ErrorPanel under onRetry={this.retry} /></>;
  }
}

/** Nothing here yet: one glyph, one line, one action. */
export function EmptyState({ icon, title, line, action }: { icon: IconName; title: string; line: string; action?: ReactNode }) {
  return <Empty icon={icon} title={title} body={line} action={action} />;
}

export function useOnline() {
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  return online;
}

/** One iron line under the header while the connection is gone. Renders nothing online. */
export function OfflineBanner({ className = '' }: { className?: string }) {
  const online = useOnline();
  if (online) return null;
  return (
    <p role="status" className={`control arrive flex min-h-[40px] items-center gap-2.5 rounded-s px-3.5 py-2 text-[14px] font-medium leading-snug text-bone ${className}`}>
      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-concrete" aria-hidden="true" />
      Offline. Logging still works.
    </p>
  );
}

/** Content arriving: each child lands 40 ms after the one before it (six steps at most), set down with weight.
 *  Sets `--i` on each child; the timing lives in CSS (.stagger). Still under reduced motion. */
export function Stagger({ children, className = '', as: As = 'div', from = 0 }: { children: ReactNode; className?: string; as?: 'div' | 'ul' | 'ol' | 'section'; from?: number }) {
  let n = from;
  return (
    <As className={`stagger ${className}`}>
      {Children.map(children, (c) => {
        if (!isValidElement<{ style?: CSSProperties }>(c)) return c;
        const i = Math.min(n++, STAGGER_MAX);
        return cloneElement(c, { style: { ...c.props.style, '--i': i } as CSSProperties });
      })}
    </As>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Skeletons (DESIGN.md sections 4 and 6). While a page's code is on its way it stands as it will: its own header,
// title and all, at once, then the blocks of its first fold at their real places and heights, one surface level up,
// with the sheen sweeping once per 1.6 s. Words still to come are bars set in the same type role as those words, so
// each line box and baseline is the real one: nothing moves when the page lands (index.css, .sk-*).
// ---------------------------------------------------------------------------------------------------------------

/** A line of words still to come: the same type role, so the same line box and baseline; a bar where they will be. */
function Words({ role, w, block = false, skel, className = '' }: { role: string; w: number | string; block?: boolean; skel?: string; className?: string }) {
  return <span className={`sk-words ${block ? 'is-block' : ''} ${role} ${className}`} style={{ width: w }} data-skel={skel} aria-hidden="true">{' '}<i className="skeleton sk-bar" /></span>;
}
/** A block still to come, at its height. */
const Block = ({ h, className = '', skel, style }: { h: number | string; className?: string; skel?: string; style?: CSSProperties }) =>
  <div className={`skeleton ${className}`} style={{ height: h, ...style }} data-skel={skel} aria-hidden="true" />;

/** The page skeleton for a path: the page's own header and its first fold. */
export function PageSkeleton({ path }: { path: string }) {
  const p = path.split('?')[0];
  let body: ReactNode;
  if (p === '/body') body = <ProgressSkeleton />;
  else if (p === '/week') body = <WeekSkeleton />;
  else if (p === '/history') body = <HistorySkeleton />;
  else if (p === '/settings') body = <SettingsSkeleton />;
  else if (p.startsWith('/exercise/')) body = <ExerciseSkeleton id={decodeURIComponent(p.slice(10))} />;
  else if (p.startsWith('/day/')) body = <DaySkeleton />;
  else if (p.startsWith('/summary/')) body = <SummarySkeleton />;
  else if (p === '/workout') body = <SessionSkeleton />;
  else body = <><PageHeader title="N/G12" /><div className="gutter mx-auto max-w-5xl"><Block h={320} /></div></>;
  return <div className="sk-page" role="status" aria-label="Loading">{body}</div>;
}

/** Progress: the figure and its date, two figures in a ruled row, a two-line sentence, the chart's frame, the range
 *  control and the weigh-in slot (pinned above the tab bar; under the chart while a session runs or before the first
 *  reading; below the first screen on a short phone), as Body.tsx and progress.css lay them out. */
function ProgressSkeleton() {
  const live = useStore((s) => !!s.active);
  const first = useStore((s) => [...s.body].filter((b) => b.weight != null).sort((a, b) => (a.date < b.date ? -1 : 1))[0]);
  const reading = !!first;
  const inline = live || !reading;
  const { plot, below } = useFirstScreen(inline ? 'inline' : 'bar', reading);
  return (
    <div className="sk-pg" data-dock={below ? 'below' : inline ? 'inline' : undefined}>
      <PageHeader title="Progress" line={`Goal ${META.goal.weightLb} lb.`} />
      <div className="gutter mx-auto max-w-5xl">
        {reading ? (
          <>
            <div className="sk-pg-now">
              <span className="sk-pg-fig" data-skel="fig"><Words role="t-numeral-2" w={98} /><Words role="sk-unit" w={13} /></span>
              <Words role="t-label" w={36} skel="date" />
            </div>
            <div className="sk-pg-stats" data-skel="stats">
              {[0, 1].map((i) => (
                <div key={i} className="sk-pg-stat" data-skel="stat">
                  <Words role="t-label" w={i ? 50 : 104} block />
                  <p className="sk-pg-stat-fig"><Words role="t-numeral-3" w={i ? 50 : 34} /></p>
                </div>
              ))}
            </div>
            <div className="sk-pg-read" data-skel="read"><Words role="t-body" w="88%" block /><Words role="t-body" w="66%" block /></div>
          </>
        ) : <p className="sk-pg-empty" data-skel="fig"><Words role="t-body" w="72%" /></p>}
        <div className="sk-pg-plot" data-skel="plot" style={{ height: plot }} data-plot="">
          <i className="sk-frame-base" style={{ top: plot - 24 }} />
          <Words role="t-data-s" w={44} className="sk-frame-x" />
        </div>
        <Block h={50} className="sk-seg" skel="range" />
        <div className="sk-dock"><div className="gutter mx-auto max-w-5xl"><Block h={64} skel="dock" /></div></div>
      </div>
    </div>
  );
}
/** The first screen as the page lays it out (progressFit.ts, the same rule Body.tsx reads): the chart fills what is
 *  left above the range control and the slot, and on a short phone the slot goes below the first screen. */
function useFirstScreen(dock: 'bar' | 'inline', mayGoBelow: boolean) {
  const [fit, setFit] = useState({ plot: 264, below: false });
  useLayoutEffect(() => {
    const pick = () => {
      const el = document.querySelector('.sk-pg [data-plot]');
      if (!el) return;
      if (window.innerWidth >= 1024) { setFit({ plot: 320, below: false }); return; }
      const bar = document.querySelector('nav[data-cut-hold="tabbar"]')?.getBoundingClientRect();
      const floor = bar && bar.height > 0 ? bar.top : window.innerHeight;
      const next = firstScreen(floor - el.getBoundingClientRect().top, dock, mayGoBelow);
      setFit((f) => (f.plot === next.plot && f.below === next.below ? f : next));
    };
    pick();
    window.addEventListener('resize', pick);
    return () => window.removeEventListener('resize', pick);
  }, [dock, mayGoBelow]);
  return fit;
}

/** Week: the week's title, its pager and range, the report link when the page leads with one, the 148 px chart with
 *  its head and day labels, then the seven 72 px rows. */
function WeekSkeleton() {
  const sessions = useStore((s) => s.sessions);
  const t = today();
  const start = META.startDate;
  const week = Math.max(1, Math.min(META.weeks, programDay(t).week));
  const thisWeek = addDays(start, (week - 1) * 7);
  const lead = diffDays(t, start) >= 0 && week > 1 && diffDays(t, thisWeek) < 3 ? addDays(thisWeek, -1) : null;
  const leads = !!lead && sessions.some((s) => weekDates(lead).includes(s.date) && hasWork(s));
  const dates = weekDates(thisWeek);
  return (
    <div className="sk-wk">
      <PageHeader title={`Week ${week}`} line={`${fmtShort(dates[0])} to ${fmtShort(dates[6])}`}
        right={<div className="sk-pager" aria-hidden="true"><Block h={44} className="sk-round" /><Block h={44} className="sk-round" /></div>} />
      <div className="mx-auto max-w-5xl">
        {leads && <div className="gutter sk-wk-lead"><Block h={64} skel="lead" /></div>}
        <div className="gutter" data-skel="chart">
          <div className="sk-head"><Words role="t-label" w={84} /><Words role="t-data" w={120} /></div>
          <div className="sk-bars">
            <i className="sk-frame-base" style={{ top: 148 }} />
            <div className="sk-bars-days">{dates.map((d) => <span key={d}><Words role="t-data-s" w={24} /></span>)}</div>
          </div>
        </div>
        <ol className="sk-rail">
          {dates.map((d) => (
            <li key={d} className="sk-row" data-skel="row">
              <span className="sk-row-date"><Words role="t-data" w={24} block /><Words role="t-data" w={16} block /></span>
              <span className="sk-row-what"><Words role="t-heading" w="46%" block /><Words role="t-body-2" w="68%" block /></span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

/** History: the all-time ledger (44 px rows), then the timeline by program week, newest first: each week's head
 *  (44 px, 76 after the first) and its 72 px rows; with nothing logged, the head and the one empty row. */
function HistorySkeleton() {
  const sessions = useStore((s) => s.sessions);
  const lifted = (s: (typeof sessions)[number]) => s.exercises.some((e) => e.sets.some((x) => x.done));
  const rows = sessions.length ? 3 + (sessions.some((s) => !lifted(s) && hasWork(s)) ? 1 : 0) : 0;
  // the first screen of the timeline: the newest weeks' sizes, up to nine rows (History.tsx groups the same way)
  const weeks: number[] = [];
  const byWeek = new Map<number, number>();
  for (const s of sessions) { const w = Math.floor(diffDays(s.date, META.startDate) / 7); byWeek.set(w, (byWeek.get(w) ?? 0) + 1); }
  let left = 9;
  for (const w of [...byWeek.keys()].sort((a, b) => b - a)) { if (left <= 0) break; const n = Math.min(left, byWeek.get(w)!); weeks.push(n); left -= n; }
  return (
    <div className="sk-hx">
      <PageHeader title="History" />
      <div className="mx-auto max-w-5xl">
        {rows > 0 && (
          <div className="gutter sk-hx-sum" data-skel="sum">
            {Array.from({ length: rows }, (_, i) => <div key={i} className="sk-hx-sum-row"><Words role="t-label" w={[56, 42, 30, 50][i] ?? 40} /><Words role="t-display-3" w={[16, 16, 44, 92][i] ?? 40} /></div>)}
          </div>
        )}
        <div className="sk-hx-time">
          {(weeks.length ? weeks : [1]).map((n, g) => (
            <div key={g}>
              <div className={`gutter sk-hx-head${g ? ' is-later' : ''}`} data-skel="head"><Words role="t-label" w={150} /></div>
              {Array.from({ length: n }, (_, i) => (
                <div key={i} className="sk-hx-row" data-skel="row">
                  <i className="sk-hx-node" />
                  <Block h={24} className="sk-hx-glyph" />
                  <span className="sk-row-what"><Words role="t-heading" w="38%" block /><Words role="t-data-s" w="64%" block /></span>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Settings: each group's heading and its plates, row by row at their heights (56, 64 with a control, 72 or 89
 *  with a line of help), for the groups the first screen holds. */
const SETTINGS: { title: string; plates: number[][] }[] = [
  { title: 'Session and sound', plates: [[89, 56], [56, 64, 56, 56, 56, 56], [72, 72]] },
  { title: 'Program', plates: [[152]] },
];
function SettingsSkeleton() {
  return (
    <div className="sk-st">
      <PageHeader title="Settings" />
      <div className="gutter mx-auto max-w-5xl">
        {SETTINGS.map((g) => (
          <section key={g.title} className="sk-st-group">
            <h2 className="t-heading sk-st-title">{g.title}</h2>
            {g.plates.map((rows, i) => (
              <div key={i} className="plate sk-st-plate" data-skel="plate">
                {rows.map((h, j) => <div key={j} className="sk-st-row" style={{ height: h }}><Block h={32} className="sk-st-well" /><Words role="t-body" w="40%" /></div>)}
              </div>
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}

/** An exercise: Back, its name and the days it is in (both known now), then Form: the tempo row and its cues. */
function ExerciseSkeleton({ id }: { id: string }) {
  const ex = EXERCISES[id];
  const days = [...new Set(DAYS.filter((d) => d.slots.some((s) => s.exerciseId === id)).map((d) => d.title))];
  const cues = ex ? ex.cues.filter((c) => !c.priority).length : 3;
  return (
    <div className="sk-ex">
      <PageHeader back="/" title={ex?.name ?? 'Exercise'} line={days.length ? days.join(' and ') : undefined} />
      <div className="gutter mx-auto max-w-5xl">
        <h2 className="t-heading sk-ex-head">Form</h2>
        <div className="sk-ex-spec" data-skel="spec"><Words role="t-label" w={44} /><Words role="t-body sk-ex-value" w={92} /></div>
        <ol className="sk-ex-cues">
          {Array.from({ length: Math.max(1, cues) }, (_, i) => <li key={i}><Words role="t-body" w="94%" block /><Words role="t-body" w="58%" block /></li>)}
        </ol>
      </div>
    </div>
  );
}

/** A day from the week: Back, the date line, the session's name in the display face and its line, then the slot. */
function DaySkeleton() {
  return (
    <div className="sk-day">
      <div className="gutter mx-auto max-w-5xl sk-day-head">
        <Block h={44} className="sk-back" />
        <div className="sk-day-hero">
          <Words role="t-label" w={150} block />
          <Words role="t-display-1" w="58%" block />
          <Words role="t-body" w="80%" block /><Words role="t-body" w="52%" block />
        </div>
      </div>
    </div>
  );
}

/** Workout complete: the date line, the title, the lead figure, the three totals. */
function SummarySkeleton() {
  return (
    <div className="sk-sum gutter mx-auto max-w-5xl">
      <Words role="t-label" w={140} block />
      <Words role="t-display-2" w="72%" block className="sk-sum-title" />
      <Words role="t-numeral-1" w="48%" block className="sk-sum-lead" />
      <div className="sk-sum-totals">{[0, 1, 2].map((i) => <div key={i}><Words role="t-label" w={36} block /><Words role="t-numeral-3" w={52} block /></div>)}</div>
    </div>
  );
}

/** The session: its one-line head and the exercise segments; the 64 px Log bar in its slot. */
function SessionSkeleton() {
  return (
    <div className="sk-ses">
      <div className="gutter sk-ses-head"><Words role="t-heading" w="60%" block /><Block h={4} className="sk-ses-segs" /></div>
      <div className="sk-ses-bar gutter"><Block h={64} /></div>
    </div>
  );
}
