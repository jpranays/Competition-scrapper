import { Component, type ErrorInfo, type ReactNode } from 'react';

/** Keeps a rendering bug in one page from blanking the whole app. */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, { error: Error | null }> {
  override state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack);
  }
  override componentDidUpdate(prev: { resetKey?: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }
  override render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="rounded-[var(--radius-card)] border border-danger/30 bg-danger-wash p-6 text-danger">
        <p className="font-semibold">This page hit an unexpected error.</p>
        <p className="mt-1 text-sm">{this.state.error.message}</p>
        <button type="button" className="mt-3 text-sm underline" onClick={() => window.location.reload()}>
          Reload the page
        </button>
      </div>
    );
  }
}
