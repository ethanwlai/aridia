import { Component } from 'react';
import { reportError } from '../lib/crashReporting';

export default class ErrorBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error, info) {
    console.error(error, info?.componentStack);
    reportError(error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="auth-page">
        <div className="auth-card" role="alert">
          <h1>Something went wrong</h1>
          <p className="auth-lead">Aridia ran into a problem. Reloading usually fixes it.</p>
          <button type="button" className="auth-primary auth-block" onClick={() => window.location.reload()}>
            Reload
          </button>
        </div>
      </div>
    );
  }
}
