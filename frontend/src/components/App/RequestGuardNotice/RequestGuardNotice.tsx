import { useEffect, useState, useSyncExternalStore } from 'react';
import { installedRequestGuard, requestGuardMessage, type RequestGuard } from '../../../utils/requestGuard';
import classes from './RequestGuardNotice.module.scss';

type GuardSource = Pick<RequestGuard, 'getState' | 'subscribe' | 'resume'>;

const noGuard: GuardSource = { getState: () => null, subscribe: () => () => undefined, resume: () => undefined };

function waitText(seconds: number): string {
   if (seconds < 60) return `${seconds} s`;
   const minutes = Math.floor(seconds / 60);
   const rest = seconds % 60;
   return rest ? `${minutes} min ${rest} s` : `${minutes} min`;
}

/**
 * Says why the page stopped updating while API requests are paused by the
 * request guard (a proxy block or a rate limit), and when they resume.
 */
const RequestGuardNotice = ({ guard = installedRequestGuard() ?? noGuard }: { guard?: GuardSource }) => {
   const state = useSyncExternalStore(guard.subscribe, guard.getState, guard.getState);
   const [now, setNow] = useState(() => Date.now());

   useEffect(() => {
      if (!state) return;
      setNow(Date.now());
      const timer = window.setInterval(() => setNow(Date.now()), 1000);
      return () => window.clearInterval(timer);
   }, [state]);

   if (!state) return null;
   const seconds = Math.max(0, Math.ceil((state.until - now) / 1000));
   const checking = state.probing || seconds === 0;
   return (
      <div className={classes.notice} role="status" aria-live="polite">
         <div className={classes.text}>
            <strong>{state.kind === 'blocked' ? 'Access blocked' : 'Too many requests'}</strong>
            <p>{requestGuardMessage(state.kind, state.status)}</p>
            <p className={classes.wait}>
               {checking ? 'Checking whether the server answers again…' : `Paused requests resume in ${waitText(seconds)}.`}
            </p>
         </div>
         <button type="button" className={classes.button} onClick={() => guard.resume()} disabled={checking}>
            Try now
         </button>
      </div>
   );
};

export default RequestGuardNotice;
