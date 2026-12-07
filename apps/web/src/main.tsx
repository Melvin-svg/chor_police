import { Component, StrictMode, type ErrorInfo, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./index.css";

interface ErrorBoundaryState {
  error: Error | null;
}

class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("UI Render Error:", error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="mx-4 mt-16 max-w-lg rounded-2xl border border-madder/40 bg-paper p-6 sm:mx-auto">
          <h1 className="text-2xl text-madder">Something tore the chit</h1>
          <p className="mt-2 text-ink-soft">{this.state.error.message}</p>
          <button type="button" className="btn btn-indigo mt-4" onClick={() => window.location.reload()}>
            Reload the game
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>
);
