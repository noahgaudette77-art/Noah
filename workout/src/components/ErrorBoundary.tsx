import { Component, type ErrorInfo, type ReactNode } from 'react';

/** A render error never blanks the app: a designed fallback says what happened, that the data is safe, and offers
 *  the two ways out. Keyed by route, so moving to another screen clears it. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error, info: ErrorInfo) { console.warn('Tempo screen error', error, info.componentStack); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="gutter mx-auto grid min-h-[70vh] max-w-md place-items-center pt-[var(--safe-t)]">
        <div className="lit w-full p-6" role="alert">
          <p className="label">Something went wrong</p>
          <h1 className="t-title mt-2">This screen could not load</h1>
          <p className="mt-2 text-ash">Your workouts and weigh-ins are safe on this device. Reload to try again, or go back to Today.</p>
          <div className="mt-5 grid grid-cols-2 gap-3">
            <button type="button" className="ember-btn h-12 rounded-[var(--r-m)] font-semibold" onClick={() => location.reload()}>Reload</button>
            <button type="button" className="btn-secondary h-12 rounded-[var(--r-m)] font-semibold" onClick={() => { this.setState({ error: null }); location.hash = '/'; }}>Go to Today</button>
          </div>
          <p className="t-caption mt-4 break-words text-smoke">{this.state.error.message}</p>
        </div>
      </div>
    );
  }
}
