import { Component, type ReactNode } from 'react';

/** A screen that fails to load (for example when the connection drops) offers a retry instead of a blank page. */
export default class ScreenBoundary extends Component<
  { onMenu: () => void; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="screen notice-screen">
        <section className="panel notice" role="alert">
          <h2>This screen did not load</h2>
          <p>Check your connection, then try again.</p>
          <div className="modal-actions">
            <button className="primary" onClick={() => location.reload()}>
              Reload and try again
            </button>
            <button
              onClick={() => {
                this.setState({ failed: false });
                this.props.onMenu();
              }}
            >
              Back to menu
            </button>
          </div>
        </section>
      </main>
    );
  }
}
