import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[PureWave] Uncaught UI error:', error, info.componentStack);
  }

  private handleReload = () => {
    window.location.reload();
  };

  render(): ReactNode {
    if (!this.state.hasError) return this.props.children;

    return (
      <div
        style={{
          minHeight: '100dvh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#07060c',
          color: '#f4f4f8',
          padding: '24px',
          fontFamily: 'system-ui, -apple-system, sans-serif',
        }}
      >
        <div
          style={{
            maxWidth: '460px',
            width: '100%',
            background: '#12101c',
            border: '1px solid rgba(255,255,255,0.12)',
            borderRadius: '16px',
            padding: '24px',
            textAlign: 'center',
          }}
        >
          <h2 style={{ margin: '0 0 10px', fontSize: '20px' }}>Something went wrong</h2>
          <p style={{ margin: '0 0 16px', color: 'rgba(255,255,255,0.72)', fontSize: '14px', lineHeight: 1.5 }}>
            PureWave hit an unexpected error. Your saved playlists and liked songs are safe.
          </p>
          <pre
            style={{
              margin: '0 0 18px',
              padding: '10px 12px',
              borderRadius: '10px',
              background: 'rgba(0,0,0,0.35)',
              color: '#ff9ca8',
              fontSize: '12px',
              textAlign: 'left',
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
            }}
          >
            {this.state.message}
          </pre>
          <button
            type="button"
            onClick={this.handleReload}
            style={{
              background: '#7c5cff',
              color: '#fff',
              border: 'none',
              borderRadius: '999px',
              padding: '10px 22px',
              fontSize: '14px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Reload PureWave
          </button>
        </div>
      </div>
    );
  }
}
