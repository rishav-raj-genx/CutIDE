import type { ReactNode, ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { StrictMode, Component, createElement } from 'react';
import { App } from './App';
import './styles.css';

const MOUNTED = 'data-cutide-mounted';

export function mountEditor(root: HTMLElement): void {
  if (root.hasAttribute(MOUNTED)) {
    throw new Error('CutIDE: duplicate root detected; root already mounted');
  }
  root.setAttribute(MOUNTED, 'true');

  renderApp(root, createElement(App));
}

function renderApp(root: HTMLElement, app: ReactElement): void {
  createRoot(root).render(
    <StrictMode>
      <ErrorBoundary fallbackElement={createElement(RecoveryScreen)}>
        {app}
      </ErrorBoundary>
    </StrictMode>
  );
}

type ErrorBoundaryProps = {
  fallbackElement: ReactElement;
  children?: ReactNode;
};
type ErrorBoundaryState = {
  hasError: boolean;
  error: unknown;
};

class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  override state: ErrorBoundaryState = { hasError: false, error: null };

  override componentDidCatch(error: unknown, _errorInfo: unknown): void {
    this.setState({ hasError: true, error });
  }

  override render(): ReactNode {
    if (this.state.hasError) {
      const { fallbackElement } = this.props;
      return createElement(
        fallbackElement.type as new (...args: unknown[]) => Component,
        fallbackElement.props ?? {}
      );
    }
    return this.props.children;
  }
}

function RecoveryScreen(): ReactNode {
  const message =
    'CutIDE encountered an unexpected error and stopped rendering. Your stored project data is preserved; refresh to reload the editor.';
  return (
    <div className="recovery-screen">
      <h2>Editor unavailable</h2>
      <p>{message}</p>
      <button
        type="button"
        className="focus-visible-ring mt-4 inline-block px-3 py-1.5 text-sm border border-border rounded"
        onClick={() => {
          window.location.reload();
        }}
      >
        Reload editor
      </button>
    </div>
  );
}

function boot(): void {
  const root = document.getElementById('root');
  if (!root) {
    throw new Error('CutIDE: no #root mount point found in document');
  }
  mountEditor(root);
}

boot();
