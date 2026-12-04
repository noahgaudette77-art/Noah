// The states every screen shares (DESIGN.md section 4): a failed load, nothing yet, offline, and content arriving.
import { Children, Component, type CSSProperties, type ReactNode, cloneElement, isValidElement, useEffect, useState } from 'react';
import { navigate } from '../lib/router';
import { STAGGER_MAX } from '../motion/tokens';
import type { IconName } from './Icon';
import { Button, Empty } from './ui';

/** A page failed inside the shell: what happened, Retry, Back to Today. */
export function ErrorPanel({ title = "This page didn't load.", line = 'Your log is safe. Check the connection, then try again.', onRetry }: { title?: string; line?: string; onRetry?: () => void }) {
  return (
    <section role="alert" className="gutter mx-auto max-w-5xl pb-6 pt-[calc(20px+var(--safe-t))] lg:pt-12">
      <div className="flex min-h-[44px] items-end"><h1 className="t-display-2 title-in"><span>{title}</span></h1></div>
      <p className="t-body mt-3 max-w-sm text-concrete">{line}</p>
      <div className="arrive mt-8 flex flex-wrap items-center gap-3" style={{ '--i': 2 } as CSSProperties}>
        <Button variant="primary" icon="replay" onClick={onRetry ?? (() => location.reload())}>Retry</Button>
        <Button variant="quiet" onClick={() => navigate('/')}>Back to Today</Button>
      </div>
    </section>
  );
}

const CHUNK = /dynamically imported module|Importing a module script failed|Loading chunk|Failed to fetch/i;

/** Catches a render or lazy-chunk failure in the page and shows the panel in its place; the shell stays up.
 *  Give it `key={path}` so moving to another page clears it. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error) { console.error('[page]', error); }
  // a chunk that failed to load stays failed until the page reloads; anything else gets another render
  retry = () => { if (CHUNK.test(String(this.state.error?.message))) location.reload(); else this.setState({ error: null }); };
  render() { return this.state.error ? <ErrorPanel onRetry={this.retry} /> : this.props.children; }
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
