import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

// Error boundary: a render error must never leave the user on a blank
// white screen. Show a plain fallback with a reload button instead — the
// data is safe on the server, and a reload re-mounts the app.
class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-stone-50 flex items-center justify-center px-4">
          <div className="w-full max-w-md bg-white border border-stone-200 rounded-xl shadow-sm p-6 text-center">
            <h1 className="font-semibold text-lg text-stone-900">Something went wrong</h1>
            <p className="text-sm text-stone-600 mt-2">
              JobRadar hit an unexpected error. Your data is safe on the server — reload to try again.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 px-4 py-2.5 rounded-lg text-sm font-bold bg-emerald-800 text-white"
            >
              Reload JobRadar
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);
