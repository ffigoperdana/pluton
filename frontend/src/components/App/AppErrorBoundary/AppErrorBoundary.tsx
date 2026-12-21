import { Component, type ErrorInfo, type ReactNode } from 'react';
import classes from './AppErrorBoundary.module.scss';

type AppErrorBoundaryProps = {
   children: ReactNode;
   /** A new value (such as the current path) renders the page again after an error. */
   resetKey?: string;
};

type AppErrorBoundaryState = { error: Error | null };

/**
 * Shows a message instead of a blank page when a page fails to render, for
 * example after an unexpected answer from a proxy in front of the server.
 */
export default class AppErrorBoundary extends Component<AppErrorBoundaryProps, AppErrorBoundaryState> {
   state: AppErrorBoundaryState = { error: null };

   static getDerivedStateFromError(error: unknown): AppErrorBoundaryState {
      return { error: error instanceof Error ? error : new Error(String(error)) };
   }

   componentDidCatch(error: Error, info: ErrorInfo) {
      console.error('[AppErrorBoundary]', error, info.componentStack);
   }

   componentDidUpdate(previous: AppErrorBoundaryProps) {
      if (this.state.error && previous.resetKey !== this.props.resetKey) this.setState({ error: null });
   }

   render() {
      const { error } = this.state;
      if (!error) return this.props.children;
      return (
         <div className={classes.fallback} role="alert">
            <h2>This page could not be shown</h2>
            <p>Something went wrong while showing this page. Backups and restores that are already running are not affected.</p>
            {error.message && <p className={classes.detail}>{error.message}</p>}
            <div className={classes.actions}>
               <button type="button" className={classes.button} onClick={() => this.setState({ error: null })}>
                  Try again
               </button>
               <button type="button" className={classes.button} onClick={() => window.location.reload()}>
                  Reload page
               </button>
            </div>
         </div>
      );
   }
}
