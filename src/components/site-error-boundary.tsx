import { Component, type ReactNode } from "react";

export function SiteLoading() {
  return (
    <main className="site-startup" role="status">
      <span className="site-startup-spinner" aria-hidden="true" />
      <p>Chargement…</p>
    </main>
  );
}

export class SiteErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return (
        <main className="site-startup" role="alert">
          <p>Le site n’a pas pu se charger.</p>
          <button onClick={() => window.location.reload()}>Réessayer</button>
        </main>
      );
    }
    return this.props.children;
  }
}
