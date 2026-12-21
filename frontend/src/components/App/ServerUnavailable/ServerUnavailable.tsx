import classes from '../AppErrorBoundary/AppErrorBoundary.module.scss';

type ServerUnavailableProps = {
   message: string;
   retrying: boolean;
   onRetry: () => void;
};

/**
 * Shown instead of the login page when the session could not be checked for a
 * reason other than signing out: the server, or a proxy in front of it, did
 * not answer normally. The session is kept.
 */
const ServerUnavailable = ({ message, retrying, onRetry }: ServerUnavailableProps) => (
   <div className={`${classes.fallback} ${classes.belowNotice}`} role="alert">
      <h2>Cannot reach the server</h2>
      <p>The server did not answer normally, so your session could not be checked. You have not been signed out.</p>
      {message && <p className={classes.detail}>{message}</p>}
      <div className={classes.actions}>
         <button type="button" className={classes.button} onClick={onRetry} disabled={retrying}>
            {retrying ? 'Checking…' : 'Try again'}
         </button>
      </div>
   </div>
);

export default ServerUnavailable;
